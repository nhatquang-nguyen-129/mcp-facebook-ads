// Một lần đề xuất = một link: gộp plan (src/core/combine.js), plan_post_ads nhiều bài (buildPostAdsBatch).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../src/store/memory.js';
import { buildSetBudgetPlan, savePlan, approvePlan, STATUS } from '../src/core/plans.js';
import { applyPlan } from '../src/core/apply.js';
import { mergePlans, loadPlansToCombine, cancelMerged } from '../src/core/combine.js';
import { planMarkdown } from '../src/core/render.js';
import { testConfig, fakeClient } from './helpers.js';

const OWNER = 'owner@example.com';
const sheetOp = (row, column, old, value) => ({ method: 'SHEET', path: `sheet:m122026!P${row}`, params: { tab: 'm122026', row, column, a1: `P${row}`, old, new: value }, key: {}, summary: { action: 'Bổ sung' } });
const sheetPlan = (cfg, ops) => ({ schema_version: 1, ...baseOf(cfg), action: 'budget-additional', description: 'Bổ sung', kind: 'sheet', ops, sheet: { tab: 'm122026', month: '2026-12', caps: {}, totals: { pool: [10, 10], additional: [0, 0] } }, warnings: ['w sheet'] });
let baseOf;

describe('mergePlans', () => {
  test('hai plan Meta: một plan, giữ thứ tự, gộp cảnh báo', async () => {
    const cfg = testConfig();
    const client = fakeClient(cfg);
    const a = await buildSetBudgetPlan(client, cfg, '555', '1.100.000');
    const b = await buildSetBudgetPlan(client, cfg, '556', '550.000');
    const m = mergePlans(cfg, [a, b], { description: 'Gộp' });
    assert.deepEqual(m.ops.map((o) => o.path), ['/555', '/556']);
    assert.equal(m.action, a.action);
  });
  test('trùng hoàn toàn thì gộp, cùng trường khác giá trị thì từ chối', async () => {
    const cfg = testConfig();
    const client = fakeClient(cfg);
    const a = await buildSetBudgetPlan(client, cfg, '555', '1.100.000');
    const a2 = await buildSetBudgetPlan(client, cfg, '555', '1.100.000');
    assert.equal(mergePlans(cfg, [a, a2], { description: 'x' }).ops.length, 1);
    const c = await buildSetBudgetPlan(client, cfg, '555', '1.200.000');
    assert.throws(() => mergePlans(cfg, [a, c], { description: 'x' }), /hai đề xuất đổi daily_budget khác nhau/);
  });
  test('ô sheet đứng đầu; cùng ô hai số thì từ chối; tổng trước → sau cộng dồn', async () => {
    const cfg = testConfig();
    const client = fakeClient(cfg);
    const meta = await buildSetBudgetPlan(client, cfg, '555', '1.100.000');
    baseOf = () => ({ context: meta.context, policy_version: meta.policy_version, account_id: meta.account_id, schema_version: meta.schema_version });
    const s1 = sheetPlan(cfg, [sheetOp(2, 'adjusted_budget', 0, 5)]);
    const s2 = sheetPlan(cfg, [sheetOp(3, 'adjusted_budget', 0, 7)]);
    const m = mergePlans(cfg, [meta, s1, s2], { description: 'x' });
    assert.deepEqual(m.ops.map((o) => o.method), ['SHEET', 'SHEET', 'POST']);
    assert.deepEqual(m.sheet.totals.pool, [10, 22]);
    const bad = sheetPlan(cfg, [sheetOp(2, 'adjusted_budget', 0, 9)]);
    assert.throws(() => mergePlans(cfg, [s1, bad], { description: 'x' }), /Ô m122026!P2 bị hai đề xuất ghi khác nhau/);
  });
  test('hai bài cùng tạo một campaign: giữ một lệnh tạo, ad set thứ hai nối vào đó', () => {
    const cfg = testConfig();
    const mk = (name) => ({
      schema_version: 1, context: cfg.label, policy_version: cfg.policyVersion, account_id: cfg.accountId, action: 'post-ads', description: name, warnings: [],
      ops: [
        { ref: 'campaign', method: 'POST', path: `/act_${cfg.accountId}/campaigns`, params: { name: 'Camp A' } },
        { ref: 'adset', method: 'POST', path: `/act_${cfg.accountId}/adsets`, params: { name, campaign_id: '$ref:campaign' } },
        { ref: 'creative', method: 'POST', path: `/act_${cfg.accountId}/adcreatives`, params: { object_story_id: '1_2' } },
        { ref: 'ad', method: 'POST', path: `/act_${cfg.accountId}/ads`, params: { adset_id: '$ref:adset', creative: { creative_id: '$ref:creative' } } },
      ],
    });
    const m = mergePlans(cfg, [mk('A1'), mk('A2')], { description: 'x' });
    assert.equal(m.ops.filter((o) => o.path.endsWith('/campaigns')).length, 1);
    const as2 = m.ops.find((o) => o.params.name === 'A2');
    assert.equal(as2.params.campaign_id, '$ref:campaign');
    assert.deepEqual(m.ops.find((o) => o.ref === 'ad_2').params, { adset_id: '$ref:adset_2', creative: { creative_id: '$ref:creative_2' } });
    // người dùng chủ ý tạo thêm camp cùng tên: không gộp
    assert.equal(mergePlans(cfg, [mk('A1'), mk('A2')], { description: 'x', keepSeparateCampaigns: new Set([1]) }).ops.filter((o) => o.path.endsWith('/campaigns')).length, 2);
  });
});

describe('plan_combine: gộp plan đang chờ duyệt, huỷ plan cũ', () => {
  test('plan gộp chạy được; plan cũ bị huỷ, link cũ hết dùng', async () => {
    const cfg = testConfig();
    const client = fakeClient(cfg);
    const store = createMemoryStore();
    const a = await savePlan(store, cfg, await buildSetBudgetPlan(client, cfg, '555', '1.100.000'), { requestedBy: OWNER });
    const b = await savePlan(store, cfg, await buildSetBudgetPlan(client, cfg, '556', '550.000'), { requestedBy: OWNER });
    const parts = await loadPlansToCombine(store, [a.plan_id, b.plan_id]);
    const rec = await savePlan(store, cfg, mergePlans(cfg, parts, { description: 'Gộp 2 plan' }), { requestedBy: OWNER });
    await cancelMerged(store, [a.plan_id, b.plan_id], rec.plan_id);
    assert.equal((await store.getPlan(a.plan_id)).status, STATUS.REJECTED);
    assert.equal((await store.getPlan(a.plan_id)).result.merged_into, rec.plan_id);
    assert.equal((planMarkdown(rec, cfg).match(/LINK DUYỆT/g) ?? []).length, 1);
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    const r = await applyPlan(store, client, cfg, rec.plan_id);
    assert.equal(r.ok, true);
    assert.deepEqual(client.posts.slice(-2).map((p) => p.path), ['/555', '/556']);
    await assert.rejects(loadPlansToCombine(store, [a.plan_id, b.plan_id]), /chỉ gộp được plan đang chờ duyệt/);
    await assert.rejects(loadPlansToCombine(store, [a.plan_id]), /ít nhất 2/);
  });
});
