// Trình bày plan: markdown cho Claude, HTML cho trang duyệt. Cả hai dựng từ CHÍNH bản ghi trong kho.

import { mdTable, escapeHtml, formatTimeVN, formatTimeEN } from '../format.js';
import { formatVnd } from '../guard/index.js';
import { budgetState, budgetIssues } from '../budget.js';
import { effectiveStatus, sheetOpsOf, metaOpsOf } from './plans.js';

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
    return { n: i + 1, action: s.action, object: s.object, field: s.field, old: s.old, new: s.new, note: s.note ?? '' };
  });
}

export function approveUrl(cfg, planId) {
  return `${cfg.publicUrl}/approve/${encodeURIComponent(planId)}`;
}

/**
 * Kết quả plan cho Claude. Plan đang chờ duyệt: bản GỌN (chi tiết từng trường đã có trên trang duyệt, Claude không chép lại):
 * mô tả, số thao tác mỗi phần, thay đổi chính, ngân sách một dòng, cảnh báo, rồi link duyệt ở dòng cuối.
 * Plan đã duyệt / đã chạy / bị từ chối (get_plan): bản đầy đủ kèm kết quả.
 */
export function planMarkdown(plan, cfg, now = Date.now()) {
  const st = effectiveStatus(plan, now);
  if (st === 'pending_approval') return planMarkdownShort(plan, cfg);
  const lines = [
    `**PLAN ${plan.plan_id}**: ${plan.description}`,
    `Trạng thái: **${STATUS_VI[st] ?? st}** · hết hạn ${formatTimeVN(plan.expires_at)} · ${plan.ops.length} thao tác · tiền VND (1 đơn vị API = 1 ₫)`,
  ];
  const g = planSections(plan);
  for (const sec of [...SECTIONS, { key: 'other', title: sheetOpsOf(plan).length ? 'Sheet ngân sách' : 'Khác' }]) {
    if (plan.kind === 'sheet' && sec.key !== 'other') continue;
    const items = [...g[sec.key].create, ...g[sec.key].update].map(({ r }) => ({ ...r, action: r.action === 'Tạo' ? 'Tạo mới' : `Điều chỉnh: ${r.action}` }));
    if (sec.key === 'other' && !items.length) continue;
    lines.push('', `**${sec.title}**`);
    if (items.length) lines.push(mdTable(items, COLS));
    else lines.push(sec.key === 'campaign' && plan.parent_campaign ? `Không thay đổi · thêm vào campaign có sẵn "${plan.parent_campaign.name ?? ''}" (${plan.parent_campaign.id})` : 'Không thay đổi');
  }
  const budgets = budgetsOf(plan);
  if (budgets.length) lines.push('', ...budgets.map((b) => `- ${budgetMarkdown(b)}`));
  if (plan.warnings?.length) lines.push('', ...plan.warnings.map((w) => `⚠️ ${w}`));
  if (plan.notes?.length) lines.push('', 'Mặc định đã áp theo rule (chỉ thông báo):', ...plan.notes.map((n) => `- ℹ️ ${n}`));
  if (plan.approval) lines.push('', `Duyệt bởi ${plan.approval.by} lúc ${formatTimeVN(plan.approval.at)}.`);
  if (plan.result) lines.push('', `Kết quả: \`${JSON.stringify(plan.result)}\``);
  return lines.join('\n');
}

/** Tổng trước → sau so với trần của plan ghi sheet, mỗi loại trần một dòng. */
function sheetTotalsVi(plan) {
  const t = plan.sheet?.totals;
  const c = plan.sheet?.caps ?? {};
  if (!t) return [];
  const line = (name, [a, b], cap) => (a === b ? null : `${name}: ${formatVnd(a)} → ${formatVnd(b)} / trần ${cap === null || cap === undefined ? 'chưa khai báo' : formatVnd(cap)}`);
  return [line('Đã phân bổ (initial + adjusted)', t.pool, c.initial), line('Đã bổ sung (additional)', t.additional, c.additional)].filter(Boolean);
}

