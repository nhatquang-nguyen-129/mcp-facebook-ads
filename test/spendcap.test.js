// Campaign spending limit theo file ngân sách (campaign.md C19, C21, C22): chia cho các camp cùng dòng, không bao giờ chặn.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { allocateSpendCaps } from '../src/budget.js';
import { buildSpendCapPlan } from '../src/core/spendcap.js';
import { buildPostAdsPlan, buildPostAdsBatch } from '../src/core/postads.js';
import { planHtmlSections } from '../src/core/render.js';
import { testConfig, CAT } from './helpers.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PATHS } from '../src/config.js';
import { parsePostAds } from '../src/postads-config.js';

const M = 1_000_000;
const MIN = 2 * M;
const row = (campaigns, over = {}) => ({ found: true, campaign: CAT, tab: 'm122026', row: 5, total: 10 * M, spent: campaigns.reduce((a, c) => a + (c.spent ?? 0), 0), campaigns, ...over });
const camp = (id, status, cap, spent, day) => ({ id, name: CAT, status, spend_cap: cap, spent, created_time: `2026-12-${day}T08:00:00+0700` });

describe('allocateSpendCaps', () => {
  test('camp đầu tiên của dòng: spend_cap = ngân sách tổng', () => {
    const r = allocateSpendCaps(row([]), { newCampaign: { ref: 'campaign', name: CAT }, minCap: MIN });
    assert.deepEqual(r.caps, [{ ref: 'campaign', name: CAT, old: 0, new: 10 * M }]);
    assert.deepEqual(r.warnings, []);
  });

  test('chủ ý tạo camp thứ 2: camp mới = tổng trừ spend_cap của camp đang bật', () => {
    const r = allocateSpendCaps(row([camp('1', 'ACTIVE', 6 * M, 3 * M, '01')]), { newCampaign: { ref: 'campaign', name: CAT }, minCap: MIN });
    assert.deepEqual(r.caps, [{ ref: 'campaign', name: CAT, old: 0, new: 4 * M }]);
  });

  test('camp đã tắt tính theo số đã chi, không theo spend_cap', () => {
    const r = allocateSpendCaps(row([camp('1', 'PAUSED', 6 * M, 1 * M, '01')]), { newCampaign: { ref: 'campaign', name: CAT }, minCap: MIN });
    assert.equal(r.caps[0].new, 9 * M);
    assert.match(r.notes.join(' '), /1 tắt tính 1\.000\.000 ₫ \(đã chi\)/);
  });

  test('phần còn lại dưới 2 triệu: không đặt, chỉ cảnh báo, không chặn', () => {
    const r = allocateSpendCaps(row([camp('1', 'ACTIVE', 8.5 * M, 3 * M, '01')]), { newCampaign: { ref: 'campaign', name: CAT }, minCap: MIN });
    assert.deepEqual(r.caps, []);
    assert.match(r.warnings.join(' '), /1\.500\.000 ₫, dưới mức tối thiểu 2\.000\.000 ₫ nên không đặt spend_cap/);
  });

  test('camp tạo tay đang bật chưa có spend_cap: bắt buộc đặt bằng phần còn lại nếu ≥ 2 triệu', () => {
    const r = allocateSpendCaps(row([camp('1', 'PAUSED', 0, 2 * M, '01'), camp('2', 'ACTIVE', 0, 1 * M, '03'), camp('3', 'ACTIVE', 3 * M, 1 * M, '05')]), { minCap: MIN });
    // 3 là camp mới nhất đang chạy: nhận phần còn lại sau camp 1 (đã chi 2tr) và camp 2
    assert.deepEqual(r.caps, [{ id: '2', name: CAT, old: 0, new: 8 * M }]);
    assert.match(r.warnings.join(' '), /campaign 3: 0 ₫, dưới mức tối thiểu/);
  });

  test('ngân sách tổng đổi giữa tháng: phần chênh vào camp mới nhất (C21)', () => {
    const r = allocateSpendCaps(row([camp('1', 'ACTIVE', 6 * M, 2 * M, '01'), camp('2', 'ACTIVE', 4 * M, 1 * M, '10')], { total: 13 * M }), { minCap: MIN });
    assert.deepEqual(r.caps, [{ id: '2', name: CAT, old: 4 * M, new: 7 * M }]);
  });

  test('đã khớp thì không đổi; hạ xuống dưới số đã chi thì không hạ, chỉ cảnh báo', () => {
    assert.deepEqual(allocateSpendCaps(row([camp('1', 'ACTIVE', 6 * M, 2 * M, '01'), camp('2', 'ACTIVE', 4 * M, 1 * M, '10')]), { minCap: MIN }).caps, []);
    const r = allocateSpendCaps(row([camp('1', 'ACTIVE', 6 * M, 2 * M, '01'), camp('2', 'ACTIVE', 4 * M, 3.5 * M, '10')], { total: 9 * M }), { minCap: MIN });
    assert.deepEqual(r.caps, []);
    assert.match(r.warnings.join(' '), /chưa cao hơn số đã chi 3\.500\.000 ₫ ít nhất 2\.000\.000 ₫ \(Meta không cho sửa\)/);
  });

  test('tổng vượt ngân sách: chỉ cảnh báo', () => {
    const r = allocateSpendCaps(row([camp('1', 'ACTIVE', 11 * M, 2 * M, '01'), camp('2', 'ACTIVE', 4 * M, 1 * M, '10')]), { minCap: MIN });
    assert.deepEqual(r.caps, []);
    assert.match(r.warnings.join(' '), /vượt ngân sách tổng 10\.000\.000 ₫: không chặn/);
  });

  test('không có dòng hoặc chưa đọc được số đã chi: không đặt', () => {
    assert.deepEqual(allocateSpendCaps({ found: false }).caps, []);
    assert.match(allocateSpendCaps(row([], { spent: null }), { newCampaign: { ref: 'c' } }).warnings[0], /Chưa đọc được số đã chi/);
  });
});

