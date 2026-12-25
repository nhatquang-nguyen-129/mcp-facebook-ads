// Camp Livestream (campaign.md C27): luôn camp mới 1-1-1, ngân sách trọn đời kèm giờ kết thúc, chạy ngay, không spend_cap.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPostAdsPlan, liveEndOf } from '../src/core/postads.js';
import { planHtmlSections } from '../src/core/render.js';
import { PATHS } from '../src/config.js';
import { parsePostAds } from '../src/postads-config.js';
import { testConfig } from './helpers.js';

const M = 1_000_000;
const LIVE = 'Engage|KIDS|NAT|Nutrition|2026|Dec|ThruPlay|Category|SuaBot|Livestream';
const ADSET = 'NAT|All|2244|Broad|Live|PRM|Catalog|PWD|Mixed';
const DIR = join(PATHS.root ?? join(PATHS.rules, '..'), 'rules', 'kids', 'marketing');
function postAds() {
  const raw = JSON.parse(readFileSync(join(DIR, 'post-ads.json'), 'utf8'));
  let n = 1000;
  for (const [region, list] of Object.entries(raw.provinces)) {
    if (region.startsWith('_')) continue;
    for (const p of list) p.key = String(++n);
  }
  return parsePostAds(raw);
}
const POST = { id: '999888_5', from: { id: '999888', name: 'KidsPlaza' }, is_published: true, created_time: '2026-12-15T02:30:00+0000', permalink_url: 'https://x', status_type: 'added_video', attachments: { data: [{ media_type: 'video' }] } };
const OLD_LIVE = { id: '555', name: LIVE, objective: 'OUTCOME_ENGAGEMENT', status: 'PAUSED', effective_status: 'PAUSED', created_time: '2026-12-10T08:00:00+0700' };
function setup(campaigns = [OLD_LIVE]) {
  const cfg = testConfig({ allowCreate: true, postAds: postAds(), budgetSheet: { minSpendCap: 2 * M } });
  const client = {
    async get(path) {
      return path === '/999888' ? { id: '999888', name: 'KidsPlaza' } : path === '/999888_5' ? POST : { data: [] };
    },
    async getAll() {
      return campaigns;
    },
    async fetchTarget() {
      throw new Error('live không đọc camp có sẵn');
    },
  };
  return { cfg, client };
}
const AT_10 = Date.parse('2026-12-15T03:00:00Z'); // 10:00 giờ VN
const AT_21 = Date.parse('2026-12-15T14:00:00Z'); // 21:00 giờ VN
const lookup = async (name) => ({ found: true, campaign: name, tab: 'm122026', row: 7, total: 20 * M, spent: 1 * M, remaining: 19 * M, campaigns: [{ id: '555', name, status: 'PAUSED', spend_cap: 0, spent: 1 * M }] });
const build = (over = {}, s = setup()) =>
  buildPostAdsPlan(s.client, s.cfg, { post: '999888_5', campaignName: LIVE, adsetName: ADSET, live: { lifetimeBudget: 7 * M, endTime: '2026-12-15 12:00' }, budgetLookup: lookup, now: AT_10, ...over });

