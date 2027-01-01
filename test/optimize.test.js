// Tối ưu chi tiêu hằng ngày (src/core/optimize.js, adset.md S26) và plan đổi ngân sách nhiều ad set một link. Không gọi Meta hay Google thật.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBudgetSheet } from '../src/budget.js';
import { PATHS } from '../src/config.js';
import { optimizeSpend, optimizeMarkdown } from '../src/core/optimize.js';
import { buildSetBudgetsPlan } from '../src/core/plans.js';
import { testConfig, fakeClient, CAT, LOCAL, TEST_POSTADS } from './helpers.js';

const CONF = parseBudgetSheet(JSON.parse(readFileSync(join(PATHS.rules, 'kids', 'marketing', 'budget-sheet.json'), 'utf8')));
const NOW = Date.parse('2026-12-15T03:00:00Z');
const DIAPER = 'Engage|KIDS|NAT|Diaper|2026|Dec|PPE|Category|BimTa|BimTa';
const NOV = 'Engage|KIDS|NAT|Nutrition|2026|Nov|PPE|Category|SuaBot|SuaBot';

const as = (id, campaign_id, daily, spent, created, recent3 = null, over = {}) => ({ id, name: `NAT|Catalog|${id}`, campaign_id, status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: String(daily), created_time: created, spent, recent3, ...over });
const ADSETS = [
  as('a1', 'c1', 100_000, 1_400_000, '2026-12-01T01:00:00Z', 300_000),
  as('a2', 'c1', 100_000, 1_400_000, '2026-12-01T01:00:00Z', 300_000),
  as('a3', 'c1', 300_000, 1_200_000, '2026-12-10T01:00:00Z', 900_000), // đang đuổi, gần kịp bài lý tưởng: hạ một bậc
  as('a4', 'c1', 100_000, 200_000, '2026-12-05T01:00:00Z', 60_000), // tụt nhưng chỉ chi 20.000 ₫/ngày: không tiêu hết
  as('a5', 'c1', 300_000, 1_350_000, '2026-12-14T12:00:00Z', null), // sắp kịp nhưng mới tạo 15 giờ: chưa đổi được
  as('a6', 'c2', 100_000, 500_000, '2026-12-01T01:00:00Z', 300_000),
  as('a7', 'c3', 100_000, 0, '2026-12-01T01:00:00Z', 300_000),
];

function client(cfg) {
  const base = fakeClient(cfg);
  const calls = [];
  return {
    ...base,
    calls,
    async getAll(path, params) {
      calls.push({ path, params });
      if (path.endsWith('/campaigns')) return [{ id: 'c1', name: CAT }, { id: 'c2', name: DIAPER }, { id: 'c3', name: LOCAL }, { id: 'c4', name: NOV }].map((c) => ({ ...c, status: 'ACTIVE', effective_status: 'ACTIVE' }));
      if (path.endsWith('/adsets')) return ADSETS.map(({ spent, recent3, ...a }) => a);
      if (path.endsWith('/insights')) {
        const r = JSON.parse(params.time_range);
        if (params.level === 'campaign') return [{ campaign_name: CAT, spend: '3500000' }, { campaign_name: DIAPER, spend: '500000' }];
        if (r.since === '2026-12-12') return ADSETS.filter((a) => a.recent3 !== null).map((a) => ({ adset_id: a.id, spend: String(a.recent3) }));
        return ADSETS.map((a) => ({ adset_id: a.id, spend: String(a.spent) }));
      }
      return [];
    },
  };
}

const cfgWith = (over = {}) => testConfig({ budgetSheet: CONF, ...over });

