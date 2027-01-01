// Xem chi tiêu một campaign và gợi ý chỉnh ngân sách ngày theo rule (KidsPlaza: adset.md S18, S19). CHỈ ĐỌC: không lập plan, không ghi Meta.
// Gợi ý chỉ là đề xuất; người dùng đồng ý thì Claude lập plan_set_budget như mọi thay đổi khác.
// Con số lấy từ post-ads.json budget_suggestion: mức chuẩn, tối đa, làm tròn, mức chênh (near_gap), số giờ tối thiểu giữa hai lần đổi. Chỉ giữ hoặc hạ, không tăng.

import { formatVnd } from '../guard/index.js';
import { hoursSince, keepOrLower, simulateGlide } from './dailybudget.js';

const dayNo = (p) => Date.UTC(p.y, p.m - 1, p.d) / 86_400_000;
/** Số ngày chạy (tính cả ngày tạo và ngày dừng, lịch VN) của ad set có ngày dừng; không đọc được ngày tạo thì null. */
function runDays(a) {
  const c = Date.parse(a.created_time ?? '');
  const e = Date.parse(a.end_time ?? '');
  return Number.isFinite(c) && Number.isFinite(e) ? dayNo(vnDay(e)) - dayNo(vnDay(c)) + 1 : null;
}

const VN_OFFSET_MS = 7 * 3_600_000;
const pad = (n) => String(n).padStart(2, '0');
const ceilTo = (x, step) => Math.ceil(x / step) * step;

function vnDay(ms) {
  const t = new Date(ms + VN_OFFSET_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes() };
}
const vnText = (ms) => {
  const p = vnDay(ms);
  return `${pad(p.h)}:${pad(p.mi)} ${pad(p.d)}/${pad(p.m)}`;
};

/**
 * Hàm thuần. s = budget_suggestion; adsets = [{ id, name, effective_status, daily_budget, lifetime_budget, end_time, created_time, spent, lastAgentChange }].
 * Trả { reference, rows: [{ ...adset, kind, advice, amount|null, canChangeAt|null }] }. CHỈ GIỮ HOẶC HẠ, không bao giờ gợi ý tăng (người dùng chốt 2027-01-01).
 *  - reference = số một bài lý tưởng chạy mức chuẩn từ ngày 1 đã chi đến hết hôm qua (chuẩn × số ngày trọn đã qua);
 *    giống nhau cho mọi camp, mọi track.
 *  - Post đang đuổi (ngân sách > chuẩn): giữ khi giữ rồi hạ dần từng bậc vẫn về chuẩn với chênh cuối gần 0 nhất, không vượt quá near_gap;
 *    không thì hạ (thường một bậc round). Xem keepOrLower.
 *  - Post ở mức chuẩn: giữ; tụt hơn near_gap thì chỉ ghi chú, không tăng.
 *  - Post không tiêu hết ngân sách (a.recentDaily < under_delivery.pct% ngân sách ngày): chỉ cảnh báo (kind 'under').
 *  - Ưu đãi ngắn: dự kiến vượt short_max_total thì hạ; chưa tới short_target thì chấp nhận, giữ.
 */
