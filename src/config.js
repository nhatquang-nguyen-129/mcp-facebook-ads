// Cấu hình của MCP server.
// - Ngữ cảnh triển khai (COMPANY, PROJECT, DEPARTMENT, ACCOUNT) đọc từ biến môi trường, giống các repo ETL (src/deployment.js).
// - Bí mật (token Meta, ID tài khoản quảng cáo, ID sheet ngân sách, khoá ký, OAuth client secret) CHỈ đọc từ Google Secret Manager,
//   tên secret ghép từ ngữ cảnh.
// - Rule riêng của business (Page, giá trị mặc định của ad, môi trường prod / test) đọc từ rules/{COMPANY}/{DEPARTMENT}/.
// - Giá trị không bí mật khác (trần ngân sách, phiên bản API, URL công khai…) đọc từ biến môi trường do deploy đặt.
// Không có file .env. Không bao giờ in/ghi giá trị bí mật: chúng được đăng ký với bộ che (redact).

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerSecret } from './redact.js';
import { AGENT_SCOPE } from './guard/scope.js';
import { loadPages, configuredPages, pagesByTrackForGuard, pageInstagramForGuard, pageInstagramRequiredForGuard, loadAdDefaults, loadAccount } from './pages.js';
import { loadPostAds } from './postads-config.js';
import { loadBudgetSheet } from './budget.js';
import { readDeployment, checkServiceName, rulePaths, secretName, SECRETS, deploymentLabel } from './deployment.js';

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const PATHS = {
  root: ROOT,
  templates: join(ROOT, 'templates'),
  rules: join(ROOT, 'rules'),
};

export const DEFAULT_API_VERSION = 'v24.0';
export const TIMEZONE = 'Asia/Saigon';
export const CURRENCY = 'VND';

/**
 * Đọc bí mật từ Secret Manager theo tên ghép từ ngữ cảnh (deployment.js SECRETS). Luôn lấy version latest, giống các repo ETL.
 * Secret không bắt buộc (BUDGET_SHEET_ID) mà chưa có thì trả '' và tính năng tương ứng tắt.
 * fetchSecret(name) có thể được thay trong test.
 */
export async function loadSecrets({ env = process.env, fetchSecret } = {}) {
  const dep = readDeployment(env);
  if (!fetchSecret) {
    const { SecretManagerServiceClient } = await import('@google-cloud/secret-manager');
    const client = new SecretManagerServiceClient();
    fetchSecret = async (name) => {
      const [res] = await client.accessSecretVersion({ name: `projects/${dep.project}/secrets/${name}/versions/latest` });
      return res.payload?.data ? Buffer.from(res.payload.data).toString('utf8').trim() : '';
    };
  }
  const out = {};
  for (const [key, { required }] of Object.entries(SECRETS)) {
    const name = secretName(dep, key);
    try {
      out[key] = (await fetchSecret(name)) || '';
    } catch (e) {
      // Secret chưa tạo: Secret Manager trả NOT_FOUND (5) nếu được xem cả project, còn service account chỉ có quyền trên từng secret
      // thì nhận PERMISSION_DENIED (7) (Google không cho biết secret có tồn tại hay không). Với secret không bắt buộc, cả hai đều
      // nghĩa là "chưa cấu hình": tắt tính năng tương ứng và ghi cảnh báo, không dừng khởi động.
      const missingOrHidden = [5, 7, 'NOT_FOUND', 'PERMISSION_DENIED'].includes(e.code);
      if (!required && missingOrHidden) {
        console.warn(`Secret không bắt buộc "${name}" chưa có hoặc service account chưa được cấp quyền đọc (${e.code}): tắt tính năng tương ứng.`);
        out[key] = '';
        continue;
      }
      // Không lặp lại nội dung lỗi có thể chứa dữ liệu; chỉ nêu secret nào thiếu.
      throw new Error(`Không đọc được secret "${name}" trong Secret Manager: ${e.code ?? e.message}`);
    }
    if (out[key].length >= 8) registerSecret(out[key]);
  }
  return out;
}

/**
 * Kiểm tra ngữ cảnh trước khi đọc secret: đủ bốn biến, tên service Cloud Run khớp bộ biến. Trả ngữ cảnh.
 * Tách tài khoản (main / test) bằng chính bộ biến: secret, Firestore database và thư mục rule đều mang tên ACCOUNT,
 * nên service của tài khoản này không đọc nhầm tài nguyên của tài khoản khác.
 */
