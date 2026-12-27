// Gộp nhiều plan đã dựng thành MỘT plan (một lần đề xuất = một link duyệt).
// Dùng cho plan_post_ads nhiều bài (items) và plan_combine (gộp các plan_* đang chờ duyệt của cùng một đề xuất).
// Ô sheet đứng đầu (ghi trước), sau đó thao tác Meta theo thứ tự các plan. Ref của từng plan được đổi tên để không trùng.
// Trùng lặp được gộp: cùng một ô sheet cùng số, cùng thao tác trên cùng đối tượng cùng tham số, hai lệnh tạo campaign cùng tên.
// Mâu thuẫn (cùng ô hai số, cùng đối tượng cùng trường hai giá trị) thì từ chối, không tự chọn.

import { formatVnd } from '../guard/index.js';
import { newPlan, finalizePlan, sheetOpsOf, metaOpsOf, STATUS, effectiveStatus } from './plans.js';

const REF_RE = /^\$ref:([A-Za-z0-9_.-]+)$/;

function renameRefs(v, map) {
  if (typeof v === 'string') {
    const m = v.match(REF_RE);
    return m && map.has(m[1]) ? `$ref:${map.get(m[1])}` : v;
  }
  if (Array.isArray(v)) return v.map((x) => renameRefs(x, map));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, renameRefs(x, map)]));
  return v;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const uniq = (list) => [...new Set(list)];

/**
 * plans: các plan đã dựng (chưa lưu, hoặc bản ghi đang chờ duyệt). opts: { description, action? }.
 * keepSeparateCampaigns: tập chỉ số plan có lệnh tạo campaign KHÔNG được gộp theo tên (người dùng chủ ý tạo thêm camp cùng tên).
 */
