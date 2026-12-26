// Client Graph API tối giản. Token gửi qua header Authorization (không nằm trong URL).
// Lệnh ghi duy nhất là postGuarded(), luôn chạy assertWriteAllowed() trước khi gửi.
// asPage(): chỉ ĐỌC bằng Page token (Page giao diện mới bắt buộc khi đọc bài), không có lệnh ghi.

import { assertWriteAllowed } from './guard/index.js';
import { guardConfig } from './config.js';
import { redact, registerSecret } from './redact.js';

const PAGE_TOKEN_TTL_MS = 30 * 60 * 1000; // Page token chỉ giữ trong bộ nhớ, lấy lại sau 30 phút
const RATE_LIMIT_RETRY_MS = 3000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Lỗi giới hạn số lần gọi của Meta: 4 (app), 17 (user / tài khoản quảng cáo), 32, 613, 80000–80014 (Business Use Case). */
export function isRateLimit(e) {
  const c = Number(e?.code);
  return e instanceof MetaApiError && ([4, 17, 32, 613].includes(c) || (c >= 80000 && c <= 80014));
}

export class MetaApiError extends Error {
  constructor(status, err) {
    const e = err || {};
    const msg = [e.message, e.error_user_title, e.error_user_msg].filter(Boolean).join(' — ') || `HTTP ${status}`;
    super(redact(`Meta API lỗi (HTTP ${status}, code ${e.code ?? '?'}${e.error_subcode ? '/' + e.error_subcode : ''}): ${msg}`));
    this.name = 'MetaApiError';
    this.status = status;
    this.code = e.code;
    this.subcode = e.error_subcode;
    this.fbtrace_id = e.fbtrace_id;
  }
}

export function createClient(cfg) {
  const base = `https://graph.facebook.com/${cfg.apiVersion}`;

  async function request(method, path, params = {}, token = cfg.token) {
    if (!/^\/[A-Za-z0-9_/]+$/.test(path)) throw new Error(`Đường dẫn không hợp lệ: ${path}`);
    const headers = { Authorization: `Bearer ${token}` };
    let url = base + path;
    let body;
    const encoded = encodeParams(params);
    if (method === 'GET') {
      const qs = encoded.toString();
      if (qs) url += '?' + qs;
    } else {
      body = encoded;
    }
    let res;
    try {
      res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(60_000) });
    } catch (e) {
      throw new Error(redact(`Không gọi được Meta API: ${e.message}`));
    }
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new MetaApiError(res.status, { message: text.slice(0, 300) });
    }
    if (!res.ok || json.error) throw new MetaApiError(res.status, json.error);
    return json;
  }

  /** Đọc; Meta báo giới hạn số lần gọi thì đợi rồi thử lại đúng 1 lần (chỉ lệnh đọc, lệnh ghi không bao giờ tự gửi lại). */
  async function get(path, params) {
    try {
      return await request('GET', path, params);
    } catch (e) {
      if (!isRateLimit(e)) throw e;
      await sleep(cfg.rateLimitRetryMs ?? RATE_LIMIT_RETRY_MS);
      try {
        return await request('GET', path, params);
      } catch (e2) {
        if (isRateLimit(e2)) e2.message += ' Meta đang giới hạn số lần gọi của tài khoản quảng cáo (Ads Manager, ETL… dùng chung hạn mức): đợi vài phút rồi thử lại.';
        throw e2;
      }
    }
  }

  /** Lấy hết các trang (dùng cursor after, không dùng URL "next"). */
  async function getAllWith(getFn, path, params = {}, maxPages = 50) {
    const out = [];
    let after;
    for (let i = 0; i < maxPages; i++) {
      const r = await getFn(path, { limit: 500, ...params, ...(after ? { after } : {}) });
      out.push(...(r.data || []));
      after = r.paging?.cursors?.after;
      if (!after || !r.paging?.next) break;
    }
    return out;
  }

  async function getAll(path, params, maxPages) {
    return getAllWith(get, path, params, maxPages);
  }

  const pageTokens = new Map(); // pageId -> { token, exp }

  async function pageToken(pageId) {
    const hit = pageTokens.get(pageId);
    if (hit && hit.exp > Date.now()) return hit.token;
    const r = await get(`/${pageId}`, { fields: 'access_token' });
    if (typeof r.access_token !== 'string' || !r.access_token) {
      throw new Error(`Không lấy được Page token của Page ${pageId}: gán Page này cho system user (Business Settings) với quyền Ads và Insights.`);
    }
    registerSecret(r.access_token);
    pageTokens.set(pageId, { token: r.access_token, exp: Date.now() + PAGE_TOKEN_TTL_MS });
    return r.access_token;
  }

  /**
   * Bộ đọc bằng Page token của một Page (Page giao diện mới không cho đọc bài bằng token system user).
   * Chỉ có get / getAll: không bao giờ ghi bằng Page token.
   */
  async function asPage(pageId) {
    if (!/^\d+$/.test(String(pageId))) throw new Error(`Page ID không hợp lệ: ${pageId}`);
    const token = await pageToken(String(pageId));
    const pageGet = (path, params) => request('GET', path, params, token);
    return { get: pageGet, getAll: (path, params, maxPages) => getAllWith(pageGet, path, params, maxPages) };
  }

  /**
   * Đọc đối tượng campaign/adset/ad để guard xác minh loại, tài khoản và giá trị hiện tại.
   */
  async function fetchTarget(id, { expect } = {}) {
    if (!/^\d+$/.test(String(id))) throw new Error(`ID không hợp lệ: ${id}`);
    // Biết loại cần tìm: hỏi một lần cả trường đặc trưng lẫn trường cần dùng (tiết kiệm hạn mức gọi API).
    const probe = TYPE_PROBES.find(([t]) => t === expect);
    let ruledOut = null;
    if (probe) {
      try {
        const r = await get(`/${id}`, { fields: `id,name,account_id,${probe[1]},${TARGET_FIELDS[expect]}` });
        if (probe[1].split(',').every((f) => r[f] !== undefined)) return targetOf(expect, r, probe[1]);
      } catch (e) {
        if (!(e instanceof MetaApiError) || e.code !== 100) throw e; // code 100: không phải loại này, dò tiếp
        ruledOut = expect;
      }
    }
    const meta = await get(`/${id}`, { metadata: 1, fields: 'id,name,account_id' });
    const type = await objectType(get, id, meta, ruledOut ? undefined : expect, ruledOut);
    const extra = TARGET_FIELDS[type] ? await get(`/${id}`, { fields: TARGET_FIELDS[type] }) : {};
    return targetOf(type, { ...extra, id: meta.id, name: meta.name, account_id: meta.account_id });
  }

  /** Lệnh ghi duy nhất. Guard chạy ngay trước khi gửi, không có đường vòng. */
  async function postGuarded(path, params, { target, force = false, emergency = false, adLink } = {}) {
    assertWriteAllowed({ method: 'POST', path, params, force }, { config: guardConfig(cfg), target, emergency, adLink });
    return request('POST', path, params);
  }

  return { get, getAll, asPage, fetchTarget, postGuarded };
}

