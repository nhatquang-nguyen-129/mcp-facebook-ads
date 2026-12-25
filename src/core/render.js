// Trình bày plan: markdown cho Claude, HTML cho trang duyệt. Cả hai dựng từ CHÍNH bản ghi trong kho.

import { mdTable, escapeHtml, formatTimeVN } from '../format.js';
import { formatVnd } from '../guard/index.js';
import { effectiveStatus } from './plans.js';

const COLS = [
  { key: 'n', label: '#', align: 'right' },
  { key: 'action', label: 'Hành động' },
  { key: 'object', label: 'Đối tượng' },
  { key: 'field', label: 'Trường' },
  { key: 'old', label: 'Cũ', align: 'right' },
  { key: 'new', label: 'Mới', align: 'right' },
  { key: 'note', label: 'Ghi chú' },
];

const STATUS_VI = {
  pending_approval: 'Chờ duyệt',
  approved: 'Đã duyệt, chờ apply',
  applying: 'Đang apply',
  done: 'Xong',
  stopped: 'Dừng giữa chừng',
  rejected: 'Bị từ chối',
  expired: 'Hết hạn',
};

function rows(plan) {
  return plan.ops.map((op, i) => {
    const s = op.summary || {};
    return { n: i + 1, action: s.action, object: s.object, field: s.field, old: s.old, new: s.new, note: [s.note, op.force ? 'FORCE' : ''].filter(Boolean).join(' ') };
  });
}

export function approveUrl(cfg, planId) {
  return `${cfg.publicUrl}/approve/${encodeURIComponent(planId)}`;
}

export function planMarkdown(plan, cfg, now = Date.now()) {
  const st = effectiveStatus(plan, now);
  const lines = [
    `**PLAN ${plan.plan_id}**: ${plan.description}`,
    `Trạng thái: **${STATUS_VI[st] ?? st}** · hết hạn ${formatTimeVN(plan.expires_at)} · ${plan.ops.length} thao tác · tiền VND (1 đơn vị API = 1 ₫)`,
  ];
  const g = planSections(plan);
  for (const sec of [...SECTIONS, { key: 'other', title: 'Khác' }]) {
    const items = [...g[sec.key].create, ...g[sec.key].update].map(({ r }) => ({ ...r, action: r.action === 'Tạo' ? 'Tạo mới' : `Điều chỉnh: ${r.action}` }));
    if (sec.key === 'other' && !items.length) continue;
    lines.push('', `**${sec.title}**`);
    if (items.length) lines.push(mdTable(items, COLS));
    else lines.push(sec.key === 'campaign' && plan.parent_campaign ? `Không thay đổi · thêm vào campaign có sẵn "${plan.parent_campaign.name ?? ''}" (${plan.parent_campaign.id})` : 'Không thay đổi');
  }
  if (plan.ops.some((o) => o.force)) lines.push('', '⚠️ Plan có thao tác **FORCE** (vượt bước tăng ngân sách).');
  if (plan.warnings?.length) lines.push('', ...plan.warnings.map((w) => `⚠️ ${w}`));
  if (plan.notes?.length) lines.push('', 'Mặc định đã áp theo rule (chỉ thông báo):', ...plan.notes.map((n) => `- ℹ️ ${n}`));
  if (st === 'pending_approval') {
    lines.push('', `Chưa có gì được gửi lên Meta. Người dùng mở link và bấm "Duyệt và chạy" (server chạy luôn, không cần gọi apply_plan): ${approveUrl(cfg, plan.plan_id)}`);
  }
  if (plan.approval) lines.push('', `Duyệt bởi ${plan.approval.by} lúc ${formatTimeVN(plan.approval.at)}.`);
  if (plan.result) lines.push('', `Kết quả: \`${JSON.stringify(plan.result)}\``);
  return lines.join('\n');
}

