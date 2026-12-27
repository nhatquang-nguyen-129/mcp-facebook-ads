// Bản demo chạy trên máy để xem trang duyệt / dừng khẩn cấp mà không cần deploy: npm run demo
// KHÔNG gọi Meta, KHÔNG gọi Google, KHÔNG đọc Secret Manager hay .env. Mọi thứ nằm trong bộ nhớ, tắt là mất.
// - Meta giả: đối tượng trong bộ nhớ; lệnh ghi vẫn chạy guard thật (assertWriteAllowed) rồi trả ID giả.
// - Đăng nhập giả: bấm vào là đăng nhập bằng demo@localhost, chỉ nghe ở 127.0.0.1.
// - Rule: rule thật của KidsPlaza (rules/kids/marketing), có sẵn vài plan mẫu ở các trạng thái khác nhau.
// Không đóng gói vào image (Dockerfile chỉ chép src, rules).

import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { createMemoryStore } from '../src/store/memory.js';
import { PATHS, policyVersion, loadLogo, guardConfig } from '../src/config.js';
import { rulePaths, deploymentLabel } from '../src/deployment.js';
import { loadPages, loadAdDefaults, loadAccount } from '../src/pages.js';
import { loadPostAds } from '../src/postads-config.js';
import { loadAgent } from '../src/agent-config.js';
import { loadBudgetSheet, createBudgetLookup, attachBudgets } from '../src/budget.js';
import { assertWriteAllowed } from '../src/guard/index.js';
import { buildPostAdsPlan, startOf } from '../src/core/postads.js';
import { buildSetBudgetPlan, savePlan, approvePlan, rejectPlan } from '../src/core/plans.js';
import { applyPlan } from '../src/core/apply.js';

const PORT = Number(process.env.DEMO_PORT || 8787);
const HOST = '127.0.0.1';
const EMAIL = 'demo@localhost';
const ACCOUNT_ID = '1000000001'; // tài khoản giả, không phải tài khoản thật

const deployment = Object.freeze({ company: 'kids', project: 'demo-local', department: 'marketing', account: 'main' });
const rules = rulePaths(PATHS.rules, deployment);
const account = loadAccount(rules.accountDir);
const pages = loadPages(rules.accountDir);
const postAds = loadPostAds(rules.dir);

const cfg = Object.freeze({
  token: 'demo-khong-phai-token',
  accountId: ACCOUNT_ID,
  actId: `act_${ACCOUNT_ID}`,
  deployment,
  label: deploymentLabel(deployment),
  environment: 'test',
  accountLabel: 'Demo trên máy, dữ liệu giả',
  allowActivate: account.allowActivate,
  allowCreate: account.allowCreate,
  createStatus: account.createStatus,
  accountTracks: account.tracks ?? null,
  agent: loadAgent(rules.dir),
  rules,
  pages,
  adDefaults: loadAdDefaults(rules.accountDir),
  postAds,
  budgetSheetId: '',
  budgetSheet: loadBudgetSheet(rules.dir),
  apiVersion: 'v24.0',
  maxDailyBudget: 2_000_000,
  namePrefix: '[AI]',
  publicUrl: `http://localhost:${PORT}`,
  allowedEmails: [EMAIL],
  planTtlMinutes: 5,
  maxAppliesPerDay: 20,
  policyVersion: policyVersion(rules.dir),
  logo: loadLogo(rules.dir),
  googleClientId: '',
  googleClientSecret: '',
  signingKey: randomBytes(32).toString('hex'),
});

// ---------- Meta giả ----------
const PAGE_ID = pages.list.find((p) => p.id)?.id ?? '1';
const POST = `${PAGE_ID}_100000000000001`;
const start = startOf(Date.now(), postAds.lateStartHour);
const ym = `${start.y}|${postAds.campaignName.months[start.m - 1]}`;
const CAMP_DIAPER = `Engage|KIDS|NAT|Diaper|${ym}|PPE|Category|BimTa|BimTa`;
const CAMP_NUTRITION = `Engage|KIDS|NAT|Nutrition|${ym}|PPE|Category|SuaBot|SuaBot`;

