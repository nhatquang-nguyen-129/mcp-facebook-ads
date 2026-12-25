// Ngữ cảnh triển khai (COMPANY / PROJECT / DEPARTMENT / ACCOUNT) và tài khoản test: tên tài nguyên, rule riêng, nhãn [TEST],
// không lẫn ID của main sang test — KHÔNG gọi Meta hay Google.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { buildConfig, checkEnvironment, PATHS, rulesRootFor, checkRulesRoot } from '../src/config.js';
import { readDeployment, secretName, serviceName, firestoreDatabase, rulePaths, SECRETS } from '../src/deployment.js';
import { loadPages, loadAdDefaults, loadAccount, parseAccount } from '../src/pages.js';
import { getRules, listRuleTopics } from '../src/core/readers.js';
import { envBanner, instructions } from '../src/mcp/server.js';
import { createApp } from '../src/app.js';
import { createMemoryStore } from '../src/store/memory.js';
import { sessionCookie, SESSION_COOKIE } from '../src/web/pages.js';
import { testConfig, fakeClient, fakeGoogle } from './helpers.js';

const DEP = { COMPANY: 'kids', PROJECT: 'mcp-test-project', DEPARTMENT: 'marketing', ACCOUNT: 'main' };
const ENV = { ...DEP, PUBLIC_URL: 'https://x.run.app', ALLOWED_EMAILS: 'a@example.com' };
const SECRET_VALUES = { META_ACCESS_TOKEN: 't'.repeat(20), META_AD_ACCOUNT_ID: '111222333', OAUTH_SIGNING_KEY: 's'.repeat(40) };
// Tài khoản thật ở rules/, tài khoản thử ở rules-test/ (bản copy riêng, xoá được khi xong).
const RULES_TEST = join(PATHS.root, 'rules-test');
const accountDir = (a) => join(a === 'test' ? RULES_TEST : PATHS.rules, 'kids', 'marketing', 'accounts', a);
const TEST_ENV = { RULES_ROOT: 'rules-test', ACCOUNT: 'test' };

describe('Ngữ cảnh triển khai', () => {
  test('đủ bốn biến, tên tài nguyên ghép đúng quy ước', () => {
    const d = readDeployment(DEP);
    assert.equal(secretName(d, 'BUDGET_SHEET_ID'), 'kids_secret_marketing_budget_account_id_main');
    assert.equal(secretName(d, 'META_ACCESS_TOKEN'), 'kids_secret_marketing_facebook_token_access_main');
    assert.equal(serviceName(d), 'kids-service-mcp-facebook-ads-marketing-main');
    assert.equal(firestoreDatabase(d), 'kids-firestore-mcp-facebook-ads-marketing-main');
    assert.equal(rulePaths(PATHS.rules, d).accountDir, accountDir('main'));
    for (const k of Object.keys(SECRETS)) assert.match(secretName(d, k), /^kids_secret_marketing_[a-z_]+_main$/);
    // Đúng 7 phần như các repo ETL: {COMPANY}_secret_{DEPARTMENT}_{nền tảng}_{trường 1}_{trường 2}_{ACCOUNT}
    for (const k of Object.keys(SECRETS)) assert.equal(secretName(d, k).split('_').length, 7, secretName(d, k));
    assert.equal(secretName(d, 'META_ACCESS_TOKEN'), 'kids_secret_marketing_facebook_token_access_main');
    assert.equal(secretName(d, 'GOOGLE_OAUTH_CLIENT_SECRET'), 'kids_secret_marketing_google_oauth_client_main');
  });
  test('thiếu hoặc sai biến => từ chối khởi động', () => {
    for (const k of Object.keys(DEP)) assert.throws(() => readDeployment({ ...DEP, [k]: '' }), new RegExp(k));
    assert.throws(() => readDeployment({ ...DEP, COMPANY: 'Kids' }), /COMPANY/);
    assert.throws(() => readDeployment({ ...DEP, ACCOUNT: '../main' }), /ACCOUNT/);
    assert.throws(() => readDeployment({ ...DEP, DEPARTMENT: 'mar_keting' }), /DEPARTMENT/);
    assert.throws(() => readDeployment({ ...DEP, DEPARTMENT: 'a'.repeat(30) }), /dài quá/);
  });
  test('trên Cloud Run: tên service phải khớp bộ biến', () => {
    assert.equal(checkEnvironment({ ...DEP, K_SERVICE: 'kids-service-mcp-facebook-ads-marketing-main' }).account, 'main');
    assert.throws(() => checkEnvironment({ ...DEP, K_SERVICE: 'kids-service-mcp-facebook-ads-marketing-test' }), /không khớp/);
    assert.throws(() => checkEnvironment({ ...DEP, ACCOUNT: 'test', K_SERVICE: 'kids-service-mcp-facebook-ads-marketing-main' }), /không khớp/);
    assert.throws(() => buildConfig(SECRET_VALUES, { ...ENV, K_SERVICE: 'meta-ads-agent' }), /Từ chối khởi động/);
  });
  test('ACCOUNT chưa có thư mục rule => từ chối khởi động', () => {
    assert.throws(() => buildConfig(SECRET_VALUES, { ...ENV, ACCOUNT: 'khongco' }), /account\.json/);
  });
});

