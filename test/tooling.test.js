// Test template, redact, check, analyze và CLI khi có .halt — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCreatePlan } from '../src/core/plans.js';
import { resolveRefs } from '../src/template.js';
import { redact, registerSecret } from '../src/redact.js';
import { evaluateCheck } from '../src/check.js';
import { analyzeRows } from '../src/report.js';
import { TEST_PAGES, TEST_AD_DEFAULTS, TEST_POSTADS, CAT } from './helpers.js';
import { parsePages } from '../src/pages.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CFG = { accountId: '111222333', pages: TEST_PAGES, adDefaults: TEST_AD_DEFAULTS, apiVersion: 'v24.0', policyVersion: 'test', maxDailyBudget: 2_000_000, maxStepPct: 20, namePrefix: '[AI]', scope: { tracks: null, fields: null, create: true }, postAds: TEST_POSTADS };

describe('Template tin-nhan-chi-nhanh', () => {
  const tpl = JSON.parse(readFileSync(join(ROOT, 'rules/kids/marketing/templates/tin-nhan-chi-nhanh.json'), 'utf8'));
  const vars = JSON.parse(readFileSync(join(ROOT, 'rules/kids/marketing/templates/tin-nhan-chi-nhanh.vars.example.json'), 'utf8'));
  // Template gốc đặt tên camp tự do (không ra track) nên guard chặn lệnh tạo ad; các test khác dùng bản đổi tên camp theo quy ước Category.
  const tplCat = structuredClone(tpl);
  tplCat.ops.find((o) => o.edge === 'campaigns').params.name = CAT;

  test('template gốc: tên camp sai quy ước => guard chặn tạo ad (PAGE_TRACK)', () => {
    assert.throws(() => buildCreatePlan(CFG, 'tin-nhan-chi-nhanh', tpl, vars), (e) => e.code === 'PAGE_TRACK');
  });
  test('bài của Page không được phép cho track => guard chặn', () => {
    const t = structuredClone(tplCat);
    t.ops.find((o) => o.edge === 'adcreatives').params.object_story_id = '777666_{{post_id}}';
    assert.throws(() => buildCreatePlan(CFG, 't', t, vars), (e) => e.code === 'PAGE_TRACK' && /kidsplaza/.test(e.message));
  });

  test('vars mẫu sinh plan hàng loạt, PAUSED, tiền tố chỉ ở ad và creative, qua guard', () => {
    const plan = buildCreatePlan(CFG, 'tin-nhan-chi-nhanh', tplCat, vars);
    assert.equal(plan.ops.length, vars.length * 4);
    for (const op of plan.ops) {
      const edge = op.path.split('/').pop();
      if (edge === 'ads' || edge === 'adcreatives') assert.equal(op.params.name, '[AI] Ad');
      else assert.ok(!op.params.name.includes('[AI]'), op.params.name);
      if (!op.path.endsWith('/adcreatives')) assert.equal(op.params.status, 'PAUSED');
    }
    const adset2 = plan.ops[5];
    assert.equal(adset2.params.daily_budget, '250.000');
    assert.equal(adset2.params.campaign_id, '$ref:b2.campaign');
    assert.equal(adset2.params.targeting.geo_locations.custom_locations[0].latitude, 10.8494);
    assert.equal(adset2.params.promoted_object.page_id, '999888');
    assert.equal(plan.ops[2].params.object_story_id, '999888_123456789012345');
    assert.match(adset2.summary.note, /250\.000 ₫/);
  });
  test('ngân sách chi nhánh vượt trần => guard chặn khi lập plan', () => {
    assert.throws(() => buildCreatePlan(CFG, 't', tplCat, [{ ...vars[0], budget: 2_500_000 }]), /vượt trần/);
  });
  test('thiếu biến / biến lạ / thiếu PAGE_ID => lỗi', () => {
    assert.throws(() => buildCreatePlan(CFG, 't', tpl, [{ chi_nhanh: 'X' }]), /thiếu biến/);
    assert.throws(() => buildCreatePlan(CFG, 't', tpl, [{ ...vars[0], la: 1 }]), /biến lạ/);
    assert.throws(() => buildCreatePlan({ ...CFG, pages: parsePages({ pages: {} }) }, 't', tpl, [vars[0]]), /PAGE_ID/);
  });
  test('resolveRefs thay ID thật, ref chưa tạo thì lỗi', () => {
    assert.deepEqual(resolveRefs({ creative: { creative_id: '$ref:b1.creative' } }, { 'b1.creative': '42' }), { creative: { creative_id: '42' } });
    assert.throws(() => resolveRefs('$ref:b9.x', {}));
  });
});

