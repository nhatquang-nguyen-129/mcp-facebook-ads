// Tool chỉ đọc: liệt kê campaign, đọc bài viết, đọc quy tắc của ngữ cảnh đang chạy.

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { campaignTrack, campaignPillar, formatVnd } from '../guard/index.js';
import { campaignNameShape } from '../config.js';
import { mdTable, formatTimeVN } from '../format.js';
import { configuredPages, pageById, pageBySlug, tracksForPage, checkPageForTrack } from '../pages.js';
import { postFormat, trackSuggestion } from './postads.js';

// ---------- campaign ----------
export async function listCampaigns(client, cfg, { status = 'ACTIVE', nameContains, track } = {}) {
  const params = { fields: 'id,name,status,effective_status,objective,daily_budget,lifetime_budget,spend_cap,start_time,stop_time' };
  if (status && status !== 'ALL') params.filtering = [{ field: 'effective_status', operator: 'IN', value: [status] }];
  let rows = await client.getAll(`/${cfg.actId}/campaigns`, params, 10);
  if (nameContains) rows = rows.filter((c) => String(c.name).toLowerCase().includes(String(nameContains).toLowerCase()));
  const shape = campaignNameShape(cfg);
  if (track) rows = rows.filter((c) => campaignTrack(c.name, shape) === track);
  if (!rows.length) return 'Không có campaign khớp điều kiện.';
  const table = mdTable(
    rows.map((c) => ({
      name: c.name,
      id: c.id,
      track: campaignTrack(c.name, shape) ?? '(sai quy ước)',
      status: c.effective_status || c.status,
      objective: c.objective,
      budget: c.daily_budget ? `${formatVnd(c.daily_budget)}/ngày` : c.lifetime_budget ? `${formatVnd(c.lifetime_budget)} trọn đời` : 'ở ad set',
      cap: Number(c.spend_cap) > 0 ? formatVnd(c.spend_cap) : 'chưa đặt',
      start: formatTimeVN(c.start_time),
    })),
    [
      { key: 'name', label: 'Campaign' },
      { key: 'id', label: 'ID' },
      { key: 'track', label: 'Track' },
      { key: 'status', label: 'Trạng thái' },
      { key: 'objective', label: 'Objective' },
      { key: 'budget', label: 'Ngân sách', align: 'right' },
      { key: 'cap', label: 'Spending limit', align: 'right' },
      { key: 'start', label: 'Bắt đầu' },
    ]
  );
  return `${rows.length} campaign:\n\n${table}`;
}

// ---------- bài viết ----------
/**
 * Nhận "pageid_postid", ID bài, hoặc link facebook.com có /posts/<id>, /videos/<id> hoặc story_fbid. Trả object_story_id.
 * Chỉ có số bài (không rõ Page): dùng được khi pages.json chỉ có đúng một Page đã điền ID.
 */
