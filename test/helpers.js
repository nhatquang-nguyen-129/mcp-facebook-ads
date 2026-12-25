// Dụng cụ test dùng chung: cấu hình giả, client Meta giả (không gọi mạng), Google giả.
import { assertWriteAllowed } from '../src/guard/index.js';
import { guardConfig, PATHS } from '../src/config.js';
import { rulePaths, deploymentLabel } from '../src/deployment.js';
import { parsePages, parseAdDefaults } from '../src/pages.js';
import { loadPostAds } from '../src/postads-config.js';
import { loadAgent } from '../src/agent-config.js';

/** Hai Page giả: kidsplaza (Page chính, Instagram gắn sẵn) và vetinh_a (Page vệ tinh, chưa có Instagram). */
export const TEST_PAGES = parsePages({
  pages: {
    kidsplaza: { page_id: '999888', name: 'KidsPlaza.vn', slug: 'KidsPlaza.vn', instagram: { mode: 'linked', username: 'cuahangmevabekidsplaza', instagram_id: '17841400000000000' } },
    vetinh_a: { page_id: '777666', name: 'Vệ tinh A', slug: 'vetinh.a', instagram: { mode: 'page' } },
    vetinh_b: { page_id: '', name: 'Vệ tinh B chưa điền', instagram: { mode: 'page' } },
  },
  pages_by_track: { Category: ['kidsplaza'] },
  default_page: 'kidsplaza',
});

export const TEST_TRACKING_SPECS = [
  { 'action.type': ['offsite_conversion'], fb_pixel: ['111'] },
  { 'action.type': ['app_custom_event'], application: ['222'] },
];
export const TEST_AD_DEFAULTS = parseAdDefaults({ ad: { tracking_specs: TEST_TRACKING_SPECS }, creative: { url_tags: 'utm_source={{site_source_name}}&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}' } });

export const CAT = 'Engage|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot';
export const LOCAL = 'Engage|KIDS|SOU|Nutrition|2026|Dec|PPE|Local|HoChiMinh|SuaBot';

/** post-ads.json thật của KidsPlaza (cấu trúc tên campaign, objective…), mã tỉnh để trống. */
export const TEST_POSTADS = loadPostAds(rulePaths(PATHS.rules, { company: 'kids', project: 'p', department: 'marketing', account: 'main' }).dir);
/** Cấu trúc tên campaign của KidsPlaza (track ở vị trí 7, pillar 8, đuôi cũ |AI) cho test gọi guard trực tiếp. */
/** agent.json thật của KidsPlaza (mã rule trong thông báo, mô tả tool thêm). */
export const TEST_AGENT = loadAgent(rulePaths(PATHS.rules, { company: 'kids', project: 'p', department: 'marketing', account: 'main' }).dir);
export const TEST_NAME_SHAPE = Object.freeze({ segments: 10, track: 7, pillar: 8, legacySuffix: 'AI' });

/** Ngữ cảnh giả: KidsPlaza (kids · marketing · main), đọc rule thật trong rules/kids/marketing. */
export const TEST_DEPLOYMENT = Object.freeze({ company: 'kids', project: 'mcp-test-project', department: 'marketing', account: 'main' });

export function testConfig(over = {}) {
  return {
    deployment: TEST_DEPLOYMENT,
    label: deploymentLabel(TEST_DEPLOYMENT),
    environment: 'prod',
    accountLabel: 'KidsPlaza',
    rules: rulePaths(PATHS.rules, TEST_DEPLOYMENT),
    token: 'TOKEN_GIA_123456789',
    accountId: '111222333',
    actId: 'act_111222333',
    pages: TEST_PAGES,
    adDefaults: TEST_AD_DEFAULTS,
    apiVersion: 'v24.0',
    maxDailyBudget: 2_000_000,
    maxStepPct: 20,
    allowActivate: true,
    accountTracks: ['Category'], // như account.json; test cần track khác thì truyền
    postAds: TEST_POSTADS,
    agent: TEST_AGENT,
    namePrefix: '[AI]',
    publicUrl: 'http://localhost:8080',
    allowedEmails: ['owner@example.com'],
    planTtlMinutes: 5,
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
  let nextId = 900000;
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
    async postGuarded(path, params, { target, force = false, emergency = false, adLink } = {}) {
      assertWriteAllowed({ method: 'POST', path, params, force }, { config: guardConfig(cfg), target, emergency, adLink });
      const id = path.slice(1);
      if (failOn === id) {
        failOn = null;
        throw new Error('Meta API lỗi giả');
      }
      posts.push({ path, params });
      if (/^act_\d+\/\w+$/.test(id)) return { id: String(nextId++) }; // tạo mới: trả ID giả để $ref nối được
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
