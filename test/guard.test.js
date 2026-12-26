// Unit test cho src/guard/ — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertWriteAllowed,
  parseVnd,
  toApiAmount,
  formatVnd,
  GuardError,
} from '../src/guard/index.js';

const URL_TAGS = 'utm_source={{site_source_name}}&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}';
const CFG = { accountId: '111222333', maxDailyBudget: 2_000_000, maxStepPct: 20, namePrefix: '[AI]', pageIds: ['999888', '777666'], pagesByTrack: { Category: [{ id: '999888', alias: 'kidsplaza' }], Local: [] }, pageInstagram: { 999888: '17841400000000000' }, urlTags: URL_TAGS, allowActivate: true, scope: { tracks: null, fields: null, create: true, name: { segments: 10, track: 7, pillar: 8, legacySuffix: 'AI' } } };
const NOW = Date.parse('2026-12-15T03:00:00Z');
const ctx = (target) => ({ config: CFG, target, now: NOW });
const adset = (over = {}) => ({ id: '555', type: 'adset', name: '[AI] Q1', account_id: '111222333', daily_budget: '1000000', ...over });
const update = (params, target = adset(), force = false) =>
  assertWriteAllowed({ method: 'POST', path: `/${target.id}`, params, force }, ctx(target));
const create = (edge, params) => assertWriteAllowed({ method: 'POST', path: `/act_111222333/${edge}`, params }, ctx());
const CAT = 'Engage|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot';
const TGT = { geo_locations: { countries: ['VN'] }, targeting_automation: { advantage_audience: 0 } };
const LINK_OK = { campaignName: CAT, objectStoryId: '999888_1' };
// Creative hợp lệ tối thiểu theo Use existing post: bài có sẵn + url_tags cố định + tắt multi-advertiser ads.
const CR = (over = {}) => ({ name: '[AI] Ad', object_story_id: '999888_1', url_tags: URL_TAGS, contextual_multi_ads: { enroll_status: 'OPT_OUT' }, ...over });
const AD_OK = { name: '[AI] Ad', status: 'PAUSED', adset_id: '1', creative: { creative_id: '2' } };
const createAd = (params, adLink = LINK_OK) => assertWriteAllowed({ method: 'POST', path: '/act_111222333/ads', params }, { ...ctx(), adLink });
const rejects = (fn, code) =>
  assert.throws(fn, (e) => e instanceof GuardError && (!code || e.code === code), `mong đợi GuardError ${code ?? ''}`);

describe('VND: tiền tệ không thập phân, không nhân 100', () => {
  test('toApiAmount giữ nguyên số VNĐ', () => {
    assert.equal(toApiAmount(500000), '500000');
    assert.equal(toApiAmount('2.000.000'), '2000000');
    assert.notEqual(toApiAmount(500000), '50000000');
  });
  test('parseVnd nhận số nguyên, dấu chấm ngàn', () => {
    assert.equal(parseVnd(300000), 300000);
    assert.equal(parseVnd('300000'), 300000);
    assert.equal(parseVnd('1.250.000'), 1250000);
  });
  test('parseVnd từ chối số lẻ / định dạng mơ hồ / âm', () => {
    for (const v of [1000.5, '1000.5', '1.5', '1,5', '500k', '-1000', 0, '', null, '1.00.000']) {
      rejects(() => parseVnd(v), 'INVALID_AMOUNT');
    }
  });
  test('formatVnd có dấu chấm ngàn', () => {
    assert.equal(formatVnd(2000000), '2.000.000 ₫');
    assert.equal(formatVnd('950'), '950 ₫');
  });
  test('guard so trần bằng VNĐ thô: 500.000 ₫ hợp lệ, không bị hiểu thành 50.000.000', () => {
    assert.doesNotThrow(() =>
      create('adsets', { name: '[AI] a', status: 'PAUSED', targeting: TGT, daily_budget: '500000', campaign_id: '$ref:b1.campaign' })
    );
    // nếu code nhân 100 thì 20.000 ₫ thành 2.000.000 và vẫn qua — kiểm tra chiều ngược: 2.000.000 đúng trần thì qua
    assert.doesNotThrow(() => create('adsets', { name: '[AI] a', status: 'PAUSED', targeting: TGT, daily_budget: 2_000_000 }));
  });
});

