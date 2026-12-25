// Phạm vi agent giai đoạn 1: chỉ campaign track = Category, ngân sách ngày ở ad set — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { assertWriteAllowed, campaignTrack, AGENT_SCOPE, GuardError } from '../src/guard/index.js';
import { guardConfig } from '../src/config.js';
import { createClient } from '../src/meta.js';
import { TEST_POSTADS, TEST_NAME_SHAPE } from './helpers.js';

const CFG = guardConfig({ accountId: '111222333', maxDailyBudget: 2_000_000, maxStepPct: 20, namePrefix: '[AI]', allowActivate: true, accountTracks: ['Category'], postAds: TEST_POSTADS });
const CAT = 'Engage|KIDS|NAT|Nutrition|2026|12|PPE|Category|SuaBot|SuaBot';
const LOCAL = 'Engage|KIDS|SOU|Nutrition|2026|12|PPE|Local|HoChiMinh|SuaBot';
const camp = (name, over = {}) => ({ id: '555', type: 'campaign', name, account_id: '111222333', daily_budget: '1000000', ...over });
const adset = (campaign_name, over = {}) => camp('tên ad set bất kỳ', { type: 'adset', campaign_name, ...over });
const update = (target, params, extra = {}) => assertWriteAllowed({ method: 'POST', path: '/555', params }, { config: CFG, target, ...extra });
const rejects = (fn, code = 'OUT_OF_SCOPE') => assert.throws(fn, (e) => e instanceof GuardError && e.code === code);

describe('Phạm vi agent', () => {
  test('scope lấy track từ account.json và cấu trúc tên campaign từ post-ads.json, field theo AGENT_SCOPE', () => {
    assert.deepEqual(CFG.scope.tracks, ['Category']);
    assert.deepEqual(CFG.scope.name, TEST_NAME_SHAPE);
    assert.deepEqual(CFG.scope.fields, AGENT_SCOPE.fields);
  });
  test('code không gắn cứng track nào: thiếu account.json tracks hoặc cấu trúc tên => chặn mọi thao tác theo track', () => {
    assert.deepEqual(AGENT_SCOPE.tracks, []);
    const noTracks = guardConfig({ accountId: '111222333', maxDailyBudget: 2_000_000, maxStepPct: 20, namePrefix: '[AI]', allowActivate: true, postAds: TEST_POSTADS });
    assert.throws(() => assertWriteAllowed({ method: 'POST', path: '/555', params: { status: 'ACTIVE' } }, { config: noTracks, target: camp(CAT) }), (e) => e.code === 'OUT_OF_SCOPE' && /account\.json tracks/.test(e.message));
    const noShape = guardConfig({ accountId: '111222333', maxDailyBudget: 2_000_000, maxStepPct: 20, namePrefix: '[AI]', allowActivate: true, accountTracks: ['Category'] });
    assert.throws(() => assertWriteAllowed({ method: 'POST', path: '/555', params: { status: 'ACTIVE' } }, { config: noShape, target: camp(CAT) }), (e) => e.code === 'OUT_OF_SCOPE' && /campaign_name/.test(e.message));
  });
  test('đọc track theo cấu trúc tên của business, có / không có đuôi cũ', () => {
    assert.equal(campaignTrack(CAT, TEST_NAME_SHAPE), 'Category');
    assert.equal(campaignTrack(CAT + '|AI', TEST_NAME_SHAPE), 'Category');
    assert.equal(campaignTrack(CAT), null, 'không có cấu trúc tên => không đoán');
    assert.equal(campaignTrack(CAT + '|AI', { ...TEST_NAME_SHAPE, legacySuffix: null }), null);
    for (const n of [undefined, '', '[AI] ' + CAT, CAT + '|ai', CAT + '|AI|v2', CAT.replace('|Nutrition', ''), CAT.replaceAll('|', ' | ')]) assert.equal(campaignTrack(n, TEST_NAME_SHAPE), null);
    // Business khác: 6 thành phần, track ở vị trí 2.
    assert.equal(campaignTrack('Reach|VN|Brand|2027|Jan|X', { segments: 6, track: 2, pillar: 5 }), 'Brand');
  });
  test('camp Category: bật/tắt campaign, đổi ngân sách ngày của ad set được', () => {
    for (const n of [CAT, CAT + '|AI']) {
      assert.doesNotThrow(() => update(camp(n), { status: 'ACTIVE' }));
      assert.doesNotThrow(() => update(adset(n), { daily_budget: 1_200_000 }));
    }
  });
  test('ngân sách ở campaign và lifetime_budget bị chặn', () => {
    rejects(() => update(camp(CAT), { daily_budget: 1_000_000 }));
    rejects(() => update(adset(CAT), { lifetime_budget: 1_000_000 }));
  });
  test('ad set thuộc camp track khác, hoặc không rõ camp, bị chặn', () => {
    for (const n of [LOCAL, 'Camp cũ', undefined]) rejects(() => update(adset(n), { daily_budget: 1_000_000 }));
  });
  test('trần và bước ngân sách vẫn áp dụng', () => {
    rejects(() => update(adset(CAT), { daily_budget: 1_300_000 }), 'BUDGET_STEP');
    rejects(() => update(adset(CAT, { daily_budget: '1900000' }), { daily_budget: 2_100_000 }), 'BUDGET_CAP');
  });
  test('fetchTarget trả tên campaign chứa ad set (fetch giả, không gọi mạng)', async (t) => {
    t.mock.method(globalThis, 'fetch', async (url) => {
      const meta = String(url).includes('metadata=1');
      const body = meta ? { id: '555', name: 'x', account_id: '111222333', metadata: { type: 'adset' } } : { id: '555', status: 'ACTIVE', daily_budget: '1000000', campaign: { id: '9', name: CAT } };
      return new Response(JSON.stringify(body));
    });
    const target = await createClient({ apiVersion: 'v24.0', token: 'gia' }).fetchTarget('555');
    assert.equal(target.campaign_name, CAT);
    assert.equal(target.campaign, undefined);
  });
  test('track khác, sai hoa thường, tên sai quy ước bị chặn', () => {
    for (const n of [LOCAL, CAT.replace('Category', 'category'), 'Camp ngành hàng Category', undefined]) rejects(() => update(camp(n), { status: 'PAUSED' }));
  });
  test('Category nằm sai vị trí không được tính', () => rejects(() => update(camp('Engage|KIDS|NAT|Nutrition|2026|12|PPE|Local|Category|Category'), { status: 'PAUSED' })));
  test('không đổi tên camp ra ngoài phạm vi', () => rejects(() => update(camp(CAT), { name: LOCAL })));
  test('thao tác khác trên ad set và mọi thao tác trên ad chưa mở', () => {
    for (const p of [{ status: 'PAUSED' }, { name: 'x' }, { targeting: {} }, { bid_amount: 1000 }]) rejects(() => update(adset(CAT), p));
    rejects(() => update(adset(CAT, { type: 'ad' }), { status: 'PAUSED' }));
  });
  test('tạo mới chưa mở, kể cả camp Category', () => {
    for (const edge of ['campaigns', 'adsets', 'ads', 'adcreatives']) {
      rejects(() => assertWriteAllowed({ method: 'POST', path: `/act_111222333/${edge}`, params: { name: '[AI] x', status: 'PAUSED' } }, { config: CFG }));
    }
  });
  test('thiếu scope => từ chối', () => rejects(() => assertWriteAllowed({ method: 'POST', path: '/555', params: { status: 'PAUSED' } }, { config: { ...CFG, scope: undefined }, target: camp(CAT) }), 'CONFIG'));
  test('emergency chỉ mở cho việc TẮT ad hoặc campaign', () => {
    const e = { emergency: true };
    assert.doesNotThrow(() => update(camp('[AI] cũ'), { status: 'PAUSED' }, e));
    assert.doesNotThrow(() => update(camp('[AI] ad', { type: 'ad', campaign_name: LOCAL }), { status: 'PAUSED' }, e));
    rejects(() => update(camp(LOCAL), { status: 'ACTIVE' }, e));
    rejects(() => update(camp('[AI] ad', { type: 'ad', campaign_name: LOCAL }), { status: 'ACTIVE' }, e));
    rejects(() => update(camp(LOCAL), { status: 'PAUSED', daily_budget: 1_000_000 }, e));
    rejects(() => update(camp(LOCAL, { type: 'adset' }), { status: 'PAUSED' }, e));
  });
  test('không có cờ emergency thì tắt ad ngoài phạm vi vẫn bị chặn', () => {
    rejects(() => update(camp('[AI] ad', { type: 'ad', campaign_name: LOCAL }), { status: 'PAUSED' }));
  });
});

