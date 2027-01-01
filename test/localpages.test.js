// Page tỉnh (campaign.md C28): track Local, mỗi Page chỉ chạy camp Local của tỉnh mình, không Instagram, ad set mặc định chạy đúng tỉnh.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePages, checkPageForTrack, pagesByTrackForGuard, tracksBlockedForAuto } from '../src/pages.js';
import { parsePostAds } from '../src/postads-config.js';
import { buildPostAdsPlan } from '../src/core/postads.js';
import { assertWriteAllowed } from '../src/guard/index.js';
import { PATHS } from '../src/config.js';
import { testConfig } from './helpers.js';

const ROOT = PATHS.root ?? join(PATHS.rules, '..');
const MAIN_PAGES = parsePages(JSON.parse(readFileSync(join(ROOT, 'rules', 'kids', 'marketing', 'accounts', 'main', 'pages.json'), 'utf8')));
const POST_ADS = parsePostAds(JSON.parse(readFileSync(join(ROOT, 'rules', 'kids', 'marketing', 'post-ads.json'), 'utf8')));

describe('pages.json của KidsPlaza: Page tỉnh', () => {
  test('7 Page tỉnh và Page Hồ Chí Minh chạy track Local, không có Instagram, mỗi Page một tỉnh', () => {
    const local = MAIN_PAGES.byTrack.Local;
    assert.equal(local.length, 8);
    assert.ok(local.includes('ho_chi_minh'));
    for (const alias of local) {
      const p = MAIN_PAGES.list.find((x) => x.alias === alias);
      assert.equal(p.instagram.mode, 'page', alias);
      assert.equal(p.pillarsByTrack.Local.length, 1, alias);
      assert.match(p.location, /^[A-Z]{3}$/);
      assert.ok(POST_ADS.provinceCodes[p.location], `${alias}: mã ${p.location} phải có trong post-ads.json`);
    }
    assert.ok(!MAIN_PAGES.byTrack.Category.some((a) => local.includes(a)), 'Page tỉnh không chạy Category');
    assert.ok(!local.includes('kidsplaza'), 'Page chính không chạy Local');
  });
  test('Page Hải Phòng chỉ chạy camp Local HaiPhong; Page Hồ Chí Minh chạy camp Local HoChiMinh (chia ngành)', () => {
    assert.equal(checkPageForTrack(MAIN_PAGES, '646148702162770', 'Local', 'HaiPhong').ok, true);
    const wrong = checkPageForTrack(MAIN_PAGES, '646148702162770', 'Local', 'HaiDuong');
    assert.equal(wrong.ok, false);
    assert.match(wrong.reason, /chỉ chạy camp Local của HaiPhong/);
    assert.equal(checkPageForTrack(MAIN_PAGES, '593644964081469', 'Local', 'HoChiMinh').ok, true);
    assert.equal(checkPageForTrack(MAIN_PAGES, '593644964081469', 'Local', 'HaiPhong').ok, false);
    assert.equal(checkPageForTrack(MAIN_PAGES, '593644964081469', 'Category', 'SuaBot').ok, false);
    assert.equal(checkPageForTrack(MAIN_PAGES, '646148702162770', 'Category', 'SuaBot').ok, false);
  });
  test('camp Promotion chỉ chạy Page chính; Page tỉnh và Page Hồ Chí Minh không bao giờ vào job tự động', () => {
    assert.deepEqual([...MAIN_PAGES.byTrack.Promotion], ['kidsplaza']);
    assert.equal(checkPageForTrack(MAIN_PAGES, '593644964081469', 'Promotion', 'X').ok, false);
    for (const alias of MAIN_PAGES.byTrack.Local) assert.equal(MAIN_PAGES.list.find((p) => p.alias === alias).autoOptimize, false, alias);
    assert.equal(MAIN_PAGES.list.find((p) => p.alias === 'kidsplaza').autoOptimize, true);
    assert.deepEqual(tracksBlockedForAuto(MAIN_PAGES), ['Local']);
    assert.deepEqual([...POST_ADS.autoOptimize.tracks], ['Category', 'HeroSKU', 'Promotion']);
    assert.ok(!POST_ADS.autoOptimize.tracks.some((t) => tracksBlockedForAuto(MAIN_PAGES).includes(t)));
  });
  test('mã tỉnh trong post-ads.json khớp naming AS3', () => {
    assert.equal(POST_ADS.provinceCodes.HPG.name, 'Haiphong');
    assert.equal(POST_ADS.provinceCodes.HCM.name, 'Ho Chi Minh City');
    assert.equal(Object.keys(POST_ADS.provinceCodes).length, 12);
  });
});