describe('Trần ngân sách META_MAX_DAILY_BUDGET', () => {
  test('tạo mới vượt trần bị chặn', () => {
    rejects(() => create('adsets', { name: '[AI] a', status: 'PAUSED', targeting: TGT, daily_budget: 2_000_001 }), 'BUDGET_CAP');
  });
  test('cập nhật vượt trần bị chặn kể cả --force', () => {
    const t = adset({ daily_budget: '1900000' });
    rejects(() => update({ daily_budget: 2_100_000 }, t, true), 'BUDGET_CAP');
  });
  test('lifetime_budget (ad set có sẵn) quy đổi theo số ngày, thiếu end_time thì chặn', () => {
    const noEnd = adset({ daily_budget: undefined, lifetime_budget: '5000000' });
    rejects(() => update({ lifetime_budget: 5_500_000 }, noEnd), 'LIFETIME_NO_END');
    const end = new Date(NOW + 3 * 86_400_000).toISOString();
    const t = adset({ daily_budget: undefined, lifetime_budget: '5000000', end_time: end });
    assert.doesNotThrow(() => update({ lifetime_budget: 6_000_000 }, t));
    rejects(() => update({ lifetime_budget: 6_000_001 }, t), 'BUDGET_CAP');
  });
  test('bid_amount vượt trần bị chặn', () => {
    rejects(() => update({ bid_amount: 3_000_000 }), 'BUDGET_CAP');
  });
  test('trần = null (biến môi trường đặt 0): không giới hạn số tiền, bước tăng 20% vẫn áp dụng', () => {
    const free = (params, target = adset()) =>
      assertWriteAllowed({ method: 'POST', path: `/${target.id}`, params }, { config: { ...CFG, maxDailyBudget: null }, target, now: NOW });
    const t = adset({ daily_budget: '5000000' });
    assert.doesNotThrow(() => free({ daily_budget: 6_000_000 }, t));
    rejects(() => free({ daily_budget: 6_000_001 }, t), 'BUDGET_STEP');
    assert.doesNotThrow(() => free({ bid_amount: 3_000_000 }));
    assert.doesNotThrow(() =>
      assertWriteAllowed({ method: 'POST', path: '/act_111222333/adsets', params: { name: '[AI] a', status: 'PAUSED', targeting: TGT, daily_budget: 9_000_000 } }, { config: { ...CFG, maxDailyBudget: null }, now: NOW })
    );
  });
  test('bước tăng = null (META_MAX_BUDGET_STEP_PCT = 0): tăng bao nhiêu cũng được, kể cả ad set chưa có ngân sách; trần ngày vẫn chặn', () => {
    const free = (params, target) => assertWriteAllowed({ method: 'POST', path: `/${target.id}`, params }, { config: { ...CFG, maxStepPct: null }, target, now: NOW });
    assert.doesNotThrow(() => free({ daily_budget: 2_000_000 }, adset({ daily_budget: '100000' })));
    assert.doesNotThrow(() => free({ daily_budget: 500_000 }, adset({ daily_budget: undefined })));
    rejects(() => free({ daily_budget: 2_000_001 }, adset({ daily_budget: '100000' })), 'BUDGET_CAP');
    for (const v of [undefined, 0, -1, '20']) {
      rejects(() => assertWriteAllowed({ method: 'POST', path: '/555', params: { daily_budget: 1_000_000 } }, { config: { ...CFG, maxStepPct: v }, target: adset(), now: NOW }), 'CONFIG');
    }
  });
  test('thiếu trần trong cấu hình (undefined) hay số sai => CONFIG, không tự hiểu là không giới hạn', () => {
    for (const v of [undefined, 0, -1, 1.5, '2000000']) {
      rejects(() => assertWriteAllowed({ method: 'POST', path: '/555', params: { daily_budget: 1_000_000 } }, { config: { ...CFG, maxDailyBudget: v }, target: adset(), now: NOW }), 'CONFIG');
    }
    rejects(() => assertWriteAllowed({ method: 'POST', path: '/555', params: { daily_budget: 1_000_000 } }, { config: { ...CFG, maxLifetimeBudget: 0 }, target: adset(), now: NOW }), 'CONFIG');
  });
});

describe('Bước thay đổi META_MAX_BUDGET_STEP_PCT (20%)', () => {
  test('≤ 20% được phép', () => {
    assert.doesNotThrow(() => update({ daily_budget: 1_200_000 }));
    assert.doesNotThrow(() => update({ daily_budget: 800_000 }));
  });
  test('tăng > 20% bị chặn', () => {
    rejects(() => update({ daily_budget: 1_200_001 }), 'BUDGET_STEP');
  });
  test('giảm bao nhiêu cũng được phép', () => {
    assert.doesNotThrow(() => update({ daily_budget: 500_000 }));
    assert.doesNotThrow(() => update({ daily_budget: 100_000 }));
  });
  test('--force cho phép vượt bước nhưng không vượt trần', () => {
    assert.doesNotThrow(() => update({ daily_budget: 1_900_000 }, adset(), true));
  });
  test('không đọc được ngân sách hiện tại => cần --force', () => {
    rejects(() => update({ daily_budget: 500_000 }, adset({ daily_budget: undefined })), 'BUDGET_NO_CURRENT');
    assert.doesNotThrow(() => update({ daily_budget: 500_000 }, adset({ daily_budget: undefined }), true));
  });
});

