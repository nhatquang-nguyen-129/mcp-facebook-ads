// Apply một plan đã được NGƯỜI duyệt (docs/02-kien-truc.md mục 4.3).
// Thứ tự: kill switch → giới hạn/ngày → chuyển approved→applying (nguyên tử, kiểm hash + hạn) →
// preflight (đọc lại từ Meta + chạy lại guard mọi op) → thực thi tuần tự, kiểm kill switch trước TỪNG op, dừng ở lỗi đầu tiên.

import { assertWriteAllowed, GuardError, HaltError } from '../guard/index.js';
import { guardConfig } from '../config.js';
import { resolveRefs } from '../template.js';
import { STATUS, planHash, validatePlanStructure, effectiveStatus } from './plans.js';
import { startOfDayVN } from '../format.js';
import { adLinkIdsToRead, readCampaignNames, buildAdLinks, oneAdPerAdsetProblems, existingAdsetIdsOfAds, readAdCounts } from './adlink.js';

async function assertNotHalted(store) {
  const h = await store.getHalt();
  if (h?.on) {
    throw new HaltError(`ĐÃ DỪNG KHẨN CẤP (bật bởi ${h.by ?? '?'} lúc ${h.at ?? '?'}). Không gửi gì lên Meta. Chỉ con người tắt được trên trang /halt.`);
  }
}

/**
 * Trả về { ok, status, done, failedAt?, error? }.
 * Lỗi trước khi gửi bất kỳ thao tác nào được ném ra (GuardError/HaltError/Error) và plan không đổi trạng thái,
 * trừ khi preflight guard từ chối (plan chuyển rejected).
 */
export async function applyPlan(store, client, cfg, planId, { by, now = () => Date.now() } = {}) {
  await assertNotHalted(store);

  const applied = await store.countApplyStartsSince(startOfDayVN(now()));
  if (applied >= cfg.maxAppliesPerDay) {
    throw new GuardError('DAILY_LIMIT', `Hôm nay đã apply ${applied} plan, chạm giới hạn ${cfg.maxAppliesPerDay}/ngày. Để mai hoặc người dùng nâng MAX_APPLIES_PER_DAY.`);
  }

  // Chuyển trạng thái nguyên tử: hai lệnh apply cùng lúc thì chỉ một lệnh qua.
  const plan = await store.updatePlan(planId, (r) => {
    const st = effectiveStatus(r, now());
    if (st === STATUS.PENDING) throw new GuardError('NOT_APPROVED', 'Plan chưa được người duyệt. Người dùng phải bấm "Duyệt" trên trang duyệt trước.');
    if (st !== STATUS.APPROVED) throw new GuardError('PLAN_STATE', `Plan đang ở trạng thái ${st}. Không chạy lại; cần làm tiếp thì lập plan mới.`);
    const h = planHash(r);
    if (h !== r.sha256 || r.approval?.sha256 !== h) throw new GuardError('PLAN_TAMPERED', 'Nội dung plan không khớp mã băm lúc duyệt. Từ chối thực thi.');
    if (String(r.account_id) !== cfg.accountId) throw new GuardError('PLAN_ACCOUNT', 'Plan dành cho tài khoản quảng cáo khác cấu hình hiện tại.');
    if (r.context !== cfg.label) throw new GuardError('PLAN_CONTEXT', `Plan lập cho ${r.context}, service này phục vụ ${cfg.label}. Từ chối thực thi.`);
    if (r.policy_version !== cfg.policyVersion) {
      throw new GuardError('PLAN_POLICY', `Plan được kiểm tra theo bộ rule ${r.policy_version}, server đang chạy ${cfg.policyVersion}. Lập plan mới.`);
    }
    return { ...r, status: STATUS.APPLYING, apply_started_at: new Date(now()).toISOString(), apply_by: by ?? null };
  });
  validatePlanStructure(plan, cfg);
  const base = { plan_id: planId, plan_sha256: plan.sha256 };

  // ---- Preflight: chạy lại toàn bộ guard với dữ liệu MỚI đọc từ Meta ----
  const gcfg = guardConfig(cfg);
  const targets = [];
  const problems = [...oneAdPerAdsetProblems(plan.ops)];
  // Lệnh tạo ad: nối campaign + bài viết theo plan gốc (chưa thay $ref) và tên campaign đọc MỚI từ Meta.
  // Ad gắn vào ad set có sẵn: đếm lại số ad của ad set ngay lúc chạy (phải còn 0).
  const adLinks = buildAdLinks(plan.ops, await readCampaignNames(client, adLinkIdsToRead(plan.ops)), await readAdCounts(client, existingAdsetIdsOfAds(plan.ops)));
  for (const [i, op] of plan.ops.entries()) {
    try {
      let target;
      if (/^\/\d+$/.test(op.path)) target = await client.fetchTarget(op.path.slice(1), { expect: op.target?.type });
      assertWriteAllowed({ method: op.method, path: op.path, params: op.params, force: !!op.force }, { config: gcfg, target, now: now(), adLink: adLinks[i] });
      targets[i] = target;
    } catch (e) {
      problems.push(`#${i + 1}: ${e.message}`);
    }
  }
  if (problems.length) {
    await store.updatePlan(planId, (r) => ({ ...r, status: STATUS.REJECTED, result: { preflight_problems: problems } }));
    await store.appendAction({ ...base, event: 'plan_rejected', problems });
    throw new GuardError('PLAN_REJECTED', `Guard từ chối plan (chưa gửi gì lên Meta):\n  ${problems.join('\n  ')}`);
  }

  // ---- Thực thi ----
  await store.appendAction({ ...base, event: 'plan_start', ops: plan.ops.length, by: by ?? null });
  const refs = {};
  const done = [];
  for (const [i, op] of plan.ops.entries()) {
    let params;
    const entry = { ...base, event: 'op', op_index: i + 1, method: op.method, endpoint: op.path };
    try {
      await assertNotHalted(store); // kill switch bật giữa chừng => dừng ngay
      params = resolveRefs(op.params, refs);
      const res = await client.postGuarded(op.path, params, { target: targets[i], force: !!op.force, adLink: adLinks[i] });
      if (op.ref && res.id) refs[op.ref] = String(res.id);
      await store.appendAction({ ...entry, payload: params, result: { ok: true, response: res } });
      done.push({ n: i + 1, id: String(res.id || op.path.slice(1)), what: op.summary?.object ?? op.path });
    } catch (e) {
      await store.appendAction({ ...entry, payload: params ?? op.params, result: { ok: false, error: e.message, code: e.code } });
      const result = { done, failed_at: i + 1, error: e.message };
      await store.updatePlan(planId, (r) => ({ ...r, status: STATUS.STOPPED, result }));
      await store.appendAction({ ...base, event: 'plan_stopped', at_op: i + 1 });
      return { ok: false, status: STATUS.STOPPED, done, failedAt: i + 1, error: e.message, total: plan.ops.length };
    }
  }
  await store.updatePlan(planId, (r) => ({ ...r, status: STATUS.DONE, result: { done } }));
  await store.appendAction({ ...base, event: 'plan_done' });
  return { ok: true, status: STATUS.DONE, done, total: plan.ops.length };
}
