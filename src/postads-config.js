// Đọc post-ads.json: cấu hình máy đọc cho việc chạy quảng cáo từ bài viết có sẵn (plan_post_ads).
// Code không biết gì về business: vị trí thành phần trong tên, objective, optimization, đối tượng, mã tỉnh… đều do file này khai báo.
// File nằm ở rules/{COMPANY}/{DEPARTMENT}/post-ads.json. Không có file => null (tool báo chưa cấu hình).

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const CODE_RE = /^[A-Za-z0-9]+$/;
const KEY_RE = /^\d+$/;

function bad(msg) {
  throw new Error(`post-ads.json: ${msg}`);
}

function obj(v, where) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) bad(`${where} phải là object.`);
  return v;
}

function index(v, max, where) {
  if (!Number.isInteger(v) || v < 0 || v >= max) bad(`${where} phải là vị trí 0…${max - 1}.`);
  return v;
}

function age(v, where) {
  if (!Number.isInteger(v) || v < 13 || v > 65) bad(`${where} phải là số nguyên 13…65.`);
  return v;
}

function audience(a, where) {
  obj(a, where);
  const out = { age_min: age(a.age_min, `${where}.age_min`), age_max: age(a.age_max, `${where}.age_max`) };
  if (out.age_min > out.age_max) bad(`${where}: age_min lớn hơn age_max.`);
  if (a.genders !== undefined) {
    if (!Array.isArray(a.genders) || !a.genders.length || a.genders.some((g) => g !== 1 && g !== 2)) bad(`${where}.genders chỉ gồm 1 (nam) hoặc 2 (nữ).`);
    out.genders = [...a.genders];
  }
  return Object.freeze(out);
}