describe('Endpoint cấm', () => {
  const bad = [
    '/act_111222333', // cài đặt tài khoản / spend_cap
    '/act_111222333/users',
    '/act_111222333/assigned_users',
    '/act_111222333/adspixels',
    '/act_111222333/customaudiences',
    '/act_999/campaigns', // tài khoản khác
    '/act_111222333/campaigns?access_token=x',
    '/act_111222333/campaigns/',
    '/v24.0/act_111222333/campaigns',
    '/me/businesses',
    '/me/accounts',
    '/123/feed', // đăng bài Page
    '/123/messages', // nhắn tin
    '/123/owned_ad_accounts',
    '/123/business_users',
    '/act_111222333/../act_111222333/campaigns',
    'act_111222333/campaigns',
    '',
  ];
  for (const path of bad) {
    test(`POST ${path || '(rỗng)'} bị chặn`, () => {
      rejects(() => assertWriteAllowed({ method: 'POST', path, params: { name: '[AI] x', status: 'PAUSED' } }, ctx(adset({ id: '123' }))), 'FORBIDDEN_ENDPOINT');
    });
  }
  test('phương thức khác POST (DELETE, GET) bị chặn', () => {
    rejects(() => assertWriteAllowed({ method: 'DELETE', path: '/555', params: {} }, ctx(adset())), 'FORBIDDEN_METHOD');
    rejects(() => assertWriteAllowed({ method: 'GET', path: '/555', params: {} }, ctx(adset())), 'FORBIDDEN_METHOD');
  });
  test('POST /<id> mà đối tượng là ad account / page / business bị chặn', () => {
    for (const type of ['adaccount', 'page', 'business', 'user', undefined]) {
      rejects(() => update({ status: 'PAUSED' }, adset({ id: '777', type })), 'FORBIDDEN_ENDPOINT');
    }
  });
  test('POST /<id> thuộc tài khoản khác bị chặn', () => {
    rejects(() => update({ status: 'PAUSED' }, adset({ account_id: '999' })), 'FORBIDDEN_ENDPOINT');
  });
  test('POST /<id> chưa xác minh đối tượng bị chặn', () => {
    rejects(() => assertWriteAllowed({ method: 'POST', path: '/555', params: { status: 'PAUSED' } }, ctx(undefined)), 'TARGET_UNKNOWN');
  });
  test('4 edge tạo mới hợp lệ được phép', () => {
    for (const edge of ['campaigns', 'adsets']) assert.doesNotThrow(() => create(edge, { name: 'x', status: 'PAUSED', ...(edge === 'adsets' ? { targeting: TGT } : {}) }));
    assert.doesNotThrow(() => createAd(AD_OK));
    assert.doesNotThrow(() => create('adcreatives', CR({ name: '[AI] Ad', object_story_id: '999888_2' })));
  });
});

