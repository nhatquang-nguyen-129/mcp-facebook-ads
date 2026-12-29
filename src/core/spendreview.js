// Xem chi tiêu một campaign và gợi ý chỉnh ngân sách ngày theo rule (KidsPlaza: adset.md S18, S19). CHỈ ĐỌC: không lập plan, không ghi Meta.
// Gợi ý chỉ là đề xuất; người dùng đồng ý thì Claude lập plan_set_budget như mọi thay đổi khác.
// Con số lấy từ post-ads.json budget_suggestion: mức chuẩn, tối đa, làm tròn, số ngày đuổi, số giờ tối thiểu giữa hai lần đổi.

import { formatVnd } from '../guard/index.js';
import { hoursSince } from './dailybudget.js';

const VN_OFFSET_MS = 7 * 3_600_000;
const pad = (n) => String(n).padStart(2, '0');
const floorTo = (x, step) => Math.floor(x / step) * step;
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
 * Trả { reference, rows: [{ ...adset, kind, advice, amount|null, canChangeAt|null }] }.
 *  - reference = số đã chi trung bình của các post đang chạy ở mức chuẩn (không ngày dừng); không có thì trung bình mọi post đang chạy không ngày dừng.
 *  - Post đang đuổi (ngân sách > chuẩn): đã kịp thì hạ về chuẩn; sẽ kịp trước lần đổi được tiếp theo (min_change_hours) thì hạ bớt để kịp vừa đúng lúc đó; còn xa thì giữ.
 *  - Post ở mức chuẩn mà tụt xa: gợi ý mức đuổi theo S18 (không giới hạn bước tăng, chỉ trần ngày và max của rule).
 *  - Post không tiêu hết ngân sách (a.recentDaily < under_delivery.pct% ngân sách ngày): không gợi ý tăng, chỉ cảnh báo (kind 'under').
 *  - Post có ngày dừng: dự kiến tới ngày dừng có qua short_target không.
 */
