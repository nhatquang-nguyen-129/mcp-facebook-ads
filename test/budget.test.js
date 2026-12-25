// Đọc file ngân sách (src/budget.js): khớp dòng theo tên campaign, tổng = initial + adjusted + additional, đã chi từ Meta. Không gọi Google hay Meta thật.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBudgetSheet, loadBudgetSheet, createBudgetLookup, attachBudgets, projectBudgets, budgetState, assertBudgetAllows, daysLeftIn } from '../src/budget.js';
import { buildSetBudgetPlan } from '../src/core/plans.js';
import { planHtmlInfo, planHtmlSections, planMarkdown, budgetMarkdown } from '../src/core/render.js';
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
    assert.match(html, /<span>Total budget<\/span><b>11\.500\.000 ₫<\/b>/);
    assert.match(html, /<span>Spent this month<\/span><b>4\.000\.000 ₫<\/b>[\s\S]*<span>Remaining<\/span><b class="">7\.500\.000 ₫<\/b>/);
    assert.doesNotMatch(html, /Adjusted|Initial|Days left/); // thẻ gọn: chỉ tổng, đã chi, còn lại
    assert.match(html, /<div class="bst bst-ok"><i><\/i>Eligible<\/div>/);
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

describe('Dự kiến chi đến cuối tháng và trạng thái ngân sách (C14, C16)', () => {
  // 15/12 giờ VN => còn 17 ngày (tính cả hôm nay)
  const campaigns = [
    { id: '777', name: CAT, status: 'ACTIVE' },
    { id: '778', name: CAT, status: 'PAUSED' }, // set lại: cùng dòng ngân sách
    { id: '779', name: CAT.replace('Nutrition', 'Diaper'), status: 'ACTIVE' }, // dòng khác
  ];
  const adsets = {
    777: [{ id: 'a1', status: 'ACTIVE', daily_budget: '200000' }, { id: 'a2', status: 'PAUSED', daily_budget: '500000' }],
    778: [{ id: 'a3', status: 'ACTIVE', daily_budget: '300000' }], // camp đang tắt => không tính
    779: [{ id: 'a9', status: 'ACTIVE', daily_budget: '900000' }],
  };
  const spend = { 777: 4_000_000, 778: 1_000_000, 779: 9_000_000 };
  const client = {
    async get(path) {
      const id = path.split('/')[1];
      return { data: spend[id] !== undefined ? [{ spend: String(spend[id]) }] : [] };
    },
    async getAll(path) {
      if (path === '/act_1/campaigns') return campaigns;
      return adsets[path.split('/')[1]] ?? [];
    },
  };
  const lookup = createBudgetLookup({ config: CONFIG, fetchTab: async () => [HEAD, row()], client, actId: 'act_1' });

  test('cộng chi mọi campaign cùng dòng, ngân sách ngày chỉ tính ad set và camp đang bật', async () => {
    const b = await lookup(CAT, { now: NOW });
    assert.deepEqual(b.campaigns.map((c) => [c.id, c.spent]), [['777', 4_000_000], ['778', 1_000_000]]);
    assert.equal(b.spent, 5_000_000);
    assert.equal(b.remaining, 5_000_000);
    assert.equal(b.daysLeft, 17);
    const plan = { ops: [], budgets: [b] };
    projectBudgets(plan, NOW);
    assert.deepEqual(b.projection, { daysLeft: 17, activeBefore: 200_000, activeAfter: 200_000, newDaily: 0, projected: 8_400_000, projectedIfOn: null });
    assert.equal(budgetState(b), 'ok');
    const html = planHtmlSections({ ...plan, ops: [{ ref: 'c', path: '/act_1/campaigns', summary: { action: 'Tạo', object: `campaign "${CAT}"` }, params: { name: CAT } }] });
    assert.match(html, /<h3 class="grp">Budget found<\/h3>[\s\S]*Spent this month<\/span><b>5\.000\.000 ₫[\s\S]*Eligible/);
  });

  test('tính cả thay đổi trong plan và ad set mới (PAUSED) => dự kiến vượt tổng', async () => {
    const b = await lookup(CAT, { now: NOW });
    const plan = {
      ops: [
        { target: { type: 'adset', id: 'a1', campaign_id: '777', campaign_name: CAT, daily_budget: '200000' }, params: { daily_budget: 240000 } },
        { ref: 'adset', path: '/act_1/adsets', params: { campaign_id: '777', daily_budget: 100000, status: 'PAUSED' } },
      ],
      budgets: [b],
    };
    projectBudgets(plan, NOW);
    assert.equal(b.projection.activeBefore, 200_000);
    assert.equal(b.projection.activeAfter, 240_000);
    assert.equal(b.projection.projected, 5_000_000 + 240_000 * 17);
    assert.equal(b.projection.projectedIfOn, 5_000_000 + 340_000 * 17); // 10.780.000 > 10.000.000
    assert.equal(budgetState(b), 'projected_over');
    assert.match(budgetMarkdown(b), /DỰ KIẾN VƯỢT TỔNG \(C14\)/);
  });

  test('cảnh báo cuối thẻ: gần hết ngân sách, dự kiến vượt, đã vượt', () => {
    const show = (b) => planHtmlSections({ ops: [{ ref: 'c', path: '/act_1/campaigns', summary: { action: 'Tạo', object: `campaign "${CAT}"` }, params: { name: CAT } }], budgets: [{ found: true, campaign: CAT, tab: 'm122026', row: 2, lowPct: 10, ...b }] });
    assert.match(show({ total: 10_000_000, spent: 9_200_000, remaining: 800_000 }), /bst-warn"><i><\/i>Low budget · 8% left/);
    assert.match(show({ total: 10_000_000, spent: 5_000_000, remaining: 5_000_000, projection: { projected: 9_000_000, projectedIfOn: 11_000_000 } }), /bst-warn"><i><\/i>May exceed budget by month end · projected 11\.000\.000 ₫ if new ad sets are turned on/);
    const over = show({ total: 10_000_000, spent: 10_500_000, remaining: -500_000 });
    assert.match(over, /bst-bad"><i><\/i>Not eligible · over budget by 500\.000 ₫/);
    assert.doesNotMatch(over, /Low budget|Eligible<\/div>/);
    assert.match(show({ total: 0, spent: 0, remaining: 0 }), /Not eligible · budget used up/);
  });

  test('trạng thái: hết tiền, đã chi vượt, sheet lỗi, trùng dòng', () => {
    assert.equal(budgetState({ found: true, total: 0, spent: 0 }), 'used_up');
    assert.equal(budgetState({ found: true, total: 1_000_000, spent: 1_200_000 }), 'over');
    assert.equal(budgetState({ found: false, reason: 'unavailable' }), 'unavailable');
    assert.equal(budgetState({ found: false, reason: 'ambiguous' }), 'duplicate');
    assert.equal(budgetState({ found: false, reason: 'no_row' }), 'missing');
  });

  test('C16: tổng ≤ 0 thì chặn bật và tăng ngân sách, vẫn cho tắt và giảm', () => {
    const b = { found: true, campaign: CAT, tab: 'm122026', row: 2, total: 0, campaigns: [{ id: '777' }] };
    const plan = (params, type = 'adset') => ({ budgets: [b], ops: [{ target: { type, id: type === 'campaign' ? '777' : 'a1', campaign_id: '777', daily_budget: '200000' }, params }] });
    assert.throws(() => assertBudgetAllows(plan({ daily_budget: 240000 })), (e) => e.code === 'BUDGET_USED_UP');
    assert.throws(() => assertBudgetAllows(plan({ status: 'ACTIVE' }, 'campaign')), /C16/);
    assert.doesNotThrow(() => assertBudgetAllows(plan({ daily_budget: 160000 })));
    assert.doesNotThrow(() => assertBudgetAllows(plan({ status: 'PAUSED' })));
    assert.doesNotThrow(() => assertBudgetAllows({ ...plan({ status: 'ACTIVE' }), budgets: [{ ...b, found: false }] }));
  });

  test('số ngày còn lại theo tháng của camp', () => {
    assert.equal(daysLeftIn(2026, 12, NOW), 17);
    assert.equal(daysLeftIn(2027, 1, NOW), 31);
    assert.equal(daysLeftIn(2026, 11, NOW), 0);
  });
});