export function parsePostRef(input, pages) {
  const s = String(input || '').trim();
  if (videoRef(s, pages)) throw new Error('Link video / reel chứa video ID, không phải ID bài: dùng resolvePostRef để tra ra bài của video.');
  if (/^\d+_\d+$/.test(s)) return s;
  const onlyPage = () => {
    const list = configuredPages(pages);
    if (list.length === 1) return list[0].id;
    if (!list.length) throw new Error('Chưa có Page nào được điền page_id trong pages.json nên không ghép được ID bài.');
    throw new Error('Có nhiều Page: gửi link bài có tên Page hoặc ID dạng <page>_<post>.');
  };
  if (/^\d+$/.test(s)) return `${onlyPage()}_${s}`;
  let url;
  try {
    url = new URL(s);
  } catch {
    throw new Error('Không nhận ra bài viết. Gửi link bài (facebook.com/.../posts/<số>) hoặc ID dạng <page>_<post>.');
  }
  if (!/(^|\.)facebook\.com$/.test(url.hostname)) throw new Error('Link không phải facebook.com.');
  const story = url.searchParams.get('story_fbid');
  const id = url.searchParams.get('id');
  // id trong link có thể là ID hồ sơ của Page giao diện mới (profile.php?id=…): tra qua slug trong pages.json để ra đúng Page ID.
  if (story && /^\d+$/.test(story)) return `${id && /^\d+$/.test(id) ? pageBySlug(pages, id)?.id ?? id : onlyPage()}_${story}`;
  const m = url.pathname.match(/^\/([^/]+)\/posts\/(\d+)/);
  if (m) {
    const page = pageBySlug(pages, decodeURIComponent(m[1]));
    if (page) return `${page.id}_${m[2]}`;
    if (/^\d+$/.test(m[1])) return `${m[1]}_${m[2]}`;
    const list = configuredPages(pages);
    if (list.length === 1) return `${list[0].id}_${m[2]}`;
    throw new Error(`Không nhận ra Page "${m[1]}" trong link: thêm slug cho Page đó trong pages.json hoặc gửi ID dạng <page>_<post>.`);
  }
  if (/\/(posts|videos)\//.test(url.pathname)) {
    throw new Error('Link dạng này (ví dụ pfbid…) chưa đọc được ID. Mở bài trên máy tính, lấy link có /posts/<số>, hoặc gửi ID bài.');
  }
  throw new Error('Link dạng này chưa đọc được ID. Mở bài trên máy tính, lấy link có /posts/<số>, hoặc gửi ID bài.');
}

/**
 * Link chia sẻ kiểu mới: /<slug hoặc page_id>/posts/pfbid… hoặc permalink.php?story_fbid=pfbid…&id=<page_id>.
 * pfbid là ID đã mã hoá, không đổi ra số được; trả { pageId, token } để tra theo danh sách bài của Page. Không phải dạng này => null.
 */
export function pfbidRef(input, pages) {
  let url;
  try {
    url = new URL(String(input || '').trim());
  } catch {
    return null;
  }
  if (!/(^|\.)facebook\.com$/.test(url.hostname)) return null;
  const pageFrom = (seg) => {
    const p = pageBySlug(pages, decodeURIComponent(seg));
    if (p) return p.id;
    if (/^\d+$/.test(seg)) return seg;
    const list = configuredPages(pages);
    return list.length === 1 ? list[0].id : null;
  };
  const story = url.searchParams.get('story_fbid');
  if (story && /^pfbid[0-9A-Za-z]+$/.test(story)) {
    const id = url.searchParams.get('id');
    return { pageId: id && /^\d+$/.test(id) ? pageBySlug(pages, id)?.id ?? id : pageFrom(''), token: story };
  }
  const m = url.pathname.match(/^\/([^/]+)\/(?:posts|videos)\/(pfbid[0-9A-Za-z]+)/);
  return m ? { pageId: pageFrom(m[1]), token: m[2] } : null;
}

/**
 * Link video / reel: facebook.com/reel/<id>, /<slug|page_id>/videos/[<tên>/]<id>, /watch?v=<id>, /videos/<id>.
 * Số trong link là video ID, KHÔNG phải ID bài: Meta đọc được <page>_<video_id> nhưng từ chối khi tạo ad
 * (lỗi 100/1487472 "Page post can't be used"). Trả { pageId (null nếu link không có Page), videoId } hoặc null.
 */
export function videoRef(input, pages) {
  let url;
  try {
    url = new URL(String(input || '').trim());
  } catch {
    return null;
  }
  if (!/(^|\.)facebook\.com$/.test(url.hostname) && url.hostname !== 'fb.watch') return null;
  const path = url.pathname.replace(/\/+$/, '');
  let m = path.match(/^\/(?:reel|reels|videos)\/(\d+)$/);
  if (m) return { pageId: null, videoId: m[1] };
  if (/^\/watch$/.test(path) && /^\d+$/.test(url.searchParams.get('v') ?? '')) return { pageId: null, videoId: url.searchParams.get('v') };
  m = path.match(/^\/([^/]+)\/videos\/(?:[^/]+\/)?(\d+)$/);
  if (m) {
    const seg = decodeURIComponent(m[1]);
    const page = pageBySlug(pages, seg);
    return { pageId: page ? page.id : /^\d+$/.test(seg) ? seg : null, videoId: m[2] };
  }
  return null;
}

