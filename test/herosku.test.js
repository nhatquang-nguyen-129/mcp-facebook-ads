// Gợi ý track HeroSKU theo nội dung bài và dòng ngân sách của tháng (chỉ gợi ý, không chặn).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBudgetSheet, createBudgetLookup } from '../src/budget.js';
import { buildPostAdsPlan, trackSuggestion } from '../src/core/postads.js';
import { readPost } from '../src/core/readers.js';
import { parsePostAds } from '../src/postads-config.js';
import { parseAccount, parsePages } from '../src/pages.js';
import { guardConfig, PATHS } from '../src/config.js';
import { testConfig, CAT } from './helpers.js';

const DIR = join(PATHS.root ?? join(PATHS.rules, '..'), 'rules-test', 'kids', 'marketing');
const CONFIG = parseBudgetSheet(JSON.parse(readFileSync(join(DIR, 'budget-sheet.json'), 'utf8')));
const HEAD = ['platform', 'objective', 'budget_group', 'region', 'category_level_1', 'month', 'optimization', 'track', 'pillar', 'group', 'initial_budget', 'adjusted_budget', 'additional_budget'];
const R = (o) => HEAD.map((h) => ({ platform: 'Facebook', budget_group: 'KIDS', region: 'NAT', month: '2026-12', initial_budget: 5000000, adjusted_budget: '', additional_budget: '', ...o })[h]);
const TAB = [
  HEAD,
  R({ objective: 'Engage', category_level_1: 'Nutrition', optimization: 'PPE', track: 'Category', pillar: 'SuaBot', group: 'SuaBot' }),
  R({ objective: 'Engage', category_level_1: 'Diaper', optimization: 'PPE', track: 'HeroSKU', pillar: 'Hoppi', group: 'Hoppi' }),
  R({ objective: 'Reach', category_level_1: 'Diaper', optimization: 'CPR', track: 'HeroSKU', pillar: 'Hoppi', group: 'Hoppi' }),
  R({ objective: 'Engage', category_level_1: 'Nutrition', optimization: 'PPE', track: 'HeroSKU', pillar: 'Meiji', group: 'Meiji' }),
];
const NOW = Date.parse('2026-12-15T03:00:00Z');
const lookup = createBudgetLookup({ config: CONFIG, fetchTab: async (t) => (t === 'm122026' ? TAB : null), client: { async get() { return { data: [] }; } } });
const HOPPI = 'Engage|KIDS|NAT|Diaper|2026|Dec|PPE|HeroSKU|Hoppi|Hoppi';

function postAds() {
  const raw = JSON.parse(readFileSync(join(DIR, 'post-ads.json'), 'utf8'));
  let n = 1000;
  for (const [k, l] of Object.entries(raw.provinces)) if (!k.startsWith('_')) for (const p of l) p.key = String(++n);
  return parsePostAds(raw);
}
const post = (message, media = 'photo') => ({ id: '999888_1', from: { id: '999888', name: 'KidsPlaza' }, is_published: true, created_time: '2026-12-10T00:00:00+0000', permalink_url: 'https://x', message, attachments: { data: [{ media_type: media }] } });

describe('lookup.suggest: dò sản phẩm có ngân sách riêng trong tháng', () => {
  test('chỉ nhắc Hoppi => một gợi ý, có dòng Engage và Reach; không phân biệt hoa thường, dấu', async () => {
    const r = await lookup.suggest('Bỉm HOPPI siêu mềm, giảm 20%', { now: NOW });
    assert.equal(r.matches.length, 1);
    assert.equal(r.matches[0].key, 'HeroSKU|Hoppi|Hoppi');
    assert.deepEqual(r.matches[0].rows.map((x) => x.campaignName), [HOPPI, 'Reach|KIDS|NAT|Diaper|2026|Dec|CPR|HeroSKU|Hoppi|Hoppi']);
  });
  test('nhắc 2 sản phẩm => nhiều gợi ý (mặc định Category); không nhắc => không gợi ý; không khớp giữa từ', async () => {
    assert.equal((await lookup.suggest('Combo Hoppi và sữa Meiji', { now: NOW })).matches.length, 2);
    assert.equal((await lookup.suggest('Bỉm tã giá tốt', { now: NOW })).matches.length, 0);
    assert.equal((await lookup.suggest('xhoppiy', { now: NOW })).matches.length, 0);
  });
});

