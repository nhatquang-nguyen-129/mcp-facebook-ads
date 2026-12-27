// Plan cập nhật Campaign spending limit theo file ngân sách (campaign.md C19, C21, C22).
// Dùng khi ngân sách tổng trong sheet đổi giữa tháng, hoặc khi có camp cùng dòng chưa có spend_cap.
// Không bao giờ chặn vì ngân sách: không đặt được thì để trống và cảnh báo.

import { assertWriteAllowed, formatVnd } from '../guard/index.js';
import { guardConfig } from '../config.js';
import { allocateSpendCaps, budgetAfterSheetOps } from '../budget.js';
import { matchOfName, parseMonthArg } from './budgetsheet.js';
import { newPlan, finalizePlan, snapshot, sheetOpsOf } from './plans.js';

/** campaignId: một campaign bất kỳ của dòng ngân sách; plan tính lại cho mọi camp cùng dòng. */
export async function buildSpendCapPlan(client, cfg, campaignId, budgetLookup, { now = Date.now() } = {}) {
  if (!budgetLookup) throw new Error('Chưa cấu hình file ngân sách (budget-sheet.json và secret ID sheet): không tính được spend_cap.');
  const t = await client.fetchTarget(campaignId, { expect: 'campaign' });
  if (t.type !== 'campaign') throw new Error(`${campaignId} là ${t.type ?? 'đối tượng không xác định được loại'}, không phải campaign.`);
  const b = await budgetLookup(t.name, { campaignIds: [String(t.id)], now });
  if (!b.found) throw new Error(`Không tìm thấy dòng ngân sách cho ${t.name}: ${b.detail ?? ''} Không có dòng thì không đặt spend_cap{rule:budget_row}.`.trim());
  const alloc = allocateSpendCaps(b, { minCap: cfg.budgetSheet?.minSpendCap ?? null });
  if (!alloc.caps.length) {
    throw new Error(`Spend_cap của các camp cùng dòng (tab ${b.tab}, dòng ${b.row}) đã khớp ngân sách tổng ${formatVnd(b.total)}, không có gì cần đổi.${alloc.warnings.length ? ` Lưu ý: ${alloc.warnings.join(' ')}` : ''}`);
  }
  const gcfg = guardConfig(cfg);
  const plan = newPlan(cfg, 'spend-cap', `Cập nhật spend_cap theo ngân sách tổng ${formatVnd(b.total)} (tab ${b.tab}, dòng ${b.row})`);
  for (const c of alloc.caps) {
    const target = String(c.id) === String(t.id) ? t : await client.fetchTarget(c.id, { expect: 'campaign' });
    const op = { method: 'POST', path: `/${target.id}`, params: { spend_cap: String(c.new) }, target: snapshot(target) };
    assertWriteAllowed(op, { config: gcfg, target, now });
    op.summary = { action: 'Đổi spend cap', object: `Campaign "${target.name}" (${target.id})`, field: 'spend_cap', old: c.old ? formatVnd(c.old) : '—', new: formatVnd(c.new), note: c.old ? 'phần còn lại của ngân sách tổng{rule:spend_cap_update}' : 'camp chưa có spend_cap{rule:spend_cap}' };
    plan.ops.push(op);
  }
  plan.budgets = [b];
  plan.warnings = alloc.warnings;
  plan.notes = alloc.notes;
  return finalizePlan(plan, cfg);
}

/**
 * Plan ghi sheet ngân sách (plan_budget_*): thêm luôn thao tác đổi spend_cap của các campaign thuộc những dòng bị đổi,
 * tính theo ngân sách tổng SAU khi ghi (C21, C22). Một yêu cầu = một link: server ghi sheet trước rồi mới gửi Meta.
 * Không đổi được (tài khoản chưa cho tạo, camp ngoài phạm vi, dưới mức tối thiểu…) thì chỉ cảnh báo, plan vẫn ghi sheet.
 */
