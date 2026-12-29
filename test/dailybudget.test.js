// Gợi ý ngân sách ngày cho ad set mới (adset.md S18) và chặn đổi ngân sách trong 48 giờ (S19) — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { suggestDailyBudget, estimateDailyBudget, runningPostSpends } from '../src/core/dailybudget.js';
import { buildPostAdsPlan } from '../src/core/postads.js';
import { buildSetBudgetPlan } from '../src/core/plans.js';
import { parsePostAds } from '../src/postads-config.js';
import { createMemoryStore } from '../src/store/memory.js';
import { PATHS } from '../src/config.js';
import { testConfig, CAT } from './helpers.js';

const raw = () => JSON.parse(readFileSync(join(PATHS.rules, 'kids', 'marketing', 'post-ads.json'), 'utf8'));
function postAds(mut) {
  const j = raw();
  let n = 1000;
  for (const [region, list] of Object.entries(j.provinces)) {
    if (region.startsWith('_')) continue;
    for (const p of list) p.key = String(++n);
  }
  mut?.(j);
  return parsePostAds(j);
}
const S = postAds().budgetSuggestion;
const DEC = { y: 2026, m: 12, cap: 2_000_000 };

describe('post-ads.json budget_suggestion', () => {
  test('bản trong rules: chuẩn 100.000, tối đa 400.000, làm tròn 50.000, đuổi 7 ngày, post ngắn 1.000.000, chặn 48 giờ', () => {
    assert.deepEqual({ ...S, unknownSpend: { ...S.unknownSpend }, underDelivery: { ...S.underDelivery } }, { nearGap: 100_000, slowDownDays: 4, base: 100_000, max: 400_000, round: 50_000, catchUpDays: 7, shortTarget: 1_000_000, shortMaxTotal: 1_500_000, shortRound: 50_000, shortConfirmLastDay: true, minChangeHours: 48, unknownSpend: { stepDays: 5, step: 50_000 }, underDelivery: { days: 3, pct: 70 } });
  });
  test('từ chối cấu hình sai; không khai báo thì null', () => {
    assert.throws(() => postAds((j) => { j.budget_suggestion.max = 50_000; }), /max/);
    assert.throws(() => postAds((j) => { j.budget_suggestion.catch_up_days = 0; }), /catch_up_days/);
    assert.throws(() => postAds((j) => { j.budget_suggestion.under_delivery.pct = 100; }), /under_delivery.pct/);
    assert.throws(() => postAds((j) => { j.budget_suggestion.near_gap = -1; }), /near_gap/);
    assert.throws(() => postAds((j) => { j.budget_suggestion.slow_down_days = 1; }), /slow_down_days/);
    assert.equal(postAds((j) => { delete j.budget_suggestion; }).budgetSuggestion, null);
  });
});

