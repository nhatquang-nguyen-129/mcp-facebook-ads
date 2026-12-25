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

// ---------- thẻ kiểu Ads Manager: mỗi trường một nhãn và một ô giá trị ----------

// Tên gọi giống Ads Manager. Giá trị lạ thì hiện nguyên mã của Meta.
const OBJECTIVE = { OUTCOME_ENGAGEMENT: 'Engagement', OUTCOME_AWARENESS: 'Awareness', OUTCOME_TRAFFIC: 'Traffic', OUTCOME_LEADS: 'Leads', OUTCOME_SALES: 'Sales', OUTCOME_APP_PROMOTION: 'App promotion' };
const OPTIMIZATION = { POST_ENGAGEMENT: 'Tương tác với bài viết', REACH: 'Số người tiếp cận', IMPRESSIONS: 'Lượt hiển thị', LINK_CLICKS: 'Lượt click vào liên kết', THRUPLAY: 'ThruPlay', LANDING_PAGE_VIEWS: 'Lượt xem trang đích' };
const BILLING = { IMPRESSIONS: 'Lượt hiển thị', LINK_CLICKS: 'Lượt click vào liên kết', THRUPLAY: 'ThruPlay' };
const BID = { LOWEST_COST_WITHOUT_CAP: 'Số lượng cao nhất (không giới hạn giá thầu)', LOWEST_COST_WITH_BID_CAP: 'Giới hạn giá thầu', COST_CAP: 'Giới hạn chi phí' };
const DESTINATION = { ON_POST: 'Trên quảng cáo (bài viết)', WEBSITE: 'Trang web', MESSENGER: 'Messenger' };
const BUYING = { AUCTION: 'Đấu giá', RESERVED: 'Đặt trước' };
const LEVEL_NAME = { campaign: 'Tên campaign', adset: 'Tên ad set', creative: 'Tên creative', ad: 'Tên ad', other: 'Tên' };

const label = (map, v) => (v === undefined || v === null || v === '' ? '—' : map[v] ?? String(v));
const statusOf = (v) => (v === 'ACTIVE' ? 'Active' : v === 'PAUSED' ? 'Paused' : v ? String(v) : null);

/** Chấm trạng thái: xanh = Active, xám = Paused (và trạng thái khác). */
function statusDot(v) {
  const t = statusOf(v);
  return t ? `<span class="stt ${v === 'ACTIVE' ? 'stt-on' : 'stt-off'}"><i></i>${escapeHtml(t)}</span>` : '';
}

function timeOr(v, empty) {
  return v ? formatTimeVN(v) : empty;
}

function genders(g) {
  if (!Array.isArray(g) || !g.length || g.length === 2) return 'Tất cả';
  return g[0] === 2 ? 'Nữ' : 'Nam';
}

function frequency(specs) {
  const f = Array.isArray(specs) ? specs[0] : null;
  return f ? `Tối đa ${f.max_frequency} lần / ${f.interval_days} ngày` : null;
}

function parentText(v, refText, plan) {
  if (typeof v !== 'string') return null;
  if (v.startsWith('$ref:')) return refText;
  if (plan.parent_campaign && plan.parent_campaign.id === v) return `${plan.parent_campaign.name ?? ''} (ID ${v})`;
  return `ID ${v}`;
}

