// Tối ưu chi tiêu tự động mỗi ngày (Cloud Scheduler → Cloud Run Job; rule business: adset.md S26 e, post-ads.json auto_optimize).
// Người dùng chốt 2026-12-29: job ÁP DỤNG NGAY, không qua link duyệt. Đây là ngoại lệ duy nhất của quy trình duyệt và chỉ cho đúng việc này:
// đổi ngân sách ngày ad set theo barem của optimize_spend, chỉ trong các track ở auto_optimize.tracks (không nhận tham số từ ngoài).
// Vẫn giữ: plan lưu Firestore (người lập, người duyệt ghi scheduler:optimize) làm bằng chứng, guard chạy lại lúc apply (trần ngày
// META_MAX_DAILY_BUDGET…), dừng khẩn cấp chặn, giới hạn plan/ngày. Không giới hạn số lần chạy (lịch do Cloud Scheduler quyết), khoá 24 giờ chống đổi lại. Chốt riêng: chỉ số trong barem.
// Log tiếng Anh, mỗi dòng `{icon} [OPTIMIZE] …` (người dùng chốt 2026-12-29), cuối log là bảng tổng kết kiểu báo cáo dbt.

import { formatVnd } from '../guard/index.js';
import { optimizeSpend } from './optimize.js';
import { buildSetBudgetsPlan, savePlan, approvePlan } from './plans.js';
import { applyPlan } from './apply.js';
import { attachBudgets, vnDate } from '../budget.js';
import { tracksBlockedForAuto } from '../pages.js';

export const TASK = 'optimize'; // khoá trong JOBS (deployment.js)
export const ACTOR = `scheduler:${TASK}`; // người lập và người duyệt ghi trên plan, nhật ký: biết job nào đã đổi
const TAG = '[OPTIMIZE]';

/** Lập plan cho các ad set lập được; ad set guard từ chối thì bỏ ra và ghi mã lỗi (job không hỏi lại ai được). */
async function buildPlanSkippingRejected(client, cfg, items, opts) {
  try {
    return { plan: await buildSetBudgetsPlan(client, cfg, items, opts), skipped: [] };
  } catch (e) {
    if (e.code !== 'PLAN_REJECTED') throw e;
  }
  const ok = [];
  const skipped = [];
  for (const it of items) {
    try {
      await buildSetBudgetsPlan(client, cfg, [it], opts);
      ok.push(it);
    } catch (e) {
      const code = /\[([A-Z_]+)\]/.exec(String(e.message ?? ''))?.[1] ?? e.code ?? 'REJECTED';
      skipped.push({ adset_id: String(it.adset_id), code });
    }
  }
  return { plan: ok.length ? await buildSetBudgetsPlan(client, cfg, ok, opts) : null, skipped };
}

/** Chốt an toàn của job: số tiền nằm trong barem (mức chuẩn…max, bội số round) và không lớn hơn ngân sách hiện tại. Trả danh sách lý do (rỗng = qua). */
export function autoSafetyProblems(s, proposals) {
  const out = [];
  for (const { adset: a } of proposals) {
    if (a.amount < s.base || a.amount > s.max || a.amount % s.round !== 0) {
      out.push(`Ad set ${a.id}: ${formatVnd(a.amount)} is outside the budget scale (${formatVnd(s.base)} to ${formatVnd(s.max)}, multiples of ${formatVnd(s.round)}).`);
    }
    // Chỉ giữ hoặc hạ (người dùng chốt 2027-01-01): job không bao giờ tăng ngân sách ngày.
    if (a.amount > (Number(a.daily_budget) || 0)) out.push(`Ad set ${a.id}: ${formatVnd(a.amount)} is higher than the current ${formatVnd(Number(a.daily_budget) || 0)}; the job never raises a daily budget.`);
  }
  return out;
}

/**
 * Bảng chữ thẳng cột (không viền dọc vì tên campaign có dấu |), giống báo cáo cuối của dbt. Dạng pivot: gom ad set theo campaign,
 * tên campaign chỉ ghi ở dòng đầu của nhóm (người dùng chốt 2026-12-29).
 */
export function summaryTable(input) {
  const order = [...new Set(input.map((r) => r.campaign))];
  const rows = order.flatMap((c) => input.filter((r) => r.campaign === c).map((r, i) => ({ ...r, campaign: i ? '' : r.campaign })));
  const cols = [
    { key: 'n', label: '#' },
    { key: 'campaign', label: 'CAMPAIGN' },
    { key: 'adset', label: 'AD SET' },
    { key: 'id', label: 'AD SET ID' },
    { key: 'before', label: 'BEFORE', right: true },
    { key: 'after', label: 'AFTER', right: true },
    { key: 'status', label: 'STATUS' },
  ];
  const cells = rows.map((r, i) => ({ ...r, n: String(i + 1) }));
  const width = cols.map((c) => Math.max(c.label.length, ...cells.map((r) => String(r[c.key]).length)));
  const line = (r) => cols.map((c, i) => (c.right ? String(r[c.key]).padStart(width[i]) : String(r[c.key]).padEnd(width[i]))).join('  ').trimEnd();
  const rule = width.map((w) => '-'.repeat(w)).join('  ');
  const head = Object.fromEntries(cols.map((c) => [c.key, c.label]));
  return [line(head), rule, ...cells.map(line), rule];
}

