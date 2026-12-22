// Unit test cho src/guard/ — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertWriteAllowed,
  parseVnd,
  toApiAmount,
  formatVnd,
  checkHalt,
  writePlan,
  verifyPlan,
  GuardError,
  HaltError,
} from '../src/guard/index.js';

const CFG = { accountId: '111222333', maxDailyBudget: 2_000_000, maxStepPct: 20, namePrefix: '[AI]', scope: { tracks: null, fields: null, create: true } };
const NOW = Date.parse('2026-12-15T03:00:00Z');
const ctx = (target) => ({ config: CFG, target, now: NOW });
const adset = (over = {}) => ({ id: '555', type: 'adset', name: '[AI] Q1', account_id: '111222333', daily_budget: '1000000', ...over });
const update = (params, target = adset(), force = false) =>
  assertWriteAllowed({ method: 'POST', path: `/${target.id}`, params, force }, ctx(target));
const create = (edge, params) => assertWriteAllowed({ method: 'POST', path: `/act_111222333/${edge}`, params }, ctx());
const rejects = (fn, code) =>
  assert.throws(fn, (e) => e instanceof GuardError && (!code || e.code === code), `mong đợi GuardError ${code ?? ''}`);

describe('VND: tiền tệ không thập phân, không nhân 100', () => {
  test('toApiAmount giữ nguyên số VNĐ', () => {
    assert.equal(toApiAmount(500000), '500000');
    assert.equal(toApiAmount('2.000.000'), '2000000');
    assert.notEqual(toApiAmount(500000), '50000000');
  });
  test('parseVnd nhận số nguyên, dấu chấm ngàn', () => {
    assert.equal(parseVnd(300000), 300000);
    assert.equal(parseVnd('300000'), 300000);
    assert.equal(parseVnd('1.250.000'), 1250000);
  });
  test('parseVnd từ chối số lẻ / định dạng mơ hồ / âm', () => {
    for (const v of [1000.5, '1000.5', '1.5', '1,5', '500k', '-1000', 0, '', null, '1.00.000']) {
      rejects(() => parseVnd(v), 'INVALID_AMOUNT');
    }
  });
  test('formatVnd có dấu chấm ngàn', () => {
    assert.equal(formatVnd(2000000), '2.000.000 ₫');
    assert.equal(formatVnd('950'), '950 ₫');
  });
  test('guard so trần bằng VNĐ thô: 500.000 ₫ hợp lệ, không bị hiểu thành 50.000.000', () => {
    assert.doesNotThrow(() =>
      create('adsets', { name: '[AI] a', status: 'PAUSED', daily_budget: '500000', campaign_id: '$ref:b1.campaign' })
    );
    // nếu code nhân 100 thì 20.000 ₫ thành 2.000.000 và vẫn qua — kiểm tra chiều ngược: 2.000.000 đúng trần thì qua
    assert.doesNotThrow(() => create('adsets', { name: '[AI] a', status: 'PAUSED', daily_budget: 2_000_000 }));
  });
});

describe('Trần ngân sách META_MAX_DAILY_BUDGET', () => {
  test('tạo mới vượt trần bị chặn', () => {
    rejects(() => create('adsets', { name: '[AI] a', status: 'PAUSED', daily_budget: 2_000_001 }), 'BUDGET_CAP');
    rejects(() => create('campaigns', { name: '[AI] c', status: 'PAUSED', daily_budget: '5.000.000' }), 'BUDGET_CAP');
  });
  test('cập nhật vượt trần bị chặn kể cả --force', () => {
    const t = adset({ daily_budget: '1900000' });
    rejects(() => update({ daily_budget: 2_100_000 }, t, true), 'BUDGET_CAP');
  });
  test('lifetime_budget quy đổi theo số ngày, thiếu end_time thì chặn', () => {
    rejects(() => create('adsets', { name: '[AI] a', status: 'PAUSED', lifetime_budget: 1_000_000 }), 'LIFETIME_NO_END');
    const end = new Date(NOW + 3 * 86_400_000).toISOString();
    assert.doesNotThrow(() => create('adsets', { name: '[AI] a', status: 'PAUSED', lifetime_budget: 6_000_000, end_time: end }));
    rejects(() => create('adsets', { name: '[AI] a', status: 'PAUSED', lifetime_budget: 6_000_001, end_time: end }), 'BUDGET_CAP');
  });
  test('bid_amount vượt trần bị chặn', () => {
    rejects(() => update({ bid_amount: 3_000_000 }), 'BUDGET_CAP');
  });
});

