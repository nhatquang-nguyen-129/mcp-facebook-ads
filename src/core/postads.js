// Lập plan chạy quảng cáo từ một bài viết có sẵn (quy trình "Thêm bài mới" trong rule ad set của business).
// Chỉ ĐỌC từ Meta. Campaign của tháng đã có thì thêm 1 ad set + 1 ad; chưa có thì tạo campaign + 1 ad set + 1 ad.
// Trạng thái khi tạo theo account.json create_status (mặc định PAUSED; ACTIVE thì chạy ngay khi người duyệt bấm duyệt).
// Mọi giá trị riêng của business (vị trí thành phần tên, objective, đối tượng, mã tỉnh…) lấy từ post-ads.json (postads-config.js).

import { assertWriteAllowed, parseVnd, formatVnd, aiAdName, GuardError } from '../guard/index.js';
import { guardConfig } from '../config.js';
import { pageInstagramForGuard, pageById } from '../pages.js';
import { buildAdLinks, oneAdPerAdsetProblems } from './adlink.js';
import { checkPost } from './readers.js';
import { newPlan, finalizePlan, snapshot } from './plans.js';
import { allocateSpendCaps, budgetAfterSheetOps } from '../budget.js';
import { suggestDailyBudget, estimateDailyBudget, runningPostSpends } from './dailybudget.js';
import { mergePlans } from './combine.js';
import { addSpendCapsToSheetPlan } from './spendcap.js';

const VN_OFFSET_MS = 7 * 3_600_000; // Asia/Saigon, không có giờ mùa hè

/** Giờ Việt Nam của một thời điểm: { y, m (1-12), d, h }. */
function vnParts(ms) {
  const t = new Date(ms + VN_OFFSET_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours() };
}

const pad = (n) => String(n).padStart(2, '0');

/**
 * Giờ bắt đầu theo rule lịch chạy: trước giờ cắt thì chạy ngay (không gửi start_time), từ giờ cắt trở đi thì 00:00 hôm sau (giờ VN).
 * Trả { startTime: chuỗi ISO +0700 hoặc null, y, m } — y/m là tháng bắt đầu chạy, dùng để so với tên campaign.
 */
export function startOf(nowMs, lateStartHour) {
  const p = vnParts(nowMs);
  if (p.h < lateStartHour) return { startTime: null, y: p.y, m: p.m };
  const next = vnParts(Date.UTC(p.y, p.m - 1, p.d + 1) - VN_OFFSET_MS);
  return { startTime: `${next.y}-${pad(next.m)}-${pad(next.d)}T00:00:00+0700`, y: next.y, m: next.m };
}

function splitName(name, segments, what) {
  const parts = String(name ?? '').split('|');
  if (parts.length !== segments || parts.some((p) => !/^[A-Za-z0-9]+$/.test(p))) {
    throw new Error(`Tên ${what} phải có đúng ${segments} thành phần chữ/số ngăn bằng "|" (nhận: ${JSON.stringify(name)}). Đọc get_rules naming-convention.`);
  }
  return parts;
}

/**
 * Ngày kết thúc người dùng nêu (YYYY-MM-DD, giờ VN) => end_time 23:59 ngày đó. Không nêu => null (không gửi end_time).
 * Phải từ ngày bắt đầu chạy trở đi và không quá ngày cuối của tháng chạy (camp chỉ chạy trong tháng).
 */
export function endTimeOf(endDate, start, nowMs) {
  if (endDate === undefined || endDate === null || endDate === '') return null;
  const m = String(endDate).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(`end_date phải có dạng YYYY-MM-DD (nhận: ${JSON.stringify(endDate)}).`);
  const [y, mo, d] = m.slice(1).map(Number);
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) throw new Error(`end_date ${endDate} không phải ngày hợp lệ.`);
  if (y !== start.y || mo !== start.m) throw new Error(`end_date ${endDate} phải nằm trong tháng chạy của campaign (${start.y}-${pad(start.m)}).`);
  const startDay = start.startTime ? Number(start.startTime.slice(8, 10)) : vnParts(nowMs).d;
  if (d < startDay) throw new Error(`end_date ${endDate} trước ngày bắt đầu chạy.`);
  return `${endDate}T23:59:00+0700`;
}

/**
 * Giờ kết thúc camp Livestream (C27) người dùng nêu: "YYYY-MM-DD HH:mm" giờ VN => ISO +0700. Bắt buộc, phải sau lúc lập plan.
 */
