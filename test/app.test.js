// Luồng HTTP đầu cuối, không gọi Meta hay Google thật:
// connector đăng ký → OAuth (Google giả) → tool MCP → người bấm "Duyệt và chạy" trên /approve; kèm kill switch.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createMemoryStore } from '../src/store/memory.js';
import { pkceS256, verifyToken } from '../src/auth/tokens.js';
import { testConfig, fakeClient, fakeGoogle } from './helpers.js';

const OWNER = 'owner@example.com';
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
let server, base, cfg, store, client;

before(async () => {
  store = createMemoryStore();
  await new Promise((resolve) => {
    server = createApp({ cfg: testConfig({ publicUrl: 'http://localhost:1' }), store, client: null, google: fakeGoogle() }).listen(0, resolve);
  });
  // dựng lại với đúng cổng để publicUrl khớp
  const port = server.address().port;
  server.close();
  cfg = testConfig({ publicUrl: `http://localhost:${port}` });
  client = fakeClient(cfg);
  await new Promise((resolve) => {
    server = createApp({ cfg, store, client, google: fakeGoogle() }).listen(port, resolve);
  });
  base = cfg.publicUrl;
});
after(() => server?.close());

const get = (path, headers = {}) => fetch(base + path, { redirect: 'manual', headers });
const postForm = (path, body, headers = {}) =>
  fetch(base + path, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(body) });

async function connectorToken(email = OWNER) {
  const reg = await fetch(base + '/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], client_name: 'Claude' }),
  });
  assert.equal(reg.status, 201);
  const { client_id } = await reg.json();
  const verifier = 'v'.repeat(64);
  const q = new URLSearchParams({ response_type: 'code', client_id, redirect_uri: REDIRECT, code_challenge: pkceS256(verifier), code_challenge_method: 'S256', state: 'st1', scope: 'ads' });
  const auth = await get('/authorize?' + q);
  assert.equal(auth.status, 302);
  const g = new URL(auth.headers.get('location'));
  assert.equal(g.host, 'accounts.example');
  const cb = await get(`/oauth/google/callback?state=${g.searchParams.get('state')}&code=${encodeURIComponent(`${email}|${g.searchParams.get('nonce')}`)}`);
  assert.equal(cb.status, 302);
  const back = new URL(cb.headers.get('location'));
  if (back.searchParams.get('error')) return { error: back.searchParams.get('error') };
  assert.equal(back.origin + back.pathname, REDIRECT);
  assert.equal(back.searchParams.get('state'), 'st1');
  const tok = await postForm('/token', { grant_type: 'authorization_code', code: back.searchParams.get('code'), code_verifier: verifier, client_id, redirect_uri: REDIRECT });
  assert.equal(tok.status, 200);
  return { ...(await tok.json()), client_id };
}

let rpcId = 0;
async function mcp(token, method, params = {}) {
  const res = await fetch(base + '/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}`, 'MCP-Protocol-Version': '2025-06-18' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
  });
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json()).result;
}
const callTool = async (token, name, args) => mcp(token, 'tools/call', { name, arguments: args });

async function webSession(email = OWNER) {
  const login = await get('/login?return=/halt');
  const g = new URL(login.headers.get('location'));
  const cb = await get(`/oauth/google/callback?state=${g.searchParams.get('state')}&code=${encodeURIComponent(`${email}|${g.searchParams.get('nonce')}`)}`);
  const cookie = cb.headers.get('set-cookie');
  return { status: cb.status, cookie: cookie ? cookie.split(';')[0] : null };
}

