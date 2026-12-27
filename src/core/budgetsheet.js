// Quản lý ngân sách trong sheet (rule business, KidsPlaza: campaign.md C29): báo cáo, gợi ý phân bổ / điều chuyển, lập plan ghi sheet.
// Code generic: tên tab, cột, nhóm ngân sách, nền tảng, ngưỡng đều từ budget-sheet.json (mục manage).
// Chỉ ĐỌC ở đây; ghi sheet chỉ xảy ra trong applyPlan sau khi người duyệt, qua guard src/guard/sheet.js.
// Service chỉ đọc / ghi dòng của nền tảng của mình (filters) thuộc budget_groups; dòng khác không bao giờ hiện ra hay bị ghi.

import { GuardError, formatVnd, sheetOpsProblems, tabOf, vnYm, addMonths, writableTabs } from '../guard/index.js';
import { norm, amount, yearMonth, vnDate, daysLeftIn } from '../budget.js';
import { mdTable } from '../format.js';
import { newPlan, finalizePlan } from './plans.js';

const KINDS = ['initial', 'adjusted', 'additional'];
const pad = (n) => String(n).padStart(2, '0');
export const ymText = ({ y, m }) => `${y}-${pad(m)}`;
const ymVi = ({ y, m }) => `${pad(m)}/${y}`;

