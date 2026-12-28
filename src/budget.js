// Đọc file ngân sách (Google Sheet) để biết ngân sách tổng của campaign: chỉ đọc, không ghi gì.
// Code không biết gì về business: tên tab, cột khớp, cột ngân sách, bộ lọc đều do rules/{COMPANY}/{DEPARTMENT}/budget-sheet.json khai báo.
// ID của sheet đọc từ Secret Manager (cfg.budgetSheetId), không log.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { GoogleAuth } from 'google-auth-library';
import { formatVnd } from './guard/index.js';
import { mdTable } from './format.js';

function bad(msg) {
  throw new Error(`budget-sheet.json: ${msg}`);
}

const str = (v, where) => {
  if (typeof v !== 'string' || !v.trim()) bad(`${where} phải là chuỗi.`);
  return v.trim();
};

/** Kiểm tra và chuẩn hoá budget-sheet.json. Hàm thuần. */
export function parseBudgetSheet(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) bad('phải là object.');
  const tab = str(json.tab, 'tab');
  if (!tab.includes('{MM}') || !tab.includes('{YYYY}')) bad('tab phải có {MM} và {YYYY}.');
  const headerRow = json.header_row ?? 1;
  if (!Number.isInteger(headerRow) || headerRow < 1) bad('header_row phải là số nguyên ≥ 1.');
  const cn = json.campaign_name ?? bad('thiếu campaign_name.');
  if (!Number.isInteger(cn.segments) || cn.segments < 2) bad('campaign_name.segments phải là số nguyên ≥ 2.');
  for (const k of ['year', 'month']) if (!Number.isInteger(cn[k]) || cn[k] < 0 || cn[k] >= cn.segments) bad(`campaign_name.${k} sai vị trí.`);
  if (!Array.isArray(cn.months) || cn.months.length !== 12) bad('campaign_name.months phải có 12 mã tháng.');
  const match = [];
  for (const [k, col] of Object.entries(json.match_columns ?? {})) {
    if (k.startsWith('_')) continue;
    const i = Number(k);
    if (!Number.isInteger(i) || i < 0 || i >= cn.segments || i === cn.year || i === cn.month) bad(`match_columns.${k} sai vị trí.`);
    match.push({ index: i, column: str(col, `match_columns.${k}`) });
  }
  if (!match.length) bad('match_columns trống.');
  const filters = Object.entries(json.filters ?? {}).filter(([k]) => !k.startsWith('_')).map(([column, value]) => ({ column, value: str(value, `filters.${column}`) }));
  const bc = json.budget_columns ?? bad('thiếu budget_columns.');
  const lowPct = json.low_remaining_pct ?? 10;
  if (typeof lowPct !== 'number' || lowPct < 0 || lowPct > 100) bad('low_remaining_pct phải là số từ 0 đến 100.');
  let suggest = null;
  if (json.suggest_tracks) {
    const st = json.suggest_tracks;
    const values = {};
    for (const [track, cols] of Object.entries(st.values ?? {})) {
      if (track.startsWith('_')) continue;
      if (!Array.isArray(cols) || !cols.length) bad(`suggest_tracks.values.${track} phải là danh sách cột.`);
      values[track] = Object.freeze(cols.map((c) => str(c, `suggest_tracks.values.${track}`)));
    }
    if (!Object.keys(values).length) bad('suggest_tracks.values trống.');
    suggest = Object.freeze({ column: str(st.column, 'suggest_tracks.column'), values: Object.freeze(values) });
  }
  const manage = parseManage(json.manage, filters);
  let taxonomy = null;
  if (json.taxonomy) {
    const t = json.taxonomy;
    const show = t.show_columns;
    if (!Array.isArray(show) || !show.length) bad('taxonomy.show_columns phải là danh sách cột.');
    taxonomy = Object.freeze({ tab: str(t.tab, 'taxonomy.tab'), showColumns: Object.freeze(show.map((c, i) => str(c, `taxonomy.show_columns[${i}]`))), maxRows: intIn(t.max_rows, 60, 1, 500, 'taxonomy.max_rows') });
  }
  const minCap = json.min_spend_cap ?? null;
  if (minCap !== null && (!Number.isSafeInteger(minCap) || minCap <= 0)) bad('min_spend_cap phải là số nguyên VNĐ dương.');
  return Object.freeze({
    tab,
    headerRow,
    segments: cn.segments,
    yearIndex: cn.year,
    monthIndex: cn.month,
    months: Object.freeze([...cn.months]),
    match: Object.freeze(match),
    monthColumn: str(json.month_column, 'month_column'),
    lowRemainingPct: lowPct,
    minSpendCap: minCap,
    suggestTracks: suggest,
    filters: Object.freeze(filters),
    budgetColumns: Object.freeze({ initial: str(bc.initial, 'budget_columns.initial'), adjusted: str(bc.adjusted, 'budget_columns.adjusted'), additional: str(bc.additional, 'budget_columns.additional') }),
    manage,
    taxonomy,
  });
}