describe('Che token', () => {
  test('token đã đăng ký và mẫu EAA... đều bị che', () => {
    registerSecret('SECRETTOKEN123456');
    const s = redact('a SECRETTOKEN123456 b access_token=abc123&x=1 EAABwzLixnjYBAOZBZCxxxxxxxxxxxxxxxxxx Bearer zzz.yyy');
    assert.ok(!s.includes('SECRETTOKEN123456'));
    assert.ok(!s.includes('abc123'));
    assert.ok(!s.includes('EAABwzLix'));
    assert.ok(!s.includes('zzz.yyy'));
  });
});

describe('check: đánh giá quyền', () => {
  const ok = {
    permissions: [{ permission: 'ads_management', status: 'granted' }, { permission: 'ads_read', status: 'granted' }],
    account: { user_tasks: ['ADVERTISE', 'ANALYZE'], currency: 'VND', timezone_name: 'Asia/Saigon', account_status: 1 },
    pages: [{ id: '999888', name: 'P', tasks: ['ADVERTISE', 'ANALYZE'] }],
  };
  test('cấu hình tối thiểu => không lỗi', () => assert.deepEqual(evaluateCheck(ok, CFG).errors, []));
  test('MANAGE / scope cấm / không phải VND => lỗi đỏ', () => {
    const bad = {
      permissions: [...ok.permissions, { permission: 'business_management', status: 'granted' }, { permission: 'pages_messaging', status: 'granted' }, { permission: 'pages_manage_posts', status: 'granted' }],
      account: { ...ok.account, user_tasks: ['MANAGE', 'ADVERTISE'], currency: 'USD' },
      pages: [{ id: '999888', name: 'P', tasks: ['MANAGE', 'CREATE_CONTENT', 'ADVERTISE'] }],
    };
    const r = evaluateCheck(bad, CFG);
    assert.equal(r.errors.length, 6);
  });
  test('scope bị declined không tính', () => {
    const r = evaluateCheck({ ...ok, permissions: [...ok.permissions, { permission: 'business_management', status: 'declined' }] }, CFG);
    assert.deepEqual(r.errors, []);
  });
});

describe('analyze', () => {
  const row = (id, spend, results, frequency = 1) => ({ id, name: id, spend, results, frequency, cpr: results ? spend / results : null });
  test('camp đắt và frequency ≥ 3.0', () => {
    const r = analyzeRows([row('a', 100000, 10), row('b', 100000, 10), row('c', 400000, 10), row('d', 50000, 0)], [row('s1', 1, 1, 3.0), row('s2', 1, 1, 2.99)], []);
    assert.deepEqual(r.expensive.map((e) => e.id).sort(), ['c', 'd']);
    assert.deepEqual(r.highFreq.map((e) => e.id), ['s1']);
  });
});

describe('loadTemplate đọc template trong thư mục rule của business', () => {
  test('rules/kids/marketing/templates có template; thư mục khác không có; tên lạ bị chặn', async () => {
    const { loadTemplate } = await import('../src/core/plans.js');
    const dir = join(ROOT, 'rules', 'kids', 'marketing');
    assert.ok(loadTemplate('tin-nhan-chi-nhanh', dir).ops);
    assert.throws(() => loadTemplate('tin-nhan-chi-nhanh', join(ROOT, 'rules')), /Không có template/);
    assert.throws(() => loadTemplate('../x', dir), /a-z/);
    assert.throws(() => loadTemplate('tin-nhan-chi-nhanh'), /thư mục rule/);
  });
});