export function reviewAdsets(s, { adsets, now, cap = null, lockSlackHours = 0 }) {
  const today = vnDay(now);
  const last = new Date(Date.UTC(today.y, today.m, 0)).getUTCDate();
  const daysLeft = last - today.d + 1; // tính cả hôm nay
  const reference = s.base * (today.d - 1); // bài lý tưởng đến hết hôm qua: mức hôm nay quyết cho cả ngày hôm nay (job chạy sáng sớm, phần đã chi hôm nay còn nhỏ)
  const live = (a) => a.effective_status === 'ACTIVE';
  const daily = (a) => Number(a.daily_budget) || 0;

  const rows = adsets.map((a) => {
    const lockedFrom = [a.created_time, a.lastAgentChange].map((t) => Date.parse(t ?? '')).filter(Number.isFinite);
    const lastChange = lockedFrom.length ? Math.max(...lockedFrom) : null;
    const lockHours = s.minChangeHours - lockSlackHours;
    const canChangeAt = lastChange !== null && hoursSince(new Date(lastChange).toISOString(), now) < lockHours ? lastChange + lockHours * 3_600_000 : null;
    const out = { ...a, amount: null, canChangeAt };
    if (Number(a.lifetime_budget) > 0) return { ...out, kind: 'skip', advice: 'Ngân sách trọn đời (camp live): không áp barem ngày.' };
    if (!live(a)) return { ...out, kind: 'skip', advice: `Không chạy (${a.effective_status ?? 'không rõ'}).` };
    const d = daily(a);
    const ud = s.underDelivery;
    const under = ud && Number.isFinite(a.recentDaily) && d > 0 && a.recentDaily < (d * ud.pct) / 100;
    const underText = under ? `Không tiêu hết ngân sách: ${ud.days} ngày gần nhất chi trung bình ${formatVnd(a.recentDaily)}/ngày (${Math.round((a.recentDaily / d) * 100)}% ngân sách ngày ${formatVnd(d)}); tăng cũng không chi thêm, xem lại bài / đối tượng.` : '';
    const r = review(a, d);
    if (under && r.kind !== 'lower') return { ...out, kind: 'under', amount: null, advice: underText };
    return { ...out, ...r };
  });
  return { reference, daysLeft, rows };

  function review(a, d) {
    const out = {};
    const rd = a.end_time ? runDays(a) : null;
    if (a.end_time && (rd === null || rd <= (s.shortMaxDays ?? Infinity))) {
      // Ưu đãi ngắn (chạy không quá short_max_days ngày): chỉ cần qua short_target một chút; dài hơn thì tính như bài thường (bên dưới).
      const end = vnDay(Date.parse(a.end_time));
      const left = end.y === today.y && end.m === today.m ? Math.max(0, end.d - today.d + 1) : daysLeft;
      const projected = a.spent + d * left;
      const want = `${formatVnd(s.shortTarget)}–${formatVnd(s.shortMaxTotal)}`;
      if (projected > s.shortMaxTotal && d > s.base && left > 0) {
        // Chi quá tay: hạ để tổng về gần shortTarget (không dưới mức chuẩn).
        const amount = Math.max(s.base, ceilTo(Math.max(0, s.shortTarget - a.spent) / left, s.shortRound));
        if (amount < d) return { ...out, kind: 'lower', amount, advice: `Ưu đãi ngắn: dự kiến ${formatVnd(projected)}, vượt mức mong muốn ${want}. Gợi ý hạ còn ${formatVnd(amount)}/ngày cho ${left} ngày còn lại.` };
      }
      if (projected >= s.shortTarget) return { ...out, kind: 'ok', advice: `Ưu đãi ngắn: dự kiến ${formatVnd(projected)} đến ngày dừng (mong muốn ${want}). Giữ.` };
      return { ...out, kind: 'warn', advice: `Ưu đãi ngắn: dự kiến ${formatVnd(projected)}, chưa tới ${formatVnd(s.shortTarget)}: chấp nhận, giữ (không tăng ngân sách).` };
    }
    const gap = reference - a.spent; // dương: còn thiếu so với bài lý tưởng
    const vs = `đã chi ${formatVnd(a.spent)}, bài chạy ${formatVnd(s.base)}/ngày từ ngày 1 đã chi ${formatVnd(reference)}`;
    if (d > s.base) {
      const amount = keepOrLower(s, d, gap);
      const sim = simulateGlide(s, amount, gap);
      const plan = `dự kiến về ${formatVnd(s.base)} sau khoảng ${sim.days} ngày, chênh cuối ${formatVnd(Math.abs(sim.finalGap))}${sim.finalGap < 0 ? ' (vượt)' : ''}`;
      if (amount < d) return { ...out, kind: 'lower', amount, advice: `Hạ dần (${vs}): ${formatVnd(d)} → ${formatVnd(amount)}, ${plan}.` };
      return { ...out, kind: 'ok', advice: `Đang đuổi (${vs}): giữ ${formatVnd(d)}, ${plan}.` };
    }
    if (gap > s.nearGap) return { ...out, kind: 'ok', advice: `Ở mức chuẩn nhưng tụt ${formatVnd(gap)} (${vs}): giữ, không tăng ngân sách{rule:budget_suggestion}.` };
    return { ...out, kind: 'ok', advice: `Ở mức chuẩn (${vs}). Giữ.` };
  }
}