describe('suggestDailyBudget (S18)', () => {
  test('post đầu tháng: mức chuẩn', () => {
    const r = suggestDailyBudget(S, { ...DEC, startDay: 1 });
    assert.equal(r.amount, 100_000);
    assert.equal(r.kind, 'base');
  });
  test('ví dụ của người dùng: post kia đã chi 1.000.000 => 250.000, không phải 400.000', () => {
    const r = suggestDailyBudget(S, { ...DEC, startDay: 11, running: [1_000_000] });
    assert.equal(r.amount, 250_000); // 100.000 + 1.000.000 ÷ 7 = 242.857 → 250.000
    assert.equal(r.catchUpDays, 7); // đuổi 150.000/ngày
    assert.equal(r.reachDay, 18);
  });
  test('khoảng cách = trung bình các post đang chạy', () => {
    assert.equal(suggestDailyBudget(S, { ...DEC, startDay: 11, running: [400_000, 600_000] }).amount, 200_000); // 100k + 500k ÷ 7 = 171k → 200k
  });
  test('khoảng cách lớn: không quá 400.000; không đuổi kịp trong tháng thì ghi rõ', () => {
    const r = suggestDailyBudget(S, { ...DEC, startDay: 25, running: [2_400_000] });
    assert.equal(r.amount, 400_000);
    assert.equal(r.window, 7);
    assert.equal(r.reached, false);
  });
  test('tháng còn ít hơn 7 ngày: đuổi trong số ngày còn lại', () => {
    const r = suggestDailyBudget(S, { ...DEC, startDay: 29, running: [500_000] });
    assert.equal(r.window, 3); // 29, 30, 31
    assert.equal(r.amount, 300_000); // 100k + 500k ÷ 3 = 266k → 300k
  });
  test('camp chưa có post nào đang chạy: đuổi theo chuẩn × số ngày đã qua (người dùng chốt 2026-12-25)', () => {
    assert.equal(suggestDailyBudget(S, { ...DEC, startDay: 15, running: [] }).amount, 300_000); // 1.400.000 ÷ 7 = 200k
    assert.equal(suggestDailyBudget(S, { ...DEC, startDay: 15 }).amount, 300_000);
    assert.equal(suggestDailyBudget(S, { ...DEC, startDay: 2 }).amount, 150_000); // 100k ÷ 7 = 14k → 114k → 150k
  });
  test('không vượt trần ngân sách ngày của tài khoản', () => {
    assert.equal(suggestDailyBudget(S, { ...DEC, cap: 200_000, startDay: 25, running: [2_400_000] }).amount, 200_000);
  });
  test('post có ngày dừng: 1.000.000 ÷ số ngày, làm tròn lên 50.000, sàn 100.000, tối đa 400.000 như post thường: sát ngày thì chấp nhận không đạt', () => {
    assert.equal(suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 12 }).amount, 350_000); // 3 ngày: 333.333 → 350.000
    assert.equal(suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 16 }).amount, 150_000); // 7 ngày: 142.857 → 150.000
    const two = suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 11 });
    assert.deepEqual([two.amount, two.total, two.reached, two.capped], [400_000, 800_000, false, true]); // 2 ngày: tối đa 400.000, chấp nhận 800.000
    const one = suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 10 });
    assert.deepEqual([one.amount, one.reached], [400_000, false]);
    const capped = suggestDailyBudget(S, { ...DEC, cap: 300_000, startDay: 10, endDay: 11 });
    assert.equal(capped.amount, 300_000); // trần tài khoản thấp hơn thì theo trần
  });
  test('post có ngày dừng kéo dài: giữ sàn 100.000, tổng vượt 1.500.000 thì đánh dấu (người dùng chốt 2026-12-25)', () => {
    const r = suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 29 }); // 20 ngày
    assert.equal(r.amount, 100_000);
    assert.equal(r.total, 2_000_000);
    assert.equal(r.over, true);
    assert.equal(suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 24 }).over, false); // 15 ngày = 1.500.000
  });
});

describe('runningPostSpends', () => {
  test('chỉ post đang chạy (ACTIVE, không có ngày dừng), số đã chi trong tháng', async () => {
    const calls = [];
    const client = {
      async getAll(path, params) {
        calls.push({ path, params });
        if (path.endsWith('/adsets')) return [
          { id: '1', effective_status: 'ACTIVE' },
          { id: '2', effective_status: 'ACTIVE', end_time: '2026-12-20T23:59:00+0700' },
          { id: '3', effective_status: 'PAUSED' },
          { id: '4', effective_status: 'ACTIVE' },
        ];
        return [{ adset_id: '1', spend: '900000' }, { adset_id: '2', spend: '500000' }];
      },
    };
    const r = await runningPostSpends(client, '777', { y: 2026, m: 12, now: Date.parse('2026-12-15T03:00:00Z') });
    assert.deepEqual(r, [900_000, 0]);
    assert.deepEqual(JSON.parse(calls[1].params.time_range), { since: '2026-12-01', until: '2026-12-15' });
  });
});

