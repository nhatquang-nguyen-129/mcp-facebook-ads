// Gợi ý ngân sách ngày cho ad set mới (rule ad set của business, KidsPlaza: adset.md S18). Chỉ GỢI Ý lúc tạo; người dùng nêu số thì theo người dùng.
// Không dùng Budget Scheduling của Meta: ngân sách ngày đặt một mức, hạ về mức chuẩn sau qua plan đổi ngân sách (không sớm hơn min_change_hours).
// Mọi con số (mức chuẩn, trần, số ngày đuổi, làm tròn, mức chênh) lấy từ post-ads.json budget_suggestion.

const ceilTo = (x, step) => Math.ceil(x / step) * step;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));


const lastDayOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Bài có ngày dừng là ưu đãi ngắn khi chạy không quá short_max_days ngày (tính cả ngày đầu và ngày dừng); dài hơn thì tính như bài thường. */
export function isShortRun(s, startDay, endDay) {
  return Boolean(endDay) && endDay - startDay + 1 <= (s.shortMaxDays ?? Infinity);
}

/**
 * Hàm thuần. s = cấu hình budget_suggestion ({ base, max, round, catchUpDays, nearGap, shortTarget, shortRound, shortMaxDays }), cap = trần ngân sách ngày của tài khoản.
 * startDay = ngày (1…31) ad set bắt đầu chạy, y / m = tháng chạy; endDay = ngày dừng (bài có ngày kết thúc) hoặc null;
 * firstDayFraction = phần còn lại của ngày đầu (tạo lúc 10:00 là 14/24; bắt đầu 00:00 là 1).
 * Bài ưu đãi ngắn (isShortRun): short_target ÷ số ngày chạy (ngày đầu tính theo phần còn lại), làm tròn lên short_round, sàn mức chuẩn, tối đa max.
 * Bài không ngày dừng hoặc chạy dài hơn short_max_days đuổi một bài lý tưởng chạy mức chuẩn từ ngày 1 (khoảng thiếu = chuẩn × số ngày đã qua,
 * giống nhau cho mọi track, không phụ thuộc camp): mức nhỏ nhất (bội số round, tối đa max) mà giữ rồi hạ dần vẫn về chuẩn trong catch_up_days ngày,
 * không vượt bài lý tưởng quá near_gap. Trả { amount, kind: 'short' | 'catch_up' | 'base', ... } để hiện lý do trên plan.
 */
export function suggestDailyBudget(s, { cap, y, m, startDay, endDay = null, firstDayFraction = 1 }) {
  const hi = Math.min(s.max, cap ?? s.max);
  const last = lastDayOf(y, m);
  if (isShortRun(s, startDay, endDay)) {
    // Ưu đãi ngắn: chỉ cần qua shortTarget một chút (mong muốn tổng trong shortTarget…shortMaxTotal). Sát ngày dừng không đạt thì chấp nhận
    // (tối đa max, người dùng chốt 2026-12-29); job không tăng để bù (người dùng chốt 2027-01-01).
    const days = endDay - startDay + 1;
    const effDays = days - 1 + Math.min(1, Math.max(0, firstDayFraction));
    const want = ceilTo(s.shortTarget / effDays, s.shortRound);
    const amount = clamp(want, Math.min(s.base, hi), hi);
    const total = Math.round(amount * effDays);
    return { kind: 'short', amount, days, effDays, total, reached: total >= s.shortTarget, over: total > s.shortMaxTotal, capped: want > hi };
  }
  const daysLeft = last - startDay + 1;
  const gap = s.base * (startDay - 1);
  const window = Math.max(1, Math.min(s.catchUpDays, daysLeft));
  const runDays = endDay ? endDay - startDay + 1 : null; // bài có ngày dừng dài hơn short_max_days: tính như bài thường
  if (gap <= (s.nearGap ?? 0) || hi <= s.base) return { kind: 'base', amount: Math.min(s.base, hi), gap, daysLeft, window, runDays };
  let pick = null;
  for (let x = ceilTo(s.base + 1, s.round); x <= hi; x += s.round) {
    const r = simulateGlide(s, x, gap);
    pick = { amount: x, ...r };
    if (r.days <= window && r.finalGap >= -(s.nearGap ?? 0)) break;
  }
  const reached = pick.days <= daysLeft;
  const reachDay = reached ? startDay + pick.days : null; // ngày về mức chuẩn (sáng ngày đó job hạ bậc cuối)
  return { kind: 'catch_up', runDays, amount: pick.amount, gap, window, daysLeft, catchUpDays: pick.days, changes: pick.changes, inWindow: pick.days <= window, reached, reachDay: reachDay && reachDay <= last ? reachDay : null };
}