describe('Livestream (C27)', () => {
  test('luôn tạo camp mới 1-1-1 dù đã có camp live trùng tên, ngân sách trọn đời + end_time, không spend_cap', async () => {
    const plan = await build();
    assert.deepEqual(plan.ops.map((o) => o.ref), ['campaign', 'adset', 'creative', 'ad']);
    const c = plan.ops[0].params;
    assert.equal(c.name, LIVE);
    assert.equal(plan.ops[1].params.name, ADSET);
    assert.ok(!plan.warnings.some((w) => /format/.test(w)), plan.warnings.join(' | '));
    assert.equal(c.objective, 'OUTCOME_ENGAGEMENT');
    assert.equal(c.spend_cap, undefined);
    const a = plan.ops[1].params;
    assert.equal(a.campaign_id, '$ref:campaign');
    assert.equal(a.lifetime_budget, '7000000');
    assert.equal(a.daily_budget, undefined);
    assert.equal(a.optimization_goal, 'THRUPLAY');
    assert.equal(a.destination_type, 'ON_VIDEO');
    assert.equal(a.targeting.targeting_automation.advantage_audience, 0); // live cũng mặc định tắt Advantage+ audience (S7)
    assert.deepEqual(a.live_video_ad_campaign_config, { live_video_ad_type: 'CURRENT_LIVE' });
    assert.deepEqual(c.promoted_object, { live_video_destination: 'FACEBOOK' });
    assert.equal(a.end_time, '2026-12-15T12:00:00+0700');
    assert.equal(a.start_time, undefined);
    assert.ok(plan.notes.some((n) => /không đặt Campaign spending limit \(campaign\.md C27\)/.test(n)));
    assert.match(plan.description, /Livestream/);
  });

  test('trần META_MAX_LIFETIME_BUDGET: vượt thì chặn lúc lập plan, bằng trần thì qua, không đặt thì không trần', async () => {
    const s = setup();
    const capped = { ...s, cfg: { ...s.cfg, maxLifetimeBudget: 5 * M } };
    await assert.rejects(build({}, capped), (e) => e.code === 'BUDGET_CAP' && /5\.000\.000 ₫ \(META_MAX_LIFETIME_BUDGET\)/.test(e.message));
    const ok = await build({ live: { lifetimeBudget: 5 * M, endTime: '2026-12-15 12:00' } }, capped);
    assert.equal(ok.ops[1].params.lifetime_budget, '5000000');
    const free = await build({ live: { lifetimeBudget: 50 * M, endTime: '2026-12-15 12:00' } });
    assert.equal(free.ops[1].params.lifetime_budget, '50000000');
  });

  test('sau 20:00 vẫn chạy ngay, không dời sang 00:00 hôm sau', async () => {
    const plan = await build({ now: AT_21, live: { lifetimeBudget: 3 * M, endTime: '2026-12-15 23:00' } });
    assert.equal(plan.ops[1].params.start_time, undefined);
  });

  test('ngân sách trọn đời trên 10 triệu: chỉ cảnh báo', async () => {
    const plan = await build({ live: { lifetimeBudget: 12 * M, endTime: '2026-12-15 12:00' } });
    assert.ok(plan.warnings.some((w) => /12\.000\.000 ₫ vượt mức nhắc 10\.000\.000 ₫/.test(w)));
  });

  test('thiếu giờ kết thúc hoặc ngân sách: dừng, bảo hỏi người dùng', async () => {
    await assert.rejects(build({ live: { lifetimeBudget: 7 * M } }), /cần giờ kết thúc/);
    await assert.rejects(build({ live: { endTime: '2026-12-15 12:00' } }), /cần ngân sách trọn đời/);
    await assert.rejects(build({ live: { lifetimeBudget: 7 * M, endTime: '2026-12-15 09:00' } }), /đã qua/);
  });

  test('tên có group Livestream mà không truyền live => từ chối; live mà tên sai optimization => từ chối', async () => {
    await assert.rejects(build({ live: undefined }), /camp Livestream\{rule:live\}, gọi lại với live/);
    await assert.rejects(build({ campaignName: LIVE.replace('ThruPlay', 'PPE') }), /optimization = ThruPlay/);
    await assert.rejects(build({ campaignId: '555' }), /luôn là campaign mới/);
    // ad set live ghi format Live, không phải Video / Post
    await assert.rejects(build({ adsetName: ADSET.replace('|Live|', '|Video|') }), /ghi format Live.*NAT\|All\|2244\|Broad\|Live\|PRM/);
  });

  test('trang duyệt hiện Lifetime budget', async () => {
    const plan = await build();
    const html = planHtmlSections(plan);
    assert.match(html, /7\.000\.000 ₫/);
    assert.match(html, /Live video ad<\/div><div class="fv">On · live location Facebook/);
    assert.match(html, /Live video<\/div><div class="fv">Current live video/);
  });

  test('liveEndOf đọc giờ VN', () => {
    assert.equal(liveEndOf('2026-12-15 12:00', AT_10).iso, '2026-12-15T12:00:00+0700');
    assert.throws(() => liveEndOf('2026-12-15', AT_10), /YYYY-MM-DD HH:mm/);
    assert.throws(() => liveEndOf('2026-02-30 10:00', AT_10), /không phải thời điểm hợp lệ/);
  });
});
