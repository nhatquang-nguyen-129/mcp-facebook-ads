// `report` / `analyze`: chỉ đọc Insights.
import { formatVnd } from './guard/index.js';
import { table, formatNum, todayVN, red, yellow, bold, dim } from './format.js';

export const DEFAULT_RESULT = 'onsite_conversion.messaging_conversation_started_7d';
const LEVELS = ['campaign', 'adset', 'ad'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function resolveRange({ since, until, days } = {}) {
  if (since || until) {
    if (!DATE_RE.test(since || '') || !DATE_RE.test(until || '')) throw new Error('--since/--until phải dạng YYYY-MM-DD (cả hai).');
    if (since > until) throw new Error('--since phải ≤ --until.');
    return { since, until };
  }
  const n = days ? Number(days) : 7;
  if (!Number.isInteger(n) || n < 1 || n > 90) throw new Error('--days từ 1 đến 90.');
  return { since: todayVN(-n), until: todayVN(-1) }; // n ngày gần nhất, không gồm hôm nay (giờ VN)
}

async function fetchInsights(client, cfg, level, range) {
  if (!LEVELS.includes(level)) throw new Error('--level phải là campaign | adset | ad');
  const idFields = { campaign: 'campaign_id,campaign_name', adset: 'campaign_name,adset_id,adset_name', ad: 'campaign_name,adset_name,ad_id,ad_name' }[level];
  return client.getAll(`/${cfg.actId}/insights`, {
    level,
    fields: `${idFields},spend,impressions,reach,frequency,clicks,ctr,cpm,actions`,
    time_range: { since: range.since, until: range.until },
  });
}

function enrich(rows, level, resultType) {
  return rows.map((r) => {
    const results = (r.actions || []).filter((a) => a.action_type === resultType).reduce((s, a) => s + Number(a.value || 0), 0);
    const spend = Number(r.spend || 0); // VND: spend là số VNĐ, không chia 100
    return {
      id: r[`${level}_id`],
      name: r[`${level}_name`],
      parent: level === 'campaign' ? '' : r.campaign_name,
      spend,
      impressions: Number(r.impressions || 0),
      reach: Number(r.reach || 0),
      frequency: Number(r.frequency || 0),
      clicks: Number(r.clicks || 0),
      ctr: Number(r.ctr || 0),
      cpm: Number(r.cpm || 0),
      results,
      cpr: results > 0 ? spend / results : null,
    };
  });
}

function printRows(rows, level) {
  const sorted = [...rows].sort((a, b) => b.spend - a.spend);
  console.log(
    table(
      sorted.map((r) => ({
        name: r.name,
        parent: r.parent,
        id: r.id,
        spend: formatVnd(r.spend),
        impr: formatNum(r.impressions),
        reach: formatNum(r.reach),
        freq: r.frequency >= 3 ? red(formatNum(r.frequency, 2)) : formatNum(r.frequency, 2),
        ctr: formatNum(r.ctr, 2) + '%',
        cpm: formatVnd(r.cpm),
        res: formatNum(r.results),
        cpr: r.cpr === null ? '—' : formatVnd(r.cpr),
      })),
      [
        { key: 'name', label: level === 'campaign' ? 'Campaign' : level === 'adset' ? 'Ad set' : 'Ad' },
        ...(level === 'campaign' ? [] : [{ key: 'parent', label: 'Campaign' }]),
        { key: 'id', label: 'ID' },
        { key: 'spend', label: 'Chi tiêu', align: 'right' },
        { key: 'impr', label: 'Hiển thị', align: 'right' },
        { key: 'reach', label: 'Tiếp cận', align: 'right' },
        { key: 'freq', label: 'Tần suất', align: 'right' },
        { key: 'ctr', label: 'CTR', align: 'right' },
        { key: 'cpm', label: 'CPM', align: 'right' },
        { key: 'res', label: 'Kết quả', align: 'right' },
        { key: 'cpr', label: 'Giá/KQ', align: 'right' },
      ]
    )
  );
  const total = rows.reduce((s, r) => s + r.spend, 0);
  const res = rows.reduce((s, r) => s + r.results, 0);
  console.log(dim(`Tổng chi tiêu ${formatVnd(total)} · ${formatNum(res)} kết quả${res ? ' · TB ' + formatVnd(total / res) + '/KQ' : ''}`));
}

export async function report(client, cfg, opts) {
  const range = resolveRange(opts);
  const level = opts.level || 'campaign';
  const resultType = opts.result || DEFAULT_RESULT;
  const rows = enrich(await fetchInsights(client, cfg, level, range), level, resultType);
  console.log(bold(`BÁO CÁO ${level.toUpperCase()} · ${cfg.actId} · ${range.since} → ${range.until} (giờ Asia/Saigon)`));
  console.log(dim(`Kết quả = ${resultType}\n`));
  if (!rows.length) return console.log('Không có số liệu trong khoảng này.');
  printRows(rows, level);
}

function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Phân tích thuần (không gọi API) — tách riêng để kiểm thử được. */
export function analyzeRows(campaigns, adsets, ads, { expensiveRatio = 1.5, freqThreshold = 3.0 } = {}) {
  const med = median(campaigns.filter((c) => c.cpr !== null).map((c) => c.cpr));
  const expensive = [];
  for (const c of campaigns) {
    if (c.cpr !== null && med !== null && c.cpr > med * expensiveRatio) {
      expensive.push({ ...c, reason: `Giá/KQ ${formatVnd(c.cpr)} > ${expensiveRatio}× trung vị ${formatVnd(med)}` });
    } else if (c.results === 0 && c.spend > 0 && (med === null || c.spend >= med)) {
      expensive.push({ ...c, reason: `Chi ${formatVnd(c.spend)} nhưng 0 kết quả` });
    }
  }
  const highFreq = [
    ...campaigns.map((r) => ({ ...r, level: 'campaign' })),
    ...adsets.map((r) => ({ ...r, level: 'adset' })),
    ...ads.map((r) => ({ ...r, level: 'ad' })),
  ].filter((r) => r.frequency >= freqThreshold);
  return { median: med, expensive, highFreq };
}

export async function analyze(client, cfg, opts) {
  const range = resolveRange(opts);
  const resultType = opts.result || DEFAULT_RESULT;
  const [c, s, a] = await Promise.all(LEVELS.map((lv) => fetchInsights(client, cfg, lv, range)));
  const campaigns = enrich(c, 'campaign', resultType);
  const adsets = enrich(s, 'adset', resultType);
  const ads = enrich(a, 'ad', resultType);
  const { median: med, expensive, highFreq } = analyzeRows(campaigns, adsets, ads);

  console.log(bold(`PHÂN TÍCH · ${cfg.actId} · ${range.since} → ${range.until} (giờ Asia/Saigon)`));
  console.log(dim(`Kết quả = ${resultType} · trung vị Giá/KQ theo campaign: ${med === null ? '—' : formatVnd(med)}\n`));
  if (!campaigns.length) return console.log('Không có số liệu trong khoảng này.');
  printRows(campaigns, 'campaign');

  console.log(bold('\nCampaign ĐẮT'));
  if (!expensive.length) console.log(dim('  Không có.'));
  for (const e of expensive) console.log(red(`  • ${e.name} (${e.id}): ${e.reason}`));

  console.log(bold('\nTần suất ≥ 3.0 (bão hoà tệp)'));
  if (!highFreq.length) console.log(dim('  Không có.'));
  for (const r of highFreq) console.log(yellow(`  • [${r.level}] ${r.name} (${r.id}): tần suất ${formatNum(r.frequency, 2)}, chi ${formatVnd(r.spend)}`));

  console.log(dim('\nĐây chỉ là gợi ý. Mọi thay đổi phải qua `plan` → con người duyệt → `apply`.'));
}