/** Trang duyệt của plan ghi sheet ngân sách: bảng ô sẽ ghi (dòng, cột, cũ → mới) và tổng so với trần. */
export function sheetPlanHtml(plan) {
  const t = plan.sheet?.totals;
  const c = plan.sheet?.caps ?? {};
  const cap = (v) => (v === null || v === undefined ? 'Not set' : escapeHtml(formatVnd(v)));
  const tot = t
    ? `<div class="kv"><span>Allocated (initial + adjusted)</span><b>${escapeHtml(formatVnd(t.pool[0]))} → ${escapeHtml(formatVnd(t.pool[1]))}</b><span>Initial cap</span><b>${cap(c.initial)}</b>
<span>Additional</span><b>${escapeHtml(formatVnd(t.additional[0]))} → ${escapeHtml(formatVnd(t.additional[1]))}</b><span>Additional cap</span><b>${cap(c.additional)}</b></div>`
    : '';
  const cells = sheetOpsOf(plan);
  const body = cells
    .map((op) => {
      const p = op.params;
      const d = p.new - p.old;
      return `<tr><td class="r">${escapeHtml(p.row)}</td><td>${escapeHtml(String(op.summary?.object ?? '').replace(/^Dòng \d+ /, '').replace(/^"|"$/g, ''))}</td><td><code>${escapeHtml(p.column)}</code></td><td class="r">${escapeHtml(formatVnd(p.old))}</td><td class="r chg">${escapeHtml(formatVnd(p.new))}</td><td class="r">${d > 0 ? '+' : ''}${escapeHtml(formatVnd(d))}</td></tr>`;
    })
    .join('');
  return `<section class="panel info info-sheet"><h2>Budget sheet · tab ${escapeHtml(plan.sheet?.tab ?? '')}</h2>${tot}</section>
<section class="panel sheet-ops"><h2>${cells.length} ${cells.length === 1 ? 'cell' : 'cells'} to write</h2><div class="tw"><table class="st"><thead><tr><th>Row</th><th>Line</th><th>Column</th><th>Old</th><th>New</th><th>Δ</th></tr></thead><tbody>${body}</tbody></table></div>
<div class="soft">Before writing, the server re-reads the sheet and stops without writing anything if any of these cells or rows changed.${cells.length < plan.ops.length ? ' The sheet is written first; the Meta changes below run only after it succeeds.' : ''}</div></section>`;
}

/** Bản gọn của plan chờ duyệt. Link duyệt luôn ở dòng cuối, nổi bật; Claude chép nguyên dòng này xuống cuối câu trả lời. */
function planMarkdownShort(plan, cfg) {
  const sheetN = sheetOpsOf(plan).length;
  const metaN = plan.ops.length - sheetN;
  const g = planSections({ ...plan, ops: metaOpsOf(plan) });
  const parts = [];
  for (const sec of [...SECTIONS, { key: 'other', title: 'Khác' }]) {
    const c = g[sec.key].create.length;
    const u = g[sec.key].update.length;
    if (!c && !u) {
      if (sec.key === 'campaign' && plan.parent_campaign) parts.push(plan.parent_campaigns?.length > 1 ? `${plan.parent_campaigns.length} campaign có sẵn` : `Campaign có sẵn "${plan.parent_campaign.name ?? ''}"`);
      continue;
    }
    parts.push(`${sec.title} ${[c ? `tạo mới ${c}` : '', u ? `điều chỉnh ${u}` : ''].filter(Boolean).join(', ')}`);
  }
  if (!metaN) parts.length = 0;
  if (sheetN) parts.unshift(`Sheet ngân sách ghi ${sheetN} ô (tab ${plan.sheet?.tab ?? '?'})`);
  const lines = [`**PLAN ${plan.plan_id}**: ${plan.description}`, `Chờ duyệt · ${plan.ops.length} thao tác: ${parts.join(' · ')}`];
  if (sheetN) lines.push(...sheetTotalsVi(plan));
  const sum = planSummary(plan);
  if (sum && plan.ops.some((o) => o.summary?.action !== 'Tạo')) lines.push(`Thay đổi: ${sum}`);
  for (const b of budgetsOf(plan)) lines.push(budgetShort(b));
  if (plan.warnings?.length) lines.push(...plan.warnings.map((w) => `⚠️ ${w}`));
  lines.push(
    '',
    `Chi tiết từng trường (cũ → mới, mặc định đã áp) nằm trên trang duyệt, không chép lại. ${sheetN && metaN ? 'Một link cho cả yêu cầu: chưa ghi gì vào sheet, chưa gửi gì lên Meta; người dùng bấm "Duyệt và chạy" thì server ghi sheet trước rồi gửi Meta.' : sheetN ? 'Chưa ghi gì vào sheet; người dùng bấm "Duyệt và chạy" thì server ghi luôn.' : 'Chưa có gì được gửi lên Meta; người dùng bấm "Duyệt và chạy" thì server chạy luôn.'}`,
    '',
    '---',
    `**👉 LINK DUYỆT (HẾT HẠN ${formatTimeVN(plan.expires_at).toUpperCase()}): ${approveUrl(cfg, plan.plan_id)}**`
  );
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
const DESTINATION = { ON_POST: 'On your ad', ON_VIDEO: 'On your ad (video plays)', WEBSITE: 'Website', MESSENGER: 'Messenger' };
const BUYING = { AUCTION: 'Auction', RESERVED: 'Reservation' };
const LEVEL_NAME = { campaign: 'Campaign name', adset: 'Ad set name', creative: 'Creative name', ad: 'Ad name', other: 'Name' };
// Hành động của thao tác điều chỉnh (op.summary.action do plan_* ghi bằng tiếng Việt cho Claude).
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
  const parent = [plan.parent_campaign, ...(plan.parent_campaigns ?? [])].find((p) => p && p.id === v);
  if (parent) return `${parent.name ?? ''} (ID ${v})`;
  return `ID ${v}`;
}

