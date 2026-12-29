// review_spend: xem chi tiêu campaign và gợi ý chỉnh ngân sách theo S18, S19 — chỉ đọc, KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { reviewAdsets, reviewCampaignSpend, spendReviewMarkdown } from '../src/core/spendreview.js';
import { createMemoryStore } from '../src/store/memory.js';
import { testConfig, CAT } from './helpers.js';

const S = { base: 100_000, max: 400_000, round: 50_000, catchUpDays: 7, shortTarget: 1_000_000, shortMaxTotal: 1_500_000, shortRound: 10_000, shortConfirmLastDay: true, minChangeHours: 48 };
const NOW = Date.parse('2026-12-20T03:00:00Z'); // 10:00 ngày 20 giờ VN, còn 12 ngày
const OLD = '2026-12-01T00:00:00+0700';
const a = (id, daily, spent, over = {}) => ({ id, name: `as${id}`, effective_status: 'ACTIVE', daily_budget: String(daily), spent, created_time: OLD, ...over });
const row = (r, id) => r.rows.find((x) => x.id === id);

describe('reviewAdsets', () => {
  test('mức chung = trung bình post ở mức chuẩn; post đang đuổi còn xa thì giữ', () => {
    const r = reviewAdsets(S, { adsets: [a('1', 100_000, 1_900_000), a('2', 100_000, 2_100_000), a('3', 250_000, 1_000_000)], now: NOW });
    assert.equal(r.reference, 2_000_000);
    assert.equal(row(r, '3').kind, 'ok'); // thiếu 1.000.000, đuổi 150.000/ngày → ~7 ngày
    assert.equal(row(r, '3').amount, null);
  });
  test('sắp đuổi kịp trước lần đổi được tiếp theo (48 giờ): hạ bớt để kịp vừa lúc, không đuổi vượt', () => {
    const r = reviewAdsets(S, { adsets: [a('1', 100_000, 2_000_000), a('3', 400_000, 1_800_000)], now: NOW });
    const x = row(r, '3'); // thiếu 200.000, với 400.000/ngày kịp sau ~16 giờ
    assert.equal(x.kind, 'lower');
    assert.equal(x.amount, 200_000); // 100.000 + 200.000 ÷ 2 ngày
    assert.match(x.advice, /giảm tốc còn 200\.000/);
  });
  test('đã đuổi kịp hoặc vượt: hạ về mức chuẩn', () => {
    const r = reviewAdsets(S, { adsets: [a('1', 100_000, 2_000_000), a('3', 250_000, 2_050_000)], now: NOW });
    assert.equal(row(r, '3').kind, 'lower');
    assert.equal(row(r, '3').amount, 100_000);
  });
  test('thiếu rất ít: hạ thẳng về chuẩn (làm tròn xuống, không dưới chuẩn)', () => {
    const r = reviewAdsets(S, { adsets: [a('1', 100_000, 2_000_000), a('3', 300_000, 1_960_000)], now: NOW });
    assert.equal(row(r, '3').amount, 100_000);
  });
  test('post ở mức chuẩn tụt xa: gợi ý mức đuổi theo S18, không giới hạn bước tăng', () => {
    const r = reviewAdsets(S, { adsets: [a('1', 100_000, 2_000_000), a('2', 100_000, 2_000_000), a('4', 100_000, 300_000)], now: NOW });
    const x = row(r, '4'); // mức chung 1.433.333 (trung bình 3 post ở chuẩn), thiếu 1.133.333 → 100k + /7 → 300.000
    assert.equal(x.kind, 'raise');
    assert.equal(x.amount, 300_000);
    assert.doesNotMatch(x.advice, /force/);
  });
  test('ad set mới tạo / agent vừa đổi chưa đủ 48 giờ: ghi giờ được đổi', () => {
    const r = reviewAdsets(S, { adsets: [a('1', 100_000, 2_000_000), a('3', 250_000, 2_050_000, { lastAgentChange: '2026-12-19T03:00:00.000Z' })], now: NOW });
    assert.equal(row(r, '3').canChangeAt, Date.parse('2026-12-21T03:00:00.000Z'));
  });
  test('post có ngày dừng: đạt 1.000.000 thì giữ, không đạt thì gợi ý mức cho số ngày còn lại', () => {
    const ok = reviewAdsets(S, { adsets: [a('5', 200_000, 600_000, { end_time: '2026-12-22T23:59:00+0700' })], now: NOW });
    assert.equal(row(ok, '5').kind, 'ok'); // 600k + 200k × 3 = 1.2tr
    const low = reviewAdsets(S, { adsets: [a('5', 100_000, 400_000, { end_time: '2026-12-22T23:59:00+0700' })], now: NOW });
    assert.equal(row(low, '5').kind, 'raise');
    assert.equal(row(low, '5').amount, 200_000); // (1tr − 400k) ÷ 3 = 200k
  });
  test('post có ngày dừng chi quá tay (dự kiến vượt 1.500.000): gợi ý hạ để tổng về gần 1.000.000', () => {
    const r = reviewAdsets(S, { adsets: [a('5', 500_000, 600_000, { end_time: '2026-12-22T23:59:00+0700' })], now: NOW });
    const x = row(r, '5'); // 600k + 500k × 3 = 2,1tr
    assert.equal(x.kind, 'lower');
    assert.equal(x.amount, 140_000); // (1tr − 600k) ÷ 3 = 133.333 → 140.000
  });
  test('post có ngày dừng thiếu nhiều: tối đa 400.000 như post thường; đã ở 400.000 thì chấp nhận, giữ', () => {
    const r = reviewAdsets(S, { adsets: [a('5', 100_000, 100_000, { end_time: '2026-12-21T23:59:00+0700' })], now: NOW, cap: 2_000_000 });
    assert.equal(row(r, '5').amount, 400_000); // (1tr − 100k) ÷ 2 ngày = 450.000 → tối đa 400.000
    const kept = reviewAdsets(S, { adsets: [a('5', 400_000, 100_000, { end_time: '2026-12-21T23:59:00+0700' })], now: NOW, cap: 2_000_000 });
    assert.equal(row(kept, '5').kind, 'warn');
    assert.match(row(kept, '5').advice, /chấp nhận, giữ/);
  });
  test('giảm tốc dần (near_gap 100.000, slow_down_days 4): 400 → 250 → 150 → 100, không bao giờ tăng lại', () => {
    const G = { ...S, nearGap: 100_000, slowDownDays: 4 };
    const step = (daily, gap) => row(reviewAdsets(G, { adsets: [a('1', 100_000, 2_000_000), a('3', daily, 2_000_000 - gap)], now: NOW }), '3');
    assert.equal(step(400_000, 1_200_000).kind, 'ok'); // còn đúng 4 ngày: giữ
    assert.deepEqual([step(400_000, 600_000).kind, step(400_000, 600_000).amount], ['lower', 250_000]); // 100k + 600k ÷ 4
    assert.equal(step(250_000, 300_000).amount, 150_000); // 100k + 75k, làm tròn xuống
    assert.equal(step(150_000, 200_000).kind, 'ok'); // 200k ÷ 50k = 4 ngày: giữ
    assert.deepEqual([step(150_000, 100_000).kind, step(150_000, 100_000).amount], ['lower', 100_000]); // chênh ≤ 100k: gần bằng, về chuẩn
    for (const [d, g] of [[150_000, 900_000], [250_000, 2_000_000]]) assert.notEqual(step(d, g).kind, 'raise'); // đang đuổi không tăng lại
  });
  test('post ở mức chuẩn chỉ tụt trong near_gap: giữ, không tăng lên', () => {
    const G = { ...S, nearGap: 100_000, slowDownDays: 4 };
    const r = reviewAdsets(G, { adsets: [a('1', 100_000, 2_000_000), a('2', 100_000, 2_000_000), a('3', 100_000, 1_900_000)], now: NOW });
    assert.equal(row(r, '3').kind, 'ok');
    const far = reviewAdsets(G, { adsets: [a('1', 100_000, 2_000_000), a('2', 100_000, 2_000_000), a('3', 100_000, 1_700_000)], now: NOW });
    assert.equal(row(far, '3').kind, 'raise');
  });
  test('ad set tắt và ad set Livestream (trọn đời) bỏ qua', () => {
    const r = reviewAdsets(S, { adsets: [a('6', 100_000, 0, { effective_status: 'PAUSED' }), { id: '7', name: 'live', effective_status: 'ACTIVE', lifetime_budget: '5000000', spent: 100_000 }], now: NOW });
    assert.deepEqual(r.rows.map((x) => x.kind), ['skip', 'skip']);
  });
});

