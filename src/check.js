// `check`: kiểm tra quyền của token. Có vi phạm => CẢNH BÁO ĐỎ + mã thoát ≠ 0.
import { CURRENCY } from './config.js';
import { formatVnd } from './guard/index.js';
import { configuredPages } from './pages.js';

export const FORBIDDEN_SCOPES = ['business_management', 'pages_manage_posts', 'pages_messaging'];
export const EXPECTED_SCOPES = ['ads_management', 'ads_read', 'pages_show_list', 'pages_read_engagement', 'public_profile'];
const PAGE_TASKS_OK = ['ADVERTISE', 'ANALYZE'];
const TZ_OK = ['Asia/Saigon', 'Asia/Ho_Chi_Minh'];

/** Đánh giá thuần (không gọi API) — dùng lại trong test. */
export function evaluateCheck({ permissions, account, pages }, cfg) {
  const errors = [];
  const warnings = [];
  const granted = (permissions || []).filter((p) => p.status === 'granted').map((p) => p.permission);

  for (const s of FORBIDDEN_SCOPES) if (granted.includes(s)) errors.push(`Token có scope bị cấm: ${s}`);
  const extra = granted.filter((s) => !EXPECTED_SCOPES.includes(s) && !FORBIDDEN_SCOPES.includes(s));
  if (extra.length) warnings.push(`Token có scope ngoài danh sách tối thiểu: ${extra.join(', ')}`);
  for (const s of ['ads_management', 'ads_read']) if (!granted.includes(s)) warnings.push(`Thiếu scope ${s}`);

  const tasks = account?.user_tasks || [];
  if (tasks.includes('MANAGE')) errors.push('System user có task MANAGE trên ad account (quản trị tài khoản) — chỉ được ADVERTISE + ANALYZE.');
  if (account?.currency !== CURRENCY) errors.push(`Tiền tệ tài khoản là ${account?.currency ?? '?'}, công cụ chỉ hỗ trợ ${CURRENCY}.`);
  if (!TZ_OK.includes(account?.timezone_name)) warnings.push(`Múi giờ tài khoản là ${account?.timezone_name ?? '?'} (mong đợi Asia/Saigon).`);
  if (account?.account_status !== 1) warnings.push(`account_status = ${account?.account_status} (1 = ACTIVE).`);

  for (const p of pages || []) {
    const bad = (p.tasks || []).filter((t) => !PAGE_TASKS_OK.includes(t));
    if (bad.length) errors.push(`Page "${p.name}" (${p.id}) cấp thừa task: ${bad.join(', ')} — chỉ được Quảng cáo/Phân tích.`);
  }
  for (const p of cfg.pages?.list ?? []) {
    if (!p.id) warnings.push(`Page "${p.alias}" trong pages.json chưa điền page_id.`);
  }
  if (pages) {
    for (const p of configuredPages(cfg.pages)) {
      if (!pages.some((x) => String(x.id) === p.id)) warnings.push(`Page "${p.alias}" (${p.id}) không có trong /me/accounts: system user chưa được gán Page này.`);
    }
  }
  return { errors, warnings, granted, tasks };
}

/** Trả { ok, text }. ok = false khi token có quyền nguy hiểm. */
export async function check(client, cfg) {
  const permissions = (await client.get('/me/permissions')).data;
  const account = await client.get(`/${cfg.actId}`, { fields: 'user_tasks,currency,timezone_name,account_status' });
  const pages = await client.getAll('/me/accounts', { fields: 'name,tasks' });
  const r = evaluateCheck({ permissions, account, pages }, cfg);
  const lines = [
    `**CHECK** · Graph ${cfg.apiVersion}`,
    `- Scopes: ${r.granted.join(', ') || '(không có)'}`,
    `- Ad account: tasks=${r.tasks.join(',') || '—'} currency=${account.currency} tz=${account.timezone_name} status=${account.account_status}`,
    `- Pages: ${(pages || []).map((p) => `${p.name} [${(p.tasks || []).join(',')}]`).join('; ') || '(không có)'}`,
    `- Giới hạn: trần ngày ${cfg.maxDailyBudget === null ? 'không giới hạn' : formatVnd(cfg.maxDailyBudget)} · trần trọn đời (live) ${cfg.maxLifetimeBudget ? formatVnd(cfg.maxLifetimeBudget) : 'không giới hạn'} · bước tăng ${cfg.maxStepPct === null ? 'không giới hạn' : cfg.maxStepPct + '%'} · tiền tố "${cfg.namePrefix}"`,
    ...r.warnings.map((w) => `⚠️ ${w}`),
  ];
  if (r.errors.length) {
    lines.push('', '**CẢNH BÁO ĐỎ: QUYỀN NGUY HIỂM**', ...r.errors.map((e) => `- ✗ ${e}`), 'Người dùng phải thu hẹp quyền trong Business Settings. Không dùng công cụ cho tới khi sạch.');
    return { ok: false, text: lines.join('\n') };
  }
  lines.push('', '✓ Quyền đạt yêu cầu tối thiểu.');
  return { ok: true, text: lines.join('\n') };
}
