// Danh sách Page được dùng để chạy quảng cáo: đọc từ rules/{COMPANY}/{DEPARTMENT}/accounts/{ACCOUNT}/pages.json (không bí mật, người dùng tự điền).
// Page ID và Instagram ID là thông tin công khai trên Facebook nên nằm trong repo (quyết định của người dùng 2026-12-23).
// Muốn đổi Page nào được dùng cho track nào: sửa pages.json, không sửa code.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ALIAS_RE = /^[a-z][a-z0-9_]*$/;
const DIGITS_RE = /^\d+$/;
const IG_MODES = ['linked', 'page'];

function bad(msg) {
  throw new Error(`pages.json: ${msg}`);
}

/**
 * Kiểm tra và chuẩn hoá nội dung pages.json. Hàm thuần.
 * Page có page_id trống được giữ trong danh sách nhưng coi là chưa điền: không dùng được cho tới khi điền ID.
 * Trả { list: [{ alias, id, name, slug, instagram }], byTrack: { track: [alias] }, defaultAlias }.
 */
export function parsePages(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) bad('phải là object.');
  const raw = json.pages;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('thiếu mục "pages".');

  const list = [];
  const seenIds = new Set();
  for (const [alias, p] of Object.entries(raw)) {
    if (!ALIAS_RE.test(alias)) bad(`tên gọi "${alias}" chỉ gồm a-z, 0-9, dấu gạch dưới, bắt đầu bằng chữ.`);
    if (!p || typeof p !== 'object') bad(`Page "${alias}" phải là object.`);
    const id = String(p.page_id ?? '').trim();
    if (id && !DIGITS_RE.test(id)) bad(`Page "${alias}": page_id chỉ gồm chữ số.`);
    if (id && seenIds.has(id)) bad(`Page "${alias}": page_id trùng với Page khác.`);
    if (id) seenIds.add(id);

    // Không khai báo instagram => mặc định dùng chính Page (Page chưa có tài khoản Instagram riêng).
    const ig = p.instagram ?? { mode: 'page' };
    if (!ig || typeof ig !== 'object' || !IG_MODES.includes(ig.mode)) bad(`Page "${alias}": instagram.mode phải là ${IG_MODES.join(' hoặc ')}.`);
    // required: true = mọi ad của Page phải gửi đúng tài khoản Instagram này; thiếu instagram_id thì dừng. Mặc định false: có ID thì áp, không có thì bỏ qua.
    const required = ig.required ?? false;
    if (typeof required !== 'boolean') bad(`Page "${alias}": instagram.required phải là true hoặc false.`);
    let instagram;
    if (ig.mode === 'linked') {
      const username = String(ig.username ?? '').trim();
      if (!username) bad(`Page "${alias}": instagram.mode = linked cần username.`);
      const igId = String(ig.instagram_id ?? '').trim();
      if (igId && !DIGITS_RE.test(igId)) bad(`Page "${alias}": instagram.instagram_id chỉ gồm chữ số.`);
      instagram = Object.freeze({ mode: 'linked', username, id: igId, required });
    } else {
      if (required) bad(`Page "${alias}": instagram.mode = page (không có tài khoản Instagram) thì không đặt required.`);
      instagram = Object.freeze({ mode: 'page', required: false });
    }
    // pillars_by_track: Page chỉ chạy cho các pillar này của track đó (ví dụ Page tỉnh: { "Local": ["HaiPhong"] }). Track không ghi => mọi pillar.
    const pillarsByTrack = {};
    for (const [t, arr] of Object.entries(p.pillars_by_track ?? {})) {
      if (t.startsWith('_')) continue;
      if (!/^[A-Za-z0-9]+$/.test(t) || !Array.isArray(arr) || !arr.length || arr.some((x) => typeof x !== 'string' || !/^[A-Za-z0-9]+$/.test(x))) {
        bad(`Page "${alias}": pillars_by_track.${t} phải là danh sách pillar (chữ và số), không rỗng.`);
      }
      pillarsByTrack[t] = Object.freeze([...arr]);
    }
    // location: mã location mặc định của ad set khi chạy Page này ở track có pillars_by_track (ví dụ Page tỉnh: HPG).
    const location = p.location === undefined ? null : String(p.location);
    if (location !== null && !/^[A-Z]{3}$/.test(location)) bad(`Page "${alias}": location phải là mã 3 chữ in hoa.`);
    // refuse: lý do khi người dùng yêu cầu chạy Page này mà Page không được gán track (ví dụ Page tạo tay hoàn toàn).
    const refuse = p.refuse === undefined ? null : String(p.refuse).trim() || null;
    // auto_optimize: false => job tối ưu tự động không bao giờ đổi camp của các track có Page này (chỉ qua plan → duyệt). Mặc định true.
    const autoOptimize = p.auto_optimize ?? true;
    if (typeof autoOptimize !== 'boolean') bad(`Page "${alias}": auto_optimize phải là true hoặc false.`);
    list.push(Object.freeze({ alias, id, name: String(p.name ?? alias), slug: String(p.slug ?? '').trim(), instagram, pillarsByTrack: Object.freeze(pillarsByTrack), location, refuse, autoOptimize }));
  }

  const aliases = new Set(list.map((p) => p.alias));
  const byTrack = {};
  for (const [track, arr] of Object.entries(json.pages_by_track ?? {})) {
    if (track.startsWith('_')) continue;
    if (!Array.isArray(arr)) bad(`pages_by_track.${track} phải là mảng tên gọi.`);
    for (const a of arr) if (!aliases.has(a)) bad(`pages_by_track.${track}: không có Page "${a}" trong mục pages.`);
    byTrack[track] = Object.freeze([...arr]);
  }

  const defaultAlias = json.default_page ?? null;
  if (defaultAlias !== null && !aliases.has(defaultAlias)) bad(`default_page "${defaultAlias}" không có trong mục pages.`);

  return Object.freeze({ list: Object.freeze(list), byTrack: Object.freeze(byTrack), defaultAlias });
}