describe('plan_post_ads dùng gợi ý', () => {
  const NOON = Date.parse('2026-12-11T03:00:00Z'); // 10:00 ngày 11 giờ VN
  const ADSET = 'NAT|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal';
  const POST = { id: '999888_1', from: { id: '999888', name: 'KidsPlaza.vn' }, is_published: true, attachments: { data: [{ media_type: 'photo' }] } };
  const camp = { id: '777', name: CAT, objective: 'OUTCOME_ENGAGEMENT', status: 'ACTIVE', effective_status: 'ACTIVE' };
  function client(cfg, { failInsights = false } = {}) {
    return {
      async get() { return POST; },
      async getAll(path) {
        if (path.endsWith('/adsets')) return [{ id: '11', effective_status: 'ACTIVE' }];
        if (path.endsWith('/insights')) { if (failInsights) throw new Error('lỗi mạng'); return [{ adset_id: '11', spend: '1000000' }]; }
        return [camp];
      },
      async fetchTarget() { return { ...camp, type: 'campaign', account_id: cfg.accountId }; },
    };
  }
  const build = (over = {}, cOpts) => {
    const cfg = testConfig({ allowCreate: true, postAds: postAds() });
    return buildPostAdsPlan(client(cfg, cOpts), cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, noBudgetRowConfirmed: true, now: NOON, ...over });
  };
  test('không nêu số: đặt mức gợi ý, ghi lý do và ngày hạ về chuẩn', async () => {
    const plan = await build();
    const as = plan.ops.find((o) => o.path.endsWith('/adsets')).params;
    assert.equal(as.daily_budget, '250000');
    assert.ok(plan.notes.some((n) => /gợi ý 250\.000 ₫.*1 post đang chạy.*1\.000\.000 ₫.*18\/12.*48 giờ/.test(n)), plan.notes.join('\n'));
  });
  test('người dùng nêu số: theo người dùng, ghi kèm gợi ý; vượt 400.000 thì cảnh báo', async () => {
    const plan = await build({ dailyBudget: 500_000 });
    assert.equal(plan.ops.find((o) => o.path.endsWith('/adsets')).params.daily_budget, '500000');
    assert.ok(plan.notes.some((n) => /theo người dùng 500\.000 ₫; gợi ý theo rule \(adset\.md S18\) là 250\.000 ₫/.test(n)));
    assert.ok(plan.warnings.some((w) => /vượt mức 400\.000 ₫/.test(w)));
  });
  test('không đọc được số đã chi (ví dụ Meta giới hạn số lần gọi): ước theo ngày đặt, không đoán mức đuổi', async () => {
    const plan = await build({}, { failInsights: true }); // ngày 11: qua 2 nấc 5 ngày => 100k + 2 × 50k
    assert.equal(plan.ops.find((o) => o.path.endsWith('/adsets')).params.daily_budget, '200000');
    assert.ok(plan.warnings.some((w) => /Không đọc được số đã chi.*ước theo ngày đặt trong tháng.*Lập lại plan sau vài phút/.test(w)), plan.warnings.join(' | '));
    assert.ok(plan.notes.some((n) => /ước theo ngày đặt: 100\.000 ₫ \+ 50\.000 ₫ cho mỗi 5 ngày đã qua \(ngày 11–15\)/.test(n)), plan.notes.join(' | '));
  });
  test('bảng ước theo ngày: 1–5 100k, 6–10 150k, … tối đa max và trần tài khoản; không cấu hình thì mức chuẩn', () => {
    const s = { base: 100_000, max: 400_000, unknownSpend: { stepDays: 5, step: 50_000 } };
    const at = (d, cap = null, x = s) => estimateDailyBudget(x, { cap, startDay: d }).amount;
    assert.deepEqual([1, 5, 6, 10, 11, 16, 21, 26, 30, 31].map((d) => at(d)), [100_000, 100_000, 150_000, 150_000, 200_000, 250_000, 300_000, 350_000, 350_000, 400_000]);
    assert.equal(at(31, null, { ...s, unknownSpend: { stepDays: 3, step: 50_000 } }), 400_000);
    assert.equal(at(26, 200_000), 200_000);
    assert.equal(at(26, null, { base: 100_000, max: 400_000, unknownSpend: null }), 100_000);
  });
});

describe('plan_post_ads: bài có ngày dừng', () => {
  const ADSET = 'NAT|All|2244|Broad|Post|PRM|Announcement|Other|HotDeal';
  const POST = { id: '999888_1', from: { id: '999888', name: 'KidsPlaza.vn' }, is_published: true, attachments: { data: [{ media_type: 'photo' }] } };
  const cfg = () => testConfig({ allowCreate: true, postAds: postAds() });
  const cl = () => ({ async get() { return POST; }, async getAll() { return []; } });
  const build = (over) => buildPostAdsPlan(cl(), cfg(), { post: '999888_1', campaignName: CAT, adsetName: ADSET, noBudgetRowConfirmed: true, ...over });
  test('chỉ còn chạy đúng ngày cuối: dừng, hỏi người dùng; xác nhận rồi thì đặt tối đa 400.000', async () => {
    const day = Date.parse('2026-12-20T03:00:00Z'); // 10:00 ngày 20
    await assert.rejects(build({ now: day, endDate: '2026-12-20' }), /chỉ còn chạy đúng ngày cuối.*last_day_confirmed/);
    const late = Date.parse('2026-12-19T14:00:00Z'); // 21:00 ngày 19 → chạy từ 00:00 ngày 20
    await assert.rejects(build({ now: late, endDate: '2026-12-20' }), /sau 20:00/);
    const plan = await build({ now: day, endDate: '2026-12-20', lastDayConfirmed: true });
    assert.equal(plan.ops.find((o) => o.path.endsWith('/adsets')).params.daily_budget, '400000');
  });
  test('2 ngày (set thứ 6 chạy đến chủ nhật): tối đa 400.000/ngày, chấp nhận không đạt 1.000.000', async () => {
    const plan = await build({ now: Date.parse('2026-12-20T03:00:00Z'), endDate: '2026-12-21' });
    assert.equal(plan.ops.find((o) => o.path.endsWith('/adsets')).params.daily_budget, '400000');
    assert.ok(plan.notes.some((n) => /KHÔNG đạt 1\.000\.000 ₫ vì tối đa 400\.000 ₫\/ngày \(chạy sát ngày: chấp nhận\)/.test(n)), plan.notes.join('\n'));
  });
  test('kéo dài 20 ngày: sàn 100.000, cảnh báo tổng vượt 1.500.000', async () => {
    const plan = await build({ now: Date.parse('2026-12-10T03:00:00Z'), endDate: '2026-12-29' });
    assert.equal(plan.ops.find((o) => o.path.endsWith('/adsets')).params.daily_budget, '100000');
    assert.ok(plan.warnings.some((w) => /2\.000\.000 ₫, vượt mức mong muốn 1\.500\.000 ₫/.test(w)), plan.warnings.join('\n'));
  });
  test('người dùng nêu số làm tổng vượt 1.500.000: cảnh báo', async () => {
    const plan = await build({ now: Date.parse('2026-12-20T03:00:00Z'), endDate: '2026-12-22', dailyBudget: 600_000 });
    assert.ok(plan.warnings.some((w) => /600\.000 ₫ × 3 ngày = 1\.800\.000 ₫/.test(w)));
  });
});

