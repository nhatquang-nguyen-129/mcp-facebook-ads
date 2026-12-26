// Kiểm tra bài viết có được chạy cho camp / track không (core/readers.js checkPost, read_post) — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { checkPost, readPost } from '../src/core/readers.js';
import { checkPageForTrack } from '../src/pages.js';
import { testConfig, TEST_PAGES, CAT, LOCAL } from './helpers.js';

const cfg = testConfig();
const POSTS = {
  '999888_1': { id: '999888_1', from: { id: '999888', name: 'KidsPlaza.vn' }, is_published: true, message: 'Sữa giảm giá' },
  '777666_2': { id: '777666_2', from: { id: '777666', name: 'Vệ tinh A' }, is_published: true },
  '999888_3': { id: '999888_3', from: { id: '999888', name: 'KidsPlaza.vn' }, is_published: false },
  // link ghi Page kidsplaza nhưng bài thật thuộc Page lạ: Page lấy theo from.id do Meta trả
  '999888_4': { id: '999888_4', from: { id: '555444', name: 'Page lạ' }, is_published: true },
};
const CAMPS = {
  777: { id: '777', type: 'campaign', name: CAT, account_id: cfg.accountId },
  779: { id: '779', type: 'campaign', name: LOCAL, account_id: cfg.accountId },
  780: { id: '780', type: 'campaign', name: CAT, account_id: '999999' },
  555: { id: '555', type: 'adset', name: 'x', account_id: cfg.accountId },
};
const client = {
  async get(path) {
    const p = POSTS[path.slice(1)];
    if (!p) throw new Error('không có bài');
    return p;
  },
  async fetchTarget(id) {
    return CAMPS[id];
  },
};

describe('checkPageForTrack', () => {
  test('các trường hợp', () => {
    assert.equal(checkPageForTrack(TEST_PAGES, '999888', 'Category').ok, true);
    assert.match(checkPageForTrack(TEST_PAGES, '777666', 'Category').reason, /chỉ được dùng Page: kidsplaza/);
    assert.match(checkPageForTrack(TEST_PAGES, '999888', 'Local').reason, /chưa được khai báo/);
    assert.match(checkPageForTrack(TEST_PAGES, '999888', null).reason, /sai quy ước/);
    assert.match(checkPageForTrack(TEST_PAGES, '1', 'Category').reason, /không có trong pages.json/);
  });
});

describe('checkPost: gửi bài + camp => kết luận được chạy hay không', () => {
  test('bài Page kidsplaza + camp Category => được', async () => {
    const r = await checkPost(client, cfg, 'https://www.facebook.com/KidsPlaza.vn/posts/1', { campaignId: '777' });
    assert.equal(r.ok, true);
    assert.equal(r.page.alias, 'kidsplaza');
    assert.equal(r.track, 'Category');
  });
  test('bài Page vệ tinh + camp Category => không được', async () => {
    const r = await checkPost(client, cfg, '777666_2', { campaignId: '777' });
    assert.equal(r.ok, false);
    assert.match(r.reasons.join(), /vetinh_a.*kidsplaza/);
  });
  test('camp track Local => không được', async () => {
    const r = await checkPost(client, cfg, '999888_1', { campaignId: '779' });
    assert.equal(r.ok, false);
    assert.match(r.reasons.join(), /Local/);
  });
  test('chỉ đưa track (chưa có camp)', async () => {
    assert.equal((await checkPost(client, cfg, '999888_1', { track: 'Category' })).ok, true);
    assert.equal((await checkPost(client, cfg, '777666_2', { track: 'Category' })).ok, false);
  });
  test('bài bị ẩn => không được', async () => {
    const r = await checkPost(client, cfg, '999888_3', { campaignId: '777' });
    assert.equal(r.ok, false);
    assert.match(r.reasons.join(), /chưa đăng hoặc đã bị ẩn\{rule:post_public\}/);
  });
  test('Page lấy từ bài thật trên Meta, không từ link', async () => {
    const r = await checkPost(client, cfg, 'https://www.facebook.com/KidsPlaza.vn/posts/4', { campaignId: '777' });
    assert.equal(r.ok, false);
    assert.equal(r.page, null);
    assert.match(r.reasons.join(), /555444/);
  });
  test('ID không phải campaign hoặc camp tài khoản khác => lỗi', async () => {
    await assert.rejects(checkPost(client, cfg, '999888_1', { campaignId: '555' }), /không phải campaign/);
    await assert.rejects(checkPost(client, cfg, '999888_1', { campaignId: '780' }), /tài khoản quảng cáo khác/);
  });
  test('không đưa camp / track => chỉ đọc bài, ok = null', async () => {
    const r = await checkPost(client, cfg, '777666_2');
    assert.equal(r.ok, null);
    assert.deepEqual(r.tracks, []);
  });
});

