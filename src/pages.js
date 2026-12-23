// Danh sách Page được dùng để chạy quảng cáo: đọc từ rules/<business>/pages.json (không bí mật, người dùng tự điền).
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
    let instagram;
    if (ig.mode === 'linked') {
      const username = String(ig.username ?? '').trim();
      if (!username) bad(`Page "${alias}": instagram.mode = linked cần username.`);
      const igId = String(ig.instagram_id ?? '').trim();
      if (igId && !DIGITS_RE.test(igId)) bad(`Page "${alias}": instagram.instagram_id chỉ gồm chữ số.`);
      instagram = Object.freeze({ mode: 'linked', username, id: igId });
    } else {
      instagram = Object.freeze({ mode: 'page' });
    }
    list.push(Object.freeze({ alias, id, name: String(p.name ?? alias), slug: String(p.slug ?? '').trim(), instagram }));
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

export function loadPages(rulesDir, business) {
  if (!/^[a-z0-9-]+$/.test(business || '')) throw new Error('Tên business không hợp lệ.');
  const file = join(rulesDir, business, 'pages.json');
  if (!existsSync(file)) throw new Error(`Không có file rules/${business}/pages.json.`);
  return parsePages(JSON.parse(readFileSync(file, 'utf8')));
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

export function defaultPage(pages) {
  const p = (pages?.list ?? []).find((x) => x.alias === pages?.defaultAlias);
  return p && p.id ? p : null;
}

/**
 * Page có được chạy cho track này không (ad.md A8). Hàm thuần.
 * Trả { ok, page, reason }: page = Page trong pages.json (null nếu không có), reason = lý do khi không được.
 */
export function checkPageForTrack(pages, pageId, track) {
  const page = pageById(pages, pageId);
  if (!page) return { ok: false, page: null, reason: `Bài thuộc Page ${pageId ?? '?'}, không có trong pages.json.` };
  if (!track) return { ok: false, page, reason: 'Tên campaign sai quy ước nên không xác định được track: không Page nào được dùng.' };
  const allowed = pagesForTrack(pages, track);
  if (!allowed.length) return { ok: false, page, reason: `Track ${track} chưa được khai báo Page nào trong pages_by_track.` };
  if (!allowed.some((p) => p.alias === page.alias)) {
    return { ok: false, page, reason: `Bài thuộc Page "${page.alias}"; camp track ${track} chỉ được dùng Page: ${allowed.map((p) => p.alias).join(', ')}.` };
  }
  return { ok: true, page, reason: null };
}

/** Bảng track → [{ id, alias }] cho guard (chỉ Page đã điền ID). */
export function pagesByTrackForGuard(pages) {
  return Object.fromEntries(Object.keys(pages?.byTrack ?? {}).map((t) => [t, pagesForTrack(pages, t).map((p) => ({ id: p.id, alias: p.alias }))]));
}