// ---- plan_post_ads và plan_spend_cap ----
const RULES_TEST_DIR = join(PATHS.root ?? join(PATHS.rules, '..'), 'rules', 'kids', 'marketing');
function postAds() {
  const raw = JSON.parse(readFileSync(join(RULES_TEST_DIR, 'post-ads.json'), 'utf8'));
  let n = 1000;
  for (const [region, list] of Object.entries(raw.provinces)) {
    if (region.startsWith('_')) continue;
    for (const p of list) p.key = String(++n);
  }
  return parsePostAds(raw);
}
const POST = { id: '999888_1', from: { id: '999888', name: 'KidsPlaza' }, is_published: true, created_time: '2026-12-10T00:00:00+0000', permalink_url: 'https://x', attachments: { data: [{ media_type: 'photo' }] } };
function setup(campaigns) {
  const cfg = testConfig({ allowCreate: true, postAds: postAds(), budgetSheet: { minSpendCap: MIN } });
  const client = {
    async get(path) {
      if (path === '/999888_1' || path === '/999888') return path === '/999888' ? { id: '999888', name: 'KidsPlaza' } : POST;
      return { data: [] };
    },
    async getAll() {
      return campaigns;
    },
    async fetchTarget(id) {
      const c = campaigns.find((x) => x.id === String(id));
      if (!c) throw new Error('không có');
      return { ...c, type: 'campaign', account_id: cfg.accountId };
    },
  };
  return { cfg, client };
}
const NOON = Date.parse('2026-12-15T03:00:00Z');
const ADSET = 'VIE|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal';
const lookupOf = (campaigns, total = 10 * M) => async (name) => row(campaigns, { total });

