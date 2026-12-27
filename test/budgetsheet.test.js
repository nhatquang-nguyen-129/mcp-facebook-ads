// Quản lý ngân sách trong sheet (src/core/budgetsheet.js, src/guard/sheet.js): báo cáo, gợi ý, plan ghi sheet, apply đọc lại ô trước khi ghi.
// Không gọi Google hay Meta thật: sheet là mảng trong bộ nhớ, client Meta giả.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBudgetSheet } from '../src/budget.js';
import { PATHS } from '../src/config.js';
import { sheetOpsProblems, writableTabs } from '../src/guard/index.js';
import {
  readMonthState,
  readCaps,
  budgetOverview,
  budgetReportMarkdown,
  suggestTransfers,
  transfersMarkdown,
  suggestAllocation,
  allocationMarkdown,
  buildBudgetAllocationPlan,
  buildBudgetTransferPlan,
  buildBudgetAdditionalPlan,
  colLetter,
  parseMonthArg,
} from '../src/core/budgetsheet.js';
import { savePlan, approvePlan, validatePlanStructure, buildSetBudgetPlan, STATUS } from '../src/core/plans.js';
import { applyPlan } from '../src/core/apply.js';
import { addSpendCapsToSheetPlan } from '../src/core/spendcap.js';
import { createMemoryStore } from '../src/store/memory.js';
import { planMarkdown, sheetPlanHtml } from '../src/core/render.js';
import { testConfig, fakeClient, CAT } from './helpers.js';

const DIR = join(PATHS.rules, 'kids', 'marketing');
const JSON_CONF = JSON.parse(readFileSync(join(DIR, 'budget-sheet.json'), 'utf8'));
const CONF = parseBudgetSheet(JSON_CONF);
const NOW = Date.parse('2026-12-15T03:00:00Z'); // 10:00 ngày 15/12 giờ VN, còn 17 ngày tính cả hôm nay

const HEAD = ['budget_group', 'category_level_1', 'region', 'details', 'track', 'pillar', 'group', 'month', 'start_date', 'end_date', 'platform', 'objective', 'optimization', 'initial_budget', 'adjusted_budget', 'additional_budget'];
const line = (over = {}) => {
  const r = { budget_group: 'KIDS', category_level_1: 'Nutrition', region: 'NAT', details: '', track: 'Category', pillar: 'SuaBot', group: 'SuaBot', month: '2026-12', start_date: '', end_date: '', platform: 'Facebook', objective: 'Engage', optimization: 'PPE', initial_budget: '', adjusted_budget: '', additional_budget: '', ...over };
  return HEAD.map((h) => r[h]);
};
const DIAPER = { category_level_1: 'Diaper', pillar: 'BimTa', group: 'BimTa' };
const FASHION = { category_level_1: 'Fashion', pillar: 'ThoiTrang', group: 'ThoiTrang' };
const GEAR = { category_level_1: 'Gear', pillar: 'DoDung', group: 'DoDung' };
const camp = (o, mon = 'Dec') => `Engage|KIDS|NAT|${o.category_level_1}|2026|${mon}|PPE|Category|${o.pillar}|${o.group}`;
const DIAPER_CAMP = camp(DIAPER);

function sheetTabs() {
  return {
    m122026: [
      HEAD,
      line({ initial_budget: 10_000_000 }), // dòng 2: thiếu tiền
      line({ ...DIAPER, initial_budget: 8_000_000 }), // dòng 3: không còn bài chạy, dư
      line({ platform: 'Google', initial_budget: 50_000_000 }), // dòng 4: nền tảng khác
      line({ budget_group: 'STORE', initial_budget: 1_000_000 }), // dòng 5: nhóm khác
      line({ ...FASHION }), // dòng 6: chưa phân bổ
      line({ ...GEAR, initial_budget: 0 }), // dòng 7: chưa phân bổ
    ],
    m112026: [HEAD, line({ month: '2026-11', initial_budget: 6_000_000 }), line({ ...FASHION, month: '2026-11', initial_budget: 3_000_000 }), line({ ...GEAR, month: '2026-11', initial_budget: 1_000_000 }), line({ ...FASHION, month: '2026-11', platform: 'TikTok', initial_budget: 90_000_000 })],
    budget_cap: [
      ['month', 'budget_group', 'platform', 'cap_type', 'cap_budget', 'approved_date', 'note'],
      ['2026-12', 'KIDS', 'Facebook', 'initial', 25_000_000, '', ''],
      ['2026-12', 'KIDS', 'Google', 'initial', 99_000_000, '', ''],
      ['2026-12', 'KIDS', 'Facebook', 'additional', 2_000_000, '2026-12-10', 'đợt 1'],
      ['2026-12', 'KIDS', 'Facebook', 'additional', 1_000_000, '2026-12-14', 'đợt 2'],
    ],
  };
}

