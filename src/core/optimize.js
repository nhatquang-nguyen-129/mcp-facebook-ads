// Tối ưu chi tiêu hằng ngày (rule business, KidsPlaza: adset.md S26). CHỈ ĐỌC: không lập plan, không ghi Meta hay sheet.
// Mục tiêu duy nhất hiện có: spend — các bài trong cùng camp chi gần bằng nhau (barem S18, S19 trong post-ads.json budget_suggestion).
// Sau này thêm mục tiêu khác (CPA, ROAS) bằng tham số goal.
// Quét các camp đang chạy của tháng thuộc track tài khoản được làm (lọc thêm theo camp hoặc thành phần tên), đọc Meta ở cấp tài khoản
// (vài lệnh gọi cho mọi camp), gợi ý ngân sách ngày từng bài; bài không tiêu hết hay dòng ngân sách dự kiến vượt tổng thì chỉ cảnh báo
// kèm gợi ý điều chuyển trong nhóm và nền tảng của service.

import { formatVnd, campaignTrack, vnYm } from '../guard/index.js';
import { guardConfig } from '../config.js';
import { vnDate } from '../budget.js';
import { reviewAdsets, KIND } from './spendreview.js';
import { budgetOverview, suggestTransfers, matchOfName } from './budgetsheet.js';
import { mdTable } from '../format.js';

