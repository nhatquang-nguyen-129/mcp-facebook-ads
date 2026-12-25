// Phạm vi đối tượng agent được phép ghi. Mở dần theo từng giai đoạn; chỉ con người sửa file này.
// Quy tắc: rules/{COMPANY}/{DEPARTMENT}/campaign.md C11 (KidsPlaza: rules/kids/marketing). Không khớp rõ ràng => từ chối.

import { GuardError } from './errors.js';

/**
 * Giai đoạn 1: chỉ campaign ngành hàng (track = Category), chưa cho tạo mới.
 * Tài khoản có account.json allow_create: true (hiện chỉ tài khoản test) được tạo mới, vẫn chỉ trong các track dưới đây (config.js scopeFor).
 * Ngân sách luôn là ngân sách NGÀY đặt ở ad set (ABO) => không đổi ngân sách campaign, không dùng lifetime_budget.
 */
export const AGENT_SCOPE = Object.freeze({
  tracks: Object.freeze(['Category']),
  fields: Object.freeze({ campaign: Object.freeze(['status', 'name']), adset: Object.freeze(['daily_budget']) }),
  create: false,
});

const AI_MARKER = 'AI';
const SEGMENTS = 10; // objective|budget_group|region|category_level_1|year|month|optimization|track|pillar|group
const TRACK_INDEX = 7;

/** Tách pillar (thành phần ngay sau track) từ tên campaign. Tên sai cấu trúc => null. */
export function campaignPillar(name) {
  if (!campaignTrack(name)) return null;
  return name.split('|')[TRACK_INDEX + 1];
}

/** Tách track từ tên campaign (có hoặc không có đuôi |AI). Tên sai cấu trúc => null. */
export function campaignTrack(name) {
  if (typeof name !== 'string') return null;
  const parts = name.split('|');
  if (parts.length === SEGMENTS + 1 && parts[SEGMENTS] === AI_MARKER) parts.pop();
  if (parts.length !== SEGMENTS || parts.some((p) => !/^[A-Za-z0-9]+$/.test(p))) return null;
  return parts[TRACK_INDEX];
}

export function checkScopeConfig(scope) {
  const ok =
    scope &&
    (scope.tracks === null || (Array.isArray(scope.tracks) && scope.tracks.length > 0)) &&
    (scope.fields === null || (typeof scope.fields === 'object' && scope.fields !== undefined)) &&
    typeof scope.create === 'boolean';
  if (!ok) throw new GuardError('CONFIG', 'Thiếu hoặc sai phạm vi (scope) của agent.');
}

export function assertCreateInScope(scope, edge) {
  if (!scope.create) throw new GuardError('OUT_OF_SCOPE', `Tạo ${edge}: giai đoạn này agent chưa được tạo mới — làm thủ công trên Ads Manager.`);
}

export function assertTrackInScope(scope, name, where) {
  if (scope.tracks === null) return; // không giới hạn track
  const track = campaignTrack(name);
  if (track === null) throw new GuardError('OUT_OF_SCOPE', `${where}: tên không đúng quy ước nên không xác định được track (${JSON.stringify(name)}).`);
  if (!scope.tracks.includes(track)) {
    throw new GuardError('OUT_OF_SCOPE', `${where}: track "${track}" ngoài phạm vi agent (chỉ ${scope.tracks.join(', ')}).`);
  }
}

export function assertUpdateInScope(scope, target, params) {
  if (scope.fields !== null) {
    const allowed = Object.hasOwn(scope.fields, target.type) ? scope.fields[target.type] : [];
    for (const k of Object.keys(params)) {
      if (!allowed.includes(k)) {
        throw new GuardError('OUT_OF_SCOPE', `Đổi ${k} của ${target.type}: ngoài phạm vi agent (${target.type} chỉ được: ${allowed.join(', ') || 'không có'}).`);
      }
    }
  }
  if (target.type === 'campaign') {
    assertTrackInScope(scope, target.name, `Campaign ${target.id}`);
    if ('name' in params) assertTrackInScope(scope, params.name, 'Tên mới');
  } else {
    assertTrackInScope(scope, target.campaign_name, `Campaign chứa ${target.type} ${target.id}`);
  }
}

/**
 * Dừng khẩn cấp (nút trên trang /halt, chỉ người bấm): chỉ được bỏ qua phạm vi để TẮT ad hoặc campaign, không gì khác.
 * Quy ước mới tag `[AI] ` nằm ở tên ad (naming mục 7) nên dừng khẩn cấp tắt ad; campaign giữ để tắt camp cũ có tiền tố.
 */
export function isEmergencyPause(ctx, target, params) {
  return (
    ctx.emergency === true &&
    (target.type === 'ad' || target.type === 'campaign') &&
    Object.keys(params).length === 1 &&
    params.status === 'PAUSED'
  );
}