export function planHtmlTable(plan) {
  const head = COLS.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('');
  const body = rows(plan)
    .map((r) => `<tr>${COLS.map((c) => `<td class="${c.align === 'right' ? 'r' : ''}">${escapeHtml(r[c.key])}</td>`).join('')}</tr>`)
    .join('');
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

/**
 * Tóm tắt một dòng cho màn hình điện thoại, ví dụ "Đổi ngân sách ngày ×2 · ngân sách ngày +200.000 ₫".
 * Chỉ dựng từ bản ghi plan; phần tiền tính từ op.params.daily_budget và ảnh chụp đối tượng lúc lập plan.
 */
export function planSummary(plan) {
  const counts = new Map();
  for (const op of plan.ops) {
    const a = op.summary?.action || 'Thao tác';
    counts.set(a, (counts.get(a) || 0) + 1);
  }
  const parts = [...counts].map(([a, n]) => (n > 1 ? `${a} ×${n}` : a));
  let delta = 0;
  let hasBudget = false;
  for (const op of plan.ops) {
    if (op.params?.daily_budget === undefined || op.target?.daily_budget === undefined) continue;
    const nw = Number(op.params.daily_budget);
    const old = Number(op.target.daily_budget);
    if (!Number.isFinite(nw) || !Number.isFinite(old)) continue;
    hasBudget = true;
    delta += nw - old;
  }
  if (hasBudget) parts.push(`ngân sách ngày ${delta > 0 ? '+' : ''}${formatVnd(delta)}`);
  return parts.join(' · ');
}

const LEVELS = [
  ['Campaign', 'campaign'],
  ['Ad set', 'adset'],
  ['Creative', 'creative'],
  ['Ad', 'ad'],
];

/** Tách "Ad set \"tên\" (id)" thành { level, cls, name, id }. Không khớp thì trả nguyên chuỗi làm tên. */
export function splitObject(object) {
  const s = String(object ?? '');
  for (const [label, cls] of LEVELS) {
    const m = s.match(new RegExp(`^${label} "(.*)"(?: \\((\\d+)\\))?$`));
    if (m) return { level: label, cls, name: m[1], id: m[2] ?? null };
  }
  return { level: null, cls: 'other', name: s, id: null };
}

/** Một thẻ cho một thao tác: tên, thay đổi (cũ → mới), ghi chú tách thành thẻ nhỏ. */
function opCard(r, o) {
  const hasOld = !(r.old === '—' || r.old === undefined || r.old === null || r.old === '');
  const field = r.field && r.field !== '—' ? `<span class="field">${escapeHtml(r.field)}</span>` : '';
  const value = r.new && r.new !== '—' ? (hasOld ? `<span class="old">${escapeHtml(r.old)}</span><span class="arrow">→</span><b>${escapeHtml(r.new)}</b>` : `<b>${escapeHtml(r.new)}</b>`) : '';
  const tags = r.note
    ? String(r.note)
        .split(' · ')
        .filter(Boolean)
        .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
        .join('')
    : '';
  return `<div class="op">
<div class="op-h"><span class="lvl lvl-${o.cls}">${escapeHtml(o.level ?? 'Đối tượng')}</span><span class="act">${escapeHtml(r.action ?? '')}</span><span class="n">#${r.n}</span></div>
<div class="op-name">${escapeHtml(o.name)}${o.id ? ` <span class="id">ID ${escapeHtml(o.id)}</span>` : ''}</div>
${field || value ? `<div class="op-c">${field}${value}</div>` : ''}
${tags ? `<div class="tags">${tags}</div>` : ''}</div>`;
}

/**
 * Phần đầu chung của mọi link duyệt: 1) ngân sách từ sheet, 2) tài khoản quảng cáo, 3) Page.
 * account = { name, id } do trang duyệt đọc lúc mở (ID tài khoản chỉ hiện trên trang đã đăng nhập, không vào markdown cho Claude).
 * plan.budget: chưa có tool đọc sheet nên hiện luôn null => cảnh báo nhẹ. Khi có, dạng { name, initial, adjusted, additional, total }.
 */
export function planHtmlInfo(plan, account) {
  const vnd = (v) => escapeHtml(formatVnd(v));
  const b = plan.budget;
  const budget = b
    ? `<div class="kv"><span>Dòng ngân sách</span><b>${escapeHtml(b.name ?? '')}</b>
<span>Ban đầu</span><b>${vnd(b.initial)}</b><span>Điều chỉnh</span><b>${vnd(b.adjusted)}</b><span>Bổ sung</span><b>${vnd(b.additional)}</b><span>Tổng</span><b>${vnd(b.total)}</b></div>`
    : '<div class="soft">Không tìm thấy ngân sách trong sheet.</div>';
  const acct = account?.id
    ? `<div class="kv"><span>Tên</span><b>${escapeHtml(account.name ?? '(chưa đọc được tên)')}</b><span>ID</span><code>act_${escapeHtml(account.id)}</code></div>`
    : '<div class="soft">Không đọc được tài khoản quảng cáo.</div>';
  const pg = plan.page?.id
    ? `<div class="kv"><span>Tên</span><b>${escapeHtml(plan.page.name ?? '(chưa rõ tên)')}</b><span>ID</span><code>${escapeHtml(plan.page.id)}</code></div>`
    : '<div class="none">Plan này không gắn bài viết mới.</div>';
  return `<section class="panel info info-budget"><h2>Ngân sách</h2>${budget}</section>
<section class="panel info info-account"><h2>Tài khoản quảng cáo</h2>${acct}</section>
<section class="panel info info-page"><h2>Page</h2>${pg}</section>`;
}

/** Ba phần cố định của trang duyệt. Creative đi cùng phần Ad vì nó chỉ là bài gắn vào ad. */
export const SECTIONS = [
  { key: 'campaign', title: 'Campaign', levels: ['campaign'] },
  { key: 'adset', title: 'Ad set', levels: ['adset'] },
  { key: 'ad', title: 'Ad', levels: ['creative', 'ad'] },
];

/** Gom thao tác theo phần (Campaign / Ad set / Ad), trong mỗi phần tách Tạo mới và Điều chỉnh. Thao tác không rõ cấp nằm ở "other". */
export function planSections(plan) {
  const out = Object.fromEntries([...SECTIONS.map((s) => [s.key, { create: [], update: [] }]), ['other', { create: [], update: [] }]]);
  for (const r of rows(plan)) {
    const o = splitObject(r.object);
    const sec = SECTIONS.find((s) => s.levels.includes(o.cls))?.key ?? 'other';
    out[sec][r.action === 'Tạo' ? 'create' : 'update'].push({ r, o });
  }
  return out;
}

/** HTML ba phần cho trang duyệt; phần không có thao tác ghi "Không thay đổi". */
export function planHtmlSections(plan) {
  const g = planSections(plan);
  const group = (label, items) => (items.length ? `<h3 class="grp">${label} (${items.length})</h3>${items.map(({ r, o }) => opCard(r, o)).join('')}` : '');
  const parent = plan.parent_campaign;
  const sec = (key, title) => {
    const { create, update } = g[key];
    const n = create.length + update.length;
    let empty = '<div class="none">Không thay đổi</div>';
    if (key === 'campaign' && !n && parent) {
      empty = `<div class="none">Không thay đổi · ad set mới thêm vào campaign có sẵn: <b>${escapeHtml(parent.name ?? '')}</b> <span class="id">ID ${escapeHtml(parent.id)}</span></div>`;
    }
    return `<section class="panel sec sec-${key}"><h2><span class="lvl lvl-${key}">${escapeHtml(title)}</span>${n ? `<span class="cnt">${n} thay đổi</span>` : ''}</h2>
${n ? group('Tạo mới', create) + group('Điều chỉnh', update) : empty}</section>`;
  };
  const other = g.other.create.length + g.other.update.length;
  return SECTIONS.map((s) => sec(s.key, s.title)).join('') + (other ? sec('other', 'Khác') : '');
}

export { STATUS_VI };