export function reviewAdsets(s, { adsets, now, cap = null, lockSlackHours = 0 }) {
  const today = vnDay(now);
  const last = new Date(Date.UTC(today.y, today.m, 0)).getUTCDate();
  const daysLeft = last - today.d + 1; // tính cả hôm nay
  const horizonDays = s.minChangeHours / 24; // sau khi đổi thì phải giữ ít nhất chừng này ngày
  const live = (a) => a.effective_status === 'ACTIVE';
  const daily = (a) => Number(a.daily_budget) || 0;
  const open = adsets.filter((a) => live(a) && !a.end_time && daily(a) > 0);
  const atBase = open.filter((a) => daily(a) <= s.base);
  const refSet = atBase.length ? atBase : open;
  const reference = refSet.length ? Math.round(refSet.reduce((x, a) => x + a.spent, 0) / refSet.length) : null;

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
    if (a.end_time) {
      const end = vnDay(Date.parse(a.end_time));
      const left = end.y === today.y && end.m === today.m ? Math.max(0, end.d - today.d + 1) : daysLeft;
      const projected = a.spent + d * left;
      const want = `${formatVnd(s.shortTarget)}–${formatVnd(s.shortMaxTotal)}`;
      if (projected > s.shortMaxTotal && d > s.base && left > 0) {
        // Chi quá tay: hạ để tổng về gần shortTarget (không dưới mức chuẩn).
        const amount = Math.max(s.base, ceilTo(Math.max(0, s.shortTarget - a.spent) / left, s.shortRound));
        if (amount < d) return { ...out, kind: 'lower', amount, advice: `Post có ngày dừng: dự kiến ${formatVnd(projected)}, vượt mức mong muốn ${want}. Gợi ý hạ còn ${formatVnd(amount)}/ngày cho ${left} ngày còn lại.` };
      }
      if (projected >= s.shortTarget) return { ...out, kind: 'ok', advice: `Post có ngày dừng: dự kiến ${formatVnd(projected)} đến ngày dừng (mong muốn ${want}). Giữ.` };
      const need = left > 0 ? Math.min(cap ?? Infinity, s.max, ceilTo((s.shortTarget - a.spent) / left, s.shortRound)) : null;
      if (!need || need <= d) return { ...out, kind: 'warn', advice: `Post có ngày dừng: dự kiến ${formatVnd(projected)}, không đạt ${formatVnd(s.shortTarget)} trong mức tối đa ${formatVnd(Math.min(cap ?? Infinity, s.max))}/ngày: chấp nhận, giữ.` };
      return { ...out, kind: 'raise', amount: need, advice: `Post có ngày dừng: dự kiến ${formatVnd(projected)}, chưa qua ${formatVnd(s.shortTarget)}. Gợi ý ${formatVnd(need)}/ngày cho ${left} ngày còn lại (tối đa ${formatVnd(s.max)}).` };
    }
    if (reference === null) return { ...out, kind: 'ok', advice: 'Chưa có post để so.' };
    const gap = reference - a.spent; // dương: còn thiếu so với mức chung
    const near = s.nearGap ?? 0;
    const slow = s.slowDownDays ?? horizonDays;
    if (d > s.base) {
      // Post đang đuổi chỉ giữ hoặc hạ, không bao giờ tăng lại (tránh lên xuống liên tục).
      if (gap <= near) return { ...out, kind: 'lower', amount: s.base, advice: `Đã gần bằng mức chung (đã chi ${formatVnd(a.spent)}, mức chung ${formatVnd(reference)}, chênh ≤ ${formatVnd(near)}): về ${formatVnd(s.base)}.` };
      const daysToCatch = gap / (d - s.base);
      if (daysToCatch < slow) {
        // Giảm tốc dần: mức mới vừa đủ kịp sau slow ngày, làm tròn xuống; lần đổi sau (≥ min_change_hours) lại hạ tiếp cho đến khi gần bằng.
        const amount = Math.max(s.base, floorTo(s.base + gap / slow, s.round));
        if (amount < d) return { ...out, kind: 'lower', amount, advice: `Sắp đuổi kịp (còn thiếu ${formatVnd(gap)}, với ${formatVnd(d)}/ngày sẽ kịp sau khoảng ${Math.round(daysToCatch * 24)} giờ): giảm tốc còn ${formatVnd(amount)}, hạ dần đến khi gần bằng rồi về ${formatVnd(s.base)}.` };
      }
      return { ...out, kind: 'ok', advice: `Đang đuổi: còn thiếu ${formatVnd(gap)}, dự kiến kịp sau khoảng ${Math.ceil(daysToCatch)} ngày. Giữ ${formatVnd(d)}.` };
    }
    // Ở mức chuẩn: chỉ tăng khi tụt sau mức chung hơn near_gap (gần bằng thì giữ, tránh lên xuống liên tục).
    const window = Math.max(1, Math.min(s.catchUpDays, daysLeft));
    const target = Math.min(s.max, ceilTo(s.base + gap / window, s.round));
    if (gap > near && target > d) {
      return { ...out, kind: 'raise', amount: target, advice: `Tụt sau mức chung ${formatVnd(gap)}: theo rule{rule:budget_suggestion} gợi ý ${formatVnd(target)}/ngày (đuổi trong ${window} ngày).` };
    }
    return { ...out, kind: 'ok', advice: `Ở mức chung (đã chi ${formatVnd(a.spent)}, mức chung ${formatVnd(reference)}). Giữ.` };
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

export const KIND = { lower: '⬇ Hạ', raise: '⬆ Tăng', ok: '✓ Giữ', warn: '⚠', under: '⚠ Không tiêu hết', skip: '–' };

/** Bảng markdown cho Claude trình bày; kèm lệnh plan_set_budget gợi ý (chưa lập plan). */
export function spendReviewMarkdown(r, s) {
  const lines = [
    `**Chi tiêu campaign "${r.campaign.name}" (${r.campaign.id})**, từ ${r.since} đến ${r.until} (giờ VN), còn ${r.daysLeft} ngày trong tháng tính cả hôm nay.`,
    r.reference === null ? 'Chưa có post đang chạy không ngày dừng để làm mức chung.' : `Mức chung (đã chi trung bình của các post đang chạy ở mức chuẩn ${formatVnd(s.base)}): **${formatVnd(r.reference)}**.`,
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