/** Đọc một file JSON trong thư mục rule của tài khoản (rules/{COMPANY}/{DEPARTMENT}/accounts/{ACCOUNT}). */
function readAccountRule(accountDir, name) {
  const file = join(accountDir, name);
  if (!existsSync(file)) throw new Error(`Không có file rule ${file}.`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

export const ENVIRONMENTS = Object.freeze(['prod', 'test']);

/**
 * account.json: môi trường (prod / test), tên hiển thị, có cho agent bật (ACTIVE) không, có cho agent tạo mới không,
 * trạng thái của đối tượng tạo mới (create_status). Thiếu allow_activate / allow_create => false; thiếu create_status => PAUSED. Hàm thuần.
 */
export function parseAccount(json) {
  if (!ENVIRONMENTS.includes(json?.environment)) throw new Error(`account.json: environment phải là ${ENVIRONMENTS.join(' hoặc ')}.`);
  if (typeof json.label !== 'string' || !json.label.trim()) throw new Error('account.json: label phải là chuỗi không rỗng.');
  const allow = json.allow_activate ?? false;
  if (typeof allow !== 'boolean') throw new Error('account.json: allow_activate phải là true hoặc false.');
  const create = json.allow_create ?? false;
  if (typeof create !== 'boolean') throw new Error('account.json: allow_create phải là true hoặc false.');
  // create_status: trạng thái campaign / ad set / ad do plan_post_ads tạo. ACTIVE chỉ được khi allow_activate = true
  // (tạo xong là chạy ngay sau khi người duyệt bấm duyệt, không cần plan bật riêng).
  const createStatus = json.create_status ?? 'PAUSED';
  if (!['PAUSED', 'ACTIVE'].includes(createStatus)) throw new Error('account.json: create_status phải là PAUSED hoặc ACTIVE.');
  if (createStatus === 'ACTIVE' && allow !== true) throw new Error('account.json: create_status ACTIVE cần allow_activate = true.');
  // tracks: track agent được làm ở tài khoản này (thay danh sách mặc định của guard). Không khai báo => mặc định (giai đoạn 1: Category).
  let tracks = null;
  if (json.tracks !== undefined) {
    if (!Array.isArray(json.tracks) || !json.tracks.length || json.tracks.some((t) => typeof t !== 'string' || !/^[A-Za-z0-9]+$/.test(t))) {
      throw new Error('account.json: tracks phải là danh sách track (chữ và số), không rỗng.');
    }
    tracks = Object.freeze([...new Set(json.tracks)]);
  }
  return Object.freeze({ environment: json.environment, label: json.label.trim(), allowActivate: allow, allowCreate: create, createStatus, tracks });
}

export function loadAccount(accountDir) {
  return parseAccount(readAccountRule(accountDir, 'account.json'));
}

export function loadPages(accountDir) {
  return parsePages(readAccountRule(accountDir, 'pages.json'));
}

/** Page đã điền ID (dùng được). */
export function configuredPages(pages) {
  return (pages?.list ?? []).filter((p) => p.id);
}

export function pageById(pages, id) {
  return configuredPages(pages).find((p) => p.id === String(id)) ?? null;
}

/** Page tìm theo phần đường dẫn trong link bài: slug (ví dụ KidsPlaza.vn) hoặc chính page_id. */
export function pageBySlug(pages, slug) {
  const s = String(slug || '').toLowerCase();
  return configuredPages(pages).find((p) => p.id === s || (p.slug && p.slug.toLowerCase() === s)) ?? null;
}

/** Các track được dùng Page này (theo pages_by_track). */
export function tracksForPage(pages, alias) {
  return Object.entries(pages?.byTrack ?? {})
    .filter(([, arr]) => arr.includes(alias))
    .map(([t]) => t);
}

/** Page được dùng cho một track. Track chưa khai báo => không Page nào (mặc định chặn). */
export function pagesForTrack(pages, track) {
  const allowed = pages?.byTrack?.[track] ?? [];
  return configuredPages(pages).filter((p) => allowed.includes(p.alias));
}

/**
 * Các track job tối ưu tự động không được đụng: track có ít nhất một Page ghi auto_optimize false
 * (tính cả Page chưa điền page_id, để không mở nhầm khi điền sau). Hàm thuần.
 */
export function tracksBlockedForAuto(pages) {
  const off = new Set((pages?.list ?? []).filter((p) => p.autoOptimize === false).map((p) => p.alias));
  return Object.entries(pages?.byTrack ?? {})
    .filter(([, arr]) => arr.some((a) => off.has(a)))
    .map(([t]) => t);
}

export function defaultPage(pages) {
  const p = (pages?.list ?? []).find((x) => x.alias === pages?.defaultAlias);
  return p && p.id ? p : null;
}

/**
 * Page có được chạy cho track này không (ad.md A8). Có pillar thì kiểm cả pillars_by_track của Page. Hàm thuần.
 * Trả { ok, page, reason }: page = Page trong pages.json (null nếu không có), reason = lý do khi không được.
 */
export function checkPageForTrack(pages, pageId, track, pillar = null) {
  const page = pageById(pages, pageId);
  if (!page) return { ok: false, page: null, reason: `Bài thuộc Page ${pageId ?? '?'}, không có trong pages.json.` };
  if (!track) return { ok: false, page, reason: 'Tên campaign sai quy ước nên không xác định được track: không Page nào được dùng.' };
  const allowed = pagesForTrack(pages, track);
  if (!allowed.length) return { ok: false, page, reason: `Track ${track} chưa được khai báo Page nào trong pages_by_track.` };
  if (!allowed.some((p) => p.alias === page.alias)) {
    if (page.refuse && !tracksForPage(pages, page.alias).length) return { ok: false, page, reason: `Page ${page.name}: ${page.refuse}` };
    return { ok: false, page, reason: `Bài thuộc Page "${page.alias}"; camp track ${track} chỉ được dùng Page: ${allowed.map((p) => p.alias).join(', ')}.` };
  }
  const only = page.pillarsByTrack[track];
  if (only && pillar && !only.includes(pillar)) {
    return { ok: false, page, reason: `Page ${page.name} chỉ chạy camp ${track} của ${only.join(', ')}, tên campaign ghi pillar ${pillar}.` };
  }
  return { ok: true, page, reason: null };
}

/** Page ID → Instagram ID khai báo (chỉ Page mode linked có instagram_id) cho guard. */
export function pageInstagramForGuard(pages) {
  return Object.fromEntries(configuredPages(pages).filter((p) => p.instagram.mode === 'linked' && p.instagram.id).map((p) => [p.id, p.instagram.id]));
}

/** Page bắt buộc gửi tài khoản Instagram (instagram.required: true). */
export function pageInstagramRequiredForGuard(pages) {
  return configuredPages(pages).filter((p) => p.instagram.required === true).map((p) => p.id);
}

/**
 * Một giá trị mặc định trong rule: { required, default }. Có default => luôn áp (plan chỉ thông báo).
 * required mà không có default => lỗi cấu hình. Không required, không default => bỏ qua.
 * Cách ghi cũ (chỉ có giá trị) vẫn đọc được: coi là { required: false, default: giá trị }.
 */
function defaultSetting(raw, where, validate) {
  const isNew = raw !== null && typeof raw === 'object' && !Array.isArray(raw) && ('default' in raw || 'required' in raw);
  const value = isNew ? (raw.default ?? null) : (raw ?? null);
  const required = isNew ? (raw.required ?? false) : false;
  if (typeof required !== 'boolean') throw new Error(`ad-defaults.json: ${where}.required phải là true hoặc false.`);
  if (value !== null) validate(value);
  if (required && value === null) throw new Error(`ad-defaults.json: ${where} bắt buộc nhưng chưa khai báo default.`);
  return { value, required };
}

/**
 * Giá trị cố định của creative: đọc ad-defaults.json trong thư mục rule của tài khoản. Hàm thuần parseAdDefaults dùng được trong test.
 */
export function parseAdDefaults(json) {
  const url = defaultSetting(json?.creative?.url_tags, 'creative.url_tags', (v) => {
    if (typeof v !== 'string' || !v.trim() || /\s/.test(v)) throw new Error('ad-defaults.json: creative.url_tags phải là chuỗi không rỗng, không có khoảng trắng.');
  });
  const tracking = defaultSetting(json?.ad?.tracking_specs, 'ad.tracking_specs', (ts) => {
    const ok =
      Array.isArray(ts) &&
      ts.length > 0 &&
      ts.every(
        (spec) =>
          spec &&
          typeof spec === 'object' &&
          !Array.isArray(spec) &&
          Array.isArray(spec['action.type']) &&
          Object.values(spec).every((v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' && x.trim()))
      );
    if (!ok) throw new Error('ad-defaults.json: ad.tracking_specs phải là null hoặc mảng spec, mỗi spec có "action.type" và mọi giá trị là mảng chuỗi.');
  });
  // Ad transparency của ad set: { <khoá>: "<ID danh tính đã xác minh>" }, ví dụ universal_beneficiary / universal_payer.
  const rawIdentity = json?.adset?.regional_regulation_identities;
  const identity = defaultSetting(rawIdentity, 'adset.regional_regulation_identities', (v) => {
    const ok = v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && Object.entries(v).every(([k, x]) => /^[a-z][a-z_]*$/.test(k) && typeof x === 'string' && /^\d+$/.test(x));
    if (!ok) throw new Error('ad-defaults.json: adset.regional_regulation_identities phải là null hoặc object { khoá: "ID số" }, ví dụ { "universal_beneficiary": "123" }.');
  });
  const categories = defaultSetting(json?.adset?.regional_regulated_categories, 'adset.regional_regulated_categories', (v) => {
    const ok = Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' && /^[A-Z][A-Z0-9_]*$/.test(x));
    if (!ok) throw new Error('ad-defaults.json: adset.regional_regulated_categories phải là null hoặc mảng mã viết hoa, ví dụ ["VOLUNTARY_VERIFICATION"].');
  });
  const identityLabel = rawIdentity && typeof rawIdentity === 'object' && typeof rawIdentity.label === 'string' ? rawIdentity.label.trim() : '';
  return Object.freeze({
    regulationIdentities: identity.value === null ? null : Object.freeze({ ...identity.value }),
    regulationIdentitiesRequired: identity.required,
    regulationIdentitiesLabel: identityLabel || null,
    regulatedCategories: categories.value === null ? null : Object.freeze([...categories.value]),
    regulatedCategoriesRequired: categories.required,
    urlTags: url.value,
    urlTagsRequired: url.required,
    trackingSpecs: tracking.value === null ? null : structuredClone(tracking.value),
    trackingRequired: tracking.required,
  });
}

const AD_DEFAULT_SECTIONS = Object.freeze(['creative', 'ad', 'adset']);

/**
 * Gộp ad-defaults.json của công ty (rules/{COMPANY}, chung mọi phòng ban, tài khoản) với của tài khoản: theo từng mục (creative / ad / adset),
 * khoá tài khoản khai báo thì ghi đè khoá công ty, không khai báo thì lấy của công ty. Hàm thuần.
 */
export function mergeAdDefaults(company, account) {
  const out = {};
  for (const s of AD_DEFAULT_SECTIONS) {
    const merged = { ...(company?.[s] ?? {}), ...(account?.[s] ?? {}) };
    if (Object.keys(merged).length) out[s] = merged;
  }
  return out;
}

/** ad-defaults.json của tài khoản bắt buộc; của công ty (companyDir) không bắt buộc. */
export function loadAdDefaults(accountDir, companyDir = null) {
  const companyFile = companyDir ? join(companyDir, 'ad-defaults.json') : null;
  const company = companyFile && existsSync(companyFile) ? JSON.parse(readFileSync(companyFile, 'utf8')) : null;
  return parseAdDefaults(mergeAdDefaults(company, readAccountRule(accountDir, 'ad-defaults.json')));
}

/** Bảng track → [{ id, alias }] cho guard (chỉ Page đã điền ID). */
export function pagesByTrackForGuard(pages) {
  return Object.fromEntries(Object.keys(pages?.byTrack ?? {}).map((t) => [t, pagesForTrack(pages, t).map((p) => ({ id: p.id, alias: p.alias, ...(p.pillarsByTrack[t] ? { pillars: [...p.pillarsByTrack[t]] } : {}) }))]));
}
