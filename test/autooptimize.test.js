// Job tối ưu chi tiêu tự động (src/core/autooptimize.js): tự áp dụng, không link duyệt. Không gọi Meta hay Google thật.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBudgetSheet } from '../src/budget.js';
import { PATHS } from '../src/config.js';
import { runAutoOptimize, autoSafetyProblems, summaryTable, ACTOR } from '../src/core/autooptimize.js';
import { STATUS } from '../src/core/plans.js';
import { parsePostAds } from '../src/postads-config.js';
import { parsePages } from '../src/pages.js';
import { createMemoryStore } from '../src/store/memory.js';
import { testConfig, fakeClient, CAT, TEST_POSTADS } from './helpers.js';

const CONF = parseBudgetSheet(JSON.parse(readFileSync(join(PATHS.rules, 'kids', 'marketing', 'budget-sheet.json'), 'utf8')));
const RAW_POSTADS = JSON.parse(readFileSync(join(PATHS.rules, 'kids', 'marketing', 'post-ads.json'), 'utf8'));
const NOW = Date.parse('2026-12-15T00:00:00Z'); // 07:00 giờ VN
const AUTO = { enabled: true, tracks: ['Category', 'HeroSKU', 'Promotion'], lockSlackMinutes: 60 };

const as = (id, daily, spent, created) => ({ id, name: `NAT|Catalog|${id}`, campaign_id: 'c1', status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: String(daily), created_time: created, spent });
const BASE_ADSETS = [as('501', 100_000, 1_400_000, '2026-12-01T01:00:00Z'), as('502', 100_000, 1_400_000, '2026-12-01T01:00:00Z'), as('503', 300_000, 1_200_000, '2026-12-10T01:00:00Z')]; // đang đuổi, còn thiếu 200.000 so với bài lý tưởng (1.400.000 đến hết ngày 14): hạ một bậc

function client(cfg, adsets = BASE_ADSETS) {
  const objects = Object.fromEntries(adsets.map(({ spent, ...a }) => [a.id, { ...a, type: 'adset', account_id: cfg.accountId, campaign_name: CAT }]));
  const base = fakeClient(cfg, objects);
  return {
    ...base,
    async getAll(path, params) {
      if (path.endsWith('/campaigns')) return [{ id: 'c1', name: CAT, status: 'ACTIVE', effective_status: 'ACTIVE' }];
      if (path.endsWith('/adsets')) return adsets.map(({ spent, ...a }) => ({ ...a, daily_budget: base.db[a.id].daily_budget }));
      if (path.endsWith('/insights')) {
        const r = JSON.parse(params.time_range);
        return adsets.map((a) => ({ adset_id: a.id, spend: String(r.since === '2026-12-01' ? a.spent : 300_000) }));
      }
      return [];
    },
  };
}

const cfgWith = (over = {}, auto = {}) => testConfig({ budgetSheet: CONF, postAds: { ...TEST_POSTADS, autoOptimize: { ...AUTO, ...auto } }, ...over });
const lines = () => {
  const out = [];
  return { out, log: (l) => out.push(l), text: () => out.join('\n') };
};

