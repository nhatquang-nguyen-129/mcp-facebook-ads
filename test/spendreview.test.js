// review_spend: xem chi tiêu campaign và gợi ý chỉnh ngân sách theo S18, S19 — chỉ đọc, KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { reviewAdsets, reviewCampaignSpend, spendReviewMarkdown } from '../src/core/spendreview.js';
import { createMemoryStore } from '../src/store/memory.js';
import { testConfig, CAT } from './helpers.js';

const S = { base: 100_000, max: 400_000, round: 50_000, catchUpDays: 7, nearGap: 50_000, maxStepDown: 100_000, shortTarget: 1_000_000, shortMaxTotal: 1_500_000, shortRound: 10_000, shortConfirmLastDay: true, shortMaxDays: 7, minChangeHours: 24 };
const SHORT = { created_time: '2026-12-18T03:00:00Z', end_time: '2026-12-22T23:59:00+0700' }; // ưu đãi ngắn 5 ngày
const NOW = Date.parse('2026-12-19T17:00:00Z'); // 00:00 ngày 20 giờ VN: bài lý tưởng đã chi 19 × 100.000, còn 12 ngày
const OLD = '2026-12-01T00:00:00+0700';
const a = (id, daily, spent, over = {}) => ({ id, name: `as${id}`, effective_status: 'ACTIVE', daily_budget: String(daily), spent, created_time: OLD, ...over });
const row = (r, id) => r.rows.find((x) => x.id === id);
const one = (daily, spent, over) => row(reviewAdsets(S, { adsets: [a('3', daily, spent, over)], now: NOW }), '3');