describe('Guard: Page chỉ chạy pillar của mình (PAGE_PILLAR)', () => {
  const cfg = { accountId: '111222333', maxDailyBudget: 2_000_000, namePrefix: '[AI]', pagesByTrack: pagesByTrackForGuard(MAIN_PAGES), allowActivate: false, scope: { tracks: null, fields: null, create: true, name: { segments: 10, track: 7, pillar: 8, legacySuffix: 'AI' } } };
  const ad = (campaignName, objectStoryId) =>
    assertWriteAllowed({ method: 'POST', path: '/act_111222333/ads', params: { name: '[AI] Ad', adset_id: '1', creative: { creative_id: '2' }, status: 'PAUSED' } }, { config: cfg, adLink: { campaignName, objectStoryId } });
  test('đúng tỉnh thì qua, sai tỉnh thì chặn', () => {
    assert.doesNotThrow(() => ad('Engage|KIDS|NOR|All|2026|Dec|PPE|Local|HaiPhong|HaiPhong', '646148702162770_1'));
    assert.throws(() => ad('Engage|KIDS|NOR|All|2026|Dec|PPE|Local|HaiDuong|HaiDuong', '646148702162770_1'), (e) => e.code === 'PAGE_PILLAR');
    assert.doesNotThrow(() => ad('Reach|KIDS|SOU|Nutrition|2027|Jan|CPR|Local|HoChiMinh|SuaBot', '593644964081469_1'));
    assert.throws(() => ad('Reach|KIDS|SOU|Nutrition|2027|Jan|CPR|Local|HaiPhong|SuaBot', '593644964081469_1'), (e) => e.code === 'PAGE_PILLAR');
    assert.throws(() => ad('Reach|KIDS|NAT|Nutrition|2027|Jan|CPR|Promotion|SinhNhat|SinhNhat', '593644964081469_1'), (e) => e.code === 'PAGE_TRACK');
    assert.doesNotThrow(() => ad('Reach|KIDS|NAT|Nutrition|2027|Jan|CPR|Promotion|SinhNhat|SinhNhat', '159267667447549_1'));
  });
});

describe('plan_post_ads cho Page tỉnh', () => {
  const PAGES = parsePages({
    pages: {
      kidsplaza: { page_id: '999888', name: 'KidsPlaza.vn', instagram: { mode: 'page' } },
      hai_phong: { page_id: '646148', name: 'KidsPlaza Hải Phòng', instagram: { mode: 'page' }, pillars_by_track: { Local: ['HaiPhong'] }, location: 'HPG' },
    },
    pages_by_track: { Category: ['kidsplaza'], Local: ['hai_phong'] },
  });
  const POST = { id: '646148_9', from: { id: '646148', name: 'KidsPlaza Hải Phòng' }, is_published: true, attachments: { data: [{ media_type: 'photo' }] } };
  const s = {
    cfg: testConfig({ allowCreate: true, accountTracks: ['Category', 'Local'], postAds: POST_ADS, pages: PAGES }),
    client: { get: async (p) => (p === '/646148_9' ? POST : { id: '646148', name: 'KidsPlaza Hải Phòng' }), getAll: async () => [], fetchTarget: async () => { throw new Error('x'); } },
  };
  const NOON = Date.parse('2026-12-15T03:00:00Z');
  const CAMP = 'Engage|KIDS|NOR|All|2026|Dec|PPE|Local|HaiPhong|HaiPhong';
  const build = (over = {}) => buildPostAdsPlan(s.client, s.cfg, { post: '646148_9', campaignName: CAMP, adsetName: 'HPG|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal', noBudgetRowConfirmed: true, now: NOON, ...over });

  test('ad set HPG chỉ chọn Hải Phòng, không Instagram', async () => {
    const plan = await build();
    const as = plan.ops.find((o) => o.ref === 'adset');
    assert.deepEqual(as.params.targeting.geo_locations.regions, [{ key: '4150' }]);
    assert.equal(as.display.locations, 'HPG: Haiphong');
    assert.equal(plan.ops.find((o) => o.ref === 'creative').params.instagram_user_id, undefined);
    assert.ok(plan.notes.some((n) => /HPG, tỉnh của Page KidsPlaza Hải Phòng/.test(n)));
  });
  test('location khác tỉnh của Page: cảnh báo; tỉnh ngoài region của camp: từ chối', async () => {
    const nor = await build({ adsetName: 'NOR|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal' });
    assert.ok(nor.warnings.some((w) => /mặc định chạy HPG, tên ad set ghi NOR/.test(w)));
    await assert.rejects(build({ adsetName: 'HCM|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal' }), /vượt ra ngoài vùng NOR/);
  });
  test('bài Page Hải Phòng vào camp Local tỉnh khác: KHÔNG ĐƯỢC CHẠY', async () => {
    await assert.rejects(build({ campaignName: CAMP.replace(/HaiPhong/g, 'HaiDuong') }), /KHÔNG ĐƯỢC CHẠY.*chỉ chạy camp Local của HaiPhong/s);
  });
});

describe('Nhận ra Page tỉnh từ link bài (slug)', () => {
  test('link theo slug và link Page giao diện mới (profile.php?id=…) đều ra đúng Page ID', async () => {
    const { parsePostRef, pfbidRef } = await import('../src/core/readers.js');
    assert.equal(parsePostRef('https://www.facebook.com/kidsplazahaiphong1/posts/123', MAIN_PAGES), '646148702162770_123');
    const { videoRef } = await import('../src/core/readers.js');
    assert.deepEqual(videoRef('https://www.facebook.com/KidsPlazaBacNinh/videos/55', MAIN_PAGES), { pageId: '102123622293032', videoId: '55' });
    // Hải Dương: ID hồ sơ 100075947741979 khác Page ID 110774401424488
    assert.equal(parsePostRef('https://www.facebook.com/100075947741979/posts/77', MAIN_PAGES), '110774401424488_77');
    assert.equal(parsePostRef('https://www.facebook.com/permalink.php?story_fbid=88&id=100075947741979', MAIN_PAGES), '110774401424488_88');
    assert.deepEqual(pfbidRef('https://www.facebook.com/permalink.php?story_fbid=pfbid0abc&id=100075947741979', MAIN_PAGES), { pageId: '110774401424488', token: 'pfbid0abc' });
  });
  test('mọi Page tỉnh và Page Hồ Chí Minh đều có slug, không có Instagram', () => {
    for (const p of MAIN_PAGES.list.filter((x) => x.alias !== 'kidsplaza')) {
      assert.ok(p.slug, p.alias);
      assert.equal(p.instagram.mode, 'page', p.alias);
    }
  });
});