describe('job tối ưu chi tiêu tự động: tự áp dụng', () => {
  test('có đề xuất: lưu plan làm bằng chứng, người lập và duyệt là scheduler, gửi Meta ngay; log từng bước', async () => {
    const cfg = cfgWith();
    const c = client(cfg);
    const store = createMemoryStore({ now: () => NOW });
    const L = lines();
    const r = await runAutoOptimize({ cfg, client: c, store, log: L.log, now: NOW });
    assert.equal(r.status, 'applied');
    assert.equal(r.changed, 1);
    assert.deepEqual(c.posts.map((p) => [p.path, p.params.daily_budget]), [['503', '250000']].map(([id, v]) => [`/${id}`, v]));
    const plan = await store.getPlan(r.plan_id);
    assert.equal(plan.status, STATUS.DONE);
    assert.equal(plan.requested_by, ACTOR);
    assert.equal(plan.created_via, 'job');
    assert.equal(plan.approval.by, ACTOR);
    assert.ok(L.out.every((l) => /^\S+ \[OPTIMIZE\] /.test(l) || /^(#|-|\d)/.test(l)), L.text());
    assert.match(L.text(), /🔄 \[OPTIMIZE\] Starting daily spend optimization for kids · marketing · main on 2026-12-15\.\.\./);
    assert.match(L.text(), /🔍 \[OPTIMIZE\] Reading campaigns.* Category, HeroSKU, Promotion\.\.\./);
    assert.match(L.text(), /📋 \[OPTIMIZE\] Proposed .*\(503\): 300\.000 ₫ → 250\.000 ₫/);
    assert.match(L.text(), /🚀 \[OPTIMIZE\] Applying plan \S+ \(1 ad set\)\.\.\./);
    assert.match(L.text(), /✅ \[OPTIMIZE\] Successfully applied ad set 503: 300\.000 ₫ → 250\.000 ₫\./);
    assert.match(L.text(), /✅ \[OPTIMIZE\] Successfully applied plan \S+: 1\/1 daily budgets changed/);
    assert.match(L.text(), /^#\s+CAMPAIGN\s+AD SET\s+AD SET ID\s+BEFORE\s+AFTER\s+STATUS/m);
    assert.match(L.text(), /^1\s+.*NAT\|Catalog\|503\s+503\s+300\.000 ₫\s+250\.000 ₫\s+SUCCESS/m);
    assert.match(L.text(), /📊 \[OPTIMIZE\] Done\. SUCCESS=1 SKIP=0 BLOCKED=0 ERROR=0 NOT_RUN=0 TOTAL=1/);
    assert.match(L.text(), /🏁 \[OPTIMIZE\] Finished with status APPLIED/);
    assert.doesNotMatch(L.text(), /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i, 'log phải bằng tiếng Anh');
  });

  test('không giới hạn số lần chạy trong ngày (lịch do Cloud Scheduler quyết); chạy lại không đổi lại ad set vừa đổi', async () => {
    const cfg = cfgWith();
    const c = client(cfg);
    const store = createMemoryStore({ now: () => NOW });
    assert.equal((await runAutoOptimize({ cfg, client: c, store, log: () => {}, now: NOW })).status, 'applied');
    const L = lines();
    const again = await runAutoOptimize({ cfg, client: c, store, log: L.log, now: NOW + 3_600_000 });
    assert.equal(again.status, 'no_change');
    assert.doesNotMatch(L.text(), /Already ran/);
    assert.match(L.text(), /Scanned 1 campaign and 3 running ad sets: 0 to change/);
    assert.match(L.text(), /✅ \[OPTIMIZE\] No ad set needs a daily budget change today\./);
    assert.match(L.text(), /🏁 \[OPTIMIZE\] Finished with status NO_CHANGE/);
    assert.equal(c.posts.length, 1, 'chỉ đổi một lần');
    assert.ok(await store.lastBudgetChange('503'), 'lần đổi của job vào nhật ký, khoá 24 giờ tính từ lúc đó');
  });

  test('khoá 24 giờ được lệch lock_slack_minutes: ad set tạo lúc 7:05 hôm qua vẫn đổi được lúc 7:00 hôm nay', async () => {
    const adsets = [as('501', 100_000, 1_400_000, '2026-12-01T01:00:00Z'), as('502', 100_000, 1_400_000, '2026-12-01T01:00:00Z'), as('503', 300_000, 1_200_000, '2026-12-14T00:05:00Z')];
    const cfg = cfgWith();
    assert.equal((await runAutoOptimize({ cfg, client: client(cfg, adsets), store: createMemoryStore({ now: () => NOW }), log: () => {}, now: NOW })).status, 'applied');
    const strict = cfgWith({}, { lockSlackMinutes: 0 });
    const L = lines();
    assert.equal((await runAutoOptimize({ cfg: strict, client: client(strict, adsets), store: createMemoryStore({ now: () => NOW }), log: L.log, now: NOW })).status, 'no_change');
    assert.match(L.text(), /⏳ \[OPTIMIZE\] Waiting for lock .*\(503\)/);
  });

  test('dừng khẩn cấp đang bật: không đổi gì', async () => {
    const cfg = cfgWith();
    const c = client(cfg);
    const store = createMemoryStore({ now: () => NOW });
    await store.setHalt({ on: true, by: 'owner@example.com', at: new Date(NOW).toISOString() });
    const L = lines();
    assert.equal((await runAutoOptimize({ cfg, client: c, store, log: L.log, now: NOW })).status, 'halted');
    assert.deepEqual(c.posts, []);
    assert.match(L.text(), /⛔ \[OPTIMIZE\] Emergency halt is ON/);
  });

  test('chưa bật auto_optimize: không đổi gì', async () => {
    const cfg = cfgWith({}, { enabled: false });
    const c = client(cfg);
    assert.equal((await runAutoOptimize({ cfg, client: c, store: createMemoryStore({ now: () => NOW }), log: () => {}, now: NOW })).status, 'disabled');
    assert.deepEqual(c.posts, []);
  });

  test('chốt an toàn: số ngoài barem bị chặn; job không bao giờ tăng; không giới hạn số ad set', () => {
    const s = TEST_POSTADS.budgetSuggestion;
    const p = (amount, daily = 400_000) => ({ adset: { id: '9', amount, daily_budget: String(daily) } });
    assert.match(autoSafetyProblems(s, [p(450_000, 500_000)]).join(), /outside the budget scale/);
    assert.match(autoSafetyProblems(s, [p(175_000)]).join(), /outside the budget scale/);
    assert.match(autoSafetyProblems(s, [p(150_000, 100_000)]).join(), /never raises a daily budget/);
    assert.deepEqual(autoSafetyProblems(s, [p(150_000, 200_000), p(100_000, 300_000)]), []);
    assert.deepEqual(autoSafetyProblems(s, Array.from({ length: 200 }, () => p(350_000))), []);
  });

  test('chỉ tự động cho track trong auto_optimize.tracks: camp ngoài danh sách (ở đây Category khi chỉ mở HeroSKU) không bị đổi', async () => {
    const cfg = cfgWith({}, { tracks: ['HeroSKU'] });
    const c = client(cfg);
    const L = lines();
    assert.equal((await runAutoOptimize({ cfg, client: c, store: createMemoryStore({ now: () => NOW }), log: L.log, now: NOW })).status, 'no_change');
    assert.deepEqual(c.posts, []);
    assert.match(L.text(), /Scanned 0 campaigns/);
  });

  test('Page ghi auto_optimize false (Page tỉnh): job bỏ mọi track có Page đó, kể cả khi track lỡ nằm trong auto_optimize.tracks', async () => {
    const pages = parsePages({
      pages: {
        kidsplaza: { page_id: '999888', name: 'KidsPlaza.vn', instagram: { mode: 'page' } },
        tinh: { page_id: '777666', name: 'Page tỉnh', instagram: { mode: 'page' }, auto_optimize: false },
      },
      pages_by_track: { Category: ['kidsplaza', 'tinh'], HeroSKU: ['kidsplaza'] },
      default_page: 'kidsplaza',
    });
    const cfg = cfgWith({ pages });
    const c = client(cfg);
    const L = lines();
    assert.equal((await runAutoOptimize({ cfg, client: c, store: createMemoryStore({ now: () => NOW }), log: L.log, now: NOW })).status, 'no_change');
    assert.deepEqual(c.posts, [], 'camp Category không bị đổi');
    assert.match(L.text(), /🚫 \[OPTIMIZE\] Skipped track Category: it has pages with auto_optimize false/);
    assert.match(L.text(), /Reading campaigns.* for tracks HeroSKU, Promotion\.\.\./);
    const only = cfgWith({ pages }, { tracks: ['Category'] });
    const L2 = lines();
    assert.equal((await runAutoOptimize({ cfg: only, client: client(only), store: createMemoryStore({ now: () => NOW }), log: L2.log, now: NOW })).status, 'disabled');
    assert.match(L2.text(), /No track left to optimize automatically/);
    assert.throws(() => parsePages({ pages: { a: { page_id: '1', instagram: { mode: 'page' }, auto_optimize: 'no' } }, pages_by_track: {} }), /auto_optimize/);
  });

  test('bảng tổng kết thẳng cột', () => {
    const t = summaryTable([
      { campaign: 'Reach|A', adset: 'NAT|x', id: '1', before: '100.000 ₫', after: '250.000 ₫', status: 'SUCCESS' },
      { campaign: 'Engage|Long name', adset: 'SOU|y', id: '22', before: '400.000 ₫', after: '1.000 ₫', status: 'SKIP' },
      { campaign: 'Reach|A', adset: 'NOR|z', id: '3', before: '100.000 ₫', after: '150.000 ₫', status: 'SUCCESS' },
    ]);
    assert.equal(t.length, 6);
    assert.equal(t[0], '#  CAMPAIGN          AD SET  AD SET ID     BEFORE      AFTER  STATUS');
    assert.equal(t[2], '1  Reach|A           NAT|x   1          100.000 ₫  250.000 ₫  SUCCESS');
    assert.equal(t[3], '2                    NOR|z   3          100.000 ₫  150.000 ₫  SUCCESS', 'cùng campaign: không ghi lại tên');
    assert.equal(t[4], '3  Engage|Long name  SOU|y   22         400.000 ₫    1.000 ₫  SKIP');
    assert.equal(t[1], t[5]);
  });

  test('guard từ chối (vượt trần ngày của tài khoản): bỏ ad set đó, không lập plan rỗng, log lý do', async () => {
    const cfg = cfgWith({ maxDailyBudget: 150_000 });
    const c = client(cfg);
    const L = lines();
    const r = await runAutoOptimize({ cfg, client: c, store: createMemoryStore({ now: () => NOW }), log: L.log, now: NOW });
    assert.equal(r.status, 'no_change');
    assert.deepEqual(c.posts, []);
    assert.match(L.text(), /⚠️ \[OPTIMIZE\] Skipped ad set 503: rejected by guard \(BUDGET_CAP\)/);
    assert.match(L.text(), /503\s+300\.000 ₫\s+250\.000 ₫\s+SKIP/);
    assert.match(L.text(), /SUCCESS=0 SKIP=1 .* TOTAL=1/);
  });

  test('cấu hình auto_optimize trong post-ads.json: đọc đúng, sai thì từ chối', () => {
    assert.deepEqual({ ...TEST_POSTADS.autoOptimize }, AUTO);
    const bad = (fn) => () => parsePostAds(((j) => (fn(j), j))(structuredClone(RAW_POSTADS)));
    assert.throws(bad((j) => { j.auto_optimize.enabled = 'yes'; }), /auto_optimize.enabled/);
    assert.throws(bad((j) => { j.auto_optimize.tracks = []; }), /auto_optimize.tracks/);
    assert.throws(bad((j) => { j.auto_optimize.lock_slack_minutes = 300; }), /lock_slack_minutes/);
    assert.equal(parsePostAds(((j) => (delete j.auto_optimize, j))(structuredClone(RAW_POSTADS))).autoOptimize, null);
  });
});
