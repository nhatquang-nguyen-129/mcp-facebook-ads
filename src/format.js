const useColor = process.stdout.isTTY || !!process.env.FORCE_COLOR;
const wrap = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
export const red = wrap('1;31');
export const yellow = wrap('33');
export const green = wrap('32');
export const bold = wrap('1');
export const dim = wrap('2');

const visibleLen = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '').length;

/** Bảng văn bản đơn giản. cols: [{ key, label, align? }] */
export function table(rows, cols) {
  const cells = rows.map((r) => cols.map((c) => (r[c.key] === undefined || r[c.key] === null ? '' : String(r[c.key]))));
  const widths = cols.map((c, i) => Math.min(90, Math.max(visibleLen(c.label), ...cells.map((row) => visibleLen(row[i])))));
  const fmt = (vals) =>
    vals
      .map((v, i) => {
        let s = String(v);
        if (visibleLen(s) > widths[i]) s = s.slice(0, widths[i] - 1) + '…';
        const pad = ' '.repeat(Math.max(0, widths[i] - visibleLen(s)));
        return cols[i].align === 'right' ? pad + s : s + pad;
      })
      .join(' │ ');
  const line = widths.map((w) => '─'.repeat(w)).join('─┼─');
  return [fmt(cols.map((c) => c.label)), line, ...cells.map(fmt)].join('\n');
}

export function formatNum(n, digits = 0) {
  if (n === undefined || n === null || n === '' || !Number.isFinite(Number(n))) return '—';
  const [i, d] = Number(n).toFixed(digits).split('.');
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d ? ',' + d : '');
}

/** Ngày YYYY-MM-DD theo giờ Việt Nam. */
export function todayVN(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
