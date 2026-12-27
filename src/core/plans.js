// Lập plan: chỉ ĐỌC từ Meta, sinh bản ghi plan v2 và lưu vào kho. Không có lệnh ghi lên Meta nào ở đây.
// Cấu trúc bản ghi: docs/02-kien-truc.md mục 4.

import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { assertWriteAllowed, parseVnd, formatVnd, UPDATE_STATUSES, GuardError } from '../guard/index.js';
import { guardConfig } from '../config.js';
import { buildOpsFromTemplate, collectRefs } from '../template.js';
import { defaultPage } from '../pages.js';
import { buildAdLinks, oneAdPerAdsetProblems } from './adlink.js';
import { hoursSince } from './dailybudget.js';
import { resolveRuleRefs } from '../agent-config.js';

export const SCHEMA_VERSION = 2;
export const STATUS = Object.freeze({
  PENDING: 'pending_approval',
  APPROVED: 'approved',
  APPLYING: 'applying',
  DONE: 'done',
  STOPPED: 'stopped',
  REJECTED: 'rejected',
  EXPIRED: 'expired',
});
export const FINAL_STATUSES = Object.freeze([STATUS.DONE, STATUS.STOPPED, STATUS.REJECTED, STATUS.EXPIRED]);

const TYPE_VI = { campaign: 'Campaign', adset: 'Ad set', ad: 'Ad', adcreative: 'Creative' };
const EDGE_TYPE = { campaigns: 'campaign', adsets: 'adset', ads: 'ad', adcreatives: 'adcreative' };

// ---------- băm chuẩn hoá ----------
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

/** Băm phần quyết định việc sẽ gửi lên Meta. Đổi bất kỳ trường nào trong đây => hash khác => không apply được. */
export function planHash(record) {
  const body = {
    schema_version: record.schema_version,
    context: record.context,
    policy_version: record.policy_version,
    account_id: record.account_id,
    action: record.action,
    ops: record.ops,
    depends_on: record.depends_on, // plan cũ không có: canonical bỏ khoá undefined nên mã băm không đổi
  };
  return createHash('sha256').update(canonical(body)).digest('hex');
}

/** Kiểm tra cấu trúc: refs hợp lệ, chỉ POST (plan Meta) hoặc chỉ SHEET (plan ngân sách). Dùng cho cả lúc lập plan và lúc apply. */
export function validatePlanStructure(plan, cfg) {
  if (!plan || plan.schema_version !== SCHEMA_VERSION || !Array.isArray(plan.ops) || plan.ops.length === 0) throw new Error('Plan sai định dạng.');
  if (String(plan.account_id) !== cfg.accountId) throw new Error('Plan dành cho tài khoản quảng cáo khác cấu hình hiện tại.');
  // Plan ghi sheet ngân sách (op SHEET) không trộn với thao tác Meta: hai đường apply khác nhau.
  const sheet = plan.ops[0]?.method === 'SHEET';
  if (sheet) {
    plan.ops.forEach((op, i) => {
      const p = op.params;
      if (op.method !== 'SHEET' || !p || typeof p.tab !== 'string' || !Number.isInteger(p.row) || typeof p.column !== 'string' || !/^[A-Z]+\d+$/.test(p.a1 ?? '') || op.ref) throw new Error(`Op #${i + 1} sai định dạng.`);
    });
    return;
  }
  const defined = new Set();
  plan.ops.forEach((op, i) => {
    if (op.method !== 'POST' || typeof op.path !== 'string' || !op.params) throw new Error(`Op #${i + 1} sai định dạng.`);
    for (const r of collectRefs(op.params)) {
      if (!defined.has(r)) throw new Error(`Op #${i + 1} tham chiếu $ref:${r} chưa được tạo ở bước trước.`);
    }
    if (op.ref) {
      if (defined.has(op.ref)) throw new Error(`Trùng ref ${op.ref}.`);
      defined.add(op.ref);
    }
  });
}