describe('plan_post_ads đặt spend_cap', () => {
  test('camp mới đầu tiên của dòng: gửi spend_cap = ngân sách tổng khi tạo campaign', async () => {
    const s = setup([]);
    const plan = await buildPostAdsPlan(s.client, s.cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, budgetLookup: lookupOf([]), now: NOON });
    const c = plan.ops.find((o) => o.ref === 'campaign');
    assert.equal(c.params.spend_cap, '10000000');
    assert.match(planHtmlSections(plan), /Campaign spending limit<\/div><div class="fv">10\.000\.000 ₫/);
  });

  test('chủ ý tạo thêm camp cùng tên (new_campaign): camp mới nhận phần còn lại', async () => {
    const a = { ...camp('777', 'ACTIVE', 6 * M, 2 * M, '01'), objective: 'OUTCOME_ENGAGEMENT' };
    const s = setup([a]);
    const plan = await buildPostAdsPlan(s.client, s.cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, newCampaign: true, budgetLookup: lookupOf([a]), now: NOON });
    assert.equal(plan.ops.find((o) => o.ref === 'campaign').params.spend_cap, '4000000');
    assert.equal(plan.ops.length, 4);
  });

  test('thêm ad set vào camp có sẵn chưa có spend_cap: plan đặt spend_cap cho camp đó trước', async () => {
    const a = { ...camp('777', 'PAUSED', 0, 1 * M, '01'), objective: 'OUTCOME_ENGAGEMENT' };
    const s = setup([a]);
    const plan = await buildPostAdsPlan(s.client, s.cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, budgetLookup: lookupOf([a]), now: NOON });
    assert.equal(plan.ops[0].path, '/777');
    assert.deepEqual(plan.ops[0].params, { spend_cap: '10000000' });
    assert.match(planHtmlSections(plan), /<h3 class="grp">Edited<\/h3>[\s\S]*Campaign spending limit[\s\S]*None[\s\S]*10\.000\.000 ₫/);
  });

  test('phần còn lại dưới 2 triệu: vẫn lập plan, không gửi spend_cap, có cảnh báo', async () => {
    const a = { ...camp('777', 'ACTIVE', 9 * M, 2 * M, '01'), objective: 'OUTCOME_ENGAGEMENT' };
    const s = setup([a]);
    const plan = await buildPostAdsPlan(s.client, s.cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, newCampaign: true, budgetLookup: lookupOf([a]), now: NOON });
    assert.equal(plan.ops.find((o) => o.ref === 'campaign').params.spend_cap, undefined);
    assert.ok(plan.warnings.some((w) => /dưới mức tối thiểu/.test(w)));
  });

  test('new_campaign và campaign_id cùng lúc => từ chối', async () => {
    const s = setup([]);
    await assert.rejects(buildPostAdsPlan(s.client, s.cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, newCampaign: true, campaignId: '777', budgetLookup: lookupOf([]), now: NOON }), /Chỉ chọn một/);
  });
});

describe('plan_spend_cap', () => {
  test('ngân sách tổng tăng: đổi spend_cap của camp mới nhất', async () => {
    const list = [camp('777', 'ACTIVE', 6 * M, 2 * M, '01'), camp('778', 'ACTIVE', 4 * M, 1 * M, '10')];
    const s = setup(list);
    const plan = await buildSpendCapPlan(s.client, s.cfg, '777', lookupOf(list, 13 * M), { now: NOON });
    assert.equal(plan.ops.length, 1);
    assert.equal(plan.ops[0].path, '/778');
    assert.deepEqual(plan.ops[0].params, { spend_cap: '7000000' });
    assert.equal(plan.action, 'spend-cap');
  });
  test('đã khớp thì báo không có gì cần đổi; thiếu dòng ngân sách thì báo', async () => {
    const list = [camp('777', 'ACTIVE', 10 * M, 2 * M, '01')];
    const s = setup(list);
    await assert.rejects(buildSpendCapPlan(s.client, s.cfg, '777', lookupOf(list), { now: NOON }), /không có gì cần đổi/);
    await assert.rejects(buildSpendCapPlan(s.client, s.cfg, '777', async () => ({ found: false, detail: 'x' }), { now: NOON }), /không đặt spend_cap\{rule:budget_row\}/);
    await assert.rejects(buildSpendCapPlan(s.client, s.cfg, '777', null), /Chưa cấu hình file ngân sách/);
  });
});

describe('Các trường hợp gửi bài khi có dòng ngân sách (tổng 10tr, tối thiểu 2tr)', () => {
  const C = (cap, status = 'ACTIVE') => ({ ...camp('777', status, cap, 3 * M, '01'), objective: 'OUTCOME_ENGAGEMENT' });
  const go = (camps, over = {}) => {
    const s = setup(camps);
    return buildPostAdsPlan(s.client, s.cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, budgetLookup: lookupOf(camps), now: NOON, ...over });
  };
  test('camp có sẵn đã có spend_cap bằng tổng: chỉ thêm ad set, không sửa camp', async () => {
    const plan = await go([C(10 * M)]);
    assert.deepEqual(plan.ops.map((o) => o.ref ?? o.path), ['adset', 'creative', 'ad']);
    assert.equal(plan.ops[0].params.campaign_id, '777');
  });
  test('chỉ thêm bài, camp có sẵn spend_cap thấp hơn tổng (chênh lớn hay nhỏ hơn 2tr): nâng lên bằng tổng', async () => {
    for (const cap of [6 * M, 8.5 * M]) {
      const plan = await go([C(cap)]);
      assert.equal(plan.ops[0].path, '/777');
      assert.deepEqual(plan.ops[0].params, { spend_cap: '10000000' });
    }
  });
  test('tạo thêm camp, camp cũ chiếm hết tổng: camp mới không có spend_cap, cảnh báo', async () => {
    const plan = await go([C(10 * M)], { newCampaign: true });
    assert.equal(plan.ops.find((o) => o.ref === 'campaign').params.spend_cap, undefined);
    assert.ok(plan.warnings.some((w) => /0 ₫, dưới mức tối thiểu/.test(w)));
  });
  test('tạo thêm camp khi camp cũ đã tắt: tính theo số đã chi', async () => {
    const plan = await go([C(6 * M, 'PAUSED')], { newCampaign: true });
    assert.equal(plan.ops.find((o) => o.ref === 'campaign').params.spend_cap, '7000000');
  });
  test('2 camp trùng tên, người dùng chọn camp cũ hơn: không sửa spend_cap khi đã khớp tổng', async () => {
    const camps = [C(6 * M), { ...camp('778', 'ACTIVE', 4 * M, 1 * M, '10'), objective: 'OUTCOME_ENGAGEMENT' }];
    await assert.rejects(go(camps), /Có 2 campaign cùng tên[\s\S]*777[\s\S]*778[\s\S]*campaign_id/);
    const plan = await go(camps, { campaignId: '777' });
    assert.deepEqual(plan.ops.map((o) => o.ref), ['adset', 'creative', 'ad']);
  });
});

