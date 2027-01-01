// Gợi ý ngân sách ngày cho ad set mới (adset.md S18) và chặn đổi ngân sách trong 24 giờ (S19) — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { suggestDailyBudget, keepOrLower, simulateGlide, glideExcess } from '../src/core/dailybudget.js';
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
  test('bản trong rules: chuẩn 100.000, tối đa 400.000, làm tròn 50.000, hạ tối đa 100.000 mỗi lần, đuổi 7 ngày, chênh 50.000, ưu đãi ngắn đến 7 ngày nhắm 1.200.000, chặn 24 giờ', () => {
    assert.deepEqual({ ...S, underDelivery: { ...S.underDelivery } }, { nearGap: 50_000, maxStepDown: 100_000, base: 100_000, max: 400_000, round: 50_000, catchUpDays: 7, shortTarget: 1_200_000, shortMaxTotal: 1_500_000, shortRound: 50_000, shortConfirmLastDay: true, shortMaxDays: 7, minChangeHours: 24, underDelivery: { days: 3, pct: 70 } });
  });
  test('từ chối cấu hình sai hoặc khoá đã bỏ; không khai báo thì null', () => {
    assert.throws(() => postAds((j) => { j.budget_suggestion.max = 50_000; }), /max/);
    assert.throws(() => postAds((j) => { j.budget_suggestion.catch_up_days = 0; }), /catch_up_days/);
    assert.throws(() => postAds((j) => { j.budget_suggestion.under_delivery.pct = 100; }), /under_delivery.pct/);
    assert.throws(() => postAds((j) => { j.budget_suggestion.near_gap = 0; }), /near_gap phải là số nguyên dương/);
    assert.throws(() => postAds((j) => { delete j.budget_suggestion.near_gap; }), /near_gap/);
    for (const v of [75_000, 25_000]) assert.throws(() => postAds((j) => { j.budget_suggestion.max_step_down = v; }), /max_step_down phải là bội số của round/);
    assert.equal(postAds((j) => { delete j.budget_suggestion.max_step_down; }).budgetSuggestion.maxStepDown, 50_000);
    for (const k of ['slow_down_days', 'min_catch_days', 'unknown_spend']) assert.throws(() => postAds((j) => { j.budget_suggestion[k] = 4; }), new RegExp(`${k} đã bỏ`));
    assert.equal(postAds((j) => { delete j.budget_suggestion; }).budgetSuggestion, null);
  });
});

describe('giữ hoặc hạ dần (S19): keepOrLower, simulateGlide', () => {
  test('không bao giờ tăng; ở mức chuẩn thì giữ dù tụt xa', () => {
    assert.equal(keepOrLower(S, 100_000, 2_000_000), 100_000);
    for (const d of [150_000, 250_000, 400_000]) for (const g of [-500_000, 0, 300_000, 5_000_000]) assert.ok(keepOrLower(S, d, g) <= d);
  });
  test('đuổi còn xa: giữ; gần kịp: hạ 50.000 hoặc 100.000 (không quá max_step_down), không hạ sốc', () => {
    assert.equal(keepOrLower(S, 400_000, 1_500_000), 400_000);
    assert.equal(keepOrLower(S, 300_000, 300_000), 300_000);
    assert.equal(keepOrLower(S, 300_000, 200_000), 250_000);
    assert.equal(keepOrLower(S, 250_000, 50_000), 150_000);
    assert.equal(keepOrLower(S, 150_000, 0), 100_000);
  });
  test('vượt trước quá mức chênh (ví dụ Meta tiêu vượt ngân sách ngày): hạ quá 100.000 cho về trong mức chênh', () => {
    assert.equal(keepOrLower(S, 400_000, 0), 150_000); // về 150.000 rồi 100.000: vượt 50.000, đúng mức chênh
    assert.equal(keepOrLower(S, 250_000, -50_000), 100_000);
  });
  test('ví dụ set ngày 11 (thiếu 1.000.000) ở 300.000: giữ 4 ngày rồi hạ 3 lần, về 100.000 với chênh trong 50.000', () => {
    let amt = 300_000;
    let g = 1_000_000;
    const path = [];
    while (amt > 100_000) { g -= amt - 100_000; amt = keepOrLower(S, amt, g); path.push(amt); }
    assert.deepEqual(path, [300_000, 300_000, 300_000, 250_000, 150_000, 100_000]);
    assert.ok(Math.abs(g) <= 50_000, `chênh cuối ${g}`);
    assert.deepEqual(simulateGlide(S, 300_000, 1_000_000), { days: 6, changes: 3, finalGap: g });
  });
  test('mọi mức khởi đầu và khoảng thiếu: chênh cuối không quá 50.000; mỗi lần hạ không quá 100.000 khi đủ khoảng thiếu để trượt', () => {
    for (const d of [150_000, 200_000, 300_000, 400_000]) for (let gap = 300_000; gap <= 2_400_000; gap += 50_000) {
      const r = simulateGlide(S, d, gap);
      assert.ok(Math.abs(r.finalGap) <= 50_000, `${d} ${gap} → ${r.finalGap}`);
      if (gap >= glideExcess(S, d)) {
        let amt = d;
        let g = gap;
        while (amt > 100_000) { g -= amt - 100_000; const next = keepOrLower(S, amt, g); assert.ok(amt - next <= 100_000, `${d} ${gap}: ${amt} → ${next}`); amt = next; }
        assert.ok(r.changes <= (d - 100_000) / 50_000);
      }
    }
  });
});

