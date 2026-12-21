// `apply`: kiểm tra hash → chạy lại toàn bộ guard (preflight, không ghi gì) →
// thực thi tuần tự, dừng ở lỗi đầu tiên, ghi log từng thao tác.

import { verifyPlan, checkHalt, assertWriteAllowed, GuardError } from './guard/index.js';
import { guardConfig, PATHS } from './config.js';
import { validatePlanStructure, printPlanTable } from './plan.js';
import { resolveRefs } from './template.js';
import { logAction, planAlreadyStarted } from './log.js';
import { red, green, bold } from './format.js';

export async function applyPlan(client, cfg, planPath) {
  const { content, hash, fileName } = verifyPlan(PATHS.plans, planPath);
  const plan = JSON.parse(content);
  validatePlanStructure(plan, cfg);
  if (planAlreadyStarted(PATHS.actionsLog, hash)) {
    throw new Error(`Plan ${fileName} đã được apply trước đó (xem logs/actions.jsonl). Không chạy lại — hãy tạo plan mới.`);
  }

  console.log(bold(`APPLY ${fileName}`));
  console.log(`SHA-256 khớp plans/.index: ${hash}\n`);
  printPlanTable(plan);

  // ---- Preflight: chạy lại toàn bộ guard với dữ liệu MỚI đọc từ API ----
  const gcfg = guardConfig(cfg);
  const targets = [];
  const problems = [];
  for (const [i, op] of plan.ops.entries()) {
    try {
      let target;
      if (/^\/\d+$/.test(op.path)) target = await client.fetchTarget(op.path.slice(1));
      assertWriteAllowed({ method: op.method, path: op.path, params: op.params, force: !!op.force }, { config: gcfg, target });
      targets[i] = target;
    } catch (e) {
      problems.push(`#${i + 1}: ${e.message}`);
    }
  }
  if (problems.length) {
    logAction(PATHS.actionsLog, { event: 'plan_rejected', plan: fileName, plan_sha256: hash, problems });
    throw new GuardError('PLAN_REJECTED', `Guard từ chối plan (chưa gửi gì lên Meta):\n  ${problems.join('\n  ')}`);
  }

  // ---- Thực thi ----
  logAction(PATHS.actionsLog, { event: 'plan_start', plan: fileName, plan_sha256: hash, ops: plan.ops.length });
  const refs = {};
  const done = [];
  for (const [i, op] of plan.ops.entries()) {
    let params;
    const base = { event: 'op', plan: fileName, plan_sha256: hash, op_index: i + 1, method: op.method, endpoint: op.path };
    try {
      checkHalt(PATHS.root); // .halt xuất hiện giữa chừng => dừng ngay
      params = resolveRefs(op.params, refs);
      const res = await client.postGuarded(op.path, params, { target: targets[i], force: !!op.force });
      if (op.ref && res.id) refs[op.ref] = String(res.id);
      logAction(PATHS.actionsLog, { ...base, payload: params, result: { ok: true, response: res } });
      done.push({ n: i + 1, id: res.id || op.path.slice(1), what: op.summary?.object });
      console.log(green(`✓ #${i + 1} ${op.summary?.action ?? ''} ${op.summary?.object ?? op.path}${res.id ? ' → id ' + res.id : ''}`));
    } catch (e) {
      logAction(PATHS.actionsLog, { ...base, payload: params ?? op.params, result: { ok: false, error: e.message, code: e.code } });
      logAction(PATHS.actionsLog, { event: 'plan_stopped', plan: fileName, plan_sha256: hash, at_op: i + 1 });
      console.error(red(`✗ #${i + 1} THẤT BẠI: ${e.message}`));
      if (done.length) console.error(`Đã thực hiện ${done.length} thao tác trước đó (đối tượng tạo mới đều ở trạng thái PAUSED): ${done.map((d) => d.id).join(', ')}`);
      console.error('Đã DỪNG. Các thao tác còn lại không được thực hiện.');
      return { ok: false, done, failedAt: i + 1 };
    }
  }
  logAction(PATHS.actionsLog, { event: 'plan_done', plan: fileName, plan_sha256: hash });
  console.log(green(`\nHoàn tất ${done.length}/${plan.ops.length} thao tác.`));
  return { ok: true, done };
}