/** Bước cuối của mọi plan_*: thay {rule:<khoá>} bằng mã rule của business (agent.json rule_refs) rồi kiểm tra cấu trúc. */
export function finalizePlan(plan, cfg) {
  const refs = cfg.agent?.refs ?? {};
  for (const k of ['description', 'warnings', 'notes', 'budgets', 'ops']) if (plan[k] !== undefined) plan[k] = resolveRuleRefs(plan[k], refs);
  validatePlanStructure(plan, cfg);
  return plan;
}

export function newPlan(cfg, action, description) {
  return {
    schema_version: SCHEMA_VERSION,
    context: cfg.label,
    policy_version: cfg.policyVersion,
    account_id: cfg.accountId,
    api_version: cfg.apiVersion,
    name_prefix: cfg.namePrefix,
    action,
    description,
    ops: [],
    warnings: [],
  };
}

export function snapshot(t) {
  const keep = ['id', 'type', 'name', 'account_id', 'status', 'effective_status', 'daily_budget', 'lifetime_budget', 'start_time', 'end_time', 'stop_time', 'bid_amount', 'campaign_name', 'campaign_id', 'adset_id', 'spend_cap', 'created_time'];
  return Object.fromEntries(keep.filter((k) => t[k] !== undefined).map((k) => [k, t[k]]));
}

function objLabel(t) {
  return `${TYPE_VI[t.type] || t.type} "${t.name}" (${t.id})`;
}

// ---------- set-status ----------
export async function buildSetStatusPlan(client, cfg, status, ids) {
  status = String(status || '').toUpperCase();
  if (!UPDATE_STATUSES.includes(status)) throw new Error('status phải là ACTIVE hoặc PAUSED.');
  if (!Array.isArray(ids) || !ids.length) throw new Error('Thiếu ID.');
  const uniq = [...new Set(ids.map(String))];
  const plan = newPlan(cfg, 'set-status', `Đổi trạng thái ${uniq.length} đối tượng → ${status}`);
  for (const id of uniq) {
    const t = await client.fetchTarget(id);
    const op = { method: 'POST', path: `/${t.id}`, params: { status }, target: snapshot(t) };
    assertWriteAllowed(op, { config: guardConfig(cfg), target: t });
    op.summary = {
      action: status === 'ACTIVE' ? 'Bật' : 'Tắt',
      object: objLabel(t),
      field: 'status',
      old: t.status,
      new: status,
      note: t.status === status ? 'đã ở trạng thái này' : t.effective_status && t.effective_status !== t.status ? `effective: ${t.effective_status}` : '',
    };
    plan.ops.push(op);
  }
  return finalizePlan(plan, cfg);
}

// ---------- set-budget ----------
/** Một thao tác đổi ngân sách ngày của ad set: guard (trần ngày) + số giờ tối thiểu giữa hai lần đổi (rule business, KidsPlaza: adset.md S19). */
async function setBudgetOp(client, cfg, id, amountRaw, { store, now, allowWithinMinHours }) {
  if (!id || amountRaw === undefined) throw new Error('Thiếu ID hoặc số tiền.');
  const amount = parseVnd(amountRaw);
  const field = 'daily_budget'; // quy tắc: luôn ngân sách ngày ở ad set, không dùng lifetime
  const t = await client.fetchTarget(id, { expect: 'adset' });
  const op = { method: 'POST', path: `/${t.id}`, params: { [field]: String(amount) }, target: snapshot(t) };
  assertWriteAllowed(op, { config: guardConfig(cfg), target: t });
  const warnings = [];
  const minHours = cfg.postAds?.budgetSuggestion?.minChangeHours ?? null;
  if (minHours) {
    const lastAgent = store && typeof store.lastBudgetChange === 'function' ? await store.lastBudgetChange(t.id) : null;
    const recent = [
      { what: 'lúc tạo', h: hoursSince(t.created_time, now) },
      { what: 'lần đổi trước của agent', h: hoursSince(lastAgent, now) },
    ].filter((x) => x.h !== null && x.h < minHours);
    if (recent.length) {
      const why = recent.map((x) => `${Math.floor(x.h)} giờ kể từ ${x.what}`).join(', ');
      if (!allowWithinMinHours) {
        throw new GuardError('BUDGET_TOO_SOON', `Không đổi ngân sách ${objLabel(t)}: mới ${why}, cần ít nhất ${minHours} giờ{rule:budget_change}. Đợi đủ ${minHours} giờ; chỉ khi người dùng yêu cầu rõ đổi sớm cho đúng ad set này mới gọi lại với allow_within_min_hours = true.`);
      }
      warnings.push(`${objLabel(t)}: đổi ngân sách khi chưa qua ${minHours} giờ (${why}), theo yêu cầu rõ của người dùng{rule:budget_change}.`);
    }
  }
  const old = Number(t[field] || 0);
  const pct = old ? (((amount - old) / old) * 100).toFixed(1) + '%' : 'n/a';
  op.summary = {
    action: 'Đổi ngân sách ngày',
    object: objLabel(t),
    field,
    old: formatVnd(old || undefined),
    new: formatVnd(amount),
    note: `Δ ${pct.startsWith('-') || pct === 'n/a' ? pct : '+' + pct}${t.campaign_name ? ` · camp ${t.campaign_name}` : ''}`,
  };
  return { op, warnings, t, old, amount };
}