describe('suggestDailyBudget (S18): đuổi bài lý tưởng chạy 100.000/ngày từ ngày 1', () => {
  test('ngày 1: mức chuẩn; ngày 2 đã thiếu 100.000 (quá mức chênh 50.000): 150.000, về chuẩn sau 2 ngày', () => {
    assert.deepEqual([suggestDailyBudget(S, { ...DEC, startDay: 1 }).kind, suggestDailyBudget(S, { ...DEC, startDay: 1 }).amount], ['base', 100_000]);
    const two = suggestDailyBudget(S, { ...DEC, startDay: 2 });
    assert.deepEqual([two.amount, two.catchUpDays, two.changes], [150_000, 2, 1]);
  });
  test('mức nhỏ nhất về chuẩn trong 7 ngày: ngày 5 → 200.000, ngày 11 → 250.000, ngày 15 → 350.000', () => {
    const at = (d) => suggestDailyBudget(S, { ...DEC, startDay: d });
    assert.deepEqual([at(5).amount, at(5).changes], [200_000, 1]);
    const r = at(11);
    assert.deepEqual([r.amount, r.gap, r.catchUpDays, r.changes, r.reachDay, r.inWindow], [250_000, 1_000_000, 7, 2, 18, true]);
    assert.deepEqual([at(15).amount, at(15).changes, at(15).inWindow], [350_000, 3, true]);
  });
  test('không kịp trong 7 ngày: tối đa 400.000; không kịp trong tháng thì ghi rõ', () => {
    const r = suggestDailyBudget(S, { ...DEC, startDay: 20 });
    assert.deepEqual([r.amount, r.inWindow, r.reached], [400_000, false, true]);
    const late = suggestDailyBudget(S, { ...DEC, startDay: 25 });
    assert.deepEqual([late.amount, late.reached, late.window], [400_000, false, 7]);
  });
  test('không vượt trần ngân sách ngày của tài khoản', () => {
    assert.equal(suggestDailyBudget(S, { ...DEC, cap: 200_000, startDay: 25 }).amount, 200_000);
  });
  test('ưu đãi ngắn (≤ 7 ngày): 1.200.000 ÷ số ngày (ngày đầu tính phần giờ còn lại), làm tròn lên 50.000, sàn 100.000, tối đa 400.000: sát ngày thì chấp nhận không đạt', () => {
    assert.equal(suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 16 }).amount, 200_000); // 7 ngày trọn: 171.429 → 200.000, tổng 1.400.000
    const wed = suggestDailyBudget(S, { ...DEC, startDay: 6, endDay: 10, firstDayFraction: 14 / 24 }); // thứ 4 10:00 đến Chủ nhật: 4,58 ngày
    assert.deepEqual([wed.kind, wed.amount, wed.total, wed.reached, wed.over], ['short', 300_000, 1_375_000, true, false]);
    const fri = suggestDailyBudget(S, { ...DEC, startDay: 8, endDay: 10, firstDayFraction: 14 / 24 }); // thứ 6 10:00: 2,58 ngày → 465.000, tối đa 400.000
    assert.deepEqual([fri.amount, fri.total, fri.reached, fri.capped], [400_000, 1_033_333, false, true]);
    const two = suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 11 });
    assert.deepEqual([two.amount, two.total, two.reached, two.capped], [400_000, 800_000, false, true]); // 2 ngày: tối đa 400.000, chấp nhận 800.000
    const one = suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 10 });
    assert.deepEqual([one.amount, one.reached], [400_000, false]);
    const capped = suggestDailyBudget(S, { ...DEC, cap: 300_000, startDay: 10, endDay: 11 });
    assert.equal(capped.amount, 300_000); // trần tài khoản thấp hơn thì theo trần
  });
  test('có ngày dừng nhưng chạy hơn 7 ngày: tính như bài thường (đuổi bài lý tưởng chạy 100.000/ngày từ ngày 1)', () => {
    const r = suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 29 }); // 20 ngày
    assert.deepEqual([r.kind, r.amount, r.runDays], ['catch_up', suggestDailyBudget(S, { ...DEC, startDay: 10 }).amount, 20]);
    assert.equal(suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 17 }).kind, 'catch_up'); // 8 ngày
    assert.equal(suggestDailyBudget(S, { ...DEC, startDay: 10, endDay: 16 }).kind, 'short'); // 7 ngày
  });
});

