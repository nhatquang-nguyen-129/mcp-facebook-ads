import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { registerSecret } from './redact.js';
import { AGENT_SCOPE } from './guard/scope.js';

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const PATHS = {
  root: ROOT,
  plans: join(ROOT, 'plans'),
  logs: join(ROOT, 'logs'),
  templates: join(ROOT, 'templates'),
  actionsLog: join(ROOT, 'logs', 'actions.jsonl'),
};

export const DEFAULT_API_VERSION = 'v24.0';
export const TIMEZONE = 'Asia/Saigon';
export const CURRENCY = 'VND';

let cached;

/**
 * Nạp cấu hình từ .env. KHÔNG bao giờ in/ghi giá trị token:
 * token chỉ được giữ trong bộ nhớ và đăng ký với bộ che (redact).
 */
export function loadConfig({ requireToken = true } = {}) {
  if (cached) return cached;
  const env = {};
  dotenv.config({ path: join(ROOT, '.env'), processEnv: env, quiet: true });
  // Chỉ đọc từ file .env, KHÔNG đọc biến môi trường của process:
  // tránh việc nới trần kiểu `META_MAX_DAILY_BUDGET=... node cli.js apply`.
  const get = (k) => (env[k] ?? '').trim();

  const token = get('META_ACCESS_TOKEN');
  if (token) registerSecret(token);
  if (requireToken && !token) throw new Error('META_ACCESS_TOKEN chưa được đặt trong .env (con người tự dán, không nhờ agent).');

  const accountRaw = get('META_AD_ACCOUNT_ID').replace(/^act_/, '');
  if (!/^\d+$/.test(accountRaw)) throw new Error('META_AD_ACCOUNT_ID chưa đặt hoặc không hợp lệ (chỉ chữ số, có thể có act_).');

  const pageId = get('META_PAGE_ID');
  if (pageId && !/^\d+$/.test(pageId)) throw new Error('META_PAGE_ID không hợp lệ (chỉ chữ số).');

  const apiVersion = get('META_API_VERSION') || DEFAULT_API_VERSION;
  if (!/^v\d+\.\d+$/.test(apiVersion)) throw new Error('META_API_VERSION phải có dạng v24.0');

  const maxDailyBudget = intEnv(get('META_MAX_DAILY_BUDGET'), 2_000_000, 'META_MAX_DAILY_BUDGET');
  const maxStepPct = intEnv(get('META_MAX_BUDGET_STEP_PCT'), 20, 'META_MAX_BUDGET_STEP_PCT');
  const namePrefix = get('META_NAME_PREFIX') || '[AI]';

  cached = Object.freeze({
    token, // KHÔNG log
    accountId: accountRaw,
    actId: `act_${accountRaw}`,
    pageId,
    apiVersion,
    maxDailyBudget,
    maxStepPct,
    namePrefix,
  });
  return cached;
}

function intEnv(v, def, name) {
  if (v === '') return def;
  const s = v.replace(/\./g, '');
  if (!/^\d+$/.test(s) || Number(s) <= 0) throw new Error(`${name} phải là số nguyên dương.`);
  return Number(s);
}

/** Phần cấu hình dùng cho guard (không chứa token). */
export function guardConfig(cfg) {
  return {
    accountId: cfg.accountId,
    maxDailyBudget: cfg.maxDailyBudget,
    maxStepPct: cfg.maxStepPct,
    namePrefix: cfg.namePrefix,
    scope: cfg.scope ?? AGENT_SCOPE, // loadConfig không đặt scope => luôn là AGENT_SCOPE; chỉ test truyền khác
  };
}
