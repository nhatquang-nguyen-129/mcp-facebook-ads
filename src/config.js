// Cấu hình của MCP server.
// - Bí mật (token Meta, ID tài khoản quảng cáo, khoá ký, OAuth client secret) CHỈ đọc từ Google Secret Manager.
// - Danh sách Page (không bí mật) đọc từ rules/<business>/pages.json.
// - Giá trị không bí mật (trần ngân sách, phiên bản API, URL công khai…) đọc từ biến môi trường do deploy đặt.
// Không có file .env. Không bao giờ in/ghi giá trị bí mật: chúng được đăng ký với bộ che (redact).

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerSecret } from './redact.js';
import { AGENT_SCOPE } from './guard/scope.js';
import { loadPages, configuredPages, pagesByTrackForGuard, pageInstagramForGuard, loadAdDefaults } from './pages.js';

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const PATHS = {
  root: ROOT,
  templates: join(ROOT, 'templates'),
  rules: join(ROOT, 'rules'),
};

export const DEFAULT_API_VERSION = 'v24.0';
export const TIMEZONE = 'Asia/Saigon';
export const CURRENCY = 'VND';

/** Tên secret trong Secret Manager (đổi được qua biến môi trường SECRET_<KEY>, ví dụ SECRET_META_ACCESS_TOKEN). */
export const SECRET_NAMES = Object.freeze({
  META_ACCESS_TOKEN: 'meta-access-token',
  META_AD_ACCOUNT_ID: 'meta-ad-account-id',
  OAUTH_SIGNING_KEY: 'oauth-signing-key',
  GOOGLE_OAUTH_CLIENT_SECRET: 'google-oauth-client-secret',
});

/**
 * Đọc bí mật từ Secret Manager. `version` mặc định lấy từ SECRET_VERSION_<KEY> (nên ghim số cố định khi deploy).
 * fetchSecret(name, version) có thể được thay trong test.
 */
export async function loadSecrets({ env = process.env, fetchSecret } = {}) {
  const project = env.GCP_PROJECT || env.GOOGLE_CLOUD_PROJECT;
  if (!fetchSecret) {
    if (!project) throw new Error('Thiếu GCP_PROJECT: không biết đọc Secret Manager của project nào.');
    const { SecretManagerServiceClient } = await import('@google-cloud/secret-manager');
    const client = new SecretManagerServiceClient();
    fetchSecret = async (name, version) => {
      const [res] = await client.accessSecretVersion({ name: `projects/${project}/secrets/${name}/versions/${version}` });
      return res.payload?.data ? Buffer.from(res.payload.data).toString('utf8').trim() : '';
    };
  }
  const out = {};
  for (const [key, defName] of Object.entries(SECRET_NAMES)) {
    const name = env[`SECRET_${key}`] || defName;
    const version = env[`SECRET_VERSION_${key}`] || 'latest';
    try {
      out[key] = (await fetchSecret(name, version)) || '';
    } catch (e) {
      // Không lặp lại nội dung lỗi có thể chứa dữ liệu; chỉ nêu secret nào thiếu.
      throw new Error(`Không đọc được secret "${name}" (version ${version}) trong Secret Manager: ${e.code ?? e.message}`);
    }
    if (out[key].length >= 8) registerSecret(out[key]);
  }
  return out;
}

function intEnv(v, def, name) {
  if (v === undefined || v === '') return def;
  const s = String(v).replace(/\./g, '');
  if (!/^\d+$/.test(s) || Number(s) <= 0) throw new Error(`${name} phải là số nguyên dương.`);
  return Number(s);
}

/**
 * Ghép cấu hình từ bí mật + biến môi trường + pages.json của business.
 * `pages`, `adDefaults` truyền vào được (test); mặc định đọc rules/<business>/pages.json và ad-defaults.json.
 */
export function buildConfig(secrets, env = process.env, { pages, adDefaults } = {}) {
  const token = (secrets.META_ACCESS_TOKEN || '').trim();
  if (!token) throw new Error('Secret meta-access-token trống (con người tự thêm trên Secret Manager).');

  const accountRaw = (secrets.META_AD_ACCOUNT_ID || '').trim().replace(/^act_/, '');
  if (!/^\d+$/.test(accountRaw)) throw new Error('Secret meta-ad-account-id trống hoặc không hợp lệ (chỉ chữ số).');

  const signingKey = (secrets.OAUTH_SIGNING_KEY || '').trim();
  if (signingKey.length < 32) throw new Error('Secret oauth-signing-key phải dài ít nhất 32 ký tự.');

  const apiVersion = env.META_API_VERSION || DEFAULT_API_VERSION;
  if (!/^v\d+\.\d+$/.test(apiVersion)) throw new Error('META_API_VERSION phải có dạng v24.0');

  const publicUrl = (env.PUBLIC_URL || '').replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]+/.test(publicUrl)) throw new Error('PUBLIC_URL phải là URL gốc của service (https://…).');

  const allowedEmails = String(env.ALLOWED_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!allowedEmails.length) throw new Error('ALLOWED_EMAILS trống: không ai đăng nhập được.');

  const business = env.BUSINESS || 'kidsplaza';

  return Object.freeze({
    token, // KHÔNG log
    accountId: accountRaw,
    actId: `act_${accountRaw}`,
    pages: pages ?? loadPages(PATHS.rules, business),
    adDefaults: adDefaults ?? loadAdDefaults(PATHS.rules, business),
    apiVersion,
    maxDailyBudget: intEnv(env.META_MAX_DAILY_BUDGET, 2_000_000, 'META_MAX_DAILY_BUDGET'),
    maxStepPct: intEnv(env.META_MAX_BUDGET_STEP_PCT, 20, 'META_MAX_BUDGET_STEP_PCT'),
    namePrefix: env.META_NAME_PREFIX || '[AI]',
    business,
    publicUrl,
    allowedEmails,
    planTtlHours: intEnv(env.PLAN_TTL_HOURS, 4, 'PLAN_TTL_HOURS'),
    maxAppliesPerDay: intEnv(env.MAX_APPLIES_PER_DAY, 20, 'MAX_APPLIES_PER_DAY'),
    policyVersion: env.GIT_SHA || 'dev',
    googleClientId: env.GOOGLE_OAUTH_CLIENT_ID || '',
    googleClientSecret: (secrets.GOOGLE_OAUTH_CLIENT_SECRET || '').trim(), // KHÔNG log
    signingKey, // KHÔNG log
  });
}

/** Phần cấu hình dùng cho guard (không chứa bí mật). */
export function guardConfig(cfg) {
  return {
    accountId: cfg.accountId,
    maxDailyBudget: cfg.maxDailyBudget,
    maxStepPct: cfg.maxStepPct,
    namePrefix: cfg.namePrefix,
    pageIds: configuredPages(cfg.pages).map((p) => p.id),
    pagesByTrack: pagesByTrackForGuard(cfg.pages),
    pageInstagram: pageInstagramForGuard(cfg.pages),
    urlTags: cfg.adDefaults?.urlTags,
    trackingSpecs: cfg.adDefaults?.trackingSpecs ?? null,
    scope: cfg.scope ?? AGENT_SCOPE, // cấu hình thật không đặt scope => luôn là AGENT_SCOPE; chỉ test truyền khác
  };
}
