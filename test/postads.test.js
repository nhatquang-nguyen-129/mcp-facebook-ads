// plan_post_ads: chạy quảng cáo từ bài có sẵn (core/postads.js) và cấu hình post-ads.json — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPostAdsPlan, startOf, endTimeOf } from '../src/core/postads.js';
import { planHtmlSections, planHtmlInfo } from '../src/core/render.js';
import { parsePostAds, loadPostAds } from '../src/postads-config.js';
import { parseAccount, parsePages, parseAdDefaults, loadAdDefaults } from '../src/pages.js';
import { guardConfig, PATHS } from '../src/config.js';
import { GuardError } from '../src/guard/index.js';
import { testConfig, CAT } from './helpers.js';

const RULES_TEST_DIR = join(PATHS.root ?? join(PATHS.rules, '..'), 'rules', 'kids', 'mkt');
const rawPostAds = () => JSON.parse(readFileSync(join(RULES_TEST_DIR, 'post-ads.json'), 'utf8'));

/** post-ads.json của rules, điền mã tỉnh giả 1001, 1002… */
function postAdsWithKeys() {
  const j = rawPostAds();
  let n = 1000;
  for (const [region, list] of Object.entries(j.provinces)) {
    if (region.startsWith('_')) continue;
    for (const p of list) p.key = String(++n);
  }
  return parsePostAds(j);
}

const NOON = Date.parse('2026-12-15T03:00:00Z'); // 10:00 giờ VN
const LATE = Date.parse('2026-12-15T13:30:00Z'); // 20:30 giờ VN
const ADSET = 'VIE|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal';
const POSTS = {
  '999888_1': { id: '999888_1', from: { id: '999888', name: 'KidsPlaza.vn' }, is_published: true, attachments: { data: [{ media_type: 'photo' }] } },
  '999888_2': { id: '999888_2', from: { id: '999888', name: 'KidsPlaza.vn' }, is_published: true, attachments: { data: [{ media_type: 'video' }] } },
  '777666_3': { id: '777666_3', from: { id: '777666', name: 'Vệ tinh A' }, is_published: true },
};