describe('reviewAdsets: bám bài lý tưởng chạy 100.000/ngày từ ngày 1, chỉ giữ hoặc hạ', () => {
  test('mốc so sánh giống nhau cho mọi camp, không phụ thuộc các bài khác', () => {
    assert.equal(reviewAdsets(S, { adsets: [a('1', 100_000, 500_000), a('2', 300_000, 3_000_000)], now: NOW }).reference, 1_900_000);
    assert.equal(reviewAdsets(S, { adsets: [], now: NOW }).reference, 1_900_000);
    assert.equal(reviewAdsets(S, { adsets: [], now: NOW + 10 * 3_600_000 }).reference, 1_900_000); // 10 giờ sáng: vẫn tính đến hết hôm qua
  });
  test('đuổi còn xa: giữ', () => {
    const x = one(400_000, 400_000); // thiếu 1.500.000
    assert.deepEqual([x.kind, x.amount], ['ok', null]);
    assert.match(x.advice, /giữ 400\.000 ₫, dự kiến về 100\.000 ₫ sau khoảng \d+ ngày/);
  });
  test('gần kịp: hạ 50.000 hoặc 100.000, không quá max_step_down', () => {
    const x = one(300_000, 1_700_000); // thiếu 200.000
    assert.deepEqual([x.kind, x.amount], ['lower', 250_000]);
    assert.match(x.advice, /300\.000 ₫ → 250\.000 ₫/);
    assert.deepEqual([one(250_000, 1_850_000).kind, one(250_000, 1_850_000).amount], ['lower', 150_000]); // thiếu 50.000: hạ 100.000
  });
  test('đã vượt trước quá mức chênh: về thẳng mức chuẩn', () => {
    assert.deepEqual([one(250_000, 1_950_000).kind, one(250_000, 1_950_000).amount], ['lower', 100_000]);
  });
  test('ở mức chuẩn mà tụt xa: KHÔNG tăng, chỉ ghi chú', () => {
    const x = one(100_000, 300_000);
    assert.deepEqual([x.kind, x.amount], ['ok', null]);
    assert.match(x.advice, /tụt 1\.600\.000 ₫.*giữ, không tăng ngân sách/);
  });
  test('không bao giờ gợi ý tăng', () => {
    for (const d of [100_000, 150_000, 250_000, 400_000]) for (const spent of [0, 500_000, 1_900_000, 3_000_000]) {
      const x = one(d, spent);
      assert.ok(x.amount === null || x.amount < d, `${d} ${spent} → ${x.amount}`);
    }
  });
  test('ad set mới tạo / agent vừa đổi chưa đủ 24 giờ: ghi giờ được đổi', () => {
    const x = one(250_000, 2_050_000, { lastAgentChange: '2026-12-19T12:00:00.000Z' });
    assert.equal(x.canChangeAt, Date.parse('2026-12-20T12:00:00.000Z'));
  });
  test('post có ngày dừng: đạt 1.000.000 thì giữ; chưa đạt thì chấp nhận, không tăng', () => {
    assert.equal(one(200_000, 600_000, SHORT).kind, 'ok'); // 600k + 200k × 3 = 1,2tr
    const low = one(100_000, 400_000, SHORT);
    assert.deepEqual([low.kind, low.amount], ['warn', null]);
    assert.match(low.advice, /chấp nhận, giữ \(không tăng ngân sách\)/);
  });
  test('post có ngày dừng chi quá tay (dự kiến vượt 1.500.000): hạ để tổng về gần 1.000.000', () => {
    const x = one(500_000, 600_000, SHORT); // 600k + 500k × 3 = 2,1tr
    assert.deepEqual([x.kind, x.amount], ['lower', 140_000]); // (1tr − 600k) ÷ 3 = 133.333 → 140.000
  });
  test('có ngày dừng nhưng chạy hơn 7 ngày: tính như bài thường (bám bài lý tưởng), không theo mục tiêu ưu đãi ngắn', () => {
    const x = one(300_000, 1_700_000, { created_time: OLD, end_time: '2026-12-28T23:59:00+0700' });
    assert.deepEqual([x.kind, x.amount], ['lower', 250_000]);
    assert.doesNotMatch(x.advice, /Ưu đãi ngắn/);
  });
  test('ad set tắt và ad set Livestream (trọn đời) bỏ qua', () => {
    const r = reviewAdsets(S, { adsets: [a('6', 100_000, 0, { effective_status: 'PAUSED' }), { id: '7', name: 'live', effective_status: 'ACTIVE', lifetime_budget: '5000000', spent: 100_000 }], now: NOW });
    assert.deepEqual(r.rows.map((x) => x.kind), ['skip', 'skip']);
  });
  test('chạy từng sáng 7:00: bài set ngày 11 ở 300.000 giữ rồi hạ 2 lần (mỗi lần 100.000), về 100.000 với chênh dưới 100.000', () => {
    let daily = 300_000;
    let spent = 300_000 * (17 / 24); // ngày 11 chạy từ 7:00
    let last = '2026-12-11T00:00:00Z';
    const changes = [];
    for (let day = 12; day <= 24; day++) {
      const now = Date.parse(`2026-12-${day}T00:00:00Z`); // 7:00 giờ VN
      const x = row(reviewAdsets(S, { adsets: [a('3', daily, Math.round(spent), { created_time: '2026-12-11T00:00:00Z', lastAgentChange: last })], now, lockSlackHours: 1 }), '3');
      if (x.amount !== null && !x.canChangeAt) { changes.push([day, x.amount]); daily = x.amount; last = new Date(now).toISOString(); }
      spent += daily;
    }
    assert.deepEqual(changes.map(([, v]) => v), [200_000, 100_000]);
    const ideal = 100_000 * 24; // hết ngày 24
    assert.ok(Math.abs(ideal - spent) <= 100_000, `chênh ${ideal - spent}`);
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
    assert.match(md, /Mốc so sánh.*1\.900\.000 ₫.*không tăng/);
    assert.match(md, /plan_set_budget adset_id=3 amount_vnd=200000 \(chỉ từ 17:00 20\/12/);
    assert.match(md, /Chưa đổi được đến 17:00 20\/12/);
    assert.match(md, /CHƯA lập plan/);
    assert.equal((await store.listPlans()).length, 0);
  });
  test('rule chưa có budget_suggestion => báo rõ', async () => {
    await assert.rejects(reviewCampaignSpend({}, testConfig({ postAds: null }), null, '777', { now: NOW }), /budget_suggestion/);
  });
});
