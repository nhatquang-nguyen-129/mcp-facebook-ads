// Tool chỉ đọc: liệt kê campaign, đọc bài viết, đọc quy tắc của business.

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PATHS } from '../config.js';
import { campaignTrack, formatVnd } from '../guard/index.js';
import { mdTable, formatTimeVN } from '../format.js';

// ---------- campaign ----------
export async function listCampaigns(client, cfg, { status = 'ACTIVE', nameContains, track } = {}) {
  const params = { fields: 'id,name,status,effective_status,objective,daily_budget,lifetime_budget,start_time,stop_time' };
  if (status && status !== 'ALL') params.filtering = [{ field: 'effective_status', operator: 'IN', value: [status] }];
  let rows = await client.getAll(`/${cfg.actId}/campaigns`, params, 10);
  if (nameContains) rows = rows.filter((c) => String(c.name).toLowerCase().includes(String(nameContains).toLowerCase()));
  if (track) rows = rows.filter((c) => campaignTrack(c.name) === track);
  if (!rows.length) return 'Không có campaign khớp điều kiện.';
  const table = mdTable(
    rows.map((c) => ({
      name: c.name,
      id: c.id,
      track: campaignTrack(c.name) ?? '(sai quy ước)',
      status: c.effective_status || c.status,
      objective: c.objective,
      budget: c.daily_budget ? `${formatVnd(c.daily_budget)}/ngày` : c.lifetime_budget ? `${formatVnd(c.lifetime_budget)} trọn đời` : 'ở ad set',
      start: formatTimeVN(c.start_time),
    })),
    [
      { key: 'name', label: 'Campaign' },
      { key: 'id', label: 'ID' },
      { key: 'track', label: 'Track' },
      { key: 'status', label: 'Trạng thái' },
      { key: 'objective', label: 'Objective' },
      { key: 'budget', label: 'Ngân sách', align: 'right' },
      { key: 'start', label: 'Bắt đầu' },
    ]
  );
  return `${rows.length} campaign:\n\n${table}`;
}

// ---------- bài viết ----------
/** Nhận "pageid_postid", ID bài, hoặc link facebook.com có /posts/<id> hoặc story_fbid. Trả object_story_id. */
export function parsePostRef(input, pageId) {
  const s = String(input || '').trim();
  if (/^\d+_\d+$/.test(s)) return s;
  if (/^\d+$/.test(s)) {
    if (!pageId) throw new Error('Chưa cấu hình Page ID nên không ghép được ID bài.');
    return `${pageId}_${s}`;
  }
  let url;
  try {
    url = new URL(s);
  } catch {
    throw new Error('Không nhận ra bài viết. Gửi link bài (facebook.com/.../posts/<số>) hoặc ID dạng <page>_<post>.');
  }
  if (!/(^|\.)facebook\.com$/.test(url.hostname)) throw new Error('Link không phải facebook.com.');
  const story = url.searchParams.get('story_fbid');
  const id = url.searchParams.get('id');
  if (story && /^\d+$/.test(story)) return `${id && /^\d+$/.test(id) ? id : pageId}_${story}`;
  const m = url.pathname.match(/\/posts\/(\d+)/) || url.pathname.match(/\/videos\/(\d+)/);
  if (m) {
    if (!pageId) throw new Error('Chưa cấu hình Page ID nên không ghép được ID bài.');
    return `${pageId}_${m[1]}`;
  }
  throw new Error('Link dạng này (ví dụ pfbid…) chưa đọc được ID. Mở bài trên máy tính, lấy link có /posts/<số>, hoặc gửi ID bài.');
}

export async function readPost(client, cfg, input) {
  const storyId = parsePostRef(input, cfg.pageId);
  const p = await client.get(`/${storyId}`, {
    fields: 'id,from{id,name},created_time,is_published,permalink_url,status_type,message,attachments{media_type,type}',
  });
  const pageOk = cfg.pageId ? String(p.from?.id) === cfg.pageId : null;
  const att = p.attachments?.data?.[0];
  const format = att?.media_type || att?.type || p.status_type || '?';
  const lines = [
    `**Bài viết** \`${p.id}\` (object_story_id)`,
    `- Page: ${p.from?.name ?? '?'} (${p.from?.id ?? '?'}) ${pageOk === true ? '✓ đúng Page KidsPlaza' : pageOk === false ? '✗ KHÔNG phải Page đã cấu hình: không tạo ad (ad.md A8)' : ''}`,
    `- Công khai: ${p.is_published === false ? '✗ chưa đăng / bị ẩn (ad.md A9)' : '✓'}`,
    `- Định dạng: ${format} (đối chiếu format của ad set, ad.md A10)`,
    `- Đăng lúc: ${formatTimeVN(p.created_time)}`,
    `- Link: ${p.permalink_url ?? '—'}`,
    '',
    `Nội dung (300 ký tự đầu): ${String(p.message || '').slice(0, 300)}`,
  ];
  return lines.join('\n');
}

// ---------- quy tắc ----------
export function listRuleTopics(business) {
  if (!/^[a-z0-9-]+$/.test(business || '')) throw new Error('Tên business không hợp lệ.');
  const dir = join(PATHS.rules, business);
  if (!existsSync(dir)) throw new Error(`Không có bộ quy tắc cho business "${business}".`);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md') || f.endsWith('.json'))
    .map((f) => f.replace(/\.(md|json)$/, '') + (f.endsWith('.json') ? '.json' : ''));
}

export function getRules(business, topic) {
  const topics = listRuleTopics(business);
  if (!topic) {
    const readme = readFileSync(join(PATHS.rules, business, 'README.md'), 'utf8');
    return `Các chủ đề: ${topics.join(', ')}. Gọi lại với topic để đọc từng file.\n\n${readme}`;
  }
  if (!topics.includes(topic)) throw new Error(`Không có chủ đề "${topic}". Có: ${topics.join(', ')}.`);
  const file = topic.endsWith('.json') ? topic : `${topic}.md`;
  return readFileSync(join(PATHS.rules, business, file), 'utf8');
}