describe('Tài khoản main và test', () => {
  test('main: prod, đọc rule của KidsPlaza thật', () => {
    const c = buildConfig(SECRET_VALUES, ENV);
    assert.equal(c.environment, 'prod');
    assert.ok(c.pages.list.some((p) => p.alias === 'kidsplaza'));
    assert.ok(c.adDefaults.trackingSpecs);
  });
  test('test: môi trường test, rule riêng, tracking_specs null', () => {
    const c = buildConfig(SECRET_VALUES, { ...ENV, ...TEST_ENV });
    assert.equal(c.environment, 'test');
    assert.equal(c.label, 'kids · marketing · test');
    assert.ok(!c.pages.list.some((p) => p.alias === 'kidsplaza'));
    assert.equal(c.adDefaults.trackingSpecs, null);
  });
  test('account.json sai => từ chối', () => {
    assert.throws(() => parseAccount({ environment: 'staging', label: 'x' }), /environment/);
    assert.throws(() => parseAccount({ environment: 'prod', label: '' }), /label/);
    assert.equal(loadAccount(accountDir('test')).environment, 'test');
  });
});

describe('Không lẫn tài sản của main sang test', () => {
  const prod = loadPages(accountDir('main'));
  const testPages = loadPages(accountDir('test'));
  test('Page ID, slug, Instagram của test không trùng main', () => {
    const ids = (ps) => ps.list.map((p) => p.id).filter(Boolean);
    const slugs = (ps) => ps.list.map((p) => p.slug.toLowerCase()).filter(Boolean);
    const igs = (ps) => ps.list.map((p) => p.instagram.id || p.instagram.username).filter(Boolean);
    for (const id of ids(testPages)) assert.ok(!ids(prod).includes(id), `Page ID ${id} của main nằm trong rule test`);
    for (const s of slugs(testPages)) assert.ok(!slugs(prod).includes(s), `slug ${s} của main nằm trong rule test`);
    for (const ig of igs(testPages)) assert.ok(!igs(prod).includes(ig), `Instagram ${ig} của main nằm trong rule test`);
  });
  test('không file nào trong rules-test (kể cả .md) chứa ID Page, Instagram, Pixel hay app của main', () => {
    const prodIds = [
      ...prod.list.flatMap((p) => [p.id, p.instagram.id]),
      ...loadAdDefaults(accountDir('main')).trackingSpecs.flatMap((sp) => [...(sp.fb_pixel ?? []), ...(sp.application ?? [])]),
    ].filter(Boolean);
    assert.ok(prodIds.length > 0);
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
    for (const file of walk(RULES_TEST)) {
      const text = readFileSync(file, 'utf8');
      for (const id of prodIds) assert.ok(!text.includes(id), `ID ${id} của main nằm trong ${file}`);
    }
  });
  test('tracking của test không dùng Pixel / app của main', () => {
    const ts = JSON.stringify(loadAdDefaults(accountDir('test')).trackingSpecs ?? []);
    for (const spec of loadAdDefaults(accountDir('main')).trackingSpecs) {
      for (const v of [...(spec.fb_pixel ?? []), ...(spec.application ?? [])]) assert.ok(!ts.includes(v), `ID ${v} của main nằm trong rule test`);
    }
  });
});

describe('Nhãn ngữ cảnh', () => {
  test('test có nhãn [TEST], prod không có', () => {
    assert.match(envBanner({ environment: 'test', accountLabel: 'BM dự phòng' }), /\[TEST\].*BM dự phòng/);
    assert.equal(envBanner({ environment: 'prod' }), '');
  });
  test('hướng dẫn gửi Claude nêu ngữ cảnh cố định, người dùng không cần nói trong chat', () => {
    const t = instructions(testConfig());
    assert.match(t, /kids · marketing · main/);
    assert.match(t, /không đổi được qua chat/);
  });
  test('get_rules trả file riêng của tài khoản đang chạy, file .md dùng chung', () => {
    const rules = (a) => rulePaths(a === 'test' ? RULES_TEST : PATHS.rules, readDeployment({ ...DEP, ACCOUNT: a }));
    assert.match(getRules(rules('test'), 'pages.json'), /MÔI TRƯỜNG TEST/);
    assert.doesNotMatch(getRules(rules('main'), 'pages.json'), /MÔI TRƯỜNG TEST/);
    assert.equal(loadAdDefaults(accountDir('test')).trackingSpecs, null);
    assert.equal(getRules(rules('test'), 'campaign'), getRules(rules('main'), 'campaign'), 'bản copy ban đầu giống rule thật');
    assert.ok(listRuleTopics(rules('main')).includes('account.json'));
  });
});

