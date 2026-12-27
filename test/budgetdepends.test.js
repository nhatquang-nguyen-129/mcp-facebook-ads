// Link chạy bài gồm luôn spending limit theo ngân sách tổng SAU plan ngân sách sheet cùng yêu cầu (budget_plan_id).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../src/store/memory.js';
import { buildSetBudgetPlan, savePlan, approvePlan, planHash, loadBudgetDependency, dependencyProblem, STATUS } from '../src/core/plans.js';
import { applyPlan } from '../src/core/apply.js';
import { budgetAfterSheetOps } from '../src/core/postads.js';
import { GuardError } from '../src/guard/index.js';
import { testConfig, fakeClient } from './helpers.js';

const M = 1_000_000;
const OWNER = 'owner@example.com';
const COLS = { initial: 'initial_budget', adjusted: 'adjusted_budget', additional: 'additional_budget' };
const sheetOp = (row, column, old, value, tab = 'm122026') => ({ method: 'SHEET', path: `sheet:${tab}!A${row}`, params: { tab, row, column, a1: `A${row}`, old, new: value }, key: {}, summary: {} });
const ROW = { found: true, tab: 'm122026', row: 5, initial: 8 * M, adjusted: 2 * M, additional: 0, total: 10 * M, spent: 3 * M, remaining: 7 * M };

async function sheetPlan(store, status = STATUS.PENDING, ops = [sheetOp(5, 'additional_budget', 0, 5 * M)]) {
  const now = Date.now();
  const rec = { plan_id: `pl_sheet_${Math.random().toString(36).slice(2)}`, kind: 'sheet', ops, status, created_at: new Date(now).toISOString(), expires_at: new Date(now + 5 * 60_000).toISOString() };
  await store.createPlan(rec);
  return rec;
}

describe('budgetAfterSheetOps', () => {
  test('cộng thêm ngân sách bổ sung: tổng và còn lại theo số sau plan', () => {
    const b = budgetAfterSheetOps(ROW, [sheetOp(5, 'additional_budget', 0, 5 * M)], COLS, 'pl_x');
    assert.equal(b.total, 15 * M);
    assert.equal(b.remaining, 12 * M);
    assert.equal(b.additional, 5 * M);
    assert.equal(b.pending_plan, 'pl_x');
  });
  test('điều chuyển: chỉ áp ô của đúng dòng, bỏ qua dòng khác', () => {
    const b = budgetAfterSheetOps(ROW, [sheetOp(5, 'adjusted_budget', 2 * M, 4 * M), sheetOp(9, 'adjusted_budget', 0, -2 * M)], COLS);
    assert.equal(b.total, 12 * M);
  });
  test('plan không đụng dòng của camp => báo sai plan', () => {
    assert.throws(() => budgetAfterSheetOps(ROW, [sheetOp(9, 'additional_budget', 0, M)], COLS, 'pl_x'), /không đổi dòng ngân sách/);
    assert.throws(() => budgetAfterSheetOps(ROW, [sheetOp(5, 'additional_budget', 0, M, 'm112026')], COLS, 'pl_x'), /không đổi dòng ngân sách/);
  });
});

describe('loadBudgetDependency', () => {
  test('nhận plan ngân sách còn hiệu lực, từ chối plan khác loại hoặc đã hỏng', async () => {
    const store = createMemoryStore();
    const ok = await sheetPlan(store);
    assert.equal((await loadBudgetDependency(store, ok.plan_id)).plan_id, ok.plan_id);
    const rej = await sheetPlan(store, STATUS.REJECTED);
    await assert.rejects(loadBudgetDependency(store, rej.plan_id), /rejected/);
    await assert.rejects(loadBudgetDependency(store, 'pl_khong_co'), /Không có plan/);
    const cfg = testConfig();
    const meta = await savePlan(store, cfg, await buildSetBudgetPlan(fakeClient(cfg), cfg, '555', '1.100.000'), { requestedBy: OWNER });
    await assert.rejects(loadBudgetDependency(store, meta.plan_id), /không phải plan ngân sách/);
  });
});

describe('Apply plan phụ thuộc plan ngân sách', () => {
  async function setup(depStatus) {
    const cfg = testConfig();
    const store = createMemoryStore();
    const client = fakeClient(cfg);
    const dep = await sheetPlan(store, depStatus);
    const plan = await buildSetBudgetPlan(client, cfg, '555', '1.100.000');
    plan.depends_on = dep.plan_id;
    const rec = await savePlan(store, cfg, plan, { requestedBy: OWNER });
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    return { cfg, store, client, rec, dep };
  }
  test('mã băm gồm depends_on; plan không phụ thuộc giữ mã băm cũ', async () => {
    const { rec } = await setup(STATUS.PENDING);
    assert.notEqual(planHash(rec), planHash({ ...rec, depends_on: 'pl_khac' }));
    const { depends_on: _d, ...old } = rec;
    assert.equal(planHash(old), planHash({ ...old, depends_on: undefined }));
  });
  test('plan ngân sách chưa xong => không chạy, giữ trạng thái approved để chạy lại sau', async () => {
    const { cfg, store, client, rec, dep } = await setup(STATUS.PENDING);
    const before = client.posts.length;
    await assert.rejects(applyPlan(store, client, cfg, rec.plan_id), (e) => e instanceof GuardError && e.code === 'DEPENDS_ON' && e.message.includes(dep.plan_id));
    assert.equal(client.posts.length, before);
    assert.equal((await store.getPlan(rec.plan_id)).status, STATUS.APPROVED);
    assert.match(await dependencyProblem(store, rec), /pending_approval/);
    // plan ngân sách ghi xong thì plan chạy bài chạy được
    await store.updatePlan(dep.plan_id, (r) => ({ ...r, status: STATUS.DONE }));
    assert.equal(await dependencyProblem(store, rec), null);
    const r = await applyPlan(store, client, cfg, rec.plan_id);
    assert.equal(r.ok, true);
  });
});