describe('plan_set_budget: không đổi ngân sách một ad set trong 48 giờ (S19)', () => {
  const NOW = Date.parse('2026-12-15T03:00:00Z');
  const adset = (created) => ({ id: '555', type: 'adset', name: 'NAT|x', account_id: '111222333', status: 'ACTIVE', daily_budget: '200000', campaign_name: CAT, campaign_id: '777', created_time: created });
  const cfg = () => testConfig({ allowCreate: true, postAds: postAds() });
  const cl = (t) => ({ async fetchTarget() { return t; } });
  test('tạo chưa đủ 48 giờ => từ chối, chỉ rõ cách vượt', async () => {
    await assert.rejects(buildSetBudgetPlan(cl(adset('2026-12-14T03:00:00+0000')), cfg(), '555', 100_000, { store: createMemoryStore(), now: NOW }), (e) => e.code === 'BUDGET_TOO_SOON' && /24 giờ/.test(e.message) && /allow_within_min_hours/.test(e.message));
  });
  test('tạo đã đủ 48 giờ, agent chưa đổi => được', async () => {
    const plan = await buildSetBudgetPlan(cl(adset('2026-12-12T03:00:00+0000')), cfg(), '555', 100_000, { store: createMemoryStore(), now: NOW });
    assert.equal(plan.ops[0].params.daily_budget, '100000');
  });
  test('agent đổi ngân sách ad set này chưa đủ 48 giờ trước => từ chối; đổi field khác hay lỗi thì không tính', async () => {
    const store = createMemoryStore({ now: () => Date.parse('2026-12-14T10:00:00Z') });
    await store.appendAction({ event: 'op', endpoint: '/555', payload: { status: 'PAUSED' }, result: { ok: true } });
    await store.appendAction({ event: 'op', endpoint: '/555', payload: { daily_budget: '300000' }, result: { ok: false } });
    const t = adset('2026-12-01T03:00:00+0000');
    await assert.doesNotReject(buildSetBudgetPlan(cl(t), cfg(), '555', 100_000, { store, now: NOW }));
    await store.appendAction({ event: 'op', endpoint: '/555', payload: { daily_budget: '200000' }, result: { ok: true } });
    await assert.rejects(buildSetBudgetPlan(cl(t), cfg(), '555', 100_000, { store, now: NOW }), (e) => e.code === 'BUDGET_TOO_SOON' && /lần đổi trước của agent/.test(e.message));
  });
  test('người dùng yêu cầu rõ: lập plan, cảnh báo trên plan', async () => {
    const plan = await buildSetBudgetPlan(cl(adset('2026-12-14T03:00:00+0000')), cfg(), '555', 100_000, { store: createMemoryStore(), now: NOW, allowWithinMinHours: true });
    assert.ok(plan.warnings.some((w) => /chưa qua 48 giờ.*theo yêu cầu rõ của người dùng/.test(w)));
  });
  test('rule không khai báo min_change_hours => không chặn', async () => {
    const c = testConfig({ allowCreate: true, postAds: postAds((j) => { delete j.budget_suggestion; }) });
    await assert.doesNotReject(buildSetBudgetPlan(cl(adset('2026-12-15T02:00:00+0000')), c, '555', 100_000, { store: createMemoryStore(), now: NOW }));
  });
});
