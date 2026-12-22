// Cấu hình: bí mật chỉ từ Secret Manager (giả lập), kiểm tra giá trị, che token.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadSecrets, buildConfig, SECRET_NAMES } from '../src/config.js';
import { redact } from '../src/redact.js';
import { parsePostRef } from '../src/core/readers.js';

const ENV = { GCP_PROJECT: 'p', PUBLIC_URL: 'https://x.run.app/', ALLOWED_EMAILS: 'Owner@Example.com, b@example.com' };
const SECRETS = {
  'meta-access-token': 'EAAGIATOKEN1234567890ABCDEFGHIJ',
  'meta-ad-account-id': 'act_111222333',
  'meta-page-id': '999888',
  'oauth-signing-key': 's'.repeat(40),
  'google-oauth-client-secret': 'gsecret-123456',
};
const fetchSecret = async (name) => {
  if (!(name in SECRETS)) throw Object.assign(new Error('not found'), { code: 5 });
  return SECRETS[name];
};

describe('Secret Manager', () => {
  test('đọc đủ secret theo tên mặc định, ghim version qua biến môi trường', async () => {
    const asked = [];
    const s = await loadSecrets({ env: { ...ENV, SECRET_VERSION_META_ACCESS_TOKEN: '3' }, fetchSecret: async (n, v) => (asked.push(`${n}@${v}`), fetchSecret(n)) });
    assert.ok(asked.includes('meta-access-token@3'));
    assert.ok(asked.includes('meta-page-id@latest'));
    assert.equal(Object.keys(s).length, Object.keys(SECRET_NAMES).length);
  });
  test('token đọc về được tự che trong mọi output', async () => {
    await loadSecrets({ env: ENV, fetchSecret });
    assert.ok(!redact(`x ${SECRETS['meta-access-token']} y`).includes(SECRETS['meta-access-token']));
    assert.ok(!redact(`x ${SECRETS['oauth-signing-key']}`).includes(SECRETS['oauth-signing-key']));
  });
  test('thiếu secret => lỗi nêu tên secret, không lộ giá trị', async () => {
    await assert.rejects(loadSecrets({ env: { ...ENV, SECRET_META_PAGE_ID: 'khong-co' }, fetchSecret }), /khong-co/);
  });
});

describe('buildConfig', () => {
  const secrets = { META_ACCESS_TOKEN: 't'.repeat(20), META_AD_ACCOUNT_ID: 'act_111222333', META_PAGE_ID: '999888', OAUTH_SIGNING_KEY: 's'.repeat(40) };
  test('ghép đúng, bỏ act_, email viết thường, URL bỏ dấu / cuối', () => {
    const c = buildConfig(secrets, ENV);
    assert.equal(c.accountId, '111222333');
    assert.equal(c.publicUrl, 'https://x.run.app');
    assert.deepEqual(c.allowedEmails, ['owner@example.com', 'b@example.com']);
    assert.equal(c.maxDailyBudget, 2_000_000);
    assert.equal(c.planTtlHours, 4);
  });
  test('giá trị sai => từ chối khởi động', () => {
    assert.throws(() => buildConfig({ ...secrets, META_ACCESS_TOKEN: '' }, ENV), /meta-access-token/);
    assert.throws(() => buildConfig({ ...secrets, META_AD_ACCOUNT_ID: 'abc' }, ENV), /meta-ad-account-id/);
    assert.throws(() => buildConfig({ ...secrets, OAUTH_SIGNING_KEY: 'ngan' }, ENV), /oauth-signing-key/);
    assert.throws(() => buildConfig(secrets, { ...ENV, ALLOWED_EMAILS: '' }), /ALLOWED_EMAILS/);
    assert.throws(() => buildConfig(secrets, { ...ENV, META_MAX_DAILY_BUDGET: '2,5' }), /META_MAX_DAILY_BUDGET/);
  });
});

describe('Nhận diện bài viết', () => {
  test('các dạng link và ID', () => {
    assert.equal(parsePostRef('999888_123', '999888'), '999888_123');
    assert.equal(parsePostRef('123', '999888'), '999888_123');
    assert.equal(parsePostRef('https://www.facebook.com/KidsPlaza.vn/posts/123456', '999888'), '999888_123456');
    assert.equal(parsePostRef('https://m.facebook.com/story.php?story_fbid=42&id=999888', '999888'), '999888_42');
    assert.throws(() => parsePostRef('https://www.facebook.com/KidsPlaza.vn/posts/pfbid0abc', '999888'), /pfbid/);
    assert.throws(() => parsePostRef('https://evil.example/posts/1', '999888'), /facebook/);
  });
});
