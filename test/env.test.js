// Ngữ cảnh triển khai (COMPANY / PROJECT / DEPARTMENT / ACCOUNT): tên tài nguyên, rule của tài khoản, nhãn [TEST] — KHÔNG gọi Meta hay Google.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { buildConfig, checkEnvironment, PATHS } from '../src/config.js';
import { readDeployment, secretName, serviceName, firestoreDatabase, rulePaths, SECRETS } from '../src/deployment.js';
import { loadPages, loadAdDefaults, loadAccount, parseAccount } from '../src/pages.js';
import { getRules, listRuleTopics } from '../src/core/readers.js';
import { envBanner, instructions } from '../src/mcp/server.js';
import { createApp } from '../src/app.js';
import { createMemoryStore } from '../src/store/memory.js';
import { sessionCookie, SESSION_COOKIE } from '../src/web/pages.js';
import { testConfig, fakeClient, fakeGoogle } from './helpers.js';

const DEP = { COMPANY: 'kids', PROJECT: 'mcp-test-project', DEPARTMENT: 'marketing', ACCOUNT: 'main' };
const ENV = { ...DEP, PUBLIC_URL: 'https://x.run.app', ALLOWED_EMAILS: 'a@example.com' };
const SECRET_VALUES = { META_ACCESS_TOKEN: 't'.repeat(20), META_AD_ACCOUNT_ID: '111222333', OAUTH_SIGNING_KEY: 's'.repeat(40) };
const accountDir = (a) => join(PATHS.rules, 'kids', 'marketing', 'accounts', a);

describe('Ngữ cảnh triển khai', () => {
  test('đủ bốn biến, tên tài nguyên ghép đúng quy ước', () => {
    const d = readDeployment(DEP);
    assert.equal(secretName(d, 'BUDGET_SHEET_ID'), 'kids_secret_marketing_budget_account_id_main');
    assert.equal(secretName(d, 'META_ACCESS_TOKEN'), 'kids_secret_marketing_facebook_token_access_main');
    assert.equal(serviceName(d), 'kids-service-mcp-facebook-ads-marketing-main');
    assert.equal(firestoreDatabase(d), 'kids-firestore-mcp-facebook-ads-marketing-main');
    assert.equal(rulePaths(PATHS.rules, d).accountDir, accountDir('main'));
    for (const k of Object.keys(SECRETS)) assert.match(secretName(d, k), /^kids_secret_marketing_[a-z_]+_main$/);
    // Đúng 7 phần như các repo ETL: {COMPANY}_secret_{DEPARTMENT}_{nền tảng}_{trường 1}_{trường 2}_{ACCOUNT}
    for (const k of Object.keys(SECRETS)) assert.equal(secretName(d, k).split('_').length, 7, secretName(d, k));
    assert.equal(secretName(d, 'META_ACCESS_TOKEN'), 'kids_secret_marketing_facebook_token_access_main');
    assert.equal(secretName(d, 'GOOGLE_OAUTH_CLIENT_SECRET'), 'kids_secret_marketing_facebook_oauth_client_main');
  });
  test('thiếu hoặc sai biến => từ chối khởi động', () => {
    for (const k of Object.keys(DEP)) assert.throws(() => readDeployment({ ...DEP, [k]: '' }), new RegExp(k));
    assert.throws(() => readDeployment({ ...DEP, COMPANY: 'Kids' }), /COMPANY/);
    assert.throws(() => readDeployment({ ...DEP, ACCOUNT: '../main' }), /ACCOUNT/);
    assert.throws(() => readDeployment({ ...DEP, DEPARTMENT: 'mar_keting' }), /DEPARTMENT/);
    assert.throws(() => readDeployment({ ...DEP, DEPARTMENT: 'a'.repeat(30) }), /dài quá/);
  });
  test('trên Cloud Run: tên service phải khớp bộ biến', () => {
    assert.equal(checkEnvironment({ ...DEP, K_SERVICE: 'kids-service-mcp-facebook-ads-marketing-main' }).account, 'main');
    assert.throws(() => checkEnvironment({ ...DEP, K_SERVICE: 'kids-service-mcp-facebook-ads-marketing-test' }), /không khớp/);
    assert.throws(() => checkEnvironment({ ...DEP, ACCOUNT: 'test', K_SERVICE: 'kids-service-mcp-facebook-ads-marketing-main' }), /không khớp/);
    assert.throws(() => buildConfig(SECRET_VALUES, { ...ENV, K_SERVICE: 'meta-ads-agent' }), /Từ chối khởi động/);
  });
  test('ACCOUNT chưa có thư mục rule => từ chối khởi động', () => {
    assert.throws(() => buildConfig(SECRET_VALUES, { ...ENV, ACCOUNT: 'khongco' }), /accounts\/khongco/);
  });
});