describe('Field cấm', () => {
  for (const f of ['spend_cap', 'funding_source', 'account_id', 'adlabels', 'special_ad_categories', 'objective', 'promoted_object', 'billing_event', 'access_token']) {
    test(`cập nhật field ${f} bị chặn`, () => rejects(() => update({ [f]: 'x' }), 'FORBIDDEN_FIELD'));
  }
  test('status DELETED / ARCHIVED bị chặn', () => {
    rejects(() => update({ status: 'DELETED' }), 'FORBIDDEN_FIELD');
    rejects(() => update({ status: 'ARCHIVED' }), 'FORBIDDEN_FIELD');
  });
  test('field hợp lệ được phép', () => {
    assert.doesNotThrow(() => update({ status: 'ACTIVE' }));
    assert.doesNotThrow(() => update({ name: '[AI] Q1 v2' }));
    assert.doesNotThrow(() => update({ targeting: { age_min: 25, targeting_automation: { advantage_audience: 0 } } }));
    assert.doesNotThrow(() => update({ end_time: '2026-12-31T23:59:00+0700' }));
  });
  test('end_time trong quá khứ bị chặn', () => rejects(() => update({ end_time: '2020-01-01T00:00:00+0700' }), 'INVALID_TIME'));
  test('ad do AI tạo giữ tên cố định [AI] Ad khi đổi tên', () => {
    const ad = adset({ type: 'ad', name: '[AI] Ad' });
    rejects(() => update({ name: 'Bỉm thường' }, ad), 'AD_NAME');
    rejects(() => update({ name: '[AI] Bỉm v2' }, ad), 'AD_NAME');
    assert.doesNotThrow(() => update({ name: '[AI] Ad' }, ad));
  });
  test('ad tạo tay không được gắn tiền tố khi đổi tên', () => {
    const ad = adset({ type: 'ad', name: 'Bỉm tay' });
    rejects(() => update({ name: '[AI] Ad' }, ad), 'AD_NAME');
    assert.doesNotThrow(() => update({ name: 'Bỉm tay v2' }, ad));
  });
  test('đổi tên campaign / ad set không kiểm tra tiền tố', () => {
    assert.doesNotThrow(() => update({ name: 'Q1 thường' }));
    assert.doesNotThrow(() => update({ name: '[AI] Q1' }));
    assert.doesNotThrow(() => update({ name: 'Engage|KIDS' }, adset({ type: 'campaign', name: '[AI] camp cũ' })));
  });
  test('tạo mới có field thanh toán bị chặn; spend_cap chỉ được ở campaign', () => {
    rejects(() => create('campaigns', { name: '[AI] c', status: 'PAUSED', funding_source: '1' }), 'FORBIDDEN_FIELD');
    rejects(() => create('adsets', { name: 'a', status: 'PAUSED', targeting: TGT, daily_budget: '100000', spend_cap: '5000000' }), 'FORBIDDEN_FIELD');
    assert.doesNotThrow(() => create('campaigns', { name: CAT, status: 'PAUSED', spend_cap: '5000000' }));
  });

  describe('Advantage+ audience phải ghi rõ (S7)', () => {
    test('tạo ad set thiếu targeting hoặc không ghi rõ advantage_audience => chặn; 0 hoặc 1 đều được', () => {
      rejects(() => create('adsets', { name: 'a', status: 'PAUSED', daily_budget: '100000' }), 'INVALID_PARAMS');
      rejects(() => create('adsets', { name: 'a', status: 'PAUSED', daily_budget: '100000', targeting: { geo_locations: { countries: ['VN'] } } }), 'ADVANTAGE_AUDIENCE');
      rejects(() => create('adsets', { name: 'a', status: 'PAUSED', daily_budget: '100000', targeting: { ...TGT, targeting_automation: { advantage_audience: true } } }), 'ADVANTAGE_AUDIENCE');
      assert.doesNotThrow(() => create('adsets', { name: 'a', status: 'PAUSED', daily_budget: '100000', targeting: { ...TGT, targeting_automation: { advantage_audience: 1 } } }));
      assert.doesNotThrow(() => create('adsets', { name: 'a', status: 'PAUSED', daily_budget: '100000', targeting: JSON.stringify(TGT) }));
    });
    test('sửa targeting cũng phải ghi rõ advantage_audience', () => {
      rejects(() => update({ targeting: { geo_locations: { countries: ['VN'] } } }), 'ADVANTAGE_AUDIENCE');
      assert.doesNotThrow(() => update({ targeting: TGT }));
    });
  });

  describe('Campaign spending limit (C6, C19, C22)', () => {
    const MIN = { ...CFG, minSpendCap: 2_000_000 };
    const camp = { id: '777', type: 'campaign', name: CAT, account_id: '111222333', status: 'PAUSED' };
    const createMin = (params) => assertWriteAllowed({ method: 'POST', path: '/act_111222333/campaigns', params }, { config: MIN, now: NOW });
    const updateMin = (params, target = camp) => assertWriteAllowed({ method: 'POST', path: `/${target.id}`, params }, { config: MIN, target, now: NOW });
    test('dưới mức tối thiểu bị chặn (Meta không nhận), đủ mức thì được', () => {
      rejects(() => createMin({ name: CAT, status: 'PAUSED', spend_cap: '1.999.999' }), 'SPEND_CAP_MIN');
      assert.doesNotThrow(() => createMin({ name: CAT, status: 'PAUSED', spend_cap: '2.000.000' }));
      rejects(() => updateMin({ spend_cap: 1_500_000 }), 'SPEND_CAP_MIN');
      assert.doesNotThrow(() => updateMin({ spend_cap: 7_000_000 }));
    });
    test('không có trần theo sheet: số lớn vẫn được (limit chỉ giới hạn chi)', () => {
      assert.doesNotThrow(() => updateMin({ spend_cap: 900_000_000 }));
    });
    test('spend_cap ở ad set / ad bị chặn; số lẻ, số âm bị chặn', () => {
      rejects(() => updateMin({ spend_cap: 5_000_000 }, adset()), 'FORBIDDEN_FIELD');
      rejects(() => updateMin({ spend_cap: '5000000.5' }), 'INVALID_AMOUNT');
      rejects(() => updateMin({ spend_cap: -5_000_000 }), 'INVALID_AMOUNT');
    });
    test('phạm vi giai đoạn 1 (không allow_create) không cho đổi spend_cap', () => {
      const scoped = { ...MIN, scope: { tracks: ['Category'], fields: { campaign: ['status', 'name'], adset: ['daily_budget'] }, create: false } };
      rejects(() => assertWriteAllowed({ method: 'POST', path: '/777', params: { spend_cap: 5_000_000 } }, { config: scoped, target: camp, now: NOW }), 'OUT_OF_SCOPE');
    });
  });
  test('tạo mới không PAUSED bị chặn', () => {
    rejects(() => create('campaigns', { name: '[AI] c', status: 'ACTIVE' }), 'CREATE_NOT_PAUSED');
    rejects(() => createAd({ name: '[AI] Ad' }), 'CREATE_NOT_PAUSED');
  });
  test('tạo ad phải đúng tên [AI] Ad', () => {
    rejects(() => createAd({ name: 'Ad thường', status: 'PAUSED' }), 'AD_NAME');
    rejects(() => createAd({ name: '[AI] Bỉm tháng 12', status: 'PAUSED' }), 'AD_NAME');
    rejects(() => createAd({ status: 'PAUSED' }), 'AD_NAME');
    assert.doesNotThrow(() => createAd(AD_OK));
  });
  test('tạo campaign / ad set / creative không bắt tiền tố', () => {
    assert.doesNotThrow(() => create('campaigns', { name: 'Engage|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot', status: 'PAUSED' }));
    assert.doesNotThrow(() => create('adsets', { name: 'NAT|Catalog', status: 'PAUSED', targeting: TGT }));
    assert.doesNotThrow(() => create('adcreatives', CR({ name: 'Bỉm tháng 12', object_story_id: '777666_2' })));
  });
});