describe('Bước thay đổi META_MAX_BUDGET_STEP_PCT (20%)', () => {
  test('≤ 20% được phép', () => {
    assert.doesNotThrow(() => update({ daily_budget: 1_200_000 }));
    assert.doesNotThrow(() => update({ daily_budget: 800_000 }));
  });
  test('tăng > 20% bị chặn', () => {
    rejects(() => update({ daily_budget: 1_200_001 }), 'BUDGET_STEP');
  });
  test('giảm bao nhiêu cũng được phép', () => {
    assert.doesNotThrow(() => update({ daily_budget: 500_000 }));
    assert.doesNotThrow(() => update({ daily_budget: 100_000 }));
  });
  test('--force cho phép vượt bước nhưng không vượt trần', () => {
    assert.doesNotThrow(() => update({ daily_budget: 1_900_000 }, adset(), true));
  });
  test('không đọc được ngân sách hiện tại => cần --force', () => {
    rejects(() => update({ daily_budget: 500_000 }, adset({ daily_budget: undefined })), 'BUDGET_NO_CURRENT');
    assert.doesNotThrow(() => update({ daily_budget: 500_000 }, adset({ daily_budget: undefined }), true));
  });
});

describe('Endpoint cấm', () => {
  const bad = [
    '/act_111222333', // cài đặt tài khoản / spend_cap
    '/act_111222333/users',
    '/act_111222333/assigned_users',
    '/act_111222333/adspixels',
    '/act_111222333/customaudiences',
    '/act_999/campaigns', // tài khoản khác
    '/act_111222333/campaigns?access_token=x',
    '/act_111222333/campaigns/',
    '/v24.0/act_111222333/campaigns',
    '/me/businesses',
    '/me/accounts',
    '/123/feed', // đăng bài Page
    '/123/messages', // nhắn tin
    '/123/owned_ad_accounts',
    '/123/business_users',
    '/act_111222333/../act_111222333/campaigns',
    'act_111222333/campaigns',
    '',
  ];
  for (const path of bad) {
    test(`POST ${path || '(rỗng)'} bị chặn`, () => {
      rejects(() => assertWriteAllowed({ method: 'POST', path, params: { name: '[AI] x', status: 'PAUSED' } }, ctx(adset({ id: '123' }))), 'FORBIDDEN_ENDPOINT');
    });
  }
  test('phương thức khác POST (DELETE, GET) bị chặn', () => {
    rejects(() => assertWriteAllowed({ method: 'DELETE', path: '/555', params: {} }, ctx(adset())), 'FORBIDDEN_METHOD');
    rejects(() => assertWriteAllowed({ method: 'GET', path: '/555', params: {} }, ctx(adset())), 'FORBIDDEN_METHOD');
  });
  test('POST /<id> mà đối tượng là ad account / page / business bị chặn', () => {
    for (const type of ['adaccount', 'page', 'business', 'user', undefined]) {
      rejects(() => update({ status: 'PAUSED' }, adset({ id: '777', type })), 'FORBIDDEN_ENDPOINT');
    }
  });
  test('POST /<id> thuộc tài khoản khác bị chặn', () => {
    rejects(() => update({ status: 'PAUSED' }, adset({ account_id: '999' })), 'FORBIDDEN_ENDPOINT');
  });
  test('POST /<id> chưa xác minh đối tượng bị chặn', () => {
    rejects(() => assertWriteAllowed({ method: 'POST', path: '/555', params: { status: 'PAUSED' } }, ctx(undefined)), 'TARGET_UNKNOWN');
  });
  test('4 edge tạo mới hợp lệ được phép', () => {
    for (const edge of ['campaigns', 'adsets', 'ads']) assert.doesNotThrow(() => create(edge, { name: '[AI] x', status: 'PAUSED' }));
    assert.doesNotThrow(() => create('adcreatives', { name: '[AI] x', object_story_id: '1_2' }));
  });
});