const intIn = (v, def, lo, hi, where) => {
  const x = v ?? def;
  if (!Number.isInteger(x) || x < lo || x > hi) bad(`${where} phải là số nguyên từ ${lo} đến ${hi}.`);
  return x;
};

/**
 * Mục manage của budget-sheet.json: quản lý ngân sách trong sheet (báo cáo, phân bổ, điều chuyển, bổ sung).
 * Không có mục này => các tool quản lý ngân sách tắt. Nền tảng của service lấy từ filters[platform_column]: chỉ đọc / ghi dòng của nền tảng đó.
 */
function parseManage(m, filters) {
  if (m === undefined || m === null) return null;
  if (typeof m !== 'object' || Array.isArray(m)) bad('manage phải là object.');
  const cap = m.cap ?? bad('thiếu manage.cap.');
  const cc = cap.columns ?? bad('thiếu manage.cap.columns.');
  const capColumns = Object.freeze(Object.fromEntries(['month', 'budget_group', 'platform', 'cap_type', 'amount'].map((k) => [k, str(cc[k], `manage.cap.columns.${k}`)])));
  const ct = cap.types ?? bad('thiếu manage.cap.types.');
  const platformColumn = str(m.platform_column, 'manage.platform_column');
  const pf = filters.find((x) => x.column === platformColumn);
  if (!pf) bad(`manage.platform_column (${platformColumn}) phải có trong filters để service chỉ đụng tới dòng của một nền tảng.`);
  if (!Array.isArray(m.budget_groups) || !m.budget_groups.length) bad('manage.budget_groups phải là danh sách.');
  const t = m.transfer ?? {};
  return Object.freeze({
    capTab: str(cap.tab, 'manage.cap.tab'),
    capColumns,
    capTypes: Object.freeze({ initial: str(ct.initial, 'manage.cap.types.initial'), additional: str(ct.additional, 'manage.cap.types.additional') }),
    groupColumn: str(m.group_column, 'manage.group_column'),
    platformColumn,
    platform: pf.value,
    budgetGroups: Object.freeze(m.budget_groups.map((g, i) => str(g, `manage.budget_groups[${i}]`))),
    labelColumns: Object.freeze((m.label_columns ?? []).map((c, i) => str(c, `manage.label_columns[${i}]`))),
    protectedTabs: Object.freeze((m.protected_tabs ?? []).map((c, i) => str(c, `manage.protected_tabs[${i}]`))),
    historyMonths: intIn(m.history_months, 3, 1, 12, 'manage.history_months'),
    keepIfSpentPct: intIn(m.keep_if_spent_pct, 50, 0, 100, 'manage.keep_if_spent_pct'),
    reservePct: intIn(m.reserve_pct, 10, 0, 90, 'manage.reserve_pct'),
    defaultAllocation: m.default_allocation
      ? Object.freeze({
          column: str(m.default_allocation.column, 'manage.default_allocation.column'),
          values: Object.freeze(m.default_allocation.values.map((v, i) => str(v, `manage.default_allocation.values[${i}]`))),
          exclude: Object.freeze(
            Object.fromEntries(Object.entries(m.default_allocation.exclude ?? {}).filter(([k]) => !k.startsWith('_')).map(([c, vs]) => [str(c, 'manage.default_allocation.exclude'), Object.freeze(vs.map((v, i) => str(v, `manage.default_allocation.exclude.${c}[${i}]`)))]))
          ),
        })
      : null,
    allocationRounding: m.allocation_rounding
      ? Object.freeze({ small: intIn(m.allocation_rounding.small, 5_000_000, 1, 1_000_000_000, 'manage.allocation_rounding.small'), step: intIn(m.allocation_rounding.step, 10_000_000, 1, 1_000_000_000, 'manage.allocation_rounding.step') })
      : null,
    roundTo: intIn(m.round_to, 100_000, 1, 100_000_000, 'manage.round_to'),
    bufferPct: intIn(t.buffer_pct, 10, 0, 100, 'manage.transfer.buffer_pct'),
    minTransfer: intIn(t.min_transfer, 500_000, 0, 1_000_000_000, 'manage.transfer.min_transfer'),
    paceDays: intIn(t.pace_days, 7, 1, 31, 'manage.transfer.pace_days'),
    maxOpsPerPlan: intIn(m.max_ops_per_plan, 200, 1, 1000, 'manage.max_ops_per_plan'),
  });
}

/** rules/{…}/budget-sheet.json; không có file => null (tính năng tắt). */
export function loadBudgetSheet(rulesDir) {
  const file = join(rulesDir, 'budget-sheet.json');
  if (!existsSync(file)) return null;
  return parseBudgetSheet(JSON.parse(readFileSync(file, 'utf8')));
}