describe('Creative: chỉ bài viết có sẵn của Page trong pages.json (ad.md A2, A8)', () => {
  test('bài của Page có trong danh sách được phép', () => {
    assert.doesNotThrow(() => create('adcreatives', CR({ name: '[AI] Ad', object_story_id: '999888_1' })));
    assert.doesNotThrow(() => create('adcreatives', CR({ name: '[AI] Ad', object_story_id: '777666_1' })));
  });
  test('bài của Page lạ bị chặn', () => rejects(() => create('adcreatives', CR({ name: '[AI] Ad', object_story_id: '123_1' })), 'PAGE_NOT_ALLOWED'));
  test('thiếu hoặc sai dạng object_story_id bị chặn', () => {
    rejects(() => create('adcreatives', CR({ object_story_id: undefined })), 'CREATIVE_SOURCE');
    rejects(() => create('adcreatives', CR({ name: '[AI] Ad', object_story_id: '999888' })), 'CREATIVE_SOURCE');
    rejects(() => create('adcreatives', CR({ name: '[AI] Ad', object_story_id: 999888 })), 'CREATIVE_SOURCE');
  });
  test('dựng nội dung mới bằng object_story_spec / asset_feed_spec bị chặn', () => {
    rejects(() => create('adcreatives', { name: '[AI] Ad', object_story_id: '999888_1', object_story_spec: { page_id: '999888' } }), 'FORBIDDEN_FIELD');
    rejects(() => create('adcreatives', { name: '[AI] Ad', object_story_id: '999888_1', asset_feed_spec: {} }), 'FORBIDDEN_FIELD');
  });
  test('chưa điền Page nào thì không tạo được creative', () => {
    const c = { ...CFG, pageIds: [] };
    rejects(() => assertWriteAllowed({ method: 'POST', path: '/act_111222333/adcreatives', params: CR() }, { config: c }), 'PAGE_NOT_CONFIGURED');
  });
  test('pageIds sai kiểu => lỗi cấu hình', () => {
    rejects(() => assertWriteAllowed({ method: 'POST', path: '/act_111222333/campaigns', params: { name: 'x', status: 'PAUSED' } }, { config: { ...CFG, pageIds: [999888] } }), 'CONFIG');
  });
});

describe('Tạo ad: Page của bài phải được phép cho track của campaign (ad.md A8)', () => {
  const AD = AD_OK;
  test('bài Page kidsplaza vào camp Category được phép', () => assert.doesNotThrow(() => createAd(AD)));
  test('bài Page vệ tinh vào camp Category bị chặn, nêu Page được phép', () => {
    assert.throws(() => createAd(AD, { campaignName: CAT, objectStoryId: '777666_1' }), (e) => e.code === 'PAGE_TRACK' && /kidsplaza/.test(e.message));
  });
  test('track không khai báo Page hoặc khai báo rỗng bị chặn', () => {
    rejects(() => createAd(AD, { campaignName: CAT.replace('Category', 'Promotion'), objectStoryId: '999888_1' }), 'PAGE_TRACK');
    rejects(() => createAd(AD, { campaignName: CAT.replace('Category', 'Local'), objectStoryId: '999888_1' }), 'PAGE_TRACK');
  });
  test('tên campaign sai quy ước bị chặn', () => rejects(() => createAd(AD, { campaignName: 'Tin nhắn - Q1', objectStoryId: '999888_1' }), 'PAGE_TRACK'));
  test('thiếu thông tin nối hoặc nối lỗi bị chặn', () => {
    rejects(() => createAd(AD, null), 'AD_LINK');
    rejects(() => createAd(AD, { problem: 'ad phải dùng creative tạo trong cùng plan' }), 'AD_LINK');
    rejects(() => createAd(AD, { campaignName: CAT, objectStoryId: undefined }), 'AD_LINK');
  });
});