describe('Trang duyệt', () => {
  async function approvePage(over) {
    const cfg = testConfig({ publicUrl: 'http://localhost', ...over });
    const server = createApp({ cfg, store: createMemoryStore(), client: fakeClient(cfg), google: fakeGoogle() }).listen(0);
    await new Promise((r) => server.once('listening', r));
    try {
      const cookie = `${SESSION_COOKIE}=${encodeURIComponent(sessionCookie(cfg, 'owner@example.com'))}`;
      return await (await fetch(`http://localhost:${server.address().port}/approve`, { headers: { Cookie: cookie } })).text();
    } finally {
      server.close();
    }
  }
  test('test: dải cảnh báo [TEST], tiêu đề có [TEST], ghi tài khoản', async () => {
    const html = await approvePage({ environment: 'test', label: 'kids · marketing · test', accountLabel: 'BM dự phòng' });
    assert.match(html, /<title>\[TEST\]/);
    assert.match(html, /class="envbar"><b>\[TEST\]<\/b>/);
    assert.match(html, /Tài khoản quảng cáo: <b>kids · marketing · test<\/b> · BM dự phòng/);
  });
  test('prod: không có nhãn [TEST], vẫn ghi tài khoản', async () => {
    const html = await approvePage({});
    assert.doesNotMatch(html, /\[TEST\]/);
    assert.match(html, /Tài khoản quảng cáo: <b>kids · marketing · main<\/b>/);
  });
});

describe('Tài khoản test không bật được gì', () => {
  test('account.json: test allow_activate = false, main = true; thiếu cờ => false', () => {
    assert.equal(loadAccount(accountDir('test')).allowActivate, false);
    assert.equal(loadAccount(accountDir('main')).allowActivate, true);
    assert.equal(parseAccount({ environment: 'prod', label: 'x' }).allowActivate, false);
    assert.throws(() => parseAccount({ environment: 'prod', label: 'x', allow_activate: 'yes' }), /allow_activate/);
  });
  test('plan bật campaign ở tài khoản test bị từ chối ngay lúc lập plan', async () => {
    const { buildSetStatusPlan } = await import('../src/core/plans.js');
    const cfg = testConfig({ environment: 'test', allowActivate: false });
    await assert.rejects(buildSetStatusPlan(fakeClient(cfg), cfg, 'ACTIVE', ['777']), (e) => e.code === 'ACTIVATE_DISABLED');
    await assert.doesNotReject(buildSetStatusPlan(fakeClient(cfg), cfg, 'PAUSED', ['777']));
  });
  test('buildConfig: ACCOUNT=test => allowActivate false', () => {
    assert.equal(buildConfig(SECRET_VALUES, { ...ENV, ...TEST_ENV }).allowActivate, false);
  });
});

describe('Thư mục rule riêng cho test (RULES_ROOT)', () => {
  test('mặc định rules; chỉ nhận rules hoặc rules-<tên>', () => {
    assert.equal(rulesRootFor({}), 'rules');
    assert.equal(rulesRootFor({ RULES_ROOT: 'rules-test' }), 'rules-test');
    for (const bad of ['../rules', 'rules/../x', 'Rules-test', 'abc']) assert.throws(() => rulesRootFor({ RULES_ROOT: bad }), /RULES_ROOT/);
  });
  test('rules/ chỉ chứa tài khoản prod, rules-test/ chỉ chứa tài khoản test', () => {
    assert.doesNotThrow(() => checkRulesRoot('rules', 'prod'));
    assert.doesNotThrow(() => checkRulesRoot('rules-test', 'test'));
    assert.throws(() => checkRulesRoot('rules', 'test'), /Từ chối khởi động/);
    assert.throws(() => checkRulesRoot('rules-test', 'prod'), /Từ chối khởi động/);
  });
  test('ACCOUNT=test mà quên RULES_ROOT => không tìm thấy rule, từ chối khởi động', () => {
    assert.throws(() => buildConfig(SECRET_VALUES, { ...ENV, ACCOUNT: 'test' }), /account\.json/);
  });
  test('rules/ không còn tài khoản test; rules-test/ không có tài khoản main', () => {
    assert.throws(() => loadAccount(join(PATHS.rules, 'kids', 'marketing', 'accounts', 'test')), /account\.json/);
    assert.throws(() => buildConfig(SECRET_VALUES, { ...ENV, RULES_ROOT: 'rules-test' }), /account\.json/);
  });
});