/** Kiểm tra và chuẩn hoá nội dung post-ads.json. Hàm thuần. */
export function parsePostAds(json) {
  obj(json, 'nội dung');

  const cn = obj(json.campaign_name, 'campaign_name');
  if (!Number.isInteger(cn.segments) || cn.segments < 2) bad('campaign_name.segments phải là số nguyên ≥ 2.');
  const campaignName = { segments: cn.segments };
  for (const k of ['objective', 'region', 'year', 'month', 'optimization', 'track', 'pillar']) campaignName[k] = index(cn[k], cn.segments, `campaign_name.${k}`);
  if (cn.legacy_suffix !== undefined && (typeof cn.legacy_suffix !== 'string' || !/^[A-Za-z0-9]+$/.test(cn.legacy_suffix))) bad('campaign_name.legacy_suffix phải là chữ/số.');
  campaignName.legacySuffix = cn.legacy_suffix ?? null;
  if (cn.group !== undefined) campaignName.group = index(cn.group, cn.segments, 'campaign_name.group');
  if (!Array.isArray(cn.months) || cn.months.length !== 12 || cn.months.some((m) => typeof m !== 'string' || !CODE_RE.test(m))) {
    bad('campaign_name.months phải là 12 mã tháng (Jan … Dec).');
  }
  campaignName.months = Object.freeze([...cn.months]);

  const an = obj(json.adset_name, 'adset_name');
  if (!Number.isInteger(an.segments) || an.segments < 2) bad('adset_name.segments phải là số nguyên ≥ 2.');
  const adsetName = { segments: an.segments, location: index(an.location, an.segments, 'adset_name.location'), format: index(an.format, an.segments, 'adset_name.format') };

  const objectives = {};
  for (const [code, o] of Object.entries(obj(json.objectives, 'objectives'))) {
    if (code.startsWith('_')) continue;
    if (!CODE_RE.test(code)) bad(`objectives: mã "${code}" chỉ gồm chữ và số.`);
    obj(o, `objectives.${code}`);
    if (typeof o.objective !== 'string' || !/^OUTCOME_[A-Z_]+$/.test(o.objective)) bad(`objectives.${code}.objective phải là OUTCOME_… của Meta.`);
    const opts = {};
    for (const [oc, spec] of Object.entries(obj(o.optimizations, `objectives.${code}.optimizations`))) {
      if (!CODE_RE.test(oc)) bad(`objectives.${code}.optimizations: mã "${oc}" chỉ gồm chữ và số.`);
      obj(spec, `objectives.${code}.optimizations.${oc}`);
      if (typeof spec.optimization_goal !== 'string' || !/^[A-Z_]+$/.test(spec.optimization_goal)) bad(`objectives.${code}.optimizations.${oc}.optimization_goal không hợp lệ.`);
      opts[oc] = Object.freeze(structuredClone(spec));
    }
    if (!Object.keys(opts).length) bad(`objectives.${code}.optimizations trống.`);
    objectives[code] = Object.freeze({ objective: o.objective, optimizations: Object.freeze(opts) });
  }
  if (!Object.keys(objectives).length) bad('objectives trống.');

  const formats = {};
  for (const [code, types] of Object.entries(obj(json.format_by_media, 'format_by_media'))) {
    if (code.startsWith('_')) continue;
    if (!Array.isArray(types) || types.some((t) => typeof t !== 'string')) bad(`format_by_media.${code} phải là mảng chuỗi.`);
    formats[code] = Object.freeze(types.map((t) => t.toLowerCase()));
  }

  // C23: camp mặc định theo định dạng bài (không bắt buộc khai báo).
  const objectiveByFormat = {};
  for (const [code, objective] of Object.entries(json.objective_by_format ?? {})) {
    if (code.startsWith('_')) continue;
    if (!formats[code]) bad(`objective_by_format.${code}: không có trong format_by_media.`);
    if (typeof objective !== 'string' || !json.objectives?.[objective]) bad(`objective_by_format.${code}: "${objective}" không có trong objectives.`);
    objectiveByFormat[code] = objective;
  }

  const provinces = {};
  const provinceCodes = {}; // mã 3 ký tự của từng tỉnh (naming AS3) → tỉnh, để ad set chạy riêng một tỉnh (ví dụ Page tỉnh)
  for (const [region, list] of Object.entries(obj(json.provinces, 'provinces'))) {
    if (region.startsWith('_')) continue;
    if (!CODE_RE.test(region)) bad(`provinces: mã vùng "${region}" chỉ gồm chữ và số.`);
    if (!Array.isArray(list) || !list.length) bad(`provinces.${region} phải là mảng không rỗng.`);
    provinces[region] = Object.freeze(
      list.map((p, i) => {
        obj(p, `provinces.${region}[${i}]`);
        if (typeof p.name !== 'string' || !p.name.trim()) bad(`provinces.${region}[${i}].name trống.`);
        const key = p.key === null || p.key === undefined || p.key === '' ? null : String(p.key);
        if (key !== null && !KEY_RE.test(key)) bad(`provinces.${region}[${i}].key chỉ gồm chữ số (mã region của Meta).`);
        const code = p.code === undefined ? null : String(p.code);
        if (code !== null && !/^[A-Z]{3}$/.test(code)) bad(`provinces.${region}[${i}].code phải là mã 3 chữ in hoa.`);
        const out = Object.freeze({ name: p.name.trim(), key, ...(code ? { code } : {}) });
        if (code) {
          if (provinceCodes[code]) bad(`provinces: mã tỉnh ${code} bị trùng.`);
          provinceCodes[code] = out;
        }
        return out;
      })
    );
  }
  const locations = {};
  for (const [code, regions] of Object.entries(obj(json.locations, 'locations'))) {
    if (code.startsWith('_')) continue;
    if (!CODE_RE.test(code)) bad(`locations: mã "${code}" chỉ gồm chữ và số.`);
    if (!Array.isArray(regions) || !regions.length || regions.some((r) => !provinces[r])) bad(`locations.${code} phải là mảng mã vùng có trong provinces.`);
    if (provinceCodes[code]) bad(`locations.${code} trùng mã tỉnh trong provinces.`);
    locations[code] = Object.freeze([...regions]);
  }
  // Mã vùng ở tên ad set (naming AS3). Không khai báo => dùng chung mã với region của campaign (locations).
  // Khai báo thì tách riêng, ví dụ ad set ghi VIE trong khi campaign ghi NAT.
  let adsetLocations = locations;
  if (json.adset_locations !== undefined) {
    adsetLocations = {};
    for (const [code, regions] of Object.entries(obj(json.adset_locations, 'adset_locations'))) {
      if (code.startsWith('_')) continue;
      if (!/^[A-Z]{3}$/.test(code)) bad(`adset_locations: mã "${code}" phải là 3 chữ in hoa.`);
      if (!Array.isArray(regions) || !regions.length || regions.some((r) => !provinces[r])) bad(`adset_locations.${code} phải là mảng mã vùng có trong provinces.`);
      if (provinceCodes[code]) bad(`adset_locations.${code} trùng mã tỉnh trong provinces.`);
      adsetLocations[code] = Object.freeze([...regions]);
    }
    if (!Object.keys(adsetLocations).length) bad('adset_locations không được rỗng.');
  }
  // Mã vùng cũ của ad set => mã mới. Ad set mới ghi mã cũ thì plan từ chối kèm mã đúng; ad set có sẵn không bị đổi tên.
  const adsetLocationLegacy = {};
  for (const [old, now] of Object.entries(json.adset_location_legacy ?? {})) {
    if (old.startsWith('_')) continue;
    if (!CODE_RE.test(old)) bad(`adset_location_legacy: mã "${old}" chỉ gồm chữ và số.`);
    if (typeof now !== 'string' || !adsetLocations[now]) bad(`adset_location_legacy.${old} phải trỏ tới một mã trong adset_locations.`);
    if (adsetLocations[old] || provinceCodes[old]) bad(`adset_location_legacy.${old} đang là mã dùng được, không phải mã cũ.`);
    adsetLocationLegacy[old] = now;
  }

  const aud = obj(json.audience, 'audience');
  const byPillar = {};
  for (const [p, a] of Object.entries(aud.by_pillar ?? {})) {
    if (p.startsWith('_')) continue;
    byPillar[p] = audience(a, `audience.by_pillar.${p}`);
  }

  const budget = json.default_daily_budget;
  if (!Number.isSafeInteger(budget) || budget <= 0) bad('default_daily_budget phải là số nguyên dương (VND).');
  // Gợi ý ngân sách ngày cho ad set mới (adset.md S18) và khoảng cách tối thiểu giữa hai lần agent đổi ngân sách một ad set (S19). Không bắt buộc.
  let budgetSuggestion = null;
  if (json.budget_suggestion !== undefined) {
    const b = obj(json.budget_suggestion, 'budget_suggestion');
    for (const k of ['max', 'round', 'catch_up_days', 'short_target', 'short_max_total', 'short_round', 'min_change_hours']) {
      if (!Number.isSafeInteger(b[k]) || b[k] <= 0) bad(`budget_suggestion.${k} phải là số nguyên dương.`);
    }
    if (b.max < budget) bad('budget_suggestion.max phải ≥ default_daily_budget.');
    if (b.short_max_total < b.short_target) bad('budget_suggestion.short_max_total phải ≥ short_target.');
    if (b.short_confirm_last_day !== undefined && typeof b.short_confirm_last_day !== 'boolean') bad('budget_suggestion.short_confirm_last_day phải là true hoặc false.');
    // Bài không tiêu hết ngân sách ngày (tối ưu chi tiêu): trung bình chi `days` ngày trọn gần nhất < pct% ngân sách ngày thì không gợi ý tăng, chỉ cảnh báo.
    let underDelivery = null;
    if (b.under_delivery !== undefined) {
      const u = obj(b.under_delivery, 'budget_suggestion.under_delivery');
      if (!Number.isSafeInteger(u.days) || u.days <= 0 || u.days > 14) bad('budget_suggestion.under_delivery.days phải là số nguyên 1…14.');
      if (!Number.isSafeInteger(u.pct) || u.pct <= 0 || u.pct >= 100) bad('budget_suggestion.under_delivery.pct phải là số nguyên 1…99.');
      underDelivery = Object.freeze({ days: u.days, pct: u.pct });
    }
    // Trượt dần (adset.md S19): near_gap là mức chênh chấp nhận được so với bài lý tưởng chạy mức chuẩn từ ngày 1 (không bao giờ tăng, chỉ giữ hoặc hạ).
    for (const k of ['slow_down_days', 'min_catch_days', 'unknown_spend']) if (b[k] !== undefined) bad(`budget_suggestion.${k} đã bỏ: bài đuổi bài lý tưởng chạy mức chuẩn từ ngày 1, giữ hoặc hạ dần từng bậc, mức chênh là near_gap.`);
    if (!Number.isSafeInteger(b.near_gap) || b.near_gap <= 0) bad('budget_suggestion.near_gap phải là số nguyên dương (mức chênh chấp nhận được).');
    if (b.short_max_days !== undefined && (!Number.isSafeInteger(b.short_max_days) || b.short_max_days < 1 || b.short_max_days > 31)) bad('budget_suggestion.short_max_days phải là số ngày 1…31 (bài có ngày dừng chạy không quá chừng này ngày là ưu đãi ngắn).');
    if (b.max_step_down !== undefined && (!Number.isSafeInteger(b.max_step_down) || b.max_step_down < b.round || b.max_step_down % b.round !== 0)) bad('budget_suggestion.max_step_down phải là bội số của round, không nhỏ hơn round (mức hạ tối đa mỗi lần).');
    budgetSuggestion = Object.freeze({ nearGap: b.near_gap, maxStepDown: b.max_step_down ?? b.round, base: budget, max: b.max, round: b.round, catchUpDays: b.catch_up_days, shortTarget: b.short_target, shortMaxTotal: b.short_max_total, shortRound: b.short_round, shortConfirmLastDay: b.short_confirm_last_day === true, shortMaxDays: b.short_max_days ?? null, minChangeHours: b.min_change_hours, underDelivery });
  }
  // Job tối ưu chi tiêu tự động (Cloud Scheduler gọi Cloud Run Job, tự áp dụng không qua link duyệt), không bắt buộc: thiếu hoặc enabled false => job không làm gì.
  let autoOptimize = null;
  if (json.auto_optimize !== undefined) {
    const o = obj(json.auto_optimize, 'auto_optimize');
    if (typeof o.enabled !== 'boolean') bad('auto_optimize.enabled phải là true hoặc false.');
    if (!Array.isArray(o.tracks) || !o.tracks.length || o.tracks.some((t) => typeof t !== 'string' || !t.trim())) bad('auto_optimize.tracks phải là danh sách track (không rỗng).');
    if (!Number.isInteger(o.lock_slack_minutes) || o.lock_slack_minutes < 0 || o.lock_slack_minutes > 120) bad('auto_optimize.lock_slack_minutes phải là số phút 0…120.');
    autoOptimize = Object.freeze({ enabled: o.enabled, tracks: Object.freeze([...o.tracks]), lockSlackMinutes: o.lock_slack_minutes });
  }
  const late = json.late_start_hour;
  if (!Number.isInteger(late) || late < 0 || late > 23) bad('late_start_hour phải là giờ 0…23.');
  if (typeof json.country_code !== 'string' || !/^[A-Z]{2}$/.test(json.country_code)) bad('country_code phải là mã quốc gia 2 chữ in hoa.');
  // Mặc định khi người dùng không nói gì (adset.md S7, S9): Advantage+ audience tắt, Advantage+ placements bật. Người dùng đổi được theo từng lần.
  if (json.advantage_audience !== 0 && json.advantage_audience !== 1) bad('advantage_audience phải là 0 hoặc 1 (mặc định khi người dùng không nói gì).');
  if (json.advantage_placements !== undefined && typeof json.advantage_placements !== 'boolean') bad('advantage_placements phải là true hoặc false.');

  // Livestream (campaign.md C27), không bắt buộc khai báo.
  let live = null;
  if (json.live) {
    const l = json.live;
    for (const k of ['objective', 'optimization', 'group', 'adset_format', 'optimization_goal']) if (typeof l[k] !== 'string' || !/^[A-Za-z0-9_]+$/.test(l[k])) bad(`live.${k} phải là chuỗi chữ/số.`);
    if (!json.objectives?.[l.objective]) bad(`live.objective "${l.objective}" không có trong objectives.`);
    if (campaignName.group === undefined) bad('live cần campaign_name.group (vị trí group trong tên campaign).');
    if (!Number.isSafeInteger(l.warn_lifetime_budget) || l.warn_lifetime_budget <= 0) bad('live.warn_lifetime_budget phải là số nguyên VNĐ dương.');
    live = Object.freeze({
      objective: l.objective,
      optimization: l.optimization,
      group: l.group,
      adsetFormat: l.adset_format,
      optimizationGoal: l.optimization_goal,
      campaignParams: Object.freeze(structuredClone(obj(l.campaign_params ?? {}, 'live.campaign_params'))),
      adsetParams: Object.freeze(structuredClone(obj(l.adset_params ?? {}, 'live.adset_params'))),
      warnLifetimeBudget: l.warn_lifetime_budget,
    });
  }

  // Camp tạo tay (không chạy từ bài có sẵn): tên campaign có thành phần thuộc manual_only thì agent không tạo, không gắn bài.
  const manualOnly = {};
  for (const [k, vs] of Object.entries(json.manual_only ?? {})) {
    if (k.startsWith('_')) continue;
    if (campaignName[k] === undefined) bad(`manual_only: "${k}" không phải thành phần của tên campaign.`);
    if (!Array.isArray(vs) || !vs.every((v) => typeof v === 'string' && v)) bad(`manual_only.${k} phải là danh sách chuỗi.`);
    manualOnly[k] = Object.freeze([...vs]);
  }

  return Object.freeze({
    live,
    manualOnly: Object.freeze(manualOnly),
    provinceCodes: Object.freeze(provinceCodes),
    campaignName: Object.freeze(campaignName),
    adsetName: Object.freeze(adsetName),
    objectives: Object.freeze(objectives),
    formats: Object.freeze(formats),
    objectiveByFormat: Object.freeze(objectiveByFormat),
    provinces: Object.freeze(provinces),
    locations: Object.freeze(locations),
    adsetLocations: Object.freeze(adsetLocations),
    adsetLocationLegacy: Object.freeze(adsetLocationLegacy),
    audience: Object.freeze({ default: audience(aud.default, 'audience.default'), byPillar: Object.freeze(byPillar) }),
    campaignParams: Object.freeze(structuredClone(obj(json.campaign_params, 'campaign_params'))),
    adsetParams: Object.freeze(structuredClone(obj(json.adset_params, 'adset_params'))),
    advantageAudience: json.advantage_audience,
    advantagePlacements: json.advantage_placements ?? true,
    defaultDailyBudget: budget,
    budgetSuggestion,
    autoOptimize,
    lateStartHour: late,
    countryCode: json.country_code,
  });
}

export function loadPostAds(rulesDir) {
  const file = join(rulesDir, 'post-ads.json');
  if (!existsSync(file)) return null;
  return parsePostAds(JSON.parse(readFileSync(file, 'utf8')));
}