export function checkEnvironment(env = process.env) {
  const dep = readDeployment(env);
  checkServiceName(dep, env);
  return dep;
}

/**
 * Thư mục gốc của rule (biến RULES_ROOT): `rules` cho tài khoản thật (mặc định), `rules-test` cho tài khoản thử.
 * Hai thư mục là hai bản riêng (kể cả file .md, policy.json): sửa rule để thử không đụng rule thật, và xoá được cả rules-test khi xong.
 */
export function rulesRootFor(env = process.env) {
  const root = env.RULES_ROOT || 'rules';
  if (!/^rules(-[a-z0-9]+)?$/.test(root)) throw new Error(`RULES_ROOT="${root}" không hợp lệ (rules hoặc rules-<tên>, ví dụ rules-test). Từ chối khởi động.`);
  return root;
}

/** rules/ chỉ chứa tài khoản prod; rules-<tên>/ chỉ chứa tài khoản test. Lệch nhau => từ chối khởi động. */
export function checkRulesRoot(rulesRoot, environment) {
  const isTestRoot = rulesRoot !== 'rules';
  if (isTestRoot !== (environment === 'test')) {
    throw new Error(`Tài khoản môi trường ${environment} không được nằm trong ${rulesRoot}/ (prod ở rules/, test ở rules-test/). Từ chối khởi động.`);
  }
}

/** Phiên bản bộ rule = version trong package.json + băm nội dung thư mục rule. Plan lập theo bộ rule khác thì không chạy. */
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const LOGO_MAX_BYTES = 200 * 1024;

/** Logo của business cho trang duyệt: {rules}/brand/logo.png (PNG vuông, ≤ 200 KB). Không có => null, trang dùng biểu tượng mặc định. */
export function loadLogo(rulesDir) {
  const file = join(rulesDir, 'brand', 'logo.png');
  if (!existsSync(file)) return null;
  const buf = readFileSync(file);
  if (buf.length > LOGO_MAX_BYTES) throw new Error(`brand/logo.png lớn hơn ${LOGO_MAX_BYTES / 1024} KB.`);
  if (!buf.subarray(0, 8).equals(PNG_MAGIC)) throw new Error('brand/logo.png không phải file PNG.');
  return buf;
}

export function policyVersion(rulesDir) {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const h = createHash('sha256');
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else h.update(relative(rulesDir, p)).update('\0').update(readFileSync(p)).update('\0');
    }
  };
  walk(rulesDir);
  return `${pkg.version}+${h.digest('hex').slice(0, 12)}`;
}

function intEnv(v, def, name) {
  if (v === undefined || v === '') return def;
  const s = String(v).replace(/\./g, '');
  if (!/^\d+$/.test(s) || Number(s) <= 0) throw new Error(`${name} phải là số nguyên dương.`);
  return Number(s);
}

/**
 * Ghép cấu hình từ bí mật + biến môi trường + rule của tài khoản.
 * `pages`, `adDefaults`, `account` truyền vào được (test); mặc định đọc trong rules/{COMPANY}/{DEPARTMENT}/accounts/{ACCOUNT}.
 */