export async function buildSetBudgetPlan(client, cfg, id, amountRaw, { store = null, now = Date.now(), allowWithinMinHours = false } = {}) {
  const { op, warnings, t, old, amount } = await setBudgetOp(client, cfg, id, amountRaw, { store, now, allowWithinMinHours });
  const plan = newPlan(cfg, 'set-budget', `Ngân sách ngày của ${objLabel(t)}: ${formatVnd(old || undefined)} → ${formatVnd(amount)}`);
  plan.ops.push(op);
  plan.warnings.push(...warnings);
  return finalizePlan(plan, cfg);
}

/**
 * Đổi ngân sách ngày của nhiều ad set trong MỘT plan (một link duyệt), ví dụ sau khi tối ưu chi tiêu.
 * items = [{ adset_id, amount_vnd, allow_within_min_hours? }]. Ad set nào bị từ chối thì báo hết một lượt, không lập plan.
 */
export async function buildSetBudgetsPlan(client, cfg, items, { store = null, now = Date.now() } = {}) {
  if (!Array.isArray(items) || !items.length) throw new Error('Thiếu danh sách ad set.');
  const ids = items.map((x) => String(x.adset_id));
  if (new Set(ids).size !== ids.length) throw new Error('Một ad set xuất hiện hai lần.');
  const plan = newPlan(cfg, 'set-budget', '');
  const problems = [];
  let delta = 0;
  for (const it of items) {
    try {
      const r = await setBudgetOp(client, cfg, it.adset_id, it.amount_vnd, { store, now, allowWithinMinHours: !!it.allow_within_min_hours });
      plan.ops.push(r.op);
      plan.warnings.push(...r.warnings);
      delta += r.amount - r.old;
    } catch (e) {
      problems.push(`${it.adset_id}: ${e.code ? `[${e.code}] ` : ''}${e.message}`);
    }
  }
  if (problems.length) throw new GuardError('PLAN_REJECTED', `Không lập được plan, sửa hoặc bỏ các ad set sau rồi gọi lại:\n  ${problems.join('\n  ')}`);
  plan.description = `Đổi ngân sách ngày ${plan.ops.length} ad set (tổng ngân sách ngày ${delta >= 0 ? '+' : ''}${formatVnd(delta)})`;
  return finalizePlan(plan, cfg);
}

// ---------- rename-campaign ----------
export async function buildRenameCampaignPlan(client, cfg, id, newName) {
  if (!id || typeof newName !== 'string' || !newName.trim()) throw new Error('Thiếu ID hoặc tên mới.');
  const t = await client.fetchTarget(id, { expect: 'campaign' });
  if (t.type !== 'campaign') throw new Error(`${id} không phải campaign.`);
  const op = { method: 'POST', path: `/${t.id}`, params: { name: newName }, target: snapshot(t) };
  assertWriteAllowed(op, { config: guardConfig(cfg), target: t });
  op.summary = { action: 'Đổi tên', object: objLabel(t), field: 'name', old: t.name, new: newName, note: '' };
  const plan = newPlan(cfg, 'rename-campaign', `Đổi tên ${objLabel(t)}`);
  plan.ops.push(op);
  return finalizePlan(plan, cfg);
}

