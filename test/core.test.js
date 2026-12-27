// Vòng đời plan v2: lập → duyệt (người) → apply, với kho bộ nhớ và client giả. KHÔNG gọi Meta.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../src/store/memory.js';
import { buildSetBudgetPlan, buildSetStatusPlan, savePlan, approvePlan, rejectPlan, planHash, STATUS } from '../src/core/plans.js';
import { applyPlan } from '../src/core/apply.js';
import { setHalt, pauseAiObjects } from '../src/core/emergency.js';
import { planMarkdown, planSummary, planHtmlSections } from '../src/core/render.js';
import { GuardError, HaltError } from '../src/guard/index.js';
import { startOfDayVN } from '../src/format.js';
import { testConfig, fakeClient, CAT, LOCAL } from './helpers.js';

const OWNER = 'owner@example.com';

async function setup(over = {}) {
  const cfg = testConfig(over);
  const store = createMemoryStore();
  const client = fakeClient(cfg);
  const plan = await buildSetBudgetPlan(client, cfg, '555', '1.100.000');
  const rec = await savePlan(store, cfg, plan, { requestedBy: OWNER });
  return { cfg, store, client, rec };
}
const rejectsCode = (p, code) => assert.rejects(p, (e) => (e instanceof GuardError || e instanceof HaltError) && (!code || e.code === code));

describe('Lập plan', () => {
  test('bản ghi chờ duyệt, có hash, hạn dùng, chưa gửi gì', async () => {
    const { rec, client, cfg } = await setup();
    assert.equal(rec.status, STATUS.PENDING);
    assert.equal(rec.sha256, planHash(rec));
    assert.equal(Date.parse(rec.expires_at) - Date.parse(rec.created_at), 5 * 60_000); // link duyệt hết hạn sau 5 phút
    assert.equal(client.posts.length, 0);
    assert.match(rec.plan_id, /^pl_\d{8}T\d{6}_[0-9a-f]{12}$/);
    assert.equal(rec.ops[0].params.daily_budget, '1100000'); // VND: không nhân 100
    const md = planMarkdown(rec, cfg);
    assert.match(md, /ngân sách ngày \+100\.000 ₫/); // bản gọn: thay đổi chính, chi tiết cũ → mới nằm trên trang duyệt
    assert.doesNotMatch(md, /\| Cũ \|/);
    assert.match(md, /http:\/\/localhost:8080\/approve\/pl_/);
    const full = planMarkdown({ ...rec, status: 'done' }, cfg); // get_plan sau khi chạy: bản đầy đủ
    assert.match(full, /1\.000\.000 ₫/);
    assert.match(full, /1\.100\.000 ₫/);
  });
  test('guard chặn ngay lúc lập plan: vượt trần ngày, camp ngoài Category; không giới hạn bước tăng', async () => {
    const cfg = testConfig();
    const client = fakeClient(cfg);
    await buildSetBudgetPlan(client, cfg, '555', 2_000_000); // 1.000.000 → 2.000.000 (+100%): được
    await rejectsCode(buildSetBudgetPlan(client, cfg, '555', 2_000_001), 'BUDGET_CAP');
    await rejectsCode(buildSetBudgetPlan(client, cfg, '888', 1_000_000), 'OUT_OF_SCOPE');
  });
});