/** Các trường của đối tượng TẠO MỚI, dựng từ chính tham số sẽ gửi Meta. */
function createFields(cls, p, op, plan, creative = null) {
  const out = [[LEVEL_NAME[cls] ?? 'Name', p.name]];
  if (cls === 'campaign') {
    out.push(['Campaign objective', label(OBJECTIVE, p.objective)]);
    if (p.buying_type) out.push(['Buying type', label(BUYING, p.buying_type)]);
    const liveDest = p.promoted_object?.live_video_destination;
    if (liveDest) out.push(['Live video ad', `On · live location ${liveDest === 'FACEBOOK' ? 'Facebook' : liveDest}`]);
    out.push(['Budget', p.daily_budget ? `Advantage+ campaign budget · ${formatVnd(Number(p.daily_budget))} daily` : 'Ad set budget (Advantage+ campaign budget off)']);
    out.push(['Campaign spending limit', Number(p.spend_cap) > 0 ? formatVnd(Number(p.spend_cap)) : 'None']);
    if (Array.isArray(p.special_ad_categories)) out.push(['Special ad categories', p.special_ad_categories.length ? p.special_ad_categories.join(', ') : 'None']);
  } else if (cls === 'adset') {
    const t = p.targeting ?? {};
    out.push(['Campaign', parentText(p.campaign_id, 'New campaign above', plan)]);
    if (p.daily_budget) out.push(['Daily budget', formatVnd(Number(p.daily_budget))]);
    if (p.lifetime_budget) out.push(['Lifetime budget', formatVnd(Number(p.lifetime_budget))]);
    const liveType = p.live_video_ad_campaign_config?.live_video_ad_type;
    if (liveType) out.push(['Live video', liveType === 'CURRENT_LIVE' ? 'Current live video' : liveType]);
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
    out.push(['Placements', Array.isArray(t.publisher_platforms) ? `Manual placements · ${t.publisher_platforms.map((pf) => {
      const pos = t[`${pf}_positions`];
      const name = { facebook: 'Facebook', instagram: 'Instagram', messenger: 'Messenger', audience_network: 'Audience Network' }[pf] ?? pf;
      return pos ? `${name} (${pos.join(', ')})` : name;
    }).join(', ')}` : 'Advantage+ placements']);
    if (cls === 'adset' && p.regional_regulation_identities) {
      const label = op?.display?.transparency;
      out.push(['Ad transparency', `Advertiser: ${label ?? Object.values(p.regional_regulation_identities)[0]}${p.regional_regulation_identities.universal_payer && p.regional_regulation_identities.universal_payer !== p.regional_regulation_identities.universal_beneficiary ? ' · payer khác advertiser' : ''}${Array.isArray(p.regional_regulated_categories) ? ` · ${p.regional_regulated_categories.join(', ')}` : ''}`]);
    }
  } else if (cls === 'creative') {
    if (p.object_story_id) out.push(['Ad creative', `Use existing post · ${p.object_story_id}`]);
    out.push(['Instagram account', p.instagram_user_id ? `Page's Instagram account (ID ${p.instagram_user_id})` : 'Use Facebook Page']);
    if (p.url_tags) out.push(['URL parameters', p.url_tags]);
    if (p.contextual_multi_ads) out.push(['Multi-advertiser ads', p.contextual_multi_ads.enroll_status === 'OPT_OUT' ? 'Off' : 'On']);
  } else if (cls === 'ad') {
    // Ad và creative tạo cùng lúc hiện chung một thẻ, theo thứ tự màn hình ad của Ads Manager:
    // Ad name → Identity (Facebook Page, Instagram account) → Ad setup → Ad creative → Multi-advertiser ads → Tracking.
    const c = creative ?? {};
    if (creative) {
      const pageId = c.object_story_id ? String(c.object_story_id).split('_')[0] : null;
      const page = [plan.page, ...(plan.pages ?? [])].find((p) => p?.id && p.id === pageId) ?? null;
      if (pageId) out.push(['Facebook Page', page?.name ? `${page.name} (ID ${pageId})` : `ID ${pageId}`]);
      out.push(['Instagram account', c.instagram_user_id ? `Page's Instagram account (ID ${c.instagram_user_id})` : 'Use Facebook Page']);
      if (c.object_story_id) {
        out.push(['Ad setup', 'Use existing post']);
        out.push(['Post', c.object_story_id]);
      }
      if (c.contextual_multi_ads) out.push(['Multi-advertiser ads', c.contextual_multi_ads.enroll_status === 'OPT_OUT' ? 'Off' : 'On']);
      out.push(['URL parameters', c.url_tags ?? 'None']);
    } else {
      out.push(['Creative', parentText(p.creative?.creative_id, 'Creative above', plan)]);
    }
    out.push(['Tracking', p.tracking_specs ? 'Account default' : 'Not set']);
  }
  return out.filter(([, v]) => v !== null && v !== undefined).map(([l, v]) => ({ label: l, value: v }));
}