describe('read_post', () => {
  test('hiện kết luận và cách cho phép', async () => {
    const ok = await readPost(client, cfg, '999888_1', { campaignId: '777' });
    assert.match(ok, /✓ ĐƯỢC CHẠY/);
    assert.match(ok, /@cuahangmevabekidsplaza/);
    const no = await readPost(client, cfg, '777666_2', { campaignId: '777' });
    assert.match(no, /✗ KHÔNG ĐƯỢC CHẠY.*Không lập plan/);
    assert.match(no, /thêm "vetinh_a" vào pages_by_track.Category/);
    assert.match(no, /hiển thị bằng chính Page/);
  });
  test('không đưa camp thì không có dòng kết luận', async () => {
    assert.doesNotMatch(await readPost(client, cfg, '999888_1'), /ĐƯỢC CHẠY/);
  });
});

describe('Link pfbid', async () => {
  const { pfbidRef, resolvePostRef } = await import('../src/core/readers.js');
  const TOKEN = 'pfbid063V2TeZcuMC2PcXqwCMVQZJ4wS6BU3P5UFyrkHDAQMr929RFsj9Hh1ETEpAHUWwil';
  const LIST = [
    { id: '999888_10', permalink_url: 'https://www.facebook.com/KidsPlaza.vn/posts/pfbid0khac' },
    { id: '999888_11', permalink_url: `https://www.facebook.com/KidsPlaza.vn/posts/${TOKEN}` },
  ];
  const asked = [];
  const pc = {
    async getAll(path, params, maxPages) {
      asked.push({ path, params, maxPages });
      return path === '/999888/posts' ? LIST : [];
    },
  };
  test('nhận dạng link pfbid: Page theo slug, ID số hoặc permalink.php', () => {
    assert.deepEqual(pfbidRef(`https://www.facebook.com/KidsPlaza.vn/posts/${TOKEN}`, TEST_PAGES), { pageId: '999888', token: TOKEN });
    assert.deepEqual(pfbidRef(`https://www.facebook.com/777666/posts/${TOKEN}`, TEST_PAGES), { pageId: '777666', token: TOKEN });
    assert.deepEqual(pfbidRef(`https://www.facebook.com/permalink.php?story_fbid=${TOKEN}&id=999888`, TEST_PAGES), { pageId: '999888', token: TOKEN });
    assert.equal(pfbidRef('https://www.facebook.com/KidsPlaza.vn/posts/123', TEST_PAGES), null);
    assert.equal(pfbidRef(`https://evil.example/KidsPlaza.vn/posts/${TOKEN}`, TEST_PAGES), null);
    assert.equal(pfbidRef(`https://www.facebook.com/PageLa/posts/${TOKEN}`, TEST_PAGES).pageId, null, 'nhiều Page, slug lạ => không đoán');
  });
  test('tra trong bài gần nhất của Page, so permalink_url', async () => {
    assert.equal(await resolvePostRef(pc, cfg, `https://www.facebook.com/KidsPlaza.vn/posts/${TOKEN}`), '999888_11');
    assert.equal(asked.at(-1).path, '/999888/posts');
    assert.ok(asked.at(-1).maxPages <= 3, 'chỉ đọc vài trang gần nhất');
  });
  test('không thấy bài hoặc không nhận ra Page => lỗi rõ ràng, không đoán', async () => {
    await assert.rejects(resolvePostRef(pc, cfg, 'https://www.facebook.com/KidsPlaza.vn/posts/pfbid0khongco'), (e) => {
      assert.match(e.message, /Không khớp được link pfbid/);
      assert.match(e.message, /`999888_10`/, 'liệt kê bài gần nhất để người dùng chọn');
      assert.match(e.message, /không tự chọn/);
      return true;
    });
    await assert.rejects(resolvePostRef(pc, cfg, `https://www.facebook.com/PageLa/posts/${TOKEN}`), /Không tìm thấy bài pfbid này ở \d+ Page.*KHÔNG mở trình duyệt/s);
  });
  test('Graph API nhận thẳng <page>_<pfbid> => dùng ID số, không quét danh sách', async () => {
    const seen = [];
    const direct = {
      async get(path) {
        seen.push(path);
        return { id: '999888_42' };
      },
      async getAll() {
        throw new Error('không được quét');
      },
    };
    assert.equal(await resolvePostRef(direct, cfg, `https://www.facebook.com/KidsPlaza.vn/posts/${TOKEN}`), '999888_42');
    assert.deepEqual(seen, [`/999888_${TOKEN}`]);
  });
  test('đọc thẳng bị Meta từ chối => quét danh sách như cũ', async () => {
    const c = { get: async () => { throw new Error('Meta API lỗi (HTTP 400, code 100)'); }, getAll: pc.getAll };
    assert.equal(await resolvePostRef(c, cfg, `https://www.facebook.com/KidsPlaza.vn/posts/${TOKEN}`), '999888_11');
  });
  test('link /posts/<số> vẫn đọc như cũ, không gọi API', async () => {
    const n = asked.length;
    assert.equal(await resolvePostRef(pc, cfg, 'https://www.facebook.com/KidsPlaza.vn/posts/5'), '999888_5');
    assert.equal(asked.length, n);
  });
  test('checkPost dùng được link pfbid: bài tra ra rồi kiểm tra Page–track như thường', async () => {
    const c = { ...client, getAll: pc.getAll, get: async (path) => (path === '/999888_11' ? { id: '999888_11', from: { id: '999888', name: 'KidsPlaza.vn' }, is_published: true } : client.get(path)) };
    const r = await checkPost(c, cfg, `https://www.facebook.com/KidsPlaza.vn/posts/${TOKEN}`, { campaignId: '777' });
    assert.equal(r.storyId, '999888_11');
    assert.equal(r.ok, true);
  });
});