function setup({ campaigns = [], adsets = {}, insights = {}, over = {} } = {}) {
  const cfg = testConfig({ allowCreate: true, postAds: postAdsWithKeys(), ...over });
  const client = {
    async get(path) {
      const p = POSTS[path.slice(1)];
      if (!p) throw new Error('không có bài');
      return p;
    },
    async getAll(path) {
      if (path.endsWith('/adsets')) return adsets[path.split('/')[1]] ?? [];
      if (path.endsWith('/insights')) return insights[path.split('/')[1]] ?? [];
      assert.equal(path, `/${cfg.actId}/campaigns`);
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

const build = (s, over = {}) =>
  buildPostAdsPlan(s.client, s.cfg, { post: '999888_1', campaignName: CAT, adsetName: ADSET, noBudgetRowConfirmed: true, now: NOON, ...over });

describe('post-ads.json', () => {
  test('bản trong rules đọc được, đủ mã tỉnh của 12 tỉnh', () => {
    const pa = loadPostAds(RULES_TEST_DIR);
    assert.equal(pa.objectives.Engage.objective, 'OUTCOME_ENGAGEMENT');
    assert.deepEqual(pa.locations.NAT, ['NOR', 'SOU']);
    assert.deepEqual(pa.adsetLocations.VIE, ['NOR', 'SOU']);
    assert.deepEqual({ ...pa.adsetLocationLegacy }, { NAT: 'VIE', VN: 'VIE', MB: 'NOR', MN: 'SOU' });
    assert.equal(pa.provinces.NOR.length + pa.provinces.SOU.length, 12);
    assert.ok([...pa.provinces.NOR, ...pa.provinces.SOU].every((p) => /^\d+$/.test(p.key)));
  });
  test('rule chưa có file => null', () => {
    assert.equal(loadPostAds(join(RULES_TEST_DIR, 'accounts')), null);
  });
  test('từ chối cấu hình sai', () => {
    const j = rawPostAds();
    j.locations.NAT = ['NOR', 'MIENTRUNG'];
    assert.throws(() => parsePostAds(j), /locations.NAT/);
    const k = rawPostAds();
    k.provinces.NOR[0].key = 'abc';
    assert.throws(() => parsePostAds(k), /chỉ gồm chữ số/);
    const m = rawPostAds();
    m.objectives.Engage.objective = 'MESSAGES';
    assert.throws(() => parsePostAds(m), /OUTCOME_/);
    // mã vùng ad set tách khỏi region: 3 chữ in hoa, không trùng tỉnh; mã cũ phải trỏ tới mã dùng được và không còn dùng được
    const a = rawPostAds();
    a.adset_locations.HCM = ['SOU'];
    assert.throws(() => parsePostAds(a), /adset_locations.HCM trùng mã tỉnh/);
    const b = rawPostAds();
    b.adset_location_legacy.NAT = 'NAT';
    assert.throws(() => parsePostAds(b), /adset_location_legacy.NAT phải trỏ tới/);
    const c = rawPostAds();
    c.adset_location_legacy.NOR = 'VIE';
    assert.throws(() => parsePostAds(c), /adset_location_legacy.NOR đang là mã dùng được/);
    const d = rawPostAds();
    delete d.adset_locations;
    delete d.adset_location_legacy;
    assert.deepEqual(Object.keys(parsePostAds(d).adsetLocations), ['NAT', 'NOR', 'SOU'], 'không khai báo thì chung mã với region');
  });
});

describe('allow_create trong account.json', () => {
  test('mặc định false, chỉ nhận boolean', () => {
    assert.equal(parseAccount({ environment: 'prod', label: 'x' }).allowCreate, false);
    assert.equal(parseAccount({ environment: 'test', label: 'x', allow_create: true }).allowCreate, true);
    assert.throws(() => parseAccount({ environment: 'test', label: 'x', allow_create: 'yes' }), /allow_create/);
  });
  test('allow_create mở tạo mới và spend_cap của campaign, track và field khác giữ nguyên', () => {
    const off = guardConfig(testConfig()).scope;
    const on = guardConfig(testConfig({ allowCreate: true })).scope;
    assert.equal(off.create, false);
    assert.equal(on.create, true);
    assert.deepEqual(on.tracks, off.tracks);
    assert.deepEqual(on.fields.adset, off.fields.adset);
    assert.deepEqual(on.fields.campaign, [...off.fields.campaign, 'spend_cap']);
    assert.ok(!off.fields.campaign.includes('spend_cap'));
  });
});

describe('giờ bắt đầu (lịch chạy, giờ VN)', () => {
  test('trước 20:00 chạy ngay, từ 20:00 là 00:00 hôm sau', () => {
    assert.deepEqual(startOf(NOON, 20), { startTime: null, y: 2026, m: 12 });
    assert.deepEqual(startOf(LATE, 20), { startTime: '2026-12-16T00:00:00+0700', y: 2026, m: 12 });
    assert.deepEqual(startOf(Date.parse('2026-12-31T13:00:00Z'), 20), { startTime: '2027-01-01T00:00:00+0700', y: 2027, m: 1 });
  });
});

describe('plan_post_ads', () => {
  test('location của ad set theo yêu cầu người dùng, không theo region của campaign (S11)', async () => {
    // camp NAT, bài chạy NOR: ad set chỉ chọn 9 tỉnh miền Bắc
    const plan = await build(setup(), { adsetName: ADSET.replace(/^VIE/, 'NOR') });
    const as = plan.ops.find((o) => o.ref === 'adset').params;
    assert.equal(as.targeting.geo_locations.regions.length, 9);
    assert.ok(plan.notes.some((n) => /ad set chạy NOR \(9 tỉnh\), hẹp hơn region NAT/.test(n)));
    // mặc định: camp NAT, ad set ghi VIE (đủ 12 tỉnh có cửa hàng, không phải cả nước)
    const def = await build(setup());
    assert.ok(def.notes.some((n) => /ad set chạy VIE, đủ region NAT/.test(n)));
    assert.equal(def.ops.find((o) => o.ref === 'adset').params.targeting.geo_locations.regions.length, 12);
    // mã cũ ở ad set (NAT, VN, MB, MN) bị từ chối kèm mã mới
    await assert.rejects(build(setup(), { adsetName: ADSET.replace(/^VIE/, 'NAT') }), /"NAT" là mã cũ của ad set, giờ ghi VIE.*ví dụ VIE\|All\|2244/);
    await assert.rejects(build(setup(), { adsetName: ADSET.replace(/^VIE/, 'VN') }), /giờ ghi VIE/);
    await assert.rejects(build(setup(), { adsetName: ADSET.replace(/^VIE/, 'MB') }), /giờ ghi NOR/);
    // camp NOR, ad set NOR: miền vẫn chung mã với campaign, đủ region
    const NOR_CAMP = CAT.replace('|NAT|', '|NOR|');
    const nor = await build(setup(), { campaignName: NOR_CAMP, adsetName: ADSET.replace(/^VIE/, 'NOR') });
    assert.ok(nor.notes.some((n) => /ad set chạy NOR, đủ region NOR/.test(n)));
    // vượt ra ngoài region của camp thì từ chối
    await assert.rejects(build(setup(), { campaignName: NOR_CAMP, adsetName: ADSET.replace(/^VIE/, 'SOU') }), /vượt ra ngoài vùng NOR/);
    await assert.rejects(build(setup(), { campaignName: NOR_CAMP }), /vượt ra ngoài vùng NOR/);
  });

  test('chưa có campaign: tạo campaign + ad set + creative + ad, tất cả PAUSED', async () => {
    const plan = await build(setup());
    assert.deepEqual(plan.ops.map((o) => o.path.split('/').pop()), ['campaigns', 'adsets', 'adcreatives', 'ads']);
    const [c, as, cr, ad] = plan.ops.map((o) => o.params);
    assert.equal(c.name, CAT);
    assert.equal(c.objective, 'OUTCOME_ENGAGEMENT');
    assert.equal(c.status, 'PAUSED');
    assert.equal(c.is_adset_budget_sharing_enabled, false);
    assert.ok(!('daily_budget' in c) && !('spend_cap' in c), 'campaign không có ngân sách, không spend_cap');
    assert.equal(as.campaign_id, '$ref:campaign');
    assert.equal(as.daily_budget, '350000', 'ngày 15: thiếu 100.000 × 14 ngày so với bài lý tưởng, mức nhỏ nhất giữ rồi hạ dần (tối đa 100.000 mỗi lần) về chuẩn trong 7 ngày (S18)');
    assert.equal(as.optimization_goal, 'POST_ENGAGEMENT');
    assert.equal(as.destination_type, 'ON_POST');
    assert.equal(as.billing_event, 'IMPRESSIONS');
    assert.equal(as.targeting.geo_locations.regions.length, 12);
    assert.ok(!('countries' in as.targeting.geo_locations), 'không bao giờ chọn cả nước');
    assert.deepEqual([as.targeting.age_min, as.targeting.age_max], [22, 44]);
    assert.ok(!('genders' in as.targeting));
    assert.equal(as.targeting.targeting_automation.advantage_audience, 0); // mặc định: tắt
    assert.deepEqual(as.targeting.targeting_automation.individual_setting, { geo: 0 }); // không mở rộng ra ngoài tỉnh đã chọn
    assert.equal(as.targeting.targeting_optimization, 'none'); // Ads Manager mới hiện Advantage+ off
    assert.equal(as.targeting.publisher_platforms, undefined); // mặc định: Advantage+ placements
    assert.ok(!('start_time' in as), 'trước 20:00 chạy ngay');
    assert.equal(as.status, 'PAUSED');
    assert.equal(cr.object_story_id, '999888_1');
    assert.equal(cr.name, '[AI] Ad');
    assert.equal(cr.instagram_user_id, '17841400000000000');
    assert.equal(ad.name, '[AI] Ad');
    assert.equal(ad.status, 'PAUSED');
    assert.ok(ad.tracking_specs);
    assert.ok(plan.warnings.some((w) => /Không có dòng ngân sách/.test(w)));
    assert.equal(plan.action, 'post-ads');
    assert.equal(plan.parent_campaign, undefined);
    assert.equal(plan.page.id, '999888');
    const info = planHtmlInfo(plan, { id: '42', name: 'TK <x>' });
    // phần đầu chỉ còn tài khoản quảng cáo: Page đã nằm ở thẻ Ad, ngân sách nằm trong khung campaign
    assert.match(info, /TK &lt;x&gt;[\s\S]*act_42/);
    assert.doesNotMatch(info, /info-page|info-budget|999888/);
    // trang duyệt: Campaign / Ad set / Ad đều là Tạo mới, creative nằm trong phần Ad
    const html = planHtmlSections(plan);
    // ngân sách đứng đầu khung campaign, trước thẻ cài đặt campaign
    assert.match(html.split('sec-adset"')[0], /sec-campaign"[\s\S]*<\/summary><h3 class="grp grp-warn">Sheet unavailable<\/h3><div class="op op-budget">[\s\S]*No budget found in the budget sheet[\s\S]*Creating anyway: confirmed by the requester[\s\S]*<h3 class="grp">New<\/h3>/);
    assert.doesNotMatch(html, /info-budget/);
    assert.match(html.split('sec-ad"')[1], /Facebook Page[\s\S]*999888/);
    for (const k of ['campaign', 'adset']) assert.match(html.split(`sec-${k}"`)[1], /^[\s\S]*?1 change<\/span>[\s\S]*?<\/summary><h3 class="grp">New<\/h3>/);
    // creative gộp vào thẻ ad; thứ tự trường như Ads Manager
    const adPart = html.split('sec-ad"')[1];
    assert.match(adPart, /1 change[\s\S]*New \(1\)[\s\S]*<span class="stt stt-off"><i><\/i>Paused<\/span><\/div>/);
    assert.doesNotMatch(html, /class="(?:n|act)"/); // không còn số thứ tự và nhãn thao tác ở đầu thẻ
    assert.doesNotMatch(adPart, /lvl-creative|Creative name/);
    const labels = [...adPart.matchAll(/<div class="fl">([^<]+)<\/div>/g)].map((m) => m[1]);
    assert.deepEqual(labels, ['Ad name', 'Facebook Page', 'Instagram account', 'Ad setup', 'Post', 'Multi-advertiser ads', 'URL parameters', 'Tracking']);
    // thụt tầng: ad set nằm trong khung campaign, ad nằm trong ad set
    assert.match(html, /^<details class="panel tree sec-campaign" open><summary class="lv-h">[\s\S]*<details class="lvb lvb-adset sec-adset" open><summary class="lv-h">[\s\S]*<details class="lvb lvb-ad sec-ad" open>[\s\S]*<\/details><\/details><\/details>$/);
    // thu gọn: tên đối tượng nằm trong tiêu đề để vẫn nhận ra
    assert.match(html, /<span class="lv-name">Engage\|KIDS/);
    assert.match(html, /<div class="fl">Campaign objective<\/div><div class="fv">Engagement<\/div>/);
    assert.match(html, /<div class="fl">Locations<\/div><div class="fv">VIE: Hanoi, Haiphong, Bắc Ninh/);
    assert.match(html, /<div class="fl">Campaign<\/div><div class="fv">New campaign above<\/div>/);
    assert.match(html, /<div class="fl">End date<\/div><div class="fv">No end date<\/div>/);
    assert.doesNotMatch(html, /class="tag"|OUTCOME_ENGAGEMENT|POST_ENGAGEMENT/);
  });

  test('đã có đúng 1 campaign trùng tên (kể cả đang tắt): chỉ thêm ad set + ad vào camp đó', async () => {
    const plan = await build(setup({ campaigns: [{ id: '777', name: CAT, objective: 'OUTCOME_ENGAGEMENT', effective_status: 'PAUSED' }] }));
    assert.deepEqual(plan.ops.map((o) => o.path.split('/').pop()), ['adsets', 'adcreatives', 'ads']);
    assert.equal(plan.ops[0].params.campaign_id, '777');
    assert.match(plan.description, /campaign có sẵn/);
    assert.equal(plan.parent_campaign.id, '777');
    assert.equal(plan.parent_campaign.name, CAT);
    assert.equal(plan.parent_campaign.objective, 'OUTCOME_ENGAGEMENT');
    const camp = planHtmlSections(plan).split('sec-campaign')[1].split('sec-adset')[0];
    assert.match(camp, /Campaign<\/span><span class="cnt">No changes<\/span>[\s\S]*?<\/summary><h3 class="grp grp-warn">Sheet unavailable<\/h3><div class="op op-budget">[\s\S]*?<h3 class="grp">Already exists<\/h3>[\s\S]*<span class="stt stt-off">[\s\S]*<div class="fl">Campaign name<\/div><div class="fv">Engage\|[\s\S]*<div class="fl">Campaign objective<\/div><div class="fv">Engagement<[\s\S]*ID 777/);
    assert.doesNotMatch(camp, /New \(/);
  });

  test('camp cũ có đuôi |AI vẫn coi là trùng tên', async () => {
    const plan = await build(setup({ campaigns: [{ id: '778', name: `${CAT}|AI`, objective: 'OUTCOME_ENGAGEMENT' }] }));
    assert.equal(plan.ops[0].params.campaign_id, '778');
  });

  test('nhiều campaign trùng tên: dừng và hỏi, có campaign_id thì dùng đúng camp đó', async () => {
    const campaigns = [
      { id: '777', name: CAT, objective: 'OUTCOME_ENGAGEMENT', effective_status: 'PAUSED' },
      { id: '779', name: CAT, objective: 'OUTCOME_ENGAGEMENT', effective_status: 'ACTIVE' },
    ];
    await assert.rejects(build(setup({ campaigns })), /Có 2 campaign cùng tên.*777.*779/);
    const plan = await build(setup({ campaigns }), { campaignId: '779' });
    assert.equal(plan.ops[0].params.campaign_id, '779');
  });

  test('chưa xác nhận khi không có dòng ngân sách => hỏi người dùng, không lập plan', async () => {
    await assert.rejects(build(setup(), { noBudgetRowConfirmed: false }), /có chắc chắn tạo không/);
  });

  test('tìm được dòng ngân sách => không cần hỏi xác nhận, plan ghi ngân sách, không cảnh báo', async () => {
    const seen = [];
    const budgetLookup = async (name, o) => {
      seen.push({ name, ids: o.campaignIds });
      return { campaign: name, found: true, tab: 'm122026', row: 5, initial: 10000000, adjusted: 0, additional: 0, total: 10000000, spent: 0, remaining: 10000000 };
    };
    const plan = await build(setup(), { noBudgetRowConfirmed: false, budgetLookup });
    assert.deepEqual(seen, [{ name: CAT, ids: [] }]);
    assert.equal(plan.budgets[0].total, 10000000);
    assert.ok(!plan.warnings.some((w) => /ngân sách/.test(w)));
    assert.ok(plan.notes.some((n) => /Ngân sách tổng 10\.000\.000 ₫ \(tab m122026, dòng 5\)/.test(n)));
    // campaign có sẵn: truyền ID để tính số đã chi
    await build(setup({ campaigns: [{ id: '777', name: CAT, objective: 'OUTCOME_ENGAGEMENT', effective_status: 'PAUSED' }] }), { noBudgetRowConfirmed: false, budgetLookup });
    assert.deepEqual(seen[1].ids, ['777']);
  });

  test('dòng ngân sách có tổng ≤ 0 => vẫn lập plan, chỉ cảnh báo (C16)', async () => {
    const budgetLookup = async (name) => ({ campaign: name, found: true, tab: 'm122026', row: 5, initial: 5000000, adjusted: -5000000, additional: 0, total: 0, spent: 0, remaining: 0 });
    const plan = await build(setup(), { budgetLookup });
    assert.ok(plan.warnings.some((w) => /C16/.test(w)));
    assert.match(planHtmlSections(plan), /bst-bad"><i><\/i>Not eligible due to a total budget of 0 ₫</);
  });

  test('tài khoản chưa cho tạo mới (giai đoạn 1) => từ chối', async () => {
    await assert.rejects(build(setup({ over: { allowCreate: false } })), (e) => e instanceof GuardError && e.code === 'OUT_OF_SCOPE');
  });

  test('thiếu mã tỉnh => từ chối, chỉ cách tra, không chọn cả nước', async () => {
    const j = rawPostAds();
    j.provinces.NOR[0].key = null;
    const s = setup({ over: { postAds: parsePostAds(j) } });
    await assert.rejects(build(s), /Chưa có mã tỉnh.*Hanoi.*search_locations/s);
  });

  test('tên campaign phải ghi đúng tháng bắt đầu chạy', async () => {
    await assert.rejects(build(setup(), { campaignName: CAT.replace('Dec', 'Jan') }), /Jan 2026.*tháng Dec 2026/);
    await assert.rejects(build(setup(), { now: Date.parse('2026-12-31T13:00:00Z') }), /tháng Jan 2027/);
  });

  test('sau 20:00: ad set bắt đầu 00:00 hôm sau và plan cảnh báo', async () => {
    const plan = await build(setup(), { now: LATE });
    assert.equal(plan.ops[1].params.start_time, '2026-12-16T00:00:00+0700');
    assert.ok(plan.notes.some((w) => /sau 20:00/.test(w)));
  });

  test('location của ad set phải nằm trong vùng của campaign', async () => {
    const nor = await build(setup(), { adsetName: ADSET.replace(/^VIE/, 'NOR') });
    assert.equal(nor.ops[1].params.targeting.geo_locations.regions.length, 9);
    const sou = 'Engage|KIDS|SOU|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot';
    await assert.rejects(build(setup(), { campaignName: sou }), /vượt ra ngoài vùng SOU/);
  });

  test('Page không được phép cho track => KHÔNG ĐƯỢC CHẠY, không lập plan', async () => {
    await assert.rejects(build(setup(), { post: '777666_3' }), /KHÔNG ĐƯỢC CHẠY/);
  });

  test('Reach · CPR: objective awareness, tối ưu reach, giới hạn tần suất', async () => {
    const reach = 'Reach|KIDS|NAT|Nutrition|2026|Dec|CPR|Category|SuaBot|SuaBot';
    const plan = await build(setup(), { post: '999888_2', campaignName: reach, adsetName: ADSET.replace('|Post|', '|Video|') });
    assert.equal(plan.ops[0].params.objective, 'OUTCOME_AWARENESS');
    assert.equal(plan.ops[1].params.optimization_goal, 'REACH');
    assert.deepEqual(plan.ops[1].params.frequency_control_specs, [{ event: 'IMPRESSIONS', interval_days: 7, max_frequency: 5 }]);
    assert.ok(!('destination_type' in plan.ops[1].params));
    assert.ok(!plan.warnings.some((w) => /A10/.test(w)), 'bài video khớp format Video');
  });

  test('optimization không dùng được với objective => từ chối', async () => {
    await assert.rejects(build(setup(), { campaignName: CAT.replace('|PPE|', '|LDP|') }), /Optimization "LDP"/);
    await assert.rejects(build(setup(), { campaignName: CAT.replace(/^Engage/, 'Traffic') }), /Objective "Traffic"/);
  });

  test('camp Reach · StoreSet (store location) là camp tạo tay: agent không tạo', async () => {
    const store = 'Reach|KIDS|NAT|Nutrition|2026|Dec|StoreSet|Category|SuaBot|SuaBot';
    await assert.rejects(build(setup(), { post: '999888_2', campaignName: store, adsetName: ADSET.replace('|Post|', '|Video|') }), (e) => e.code === 'MANUAL_ONLY' && /optimization = StoreSet: camp tạo tay/.test(e.message));
  });

  test('đối tượng theo pillar (MeBau: nữ 18-35)', async () => {
    const mebau = 'Engage|KIDS|NAT|Prenatal|2026|Dec|PPE|Category|MeBau|MeBau';
    const t = (await build(setup(), { campaignName: mebau })).ops[1].params.targeting;
    assert.deepEqual([t.age_min, t.age_max, t.genders], [18, 35, [2]]);
  });

  test('track ngoài phạm vi agent => guard chặn', async () => {
    const local = 'Engage|KIDS|NAT|Nutrition|2026|Dec|PPE|Local|HaNoi|HaNoi';
    const s = setup({ over: { pages: { ...setup().cfg.pages, byTrack: { ...setup().cfg.pages.byTrack, Local: ['kidsplaza'] } } } });
    await assert.rejects(build(s, { campaignName: local }), (e) => e instanceof GuardError && e.code === 'OUT_OF_SCOPE');
  });

  test('campaign có sẵn đặt ngân sách ở campaign (CBO) hoặc khác objective => từ chối', async () => {
    await assert.rejects(build(setup({ campaigns: [{ id: '777', name: CAT, objective: 'OUTCOME_ENGAGEMENT', daily_budget: '500000' }] })), /CBO/);
    await assert.rejects(build(setup({ campaigns: [{ id: '777', name: CAT, objective: 'OUTCOME_AWARENESS' }] })), /objective OUTCOME_AWARENESS/);
  });

  test('bài video mà tên ad set ghi Post => cảnh báo A10', async () => {
    const plan = await build(setup(), { post: '999888_2', objectiveByUser: true });
    assert.ok(plan.warnings.some((w) => /Bài là Video.*A10/.test(w)));
  });

  test('C23: bài video mặc định camp Reach, bài ảnh mặc định Engage; khác mặc định phải do người dùng nói rõ', async () => {
    const REACH = CAT.replace('Engage', 'Reach').replace('PPE', 'CPR');
    await assert.rejects(build(setup(), { post: '999888_2' }), /Bài là Video, mặc định chạy camp Reach\{rule:objective_by_format\} nhưng tên camp ghi Engage[\s\S]*objective_by_user/);
    const reach = await build(setup(), { post: '999888_2', campaignName: REACH, adsetName: ADSET.replace('|Post|', '|Video|') });
    assert.equal(reach.ops[0].params.objective, 'OUTCOME_AWARENESS');
    assert.ok(reach.notes.some((n) => /Camp Reach: mặc định cho bài Video \(campaign\.md C23\)/.test(n)));
    await assert.rejects(build(setup(), { campaignName: REACH }), /Bài là Post, mặc định chạy camp Engage/);
    const byUser = await build(setup(), { post: '999888_2', objectiveByUser: true });
    assert.ok(byUser.warnings.some((w) => /chạy camp Engage theo yêu cầu người dùng/.test(w)));
  });

  test('ngân sách ngày theo người dùng, vượt trần thì guard chặn', async () => {
    const plan = await build(setup(), { dailyBudget: '400.000' });
    assert.equal(plan.ops[1].params.daily_budget, '400000');
    await assert.rejects(build(setup(), { dailyBudget: 2_500_000 }), (e) => e instanceof GuardError && e.code === 'BUDGET_CAP');
  });
});

describe('plan_post_ads: mặc định của rule (có thì áp và thông báo, bắt buộc mà thiếu thì dừng, không bắt buộc thì bỏ qua)', () => {
  test('có mặc định: áp url_tags, tracking_specs, Instagram và chỉ ghi thông báo, không cảnh báo', async () => {
    const plan = await build(setup());
    assert.ok(plan.ops[2].params.url_tags);
    assert.ok(plan.ops[3].params.tracking_specs);
    assert.equal(plan.ops[2].params.instagram_user_id, '17841400000000000');
    assert.ok(plan.notes.some((n) => /Instagram: @cuahangmevabekidsplaza/.test(n)));
    assert.ok(plan.notes.some((n) => /tracking_specs: áp mặc định/.test(n)));
    assert.ok(!plan.warnings.some((w) => /tracking|Instagram|url_tags/.test(w)));
  });
  test('không có mặc định, không bắt buộc: bỏ qua, không gửi, chỉ thông báo', async () => {
    const plan = await build(setup({ over: { adDefaults: parseAdDefaults({ ad: { tracking_specs: { required: false, default: null } } }) } }));
    assert.ok(!('url_tags' in plan.ops[2].params));
    assert.ok(!('tracking_specs' in plan.ops[3].params));
    assert.ok(plan.notes.some((n) => /tracking_specs: không có mặc định.*bỏ qua/.test(n)));
    assert.ok(plan.notes.some((n) => /url_tags: không có mặc định.*bỏ qua/.test(n)));
  });
  test('Instagram bắt buộc mà chưa có instagram_id => dừng; không bắt buộc => bỏ qua', async () => {
    const pages = (required) =>
      parsePages({ pages: { kidsplaza: { page_id: '999888', instagram: { mode: 'linked', username: 'ig', instagram_id: '', required } } }, pages_by_track: { Category: ['kidsplaza'] } });
    await assert.rejects(build(setup({ over: { pages: pages(true) } })), /bắt buộc chạy kèm Instagram @ig/);
    const plan = await build(setup({ over: { pages: pages(false) } }));
    assert.ok(!('instagram_user_id' in plan.ops[2].params));
    assert.ok(plan.notes.some((n) => /không bắt buộc nên bỏ qua/.test(n)));
  });
});

describe('ngày kết thúc (bài PRM người dùng nêu ngày)', () => {
  test('không nêu => không gửi end_time, không hỏi', async () => {
    const plan = await build(setup());
    assert.ok(!('end_time' in plan.ops[1].params));
    assert.ok(plan.notes.some((n) => /Không có ngày kết thúc/.test(n)));
  });
  test('nêu ngày => end_time 23:59 giờ VN của ngày đó, ghi trong bảng', async () => {
    const plan = await build(setup(), { endDate: '2026-12-20' });
    assert.equal(plan.ops[1].params.end_time, '2026-12-20T23:59:00+0700');
    assert.match(plan.ops[1].summary.note, /dừng 2026-12-20 23:59/);
  });
  test('ngày sai dạng, trước ngày chạy hoặc sang tháng khác => từ chối', () => {
    const start = startOf(NOON, 20);
    assert.throws(() => endTimeOf('20/12/2026', start, NOON), /YYYY-MM-DD/);
    assert.throws(() => endTimeOf('2026-12-14', start, NOON), /trước ngày bắt đầu/);
    assert.throws(() => endTimeOf('2027-01-02', start, NOON), /tháng chạy/);
    assert.throws(() => endTimeOf('2026-12-32', start, NOON), /không phải ngày hợp lệ/);
    assert.equal(endTimeOf('2026-12-15', start, NOON), '2026-12-15T23:59:00+0700', 'dừng ngay trong ngày được');
    assert.throws(() => endTimeOf('2026-12-15', startOf(LATE, 20), LATE), /trước ngày bắt đầu/, 'sau 20:00 thì chạy từ hôm sau');
  });
});

describe('search_locations', async () => {
  const { searchLocations } = await import('../src/core/readers.js');
  test('chỉ đọc, lọc đúng quốc gia và loại region, trả bảng gợi ý', async () => {
    const asked = [];
    const client = {
      async get(path, params) {
        asked.push({ path, params });
        return {
          data: [
            { key: '3001', name: 'Hanoi', type: 'region', country_code: 'VN', country_name: 'Vietnam' },
            { key: '9', name: 'Hanoi city', type: 'city', country_code: 'VN' },
            { key: '4001', name: 'Hanoi', type: 'region', country_code: 'XX' },
          ],
        };
      },
    };
    const out = await searchLocations(client, setup().cfg, 'Hanoi');
    assert.deepEqual(asked[0].path, '/search');
    assert.equal(asked[0].params.type, 'adgeolocation');
    assert.deepEqual(asked[0].params.location_types, ['region']);
    assert.equal(asked[0].params.country_code, 'VN');
    assert.match(out, /3001/);
    assert.doesNotMatch(out, /4001|Hanoi city/);
    assert.match(out, /người dùng xác nhận/);
    await assert.rejects(searchLocations(client, setup().cfg, '  '), /Nhập tên/);
  });
});

describe('Advantage+ audience và placements: mặc định của rule, người dùng đổi được (S7, S9)', () => {
  test('người dùng bảo bật Advantage+ audience và tắt Advantage+ placements', async () => {
    const plan = await build(setup(), { advantageAudience: true, placements: { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed', 'story'] } });
    const t = plan.ops.find((o) => o.ref === 'adset').params.targeting;
    assert.equal(t.targeting_automation.advantage_audience, 1);
    assert.ok(!('targeting_optimization' in t)); // bật thì không gửi none
    assert.deepEqual(t.publisher_platforms, ['facebook', 'instagram']);
    assert.deepEqual(t.facebook_positions, ['feed', 'story']);
    assert.ok(plan.notes.some((n) => /Advantage\+ audience: bật \(theo yêu cầu\)/.test(n)));
    const html = planHtmlSections(plan);
    assert.match(html, /Advantage\+ audience<\/div><div class="fv">On/);
    assert.match(html, /Placements<\/div><div class="fv">Manual placements · Facebook \(feed, story\), Instagram/);
  });
  test('không nói gì: tắt audience, Advantage+ placements; placement sai thì báo', async () => {
    const plan = await build(setup());
    assert.match(planHtmlSections(plan), /Advantage\+ audience<\/div><div class="fv">Off[\s\S]*Placements<\/div><div class="fv">Advantage\+ placements/);
    await assert.rejects(build(setup(), { placements: { publisher_platforms: ['tiktok'] } }), /publisher_platforms/);
    await assert.rejects(build(setup(), { placements: { publisher_platforms: ['facebook'], instagram_positions: ['feed'] } }), /không có instagram/);
  });
});

describe('Ad transparency (ad.md A15)', () => {
  const ID = { universal_beneficiary: '1234567890', universal_payer: '1234567890' };
  const withId = (over = {}) =>
    parseAdDefaults({ ...JSON.parse(readFileSync(join(RULES_TEST_DIR, 'accounts', 'general', 'ad-defaults.json'), 'utf8')), adset: { regional_regulation_identities: { required: false, default: ID, label: 'KIDS PLAZA JOINT STOCK COMPANY', ...over } } });

  test('rule thật: Advertiser và Payer là danh tính đã xác minh của KIDS PLAZA, có nhãn để hiện', () => {
    const d = loadAdDefaults(join(RULES_TEST_DIR, 'accounts', 'general'), join(RULES_TEST_DIR, '..'));
    assert.deepEqual({ ...d.regulationIdentities }, { universal_beneficiary: '252044718520819', universal_payer: '252044718520819' });
    assert.deepEqual([...d.regulatedCategories], ['VOLUNTARY_VERIFICATION']);
    assert.equal(d.regulationIdentitiesLabel, 'KIDS PLAZA JOINT STOCK COMPANY');
  });
  test('từ chối giá trị sai; bắt buộc mà thiếu thì từ chối khởi động', () => {
    assert.throws(() => withId({ default: { universal_beneficiary: 'abc' } }), /regional_regulation_identities/);
    assert.throws(() => withId({ default: {} }), /regional_regulation_identities/);
    const cats = (v) => parseAdDefaults({ adset: { regional_regulated_categories: { required: false, default: v } } });
    assert.throws(() => cats(['voluntary']), /regional_regulated_categories/);
    assert.throws(() => cats([]), /regional_regulated_categories/);
    assert.deepEqual([...cats(['VOLUNTARY_VERIFICATION']).regulatedCategories], ['VOLUNTARY_VERIFICATION']);
    assert.throws(() => withId({ default: null, required: true }), /bắt buộc/);
  });
  test('có ID: ad set gửi đúng danh tính, trang duyệt hiện tên advertiser', async () => {
    const s = setup({ over: { adDefaults: withId() } });
    const plan = await build(s);
    const adset = plan.ops.find((o) => o.ref === 'adset');
    assert.deepEqual(adset.params.regional_regulation_identities, ID);
    assert.equal(adset.display.transparency, 'KIDS PLAZA JOINT STOCK COMPANY');
    assert.match(planHtmlSections(plan), /Ad transparency[\s\S]*Advertiser: KIDS PLAZA JOINT STOCK COMPANY/);
  });
  test('chưa có ID: ad set không gửi trường này', async () => {
    const plan = await build(setup());
    assert.equal(plan.ops.find((o) => o.ref === 'adset').params.regional_regulation_identities, undefined);
  });
  test('guard: chỉ đúng danh tính trong rule; rule không khai báo thì không được gửi; bắt buộc thì phải gửi', async () => {
    const { assertWriteAllowed } = await import('../src/guard/index.js');
    const base = setup({ over: { adDefaults: withId() } });
    const plan = await build(base);
    const op = plan.ops.find((o) => o.ref === 'adset');
    const run = (cfg, params) => assertWriteAllowed({ ...op, params: { ...op.params, ...params } }, { config: guardConfig(cfg), now: NOON });
    assert.doesNotThrow(() => run(base.cfg, {}));
    const code = (fn) => assert.throws(fn, (e) => e instanceof GuardError && e.code === 'AD_TRANSPARENCY');
    code(() => run(base.cfg, { regional_regulation_identities: { universal_beneficiary: '999', universal_payer: '999' } }));
    const off = setup().cfg;
    code(() => run(off, {}));
    const required = setup({ over: { adDefaults: withId({ required: true }) } }).cfg;
    const { regional_regulation_identities, ...without } = op.params;
    code(() => assertWriteAllowed({ ...op, params: without }, { config: guardConfig(required), now: NOON }));
  });
  test('diện VOLUNTARY_VERIFICATION: gửi kèm, trang duyệt hiện, guard chỉ nhận đúng giá trị trong rule', async () => {
    const { assertWriteAllowed } = await import('../src/guard/index.js');
    const real = loadAdDefaults(join(RULES_TEST_DIR, 'accounts', 'general'), join(RULES_TEST_DIR, '..'));
    const s = setup({ over: { adDefaults: real } });
    const plan = await build(s);
    const op = plan.ops.find((o) => o.ref === 'adset');
    assert.deepEqual(op.params.regional_regulated_categories, ['VOLUNTARY_VERIFICATION']);
    assert.match(planHtmlSections(plan), /Advertiser: KIDS PLAZA JOINT STOCK COMPANY · VOLUNTARY_VERIFICATION/);
    const run = (cfg, params) => assertWriteAllowed({ ...op, params: { ...op.params, ...params } }, { config: guardConfig(cfg), now: NOON });
    assert.doesNotThrow(() => run(s.cfg, {}));
    const code = (fn) => assert.throws(fn, (e) => e instanceof GuardError && e.code === 'AD_TRANSPARENCY');
    code(() => run(s.cfg, { regional_regulated_categories: ['THAILAND_UNIVERSAL'] }));
    code(() => run(setup({ over: { adDefaults: withId() } }).cfg, {}));
  });
});