describe('trackSuggestion, read_post, plan_post_ads', () => {
  const pages = parsePages({
    pages: { kidsplaza: { page_id: '999888', name: 'KidsPlaza.vn', slug: 'KidsPlaza.vn', instagram: { mode: 'linked', username: 'cuahangmevabekidsplaza', instagram_id: '17841400000000000' } } },
    pages_by_track: { Category: ['kidsplaza'], HeroSKU: ['kidsplaza'] },
    default_page: 'kidsplaza',
  });
  const cfg = testConfig({ allowCreate: true, postAds: postAds(), accountTracks: ['Category', 'HeroSKU'], pages });
  test('chọn dòng theo camp mặc định của định dạng bài (C23)', async () => {
    assert.equal((await trackSuggestion(cfg, lookup, post('Hoppi'), { now: NOW })).campaignName, HOPPI);
    assert.match((await trackSuggestion(cfg, lookup, post('Hoppi', 'video'), { now: NOW })).campaignName, /^Reach\|/);
    assert.deepEqual((await trackSuggestion(cfg, lookup, post('Hoppi, Meiji'), { now: NOW })).multiple, ['HeroSKU|Hoppi|Hoppi', 'HeroSKU|Meiji|Meiji']);
    assert.equal(await trackSuggestion(cfg, null, post('Hoppi')), null);
  });

  const client = (p) => ({
    async get(path) {
      if (path === '/999888') return { id: '999888', name: 'KidsPlaza' };
      return path === '/999888_1' ? p : { data: [] };
    },
    async getAll() {
      return [];
    },
  });
  const budgetLookup = Object.assign(async (name) => ({ campaign: name, found: true, tab: 'm122026', row: 2, total: 5000000, spent: 0, campaigns: [] }), { suggest: lookup.suggest });
  const ADSET = 'NAT|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal';

  test('read_post hiện gợi ý HeroSKU', async () => {
    const md = await readPost(client(post('Bỉm Hoppi mới về')), cfg, '999888_1', { budget: lookup, now: NOW });
    assert.match(md, /\*\*Gợi ý track\*\* \(chỉ khi người dùng không nói rõ track\): bài chỉ nhắc \*\*Hoppi\*\*[\s\S]*HeroSKU\|Hoppi\|Hoppi[\s\S]*Engage\|KIDS\|NAT\|Diaper\|2026\|Dec\|PPE\|HeroSKU\|Hoppi\|Hoppi/);
  });

  test('plan camp Category mà bài chỉ nhắc Hoppi: vẫn lập plan, chỉ cảnh báo gợi ý; người dùng nói rõ track thì không nhắc', async () => {
    const plan = await buildPostAdsPlan(client(post('Bỉm Hoppi mới về')), cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, budgetLookup, now: NOW });
    assert.ok(plan.warnings.some((w) => /gợi ý chạy camp Engage\|KIDS\|NAT\|Diaper\|2026\|Dec\|PPE\|HeroSKU\|Hoppi\|Hoppi thay vì Category/.test(w)));
    const told = await buildPostAdsPlan(client(post('Bỉm Hoppi mới về')), cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, budgetLookup, trackByUser: true, now: NOW });
    assert.ok(!told.warnings.some((w) => /HeroSKU/.test(w)));
  });

  test('tạo camp HeroSKU ở tài khoản có tracks Category + HeroSKU', async () => {
    const plan = await buildPostAdsPlan(client(post('Bỉm Hoppi mới về')), cfg, { post: '999888_1', campaignName: HOPPI, adsetName: ADSET, budgetLookup, now: NOW });
    assert.equal(plan.ops[0].params.name, HOPPI);
    assert.ok(plan.notes.some((n) => /Track HeroSKU: bài nhắc Hoppi/.test(n)));
  });

  test('tài khoản không khai báo tracks (main) vẫn chỉ Category: camp HeroSKU bị chặn', async () => {
    const main = testConfig({ allowCreate: true, postAds: postAds(), pages });
    assert.deepEqual(guardConfig(main).scope.tracks, ['Category']);
    await assert.rejects(buildPostAdsPlan(client(post('Hoppi')), main, { post: '999888_1', campaignName: HOPPI, adsetName: ADSET, budgetLookup, now: NOW }), /HeroSKU/);
  });
});

describe('account.json tracks', () => {
  test('đọc được, sai định dạng thì báo', () => {
    assert.deepEqual(parseAccount({ environment: 'test', label: 'x', tracks: ['Category', 'HeroSKU'] }).tracks, ['Category', 'HeroSKU']);
    assert.equal(parseAccount({ environment: 'test', label: 'x' }).tracks, null);
    assert.throws(() => parseAccount({ environment: 'test', label: 'x', tracks: [] }), /tracks/);
    assert.throws(() => parseAccount({ environment: 'test', label: 'x', tracks: ['Hero SKU'] }), /tracks/);
  });
});
