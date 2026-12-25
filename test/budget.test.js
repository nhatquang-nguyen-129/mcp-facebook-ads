// Đọc file ngân sách (src/budget.js): khớp dòng theo tên campaign, tổng = initial + adjusted + additional, đã chi từ Meta. Không gọi Google hay Meta thật.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBudgetSheet, loadBudgetSheet, createBudgetLookup, attachBudgets } from '../src/budget.js';
import { buildSetBudgetPlan } from '../src/core/plans.js';
import { planHtmlInfo, planHtmlSections, planMarkdown } from '../src/core/render.js';
import { PATHS } from '../src/config.js';
import { testConfig, fakeClient, CAT } from './helpers.js';

const DIR = join(PATHS.root ?? join(PATHS.rules, '..'), 'rules-test', 'kids', 'marketing');
const CONFIG = parseBudgetSheet(JSON.parse(readFileSync(join(DIR, 'budget-sheet.json'), 'utf8')));
const HEAD = ['platform', 'objective', 'budget_group', 'region', 'category_level_1', 'month', 'optimization', 'track', 'pillar', 'group', 'start_date', 'initial_budget', 'adjusted_budget', 'additional_budget'];
const row = (over = {}) => {
  const r = { platform: 'Facebook', objective: 'Engage', budget_group: 'KIDS', region: 'NAT', category_level_1: 'Nutrition', month: '2026-12', optimization: 'PPE', track: 'Category', pillar: 'SuaBot', group: 'SuaBot', start_date: '2026-12-01', initial_budget: 12000000, adjusted_budget: -2000000, additional_budget: '', ...over };
  return HEAD.map((h) => r[h]);
};
const NOW = Date.parse('2026-12-15T03:00:00Z');

function lookupWith(tabs, spend = {}) {
  const calls = [];
  const client = {
    async get(path, params) {
      calls.push({ path, params });
      const id = path.split('/')[1];
      return { data: spend[id] !== undefined ? [{ spend: String(spend[id]) }] : [] };
    },
  };
  return { lookup: createBudgetLookup({ config: CONFIG, fetchTab: async (tab) => tabs[tab] ?? null, client }), calls };
}

describe('budget-sheet.json', () => {
  test('bản trong rules-test đọc được; không có file => null', () => {
    assert.equal(loadBudgetSheet(DIR).tab, 'm{MM}{YYYY}');
    assert.equal(loadBudgetSheet(join(DIR, 'accounts')), null);
  });
  test('từ chối cấu hình sai', () => {
    const j = JSON.parse(readFileSync(join(DIR, 'budget-sheet.json'), 'utf8'));
    assert.throws(() => parseBudgetSheet({ ...j, tab: 'thang' }), /\{MM\}/);
    assert.throws(() => parseBudgetSheet({ ...j, match_columns: { 4: 'year' } }), /sai vị trí/);
  });
});

describe('Tìm dòng ngân sách (campaign.md C15, C25)', () => {
  test('khớp đủ thành phần tên + platform Facebook: tổng = initial + adjusted + additional, ô trống = 0, đã chi từ Meta', async () => {
    const { lookup, calls } = lookupWith({ m122026: [HEAD, row({ platform: 'Google' }), row(), row({ pillar: 'BimTa', group: 'BimTa' })] }, { 777: 3500000.4 });
    const b = await lookup(CAT, { campaignIds: ['777'], now: NOW });
    assert.equal(b.found, true);
    assert.deepEqual([b.tab, b.row, b.initial, b.adjusted, b.additional, b.total], ['m122026', 3, 12000000, -2000000, 0, 10000000]);
    assert.equal(b.spent, 3500000);
    assert.equal(b.remaining, 6500000);
    assert.equal(calls[0].path, '/777/insights');
    assert.deepEqual(JSON.parse(calls[0].params.time_range), { since: '2026-12-01', until: '2026-12-15' });
  });
  test('cột month dạng khác vẫn khớp; không dùng start_date', async () => {
    for (const m of ['2026-12-01', '12/2026', '01/12/2026']) {
      const { lookup } = lookupWith({ m122026: [HEAD, row({ month: m, start_date: '2026-11-20' })] });
      assert.equal((await lookup(CAT, { now: NOW })).found, true, m);
    }
  });
  test('campaign mới (chưa có ID) => đã chi 0', async () => {
    const { lookup, calls } = lookupWith({ m122026: [HEAD, row()] });
    const b = await lookup(CAT, { now: NOW });
    assert.equal(b.spent, 0);
    assert.equal(calls.length, 0);
  });
  test('không có tab / không có dòng / nhiều dòng / thiếu cột / lỗi đọc => không tìm thấy, kèm lý do', async () => {
    assert.equal((await lookupWith({}).lookup(CAT, { now: NOW })).reason, 'no_tab');
    assert.equal((await lookupWith({ m122026: [HEAD, row({ region: 'NOR' })] }).lookup(CAT, { now: NOW })).reason, 'no_row');
    const amb = await lookupWith({ m122026: [HEAD, row(), row({ start_date: '2026-12-10' })] }).lookup(CAT, { now: NOW });
    assert.equal(amb.reason, 'ambiguous');
    assert.match(amb.detail, /dòng 2, 3/);
    assert.equal((await lookupWith({ m122026: [HEAD.filter((h) => h !== 'pillar'), []] }).lookup(CAT, { now: NOW })).reason, 'missing_columns');
    const broken = createBudgetLookup({ config: CONFIG, fetchTab: async () => { throw new Error('403'); }, client: {} });
    assert.equal((await broken(CAT, { now: NOW })).reason, 'unavailable');
    assert.equal((await lookupWith({}).lookup('Engage|KIDS', { now: NOW })).reason, 'bad_name');
  });
  test('ô ngân sách viết dạng chữ có dấu chấm ngàn vẫn đọc được', async () => {
    const { lookup } = lookupWith({ m122026: [HEAD, row({ initial_budget: '12.000.000', adjusted_budget: '-2.000.000', additional_budget: '1,500,000' })] });
    assert.equal((await lookup(CAT, { now: NOW })).total, 11500000);
  });
});

