// Cấu hình của MCP server.
// - Ngữ cảnh triển khai (COMPANY, PROJECT, DEPARTMENT, ACCOUNT) đọc từ biến môi trường, giống các repo ETL (src/deployment.js).
// - Bí mật (token Meta, ID tài khoản quảng cáo, ID sheet ngân sách, khoá ký, OAuth client secret) CHỈ đọc từ Google Secret Manager,
//   tên secret ghép từ ngữ cảnh.
// - Rule riêng của business (Page, giá trị mặc định của ad, môi trường prod / test) đọc từ rules/{COMPANY}/{DEPARTMENT}/.
// - Giá trị không bí mật khác (trần ngân sách, phiên bản API, URL công khai…) đọc từ biến môi trường do deploy đặt.
// Không có file .env. Không bao giờ in/ghi giá trị bí mật: chúng được đăng ký với bộ che (redact).

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerSecret } from './redact.js';
import { AGENT_SCOPE } from './guard/scope.js';
import { loadPages, configuredPages, pagesByTrackForGuard, pageInstagramForGuard, pageInstagramRequiredForGuard, loadAdDefaults, loadAccount } from './pages.js';
import { loadPostAds } from './postads-config.js';
import { loadAgent } from './agent-config.js';
import { loadBudgetSheet } from './budget.js';
import { readDeployment, checkServiceName, rulePaths, secretName, SECRETS, SECRET_SETS, JOBS, deploymentLabel } from './deployment.js';

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const PATHS = {
  root: ROOT,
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
export async function loadSecrets({ env = process.env, fetchSecret, role = 'service', task = null } = {}) {
  const dep = readDeployment(env);
  const keys = role === 'job' ? JOBS[task]?.secrets : SECRET_SETS[role];
  if (!keys) throw new Error(`Không có loại tài nguyên ${role}${task ? ` ${task}` : ''}.`);
  if (!fetchSecret) {
    const { SecretManagerServiceClient } = await import('@google-cloud/secret-manager');
    const client = new SecretManagerServiceClient();
    fetchSecret = async (name) => {
      const [res] = await client.accessSecretVersion({ name: `projects/${dep.project}/secrets/${name}/versions/latest` });
      return res.payload?.data ? Buffer.from(res.payload.data).toString('utf8').trim() : '';
    };
  }
  const out = {};
  for (const key of keys) {
    const { required } = SECRETS[key];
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
 * Tách tài khoản (general / test…) bằng chính bộ biến: secret, Firestore database và thư mục rule đều mang tên ACCOUNT,
 * nên service của tài khoản này không đọc nhầm tài nguyên của tài khoản khác.
 */
export function checkEnvironment(env = process.env, { task = null } = {}) {
  const dep = readDeployment(env);
  checkServiceName(dep, env, { task });
  return dep;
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

/**
 * Phiên bản bộ rule: version code + băm toàn bộ file trong thư mục rule của service. Đường dẫn băm tính từ gốc rules/
 * (gồm cả {COMPANY}/{DEPARTMENT}), nên hai business có nội dung rule giống hệt nhau vẫn ra phiên bản khác nhau.
 */
export function policyVersion(rulesDir, rulesRoot = PATHS.rules, companyDir = null) {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const h = createHash('sha256');
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else h.update(relative(rulesRoot, p).split(sep).join('/')).update('\0').update(readFileSync(p)).update('\0');
    }
  };
  // File chung của công ty (chỉ file nằm thẳng trong rules/{COMPANY}, không đọc thư mục phòng ban khác).
  if (companyDir && existsSync(companyDir)) {
    for (const name of readdirSync(companyDir).sort()) {
      const p = join(companyDir, name);
      if (statSync(p).isFile()) h.update(relative(rulesRoot, p).split(sep).join('/')).update('\0').update(readFileSync(p)).update('\0');
    }
  }
  walk(rulesDir);
  return `${pkg.version}+${h.digest('hex').slice(0, 12)}`;
}

/**
 * Rule chỉ lấy từ đúng rules/{COMPANY}/{DEPARTMENT} (và accounts/{ACCOUNT}) theo biến môi trường của service.
 * Không có thư mục thì từ chối khởi động: không có rule mặc định, không mượn rule của business hay phòng ban khác.
 */
export function assertRuleDirs(rules, dep) {
  const label = deploymentLabel(dep);
  if (!existsSync(rules.dir) || !statSync(rules.dir).isDirectory()) {
    throw new Error(`Không có thư mục rule rules/${dep.company}/${dep.department} cho ${label}. Từ chối khởi động (không dùng rule của business khác).`);
  }
  if (!existsSync(rules.accountDir) || !statSync(rules.accountDir).isDirectory()) {
    throw new Error(`Không có thư mục rule rules/${dep.company}/${dep.department}/accounts/${dep.account} cho ${label}. Từ chối khởi động.`);
  }
}

/**
 * Quy ước chung cho mọi biến META_MAX_* (trần tiền, bước tăng %): không đặt => def; 0 => null (không giới hạn);
 * số nguyên dương => giới hạn (tiền VNĐ chấp nhận dấu chấm ngàn). Thêm biến META_MAX_* mới thì đọc bằng hàm này.
 */
export function capEnv(v, def, name) {
  if (v === undefined || v === '') return def;
  const s = String(v).replace(/\./g, '');
  if (!/^\d+$/.test(s)) throw new Error(`${name} phải là số nguyên không âm (0 = không giới hạn).`);
  return Number(s) === 0 ? null : Number(s);
}

const MAX_SESSION_DAYS = 90;
function sessionDays(v) {
  const d = intEnv(v, 30, 'SESSION_TTL_DAYS');
  if (d > MAX_SESSION_DAYS) throw new Error(`SESSION_TTL_DAYS tối đa ${MAX_SESSION_DAYS}.`);
  return d;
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
export function buildConfig(secrets, env = process.env, { pages, adDefaults, account, role = 'service' } = {}) {
  const job = role === 'job'; // job tối ưu tự động: không đăng nhập, không link duyệt: không cần khoá ký, OAuth client, ALLOWED_EMAILS, PUBLIC_URL
  const deployment = checkEnvironment(env);
  const rules = rulePaths(PATHS.rules, deployment);
  assertRuleDirs(rules, deployment);
  const acct = account ?? loadAccount(rules.accountDir);
  const token = (secrets.META_ACCESS_TOKEN || '').trim();
  if (!token) throw new Error('Secret token Meta trống (con người tự thêm trên Secret Manager).');

  const accountRaw = (secrets.META_AD_ACCOUNT_ID || '').trim().replace(/^act_/, '');
  if (!/^\d+$/.test(accountRaw)) throw new Error('Secret ID tài khoản quảng cáo trống hoặc không hợp lệ (chỉ chữ số).');

  const signingKey = (secrets.OAUTH_SIGNING_KEY || '').trim();
  if (!job && signingKey.length < 32) throw new Error('Secret khoá ký phiên phải dài ít nhất 32 ký tự.');

  const apiVersion = env.META_API_VERSION || DEFAULT_API_VERSION;
  if (!/^v\d+\.\d+$/.test(apiVersion)) throw new Error('META_API_VERSION phải có dạng v24.0');

  const publicUrl = (env.PUBLIC_URL || '').replace(/\/+$/, '');
  if (!job && !/^https?:\/\/[^/]+/.test(publicUrl)) throw new Error('PUBLIC_URL phải là URL gốc của service (https://…).');

  const allowedEmails = String(env.ALLOWED_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!job && !allowedEmails.length) throw new Error('ALLOWED_EMAILS trống: không ai đăng nhập được.');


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
    createStatus: acct.createStatus === 'ACTIVE' && acct.allowActivate === true ? 'ACTIVE' : 'PAUSED', // account.json create_status
    accountTracks: acct.tracks ?? null, // account.json tracks; thiếu => track mặc định của guard
    rules,
    logo: loadLogo(rules.dir), // brand/logo.png của business, hiện trên trang duyệt; thiếu => biểu tượng mặc định
    budgetSheet: loadBudgetSheet(rules.dir), // budget-sheet.json của business; thiếu => không đọc file ngân sách
    postAds: loadPostAds(rules.dir), // post-ads.json của business; thiếu => null, chưa lập plan chạy bài được
    agent: loadAgent(rules.dir), // agent.json của business: hướng dẫn, mô tả tool thêm, mã rule trong thông báo; thiếu => rỗng
    pages: pages ?? loadPages(rules.accountDir),
    adDefaults: adDefaults ?? loadAdDefaults(rules.accountDir, rules.companyDir), // ad-defaults.json của công ty gộp với của tài khoản
    budgetSheetId: (secrets.BUDGET_SHEET_ID || '').trim(), // không phải bí mật lớn nhưng vẫn để ở Secret Manager theo quy ước; KHÔNG log
    apiVersion,
    maxDailyBudget: capEnv(env.META_MAX_DAILY_BUDGET, 2_000_000, 'META_MAX_DAILY_BUDGET'), // trần ngân sách ngày; 0 => không giới hạn (null)
    maxLifetimeBudget: capEnv(env.META_MAX_LIFETIME_BUDGET, null, 'META_MAX_LIFETIME_BUDGET'), // trần ngân sách trọn đời (Livestream); không đặt hoặc 0 => không giới hạn (null)
    namePrefix: env.META_NAME_PREFIX || '[AI]',
    publicUrl,
    allowedEmails,
    planTtlMinutes: intEnv(env.PLAN_TTL_MINUTES, 5, 'PLAN_TTL_MINUTES'), // link duyệt chỉ dùng được trong số phút này kể từ lúc lập plan
    maxAppliesPerDay: intEnv(env.MAX_APPLIES_PER_DAY, 20, 'MAX_APPLIES_PER_DAY'),
    sessionTtlDays: sessionDays(env.SESSION_TTL_DAYS), // số ngày đăng nhập trang duyệt còn hiệu lực
    policyVersion: policyVersion(rules.dir, PATHS.rules, rules.companyDir),
    googleClientId: env.GOOGLE_OAUTH_CLIENT_ID || '',
    googleClientSecret: (secrets.GOOGLE_OAUTH_CLIENT_SECRET || '').trim(), // KHÔNG log
    signingKey, // KHÔNG log
    role,
  });
}

/** Phần cấu hình dùng cho guard (không chứa bí mật). */
export function guardConfig(cfg) {
  return {
    accountId: cfg.accountId,
    maxDailyBudget: cfg.maxDailyBudget,
    maxLifetimeBudget: cfg.maxLifetimeBudget ?? null,
    namePrefix: cfg.namePrefix,
    pageIds: configuredPages(cfg.pages).map((p) => p.id),
    pagesByTrack: pagesByTrackForGuard(cfg.pages),
    pageInstagram: pageInstagramForGuard(cfg.pages),
    pageInstagramRequired: pageInstagramRequiredForGuard(cfg.pages),
    urlTags: cfg.adDefaults?.urlTags ?? null,
    urlTagsRequired: cfg.adDefaults?.urlTagsRequired === true,
    trackingSpecs: cfg.adDefaults?.trackingSpecs ?? null,
    regulationIdentities: cfg.adDefaults?.regulationIdentities ?? null,
    regulationIdentitiesRequired: cfg.adDefaults?.regulationIdentitiesRequired === true,
    regulatedCategories: cfg.adDefaults?.regulatedCategories ?? null,
    regulatedCategoriesRequired: cfg.adDefaults?.regulatedCategoriesRequired === true,
    trackingRequired: cfg.adDefaults?.trackingRequired === true,
    allowActivate: cfg.allowActivate === true, // account.json allow_activate; thiếu => không cho bật
    createActive: cfg.createStatus === 'ACTIVE' && cfg.allowActivate === true, // account.json create_status ACTIVE: cho tạo campaign / ad set / ad ở ACTIVE
    minSpendCap: cfg.budgetSheet?.minSpendCap ?? null, // budget-sheet.json min_spend_cap (C22)
    liveOptimizationGoal: cfg.postAds?.live?.optimizationGoal ?? null, // post-ads.json live: chỉ ad set live được dùng lifetime_budget (C27)
    scope: scopeFor(cfg),
  };
}

/** Cấu trúc tên campaign của business (post-ads.json campaign_name) cho guard và các bước đọc track / pillar; không có => null. */
export function campaignNameShape(cfg) {
  const cn = cfg.postAds?.campaignName;
  return cn ? Object.freeze({ segments: cn.segments, track: cn.track, pillar: cn.pillar, legacySuffix: cn.legacySuffix ?? null }) : null;
}

/**
 * Cấu hình thật không đặt scope => AGENT_SCOPE (chỉ test truyền khác).
 * account.json allow_create: true mở thêm việc TẠO MỚI và đổi Campaign spending limit của campaign (C19, C21: đi cùng việc tạo camp);
 * track và các field khác giữ nguyên như AGENT_SCOPE.
 */
function scopeFor(cfg) {
  let base = cfg.scope ?? AGENT_SCOPE;
  // Cấu trúc tên campaign lấy từ rule của business; scope truyền sẵn (test) mà có name thì giữ.
  if (!base.name) base = Object.freeze({ ...base, name: campaignNameShape(cfg) });
  // account.json tracks là danh sách track agent được làm; không khai báo => không track nào. Field được sửa giữ nguyên.
  if (Array.isArray(cfg.accountTracks) && base.tracks !== null) base = Object.freeze({ ...base, tracks: cfg.accountTracks });
  if (cfg.allowCreate !== true || base.create) return base;
  const fields = base.fields === null ? null : Object.freeze({ ...base.fields, campaign: Object.freeze([...new Set([...(base.fields.campaign ?? []), 'spend_cap'])]) });
  return Object.freeze({ ...base, create: true, fields });
}