describe('reviewCampaignSpend + markdown', () => {
  test('đọc ad set, chi tiêu tháng và lần đổi của agent; bảng kèm lệnh plan_set_budget gợi ý, không lập plan', async () => {
    const cfg = testConfig({ allowCreate: true, postAds: { budgetSuggestion: S } });
    const store = createMemoryStore({ now: () => Date.parse('2026-12-19T10:00:00Z') });
    await store.appendAction({ event: 'op', endpoint: '/3', payload: { daily_budget: '400000' }, result: { ok: true } });
    const calls = [];
    const client = {
      async fetchTarget(id) { return { id, type: 'campaign', name: CAT, account_id: cfg.accountId, status: 'ACTIVE', effective_status: 'ACTIVE' }; },
      async getAll(path, params) {
        calls.push(path);
        if (path.endsWith('/adsets')) return [a('1', 100_000, 0), a('3', 400_000, 0)];
        assert.deepEqual(JSON.parse(params.time_range), { since: '2026-12-01', until: '2026-12-20' });
        return [{ adset_id: '1', spend: '2000000' }, { adset_id: '3', spend: '1800000' }];
      },
    };
    const r = await reviewCampaignSpend(client, cfg, store, '777', { now: NOW });
    assert.deepEqual(calls, ['/777/adsets', '/777/insights']);
    const md = spendReviewMarkdown(r, S);
    assert.match(md, /Mức chung.*2\.000\.000 ₫/);
    assert.match(md, /plan_set_budget adset_id=3 amount_vnd=200000 \(chỉ từ 17:00 21\/12/);
    assert.match(md, /Chưa đổi được đến 17:00 21\/12/);
    assert.match(md, /CHƯA lập plan/);
    assert.equal((await store.listPlans()).length, 0);
  });
  test('rule chưa có budget_suggestion => báo rõ', async () => {
    await assert.rejects(reviewCampaignSpend({}, testConfig({ postAds: null }), null, '777', { now: NOW }), /budget_suggestion/);
  });
});