function fakeMeta() {
  const db = {
    120000000000001: { id: '120000000000001', type: 'campaign', name: CAMP_DIAPER, objective: 'OUTCOME_ENGAGEMENT', buying_type: 'AUCTION', special_ad_categories: [], account_id: ACCOUNT_ID, status: 'ACTIVE', effective_status: 'ACTIVE' },
    120000000000002: { id: '120000000000002', type: 'adset', name: 'NAT|All|2244|Broad|Post|AWO|Catalog|TDP|Bobby', account_id: ACCOUNT_ID, status: 'ACTIVE', daily_budget: '100000', campaign_id: '120000000000001', campaign_name: CAMP_DIAPER },
    120000000000003: { id: '120000000000003', type: 'adset', name: 'NOR|All|2244|Broad|Post|PRM|Announcement|Other|HotDeal', account_id: ACCOUNT_ID, status: 'PAUSED', daily_budget: '400000', campaign_id: '120000000000001', campaign_name: CAMP_DIAPER },
  };
  const posts = {
    [POST]: { id: POST, from: { id: PAGE_ID, name: pages.list[0]?.name ?? 'Page' }, is_published: true, created_time: new Date().toISOString(), permalink_url: 'https://example.invalid/post', message: 'Bài viết mẫu cho demo', attachments: { data: [{ media_type: 'photo' }] } },
  };
  let nextId = 130000000000001;
  return {
    async fetchTarget(id) {
      const o = db[String(id)];
      if (!o) throw new Error(`Demo: không có đối tượng ${id}`);
      return structuredClone(o);
    },
    async get(path) {
      if (path === '/120000000000001/insights') return { data: [{ spend: '3200000' }] }; // đã chi giả của camp Diaper
      if (path === `/act_${ACCOUNT_ID}`) return { id: `act_${ACCOUNT_ID}`, name: 'Tài khoản demo (giả)' };
      const p = posts[path.slice(1)];
      if (p) return structuredClone(p);
      return { data: [] };
    },
    async getAll(path) {
      if (path.endsWith('/campaigns')) return Object.values(db).filter((o) => o.type === 'campaign').map((o) => structuredClone(o));
      if (path.endsWith('/ads')) return Object.values(db).filter((o) => o.type === 'ad');
      if (path.endsWith('/adsets')) return Object.values(db).filter((o) => o.type === 'adset' && o.campaign_id === path.split('/')[1]).map((o) => structuredClone(o));
      return [];
    },
    async postGuarded(path, params, { target, force = false, emergency = false, adLink } = {}) {
      assertWriteAllowed({ method: 'POST', path, params, force }, { config: guardConfig(cfg), target, emergency, adLink });
      const id = path.slice(1);
      if (/^act_\d+\/\w+$/.test(id)) return { id: String(nextId++) };
      if (db[id]) Object.assign(db[id], params);
      return { success: true };
    },
  };
}

// ---------- đăng nhập giả: quay thẳng về callback với email demo ----------
const fakeGoogle = {
  authUrl(state, nonce) {
    return `/oauth/google/callback?state=${encodeURIComponent(state)}&code=${encodeURIComponent(`${EMAIL}|${nonce}`)}`;
  },
  async exchange(code) {
    const [email, nonce] = String(code).split('|');
    return { email, emailVerified: true, nonce };
  },
};

// ---------- plan mẫu ----------
/** Demo: gộp nhiều plan thành một (đổi tên $ref để không trùng), xem trang duyệt khi một yêu cầu đụng nhiều campaign. */
function mergePlans(...plans) {
  const out = { ...plans[0], budgets: undefined, description: `Demo: ${plans.length} yêu cầu trong một plan`, ops: [], warnings: [], notes: [] };
  plans.forEach((p, i) => {
    const tag = i ? `_${i + 1}` : '';
    const rename = (v) => (typeof v === 'string' && v.startsWith('$ref:') ? v + tag : v);
    for (const op of p.ops) {
      const params = JSON.parse(JSON.stringify(op.params), (_k, v) => rename(v));
      out.ops.push({ ...op, ...(op.ref ? { ref: op.ref + tag } : {}), params });
    }
    out.warnings.push(...(p.warnings ?? []));
  });
  return out;
}