describe('Gắn ngân sách vào plan và hiện trên trang duyệt', () => {
  test('plan đổi ngân sách ad set: lấy tên campaign từ ảnh chụp ad set, hiện tổng / đã chi / còn lại', async () => {
    const cfg = testConfig();
    const client = fakeClient(cfg, { 555: { id: '555', type: 'adset', name: 'NAT|Catalog|DPR', account_id: cfg.accountId, status: 'ACTIVE', daily_budget: '1000000', campaign_id: '777', campaign_name: CAT } });
    const plan = await buildSetBudgetPlan(client, cfg, '555', '1.100.000');
    const { lookup } = lookupWith({ m122026: [HEAD, row({ additional_budget: 1500000 })] }, { 777: 4000000 });
    await attachBudgets(plan, lookup, { now: NOW });
    assert.equal(plan.budgets.length, 1);
    assert.equal(plan.budgets[0].total, 11500000);
    assert.doesNotMatch(planHtmlInfo(plan, { id: '1', name: 'x' }), /Total/);
    // ngân sách nằm trong khung campaign (đã có), đứng đầu khung campaign, trước thẻ campaign có sẵn
    const html = planHtmlSections(plan);
    assert.match(html, /sec-campaign"[\s\S]*<\/summary><h3 class="grp">Budget found<\/h3><div class="op op-budget">[\s\S]*m122026 · row 2[\s\S]*Already exists[\s\S]*sec-adset"/);
    assert.doesNotMatch(html, /info-budget/);
    assert.match(html, /<span>Total<\/span><b>11\.500\.000 ₫<\/b>/);
    assert.match(html, /<span>Spent this month<\/span><b>4\.000\.000 ₫<\/b>[\s\S]*<span>Remaining<\/span><b class="">7\.500\.000 ₫<\/b>/);
    assert.match(html, /<span>Adjusted<\/span><b>-2\.000\.000 ₫<\/b>/);
    const md = planMarkdown({ ...plan, plan_id: 'pl_x', status: 'pending_approval', expires_at: new Date(Date.now() + 60000).toISOString() }, cfg);
    assert.match(md, /tổng 11\.500\.000 ₫ = ban đầu 12\.000\.000 ₫ \+ điều chỉnh -2\.000\.000 ₫ \+ bổ sung 1\.500\.000 ₫ · đã chi trong tháng 4\.000\.000 ₫ · còn 7\.500\.000 ₫/);
  });
  test('chưa cấu hình file ngân sách => ghi không tìm thấy', async () => {
    const cfg = testConfig();
    const plan = await buildSetBudgetPlan(fakeClient(cfg), cfg, '555', '1.100.000');
    await attachBudgets(plan, null);
    assert.equal(plan.budgets[0].found, false);
    assert.match(planHtmlSections(plan), /op-budget[\s\S]*No budget found in the budget sheet \(the budget sheet could not be read\)/);
  });
});