describe('plan_post_ads dùng gợi ý', () => {
  const NOON = Date.parse('2026-12-11T03:00:00Z'); // 10:00 ngày 11 giờ VN
  const ADSET = 'VIE|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal';
  const POST = { id: '999888_1', from: { id: '999888', name: 'KidsPlaza.vn' }, is_published: true, attachments: { data: [{ media_type: 'photo' }] } };
  const camp = { id: '777', name: CAT, objective: 'OUTCOME_ENGAGEMENT', status: 'ACTIVE', effective_status: 'ACTIVE' };
  function client(cfg) {
    const calls = [];
    return {
      calls,
      async get() { return POST; },
      async getAll(path) {
        calls.push(path);
        if (path.endsWith('/adsets')) return [{ id: '11', effective_status: 'ACTIVE' }];
        if (path.endsWith('/insights')) return [{ adset_id: '11', spend: '3000000' }];
        return [camp];
      },
      async fetchTarget() { return { ...camp, type: 'campaign', account_id: cfg.accountId }; },
    };
  }
  const build = (over = {}) => {
    const cfg = testConfig({ allowCreate: true, postAds: postAds() });
    const c = client(cfg);
    return buildPostAdsPlan(c, cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, noBudgetRowConfirmed: true, now: NOON, ...over }).then((plan) => ({ plan, c }));
  };
  test('không nêu số: mức theo bài lý tưởng chạy từ ngày 1, không đọc số đã chi của các bài trong camp', async () => {
    const { plan, c } = await build();
    const as = plan.ops.find((o) => o.path.endsWith('/adsets')).params;
    assert.equal(as.daily_budget, '250000');
    assert.ok(plan.notes.some((n) => /gợi ý 250\.000 ₫.*bài chạy 100\.000 ₫\/ngày từ ngày 1 \(đã chi 1\.000\.000 ₫\).*về 100\.000 ₫ trong 7 ngày.*18\/12.*2 lần hạ.*không tăng.*24 giờ/.test(n)), plan.notes.join('\n'));
    assert.ok(!c.calls.some((p) => p.endsWith('/insights')), 'không đọc insights của camp');
  });
  test('người dùng nêu số: theo người dùng, ghi kèm gợi ý; vượt 400.000 thì cảnh báo', async () => {
    const { plan } = await build({ dailyBudget: 500_000 });
    assert.equal(plan.ops.find((o) => o.path.endsWith('/adsets')).params.daily_budget, '500000');
    assert.ok(plan.notes.some((n) => /theo người dùng 500\.000 ₫; gợi ý theo rule \(adset\.md S18\) là 250\.000 ₫/.test(n)));
    assert.ok(plan.warnings.some((w) => /vượt mức 400\.000 ₫/.test(w)));
  });
});