/** Các trường của đối tượng TẠO MỚI, dựng từ chính tham số sẽ gửi Meta. */
function createFields(cls, p, op, plan) {
  const out = [[LEVEL_NAME[cls] ?? 'Tên', p.name]];
  if (cls === 'campaign') {
    out.push(['Mục tiêu chiến dịch', label(OBJECTIVE, p.objective)]);
    if (p.buying_type) out.push(['Loại mua', label(BUYING, p.buying_type)]);
    out.push(['Ngân sách', p.daily_budget ? `${formatVnd(Number(p.daily_budget))} / ngày (ở campaign)` : 'Đặt ở từng ad set (không dùng ngân sách campaign)']);
    out.push(['Giới hạn chi tiêu campaign', p.spend_cap ? formatVnd(Number(p.spend_cap)) : 'Không đặt']);
    if (Array.isArray(p.special_ad_categories)) out.push(['Danh mục quảng cáo đặc biệt', p.special_ad_categories.length ? p.special_ad_categories.join(', ') : 'Không']);
  } else if (cls === 'adset') {
    const t = p.targeting ?? {};
    out.push(['Campaign', parentText(p.campaign_id, 'Campaign mới ở trên', plan)]);
    if (p.daily_budget) out.push(['Ngân sách ngày', formatVnd(Number(p.daily_budget))]);
    if (p.lifetime_budget) out.push(['Ngân sách trọn đời', formatVnd(Number(p.lifetime_budget))]);
    out.push(['Bắt đầu', timeOr(p.start_time, 'Ngay khi bật')]);
    out.push(['Kết thúc', timeOr(p.end_time, 'Không có ngày kết thúc')]);
    if (p.optimization_goal) out.push(['Mục tiêu hiệu quả', label(OPTIMIZATION, p.optimization_goal)]);
    if (p.destination_type) out.push(['Nơi diễn ra tương tác', label(DESTINATION, p.destination_type)]);
    if (p.billing_event) out.push(['Tính phí theo', label(BILLING, p.billing_event)]);
    if (p.bid_strategy) out.push(['Chiến lược giá thầu', label(BID, p.bid_strategy)]);
    const fq = frequency(p.frequency_control_specs);
    if (fq) out.push(['Giới hạn tần suất', fq]);
    const regions = t.geo_locations?.regions;
    if (op.display?.locations) out.push(['Vị trí', op.display.locations]);
    else if (regions) out.push(['Vị trí', `${regions.length} tỉnh / thành`]);
    if (t.age_min || t.age_max) out.push(['Độ tuổi', `${t.age_min ?? 18} – ${t.age_max ?? '65+'}`]);
    out.push(['Giới tính', genders(t.genders)]);
    if (t.targeting_automation) out.push(['Advantage+ audience', t.targeting_automation.advantage_audience ? 'Bật' : 'Tắt']);
  } else if (cls === 'creative') {
    if (p.object_story_id) out.push(['Bài viết', `Dùng bài có sẵn · ${p.object_story_id}`]);
    out.push(['Instagram', p.instagram_user_id ? `Tài khoản Instagram của Page (ID ${p.instagram_user_id})` : 'Dùng Page Facebook']);
    if (p.url_tags) out.push(['Tham số URL', p.url_tags]);
    if (p.contextual_multi_ads) out.push(['Quảng cáo nhiều nhà quảng cáo', p.contextual_multi_ads.enroll_status === 'OPT_OUT' ? 'Tắt' : 'Bật']);
  } else if (cls === 'ad') {
    out.push(['Ad set', parentText(p.adset_id, 'Ad set mới ở trên', plan)]);
    out.push(['Creative', parentText(p.creative?.creative_id, 'Creative ở trên', plan)]);
    out.push(['Theo dõi chuyển đổi', p.tracking_specs ? 'Có (mặc định của tài khoản)' : 'Không gửi']);
  }
  return out.filter(([, v]) => v !== null && v !== undefined).map(([l, v]) => ({ label: l, value: v }));
}

const UPDATE_LABEL = { status: 'Trạng thái', daily_budget: 'Ngân sách ngày', lifetime_budget: 'Ngân sách trọn đời', name: 'Tên', end_time: 'Kết thúc', start_time: 'Bắt đầu' };