function fakeIO(tabs = sheetTabs()) {
  const writes = [];
  return {
    tabs,
    writes,
    read: async (tab) => (tabs[tab] ? tabs[tab].map((r) => [...r]) : null),
    write: async (updates) => {
      writes.push(updates);
      for (const u of updates) {
        const m = u.a1.match(/^([A-Z]+)(\d+)$/);
        const col = [...m[1]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        tabs[u.tab][Number(m[2]) - 1][col] = u.value;
      }
      return { updated: updates.length };
    },
  };
}

function metaClient() {
  const calls = [];
  const spend = (since, until) => {
    if (since === '2026-12-01') return [{ campaign_name: CAT, spend: '6000000' }, { campaign_name: DIAPER_CAMP, spend: '2000000' }];
    if (since === '2026-12-08' && until === '2026-12-14') return [{ campaign_name: CAT, spend: '2800000' }];
    if (since === '2026-11-01') return [{ campaign_name: camp(FASHION, 'Nov'), spend: '1000000' }, { campaign_name: camp(GEAR, 'Nov'), spend: '1000000' }, { campaign_name: 'Ten|la', spend: '5' }];
    return [];
  };
  return {
    calls,
    async get() {
      throw new Error('không dùng');
    },
    async getAll(path, params) {
      calls.push({ path, params });
      if (path.endsWith('/insights')) {
        const r = JSON.parse(params.time_range);
        return spend(r.since, r.until);
      }
      if (path.endsWith('/campaigns')) return [{ id: 'c1', name: CAT }, { id: 'c2', name: DIAPER_CAMP }];
      if (path.endsWith('/adsets')) return [1, 2].map((i) => ({ id: `a${i}`, campaign_id: 'c1', effective_status: 'ACTIVE', daily_budget: '300000' }));
      return [];
    },
  };
}

const cfgWith = (over = {}) => testConfig({ budgetSheet: CONF, ...over });
const ym = { y: 2026, m: 12 };

describe('budget-sheet.json mục manage', () => {
  test('bản trong rules: nền tảng lấy từ filters, chỉ nhóm KIDS, ngưỡng mặc định', () => {
    const m = CONF.manage;
    assert.equal(m.platform, 'Facebook');
    assert.deepEqual([...m.budgetGroups], ['KIDS']);
    assert.equal(m.capTab, 'budget_cap');
    assert.deepEqual([m.historyMonths, m.historySpendPct, m.bufferPct, m.minTransfer, m.paceDays], [3, 50, 10, 500_000, 7]);
    assert.ok(m.protectedTabs.includes('category_level_2'));
  });
  test('platform_column phải nằm trong filters (không quản lý chung nhiều nền tảng); không có manage => null', () => {
    assert.throws(() => parseBudgetSheet({ ...JSON_CONF, manage: { ...JSON_CONF.manage, platform_column: 'objective' } }), /filters/);
    const { manage, ...rest } = JSON_CONF;
    assert.equal(parseBudgetSheet(rest).manage, null);
  });
  test('tháng và chữ cột', () => {
    assert.deepEqual(parseMonthArg('2027-1'), { y: 2027, m: 1 });
    assert.throws(() => parseMonthArg('12/2026'), /YYYY-MM/);
    assert.deepEqual([colLetter(0), colLetter(13), colLetter(25), colLetter(26), colLetter(27)], ['A', 'N', 'Z', 'AA', 'AB']);
    assert.deepEqual(writableTabs(CONF, Date.parse('2026-12-31T18:00:00Z')), ['m012027', 'm022027']); // 01:00 1/1 giờ VN
  });
});

describe('Đọc sheet: chỉ dòng của nền tảng và nhóm được quản lý', () => {
  test('dòng Google, STORE không được quản lý; trần cộng dồn các khoản additional, bỏ trần của nền tảng khác', async () => {
    const io = fakeIO();
    const st = await readMonthState(io.read, CONF, ym);
    assert.deepEqual(st.list.map((r) => r.row), [2, 3, 6, 7]);
    assert.equal(st.rows.get(4).managed, false);
    assert.equal(st.rows.get(4).label, undefined);
    assert.deepEqual(await readCaps(io.read, CONF, ym), { tabMissing: false, initial: 25_000_000, additional: 3_000_000, badRows: [] });
  });
});

describe('Báo cáo ngân sách (report_budget)', () => {
  test('quỹ so với trần, dự kiến chi, không lộ dòng nền tảng khác', async () => {
    const ov = await budgetOverview({ read: fakeIO().read, client: metaClient(), cfg: cfgWith(), ym, now: NOW });
    assert.deepEqual([ov.pool.initialCap, ov.pool.allocated, ov.pool.unallocated, ov.pool.additionalCap, ov.pool.additional], [25_000_000, 18_000_000, 7_000_000, 3_000_000, 0]);
    const r2 = ov.rows.find((r) => r.row === 2);
    // tốc độ 7 ngày 400.000 ₫, ngân sách ngày đang chạy 600.000 ₫ → 500.000 ₫/ngày × 17 ngày
    assert.deepEqual([r2.spent, r2.pace, r2.daily, r2.running, r2.projected], [6_000_000, 400_000, 600_000, 2, 14_500_000]);
    const r3 = ov.rows.find((r) => r.row === 3);
    assert.deepEqual([r3.spent, r3.running, r3.projected], [2_000_000, 0, 2_000_000]);
    const md = budgetReportMarkdown(cfgWith(), ov);
    assert.match(md, /Trần initial: 25\.000\.000 ₫ · đã phân bổ \(initial_budget \+ adjusted_budget\) 18\.000\.000 ₫ · chưa phân bổ 7\.000\.000 ₫/);
    assert.match(md, /\| 2 \| NAT · Nutrition · Category · SuaBot · SuaBot · PPE \| 10\.000\.000 ₫ \| 6\.000\.000 ₫ \| 4\.000\.000 ₫ \| 14\.500\.000 ₫ ⚠️ \| 2 \|/);
    assert.doesNotMatch(md, /Google|50\.000\.000|STORE|99\.000\.000/);
    assert.deepEqual(ov.warnings, []);
  });
  test('thiếu tab tháng, thiếu tab trần, thiếu dòng trần: chỉ nhắc, không lỗi', async () => {
    const tabs = sheetTabs();
    const md1 = budgetReportMarkdown(cfgWith(), await budgetOverview({ read: fakeIO(tabs).read, client: null, cfg: cfgWith(), ym: { y: 2027, m: 1 }, now: NOW }));
    assert.match(md1, /⚠️ Chưa có tab m012027 cho tháng 01\/2027: tạo tab ngân sách tháng/);
    assert.match(md1, /⚠️ Chưa khai báo trần initial của KIDS · Facebook tháng 01\/2027 trong tab budget_cap/);
    delete tabs.budget_cap;
    const ov = await budgetOverview({ read: fakeIO(tabs).read, client: null, cfg: cfgWith(), ym, now: NOW });
    assert.match(ov.warnings.join('\n'), /Chưa có tab budget_cap: tạo tab trần ngân sách/);
    assert.equal(ov.pool.unallocated, null);
  });
});

describe('Gợi ý điều chuyển (suggest_budget_transfers)', () => {
  test('dòng không còn bài chạy cho trước, rồi phần chưa phân bổ; chỉ lấy phần dư dự kiến trừ đệm', async () => {
    const cfg = cfgWith();
    const ov = await budgetOverview({ read: fakeIO().read, client: metaClient(), cfg, ym, now: NOW });
    const s = suggestTransfers(cfg, ov);
    // dòng 2 cần 14.500.000 + đệm 1.000.000 − 10.000.000 = 5.500.000; dòng 3 dư 8.000.000 − 2.000.000 − 800.000 = 5.200.000
    assert.deepEqual(s.transfers.map((t) => [t.from_row, t.to_row, t.amount]), [[3, 2, 5_200_000], [null, 2, 300_000]]);
    assert.deepEqual(s.unmet, []);
    const md = transfersMarkdown(cfg, ov, s);
    assert.match(md, /plan_budget_transfer với month = "2026-12", transfers = \[\{"from_row":3,"to_row":2,"amount":5200000\},\{"to_row":2,"amount":300000\}\]/);
  });
  test('tháng chưa bắt đầu: không gợi ý', async () => {
    const tabs = sheetTabs();
    tabs.m012027 = [HEAD, line({ month: '2027-01', initial_budget: 1 })];
    const cfg = cfgWith();
    const ov = await budgetOverview({ read: fakeIO(tabs).read, client: metaClient(), cfg, ym: { y: 2027, m: 1 }, now: NOW });
    assert.deepEqual(suggestTransfers(cfg, ov).transfers, []);
  });
});

describe('Gợi ý phân bổ đầu tháng (suggest_budget_allocation)', () => {
  test('trộn 50/50 tỷ trọng đã phân bổ và chi thực tế các tháng trước, chia phần trần chưa phân bổ', async () => {
    const cfg = cfgWith();
    const s = await suggestAllocation({ read: fakeIO().read, client: metaClient(), cfg, ym, now: NOW });
    // tháng 11: phân bổ Fashion 0,3 · Gear 0,1; chi Fashion 0,5 · Gear 0,5 → 0,4 và 0,3 → 4/7 và 3/7 của 7.000.000
    assert.deepEqual(s.items.map((x) => [x.row, x.amount]), [[6, 4_000_000], [7, 3_000_000]]);
    assert.match(allocationMarkdown(cfg, s), /plan_budget_allocation với month = "2026-12", items = \[\{"row":6,"amount":4000000\},\{"row":7,"amount":3000000\}\]/);
  });
  test('chưa có trần: chỉ tỷ trọng, nhắc khai báo', async () => {
    const tabs = sheetTabs();
    tabs.budget_cap = [tabs.budget_cap[0]];
    const s = await suggestAllocation({ read: fakeIO(tabs).read, client: metaClient(), cfg: cfgWith(), ym, now: NOW });
    assert.equal(s.items[0].amount, null);
    assert.match(s.warnings.join('\n'), /Chưa khai báo trần initial/);
  });
});

describe('Plan ghi sheet: guard (src/guard/sheet.js)', () => {
  const read = () => fakeIO().read;
  test('phân bổ: ghi initial vào ô trống / 0, tổng trong trần', async () => {
    const plan = await buildBudgetAllocationPlan({ read: read(), cfg: cfgWith(), month: '2026-12', items: [{ row: 6, amount: 4_000_000 }, { row: 7, amount: 3_000_000 }], now: NOW });
    assert.equal(plan.kind, 'sheet');
    assert.deepEqual(plan.ops.map((o) => [o.params.a1, o.params.old, o.params.new]), [['N6', 0, 4_000_000], ['N7', 0, 3_000_000]]);
    assert.deepEqual(plan.sheet.totals.pool, [18_000_000, 25_000_000]);
    assert.deepEqual(plan.warnings, []);
  });
  test('phân bổ bị chặn: vượt trần, ô đã có số, dòng nền tảng / nhóm khác, tháng không được ghi, chưa có tab', async () => {
    const cfg = cfgWith();
    const go = (month, items) => buildBudgetAllocationPlan({ read: read(), cfg, month, items, now: NOW });
    await assert.rejects(go('2026-12', [{ row: 6, amount: 5_000_000 }, { row: 7, amount: 3_000_000 }]), (e) => e.code === 'SHEET_GUARD' && /vượt trần initial 25\.000\.000 ₫/.test(e.message));
    await assert.rejects(go('2026-12', [{ row: 2, amount: 1_000_000 }]), (e) => e.code === 'SHEET_GUARD' && /chỉ ghi vào ô trống hoặc 0/.test(e.message));
    await assert.rejects(go('2026-12', [{ row: 4, amount: 1_000_000 }]), (e) => e.code === 'SHEET_SCOPE');
    await assert.rejects(go('2026-12', [{ row: 5, amount: 1_000_000 }]), (e) => e.code === 'SHEET_SCOPE');
    await assert.rejects(go('2026-11', [{ row: 2, amount: 1 }]), (e) => e.code === 'SHEET_MONTH');
    await assert.rejects(go('2027-01', [{ row: 2, amount: 1 }]), /Chưa có tab m012027/);
  });
  test('chưa khai báo trần: không chặn, chỉ cảnh báo', async () => {
    const tabs = sheetTabs();
    tabs.budget_cap = [tabs.budget_cap[0]];
    const plan = await buildBudgetAllocationPlan({ read: fakeIO(tabs).read, cfg: cfgWith(), month: '2026-12', items: [{ row: 6, amount: 40_000_000 }], now: NOW });
    assert.match(plan.warnings.join('\n'), /Chưa khai báo trần initial/);
  });
  test('điều chuyển: ghi adjusted, không xuống dưới số đã chi, phần chưa phân bổ tính vào trần', async () => {
    const cfg = cfgWith();
    const go = (transfers) => buildBudgetTransferPlan({ read: read(), client: metaClient(), cfg, month: '2026-12', transfers, now: NOW });
    const plan = await go([{ from_row: 3, to_row: 2, amount: 5_200_000 }, { to_row: 2, amount: 300_000 }]);
    assert.deepEqual(plan.ops.map((o) => [o.params.a1, o.params.old, o.params.new]), [['O3', 0, -5_200_000], ['O2', 0, 5_500_000]]);
    assert.deepEqual(plan.sheet.totals.pool, [18_000_000, 18_300_000]);
    await assert.rejects(go([{ from_row: 3, to_row: 2, amount: 7_000_000 }]), (e) => e.code === 'SHEET_BELOW_SPENT' && /Lấy tối đa 6\.000\.000 ₫/.test(e.message));
    await assert.rejects(go([{ to_row: 2, amount: 8_000_000 }]), (e) => e.code === 'SHEET_GUARD');
    await assert.rejects(go([{ from_row: 4, to_row: 2, amount: 1_000_000 }]), (e) => e.code === 'SHEET_SCOPE'); // không lấy tiền của nền tảng khác
    await assert.rejects(go([{ from_row: 2, to_row: 2, amount: 1_000_000 }]), /trùng nhau/);
  });
  test('bổ sung: cộng vào additional, tổng trong trần additional', async () => {
    const cfg = cfgWith();
    const plan = await buildBudgetAdditionalPlan({ read: read(), cfg, month: '2026-12', items: [{ row: 2, amount: 2_000_000 }, { row: 2, amount: 1_000_000 }], now: NOW });
    assert.deepEqual(plan.ops.map((o) => [o.params.a1, o.params.new]), [['P2', 3_000_000]]);
    await assert.rejects(buildBudgetAdditionalPlan({ read: read(), cfg, month: '2026-12', items: [{ row: 2, amount: 4_000_000 }] }), (e) => e.code === 'SHEET_GUARD' && /trần additional/.test(e.message));
  });
  test('guard trực tiếp: tab bảo vệ, cột lạ, dòng đổi nội dung, ô lặp, thao tác không phải SHEET', async () => {
    const io = fakeIO();
    const state = await readMonthState(io.read, CONF, ym);
    const caps = await readCaps(io.read, CONF, ym);
    const op = (over = {}, params = {}) => ({ method: 'SHEET', path: 'sheet:x', key: state.rows.get(6).key, params: { tab: 'm122026', row: 6, column: 'initial_budget', a1: 'N6', old: 0, new: 1, ...params }, ...over });
    const p = (ops) => sheetOpsProblems(ops, { conf: CONF, state, caps, now: NOW }).join('\n');
    assert.equal(p([op()]), '');
    assert.match(p([op({}, { tab: 'budget_cap' })]), /không bao giờ được ghi/);
    assert.match(p([op({}, { column: 'start_date' })]), /không phải cột ngân sách/);
    assert.match(p([op({ key: { ...state.rows.get(6).key, platform: 'Google' } })]), /đã đổi nội dung/);
    assert.match(p([op(), op()]), /xuất hiện hai lần/);
    assert.match(p([op({ method: 'POST' })]), /không phải thao tác ghi sheet/);
    assert.match(p([op({}, { old: 5 })]), /đã đổi từ 5 ₫ thành 0 ₫/);
    assert.match(p([op({ key: state.rows.get(4).key }, { row: 4, column: 'adjusted_budget', a1: 'O4' })]), /không thuộc KIDS · Facebook/);
  });
  test('plan gộp: ô sheet phải đứng trước thao tác Meta, cùng một tab', async () => {
    const cfg = cfgWith();
    const plan = await buildBudgetAllocationPlan({ read: read(), cfg, month: '2026-12', items: [{ row: 6, amount: 1_000_000 }], now: NOW });
    const meta = { method: 'POST', path: '/1', params: {} };
    validatePlanStructure({ ...plan, ops: [...plan.ops, meta] }, cfg);
    assert.throws(() => validatePlanStructure({ ...plan, ops: [meta, ...plan.ops] }, cfg), /sai định dạng/);
    const other = { ...plan.ops[0], params: { ...plan.ops[0].params, tab: 'm012027' } };
    assert.throws(() => validatePlanStructure({ ...plan, ops: [...plan.ops, other] }, cfg), /cùng một tab/);
  });
});

describe('Hiển thị plan ghi sheet', () => {
  test('bản gọn cho Claude và bảng ô trên trang duyệt', async () => {
    const cfg = cfgWith();
    const store = createMemoryStore({ now: () => NOW });
    const plan = await buildBudgetAllocationPlan({ read: fakeIO().read, cfg, month: '2026-12', items: [{ row: 6, amount: 4_000_000 }], now: NOW });
    const rec = await savePlan(store, cfg, plan, { requestedBy: 'owner@example.com', now: NOW });
    const md = planMarkdown(rec, cfg, NOW);
    assert.match(md, /Chờ duyệt · 1 thao tác: Sheet ngân sách ghi 1 ô \(tab m122026\)\nĐã phân bổ \(initial \+ adjusted\): 18\.000\.000 ₫ → 22\.000\.000 ₫ \/ trần 25\.000\.000 ₫/);
    assert.match(md.trimEnd().split('\n').at(-1), /LINK DUYỆT/);
    const html = sheetPlanHtml(rec);
    assert.match(html, /<td class="r">6<\/td><td>NAT · Fashion · Category · ThoiTrang · ThoiTrang · PPE<\/td><td><code>initial_budget<\/code><\/td><td class="r">0 ₫<\/td><td class="r chg">4\.000\.000 ₫<\/td>/);
    assert.match(planMarkdown({ ...rec, status: STATUS.DONE }, cfg, NOW), /\*\*Sheet ngân sách\*\*/);
  });
});

describe('Apply plan ghi sheet', () => {
  async function approved(io, build) {
    const cfg = cfgWith();
    const store = createMemoryStore({ now: () => NOW });
    const rec = await savePlan(store, cfg, await build(cfg), { requestedBy: 'owner@example.com', now: NOW });
    await approvePlan(store, rec.plan_id, { by: 'owner@example.com', sha256: rec.sha256, now: NOW });
    return { cfg, store, id: rec.plan_id };
  }
  const alloc = (io) => (cfg) => buildBudgetAllocationPlan({ read: io.read, cfg, month: '2026-12', items: [{ row: 6, amount: 4_000_000 }, { row: 7, amount: 3_000_000 }], now: NOW });

  test('đọc lại, ghi mọi ô trong một lệnh, ghi nhật ký', async () => {
    const io = fakeIO();
    const { cfg, store, id } = await approved(io, alloc(io));
    const r = await applyPlan(store, null, cfg, id, { by: 'owner@example.com', now: () => NOW, sheets: io });
    assert.equal(r.ok, true);
    assert.deepEqual(io.writes, [[{ tab: 'm122026', a1: 'N6', value: 4_000_000 }, { tab: 'm122026', a1: 'N7', value: 3_000_000 }]]);
    assert.equal(io.tabs.m122026[5][13], 4_000_000);
    const rec = await store.getPlan(id);
    assert.equal(rec.status, STATUS.DONE);
    assert.equal(rec.result.verify, undefined);
    const log = await store.listActions(id);
    assert.deepEqual(log.map((x) => x.event), ['plan_created', 'plan_approved', 'plan_start', 'op', 'op', 'plan_done']);
    assert.deepEqual(log[3].payload, { tab: 'm122026', row: 6, column: 'initial_budget', a1: 'N6', old: 0, new: 4_000_000 });
  });
  test('ô bị sửa sau khi lập plan: không ghi gì, plan bị từ chối', async () => {
    const io = fakeIO();
    const { cfg, store, id } = await approved(io, alloc(io));
    io.tabs.m122026[6][13] = 500_000; // ai đó điền dòng 7 trong lúc chờ duyệt
    await assert.rejects(applyPlan(store, null, cfg, id, { by: 'owner@example.com', now: () => NOW, sheets: io }), (e) => e.code === 'PLAN_REJECTED' && /đã đổi từ 0 ₫ thành 500\.000 ₫/.test(e.message));
    assert.deepEqual(io.writes, []);
    assert.equal((await store.getPlan(id)).status, STATUS.REJECTED);
  });
  test('dòng bị chèn làm lệch: không ghi', async () => {
    const io = fakeIO();
    const { cfg, store, id } = await approved(io, alloc(io));
    io.tabs.m122026.splice(2, 0, line({ ...GEAR, platform: 'TikTok' }));
    await assert.rejects(applyPlan(store, null, cfg, id, { now: () => NOW, sheets: io }), (e) => e.code === 'PLAN_REJECTED');
    assert.deepEqual(io.writes, []);
  });
  test('service chưa cấu hình ghi sheet: báo lỗi, plan giữ nguyên trạng thái đã duyệt', async () => {
    const io = fakeIO();
    const { cfg, store, id } = await approved(io, alloc(io));
    await assert.rejects(applyPlan(store, null, cfg, id, { now: () => NOW }), /chưa cấu hình đọc \/ ghi file ngân sách/);
    assert.equal((await store.getPlan(id)).status, STATUS.APPROVED);
  });
  test('ghi lỗi: plan dừng, báo lỗi', async () => {
    const io = fakeIO();
    const { cfg, store, id } = await approved(io, alloc(io));
    const r = await applyPlan(store, null, cfg, id, { now: () => NOW, sheets: { read: io.read, write: async () => { throw new Error('403'); } } });
    assert.equal(r.ok, false);
    assert.equal((await store.getPlan(id)).status, STATUS.STOPPED);
  });
});

describe('Một link cho cả yêu cầu: plan gộp ô sheet + thao tác Meta', () => {
  async function mixed(io) {
    const cfg = cfgWith();
    const client = fakeClient(cfg);
    const sheet = await buildBudgetAdditionalPlan({ read: io.read, cfg, month: '2026-12', items: [{ row: 2, amount: 1_000_000 }], now: NOW });
    const meta = await buildSetBudgetPlan(client, cfg, '555', '1.100.000');
    const plan = { ...meta, ops: [...sheet.ops, ...meta.ops], sheet: sheet.sheet };
    validatePlanStructure(plan, cfg);
    const store = createMemoryStore({ now: () => NOW });
    const rec = await savePlan(store, cfg, plan, { requestedBy: 'owner@example.com', now: NOW });
    await approvePlan(store, rec.plan_id, { by: 'owner@example.com', sha256: rec.sha256, now: NOW });
    return { cfg, client, store, rec, id: rec.plan_id };
  }
  test('ghi sheet trước rồi gửi Meta, nhật ký đủ cả hai', async () => {
    const io = fakeIO();
    const { cfg, client, store, id } = await mixed(io);
    const r = await applyPlan(store, client, cfg, id, { by: 'owner@example.com', now: () => NOW, sheets: io });
    assert.equal(r.ok, true);
    assert.deepEqual(io.writes, [[{ tab: 'm122026', a1: 'P2', value: 1_000_000 }]]);
    assert.deepEqual(client.posts.map((p) => p.path), ['/555']);
    assert.deepEqual(r.done.map((d) => d.n), [1, 2]);
    const log = await store.listActions(id);
    assert.deepEqual(log.map((x) => x.event), ['plan_created', 'plan_approved', 'plan_start', 'op', 'op', 'plan_done']);
    assert.equal(log[3].method, 'SHEET');
    assert.equal(log[4].endpoint, '/555');
  });
  test('ô sheet bị sửa trong lúc chờ duyệt: không ghi sheet, không gửi Meta', async () => {
    const io = fakeIO();
    const { cfg, client, store, id } = await mixed(io);
    io.tabs.m122026[1][15] = 300_000;
    await assert.rejects(applyPlan(store, client, cfg, id, { now: () => NOW, sheets: io }), (e) => e.code === 'PLAN_REJECTED' && /chưa ghi gì vào sheet, chưa gửi gì lên Meta/.test(e.message));
    assert.deepEqual(io.writes, []);
    assert.equal(client.posts.length, 0);
  });
  test('guard Meta từ chối lúc chạy: cũng không ghi sheet', async () => {
    const io = fakeIO();
    const { cfg, client, store, id } = await mixed(io);
    client.db['555'].campaign_name = 'Camp khác';
    await assert.rejects(applyPlan(store, client, cfg, id, { now: () => NOW, sheets: io }), (e) => e.code === 'PLAN_REJECTED');
    assert.deepEqual(io.writes, []);
  });
  test('ghi sheet lỗi: dừng, không gửi Meta', async () => {
    const io = fakeIO();
    const { cfg, client, store, id } = await mixed(io);
    const r = await applyPlan(store, client, cfg, id, { now: () => NOW, sheets: { read: io.read, write: async () => { throw new Error('403'); } } });
    assert.equal(r.ok, false);
    assert.equal(r.failedAt, 1);
    assert.equal(client.posts.length, 0);
    assert.equal((await store.getPlan(id)).status, STATUS.STOPPED);
  });
  test('Meta lỗi sau khi đã ghi sheet: dừng, kết quả ghi rõ ô sheet đã ghi', async () => {
    const io = fakeIO();
    const { cfg, client, store, id } = await mixed(io);
    client.failNextPostOn('555');
    const r = await applyPlan(store, client, cfg, id, { now: () => NOW, sheets: io });
    assert.equal(r.ok, false);
    assert.equal(r.failedAt, 2);
    assert.deepEqual(r.done.map((d) => d.id), ['m122026!P2']);
    assert.equal(io.writes.length, 1);
  });
  test('bản gọn cho Claude và trang duyệt hiện cả bảng ô sheet lẫn thao tác Meta trong một link', async () => {
    const io = fakeIO();
    const { cfg, rec } = await mixed(io);
    const md = planMarkdown(rec, cfg, NOW);
    assert.match(md, /Chờ duyệt · 2 thao tác: Sheet ngân sách ghi 1 ô \(tab m122026\) · Ad set điều chỉnh 1/);
    assert.match(md, /server ghi sheet trước rồi gửi Meta/);
    assert.equal((md.match(/LINK DUYỆT/g) ?? []).length, 1);
    const html = sheetPlanHtml(rec);
    assert.match(html, /1 cell to write/);
    assert.match(html, /The sheet is written first/);
  });
});

describe('Plan ngân sách tự kèm spend_cap của camp thuộc dòng bị đổi (một link)', () => {
  const M = 1_000_000;
  const setup = (over = {}, spent = 3 * M) => {
    const cfg = cfgWith({ allowCreate: true, budgetSheet: { ...CONF, minSpendCap: 2 * M }, ...over });
    const client = fakeClient(cfg, { 778: { id: '778', type: 'campaign', name: CAT, account_id: cfg.accountId, status: 'ACTIVE', spend_cap: String(10 * M), created_time: '2026-12-05T08:00:00+0700' } });
    const lookup = async (name) => ({ found: true, campaign: name, tab: 'm122026', row: 2, initial: 10 * M, adjusted: 0, additional: 0, total: 10 * M, spent,
      campaigns: [{ id: '777', name, status: 'PAUSED', spend_cap: 0, spent: 0, created_time: '2026-12-01T08:00:00+0700' }, { id: '778', name, status: 'ACTIVE', spend_cap: 10 * M, spent, created_time: '2026-12-05T08:00:00+0700' }] });
    return { cfg, client, lookup };
  };
  const additional = (cfg, io, amount) => buildBudgetAdditionalPlan({ read: io.read, cfg, month: '2026-12', items: [{ row: 2, amount }], now: NOW });
  test('thêm 1tr cho dòng: cùng plan có ô sheet và đổi spend_cap camp đang chạy lên tổng mới', async () => {
    const { cfg, client, lookup } = setup();
    const io = fakeIO();
    const plan = await addSpendCapsToSheetPlan(await additional(cfg, io, M), { client, cfg, budgetLookup: lookup, now: NOW });
    assert.deepEqual(plan.ops.map((o) => o.method === 'SHEET' ? 'sheet' : o.path), ['sheet', '/778']);
    assert.deepEqual(plan.ops[1].params, { spend_cap: String(11 * M) });
    assert.equal(plan.kind, undefined);
    assert.equal(plan.budgets[0].total, 11 * M);
    assert.equal(plan.budgets[0].total_before, 10 * M);
    assert.match(plan.description, /đổi spend_cap 1 campaign theo tổng mới/);
    const md = planMarkdown({ ...plan, plan_id: 'pl_x', status: STATUS.PENDING, expires_at: new Date(NOW + 300_000).toISOString() }, cfg, NOW);
    assert.equal((md.match(/LINK DUYỆT/g) ?? []).length, 1);
    assert.match(md, /Sheet ngân sách ghi 1 ô \(tab m122026\) · Campaign điều chỉnh 1/);
  });
  test('tổng mới chưa đủ đã chi + 2tr: chỉ ghi sheet, cảnh báo số cần thêm', async () => {
    const { cfg, client, lookup } = setup({}, 9.5 * M);
    const io = fakeIO();
    // đã chi 9,5tr, thêm 1tr => tổng 11tr < 9,5tr + 2tr: Meta không cho sửa, cần thêm ít nhất 500.000 ₫ nữa
    const plan = await addSpendCapsToSheetPlan(await additional(cfg, io, M), { client, cfg, budgetLookup: lookup, now: NOW });
    assert.ok(plan.ops.every((o) => o.method === 'SHEET'));
    assert.match(plan.warnings.join(' '), /Muốn sửa cả spend_cap thì ngân sách tổng phải tăng thêm ít nhất 500\.000 ₫ \(lên 11\.500\.000 ₫\)/);
  });
  test('dòng đã có bài trong cùng đề xuất tính spend_cap (skipRows): không tính lại', async () => {
    const { cfg, client, lookup } = setup();
    const io = fakeIO();
    const plan = await addSpendCapsToSheetPlan(await additional(cfg, io, M), { client, cfg, budgetLookup: lookup, now: NOW, skipRows: new Set(['m122026:2']) });
    assert.equal(plan.kind, 'sheet');
    assert.equal(plan.ops.length, 1);
  });
  test('tài khoản chưa cho tạo mới: giữ plan chỉ ghi sheet như cũ', async () => {
    const { cfg, client, lookup } = setup({ allowCreate: false });
    const io = fakeIO();
    const plan = await addSpendCapsToSheetPlan(await additional(cfg, io, M), { client, cfg, budgetLookup: lookup, now: NOW });
    assert.equal(plan.kind, 'sheet');
    assert.equal(plan.ops.length, 1);
  });
});

describe('Tra bảng phân loại (read_taxonomy)', async () => {
  const { readTaxonomy } = await import('../src/budget.js');
  const H = ['category_level_1_code', 'category_level_1', 'category_level_1_name', 'category_level_2_code', 'category_level_2_name', 'pillar', 'category_level_3_code', 'category_level_3_name_en', 'ad_code', 'ad_code_actual', 'category_level_3_name', 'stage', 'stage_repeat'];
  const tabs = {
    category_level_2: [
      H,
      ['3', 'Diaper', 'Bỉm, tã cho bé', '311', 'Bỉm, tã cho bé', 'BimTa', '31111', 'Pull-up Diaper', 'PDP', 'DPR', 'Tã quần', '', ''],
      ['3', 'Diaper', 'Bỉm, tã cho bé', '311', 'Bỉm, tã cho bé', 'BimTa', '31112', 'Tape Diaper', 'TDP', 'DPR', 'Tã dán', '', ''],
      ['2', 'Nutrition', 'Sữa', '211', 'Sữa cho bé', 'SuaBot', '21111', 'Powdered Milk', 'PWD', 'PWD', 'Sữa bột', '', ''],
    ],
  };
  const read = async (t) => tabs[t] ?? null;
  test('tìm không dấu trong mọi cột hiển thị; không query thì đếm theo ngành', async () => {
    const md = await readTaxonomy(read, CONF, { query: 'ta dan' });
    assert.match(md, /1 nhóm khớp "ta dan"/);
    assert.match(md, /\| Diaper \| 311 \| Bỉm, tã cho bé \| BimTa \| DPR \| TDP \| Tã dán \| Tape Diaper \|/);
    assert.match(await readTaxonomy(read, CONF, { query: 'DPR' }), /^2 nhóm khớp/);
    assert.match(await readTaxonomy(read, CONF), /3 nhóm\.\n- Diaper: 2\n- Nutrition: 1/);
    assert.match(await readTaxonomy(async () => null, CONF, { query: 'x' }), /Không có tab category_level_2/);
  });
});