export function liveEndOf(endTime, nowMs) {
  if (endTime === undefined || endTime === null || endTime === '') {
    throw new Error('Camp Livestream cần giờ kết thúc{rule:live}: hỏi người dùng phiên live kết thúc lúc nào (giờ VN) rồi gọi lại với live.end_time = "YYYY-MM-DD HH:mm". Không tự đoán.');
  }
  const m = String(endTime).trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/);
  if (!m) throw new Error(`live.end_time phải có dạng "YYYY-MM-DD HH:mm" giờ VN (nhận: ${JSON.stringify(endTime)}).`);
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const ms = Date.UTC(y, mo - 1, d, h, mi) - VN_OFFSET_MS;
  const back = vnParts(ms);
  if (back.y !== y || back.m !== mo || back.d !== d || back.h !== h || mi > 59) throw new Error(`live.end_time ${endTime} không phải thời điểm hợp lệ.`);
  if (ms <= nowMs) throw new Error(`live.end_time ${endTime} đã qua (giờ VN): hỏi lại người dùng giờ kết thúc.`);
  return { iso: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+0700`, ms, text: `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` };
}

/** Loại bài (Post / Video…) theo media_type của Meta và bảng format_by_media. null = không xác định. */
export function postFormat(post, formats) {
  const att = post.attachments?.data?.[0];
  const kinds = [att?.media_type, att?.type, post.status_type].filter(Boolean).map((k) => String(k).toLowerCase());
  for (const [code, list] of Object.entries(formats)) if (kinds.some((k) => list.includes(k))) return code;
  return null;
}

const PLATFORMS = ['facebook', 'instagram', 'messenger', 'audience_network'];
const POSITION_KEYS = ['facebook_positions', 'instagram_positions', 'messenger_positions', 'audience_network_positions'];

/** Placement thủ công (tắt Advantage+ placements, adset.md S9) theo yêu cầu người dùng. null => Advantage+ placements, không gửi gì. */
export function manualPlacements(p) {
  if (!p) return {};
  const platforms = p.publisher_platforms;
  if (!Array.isArray(platforms) || !platforms.length || platforms.some((x) => !PLATFORMS.includes(x))) {
    throw new Error(`placements.publisher_platforms phải là danh sách trong ${PLATFORMS.join(', ')}.`);
  }
  const out = { publisher_platforms: [...new Set(platforms)] };
  for (const k of POSITION_KEYS) {
    if (p[k] === undefined) continue;
    if (!Array.isArray(p[k]) || !p[k].length || p[k].some((x) => typeof x !== 'string' || !/^[a-z_]+$/.test(x))) throw new Error(`placements.${k} phải là danh sách tên vị trí (ví dụ feed, story, reels).`);
    if (!out.publisher_platforms.includes(k.replace('_positions', ''))) throw new Error(`placements.${k} có nhưng publisher_platforms không có ${k.replace('_positions', '')}.`);
    out[k] = [...new Set(p[k])];
  }
  return out;
}

export function placementText(m) {
  return m.publisher_platforms.map((pf) => (m[`${pf}_positions`] ? `${pf} (${m[`${pf}_positions`].join(', ')})` : `${pf} (mọi vị trí)`)).join(', ');
}

/**
 * Gợi ý track theo nội dung bài (chỉ là gợi ý khi người dùng không nói rõ track; budget-sheet.json suggest_tracks).
 * Bài chỉ nhắc đúng một sản phẩm có ngân sách riêng trong tháng (ví dụ HeroSKU|Hoppi|Hoppi) => { track, key, words, campaignName, tab, row }.
 * Nhắc nhiều sản phẩm => { multiple: [key…] } (mặc định Category). Không có gì => null.
 * Dòng chọn theo camp mặc định của định dạng bài (C23) nếu sản phẩm có cả dòng Reach và Engage.
 */
export async function trackSuggestion(cfg, lookup, post, { now = Date.now() } = {}) {
  if (typeof lookup?.suggest !== 'function' || !post?.message) return null;
  let res;
  try {
    res = await lookup.suggest(post.message, { now });
  } catch {
    return null; // không đọc được sheet thì không gợi ý
  }
  if (!res.matches.length) return null;
  if (res.matches.length > 1) return { multiple: res.matches.map((m) => m.key) };
  const m = res.matches[0];
  const pa = cfg.postAds;
  const fmt = pa ? postFormat(post, pa.formats) : null;
  const want = fmt ? pa.objectiveByFormat?.[fmt] : null;
  const row = (want && m.rows.find((r) => r.campaignName.split('|')[pa.campaignName.objective] === want)) ?? m.rows[0];
  return { track: m.track, key: m.key, words: m.words, campaignName: row.campaignName, tab: row.tab, row: row.row };
}

/** Campaign trùng tên (bỏ qua đuôi |AI), tính cả camp đang tắt. */
async function findCampaigns(client, cfg, name) {
  const rows = await client.getAll(`/${cfg.actId}/campaigns`, { fields: 'id,name,objective,status,effective_status,buying_type,daily_budget,lifetime_budget,spend_cap,special_ad_categories,created_time' }, 10);
  const suffix = cfg.postAds?.campaignName?.legacySuffix; // camp cũ lỡ có đuôi cũ vẫn coi là cùng tên
  return rows.filter((c) => c.name === name || (suffix && c.name === `${name}|${suffix}`));
}

/** Camp tạo tay (manual_only của post-ads.json, ví dụ Reach · StoreSet): agent không tạo, không gắn bài. */
function assertNotManualOnly(pa, parts, name) {
  for (const [k, vs] of Object.entries(pa.manualOnly ?? {})) {
    const v = parts[pa.campaignName[k]];
    if (vs.includes(v)) throw new GuardError('MANUAL_ONLY', `Campaign "${name}" có ${k} = ${v}: camp tạo tay, không phải camp chạy bài có sẵn{rule:manual_only}. Agent không tạo, không gắn bài vào camp này; chạy bài video thì dùng camp Reach có optimization mặc định của rule.`);
  }
}

/**
 * opts: { post, campaignName, adsetName, campaignId?, newCampaign?, dailyBudget?, advantageAudience?, placements?, noBudgetRowConfirmed, lastDayConfirmed?, now? }
 * objectiveByUser: true khi người dùng nói rõ chọn camp khác mặc định theo định dạng bài (C23).
 * trackByUser: true khi người dùng nói rõ track (không nhắc gợi ý HeroSKU…).
 * advantageAudience: true/false theo yêu cầu người dùng, bỏ trống => mặc định của rule (tắt).
 * placements: { publisher_platforms, facebook_positions?, … } khi người dùng bảo tắt Advantage+ placements; bỏ trống => Advantage+ placements (mặc định).
 * live: { lifetimeBudget, endTime } => camp Livestream (C27): luôn tạo camp mới 1-1-1, ngân sách trọn đời ở ad set kèm end_time, chạy ngay, không spend_cap.
 * newCampaign: true => tạo thêm campaign cùng tên dù đã có (người dùng chủ ý, C17), các camp cùng dòng ngân sách chia spend_cap (C19).
 * budgetPlan: plan ghi sheet ngân sách đã lập (plan_budget_* builder) cho cùng yêu cầu: ô sheet gộp vào đầu plan này (một link duyệt),
 *   ngân sách tổng và spend_cap tính theo số sau khi ghi.
 * Trả plan (chưa lưu). Ném lỗi kèm lý do khi thiếu điều kiện; không tự đoán thay người dùng.
 */
export async function buildPostAdsPlan(client, cfg, opts) {
  const pa = cfg.postAds;
  if (!pa) throw new Error('Business này chưa có post-ads.json trong thư mục rule: chưa lập được plan chạy bài.');
  const gcfg = guardConfig(cfg);
  if (!gcfg.scope.create) {
    throw new GuardError('OUT_OF_SCOPE', 'Tài khoản này chưa cho agent tạo mới (giai đoạn 1): chuẩn bị tên, ngân sách để người dùng tự tạo trên Ads Manager.');
  }
  const now = opts.now ?? Date.now();
  const warnings = []; // cần người dùng để ý trước khi duyệt
  const notes = []; // mặc định đã áp hoặc đã bỏ qua theo rule: chỉ thông báo

  // ---- tên campaign và ad set ----
  const cn = pa.campaignName;
  const cParts = splitName(opts.campaignName, cn.segments, 'campaign');
  const campaignName = cParts.join('|');
  const track = cParts[cn.track];
  if (!track) throw new Error(`Tên campaign ${JSON.stringify(campaignName)} không xác định được track.`);
  // Livestream (C27): nhận ra theo thành phần group của tên campaign.
  const live = opts.live ? pa.live : null;
  if (opts.live && !live) throw new Error('post-ads.json chưa có mục live: chưa lập được plan Livestream.');
  const liveName = pa.live && cn.group !== undefined && cParts[cn.group] === pa.live.group;
  if (liveName && !live) throw new Error(`Tên campaign có group ${pa.live.group}: đây là camp Livestream{rule:live}, gọi lại với live (lifetime_budget_vnd, end_time).`);
  if (live) {
    const want = { objective: live.objective, optimization: live.optimization, group: live.group };
    const bad = Object.entries(want).filter(([k, v]) => cParts[cn[k]] !== v);
    if (bad.length) throw new Error(`Camp Livestream{rule:live} phải có tên ${bad.map(([k, v]) => `${k} = ${v}`).join(', ')} (nhận ${bad.map(([k]) => cParts[cn[k]]).join(', ')}).`);
    if (opts.campaignId || opts.newCampaign === true) throw new Error('Camp Livestream luôn là campaign mới{rule:live}: không truyền campaign_id hay new_campaign.');
  }
  assertNotManualOnly(pa, cParts, campaignName);
  const obj = pa.objectives[cParts[cn.objective]];
  if (!obj) throw new Error(`Objective "${cParts[cn.objective]}" trong tên campaign không thuộc loại agent được tạo (${Object.keys(pa.objectives).join(', ')}).`);
  const opt = live ? { optimization_goal: live.optimizationGoal, ...live.adsetParams } : obj.optimizations[cParts[cn.optimization]];
  if (!opt) {
    throw new Error(`Optimization "${cParts[cn.optimization]}" không dùng được với ${cParts[cn.objective]} khi chạy bài có sẵn (chỉ ${Object.keys(obj.optimizations).join(', ')}).`);
  }
  const campaignRegions = pa.locations[cParts[cn.region]];
  if (!campaignRegions) throw new Error(`Vùng "${cParts[cn.region]}" trong tên campaign không có trong post-ads.json (chỉ ${Object.keys(pa.locations).join(', ')}).`);

  // Live chạy ngay khi bật, bỏ qua giờ cắt (adset.md S10).
  const start = live ? { startTime: null, y: vnParts(now).y, m: vnParts(now).m } : startOf(now, pa.lateStartHour);
  const runYear = String(start.y);
  const runMonth = pa.campaignName.months[start.m - 1];
  if (cParts[cn.year] !== runYear || cParts[cn.month] !== runMonth) {
    throw new Error(
      `Tên campaign ghi ${cParts[cn.month]} ${cParts[cn.year]} nhưng ad set sẽ bắt đầu chạy tháng ${runMonth} ${runYear} (giờ VN${start.startTime ? `, sau ${pa.lateStartHour}:00 nên chạy từ 00:00 hôm sau` : ''}). ` +
        'Camp chỉ chạy đúng tháng trong tên: sửa tên theo tháng chạy hoặc hỏi người dùng.'
    );
  }

  const an = pa.adsetName;
  const aParts = splitName(opts.adsetName, an.segments, 'ad set');
  const adsetName = aParts.join('|');
  const locCode = aParts[an.location];
  // location là mã vùng của ad set (adset_locations; không khai báo thì chung mã với region) hoặc mã một tỉnh (HPG, HDG…, khai báo code trong provinces).
  const adsetLocs = pa.adsetLocations ?? pa.locations;
  const renamed = pa.adsetLocationLegacy?.[locCode];
  if (renamed) {
    throw new Error(`Location "${locCode}" là mã cũ của ad set, giờ ghi ${renamed}{rule:location}: soạn lại tên, ví dụ ${aParts.map((p, i) => (i === an.location ? renamed : p)).join('|')}.`);
  }
  const provinces = adsetLocs[locCode] ? adsetLocs[locCode].flatMap((r) => pa.provinces[r]) : pa.provinceCodes?.[locCode] ? [pa.provinceCodes[locCode]] : null;
  if (!provinces) throw new Error(`Location "${locCode}" trong tên ad set không có trong post-ads.json (vùng ${Object.keys(adsetLocs).join(', ')}; tỉnh ${Object.keys(pa.provinceCodes ?? {}).join(', ') || 'chưa khai báo'}).`);
  const inCampaign = new Set(campaignRegions.flatMap((r) => pa.provinces[r]).map((p) => p.name));
  if (provinces.some((p) => !inCampaign.has(p.name))) throw new Error(`Location ${locCode} của ad set vượt ra ngoài vùng ${cParts[cn.region]} của campaign.`);
  // Ad set của camp live ghi format Live (naming AS5), không theo Post / Video của bài.
  if (live && aParts[an.format] !== live.adsetFormat) {
    throw new Error(`Ad set của camp Livestream ghi format ${live.adsetFormat}{rule:adset_format}, nhận ${aParts[an.format]}: soạn lại tên, ví dụ ${aParts.map((p, i) => (i === an.format ? live.adsetFormat : p)).join('|')}.`);
  }
  // S11: mặc định ad set chạy đủ region của campaign; người dùng cho bài chạy hẹp hơn (ví dụ camp NAT, bài chạy NOR) thì ad set theo người dùng.
  // So theo số tỉnh (đã kiểm nằm trong camp), không so chữ: mã vùng của ad set có thể khác mã region (VIE ở camp NAT).
  const narrower = new Set(provinces.map((p) => p.name)).size < inCampaign.size;
  const noKey = provinces.filter((p) => !p.key).map((p) => p.name);
  if (noKey.length) {
    throw new Error(`Chưa có mã tỉnh của Meta cho: ${noKey.join(', ')}. Tra bằng search_locations, người dùng xác nhận rồi điền vào post-ads.json (provinces). Không chọn cả nước thay thế.`);
  }

  if (live && opts.endDate) throw new Error('Camp Livestream dùng live.end_time (giờ và phút), không dùng end_date.');
  const liveEnd = live ? liveEndOf(opts.live.endTime, now) : null;
  const endTime = live ? liveEnd.iso : endTimeOf(opts.endDate, start, now);

  if (live && (opts.live.lifetimeBudget === undefined || opts.live.lifetimeBudget === null || opts.live.lifetimeBudget === '')) {
    throw new Error('Camp Livestream cần ngân sách trọn đời{rule:live}: hỏi người dùng rồi gọi lại với live.lifetime_budget_vnd.');
  }
  if (live && opts.dailyBudget !== undefined) throw new Error('Camp Livestream dùng ngân sách trọn đời (live.lifetime_budget_vnd), không dùng daily_budget_vnd.');
  const userDaily = live || opts.dailyBudget === undefined || opts.dailyBudget === null || opts.dailyBudget === '' ? null : parseVnd(opts.dailyBudget, 'ngân sách ngày');
  const lifetime = live ? parseVnd(opts.live.lifetimeBudget, 'ngân sách trọn đời') : null;
  if (live && lifetime > live.warnLifetimeBudget) {
    warnings.push(`Ngân sách trọn đời ${formatVnd(lifetime)} vượt mức nhắc ${formatVnd(live.warnLifetimeBudget)} của camp Livestream{rule:live}: xác nhận lại với người dùng.`);
  }

  // ---- campaign có sẵn hay tạo mới ----
  let existing = null;
  if (opts.newCampaign === true && opts.campaignId) throw new Error('Chỉ chọn một: campaign_id (thêm vào camp có sẵn) hoặc new_campaign (tạo thêm camp cùng tên).');
  if (live) {
    existing = null; // Livestream luôn là camp mới, kể cả khi đã có camp live trùng tên (C27)
  } else if (opts.newCampaign === true) {
    existing = null; // chủ ý tạo thêm camp cùng tên: không thêm vào camp có sẵn
  } else if (opts.campaignId) {
    const t = await client.fetchTarget(opts.campaignId, { expect: 'campaign' });
    if (t.type !== 'campaign') throw new Error(`ID ${opts.campaignId} là ${t.type ?? 'đối tượng không xác định được loại'}, không phải campaign.`);
    if (String(t.account_id ?? '').replace(/^act_/, '') !== cfg.accountId) throw new Error(`Campaign ${opts.campaignId} thuộc tài khoản quảng cáo khác.`);
    if (t.name !== campaignName && !(cn.legacySuffix && t.name === `${campaignName}|${cn.legacySuffix}`)) throw new Error(`Campaign ${opts.campaignId} tên "${t.name}", không khớp tên ${campaignName}.`);
    const full = (await findCampaigns(client, cfg, campaignName)).find((c) => String(c.id) === String(t.id));
    existing = full ?? { id: String(t.id), name: t.name, daily_budget: t.daily_budget, lifetime_budget: t.lifetime_budget };
  } else {
    const found = await findCampaigns(client, cfg, campaignName);
    if (found.length > 1) {
      throw new Error(`Có ${found.length} campaign cùng tên ${campaignName}: ${found.map((c) => `${c.id} (${c.effective_status})`).join(', ')}. Hỏi người dùng chọn rồi gọi lại với campaign_id.`);
    }
    existing = found[0] ?? null;
  }
  if (existing) {
    if (existing.objective && existing.objective !== obj.objective) throw new Error(`Campaign ${existing.id} có objective ${existing.objective}, tên ghi ${cParts[cn.objective]} (${obj.objective}).`);
    if (Number(existing.daily_budget) || Number(existing.lifetime_budget)) {
      throw new Error(`Campaign ${existing.id} đặt ngân sách ở campaign (CBO): không thêm ad set; ngân sách phải ở ad set.`);
    }
  }

  // ---- ngân sách ngày của ad set (adset.md S18): người dùng nêu thì theo người dùng, không thì gợi ý theo các post trong camp ----
  let daily = null;
  if (!live) {
    const sg = pa.budgetSuggestion;
    let suggestion = null;
    if (sg) {
      const startDay = start.startTime ? Number(start.startTime.slice(8, 10)) : vnParts(now).d;
      const endDay = endTime ? Number(String(opts.endDate).slice(8, 10)) : null;
      // Bài có ngày dừng mà chỉ còn chạy đúng ngày cuối: thường không set, phải hỏi người dùng (adset.md S18 c).
      if (endDay && endDay === startDay && sg.shortConfirmLastDay && opts.lastDayConfirmed !== true) {
        throw new Error(`Bài có ngày dừng ${opts.endDate} nhưng ad set chỉ còn chạy đúng ngày cuối${start.startTime ? ` (lập plan sau ${pa.lateStartHour}:00 nên bắt đầu 00:00 hôm sau)` : ''}: thường không set bài này{rule:budget_suggestion_short}. Hỏi người dùng có chắc chắn set không, DỪNG chờ câu trả lời; người dùng đồng ý rõ ràng thì gọi lại với last_day_confirmed = true.`);
      }
      let running = null;
      let spendUnknown = false;
      if (existing && !endDay) {
        try {
          running = await runningPostSpends(client, existing.id, { y: start.y, m: start.m, now });
        } catch (e) {
          // Không đọc được thì KHÔNG đoán khoảng cách (dễ ra mức đuổi cao nhất): dùng mức chuẩn, người dùng lập lại plan sau để có gợi ý đúng.
          spendUnknown = true;
          warnings.push(`Không đọc được số đã chi của các post trong camp ${existing.id} (${e.message}): gợi ý ước theo ngày đặt trong tháng. Lập lại plan sau vài phút để có gợi ý theo số đã chi.`);
        }
      }
      suggestion = spendUnknown
        ? estimateDailyBudget(sg, { cap: cfg.maxDailyBudget, startDay })
        : suggestDailyBudget(sg, { cap: cfg.maxDailyBudget, y: start.y, m: start.m, startDay, endDay, running });
    }
    daily = userDaily ?? suggestion?.amount ?? pa.defaultDailyBudget;
    if (suggestion) {
      const base = formatVnd(sg.base);
      const why =
        suggestion.kind === 'short'
          ? `post có ngày dừng: ${formatVnd(sg.shortTarget)} ÷ ${suggestion.days} ngày, làm tròn lên ${formatVnd(sg.shortRound)}, không dưới ${base}; dự kiến ${formatVnd(suggestion.total)} (mong muốn ${formatVnd(sg.shortTarget)}–${formatVnd(sg.shortMaxTotal)})${suggestion.reached ? '' : `, KHÔNG đạt ${formatVnd(sg.shortTarget)} vì tối đa ${formatVnd(Math.min(sg.max, cfg.maxDailyBudget ?? sg.max))}/ngày (chạy sát ngày: chấp nhận)`}${suggestion.over ? `, vượt ${formatVnd(sg.shortMaxTotal)} vì giữ sàn ${base}/ngày` : ''}`
          : suggestion.kind === 'base'
          ? `mức chuẩn, không có khoảng cách cần đuổi`
          : suggestion.kind === 'unknown'
          ? suggestion.stepDays
            ? `không đọc được số đã chi của các post trong camp nên ước theo ngày đặt: ${base} + ${formatVnd(suggestion.step)} cho mỗi ${suggestion.stepDays} ngày đã qua (ngày ${suggestion.from}–${suggestion.to}), tối đa ${formatVnd(sg.max)}`
            : `mức chuẩn vì không đọc được số đã chi của các post trong camp`
          : `${suggestion.posts ? `${suggestion.posts} post đang chạy trong camp đã chi trung bình ${formatVnd(suggestion.gap)}` : `camp chưa có post nào đang chạy: coi như đuổi một post chạy ${base}/ngày từ đầu tháng (${formatVnd(suggestion.gap)})`}; ${base} + ${formatVnd(suggestion.gap)} ÷ ${suggestion.window} ngày, làm tròn lên ${formatVnd(sg.round)}, tối đa ${formatVnd(sg.max)}; ${
              suggestion.reached
                ? `dự kiến đuổi kịp sau khoảng ${suggestion.catchUpDays} ngày${suggestion.reachDay ? ` (khoảng ngày ${pad(suggestion.reachDay)}/${pad(start.m)})` : ''}, khi đó đề xuất hạ về ${base} bằng plan đổi ngân sách (không sớm hơn ${sg.minChangeHours} giờ sau khi tạo)`
                : `không đuổi kịp trong ${suggestion.daysLeft} ngày còn lại của tháng`
            }`;
      if (userDaily === null) notes.push(`Ngân sách ngày gợi ý ${formatVnd(daily)}{rule:budget_suggestion}: ${why}.`);
      else if (userDaily !== suggestion.amount) notes.push(`Ngân sách ngày theo người dùng ${formatVnd(userDaily)}; gợi ý theo rule{rule:budget_suggestion} là ${formatVnd(suggestion.amount)} (${why}).`);
      else notes.push(`Ngân sách ngày theo người dùng ${formatVnd(userDaily)}, trùng gợi ý theo rule{rule:budget_suggestion} (${why}).`);
      if (userDaily !== null && userDaily > sg.max) warnings.push(`Ngân sách ngày ${formatVnd(userDaily)} vượt mức ${formatVnd(sg.max)} của rule{rule:budget_change}: chỉ đặt khi người dùng yêu cầu rõ.`);
      if (userDaily !== null && suggestion.kind === 'short' && userDaily * suggestion.days > sg.shortMaxTotal) warnings.push(`Post có ngày dừng: ${formatVnd(userDaily)} × ${suggestion.days} ngày = ${formatVnd(userDaily * suggestion.days)}, vượt mức mong muốn ${formatVnd(sg.shortMaxTotal)}{rule:budget_suggestion_short}.`);
      if (userDaily === null && suggestion.kind === 'short' && suggestion.over) warnings.push(`Post có ngày dừng chạy ${suggestion.days} ngày: giữ sàn ${base}/ngày nên dự kiến ${formatVnd(suggestion.total)}, vượt mức mong muốn ${formatVnd(sg.shortMaxTotal)}{rule:budget_suggestion_short}.`);
    }
  }

  // ---- ngân sách (campaign.md C15, C16, C25) ----
  const budget = opts.budgetLookup
    ? await opts.budgetLookup(campaignName, { campaignIds: existing ? [String(existing.id)] : [], now })
    : { campaign: campaignName, found: false, reason: 'unavailable', detail: 'Chưa cấu hình file ngân sách.' };
  // Cùng yêu cầu có đổi ngân sách trong sheet (budget_change): các ô sheet nằm luôn trong plan này (ghi trước khi gửi Meta),
  // ngân sách tổng và spend_cap tính theo số SAU khi ghi.
  const bp = opts.budgetPlan;
  // budgetPlanAnyRow (nhiều bài một đề xuất): thay đổi ngân sách có thể chỉ đụng dòng của bài khác, khi đó bài này giữ tổng hiện tại.
  if (bp) {
    const touches = budget.found && bp.ops.some((o) => o.method === 'SHEET' && o.params?.tab === budget.tab && o.params?.row === budget.row);
    if (!touches && !opts.budgetPlanAnyRow) {
      if (!budget.found) throw new Error(`Campaign ${campaignName} không có dòng ngân sách (${budget.detail}) nên không gộp được thay đổi ngân sách: bỏ budget_change hoặc sửa sheet trước.`);
      budgetAfterSheetOps(budget, bp.ops, cfg.budgetSheet?.budgetColumns ?? {}); // ném lỗi: thay đổi không đụng dòng của camp
    }
    if (touches) {
      const before = budget.total;
      Object.assign(budget, budgetAfterSheetOps(budget, bp.ops, cfg.budgetSheet?.budgetColumns ?? {}), { total_before: before });
      notes.push(`Ngân sách tổng sau khi ghi sheet: ${formatVnd(before)} → ${formatVnd(budget.total)}; server ghi sheet trước rồi mới gửi Meta.`);
    }
    warnings.push(...(bp.warnings ?? []));
  }
  if (budget.found) {
    // C16: tổng ≤ 0 không chặn (sheet có thể quên điều chỉnh), chỉ cảnh báo; trang duyệt hiện Not eligible.
    if (budget.total <= 0) warnings.push(`Dòng ngân sách của ${campaignName} (tab ${budget.tab}, dòng ${budget.row}) có tổng ${formatVnd(budget.total)}: báo người dùng kiểm tra lại sheet{rule:budget_sheet_total}.`);
    notes.push(`Ngân sách tổng ${formatVnd(budget.total)} (tab ${budget.tab}, dòng ${budget.row})${budget.spent !== null ? `, đã chi trong tháng ${formatVnd(budget.spent)}, còn ${formatVnd(budget.remaining)}` : ''}.`);
  } else {
    if (opts.noBudgetRowConfirmed !== true) {
      throw new Error(`Không tìm thấy dòng ngân sách: ${budget.detail} Hỏi người dùng: "Campaign ${campaignName} không có trong bảng ngân sách, có chắc chắn tạo không?" Người dùng đồng ý rõ ràng thì gọi lại với no_budget_row_confirmed = true.`);
    }
    budget.confirmed = true; // người dùng đã xác nhận tạo khi không có dòng (C25)
    warnings.push(`Không có dòng ngân sách (${budget.detail} Người dùng đã xác nhận tạo): không đặt spend_cap, không so với ngân sách tổng.`);
  }

  // ---- bài viết ----
  const pr = await checkPost(client, cfg, opts.post, existing ? { campaignId: existing.id } : { track, pillar: cParts[cn.pillar] });
  if (!pr.ok) throw new Error(`KHÔNG ĐƯỢC CHẠY bài ${pr.storyId}: ${pr.reasons.join(' ')}`);
  const storyId = pr.storyId;
  const pageId = storyId.split('_')[0];
  const fmt = postFormat(pr.post, pa.formats);
  if (live) {
    if (fmt && fmt !== 'Video') warnings.push(`Bài là ${fmt}, không phải video: kiểm tra lại đây có đúng là link phiên live không.`);
  } else if (fmt && fmt !== aParts[an.format]) warnings.push(`Bài là ${fmt} nhưng tên ad set ghi format ${aParts[an.format]}{rule:post_format}: kiểm tra lại tên hoặc camp.`);
  if (!fmt && !live) warnings.push(`Không xác định được định dạng bài để đối chiếu với format ${aParts[an.format]} của ad set.`);
  // Gợi ý track theo sản phẩm có ngân sách riêng (HeroSKU…): chỉ gợi ý, không chặn; người dùng đã nói rõ track thì không nhắc.
  const sug = live ? null : await trackSuggestion(cfg, opts.budgetLookup, pr.post, { now });
  if (sug?.track && sug.track !== track && opts.trackByUser !== true) {
    warnings.push(`Bài chỉ nhắc ${sug.words.join(', ')}, tháng này có dòng ngân sách riêng ${sug.key} (tab ${sug.tab}, dòng ${sug.row}): nếu người dùng không nói rõ track thì gợi ý chạy camp ${sug.campaignName} thay vì ${track}.`);
  } else if (sug?.track && sug.track === track) notes.push(`Track ${track}: bài nhắc ${sug.words.join(', ')} (dòng ${sug.key}).`);

  // C23: camp mặc định theo định dạng bài; khác mặc định chỉ khi người dùng nói rõ.
  const defaultObjective = !live && fmt ? pa.objectiveByFormat?.[fmt] ?? null : null;
  const chosen = cParts[cn.objective];
  if (defaultObjective && chosen !== defaultObjective) {
    if (opts.objectiveByUser !== true) {
      throw new Error(`Bài là ${fmt}, mặc định chạy camp ${defaultObjective}{rule:objective_by_format} nhưng tên camp ghi ${chosen}. Người dùng không nói gì thì soạn lại tên camp với ${defaultObjective}; người dùng đã nói rõ muốn ${chosen} thì gọi lại với objective_by_user = true.`);
    }
    warnings.push(`Bài là ${fmt}, mặc định là camp ${defaultObjective}{rule:objective_by_format}; chạy camp ${chosen} theo yêu cầu người dùng.`);
  } else if (defaultObjective) notes.push(`Camp ${chosen}: mặc định cho bài ${fmt}{rule:objective_by_format}.`);
  else if (live) notes.push(`Camp Livestream: ${live.objective} · ${live.optimization}{rule:live}, không áp camp mặc định theo định dạng bài{rule:objective_by_format}.`);
  else if (!fmt && Object.keys(pa.objectiveByFormat ?? {}).length) warnings.push(`Không xác định được định dạng bài nên không đối chiếu được camp mặc định{rule:objective_by_format}: kiểm tra camp ${chosen} có đúng không.`);
  // ---- mặc định của rule: có default thì áp và thông báo; bắt buộc mà thiếu thì dừng; không bắt buộc, không có thì bỏ qua ----
  const page = pageById(cfg.pages, pageId);
  const pageName = page?.name ?? pageId;
  // Page chỉ chạy một số pillar (Page tỉnh): ad set mặc định chạy đúng tỉnh của Page (adset.md S11).
  if (page?.pillarsByTrack?.[track] && page.location) {
    if (locCode !== page.location) warnings.push(`Page ${pageName} mặc định chạy ${page.location}, tên ad set ghi ${locCode}: đúng nếu người dùng yêu cầu, không thì sửa lại location.`);
    else notes.push(`Vị trí: ${page.location}, tỉnh của Page ${pageName} (mặc định).`);
  }
  const { igId, urlTags, trackingSpecs } = creativeDefaults(cfg, pageId, notes);

  // ---- đối tượng (Advantage+ audience / placements: mặc định của rule, người dùng đổi được) ----
  const audienceOn = opts.advantageAudience === undefined ? pa.advantageAudience === 1 : opts.advantageAudience === true;
  if (!opts.placements && pa.advantagePlacements === false) throw new Error('Rule đặt mặc định tắt Advantage+ placements nhưng chưa có danh sách placement: truyền placements.');
  const manual = manualPlacements(opts.placements);
  const aud = pa.audience.byPillar[cParts[cn.pillar]] ?? pa.audience.default;
  const targeting = {
    geo_locations: { regions: provinces.map((p) => ({ key: p.key })) },
    age_min: aud.age_min,
    age_max: aud.age_max,
    ...(aud.genders ? { genders: aud.genders } : {}),
    // Khớp ad set tạo tay trên Ads Manager (đọc bằng Graph API Explorer 2026-12-25): không cho Meta mở rộng vị trí ra ngoài tỉnh đã chọn (S11);
    // tắt Advantage+ audience thì gửi thêm targeting_optimization none, thiếu trường này Ads Manager vẫn hiện nhãn Advantage+ on.
    targeting_automation: { advantage_audience: audienceOn ? 1 : 0, individual_setting: { geo: 0 } },
    ...(audienceOn ? {} : { targeting_optimization: 'none' }),
    ...manual,
  };
  notes.push(`Advantage+ audience: ${audienceOn ? 'bật' : 'tắt'}${opts.advantageAudience === undefined ? ' (mặc định của rule)' : ' (theo yêu cầu)'}.`);
  notes.push(Object.keys(manual).length ? `Placement thủ công theo yêu cầu (tắt Advantage+ placements): ${placementText(manual)}.` : `Advantage+ placements: bật${opts.placements ? '' : ' (mặc định của rule)'}.`);
  if (narrower) notes.push(`Vị trí: ad set chạy ${locCode} (${provinces.length} tỉnh), hẹp hơn region ${cParts[cn.region]} của campaign, theo yêu cầu người dùng{rule:location}.`);
  else notes.push(`Vị trí: ad set chạy ${locCode}, đủ region ${cParts[cn.region]} của campaign (${provinces.length} tỉnh, mặc định của rule){rule:location}.`);
  if (live) notes.push(`Livestream: chạy ngay khi bật (bỏ qua giờ cắt ${pa.lateStartHour}:00), kết thúc ${liveEnd.text} (giờ VN), ngân sách trọn đời ${formatVnd(lifetime)}.`);
  else if (endTime) notes.push(`Ngày kết thúc theo yêu cầu: ad set dừng lúc 23:59 ngày ${opts.endDate} (giờ VN).`);
  else notes.push('Không có ngày kết thúc (end_time): mặc định cho bài AWO và PRM không nêu ngày kết thúc. Camp chỉ chạy trong tháng, cuối tháng tắt qua plan.');
  if (start.startTime) notes.push(`Lập plan sau ${pa.lateStartHour}:00: ad set bắt đầu ${start.startTime.slice(0, 10)} 00:00 (giờ VN).`);

  // ---- Campaign spending limit (C19, C21, C22): chia cho các camp cùng dòng ngân sách, không bao giờ chặn ----
  const capBudget = budget.found && existing && !(budget.campaigns ?? []).some((c) => String(c.id) === String(existing.id))
    ? { ...budget, campaigns: [...(budget.campaigns ?? []), { id: String(existing.id), name: existing.name, status: existing.status ?? null, spend_cap: Number(existing.spend_cap) || 0, created_time: existing.created_time ?? null, spent: (budget.campaigns ?? []).length ? 0 : budget.spent }] }
    : budget;
  const alloc = live
    ? { caps: [], warnings: [], notes: ['Camp Livestream: tạm thời không đặt Campaign spending limit{rule:live}.'] }
    : allocateSpendCaps(capBudget, { targetId: existing ? existing.id : null, newCampaign: existing ? null : { ref: 'campaign', name: campaignName }, minCap: cfg.budgetSheet?.minSpendCap ?? null });
  warnings.push(...alloc.warnings);
  notes.push(...alloc.notes);
  const newCap = alloc.caps.find((c) => c.ref === 'campaign');
  const capOps = [];
  for (const c of alloc.caps.filter((x) => x.id)) {
    const t = await client.fetchTarget(c.id, { expect: 'campaign' });
    const op = { method: 'POST', path: `/${t.id}`, params: { spend_cap: String(c.new) }, target: snapshot(t) };
    assertWriteAllowed(op, { config: gcfg, target: t, now });
    op.summary = { action: 'Đổi spend cap', object: `Campaign "${t.name}" (${t.id})`, field: 'spend_cap', old: c.old ? formatVnd(c.old) : '—', new: formatVnd(c.new), note: c.old ? 'phần còn lại của ngân sách tổng{rule:spend_cap_update}' : 'camp chưa có spend_cap{rule:spend_cap}' };
    capOps.push(op);
  }
  if (newCap) notes.push(`spend_cap của campaign mới: ${formatVnd(newCap.new)} = ngân sách tổng trừ phần của các camp khác cùng dòng{rule:spend_cap}.`);

  // ---- ops ----
  const status = cfg.createStatus === 'ACTIVE' ? 'ACTIVE' : 'PAUSED';
  if (status === 'ACTIVE' && existing && existing.status && existing.status !== 'ACTIVE') {
    warnings.push(`Campaign có sẵn "${existing.name}" (${existing.id}) đang ${existing.status}: ad set và ad mới tạo ACTIVE nhưng chưa chạy cho đến khi bật campaign (lập plan bật riêng bằng plan_set_status nếu người dùng muốn).`);
  }
  const ops = [];
  if (!existing) {
    ops.push({ ref: 'campaign', method: 'POST', path: `/act_${cfg.accountId}/campaigns`, params: { name: campaignName, objective: obj.objective, ...pa.campaignParams, ...(live ? live.campaignParams : {}), ...(newCap ? { spend_cap: String(newCap.new) } : {}), status } });
  }
  const { optimization_goal, ...optExtra } = opt;
  ops.push({
    ref: 'adset',
    method: 'POST',
    path: `/act_${cfg.accountId}/adsets`,
    params: {
      name: adsetName,
      campaign_id: existing ? String(existing.id) : '$ref:campaign',
      ...(live ? { lifetime_budget: String(lifetime) } : { daily_budget: String(daily) }),
      ...pa.adsetParams,
      optimization_goal,
      ...optExtra,
      targeting,
      ...(cfg.adDefaults?.regulationIdentities ? { regional_regulation_identities: { ...cfg.adDefaults.regulationIdentities } } : {}),
      ...(cfg.adDefaults?.regulatedCategories ? { regional_regulated_categories: [...cfg.adDefaults.regulatedCategories] } : {}),
      ...(start.startTime ? { start_time: start.startTime } : {}),
      ...(endTime ? { end_time: endTime } : {}),
      status,
    },
    // chỉ để trang duyệt hiện tên tỉnh và tên advertiser, không gửi Meta
    display: { locations: `${locCode}: ${provinces.map((x) => x.name).join(', ')}`, ...(cfg.adDefaults?.regulationIdentitiesLabel ? { transparency: cfg.adDefaults.regulationIdentitiesLabel } : {}) },
  });
  ops.push({
    ref: 'creative',
    method: 'POST',
    path: `/act_${cfg.accountId}/adcreatives`,
    params: {
      name: aiAdName(cfg.namePrefix),
      object_story_id: storyId,
      ...(urlTags ? { url_tags: urlTags } : {}),
      contextual_multi_ads: { enroll_status: 'OPT_OUT' },
      ...(igId ? { instagram_user_id: igId } : {}),
    },
  });
  ops.push({
    ref: 'ad',
    method: 'POST',
    path: `/act_${cfg.accountId}/ads`,
    params: {
      name: aiAdName(cfg.namePrefix),
      adset_id: '$ref:adset',
      creative: { creative_id: '$ref:creative' },
      ...(trackingSpecs ? { tracking_specs: trackingSpecs } : {}),
      status,
    },
  });

  const structure = oneAdPerAdsetProblems(ops);
  if (structure.length) throw new GuardError('ONE_AD_PER_ADSET', `Plan sai cấu trúc 1-N-N:\n  ${structure.join('\n  ')}`);
  const adLinks = buildAdLinks(ops, existing ? { [String(existing.id)]: existing.name } : {});
  ops.forEach((op, i) => assertWriteAllowed(op, { config: gcfg, adLink: adLinks[i], now }));

  // ---- bảng ----
  const where = provinces.map((p) => p.name).join(', ');
  const summaries = {
    campaign: { action: 'Tạo', object: `Campaign "${campaignName}"`, field: 'status', old: '—', new: status, note: `${obj.objective}${live ? ' · Livestream' : ''} · ngân sách ở ad set · ${newCap ? `spend_cap ${formatVnd(newCap.new)}` : 'không spend_cap'}` },
    adset: {
      action: 'Tạo',
      object: `Ad set "${adsetName}"`,
      field: live ? 'lifetime_budget' : 'daily_budget',
      old: '—',
      new: formatVnd(live ? lifetime : daily),
      note: [
        existing ? `trong camp có sẵn ${existing.id}` : 'trong camp mới',
        optimization_goal,
        `${locCode}: ${where}`,
        `tuổi ${aud.age_min}-${aud.age_max}${aud.genders ? (aud.genders[0] === 2 ? ' nữ' : ' nam') : ''}`,
        ...(cfg.adDefaults?.regulationIdentities ? [`Ad transparency: ${cfg.adDefaults.regulationIdentitiesLabel ?? 'danh tính mặc định'}`] : []),
        live ? `${status === 'ACTIVE' ? 'chạy ngay khi duyệt' : 'chạy ngay khi bật'}, dừng ${liveEnd.text}` : start.startTime ? `bắt đầu ${start.startTime.slice(0, 10)} 00:00` : status === 'ACTIVE' ? 'chạy ngay khi duyệt' : 'chạy ngay khi bật',
        ...(live ? [] : [endTime ? `dừng ${opts.endDate} 23:59` : 'không ngày kết thúc']),
        status,
      ].join(' · '),
    },
    creative: { action: 'Tạo', object: `Creative "${aiAdName(cfg.namePrefix)}"`, field: '—', old: '—', new: '—', note: `bài ${storyId} (Use existing post)${igId ? ' · Instagram của Page' : ''}` },
    ad: {
      action: 'Tạo',
      object: `Ad "${aiAdName(cfg.namePrefix)}"`,
      field: 'status',
      old: '—',
      new: status,
      note: trackingSpecs ? 'tracking_specs mặc định' : 'không gửi tracking_specs',
    },
  };
  for (const op of ops) op.summary = summaries[op.ref];
  ops.unshift(...capOps); // đổi spend_cap của camp có sẵn trước, rồi mới tạo

  const plan = newPlan(
    cfg,
    'post-ads',
    live
      ? `Chạy live ${storyId}: tạo campaign Livestream "${campaignName}" + 1 ad set + 1 ad, ngân sách trọn đời ${formatVnd(lifetime)} đến ${liveEnd.text}, tất cả ${status}`
      : existing
      ? `Chạy bài ${storyId}: thêm 1 ad set + 1 ad vào campaign có sẵn "${existing.name}" (${existing.id}), ${formatVnd(daily)}/ngày, tất cả ${status}`
      : `Chạy bài ${storyId}: tạo campaign "${campaignName}" + 1 ad set + 1 ad, ${formatVnd(daily)}/ngày, tất cả ${status}`
  );
  plan.budgets = [budget];
  plan.page = { id: String(pr.page?.id || storyId.split('_')[0]), name: pr.page?.name ?? pr.post?.from?.name ?? null }; // trang duyệt: phần Page
  // Trang duyệt hiện campaign có sẵn ở phần Campaign (nhãn "Already exists"), cùng các trường như khi tạo mới.
  if (existing) {
    const keep = ['objective', 'status', 'effective_status', 'buying_type', 'daily_budget', 'lifetime_budget', 'spend_cap', 'special_ad_categories'];
    plan.parent_campaign = { id: String(existing.id), name: existing.name ?? null, ...Object.fromEntries(keep.filter((k) => existing[k] !== undefined).map((k) => [k, existing[k]])) };
    const adsetOp = ops.find((o) => o.ref === 'adset');
    adsetOp.display = { ...adsetOp.display, parent_campaign: plan.parent_campaign };
  }
  if (bp) {
    ops.unshift(...bp.ops); // ghi sheet trước, rồi mới gửi Meta
    plan.sheet = bp.sheet;
    plan.description += `; ghi ${bp.ops.length} ô ngân sách trong tab ${bp.sheet?.tab ?? '?'}`;
  }
  plan.ops = ops;
  plan.warnings = warnings;
  plan.notes = notes;
  return finalizePlan(plan, cfg);
}

/**
 * Mặc định của creative / ad theo rule (Instagram của Page, url_tags, tracking_specs), ghi thông báo vào notes.
 * Page bắt buộc Instagram mà thiếu instagram_id => lỗi.
 */
function creativeDefaults(cfg, pageId, notes) {
  const page = pageById(cfg.pages, pageId);
  const pageName = page?.name ?? pageId;
  const igId = pageInstagramForGuard(cfg.pages)[pageId] ?? null;
  if (igId) notes.push(`Instagram: @${page.instagram.username} (mặc định của Page ${pageName} trong pages.json).`);
  else if (page?.instagram.mode === 'linked' && page.instagram.required) {
    throw new Error(`Page ${pageName} bắt buộc chạy kèm Instagram @${page.instagram.username} nhưng pages.json chưa có instagram_id: điền ID rồi lập lại plan.`);
  } else if (page?.instagram.mode === 'linked') {
    notes.push(`Instagram: Page ${pageName} khai báo @${page.instagram.username} nhưng chưa có instagram_id, không bắt buộc nên bỏ qua; quảng cáo trên Instagram hiển thị bằng chính Page.`);
  } else {
    notes.push(`Instagram: Page ${pageName} không khai báo tài khoản Instagram, quảng cáo trên Instagram hiển thị bằng chính Page (chưa thử Meta có nhận cách này không).`);
  }
  const urlTags = cfg.adDefaults?.urlTags ?? null;
  notes.push(urlTags ? 'url_tags: áp mặc định trong ad-defaults.json.' : 'url_tags: không có mặc định và không bắt buộc, bỏ qua.');
  const trackingSpecs = cfg.adDefaults?.trackingSpecs ?? null;
  notes.push(trackingSpecs ? 'tracking_specs: áp mặc định trong ad-defaults.json.' : 'tracking_specs: không có mặc định và không bắt buộc, bỏ qua (không gửi).');
  return { igId, urlTags, trackingSpecs };
}

/**
 * Gắn bài vào ad set CÓ SẴN chưa có ad nào (ví dụ plan trước dừng sau khi tạo ad set): chỉ tạo 1 creative + 1 ad,
 * không đổi gì ở ad set (ngân sách, giờ chạy, đối tượng giữ nguyên). Kiểm tra: đúng tài khoản, ad set chưa có ad,
 * bài được chạy cho campaign của ad set. Lúc chạy server đếm lại số ad của ad set (phải còn 0).
 * opts: { post, adsetId, now? }
 */
export async function buildAttachPostPlan(client, cfg, opts) {
  const gcfg = guardConfig(cfg);
  if (!gcfg.scope.create) {
    throw new GuardError('OUT_OF_SCOPE', 'Tài khoản này chưa cho agent tạo mới (giai đoạn 1): chuẩn bị tên, ngân sách để người dùng tự tạo trên Ads Manager.');
  }
  const now = opts.now ?? Date.now();
  const warnings = [];
  const notes = [];
  const adsetId = String(opts.adsetId ?? '');
  if (!/^\d+$/.test(adsetId)) throw new Error('adset_id phải là ID số của ad set.');
  const t = await client.fetchTarget(adsetId, { expect: 'adset' });
  if (t.type !== 'adset') throw new Error(`ID ${adsetId} là ${t.type ?? 'đối tượng không xác định được loại'}, không phải ad set.`);
  if (String(t.account_id ?? '').replace(/^act_/, '') !== cfg.accountId) throw new Error(`Ad set ${adsetId} thuộc tài khoản quảng cáo khác.`);
  const st = t.effective_status ?? t.status;
  if (['DELETED', 'ARCHIVED'].includes(st)) throw new Error(`Ad set ${adsetId} đang ${st}: không gắn bài được.`);
  const ads = await client.getAll(`/${adsetId}/ads`, { fields: 'id', limit: 25 }, 1);
  if (ads.length) throw new GuardError('ONE_AD_PER_ADSET', `Ad set ${adsetId} đã có ${ads.length} ad: mỗi ad set đúng 1 ad, chỉ gắn bài vào ad set chưa có ad. Muốn chạy bài khác thì lập plan_post_ads không có adset_id (tạo ad set mới).`);
  const campaignId = String(t.campaign_id ?? '');
  if (!/^\d+$/.test(campaignId)) throw new Error(`Không đọc được campaign của ad set ${adsetId}.`);

  const pr = await checkPost(client, cfg, opts.post, { campaignId });
  if (!pr.ok) throw new Error(`KHÔNG ĐƯỢC CHẠY bài ${pr.storyId}: ${pr.reasons.join(' ')}`);
  const storyId = pr.storyId;
  const pageId = storyId.split('_')[0];
  const campaignName = pr.campaign?.name ?? t.campaign_name;
  if (cfg.postAds && campaignName) {
    let parts = null;
    try {
      parts = splitName(campaignName, cfg.postAds.campaignName.segments, 'campaign');
    } catch {
      parts = null; // tên sai naming: các kiểm tra khác đã báo
    }
    if (parts) assertNotManualOnly(cfg.postAds, parts, campaignName);
  }
  // Định dạng bài so với format trong tên ad set (nếu tên ad set đúng naming).
  const pa = cfg.postAds;
  if (pa) {
    try {
      const aParts = splitName(t.name, pa.adsetName.segments, 'ad set');
      const fmt = postFormat(pr.post, pa.formats);
      const want = aParts[pa.adsetName.format];
      if (fmt && want && fmt !== want) warnings.push(`Bài là ${fmt} nhưng tên ad set ghi format ${want}{rule:post_format}: kiểm tra lại có đúng ad set không.`);
    } catch {
      warnings.push('Tên ad set không theo naming nên không đối chiếu được định dạng bài.');
    }
  }
  const { igId, urlTags, trackingSpecs } = creativeDefaults(cfg, pageId, notes);
  const status = cfg.createStatus === 'ACTIVE' ? 'ACTIVE' : 'PAUSED';
  if (status === 'ACTIVE' && st && st !== 'ACTIVE') warnings.push(`Ad set đang ${st}: ad tạo ACTIVE nhưng chỉ chạy khi ad set (và campaign) được bật.`);
  notes.push('Ad set có sẵn giữ nguyên: không đổi ngân sách, giờ chạy, đối tượng, Ad transparency.');

  const ops = [
    {
      ref: 'creative',
      method: 'POST',
      path: `/act_${cfg.accountId}/adcreatives`,
      params: {
        name: aiAdName(cfg.namePrefix),
        object_story_id: storyId,
        ...(urlTags ? { url_tags: urlTags } : {}),
        contextual_multi_ads: { enroll_status: 'OPT_OUT' },
        ...(igId ? { instagram_user_id: igId } : {}),
      },
    },
    {
      ref: 'ad',
      method: 'POST',
      path: `/act_${cfg.accountId}/ads`,
      params: {
        name: aiAdName(cfg.namePrefix),
        adset_id: adsetId,
        creative: { creative_id: '$ref:creative' },
        ...(trackingSpecs ? { tracking_specs: trackingSpecs } : {}),
        status,
      },
    },
  ];
  const structure = oneAdPerAdsetProblems(ops);
  if (structure.length) throw new GuardError('ONE_AD_PER_ADSET', `Plan sai cấu trúc 1-N-N:\n  ${structure.join('\n  ')}`);
  const adLinks = buildAdLinks(ops, { [adsetId]: campaignName }, { [adsetId]: ads.length });
  ops.forEach((op, i) => assertWriteAllowed(op, { config: gcfg, adLink: adLinks[i], now }));

  ops[0].summary = { action: 'Tạo', object: `Creative "${aiAdName(cfg.namePrefix)}"`, field: '—', old: '—', new: '—', note: `bài ${storyId} (Use existing post)${igId ? ' · Instagram của Page' : ''}` };
  ops[1].summary = { action: 'Tạo', object: `Ad "${aiAdName(cfg.namePrefix)}"`, field: 'status', old: '—', new: status, note: `vào ad set có sẵn ${adsetId} · ${trackingSpecs ? 'tracking_specs mặc định' : 'không gửi tracking_specs'}` };
  const parentAdset = { id: adsetId, name: t.name ?? null, campaign_id: campaignId, campaign_name: campaignName ?? null, status: t.status ?? null, effective_status: t.effective_status ?? null };
  ops[1].display = { parent_adset: parentAdset };

  const plan = newPlan(cfg, 'post-ads', `Gắn bài ${storyId} vào ad set có sẵn "${t.name ?? adsetId}" (${adsetId}) chưa có ad: tạo 1 creative + 1 ad ${status}`);
  plan.page = { id: String(pr.page?.id || pageId), name: pr.page?.name ?? pr.post?.from?.name ?? null };
  plan.parent_campaign = { id: campaignId, name: campaignName ?? null };
  plan.ops = ops;
  plan.warnings = warnings;
  plan.notes = notes;
  return finalizePlan(plan, cfg);
}

/**
 * Một lần đề xuất nhiều bài (và / hoặc đổi ngân sách sheet) = MỘT plan, một link duyệt.
 * items: [{ ...opts của buildPostAdsPlan } hoặc { post, adsetId }]; budgetPlan: plan ghi sheet dựng từ budget_change (một lần cho cả đề xuất).
 * Từng bài kiểm tra như khi chạy riêng; bài nào không đạt thì cả đề xuất dừng, báo lý do theo thứ tự bài.
 * Dòng ngân sách bị đổi mà không có bài nào thuộc dòng đó: vẫn tính lại spend_cap của camp thuộc dòng (cùng link).
 */
export async function buildPostAdsBatch(client, cfg, items, { budgetPlan = null, budgetLookup = null, now = Date.now() } = {}) {
  if (!Array.isArray(items) || !items.length) throw new Error('Thiếu bài cần chạy.');
  const many = items.length > 1;
  const plans = [];
  const separate = new Set();
  for (const [i, it] of items.entries()) {
    try {
      const p = it.adsetId
        ? await buildAttachPostPlan(client, cfg, { post: it.post, adsetId: it.adsetId })
        : await buildPostAdsPlan(client, cfg, { ...it, budgetLookup, budgetPlan, budgetPlanAnyRow: many, now });
      if (it.newCampaign) separate.add(plans.length);
      plans.push(p);
    } catch (e) {
      if (!many) throw e;
      e.message = `Bài ${i + 1} (${it.post}): ${e.message}`;
      throw e;
    }
  }
  if (budgetPlan) {
    const covered = new Set(plans.flatMap((p) => (p.budgets ?? []).filter((b) => b.found).map((b) => `${b.tab}:${b.row}`)));
    const rest = await addSpendCapsToSheetPlan({ ...budgetPlan, ops: [...budgetPlan.ops], warnings: [], notes: [], budgets: undefined }, { client, cfg, budgetLookup, now, skipRows: covered });
    if (rest.ops.length > budgetPlan.ops.length || (rest.budgets ?? []).length) plans.push(rest);
  }
  if (plans.length === 1) return plans[0];
  const posts = items.length;
  return mergePlans(cfg, plans, {
    description: `Đề xuất ${posts} bài${budgetPlan ? ` kèm ghi ${budgetPlan.ops.length} ô ngân sách trong tab ${budgetPlan.sheet?.tab ?? '?'}` : ''}: ${plans.filter((p) => p.action === 'post-ads').map((p) => p.description.replace(/^Chạy bài \S+: /, '')).join(' · ')}`,
    action: 'post-ads',
    keepSeparateCampaigns: separate,
  });
}