// Trường chỉ một loại đối tượng có (Graph API báo lỗi code 100 khi hỏi trường không tồn tại trên loại đó).
// Hỏi cả hai trường để không nhận nhầm loại. Thứ tự: loại cụ thể nhất trước.
// Trường đọc thêm theo loại để guard kiểm tra giá trị hiện tại.
const TARGET_FIELDS = {
  campaign: 'status,effective_status,daily_budget,lifetime_budget,start_time,stop_time,bid_strategy,spend_cap,created_time',
  adset: 'status,effective_status,daily_budget,lifetime_budget,start_time,end_time,bid_amount,campaign_id,campaign{name}',
  ad: 'status,effective_status,adset_id,campaign_id',
};

function targetOf(type, r, probeFields = '') {
  const out = { ...r, id: String(r.id), type };
  if (out.campaign) out.campaign_name = out.campaign.name; // guard dùng để xác định track
  delete out.campaign;
  for (const f of probeFields.split(',').filter(Boolean)) if (!TARGET_FIELDS[type]?.split(',').includes(f)) delete out[f];
  return out;
}

const TYPE_PROBES = [
  ['ad', 'adset_id,creative'],
  ['adset', 'optimization_goal,billing_event'],
  ['campaign', 'objective,buying_type'],
];

/**
 * Loại đối tượng (campaign / adset / ad). Ưu tiên metadata.type; token prod (app Live) có thể không nhận metadata=1,
 * khi đó hỏi thử các trường đặc trưng (loại được mong đợi hỏi trước). Không xác định được => null (bên gọi từ chối).
 */
export async function objectType(get, id, meta, expect, exclude = null) {
  const known = meta?.metadata?.type;
  if (known) return known;
  if (meta?.account_id === undefined) return null; // không phải đối tượng quảng cáo (Page, bài viết…)
  const probes = TYPE_PROBES.filter(([t]) => t !== exclude).sort((a, b) => (b[0] === expect) - (a[0] === expect));
  for (const [type, fields] of probes) {
    try {
      const r = await get(`/${id}`, { fields });
      if (fields.split(',').every((f) => r[f] !== undefined)) return type;
    } catch (e) {
      if (!(e instanceof MetaApiError) || e.code !== 100) throw e;
    }
  }
  return null;
}

function encodeParams(params) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined) continue;
    sp.set(k, typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v));
  }
  return sp;
}
