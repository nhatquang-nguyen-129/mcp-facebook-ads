// Gợi ý ngân sách ngày cho ad set mới (rule ad set của business, KidsPlaza: adset.md S18). Chỉ GỢI Ý lúc tạo; người dùng nêu số thì theo người dùng.
// Không dùng Budget Scheduling của Meta: ngân sách ngày đặt một mức, hạ về mức chuẩn sau qua plan đổi ngân sách (không sớm hơn min_change_hours).
// Mọi con số (mức chuẩn, trần, số ngày đuổi, làm tròn) lấy từ post-ads.json budget_suggestion.

const VN_OFFSET_MS = 7 * 3_600_000;

const ceilTo = (x, step) => Math.ceil(x / step) * step;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** Ngày (theo lịch VN) của một thời điểm: { y, m, d }. */
function vnDay(ms) {
  const t = new Date(ms + VN_OFFSET_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

const lastDayOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * Hàm thuần. s = cấu hình budget_suggestion ({ base, max, round, catchUpDays, shortTarget, shortRound }), cap = trần ngân sách ngày của tài khoản.
 * startDay = ngày (1…31) ad set bắt đầu chạy, y / m = tháng chạy; endDay = ngày dừng (bài có ngày kết thúc) hoặc null.
 * running = số đã chi trong tháng của từng post đang chạy trong camp (không tính post có ngày dừng), null khi camp mới.
 * Trả { amount, kind: 'short' | 'catch_up' | 'base', ... } để hiện lý do trên plan.
 */
export function suggestDailyBudget(s, { cap, y, m, startDay, endDay = null, running = null }) {
  const hi = Math.min(s.max, cap ?? s.max);
  const last = lastDayOf(y, m);
  if (endDay) {
    // Post có ngày dừng: chỉ cần vừa qua shortTarget trong số ngày chạy (mong muốn tổng trong shortTarget…shortMaxTotal).
    // Tối đa max như post thường (người dùng chốt 2026-12-29): chạy sát ngày thì chấp nhận không đạt shortTarget; sàn là mức chuẩn.
    const days = endDay - startDay + 1;
    const want = ceilTo(s.shortTarget / days, s.shortRound);
    const amount = clamp(want, Math.min(s.base, hi), hi);
    const total = amount * days;
    return { kind: 'short', amount, days, total, reached: total >= s.shortTarget, over: total > s.shortMaxTotal, capped: want > hi };
  }
  const daysLeft = last - startDay + 1;
  const fromPosts = Array.isArray(running) && running.length > 0;
  // Khoảng cách cần đuổi = số đã chi trung bình của các post đang chạy; chưa có post nào thì coi như một post chạy mức chuẩn từ đầu tháng.
  const gap = fromPosts ? Math.round(running.reduce((a, x) => a + x, 0) / running.length) : s.base * (startDay - 1);
  if (gap <= 0) return { kind: 'base', amount: Math.min(s.base, hi), gap: 0, posts: fromPosts ? running.length : 0, daysLeft };
  const window = Math.max(1, Math.min(s.catchUpDays, daysLeft));
  const amount = clamp(ceilTo(s.base + gap / window, s.round), s.base, hi);
  const rate = amount - s.base; // các post kia vẫn chi khoảng mức chuẩn mỗi ngày
  const catchUpDays = rate > 0 ? Math.ceil(gap / rate) : null;
  const reached = catchUpDays !== null && catchUpDays <= daysLeft;
  const reachDay = reached ? startDay + catchUpDays : null; // ngày nên hạ về mức chuẩn (có thể = ngày sau ngày cuối tháng nếu đuổi kịp đúng hết tháng)
  return { kind: 'catch_up', amount, gap, posts: fromPosts ? running.length : 0, window, daysLeft, catchUpDays, reached, reachDay: reachDay && reachDay <= last ? reachDay : null };
}

/**
 * Ước mức ngày khi không đọc được số đã chi: mức chuẩn + step cho mỗi stepDays ngày đã qua trong tháng, tối đa max (và trần tài khoản).
 * Không cấu hình unknownSpend => mức chuẩn. Hàm thuần.
 */
export function estimateDailyBudget(s, { cap, startDay }) {
  const hi = Math.min(s.max, cap ?? s.max);
  const u = s.unknownSpend;
  const steps = u ? Math.floor((startDay - 1) / u.stepDays) : 0;
  const amount = clamp(s.base + steps * (u?.step ?? 0), Math.min(s.base, hi), hi);
  const from = u ? steps * u.stepDays + 1 : 1;
  return { kind: 'unknown', amount, steps, stepDays: u?.stepDays ?? null, step: u?.step ?? null, from, to: u ? from + u.stepDays - 1 : null };
}

/**
 * Số đã chi trong tháng (đến hôm nay) của các post đang chạy trong campaign: ad set effective_status ACTIVE, không có end_time.
 * Chỉ đọc Meta. Trả mảng số tiền (có thể rỗng).
 */
export async function runningPostSpends(client, campaignId, { y, m, now }) {
  const adsets = await client.getAll(`/${campaignId}/adsets`, { fields: 'id,effective_status,end_time' }, 10);
  const running = adsets.filter((a) => a.effective_status === 'ACTIVE' && !a.end_time).map((a) => String(a.id));
  if (!running.length) return [];
  const pad = (n) => String(n).padStart(2, '0');
  const since = `${y}-${pad(m)}-01`;
  const today = vnDay(now);
  const until = `${today.y}-${pad(today.m)}-${pad(today.d)}`;
  const rows = until < since ? [] : await client.getAll(`/${campaignId}/insights`, { level: 'adset', fields: 'adset_id,spend', time_range: JSON.stringify({ since, until }) }, 10);
  const spend = new Map(rows.map((r) => [String(r.adset_id), Math.round(Number(r.spend) || 0)]));
  return running.map((id) => spend.get(id) ?? 0);
}

/** Đã qua bao nhiêu giờ kể từ thời điểm iso (null nếu không đọc được). */
export function hoursSince(iso, now) {
  const t = Date.parse(iso ?? '');
  return Number.isFinite(t) ? (now - t) / 3_600_000 : null;
}