describe('Meta chỉ cho sửa spend_cap khi mức mới ≥ số đã chi + 2.000.000 ₫', () => {
  test('camp mới nhất: mức mới đủ cao hơn số đã chi thì sửa, thiếu thì giữ và cảnh báo', () => {
    // đã chi 7tr, tổng đổi xuống 8,5tr: 8,5tr < 7tr + 2tr => không sửa, giữ 10tr
    let r = allocateSpendCaps(row([camp('1', 'ACTIVE', 10 * M, 7 * M, '01')], { total: 8.5 * M }), { minCap: MIN });
    assert.deepEqual(r.caps, []);
    assert.match(r.warnings.join(' '), /8\.500\.000 ₫, chưa cao hơn số đã chi 7\.000\.000 ₫ ít nhất 2\.000\.000 ₫ \(Meta không cho sửa\): giữ spend_cap 10\.000\.000 ₫/);
    assert.match(r.warnings.join(' '), /Muốn sửa cả spend_cap thì ngân sách tổng phải tăng thêm ít nhất 500\.000 ₫ \(lên 9\.000\.000 ₫\)/);
    // tổng 9tr = đã chi 7tr + 2tr: đúng ngưỡng thì được
    r = allocateSpendCaps(row([camp('1', 'ACTIVE', 10 * M, 7 * M, '01')], { total: 9 * M }), { minCap: MIN });
    assert.deepEqual(r.caps, [{ id: '1', name: CAT, old: 10 * M, new: 9 * M }]);
  });
  test('camp đang bật chưa có spend_cap: phần còn lại phải ≥ đã chi + 2tr', () => {
    const r = allocateSpendCaps(row([camp('2', 'ACTIVE', 0, 7 * M, '03'), camp('3', 'ACTIVE', 0, 0, '05')], { total: 8 * M }), { minCap: MIN });
    assert.ok(!r.caps.some((c) => c.id === '2'));
    assert.match(r.warnings.join(' '), /Campaign 2 đang bật, chưa có spend_cap; phần còn lại 8\.000\.000 ₫ chưa cao hơn số đã chi 7\.000\.000 ₫/);
    assert.match(r.warnings.join(' '), /tăng thêm ít nhất 1\.000\.000 ₫ \(lên 9\.000\.000 ₫\)/);
  });
});

