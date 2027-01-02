// Cấu hình: bí mật chỉ từ Secret Manager (giả lập), kiểm tra giá trị, che token.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadSecrets, buildConfig, loadLogo, capEnv } from '../src/config.js';
import { mkdtempSync, mkdirSync, writeFileSync as writeFile, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';
import { SECRETS as SECRET_DEFS, SECRET_SETS, JOBS, jobName, checkServiceName, readDeployment, secretName, serviceName, firestoreDatabase } from '../src/deployment.js';
import { redact } from '../src/redact.js';
import { parsePostRef } from '../src/core/readers.js';
import { parsePages } from '../src/pages.js';
import { TEST_PAGES } from './helpers.js';

const ENV = { COMPANY: 'kids', PROJECT: 'mcp-test-project', DEPARTMENT: 'marketing', ACCOUNT: 'main', PUBLIC_URL: 'https://x.run.app/', ALLOWED_EMAILS: 'Owner@Example.com, b@example.com' };
const SECRETS = {
  kids_secret_marketing_facebook_token_access_main: 'EAAGIATOKEN1234567890ABCDEFGHIJ',
  kids_secret_marketing_facebook_account_id_main: 'act_111222333',
  kids_secret_marketing_facebook_key_signing_main: 's'.repeat(40),
  kids_secret_marketing_facebook_oauth_client_main: 'gsecret-123456',
  kids_secret_marketing_budget_account_id_main: '1AbCdEfGhIjKlMnOpQrStUvWxYz',
};
const fetchSecret = async (name) => {
  if (!(name in SECRETS)) throw Object.assign(new Error('not found'), { code: 5 });
  return SECRETS[name];
};

describe('Secret Manager', () => {
  test('tên secret ghép từ COMPANY / DEPARTMENT / ACCOUNT theo quy ước ETL', async () => {
    const asked = [];
    const s = await loadSecrets({ env: ENV, fetchSecret: async (n) => (asked.push(n), fetchSecret(n)) });
    assert.deepEqual(asked.sort(), Object.keys(SECRETS).sort());
    assert.ok(asked.includes('kids_secret_marketing_budget_account_id_main'), 'ID sheet ngân sách theo tên người dùng đã đặt');
    assert.equal(Object.keys(s).length, SECRET_SETS.service.length);
  });
  test('job tối ưu tự động chỉ đọc secret của job: không khoá ký, không OAuth client', async () => {
    const asked = [];
    const s = await loadSecrets({ env: ENV, role: 'job', task: 'optimize', fetchSecret: async (n) => (asked.push(n), fetchSecret(n)) });
    assert.deepEqual(asked.sort(), ['kids_secret_marketing_budget_account_id_main', 'kids_secret_marketing_facebook_account_id_main', 'kids_secret_marketing_facebook_token_access_main']);
    const env = { ...ENV, ALLOWED_EMAILS: '', PUBLIC_URL: '' };
    const c = buildConfig(s, env, { role: 'job' });
    assert.deepEqual([...JOBS.optimize.secrets].sort(), ['BUDGET_SHEET_ID', 'META_ACCESS_TOKEN', 'META_AD_ACCOUNT_ID']);
    await assert.rejects(loadSecrets({ env: ENV, role: 'job', task: 'khac', fetchSecret }), /Không có loại tài nguyên job khac/);
    assert.equal(c.role, 'job');
    assert.throws(() => buildConfig(s, env), /khoá ký/); // service vẫn bắt buộc khoá ký
    assert.throws(() => buildConfig({ ...s, META_ACCESS_TOKEN: '' }, env, { role: 'job' }), /token Meta/);
    await assert.rejects(loadSecrets({ env: ENV, role: 'khac', fetchSecret }), /Không có loại tài nguyên/);
  });
  test('tên Cloud Run Job theo quy ước 7 từ của ETL và phải khớp bộ biến như tên service', () => {
    const dep = readDeployment(ENV);
    const name = 'kids-job-marketing-facebook-main-optimize-spend-daily-sched';
    assert.equal(jobName(dep, 'optimize'), name);
    assert.ok(name.length <= 63);
    assert.doesNotThrow(() => checkServiceName(dep, { CLOUD_RUN_JOB: name }, { task: 'optimize' }));
    assert.doesNotThrow(() => checkServiceName(dep, { CLOUD_RUN_JOB: name }));
    assert.throws(() => checkServiceName(dep, { CLOUD_RUN_JOB: 'kids-job-marketing-facebook-test-optimize-spend-daily-sched' }, { task: 'optimize' }), /Job .* không khớp bộ biến/);
    assert.throws(() => checkServiceName(dep, { CLOUD_RUN_JOB: 'kids-job-mkt-facebook-main-optimize-spend-daily-sched' }, { task: 'optimize' }), /không khớp/);
    assert.throws(() => jobName(dep, 'khac'), /Không có job khac/);
  });
  test('DEPARTMENT_CODE: mã viết tắt phòng ban chỉ dùng trong tên job; secret, service, database vẫn theo DEPARTMENT', () => {
    const dep = readDeployment({ ...ENV, DEPARTMENT_CODE: 'mkt' });
    const name = 'kids-job-mkt-facebook-main-optimize-spend-daily-sched';
    assert.equal(jobName(dep, 'optimize'), name);
    assert.doesNotThrow(() => checkServiceName(dep, { CLOUD_RUN_JOB: name }, { task: 'optimize' }));
    assert.throws(() => checkServiceName(dep, { CLOUD_RUN_JOB: 'kids-job-marketing-facebook-main-optimize-spend-daily-sched' }, { task: 'optimize' }), /không khớp/);
    assert.equal(secretName(dep, 'META_ACCESS_TOKEN'), 'kids_secret_marketing_facebook_token_access_main');
    assert.equal(serviceName(dep), 'kids-service-mcp-facebook-ads-marketing-main');
    assert.equal(firestoreDatabase(dep), 'kids-firestore-mcp-facebook-ads-marketing-main');
    assert.throws(() => readDeployment({ ...ENV, DEPARTMENT_CODE: 'Mkt-1' }), /DEPARTMENT_CODE/);
  });
  test('ACCOUNT khác => đọc secret của tài khoản đó, không đụng main', async () => {
    const asked = [];
    await loadSecrets({ env: { ...ENV, ACCOUNT: 'test' }, fetchSecret: async (n) => (asked.push(n), 'x'.repeat(40)) });
    assert.ok(asked.every((n) => n.endsWith('_test') && n.startsWith('kids_secret_marketing_')), asked.join(','));
  });
  test('token đọc về được tự che trong mọi output', async () => {
    await loadSecrets({ env: ENV, fetchSecret });
    const tok = SECRETS.kids_secret_marketing_facebook_token_access_main;
    assert.ok(!redact(`x ${tok} y`).includes(tok));
    assert.ok(!redact(`x ${SECRETS.kids_secret_marketing_facebook_key_signing_main}`).includes(SECRETS.kids_secret_marketing_facebook_key_signing_main));
  });
  test('thiếu secret bắt buộc => lỗi nêu tên secret; thiếu sheet ngân sách => tắt tính năng, không lỗi', async () => {
    const without = (k) => async (n) => (n === k ? fetchSecret('khong-co') : fetchSecret(n));
    await assert.rejects(loadSecrets({ env: ENV, fetchSecret: without('kids_secret_marketing_facebook_account_id_main') }), /kids_secret_marketing_facebook_account_id_main/);
    const s = await loadSecrets({ env: ENV, fetchSecret: without('kids_secret_marketing_budget_account_id_main') });
    assert.equal(s.BUDGET_SHEET_ID, '');
  });
  test('secret không bắt buộc bị PERMISSION_DENIED (chưa tạo, SA chỉ có quyền từng secret) => tắt tính năng, không dừng', async () => {
    const denied = async (n) => (n.includes('budget') ? Promise.reject(Object.assign(new Error('denied'), { code: 7 })) : fetchSecret(n));
    const s = await loadSecrets({ env: ENV, fetchSecret: denied });
    assert.equal(s.BUDGET_SHEET_ID, '');
  });
  test('secret không bắt buộc lỗi khác (mạng, nội bộ) => vẫn báo lỗi', async () => {
    const broken = async (n) => (n.includes('budget') ? Promise.reject(Object.assign(new Error('unavailable'), { code: 14 })) : fetchSecret(n));
    await assert.rejects(loadSecrets({ env: ENV, fetchSecret: broken }), /budget_account_id/);
  });
  test('secret bắt buộc bị PERMISSION_DENIED => vẫn dừng khởi động', async () => {
    const denied = async (n) => (n.includes('facebook_token') ? Promise.reject(Object.assign(new Error('denied'), { code: 7 })) : fetchSecret(n));
    await assert.rejects(loadSecrets({ env: ENV, fetchSecret: denied }), /facebook_token_access/);
  });
});

describe('buildConfig', () => {
  const secrets = { META_ACCESS_TOKEN: 't'.repeat(20), META_AD_ACCOUNT_ID: 'act_111222333', OAUTH_SIGNING_KEY: 's'.repeat(40) };
  test('ghép đúng, bỏ act_, email viết thường, URL bỏ dấu / cuối', () => {
    const c = buildConfig(secrets, ENV);
    assert.equal(c.accountId, '111222333');
    assert.equal(c.publicUrl, 'https://x.run.app');
    assert.deepEqual(c.allowedEmails, ['owner@example.com', 'b@example.com']);
    assert.equal(c.maxDailyBudget, 2_000_000);
    assert.equal(c.planTtlMinutes, 5);
    assert.equal(c.label, 'kids · marketing · main');
    assert.match(c.policyVersion, /^\d+\.\d+\.\d+\+[0-9a-f]{12}$/);
  });
  test('giá trị sai => từ chối khởi động', () => {
    assert.throws(() => buildConfig({ ...secrets, META_ACCESS_TOKEN: '' }, ENV), /token Meta/);
    assert.throws(() => buildConfig({ ...secrets, META_AD_ACCOUNT_ID: 'abc' }, ENV), /ID tài khoản quảng cáo/);
    assert.throws(() => buildConfig({ ...secrets, OAUTH_SIGNING_KEY: 'ngan' }, ENV), /khoá ký/);
    assert.throws(() => buildConfig(secrets, { ...ENV, ALLOWED_EMAILS: '' }), /ALLOWED_EMAILS/);
    assert.throws(() => buildConfig(secrets, { ...ENV, META_MAX_DAILY_BUDGET: '2,5' }), /META_MAX_DAILY_BUDGET/);
    assert.throws(() => buildConfig(secrets, { ...ENV, META_MAX_LIFETIME_BUDGET: 'abc' }), /META_MAX_LIFETIME_BUDGET/);
    assert.throws(() => buildConfig(secrets, { ...ENV, SESSION_TTL_DAYS: '0' }), /SESSION_TTL_DAYS/);
    assert.throws(() => buildConfig(secrets, { ...ENV, SESSION_TTL_DAYS: '91' }), /SESSION_TTL_DAYS tối đa 90/);
  });
  test('trần ngân sách trọn đời và số ngày đăng nhập: mặc định và khi đặt', () => {
    const d = buildConfig(secrets, ENV);
    assert.equal(d.maxLifetimeBudget, null);
    assert.equal(d.sessionTtlDays, 30);
    const c = buildConfig(secrets, { ...ENV, META_MAX_LIFETIME_BUDGET: '15.000.000', SESSION_TTL_DAYS: '7' });
    assert.equal(c.maxLifetimeBudget, 15_000_000);
    assert.equal(c.sessionTtlDays, 7);
    assert.equal(d.maxDailyBudget, 2_000_000);
    const z = buildConfig(secrets, { ...ENV, META_MAX_DAILY_BUDGET: '0', META_MAX_LIFETIME_BUDGET: '0' });
    assert.equal(z.maxDailyBudget, null); // 0 = không giới hạn
    assert.equal(z.maxLifetimeBudget, null);
    assert.throws(() => buildConfig(secrets, { ...ENV, META_MAX_DAILY_BUDGET: '-1' }), /0 = không giới hạn/);
  });
  test('mọi biến META_MAX_* trong code: 0 = không giới hạn (null), không đặt = mặc định, số dương = giới hạn', () => {
    const src = readFileSync(new URL('../src/config.js', import.meta.url), 'utf8');
    const names = [...new Set(src.match(/META_MAX_[A-Z_]+/g))];
    assert.ok(names.length >= 2, names.join(','));
    assert.ok(!names.includes('META_MAX_BUDGET_STEP_PCT'), 'bước tăng ngân sách đã bỏ (người dùng chốt 2026-12-27)');
    for (const n of names) assert.match(src, new RegExp(`capEnv\\(env\\.${n},`), `${n} phải đọc bằng capEnv`);
    const zero = Object.fromEntries(names.map((n) => [n, '0']));
    const z = buildConfig(secrets, { ...ENV, ...zero });
    assert.equal(z.maxDailyBudget, null);
    assert.equal(z.maxLifetimeBudget, null);
    assert.equal(buildConfig(secrets, ENV).maxStepPct, undefined);
    assert.equal(capEnv('', 7, 'X'), 7);
    assert.equal(capEnv('0', 7, 'X'), null);
    assert.equal(capEnv('1.500.000', 7, 'X'), 1_500_000);
    assert.throws(() => capEnv('-5', 7, 'X'), /0 = không giới hạn/);
  });
});

describe('Nhận diện bài viết', () => {
  const ONE = parsePages({ pages: { kidsplaza: { page_id: '999888', instagram: { mode: 'page' } } } });
  test('một Page: ghép được từ số bài và link bất kỳ', () => {
    assert.equal(parsePostRef('999888_123', ONE), '999888_123');
    assert.equal(parsePostRef('123', ONE), '999888_123');
    assert.equal(parsePostRef('https://www.facebook.com/KidsPlaza.vn/posts/123456', ONE), '999888_123456');
    assert.equal(parsePostRef('https://m.facebook.com/story.php?story_fbid=42&id=999888', ONE), '999888_42');
    assert.throws(() => parsePostRef('https://www.facebook.com/KidsPlaza.vn/posts/pfbid0abc', ONE), /pfbid/);
    assert.throws(() => parsePostRef('https://evil.example/posts/1', ONE), /facebook/);
  });
  test('nhiều Page: nhận Page theo slug hoặc ID trong link, số bài trơn bị từ chối', () => {
    assert.equal(parsePostRef('https://www.facebook.com/kidsplaza.vn/posts/5', TEST_PAGES), '999888_5');
    assert.equal(parsePostRef('https://www.facebook.com/vetinh.a/posts/6', TEST_PAGES), '777666_6');
    assert.throws(() => parsePostRef('https://www.facebook.com/777666/videos/7', TEST_PAGES), /video ID/, 'link video không ghép thẳng thành ID bài');
    assert.throws(() => parsePostRef('123', TEST_PAGES), /nhiều Page/);
    assert.throws(() => parsePostRef('https://www.facebook.com/PageLa/posts/8', TEST_PAGES), /PageLa/);
  });
  test('chưa điền Page nào: không ghép được', () => {
    assert.throws(() => parsePostRef('123', parsePages({ pages: {} })), /page_id/);
  });
});

describe('Logo của business', () => {
  test('rules của kids có logo PNG; thiếu => null; sai định dạng => từ chối', () => {
    assert.ok(loadLogo('rules/kids/marketing').length > 0);
    const dir = mkdtempSync(joinPath(tmpdir(), 'logo-'));
    assert.equal(loadLogo(dir), null);
    mkdirSync(joinPath(dir, 'brand'));
    writeFile(joinPath(dir, 'brand', 'logo.png'), 'không phải png');
    assert.throws(() => loadLogo(dir), /không phải file PNG/);
  });
});