export function mergePlans(cfg, plans, { description, action, keepSeparateCampaigns = new Set() } = {}) {
  if (!Array.isArray(plans) || !plans.length) throw new Error('Không có plan nào để gộp.');
  if (plans.length === 1 && !description) return plans[0];
  const problems = [];

  // ---- ô sheet: cùng một tab; cùng ô cùng số thì gộp, khác số thì mâu thuẫn ----
  const cells = new Map();
  let sheet = null;
  for (const p of plans) {
    for (const op of sheetOpsOf(p)) {
      const k = `${op.params.tab}!${op.params.a1}`;
      const prev = cells.get(k);
      if (prev && !same(prev.params, op.params)) problems.push(`Ô ${k} bị hai đề xuất ghi khác nhau (${formatVnd(prev.params.new)} và ${formatVnd(op.params.new)}): gộp thành một thay đổi ngân sách.`);
      else if (!prev) cells.set(k, op);
    }
    if (p.sheet) {
      if (!sheet) sheet = structuredClone(p.sheet);
      else if (sheet.tab !== p.sheet.tab) problems.push(`Các đề xuất ghi hai tab ngân sách khác nhau (${sheet.tab}, ${p.sheet.tab}): mỗi lần chỉ một tháng.`);
    }
  }
  // Tổng trước → sau so với trần: cộng phần chênh của từng ô (số trước lấy từ plan đầu tiên).
  if (sheet?.totals && cells.size) {
    const cols = cfg.budgetSheet?.budgetColumns ?? {};
    let dPool = 0;
    let dAdd = 0;
    for (const op of cells.values()) {
      const d = Number(op.params.new) - Number(op.params.old || 0);
      if (op.params.column === cols.additional) dAdd += d;
      else dPool += d;
    }
    sheet.totals = { pool: [sheet.totals.pool[0], sheet.totals.pool[0] + dPool], additional: [sheet.totals.additional[0], sheet.totals.additional[0] + dAdd] };
  }

  // ---- thao tác Meta ----
  const metaOps = [];
  const campaignRefByName = new Map(); // tên campaign tạo mới → ref đã giữ
  const updates = new Map(); // path đối tượng có sẵn → { field: { value, plan } }
  plans.forEach((p, i) => {
    const map = new Map();
    const tag = i ? `_${i + 1}` : '';
    for (const op of metaOpsOf(p)) if (op.ref) map.set(op.ref, op.ref + tag);
    for (const op of metaOpsOf(p)) {
      // Hai đề xuất cùng tạo một campaign (cùng tên): giữ lệnh tạo đầu tiên, ad set sau nối vào đó.
      if (op.ref && /\/campaigns$/.test(op.path) && op.params?.name && !keepSeparateCampaigns.has(i)) {
        const kept = campaignRefByName.get(op.params.name);
        if (kept) {
          map.set(op.ref, kept);
          continue;
        }
        campaignRefByName.set(op.params.name, map.get(op.ref));
      }
      if (/^\/\d+$/.test(op.path)) {
        const seen = updates.get(op.path) ?? {};
        const fresh = {};
        for (const [f, v] of Object.entries(op.params ?? {})) {
          if (f in seen) {
            if (!same(seen[f], v)) problems.push(`${op.summary?.object ?? op.path}: hai đề xuất đổi ${f} khác nhau (${JSON.stringify(seen[f])} và ${JSON.stringify(v)}).`);
          } else fresh[f] = v;
        }
        updates.set(op.path, { ...seen, ...fresh });
        if (!Object.keys(fresh).length) continue; // trùng hoàn toàn với thao tác đã có
        metaOps.push({ ...op, params: fresh });
        continue;
      }
      metaOps.push({ ...renameRefs(op, map), ...(op.ref ? { ref: map.get(op.ref) } : {}) });
    }
  });
  if (problems.length) throw new Error(`Không gộp được thành một link:\n  ${uniq(problems).join('\n  ')}`);

  // ---- phần hiển thị ----
  const budgets = [];
  for (const b of plans.flatMap((p) => p.budgets ?? [])) {
    const k = b.found ? `${b.tab}:${b.row}` : `x:${b.campaign}`;
    const at = budgets.findIndex((x) => (x.found ? `${x.tab}:${x.row}` : `x:${x.campaign}`) === k);
    if (at < 0) budgets.push(b);
    else if (b.total_before !== undefined && budgets[at].total_before === undefined) budgets[at] = b; // ưu tiên bản có tổng sau khi ghi sheet
  }
  const actions = uniq(plans.map((p) => p.action));
  const plan = newPlan(cfg, action ?? (actions.length === 1 ? actions[0] : 'combined'), description ?? plans.map((p) => p.description).join(' · '));
  plan.ops = [...cells.values(), ...metaOps];
  if (sheet) plan.sheet = sheet;
  if (!metaOps.length) plan.kind = 'sheet';
  if (budgets.length) plan.budgets = budgets;
  plan.warnings = uniq(plans.flatMap((p) => p.warnings ?? []));
  plan.notes = uniq(plans.flatMap((p) => p.notes ?? []));
  const parents = plans.map((p) => p.parent_campaign).filter(Boolean);
  if (parents.length) {
    plan.parent_campaign = parents[0];
    if (parents.length > 1) plan.parent_campaigns = parents;
  }
  const pages = plans.map((p) => p.page).filter(Boolean);
  if (pages.length) {
    plan.page = pages[0];
    if (pages.length > 1) plan.pages = pages;
  }
  plan.merged_from = plans.map((p) => p.plan_id).filter(Boolean);
  if (!plan.merged_from.length) delete plan.merged_from;
  return finalizePlan(plan, cfg);
}

/**
 * plan_combine: gộp các plan đang chờ duyệt (lập trong cùng một đề xuất) thành một plan mới; plan cũ bị huỷ (link cũ hết dùng).
 * Trả plan mới (chưa lưu). Hàm gọi lưu rồi mới huỷ plan cũ bằng cancelMerged.
 */
export async function loadPlansToCombine(store, ids, now = Date.now()) {
  const list = uniq((ids ?? []).map(String));
  if (list.length < 2) throw new Error('Cần ít nhất 2 plan_id để gộp.');
  const plans = [];
  for (const id of list) {
    const p = await store.getPlan(id);
    if (!p) throw new Error(`Không có plan ${id}.`);
    const st = effectiveStatus(p, now);
    if (st !== STATUS.PENDING) throw new Error(`Plan ${id} đang ở trạng thái ${st}: chỉ gộp được plan đang chờ duyệt (quá hạn thì lập lại).`);
    plans.push(p);
  }
  return plans;
}

/** Huỷ các plan đã gộp (chỉ plan còn chờ duyệt): link cũ không dùng được nữa, nhật ký ghi plan gộp. */
export async function cancelMerged(store, ids, mergedInto, now = Date.now()) {
  for (const id of ids) {
    await store.updatePlan(id, (r) => {
      if (effectiveStatus(r, now) !== STATUS.PENDING) return r;
      return { ...r, status: STATUS.REJECTED, result: { merged_into: mergedInto } };
    });
    await store.appendAction({ event: 'plan_merged', plan_id: id, merged_into: mergedInto });
  }
}