describe('plan_post_ads kèm đổi ngân sách sheet cùng yêu cầu (budget_change): một link', () => {
  const COLS = { initial: 'initial_budget', adjusted: 'adjusted_budget', additional: 'additional_budget' };
  const sheetOp = (row, column, old, value, tab = 'm122026') => ({ method: 'SHEET', path: `sheet:${tab}!K${row}`, params: { tab, row, column, a1: `K${row}`, old, new: value }, key: {}, summary: { action: 'Bổ sung' } });
  const budgetPlan = (ops) => ({ ops, sheet: { tab: 'm122026', month: '2026-12', caps: {}, totals: null }, warnings: ['Chưa khai báo trần additional'] });
  test('ô sheet đứng đầu plan, spend_cap tính theo tổng sau khi ghi, cùng một plan', async () => {
    const a = { ...camp('777', 'ACTIVE', 10 * M, 3 * M, '01'), objective: 'OUTCOME_ENGAGEMENT' };
    const s = setup([a]);
    s.cfg.budgetSheet.budgetColumns = COLS;
    const lookup = async () => row([a], { initial: 10 * M, adjusted: 0, additional: 0 });
    const plan = await buildPostAdsPlan(s.client, s.cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, budgetLookup: lookup, budgetPlan: budgetPlan([sheetOp(5, 'additional_budget', 0, 5 * M)]), now: NOON });
    assert.deepEqual(plan.ops.map((o) => o.method === 'SHEET' ? 'sheet' : o.ref ?? o.path), ['sheet', '/777', 'adset', 'creative', 'ad']);
    assert.deepEqual(plan.ops[1].params, { spend_cap: '15000000' });
    assert.equal(plan.budgets[0].total, 15 * M);
    assert.equal(plan.budgets[0].total_before, 10 * M);
    assert.equal(plan.sheet.tab, 'm122026');
    assert.match(plan.description, /ghi 1 ô ngân sách trong tab m122026/);
    assert.ok(plan.warnings.includes('Chưa khai báo trần additional'));
    assert.ok(plan.notes.some((n) => /10\.000\.000 ₫ → 15\.000\.000 ₫/.test(n)));
  });
  test('thay đổi ngân sách không đụng dòng của camp, hoặc camp không có dòng: từ chối', async () => {
    const a = { ...camp('777', 'ACTIVE', 10 * M, 3 * M, '01'), objective: 'OUTCOME_ENGAGEMENT' };
    const s = setup([a]);
    s.cfg.budgetSheet.budgetColumns = COLS;
    const lookup = async () => row([a], { initial: 10 * M, adjusted: 0, additional: 0 });
    await assert.rejects(buildPostAdsPlan(s.client, s.cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, budgetLookup: lookup, budgetPlan: budgetPlan([sheetOp(9, 'additional_budget', 0, M)]), now: NOON }), /không đụng dòng ngân sách/);
    await assert.rejects(buildPostAdsPlan(s.client, s.cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, budgetLookup: async () => ({ found: false, detail: 'x' }), noBudgetRowConfirmed: true, budgetPlan: budgetPlan([sheetOp(5, 'additional_budget', 0, M)]), now: NOON }), /không gộp được/);
  });
});

describe('plan_post_ads nhiều bài (items): một đề xuất = một plan', () => {
  const ADSET2 = 'NOR|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal';
  test('hai bài vào camp chưa có: một lệnh tạo campaign, hai ad set nối vào', async () => {
    const s = setup([]);
    const items = [ADSET, ADSET2].map((adsetName) => ({ post: '999888_1', campaignName: CAT, adsetName }));
    const plan = await buildPostAdsBatch(s.client, s.cfg, items, { budgetLookup: lookupOf([]), now: NOON });
    assert.deepEqual(plan.ops.map((o) => o.ref), ['campaign', 'adset', 'creative', 'ad', 'adset_2', 'creative_2', 'ad_2']);
    assert.equal(plan.ops.find((o) => o.ref === 'adset_2').params.campaign_id, '$ref:campaign');
    assert.equal(plan.ops[0].params.spend_cap, '10000000');
    assert.match(plan.description, /^Đề xuất 2 bài/);
    assert.equal(plan.budgets.length, 1);
  });
  test('hai bài vào camp có sẵn chưa có limit: đặt spend_cap một lần', async () => {
    const a = { ...camp('777', 'PAUSED', 0, 1 * M, '01'), objective: 'OUTCOME_ENGAGEMENT' };
    const s = setup([a]);
    const items = [ADSET, ADSET2].map((adsetName) => ({ post: '999888_1', campaignName: CAT, adsetName }));
    const plan = await buildPostAdsBatch(s.client, s.cfg, items, { budgetLookup: lookupOf([a]), now: NOON });
    assert.deepEqual(plan.ops.map((o) => o.ref ?? o.path), ['/777', 'adset', 'creative', 'ad', 'adset_2', 'creative_2', 'ad_2']);
  });
  test('một bài không đạt: cả đề xuất dừng, báo đúng bài', async () => {
    const s = setup([]);
    const items = [{ post: '999888_1', campaignName: CAT, adsetName: ADSET }, { post: '999888_1', campaignName: 'Sai|ten', adsetName: ADSET2 }];
    await assert.rejects(buildPostAdsBatch(s.client, s.cfg, items, { budgetLookup: lookupOf([]), now: NOON }), /^Error: Bài 2 \(999888_1\): /);
  });
});
