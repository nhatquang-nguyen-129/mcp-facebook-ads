// Dụng cụ test dùng chung: cấu hình giả, client Meta giả (không gọi mạng), Google giả.
import { assertWriteAllowed } from '../src/guard/index.js';
import { guardConfig } from '../src/config.js';

export const CAT = 'Engage|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot';
export const LOCAL = 'Engage|KIDS|SOU|Nutrition|2026|Dec|PPE|Local|HoChiMinh|SuaBot';

export function testConfig(over = {}) {
  return {
    token: 'TOKEN_GIA_123456789',
    accountId: '111222333',
    actId: 'act_111222333',
    pageId: '999888',
    apiVersion: 'v24.0',
    maxDailyBudget: 2_000_000,
    maxStepPct: 20,
    namePrefix: '[AI]',
    business: 'kidsplaza',
    publicUrl: 'http://localhost:8080',
    allowedEmails: ['owner@example.com'],
    planTtlHours: 4,
    maxAppliesPerDay: 20,
    policyVersion: 'test',
    googleClientId: 'gid',
    googleClientSecret: 'gsecret',
    signingKey: 'k'.repeat(40),
    ...over,
  };
}

/** Client Meta giả: giữ đối tượng trong bộ nhớ, postGuarded chạy guard thật như client thật. */
export function fakeClient(cfg, objects = {}) {
  const db = {
    '555': { id: '555', type: 'adset', name: 'NAT|Catalog|DPR', account_id: cfg.accountId, status: 'ACTIVE', daily_budget: '1000000', campaign_name: CAT },
    '556': { id: '556', type: 'adset', name: 'NAT|Catalog|MML', account_id: cfg.accountId, status: 'ACTIVE', daily_budget: '500000', campaign_name: CAT },
    '777': { id: '777', type: 'campaign', name: CAT, account_id: cfg.accountId, status: 'PAUSED' },
    '888': { id: '888', type: 'adset', name: 'x', account_id: cfg.accountId, status: 'ACTIVE', daily_budget: '1000000', campaign_name: LOCAL },
    ...objects,
  };
  const posts = [];
  let failOn = null;
  return {
    db,
    posts,
    failNextPostOn(id) {
      failOn = id;
    },
    async fetchTarget(id) {
      const o = db[String(id)];
      if (!o) throw new Error(`Không có đối tượng ${id}`);
      return structuredClone(o);
    },
    async get() {
      return { data: [] };
    },
    async getAll(path) {
      if (path.endsWith('/ads')) return Object.values(db).filter((o) => o.type === 'ad');
      if (path.endsWith('/campaigns')) return Object.values(db).filter((o) => o.type === 'campaign');
      return [];
    },
    async postGuarded(path, params, { target, force = false, emergency = false } = {}) {
      assertWriteAllowed({ method: 'POST', path, params, force }, { config: guardConfig(cfg), target, emergency });
      const id = path.slice(1);
      if (failOn === id) {
        failOn = null;
        throw new Error('Meta API lỗi giả');
      }
      posts.push({ path, params });
      if (db[id]) Object.assign(db[id], params);
      return { success: true };
    },
  };
}

/** Google giả: authUrl trả URL nội bộ; exchange(code) đọc email từ code dạng "email|nonce". */
export function fakeGoogle({ verified = true } = {}) {
  return {
    authUrl(state, nonce) {
      return `https://accounts.example/auth?state=${encodeURIComponent(state)}&nonce=${encodeURIComponent(nonce)}`;
    },
    async exchange(code) {
      const [email, nonce] = String(code).split('|');
      return { email, emailVerified: verified, nonce };
    },
  };
}
