// Allowlist cho MỌI lệnh ghi lên Marketing API.
// Nguyên tắc: không khớp rõ ràng một quy tắc cho phép => từ chối.

import { GuardError } from './errors.js';
import { parseVnd, formatVnd } from './money.js';
import { checkScopeConfig, assertCreateInScope, assertUpdateInScope, assertTrackInScope, isEmergencyPause, campaignTrack, campaignPillar } from './scope.js';

export const CREATE_EDGES = Object.freeze(['campaigns', 'adsets', 'ads', 'adcreatives']);
export const UPDATE_TYPES = Object.freeze(['campaign', 'adset', 'ad']);
export const UPDATE_FIELDS = Object.freeze([
  'status',
  'daily_budget',
  'lifetime_budget',
  'name',
  'bid_amount',
  'targeting',
  'end_time',
  'spend_cap', // Campaign spending limit: chỉ campaign (checkSpendCap)
]);
export const UPDATE_STATUSES = Object.freeze(['ACTIVE', 'PAUSED']);
const BUDGET_FIELDS = ['daily_budget', 'lifetime_budget'];

// Khoá không bao giờ được xuất hiện trong payload tạo mới (thanh toán, chi tiêu tài khoản, business...).
// spend_cap chỉ được ở campaign (Campaign spending limit, campaign.md C6, C19), các edge khác vẫn cấm.
const CREATE_FORBIDDEN_KEYS = Object.freeze([
  'spend_cap',
  'funding_source',
  'funding_source_id',
  'business',
  'business_id',
  'execution_options',
  'access_token',
  'method',
]);

const DAY_MS = 86_400_000;

// Ràng buộc bắt buộc: chỉ "Use existing post" (ad.md A2). Creative và ad chỉ nhận đúng các field dưới đây;
// field khác (nút CTA, ảnh, video, nội dung, object_story_spec, asset_feed_spec, tracking_specs, creative nhúng…) đều bị chặn.
// Danh sách nằm trong code, không trong rule: rule không nới được guard.
export const CREATIVE_FIELDS = Object.freeze([
  'name', // [AI] Ad (A7)
  'object_story_id', // bài có sẵn (A2, A8)
  'url_tags', // URL parameters cố định (A5)
  'contextual_multi_ads', // multi-advertiser ads: OPT_OUT (A12)
  'degrees_of_freedom_spec', // Advantage+ creative: mọi mục OPT_OUT (A11)
  'instagram_user_id', // Instagram của Page (A13)
]);
export const AD_FIELDS = Object.freeze(['name', 'status', 'adset_id', 'creative', 'tracking_specs']);

/** Mọi khoá enroll_status trong object (ở mọi tầng). */
function enrollStatuses(v, out = []) {
  if (Array.isArray(v)) v.forEach((x) => enrollStatuses(x, out));
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (k === 'enroll_status') out.push(x);
      else enrollStatuses(x, out);
    }
  }
  return out;
}