describe('Duyệt', () => {
  test('apply khi chưa duyệt => NOT_APPROVED, không gửi gì', async () => {
    const { store, client, cfg, rec } = await setup();
    await rejectsCode(applyPlan(store, client, cfg, rec.plan_id), 'NOT_APPROVED');
    assert.equal(client.posts.length, 0);
    assert.equal((await store.getPlan(rec.plan_id)).status, STATUS.PENDING);
  });
  test('duyệt với hash khác (plan đã đổi) => từ chối', async () => {
    const { store, rec } = await setup();
    await assert.rejects(approvePlan(store, rec.plan_id, { by: OWNER, sha256: 'x'.repeat(64) }), /không khớp/);
  });
  test('plan bị sửa trong kho sau khi tạo => không duyệt được', async () => {
    const { store, rec } = await setup();
    await store.updatePlan(rec.plan_id, (r) => ({ ...r, ops: [{ ...r.ops[0], params: { daily_budget: '1900000' } }] }));
    await assert.rejects(approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 }), /không khớp/);
  });
  test('plan bị sửa sau khi duyệt => PLAN_TAMPERED, không gửi gì', async () => {
    const { store, client, cfg, rec } = await setup();
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    await store.updatePlan(rec.plan_id, (r) => ({ ...r, ops: [{ ...r.ops[0], params: { daily_budget: '1200000' } }] }));
    await rejectsCode(applyPlan(store, client, cfg, rec.plan_id), 'PLAN_TAMPERED');
    assert.equal(client.posts.length, 0);
  });
  test('quá hạn => không duyệt, không apply', async () => {
    const { store, client, cfg, rec } = await setup();
    const later = Date.parse(rec.expires_at) + 1;
    await assert.rejects(approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256, now: later }), /expired/);
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    await rejectsCode(applyPlan(store, client, cfg, rec.plan_id, { now: () => later }), 'PLAN_STATE');
  });
  test('từ chối => không apply được', async () => {
    const { store, client, cfg, rec } = await setup();
    await rejectPlan(store, rec.plan_id, { by: OWNER });
    await rejectsCode(applyPlan(store, client, cfg, rec.plan_id), 'PLAN_STATE');
  });
});