describe('Chỉ Use existing post: field được phép và giá trị cố định của creative / ad', () => {
  test('creative hợp lệ đủ field được phép', () => {
    assert.doesNotThrow(() => create('adcreatives', CR()));
    assert.doesNotThrow(() => create('adcreatives', CR({ instagram_user_id: '17841400000000000' })));
    assert.doesNotThrow(() => create('adcreatives', CR({ degrees_of_freedom_spec: { creative_features_spec: { a: { enroll_status: 'OPT_OUT' }, b: { enroll_status: 'OPT_OUT' } } } })));
  });
  test('field ngoài danh sách bị chặn: nút CTA, ảnh, nội dung, link (A2, A4)', () => {
    for (const k of ['call_to_action', 'image_hash', 'image_url', 'video_id', 'body', 'title', 'link_url', 'object_url', 'thumbnail_url']) {
      rejects(() => create('adcreatives', CR({ [k]: 'x' })), 'FORBIDDEN_FIELD');
    }
  });
  test('url_tags: gửi phải đúng mặc định; không bắt buộc thì được bỏ; bắt buộc thì phải gửi; không có mặc định thì không được gửi (A5)', () => {
    const cr = (params, over = {}) => assertWriteAllowed({ method: 'POST', path: '/act_111222333/adcreatives', params }, { config: { ...CFG, ...over } });
    rejects(() => create('adcreatives', CR({ url_tags: 'utm_source=fb' })), 'URL_TAGS');
    const { url_tags: _drop, ...noTags } = CR();
    assert.doesNotThrow(() => cr(noTags));
    rejects(() => cr(noTags, { urlTagsRequired: true }), 'URL_TAGS');
    rejects(() => cr(CR(), { urlTags: null }), 'URL_TAGS');
    assert.doesNotThrow(() => cr(noTags, { urlTags: null }));
  });
  test('Instagram bắt buộc (instagram.required) mà không gửi => chặn; không bắt buộc thì được bỏ (A13)', () => {
    const cr = (params, over = {}) => assertWriteAllowed({ method: 'POST', path: '/act_111222333/adcreatives', params }, { config: { ...CFG, ...over } });
    assert.doesNotThrow(() => cr(CR()));
    rejects(() => cr(CR(), { pageInstagramRequired: ['999888'] }), 'INSTAGRAM');
    assert.doesNotThrow(() => cr(CR({ instagram_user_id: '17841400000000000' }), { pageInstagramRequired: ['999888'] }));
  });
  test('multi-advertiser ads phải tắt (A12)', () => {
    rejects(() => create('adcreatives', CR({ contextual_multi_ads: undefined })), 'MULTI_ADVERTISER');
    rejects(() => create('adcreatives', CR({ contextual_multi_ads: { enroll_status: 'OPT_IN' } })), 'MULTI_ADVERTISER');
    rejects(() => create('adcreatives', CR({ contextual_multi_ads: { enroll_status: 'OPT_OUT', x: 1 } })), 'MULTI_ADVERTISER');
  });
  test('Advantage+ creative: có mục OPT_IN hoặc không có mục nào bị chặn (A11)', () => {
    rejects(() => create('adcreatives', CR({ degrees_of_freedom_spec: { creative_features_spec: { a: { enroll_status: 'OPT_OUT' }, b: { enroll_status: 'OPT_IN' } } } })), 'ADVANTAGE_CREATIVE');
    rejects(() => create('adcreatives', CR({ degrees_of_freedom_spec: {} })), 'ADVANTAGE_CREATIVE');
  });
  test('instagram_user_id chỉ được là Instagram khai báo của Page (A13)', () => {
    rejects(() => create('adcreatives', CR({ instagram_user_id: '123' })), 'INSTAGRAM');
    rejects(() => create('adcreatives', CR({ object_story_id: '777666_1', instagram_user_id: '17841400000000000' })), 'INSTAGRAM');
  });
  test('ad: field lạ bị chặn', () => rejects(() => createAd({ ...AD_OK, conversion_domain: 'x.vn' }), 'FORBIDDEN_FIELD'));
  test('ad: ad-defaults không khai báo tracking_specs => không được gửi (A5)', () => {
    rejects(() => createAd({ ...AD_OK, tracking_specs: [{ 'action.type': ['offsite_conversion'], fb_pixel: ['1'] }] }), 'TRACKING_SPECS');
  });
  test('ad: có khai báo tracking_specs => gửi thì phải đúng, không phụ thuộc thứ tự; chỉ bắt buộc gửi khi required (A5)', () => {
    const TS = [
      { 'action.type': ['offsite_conversion'], fb_pixel: ['717758208292927'] },
      { 'action.type': ['app_custom_event'], application: ['389408764508634'] },
    ];
    const adWith = (p) => assertWriteAllowed({ method: 'POST', path: '/act_111222333/ads', params: { ...AD_OK, ...p } }, { ...ctx(), config: { ...CFG, trackingSpecs: TS }, adLink: LINK_OK });
    assert.doesNotThrow(() => adWith({ tracking_specs: TS }));
    assert.doesNotThrow(() => adWith({ tracking_specs: [{ fb_pixel: ['717758208292927'], 'action.type': ['offsite_conversion'] }, TS[1]].reverse() }));
    assert.doesNotThrow(() => adWith({}), 'không bắt buộc thì được bỏ');
    const adReq = (p) => assertWriteAllowed({ method: 'POST', path: '/act_111222333/ads', params: { ...AD_OK, ...p } }, { ...ctx(), config: { ...CFG, trackingSpecs: TS, trackingRequired: true }, adLink: LINK_OK });
    rejects(() => adReq({}), 'TRACKING_SPECS');
    assert.doesNotThrow(() => adReq({ tracking_specs: TS }));
    rejects(() => adWith({ tracking_specs: [TS[0]] }), 'TRACKING_SPECS');
    rejects(() => adWith({ tracking_specs: [TS[0], { 'action.type': ['app_custom_event'], application: ['999'] }] }), 'TRACKING_SPECS');
    rejects(() => adWith({ tracking_specs: [...TS, { 'action.type': ['offline_conversion'], dataset: ['1'] }] }), 'TRACKING_SPECS');
  });
  test('ad: không nhúng creative mới, chỉ { creative_id } (A2)', () => {
    rejects(() => createAd({ ...AD_OK, creative: { object_story_spec: { page_id: '999888' } } }), 'FORBIDDEN_FIELD');
    rejects(() => createAd({ ...AD_OK, creative: { creative_id: '2', object_story_id: '999888_1' } }), 'FORBIDDEN_FIELD');
    rejects(() => createAd({ ...AD_OK, creative: undefined }), 'FORBIDDEN_FIELD');
  });
});