describe('OAuth cho connector', () => {
  test('metadata công bố đủ endpoint', async () => {
    const r = await get('/.well-known/oauth-authorization-server');
    const m = await r.json();
    for (const k of ['authorization_endpoint', 'token_endpoint', 'registration_endpoint']) assert.ok(m[k], k);
    const pr = await (await get('/.well-known/oauth-protected-resource/mcp')).json();
    assert.equal(pr.resource, `${base}/mcp`);
  });
  test('/mcp không có token => 401 kèm chỉ dẫn metadata', async () => {
    const r = await fetch(base + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 401);
    assert.match(r.headers.get('www-authenticate') || '', /resource_metadata/);
  });
  test('email không nằm trong danh sách => access_denied, không cấp code', async () => {
    const r = await connectorToken('nguoila@example.com');
    assert.equal(r.error, 'access_denied');
  });
  test('token giả mạo / sai khoá => 401', async () => {
    const r = await fetch(base + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer abc.def' }, body: '{}' });
    assert.equal(r.status, 401);
  });
  test('refresh token xoay vòng: dùng lại token cũ bị từ chối', async () => {
    const t = await connectorToken();
    const r1 = await postForm('/token', { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: t.client_id });
    assert.equal(r1.status, 200);
    const r2 = await postForm('/token', { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: t.client_id });
    assert.equal(r2.status, 400);
  });
});

describe('Luồng plan → duyệt → apply qua HTTP', () => {
  test('đủ luồng, và không có tool nào tự duyệt hay dừng khẩn cấp', async () => {
    const t = await connectorToken();
    assert.equal(verifyToken(t.access_token, cfg.signingKey).sub, OWNER);

    const listed = (await mcp(t.access_token, 'tools/list')).tools;
    const tools = listed.map((x) => x.name);
    // Mô tả riêng của business (agent.json) được nối sau mô tả chung
    const postAds = listed.find((x) => x.name === 'plan_post_ads');
    assert.ok(postAds.description.endsWith(cfg.agent.tools.plan_post_ads), postAds.description);
    for (const n of ['get_rules', 'report', 'plan_set_budget', 'apply_plan', 'get_plan', 'review_spend']) assert.ok(tools.includes(n), n);
    assert.ok(!tools.some((n) => /approve|halt|panic|secret|duyet/i.test(n)), tools.join(','));

    const planned = await callTool(t.access_token, 'plan_set_budget', { adset_id: '555', amount_vnd: '1.100.000' });
    assert.ok(!planned.isError, planned.content[0].text);
    const planId = planned.content[0].text.match(/\/approve\/(pl_[A-Za-z0-9_]+)/)[1];

    const early = await callTool(t.access_token, 'apply_plan', { plan_id: planId });
    assert.equal(early.isError, true);
    assert.match(early.content[0].text, /NOT_APPROVED/);
    assert.equal(client.posts.length, 0);

    // Người duyệt trên web
    const noCookie = await get(`/approve/${planId}`);
    assert.equal(noCookie.status, 302);
    assert.match(noCookie.headers.get('location'), /^\/login\?return=/);
    const { cookie } = await webSession();
    const page = await (await get(`/approve/${planId}`, { Cookie: cookie })).text();
    assert.match(page, /1\.100\.000 ₫/);
    const csrf = page.match(/name="csrf" value="([^"]+)"/)[1];
    const sha = page.match(/name="sha256" value="([0-9a-f]{64})"/)[1];

    const badCsrf = await postForm(`/approve/${planId}`, { csrf: 'x', sha256: sha, decision: 'approve' }, { Cookie: cookie });
    assert.equal(badCsrf.status, 403);
    // "Duyệt và chạy": server apply ngay, không cần Claude gọi apply_plan
    const ok = await postForm(`/approve/${planId}`, { csrf, sha256: sha, decision: 'approve' }, { Cookie: cookie });
    assert.equal(ok.status, 303);
    assert.equal(ok.headers.get('location'), `/approve/${planId}?published=1`);
    assert.deepEqual(client.posts, [{ path: '/555', params: { daily_budget: '1100000' } }]);
    const done = await (await get(ok.headers.get('location'), { Cookie: cookie })).text();
    assert.match(done, /Your changes have been successfully published\./); // plan chỉ đổi ad set, không có tên campaign
    assert.ok(!/name="decision"/.test(done), 'màn hình thành công không còn nút');
    const rec = await store.getPlan(planId);
    assert.equal(rec.status, 'done');
    assert.equal(rec.apply_by, OWNER);
    assert.match(await (await get(`/approve/${planId}`, { Cookie: cookie })).text(), /Published 1\/1 changes/);

    // bấm hai lần (mạng chậm): không chạy lại
    const again = await postForm(`/approve/${planId}`, { csrf, sha256: sha, decision: 'approve' }, { Cookie: cookie });
    assert.equal(again.status, 303);
    assert.equal(client.posts.length, 1);

    // Claude đọc kết quả bằng get_plan; apply_plan lần nữa bị từ chối
    assert.match((await callTool(t.access_token, 'get_plan', { plan_id: planId })).content[0].text, /Xong/);
    const replay = await callTool(t.access_token, 'apply_plan', { plan_id: planId });
    assert.equal(replay.isError, true);
    assert.match(replay.content[0].text, /PLAN_STATE/);
    assert.equal(client.posts.length, 1);
  });

  test('duyệt lúc đang dừng khẩn cấp: plan được duyệt nhưng không chạy; tắt dừng rồi bấm Chạy', async () => {
    const t = await connectorToken();
    const { cookie } = await webSession();
    const planned = await callTool(t.access_token, 'plan_set_budget', { adset_id: '556', amount_vnd: 550000 });
    const planId = planned.content[0].text.match(/\/approve\/(pl_[A-Za-z0-9_]+)/)[1];
    const before = client.posts.length;
    await store.setHalt({ on: true, by: OWNER, reason: 'test' });

    const page = await (await get(`/approve/${planId}`, { Cookie: cookie })).text();
    const csrf = page.match(/name="csrf" value="([^"]+)"/)[1];
    const sha = page.match(/name="sha256" value="([0-9a-f]{64})"/)[1];
    const r = await postForm(`/approve/${planId}`, { csrf, sha256: sha, decision: 'approve' }, { Cookie: cookie });
    assert.equal(r.status, 409);
    assert.match(await r.text(), /Approved but not published[\s\S]*DỪNG KHẨN CẤP/);
    assert.equal(client.posts.length, before);
    assert.equal((await store.getPlan(planId)).status, 'approved');

    const p2 = await (await get(`/approve/${planId}`, { Cookie: cookie })).text();
    assert.match(p2, /EMERGENCY STOP is on/);
    assert.match(p2, /value="apply">Publish</);

    await store.setHalt({ on: false, by: OWNER });
    const run = await postForm(`/approve/${planId}`, { csrf, sha256: sha, decision: 'apply' }, { Cookie: cookie });
    assert.equal(run.status, 303);
    assert.equal(client.posts.length, before + 1);
    assert.equal((await store.getPlan(planId)).status, 'done');
  });

  test('trang plan chờ duyệt cho điện thoại, manifest và phiên 30 ngày', async () => {
    const t = await connectorToken();
    const { cookie } = await webSession();
    const login = await get('/login?return=/approve');
    const g = new URL(login.headers.get('location'));
    const cb = await get(`/oauth/google/callback?state=${g.searchParams.get('state')}&code=${encodeURIComponent(`${OWNER}|${g.searchParams.get('nonce')}`)}`);
    assert.match(cb.headers.get('set-cookie'), new RegExp(`Max-Age=${30 * 24 * 3600}`));

    const planned = await callTool(t.access_token, 'plan_set_status', { status: 'ACTIVE', ids: ['777'] });
    const planId = planned.content[0].text.match(/\/approve\/(pl_[A-Za-z0-9_]+)/)[1];
    // không có trang danh sách: /approve không lộ plan nào, chỉ hướng dẫn mở link riêng
    const list = await (await get('/approve', { Cookie: cookie })).text();
    assert.doesNotMatch(list, new RegExp(planId));
    assert.match(list, /own review link[\s\S]*5 minutes/);
    assert.match(list, /rel="manifest"/);
    const detail = await (await get(`/approve/${planId}`, { Cookie: cookie })).text();
    assert.match(detail, /class="bar"/);
    // phần đầu chung chỉ còn Tài khoản quảng cáo, rồi Campaign / Ad set / Ad; ngân sách nằm trong khung campaign, không còn phần Page
    const order = [...detail.matchAll(/class="(?:panel info info|panel tree sec|lvb lvb-\w+ sec)-(\w+)"/g)].map((m) => m[1]);
    assert.deepEqual(order, ['summary', 'account', 'campaign']);
    assert.match(detail, /sec-campaign"[\s\S]*op-budget[\s\S]*No budget found in the budget sheet/);
    assert.match(detail, new RegExp(`act_${cfg.accountId}`));
    assert.doesNotMatch(detail, /info-page|No new post in this plan/);
    // không còn phần đầu (dải môi trường, dòng tài khoản, tiêu đề plan) và link Dừng khẩn cấp; đồng hồ đếm ngược thay vào
    assert.doesNotMatch(detail, /class="envbar"|class="ctx"|href="\/halt"/);
    assert.match(detail, /id="cd" class="cd" data-exp="[^"]+">Expires in 0[45]:\d\d</);
    const csp = (await get(`/approve/${planId}`, { Cookie: cookie })).headers.get('content-security-policy');
    const nonce = csp.match(/script-src 'nonce-([^']+)'/)[1];
    assert.ok(!/unsafe-inline'[^;]*script|script-src[^;]*unsafe/.test(csp), 'không cho script inline tuỳ ý');
    assert.ok(nonce.length >= 16);
    // nút duyệt nằm cuối trang (trong main, sau mọi phần), không dính đáy
    assert.ok(detail.indexOf('<form class="bar"') > detail.indexOf('sec-ad"'));
    assert.ok(detail.indexOf('<form class="bar"') < detail.indexOf('</main>'));
    assert.doesNotMatch(planned.content[0].text, new RegExp(cfg.accountId), 'ID tài khoản không vào kết quả tool cho Claude');
    assert.match(detail, /value="approve">Publish</);
    assert.doesNotMatch(detail, /Defaults applied|SHA-256|Rule set|class="hint"/);
    assert.match(detail, /info-summary"><h2>Summary<\/h2>[\s\S]*Edited: 1 campaign \(status\)[\s\S]*<span>Request<\/span><code>pl_/);

    assert.equal((await get('/approve')).status, 302); // chưa đăng nhập
    const m = await get('/manifest.webmanifest');
    assert.equal(m.status, 200);
    assert.equal((await m.json()).start_url, '/approve');
    assert.equal((await get('/icon.svg')).status, 200);
    assert.equal((await get('/logo.png')).status, 404, 'không cấu hình logo => không có route logo, dùng biểu tượng mặc định');
    assert.match(list, /<img src="\/icon\.svg"/);
    assert.equal((await get('/')).headers.get('location'), '/approve');
  });

  test('người không được phép không vào được trang duyệt', async () => {
    const s = await webSession('nguoila@example.com');
    assert.equal(s.status, 403);
    assert.equal(s.cookie, null);
  });

  test('kill switch bật trên /halt => tool lập plan và apply bị chặn', async () => {
    const t = await connectorToken();
    const { cookie } = await webSession();
    const page = await (await get('/halt', { Cookie: cookie })).text();
    const csrf = page.match(/name="csrf" value="([^"]+)"/)[1];
    assert.equal((await postForm('/halt', { csrf, action: 'on', reason: 'test' }, { Cookie: cookie })).status, 303);
    const r = await callTool(t.access_token, 'plan_set_budget', { adset_id: '556', amount_vnd: 550000 });
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /DỪNG KHẨN CẤP/);
    const st = await callTool(t.access_token, 'get_status', {});
    assert.match(st.content[0].text, /ĐANG BẬT/);
    const csrf2 = (await (await get('/halt', { Cookie: cookie })).text()).match(/name="csrf" value="([^"]+)"/)[1];
    assert.equal((await postForm('/halt', { csrf: csrf2, action: 'off', confirm: 'yes' }, { Cookie: cookie })).status, 303);
    assert.equal((await store.getHalt()).on, false);
  });

  test('get_rules đọc được quy tắc KidsPlaza', async () => {
    const t = await connectorToken();
    const r = await callTool(t.access_token, 'get_rules', { topic: 'ad' });
    assert.match(r.content[0].text, /utm_source=\{\{site_source_name\}\}/);
    const bad = await callTool(t.access_token, 'get_rules', { topic: '../../CLAUDE' });
    assert.equal(bad.isError, true);
  });
});