/** Đọc một tab bằng Sheets API với service account của Cloud Run (ADC). Tab không có => null. */
export function createSheetsFetcher(sheetId, { scopes = ['https://www.googleapis.com/auth/spreadsheets.readonly'] } = {}) {
  const auth = new GoogleAuth({ scopes });
  return async (tab) => {
    const client = await auth.getClient();
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(`'${tab}'`)}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`;
    try {
      const r = await client.request({ url });
      return r.data?.values ?? [];
    } catch (e) {
      const msg = String(e.response?.data?.error?.message ?? e.message ?? '');
      if (e.response?.status === 400 && /Unable to parse range/i.test(msg)) return null;
      throw new Error(`Không đọc được file ngân sách (${e.response?.status ?? 'lỗi mạng'}): kiểm tra Sheets API đã bật và service account đã được share quyền xem.`);
    }
  };
}

/**
 * Đọc và ghi sheet ngân sách cho plan ngân sách đã được người duyệt. Chỉ ghi giá trị ô (values:batchUpdate, RAW), không thêm / xoá dòng hay tab.
 * Giới hạn ô nào được ghi nằm ở guard (src/guard/sheet.js), kiểm tra lại ngay trước khi gọi hàm này.
 */
export function createSheetsIO(sheetId) {
  const scopes = ['https://www.googleapis.com/auth/spreadsheets'];
  const read = createSheetsFetcher(sheetId, { scopes });
  const auth = new GoogleAuth({ scopes });
  async function write(updates) {
    const client = await auth.getClient();
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values:batchUpdate`;
    try {
      const r = await client.request({ url, method: 'POST', data: { valueInputOption: 'RAW', data: updates.map((u) => ({ range: `'${u.tab}'!${u.a1}`, values: [[u.value]] })) } });
      return { updated: r.data?.totalUpdatedCells ?? null };
    } catch (e) {
      throw new Error(`Không ghi được file ngân sách (${e.response?.status ?? 'lỗi mạng'}): kiểm tra service account đã được share quyền chỉnh sửa (Editor).`);
    }
  }
  return { read, write };
}

export const norm = (v) => String(v ?? '').trim();

/** "2026-12", "2026-12-01", "12/2026", "01/12/2026" → { y, m }. */
export function yearMonth(v) {
  const s = norm(v);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/);
  if (m) return { y: Number(m[1]), m: Number(m[2]) };
  m = s.match(/^(?:\d{1,2}[-/.])?(\d{1,2})[-/.](\d{4})$/);
  if (m) return { y: Number(m[2]), m: Number(m[1]) };
  return null;
}

export function amount(v) {
  if (v === undefined || v === null || v === '') return 0;
  if (typeof v === 'number') return Math.round(v);
  const s = String(v).replace(/[.,\s₫đ]/g, '');
  if (!/^-?\d+$/.test(s)) return NaN;
  return Number(s);
}

/** Số ngày còn lại của tháng camp tính cả hôm nay (giờ VN): tháng sau => cả tháng, tháng đã qua => 0. */
export function daysLeftIn(y, m, now) {
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const [ty, tm, td] = vnDate(now).split('-').map(Number);
  if (ty * 12 + tm < y * 12 + m) return last;
  if (ty * 12 + tm > y * 12 + m) return 0;
  return last - td + 1;
}