/** Creative: chỉ Use existing post với các thiết lập đã chốt. */
function checkCreative(params, cfg) {
  for (const k of Object.keys(params)) {
    if (!CREATIVE_FIELDS.includes(k)) {
      fail('FORBIDDEN_FIELD', `Tạo adcreatives: field "${k}" bị cấm. Chỉ dùng bài có sẵn (Use existing post), chỉ nhận ${CREATIVE_FIELDS.join(', ')}.`);
    }
  }
  const pageIds = cfg.pageIds ?? [];
  const story = params.object_story_id;
  const m = typeof story === 'string' ? story.match(/^(\d+)_(\d+)$/) : null;
  if (!m) fail('CREATIVE_SOURCE', `Tạo adcreatives: cần object_story_id dạng <page_id>_<post_id> (nhận: ${JSON.stringify(story)}).`);
  if (!pageIds.length) fail('PAGE_NOT_CONFIGURED', 'Chưa có Page nào được điền page_id trong pages.json: không tạo được creative.');
  if (!pageIds.includes(m[1])) fail('PAGE_NOT_ALLOWED', `Tạo adcreatives: bài thuộc Page ${m[1]}, không có trong pages.json.`);

  // url_tags: có mặc định thì gửi phải đúng mặc định; không có mặc định thì không được gửi; bắt buộc thì phải gửi.
  if ('url_tags' in params) {
    if (typeof cfg.urlTags !== 'string' || !cfg.urlTags) fail('URL_TAGS', 'Tạo adcreatives: ad-defaults.json không khai báo url_tags nên không được gửi.');
    if (params.url_tags !== cfg.urlTags) {
      fail('URL_TAGS', `Tạo adcreatives: url_tags phải đúng chuỗi trong ad-defaults.json. Nhận: ${JSON.stringify(params.url_tags)}.`);
    }
  } else if (cfg.urlTagsRequired === true) {
    fail('URL_TAGS', 'Tạo adcreatives: url_tags bắt buộc theo ad-defaults.json nhưng không được gửi.');
  }
  const cma = params.contextual_multi_ads;
  if (!cma || typeof cma !== 'object' || Object.keys(cma).length !== 1 || cma.enroll_status !== 'OPT_OUT') {
    fail('MULTI_ADVERTISER', 'Tạo adcreatives: contextual_multi_ads phải là { enroll_status: "OPT_OUT" } (tắt multi-advertiser ads).');
  }
  if ('degrees_of_freedom_spec' in params) {
    const st = enrollStatuses(params.degrees_of_freedom_spec);
    if (!st.length || st.some((x) => x !== 'OPT_OUT')) {
      fail('ADVANTAGE_CREATIVE', 'Tạo adcreatives: mọi mục trong degrees_of_freedom_spec phải là enroll_status OPT_OUT (tắt Advantage+ creative).');
    }
  }
  if (!('instagram_user_id' in params) && (cfg.pageInstagramRequired ?? []).includes(m[1])) {
    fail('INSTAGRAM', `Tạo adcreatives: Page ${m[1]} bắt buộc gửi tài khoản Instagram khai báo trong pages.json (instagram.required).`);
  }
  if ('instagram_user_id' in params) {
    const expected = cfg.pageInstagram?.[m[1]] ?? null;
    if (!expected) fail('INSTAGRAM', `Tạo adcreatives: Page ${m[1]} không khai báo instagram_id trong pages.json, không được gửi instagram_user_id.`);
    if (String(params.instagram_user_id) !== expected) {
      fail('INSTAGRAM', `Tạo adcreatives: instagram_user_id phải là tài khoản Instagram khai báo cho Page ${m[1]} trong pages.json.`);
    }
  }
}

/** Ad: chỉ nối ad set với creative đã tạo, không nhúng creative mới (A2). */
function checkAdFields(params) {
  for (const k of Object.keys(params)) {
    if (!AD_FIELDS.includes(k)) fail('FORBIDDEN_FIELD', `Tạo ad: field "${k}" bị cấm, chỉ nhận ${AD_FIELDS.join(', ')}.`);
  }
}

/** Dạng chuẩn để so tracking_specs không phụ thuộc thứ tự khoá / phần tử. */
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).sort().join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/** tracking_specs của ad phải đúng như ad-defaults.json; không có mặc định = không được gửi; bắt buộc thì phải gửi. */
function checkTrackingSpecs(params, expected, required) {
  if (!('tracking_specs' in params)) {
    if (required === true) fail('TRACKING_SPECS', 'Tạo ad: tracking_specs bắt buộc theo ad-defaults.json nhưng không được gửi.');
    return;
  }
  if (expected === null || expected === undefined) {
    if ('tracking_specs' in params) fail('TRACKING_SPECS', 'Tạo ad: ad-defaults.json không khai báo tracking_specs nên không được gửi.');
    return;
  }
  if (canonical(params.tracking_specs) !== canonical(expected)) {
    fail('TRACKING_SPECS', 'Tạo ad: tracking_specs phải đúng như ad-defaults.json (Pixel và app đã chốt).');
  }
}

/**
 * Ad transparency của ad set (regional_regulation_identities, ad.md A15): chỉ được gửi đúng danh tính khai báo trong ad-defaults.json;
 * không khai báo thì không được gửi (tránh gắn danh tính advertiser / payer khác); bắt buộc thì phải gửi.
 */
