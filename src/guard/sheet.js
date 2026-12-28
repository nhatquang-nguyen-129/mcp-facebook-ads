// Guard cho thao tác ghi sheet ngân sách (op method SHEET). Hàm thuần, chạy lúc lập plan và chạy lại với dữ liệu MỚI đọc ngay trước khi ghi.
// Giới hạn cứng (người dùng chốt 2026-12-27):
//   - chỉ dòng của nền tảng của service (filters[platform_column], ví dụ Facebook) và budget_group thuộc manage.budget_groups;
//     không bao giờ đụng dòng của nền tảng khác (thuế), nên không thể chuyển tiền giữa các nền tảng;
//   - địa chỉ ô (a1) lưu lúc lập plan phải khớp vị trí hiện tại của cột theo tiêu đề (chèn / xoá cột thì từ chối);
//   - chỉ 3 cột budget_columns; initial chỉ ghi vào ô trống hoặc 0, số theo manage.allocation_rounding (nếu có);
//   - chỉ tab tháng hiện tại hoặc tháng sau (giờ VN), không bao giờ tab trần / taxonomy (protected_tabs, cap.tab);
//   - không thêm / xoá dòng: chỉ sửa ô của dòng đã có, dòng phải còn đúng nội dung như lúc lập plan;
//   - ô phải còn đúng giá trị cũ như lúc lập plan (ai sửa sheet trong lúc chờ duyệt thì dừng);
//   - tổng sau plan không vượt trần (budget_cap) khi trần đã khai báo; chưa khai báo trần thì chỉ cảnh báo ở plan, không chặn.

import { formatVnd } from './money.js';

/** Tên tab của tháng (y, m) theo mẫu trong budget-sheet.json. */
export function tabOf(conf, y, m) {
  return conf.tab.replace('{MM}', String(m).padStart(2, '0')).replace('{YYYY}', String(y));
}

/** { y, m } theo giờ Việt Nam. */
export function vnYm(now) {
  const d = new Date(now + 7 * 3_600_000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 };
}

export function addMonths({ y, m }, k) {
  const i = y * 12 + (m - 1) + k;
  return { y: Math.floor(i / 12), m: (i % 12) + 1 };
}

/** Tab được phép ghi: tháng hiện tại và tháng sau (giờ VN). */
export function writableTabs(conf, now) {
  const cur = vnYm(now);
  return [tabOf(conf, cur.y, cur.m), tabOf(conf, ...Object.values(addMonths(cur, 1)))];
}

const KINDS = ['initial', 'adjusted', 'additional'];
const same = (a, b) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort());

/**
 * Kiểm tra mọi thao tác ghi sheet của một plan. Trả danh sách lỗi (rỗng = được ghi).
 * state: { tab, rows: Map<row, { row, managed, key, cells: { initial, adjusted, additional } }> } đọc từ sheet.
 * caps: { initial: số | null, additional: số | null } từ tab trần; null = chưa khai báo (không chặn).
 */
/** Chữ cột kiểu A1 từ chỉ số cột (0 = A). */
export function colLetter(i) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Số phân bổ đầu tháng hợp lệ: đúng small hoặc bội số dương của step (manage.allocation_rounding). */
export function allocationAllowed(amount, { small, step }) {
  return Number.isSafeInteger(amount) && amount > 0 && (amount === small || amount % step === 0);
}