/** Đã qua bao nhiêu giờ kể từ thời điểm iso (null nếu không đọc được). */
export function hoursSince(iso, now) {
  const t = Date.parse(iso ?? '');
  return Number.isFinite(t) ? (now - t) / 3_600_000 : null;
}

// ---------- Trượt dần về mức chuẩn (adset.md S18, S19; người dùng chốt 2027-01-01) ----------
// Mốc là một bài lý tưởng chạy mức chuẩn từ ngày 1 (giống nhau cho mọi track). Bài set sau đặt cao hơn rồi CHỈ GIỮ HOẶC HẠ,
// mỗi lần hạ không quá max_step_down (bội số round), không bao giờ tăng. Giữ càng lâu càng tốt (đuổi nhanh nhất, ít lần đổi nhất),
// hạ đúng lúc để về mức chuẩn mà không vượt bài lý tưởng quá mức chênh (near_gap).

const stepDown = (s) => s.maxStepDown ?? s.round;

/** Các mức từ d hạ dần mỗi ngày một bước max_step_down, đến trước mức chuẩn: [d, d − bước, …] (chỉ các mức > chuẩn). */
function glideLevels(s, d) {
  const out = [];
  for (let x = d; x > s.base; x = Math.max(s.base, Math.ceil((x - stepDown(s)) / s.round) * s.round)) out.push(x);
  return out;
}

/** Phần chi vượt mức chuẩn nếu từ hôm nay chạy mức d rồi mỗi ngày hạ một bước về chuẩn (ít nhất phải chi thêm chừng này). */
export function glideExcess(s, d) {
  return glideLevels(s, d).reduce((a, x) => a + x - s.base, 0);
}

/**
 * Mức ngân sách hôm nay cho bài đang đuổi (không bao giờ lớn hơn d). Chọn trong các mức từ d hạ xuống tối đa max_step_down
 * (bội số round) mức mà trượt tiếp về chuẩn cho chênh cuối gần 0 nhất, không vượt bài lý tưởng quá near_gap; bằng nhau thì giữ
 * (ít lần đổi). Đã vượt trước quá mức chênh dù hạ hết một bước thì hạ tiếp đến mức cao nhất còn trong mức chênh.
 */
export function keepOrLower(s, d, gap) {
  if (d <= s.base) return d;
  const tol = s.nearGap ?? 0;
  const final = (x) => gap - glideExcess(s, x); // chênh cuối nếu trượt từ mức x (âm là vượt)
  const floor = Math.max(s.base, d - stepDown(s));
  const cands = [d];
  for (let x = Math.ceil(d / s.round) * s.round - s.round; x >= floor; x -= s.round) cands.push(x);
  const ok = cands.filter((x) => final(x) >= -tol);
  if (ok.length) return ok.reduce((best, x) => (Math.abs(final(x)) < Math.abs(final(best)) ? x : best));
  for (let x = floor - s.round; x > s.base; x -= s.round) if (final(x) >= -tol) return x;
  return s.base;
}

/** Mô phỏng chi đủ ngân sách mỗi ngày, mỗi sáng giữ hoặc hạ: số ngày chạy trên chuẩn, số lần hạ, chênh còn lại (âm là vượt). */
export function simulateGlide(s, d, gap, maxDays = 62) {
  let amt = d;
  let g = gap;
  let days = 0;
  let changes = 0;
  while (amt > s.base && days < maxDays) {
    g -= amt - s.base;
    days++;
    const next = keepOrLower(s, amt, g);
    if (next < amt) changes++;
    amt = next;
  }
  return { days, changes, finalGap: g };
}