describe('đọc bài bằng Page token (Page giao diện mới, lỗi 190/2069032)', () => {
  test('Page trong pages.json: đọc bài qua asPage, Page lạ đọc bằng token system user', async () => {
    const used = [];
    const c = {
      ...client,
      async get(path, params) {
        if (!/post_id/.test(params?.fields ?? '')) used.push(['system', path]);
        return client.get(path);
      },
      async asPage(pageId) {
        return {
          get: async (path, params) => {
            if (!/post_id/.test(params?.fields ?? '')) used.push([`page:${pageId}`, path]);
            return client.get(path);
          },
          getAll: async () => [],
        };
      },
    };
    await checkPost(c, cfg, '999888_1', { campaignId: '777' });
    await checkPost(c, cfg, '555444_9', {}).catch(() => {});
    assert.deepEqual(used, [
      ['page:999888', '/999888_1'],
      ['system', '/555444_9'],
    ]);
  });
});

describe('Link reel / video: video ID không phải ID bài (Meta lỗi 100/1487472)', async () => {
  const { videoRef, resolvePostRef } = await import('../src/core/readers.js');
  const VIDEOS = {
    2152984822043819: { id: '2152984822043819', post_id: '1656727229821051', from: { id: '999888' } },
    3333: { id: '3333', from: { id: '999888' } }, // reel không trả post_id: tìm trong bài gần nhất
    4444: { id: '4444', from: { id: '999888' } },
  };
  const REAL = { '999888_1656727229821051': { id: '999888_1656727229821051', from: { id: '999888', name: 'KidsPlaza.vn' }, is_published: true }, '999888_77': { id: '999888_77', from: { id: '999888' }, is_published: true } };
  const reader = {
    async get(path, params) {
      const id = path.slice(1);
      if (/post_id/.test(params?.fields ?? '')) {
        if (VIDEOS[id]) return VIDEOS[id];
        throw new Error('(#100) Tried accessing nonexisting field (post_id)');
      }
      if (REAL[id]) return REAL[id];
      if (/^999888_(2152984822043819|3333|4444)$/.test(id)) return { id, from: { id: '999888' }, is_published: true }; // Meta đọc được nhưng không cho chạy ad
      throw new Error('không có');
    },
    async getAll(path) {
      return path === '/999888/posts' ? [{ id: '999888_76', attachments: { data: [{ target: { id: '1' } }] } }, { id: '999888_77', attachments: { data: [{ target: { id: '3333' } }] } }] : [];
    },
  };
  const c = { ...client, ...reader, asPage: async () => reader };
  test('nhận dạng link reel, video, watch', () => {
    assert.deepEqual(videoRef('https://www.facebook.com/reel/2152984822043819', TEST_PAGES), { pageId: null, videoId: '2152984822043819' });
    assert.deepEqual(videoRef('https://www.facebook.com/reel/2152984822043819/?mibextid=abc', TEST_PAGES), { pageId: null, videoId: '2152984822043819' });
    assert.deepEqual(videoRef('https://www.facebook.com/KidsPlaza.vn/videos/ten-video/55', TEST_PAGES), { pageId: '999888', videoId: '55' });
    assert.deepEqual(videoRef('https://www.facebook.com/watch/?v=66', TEST_PAGES), { pageId: null, videoId: '66' });
    assert.equal(videoRef('https://www.facebook.com/KidsPlaza.vn/posts/1', TEST_PAGES), null);
    assert.equal(videoRef('999888_1', TEST_PAGES), null);
  });
  test('link reel: lấy post_id của video ra ID bài thật', async () => {
    assert.equal(await resolvePostRef(c, cfg, 'https://www.facebook.com/reel/2152984822043819'), '999888_1656727229821051');
  });
  test('video không trả post_id: tìm bài chứa video trong bài gần nhất của Page', async () => {
    assert.equal(await resolvePostRef(c, cfg, 'https://www.facebook.com/KidsPlaza.vn/videos/3333'), '999888_77');
  });
  test('gửi thẳng <page>_<video_id> hoặc số reel: checkPost đổi ra ID bài thật', async () => {
    assert.equal((await checkPost(c, cfg, '999888_2152984822043819', { campaignId: '777' })).storyId, '999888_1656727229821051');
    assert.equal((await checkPost(c, cfg, '999888_1656727229821051', { campaignId: '777' })).storyId, '999888_1656727229821051');
  });
  test('không tra được bài của video => lỗi, không dùng video ID làm ID bài', async () => {
    await assert.rejects(checkPost(c, cfg, 'https://www.facebook.com/reel/4444', { campaignId: '777' }), /video \/ reel ID, không phải ID bài.*không dùng video ID/s);
    await assert.rejects(checkPost(c, cfg, '999888_4444', { campaignId: '777' }), /video \/ reel ID/);
  });
});