/** Các trường của đối tượng ĐIỀU CHỈNH: tên (không đổi) rồi từng trường cũ → mới. */
function updateFields(cls, op) {
  const t = op.target ?? {};
  const out = [{ label: LEVEL_NAME[cls] ?? 'Tên', value: t.name ?? op.summary?.object ?? '' }];
  for (const [k, v] of Object.entries(op.params ?? {})) {
    let old = t[k];
    let nw = v;
    if (k === 'status') [old, nw] = [statusOf(old) ?? '—', statusOf(nw)];
    else if (k === 'daily_budget' || k === 'lifetime_budget') {
      const o = Number(old || 0);
      const n = Number(nw);
      const pct = o ? ` (${n >= o ? '+' : ''}${(((n - o) / o) * 100).toFixed(1).replace('.', ',')}%)` : '';
      [old, nw] = [o ? formatVnd(o) : '—', formatVnd(n) + pct];
    } else if (k === 'end_time' || k === 'start_time') [old, nw] = [timeOr(old, '—'), timeOr(nw, '—')];
    out.push({ label: UPDATE_LABEL[k] ?? k, old: old ?? '—', value: nw });
  }
  return out;
}

function fieldHtml(f) {
  const v = f.old !== undefined
    ? `<span class="old">${escapeHtml(f.old)}</span><span class="arrow">→</span><b>${escapeHtml(f.value)}</b>`
    : escapeHtml(f.value);
  return `<div class="f"><div class="fl">${escapeHtml(f.label)}</div><div class="fv${f.old !== undefined ? ' chg' : ''}">${v}</div></div>`;
}

/** Một thẻ cho một thao tác: nhãn cấp + chấm trạng thái, rồi các trường như form của Ads Manager. */
function opCard(op, n, o, isCreate, plan) {
  const cls = o.cls;
  const status = isCreate ? op.params?.status : op.params?.status ?? op.target?.status;
  const fields = isCreate ? createFields(cls, op.params ?? {}, op, plan) : updateFields(cls, op);
  const id = !isCreate && o.id ? `<div class="fid">ID ${escapeHtml(o.id)}</div>` : '';
  const note = !isCreate && op.summary?.note && !/^Δ/.test(op.summary.note) ? `<div class="op-note">${escapeHtml(op.summary.note)}</div>` : '';
  return `<div class="op">
<div class="op-h"><span class="lvl lvl-${cls}">${escapeHtml(o.level ?? 'Đối tượng')}</span>${statusDot(status)}${!isCreate ? `<span class="act">${escapeHtml(op.summary?.action ?? '')}</span>` : ''}${op.force ? '<span class="force">FORCE</span>' : ''}<span class="n">#${n}</span></div>
${fields.map(fieldHtml).join('')}${id}${note}</div>`;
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
  rows(plan).forEach((r, i) => {
    const o = splitObject(r.object);
    const sec = SECTIONS.find((s) => s.levels.includes(o.cls))?.key ?? 'other';
    out[sec][r.action === 'Tạo' ? 'create' : 'update'].push({ r, o, op: plan.ops[i] });
  });
  return out;
}

/** HTML ba phần cho trang duyệt; phần không có thao tác ghi "Không thay đổi". */
export function planHtmlSections(plan) {
  const g = planSections(plan);
  const group = (title, items, isCreate) => (items.length ? `<h3 class="grp">${title} (${items.length})</h3>${items.map(({ r, o, op }) => opCard(op, r.n, o, isCreate, plan)).join('')}` : '');
  const parent = plan.parent_campaign;
  const sec = (key, title) => {
    const { create, update } = g[key];
    const n = create.length + update.length;
    let empty = '<div class="none">Không thay đổi</div>';
    if (key === 'campaign' && !n && parent) {
      empty = `<div class="none">Không thay đổi · ad set mới thêm vào campaign có sẵn: <b>${escapeHtml(parent.name ?? '')}</b> <span class="id">ID ${escapeHtml(parent.id)}</span></div>`;
    }
    return `<section class="panel sec sec-${key}"><h2><span class="lvl lvl-${key}">${escapeHtml(title)}</span>${n ? `<span class="cnt">${n} thay đổi</span>` : ''}</h2>
${n ? group('Tạo mới', create, true) + group('Điều chỉnh', update, false) : empty}</section>`;
  };
  const other = g.other.create.length + g.other.update.length;
  return SECTIONS.map((s) => sec(s.key, s.title)).join('') + (other ? sec('other', 'Khác') : '');
}

export { STATUS_VI };
