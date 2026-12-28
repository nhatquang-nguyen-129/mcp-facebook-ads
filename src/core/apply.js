// Apply một plan đã được NGƯỜI duyệt (docs/02-kien-truc.md mục 4.3).
// Thứ tự: kill switch → giới hạn/ngày → chuyển approved→applying (nguyên tử, kiểm hash + hạn) →
// preflight (đọc lại sheet ngân sách và Meta + chạy lại guard mọi op) → ghi sheet (nếu plan có ô sheet, một lệnh) → gửi Meta tuần tự,
// kiểm kill switch trước TỪNG bước, dừng ở lỗi đầu tiên. Sheet ghi lỗi thì không gửi gì lên Meta.

import { assertWriteAllowed, GuardError, HaltError } from '../guard/index.js';
import { guardConfig } from '../config.js';
import { resolveRefs } from '../template.js';
import { STATUS, planHash, validatePlanStructure, effectiveStatus, sheetOpsOf } from './plans.js';
import { startOfDayVN } from '../format.js';
import { sheetPreflight } from './budgetsheet.js';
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
export async function applyPlan(store, client, cfg, planId, { by, now = () => Date.now(), sheets = null } = {}) {
  await assertNotHalted(store);
  const peek = await store.getPlan(planId);
  const hasSheet = peek?.ops?.[0]?.method === 'SHEET';
  if (hasSheet && !sheets) throw new Error('Service chưa cấu hình đọc / ghi file ngân sách (secret ID sheet và mục manage của budget-sheet.json): không chạy được plan ngân sách.');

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
  const sheetOps = sheetOpsOf(plan); // luôn đứng đầu plan
  const k = sheetOps.length; // op Meta thứ j nằm ở vị trí k + j trong plan
  const metaOps = plan.ops.slice(k);
  const where = k && metaOps.length ? 'chưa ghi gì vào sheet, chưa gửi gì lên Meta' : k ? 'chưa ghi gì vào sheet' : 'chưa gửi gì lên Meta';

  // ---- Preflight: đọc lại sheet và Meta, chạy lại toàn bộ guard với dữ liệu MỚI. Có lỗi thì không ghi gì cả. ----
  const problems = [];
  if (k) {
    try {
      problems.push(...(await sheetPreflight(sheets.read, cfg, { ...plan, ops: sheetOps }, now())).map((p) => `Sheet: ${p}`));
    } catch (e) {
      problems.push(`Không đọc lại được file ngân sách: ${e.message}`);
    }
  }
  const gcfg = guardConfig(cfg);
  const targets = [];
  let adLinks = [];
  if (metaOps.length) {
    problems.push(...oneAdPerAdsetProblems(metaOps));
    // Lệnh tạo ad: nối campaign + bài viết theo plan gốc (chưa thay $ref) và tên campaign đọc MỚI từ Meta.
    // Ad gắn vào ad set có sẵn: đếm lại số ad của ad set ngay lúc chạy (phải còn 0).
    adLinks = buildAdLinks(metaOps, await readCampaignNames(client, adLinkIdsToRead(metaOps)), await readAdCounts(client, existingAdsetIdsOfAds(metaOps)));
    for (const [j, op] of metaOps.entries()) {
      try {
        let target;
        if (/^\/\d+$/.test(op.path)) target = await client.fetchTarget(op.path.slice(1), { expect: op.target?.type });
        assertWriteAllowed({ method: op.method, path: op.path, params: op.params }, { config: gcfg, target, now: now(), adLink: adLinks[j] });
        targets[j] = target;
      } catch (e) {
        problems.push(`#${k + j + 1}: ${e.message}`);
      }
    }
  }
  if (problems.length) {
    await store.updatePlan(planId, (r) => ({ ...r, status: STATUS.REJECTED, result: { preflight_problems: problems } }));
    await store.appendAction({ ...base, event: 'plan_rejected', problems });
    throw new GuardError('PLAN_REJECTED', `Guard từ chối plan (${where}):\n  ${problems.join('\n  ')}`);
  }

  // ---- Thực thi: ghi sheet ngân sách trước (một lệnh), rồi mới gửi Meta tuần tự ----
  await store.appendAction({ ...base, event: 'plan_start', ops: plan.ops.length, by: by ?? null, ...(k ? { budget_cells: k } : {}) });
  const done = [];
  const stop = async (failedAt, error) => {
    const result = { done, failed_at: failedAt, error };
    await store.updatePlan(planId, (r) => ({ ...r, status: STATUS.STOPPED, result }));
    await store.appendAction({ ...base, event: 'plan_stopped', at_op: failedAt });
    return { ok: false, status: STATUS.STOPPED, done, failedAt, error, total: plan.ops.length };
  };
  let verify = null;
  if (k) {
    try {
      await assertNotHalted(store);
      await sheets.write(sheetOps.map((o) => ({ tab: o.params.tab, a1: o.params.a1, value: o.params.new })));
    } catch (e) {
      await store.appendAction({ ...base, event: 'op', op_index: 1, endpoint: 'budget_sheet', payload: sheetOps.map((o) => o.params), result: { ok: false, error: e.message, code: e.code } });
      return stop(1, e.message);
    }
    for (const [i, o] of sheetOps.entries()) {
      await store.appendAction({ ...base, event: 'op', op_index: i + 1, method: 'SHEET', endpoint: `${o.params.tab}!${o.params.a1}`, payload: o.params, result: { ok: true } });
      done.push({ n: i + 1, id: `${o.params.tab}!${o.params.a1}`, what: `${o.summary?.object ?? ''} · ${o.params.column} → ${o.params.new}` });
    }
    // Đọc lại để xác nhận: lệch thì ghi vào kết quả (không ghi lại).
    try {
      const left = await sheetPreflight(sheets.read, cfg, { ...plan, ops: sheetOps.map((o) => ({ ...o, params: { ...o.params, old: o.params.new } })) }, now());
      const mismatch = left.filter((p) => /đã đổi từ|đã đổi vị trí/.test(p));
      if (mismatch.length) verify = mismatch;
    } catch {
      verify = ['Không đọc lại được để xác nhận.'];
    }
    // Sheet đọc lại không khớp số vừa ghi: không gửi tiếp lên Meta (spend_cap, bài… tính theo số mới của sheet).
    if (verify && metaOps.length) {
      await store.appendAction({ ...base, event: 'sheet_verify_failed', verify });
      const r = await stop(k + 1, `Đọc lại sheet sau khi ghi không khớp: ${verify.join(' ')} Chưa gửi gì lên Meta; kiểm tra sheet rồi lập plan mới.`);
      await store.updatePlan(planId, (x) => ({ ...x, result: { ...x.result, verify } }));
      return { ...r, verify };
    }
  }
  const refs = {};
  for (const [j, op] of metaOps.entries()) {
    const i = k + j;
    let params;
    const entry = { ...base, event: 'op', op_index: i + 1, method: op.method, endpoint: op.path };
    try {
      await assertNotHalted(store); // kill switch bật giữa chừng => dừng ngay
      params = resolveRefs(op.params, refs);
      const res = await client.postGuarded(op.path, params, { target: targets[j], adLink: adLinks[j] });
      if (op.ref && res.id) refs[op.ref] = String(res.id);
      await store.appendAction({ ...entry, payload: params, result: { ok: true, response: res } });
      done.push({ n: i + 1, id: String(res.id || op.path.slice(1)), what: op.summary?.object ?? op.path });
    } catch (e) {
      await store.appendAction({ ...entry, payload: params ?? op.params, result: { ok: false, error: e.message, code: e.code } });
      return stop(i + 1, e.message);
    }
  }
  const result = verify ? { done, verify } : { done };
  await store.updatePlan(planId, (r) => ({ ...r, status: STATUS.DONE, result }));
  await store.appendAction({ ...base, event: 'plan_done', ...(verify ? { verify } : {}) });
  return { ok: true, status: STATUS.DONE, done, total: plan.ops.length };
}
