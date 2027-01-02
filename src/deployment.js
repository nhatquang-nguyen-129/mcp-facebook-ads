// Ngữ cảnh triển khai: mỗi service Cloud Run phục vụ đúng một bộ COMPANY / DEPARTMENT / ACCOUNT, giống các repo ETL.
// Mọi tên tài nguyên (secret, Firestore database, service, thư mục rule) ghép từ bộ biến này; code không gắn cứng business nào.
// Claude (qua connector) không đổi được ngữ cảnh: không tool nào nhận company / account làm tham số.

import { join } from 'node:path';

const PART_RE = /^[a-z][a-z0-9]*$/; // dùng được cả trong tên secret (_), Firestore và Cloud Run (-)
const PROJECT_RE = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const PRODUCT = 'mcp-facebook-ads';
const PLATFORM = 'facebook'; // từ thứ 2 trong tên job theo quy ước ETL
const MAX_SERVICE_LEN = 49; // giới hạn tên service Cloud Run
const MAX_DATABASE_LEN = 63; // giới hạn tên Firestore database
const MAX_JOB_LEN = 63; // giới hạn tên Cloud Run Job
const GENERIC_ACCOUNTS = Object.freeze(['main', 'default', 'prod', 'production', 'primary']);

/** Đọc và kiểm tra COMPANY, PROJECT, DEPARTMENT, ACCOUNT (bắt buộc cả bốn). */
export function readDeployment(env = process.env) {
  const problems = [];
  const get = (key, re, hint) => {
    const v = env[key] || '';
    if (!re.test(v)) problems.push(`${key}="${v}" (${hint})`);
    return v;
  };
  const dep = {
    company: get('COMPANY', PART_RE, 'chữ thường và số, bắt đầu bằng chữ, ví dụ kids'),
    project: get('PROJECT', PROJECT_RE, 'ID project GCP'),
    department: get('DEPARTMENT', PART_RE, 'chữ thường và số, viết tắt, ví dụ mkt'),
    account: get('ACCOUNT', PART_RE, 'chữ thường và số, theo mục đích của tài khoản, ví dụ general, cpas hoặc test'),
  };
  // Tên tài khoản theo mục đích chính (người dùng chốt 2027-01-02): tên chung chung dễ nhầm khi có thêm tài khoản (ví dụ cpas) thì từ chối.
  if (GENERIC_ACCOUNTS.includes(dep.account)) problems.push(`ACCOUNT="${dep.account}" (tên chung chung, đặt theo mục đích của tài khoản, ví dụ general, cpas)`);
  if (problems.length) throw new Error(`Thiếu hoặc sai biến môi trường: ${problems.join('; ')}. Từ chối khởi động.`);
  const service = serviceName(dep);
  if (service.length > MAX_SERVICE_LEN) throw new Error(`Tên service ${service} dài quá ${MAX_SERVICE_LEN} ký tự: rút ngắn DEPARTMENT hoặc ACCOUNT.`);
  for (const t of Object.keys(JOBS)) {
    const job = jobName(dep, t);
    if (job.length > MAX_JOB_LEN) throw new Error(`Tên job ${job} dài quá ${MAX_JOB_LEN} ký tự: rút ngắn DEPARTMENT hoặc ACCOUNT.`);
  }
  return Object.freeze(dep);
}

/** "kids · mkt · general": nhãn hiển thị trong kết quả tool, bảng plan, trang duyệt. */
export function deploymentLabel(dep) {
  return `${dep.company} · ${dep.department} · ${dep.account}`;
}

/**
 * Tên secret theo quy ước của các repo ETL: {COMPANY}_secret_{DEPARTMENT}_{nền tảng}_{trường}_{ACCOUNT}.
 * `required: false` = không có secret thì tính năng tương ứng tắt (ví dụ chưa có sheet ngân sách).
 */
export const SECRETS = Object.freeze({
  META_ACCESS_TOKEN: { field: 'facebook_token_access', required: true },
  META_AD_ACCOUNT_ID: { field: 'facebook_account_id', required: true },
  OAUTH_SIGNING_KEY: { field: 'facebook_key_signing', required: true },
  GOOGLE_OAUTH_CLIENT_SECRET: { field: 'facebook_oauth_client', required: true },
  BUDGET_SHEET_ID: { field: 'budget_account_id', required: false },
});

/**
 * Secret mỗi loại tài nguyên đọc. Service (connector, trang duyệt) cần khoá ký và OAuth client; job tối ưu chi tiêu tự động
 * (Cloud Run Job) chỉ đọc Meta, sheet ngân sách và đổi ngân sách ngày ad set, nên service account của job chỉ được cấp đúng các secret này.
 */