export function sheetOpsProblems(ops, { conf, state, caps, now }) {
  const out = [];
  const mg = conf?.manage;
  if (!mg) return ['Chưa cấu hình manage trong budget-sheet.json: không ghi sheet.'];
  if (!ops.length) return ['Plan không có thao tác.'];
  if (ops.length > mg.maxOpsPerPlan) out.push(`Plan có ${ops.length} ô, vượt giới hạn ${mg.maxOpsPerPlan} ô mỗi plan.`);
  const colKind = Object.fromEntries(KINDS.map((k) => [conf.budgetColumns[k], k]));
  const allowedTabs = writableTabs(conf, now);
  const touched = new Set();
  const after = new Map(); // row -> cells sau plan
  for (const [i, op] of ops.entries()) {
    const n = `#${i + 1}`;
    const p = op.params ?? {};
    if (op.method !== 'SHEET') {
      out.push(`${n}: không phải thao tác ghi sheet.`);
      continue;
    }
    if (p.tab !== state.tab) out.push(`${n}: tab ${p.tab} khác tab của plan ${state.tab}.`);
    if (mg.protectedTabs.includes(p.tab) || p.tab === mg.capTab) out.push(`${n}: tab ${p.tab} không bao giờ được ghi.`);
    if (!allowedTabs.includes(p.tab)) out.push(`${n}: chỉ ghi tab tháng hiện tại hoặc tháng sau (${allowedTabs.join(', ')}), không ghi ${p.tab}.`);
    const kind = colKind[p.column];
    if (!kind) {
      out.push(`${n}: cột ${p.column} không phải cột ngân sách (${KINDS.map((k) => conf.budgetColumns[k]).join(', ')}).`);
      continue;
    }
    // Địa chỉ ghi (a1) lưu lúc lập plan phải đúng vị trí hiện tại của cột theo tiêu đề: có người chèn / xoá / đổi chỗ cột
    // thì kiểm tra theo tên vẫn đạt nhưng a1 cũ trỏ sang cột khác, ghi vào sẽ đè nhầm ô.
    const idx = state.colIndex?.[p.column];
    const want = Number.isInteger(idx) && idx >= 0 ? `${colLetter(idx)}${p.row}` : null;
    if (want !== p.a1) out.push(`${n}: cột ${p.column} đã đổi vị trí so với lúc lập plan (plan ghi ${p.a1}, hiện tại ở ${want ?? 'không tìm thấy'}). Lập plan mới.`);
    const key = `${p.row}|${kind}`;
    if (touched.has(key)) out.push(`${n}: ô dòng ${p.row} cột ${p.column} xuất hiện hai lần trong plan.`);
    touched.add(key);
    const r = state.rows.get(p.row);
    if (!r) {
      out.push(`${n}: dòng ${p.row} không còn trong tab ${state.tab}.`);
      continue;
    }
    if (!same(r.key, op.key)) out.push(`${n}: dòng ${p.row} đã đổi nội dung so với lúc lập plan (có thể bị chèn / xoá dòng). Lập plan mới.`);
    if (!r.managed) out.push(`${n}: dòng ${p.row} không thuộc ${mg.budgetGroups.join(', ')} · ${mg.platform}: service không được ghi.`);
    const cur = r.cells[kind];
    if (!Number.isSafeInteger(cur)) out.push(`${n}: ô dòng ${p.row} cột ${p.column} hiện không phải số.`);
    else if (cur !== p.old) out.push(`${n}: ô dòng ${p.row} cột ${p.column} đã đổi từ ${formatVnd(p.old)} thành ${formatVnd(cur)} sau khi lập plan. Lập plan mới.`);
    if (!Number.isSafeInteger(p.new)) {
      out.push(`${n}: giá trị mới phải là số nguyên VNĐ.`);
      continue;
    }
    if (kind === 'initial' && p.old !== 0) out.push(`${n}: ${p.column} dòng ${p.row} đã có ${formatVnd(p.old)}: phân bổ đầu tháng chỉ ghi vào ô trống hoặc 0; đổi số đã phân bổ thì dùng điều chuyển.`);
    if (kind === 'initial' && p.new <= 0) out.push(`${n}: ${p.column} phải dương.`);
    if (kind === 'initial' && p.new > 0 && mg.allocationRounding && !allocationAllowed(p.new, mg.allocationRounding)) {
      out.push(`${n}: ${p.column} dòng ${p.row} = ${formatVnd(p.new)}: phân bổ đầu tháng chỉ nhận ${formatVnd(mg.allocationRounding.small)} hoặc bội số của ${formatVnd(mg.allocationRounding.step)}.`);
    }
    if (kind === 'additional' && p.new < 0) out.push(`${n}: ${p.column} không được âm.`);
    const cells = after.get(p.row) ?? { ...r.cells };
    cells[kind] = p.new;
    after.set(p.row, cells);
  }
  for (const [row, c] of after) {
    const total = c.initial + c.adjusted + c.additional;
    if (total < 0) out.push(`Dòng ${row}: ngân sách tổng sau plan ${formatVnd(total)} âm.`);
  }
  // Trần của nhóm: cộng mọi dòng được quản lý của tab, trước và sau plan.
  let poolBefore = 0;
  let poolAfter = 0;
  let addBefore = 0;
  let addAfter = 0;
  for (const r of state.rows.values()) {
    if (!r.managed) continue;
    const c0 = r.cells;
    const c1 = after.get(r.row) ?? c0;
    const v = (x) => (Number.isSafeInteger(x) ? x : 0);
    poolBefore += v(c0.initial) + v(c0.adjusted);
    poolAfter += v(c1.initial) + v(c1.adjusted);
    addBefore += v(c0.additional);
    addAfter += v(c1.additional);
  }
  if (caps?.initial !== null && caps?.initial !== undefined && poolAfter > caps.initial && poolAfter > poolBefore) {
    out.push(`Tổng ${conf.budgetColumns.initial} + ${conf.budgetColumns.adjusted} sau plan ${formatVnd(poolAfter)} vượt trần initial ${formatVnd(caps.initial)}.`);
  }
  if (caps?.additional !== null && caps?.additional !== undefined && addAfter > caps.additional && addAfter > addBefore) {
    out.push(`Tổng ${conf.budgetColumns.additional} sau plan ${formatVnd(addAfter)} vượt trần additional ${formatVnd(caps.additional)}.`);
  }
  return out;
}