export const GOALS = Object.freeze(['spend']);
const pad = (n) => String(n).padStart(2, '0');
const dayShift = (iso, k) => new Date(Date.parse(`${iso}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
const vnMidnight = (iso) => Date.parse(`${iso}T00:00:00+07:00`);

/**
 * tracks: chỉ xét các track này (job tự động, auto_optimize.tracks); vẫn trong phạm vi track của tài khoản.
 * filters: { <cột trong match_columns của budget-sheet.json>: giá trị } (ví dụ { category_level_1: 'Nutrition' }), so không phân biệt hoa thường.
 * Trả { camps, proposals, locked, under, warns, over, transfers, ... } để trình bày.
 */
export async function optimizeSpend({ client, cfg, store = null, sheets = null, now = Date.now(), goal = 'spend', campaignId = null, filters = {}, lockSlackHours = 0, tracks = null }) {
  if (!GOALS.includes(goal)) throw new Error(`Mục tiêu ${goal} chưa có. Hiện chỉ có: ${GOALS.join(', ')} (chi tiêu đều giữa các bài).`);
  const s = cfg.postAds?.budgetSuggestion;
  if (!s) throw new Error('Rule chưa khai báo budget_suggestion trong post-ads.json: không có barem để tối ưu.');
  const scope = guardConfig(cfg).scope;
  const conf = cfg.budgetSheet ?? null;
  const ym = vnYm(now);
  const keys = conf ? conf.match.map((x) => x.column) : [];
  for (const k of Object.keys(filters ?? {})) if (!keys.includes(k)) throw new Error(`Không lọc được theo ${k}. Lọc được theo: ${keys.join(', ') || '(chưa cấu hình budget-sheet.json)'}.`);
  const warnings = [];

  const all = await client.getAll(`/${cfg.actId}/campaigns`, { fields: 'id,name,status,effective_status', effective_status: ['ACTIVE'] }, 10);
  const running = all.filter((c) => c.effective_status === 'ACTIVE');
  const trackOk = (c) => {
    const t = campaignTrack(c.name, scope.name);
    return t !== null && (scope.tracks === null || scope.tracks.includes(t)) && (tracks === null || tracks.includes(t));
  };
  const inMonth = (c) => !conf || matchOfName(conf, c.name, ym) !== null;
  const filterOk = (c) => {
    const p = String(c.name ?? '').split('|');
    return Object.entries(filters ?? {}).every(([col, v]) => String(p[conf.match.find((m) => m.column === col).index] ?? '').toLowerCase() === String(v).trim().toLowerCase());
  };
  let camps;
  if (campaignId) {
    camps = running.filter((c) => String(c.id) === String(campaignId));
    if (!camps.length) throw new Error(`Campaign ${campaignId} không đang chạy trên tài khoản này.`);
    if (!trackOk(camps[0])) throw new Error(`Campaign ${campaignId} không thuộc track agent được làm.`);
  } else camps = running.filter((c) => inMonth(c) && trackOk(c) && filterOk(c));
  const base = { goal, ym, filters, campaignId, camps: [], proposals: [], locked: [], under: [], warns: [], over: [], transfers: [], warnings };
  if (!camps.length) return base;

  // ---- đọc Meta ở cấp tài khoản ----
  const ids = new Set(camps.map((c) => String(c.id)));
  const today = vnDate(now);
  const since = `${ym.y}-${pad(ym.m)}-01`;
  const adsets = (await client.getAll(`/${cfg.actId}/adsets`, { fields: 'id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,end_time,created_time', effective_status: ['ACTIVE'] }, 20)).filter((a) => ids.has(String(a.campaign_id)));
  const ins = await client.getAll(`/${cfg.actId}/insights`, { level: 'adset', fields: 'adset_id,spend', time_range: JSON.stringify({ since, until: today }) }, 20);
  const spent = new Map(ins.map((r) => [String(r.adset_id), Math.round(Number(r.spend) || 0)]));
  const ud = s.underDelivery;
  const recent = new Map();
  let recentFrom = null;
  if (ud) {
    recentFrom = dayShift(today, -ud.days);
    const rows = await client.getAll(`/${cfg.actId}/insights`, { level: 'adset', fields: 'adset_id,spend', time_range: JSON.stringify({ since: recentFrom, until: dayShift(today, -1) }) }, 20);
    for (const r of rows) recent.set(String(r.adset_id), Math.round(Number(r.spend) || 0));
  }
  const byCamp = new Map(camps.map((c) => [String(c.id), []]));
  for (const a of adsets) {
    const id = String(a.id);
    const lastAgentChange = store && typeof store.lastBudgetChange === 'function' ? await store.lastBudgetChange(id) : null;
    // Chỉ xét không tiêu hết khi bài đã chạy trọn đủ số ngày (tạo trước 00:00 của ngày đầu khoảng xét).
    const full = ud && Date.parse(a.created_time ?? '') <= vnMidnight(recentFrom);
    byCamp.get(String(a.campaign_id)).push({ ...a, id, spent: spent.get(id) ?? 0, lastAgentChange, recentDaily: full ? Math.round((recent.get(id) ?? 0) / ud.days) : undefined });
  }

  let daysLeft = null;
  for (const c of camps) {
    const r = reviewAdsets(s, { adsets: byCamp.get(String(c.id)), now, cap: cfg.maxDailyBudget, lockSlackHours });
    daysLeft = r.daysLeft;
    const camp = { id: String(c.id), name: c.name, reference: r.reference, rows: r.rows };
    base.camps.push(camp);
    for (const a of r.rows) {
      const item = { campaign: camp, adset: a };
      if (a.kind === 'under') base.under.push(item);
      else if (a.kind === 'warn') base.warns.push(item);
      else if (a.amount !== null && a.canChangeAt) base.locked.push(item);
      else if (a.amount !== null) base.proposals.push(item);
    }
  }
  base.daysLeft = daysLeft;

  // ---- đối chiếu ngân sách tổng của dòng (chỉ cảnh báo) + gợi ý điều chuyển trong nhóm / nền tảng của service ----
  if (sheets && conf?.manage) {
    try {
      const ov = await budgetOverview({ read: sheets.read, client, cfg, ym, now });
      const delta = new Map(); // match → thay đổi ngân sách ngày nếu áp mọi đề xuất
      for (const { campaign, adset } of base.proposals) {
        const k = matchOfName(conf, campaign.name, ym);
        if (k) delta.set(k, (delta.get(k) ?? 0) + adset.amount - (Number(adset.daily_budget) || 0));
      }
      const touched = new Set(camps.map((c) => matchOfName(conf, c.name, ym)).filter(Boolean));
      const rows = ov.rows.map((r) => {
        if (!touched.has(r.match) || r.spent === null || !ov.meta?.started) return r;
        const projected = r.spent + Math.max(0, (r.daily ?? 0) + (delta.get(r.match) ?? 0)) * ov.daysLeft;
        if (projected > r.total) base.over.push({ row: r.row, label: r.label, total: r.total, spent: r.spent, projected });
        return { ...r, projected: Math.max(r.projected ?? 0, projected) };
      });
      const overRows = new Set(base.over.map((o) => o.row));
      const underMatches = new Set(base.under.map(({ campaign }) => matchOfName(conf, campaign.name, ym)));
      const t = suggestTransfers(cfg, { ...ov, rows, warnings: [] });
      base.transfers = t.transfers.filter((x) => overRows.has(x.to_row));
      base.surplusRows = rows.filter((r) => underMatches.has(r.match) && r.projected !== null && r.projected < r.total).map((r) => ({ row: r.row, label: r.label, left: r.total - r.projected }));
      warnings.push(...ov.warnings.filter((w) => !/^Chưa (có|khai báo)/.test(w)));
    } catch (e) {
      warnings.push(`Không đối chiếu được ngân sách tổng trong sheet: ${e.message}`);
    }
  }
  return base;
}

const shortName = (n) => String(n ?? '');

export function optimizeMarkdown(cfg, r) {
  const s = cfg.postAds.budgetSuggestion;
  const scope = r.campaignId ? `campaign ${r.campaignId}` : Object.keys(r.filters ?? {}).length ? Object.entries(r.filters).map(([k, v]) => `${k} = ${v}`).join(', ') : 'mọi track được phép';
  const lines = [`**Tối ưu chi tiêu (mục tiêu: chi đều giữa các bài) · ${scope} · tháng ${pad(r.ym.m)}/${r.ym.y}**${r.daysLeft ? `, còn ${r.daysLeft} ngày` : ''}. Chỉ đọc, chưa lập plan.`];
  if (!r.camps.length) {
    lines.push('Không có campaign đang chạy khớp phạm vi.', ...r.warnings.map((w) => `⚠️ ${w}`));
    return lines.join('\n');
  }
  const posts = r.camps.reduce((a, c) => a + c.rows.filter((x) => x.kind !== 'skip').length, 0);
  const kept = r.camps.reduce((a, c) => a + c.rows.filter((x) => x.kind === 'ok').length, 0);
  lines.push(`${r.camps.length} camp · ${posts} bài đang chạy · đề xuất đổi ${r.proposals.length} · giữ ${kept} · chưa đổi được (${s.minChangeHours} giờ) ${r.locked.length} · không tiêu hết ${r.under.length}`);
  if (r.proposals.length) {
    lines.push(
      '',
      mdTable(
        r.proposals.map(({ campaign, adset: a }) => ({
          camp: shortName(campaign.name),
          adset: `${a.name} (${a.id})`,
          cur: formatVnd(Number(a.daily_budget) || 0),
          spent: formatVnd(a.spent),
          next: `${KIND[a.kind]} ${formatVnd(a.amount)}`,
        })),
        [
          { key: 'camp', label: 'Camp' },
          { key: 'adset', label: 'Ad set' },
          { key: 'cur', label: 'Ngày', align: 'right' },
          { key: 'spent', label: 'Đã chi', align: 'right' },
          { key: 'next', label: 'Đề xuất', align: 'right' },
        ]
      )
    );
  }
  if (r.locked.length) lines.push('', `Chưa đổi được (${s.minChangeHours} giờ){rule:budget_change}: ${r.locked.map(({ adset: a }) => `${a.id} → ${formatVnd(a.amount)}`).join('; ')}.`);
  for (const { adset: a } of r.under) lines.push(`⚠️ ${a.name} (${a.id}): ${a.advice}`);
  for (const { adset: a } of r.warns) lines.push(`⚠️ ${a.name} (${a.id}): ${a.advice}`);
  for (const o of r.over) lines.push(`⚠️ Dòng ngân sách ${o.row} "${o.label}": áp đề xuất thì dự kiến chi ${formatVnd(o.projected)}, vượt tổng ${formatVnd(o.total)} (chỉ cảnh báo).`);
  if (r.surplusRows?.length) lines.push(`ℹ️ Dòng có bài không tiêu hết, dự kiến dư: ${r.surplusRows.map((x) => `dòng ${x.row} ${formatVnd(x.left)}`).join('; ')}.`);
  if (r.transfers.length) {
    lines.push(`💡 Gợi ý điều chuyển (chỉ gợi ý; người dùng ra lệnh thì gọi plan_budget_transfer): ${r.transfers.map((t) => `${t.from_row === null ? 'phần chưa phân bổ' : `dòng ${t.from_row}`} → dòng ${t.to_row} ${formatVnd(t.amount)}`).join('; ')}.`);
  } else if (r.over.length) lines.push('💡 Không có dòng nào dư để điều chuyển; có thể xin thêm ngân sách bổ sung.');
  lines.push(...r.warnings.map((w) => `⚠️ ${w}`));
  const items = r.proposals.map(({ adset: a }) => ({ adset_id: a.id, amount_vnd: a.amount }));
  if (items.length) lines.push('', `Người dùng đồng ý (có thể bỏ bớt) thì gọi plan_set_budget với items = ${JSON.stringify(items)} (một plan, một link duyệt).`);
  else lines.push('', 'Không có đề xuất đổi ngân sách.');
  return lines.join('\n');
}