const vnTime = (ms) => `${new Date(ms + 7 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ')} (Asia/Saigon)`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Chạy một lần. deps: { cfg, client, store, sheets?, budget?, log?(line), now? }.
 * Trả { status: 'disabled' | 'halted' | 'no_change' | 'blocked' | 'applied' | 'stopped', plan_id?, changed? }.
 */
export async function runAutoOptimize({ cfg, client, store, sheets = null, budget = null, log = console.log, now = Date.now() }) {
  const say = (icon, text) => log(`${icon} ${TAG} ${text}`);
  const started = Date.now();
  const day = vnDate(now);
  const done = (status, extra = {}) => {
    say('🏁', `Finished with status ${status.toUpperCase()} in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
    return { status, ...extra };
  };
  // Bảng cuối: mọi ad set job định đổi hôm nay và kết quả từng cái.
  const table = (rows) => {
    if (!rows.length) return;
    say('📊', 'Summary of daily budget changes:');
    for (const l of summaryTable(rows)) log(l); // bảng độc lập: dòng bảng không gắn icon và tag
    const count = (st) => rows.filter((r) => r.status === st).length;
    say('📊', `Done. SUCCESS=${count('SUCCESS')} SKIP=${count('SKIP')} BLOCKED=${count('BLOCKED')} ERROR=${count('ERROR')} NOT_RUN=${count('NOT_RUN')} TOTAL=${rows.length}`);
  };

  say('🔄', `Starting daily spend optimization for ${cfg.label} on ${day}...`);
  const auto = cfg.postAds?.autoOptimize;
  if (!auto?.enabled) {
    say('⏸️', 'Auto optimization is disabled in the post ads config (auto_optimize.enabled). Nothing to do.');
    return done('disabled');
  }
  const s = cfg.postAds.budgetSuggestion;
  if (!s) throw new Error('The post ads config has no budget_suggestion, so there is no budget scale to optimize against.');

  const halt = await store.getHalt();
  if (halt?.on) {
    say('⛔', `Emergency halt is ON (by ${halt.by ?? 'unknown'}). No changes made. Only a person can turn it off on the /halt page.`);
    return done('halted');
  }

  // Không giới hạn số lần chạy (người dùng chốt 2027-01-01): chạy bao nhiêu lần một ngày là việc của lịch Cloud Scheduler.
  // Chạy lại trong ngày vẫn an toàn: ad set vừa đổi bị khoá min_change_hours (24 giờ), lần sau không đổi lại.

  // Track có Page ghi auto_optimize false (pages.json, ví dụ Page tỉnh) không bao giờ tự động, kể cả khi lỡ ghi vào auto_optimize.tracks.
  const blocked = new Set(tracksBlockedForAuto(cfg.pages));
  const tracks = auto.tracks.filter((t) => !blocked.has(t));
  for (const t of auto.tracks.filter((x) => blocked.has(x))) say('🚫', `Skipped track ${t}: it has pages with auto_optimize false in the pages config, so it only changes through approval links.`);
  if (!tracks.length) {
    say('⏸️', 'No track left to optimize automatically. Nothing to do.');
    return done('disabled');
  }

  const lockSlackHours = auto.lockSlackMinutes / 60;
  say('🔍', `Reading campaigns, ad sets and spend from Meta for tracks ${tracks.join(', ')}...`);
  const r = await optimizeSpend({ client, cfg, store, sheets, now, goal: 'spend', lockSlackHours, tracks });
  const posts = r.camps.reduce((a, c) => a + c.rows.filter((x) => x.kind !== 'skip').length, 0);
  say('✅', `Scanned ${plural(r.camps.length, 'campaign')} and ${plural(posts, 'running ad set')}: ${r.proposals.length} to change, ${r.locked.length} locked (${s.minChangeHours}h rule), ${r.under.length} under-delivering.`);
  for (const { campaign, adset: a } of r.proposals) say('📋', `Proposed ${campaign.name} › ${a.name} (${a.id}): ${formatVnd(Number(a.daily_budget) || 0)} → ${formatVnd(a.amount)}, spent ${formatVnd(a.spent)} this month.`);
  for (const { adset: a } of r.locked) say('⏳', `Waiting for lock ${a.name} (${a.id}): would change to ${formatVnd(a.amount)} after ${vnTime(a.canChangeAt)}.`);
  for (const { adset: a } of r.under) {
    const d = Number(a.daily_budget) || 0;
    say('⚠️', `Under-delivering ${a.name} (${a.id}): averaging ${formatVnd(a.recentDaily)}/day (${d ? Math.round((a.recentDaily / d) * 100) : 0}% of ${formatVnd(d)}). Not raised, review the post or audience.`);
  }
  for (const { adset: a } of r.warns) say('⚠️', `Short post ${a.name} (${a.id}): will not reach ${formatVnd(s.shortTarget)} by its end date. Accepted, kept (the job never raises budgets).`);
  for (const o of r.over) say('⚠️', `Budget row ${o.row} "${o.label}": projected spend ${formatVnd(o.projected)} exceeds the total ${formatVnd(o.total)} (warning only).`);
  for (const t of r.transfers) say('💡', `Suggested transfer ${t.from_row === null ? 'from unallocated' : `from row ${t.from_row}`} to row ${t.to_row}: ${formatVnd(t.amount)} (ask Claude to plan it).`);
  for (const w of r.warnings) say('⚠️', `Budget sheet: ${w}`);

  if (!r.proposals.length) {
    say('✅', 'No ad set needs a daily budget change today.');
    return done('no_change');
  }
  const rows = r.proposals.map(({ campaign, adset: a }) => ({ campaign: campaign.name, adset: a.name, id: String(a.id), before: formatVnd(Number(a.daily_budget) || 0), after: formatVnd(a.amount), status: 'NOT_RUN' }));
  const setStatus = (id, status) => rows.forEach((x) => { if (x.id === String(id)) x.status = status; });

  const safety = autoSafetyProblems(s, r.proposals);
  if (safety.length) {
    for (const p of safety) say('❌', p);
    say('❌', 'Nothing applied. Check the budget scale config, then ask Claude if a change is still needed.');
    rows.forEach((x) => { x.status = 'BLOCKED'; });
    table(rows);
    return done('blocked');
  }

  const items = r.proposals.map(({ adset: a }) => ({ adset_id: a.id, amount_vnd: a.amount }));
  say('🔄', `Building plan for ${plural(items.length, 'ad set')}...`);
  const { plan, skipped } = await buildPlanSkippingRejected(client, cfg, items, { store, now, lockSlackHours });
  for (const x of skipped) {
    say('⚠️', `Skipped ad set ${x.adset_id}: rejected by guard (${x.code}).`);
    setStatus(x.adset_id, 'SKIP');
  }
  if (!plan) {
    say('❌', 'Guard rejected every proposal. No changes made.');
    table(rows);
    return done('no_change');
  }
  if (budget) await attachBudgets(plan, budget, { now });

  // Lưu plan làm bằng chứng, tự duyệt (người duyệt ghi scheduler:optimize) rồi chạy ngay qua đúng đường apply của mọi plan: guard chạy lại với dữ liệu mới.
  const rec = await savePlan(store, cfg, plan, { requestedBy: ACTOR, via: 'job', now });
  await approvePlan(store, rec.plan_id, { by: ACTOR, sha256: rec.sha256, now });
  say('🚀', `Applying plan ${rec.plan_id} (${plural(plan.ops.length, 'ad set')})...`);
  let out;
  try {
    out = await applyPlan(store, client, cfg, rec.plan_id, { by: ACTOR, now: () => now, sheets });
  } catch (e) {
    say('❌', `Failed to apply plan ${rec.plan_id}: ${e.message}`);
    table(rows);
    return done('stopped', { plan_id: rec.plan_id, changed: 0 });
  }
  for (const d of out.done) {
    const op = plan.ops[d.n - 1];
    const id = op ? op.path.slice(1) : d.id;
    setStatus(id, 'SUCCESS');
    say('✅', op?.summary ? `Successfully applied ad set ${id}: ${op.summary.old} → ${op.summary.new}.` : `Successfully applied ${d.what}.`);
  }
  if (!out.ok) {
    const failed = plan.ops[out.failedAt - 1];
    if (failed) setStatus(failed.path.slice(1), 'ERROR');
    say('❌', `Stopped at operation ${out.failedAt}/${out.total}: ${out.error}. Applied ${out.done.length}, not applied ${out.total - out.done.length}.`);
    table(rows);
    return done('stopped', { plan_id: rec.plan_id, changed: out.done.length });
  }
  say('✅', `Successfully applied plan ${rec.plan_id}: ${out.done.length}/${out.total} daily budgets changed.`);
  table(rows);
  return done('applied', { plan_id: rec.plan_id, changed: out.done.length });
}