describe('optimize_spend: quét camp và gợi ý ngân sách ngày (adset.md S26)', () => {
  test('không nêu phạm vi: mọi camp đang chạy của tháng thuộc track được phép; đuổi, khoá 24 giờ, không tiêu hết', async () => {
    const cfg = cfgWith();
    const c = client(cfg);
    const r = await optimizeSpend({ client: c, cfg, now: NOW });
    assert.deepEqual(r.camps.map((x) => x.id), ['c1', 'c2']); // c3 track Local không được làm, c4 tháng khác
    // bài lý tưởng đến hết ngày 14 đã chi 1.400.000; a3 (300.000) thiếu 200.000: trượt từ 300.000 vượt quá 50.000 nên hạ một bậc
    assert.deepEqual(r.proposals.map(({ adset: a }) => [a.id, a.amount]), [['a3', 250_000]]);
    assert.deepEqual(r.locked.map(({ adset: a }) => [a.id, a.amount]), [['a5', 200_000]]); // thiếu 50.000: hạ tối đa 100.000 về 200.000, nhưng còn khoá
    assert.deepEqual(r.under.map(({ adset: a }) => a.id), ['a4']);
    assert.match(r.under[0].adset.advice, /chi trung bình 20\.000 ₫\/ngày \(20% ngân sách ngày 100\.000 ₫\)/);
    assert.equal(c.calls.filter((x) => x.path.includes('/insights')).length, 2); // đọc ở cấp tài khoản, không theo từng camp
    const md = optimizeMarkdown(cfg, r);
    assert.match(md, /2 camp · 6 bài đang chạy · đề xuất đổi 1 · giữ 3 · chưa đổi được \(24 giờ\) 1 · không tiêu hết 1/);
    assert.match(md, /plan_set_budget với items = \[\{"adset_id":"a3","amount_vnd":250000\}\]/);
    assert.doesNotMatch(md, /force|FORCE/);
  });
  test('tối ưu thủ công (tool, qua duyệt) quét cả Local khi tài khoản được làm Local; job tự động thì không (người dùng chốt 2027-01-01)', async () => {
    const cfg = cfgWith({ accountTracks: ['Category', 'HeroSKU', 'Local', 'Promotion'] });
    assert.deepEqual((await optimizeSpend({ client: client(cfg), cfg, now: NOW })).camps.map((x) => x.id), ['c1', 'c2', 'c3']);
    assert.ok(!TEST_POSTADS.autoOptimize.tracks.includes('Local'), 'job tự động không có Local');
    const job = await optimizeSpend({ client: client(cfg), cfg, now: NOW, tracks: TEST_POSTADS.autoOptimize.tracks });
    assert.deepEqual(job.camps.map((x) => x.id), ['c1', 'c2']);
  });
  test('lọc theo thành phần tên campaign hoặc một campaign; cột lọc sai, camp ngoài track, mục tiêu khác thì báo', async () => {
    const cfg = cfgWith();
    const r = await optimizeSpend({ client: client(cfg), cfg, now: NOW, filters: { category_level_1: 'diaper' } });
    assert.deepEqual(r.camps.map((x) => x.id), ['c2']);
    assert.deepEqual((await optimizeSpend({ client: client(cfg), cfg, now: NOW, campaignId: 'c1' })).camps.map((x) => x.id), ['c1']);
    await assert.rejects(optimizeSpend({ client: client(cfg), cfg, now: NOW, filters: { brand: 'x' } }), /Lọc được theo: objective, budget_group/);
    await assert.rejects(optimizeSpend({ client: client(cfg), cfg, now: NOW, campaignId: 'c3' }), /không thuộc track/);
    await assert.rejects(optimizeSpend({ client: client(cfg), cfg, now: NOW, goal: 'roas' }), /chưa có/);
  });
  test('dòng ngân sách dự kiến vượt tổng: chỉ cảnh báo, gợi ý điều chuyển từ dòng dư cùng nhóm và nền tảng', async () => {
    const head = ['budget_group', 'region', 'category_level_1', 'track', 'pillar', 'group', 'month', 'platform', 'objective', 'optimization', 'initial_budget', 'adjusted_budget', 'additional_budget'];
    const tabs = {
      m122026: [
        head,
        ['KIDS', 'NAT', 'Nutrition', 'Category', 'SuaBot', 'SuaBot', '2026-12', 'Facebook', 'Engage', 'PPE', 2_000_000, '', ''],
        ['KIDS', 'NAT', 'Diaper', 'Category', 'BimTa', 'BimTa', '2026-12', 'Facebook', 'Engage', 'PPE', 10_000_000, '', ''],
        ['KIDS', 'NAT', 'Diaper', 'Category', 'BimTa', 'BimTa', '2026-12', 'Google', 'Engage', 'PPE', 90_000_000, '', ''],
      ],
    };
    const cfg = cfgWith();
    const r = await optimizeSpend({ client: client(cfg), cfg, now: NOW, sheets: { read: async (t) => tabs[t] ?? null } });
    assert.deepEqual(r.over.map((o) => o.row), [2]);
    assert.deepEqual(r.transfers.map((t) => [t.from_row, t.to_row]), [[3, 2]]); // không bao giờ lấy từ dòng Google
    assert.equal(r.proposals.length, 1); // vẫn đề xuất, không chặn
    const md = optimizeMarkdown(cfg, r);
    assert.match(md, /⚠️ Dòng ngân sách 2 .*vượt tổng 2\.000\.000 ₫ \(chỉ cảnh báo\)/);
    assert.match(md, /💡 Gợi ý điều chuyển \(chỉ gợi ý; người dùng ra lệnh thì gọi plan_budget_transfer\): dòng 3 → dòng 2/);
  });
});

describe('plan_set_budget nhiều ad set: một plan, một link', () => {
  test('gộp mọi ad set, không giới hạn bước tăng, chỉ trần ngày', async () => {
    const cfg = testConfig();
    const plan = await buildSetBudgetsPlan(fakeClient(cfg), cfg, [{ adset_id: '555', amount_vnd: 2_000_000 }, { adset_id: '556', amount_vnd: 100_000 }]);
    assert.deepEqual(plan.ops.map((o) => [o.path, o.params.daily_budget]), [['/555', '2000000'], ['/556', '100000']]);
    assert.match(plan.description, /2 ad set \(tổng ngân sách ngày \+600\.000 ₫\)/);
  });
  test('một ad set lỗi thì báo hết một lượt, không lập plan; ad set trùng bị từ chối', async () => {
    const cfg = testConfig();
    await assert.rejects(buildSetBudgetsPlan(fakeClient(cfg), cfg, [{ adset_id: '555', amount_vnd: 2_000_001 }, { adset_id: '888', amount_vnd: 100_000 }]), (e) => e.code === 'PLAN_REJECTED' && /555: \[BUDGET_CAP\]/.test(e.message) && /888: \[OUT_OF_SCOPE\]/.test(e.message));
    await assert.rejects(buildSetBudgetsPlan(fakeClient(cfg), cfg, [{ adset_id: '555', amount_vnd: 1 }, { adset_id: '555', amount_vnd: 2 }]), /hai lần/);
  });
});