const UPDATE_LABEL = { spend_cap: 'Campaign spending limit', status: 'Status', daily_budget: 'Daily budget', lifetime_budget: 'Lifetime budget', name: 'Name', end_time: 'End date', start_time: 'Start date' };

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
    } else if (k === 'spend_cap') [old, nw] = [Number(old) > 0 ? formatVnd(Number(old)) : 'None', formatVnd(Number(nw))];
    else if (k === 'end_time' || k === 'start_time') [old, nw] = [timeOr(old, '—'), timeOr(nw, '—')];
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
function opCard(op, n, o, isCreate, plan, creative = null) {
  const cls = o.cls;
  const status = isCreate ? op.params?.status : op.params?.status ?? op.target?.status;
  const fields = isCreate ? createFields(cls, op.params ?? {}, op, plan, creative?.op.params ?? null) : updateFields(cls, op);
  const id = !isCreate && o.id ? `<div class="fid">ID ${escapeHtml(o.id)}</div>` : '';
  const note = !isCreate && op.summary?.note && !/^Δ/.test(op.summary.note) ? `<div class="op-note">${escapeHtml(NOTE_EN[op.summary.note] ?? op.summary.note)}</div>` : '';
  return `<div class="op">
<div class="op-h">${status ? statusDot(status) : `<span class="lvl lvl-${cls}">${escapeHtml(o.level ?? 'Object')}</span>`}</div>
${fields.map(fieldHtml).join('')}${id}${note}</div>`;
}

const COUNT_NOUN = { campaign: ['campaign', 'campaigns'], adset: ['ad set', 'ad sets'], ad: ['ad', 'ads'] };
const FIELD_EN = { spend_cap: 'campaign spending limit', status: 'status', daily_budget: 'daily budget', lifetime_budget: 'lifetime budget', name: 'name', end_time: 'end date', start_time: 'start date' };

/**
 * Một dòng tóm tắt bằng tiếng Anh cho phần Summary, dựng từ các thao tác (không dùng plan.description vì đó là tiếng Việt cho Claude).
 * Ví dụ "New: 1 campaign, 1 ad set, 1 ad" hoặc "Edited: 1 ad set (daily budget)". Creative đi kèm ad nên không đếm riêng.
 */
