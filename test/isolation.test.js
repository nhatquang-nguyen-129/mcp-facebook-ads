// Mỗi service chỉ dùng rule của đúng COMPANY / DEPARTMENT / ACCOUNT trong biến môi trường; không mượn rule business khác.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { rulePaths, readDeployment } from '../src/deployment.js';
import { buildConfig, policyVersion, assertRuleDirs, PATHS } from '../src/config.js';
import { createMemoryStore } from '../src/store/memory.js';
import { buildSetBudgetPlan, savePlan, approvePlan } from '../src/core/plans.js';
import { applyPlan } from '../src/core/apply.js';
import { GuardError } from '../src/guard/index.js';
import { testConfig, fakeClient } from './helpers.js';
import { loadAdDefaults, mergeAdDefaults } from '../src/pages.js';

const secrets = { META_ACCESS_TOKEN: 't'.repeat(20), META_AD_ACCOUNT_ID: 'act_111222333', OAUTH_SIGNING_KEY: 's'.repeat(40) };
const env = (over) => ({ COMPANY: 'kids', PROJECT: 'mcp-test-project', DEPARTMENT: 'marketing', ACCOUNT: 'main', PUBLIC_URL: 'https://x.run.app', ALLOWED_EMAILS: 'a@example.com', ...over });

describe('Chọn rule theo biến môi trường', () => {
  test('thư mục rule ghép đúng từ COMPANY / DEPARTMENT / ACCOUNT', () => {
    const r = rulePaths('/r', { company: 'acme', department: 'sales', account: 'main' });
    assert.equal(r.dir, join('/r', 'acme', 'sales'));
    assert.equal(r.accountDir, join('/r', 'acme', 'sales', 'accounts', 'main'));
  });
  test('biến môi trường không đi ra ngoài thư mục của mình được (../, /, chữ hoa)', () => {
    for (const bad of ['../kids', 'kids/marketing', 'Kids', 'kids-x', '']) {
      assert.throws(() => readDeployment(env({ COMPANY: bad })), /COMPANY/, bad);
      assert.throws(() => readDeployment(env({ DEPARTMENT: bad })), /DEPARTMENT/, bad);
    }
  });
  test('công ty hoặc phòng ban chưa có rule => từ chối khởi động, không lấy rule KidsPlaza', () => {
    assert.throws(() => buildConfig(secrets, env({ COMPANY: 'acme' })), /rules\/acme\/marketing.*không dùng rule của business khác/);
    assert.throws(() => buildConfig(secrets, env({ DEPARTMENT: 'sales' })), /rules\/kids\/sales/);
    assert.throws(() => buildConfig(secrets, env({ ACCOUNT: 'khac' })), /accounts\/khac/);
  });
  test('đủ thư mục thì cfg chỉ trỏ vào rule của chính nó', () => {
    const c = buildConfig(secrets, env());
    assert.equal(c.rules.dir, join(PATHS.rules, 'kids', 'marketing'));
    assert.equal(c.label, 'kids · marketing · main');
  });
  test('assertRuleDirs kiểm tra cả thư mục tài khoản', () => {
    const root = mkdtempSync(join(tmpdir(), 'rules-'));
    mkdirSync(join(root, 'acme', 'sales'), { recursive: true });
    const dep = { company: 'acme', department: 'sales', account: 'main' };
    assert.throws(() => assertRuleDirs(rulePaths(root, dep), dep), /accounts\/main/);
    mkdirSync(join(root, 'acme', 'sales', 'accounts', 'main'), { recursive: true });
    assertRuleDirs(rulePaths(root, dep), dep);
  });
});

describe('Phiên bản rule gắn với business', () => {
  test('cùng nội dung rule ở hai business => phiên bản khác nhau', () => {
    const root = mkdtempSync(join(tmpdir(), 'rules-'));
    for (const c of ['aaa', 'bbb']) {
      mkdirSync(join(root, c, 'marketing'), { recursive: true });
      writeFileSync(join(root, c, 'marketing', 'campaign.md'), 'giống nhau');
    }
    const a = policyVersion(join(root, 'aaa', 'marketing'), root);
    const b = policyVersion(join(root, 'bbb', 'marketing'), root);
    assert.notEqual(a, b);
    assert.equal(a, policyVersion(join(root, 'aaa', 'marketing'), root));
  });
});

