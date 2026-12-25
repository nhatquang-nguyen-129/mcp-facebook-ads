// Trạng thái khi tạo mới theo account.json create_status (prod KidsPlaza: ACTIVE, người dùng chốt 2026-12-25) — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPostAdsPlan } from '../src/core/postads.js';
import { parsePostAds } from '../src/postads-config.js';
import { parseAccount } from '../src/pages.js';
import { guardConfig, PATHS } from '../src/config.js';
import { assertWriteAllowed } from '../src/guard/index.js';
import { testConfig, CAT } from './helpers.js';

const DIR = join(PATHS.rules, 'kids', 'marketing');
function postAds() {
  const j = JSON.parse(readFileSync(join(DIR, 'post-ads.json'), 'utf8'));
  let n = 1000;
  for (const [region, list] of Object.entries(j.provinces)) {
    if (region.startsWith('_')) continue;
    for (const p of list) p.key = String(++n);
  }
  return parsePostAds(j);
}
const NOON = Date.parse('2026-12-15T03:00:00Z'); // 10:00 giờ VN
const ADSET = 'NAT|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal';
const POST = { id: '999888_1', from: { id: '999888', name: 'KidsPlaza.vn' }, is_published: true, attachments: { data: [{ media_type: 'photo' }] } };

function setup({ campaigns = [], over = {} } = {}) {
  const cfg = testConfig({ allowCreate: true, postAds: postAds(), ...over });
  const client = {
    async get() { return POST; },
    async getAll() { return campaigns; },
    async fetchTarget(id) { return { ...campaigns.find((x) => x.id === String(id)), type: 'campaign', account_id: cfg.accountId }; },
  };
  return { cfg, client };
}
const build = (s) => buildPostAdsPlan(s.client, s.cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, noBudgetRowConfirmed: true, now: NOON });
const statuses = (plan) => plan.ops.filter((o) => !o.path.endsWith('/adcreatives')).map((o) => o.params.status);

describe('account.json create_status', () => {
  test('mặc định PAUSED; chỉ nhận PAUSED / ACTIVE; ACTIVE cần allow_activate', () => {
    assert.equal(parseAccount({ environment: 'prod', label: 'x' }).createStatus, 'PAUSED');
    assert.equal(parseAccount({ environment: 'prod', label: 'x', allow_activate: true, create_status: 'ACTIVE' }).createStatus, 'ACTIVE');
    assert.throws(() => parseAccount({ environment: 'prod', label: 'x', allow_activate: true, create_status: 'active' }), /create_status/);
    assert.throws(() => parseAccount({ environment: 'prod', label: 'x', create_status: 'ACTIVE' }), /allow_activate/);
  });
  test('guardConfig chỉ bật createActive khi cả create_status ACTIVE và allow_activate', () => {
    assert.equal(guardConfig(testConfig()).createActive, false);
    assert.equal(guardConfig(testConfig({ createStatus: 'ACTIVE' })).createActive, true);
    assert.equal(guardConfig(testConfig({ createStatus: 'ACTIVE', allowActivate: false })).createActive, false);
  });
});

describe('guard: tạo mới ở ACTIVE', () => {
  const NOW = NOON;
  const g = (over) => guardConfig(testConfig({ allowCreate: true, ...over }));
  const create = (cfg, status) => assertWriteAllowed({ method: 'POST', path: `/act_${cfg.accountId}/campaigns`, params: { name: CAT, objective: 'OUTCOME_ENGAGEMENT', special_ad_categories: [], status } }, { config: cfg, now: NOW });
  test('mặc định: ACTIVE bị chặn CREATE_NOT_PAUSED', () => {
    assert.throws(() => create(g(), 'ACTIVE'), (e) => e.code === 'CREATE_NOT_PAUSED');
  });
  test('create_status ACTIVE: ACTIVE và PAUSED đều qua; trạng thái khác hay thiếu vẫn bị chặn', () => {
    const cfg = g({ createStatus: 'ACTIVE' });
    assert.doesNotThrow(() => create(cfg, 'ACTIVE'));
    assert.doesNotThrow(() => create(cfg, 'PAUSED'));
    assert.throws(() => create(cfg, 'ARCHIVED'), (e) => e.code === 'CREATE_NOT_PAUSED');
    assert.throws(() => create(cfg, undefined), (e) => e.code === 'CREATE_NOT_PAUSED');
  });
  test('cờ createActive mà allowActivate false (cấu hình sai) => vẫn chặn', () => {
    const cfg = { ...g({ createStatus: 'ACTIVE' }), allowActivate: false };
    assert.throws(() => create(cfg, 'ACTIVE'), (e) => e.code === 'CREATE_NOT_PAUSED');
  });
});

describe('plan_post_ads theo create_status', () => {
  test('mặc định: campaign, ad set, ad đều PAUSED', async () => {
    const plan = await build(setup());
    assert.deepEqual(statuses(plan), ['PAUSED', 'PAUSED', 'PAUSED']);
    assert.match(plan.description, /tất cả PAUSED/);
  });
  test('ACTIVE: campaign, ad set, ad tạo ACTIVE, creative không có status, bảng ghi ACTIVE', async () => {
    const plan = await build(setup({ over: { createStatus: 'ACTIVE' } }));
    assert.deepEqual(statuses(plan), ['ACTIVE', 'ACTIVE', 'ACTIVE']);
    assert.ok(!('status' in plan.ops.find((o) => o.path.endsWith('/adcreatives')).params));
    assert.match(plan.description, /tất cả ACTIVE/);
    assert.equal(plan.ops[0].summary.new, 'ACTIVE');
    assert.match(plan.ops[1].summary.note, /chạy ngay khi duyệt/);
  });
  test('ACTIVE, camp có sẵn đang tắt: không bật camp, chỉ cảnh báo', async () => {
    const plan = await build(setup({ campaigns: [{ id: '777', name: CAT, objective: 'OUTCOME_ENGAGEMENT', status: 'PAUSED', effective_status: 'PAUSED' }], over: { createStatus: 'ACTIVE' } }));
    assert.deepEqual(plan.ops.map((o) => o.path.split('/').pop()), ['adsets', 'adcreatives', 'ads']);
    assert.ok(!plan.ops.some((o) => o.path === '/777'), 'không có thao tác bật camp 777');
    assert.deepEqual(statuses(plan), ['ACTIVE', 'ACTIVE']);
    assert.ok(plan.warnings.some((w) => /777.*PAUSED.*chưa chạy/.test(w)));
  });
  test('ACTIVE, camp có sẵn đang bật: không cảnh báo trạng thái camp', async () => {
    const plan = await build(setup({ campaigns: [{ id: '777', name: CAT, objective: 'OUTCOME_ENGAGEMENT', status: 'ACTIVE', effective_status: 'ACTIVE' }], over: { createStatus: 'ACTIVE' } }));
    assert.ok(!plan.warnings.some((w) => /chưa chạy/.test(w)));
  });
});