function checkAdDefaultField(params, field, expected, required) {
  if (!(field in params)) {
    if (required === true) fail('AD_TRANSPARENCY', `Tạo ad set: Ad transparency (${field}) bắt buộc theo ad-defaults.json nhưng không được gửi.`);
    return;
  }
  if (expected === null || expected === undefined) fail('AD_TRANSPARENCY', `Tạo ad set: ad-defaults.json không khai báo ${field} nên không được gửi.`);
  if (canonical(params[field]) !== canonical(expected)) {
    fail('AD_TRANSPARENCY', `Tạo ad set: ${field} phải đúng giá trị khai báo trong ad-defaults.json.`);
  }
}

/** Cả danh tính (regional_regulation_identities) lẫn diện khai báo (regional_regulated_categories, ví dụ VOLUNTARY_VERIFICATION). */
function checkRegulationIdentities(params, cfg) {
  checkAdDefaultField(params, 'regional_regulation_identities', cfg.regulationIdentities, cfg.regulationIdentitiesRequired);
  checkAdDefaultField(params, 'regional_regulated_categories', cfg.regulatedCategories, cfg.regulatedCategoriesRequired);
}

function checkAdCreativeRef(params) {
  const c = params.creative;
  if (!c || typeof c !== 'object' || Array.isArray(c) || Object.keys(c).length !== 1 || typeof c.creative_id !== 'string' || !c.creative_id) {
    fail('FORBIDDEN_FIELD', 'Tạo ad: creative chỉ được là { creative_id } của creative đã tạo từ bài có sẵn, không nhúng creative mới.');
  }
}

function fail(code, msg) {
  throw new GuardError(code, msg);
}

function normalizeAccountDigits(id) {
  const s = String(id ?? '').replace(/^act_/, '');
  if (!/^\d+$/.test(s)) fail('CONFIG', 'META_AD_ACCOUNT_ID không hợp lệ.');
  return s;
}

