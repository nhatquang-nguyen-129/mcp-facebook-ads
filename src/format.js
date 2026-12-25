// Định dạng dùng chung: bảng markdown (trả về cho Claude), HTML an toàn (trang duyệt), số và ngày giờ Việt Nam.

const VN_OFFSET_MS = 7 * 3_600_000; // Asia/Saigon, không có giờ mùa hè

/** Ô bảng markdown: bỏ xuống dòng, thoát ký tự |. */
function mdCell(v) {
  if (v === undefined || v === null) return '';
  return String(v).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

/** Bảng markdown. cols: [{ key, label, align? }] */
export function mdTable(rows, cols) {
  const head = `| ${cols.map((c) => mdCell(c.label)).join(' | ')} |`;
  const sep = `|${cols.map((c) => (c.align === 'right' ? ' ---: ' : ' --- ')).join('|')}|`;
  const body = rows.map((r) => `| ${cols.map((c) => mdCell(r[c.key])).join(' | ')} |`);
  return [head, sep, ...body].join('\n');
}

const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => HTML_ESC[c]);
}

export function formatNum(n, digits = 0) {
  if (n === undefined || n === null || n === '' || !Number.isFinite(Number(n))) return '—';
  const [i, d] = Number(n).toFixed(digits).split('.');
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d ? ',' + d : '');
}

/** Ngày YYYY-MM-DD theo giờ Việt Nam. */
export function todayVN(offsetDays = 0, nowMs = Date.now()) {
  const d = new Date(nowMs + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Thời điểm 00:00 hôm nay giờ Việt Nam, dạng ISO UTC. */
export function startOfDayVN(nowMs = Date.now()) {
  const vn = nowMs + VN_OFFSET_MS;
  return new Date(vn - (vn % 86_400_000) - VN_OFFSET_MS).toISOString();
}

/** ISO → "22/12/2026 16:15" giờ Việt Nam. */
/** Giờ Việt Nam kiểu Ads Manager tiếng Anh: "Dec 25, 2026, 10:04". Dùng cho trang duyệt. */
export function formatTimeEN(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}

export function formatTimeVN(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}