export function buildConfig(secrets, env = process.env, { pages, adDefaults, account } = {}) {
  const deployment = checkEnvironment(env);
  const rulesRoot = rulesRootFor(env);
  const rules = rulePaths(join(ROOT, rulesRoot), deployment);
  const acct = account ?? loadAccount(rules.accountDir);
  checkRulesRoot(rulesRoot, acct.environment);
  const token = (secrets.META_ACCESS_TOKEN || '').trim();
  if (!token) throw new Error('Secret token Meta trống (con người tự thêm trên Secret Manager).');

  const accountRaw = (secrets.META_AD_ACCOUNT_ID || '').trim().replace(/^act_/, '');
  if (!/^\d+$/.test(accountRaw)) throw new Error('Secret ID tài khoản quảng cáo trống hoặc không hợp lệ (chỉ chữ số).');

  const signingKey = (secrets.OAUTH_SIGNING_KEY || '').trim();
  if (signingKey.length < 32) throw new Error('Secret khoá ký phiên phải dài ít nhất 32 ký tự.');

  const apiVersion = env.META_API_VERSION || DEFAULT_API_VERSION;
  if (!/^v\d+\.\d+$/.test(apiVersion)) throw new Error('META_API_VERSION phải có dạng v24.0');

  const publicUrl = (env.PUBLIC_URL || '').replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]+/.test(publicUrl)) throw new Error('PUBLIC_URL phải là URL gốc của service (https://…).');

  const allowedEmails = String(env.ALLOWED_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!allowedEmails.length) throw new Error('ALLOWED_EMAILS trống: không ai đăng nhập được.');


  return Object.freeze({
    token, // KHÔNG log
    accountId: accountRaw,
    actId: `act_${accountRaw}`,
    deployment,
    label: deploymentLabel(deployment),
    environment: acct.environment, // prod | test, theo account.json
    accountLabel: acct.label,
    allowActivate: acct.allowActivate,
    allowCreate: acct.allowCreate === true, // account.json allow_create; thiếu => giữ giai đoạn 1 (không tạo mới)
    accountTracks: acct.tracks ?? null, // account.json tracks; thiếu => track mặc định của guard
    rules,
    logo: loadLogo(rules.dir), // brand/logo.png của business, hiện trên trang duyệt; thiếu => biểu tượng mặc định
    budgetSheet: loadBudgetSheet(rules.dir), // budget-sheet.json của business; thiếu => không đọc file ngân sách
    postAds: loadPostAds(rules.dir), // post-ads.json của business; thiếu => null, chưa lập plan chạy bài được
    pages: pages ?? loadPages(rules.accountDir),
    adDefaults: adDefaults ?? loadAdDefaults(rules.accountDir),
    budgetSheetId: (secrets.BUDGET_SHEET_ID || '').trim(), // không phải bí mật lớn nhưng vẫn để ở Secret Manager theo quy ước; KHÔNG log
    apiVersion,
    maxDailyBudget: intEnv(env.META_MAX_DAILY_BUDGET, 2_000_000, 'META_MAX_DAILY_BUDGET'),
    maxStepPct: intEnv(env.META_MAX_BUDGET_STEP_PCT, 20, 'META_MAX_BUDGET_STEP_PCT'),
    maxLifetimeBudget: intEnv(env.META_MAX_LIFETIME_BUDGET, 30_000_000, 'META_MAX_LIFETIME_BUDGET'), // trần tuyệt đối ngân sách trọn đời của ad set live (C27)
    namePrefix: env.META_NAME_PREFIX || '[AI]',
    publicUrl,
    allowedEmails,
    planTtlMinutes: intEnv(env.PLAN_TTL_MINUTES, 5, 'PLAN_TTL_MINUTES'), // link duyệt chỉ dùng được trong số phút này kể từ lúc lập plan
    maxAppliesPerDay: intEnv(env.MAX_APPLIES_PER_DAY, 20, 'MAX_APPLIES_PER_DAY'),
    policyVersion: policyVersion(rules.dir),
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
    pageInstagramRequired: pageInstagramRequiredForGuard(cfg.pages),
    urlTags: cfg.adDefaults?.urlTags ?? null,
    urlTagsRequired: cfg.adDefaults?.urlTagsRequired === true,
    trackingSpecs: cfg.adDefaults?.trackingSpecs ?? null,
    trackingRequired: cfg.adDefaults?.trackingRequired === true,
    allowActivate: cfg.allowActivate === true, // account.json allow_activate; thiếu => không cho bật
    minSpendCap: cfg.budgetSheet?.minSpendCap ?? null, // budget-sheet.json min_spend_cap (C22)
    maxLifetimeBudget: cfg.maxLifetimeBudget ?? 30_000_000,
    liveOptimizationGoal: cfg.postAds?.live?.optimizationGoal ?? null, // post-ads.json live: chỉ ad set live được dùng lifetime_budget (C27)
    scope: scopeFor(cfg),
  };
}

/**
 * Cấu hình thật không đặt scope => AGENT_SCOPE (chỉ test truyền khác).
 * account.json allow_create: true mở thêm việc TẠO MỚI và đổi Campaign spending limit của campaign (C19, C21: đi cùng việc tạo camp);
 * track và các field khác giữ nguyên như AGENT_SCOPE.
 */
function scopeFor(cfg) {
  let base = cfg.scope ?? AGENT_SCOPE;
  // account.json tracks thay danh sách track (ví dụ test: Category + HeroSKU); field được sửa giữ nguyên.
  if (Array.isArray(cfg.accountTracks) && base.tracks !== null) base = Object.freeze({ ...base, tracks: cfg.accountTracks });
  if (cfg.allowCreate !== true || base.create) return base;
  const fields = base.fields === null ? null : Object.freeze({ ...base.fields, campaign: Object.freeze([...new Set([...(base.fields.campaign ?? []), 'spend_cap'])]) });
  return Object.freeze({ ...base, create: true, fields });
}
