// Đọc file ngân sách (Google Sheet) để biết ngân sách tổng của campaign: chỉ đọc, không ghi gì.
// Code không biết gì về business: tên tab, cột khớp, cột ngân sách, bộ lọc đều do rules/{COMPANY}/{DEPARTMENT}/budget-sheet.json khai báo.
// ID của sheet đọc từ Secret Manager (cfg.budgetSheetId), không log.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { GoogleAuth } from 'google-auth-library';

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
  return Object.freeze({
    tab,
    headerRow,
    segments: cn.segments,
    yearIndex: cn.year,
    monthIndex: cn.month,
    months: Object.freeze([...cn.months]),
    match: Object.freeze(match),
    monthColumn: str(json.month_column, 'month_column'),
    filters: Object.freeze(filters),
    budgetColumns: Object.freeze({ initial: str(bc.initial, 'budget_columns.initial'), adjusted: str(bc.adjusted, 'budget_columns.adjusted'), additional: str(bc.additional, 'budget_columns.additional') }),
  });
}

/** rules/{…}/budget-sheet.json; không có file => null (tính năng tắt). */
export function loadBudgetSheet(rulesDir) {
  const file = join(rulesDir, 'budget-sheet.json');
  if (!existsSync(file)) return null;
  return parseBudgetSheet(JSON.parse(readFileSync(file, 'utf8')));
}

/** Đọc một tab bằng Sheets API với service account của Cloud Run (ADC). Tab không có => null. */
export function createSheetsFetcher(sheetId) {
  const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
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

const norm = (v) => String(v ?? '').trim();

/** "2026-12", "2026-12-01", "12/2026", "01/12/2026" → { y, m }. */
function yearMonth(v) {
  const s = norm(v);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/);
  if (m) return { y: Number(m[1]), m: Number(m[2]) };
  m = s.match(/^(?:\d{1,2}[-/.])?(\d{1,2})[-/.](\d{4})$/);
  if (m) return { y: Number(m[2]), m: Number(m[1]) };
  return null;
}

function amount(v) {
  if (v === undefined || v === null || v === '') return 0;
  if (typeof v === 'number') return Math.round(v);
  const s = String(v).replace(/[.,\s₫đ]/g, '');
  if (!/^-?\d+$/.test(s)) return NaN;
  return Number(s);
}

/** Ngày VN dạng YYYY-MM-DD. */
function vnDate(ms) {
  return new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * lookup(campaignName, { campaignIds, now }) → kết quả để hiện trên plan:
 *   tìm được: { campaign, found: true, tab, row, initial, adjusted, additional, total, spent, remaining }
 *   không:    { campaign, found: false, reason: no_tab | no_row | ambiguous | bad_name | missing_columns | unavailable, detail }
 * spent = số đã chi trong tháng của các campaign truyền vào (Meta insights), không có campaign thì 0.
 */
export function createBudgetLookup({ config, fetchTab, client, cacheMs = 60_000 }) {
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
    let sum = 0;
    for (const id of ids) {
      const r = await client.get(`/${id}/insights`, { fields: 'spend', time_range: JSON.stringify({ since, until }) });
      for (const d of r?.data ?? []) sum += Math.round(Number(d.spend) || 0);
    }
    return sum;
  }

  return async function lookup(campaignName, { campaignIds = [], now = Date.now() } = {}) {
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
    let spent = null;
    try {
      spent = await spentOf(campaignIds.map(String), year, month, now);
    } catch {
      spent = null; // không đọc được số đã chi thì vẫn hiện ngân sách
    }
    return { campaign: campaignName, found: true, tab, row, initial, adjusted, additional, total, spent, remaining: spent === null ? null : total - spent };
  };
}

/**
 * Gắn ngân sách vào plan (plan.budgets) cho mọi campaign plan đụng tới, nếu plan chưa có.
 * Tên campaign lấy từ thao tác tạo campaign, ảnh chụp ad set (campaign_name) hoặc campaign đang sửa.
 */
export async function attachBudgets(plan, lookup, { now = Date.now() } = {}) {
  if (plan.budgets) return plan;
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
  return plan;
}