describe('Rule chung của công ty (rules/{COMPANY}/ad-defaults.json)', () => {
  const ID = { universal_beneficiary: '111', universal_payer: '111' };
  const ident = (id) => ({ adset: { regional_regulation_identities: { required: false, default: id, label: 'X' } } });
  const acct = { creative: { url_tags: 'a=1' } };
  const tree = () => {
    const root = mkdtempSync(join(tmpdir(), 'rules-'));
    for (const [c, d] of [['aaa', 'marketing'], ['aaa', 'sales'], ['bbb', 'marketing']]) {
      mkdirSync(join(root, c, d, 'accounts', 'main'), { recursive: true });
      writeFileSync(join(root, c, d, 'accounts', 'main', 'ad-defaults.json'), JSON.stringify(acct));
    }
    writeFileSync(join(root, 'aaa', 'ad-defaults.json'), JSON.stringify(ident(ID)));
    return root;
  };
  const load = (root, c, d) => { const r = rulePaths(root, { company: c, department: d, account: 'main' }); return loadAdDefaults(r.accountDir, r.companyDir); };
  test('mọi phòng ban của công ty đều nhận danh tính chung, công ty khác thì không', () => {
    const root = tree();
    assert.deepEqual({ ...load(root, 'aaa', 'marketing').regulationIdentities }, ID);
    assert.deepEqual({ ...load(root, 'aaa', 'sales').regulationIdentities }, ID);
    assert.equal(load(root, 'aaa', 'sales').urlTags, 'a=1');
    assert.equal(load(root, 'bbb', 'marketing').regulationIdentities, null);
  });
  test('tài khoản khai báo cùng khoá thì ghi đè của công ty; khoá khác giữ nguyên', () => {
    const m = mergeAdDefaults({ ...ident(ID), creative: { url_tags: 'co=1' } }, { ...ident({ universal_beneficiary: '222' }), ad: { tracking_specs: null } });
    assert.deepEqual(m.adset.regional_regulation_identities.default, { universal_beneficiary: '222' });
    assert.equal(m.creative.url_tags, 'co=1');
    assert.equal(m.ad.tracking_specs, null);
  });
  test('đổi file chung của công ty thì đổi phiên bản rule', () => {
    const root = tree();
    const v = (c) => policyVersion(join(root, c, 'marketing'), root, join(root, c));
    const a = v('aaa');
    writeFileSync(join(root, 'aaa', 'ad-defaults.json'), JSON.stringify(ident({ universal_beneficiary: '333' })));
    assert.notEqual(v('aaa'), a);
  });
  test('service KidsPlaza thật nhận danh tính từ rules/kids', () => {
    const c = buildConfig(secrets, env());
    assert.equal(c.rules.companyDir, join(PATHS.rules, 'kids'));
    assert.equal(c.adDefaults.regulationIdentities.universal_beneficiary, '252044718520819');
  });
});

describe('Plan chỉ chạy ở đúng service đã lập', () => {
  test('plan lập ở ngữ cảnh khác => PLAN_CONTEXT, không gửi gì', async () => {
    const cfg = testConfig();
    const store = createMemoryStore();
    const client = fakeClient(cfg);
    const rec = await savePlan(store, cfg, await buildSetBudgetPlan(client, cfg, '555', '1.100.000'), { requestedBy: 'owner@example.com' });
    await approvePlan(store, rec.plan_id, { by: 'owner@example.com', sha256: rec.sha256 });
    const other = { ...cfg, label: 'acme · marketing · main' };
    await assert.rejects(applyPlan(store, client, other, rec.plan_id), (e) => e instanceof GuardError && e.code === 'PLAN_CONTEXT');
    assert.equal(client.posts.length, 0);
  });
});

describe('Code không tự chọn thư mục rule', () => {
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.js')) files.push(p);
    }
  };
  const src = new URL('../src', import.meta.url).pathname;
  walk(src);
  test('chỉ config.js đọc gốc rules/, và chỉ qua rulePaths với bộ biến môi trường', () => {
    for (const f of files) {
      const s = readFileSync(f, 'utf8');
      if (/PATHS\.rules/.test(s)) assert.equal(relative(src, f), 'config.js', f);
      assert.ok(!/['"`]rules\/(?!\{)/.test(s.replace(/^\s*(\/\/|\*).*$/gm, '')), `${f} ghi thẳng đường dẫn rules/...`);
    }
  });
  test('src không gắn cứng tên công ty hay phòng ban', () => {
    for (const f of files) {
      const s = readFileSync(f, 'utf8').replace(/^\s*(\/\/|\*|\/\*\*).*$/gm, '');
      assert.ok(!/['"`](kids|kidsplaza|marketing)['"`]/i.test(s), f);
    }
  });
});