async function seed(store, client) {
  const by = { requestedBy: EMAIL, via: 'demo' };
  const save = async (plan) => savePlan(store, cfg, await attachBudgets(plan, budget), by);
  const opts = { post: POST, adsetName: 'NAT|All|2244|Broad|Post|AWO|Announcement|Other|HotDeal', noBudgetRowConfirmed: true, budgetLookup: budget };

  const created = [];
  // 1. Chờ duyệt: chưa có camp của tháng => tạo campaign + ad set + creative + ad
  created.push(await save(await buildPostAdsPlan(client, cfg, { ...opts, campaignName: CAMP_NUTRITION, dailyBudget: 400_000 })));
  // 2. Chờ duyệt: camp của tháng đã có => chỉ thêm ad set + ad, có ngày kết thúc
  const end = `${start.y}-${String(start.m).padStart(2, '0')}-${String(new Date(start.y, start.m, 0).getDate()).padStart(2, '0')}`;
  created.push(await save(await buildPostAdsPlan(client, cfg, { ...opts, campaignName: CAMP_DIAPER, endDate: end })));
  // 3. Chờ duyệt: nhiều campaign trong một plan (chỉ để xem cách trang duyệt thụt tầng; tool thật hiện lập từng plan một)
  created.push(await save(mergePlans(
    await buildPostAdsPlan(client, cfg, { ...opts, campaignName: CAMP_NUTRITION, dailyBudget: 400_000 }),
    await buildPostAdsPlan(client, cfg, { ...opts, campaignName: CAMP_DIAPER, adsetName: 'NOR|All|2244|Broad|Post|AWO|Catalog|TDP|Bobby' }),
    await buildSetBudgetPlan(client, cfg, '120000000000003', 480_000)
  )));
  // 3b. Chờ duyệt: một yêu cầu "thêm 2tr ngân sách rồi chạy bài" => một link gồm ô sheet + spending limit + ad set + ad
  const bc = cfg.budgetSheet.budgetColumns;
  const budgetPlan = {
    ops: [{ method: 'SHEET', path: `sheet:${budgetTab}!O2`, params: { tab: budgetTab, row: 2, column: bc.additional, a1: 'O2', old: 1_500_000, new: 3_500_000 }, key: {}, summary: { action: 'Bổ sung', object: 'Dòng 2 "Diaper · BimTa"', field: bc.additional, old: '1.500.000 ₫', new: '3.500.000 ₫', note: '' } }],
    sheet: { tab: budgetTab, month: `${start.y}-${String(start.m).padStart(2, '0')}`, caps: { initial: null, additional: 5_000_000 }, totals: { pool: [10_000_000, 10_000_000], additional: [1_500_000, 3_500_000] } },
    warnings: [],
  };
  created.push(await save(await buildPostAdsPlan(client, cfg, { ...opts, campaignName: CAMP_DIAPER, budgetPlan })));
  // 4. Chờ duyệt: tăng ngân sách ngày
  created.push(await save(await buildSetBudgetPlan(client, cfg, '120000000000002', 120_000)));
  // 5. Đã chạy xong: hạ ngân sách
  const done = await save(await buildSetBudgetPlan(client, cfg, '120000000000003', 200_000));
  await approvePlan(store, done.plan_id, { by: EMAIL, sha256: done.sha256 });
  await applyPlan(store, client, cfg, done.plan_id, { by: EMAIL });
  created.push(done);
  // 6. Bị từ chối
  const rej = await save(await buildSetBudgetPlan(client, cfg, '120000000000002', 110_000));
  await rejectPlan(store, rej.plan_id, { by: EMAIL });
  created.push(rej);
  return created;
}

// File ngân sách giả: chỉ có dòng của camp Diaper, camp Nutrition không có dòng (để xem cả hai trường hợp).
const BUDGET_HEAD = ['platform', 'objective', 'budget_group', 'region', 'category_level_1', 'month', 'optimization', 'track', 'pillar', 'group', 'start_date', 'end_date', 'initial_budget', 'adjusted_budget', 'additional_budget'];
const budgetRow = (name, money) => {
  const p = name.split('|');
  const mm = String(postAds.campaignName.months.indexOf(p[5]) + 1).padStart(2, "0");
  return ['Facebook', p[0], p[1], p[2], p[3], `${p[4]}-${mm}`, p[6], p[7], p[8], p[9], '', '', ...money];
};
const budgetTab = `m${String(start.m).padStart(2, '0')}${start.y}`;
const fakeTabs = { [budgetTab]: [BUDGET_HEAD, budgetRow(CAMP_DIAPER, [12_000_000, -2_000_000, 1_500_000])] };
let budget;

const store = createMemoryStore();
const client = fakeMeta();
budget = createBudgetLookup({ config: loadBudgetSheet(rules.dir), fetchTab: async (tab) => fakeTabs[tab] ?? null, client, actId: `act_${ACCOUNT_ID}` });
const plans = await seed(store, client);
const app = createApp({ cfg, store, client, google: fakeGoogle });
app.listen(PORT, HOST, () => {
  const base = `http://localhost:${PORT}`;
  console.log(`Demo trang duyệt (dữ liệu giả, không gọi Meta / Google): ${base}/approve`);
  console.log('Plan mẫu:');
  for (const p of plans) console.log(`  ${base}/approve/${p.plan_id}  ${p.description.slice(0, 80)}`);
  console.log(`Dừng khẩn cấp: ${base}/halt   ·   Ctrl+C để tắt`);
});