describe('Bật (ACTIVE) theo tài khoản (account.json allow_activate)', () => {
  const NO = { ...CFG, allowActivate: false };
  const upd = (cfg, params, target = adset()) => assertWriteAllowed({ method: 'POST', path: `/${target.id}`, params }, { config: cfg, target, now: NOW });
  test('tài khoản không cho bật: chặn ACTIVE ở mọi loại đối tượng', () => {
    for (const type of ['campaign', 'adset', 'ad']) {
      assert.throws(() => upd(NO, { status: 'ACTIVE' }, adset({ type, name: type === 'ad' ? '[AI] Ad' : 'x' })), (e) => e.code === 'ACTIVATE_DISABLED');
    }
  });
  test('thiếu cờ => coi như không cho bật', () => {
    const { allowActivate, ...noFlag } = CFG;
    assert.throws(() => upd(noFlag, { status: 'ACTIVE' }), (e) => e.code === 'ACTIVATE_DISABLED');
    assert.throws(() => upd({ ...CFG, allowActivate: 'true' }, { status: 'ACTIVE' }), (e) => e.code === 'ACTIVATE_DISABLED');
  });
  test('vẫn tắt, đổi ngân sách được; tạo mới vẫn bắt buộc PAUSED', () => {
    assert.doesNotThrow(() => upd(NO, { status: 'PAUSED' }));
    assert.doesNotThrow(() => upd(NO, { daily_budget: '1100000' }));
    assert.throws(() => assertWriteAllowed({ method: 'POST', path: '/act_111222333/campaigns', params: { name: 'x', status: 'ACTIVE' } }, { config: NO, now: NOW }), (e) => e.code === 'CREATE_NOT_PAUSED');
  });
  test('tài khoản cho bật: ACTIVE qua được', () => assert.doesNotThrow(() => upd(CFG, { status: 'ACTIVE' })));
});

