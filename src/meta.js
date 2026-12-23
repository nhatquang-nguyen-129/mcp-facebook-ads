// Client Graph API tối giản. Token gửi qua header Authorization (không nằm trong URL).
// Lệnh ghi duy nhất là postGuarded(), luôn chạy assertWriteAllowed() trước khi gửi.

import { assertWriteAllowed } from './guard/index.js';
import { guardConfig } from './config.js';
import { redact } from './redact.js';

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

  async function request(method, path, params = {}) {
    if (!/^\/[A-Za-z0-9_/]+$/.test(path)) throw new Error(`Đường dẫn không hợp lệ: ${path}`);
    const headers = { Authorization: `Bearer ${cfg.token}` };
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

  async function get(path, params) {
    return request('GET', path, params);
  }

  /** Lấy hết các trang (dùng cursor after, không dùng URL "next"). */
  async function getAll(path, params = {}, maxPages = 50) {
    const out = [];
    let after;
    for (let i = 0; i < maxPages; i++) {
      const r = await get(path, { limit: 500, ...params, ...(after ? { after } : {}) });
      out.push(...(r.data || []));
      after = r.paging?.cursors?.after;
      if (!after || !r.paging?.next) break;
    }
    return out;
  }

  /**
   * Đọc đối tượng campaign/adset/ad để guard xác minh loại, tài khoản và giá trị hiện tại.
   */
  async function fetchTarget(id) {
    if (!/^\d+$/.test(String(id))) throw new Error(`ID không hợp lệ: ${id}`);
    const meta = await get(`/${id}`, { metadata: 1, fields: 'id,name,account_id' });
    const type = meta.metadata?.type;
    const base = { id: String(meta.id), type, name: meta.name, account_id: meta.account_id };
    let extra = {};
    if (type === 'campaign') {
      extra = await get(`/${id}`, { fields: 'status,effective_status,daily_budget,lifetime_budget,start_time,stop_time,bid_strategy' });
    } else if (type === 'adset') {
      extra = await get(`/${id}`, { fields: 'status,effective_status,daily_budget,lifetime_budget,start_time,end_time,bid_amount,campaign_id,campaign{name}' });
    } else if (type === 'ad') {
      extra = await get(`/${id}`, { fields: 'status,effective_status,adset_id,campaign_id' });
    }
    if (extra.campaign) extra.campaign_name = extra.campaign.name; // guard dùng để xác định track
    delete extra.campaign;
    delete extra.id;
    return { ...base, ...extra };
  }

  /** Lệnh ghi duy nhất. Guard chạy ngay trước khi gửi, không có đường vòng. */
  async function postGuarded(path, params, { target, force = false, emergency = false, adLink } = {}) {
    assertWriteAllowed({ method: 'POST', path, params, force }, { config: guardConfig(cfg), target, emergency, adLink });
    return request('POST', path, params);
  }

  return { get, getAll, fetchTarget, postGuarded };
}

function encodeParams(params) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined) continue;
    sp.set(k, typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v));
  }
  return sp;
}
