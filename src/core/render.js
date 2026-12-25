// Trình bày plan: markdown cho Claude, HTML cho trang duyệt. Cả hai dựng từ CHÍNH bản ghi trong kho.

import { mdTable, escapeHtml, formatTimeVN, formatTimeEN } from '../format.js';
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

// Trang duyệt dùng đúng chữ tiếng Anh của Ads Manager. Giá trị lạ thì hiện nguyên mã của Meta.
const OBJECTIVE = { OUTCOME_ENGAGEMENT: 'Engagement', OUTCOME_AWARENESS: 'Awareness', OUTCOME_TRAFFIC: 'Traffic', OUTCOME_LEADS: 'Leads', OUTCOME_SALES: 'Sales', OUTCOME_APP_PROMOTION: 'App promotion' };
const OPTIMIZATION = { POST_ENGAGEMENT: 'Maximize engagement with a post', REACH: 'Maximize reach of ads', IMPRESSIONS: 'Maximize number of impressions', LINK_CLICKS: 'Maximize number of link clicks', THRUPLAY: 'Maximize ThruPlay views', LANDING_PAGE_VIEWS: 'Maximize number of landing page views' };
const BILLING = { IMPRESSIONS: 'Impression', LINK_CLICKS: 'Link click (CPC)', THRUPLAY: 'ThruPlay' };
const BID = { LOWEST_COST_WITHOUT_CAP: 'Highest volume', LOWEST_COST_WITH_BID_CAP: 'Bid cap', COST_CAP: 'Cost per result goal' };
const DESTINATION = { ON_POST: 'On your ad', WEBSITE: 'Website', MESSENGER: 'Messenger' };
const BUYING = { AUCTION: 'Auction', RESERVED: 'Reservation' };
const LEVEL_NAME = { campaign: 'Campaign name', adset: 'Ad set name', creative: 'Creative name', ad: 'Ad name', other: 'Name' };
// Hành động của thao tác điều chỉnh (op.summary.action do plan_* ghi bằng tiếng Việt cho Claude).
const ACTION_EN = { 'Đổi ngân sách ngày': 'Edit daily budget', Bật: 'Turn on', Tắt: 'Turn off', 'Đổi tên': 'Rename' };
const NOTE_EN = { 'đã ở trạng thái này': 'Already in this status' };

const label = (map, v) => (v === undefined || v === null || v === '' ? '—' : map[v] ?? String(v));
const statusOf = (v) => (v === 'ACTIVE' ? 'Active' : v === 'PAUSED' ? 'Paused' : v ? String(v) : null);

/** Chấm trạng thái: xanh = Active, xám = Paused (và trạng thái khác). */
function statusDot(v) {
  const t = statusOf(v);
  return t ? `<span class="stt ${v === 'ACTIVE' ? 'stt-on' : 'stt-off'}"><i></i>${escapeHtml(t)}</span>` : '';
}

function timeOr(v, empty) {
  return v ? formatTimeEN(v) : empty;
}

function genders(g) {
  if (!Array.isArray(g) || !g.length || g.length === 2) return 'All genders';
  return g[0] === 2 ? 'Women' : 'Men';
}

function frequency(specs) {
  const f = Array.isArray(specs) ? specs[0] : null;
  return f ? `${f.max_frequency} impressions every ${f.interval_days} days` : null;
}

function parentText(v, refText, plan) {
  if (typeof v !== 'string') return null;
  if (v.startsWith('$ref:')) return refText;
  if (plan.parent_campaign && plan.parent_campaign.id === v) return `${plan.parent_campaign.name ?? ''} (ID ${v})`;
  return `ID ${v}`;
}