/** "2026-12" → { y, m }; trống => tháng hiện tại (giờ VN). */
export function parseMonthArg(v, now = Date.now()) {
  if (v === undefined || v === null || v === '') return vnYm(now);
  const m = String(v).trim().match(/^(\d{4})-(\d{1,2})$/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new Error('month phải có dạng YYYY-MM, ví dụ 2026-12.');
  return { y: Number(m[1]), m: Number(m[2]) };
}

/** Chỉ số cột (0-based) → chữ cột A1. */
export function colLetter(i) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const floorTo = (v, step) => Math.floor(v / step) * step;
const ceilTo = (v, step) => Math.ceil(v / step) * step;

function manageOf(cfg) {
  const conf = cfg.budgetSheet;
  if (!conf?.manage) throw new Error('Chưa cấu hình quản lý ngân sách (mục manage của budget-sheet.json).');
  return conf;
}

// ---------- đọc sheet ----------

/**
 * Đọc tab tháng. rows: Map<số dòng, { row, key, managed, cells, match, label, ambiguous }>; list: các dòng được quản lý (nền tảng + nhóm + đúng tháng).
 * key = giá trị các cột nhận diện dòng (để lúc ghi biết dòng không bị chèn / xoá). Dòng không được quản lý chỉ giữ key và managed = false.
 */
export async function readMonthState(read, conf, ym) {
  const tab = tabOf(conf, ym.y, ym.m);
  const values = await read(tab);
  if (values === null) return { tab, missing: true, rows: new Map(), list: [] };
  const header = (values[conf.headerRow - 1] ?? []).map(norm);
  const col = (name) => header.indexOf(name);
  const mg = conf.manage;
  const bc = conf.budgetColumns;
  const keyCols = [...new Set([...conf.match.map((x) => x.column), conf.monthColumn, ...conf.filters.map((f) => f.column), mg.groupColumn])];
  const missingColumns = [...new Set([...keyCols, bc.initial, bc.adjusted, bc.additional])].filter((c) => col(c) < 0);
  if (missingColumns.length) return { tab, missing: false, missingColumns, rows: new Map(), list: [] };
  const rows = new Map();
  values.slice(conf.headerRow).forEach((r, i) => {
    const row = conf.headerRow + i + 1;
    const key = Object.fromEntries(keyCols.map((c) => [c, norm(r[col(c)])]));
    if (Object.values(key).every((v) => !v)) return; // dòng trống
    const mine = conf.filters.every((f) => norm(r[col(f.column)]) === f.value);
    const ymRow = yearMonth(r[col(conf.monthColumn)]);
    const managed = mine && mg.budgetGroups.includes(norm(r[col(mg.groupColumn)])) && !!ymRow && ymRow.y === ym.y && ymRow.m === ym.m;
    const cells = Object.fromEntries(KINDS.map((k) => [k, amount(r[col(bc[k])])]));
    if (!managed) {
      rows.set(row, { row, key, managed: false, cells });
      return;
    }
    const label = mg.labelColumns.map((c) => (col(c) >= 0 ? norm(r[col(c)]) : '')).filter(Boolean).join(' · ');
    rows.set(row, { row, key, managed: true, cells, match: conf.match.map((x) => norm(r[col(x.column)])).join('|'), label });
  });
  const list = [...rows.values()].filter((r) => r.managed);
  const count = new Map();
  for (const r of list) count.set(r.match, (count.get(r.match) ?? 0) + 1);
  for (const r of list) r.ambiguous = count.get(r.match) > 1;
  const colIndex = Object.fromEntries(KINDS.map((k) => [bc[k], col(bc[k])]));
  return { tab, missing: false, rows, list, colIndex };
}

/** Tổng trần của tháng cho các nhóm được quản lý và nền tảng của service. null = chưa khai báo. */
export async function readCaps(read, conf, ym) {
  const mg = conf.manage;
  const values = await read(mg.capTab);
  if (values === null) return { tabMissing: true, initial: null, additional: null };
  const header = (values[0] ?? []).map(norm);
  const c = Object.fromEntries(Object.entries(mg.capColumns).map(([k, name]) => [k, header.indexOf(name)]));
  const missing = Object.entries(c).filter(([, i]) => i < 0).map(([k]) => mg.capColumns[k]);
  if (missing.length) return { tabMissing: false, missingColumns: missing, initial: null, additional: null };
  const sum = { initial: null, additional: null };
  const bad = [];
  values.slice(1).forEach((r, i) => {
    const ymRow = yearMonth(r[c.month]);
    if (!ymRow || ymRow.y !== ym.y || ymRow.m !== ym.m) return;
    if (!mg.budgetGroups.includes(norm(r[c.budget_group])) || norm(r[c.platform]) !== mg.platform) return;
    const type = Object.keys(mg.capTypes).find((k) => mg.capTypes[k] === norm(r[c.cap_type]));
    if (!type) return;
    const v = amount(r[c.amount]);
    if (!Number.isSafeInteger(v)) {
      bad.push(i + 2);
      return;
    }
    sum[type] = (sum[type] ?? 0) + v;
  });
  return { tabMissing: false, ...sum, badRows: bad };
}

/** Cảnh báo mềm (người dùng chốt 2026-12-27): thiếu tab tháng, thiếu trần. Chỉ nhắc, không chặn gì. */
export function softWarnings(conf, state, caps, ym, { needAdditional = false } = {}) {
  const mg = conf.manage;
  const who = `${mg.budgetGroups.join(', ')} · ${mg.platform}`;
  const out = [];
  if (state.missing) out.push(`Chưa có tab ${state.tab} cho tháng ${ymVi(ym)}: tạo tab ngân sách tháng (giữ cấu trúc cột như tháng trước) trước khi phân bổ.`);
  if (state.missingColumns?.length) out.push(`Tab ${state.tab} thiếu cột: ${state.missingColumns.join(', ')}.`);
  if (caps.tabMissing) out.push(`Chưa có tab ${mg.capTab}: tạo tab trần ngân sách và khai báo trần ${who} tháng ${ymVi(ym)} trước khi phân bổ.`);
  else if (caps.missingColumns?.length) out.push(`Tab ${mg.capTab} thiếu cột: ${caps.missingColumns.join(', ')}.`);
  else {
    if (caps.initial === null) out.push(`Chưa khai báo trần ${mg.capTypes.initial} của ${who} tháng ${ymVi(ym)} trong tab ${mg.capTab}: khai báo trước khi phân bổ (chỉ nhắc, không chặn).`);
    if (needAdditional && caps.additional === null) out.push(`Chưa có dòng ${mg.capTypes.additional} của ${who} tháng ${ymVi(ym)} trong tab ${mg.capTab}: ghi khoản xin thêm vào đó trước (chỉ nhắc, không chặn).`);
    if (caps.badRows?.length) out.push(`Tab ${mg.capTab} có ô trần không phải số ở dòng ${caps.badRows.join(', ')}: không tính.`);
  }
  return out;
}

// ---------- đọc Meta ----------

/** Thành phần khớp của tên campaign (theo match_columns) nếu tên đúng cấu trúc và đúng tháng; không thì null. */
function matchOfName(conf, name, ym) {
  const p = String(name ?? '').split('|');
  if (p.length !== conf.segments || Number(p[conf.yearIndex]) !== ym.y || conf.months.indexOf(p[conf.monthIndex]) + 1 !== ym.m) return null;
  return conf.match.map((x) => p[x.index]).join('|');
}

function monthBounds({ y, m }) {
  return { first: `${y}-${pad(m)}-01`, last: `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}` };
}

const dayShift = (iso, k) => new Date(Date.parse(`${iso}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);

/** Số chi theo dòng (khóa match) của các campaign trong tháng, trong khoảng [since, until]. */
async function spendByMatch(client, actId, conf, ym, since, until) {
  const out = new Map();
  if (until < since) return out;
  const rows = await client.getAll(`/${actId}/insights`, { level: 'campaign', fields: 'campaign_id,campaign_name,spend', time_range: JSON.stringify({ since, until }) }, 20);
  for (const d of rows) {
    const k = matchOfName(conf, d.campaign_name, ym);
    if (k) out.set(k, (out.get(k) ?? 0) + Math.round(Number(d.spend) || 0));
  }
  return out;
}

/**
 * Số liệu Meta của tháng theo dòng: đã chi trong tháng, tốc độ chi pace_days ngày gần nhất (ngày đã trọn, trong tháng),
 * số ad set đang chạy (mỗi ad set đúng 1 bài) và tổng ngân sách ngày của chúng.
 */
export async function readMetaFacts(client, actId, conf, ym, now) {
  const { first, last } = monthBounds(ym);
  const today = vnDate(now);
  const daysLeft = daysLeftIn(ym.y, ym.m, now);
  if (today < first) return { started: false, daysLeft, spent: new Map(), pace: new Map(), running: new Map(), daily: new Map(), paceDays: 0 };
  const until = today < last ? today : last;
  const spent = await spendByMatch(client, actId, conf, ym, first, until);
  const yesterday = dayShift(today, -1);
  const paceUntil = yesterday < last ? yesterday : last;
  const paceSince = [first, dayShift(today, -conf.manage.paceDays)].sort().at(-1);
  const paceDays = paceUntil >= paceSince ? Math.round((Date.parse(paceUntil) - Date.parse(paceSince)) / 86_400_000) + 1 : 0;
  const pace = new Map();
  if (paceDays > 0) for (const [k, v] of await spendByMatch(client, actId, conf, ym, paceSince, paceUntil)) pace.set(k, Math.round(v / paceDays));
  const running = new Map();
  const daily = new Map();
  if (today <= last) {
    const camps = await client.getAll(`/${actId}/campaigns`, { fields: 'id,name' }, 10);
    const byCamp = new Map();
    for (const c of camps) {
      const k = matchOfName(conf, c.name, ym);
      if (k) byCamp.set(String(c.id), k);
    }
    const adsets = await client.getAll(`/${actId}/adsets`, { fields: 'id,campaign_id,effective_status,daily_budget,end_time', effective_status: ['ACTIVE'] }, 20);
    for (const a of adsets) {
      const k = byCamp.get(String(a.campaign_id));
      if (!k || a.effective_status !== 'ACTIVE' || (a.end_time && Date.parse(a.end_time) <= now)) continue;
      running.set(k, (running.get(k) ?? 0) + 1);
      daily.set(k, (daily.get(k) ?? 0) + (Number(a.daily_budget) || 0));
    }
  }
  return { started: true, daysLeft, spent, pace, running, daily, paceDays };
}

// ---------- tổng quan ----------

const v0 = (x) => (Number.isSafeInteger(x) ? x : 0);

/**
 * Tổng quan ngân sách của tháng cho nhóm được quản lý: từng dòng (tổng, đã chi, tốc độ, bài đang chạy, dự kiến cuối tháng) và quỹ so với trần.
 * Dự kiến = đã chi + tốc độ × số ngày còn lại (tính cả hôm nay); tốc độ = trung bình của tốc độ chi gần đây và ngân sách ngày đang chạy,
 * dòng không còn bài chạy thì không chi thêm.
 */
export async function budgetOverview({ read, client, cfg, ym, now = Date.now(), withMeta = true }) {
  const conf = manageOf(cfg);
  const state = await readMonthState(read, conf, ym);
  const caps = await readCaps(read, conf, ym);
  const warnings = softWarnings(conf, state, caps, ym);
  let meta = null;
  if (withMeta && state.list.length && client && cfg.actId) {
    try {
      meta = await readMetaFacts(client, cfg.actId, conf, ym, now);
    } catch (e) {
      warnings.push(`Không đọc được số chi trên Meta: ${e.message}`);
    }
  }
  const rows = state.list.map((r) => {
    const total = v0(r.cells.initial) + v0(r.cells.adjusted) + v0(r.cells.additional);
    const out = { row: r.row, label: r.label, match: r.match, cells: r.cells, total, ambiguous: r.ambiguous, spent: null, pace: null, running: null, daily: null, projected: null };
    if (!meta || r.ambiguous) return out;
    out.spent = meta.started ? meta.spent.get(r.match) ?? 0 : 0;
    out.running = meta.running.get(r.match) ?? 0;
    out.daily = meta.daily.get(r.match) ?? 0;
    out.pace = meta.pace.has(r.match) ? meta.pace.get(r.match) : null;
    if (meta.started) {
      const rate = out.running ? (out.pace !== null && out.daily ? (out.pace + out.daily) / 2 : out.daily || out.pace || 0) : 0;
      out.projected = out.spent + Math.round(rate * meta.daysLeft);
    }
    return out;
  });
  const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
  const allocated = sum((r) => v0(r.cells.initial) + v0(r.cells.adjusted));
  const additional = sum((r) => v0(r.cells.additional));
  const known = rows.filter((r) => r.spent !== null);
  const pool = {
    initialCap: caps.initial,
    allocated,
    unallocated: caps.initial === null ? null : caps.initial - allocated,
    additionalCap: caps.additional,
    additional,
    total: sum((r) => r.total),
    spent: known.length ? known.reduce((a, r) => a + r.spent, 0) : null,
    projected: meta?.started && known.length ? known.reduce((a, r) => a + (r.projected ?? r.spent), 0) : null,
  };
  if (pool.unallocated !== null && pool.unallocated < 0) warnings.push(`Đã phân bổ ${formatVnd(allocated)}, vượt trần ${formatVnd(caps.initial)} ${formatVnd(-pool.unallocated)}.`);
  if (caps.additional !== null && additional > caps.additional) warnings.push(`Đã bổ sung ${formatVnd(additional)}, vượt trần ${conf.manage.capTypes.additional} ${formatVnd(caps.additional)}.`);
  const amb = rows.filter((r) => r.ambiguous).map((r) => r.row);
  if (amb.length) warnings.push(`Các dòng ${amb.join(', ')} trùng nhau (cùng các cột khớp tên campaign): không tính được số chi, không gợi ý cho các dòng này.`);
  return { ym, tab: state.tab, state, caps, rows, pool, warnings, meta, daysLeft: meta?.daysLeft ?? daysLeftIn(ym.y, ym.m, now) };
}

const who = (conf) => `${conf.manage.budgetGroups.join(', ')} · ${conf.manage.platform}`;

function poolLines(conf, ov) {
  const p = ov.pool;
  const bc = conf.budgetColumns;
  const lines = [
    `Trần ${conf.manage.capTypes.initial}: ${p.initialCap === null ? 'chưa khai báo' : formatVnd(p.initialCap)} · đã phân bổ (${bc.initial} + ${bc.adjusted}) ${formatVnd(p.allocated)}${p.unallocated === null ? '' : ` · chưa phân bổ ${formatVnd(p.unallocated)}`}`,
    `Trần ${conf.manage.capTypes.additional}: ${p.additionalCap === null ? 'chưa có' : formatVnd(p.additionalCap)} · đã bổ sung (${bc.additional}) ${formatVnd(p.additional)}`,
  ];
  return lines;
}

/** Báo cáo ngân sách (report_budget). Chỉ liệt kê dòng có ngân sách hoặc đã chi; filter lọc theo nhãn dòng. */
export function budgetReportMarkdown(cfg, ov, { filter = '' } = {}) {
  const conf = cfg.budgetSheet;
  const lines = [`**Ngân sách ${who(conf)} tháng ${ymVi(ov.ym)}** (tab ${ov.tab})`];
  lines.push(...ov.warnings.map((w) => `⚠️ ${w}`));
  if (ov.state.missing || ov.state.missingColumns?.length) return lines.join('\n');
  lines.push(...poolLines(conf, ov));
  const p = ov.pool;
  lines.push(`${ov.rows.length} dòng · tổng ${formatVnd(p.total)}${p.spent === null ? '' : ` · đã chi ${formatVnd(p.spent)} · còn ${formatVnd(p.total - p.spent)}`}${p.projected === null ? '' : ` · dự kiến cuối tháng ${formatVnd(p.projected)} (còn ${ov.daysLeft} ngày)`}`);
  const f = String(filter ?? '').trim().toLowerCase();
  const shown = ov.rows.filter((r) => (r.total || r.spent) && (!f || r.label.toLowerCase().includes(f)));
  if (shown.length) {
    lines.push(
      '',
      mdTable(
        shown.map((r) => ({
          row: r.row,
          label: r.label,
          total: formatVnd(r.total),
          spent: r.spent === null ? '—' : formatVnd(r.spent),
          left: r.spent === null ? '—' : formatVnd(r.total - r.spent),
          proj: r.projected === null ? '—' : `${formatVnd(r.projected)}${r.projected > r.total ? ' ⚠️' : ''}`,
          run: r.running ?? '—',
        })),
        [
          { key: 'row', label: 'Dòng', align: 'right' },
          { key: 'label', label: 'Nhóm' },
          { key: 'total', label: 'Tổng', align: 'right' },
          { key: 'spent', label: 'Đã chi', align: 'right' },
          { key: 'left', label: 'Còn', align: 'right' },
          { key: 'proj', label: 'Dự kiến', align: 'right' },
          { key: 'run', label: 'Bài chạy', align: 'right' },
        ]
      )
    );
  }
  return lines.join('\n');
}

// ---------- gợi ý phân bổ đầu tháng ----------

/**
 * Gợi ý initial_budget cho các dòng còn trống của tháng ym: tỷ trọng mỗi dòng = trung bình history_months tháng trước của
 * (1 − p) × tỷ trọng đã phân bổ trong sheet + p × tỷ trọng chi thực tế trên Meta (p = history_spend_pct). Dòng chưa có lịch sử nhận trung vị.
 * Số tiền = phần trần initial chưa phân bổ × tỷ trọng, làm tròn xuống round_to. Chưa có trần thì chỉ trả tỷ trọng.
 */
export async function suggestAllocation({ read, client, cfg, ym, now = Date.now() }) {
  const conf = manageOf(cfg);
  const m = conf.manage;
  const ov = await budgetOverview({ read, client, cfg, ym, now, withMeta: false });
  const out = { ov, items: [], pool: ov.pool.unallocated, warnings: [...ov.warnings] };
  const cands = ov.rows.filter((r) => v0(r.cells.initial) === 0 && !r.ambiguous && Number.isSafeInteger(r.cells.initial));
  if (!cands.length) return out;
  const p = m.historySpendPct / 100;
  const perMonth = [];
  for (let k = 1; k <= m.historyMonths; k++) {
    const hy = addMonths(ym, -k);
    let alloc = new Map();
    try {
      const st = await readMonthState(read, conf, hy);
      for (const r of st.list) {
        const t = v0(r.cells.initial) + v0(r.cells.adjusted) + v0(r.cells.additional);
        if (t > 0) alloc.set(r.match, (alloc.get(r.match) ?? 0) + t);
      }
    } catch {
      alloc = new Map();
    }
    let spend = new Map();
    if (client && cfg.actId) {
      const { first, last } = monthBounds(hy);
      try {
        spend = await spendByMatch(client, cfg.actId, conf, hy, first, last);
      } catch (e) {
        out.warnings.push(`Không đọc được số chi tháng ${ymVi(hy)} trên Meta: ${e.message}`);
      }
    }
    const share = (mp) => {
      const tot = [...mp.values()].reduce((a, x) => a + x, 0);
      return tot > 0 ? new Map([...mp].map(([key, x]) => [key, x / tot])) : null;
    };
    const a = share(alloc);
    const s = share(spend);
    if (!a && !s) continue;
    const wa = a && s ? 1 - p : a ? 1 : 0;
    const ws = a && s ? p : s ? 1 : 0;
    perMonth.push((key) => wa * (a?.get(key) ?? 0) + ws * (s?.get(key) ?? 0));
  }
  const raw = cands.map((r) => ({ r, w: perMonth.length ? perMonth.reduce((acc, f) => acc + f(r.match), 0) / perMonth.length : 0 }));
  const known = raw.filter((x) => x.w > 0).map((x) => x.w).sort((x, y) => x - y);
  const median = known.length ? known[Math.floor((known.length - 1) / 2)] : 1;
  for (const x of raw) {
    x.basis = x.w > 0 ? 'lịch sử' : known.length ? 'chưa có lịch sử, nhận trung vị' : 'chưa có lịch sử, chia đều';
    if (x.w <= 0) x.w = median;
  }
  const W = raw.reduce((acc, x) => acc + x.w, 0);
  if (!perMonth.length) out.warnings.push(`Không có số liệu ${m.historyMonths} tháng trước: chia đều.`);
  for (const x of raw) {
    const share = x.w / W;
    const amt = out.pool !== null && out.pool > 0 ? floorTo(out.pool * share, m.roundTo) : null;
    out.items.push({ row: x.r.row, label: x.r.label, share, amount: amt, basis: x.basis });
  }
  if (out.pool !== null && out.pool <= 0) out.warnings.push(`Trần initial không còn phần chưa phân bổ (${formatVnd(out.pool)}).`);
  return out;
}

export function allocationMarkdown(cfg, s) {
  const conf = cfg.budgetSheet;
  const lines = [`**Gợi ý phân bổ ${conf.budgetColumns.initial} · ${who(conf)} tháng ${ymVi(s.ov.ym)}** (tab ${s.ov.tab}, chỉ đọc)`];
  lines.push(...s.warnings.map((w) => `⚠️ ${w}`));
  if (s.ov.state.missing) return lines.join('\n');
  lines.push(...poolLines(conf, s.ov));
  if (!s.items.length) {
    lines.push(`Không có dòng nào còn trống ${conf.budgetColumns.initial}.`);
    return lines.join('\n');
  }
  lines.push(
    '',
    mdTable(
      s.items.map((x) => ({ row: x.row, label: x.label, share: `${(x.share * 100).toFixed(1)}%`, amount: x.amount === null ? '—' : formatVnd(x.amount), basis: x.basis })),
      [
        { key: 'row', label: 'Dòng', align: 'right' },
        { key: 'label', label: 'Nhóm' },
        { key: 'share', label: 'Tỷ trọng', align: 'right' },
        { key: 'amount', label: 'Gợi ý', align: 'right' },
        { key: 'basis', label: 'Căn cứ' },
      ]
    )
  );
  const items = s.items.filter((x) => x.amount > 0).map((x) => ({ row: x.row, amount: x.amount }));
  if (items.length) lines.push('', `Tổng gợi ý ${formatVnd(items.reduce((a, x) => a + x.amount, 0))}. Người dùng đồng ý (có thể sửa số) thì gọi plan_budget_allocation với month = "${ymText(s.ov.ym)}", items = ${JSON.stringify(items)}`);
  return lines.join('\n');
}

// ---------- gợi ý điều chuyển ----------

/**
 * Gợi ý điều chuyển trong tháng (hàm thuần trên tổng quan): dòng dư = dự kiến chi thấp hơn tổng trừ phần đệm, chỉ lấy phần dư dự kiến;
 * ưu tiên dòng không còn bài chạy, rồi phần trần initial chưa phân bổ, rồi các dòng dư khác (dư nhiều trước).
 * Dòng thiếu = dự kiến chi + phần đệm vượt tổng (hoặc đã chi vượt tổng). Khoản nhỏ hơn min_transfer thì bỏ.
 */
export function suggestTransfers(cfg, ov) {
  const m = cfg.budgetSheet.manage;
  const out = { transfers: [], unmet: [], warnings: [...ov.warnings] };
  if (!ov.meta?.started) {
    out.warnings.push('Tháng chưa bắt đầu hoặc chưa đọc được số chi trên Meta: chưa gợi ý điều chuyển.');
    return out;
  }
  const rows = ov.rows.filter((r) => !r.ambiguous && r.projected !== null);
  const sources = [];
  for (const r of rows) {
    const buffer = Math.round((r.total * m.bufferPct) / 100);
    const give = floorTo(r.total - r.projected - buffer, m.roundTo);
    if (give >= m.minTransfer && give > 0) sources.push({ row: r.row, label: r.label, left: give, idle: r.running === 0 });
  }
  sources.sort((a, b) => Number(b.idle) - Number(a.idle) || b.left - a.left);
  if (ov.pool.unallocated !== null) {
    const give = floorTo(ov.pool.unallocated, m.roundTo);
    if (give >= m.minTransfer && give > 0) sources.splice(sources.filter((s) => s.idle).length, 0, { row: null, label: 'phần trần chưa phân bổ', left: give, idle: false });
  }
  const needs = [];
  for (const r of rows) {
    const buffer = Math.round((r.total * m.bufferPct) / 100);
    const want = r.running ? ceilTo(r.projected + buffer - r.total, m.roundTo) : ceilTo(r.spent - r.total, m.roundTo);
    if (want > 0) needs.push({ row: r.row, label: r.label, want, projected: r.projected, total: r.total });
  }
  needs.sort((a, b) => b.want - a.want);
  for (const n of needs) {
    let want = n.want;
    for (const s of sources) {
      if (!want) break;
      if (!s.left || s.row === n.row) continue;
      const amt = Math.min(want, s.left);
      if (amt < m.minTransfer && amt < want) continue;
      out.transfers.push({ from_row: s.row, from_label: s.label, to_row: n.row, to_label: n.label, amount: amt });
      s.left -= amt;
      want -= amt;
    }
    if (want > 0) out.unmet.push({ row: n.row, label: n.label, missing: want });
  }
  return out;
}

export function transfersMarkdown(cfg, ov, s) {
  const conf = cfg.budgetSheet;
  const lines = [`**Gợi ý điều chuyển ${conf.budgetColumns.adjusted} · ${who(conf)} tháng ${ymVi(ov.ym)}** (chỉ đọc; còn ${ov.daysLeft} ngày, tốc độ chi ${ov.meta?.paceDays ?? 0} ngày gần nhất)`];
  lines.push(...s.warnings.map((w) => `⚠️ ${w}`));
  if (!ov.meta?.started) return lines.join('\n');
  if (!s.transfers.length) lines.push('Không có khoản điều chuyển nào đáng làm.');
  else {
    lines.push(
      '',
      mdTable(
        s.transfers.map((t) => ({ from: t.from_row === null ? `(${t.from_label})` : `${t.from_row} ${t.from_label}`, to: `${t.to_row} ${t.to_label}`, amount: formatVnd(t.amount) })),
        [
          { key: 'from', label: 'Từ dòng' },
          { key: 'to', label: 'Sang dòng' },
          { key: 'amount', label: 'Số tiền', align: 'right' },
        ]
      )
    );
  }
  if (s.unmet.length) lines.push('', `Còn thiếu sau điều chuyển: ${s.unmet.map((u) => `dòng ${u.row} ${formatVnd(u.missing)}`).join('; ')} (có thể xin thêm ${conf.manage.capTypes.additional}).`);
  const arg = s.transfers.map((t) => ({ ...(t.from_row === null ? {} : { from_row: t.from_row }), to_row: t.to_row, amount: t.amount }));
  if (arg.length) lines.push('', `Người dùng đồng ý (có thể sửa số) thì gọi plan_budget_transfer với month = "${ymText(ov.ym)}", transfers = ${JSON.stringify(arg)}`);
  return lines.join('\n');
}

// ---------- lập plan ghi sheet ----------

async function prepareWrite({ read, cfg, ym, now }) {
  const conf = manageOf(cfg);
  const tab = tabOf(conf, ym.y, ym.m);
  const allowed = writableTabs(conf, now);
  if (!allowed.includes(tab)) throw new GuardError('SHEET_MONTH', `Chỉ ghi ngân sách tháng hiện tại hoặc tháng sau (${allowed.join(', ')}), không ghi ${tab}.`);
  const state = await readMonthState(read, conf, ym);
  const caps = await readCaps(read, conf, ym);
  if (state.missing) throw new Error(`Chưa có tab ${tab}: người dùng tạo tab ngân sách tháng ${ymVi(ym)} (giữ cấu trúc cột) rồi lập lại.`);
  if (state.missingColumns?.length) throw new Error(`Tab ${tab} thiếu cột: ${state.missingColumns.join(', ')}.`);
  return { conf, state, caps };
}

function rowOf(conf, state, n) {
  const r = state.rows.get(Number(n));
  if (!r) throw new Error(`Dòng ${n} trống hoặc không có trong tab ${state.tab}.`);
  if (!r.managed) throw new GuardError('SHEET_SCOPE', `Dòng ${n} không thuộc ${who(conf)} tháng này: service không được ghi.`);
  if (r.ambiguous) throw new Error(`Dòng ${n} trùng với dòng khác (cùng các cột khớp tên campaign): sửa sheet trước.`);
  return r;
}

function cellOp(conf, state, r, kind, value, action, note = '') {
  const column = conf.budgetColumns[kind];
  const a1 = `${colLetter(state.colIndex[column])}${r.row}`;
  return {
    method: 'SHEET',
    path: `sheet:${state.tab}!${a1}`,
    params: { tab: state.tab, row: r.row, column, a1, old: r.cells[kind], new: value },
    key: r.key,
    force: false,
    summary: { action, object: `Dòng ${r.row} "${r.label}"`, field: column, old: formatVnd(r.cells[kind]), new: formatVnd(value), note },
  };
}

function totalsOf(state, ops, conf) {
  const kindOf = Object.fromEntries(KINDS.map((k) => [conf.budgetColumns[k], k]));
  const after = new Map(ops.map((o) => [o.params.row, null]));
  let pool = [0, 0];
  let add = [0, 0];
  for (const r of state.list) {
    const c1 = { ...r.cells };
    if (after.has(r.row)) for (const o of ops.filter((x) => x.params.row === r.row)) c1[kindOf[o.params.column]] = o.params.new;
    pool = [pool[0] + v0(r.cells.initial) + v0(r.cells.adjusted), pool[1] + v0(c1.initial) + v0(c1.adjusted)];
    add = [add[0] + v0(r.cells.additional), add[1] + v0(c1.additional)];
  }
  return { pool, additional: add };
}

function finishSheetPlan(cfg, plan, ops, { conf, state, caps }, ym, now, warnings) {
  if (!ops.length) throw new Error('Không có ô nào cần ghi.');
  const problems = sheetOpsProblems(ops, { conf, state, caps, now });
  if (problems.length) throw new GuardError('SHEET_GUARD', `Guard từ chối ghi sheet:\n  ${problems.join('\n  ')}`);
  plan.kind = 'sheet';
  plan.ops = ops;
  plan.sheet = { tab: state.tab, month: ymText(ym), caps: { initial: caps.initial, additional: caps.additional }, totals: totalsOf(state, ops, conf) };
  plan.warnings.push(...warnings);
  return finalizePlan(plan, cfg);
}

const posInt = (v, where) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`${where} phải là số nguyên VNĐ dương.`);
  return n;
};

/** Phân bổ đầu tháng: ghi initial_budget vào ô trống hoặc 0. items = [{ row, amount }]. */
export async function buildBudgetAllocationPlan({ read, cfg, month, items, now = Date.now() }) {
  const ym = parseMonthArg(month, now);
  const ctx = await prepareWrite({ read, cfg, ym, now });
  const { conf, state, caps } = ctx;
  if (!Array.isArray(items) || !items.length) throw new Error('Thiếu items.');
  const ops = items.map((it, i) => cellOp(conf, state, rowOf(conf, state, it.row), 'initial', posInt(it.amount, `items[${i}].amount`), 'Phân bổ'));
  const sum = ops.reduce((a, o) => a + o.params.new, 0);
  const plan = newPlan(cfg, 'budget-allocation', `Phân bổ ${conf.budgetColumns.initial} ${who(conf)} tháng ${ymVi(ym)}: ${ops.length} dòng, tổng ${formatVnd(sum)}`);
  return finishSheetPlan(cfg, plan, ops, ctx, ym, now, softWarnings(conf, state, caps, ym));
}

/**
 * Điều chuyển trong tháng: ghi adjusted_budget. transfers = [{ from_row?, to_row, amount }]; không có from_row = lấy từ phần trần initial chưa phân bổ.
 * Chỉ trong nhóm và nền tảng của service. Dòng bị lấy không được xuống dưới số đã chi trên Meta.
 */
export async function buildBudgetTransferPlan({ read, client, cfg, month, transfers, now = Date.now() }) {
  const ym = parseMonthArg(month, now);
  const ctx = await prepareWrite({ read, cfg, ym, now });
  const { conf, state, caps } = ctx;
  if (!Array.isArray(transfers) || !transfers.length) throw new Error('Thiếu transfers.');
  const delta = new Map();
  let fromPool = 0;
  const add = (r, d) => delta.set(r.row, { r, d: (delta.get(r.row)?.d ?? 0) + d });
  for (const [i, t] of transfers.entries()) {
    const amt = posInt(t.amount, `transfers[${i}].amount`);
    const to = rowOf(conf, state, t.to_row);
    if (t.from_row !== undefined && t.from_row !== null) {
      const from = rowOf(conf, state, t.from_row);
      if (from.row === to.row) throw new Error(`transfers[${i}]: dòng nguồn và đích trùng nhau.`);
      add(from, -amt);
    } else fromPool += amt;
    add(to, amt);
  }
  const warnings = softWarnings(conf, state, caps, ym);
  if (fromPool && caps.initial === null) warnings.push(`Lấy ${formatVnd(fromPool)} từ phần chưa phân bổ khi chưa khai báo trần: không kiểm được còn đủ không.`);
  // Dòng bị lấy: tổng mới không được thấp hơn số đã chi (đọc Meta lúc lập plan).
  const losing = [...delta.values()].filter((x) => x.d < 0);
  if (losing.length && client && cfg.actId) {
    try {
      const meta = await readMetaFacts(client, cfg.actId, conf, ym, now);
      for (const { r, d } of losing) {
        const spent = r.ambiguous ? null : meta.spent.get(r.match) ?? 0;
        const total = v0(r.cells.initial) + v0(r.cells.adjusted) + v0(r.cells.additional);
        if (spent !== null && total + d < spent) throw new GuardError('SHEET_BELOW_SPENT', `Dòng ${r.row} "${r.label}" đã chi ${formatVnd(spent)}: lấy ${formatVnd(-d)} thì tổng còn ${formatVnd(total + d)}, thấp hơn số đã chi. Lấy tối đa ${formatVnd(Math.max(total - spent, 0))}.`);
      }
    } catch (e) {
      if (e instanceof GuardError) throw e;
      warnings.push(`Không đọc được số đã chi trên Meta: chưa kiểm dòng bị lấy còn đủ số đã chi không (${e.message}).`);
    }
  }
  const ops = [...delta.values()].filter((x) => x.d !== 0).map(({ r, d }) => cellOp(conf, state, r, 'adjusted', v0(r.cells.adjusted) + d, 'Điều chuyển', `${d > 0 ? '+' : ''}${formatVnd(d)}`));
  const moved = transfers.reduce((a, t) => a + Number(t.amount), 0);
  const plan = newPlan(cfg, 'budget-transfer', `Điều chuyển ${conf.budgetColumns.adjusted} ${who(conf)} tháng ${ymVi(ym)}: ${transfers.length} khoản, tổng ${formatVnd(moved)}${fromPool ? ` (${formatVnd(fromPool)} từ phần chưa phân bổ)` : ''}`);
  return finishSheetPlan(cfg, plan, ops, ctx, ym, now, warnings);
}

/** Bổ sung giữa tháng: cộng vào additional_budget. items = [{ row, amount }] (số cộng thêm). */
export async function buildBudgetAdditionalPlan({ read, cfg, month, items, now = Date.now() }) {
  const ym = parseMonthArg(month, now);
  const ctx = await prepareWrite({ read, cfg, ym, now });
  const { conf, state, caps } = ctx;
  if (!Array.isArray(items) || !items.length) throw new Error('Thiếu items.');
  const byRow = new Map();
  for (const [i, it] of items.entries()) {
    const r = rowOf(conf, state, it.row);
    byRow.set(r.row, { r, d: (byRow.get(r.row)?.d ?? 0) + posInt(it.amount, `items[${i}].amount`) });
  }
  const ops = [...byRow.values()].map(({ r, d }) => cellOp(conf, state, r, 'additional', v0(r.cells.additional) + d, 'Bổ sung', `+${formatVnd(d)}`));
  const sum = [...byRow.values()].reduce((a, x) => a + x.d, 0);
  const plan = newPlan(cfg, 'budget-additional', `Bổ sung ${conf.budgetColumns.additional} ${who(conf)} tháng ${ymVi(ym)}: ${ops.length} dòng, tổng ${formatVnd(sum)}`);
  return finishSheetPlan(cfg, plan, ops, ctx, ym, now, softWarnings(conf, state, caps, ym, { needAdditional: true }));
}

// ---------- apply ----------

/**
 * Đọc lại sheet ngay trước khi ghi và chạy lại guard với dữ liệu mới: ô hoặc dòng đổi so với lúc lập plan, vượt trần, sai tab… thì không ghi gì.
 * Trả danh sách lỗi (rỗng = được ghi).
 */
export async function sheetPreflight(read, cfg, plan, now) {
  const conf = manageOf(cfg);
  const ym = parseMonthArg(plan.sheet?.month, now);
  if (tabOf(conf, ym.y, ym.m) !== plan.ops[0]?.params?.tab) return ['Tab của plan không khớp tháng của plan.'];
  const state = await readMonthState(read, conf, ym);
  if (state.missing) return [`Tab ${state.tab} không còn.`];
  const caps = await readCaps(read, conf, ym);
  return sheetOpsProblems(plan.ops, { conf, state, caps, now });
}
