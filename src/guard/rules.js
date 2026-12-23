// Allowlist cho MỌI lệnh ghi lên Marketing API.
// Nguyên tắc: không khớp rõ ràng một quy tắc cho phép => từ chối.

import { GuardError } from './errors.js';
import { parseVnd, formatVnd } from './money.js';
import { checkScopeConfig, assertCreateInScope, assertUpdateInScope, isEmergencyPause, campaignTrack } from './scope.js';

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
]);
export const UPDATE_STATUSES = Object.freeze(['ACTIVE', 'PAUSED']);
const BUDGET_FIELDS = ['daily_budget', 'lifetime_budget'];

// Khoá không bao giờ được xuất hiện trong payload tạo mới (thanh toán, chi tiêu tài khoản, business...).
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

// Creative chỉ dùng bài viết có sẵn (ad.md A2): cấm các field dựng nội dung mới.
const CREATIVE_FORBIDDEN_KEYS = Object.freeze(['object_story_spec', 'asset_feed_spec']);

/** Creative: bắt buộc object_story_id của bài thuộc một Page trong pages.json (ad.md A2, A8). */
function checkCreativeSource(params, pageIds) {
  for (const k of CREATIVE_FORBIDDEN_KEYS) {
    if (k in params) fail('FORBIDDEN_FIELD', `Tạo adcreatives: không được gửi "${k}", chỉ dùng bài viết có sẵn qua object_story_id (ad.md A2).`);
  }
  const story = params.object_story_id;
  const m = typeof story === 'string' ? story.match(/^(\d+)_(\d+)$/) : null;
  if (!m) fail('CREATIVE_SOURCE', `Tạo adcreatives: cần object_story_id dạng <page_id>_<post_id> (nhận: ${JSON.stringify(story)}).`);
  if (!pageIds.length) fail('PAGE_NOT_CONFIGURED', 'Chưa có Page nào được điền page_id trong pages.json: không tạo được creative.');
  if (!pageIds.includes(m[1])) fail('PAGE_NOT_ALLOWED', `Tạo adcreatives: bài thuộc Page ${m[1]}, không có trong pages.json (ad.md A8).`);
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
function checkAdPageTrack(adLink, pagesByTrack) {
  if (!adLink) fail('AD_LINK', 'Tạo ad: chưa nối được campaign và bài viết của ad, không đối chiếu được Page với track.');
  if (adLink.problem) fail('AD_LINK', `Tạo ad: ${adLink.problem}`);
  const m = typeof adLink.objectStoryId === 'string' ? adLink.objectStoryId.match(/^(\d+)_\d+$/) : null;
  if (!m) fail('AD_LINK', `Tạo ad: creative không có object_story_id hợp lệ (nhận: ${JSON.stringify(adLink.objectStoryId)}).`);
  const track = campaignTrack(adLink.campaignName);
  if (!track) {
    fail('PAGE_TRACK', `Tạo ad: tên campaign ${JSON.stringify(adLink.campaignName)} sai quy ước nên không xác định được track: không Page nào được dùng.`);
  }
  const allowed = pagesByTrack?.[track] ?? [];
  if (!allowed.length) fail('PAGE_TRACK', `Tạo ad: track ${track} chưa được khai báo Page nào trong pages_by_track (pages.json).`);
  if (!allowed.some((p) => p.id === m[1])) {
    fail('PAGE_TRACK', `Tạo ad: bài thuộc Page ${m[1]}; camp track ${track} chỉ được dùng Page: ${allowed.map((p) => p.alias).join(', ')} (pages.json).`);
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

function checkGuardConfig(cfg) {
  if (!cfg || !Number.isSafeInteger(cfg.maxDailyBudget) || cfg.maxDailyBudget <= 0) fail('CONFIG', 'maxDailyBudget không hợp lệ.');
  if (!Number.isFinite(cfg.maxStepPct) || cfg.maxStepPct < 0) fail('CONFIG', 'maxStepPct không hợp lệ.');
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
 * ctx: { config: { accountId, maxDailyBudget, maxStepPct, namePrefix, pageIds?, pagesByTrack?, scope },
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
      if (CREATE_FORBIDDEN_KEYS.includes(k)) fail('FORBIDDEN_FIELD', `Field "${k}" bị cấm khi tạo ${ep.edge}.`);
    }
    // Tag AI chỉ ở tên ad (naming AD1, N14): tên campaign, ad set, creative không kiểm tra.
    if (ep.edge === 'ads') checkAiAdName(params.name, cfg.namePrefix, 'Tạo ad');
    if (ep.edge === 'ads') checkAdPageTrack(ctx.adLink, cfg.pagesByTrack);
    if (ep.edge !== 'adcreatives') {
      if (params.status !== 'PAUSED') fail('CREATE_NOT_PAUSED', `Tạo ${ep.edge}: status bắt buộc = PAUSED (nhận: ${params.status ?? 'trống'}).`);
    } else {
      if ('status' in params) fail('FORBIDDEN_FIELD', 'Tạo adcreatives: không được đặt status.');
      checkCreativeSource(params, cfg.pageIds ?? []);
    }
    for (const f of BUDGET_FIELDS) {
      if (params[f] !== undefined) checkBudgetCap(f, parseVnd(params[f], f), params, null, cfg, now);
    }
    if (params.bid_amount !== undefined) {
      const bid = parseVnd(params.bid_amount, 'bid_amount');
      if (bid > cfg.maxDailyBudget) fail('BUDGET_CAP', `bid_amount ${formatVnd(bid)} vượt trần ${formatVnd(cfg.maxDailyBudget)}.`);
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
    if (bid > cfg.maxDailyBudget) fail('BUDGET_CAP', `bid_amount ${formatVnd(bid)} vượt trần ${formatVnd(cfg.maxDailyBudget)}.`);
  }
  if ('end_time' in params) {
    const t = parseTime(params.end_time, 'end_time');
    if (t === null || t <= now) fail('INVALID_TIME', 'end_time phải là thời điểm trong tương lai.');
  }
  if ('targeting' in params) {
    const t = typeof params.targeting === 'string' ? safeJson(params.targeting) : params.targeting;
    if (!t || typeof t !== 'object' || Array.isArray(t)) fail('INVALID_PARAMS', 'targeting phải là object JSON.');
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
