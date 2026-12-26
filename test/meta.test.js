// Xác định loại đối tượng khi Meta không trả metadata (token prod). KHÔNG gọi Meta: get giả.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { objectType, MetaApiError } from '../src/meta.js';

// Đối tượng giả với các trường mà loại đó có thật trên Graph API
const FIELDS = {
  campaign: ['id', 'name', 'account_id', 'objective', 'buying_type'],
  adset: ['id', 'name', 'account_id', 'optimization_goal', 'billing_event', 'campaign_id'],
  ad: ['id', 'name', 'account_id', 'adset_id', 'creative', 'campaign_id'],
};
function fakeGet(type) {
  const calls = [];
  const get = async (path, params) => {
    calls.push(params.fields);
    const asked = params.fields.split(',');
    const missing = asked.find((f) => !FIELDS[type].includes(f));
    if (missing) throw new MetaApiError(400, { code: 100, message: `Tried accessing nonexisting field (${missing})` });
    return Object.fromEntries(asked.map((f) => [f, f === 'creative' ? { id: '1' } : 'x']));
  };
  return { get, calls };
}
const META = { id: '52688386689674', name: 'Engage|KIDS|…', account_id: '111' };

describe('Loại đối tượng', () => {
  test('có metadata.type thì dùng luôn, không hỏi thêm', async () => {
    const { get, calls } = fakeGet('campaign');
    assert.equal(await objectType(get, '1', { ...META, metadata: { type: 'campaign' } }), 'campaign');
    assert.equal(calls.length, 0);
  });
  for (const type of ['campaign', 'adset', 'ad']) {
    test(`không có metadata: nhận đúng ${type} bằng trường đặc trưng`, async () => {
      assert.equal(await objectType(fakeGet(type).get, '1', META), type);
    });
  }
  test('loại được mong đợi hỏi trước: camp đúng chỉ tốn 1 lần hỏi', async () => {
    const { get, calls } = fakeGet('campaign');
    assert.equal(await objectType(get, '1', META, 'campaign'), 'campaign');
    assert.deepEqual(calls, ['objective,buying_type']);
  });
  test('không có account_id (Page, bài viết) => null, không hỏi', async () => {
    const { get, calls } = fakeGet('campaign');
    assert.equal(await objectType(get, '1', { id: '1', name: 'Page' }), null);
    assert.equal(calls.length, 0);
  });
  test('lỗi khác code 100 (token, quyền, mạng) => báo lỗi, không đoán', async () => {
    const get = async () => {
      throw new MetaApiError(400, { code: 190, message: 'token hết hạn' });
    };
    await assert.rejects(objectType(get, '1', META), /code 190/);
  });
  test('không khớp loại nào => null', async () => {
    const get = async () => {
      throw new MetaApiError(400, { code: 100, message: 'nonexisting field' });
    };
    assert.equal(await objectType(get, '1', META), null);
  });
});