describe('Field cấm', () => {
  for (const f of ['spend_cap', 'funding_source', 'account_id', 'adlabels', 'special_ad_categories', 'objective', 'promoted_object', 'billing_event', 'access_token']) {
    test(`cập nhật field ${f} bị chặn`, () => rejects(() => update({ [f]: 'x' }), 'FORBIDDEN_FIELD'));
  }
  test('status DELETED / ARCHIVED bị chặn', () => {
    rejects(() => update({ status: 'DELETED' }), 'FORBIDDEN_FIELD');
    rejects(() => update({ status: 'ARCHIVED' }), 'FORBIDDEN_FIELD');
  });
  test('field hợp lệ được phép', () => {
    assert.doesNotThrow(() => update({ status: 'ACTIVE' }));
    assert.doesNotThrow(() => update({ name: '[AI] Q1 v2' }));
    assert.doesNotThrow(() => update({ targeting: { age_min: 25 } }));
    assert.doesNotThrow(() => update({ end_time: '2026-12-31T23:59:00+0700' }));
  });
  test('end_time trong quá khứ bị chặn', () => rejects(() => update({ end_time: '2020-01-01T00:00:00+0700' }), 'INVALID_TIME'));
  test('đổi tên bỏ tiền tố của đối tượng [AI] bị chặn', () => rejects(() => update({ name: 'Q1 thường' }), 'NAME_PREFIX'));
  test('tạo mới có field thanh toán / spend_cap bị chặn', () => {
    rejects(() => create('campaigns', { name: '[AI] c', status: 'PAUSED', spend_cap: 1 }), 'FORBIDDEN_FIELD');
    rejects(() => create('campaigns', { name: '[AI] c', status: 'PAUSED', funding_source: '1' }), 'FORBIDDEN_FIELD');
  });
  test('tạo mới không PAUSED bị chặn', () => {
    rejects(() => create('campaigns', { name: '[AI] c', status: 'ACTIVE' }), 'CREATE_NOT_PAUSED');
    rejects(() => create('ads', { name: '[AI] c' }), 'CREATE_NOT_PAUSED');
  });
  test('tạo mới thiếu tiền tố tên bị chặn', () => {
    rejects(() => create('campaigns', { name: 'Camp thường', status: 'PAUSED' }), 'NAME_PREFIX');
    rejects(() => create('adcreatives', { name: 'x [AI]' }), 'NAME_PREFIX');
  });
});

describe('.halt', () => {
  test('có .halt => HaltError', () => {
    const dir = mkdtempSync(join(tmpdir(), 'halt-'));
    writeFileSync(join(dir, '.halt'), '');
    assert.throws(() => checkHalt(dir), HaltError);
  });
  test('không có .halt => qua', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nohalt-'));
    assert.doesNotThrow(() => checkHalt(dir));
  });
});

describe('Toàn vẹn plan (SHA-256 trong plans/.index)', () => {
  const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), 'plans-'));
    const content = JSON.stringify({ version: 1, ops: [{ method: 'POST', path: '/555', params: { daily_budget: '1100000' } }] });
    const { file } = writePlan(dir, 'p1.json', content);
    return { dir, file };
  };
  test('plan nguyên vẹn => qua', () => {
    const { dir, file } = setup();
    assert.doesNotThrow(() => verifyPlan(dir, file));
  });
  test('plan bị sửa => PLAN_TAMPERED', () => {
    const { dir, file } = setup();
    writeFileSync(file, JSON.stringify({ version: 1, ops: [{ method: 'POST', path: '/555', params: { daily_budget: '9000000' } }] }));
    rejects(() => verifyPlan(dir, file), 'PLAN_TAMPERED');
  });
  test('thêm 1 ký tự cũng bị phát hiện', () => {
    const { dir, file } = setup();
    appendFileSync(file, ' ');
    rejects(() => verifyPlan(dir, file), 'PLAN_TAMPERED');
  });
  test('plan không có trong .index => PLAN_INDEX', () => {
    const { dir } = setup();
    writeFileSync(join(dir, 'tu-viet.json'), '{}');
    rejects(() => verifyPlan(dir, join(dir, 'tu-viet.json')), 'PLAN_INDEX');
  });
  test('plan nằm ngoài thư mục plans => PLAN_PATH', () => {
    const { dir } = setup();
    const other = mkdtempSync(join(tmpdir(), 'other-'));
    writeFileSync(join(other, 'p1.json'), '{}');
    rejects(() => verifyPlan(dir, join(other, 'p1.json')), 'PLAN_PATH');
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'sub', 'p1.json'), '{}');
    rejects(() => verifyPlan(dir, join(dir, 'sub', 'p1.json')), 'PLAN_PATH');
  });
  test('không ghi đè plan đã có', () => {
    const { dir } = setup();
    assert.throws(() => writePlan(dir, 'p1.json', '{}'));
  });
});
