// Phạm vi đối tượng agent được phép ghi. Mở dần theo từng giai đoạn; chỉ con người sửa file này.
// Quy tắc: rules/{COMPANY}/{DEPARTMENT}/campaign.md C11 (KidsPlaza: rules/kids/marketing). Không khớp rõ ràng => từ chối.

import { GuardError } from './errors.js';

/**
 * Phạm vi mặc định: chưa track nào (track agent được làm khai báo ở account.json tracks), chưa cho tạo mới.
 * Tài khoản có account.json allow_create: true được tạo mới, vẫn chỉ trong các track của tài khoản (config.js scopeFor).
 * Ngân sách luôn là ngân sách NGÀY đặt ở ad set (ABO) => không đổi ngân sách campaign, không dùng lifetime_budget.
 * name: cấu trúc tên campaign của business ({ segments, track, pillar, legacySuffix }, từ post-ads.json campaign_name); thiếu => không đọc được track nào.
 */
export const AGENT_SCOPE = Object.freeze({
  tracks: Object.freeze([]),
  fields: Object.freeze({ campaign: Object.freeze(['status', 'name']), adset: Object.freeze(['daily_budget']) }),
  create: false,
  name: null,
});

const okIndex = (i, n) => Number.isInteger(i) && i >= 0 && i < n;
const okShape = (s) => !!s && Number.isInteger(s.segments) && s.segments >= 2 && okIndex(s.track, s.segments) && (s.pillar === undefined || s.pillar === null || okIndex(s.pillar, s.segments));

function nameParts(name, shape) {
  if (typeof name !== 'string' || !okShape(shape)) return null;
  const parts = name.split('|');
  if (shape.legacySuffix && parts.length === shape.segments + 1 && parts[shape.segments] === shape.legacySuffix) parts.pop();
  if (parts.length !== shape.segments || parts.some((p) => !/^[A-Za-z0-9]+$/.test(p))) return null;
  return parts;
}

/** Tách track từ tên campaign theo cấu trúc tên của business (có hoặc không có đuôi cũ). Tên sai cấu trúc hoặc không có cấu trúc => null. */
export function campaignTrack(name, shape) {
  return nameParts(name, shape)?.[shape.track] ?? null;
}

/** Tách pillar từ tên campaign theo cấu trúc tên của business. Tên sai cấu trúc => null. */
export function campaignPillar(name, shape) {
  const p = nameParts(name, shape);
  return p && okIndex(shape.pillar, shape.segments) ? p[shape.pillar] : null;
}

export function checkScopeConfig(scope) {
  const ok =
    scope &&
    (scope.tracks === null || Array.isArray(scope.tracks)) &&
    (scope.name === null || scope.name === undefined || okShape(scope.name)) &&
    (scope.fields === null || (typeof scope.fields === 'object' && scope.fields !== undefined)) &&
    typeof scope.create === 'boolean';
  if (!ok) throw new GuardError('CONFIG', 'Thiếu hoặc sai phạm vi (scope) của agent.');
}

export function assertCreateInScope(scope, edge) {
  if (!scope.create) throw new GuardError('OUT_OF_SCOPE', `Tạo ${edge}: giai đoạn này agent chưa được tạo mới — làm thủ công trên Ads Manager.`);
}

export function assertTrackInScope(scope, name, where) {
  if (scope.tracks === null) return; // không giới hạn track
  if (!scope.tracks.length) throw new GuardError('OUT_OF_SCOPE', `${where}: tài khoản chưa khai báo track nào agent được làm (account.json tracks).`);
  if (!scope.name) throw new GuardError('OUT_OF_SCOPE', `${where}: rule chưa khai báo cấu trúc tên campaign (post-ads.json campaign_name) nên không xác định được track.`);
  const track = campaignTrack(name, scope.name);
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