/** Chữ thường, bỏ dấu tiếng Việt, để dò tên sản phẩm trong nội dung bài. */
function fold(v) {
  return String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase();
}
const escapeRe = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Ngày VN dạng YYYY-MM-DD. */
export function vnDate(ms) {
  return new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * lookup(campaignName, { campaignIds, now }) → kết quả để hiện trên plan:
 *   tìm được: { campaign, found: true, tab, row, initial, adjusted, additional, total, spent, remaining }
 *   không:    { campaign, found: false, reason: no_tab | no_row | ambiguous | bad_name | missing_columns | unavailable, detail }
 * spent = số đã chi trong tháng của các campaign truyền vào (Meta insights), không có campaign thì 0.
 */
export function createBudgetLookup({ config, fetchTab, client, actId = null, cacheMs = 60_000 }) {
  const cache = new Map();
  async function rows(tab) {
    const hit = cache.get(tab);
    if (hit && hit.exp > Date.now()) return hit.values;
    const values = await fetchTab(tab);
    cache.set(tab, { values, exp: Date.now() + cacheMs });
    return values;
  }

  async function spentOf(ids, y, m, now) {
    if (!ids.length) return 0;
    const mm = String(m).padStart(2, '0');
    const since = `${y}-${mm}-01`;
    const last = `${y}-${mm}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
    const today = vnDate(now);
    const until = today < last ? today : last;
    if (until < since) return 0;
    const out = {};
    for (const id of ids) {
      const r = await client.get(`/${id}/insights`, { fields: 'spend', time_range: JSON.stringify({ since, until }) });
      out[id] = (r?.data ?? []).reduce((a, d) => a + Math.round(Number(d.spend) || 0), 0);
    }
    return out;
  }

  /** Mọi campaign trên tài khoản ứng với cùng dòng ngân sách: cùng năm, tháng và các thành phần khớp cột (C17, C19: một dòng có thể có nhiều camp). */
  async function rowCampaigns(parts, year, month) {
    if (!actId || typeof client.getAll !== 'function') return [];
    const all = await client.getAll(`/${actId}/campaigns`, { fields: 'id,name,status,effective_status,spend_cap,created_time' }, 10);
    return all.filter((c) => {
      const p = String(c.name ?? '').split('|');
      return p.length === config.segments && Number(p[config.yearIndex]) === year && config.months.indexOf(p[config.monthIndex]) + 1 === month && config.match.every((x) => p[x.index] === parts[x.index]);
    });
  }

  /** Ad set của các campaign cùng dòng, để tính ngân sách ngày đang chạy (C14). */
  async function adsetsOf(camps) {
    const out = [];
    for (const c of camps) {
      const rows = await client.getAll(`/${c.id}/adsets`, { fields: 'id,name,status,effective_status,daily_budget,end_time' }, 10);
      for (const a of rows) out.push({ id: String(a.id), campaign_id: String(c.id), status: a.status ?? null, daily_budget: Number(a.daily_budget) || 0, end_time: a.end_time ?? null });
    }
    return out;
  }

  /**
   * Gợi ý track theo nội dung bài (chỉ gợi ý): dò tên sản phẩm của các dòng track có ngân sách riêng (suggest_tracks) trong tháng của now.
   * Trả { matches: [{ track, key, words, rows: [{ campaignName, tab, row }] }] }; chỉ có ý nghĩa khi đúng 1 key khớp.
   */
  async function suggest(text, { now = Date.now(), year, month } = {}) {
    const st = config.suggestTracks;
    if (!st || !text) return { matches: [] };
    const [ty, tm] = vnDate(now).split('-').map(Number);
    const y = year ?? ty;
    const m = month ?? tm;
    const tab = config.tab.replace('{MM}', String(m).padStart(2, '0')).replace('{YYYY}', String(y));
    const values = await rows(tab);
    if (!values) return { matches: [], tab };
    const header = (values[config.headerRow - 1] ?? []).map(norm);
    const col = (name) => header.indexOf(name);
    if (col(st.column) < 0) return { matches: [], tab };
    const hay = ` ${fold(text)} `;
    const byKey = new Map();
    values.slice(config.headerRow).forEach((r, i) => {
      if (config.filters.some((f) => norm(r[col(f.column)]) !== f.value)) return;
      const track = norm(r[col(st.column)]);
      const cols = st.values[track];
      if (!cols) return;
      const ym = yearMonth(r[col(config.monthColumn)]);
      if (!ym || ym.y !== y || ym.m !== m) return;
      const names = [...new Set(cols.map((c) => norm(r[col(c)])).filter((v) => v.length >= 3))];
      const words = names.filter((w) => new RegExp(`[^a-z0-9]${escapeRe(fold(w))}[^a-z0-9]`).test(hay));
      if (!words.length) return;
      const parts = Array(config.segments).fill('');
      for (const x of config.match) parts[x.index] = norm(r[col(x.column)]);
      parts[config.yearIndex] = String(y);
      parts[config.monthIndex] = config.months[m - 1];
      const key = [track, ...cols.map((c) => norm(r[col(c)]))].join('|');
      if (!byKey.has(key)) byKey.set(key, { track, key, words, rows: [] });
      byKey.get(key).rows.push({ campaignName: parts.join('|'), tab, row: config.headerRow + i + 1 });
    });
    return { matches: [...byKey.values()], tab };
  }

  async function lookup(campaignName, { campaignIds = [], now = Date.now() } = {}) {
    const base = { campaign: campaignName, found: false };
    const parts = String(campaignName ?? '').split('|');
    const month = config.months.indexOf(parts[config.monthIndex]) + 1;
    const year = Number(parts[config.yearIndex]);
    if (parts.length !== config.segments || !month || !Number.isInteger(year)) return { ...base, reason: 'bad_name', detail: 'Tên campaign không đủ thành phần hoặc sai năm / tháng.' };
    const tab = config.tab.replace('{MM}', String(month).padStart(2, '0')).replace('{YYYY}', String(year));
    let values;
    try {
      values = await rows(tab);
    } catch (e) {
      return { ...base, reason: 'unavailable', detail: e.message };
    }
    if (values === null) return { ...base, tab, reason: 'no_tab', detail: `Không có tab ${tab}.` };
    const header = (values[config.headerRow - 1] ?? []).map(norm);
    const col = (name) => header.indexOf(name);
    const needed = [...config.match.map((x) => x.column), config.monthColumn, ...config.filters.map((f) => f.column), ...Object.values(config.budgetColumns)];
    const missing = [...new Set(needed.filter((c) => col(c) < 0))];
    if (missing.length) return { ...base, tab, reason: 'missing_columns', detail: `Tab ${tab} thiếu cột: ${missing.join(', ')}.` };

    const hits = [];
    values.slice(config.headerRow).forEach((r, i) => {
      if (config.filters.some((f) => norm(r[col(f.column)]) !== f.value)) return;
      if (config.match.some((x) => norm(r[col(x.column)]) !== parts[x.index])) return;
      const ym = yearMonth(r[col(config.monthColumn)]);
      if (!ym || ym.y !== year || ym.m !== month) return;
      hits.push({ r, row: config.headerRow + i + 1 });
    });
    if (!hits.length) return { ...base, tab, reason: 'no_row', detail: `Không có dòng khớp trong tab ${tab}.` };
    if (hits.length > 1) return { ...base, tab, reason: 'ambiguous', detail: `Có ${hits.length} dòng khớp trong tab ${tab} (dòng ${hits.map((h) => h.row).join(', ')}).` };

    const { r, row } = hits[0];
    const bc = config.budgetColumns;
    const initial = amount(r[col(bc.initial)]);
    const adjusted = amount(r[col(bc.adjusted)]);
    const additional = amount(r[col(bc.additional)]);
    if ([initial, adjusted, additional].some(Number.isNaN)) return { ...base, tab, reason: 'unavailable', detail: `Dòng ${row} của tab ${tab} có ô ngân sách không phải số.` };
    const total = initial + adjusted + additional;
    // Các campaign cùng dòng: tìm trên tài khoản theo tên, cộng thêm ID plan biết sẵn. Lỗi thì chỉ dùng ID plan biết.
    const camps = new Map(campaignIds.map((id) => [String(id), { id: String(id), name: null, status: null }]));
    try {
      for (const c of await rowCampaigns(parts, year, month)) {
        camps.set(String(c.id), { id: String(c.id), name: c.name, status: c.status ?? null, spend_cap: Number(c.spend_cap) || 0, created_time: c.created_time ?? null });
      }
    } catch {
      /* vẫn tính với các ID đã biết */
    }
    const list = [...camps.values()];
    let spent = null;
    try {
      const by = await spentOf(list.map((c) => c.id), year, month, now);
      for (const c of list) c.spent = by[c.id] ?? 0;
      spent = list.reduce((a, c) => a + c.spent, 0);
    } catch {
      spent = null; // không đọc được số đã chi thì vẫn hiện ngân sách
    }
    let adsets = null;
    try {
      adsets = typeof client.getAll === 'function' ? await adsetsOf(list) : null;
    } catch {
      adsets = null;
    }
    return { campaign: campaignName, found: true, tab, row, initial, adjusted, additional, total, spent, remaining: spent === null ? null : total - spent, lowPct: config.lowRemainingPct, campaigns: list, adsets, daysLeft: daysLeftIn(year, month, now) };
  }
  lookup.suggest = suggest;
  return lookup;
}

/**
 * Gắn ngân sách vào plan (plan.budgets) cho mọi campaign plan đụng tới, nếu plan chưa có.
 * Tên campaign lấy từ thao tác tạo campaign, ảnh chụp ad set (campaign_name) hoặc campaign đang sửa.
 */
export async function attachBudgets(plan, lookup, { now = Date.now() } = {}) {
  if (plan.budgets) {
    projectBudgets(plan, now);
    return plan;
  }
  const byName = new Map();
  const add = (name, id) => {
    if (!name) return;
    if (!byName.has(name)) byName.set(name, new Set());
    if (id) byName.get(name).add(String(id));
  };
  for (const op of plan.ops) {
    if (op.ref && /\/campaigns$/.test(op.path)) add(op.params?.name);
    const t = op.target;
    if (t?.type === 'campaign') add(t.name, t.id);
    else if (t?.campaign_name) add(t.campaign_name, t.campaign_id);
    if (op.display?.parent_campaign?.name) add(op.display.parent_campaign.name, op.display.parent_campaign.id);
  }
  if (plan.parent_campaign?.name) add(plan.parent_campaign.name, plan.parent_campaign.id);
  if (!byName.size) return plan;
  const out = [];
  for (const [name, ids] of byName) {
    out.push(lookup ? await lookup(name, { campaignIds: [...ids], now }) : { campaign: name, found: false, reason: 'unavailable', detail: 'Chưa cấu hình file ngân sách.' });
  }
  plan.budgets = out;
  projectBudgets(plan, now);
  return plan;
}

/** Thao tác của plan có đụng tới dòng ngân sách b không (theo ID hoặc tên campaign). */
function touches(op, b, ids) {
  const t = op.target ?? {};
  if (t.type === 'campaign') return ids.has(String(t.id)) || t.name === b.campaign;
  return ids.has(String(t.campaign_id)) || t.campaign_name === b.campaign;
}

/**
 * Dự kiến chi đến cuối tháng (C14): đã chi + tổng ngân sách ngày các ad set đang bật × số ngày còn lại (tính cả hôm nay).
 * "Đang bật" = ad set và campaign đều ACTIVE, chưa qua end_time. Tính cả thay đổi trong plan (đổi ngân sách ngày, bật / tắt).
 * Ad set tạo mới trong plan tính riêng (projectedIfOn): tạo PAUSED thì là "nếu bật", tạo ACTIVE thì chạy khi campaign đang bật.
 * Gắn b.projection = { daysLeft, activeBefore, activeAfter, newDaily, projected, projectedIfOn }. Hàm thuần trên plan.
 */
export function projectBudgets(plan, now = Date.now()) {
  for (const b of plan.budgets ?? []) {
    if (!b.found || !Array.isArray(b.adsets) || b.spent === null || b.spent === undefined) continue;
    const ids = new Set((b.campaigns ?? []).map((c) => String(c.id)));
    const campStatus = new Map((b.campaigns ?? []).map((c) => [String(c.id), c.status]));
    const adsets = new Map(b.adsets.map((a) => [a.id, { ...a }]));
    const isOn = (a, cs) => a.status === 'ACTIVE' && cs.get(a.campaign_id) === 'ACTIVE' && !(a.end_time && Date.parse(a.end_time) <= now);
    const sum = (cs) => [...adsets.values()].filter((a) => isOn(a, cs)).reduce((x, a) => x + a.daily_budget, 0);
    const activeBefore = sum(campStatus);
    const after = new Map(campStatus);
    const campRefs = new Set();
    let newDaily = 0;
    let newLifetime = 0; // ad set live mới (C27): ngân sách trọn đời, tính cả khoản nếu bật
    for (const op of plan.ops) {
      const t = op.target;
      if (op.ref && /\/campaigns$/.test(op.path ?? '') && op.params?.name === b.campaign) campRefs.add(`$ref:${op.ref}`);
      if (op.ref && /\/adsets$/.test(op.path ?? '')) {
        const cid = String(op.params?.campaign_id ?? '');
        if (campRefs.has(cid) || ids.has(cid)) {
          newDaily += Number(op.params?.daily_budget) || 0;
          newLifetime += Number(op.params?.lifetime_budget) || 0;
        }
        continue;
      }
      if (!t || !touches(op, b, ids)) continue;
      if (t.type === 'campaign' && op.params?.status) after.set(String(t.id), op.params.status);
      if (t.type === 'adset') {
        const a = adsets.get(String(t.id)) ?? { id: String(t.id), campaign_id: String(t.campaign_id ?? ''), status: t.status ?? null, daily_budget: Number(t.daily_budget) || 0, end_time: t.end_time ?? null };
        if (op.params?.status) a.status = op.params.status;
        if (op.params?.daily_budget !== undefined) a.daily_budget = Number(op.params.daily_budget) || 0;
        if (op.params?.end_time !== undefined) a.end_time = op.params.end_time;
        adsets.set(a.id, a);
      }
    }
    const activeAfter = sum(after);
    const projected = b.spent + activeAfter * b.daysLeft;
    b.projection = { daysLeft: b.daysLeft, activeBefore, activeAfter, newDaily, newLifetime, projected, projectedIfOn: newDaily || newLifetime ? projected + newDaily * b.daysLeft + newLifetime : null };
  }
  return plan;
}

/** Trạng thái nặng nhất: ok | missing | unavailable | duplicate | used_up | over | projected_over | low. */
export function budgetState(b) {
  if (!b.found) return b.reason === 'unavailable' ? 'unavailable' : b.reason === 'ambiguous' ? 'duplicate' : 'missing';
  return budgetIssues(b)[0]?.code ?? 'ok';
}

/**
 * Các cảnh báo của một dòng ngân sách đã tìm thấy, nặng nhất trước. level: bad (không đủ điều kiện) | warn.
 * Đã chi vượt tổng thì không cảnh báo gần hết nữa.
 */
export function budgetIssues(b) {
  if (!b.found) return [];
  const out = [];
  const known = b.spent !== null && b.spent !== undefined;
  if (b.total <= 0) out.push({ code: 'used_up', level: 'bad' });
  else if (known && b.spent > b.total) out.push({ code: 'over', level: 'bad' });
  else {
    const p = b.projection;
    if (p && Math.max(p.projected, p.projectedIfOn ?? 0) > b.total) out.push({ code: 'projected_over', level: 'warn', projected: Math.max(p.projected, p.projectedIfOn ?? 0), ifOn: p.projected <= b.total });
    if (known && b.remaining <= b.total * ((b.lowPct ?? 10) / 100)) out.push({ code: 'low', level: 'warn', pct: Math.round((b.remaining / b.total) * 100) });
  }
  return out;
}

/**
 * Chia Campaign spending limit cho các campaign cùng một dòng ngân sách (campaign.md C19, C21, C22; người dùng chốt 2026-12-25).
 * Không bao giờ chặn: không đặt được thì để trống và cảnh báo.
 *   - Camp đang tắt (status khác ACTIVE): tính theo số đã chi trong tháng, không theo spend_cap.
 *   - Camp đang bật (và camp plan định chạy: targetId, camp mới): tính theo spend_cap.
 *   - Camp đang bật chưa có spend_cap (thường là camp tạo tay): bắt buộc đặt bằng phần còn lại nếu ≥ mức tối thiểu, không thì để trống.
 *   - Sửa spend_cap của camp có sẵn: Meta chỉ cho khi mức mới ≥ số đã chi + mức tối thiểu; không đủ thì giữ nguyên và cảnh báo.
 *   Số đã chi = số đã chi trong tháng của camp (người dùng chốt 2026-12-25; camp Category chỉ chạy một tháng).
 *   - Camp mới nhất (camp tạo trong plan, hoặc camp bật tạo gần nhất) nhận phần còn lại: Total − phần của các camp khác.
 *     Total trong sheet đổi giữa tháng thì phần chênh vào camp này (C21).
 * b: kết quả lookup (found, total, campaigns[{ id, name, status, spend_cap, created_time, spent }]).
 * opts: { targetId?: camp plan thêm ad set vào (coi như đang chạy), newCampaign?: { ref, name } camp tạo trong plan, minCap? }
 * Trả { caps: [{ id | ref, name, old, new }], rows, warnings, notes }. Hàm thuần.
 */
export function allocateSpendCaps(b, { targetId = null, newCampaign = null, minCap = null } = {}) {
  const out = { caps: [], rows: [], warnings: [], notes: [] };
  if (!b?.found) {
    out.notes.push('Không có dòng ngân sách: không đặt spend_cap{rule:budget_row}.');
    return out;
  }
  if (b.spent === null || b.spent === undefined) {
    out.warnings.push('Chưa đọc được số đã chi trên Meta: chưa chia được spend_cap, không đặt.');
    return out;
  }
  const min = Number.isSafeInteger(minCap) ? minCap : 0;
  const camps = (b.campaigns ?? []).map((c) => ({ ...c, on: c.status === 'ACTIVE' || String(c.id) === String(targetId ?? ''), cap: Number(c.spend_cap) || 0, spent: Number(c.spent) || 0 }));
  const byAge = (a, z) => String(a.created_time ?? '').localeCompare(String(z.created_time ?? '')) || String(a.id).localeCompare(String(z.id));
  const running = camps.filter((c) => c.on).sort(byAge);
  // Camp nhận phần còn lại: camp mới trong plan, không có thì camp đang chạy tạo gần nhất.
  const newest = newCampaign ? { ref: newCampaign.ref, name: newCampaign.name, cap: 0, spent: 0, isNew: true } : running.at(-1) ?? null;
  let used = 0;
  for (const c of camps.filter((x) => !x.on)) {
    used += c.spent;
    out.rows.push({ id: c.id, name: c.name, on: false, counted: c.spent, basis: 'spent' });
  }
  const fmt = formatVnd;
  // Muốn spend_cap đổi theo sheet thì ngân sách tổng phải đủ lớn: nêu số tối thiểu cần thêm (C22). Meta vẫn từ chối thì plan dừng, không thử lại.
  const needMore = (extra) => (extra > 0 ? ` Muốn sửa cả spend_cap thì ngân sách tổng phải tăng thêm ít nhất ${fmt(extra)} (lên ${fmt(b.total + extra)}).` : '');
  for (const c of running) {
    if (c === newest) continue;
    if (c.cap > 0) {
      used += c.cap;
      out.rows.push({ id: c.id, name: c.name, on: true, counted: c.cap, basis: 'cap' });
      continue;
    }
    const left = b.total - used;
    if (left > 0 && left >= min && left >= c.spent + min) {
      out.caps.push({ id: c.id, name: c.name, old: 0, new: left });
      used += left;
      out.rows.push({ id: c.id, name: c.name, on: true, counted: left, basis: 'cap' });
    } else {
      used += c.spent;
      out.rows.push({ id: c.id, name: c.name, on: true, counted: c.spent, basis: 'spent' });
      out.warnings.push(left >= min
        ? `Campaign ${c.id} đang bật, chưa có spend_cap; phần còn lại ${fmt(left)} chưa cao hơn số đã chi ${fmt(c.spent)} ít nhất ${fmt(min)} (Meta không cho) nên để trống.${needMore(used + min - b.total)}`
        : `Campaign ${c.id} đang bật, chưa có spend_cap; phần còn lại ${fmt(left)} dưới mức tối thiểu ${fmt(min)} nên để trống.`);
    }
  }
  if (newest) {
    const left = b.total - used;
    const label = newest.isNew ? 'campaign mới' : `campaign ${newest.id}`;
    let final = newest.isNew ? 0 : newest.cap; // spend_cap sau plan
    if (left < min || left <= 0) {
      out.warnings.push(`Phần còn lại cho ${label}: ${fmt(left)}, dưới mức tối thiểu ${fmt(min)} nên không đặt spend_cap${final ? ` (giữ ${fmt(final)})` : ''}. Có thể hạ spend_cap của camp khác cùng dòng.`);
    } else if (!newest.isNew && left !== final && left < newest.spent + min) {
      // Meta chỉ cho sửa spend_cap khi mức mới cao hơn số đã chi ít nhất mức tối thiểu (2.000.000 ₫).
      out.warnings.push(`Phần còn lại cho ${label} là ${fmt(left)}, chưa cao hơn số đã chi ${fmt(newest.spent)} ít nhất ${fmt(min)} (Meta không cho sửa): giữ spend_cap ${final ? fmt(final) : 'trống'}.${needMore(used + newest.spent + min - b.total)}`);
    } else {
      if (left !== final) out.caps.push(newest.isNew ? { ref: newest.ref, name: newest.name, old: 0, new: left } : { id: newest.id, name: newest.name, old: final, new: left });
      final = left;
    }
    used += final || (newest.isNew ? 0 : newest.spent);
    if (!newest.isNew) out.rows.push({ id: newest.id, name: newest.name, on: true, counted: final || newest.spent, basis: final ? 'cap' : 'spent' });
  }
  if (used > b.total) out.warnings.push(`Tổng spend_cap và số đã chi của các camp cùng dòng ${fmt(used)} vượt ngân sách tổng ${fmt(b.total)}: không chặn, kiểm tra lại.`);
  const listed = [...out.rows.map((r) => `${r.id} ${r.on ? 'bật' : 'tắt'} tính ${fmt(r.counted)} (${r.basis === 'cap' ? 'spend_cap' : 'đã chi'})`)];
  if (listed.length) out.notes.push(`Camp cùng dòng ngân sách: ${listed.join('; ')}.`);
  return out;
}

/**
 * Ngân sách của dòng sau khi áp các ô của plan ngân sách sheet (chưa ghi). Plan không đụng dòng này thì báo sai plan.
 * columns: { initial, adjusted, additional } → tên cột trong sheet.
 */
export function budgetAfterSheetOps(budget, ops, columns) {
  const kindOf = Object.fromEntries(Object.entries(columns).map(([k, c]) => [c, k]));
  const mine = (ops ?? []).filter((o) => o.method === 'SHEET' && o.params?.tab === budget.tab && o.params?.row === budget.row && kindOf[o.params.column]);
  if (!mine.length) throw new Error(`Thay đổi ngân sách không đụng dòng ngân sách của campaign này (tab ${budget.tab}, dòng ${budget.row}): kiểm tra lại số dòng trong budget_change (đúng tab của tháng camp chạy).`);
  const cells = { initial: budget.initial, adjusted: budget.adjusted, additional: budget.additional };
  for (const o of mine) cells[kindOf[o.params.column]] = Number(o.params.new) || 0;
  const total = cells.initial + cells.adjusted + cells.additional;
  return { ...cells, total, remaining: budget.spent === null || budget.spent === undefined ? null : total - budget.spent };
}

/**
 * Tra bảng phân loại sản phẩm (tab taxonomy của file ngân sách, người dùng quản lý; repo chỉ giữ phần giải thích).
 * query: chữ cần tìm (không phân biệt hoa thường, dấu) trong mọi cột hiển thị. Không có query: số nhóm theo cột đầu tiên.
 */
export async function readTaxonomy(read, conf, { query = '' } = {}) {
  const t = conf?.taxonomy;
  if (!t) throw new Error('Chưa cấu hình bảng phân loại (mục taxonomy của budget-sheet.json).');
  const values = await read(t.tab);
  if (values === null) return `Không có tab ${t.tab} trong file ngân sách.`;
  const header = (values[0] ?? []).map(norm);
  const idx = t.showColumns.map((c) => header.indexOf(c));
  const missing = t.showColumns.filter((_, i) => idx[i] < 0);
  if (missing.length) return `Tab ${t.tab} thiếu cột: ${missing.join(', ')}.`;
  const rows = values.slice(1).map((r) => idx.map((i) => norm(r[i]))).filter((r) => r.some(Boolean));
  const q = fold(query).trim();
  if (!q) {
    const by = new Map();
    for (const r of rows) by.set(r[0], (by.get(r[0]) ?? 0) + 1);
    return [`Bảng phân loại (tab ${t.tab}): ${rows.length} nhóm.`, ...[...by].map(([k, n]) => `- ${k || '(trống)'}: ${n}`), 'Truyền query (tên sản phẩm, mã, pillar…) để xem chi tiết.'].join('\n');
  }
  const hit = rows.filter((r) => r.some((v) => fold(v).includes(q)));
  if (!hit.length) return `Không có nhóm nào khớp "${query}" trong tab ${t.tab}.`;
  const cols = t.showColumns.map((c, i) => ({ key: String(i), label: c }));
  const shown = hit.slice(0, t.maxRows).map((r) => Object.fromEntries(r.map((v, i) => [String(i), v])));
  return [`${hit.length} nhóm khớp "${query}" (tab ${t.tab})${hit.length > t.maxRows ? `, hiện ${t.maxRows} nhóm đầu: thu hẹp query` : ''}:`, '', mdTable(shown, cols)].join('\n');
}