export const SECRET_SETS = Object.freeze({
  service: Object.freeze(['META_ACCESS_TOKEN', 'META_AD_ACCOUNT_ID', 'OAUTH_SIGNING_KEY', 'GOOGLE_OAUTH_CLIENT_SECRET', 'BUDGET_SHEET_ID']),
});

/**
 * Các Cloud Run Job (cùng image với service, Cloud Scheduler gọi). Tên theo quy ước 7 từ của các job ETL (người dùng chốt 2026-12-29):
 * {COMPANY}-job-{DEPARTMENT}-{nền tảng}-{ACCOUNT}-{action}-{target}-{frequency}-{trigger}, ví dụ kids-job-mkt-facebook-general-optimize-spend-daily-sched.
 * DEPARTMENT là mã viết tắt (mkt), dùng chung cho mọi tên tài nguyên (người dùng chốt 2027-01-02).
 * Mỗi việc một job: giờ chạy, công tắc Pause, log và quyền tách riêng. secrets: chỉ các secret job đó đọc (service account của job chỉ được cấp đúng chúng).
 */
export const JOBS = Object.freeze({
  optimize: Object.freeze({
    action: 'optimize', // tối ưu tự động (adset.md S26 e)
    target: 'spend', // theo tốc độ chi tiêu; sau này tối ưu ROAS camp performance thì thêm job optimize-roas
    frequency: 'daily',
    trigger: 'sched',
    secrets: Object.freeze(['META_ACCESS_TOKEN', 'META_AD_ACCOUNT_ID', 'BUDGET_SHEET_ID']),
  }),
});

export function secretName(dep, key) {
  const s = SECRETS[key];
  if (!s) throw new Error(`Không có secret ${key}.`);
  return `${dep.company}_secret_${dep.department}_${s.field}_${dep.account}`;
}

/** Tên service Cloud Run (chỉ chữ thường, số, gạch ngang). */
export function serviceName(dep) {
  return `${dep.company}-service-${PRODUCT}-${dep.department}-${dep.account}`;
}

/** Tên Cloud Run Job của một việc trong JOBS (xem quy ước ở trên). */
export function jobName(dep, task) {
  const j = JOBS[task];
  if (!j) throw new Error(`Không có job ${task}. Có: ${Object.keys(JOBS).join(', ')}.`);
  return `${dep.company}-job-${dep.department}-${PLATFORM}-${dep.account}-${j.action}-${j.target}-${j.frequency}-${j.trigger}`;
}

/** Tên Firestore database riêng của tài khoản: plan, audit, kill switch không lẫn giữa các tài khoản. */
export function firestoreDatabase(dep) {
  const name = `${dep.company}-firestore-${PRODUCT}-${dep.department}-${dep.account}`;
  if (name.length > MAX_DATABASE_LEN) throw new Error(`Tên Firestore database ${name} dài quá ${MAX_DATABASE_LEN} ký tự.`);
  return name;
}

/**
 * Thư mục rule: rules/{COMPANY} chung cho mọi phòng ban, tài khoản của công ty (chỉ các file nằm thẳng trong đó, ví dụ ad-defaults.json
 * với Ad transparency đi theo Business Manager), rules/{COMPANY}/{DEPARTMENT} của phòng ban, rules/{COMPANY}/{DEPARTMENT}/accounts/{ACCOUNT} riêng từng tài khoản.
 */
export function rulePaths(rulesRoot, dep) {
  const companyDir = join(rulesRoot, dep.company);
  const dir = join(companyDir, dep.department);
  return Object.freeze({ companyDir, dir, accountDir: join(dir, 'accounts', dep.account) });
}

/**
 * Trên Cloud Run (có K_SERVICE): tên service phải đúng tên ghép từ bộ biến, để bộ biến của tài khoản này
 * không bị gắn nhầm vào service của tài khoản khác.
 */
export function checkServiceName(dep, env = process.env, { task = null } = {}) {
  if (env.K_SERVICE && env.K_SERVICE !== serviceName(dep)) {
    throw new Error(`Service "${env.K_SERVICE}" không khớp bộ biến (cần "${serviceName(dep)}"). Từ chối khởi động.`);
  }
  // Cloud Run Job đặt CLOUD_RUN_JOB thay cho K_SERVICE: tên job phải khớp bộ biến và đúng việc mà điểm vào chạy.
  if (env.CLOUD_RUN_JOB) {
    const want = task ? [jobName(dep, task)] : Object.keys(JOBS).map((t) => jobName(dep, t));
    if (!want.includes(env.CLOUD_RUN_JOB)) throw new Error(`Job "${env.CLOUD_RUN_JOB}" không khớp bộ biến (cần "${want.join('" hoặc "')}"). Từ chối khởi động.`);
  }
}