export async function addSpendCapsToSheetPlan(plan, { client, cfg, budgetLookup, now = Date.now(), skipRows = new Set() }) {
  const conf = cfg.budgetSheet;
  const cells = sheetOpsOf(plan);
  if (!cells.length || !budgetLookup || !conf?.match || !client) return plan;
  const gcfg = guardConfig(cfg);
  if (!gcfg.scope?.create) return plan; // spend_cap chỉ ở tài khoản có allow_create
  const ym = parseMonthArg(plan.sheet?.month, now);
  const keyOf = (op) => conf.match.map((x) => op.key?.[x.column] ?? '').join('|');
  // skipRows: "tab:row" đã được plan chạy bài tính spend_cap (cùng đề xuất), không tính lại
  const rows = [...new Map(cells.filter((o) => !skipRows.has(`${o.params.tab}:${o.params.row}`)).map((o) => [o.params.row, keyOf(o)])).entries()];
  if (!rows.length) return plan;
  let camps;
  try {
    camps = await client.getAll(`/${cfg.actId}/campaigns`, { fields: 'id,name,status,effective_status,spend_cap,created_time' }, 10);
  } catch (e) {
    plan.warnings.push(`Không đọc được campaign trên Meta để tính spend_cap (${e.message}): plan chỉ ghi sheet, spend_cap đổi sau bằng plan_spend_cap.`);
    return plan;
  }
  const minCap = conf.minSpendCap ?? null;
  const capOps = [];
  const budgets = [];
  const warnings = [];
  const notes = [];
  for (const [row, match] of rows) {
    const mine = camps.filter((c) => matchOfName(conf, c.name, ym) === match);
    if (!mine.length) {
      notes.push(`Dòng ${row}: chưa có campaign trên Meta, không có spend_cap cần đổi.`);
      continue;
    }
    let b;
    try {
      b = await budgetLookup(mine[0].name, { campaignIds: mine.map((c) => String(c.id)), now });
    } catch (e) {
      warnings.push(`Dòng ${row}: không đọc được ngân sách (${e.message}), không đổi spend_cap.`);
      continue;
    }
    if (!b?.found || b.tab !== plan.sheet?.tab || b.row !== row) {
      warnings.push(`Dòng ${row}: không khớp dòng ngân sách của campaign "${mine[0].name}"${b?.detail ? ` (${b.detail})` : ''}, không đổi spend_cap.`);
      continue;
    }
    const before = b.total;
    const after = { ...b, ...budgetAfterSheetOps(b, cells, conf.budgetColumns), total_before: before };
    budgets.push(after);
    const alloc = allocateSpendCaps(after, { minCap });
    warnings.push(...alloc.warnings);
    notes.push(...alloc.notes);
    for (const c of alloc.caps) {
      try {
        const t = await client.fetchTarget(c.id, { expect: 'campaign' });
        const op = { method: 'POST', path: `/${t.id}`, params: { spend_cap: String(c.new) }, target: snapshot(t) };
        assertWriteAllowed(op, { config: gcfg, target: t, now });
        op.summary = { action: 'Đổi spend cap', object: `Campaign "${t.name}" (${t.id})`, field: 'spend_cap', old: c.old ? formatVnd(c.old) : '—', new: formatVnd(c.new), note: c.old ? 'theo ngân sách tổng sau khi ghi sheet{rule:spend_cap_update}' : 'camp chưa có spend_cap{rule:spend_cap}' };
        capOps.push(op);
      } catch (e) {
        warnings.push(`Không đổi spend_cap của campaign ${c.id}: ${e.message}`);
      }
    }
  }
  plan.warnings.push(...warnings);
  plan.notes = [...(plan.notes ?? []), ...notes];
  if (budgets.length) plan.budgets = budgets;
  if (capOps.length) {
    plan.ops = [...plan.ops, ...capOps];
    delete plan.kind; // plan gộp sheet + Meta: trang duyệt hiện bảng ô sheet và thẻ campaign
    plan.description += `; đổi spend_cap ${capOps.length} campaign theo tổng mới`;
  }
  return finalizePlan(plan, cfg);
}