/** Đọc ad set và số đã chi trong tháng (giờ VN) của campaign, lần đổi ngân sách gần nhất của agent; rồi gợi ý. Chỉ đọc. */
export async function reviewCampaignSpend(client, cfg, store, campaignId, { now = Date.now() } = {}) {
  const s = cfg.postAds?.budgetSuggestion;
  if (!s) throw new Error('Rule chưa khai báo budget_suggestion trong post-ads.json: không có barem để gợi ý.');
  const t = await client.fetchTarget(campaignId, { expect: 'campaign' });
  if (t.type !== 'campaign') throw new Error(`ID ${campaignId} là ${t.type ?? 'đối tượng không xác định được loại'}, không phải campaign.`);
  if (String(t.account_id ?? '').replace(/^act_/, '') !== cfg.accountId) throw new Error(`Campaign ${campaignId} thuộc tài khoản quảng cáo khác.`);
  const today = vnDay(now);
  const since = `${today.y}-${pad(today.m)}-01`;
  const until = `${today.y}-${pad(today.m)}-${pad(today.d)}`;
  const rows = await client.getAll(`/${t.id}/adsets`, { fields: 'id,name,status,effective_status,daily_budget,lifetime_budget,end_time,created_time' }, 10);
  const ins = await client.getAll(`/${t.id}/insights`, { level: 'adset', fields: 'adset_id,spend', time_range: JSON.stringify({ since, until }) }, 10);
  const spend = new Map(ins.map((r) => [String(r.adset_id), Math.round(Number(r.spend) || 0)]));
  const adsets = [];
  for (const a of rows) {
    const lastAgentChange = store && typeof store.lastBudgetChange === 'function' ? await store.lastBudgetChange(String(a.id)) : null;
    adsets.push({ ...a, id: String(a.id), spent: spend.get(String(a.id)) ?? 0, lastAgentChange });
  }
  return { campaign: { id: String(t.id), name: t.name, status: t.status, effective_status: t.effective_status }, since, until, ...reviewAdsets(s, { adsets, now, cap: cfg.maxDailyBudget }) };
}

export const KIND = { lower: '⬇ Hạ', ok: '✓ Giữ', warn: '⚠', under: '⚠ Không tiêu hết', skip: '–' };

/** Bảng markdown cho Claude trình bày; kèm lệnh plan_set_budget gợi ý (chưa lập plan). */
export function spendReviewMarkdown(r, s) {
  const lines = [
    `**Chi tiêu campaign "${r.campaign.name}" (${r.campaign.id})**, từ ${r.since} đến ${r.until} (giờ VN), còn ${r.daysLeft} ngày trong tháng tính cả hôm nay.`,
    `Mốc so sánh (một bài chạy ${formatVnd(s.base)}/ngày từ ngày 1): **${formatVnd(r.reference)}**. Chỉ giữ hoặc hạ, không tăng.`,
    r.campaign.effective_status && r.campaign.effective_status !== 'ACTIVE' ? `⚠ Campaign đang ${r.campaign.effective_status}: không post nào chạy.` : '',
    '',
    '| Ad set | Ngân sách ngày | Đã chi tháng | Gợi ý |',
    '|---|---|---|---|',
    ...r.rows.map((a) => {
      const lock = a.amount !== null && a.canChangeAt ? ` **Chưa đổi được đến ${vnText(a.canChangeAt)}** (${s.minChangeHours} giờ){rule:budget_change}.` : '';
      return `| ${a.name} (${a.id}) | ${Number(a.lifetime_budget) > 0 ? `trọn đời ${formatVnd(Number(a.lifetime_budget))}` : formatVnd(Number(a.daily_budget) || 0)} | ${formatVnd(a.spent)} | ${KIND[a.kind]} ${a.advice}${lock} |`;
    }),
  ].filter((l) => l !== '');
  const todo = r.rows.filter((a) => a.amount !== null);
  lines.push('');
  if (todo.length) {
    lines.push('Đề xuất (CHƯA lập plan; người dùng đồng ý thì gọi plan_set_budget cho từng ad set):');
    for (const a of todo) lines.push(`- plan_set_budget adset_id=${a.id} amount_vnd=${a.amount}${a.canChangeAt ? ` (chỉ từ ${vnText(a.canChangeAt)}, hoặc allow_within_min_hours khi người dùng yêu cầu rõ)` : ''}`);
  } else lines.push('Không có đề xuất chỉnh ngân sách.');
  return lines.join('\n');
}