const VIDEO_SCAN_LIMIT = 100; // dự phòng: tìm bài chứa video trong 100 bài gần nhất của Page

/**
 * Đọc video bằng Page token (Page trong link, hoặc lần lượt các Page trong pages.json khi link không có Page).
 * Trả video { id, post_id?, from? } hoặc null khi ID không phải video / không đọc được.
 */
async function readVideo(client, cfg, videoId, pageId) {
  const readers = pageId ? [await pageReader(client, cfg, pageId)] : [client];
  if (!pageId && client.asPage) for (const p of configuredPages(cfg.pages)) readers.push({ lazy: p.id });
  for (let r of readers) {
    if (r.lazy) r = await pageReader(client, cfg, r.lazy);
    try {
      const v = await r.get(`/${videoId}`, { fields: 'id,post_id,from{id}' });
      // Bài viết đọc bằng số trơn trả id dạng <page>_<post>: không phải video.
      if (v && (v.post_id || (String(v.id) === String(videoId) && v.from?.id))) return { video: v, reader: r };
    } catch {
      // không phải video, hoặc token này không đọc được: thử tiếp
    }
  }
  return null;
}

/**
 * Video ID => ID bài <page>_<post> chứa video: lấy post_id của video; không có thì tìm trong bài gần nhất của Page
 * (attachments.target.id = video ID). Không ra thì báo lỗi, không bao giờ dùng video ID làm ID bài.
 */
async function videoStoryId(client, cfg, videoId, pageId, found = null) {
  const hit = found ?? (await readVideo(client, cfg, videoId, pageId));
  const owner = String(hit?.video?.from?.id ?? pageId ?? '');
  const raw = hit?.video?.post_id ? String(hit.video.post_id) : null;
  if (raw && /^\d+_\d+$/.test(raw)) return raw;
  if (raw && /^\d+$/.test(raw) && owner) return `${owner}_${raw}`;
  if (owner) {
    const reader = hit?.reader ?? (await pageReader(client, cfg, owner));
    try {
      const list = await reader.getAll(`/${owner}/posts`, { fields: 'id,attachments{target{id}}', limit: VIDEO_SCAN_LIMIT }, 1);
      const post = list.find((p) => (p.attachments?.data ?? []).some((a) => String(a.target?.id ?? '') === videoId));
      if (post) return String(post.id);
    } catch {
      // rơi xuống báo lỗi
    }
  }
  throw new Error(
    `${videoId} là video / reel ID, không phải ID bài, và không tra được bài chứa video này. Hỏi người dùng ID bài (Meta Business Suite → bài viết → mã bài) rồi gọi lại read_post, không dùng video ID.`
  );
}

const PFBID_SCAN_PAGES = 3;

// Người dùng có thể đang ở điện thoại: không bắt họ sang máy tính hay mở trình duyệt để lấy ID.
const NO_BROWSER = '. KHÔNG mở trình duyệt, không nhờ máy tính hay công cụ khác để lấy ID: hỏi người dùng ngay trong chat.';

const SHARE_HOSTS = /(^|\.)facebook\.com$|^fb\.watch$/;
const SHARE_MAX_HOPS = 4;
const SHARE_TIMEOUT_MS = 5000;

/** Link chia sẻ từ app Facebook (facebook.com/share/p|r|v/<mã>, fb.watch/<mã>): chỉ là link chuyển hướng, không chứa ID. */
export function isShareLink(input) {
  let url;
  try {
    url = new URL(String(input || '').trim());
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || !SHARE_HOSTS.test(url.hostname)) return false;
  return url.hostname === 'fb.watch' || /^\/share\/(?:p|r|v)?\/?[^/]+/.test(url.pathname);
}