describe('Màn hình Publish thành công', () => {
  test('lấy tên campaign mà plan tạo, sửa, hoặc thêm ad set vào', async () => {
    const { planCampaignNames } = await import('../src/web/pages.js');
    assert.deepEqual(planCampaignNames({ ops: [{ path: '/act_1/campaigns', params: { name: 'A' } }, { path: '/act_1/adsets', params: { name: 'x' } }] }), ['A']);
    assert.deepEqual(planCampaignNames({ ops: [{ path: '/9', target: { type: 'campaign', name: 'B' } }] }), ['B']);
    assert.deepEqual(planCampaignNames({ ops: [{ path: '/act_1/adsets', params: {} }], parent_campaign: { name: 'C' } }), ['C']);
    assert.deepEqual(planCampaignNames({ ops: [{ path: '/5', target: { type: 'adset' } }] }), []);
  });
});

describe('Plan ngân sách ghi sheet qua MCP và trang duyệt', () => {
  test('plan_budget_allocation → trang duyệt hiện bảng ô → Publish ghi sheet', async () => {
    const { parseBudgetSheet } = await import('../src/budget.js');
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { PATHS } = await import('../src/config.js');
    const { vnYm } = await import('../src/guard/index.js');
    const budgetSheet = parseBudgetSheet(JSON.parse(readFileSync(join(PATHS.rules, 'kids', 'marketing', 'budget-sheet.json'), 'utf8')));
    const { y, m } = vnYm(Date.now()); // tab tháng hiện tại theo giờ VN: test không phụ thuộc ngày chạy
    const mm = String(m).padStart(2, '0');
    const tab = `m${mm}${y}`;
    const head = ['budget_group', 'region', 'category_level_1', 'track', 'pillar', 'group', 'month', 'platform', 'objective', 'optimization', 'initial_budget', 'adjusted_budget', 'additional_budget'];
    const tabs = {
      [tab]: [head, ['KIDS', 'NAT', 'Fashion', 'Category', 'ThoiTrang', 'ThoiTrang', `${y}-${mm}`, 'Facebook', 'Engage', 'PPE', '', '', '']],
      budget_cap: [['month', 'budget_group', 'platform', 'cap_type', 'cap_budget'], [`${y}-${mm}`, 'KIDS', 'Facebook', 'initial', 5_000_000]],
    };
    const writes = [];
    const sheets = { read: async (t) => tabs[t] ?? null, write: async (u) => writes.push(u) };
    let srv;
    await new Promise((resolve) => {
      srv = createApp({ cfg, store, client, google: fakeGoogle() }).listen(0, resolve);
    });
    const port = srv.address().port;
    srv.close();
    const c2 = testConfig({ publicUrl: `http://localhost:${port}`, budgetSheet });
    await new Promise((resolve) => {
      srv = createApp({ cfg: c2, store, client: fakeClient(c2), google: fakeGoogle(), sheets }).listen(port, resolve);
    });
    const oldBase = base;
    base = c2.publicUrl;
    try {
      const t = await connectorToken();
      const planned = await callTool(t.access_token, 'plan_budget_allocation', { items: [{ row: 2, amount: 3_000_000 }] });
      assert.ok(!planned.isError, planned.content[0].text);
      assert.match(planned.content[0].text, new RegExp(`Sheet ngân sách ghi 1 ô \\(tab ${tab}\\)`));
      const planId = planned.content[0].text.match(/\/approve\/(pl_[A-Za-z0-9_]+)/)[1];
      const { cookie } = await webSession();
      const page = await (await get(`/approve/${planId}`, { Cookie: cookie })).text();
      assert.match(page, /Budget sheet · tab /);
      assert.match(page, /<td class="r chg">3\.000\.000 ₫<\/td>/);
      const csrf = page.match(/name="csrf" value="([^"]+)"/)[1];
      const sha = page.match(/name="sha256" value="([0-9a-f]{64})"/)[1];
      const ok = await postForm(`/approve/${planId}`, { csrf, sha256: sha, decision: 'approve' }, { Cookie: cookie });
      assert.equal(ok.status, 303);
      assert.deepEqual(writes, [[{ tab, a1: 'K2', value: 3_000_000 }]]);
      assert.equal((await store.getPlan(planId)).status, 'done');
      assert.match(await (await get(`/approve/${planId}`, { Cookie: cookie })).text(), /Published 1\/1 changes to the budget sheet/);
      const report = await callTool(t.access_token, 'report_budget', {});
      assert.ok(!report.isError, report.content[0].text);
    } finally {
      base = oldBase;
      srv.close();
    }
  });
});
