// Plan cập nhật Campaign spending limit theo file ngân sách (campaign.md C19, C21, C22).
// Dùng khi ngân sách tổng trong sheet đổi giữa tháng, hoặc khi có camp cùng dòng chưa có spend_cap.
// Không bao giờ chặn vì ngân sách: không đặt được thì để trống và cảnh báo.

import { assertWriteAllowed, formatVnd } from '../guard/index.js';
import { guardConfig } from '../config.js';
import { allocateSpendCaps } from '../budget.js';
import { newPlan, finalizePlan, snapshot } from './plans.js';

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
    const op = { method: 'POST', path: `/${target.id}`, params: { spend_cap: String(c.new) }, force: false, target: snapshot(target) };
    assertWriteAllowed(op, { config: gcfg, target, now });
    op.summary = { action: 'Đổi spend cap', object: `Campaign "${target.name}" (${target.id})`, field: 'spend_cap', old: c.old ? formatVnd(c.old) : '—', new: formatVnd(c.new), note: c.old ? 'phần còn lại của ngân sách tổng{rule:spend_cap_update}' : 'camp chưa có spend_cap{rule:spend_cap}' };
    plan.ops.push(op);
  }
  plan.budgets = [b];
  plan.warnings = alloc.warnings;
  plan.notes = alloc.notes;
  return finalizePlan(plan, cfg);
}