// ---------- create-from-template ----------
/** Template của business: rules/{COMPANY}/{DEPARTMENT}/templates/{name}.json. */
export function loadTemplate(name, rulesDir) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name || '')) throw new Error('Tên template chỉ gồm a-z, 0-9, dấu gạch ngang.');
  if (!rulesDir) throw new Error('Thiếu thư mục rule để đọc template.');
  const file = join(rulesDir, 'templates', `${name}.json`);
  if (!existsSync(file)) throw new Error(`Không có template ${name}.`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function buildCreatePlan(cfg, templateName, template, varsList) {
  const builtins = { PREFIX: cfg.namePrefix };
  const page = defaultPage(cfg.pages);
  if (page) builtins.PAGE_ID = page.id;
  if (cfg.adDefaults?.urlTags) builtins.URL_TAGS = cfg.adDefaults.urlTags;
  if (cfg.adDefaults?.trackingSpecs) builtins.TRACKING_SPECS = cfg.adDefaults.trackingSpecs;
  const ops = buildOpsFromTemplate(template, varsList, builtins);
  const n = Array.isArray(varsList) ? varsList.length : 1;
  const plan = newPlan(cfg, 'create-from-template', `Tạo từ template "${templateName}" cho ${n} bộ biến (tất cả PAUSED)`);
  plan.template = templateName;
  const planOps = ops.map((o) => ({ ref: o.ref, method: 'POST', path: `/act_${cfg.accountId}/${o.edge}`, params: o.params }));
  // Template chỉ nối tới campaign tạo trong cùng plan: không cần đọc tên campaign có sẵn từ Meta.
  const adLinks = buildAdLinks(planOps);
  const structure = oneAdPerAdsetProblems(planOps);
  if (structure.length) throw new GuardError('ONE_AD_PER_ADSET', `Plan sai cấu trúc 1-N-N:\n  ${structure.join('\n  ')}`);
  for (const [i, o] of ops.entries()) {
    const op = planOps[i];
    assertWriteAllowed(op, { config: guardConfig(cfg), adLink: adLinks[i] });
    const p = o.params;
    const details = [];
    if (p.daily_budget !== undefined) details.push(`ngân sách/ngày ${formatVnd(parseVnd(p.daily_budget))}`);
    if (p.lifetime_budget !== undefined) details.push(`ngân sách trọn đời ${formatVnd(parseVnd(p.lifetime_budget))}`);
    const loc = p.targeting?.geo_locations?.custom_locations?.[0];
    if (loc) details.push(`${loc.latitude},${loc.longitude} bk ${loc.radius}${loc.distance_unit === 'kilometer' ? 'km' : loc.distance_unit || ''}`);
    if (p.targeting?.age_min) details.push(`tuổi ${p.targeting.age_min}-${p.targeting.age_max ?? '65+'}`);
    if (p.object_story_id) details.push(`bài ${p.object_story_id}`);
    if (p.objective) details.push(p.objective);
    op.summary = {
      action: 'Tạo',
      object: `${TYPE_VI[EDGE_TYPE[o.edge]]} "${p.name}"`,
      field: o.edge === 'adcreatives' ? '—' : 'status',
      old: '—',
      new: o.edge === 'adcreatives' ? '—' : p.status,
      note: details.join('; '),
    };
    plan.ops.push(op);
  }
  return finalizePlan(plan, cfg);
}

// ---------- bản ghi plan ----------
export function newPlanId(nowMs = Date.now()) {
  const ts = new Date(nowMs).toISOString().replace(/[-:]/g, '').slice(0, 15); // 20261222T091500
  return `pl_${ts}_${randomBytes(6).toString('hex')}`;
}

/** Hoàn tất bản ghi plan (trạng thái chờ duyệt) và lưu vào kho. */
export async function savePlan(store, cfg, plan, { requestedBy, via = 'mcp', now = Date.now() } = {}) {
  const record = {
    plan_id: newPlanId(now),
    ...plan,
    status: STATUS.PENDING,
    created_at: new Date(now).toISOString(),
    created_via: via,
    requested_by: requestedBy || null,
    expires_at: new Date(now + cfg.planTtlMinutes * 60_000).toISOString(),
    approval: null,
    apply_started_at: null,
    result: null,
  };
  record.sha256 = planHash(record);
  await store.createPlan(record);
  await store.appendAction({ event: 'plan_created', plan_id: record.plan_id, plan_sha256: record.sha256, by: record.requested_by });
  return record;
}

/** Trạng thái hiệu lực (plan chưa ở trạng thái cuối mà quá hạn thì coi là expired). */
export function effectiveStatus(record, now = Date.now()) {
  if (FINAL_STATUSES.includes(record.status) || record.status === STATUS.APPLYING) return record.status;
  return Date.parse(record.expires_at) <= now ? STATUS.EXPIRED : record.status;
}

/** Người duyệt plan (chỉ gọi từ trang /approve sau khi đăng nhập Google). */
export async function approvePlan(store, planId, { by, sha256, now = Date.now() }) {
  if (!by) throw new Error('Thiếu người duyệt.');
  const rec = await store.updatePlan(planId, (r) => {
    const st = effectiveStatus(r, now);
    if (st !== STATUS.PENDING) throw new Error(`Plan đang ở trạng thái ${st}, không duyệt được.`);
    if (planHash(r) !== r.sha256) throw new Error('Nội dung plan không khớp mã băm lúc tạo. Không duyệt.');
    if (sha256 !== r.sha256) throw new Error('Mã băm trên trang duyệt không khớp plan hiện tại (plan đã đổi?). Tải lại trang.');
    return { ...r, status: STATUS.APPROVED, approval: { by, at: new Date(now).toISOString(), sha256: r.sha256 } };
  });
  await store.appendAction({ event: 'plan_approved', plan_id: planId, plan_sha256: rec.sha256, by });
  return rec;
}

export async function rejectPlan(store, planId, { by, now = Date.now() }) {
  const rec = await store.updatePlan(planId, (r) => {
    const st = effectiveStatus(r, now);
    if (st !== STATUS.PENDING && st !== STATUS.APPROVED) throw new Error(`Plan đang ở trạng thái ${st}, không từ chối được.`);
    return { ...r, status: STATUS.REJECTED, result: { rejected_by: by, at: new Date(now).toISOString() } };
  });
  await store.appendAction({ event: 'plan_rejected_by_human', plan_id: planId, by });
  return rec;
}

/**
 * Plan ngân sách sheet mà plan chạy bài phụ thuộc (budget_plan_id): phải là plan ghi sheet, còn hiệu lực (chờ duyệt, đã duyệt, đang chạy hoặc đã xong).
 * Trả { plan_id, ops } để tính ngân sách tổng sau plan đó.
 */
export async function loadBudgetDependency(store, planId, now = Date.now()) {
  const dep = await store.getPlan(String(planId));
  if (!dep) throw new Error(`Không có plan ${planId}.`);
  if (dep.kind !== 'sheet' || dep.ops?.[0]?.method !== 'SHEET') throw new Error(`Plan ${planId} không phải plan ngân sách sheet: budget_plan_id chỉ nhận plan_budget_allocation / _transfer / _additional.`);
  const st = effectiveStatus(dep, now);
  if ([STATUS.REJECTED, STATUS.EXPIRED, STATUS.STOPPED].includes(st)) throw new Error(`Plan ngân sách ${planId} đang ở trạng thái ${st}: lập lại plan ngân sách trước.`);
  return { plan_id: dep.plan_id, ops: dep.ops };
}

/** Plan có depends_on mà plan kia chưa xong: trả lý do (chuỗi), xong rồi hoặc không phụ thuộc thì null. */
export async function dependencyProblem(store, record, now = Date.now()) {
  if (!record?.depends_on) return null;
  const dep = await store.getPlan(record.depends_on);
  const st = dep ? effectiveStatus(dep, now) : 'missing';
  if (st === STATUS.DONE) return null;
  return `Plan này dùng ngân sách tổng sau plan ngân sách ${record.depends_on}, plan đó đang ở trạng thái ${st}. Duyệt và chạy plan ngân sách trước rồi mở lại plan này.`;
}
