// Xác định loại đối tượng khi Meta không trả metadata (token prod). KHÔNG gọi Meta: get giả.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { objectType, MetaApiError, isRateLimit, createClient } from '../src/meta.js';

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

describe('Giới hạn số lần gọi của Meta', () => {
  test('nhận đúng các mã giới hạn', () => {
    for (const code of [4, 17, 32, 613, 80000, 80004, 80014]) assert.ok(isRateLimit(new MetaApiError(400, { code })), String(code));
    for (const code of [1, 100, 190, 200, 80015]) assert.ok(!isRateLimit(new MetaApiError(400, { code })), String(code));
    assert.ok(!isRateLimit(new Error('x')));
  });

  // fetch giả: trả lần lượt các phản hồi đã định, ghi lại URL đã gọi
  function withFetch(responses, fn) {
    const real = globalThis.fetch;
    const urls = [];
    globalThis.fetch = async (url, init) => {
      urls.push({ url: String(url), method: init?.method });
      const r = responses.shift();
      return { ok: !r.error, status: r.error ? 400 : 200, text: async () => JSON.stringify(r) };
    };
    return fn(urls).finally(() => {
      globalThis.fetch = real;
    });
  }
  const cfg = { apiVersion: 'v24.0', token: 't'.repeat(20), rateLimitRetryMs: 1 };
  const LIMIT = { error: { code: 17, error_subcode: 2446079, message: 'User request limit reached' } };

  test('lệnh đọc bị giới hạn: thử lại đúng 1 lần rồi thành công', () =>
    withFetch([LIMIT, { id: '1', name: 'x' }], async (urls) => {
      const r = await createClient(cfg).get('/1', { fields: 'id,name' });
      assert.equal(r.name, 'x');
      assert.equal(urls.length, 2);
    }));
  test('vẫn bị giới hạn sau lần thử lại: báo lỗi kèm hướng dẫn đợi, không thử thêm', () =>
    withFetch([LIMIT, LIMIT, { id: '1' }], async (urls) => {
      await assert.rejects(createClient(cfg).get('/1', {}), /code 17.*đợi vài phút rồi thử lại/);
      assert.equal(urls.length, 2);
    }));
  test('lỗi khác (token) không thử lại', () =>
    withFetch([{ error: { code: 190, message: 'token' } }, { id: '1' }], async (urls) => {
      await assert.rejects(createClient(cfg).get('/1', {}), /code 190/);
      assert.equal(urls.length, 1);
    }));
  test('tra campaign khi biết loại: 1 lần gọi, không giữ trường dò', () =>
    withFetch([{ id: '5', name: 'Engage|…', account_id: '111', objective: 'OUTCOME_ENGAGEMENT', buying_type: 'AUCTION', status: 'ACTIVE', daily_budget: '0' }], async (urls) => {
      const t = await createClient(cfg).fetchTarget('5', { expect: 'campaign' });
      assert.equal(t.type, 'campaign');
      assert.equal(t.status, 'ACTIVE');
      assert.equal(t.objective, undefined);
      assert.equal(urls.length, 1);
      assert.match(decodeURIComponent(urls[0].url), /fields=id,name,account_id,objective,buying_type,status/);
    }));
  test('đoán loại sai (code 100): dò tiếp và vẫn ra đúng ad set', () =>
    withFetch(
      [
        { error: { code: 100, message: 'nonexisting field (objective)' } }, // thử campaign
        { id: '7', name: 'NAT|…', account_id: '111' }, // metadata không có
        { error: { code: 100, message: 'nonexisting field (adset_id)' } }, // dò ad
        { optimization_goal: 'REACH', billing_event: 'IMPRESSIONS' }, // dò ad set
        { status: 'ACTIVE', daily_budget: '100000', campaign_id: '5', campaign: { name: 'Reach|…' } }, // trường của ad set
      ],
      async (urls) => {
        const t = await createClient(cfg).fetchTarget('7', { expect: 'campaign' });
        assert.equal(t.type, 'adset');
        assert.equal(t.campaign_name, 'Reach|…');
        assert.equal(t.daily_budget, '100000');
        assert.equal(urls.length, 5);
      }
    ));
  test('lệnh ghi bị giới hạn: không tự gửi lại', () =>
    withFetch([LIMIT, { id: '1' }], async (urls) => {
      const c = createClient({ ...cfg, accountId: '111', maxDailyBudget: 2_000_000, maxStepPct: 20, namePrefix: '[AI]' });
      await assert.rejects(c.postGuarded('/act_111/campaigns', {}, {}), () => true);
      assert.ok(urls.filter((u) => u.method === 'POST').length <= 1);
    }));
});
