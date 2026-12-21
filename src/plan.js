// `plan`: chỉ ĐỌC từ API, sinh file plan + hash. Không có lệnh ghi nào ở đây.

import { readFileSync, existsSync } from 'node:fs';
import { join, basename, relative } from 'node:path';
import { assertWriteAllowed, writePlan, parseVnd, formatVnd, UPDATE_STATUSES } from './guard/index.js';
import { guardConfig, PATHS } from './config.js';
import { buildOpsFromTemplate, collectRefs } from './template.js';
import { table, bold, dim } from './format.js';

const TYPE_VI = { campaign: 'Campaign', adset: 'Ad set', ad: 'Ad', adcreative: 'Creative' };
const EDGE_TYPE = { campaigns: 'campaign', adsets: 'adset', ads: 'ad', adcreatives: 'adcreative' };

/** Kiểm tra cấu trúc plan: refs hợp lệ, chỉ POST. Dùng cho cả plan và apply. */
export function validatePlanStructure(plan, cfg) {
  if (!plan || plan.version !== 1 || !Array.isArray(plan.ops) || plan.ops.length === 0) throw new Error('Plan sai định dạng.');
  if (String(plan.account_id) !== cfg.accountId) throw new Error(`Plan dành cho act_${plan.account_id}, cấu hình hiện tại là act_${cfg.accountId}.`);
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

function opRow(op, i) {
  const s = op.summary || {};
  return {
    n: i + 1,
    action: s.action,
    object: s.object,
    field: s.field,
    old: s.old,
    new: s.new,
    note: [s.note, op.force ? 'FORCE' : ''].filter(Boolean).join(' '),
  };
}

export function printPlanTable(plan) {
  console.log(
    table(plan.ops.map(opRow), [
      { key: 'n', label: '#', align: 'right' },
      { key: 'action', label: 'Hành động' },
      { key: 'object', label: 'Đối tượng' },
      { key: 'field', label: 'Trường' },
      { key: 'old', label: 'Cũ', align: 'right' },
      { key: 'new', label: 'Mới', align: 'right' },
      { key: 'note', label: 'Ghi chú' },
    ])
  );
}

function saveAndPrint(plan) {
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `${ts}_${plan.action}.json`;
  const content = JSON.stringify(plan, null, 2) + '\n';
  const { file, hash } = writePlan(PATHS.plans, fileName, content);
  console.log(bold(`\nPLAN: ${plan.description}`));
  console.log(dim(`Tài khoản act_${plan.account_id} · tiền tệ VND (1 đơn vị API = 1 ₫) · ${plan.ops.length} thao tác\n`));
  printPlanTable(plan);
  console.log(`\nFile:    ${relative(process.cwd(), file) || file}`);
  console.log(`SHA-256: ${hash}`);
  console.log(dim('Chưa có gì được gửi lên Meta. Sau khi con người duyệt:'));
  console.log(`  node cli.js apply ${join('plans', basename(file))}`);
  return { file, hash };
}

function newPlan(cfg, action, description) {
  return {
    version: 1,
    created_at: new Date().toISOString(),
    action,
    description,
    account_id: cfg.accountId,
    api_version: cfg.apiVersion,
    name_prefix: cfg.namePrefix,
    ops: [],
  };
}

function snapshot(t) {
  const keep = ['id', 'type', 'name', 'account_id', 'status', 'effective_status', 'daily_budget', 'lifetime_budget', 'start_time', 'end_time', 'stop_time', 'bid_amount'];
  return Object.fromEntries(keep.filter((k) => t[k] !== undefined).map((k) => [k, t[k]]));
}

function objLabel(t) {
  return `${TYPE_VI[t.type] || t.type} "${t.name}" (${t.id})`;
}

// ---------- set-status ----------
export async function planSetStatus(client, cfg, status, ids) {
  status = String(status || '').toUpperCase();
  if (!UPDATE_STATUSES.includes(status)) throw new Error('Dùng: plan set-status <ACTIVE|PAUSED> <id> [id...]');
  if (!ids.length) throw new Error('Thiếu ID.');
  const plan = newPlan(cfg, 'set-status', `Đổi trạng thái ${ids.length} đối tượng → ${status}`);
  for (const id of [...new Set(ids)]) {
    const t = await client.fetchTarget(id);
    const op = { method: 'POST', path: `/${t.id}`, params: { status }, force: false, target: snapshot(t) };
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
  validatePlanStructure(plan, cfg);
  return saveAndPrint(plan);
}

// ---------- set-budget ----------
export async function planSetBudget(client, cfg, id, amountRaw, { lifetime = false, force = false } = {}) {
  if (!id || amountRaw === undefined) throw new Error('Dùng: plan set-budget <id campaign|adset> <số VNĐ> [--lifetime] [--force]');
  const amount = parseVnd(amountRaw);
  const field = lifetime ? 'lifetime_budget' : 'daily_budget';
  const t = await client.fetchTarget(id);
  const op = { method: 'POST', path: `/${t.id}`, params: { [field]: String(amount) }, force: !!force, target: snapshot(t) };
  assertWriteAllowed(op, { config: guardConfig(cfg), target: t });
  const old = Number(t[field] || 0);
  const pct = old ? (((amount - old) / old) * 100).toFixed(1) + '%' : 'n/a';
  op.summary = {
    action: 'Đổi ngân sách',
    object: objLabel(t),
    field,
    old: formatVnd(old || undefined),
    new: formatVnd(amount),
    note: `Δ ${pct.startsWith('-') || pct === 'n/a' ? pct : '+' + pct}${t.campaign_name ? ` · camp ${t.campaign_name}` : ''}`,
  };
  const plan = newPlan(cfg, 'set-budget', `${field} của ${objLabel(t)}: ${formatVnd(old || undefined)} → ${formatVnd(amount)}`);
  plan.ops.push(op);
  validatePlanStructure(plan, cfg);
  return saveAndPrint(plan);
}

// ---------- create-from-template ----------
export function loadTemplate(name) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name || '')) throw new Error('Tên template chỉ gồm a-z, 0-9, dấu gạch ngang.');
  const file = join(PATHS.templates, `${name}.json`);
  if (!existsSync(file)) throw new Error(`Không có template ${name} (templates/${name}.json).`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function buildCreatePlan(cfg, templateName, template, varsList) {
  const builtins = { PREFIX: cfg.namePrefix };
  if (cfg.pageId) builtins.PAGE_ID = cfg.pageId;
  const ops = buildOpsFromTemplate(template, varsList, builtins);
  const n = Array.isArray(varsList) ? varsList.length : 1;
  const plan = newPlan(cfg, 'create-from-template', `Tạo từ template "${templateName}" cho ${n} bộ biến (tất cả PAUSED)`);
  plan.template = templateName;
  for (const o of ops) {
    const op = { ref: o.ref, method: 'POST', path: `/act_${cfg.accountId}/${o.edge}`, params: o.params, force: false };
    assertWriteAllowed(op, { config: guardConfig(cfg) });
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
  validatePlanStructure(plan, cfg);
  return plan;
}

export function planCreateFromTemplate(cfg, templateName, varsFile) {
  const template = loadTemplate(templateName);
  let vars = {};
  if (varsFile) {
    if (/(^|[\\/])\.env/.test(varsFile) || !varsFile.endsWith('.json')) throw new Error('File vars phải là .json (không được trỏ vào .env).');
    if (!existsSync(varsFile)) throw new Error(`Không thấy file vars: ${varsFile}`);
    try {
      vars = JSON.parse(readFileSync(varsFile, 'utf8'));
    } catch {
      throw new Error(`File vars ${varsFile} không phải JSON hợp lệ.`); // không lặp lại nội dung file
    }
  }
  return saveAndPrint(buildCreatePlan(cfg, templateName, template, vars));
}