describe('Tài khoản main', () => {
  test('main: prod, đọc rule của KidsPlaza thật', () => {
    const c = buildConfig(SECRET_VALUES, ENV);
    assert.equal(c.environment, 'prod');
    assert.ok(c.pages.list.some((p) => p.alias === 'kidsplaza'));
    assert.ok(c.adDefaults.trackingSpecs);
  });
  test('main mở như tài khoản test cũ thêm Promotion: tạo mới trong Category, HeroSKU, Local, Promotion; được bật qua plan', () => {
    const c = buildConfig(SECRET_VALUES, ENV);
    assert.equal(c.allowCreate, true);
    assert.equal(c.allowActivate, true);
    assert.equal(c.createStatus, 'ACTIVE', 'prod: tạo mới ở ACTIVE (người dùng chốt 2026-12-25)');
    assert.deepEqual(c.accountTracks, ['Category', 'HeroSKU', 'Local', 'Promotion']);
    assert.ok(c.postAds, 'có post-ads.json');
    assert.ok(c.budgetSheet, 'có budget-sheet.json');
  });
  test('không còn tài khoản test trong rule', () => {
    assert.throws(() => buildConfig(SECRET_VALUES, { ...ENV, ACCOUNT: 'test' }), /accounts\/test/);
  });
  test('account.json sai => từ chối', () => {
    assert.throws(() => parseAccount({ environment: 'staging', label: 'x' }), /environment/);
    assert.throws(() => parseAccount({ environment: 'prod', label: '' }), /label/);
    assert.equal(parseAccount({ environment: 'test', label: 'x' }).environment, 'test');
  });
});

describe('Nhãn ngữ cảnh', () => {
  test('test có nhãn [TEST], prod không có', () => {
    assert.match(envBanner({ environment: 'test', accountLabel: 'BM dự phòng' }), /\[TEST\].*BM dự phòng/);
    assert.equal(envBanner({ environment: 'prod' }), '');
  });
  test('hướng dẫn gửi Claude nêu ngữ cảnh cố định, người dùng không cần nói trong chat', () => {
    const t = instructions(testConfig());
    assert.match(t, /kids · marketing · main/);
    assert.match(t, /không đổi được qua chat/);
  });
  test('get_rules trả file riêng của tài khoản đang chạy', () => {
    const rules = rulePaths(PATHS.rules, readDeployment(DEP));
    assert.match(getRules(rules, 'pages.json'), /kidsplaza/);
    assert.ok(loadAdDefaults(accountDir('main')).trackingSpecs);
    assert.ok(listRuleTopics(rules).includes('account.json'));
  });
});

describe('Trang duyệt', () => {
  async function approvePage(over) {
    const cfg = testConfig({ publicUrl: 'http://localhost', ...over });
    const server = createApp({ cfg, store: createMemoryStore(), client: fakeClient(cfg), google: fakeGoogle() }).listen(0);
    await new Promise((r) => server.once('listening', r));
    try {
      const cookie = `${SESSION_COOKIE}=${encodeURIComponent(sessionCookie(cfg, 'owner@example.com'))}`;
      return await (await fetch(`http://localhost:${server.address().port}/approve`, { headers: { Cookie: cookie } })).text();
    } finally {
      server.close();
    }
  }
  test('SESSION_TTL_DAYS: phiên quá số ngày kể từ lúc đăng nhập => phải đăng nhập lại, kể cả phiên cấp trước khi hạ số ngày', async () => {
    const cfg = testConfig({ publicUrl: 'http://localhost', sessionTtlDays: 30 });
    const real = Date.now;
    let cookieOld;
    try {
      Date.now = () => real() - 10 * 86_400_000; // đăng nhập 10 ngày trước
      cookieOld = sessionCookie(cfg, 'owner@example.com');
    } finally {
      Date.now = real;
    }
    const server = createApp({ cfg: { ...cfg, sessionTtlDays: 7 }, store: createMemoryStore(), client: fakeClient(cfg), google: fakeGoogle() }).listen(0);
    await new Promise((r) => server.once('listening', r));
    try {
      const url = `http://localhost:${server.address().port}/approve`;
      const get = (c) => fetch(url, { redirect: 'manual', headers: { Cookie: `${SESSION_COOKIE}=${encodeURIComponent(c)}` } });
      assert.equal((await get(cookieOld)).status, 302);
      assert.equal((await get(sessionCookie(cfg, 'owner@example.com'))).status, 200);
    } finally {
      server.close();
    }
  });
  test('test: dải cảnh báo [TEST], tiêu đề có [TEST], ghi tài khoản', async () => {
    const html = await approvePage({ environment: 'test', label: 'kids · marketing · test', accountLabel: 'BM dự phòng' });
    assert.match(html, /<title>\[TEST\]/);
    assert.match(html, /class="envbar"><b>\[TEST\]<\/b>/);
    assert.match(html, /Ad account: <b>kids · marketing · test<\/b> · BM dự phòng/);
  });
  test('prod: không có nhãn [TEST], vẫn ghi tài khoản', async () => {
    const html = await approvePage({});
    assert.doesNotMatch(html, /\[TEST\]/);
    assert.match(html, /Ad account: <b>kids · marketing · main<\/b>/);
  });
});

describe('Tài khoản allow_activate = false không bật được gì', () => {
  test('account.json: main = true; thiếu cờ => false', () => {
    assert.equal(loadAccount(accountDir('main')).allowActivate, true);
    assert.equal(parseAccount({ environment: 'prod', label: 'x' }).allowActivate, false);
    assert.throws(() => parseAccount({ environment: 'prod', label: 'x', allow_activate: 'yes' }), /allow_activate/);
  });
  test('plan bật campaign ở tài khoản allow_activate = false bị từ chối ngay lúc lập plan', async () => {
    const { buildSetStatusPlan } = await import('../src/core/plans.js');
    const cfg = testConfig({ environment: 'test', allowActivate: false });
    await assert.rejects(buildSetStatusPlan(fakeClient(cfg), cfg, 'ACTIVE', ['777']), (e) => e.code === 'ACTIVATE_DISABLED');
    await assert.doesNotReject(buildSetStatusPlan(fakeClient(cfg), cfg, 'PAUSED', ['777']));
  });
});