/** Các trường của đối tượng TẠO MỚI, dựng từ chính tham số sẽ gửi Meta. */
function createFields(cls, p, op, plan) {
  const out = [[LEVEL_NAME[cls] ?? 'Name', p.name]];
  if (cls === 'campaign') {
    out.push(['Campaign objective', label(OBJECTIVE, p.objective)]);
    if (p.buying_type) out.push(['Buying type', label(BUYING, p.buying_type)]);
    out.push(['Budget', p.daily_budget ? `Advantage+ campaign budget · ${formatVnd(Number(p.daily_budget))} daily` : 'Ad set budget (Advantage+ campaign budget off)']);
    out.push(['Campaign spending limit', Number(p.spend_cap) > 0 ? formatVnd(Number(p.spend_cap)) : 'None']);
    if (Array.isArray(p.special_ad_categories)) out.push(['Special ad categories', p.special_ad_categories.length ? p.special_ad_categories.join(', ') : 'None']);
  } else if (cls === 'adset') {
    const t = p.targeting ?? {};
    out.push(['Campaign', parentText(p.campaign_id, 'New campaign above', plan)]);
    if (p.daily_budget) out.push(['Daily budget', formatVnd(Number(p.daily_budget))]);
    if (p.lifetime_budget) out.push(['Lifetime budget', formatVnd(Number(p.lifetime_budget))]);
    out.push(['Start date', timeOr(p.start_time, 'When turned on')]);
    out.push(['End date', timeOr(p.end_time, 'No end date')]);
    if (p.optimization_goal) out.push(['Performance goal', label(OPTIMIZATION, p.optimization_goal)]);
    if (p.destination_type) out.push(['Conversion location', label(DESTINATION, p.destination_type)]);
    if (p.billing_event) out.push(['When you are charged', label(BILLING, p.billing_event)]);
    if (p.bid_strategy) out.push(['Bid strategy', label(BID, p.bid_strategy)]);
    const fq = frequency(p.frequency_control_specs);
    if (fq) out.push(['Frequency cap', fq]);
    const regions = t.geo_locations?.regions;
    if (op.display?.locations) out.push(['Locations', op.display.locations]);
    else if (regions) out.push(['Locations', `${regions.length} regions`]);
    if (t.age_min || t.age_max) out.push(['Age', `${t.age_min ?? 18} - ${t.age_max ?? '65+'}`]);
    out.push(['Gender', genders(t.genders)]);
    if (t.targeting_automation) out.push(['Advantage+ audience', t.targeting_automation.advantage_audience ? 'On' : 'Off']);
  } else if (cls === 'creative') {
    if (p.object_story_id) out.push(['Ad creative', `Use existing post · ${p.object_story_id}`]);
    out.push(['Instagram account', p.instagram_user_id ? `Page's Instagram account (ID ${p.instagram_user_id})` : 'Use Facebook Page']);
    if (p.url_tags) out.push(['URL parameters', p.url_tags]);
    if (p.contextual_multi_ads) out.push(['Multi-advertiser ads', p.contextual_multi_ads.enroll_status === 'OPT_OUT' ? 'Off' : 'On']);
  } else if (cls === 'ad') {
    out.push(['Ad set', parentText(p.adset_id, 'New ad set above', plan)]);
    out.push(['Creative', parentText(p.creative?.creative_id, 'Creative above', plan)]);
    out.push(['Tracking', p.tracking_specs ? 'Account default' : 'Not set']);
  }
  return out.filter(([, v]) => v !== null && v !== undefined).map(([l, v]) => ({ label: l, value: v }));
}

const UPDATE_LABEL = { status: 'Status', daily_budget: 'Daily budget', lifetime_budget: 'Lifetime budget', name: 'Name', end_time: 'End date', start_time: 'Start date' };