describe('Dùng được trên điện thoại: link chia sẻ, pfbid không rõ Page', async () => {
  const { expandShareLink, isShareLink, resolvePostRef } = await import('../src/core/readers.js');
  const TOKEN = 'pfbid0Abc123';
  const res = (status, location) => ({ status, headers: { get: (k) => (k === 'location' ? location : null) } });
  test('nhận dạng link chia sẻ của app', () => {
    assert.equal(isShareLink('https://www.facebook.com/share/p/1AbCdE/'), true);
    assert.equal(isShareLink('https://www.facebook.com/share/r/1AbCdE/'), true);
    assert.equal(isShareLink('https://www.facebook.com/share/v/1AbCdE/?mibextid=x'), true);
    assert.equal(isShareLink('https://fb.watch/abc123/'), true);
    assert.equal(isShareLink('https://www.facebook.com/KidsPlaza.vn/posts/1'), false);
    assert.equal(isShareLink('http://www.facebook.com/share/p/1AbCdE/'), false, 'chỉ https');
    assert.equal(isShareLink('https://evil.example/share/p/1/'), false);
  });
  test('đi theo chuyển hướng ra link bài thật', async () => {
    const seen = [];
    const f = async (url, opts) => {
      seen.push(url);
      assert.equal(opts.redirect, 'manual');
      return res(302, `https://www.facebook.com/KidsPlaza.vn/posts/${TOKEN}/?mibextid=1`);
    };
    assert.equal(await expandShareLink('https://www.facebook.com/share/p/1AbCdE/', f), `https://www.facebook.com/KidsPlaza.vn/posts/${TOKEN}/?mibextid=1`);
    assert.deepEqual(seen, ['https://www.facebook.com/share/p/1AbCdE/']);
    assert.equal(await expandShareLink('999888_1', f), '999888_1', 'không phải link chia sẻ thì giữ nguyên, không gọi mạng');
    assert.equal(seen.length, 1);
  });
  test('chuyển ra ngoài facebook, đòi đăng nhập hoặc lỗi mạng => lỗi bảo hỏi người dùng, không mở trình duyệt', async () => {
    const msg = /Không mở được link chia sẻ.*KHÔNG mở trình duyệt/s;
    await assert.rejects(expandShareLink('https://www.facebook.com/share/p/1/', async () => res(302, 'https://evil.example/x')), msg);
    await assert.rejects(expandShareLink('https://www.facebook.com/share/p/1/', async () => res(302, 'https://www.facebook.com/login/?next=x')), msg);
    await assert.rejects(expandShareLink('https://www.facebook.com/share/p/1/', async () => res(200)), msg);
    await assert.rejects(expandShareLink('https://www.facebook.com/share/p/1/', async () => { throw new Error('mạng'); }), msg);
  });
  test('pfbid không rõ Page: thử lần lượt các Page trong pages.json', async () => {
    const tried = [];
    const c = {
      async asPage(pid) {
        return {
          async get(path) {
            tried.push(path);
            if (path === `/777666_${TOKEN}`) return { id: '777666_42' };
            throw new Error('không có');
          },
          async getAll() { return []; },
        };
      },
    };
    assert.equal(await resolvePostRef(c, cfg, `https://www.facebook.com/PageLa/posts/${TOKEN}`), '777666_42');
    assert.ok(tried.includes(`/999888_${TOKEN}`) && tried.includes(`/777666_${TOKEN}`));
  });
  test('link chia sẻ trong read_post: mở ra link bài rồi đọc như thường', async () => {
    const orig = globalThis.fetch;
    globalThis.fetch = async () => res(301, 'https://www.facebook.com/KidsPlaza.vn/posts/1');
    try {
      assert.equal((await checkPost(client, cfg, 'https://www.facebook.com/share/p/Xyz/', { campaignId: '777' })).storyId, '999888_1');
    } finally {
      globalThis.fetch = orig;
    }
  });
});