describe('plan_post_ads: bài có ngày dừng', () => {
  const ADSET = 'VIE|All|2244|Broad|Post|PRM|Announcement|Other|HotDeal';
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
  test('2 ngày (set thứ 7 chạy đến Chủ nhật): tối đa 400.000/ngày, chấp nhận không đạt 1.200.000, job không tăng để bù', async () => {
    const plan = await build({ now: Date.parse('2026-12-20T03:00:00Z'), endDate: '2026-12-21' });
    assert.equal(plan.ops.find((o) => o.path.endsWith('/adsets')).params.daily_budget, '400000');
    assert.ok(plan.notes.some((n) => /ưu đãi ngắn \(chạy 2 ngày, không quá 7 ngày\): 1\.200\.000 ₫ ÷ 1,58 ngày.*KHÔNG đạt 1\.200\.000 ₫ vì tối đa 400\.000 ₫\/ngày \(chạy sát ngày: chấp nhận, job không tăng để bù\)/.test(n)), plan.notes.join('\n'));
  });
  test('5 ngày, tạo lúc 10:00: ngày đầu tính phần giờ còn lại → 300.000, tổng khoảng 1.375.000', async () => {
    const plan = await build({ now: Date.parse('2026-12-16T03:00:00Z'), endDate: '2026-12-20' });
    assert.equal(plan.ops.find((o) => o.path.endsWith('/adsets')).params.daily_budget, '300000');
  });
  test('kéo dài 20 ngày: hơn 7 ngày nên tính như bài thường, không cảnh báo vượt 1.500.000', async () => {
    const plan = await build({ now: Date.parse('2026-12-10T03:00:00Z'), endDate: '2026-12-29' });
    assert.equal(plan.ops.find((o) => o.path.endsWith('/adsets')).params.daily_budget, '250000'); // như bài thường set ngày 10
    assert.ok(plan.notes.some((n) => /bài có ngày dừng chạy 20 ngày \(hơn 7 ngày\) tính như bài thường/.test(n)), plan.notes.join('\n'));
    assert.ok(!plan.warnings.some((w) => /vượt mức mong muốn 1\.500\.000 ₫/.test(w)), plan.warnings.join('\n'));
  });
  test('người dùng nêu số làm tổng vượt 1.500.000: cảnh báo', async () => {
    const plan = await build({ now: Date.parse('2026-12-20T03:00:00Z'), endDate: '2026-12-22', dailyBudget: 600_000 });
    assert.ok(plan.warnings.some((w) => /600\.000 ₫ × 3 ngày = 1\.800\.000 ₫/.test(w)));
  });
});

describe('plan_set_budget: không đổi ngân sách một ad set trong 24 giờ (S19)', () => {
  const NOW = Date.parse('2026-12-15T03:00:00Z');
  const adset = (created) => ({ id: '555', type: 'adset', name: 'NAT|x', account_id: '111222333', status: 'ACTIVE', daily_budget: '200000', campaign_name: CAT, campaign_id: '777', created_time: created });
  const cfg = () => testConfig({ allowCreate: true, postAds: postAds() });
  const cl = (t) => ({ async fetchTarget() { return t; } });
  test('tạo chưa đủ 24 giờ => từ chối, chỉ rõ cách vượt', async () => {
    await assert.rejects(buildSetBudgetPlan(cl(adset('2026-12-14T10:00:00+0000')), cfg(), '555', 100_000, { store: createMemoryStore(), now: NOW }), (e) => e.code === 'BUDGET_TOO_SOON' && /24 giờ/.test(e.message) && /allow_within_min_hours/.test(e.message));
  });
  test('tạo đã đủ 24 giờ, agent chưa đổi => được', async () => {
    const plan = await buildSetBudgetPlan(cl(adset('2026-12-12T03:00:00+0000')), cfg(), '555', 100_000, { store: createMemoryStore(), now: NOW });
    assert.equal(plan.ops[0].params.daily_budget, '100000');
  });
  test('agent đổi ngân sách ad set này chưa đủ 24 giờ trước => từ chối; đổi field khác hay lỗi thì không tính', async () => {
    const store = createMemoryStore({ now: () => Date.parse('2026-12-14T10:00:00Z') });
    await store.appendAction({ event: 'op', endpoint: '/555', payload: { status: 'PAUSED' }, result: { ok: true } });
    await store.appendAction({ event: 'op', endpoint: '/555', payload: { daily_budget: '300000' }, result: { ok: false } });
    const t = adset('2026-12-01T03:00:00+0000');
    await assert.doesNotReject(buildSetBudgetPlan(cl(t), cfg(), '555', 100_000, { store, now: NOW }));
    await store.appendAction({ event: 'op', endpoint: '/555', payload: { daily_budget: '200000' }, result: { ok: true } });
    await assert.rejects(buildSetBudgetPlan(cl(t), cfg(), '555', 100_000, { store, now: NOW }), (e) => e.code === 'BUDGET_TOO_SOON' && /lần đổi trước của agent/.test(e.message));
  });
  test('người dùng yêu cầu rõ: lập plan, cảnh báo trên plan', async () => {
    const plan = await buildSetBudgetPlan(cl(adset('2026-12-14T10:00:00+0000')), cfg(), '555', 100_000, { store: createMemoryStore(), now: NOW, allowWithinMinHours: true });
    assert.ok(plan.warnings.some((w) => /chưa qua 24 giờ.*theo yêu cầu rõ của người dùng/.test(w)));
  });
  test('rule không khai báo min_change_hours => không chặn', async () => {
    const c = testConfig({ allowCreate: true, postAds: postAds((j) => { delete j.budget_suggestion; }) });
    await assert.doesNotReject(buildSetBudgetPlan(cl(adset('2026-12-15T02:00:00+0000')), c, '555', 100_000, { store: createMemoryStore(), now: NOW }));
  });
});