/**
 * Mở link chia sẻ ra link thật của bài bằng cách đi theo chuyển hướng (chỉ đọc trang công khai facebook.com, không phải Marketing API,
 * không gửi token). Chỉ đi tới host facebook.com / fb.watch, tối đa vài bước. Không phải link chia sẻ thì trả nguyên.
 * Không mở được thì báo lỗi, bảo hỏi người dùng ID bài.
 */
export async function expandShareLink(input, fetchImpl = globalThis.fetch) {
  if (!isShareLink(input)) return input;
  let current = String(input).trim();
  for (let hop = 0; hop < SHARE_MAX_HOPS; hop++) {
    let res;
    try {
      res = await fetchImpl(current, { method: 'GET', redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (compatible; mcp-facebook-ads)' }, signal: AbortSignal.timeout(SHARE_TIMEOUT_MS) });
    } catch {
      break;
    }
    const loc = res.headers?.get?.('location');
    if (!loc || res.status < 300 || res.status >= 400) break;
    let next;
    try {
      next = new URL(loc, current);
    } catch {
      break;
    }
    if (next.protocol !== 'https:' || !SHARE_HOSTS.test(next.hostname)) break;
    current = next.toString();
    if (!isShareLink(current)) {
      if (/\/login|checkpoint/.test(next.pathname)) break; // Facebook đòi đăng nhập: không có link bài
      return current;
    }
  }
  throw new Error(`Không mở được link chia sẻ ${String(input).trim()} ra link bài. Hỏi người dùng ID bài (Meta Business Suite → bài viết → mã bài) hoặc link có /posts/ hay /reel/${NO_BROWSER}`);
} // 3 trang × 100 bài gần nhất của Page

/**
 * Đọc dữ liệu của Page: Page có trong pages.json thì dùng Page token (Page giao diện mới bắt buộc, lỗi 190/2069032),
 * Page ngoài pages.json đọc bằng token system user (thường bị Meta từ chối, và đằng nào cũng không được chạy).
 */
async function pageReader(client, cfg, pageId) {
  if (!client.asPage || !pageId || !pageById(cfg.pages, String(pageId))) return client;
  return client.asPage(String(pageId));
}

const PFBID_CANDIDATES = 10; // số bài gần nhất đưa ra cho người dùng chọn khi không khớp

function candidateLine(p) {
  const text = String(p.message || '').replace(/\s+/g, ' ').trim();
  return `- \`${p.id}\` · ${formatTimeVN(p.created_time)} · ${text ? '"' + text.slice(0, 80) + (text.length > 80 ? '…' : '') + '"' : '(không có chữ)'}`;
}

/**
 * Ra ID bài dạng <page>_<post>. Link pfbid (mã đã mã hoá, cùng một bài có thể mang nhiều chuỗi pfbid khác nhau):
 * 1. đọc thẳng <page>_<pfbid> (thử với Meta thật 2026-12-24: Graph API nhận, cần Page token); 2. dự phòng: so permalink_url
 * trong các bài gần nhất của Page (thực tế trượt vì permalink_url mang chuỗi pfbid khác link chia sẻ);
 * 3. không khớp => báo lỗi kèm danh sách bài gần nhất để người dùng chọn ID, không tự đoán.
 * Page của link phải có trong pages.json (hoặc chỉ có một Page) để biết đọc bài của Page nào.
 */
export async function resolvePostRef(client, cfg, input) {
  input = await expandShareLink(input);
  const vid = videoRef(input, cfg.pages);
  if (vid) return videoStoryId(client, cfg, vid.videoId, vid.pageId);
  const ref = pfbidRef(input, cfg.pages);
  if (!ref) return parsePostRef(input, cfg.pages);
  // Link không cho biết Page (slug lạ, link chia sẻ…): thử <page>_<pfbid> với từng Page trong pages.json.
  const candidates = ref.pageId ? [ref.pageId] : configuredPages(cfg.pages).map((p) => p.id);
  for (const pid of candidates) {
    const r = await pageReader(client, cfg, pid);
    if (!r.get) continue;
    try {
      const direct = await r.get(`/${pid}_${ref.token}`, { fields: 'id' });
      if (direct?.id && /^\d+_\d+$/.test(String(direct.id))) return String(direct.id);
    } catch {
      // Page này không có bài đó, hoặc Graph API không nhận dạng này
    }
  }
  if (!ref.pageId) {
    throw new Error(`Không tìm thấy bài pfbid này ở ${candidates.length} Page trong pages.json. Hỏi người dùng bài thuộc Page nào hoặc gửi ID bài (Meta Business Suite → bài viết → mã bài)${NO_BROWSER}`);
  }
  const reader = await pageReader(client, cfg, ref.pageId);
  const list = await reader.getAll(`/${ref.pageId}/posts`, { fields: 'id,permalink_url,created_time,message', limit: 100 }, PFBID_SCAN_PAGES);
  const hit = list.find((p) => typeof p.permalink_url === 'string' && p.permalink_url.includes(ref.token));
  if (!hit) {
    throw new Error(
      [
        `Không khớp được link pfbid này với ${list.length} bài gần nhất của Page ${ref.pageId} (mã pfbid trong link chia sẻ có thể khác mã Meta trả về).`,
        `Hỏi người dùng đó là bài nào trong ${Math.min(PFBID_CANDIDATES, list.length)} bài mới nhất dưới đây rồi gọi lại read_post với ID đó, không tự chọn:`,
        ...list.slice(0, PFBID_CANDIDATES).map(candidateLine),
        `Bài cũ hơn thì gửi ID dạng <page>_<post> (Meta Business Suite → bài viết → mã bài)${NO_BROWSER}`,
      ].join('\n')
    );
  }
  return hit.id;
}

const POST_FIELDS = 'id,from{id,name},created_time,is_published,permalink_url,status_type,message,attachments{media_type,type}';

/**
 * Bài này có được chạy cho camp / track này không (ad.md A8, A9). Page lấy từ chính bài trên Meta (from.id), không từ link.
 * opts: { campaignId?, track? } — có campaignId thì đọc tên camp từ Meta để ra track (ưu tiên hơn track).
 * Trả { ok, storyId, post, page, track, campaign, reasons, tracks }. ok = null khi không đưa camp / track (chỉ đọc bài).
 */
export async function checkPost(client, cfg, input, { campaignId, track, pillar } = {}) {
  input = await expandShareLink(input);
  let storyId = await resolvePostRef(client, cfg, input);
  // ID gửi thẳng (<page>_<số> hoặc số) có thể là video / reel ID: Meta đọc được nhưng không cho chạy ad => đổi ra ID bài thật.
  if (!videoRef(input, cfg.pages)) {
    const [pid, num] = String(storyId).split('_');
    const found = await readVideo(client, cfg, num, pid);
    if (found) storyId = await videoStoryId(client, cfg, num, pid, found);
  }
  const reader = await pageReader(client, cfg, String(storyId).split('_')[0]);
  const post = await reader.get(`/${storyId}`, { fields: POST_FIELDS });
  const reasons = [];
  let campaign = null;
  let t = track || null;
  if (campaignId) {
    const c = await client.fetchTarget(campaignId, { expect: 'campaign' });
    if (c.type !== 'campaign') throw new Error(`ID ${campaignId} là ${c.type ?? 'đối tượng không xác định được loại'}, không phải campaign.`);
    if (String(c.account_id ?? '').replace(/^act_/, '') !== cfg.accountId) throw new Error(`Campaign ${campaignId} thuộc tài khoản quảng cáo khác.`);
    campaign = { id: String(c.id), name: c.name };
    t = campaignTrack(c.name, campaignNameShape(cfg));
  }
  const pageId = post.from?.id ? String(post.from.id) : null;
  const page = pageById(cfg.pages, pageId);
  const asked = Boolean(campaignId || track);
  if (asked) {
    const r = checkPageForTrack(cfg.pages, pageId, t, campaign ? campaignPillar(campaign.name, campaignNameShape(cfg)) : pillar ?? null);
    if (!r.ok) reasons.push(r.reason);
  } else if (!page) {
    reasons.push(`Bài thuộc Page ${pageId ?? '?'}, không có trong pages.json.`);
  }
  if (post.is_published === false) reasons.push('Bài chưa đăng hoặc đã bị ẩn{rule:post_public}.');
  return {
    ok: asked ? reasons.length === 0 : null,
    storyId: String(post.id ?? storyId),
    post,
    page,
    track: t,
    campaign,
    reasons,
    tracks: page ? tracksForPage(cfg.pages, page.alias) : [],
  };
}

export async function readPost(client, cfg, input, opts = {}) {
  const r = await checkPost(client, cfg, input, opts);
  const p = r.post;
  const pageLine = r.page
    ? `✓ Page "${r.page.alias}" trong pages.json · dùng cho track: ${r.tracks.length ? r.tracks.join(', ') : '(chưa track nào)'}`
    : '✗ KHÔNG có trong pages.json';
  const igLine = r.page
    ? r.page.instagram.mode === 'linked'
      ? `Instagram: @${r.page.instagram.username} (tài khoản gắn với Page)`
      : 'Instagram: Page chưa có tài khoản, hiển thị bằng chính Page'
    : null;
  const att = p.attachments?.data?.[0];
  const format = att?.media_type || att?.type || p.status_type || '?';
  const fmtCode = cfg.postAds ? postFormat(p, cfg.postAds.formats) : null;
  const sug = await trackSuggestion(cfg, opts.budget, p, { now: opts.now });
  const sugLines = !sug
    ? []
    : sug.multiple
      ? [`- Gợi ý track: bài nhắc nhiều sản phẩm có ngân sách riêng (${sug.multiple.join(', ')}) nên mặc định Category, trừ khi người dùng nói rõ.`]
      : [`- **Gợi ý track** (chỉ khi người dùng không nói rõ track): bài chỉ nhắc **${sug.words.join(', ')}**, tháng này có dòng ngân sách riêng \`${sug.key}\` (tab ${sug.tab}, dòng ${sug.row}) → camp \`${sug.campaignName}\`. Bài có thêm sản phẩm khác thì chạy Category. MCP chỉ đọc chữ trong bài, không nhận ra sản phẩm trong ảnh / video.`];
  const defObj = fmtCode ? cfg.postAds.objectiveByFormat?.[fmtCode] ?? null : null;
  const lines = [];
  if (r.ok !== null) {
    const target = r.campaign ? `camp "${r.campaign.name}" (${r.campaign.id}, track ${r.track ?? 'không xác định'})` : `track ${r.track}`;
    lines.push(
      r.ok ? `**✓ ĐƯỢC CHẠY** bài này cho ${target}.` : `**✗ KHÔNG ĐƯỢC CHẠY** bài này cho ${target}. Không lập plan.`,
      ...r.reasons.map((x) => `- ${x}`),
      ...(!r.ok && r.page && r.track ? [`- Muốn cho phép: thêm "${r.page.alias}" vào pages_by_track.${r.track} trong pages.json.`] : []),
      ''
    );
  }
  lines.push(
    `**Bài viết** \`${r.storyId}\` (object_story_id)`,
    `- Page: ${p.from?.name ?? '?'} (${p.from?.id ?? '?'}) ${pageLine}`,
    ...(igLine ? [`- ${igLine}`] : []),
    `- Công khai: ${p.is_published === false ? '✗ chưa đăng / bị ẩn{rule:post_public}' : '✓'}`,
    `- Định dạng: ${format}${fmtCode ? ` → ${fmtCode}` : ''} (đối chiếu format của ad set){rule:post_format}`,
    ...(defObj ? [`- Camp mặc định: **${defObj}** (người dùng không nói gì thêm thì soạn tên camp với ${defObj}){rule:objective_by_format}`] : []),
    ...sugLines,
    `- Đăng lúc: ${formatTimeVN(p.created_time)}`,
    `- Link: ${p.permalink_url ?? '—'}`,
    '',
    `Nội dung (300 ký tự đầu): ${String(p.message || '').slice(0, 300)}`
  );
  return lines.join('\n');
}

// ---------- quy tắc ----------
const ruleFiles = (d) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.md') || f.endsWith('.json')) : []);
const topicOf = (f) => (f.endsWith('.json') ? f : f.replace(/\.md$/, ''));

/**
 * Chủ đề rule của service: file dùng chung trong rules/{COMPANY}/{DEPARTMENT} và file riêng của tài khoản
 * (accounts/{ACCOUNT}: account.json, pages.json, ad-defaults.json). File riêng của tài khoản được ưu tiên.
 */
export function listRuleTopics(rules) {
  if (!rules?.dir || !existsSync(rules.dir)) throw new Error('Không có bộ quy tắc cho ngữ cảnh này.');
  return [...new Set([...ruleFiles(rules.dir), ...ruleFiles(rules.accountDir)].map(topicOf))].sort();
}

export function getRules(rules, topic) {
  const topics = listRuleTopics(rules);
  if (!topic) {
    const readme = readFileSync(join(rules.dir, 'README.md'), 'utf8');
    return `Các chủ đề: ${topics.join(', ')}. Gọi lại với topic để đọc từng file.\n\n${readme}`;
  }
  if (!topics.includes(topic)) throw new Error(`Không có chủ đề "${topic}". Có: ${topics.join(', ')}.`);
  const file = topic.endsWith('.json') ? topic : `${topic}.md`;
  const own = join(rules.accountDir, file);
  return readFileSync(existsSync(own) ? own : join(rules.dir, file), 'utf8');
}

// ---------- mã địa điểm ----------
/**
 * Tra mã tỉnh / thành (regions[].key) của Meta để điền vào post-ads.json. Chỉ đọc (Targeting Search, type adgeolocation).
 * Kết quả là gợi ý: người dùng xác nhận đúng tỉnh rồi mới ghi vào rule.
 */
export async function searchLocations(client, cfg, query, { countryCode } = {}) {
  const q = String(query || '').trim();
  if (!q || q.length > 80) throw new Error('Nhập tên tỉnh / thành cần tra (tối đa 80 ký tự).');
  const country = countryCode || cfg.postAds?.countryCode;
  if (!country || !/^[A-Z]{2}$/.test(country)) throw new Error('Thiếu mã quốc gia (country_code trong post-ads.json hoặc tham số).');
  const r = await client.get('/search', { type: 'adgeolocation', location_types: ['region'], country_code: country, q, limit: 10 });
  const rows = (r.data || []).filter((x) => x.type === 'region' && x.country_code === country);
  if (!rows.length) return `Không tìm thấy tỉnh / thành nào khớp "${q}" ở ${country}. Thử tên tiếng Anh hoặc không dấu (ví dụ Hanoi, Ho Chi Minh City, Dong Nai).`;
  const table = mdTable(
    rows.map((x) => ({ key: String(x.key), name: x.name, country: x.country_name ?? x.country_code })),
    [
      { key: 'key', label: 'Mã (key)' },
      { key: 'name', label: 'Tên trên Meta' },
      { key: 'country', label: 'Quốc gia' },
    ]
  );
  return `Kết quả tra "${q}" (gợi ý, người dùng xác nhận đúng tỉnh rồi mới ghi vào post-ads.json):\n\n${table}`;
}