export function planHeadline(plan) {
  if (plan.kind === 'sheet') return `Update ${plan.ops.length} budget ${plan.ops.length === 1 ? 'cell' : 'cells'} in tab ${plan.sheet?.tab ?? '?'}`;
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

// ---------- ngân sách từ file ngân sách ----------
const BUDGET_REASON_EN = {
  no_tab: 'no tab for this month',
  no_row: 'no matching row',
  ambiguous: 'more than one matching row',
  bad_name: 'campaign name cannot be matched',
  missing_columns: 'the sheet is missing columns',
  unavailable: 'the budget sheet could not be read',
};

/** plan.budgets (mới) hoặc plan.budget (bản cũ, một dòng). */
function budgetsOf(plan) {
  if (Array.isArray(plan.budgets)) return plan.budgets;
  return plan.budget ? [{ found: true, campaign: plan.budget.name, ...plan.budget }] : [];
}

// Tiêu đề nhóm phía trên thẻ ngân sách: [chữ, mức màu]. Mức: '' (xám) | warn (vàng).
const BUDGET_HEAD = {
  missing: ['No budget found', 'warn'],
  unavailable: ['Sheet unavailable', 'warn'],
  duplicate: ['Duplicate budget rows', 'warn'],
};

/**
 * Câu trạng thái ở đầu thẻ ngân sách: đúng một câu, chấm màu theo mức nặng nhất (như Delivery của Ads Manager). Chỉ hiển thị, không chặn.
 *   Eligible · Eligible with only 8% of the budget left · Eligible but projected to spend … by month end, above the total budget
 *   Not eligible due to spending … over the total budget · Not eligible due to a total budget of 0 ₫
 */
function budgetSentence(b) {
  const issues = budgetIssues(b);
  const bad = issues.find((i) => i.level === 'bad');
  let text;
  let level = 'ok';
  if (bad) {
    level = 'bad';
    text = bad.code === 'over' ? `Not eligible due to spending ${formatVnd(b.spent - b.total)} over the total budget` : `Not eligible due to a total budget of ${formatVnd(b.total)}`;
  } else if (issues.length) {
    level = 'warn';
    const low = issues.find((i) => i.code === 'low');
    const proj = issues.find((i) => i.code === 'projected_over');
    const projText = proj ? `projected to spend ${formatVnd(proj.projected)} by month end${proj.ifOn ? ' if the new ad sets are turned on' : ''}, above the total budget` : '';
    text = low
      ? `Eligible with only ${Math.max(low.pct, 0)}% of the budget left${proj ? ` and ${projText}` : ''}`
      : `Eligible but ${projText}`;
  } else text = 'Eligible';
  return `<div class="bst bst-${level}"><i></i>${escapeHtml(text)}</div>`;
}

/** Ngân sách từ sheet của một campaign: thẻ đứng đầu khung campaign, trước thẻ cài đặt campaign. withName khi không gắn được vào campaign nào. */
function budgetHtml(b, withName = false) {
  const vnd = (v) => escapeHtml(formatVnd(v));
  const [headText, level] = BUDGET_HEAD[budgetState(b)] ?? ['Budget found', ''];
  const grp = `<h3 class="grp${level ? ` grp-${level}` : ''}">${headText}</h3>`;
  const name = withName ? `<div class="bname">${escapeHtml(b.campaign ?? '')}</div>` : '';
  if (!b.found) {
    const confirmed = b.confirmed ? '<div class="soft">Creating anyway: confirmed by the requester. No spending limit is set.</div>' : '';
    return `${grp}<div class="op op-budget">${name}<div class="soft">No budget found in the budget sheet${BUDGET_REASON_EN[b.reason] ? ` (${BUDGET_REASON_EN[b.reason]})` : ''}.</div>${confirmed}</div>`;
  }
  const na = (v) => (v === null || v === undefined ? 'Unavailable' : vnd(v));
  // Câu trạng thái đứng đầu thẻ, cùng chỗ với chấm trạng thái của thẻ Campaign / Ad set / Ad.
  return `${grp}<div class="op op-budget">${budgetSentence(b)}${name}<div class="kv">
<span>Total budget</span><b>${b.total_before !== undefined && b.total_before !== b.total ? `${vnd(b.total_before)} → <span class="chg">${vnd(b.total)}</span> <span class="soft">(after the sheet update)</span>` : vnd(b.total)}</b>
<span>Spent this month</span><b>${na(b.spent)}</b>
<span>Remaining</span><b class="${b.remaining < 0 ? 'neg' : ''}">${na(b.remaining)}</b></div></div>`;
}

/** Một dòng tiếng Việt cho Claude (read_budget và bảng plan). */
export function budgetMarkdown(b) {
  if (!b.found) return `Ngân sách ${b.campaign}: KHÔNG tìm thấy dòng ngân sách. ${b.detail ?? ''}`.trim();
  const st = budgetIssues(b).map((i) => ({ used_up: ' · ⚠️ TỔNG ≤ 0, kiểm tra lại sheet', over: ' · ⚠️ ĐÃ CHI VƯỢT TỔNG', projected_over: ' · ⚠️ DỰ KIẾN VƯỢT TỔNG', low: ` · ⚠️ GẦN HẾT NGÂN SÁCH (còn ${i.pct}%)` })[i.code]).join('');
  const many = (b.campaigns ?? []).length > 1 ? ` · ${b.campaigns.length} campaign cùng dòng` : '';
  const p = b.projection;
  const proj = p ? ` · còn ${p.daysLeft} ngày, ngân sách ngày đang bật ${formatVnd(p.activeAfter)}, dự kiến chi đến cuối tháng ${formatVnd(p.projected)}${p.projectedIfOn !== null ? ` (tính cả ad set mới: ${formatVnd(p.projectedIfOn)})` : ''}` : '';
  return `Ngân sách ${b.campaign} (tab ${b.tab}, dòng ${b.row}): tổng ${formatVnd(b.total)} = ban đầu ${formatVnd(b.initial)} + điều chỉnh ${formatVnd(b.adjusted)} + bổ sung ${formatVnd(b.additional)}` +
    (b.spent === null ? ' · chưa đọc được số đã chi' : ` · đã chi trong tháng ${formatVnd(b.spent)} · còn ${formatVnd(b.remaining)}`) + many + proj + st + capLines(b);
}

/** Campaign spending limit hiện tại của từng camp cùng dòng (đọc từ Meta lúc gọi, không cần lập plan). */
function capLines(b) {
  const camps = b.campaigns ?? [];
  if (!camps.length) return '';
  const cap = (c) => (c.spend_cap === undefined ? 'chưa đọc được' : c.spend_cap > 0 ? formatVnd(c.spend_cap) : 'chưa đặt');
  const st = (c) => (c.status === 'ACTIVE' ? 'đang bật' : c.status ? 'đang tắt' : 'chưa rõ trạng thái');
  return '\nSpending limit hiện tại:\n' + camps.map((c) => `- ${c.name ?? `campaign ${c.id}`} (ID ${c.id}, ${st(c)}): limit ${cap(c)}${c.spent === undefined ? '' : ` · đã chi ${formatVnd(c.spent)}`}`).join('\n');
}

/** Một dòng ngắn cho bản gọn của plan: còn / tổng và cảnh báo. */
export function budgetShort(b) {
  if (!b.found) return `Ngân sách ${b.campaign}: không tìm thấy dòng trên sheet${b.confirmed ? ' (người yêu cầu đã xác nhận tạo tiếp)' : ''}`;
  const st = budgetIssues(b).map((i) => ({ used_up: ' · ⚠️ TỔNG ≤ 0', over: ' · ⚠️ ĐÃ CHI VƯỢT TỔNG', projected_over: ' · ⚠️ DỰ KIẾN VƯỢT TỔNG', low: ` · ⚠️ CÒN ${i.pct}%` })[i.code]).join('');
  const left = b.remaining === null || b.remaining === undefined ? 'chưa đọc được số đã chi' : `còn ${formatVnd(b.remaining)}`;
  const tot = b.total_before !== undefined && b.total_before !== b.total ? `${formatVnd(b.total_before)} → ${formatVnd(b.total)} sau khi ghi sheet` : formatVnd(b.total);
  return `Ngân sách ${b.campaign}: ${left} / tổng ${tot}${st}`;
}

/**
 * Phần đầu chung của mọi link duyệt (dưới Summary): tài khoản quảng cáo.
 * account = { name, id } do trang duyệt đọc lúc mở (ID tài khoản chỉ hiện trên trang đã đăng nhập, không vào markdown cho Claude).
 * Ngân sách nằm trong khung từng campaign (planHtmlSections); Page nằm ở thẻ Ad.
 */
export function planHtmlInfo(plan, account) {
  const acct = account?.id
    ? `<div class="kv"><span>Name</span><b>${escapeHtml(account.name ?? '(name unavailable)')}</b><span>ID</span><code>act_${escapeHtml(account.id)}</code></div>`
    : '<div class="soft">Could not load the ad account.</div>';
  return `<section class="panel info info-account"><h2>Ad account</h2>${acct}</section>`;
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

/**
 * Dựng cây Campaign → Ad set → Ad từ các thao tác của plan, như màn hình setup của Ads Manager.
 * Nối bằng $ref (đối tượng tạo trong cùng plan) hoặc ID cha (campaign_id / adset_id trong tham số hoặc ảnh chụp đối tượng lúc lập plan).
 * Cha không nằm trong plan thì thêm nút "Already exists" (không gửi gì lên Meta ở cấp đó).
 */
export function planTree(plan) {
  const existing = new Map();
  const remember = (c) => c?.id && existing.set(String(c.id), c);
  remember(plan.parent_campaign);
  for (const p of plan.parent_campaigns ?? []) remember(p);
  for (const op of plan.ops) remember(op.display?.parent_campaign);

  const camps = new Map();
  const adsets = new Map();
  const creatives = new Map();
  const ads = [];
  const other = [];
  const ensureCamp = (key, hint = {}) => {
    const k = String(key ?? '?');
    if (!camps.has(k)) camps.set(k, { key: k, item: null, existing: existing.get(k) ?? { id: /^\d+$/.test(k) ? k : null, name: hint.name ?? null }, adsets: [] });
    return camps.get(k);
  };
  const ensureAdset = (key, campKey, hint = {}) => {
    const k = String(key ?? '?');
    if (!adsets.has(k)) {
      const node = { key: k, item: null, existing: { id: /^\d+$/.test(k) ? k : null, name: hint.name ?? null, ...(hint.status ? { status: hint.status } : {}) }, ads: [] };
      adsets.set(k, node);
      ensureCamp(campKey, { name: hint.campaignName }).adsets.push(node);
    }
    return adsets.get(k);
  };

  const items = plan.ops.map((op, i) => {
    const o = splitObject(op.summary?.object);
    return { op, n: i + 1, o, isCreate: op.summary?.action === 'Tạo' };
  });
  // Campaign trước để thứ tự campaign theo đúng thứ tự trong plan.
  for (const it of items) {
    if (it.o.cls !== 'campaign') continue;
    const key = it.isCreate ? `$ref:${it.op.ref}` : String(it.op.target?.id ?? it.o.id);
    ensureCamp(key).item = it;
  }
  for (const it of items) {
    const { op, o, isCreate } = it;
    if (o.cls === 'adset') {
      const key = isCreate ? `$ref:${op.ref}` : String(op.target?.id ?? o.id);
      const campKey = isCreate ? op.params?.campaign_id : op.target?.campaign_id ?? `?${op.target?.campaign_name ?? ''}`;
      const node = adsets.get(key) ?? ensureAdset(key, campKey, { campaignName: op.target?.campaign_name });
      node.item = it;
    } else if (o.cls === 'creative') {
      creatives.set(`$ref:${op.ref}`, it);
    } else if (o.cls === 'ad') {
      ads.push(it);
    } else if (o.cls !== 'campaign') {
      other.push(it);
    }
  }
  const usedCreatives = new Set();
  for (const it of ads) {
    const { op, isCreate } = it;
    const adsetKey = isCreate ? op.params?.adset_id : op.target?.adset_id;
    const pa = op.display?.parent_adset; // ad gắn vào ad set có sẵn (chưa có ad)
    const node = ensureAdset(adsetKey, op.target?.campaign_id ?? pa?.campaign_id ?? '?', { name: pa?.name, campaignName: pa?.campaign_name, status: pa?.effective_status ?? pa?.status });
    const cr = isCreate ? creatives.get(op.params?.creative?.creative_id) : null;
    if (cr) usedCreatives.add(cr);
    node.ads.push(cr ? { ...it, creative: cr } : it); // creative tạo kèm ad: gộp vào thẻ ad
  }
  for (const cr of creatives.values()) if (!usedCreatives.has(cr)) other.push(cr);
  return { campaigns: [...camps.values()], other };
}

const changes = (n) => (n ? `${n} ${n === 1 ? 'change' : 'changes'}` : 'No changes');

function existingCard(cls, ex, note, plan) {
  const fields = cls === 'campaign' && ex.objective ? createFields('campaign', ex, {}, plan).filter((x) => x.value !== '—') : ex.name ? [{ label: LEVEL_NAME[cls], value: ex.name }] : [];
  const status = ex.status ?? ex.effective_status;
  return `<h3 class="grp">Already exists</h3><div class="op op-exist">
${status ? `<div class="op-h">${statusDot(status)}</div>` : ''}
${fields.map(fieldHtml).join('')}<div class="fid">${ex.id ? `ID ${escapeHtml(ex.id)}` : 'ID not in this plan'}${note ? ` · ${escapeHtml(note)}` : ''}</div></div>`;
}

/** Tiêu đề tầng, bấm để thu gọn / mở (thẻ <details>, không cần JavaScript). Tên đối tượng hiện cạnh để nhận ra khi đã thu gọn. */
function levelHead(cls, title, n, name) {
  return `<summary class="lv-h"><span class="lvl lvl-${cls}">${title}</span><span class="cnt">${changes(n)}</span>${name ? `<span class="lv-name">${escapeHtml(name)}</span>` : ''}<span class="chev" aria-hidden="true"></span></summary>`;
}

const nodeName = (node) => node.item?.op.params?.name ?? node.item?.op.target?.name ?? node.existing?.name ?? null;

/** HTML các thay đổi: mỗi campaign một khung; ad set thụt vào một bậc, ad thụt thêm một bậc. */
export function planHtmlSections(full) {
  const plan = sheetOpsOf(full).length ? { ...full, ops: metaOpsOf(full) } : full; // ô sheet hiện ở bảng riêng (sheetPlanHtml)
  const t = planTree(plan);
  const card = (it) => opCard(it.op, it.n, it.o, it.isCreate, plan, it.creative ?? null);
  const one = (it) => `<h3 class="grp">${it.isCreate ? 'New' : 'Edited'}</h3>${card(it)}`;
  const adBlock = (node) => {
    const n = node.ads.length;
    const created = node.ads.filter((x) => x.isCreate);
    const edited = node.ads.filter((x) => !x.isCreate);
    const body = (created.length ? `<h3 class="grp">New (${created.length})</h3>${created.map(card).join('')}` : '') + (edited.length ? `<h3 class="grp">Edited (${edited.length})</h3>${edited.map(card).join('')}` : '');
    return `<details class="lvb lvb-ad sec-ad" open>${levelHead('ad', 'Ad', n, node.ads.find((x) => x.o.cls === 'ad')?.op.params?.name ?? null)}${body}</details>`;
  };
  const adsetBlock = (node) =>
    `<details class="lvb lvb-adset sec-adset" open>${levelHead('adset', 'Ad set', node.item ? 1 : 0, nodeName(node))}${node.item ? one(node.item) : existingCard('adset', node.existing, null, plan)}${adBlock(node)}</details>`;
  // Ngân sách từ sheet gắn vào campaign cùng tên, đứng đầu khung campaign (trước thẻ cài đặt campaign). Không gắn được thì hiện riêng ở đầu.
  const budgets = budgetsOf(plan);
  const used = new Set();
  const budgetFor = (c) => {
    const names = [nodeName(c), c.existing?.name].filter(Boolean);
    const b = budgets.find((x) => !used.has(x) && names.includes(x.campaign));
    if (!b) return '';
    used.add(b);
    return budgetHtml(b);
  };
  const campBlock = (c) =>
    `<details class="panel tree sec-campaign" open>${levelHead('campaign', 'Campaign', c.item ? 1 : 0, nodeName(c))}${budgetFor(c)}${c.item ? one(c.item) : existingCard('campaign', c.existing, c.adsets.some((x) => x.item?.isCreate) ? 'new ad sets go into this campaign' : null, plan)}${c.adsets.map(adsetBlock).join('')}</details>`;
  const camps = t.campaigns.map(campBlock).join('');
  const other = t.other.length ? `<details class="panel tree sec-other" open>${levelHead('other', 'Other', t.other.length)}${t.other.map(card).join('')}</details>` : '';
  const loose = budgets.filter((b) => !used.has(b));
  const looseHtml = loose.length ? `<section class="panel info info-budget"><h2>Budget</h2>${loose.map((b) => budgetHtml(b, true)).join('')}</section>` : '';
  return looseHtml + camps + other;
}

// Trạng thái plan trên trang duyệt (tiếng Anh như Ads Manager).
const STATUS_EN = {
  pending_approval: 'Pending approval',
  approved: 'Approved, not run',
  applying: 'Publishing',
  done: 'Published',
  stopped: 'Terminated', // lỗi giữa chừng: một phần đã gửi, phần còn lại không chạy
  rejected: 'Rejected',
  expired: 'Expired',
};

export { STATUS_VI, STATUS_EN };
