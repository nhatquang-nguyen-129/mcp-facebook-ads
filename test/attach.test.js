// Gắn bài vào ad set có sẵn chưa có ad (plan_post_ads với adset_id) — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildAttachPostPlan } from '../src/core/postads.js';
import { planHtmlSections } from '../src/core/render.js';
import { createMemoryStore } from '../src/store/memory.js';
import { savePlan, approvePlan } from '../src/core/plans.js';
import { applyPlan } from '../src/core/apply.js';
import { GuardError } from '../src/guard/index.js';
import { testConfig, fakeClient, CAT, LOCAL } from './helpers.js';

const NOON = Date.parse('2026-12-15T03:00:00Z');
const ADSET_NAME = 'NAT|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal';
const POSTS = {
  '999888_1': { id: '999888_1', from: { id: '999888', name: 'KidsPlaza.vn' }, is_published: true, attachments: { data: [{ media_type: 'photo' }] } },
  '777666_3': { id: '777666_3', from: { id: '777666', name: 'Vệ tinh A' }, is_published: true },
};

function setup({ adsetOver = {}, ads = {}, campaignName = CAT } = {}) {
  const cfg = testConfig({ allowCreate: true });
  const base = fakeClient(cfg, {
    900: { id: '900', type: 'adset', name: ADSET_NAME, account_id: cfg.accountId, status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: '400000', campaign_id: '777', campaign_name: campaignName, ...adsetOver },
    777: { id: '777', type: 'campaign', name: campaignName, account_id: cfg.accountId, status: 'ACTIVE' },
  });
  const client = {
    ...base,
    async get(path, params) {
      if (/post_id/.test(params?.fields ?? '')) throw new Error('(#100) nonexisting field (post_id)');
      const p = POSTS[path.slice(1)];
      if (!p) throw new Error('không có bài');
      return p;
    },
    async getAll(path) {
      const m = path.match(/^\/(\d+)\/ads$/);
      if (m) return ads[m[1]] ?? [];
      return base.getAll(path);
    },
  };
  return { cfg, client };
}

const build = (s, over = {}) => buildAttachPostPlan(s.client, s.cfg, { post: '999888_1', adsetId: '900', now: NOON, ...over });

describe('Gắn bài vào ad set có sẵn chưa có ad', () => {
  test('chỉ tạo creative + ad vào đúng ad set, không đụng ad set', async () => {
    const plan = await build(setup());
    assert.deepEqual(plan.ops.map((o) => o.path.split('/').pop()), ['adcreatives', 'ads']);
    const ad = plan.ops[1];
    assert.equal(ad.params.adset_id, '900');
    assert.equal(ad.params.creative.creative_id, '$ref:creative');
    assert.equal(ad.params.name, '[AI] Ad');
    assert.equal(plan.ops[0].params.object_story_id, '999888_1');
    assert.match(plan.summary ?? plan.description ?? '', /ad set có sẵn/);
    assert.ok(plan.notes.some((n) => /giữ nguyên/.test(n)));
  });
  test('không gắn bài vào ad set của camp Reach · StoreSet (camp tạo tay)', async () => {
    const store = 'Reach|KIDS|NAT|Nutrition|2026|Dec|StoreSet|Category|SuaBot|SuaBot';
    await assert.rejects(build(setup({ campaignName: store })), (e) => e.code === 'MANUAL_ONLY');
  });
  test('trang duyệt: ad set hiện là Already exists, ad nằm dưới nó', async () => {
    const html = planHtmlSections(await build(setup()));
    assert.match(html, /Already exists[\s\S]*ID 900/);
    assert.match(html, new RegExp(ADSET_NAME.replace(/\|/g, '\\|')));
  });
  test('ad set đã có ad => từ chối', async () => {
    await assert.rejects(build(setup({ ads: { 900: [{ id: 'a1' }] } })), (e) => e instanceof GuardError && e.code === 'ONE_AD_PER_ADSET');
  });
  test('ad set tài khoản khác, đã xoá, hoặc không phải ad set => từ chối', async () => {
    await assert.rejects(build(setup({ adsetOver: { account_id: '999' } })), /tài khoản quảng cáo khác/);
    await assert.rejects(build(setup({ adsetOver: { effective_status: 'DELETED' } })), /DELETED/);
    await assert.rejects(build(setup(), { adsetId: '777' }), /không phải ad set/);
  });
  test('bài không được chạy cho campaign của ad set => từ chối', async () => {
    await assert.rejects(build(setup(), { post: '777666_3' }), /KHÔNG ĐƯỢC CHẠY/);
    await assert.rejects(build(setup({ campaignName: LOCAL })), /KHÔNG ĐƯỢC CHẠY|OUT_OF_SCOPE|track/);
  });
  test('ad set đang tắt: cảnh báo ad chỉ chạy khi bật ad set', async () => {
    const s = setup({ adsetOver: { status: 'PAUSED', effective_status: 'PAUSED' } });
    s.cfg = { ...s.cfg, createStatus: 'ACTIVE' };
    const plan = await build(s);
    assert.equal(plan.ops[1].params.status, 'ACTIVE');
    assert.ok(plan.warnings.some((w) => /PAUSED/.test(w)));
  });
  test('tài khoản chưa cho tạo mới => từ chối', async () => {
    const s = setup();
    s.cfg = { ...s.cfg, allowCreate: false };
    await assert.rejects(build(s), (e) => e.code === 'OUT_OF_SCOPE');
  });
  test('chạy: preflight đếm lại số ad; ad set có ad từ lúc lập plan => không gửi gì', async () => {
    const ads = {};
    const s = setup({ ads });
    const store = createMemoryStore();
    const rec = await savePlan(store, s.cfg, await build(s), { requestedBy: 'owner@example.com' });
    await approvePlan(store, rec.plan_id, { by: 'owner@example.com', sha256: rec.sha256 });
    ads['900'] = [{ id: 'tay' }]; // người dùng tự thêm ad trước khi duyệt
    await assert.rejects(applyPlan(store, s.client, s.cfg, rec.plan_id), /đã có 1 ad/);
    assert.equal(s.client.posts.length, 0);
  });
  test('chạy: ad set vẫn trống => tạo creative rồi ad vào ad set có sẵn', async () => {
    const s = setup();
    const store = createMemoryStore();
    const rec = await savePlan(store, s.cfg, await build(s, { now: Date.now() }), { requestedBy: 'owner@example.com' });
    await approvePlan(store, rec.plan_id, { by: 'owner@example.com', sha256: rec.sha256 });
    const r = await applyPlan(store, s.client, s.cfg, rec.plan_id);
    assert.equal(r.ok, true);
    assert.deepEqual(s.client.posts.map((p) => p.path.split('/').pop()), ['adcreatives', 'ads']);
    assert.equal(s.client.posts[1].params.adset_id, '900');
  });
});