/** Phân loại endpoint. Chỉ 2 dạng được chấp nhận; còn lại => FORBIDDEN_ENDPOINT. */
export function classifyEndpoint(path, accountId) {
  const acct = normalizeAccountDigits(accountId);
  if (typeof path !== 'string' || path.length > 200 || /[\s?#%\\]|\.\.|\/\//.test(path)) {
    fail('FORBIDDEN_ENDPOINT', `Endpoint bị cấm: ${String(path)}`);
  }
  let m = path.match(/^\/act_(\d+)\/([a-z_]+)$/);
  if (m) {
    if (m[1] !== acct) fail('FORBIDDEN_ENDPOINT', `Endpoint thuộc tài khoản khác (act_${m[1]}) — chỉ được dùng act_${acct}.`);
    if (!CREATE_EDGES.includes(m[2])) fail('FORBIDDEN_ENDPOINT', `Endpoint bị cấm: POST ${path} (chỉ cho phép ${CREATE_EDGES.join(', ')}).`);
    return { kind: 'create', edge: m[2] };
  }
  m = path.match(/^\/(\d+)$/);
  if (m) return { kind: 'update', objectId: m[1] };
  fail('FORBIDDEN_ENDPOINT', `Endpoint bị cấm: POST ${path}`);
}

/** Tên cố định của ad do AI tạo (naming AD1–AD2): `<tiền tố> Ad`, ví dụ `[AI] Ad`. */
export function aiAdName(prefix) {
  return `${prefix} Ad`;
}

function checkAiAdName(name, prefix, where) {
  const expected = aiAdName(prefix);
  if (name !== expected) {
    fail('AD_NAME', `${where}: tên ad do AI tạo phải đúng là "${expected}" (nhận: ${JSON.stringify(name)}).`);
  }
}

/**
 * Tạo ad: Page của bài phải được phép cho track của campaign (ad.md A8, pages_by_track trong pages.json).
 * adLink do core/adlink.js nối từ plan: { campaignName, objectStoryId } hoặc { problem }.
 */
function checkAdPageTrack(adLink, pagesByTrack, shape) {
  if (!adLink) fail('AD_LINK', 'Tạo ad: chưa nối được campaign và bài viết của ad, không đối chiếu được Page với track.');
  if (adLink.problem) fail('AD_LINK', `Tạo ad: ${adLink.problem}`);
  const m = typeof adLink.objectStoryId === 'string' ? adLink.objectStoryId.match(/^(\d+)_\d+$/) : null;
  if (!m) fail('AD_LINK', `Tạo ad: creative không có object_story_id hợp lệ (nhận: ${JSON.stringify(adLink.objectStoryId)}).`);
  const track = campaignTrack(adLink.campaignName, shape);
  if (!track) {
    fail('PAGE_TRACK', `Tạo ad: tên campaign ${JSON.stringify(adLink.campaignName)} sai quy ước nên không xác định được track: không Page nào được dùng.`);
  }
  const allowed = pagesByTrack?.[track] ?? [];
  if (!allowed.length) fail('PAGE_TRACK', `Tạo ad: track ${track} chưa được khai báo Page nào trong pages_by_track (pages.json).`);
  const page = allowed.find((p) => p.id === m[1]);
  if (!page) {
    fail('PAGE_TRACK', `Tạo ad: bài thuộc Page ${m[1]}; camp track ${track} chỉ được dùng Page: ${allowed.map((p) => p.alias).join(', ')} (pages.json).`);
  }
  // Page chỉ chạy cho một số pillar của track (ví dụ Page tỉnh chỉ chạy camp Local của tỉnh mình).
  const pillar = campaignPillar(adLink.campaignName, shape);
  if (Array.isArray(page.pillars) && !page.pillars.includes(pillar)) {
    fail('PAGE_PILLAR', `Tạo ad: Page ${page.alias} chỉ chạy camp ${track} của ${page.pillars.join(', ')}, campaign ghi pillar ${pillar} (pages.json pillars_by_track).`);
  }
}

function parseTime(v, field) {
  if (v === undefined || v === null || v === '' || v === 0 || v === '0') return null;
  const t = typeof v === 'number' ? v * 1000 : Date.parse(v);
  if (!Number.isFinite(t)) fail('INVALID_TIME', `${field}: thời gian không hợp lệ (${v}).`);
  return t;
}

/** Số ngày chạy (làm tròn lên, tối thiểu 1) để quy đổi lifetime_budget ra mức/ngày. */
function lifetimeDays(params, target, now) {
  const end = parseTime(params.end_time, 'end_time') ?? parseTime(target?.end_time, 'end_time') ?? parseTime(target?.stop_time, 'stop_time');
  if (end === null) {
    fail('LIFETIME_NO_END', 'lifetime_budget yêu cầu có end_time để quy đổi trần theo ngày — bị chặn.');
  }
  const start = parseTime(params.start_time, 'start_time') ?? parseTime(target?.start_time, 'start_time') ?? now;
  return Math.max(1, Math.ceil((end - Math.max(start, Math.min(now, end))) / DAY_MS) || 1);
}

function checkBudgetCap(field, amount, params, target, cfg, now) {
  if (cfg.maxDailyBudget === null) return; // META_MAX_DAILY_BUDGET = 0: không giới hạn
  if (field === 'daily_budget') {
    if (amount > cfg.maxDailyBudget) {
      fail('BUDGET_CAP', `daily_budget ${formatVnd(amount)} vượt trần META_MAX_DAILY_BUDGET ${formatVnd(cfg.maxDailyBudget)}.`);
    }
  } else {
    const days = lifetimeDays(params, target, now);
    const cap = cfg.maxDailyBudget * days;
    if (amount > cap) {
      fail('BUDGET_CAP', `lifetime_budget ${formatVnd(amount)} vượt trần ${formatVnd(cfg.maxDailyBudget)} × ${days} ngày = ${formatVnd(cap)}.`);
    }
  }
}

function checkBudgetStep(field, amount, target, cfg, force) {
  if (cfg.maxStepPct === null) return; // META_MAX_BUDGET_STEP_PCT = 0: không giới hạn bước tăng (trần tiền vẫn áp dụng)
  const raw = target?.[field];
  const current = raw === undefined || raw === null || raw === '' ? 0 : Number(raw);
  if (!current) {
    if (!force) fail('BUDGET_NO_CURRENT', `Đối tượng hiện không có ${field} (đọc từ API) — không tính được % thay đổi. Cần --force.`);
    return;
  }
  if (amount <= current) return; // giảm thì tự do; chỉ tăng mới bị giới hạn bước
  const pct = ((amount - current) / current) * 100;
  if (pct > cfg.maxStepPct + 1e-9 && !force) {
    fail(
      'BUDGET_STEP',
      `${field}: ${formatVnd(current)} → ${formatVnd(amount)} (${pct.toFixed(1)}%) vượt bước tăng tối đa ${cfg.maxStepPct}%. Cần --force.`
    );
  }
}

/**
 * Campaign spending limit (campaign.md C6, C19, C22): số nguyên VNĐ dương, không nhỏ hơn mức tối thiểu Meta cho phép (minSpendCap từ rule).
 * Không có trần theo file ngân sách (người dùng chốt 2026-12-25): limit chỉ giới hạn chi, đặt cao hơn sheet không làm chi nhiều hơn.
 * Giới hạn chi tiêu của TÀI KHOẢN không đi qua đây: endpoint act_ chỉ nhận tạo mới (classifyEndpoint).
 */
function checkSpendCap(value, cfg, where) {
  const amount = parseVnd(value, 'spend_cap');
  if (Number.isSafeInteger(cfg.minSpendCap) && amount < cfg.minSpendCap) {
    fail('SPEND_CAP_MIN', `${where}: spend_cap ${formatVnd(amount)} thấp hơn mức tối thiểu ${formatVnd(cfg.minSpendCap)}. Không đặt spend_cap thì bỏ trường này.`);
  }
}

/**
 * Ngân sách trọn đời khi tạo ad set: chỉ cho camp Livestream (campaign.md C27) của business có khai báo live trong post-ads.json.
 * Điều kiện: optimization_goal đúng của live, có end_time trong tương lai, không kèm daily_budget.
 * Trần số tiền theo biến môi trường META_MAX_LIFETIME_BUDGET (không đặt hoặc 0 => không giới hạn); dưới trần mà lớn thì chỉ cảnh báo ở plan (warn_lifetime_budget).
 */
function checkLiveLifetime(params, cfg, now) {
  if (!cfg.liveOptimizationGoal || params.optimization_goal !== cfg.liveOptimizationGoal) {
    fail('BUDGET_LEVEL', `Tạo ad set: lifetime_budget chỉ dùng cho camp Livestream (optimization_goal ${cfg.liveOptimizationGoal ?? 'chưa khai báo live'}); camp khác dùng daily_budget.`);
  }
  if ('daily_budget' in params) fail('BUDGET_LEVEL', 'Tạo ad set: không đặt cùng lúc daily_budget và lifetime_budget.');
  const end = parseTime(params.end_time, 'end_time');
  if (end === null) fail('LIFETIME_NO_END', 'Tạo ad set live: lifetime_budget bắt buộc kèm end_time.');
  if (end <= now) fail('INVALID_TIME', 'Tạo ad set live: end_time phải là thời điểm trong tương lai.');
  const amount = parseVnd(params.lifetime_budget, 'lifetime_budget');
  if (cfg.maxLifetimeBudget && amount > cfg.maxLifetimeBudget) {
    fail('BUDGET_CAP', `Tạo ad set live: lifetime_budget ${formatVnd(amount)} vượt trần ${formatVnd(cfg.maxLifetimeBudget)} (META_MAX_LIFETIME_BUDGET).`);
  }
}

/**
 * Advantage+ audience (adset.md S7): mặc định tắt, người dùng yêu cầu thì bật. Targeting của ad set phải ghi rõ
 * targeting_automation.advantage_audience = 0 hoặc 1: thiếu thì Meta tự chọn theo mặc định của nó nên chặn.
 */
function checkAdvantageAudience(targeting, where) {
  const t = typeof targeting === 'string' ? safeJson(targeting) : targeting;
  if (!t || typeof t !== 'object' || Array.isArray(t)) fail('INVALID_PARAMS', `${where}: cần targeting (object JSON).`);
  const v = t.targeting_automation?.advantage_audience;
  if (v !== 0 && v !== 1) {
    fail('ADVANTAGE_AUDIENCE', `${where}: phải ghi rõ targeting.targeting_automation.advantage_audience = 0 (tắt, mặc định) hoặc 1 (bật). Nhận: ${JSON.stringify(t.targeting_automation ?? null)}.`);
  }
}

function checkGuardConfig(cfg) {
  // null = không giới hạn (biến môi trường đặt 0); thiếu hẳn (undefined) hay số sai thì chặn, không tự hiểu là không giới hạn.
  const okCap = (v) => v === null || (Number.isSafeInteger(v) && v > 0);
  if (!cfg || !okCap(cfg.maxDailyBudget)) fail('CONFIG', 'maxDailyBudget không hợp lệ.');
  if (cfg.maxLifetimeBudget !== undefined && !okCap(cfg.maxLifetimeBudget)) fail('CONFIG', 'maxLifetimeBudget không hợp lệ.');
  if (!okCap(cfg.maxStepPct)) fail('CONFIG', 'maxStepPct không hợp lệ.');
  if (typeof cfg.namePrefix !== 'string' || cfg.namePrefix.trim() === '') fail('CONFIG', 'namePrefix trống.');
  if (cfg.pageIds !== undefined && (!Array.isArray(cfg.pageIds) || cfg.pageIds.some((id) => typeof id !== 'string' || !/^\d+$/.test(id)))) {
    fail('CONFIG', 'pageIds phải là mảng ID chỉ gồm chữ số.');
  }
  normalizeAccountDigits(cfg.accountId);
  checkScopeConfig(cfg.scope);
}

/**
 * Kiểm tra một lệnh ghi. Ném GuardError nếu không được phép.
 *
 * req: { method, path, params, force? }
 * ctx: { config: { accountId, maxDailyBudget, maxStepPct, namePrefix, minSpendCap?, pageIds?, pagesByTrack?, pageInstagram?, urlTags?, trackingSpecs?, allowActivate?, createActive?, scope },
 *        adLink?: { campaignName, objectStoryId } | { problem } — bắt buộc khi tạo ad (core/adlink.js),
 *        emergency?: true chỉ do panic truyền vào,
 *        target?: { id, type, account_id, name, daily_budget, lifetime_budget, start_time, end_time, stop_time },
 *        now?: ms }
 */
export function assertWriteAllowed(req, ctx) {
  const cfg = ctx?.config;
  checkGuardConfig(cfg);
  const now = ctx.now ?? Date.now();
  const { method, path, params, force = false } = req ?? {};

  if (method !== 'POST') fail('FORBIDDEN_METHOD', `Phương thức ${method} bị cấm (chỉ POST theo allowlist).`);
  if (!params || typeof params !== 'object' || Array.isArray(params)) fail('INVALID_PARAMS', 'Payload phải là object.');

  const ep = classifyEndpoint(path, cfg.accountId);

  if (ep.kind === 'create') {
    assertCreateInScope(cfg.scope, ep.edge);
    for (const k of Object.keys(params)) {
      if (k === 'spend_cap' && ep.edge === 'campaigns') continue;
      if (CREATE_FORBIDDEN_KEYS.includes(k)) fail('FORBIDDEN_FIELD', `Field "${k}" bị cấm khi tạo ${ep.edge}.`);
    }
    if (ep.edge === 'campaigns' && 'spend_cap' in params) checkSpendCap(params.spend_cap, cfg, 'Tạo campaign');
    if (ep.edge === 'ads') checkAdFields(params);
    // Tag AI chỉ ở tên ad (naming AD1, N14): tên campaign, ad set, creative không kiểm tra.
    if (ep.edge === 'ads') checkAiAdName(params.name, cfg.namePrefix, 'Tạo ad');
    if (ep.edge === 'ads') checkAdPageTrack(ctx.adLink, cfg.pagesByTrack, cfg.scope?.name ?? null);
    // Tạo mới chỉ trong track agent được phép: campaign theo tên của nó; ad set luôn đi cùng đúng 1 ad (adlink.js),
    // nên kiểm tra campaign của ad là đủ cho cả ad set.
    if (ep.edge === 'campaigns') assertTrackInScope(cfg.scope, params.name, 'Tạo campaign');
    if (ep.edge === 'ads') assertTrackInScope(cfg.scope, ctx.adLink.campaignName, 'Tạo ad');
    // Ngân sách luôn là ngân sách NGÀY ở ad set (campaign.md C2–C4): campaign không có ngân sách, ad set không dùng lifetime.
    if (ep.edge === 'campaigns') {
      for (const f of BUDGET_FIELDS) if (f in params) fail('BUDGET_LEVEL', `Tạo campaign: không đặt ${f} ở campaign, ngân sách là ngân sách ngày ở ad set.`);
    }
    // Ad set chỉ dùng ngân sách ngày, trừ camp Livestream (C27): ngân sách trọn đời kèm end_time.
    if (ep.edge === 'adsets' && 'lifetime_budget' in params) checkLiveLifetime(params, cfg, now);
    if (ep.edge === 'adsets') checkAdvantageAudience(params.targeting, 'Tạo ad set');
    if (ep.edge === 'adsets') checkRegulationIdentities(params, cfg);
    if (ep.edge === 'adsets' && 'end_time' in params) {
      const t = parseTime(params.end_time, 'end_time');
      if (t === null || t <= now) fail('INVALID_TIME', 'Tạo ad set: end_time phải là thời điểm trong tương lai.');
    }
    if (ep.edge !== 'adcreatives') {
      // Mặc định tạo mới bắt buộc PAUSED. Tài khoản đặt create_status ACTIVE (kèm allow_activate) thì được tạo ACTIVE.
      const createActive = cfg.createActive === true && cfg.allowActivate === true;
      if (!(params.status === 'PAUSED' || (createActive && params.status === 'ACTIVE'))) {
        fail('CREATE_NOT_PAUSED', `Tạo ${ep.edge}: status bắt buộc = ${createActive ? 'PAUSED hoặc ACTIVE' : 'PAUSED'} (nhận: ${params.status ?? 'trống'}).`);
      }
    } else {
      if ('status' in params) fail('FORBIDDEN_FIELD', 'Tạo adcreatives: không được đặt status.');
      checkCreative(params, cfg);
    }
    if (ep.edge === 'ads') {
      checkAdCreativeRef(params);
      checkTrackingSpecs(params, cfg.trackingSpecs, cfg.trackingRequired);
    }
    for (const f of BUDGET_FIELDS) {
      if (f === 'lifetime_budget' && ep.edge === 'adsets') continue; // đã kiểm ở checkLiveLifetime
      if (params[f] !== undefined) checkBudgetCap(f, parseVnd(params[f], f), params, null, cfg, now);
    }
    if (params.bid_amount !== undefined) {
      const bid = parseVnd(params.bid_amount, 'bid_amount');
      if (cfg.maxDailyBudget !== null && bid > cfg.maxDailyBudget) fail('BUDGET_CAP', `bid_amount ${formatVnd(bid)} vượt trần ${formatVnd(cfg.maxDailyBudget)}.`);
    }
    return { kind: 'create', edge: ep.edge };
  }

  // ---- Cập nhật đối tượng có sẵn ----
  const target = ctx.target;
  if (!target || String(target.id) !== ep.objectId) {
    fail('TARGET_UNKNOWN', `POST ${path}: chưa xác minh được đối tượng (phải đọc từ API trước).`);
  }
  if (!UPDATE_TYPES.includes(target.type)) {
    fail('FORBIDDEN_ENDPOINT', `POST ${path}: đối tượng loại "${target.type}" bị cấm (chỉ campaign/adset/ad).`);
  }
  if (normalizeAccountDigits(target.account_id) !== normalizeAccountDigits(cfg.accountId)) {
    fail('FORBIDDEN_ENDPOINT', `POST ${path}: đối tượng thuộc tài khoản khác.`);
  }
  if (!isEmergencyPause(ctx, target, params)) assertUpdateInScope(cfg.scope, target, params);
  const keys = Object.keys(params);
  if (keys.length === 0) fail('INVALID_PARAMS', 'Không có field nào để cập nhật.');
  for (const k of keys) {
    if (!UPDATE_FIELDS.includes(k)) fail('FORBIDDEN_FIELD', `Field "${k}" bị cấm (chỉ ${UPDATE_FIELDS.join(', ')}).`);
  }
  if ('status' in params && !UPDATE_STATUSES.includes(params.status)) {
    fail('FORBIDDEN_FIELD', `status=${params.status} bị cấm (chỉ ACTIVE/PAUSED).`);
  }
  // Bật (ACTIVE) chỉ được ở tài khoản cho phép rõ ràng (account.json allow_activate: true). Thiếu cờ => chặn.
  // Tài khoản test để false: mọi thứ agent tạo hay sửa đều nằm im ở PAUSED, không tiêu tiền.
  if (params.status === 'ACTIVE' && cfg.allowActivate !== true) {
    fail('ACTIVATE_DISABLED', `Bật ${target.type} ${target.id}: tài khoản này không cho agent bật (chỉ PAUSED). Bật tay trên Ads Manager nếu thật sự cần.`);
  }
  if ('name' in params) {
    if (typeof params.name !== 'string' || !params.name.trim()) fail('INVALID_PARAMS', 'name trống.');
    // Chỉ kiểm tra ad: ad do AI tạo giữ nguyên tên cố định; ad tạo tay không được gắn tiền tố (AD1, AD4).
    if (target.type === 'ad') {
      if (typeof target.name === 'string' && target.name.startsWith(cfg.namePrefix)) {
        checkAiAdName(params.name, cfg.namePrefix, 'Đổi tên ad do AI tạo');
      } else if (params.name.startsWith(cfg.namePrefix)) {
        fail('AD_NAME', `Đổi tên ad tạo tay: không được gắn tiền tố "${cfg.namePrefix}" (nhận: ${JSON.stringify(params.name)}).`);
      }
    }
  }
  if ('spend_cap' in params) {
    if (target.type !== 'campaign') fail('FORBIDDEN_FIELD', `spend_cap chỉ đặt ở campaign (nhận ${target.type}).`);
    checkSpendCap(params.spend_cap, cfg, `Campaign ${target.id}`);
  }
  if (('daily_budget' in params || 'lifetime_budget' in params) && target.type === 'ad') {
    fail('FORBIDDEN_FIELD', 'Ad không có ngân sách.');
  }
  for (const f of BUDGET_FIELDS) {
    if (!(f in params)) continue;
    const amount = parseVnd(params[f], f);
    checkBudgetCap(f, amount, params, target, cfg, now);
    checkBudgetStep(f, amount, target, cfg, force);
  }
  if ('bid_amount' in params) {
    const bid = parseVnd(params.bid_amount, 'bid_amount');
    if (cfg.maxDailyBudget !== null && bid > cfg.maxDailyBudget) fail('BUDGET_CAP', `bid_amount ${formatVnd(bid)} vượt trần ${formatVnd(cfg.maxDailyBudget)}.`);
  }
  if ('end_time' in params) {
    const t = parseTime(params.end_time, 'end_time');
    if (t === null || t <= now) fail('INVALID_TIME', 'end_time phải là thời điểm trong tương lai.');
  }
  if ('targeting' in params) {
    const t = typeof params.targeting === 'string' ? safeJson(params.targeting) : params.targeting;
    if (!t || typeof t !== 'object' || Array.isArray(t)) fail('INVALID_PARAMS', 'targeting phải là object JSON.');
    if (target.type !== 'adset') fail('FORBIDDEN_FIELD', `targeting chỉ có ở ad set (nhận ${target.type}).`);
    checkAdvantageAudience(t, `Ad set ${target.id}`);
  }
  return { kind: 'update', objectId: ep.objectId, type: target.type };
}

function safeJson(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