/** Các trường của đối tượng ĐIỀU CHỈNH: tên (không đổi) rồi từng trường cũ → mới. */
function updateFields(cls, op) {
  const t = op.target ?? {};
  const out = [{ label: LEVEL_NAME[cls] ?? 'Name', value: t.name ?? op.summary?.object ?? '' }];
  for (const [k, v] of Object.entries(op.params ?? {})) {
    let old = t[k];
    let nw = v;
    if (k === 'status') [old, nw] = [statusOf(old) ?? '—', statusOf(nw)];
    else if (k === 'daily_budget' || k === 'lifetime_budget') {
      const o = Number(old || 0);
      const n = Number(nw);
      const pct = o ? ` (${n >= o ? '+' : ''}${(((n - o) / o) * 100).toFixed(1)}%)` : '';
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
  const note = !isCreate && op.summary?.note && !/^Δ/.test(op.summary.note) ? `<div class="op-note">${escapeHtml(NOTE_EN[op.summary.note] ?? op.summary.note)}</div>` : '';
  return `<div class="op">
<div class="op-h"><span class="lvl lvl-${cls}">${escapeHtml(o.level ?? 'Object')}</span>${statusDot(status)}${!isCreate ? `<span class="act">${escapeHtml(ACTION_EN[op.summary?.action] ?? op.summary?.action ?? '')}</span>` : ''}${op.force ? '<span class="force">FORCE</span>' : ''}<span class="n">#${n}</span></div>
${fields.map(fieldHtml).join('')}${id}${note}</div>`;
}

const COUNT_NOUN = { campaign: ['campaign', 'campaigns'], adset: ['ad set', 'ad sets'], ad: ['ad', 'ads'] };
const FIELD_EN = { status: 'status', daily_budget: 'daily budget', lifetime_budget: 'lifetime budget', name: 'name', end_time: 'end date', start_time: 'start date' };

/**
 * Một dòng tóm tắt bằng tiếng Anh cho phần Summary, dựng từ các thao tác (không dùng plan.description vì đó là tiếng Việt cho Claude).
 * Ví dụ "New: 1 campaign, 1 ad set, 1 ad" hoặc "Edited: 1 ad set (daily budget)". Creative đi kèm ad nên không đếm riêng.
 */
export function planHeadline(plan) {
  const g = planSections(plan);
  const count = (kind) =>
    Object.keys(COUNT_NOUN)
      .map((k) => [k, g[k][kind].filter(({ o }) => o.cls === k).length])
      .filter(([, n]) => n)
      .map(([k, n]) => `${n} ${COUNT_NOUN[k][n === 1 ? 0 : 1]}`);
  const fields = [...new Set(plan.ops.filter((op) => op.target).flatMap((op) => Object.keys(op.params ?? {}).map((k) => FIELD_EN[k] ?? k)))];
  const parts = [];
  const created = count('create');
  const edited = count('update');
  if (created.length) parts.push(`New: ${created.join(', ')}`);
  if (edited.length) parts.push(`Edited: ${edited.join(', ')}${fields.length ? ` (${fields.join(', ')})` : ''}`);
  return parts.join(' · ') || `${plan.ops.length} changes`;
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
    ? `<div class="kv"><span>Budget row</span><b>${escapeHtml(b.name ?? '')}</b>
<span>Initial</span><b>${vnd(b.initial)}</b><span>Adjusted</span><b>${vnd(b.adjusted)}</b><span>Additional</span><b>${vnd(b.additional)}</b><span>Total</span><b>${vnd(b.total)}</b></div>`
    : '<div class="soft">No budget found in the budget sheet.</div>';
  const acct = account?.id
    ? `<div class="kv"><span>Name</span><b>${escapeHtml(account.name ?? '(name unavailable)')}</b><span>ID</span><code>act_${escapeHtml(account.id)}</code></div>`
    : '<div class="soft">Could not load the ad account.</div>';
  const pg = plan.page?.id
    ? `<div class="kv"><span>Name</span><b>${escapeHtml(plan.page.name ?? '(name unavailable)')}</b><span>ID</span><code>${escapeHtml(plan.page.id)}</code></div>`
    : '<div class="none">No new post in this plan.</div>';
  return `<section class="panel info info-budget"><h2>Budget</h2>${budget}</section>
<section class="panel info info-account"><h2>Ad account</h2>${acct}</section>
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
    let empty = '<div class="none">No changes</div>';
    if (key === 'campaign' && !n && parent) {
      // Campaign có sẵn: cùng kiểu thẻ như tạo mới, nhãn "Already exists", không gửi gì lên Meta ở cấp này.
      const fields = createFields('campaign', parent, {}, plan).filter((f) => f.value !== '—');
      empty = `<h3 class="grp">Already exists (1)</h3><div class="op op-exist">
<div class="op-h"><span class="lvl lvl-campaign">Campaign</span>${statusDot(parent.status ?? parent.effective_status)}<span class="act">No changes</span></div>
${fields.map(fieldHtml).join('')}<div class="fid">ID ${escapeHtml(parent.id)} · the new ad set will be added to this campaign</div></div>`;
    }
    return `<section class="panel sec sec-${key}"><h2><span class="lvl lvl-${key}">${escapeHtml(title)}</span>${n ? `<span class="cnt">${n} ${n === 1 ? 'change' : 'changes'}</span>` : ''}</h2>
${n ? group('New', create, true) + group('Edited', update, false) : empty}</section>`;
  };
  const other = g.other.create.length + g.other.update.length;
  return SECTIONS.map((s) => sec(s.key, s.title)).join('') + (other ? sec('other', 'Other') : '');
}

// Trạng thái plan trên trang duyệt (tiếng Anh như Ads Manager).
const STATUS_EN = {
  pending_approval: 'Pending approval',
  approved: 'Approved, not run',
  applying: 'Publishing',
  done: 'Published',
  stopped: 'Stopped partway',
  rejected: 'Rejected',
  expired: 'Expired',
};

export { STATUS_VI, STATUS_EN };