describe('Meta client asPage', () => {
  test('lấy Page token một lần, chỉ dùng để đọc, che token trong lỗi (fetch giả)', async (t) => {
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      const auth = opts.headers.Authorization;
      calls.push([String(url).replace(/\?.*/, ''), auth]);
      const json = String(url).includes('fields=access_token')
        ? { id: '123', access_token: 'PAGE_TOKEN_SECRET_123' }
        : String(url).includes('/123_2')
          ? { error: { message: 'loi token PAGE_TOKEN_SECRET_123', code: 100 } }
          : { id: '123_1' };
      return { ok: !json.error, status: json.error ? 400 : 200, text: async () => JSON.stringify(json) };
    });
    const client = createClient({ apiVersion: 'v24.0', token: 'SYSTEM_TOKEN_GIA' });
    const page = await client.asPage('123');
    assert.deepEqual(Object.keys(page).sort(), ['get', 'getAll']);
    await page.get('/123_1', { fields: 'id' });
    await (await client.asPage('123')).get('/123_1');
    assert.deepEqual(calls.map((c) => c[1]), ['Bearer SYSTEM_TOKEN_GIA', 'Bearer PAGE_TOKEN_SECRET_123', 'Bearer PAGE_TOKEN_SECRET_123']);
    await assert.rejects(page.get('/123_2'), (e) => !e.message.includes('PAGE_TOKEN_SECRET_123'));
    await assert.rejects(client.asPage('abc'), /không hợp lệ/);
  });

  test('Page không trả access_token: báo gán Page cho system user', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ id: '124' }) }));
    await assert.rejects(createClient({ apiVersion: 'v24.0', token: 'x' }).asPage('124'), /gán Page này cho system user/);
  });
});