describe('Tạo mới: cấp ngân sách và track (campaign.md C2–C4, C11)', () => {
  const SCOPED = { ...CFG, scope: { tracks: ['Category'], fields: null, create: true, name: { segments: 10, track: 7, pillar: 8, legacySuffix: 'AI' } } };
  const createIn = (cfg, edge, params, adLink) => assertWriteAllowed({ method: 'POST', path: `/act_111222333/${edge}`, params }, { config: cfg, now: NOW, adLink });
  test('campaign không có ngân sách, ad set không dùng lifetime_budget', () => {
    rejects(() => create('campaigns', { name: CAT, status: 'PAUSED', daily_budget: '500000' }), 'BUDGET_LEVEL');
    rejects(() => create('campaigns', { name: CAT, status: 'PAUSED', lifetime_budget: '500000' }), 'BUDGET_LEVEL');
    rejects(() => create('adsets', { name: 'a', status: 'PAUSED', targeting: TGT, lifetime_budget: 1_000_000 }), 'BUDGET_LEVEL');
    assert.doesNotThrow(() => create('campaigns', { name: CAT, status: 'PAUSED' }));
  });
  test('ad set Livestream (C27): lifetime_budget chỉ khi optimization_goal của live, có end_time tương lai, không có trần số tiền', () => {
    const LIVE = { ...CFG, liveOptimizationGoal: 'THRUPLAY' };
    const end = '2026-12-15T12:00:00+0700'; // NOW = 10:00 giờ VN
    const base = { name: 'a', status: 'PAUSED', targeting: TGT, optimization_goal: 'THRUPLAY', lifetime_budget: '7000000', end_time: end };
    assert.doesNotThrow(() => createIn(LIVE, 'adsets', base));
    // 7 triệu cho 2 giờ vượt trần ngày 2 triệu: live không áp trần, số lớn chỉ cảnh báo ở plan
    assert.doesNotThrow(() => createIn(LIVE, 'adsets', { ...base, lifetime_budget: '50000000' }));
    rejects(() => createIn(LIVE, 'adsets', { ...base, lifetime_budget: '-5' }), 'INVALID_AMOUNT');
    rejects(() => createIn(LIVE, 'adsets', { ...base, optimization_goal: 'POST_ENGAGEMENT' }), 'BUDGET_LEVEL');
    rejects(() => createIn(CFG, 'adsets', base), 'BUDGET_LEVEL'); // business không khai báo live
    rejects(() => createIn(LIVE, 'adsets', { ...base, daily_budget: '500000' }), 'BUDGET_LEVEL');
    const { end_time, ...noEnd } = base;
    rejects(() => createIn(LIVE, 'adsets', noEnd), 'LIFETIME_NO_END');
    rejects(() => createIn(LIVE, 'adsets', { ...base, end_time: '2026-12-15T09:00:00+0700' }), 'INVALID_TIME');
  });
  test('tạo campaign chỉ trong track được phép', () => {
    assert.doesNotThrow(() => createIn(SCOPED, 'campaigns', { name: CAT, status: 'PAUSED' }));
    rejects(() => createIn(SCOPED, 'campaigns', { name: 'Engage|KIDS|SOU|Nutrition|2026|Dec|PPE|Local|HoChiMinh|SuaBot', status: 'PAUSED' }), 'OUT_OF_SCOPE');
    rejects(() => createIn(SCOPED, 'campaigns', { name: 'Tin nhắn - Cầu Giấy', status: 'PAUSED' }), 'OUT_OF_SCOPE');
  });
  test('tạo ad (kèm ad set) chỉ trong campaign thuộc track được phép, kể cả khi Page được khai báo cho track đó', () => {
    const cfg = { ...SCOPED, pagesByTrack: { Category: [{ id: '999888', alias: 'kidsplaza' }], Local: [{ id: '999888', alias: 'kidsplaza' }] } };
    assert.doesNotThrow(() => createIn(cfg, 'ads', AD_OK, LINK_OK));
    rejects(() => createIn(cfg, 'ads', AD_OK, { campaignName: 'Engage|KIDS|SOU|Nutrition|2026|Dec|PPE|Local|HoChiMinh|SuaBot', objectStoryId: '999888_1' }), 'OUT_OF_SCOPE');
  });
  test('ad set tạo mới có end_time thì phải ở tương lai', () => {
    rejects(() => create('adsets', { name: 'a', status: 'PAUSED', targeting: TGT, end_time: new Date(NOW - 1000).toISOString() }), 'INVALID_TIME');
    assert.doesNotThrow(() => create('adsets', { name: 'a', status: 'PAUSED', targeting: TGT, end_time: new Date(NOW + 86_400_000).toISOString() }));
  });
  test('giai đoạn chưa mở tạo mới vẫn chặn', () => {
    rejects(() => createIn({ ...SCOPED, scope: { tracks: ['Category'], fields: null, create: false } }, 'campaigns', { name: CAT, status: 'PAUSED' }), 'OUT_OF_SCOPE');
  });
});
