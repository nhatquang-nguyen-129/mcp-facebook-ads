// Phần riêng của business cho agent (rules/{COMPANY}/{DEPARTMENT}/agent.json), không bắt buộc:
//   instructions: hướng dẫn thêm gửi Claude khi kết nối (nối sau hướng dẫn chung).
//   tools: { <tên tool>: "mô tả thêm" } nối sau mô tả chung của tool (ví dụ quy trình, ví dụ tên theo naming của business).
//   rule_refs: { <khoá>: "<mã rule>" } để thông báo của code dẫn tới đúng mục rule của business. Code chỉ ghi khoá {rule:<khoá>};
//     có mã thì thành " (<mã>)", không có thì bỏ trống. Code không gắn cứng mã rule của business nào.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const KEY = /^[a-z][a-z0-9_]*$/;
const TOOL = /^[a-z][a-z0-9_]*$/;

/** Hàm thuần: kiểm tra và chuẩn hoá agent.json. */
export function parseAgent(json) {
  const bad = (m) => {
    throw new Error(`agent.json: ${m}`);
  };
  if (!json || typeof json !== 'object' || Array.isArray(json)) bad('phải là object.');
  const instructions = json.instructions ?? '';
  if (typeof instructions !== 'string') bad('instructions phải là chuỗi.');
  const tools = {};
  for (const [k, v] of Object.entries(json.tools ?? {})) {
    if (k.startsWith('_')) continue;
    if (!TOOL.test(k) || typeof v !== 'string' || !v.trim()) bad(`tools.${k} phải là chuỗi không rỗng.`);
    tools[k] = v.trim();
  }
  const refs = {};
  for (const [k, v] of Object.entries(json.rule_refs ?? {})) {
    if (k.startsWith('_')) continue;
    if (!KEY.test(k) || typeof v !== 'string' || !v.trim() || /[{}]/.test(v)) bad(`rule_refs.${k} phải là chuỗi không rỗng, không có { }.`);
    refs[k] = v.trim();
  }
  return Object.freeze({ instructions: instructions.trim(), tools: Object.freeze(tools), refs: Object.freeze(refs) });
}

/** agent.json trong thư mục rule; không có file => phần rỗng (code vẫn chạy, thông báo không kèm mã rule). */
export function loadAgent(rulesDir) {
  const file = join(rulesDir, 'agent.json');
  if (!existsSync(file)) return parseAgent({});
  return parseAgent(JSON.parse(readFileSync(file, 'utf8')));
}

const TOKEN = /\{rule:([a-z][a-z0-9_]*)\}/g;

/** Thay {rule:<khoá>} trong một chuỗi bằng " (<mã>)" hoặc bỏ trống. */
export function resolveRuleText(text, refs) {
  return typeof text === 'string' ? text.replace(TOKEN, (_, k) => (refs?.[k] ? ` (${refs[k]})` : '')) : text;
}

/**
 * Thay {rule:<khoá>} trong mọi chuỗi của một giá trị (plan, kết quả tool). Trả bản mới, không sửa bản gốc.
 * Chỉ đi vào mảng và object thường; object dùng lại nhiều chỗ (hoặc vòng tham chiếu) được chép một lần và giữ nguyên quan hệ.
 */
export function resolveRuleRefs(value, refs, seen = new Map()) {
  if (typeof value === 'string') return resolveRuleText(value, refs);
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const v of value) out.push(resolveRuleRefs(v, refs, seen));
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value; // Date, Map… giữ nguyên
  const out = {};
  seen.set(value, out);
  for (const [k, v] of Object.entries(value)) out[k] = resolveRuleRefs(v, refs, seen);
  return out;
}
