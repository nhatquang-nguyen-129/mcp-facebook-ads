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
    '',
    mdTable(rows(plan), COLS),
  ];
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

/** Mỗi thao tác một thẻ: dễ đọc trên điện thoại hơn bảng nhiều cột. */
export function planHtmlCards(plan) {
  return rows(plan)
    .map((r) => {
      const change = r.old === '—' || r.old === undefined ? escapeHtml(r.new ?? '') : `${escapeHtml(r.old)} → <b>${escapeHtml(r.new)}</b>`;
      return `<div class="card"><div class="card-h">#${r.n} ${escapeHtml(r.action ?? '')}</div>
<div class="card-o">${escapeHtml(r.object ?? '')}</div>
<div class="card-c"><span class="muted">${escapeHtml(r.field ?? '')}</span> ${change}</div>
${r.note ? `<div class="muted">${escapeHtml(r.note)}</div>` : ''}</div>`;
    })
    .join('');
}

export { STATUS_VI };