describe('Apply', () => {
  test('đã duyệt => gửi đúng số VNĐ, xong, ghi log; chạy lại bị chặn', async () => {
    const { store, client, cfg, rec } = await setup();
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    const r = await applyPlan(store, client, cfg, rec.plan_id, { by: OWNER });
    assert.equal(r.ok, true);
    assert.deepEqual(client.posts, [{ path: '/555', params: { daily_budget: '1100000' } }]);
    const after = await store.getPlan(rec.plan_id);
    assert.equal(after.status, STATUS.DONE);
    assert.equal(after.approval.by, OWNER);
    const events = (await store.listActions(rec.plan_id)).map((a) => a.event);
    assert.deepEqual(events, ['plan_created', 'plan_approved', 'plan_start', 'op', 'plan_done']);
    await rejectsCode(applyPlan(store, client, cfg, rec.plan_id), 'PLAN_STATE');
    assert.equal(client.posts.length, 1);
  });
  test('hai lệnh apply cùng lúc: chỉ một lệnh chạy', async () => {
    const { store, client, cfg, rec } = await setup();
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    const rs = await Promise.allSettled([applyPlan(store, client, cfg, rec.plan_id), applyPlan(store, client, cfg, rec.plan_id)]);
    assert.equal(rs.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal(client.posts.length, 1);
  });
  test('dữ liệu trên Meta đổi sau khi duyệt => preflight chặn, plan rejected', async () => {
    const { store, client, cfg, rec } = await setup();
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    client.db['555'].name = 'Ad set bị chuyển'; client.db['555'].campaign_name = 'Camp khác'; // giờ ad set không còn thuộc camp được phép
    await rejectsCode(applyPlan(store, client, cfg, rec.plan_id), 'PLAN_REJECTED');
    assert.equal(client.posts.length, 0);
    assert.equal((await store.getPlan(rec.plan_id)).status, STATUS.REJECTED);
  });
  test('đổi bộ rule (deploy mới) => phải lập plan mới', async () => {
    const { store, client, cfg, rec } = await setup();
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    await rejectsCode(applyPlan(store, client, { ...cfg, policyVersion: 'khac' }, rec.plan_id), 'PLAN_POLICY');
  });
  test('kill switch: chặn apply; bật giữa chừng thì dừng ở thao tác kế tiếp', async () => {
    const { store, client, cfg, rec } = await setup();
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    await setHalt(store, { on: true, by: OWNER, reason: 'test' });
    await rejectsCode(applyPlan(store, client, cfg, rec.plan_id), 'HALT');
    assert.equal((await store.getPlan(rec.plan_id)).status, STATUS.APPROVED);
    await setHalt(store, { on: false, by: OWNER });

    // bật kill switch ngay sau thao tác đầu tiên
    const cfg2 = testConfig();
    const store2 = createMemoryStore();
    const c2 = fakeClient(cfg2);
    const p2 = await buildSetBudgetPlan(c2, cfg2, '555', 1_100_000);
    p2.ops.push({ ...(await buildSetBudgetPlan(c2, cfg2, '556', 550_000)).ops[0] });
    const r2 = await savePlan(store2, cfg2, p2, { requestedBy: OWNER });
    await approvePlan(store2, r2.plan_id, { by: OWNER, sha256: r2.sha256 });
    const orig = c2.postGuarded;
    c2.postGuarded = async (...a) => {
      const out = await orig.apply(c2, a);
      await setHalt(store2, { on: true, by: OWNER });
      return out;
    };
    const res = await applyPlan(store2, c2, cfg2, r2.plan_id);
    assert.equal(res.ok, false);
    assert.equal(res.failedAt, 2);
    assert.equal(c2.posts.length, 1);
    assert.equal((await store2.getPlan(r2.plan_id)).status, STATUS.STOPPED);
  });
  test('lỗi Meta ở thao tác 2 => dừng, liệt kê thao tác 1 đã làm', async () => {
    const cfg = testConfig();
    const store = createMemoryStore();
    const client = fakeClient(cfg);
    const p = await buildSetBudgetPlan(client, cfg, '555', 1_100_000);
    p.ops.push((await buildSetBudgetPlan(client, cfg, '556', 550_000)).ops[0]);
    const rec = await savePlan(store, cfg, p, { requestedBy: OWNER });
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    client.failNextPostOn('556');
    const r = await applyPlan(store, client, cfg, rec.plan_id);
    assert.equal(r.ok, false);
    assert.equal(r.failedAt, 2);
    assert.deepEqual(r.done.map((d) => d.id), ['555']);
    assert.equal((await store.getPlan(rec.plan_id)).status, STATUS.STOPPED);
  });
  test('giới hạn số plan apply mỗi ngày', async () => {
    const { store, client, cfg, rec } = await setup({ maxAppliesPerDay: 1 });
    await store.createPlan({ plan_id: 'pl_khac', apply_started_at: new Date().toISOString() });
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    await rejectsCode(applyPlan(store, client, cfg, rec.plan_id), 'DAILY_LIMIT');
  });
});

describe('Dừng khẩn cấp', () => {
  test('tắt ad và campaign ACTIVE có tiền tố, kể cả ngoài phạm vi; không đụng thứ khác', async () => {
    const cfg = testConfig();
    const store = createMemoryStore();
    const client = fakeClient(cfg, {
      901: { id: '901', type: 'ad', name: '[AI] Bỉm tháng 12', account_id: cfg.accountId, status: 'ACTIVE' },
      902: { id: '902', type: 'ad', name: 'Ad tạo tay', account_id: cfg.accountId, status: 'ACTIVE' },
      903: { id: '903', type: 'ad', name: '[AI] đã tắt', account_id: cfg.accountId, status: 'PAUSED' },
      904: { id: '904', type: 'campaign', name: '[AI] camp cũ', account_id: cfg.accountId, status: 'ACTIVE' },
    });
    const r = await pauseAiObjects(store, client, cfg, { by: OWNER });
    assert.deepEqual(r.paused.map((o) => o.id).sort(), ['901', '904']);
    assert.deepEqual(client.posts.map((p) => p.params), [{ status: 'PAUSED' }, { status: 'PAUSED' }]);
  });
});

describe('Định dạng', () => {
  test('00:00 hôm nay giờ Việt Nam', () => {
    assert.equal(startOfDayVN(Date.parse('2026-12-22T16:59:00Z')), '2026-12-21T17:00:00.000Z');
    assert.equal(startOfDayVN(Date.parse('2026-12-22T17:00:00Z')), '2026-12-22T17:00:00.000Z');
  });
});

describe('Trình bày cho điện thoại', () => {
  test('tóm tắt một dòng cộng chênh lệch ngân sách ngày; thẻ escape HTML', async () => {
    const cfg = testConfig();
    const client = fakeClient(cfg, {
      '557': { id: '557', type: 'adset', name: '<b>x</b>', account_id: cfg.accountId, status: 'ACTIVE', daily_budget: '500000', campaign_name: 'Engage|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot' },
    });
    const a = await buildSetBudgetPlan(client, cfg, '555', 1_100_000);
    const b = await buildSetBudgetPlan(client, cfg, '557', 400_000);
    const plan = { ...a, ops: [...a.ops, ...b.ops] };
    assert.equal(planSummary(plan), 'Đổi ngân sách ngày ×2 · ngân sách ngày 0 ₫');
    assert.equal(planSummary(a), 'Đổi ngân sách ngày · ngân sách ngày +100.000 ₫');
    assert.equal(planSummary(b), 'Đổi ngân sách ngày · ngân sách ngày -100.000 ₫');
    const html = planHtmlSections(b);
    assert.ok(!html.includes('<b>x</b>'));
    assert.match(html, /<span class="old">500\.000 ₫<\/span><span class="arrow">→<\/span><b>400\.000 ₫ \(-20\.0%\)<\/b>/);
    // kiểu Ads Manager: nhãn trường + ô giá trị; thẻ chỉ ghi Status + chấm, không lặp nhãn cấp
    assert.match(html, /<span class="stt stt-on"><i><\/i>Active<\/span>/);
    assert.match(html, /<div class="fl">Ad set name<\/div><div class="fv">&lt;b&gt;x&lt;\/b&gt;<\/div>/);
    assert.match(html, /<div class="fl">Daily budget<\/div><div class="fv chg">/);
    assert.doesNotMatch(html, /class="tag"|daily_budget/);
    assert.equal((html.match(/lvl lvl-adset">Ad set</g) || []).length, 1, 'nhãn Ad set chỉ ở tiêu đề tầng');
    // cây: campaign (có sẵn, không đổi) → ad set (Edited) → ad (không đổi)
    assert.deepEqual([...html.matchAll(/class="(?:panel tree|lvb lvb-\w+) sec-(\w+)"/g)].map((m) => m[1]), ['campaign', 'adset', 'ad']);
    const camp = html.split('sec-campaign')[1].split('sec-adset')[0];
    assert.match(camp, /lvl-campaign">Campaign<\/span><span class="cnt">No changes<\/span>[\s\S]*Already exists[\s\S]*Engage\|KIDS\|NAT\|Nutrition/);
    const adset = html.split('sec-adset')[1].split('sec-ad"')[0];
    assert.match(adset, /<span class="cnt">1 change<\/span>[\s\S]*?<\/summary><h3 class="grp">Edited<\/h3>/);
    assert.match(html.split('sec-ad"')[1], /<span class="cnt">No changes<\/span>[^]*?<\/summary><\/details><\/details>/);
    assert.match(planMarkdown({ ...b, plan_id: 'pl_x', status: 'pending_approval', expires_at: new Date(Date.now() + 60000).toISOString() }, cfg), /Chờ duyệt · 1 thao tác: Ad set điều chỉnh 1\n/);
    assert.match(planMarkdown({ ...b, plan_id: 'pl_x', status: 'done', expires_at: new Date(Date.now() + 60000).toISOString() }, cfg), /\*\*Campaign\*\*\nKhông thay đổi[\s\S]*\*\*Ad set\*\*[\s\S]*Điều chỉnh: Đổi ngân sách ngày[\s\S]*\*\*Ad\*\*\nKhông thay đổi/);
  });
});

describe('Apply: tạo ad đối chiếu Page của bài với track của camp (ad.md A8)', () => {
  async function createPostAdPlan(campaignId, storyId) {
    const cfg = testConfig({ scope: { tracks: null, fields: null, create: true } });
    const store = createMemoryStore();
    const client = fakeClient(cfg, { 779: { id: '779', type: 'campaign', name: LOCAL, account_id: cfg.accountId, status: 'PAUSED' } });
    const base = await buildSetStatusPlan(client, cfg, 'PAUSED', ['777']);
    const A = `/act_${cfg.accountId}`;
    const plan = {
      ...base,
      action: 'create-post-ad',
      ops: [
        { ref: 'as', method: 'POST', path: `${A}/adsets`, params: { name: 'NAT|Catalog', status: 'PAUSED', campaign_id: campaignId, daily_budget: '200000', targeting: { geo_locations: { countries: ['VN'] }, targeting_automation: { advantage_audience: 0 } } } },
        { ref: 'cr', method: 'POST', path: `${A}/adcreatives`, params: { name: '[AI] Ad', object_story_id: storyId, url_tags: cfg.adDefaults.urlTags, contextual_multi_ads: { enroll_status: 'OPT_OUT' } } },
        { ref: 'ad', method: 'POST', path: `${A}/ads`, params: { name: '[AI] Ad', status: 'PAUSED', adset_id: '$ref:as', creative: { creative_id: '$ref:cr' }, tracking_specs: cfg.adDefaults.trackingSpecs } },
      ],
    };
    const rec = await savePlan(store, cfg, plan, { requestedBy: OWNER });
    await approvePlan(store, rec.plan_id, { by: OWNER, sha256: rec.sha256 });
    return { cfg, store, client, rec };
  }

  test('camp Category có sẵn + bài Page kidsplaza => chạy xong, ad nối đúng ID thật', async () => {
    const { cfg, store, client, rec } = await createPostAdPlan('777', '999888_1');
    const r = await applyPlan(store, client, cfg, rec.plan_id, { by: OWNER });
    assert.equal(r.ok, true);
    assert.equal(client.posts.length, 3);
    const adPost = client.posts[2];
    assert.equal(adPost.params.adset_id, r.done[0].id);
    assert.equal(adPost.params.creative.creative_id, r.done[1].id);
  });
  test('bài Page vệ tinh vào camp Category => preflight chặn, không gửi gì', async () => {
    const { cfg, store, client, rec } = await createPostAdPlan('777', '777666_1');
    await assert.rejects(applyPlan(store, client, cfg, rec.plan_id), (e) => e.code === 'PLAN_REJECTED' && /kidsplaza/.test(e.message));
    assert.equal(client.posts.length, 0);
  });
  test('camp track Local (chưa khai báo Page) => chặn', async () => {
    const { cfg, store, client, rec } = await createPostAdPlan('779', '999888_1');
    await assert.rejects(applyPlan(store, client, cfg, rec.plan_id), (e) => e.code === 'PLAN_REJECTED' && /Local/.test(e.message));
    assert.equal(client.posts.length, 0);
  });
  test('không đọc được camp => chặn, không đoán', async () => {
    const { cfg, store, client, rec } = await createPostAdPlan('123456', '999888_1');
    await assert.rejects(applyPlan(store, client, cfg, rec.plan_id), (e) => e.code === 'PLAN_REJECTED' && /chưa đọc được tên campaign/.test(e.message));
    assert.equal(client.posts.length, 0);
  });
});

describe('Nhãn trạng thái góc trên trang duyệt', async () => {
  const { STATUS_EN } = await import('../src/core/render.js');
  test('từ chối => Rejected, lỗi giữa chừng => Terminated, chạy xong => Published', () => {
    assert.equal(STATUS_EN.rejected, 'Rejected');
    assert.equal(STATUS_EN.stopped, 'Terminated');
    assert.equal(STATUS_EN.done, 'Published');
  });
});

describe('Link duyệt ở cuối kết quả plan', async () => {
  const { instructions } = await import('../src/mcp/server.js');
  test('dòng cuối là LINK DUYỆT in đậm chữ hoa, link chỉ xuất hiện một lần', async () => {
    const { rec, cfg } = await setup();
    const md = planMarkdown(rec, cfg);
    const last = md.trimEnd().split('\n').at(-1);
    assert.match(last, /^\*\*👉 LINK DUYỆT \(HẾT HẠN [^)]+\): http:\/\/localhost:8080\/approve\/pl_\S+\*\*$/);
    assert.equal(md.match(/\/approve\//g).length, 1);
  });
  test('plan chờ duyệt trả bản gọn: không bảng, không mặc định, vẫn giữ cảnh báo', async () => {
    const { rec, cfg } = await setup();
    const md = planMarkdown({ ...rec, warnings: ['Camp đang tắt'], notes: ['UTM mặc định'], }, cfg);
    assert.doesNotMatch(md, /\| # \||UTM mặc định/);
    assert.match(md, /⚠️ Camp đang tắt/);
    assert.ok(md.split('\n').length <= 12, md);
  });
  test('plan đã duyệt hay đã chạy thì không còn link duyệt', async () => {
    const { rec, cfg } = await setup();
    assert.doesNotMatch(planMarkdown({ ...rec, status: STATUS.DONE ?? 'done' }, cfg), /LINK DUYỆT/);
  });
  test('hướng dẫn cho Claude: link duyệt ở cuối cùng câu trả lời', () => {
    assert.match(instructions(testConfig()), /Link duyệt đặt ở CUỐI CÙNG câu trả lời/);
  });
});
