// Tool MCP cho Claude (docs/02-kien-truc.md mục 5).
// KHÔNG có tool nào để: duyệt plan, bật/tắt kill switch, dừng khẩn cấp, đọc/đổi bí mật, đổi trần, đổi rule.

import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { GuardError, HaltError } from '../guard/index.js';
import { redact } from '../redact.js';
import { resolveRuleText } from '../agent-config.js';
import { report, analyze } from '../report.js';
import { check } from '../check.js';
import { listCampaigns, readPost, getRules, searchLocations } from '../core/readers.js';
import { buildPostAdsBatch } from '../core/postads.js';
import { mergePlans, loadPlansToCombine, cancelMerged } from '../core/combine.js';
import { attachBudgets, readTaxonomy } from '../budget.js';
import { buildSpendCapPlan, addSpendCapsToSheetPlan } from '../core/spendcap.js';
import { reviewCampaignSpend, spendReviewMarkdown } from '../core/spendreview.js';
import { optimizeSpend, optimizeMarkdown, GOALS } from '../core/optimize.js';
import { budgetMarkdown } from '../core/render.js';
import {
  buildSetStatusPlan,
  buildSetBudgetPlan,
  buildSetBudgetsPlan,
  buildRenameCampaignPlan,
  buildCreatePlan,
  loadTemplate,
  savePlan,
} from '../core/plans.js';
import { applyPlan } from '../core/apply.js';
import {
  parseMonthArg,
  budgetOverview,
  budgetReportMarkdown,
  suggestAllocation,
  allocationMarkdown,
  suggestTransfers,
  transfersMarkdown,
  buildBudgetAllocationPlan,
  buildBudgetTransferPlan,
  buildBudgetAdditionalPlan,
} from '../core/budgetsheet.js';
import { planMarkdown } from '../core/render.js';
import { startOfDayVN, formatTimeVN } from '../format.js';

/** Hướng dẫn gửi cho Claude khi kết nối: nêu luôn ngữ cảnh cố định của service để người dùng không phải nói trong chat. */
export function instructions(cfg) {
  const ctx = cfg?.label
    ? `Server này chỉ phục vụ đúng một tài khoản: ${cfg.label}${cfg.accountLabel ? ` (${cfg.accountLabel})` : ''}, môi trường ${cfg.environment ?? 'prod'}. Ngữ cảnh do lúc triển khai cố định, không đổi được qua chat; người dùng không cần nói công ty, phòng ban hay tài khoản.\n`
    : '';
  return `${ctx}Vận hành Meta Ads (VND, 1 đơn vị API = 1 ₫, giờ Asia/Saigon).
Plan chỉ dùng để DUYỆT một thay đổi người dùng muốn làm. Câu hỏi thì trả lời ngay trong chat bằng tool chỉ đọc, đầy đủ số liệu (được dùng bảng), KHÔNG lập plan và KHÔNG bảo người dùng mở link duyệt để xem:
- ngân sách, đã chi, còn lại: read_budget (một campaign), report_budget (cả tháng);
- Campaign spending limit hiện tại: read_budget (limit từng camp cùng dòng) hoặc list_campaigns;
- campaign, ad set, hiệu quả: list_campaigns, report, analyze, review_spend, check;
- bài viết (của Page nào, được chạy không, định dạng): read_post;
- đề xuất, gợi ý (ngân sách đầu tháng, điều chuyển, tối ưu chi tiêu): suggest_budget_allocation, suggest_budget_transfers, optimize_spend; trình bày trong chat, người dùng đồng ý (có thể sửa số) mới lập plan.
Chỉ lập plan khi người dùng yêu cầu làm (chạy bài, bật / tắt, đổi tên, đổi ngân sách, đổi limit…). Tool chỉ đọc không trả được điều người dùng hỏi thì nói rõ thiếu gì, không lập plan để thay.
Quy trình bắt buộc cho MỌI thay đổi:
1. Đọc quy tắc bằng get_rules trước khi lập plan tạo, đổi tên hay đổi ngân sách.
2. Gọi plan_* (không ghi gì lên Meta). Trả lời NGẮN: 1–3 dòng tóm tắt plan làm gì (từ dòng "Thay đổi", tiền có dấu chấm ngàn), nêu rõ mọi cảnh báo ⚠️. KHÔNG dựng bảng hay chép lại chi tiết từng trường: trang duyệt đã hiện đủ.
3. Đưa link duyệt cho người dùng (mỗi lần đề xuất đúng MỘT link; plan gộp bằng plan_combine thì chỉ đưa link của plan gộp; hết hạn sau ${cfg?.planTtlMinutes ?? 5} phút kể từ lúc lập plan; quá hạn thì lập plan mới).
   Link duyệt đặt ở CUỐI CÙNG câu trả lời, riêng một dòng, chép nguyên dòng "👉 LINK DUYỆT …" mà plan trả về (in đậm, chữ hoa);
   không chèn link vào giữa câu, không nhắc link ở chỗ khác, sau dòng đó không viết thêm gì.
   Chỉ NGƯỜI duyệt được, trên trang duyệt (đăng nhập Google). Bạn không duyệt thay được.
   Người duyệt bấm "Duyệt và chạy" thì server gửi lên Meta ngay; bạn KHÔNG cần gọi apply_plan.
4. Khi người dùng quay lại, gọi get_plan để đọc kết quả thật rồi báo lại. Chỉ gọi apply_plan khi người dùng yêu cầu chạy lại
   một plan đã duyệt mà chưa chạy được (ví dụ do dừng khẩn cấp hoặc giới hạn/ngày).
5. Báo kết quả trung thực; dừng giữa chừng thì liệt kê cái đã làm và chưa làm, không tự lập lại.
Người dùng gửi một bài viết để chạy quảng cáo: làm theo quy trình thêm bài trong get_rules: read_post, hỏi những gì rule bắt hỏi,
soạn tên campaign và ad set theo naming, rồi gọi plan_post_ads.
Một yêu cầu = một link duyệt. Cùng yêu cầu vừa đổi ngân sách trong sheet cho dòng của camp vừa chạy bài: truyền budget_change vào plan_post_ads
(ô sheet, spending limit và bài nằm trong cùng plan); không lập plan_budget_* hay plan_spend_cap riêng.
Chỉ đổi ngân sách (không chạy bài): plan_budget_* tự kèm spending limit của các camp liên quan trong cùng link; không lập plan_spend_cap sau đó.
Một lần đề xuất = MỘT link duyệt: nhiều bài thì plan_post_ads với items; nhiều loại thay đổi khác nhau thì lập từng plan_* rồi gộp bằng plan_combine, chỉ đưa link của plan gộp.
Mọi việc làm hết bằng tool của server này, dùng được trọn vẹn trên điện thoại: KHÔNG dùng trình duyệt, máy tính của người dùng hay connector khác
để đọc bài hoặc lấy ID; tool không đọc được thì hỏi người dùng ngay trong chat (chọn bài trong danh sách tool đưa, hoặc gửi ID bài).
Nếu guard từ chối: báo lý do, đề xuất phương án hợp lệ, không tìm cách lách.
Nếu server báo ĐÃ DỪNG KHẨN CẤP: dừng mọi việc và báo người dùng.${cfg?.agent?.instructions ? `\n${cfg.agent.instructions}` : ''}`;
}

/** Nhãn môi trường đầu mọi kết quả tool khi không phải prod, để không nhầm môi trường test với tài khoản thật. */
export function envBanner(cfg) {
  return cfg?.environment && cfg.environment !== 'prod'
    ? `**[${cfg.environment.toUpperCase()}]** Môi trường thử (${cfg.accountLabel ?? cfg.label}), không phải tài khoản thật.\n\n`
    : '';
}
const emailOf = (extra) => extra?.authInfo?.extra?.email ?? null;

const READ = { readOnlyHint: true, openWorldHint: true };
const PLAN = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };

export function createMcpServer({ store, client, cfg, budget = null, sheets = null }) {
  const banner = envBanner(cfg);
  const refs = cfg.agent?.refs ?? {};
  const text = (t) => ({ content: [{ type: 'text', text: banner + resolveRuleText(t, refs) }] });
  const fail = (e) => {
    const prefix = e instanceof HaltError ? '⛔ ' : e instanceof GuardError ? `⛔ GUARD [${e.code}]: ` : 'Lỗi: ';
    return { content: [{ type: 'text', text: banner + redact(resolveRuleText(prefix + (e?.message ?? String(e)), refs)) }], isError: true };
  };
  const run = (fn) => async (args, extra) => {
    try {
      const out = await fn(args ?? {}, extra);
      return text(out);
    } catch (e) {
      return fail(e);
    }
  };
  const server = new McpServer({ name: 'mcp-facebook-ads', version: '1.10.0' }, { instructions: instructions(cfg) });
  // Mô tả chung của tool nằm trong code; phần riêng của business (quy trình, ví dụ theo naming) nối thêm từ agent.json tools.
  const registerTool = (name, def, handler) => {
    const extra = cfg.agent?.tools?.[name];
    return server.registerTool(name, extra ? { ...def, description: `${def.description ?? ''} ${extra}`.trim() } : def, handler);
  };

  async function assertNotHalted() {
    const h = await store.getHalt();
    if (h?.on) throw new HaltError(`ĐÃ DỪNG KHẨN CẤP (bật bởi ${h.by ?? '?'} lúc ${formatTimeVN(h.at)}). Không lập plan, không apply. Chỉ con người tắt được trên trang /halt.`);
  }
  async function saveAndShow(plan, extra) {
    await attachBudgets(plan, budget); // ngân sách từ file ngân sách cho mọi campaign plan đụng tới (plan_post_ads đã tự gắn)
    const rec = await savePlan(store, cfg, plan, { requestedBy: emailOf(extra) });
    return planMarkdown(rec, cfg);
  }

  registerTool(
    'get_rules',
    {
      title: 'Đọc quy tắc set ads',
      description: 'Đọc quy tắc của business (đặt tên, campaign, ad set, ad, taxonomy, policy). Không có topic: trả README và danh sách chủ đề.',
      inputSchema: { topic: z.string().optional().describe('Ví dụ: naming-convention, campaign, adset, ad, taxonomy-san-pham, policy.json') },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    run(async ({ topic }) => getRules(cfg.rules, topic))
  );

  registerTool(
    'get_status',
    { title: 'Trạng thái server', description: 'Kill switch, số plan đã apply hôm nay, giới hạn, phiên bản bộ rule.', annotations: { readOnlyHint: true, openWorldHint: false } },
    run(async () => {
      const h = await store.getHalt();
      const n = await store.countApplyStartsSince(startOfDayVN());
      return [
        `Dừng khẩn cấp: ${h?.on ? `**ĐANG BẬT** (bởi ${h.by ?? '?'} lúc ${formatTimeVN(h.at)}${h.reason ? `, lý do: ${h.reason}` : ''})` : 'tắt'}`,
        `Plan đã apply hôm nay: ${n}/${cfg.maxAppliesPerDay}`,
        `Ngữ cảnh: ${cfg.label} (${cfg.environment}) · bộ rule: ${cfg.policyVersion} · link duyệt hết hạn sau ${cfg.planTtlMinutes} phút`,
      ].join('\n');
    })
  );

  registerTool(
    'check',
    { title: 'Kiểm tra quyền token', description: 'Kiểm tra quyền của token Meta và tài khoản quảng cáo. Báo đỏ nếu quyền nguy hiểm.', annotations: READ },
    run(async () => (await check(client, cfg)).text)
  );

  const rangeShape = {
    days: z.number().int().min(1).max(90).optional().describe('Số ngày gần nhất, không gồm hôm nay (mặc định 7)'),
    since: z.string().optional().describe('YYYY-MM-DD, đi cùng until'),
    until: z.string().optional().describe('YYYY-MM-DD'),
    result: z.string().optional().describe('action_type tính là kết quả (mặc định tin nhắn bắt đầu)'),
  };
  registerTool(
    'report',
    {
      title: 'Báo cáo hiệu quả',
      description: 'Báo cáo chi tiêu, hiển thị, tiếp cận, tần suất, CTR, CPM, kết quả theo campaign / ad set / ad.',
      inputSchema: { level: z.enum(['campaign', 'adset', 'ad']).optional(), ...rangeShape },
      annotations: READ,
    },
    run(async (a) => report(client, cfg, a))
  );
  registerTool(
    'analyze',
    { title: 'Phân tích', description: 'Chỉ ra campaign đắt và nhóm có tần suất ≥ 3.0, kèm gợi ý.', inputSchema: rangeShape, annotations: READ },
    run(async (a) => analyze(client, cfg, a))
  );

  registerTool(
    'list_campaigns',
    {
      title: 'Liệt kê campaign',
      description: 'Liệt kê campaign của tài khoản, kèm track đọc từ tên và Campaign spending limit hiện tại. Người dùng hỏi limit hiện tại: dùng tool này hoặc read_budget, KHÔNG lập plan chỉ để xem limit.',
      inputSchema: {
        status: z.enum(['ACTIVE', 'PAUSED', 'ALL']).optional().describe('Mặc định ACTIVE'),
        name_contains: z.string().optional(),
        track: z.string().optional().describe('Thành phần track trong tên campaign'),
      },
      annotations: READ,
    },
    run(async (a) => listCampaigns(client, cfg, { status: a.status ?? 'ACTIVE', nameContains: a.name_contains, track: a.track }))
  );

  registerTool(
    'read_post',
    {
      title: 'Đọc bài viết',
      description:
        'Đọc bài viết: thuộc Page nào trong pages.json, còn công khai không, định dạng gì, object_story_id. ' +
        'Đưa thêm campaign_id (hoặc track) thì kết luận bài có được chạy cho camp đó không (Page phải được phép cho track). ' +
        'Gọi trước khi lập plan tạo ad từ bài; KHÔNG ĐƯỢC CHẠY thì không lập plan. Lập plan_post_ads bằng đúng object_story_id read_post trả về, không tự ghép từ số trong link. ' +
        'Nhận mọi dạng link: /posts/<số>, pfbid, link chia sẻ từ app điện thoại (facebook.com/share/…), reel, video. Không đọc được thì làm theo hướng dẫn trong lỗi (hỏi người dùng chọn bài hoặc gửi ID); KHÔNG mở trình duyệt, không nhờ máy tính của người dùng: người dùng có thể đang dùng điện thoại. ' +
        'Có thể kèm gợi ý track khi bài chỉ nhắc một sản phẩm có ngân sách riêng trong tháng: chỉ dùng khi người dùng không nói rõ track, hỏi lại người dùng trước khi theo.',
      inputSchema: {
        post: z.string().describe('Link bài (facebook.com/.../posts/<số>), link reel / video (server tự tra ra ID bài chứa video, số trong link reel là video ID không phải ID bài) hoặc ID <page>_<post> hoặc ID bài'),
        campaign_id: z.string().regex(/^\d+$/).optional().describe('Campaign sẽ chạy bài (ưu tiên hơn track)'),
        track: z.string().regex(/^[A-Za-z0-9]+$/).optional().describe('Thành phần track trong tên campaign sẽ chạy, khi chưa có campaign'),
      },
      annotations: READ,
    },
    run(async ({ post, campaign_id, track }) => readPost(client, cfg, post, { campaignId: campaign_id, track, budget }))
  );

  registerTool(
    'search_locations',
    {
      title: 'Tra mã tỉnh / thành của Meta',
      description:
        'Tra mã region (key) của một tỉnh / thành trên Meta để điền vào post-ads.json. Chỉ đọc, không đổi gì. ' +
        'Kết quả chỉ là gợi ý: đưa bảng cho người dùng xác nhận, không tự ghi vào rule.',
      inputSchema: {
        query: z.string().min(1).max(80).describe('Tên tỉnh / thành, ví dụ Hanoi, Ho Chi Minh City, Dong Nai'),
        country_code: z.string().regex(/^[A-Z]{2}$/).optional().describe('Mặc định theo post-ads.json'),
      },
      annotations: READ,
    },
    run(async ({ query, country_code }) => searchLocations(client, cfg, query, { countryCode: country_code }))
  );

  registerTool(
    'review_spend',
    {
      title: 'Xem chi tiêu campaign và gợi ý chỉnh ngân sách',
      description:
        'Xem chi tiêu trong tháng của từng ad set trong một campaign và gợi ý chỉnh ngân sách ngày theo budget_suggestion của rule: ' +
        'so với một bài chạy mức chuẩn từ ngày 1; CHỈ giữ hoặc hạ dần từng bậc, không bao giờ gợi ý tăng (bài tụt ở mức chuẩn chỉ ghi chú); post có ngày dừng thì chỉ hạ khi dự kiến vượt mức tối đa; ' +
        'ghi rõ ad set nào chưa đổi được do chưa đủ số giờ tối thiểu. Chỉ đọc, KHÔNG lập plan. Trình bày bảng gợi ý; người dùng đồng ý thì mới gọi plan_set_budget cho từng ad set. ' +
        'Không biết ID thì tìm bằng list_campaigns (name_contains).',
      inputSchema: { campaign_id: z.string().regex(/^\d+$/) },
      annotations: READ,
    },
    run(async ({ campaign_id }) => spendReviewMarkdown(await reviewCampaignSpend(client, cfg, store, campaign_id), cfg.postAds.budgetSuggestion))
  );

  const filterKeys = cfg.budgetSheet ? cfg.budgetSheet.match.map((x) => x.column) : [];
  registerTool(
    'optimize_spend',
    {
      title: 'Tối ưu chi tiêu quảng cáo',
      description:
        'Tối ưu ngân sách ngày các bài đang chạy: mỗi bài bám một bài lý tưởng chạy mức chuẩn từ ngày 1 (giống nhau cho mọi camp, mọi track), chỉ giữ hoặc hạ dần từng bậc, không tăng, ít lần đổi nhất (barem budget_suggestion của rule). ' +
        'Không nêu camp hay thành phần tên thì quét mọi camp đang chạy của tháng thuộc các track agent được làm. ' +
        'Bài không tiêu hết ngân sách hay dòng ngân sách dự kiến vượt tổng: chỉ cảnh báo kèm gợi ý điều chuyển, không chặn. ' +
        'Chỉ đọc, KHÔNG lập plan. Trình bày gọn; người dùng đồng ý thì gọi plan_set_budget với items (một plan cho mọi ad set).' +
        (filterKeys.length ? ` Lọc theo thành phần tên campaign: ${filterKeys.join(', ')}.` : ''),
      inputSchema: {
        goal: z.enum(GOALS).optional().describe('Mục tiêu tối ưu; hiện chỉ có spend (mặc định)'),
        campaign_id: z.string().regex(/^\d+$/).optional().describe('Chỉ một campaign'),
        filters: z.record(z.string(), z.string()).optional().describe('Ví dụ { "category_level_1": "Nutrition" }'),
      },
      annotations: READ,
    },
    run(async ({ goal, campaign_id, filters }) => optimizeMarkdown(cfg, await optimizeSpend({ client, cfg, store, sheets, goal: goal ?? 'spend', campaignId: campaign_id ?? null, filters: filters ?? {} })))
  );

  registerTool(
    'read_budget',
    {
      title: 'Đọc dòng ngân sách của campaign',
      description:
        'Tìm dòng ngân sách của một campaign trong file ngân sách (khớp theo các thành phần tên campaign) và trả ngân sách tổng = initial + adjusted + additional, ' +
        'số đã chi trong tháng (nếu có campaign_id) và còn lại, kèm Campaign spending limit hiện tại và số đã chi của từng camp cùng dòng. Chỉ đọc. ' +
        'Người dùng hỏi limit hiện tại: dùng tool này (hoặc list_campaigns), trả lời ngay trong chat, KHÔNG lập plan chỉ để xem limit.',
      inputSchema: {
        campaign_name: z.string().min(1).max(400).describe('Tên campaign đầy đủ theo naming'),
        campaign_id: z.string().regex(/^\d+$/).optional().describe('Campaign đã có trên Meta, để tính số đã chi'),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    run(async ({ campaign_name, campaign_id }) => budgetMarkdown(budget ? await budget(campaign_name, { campaignIds: campaign_id ? [campaign_id] : [] }) : { campaign: campaign_name, found: false, reason: 'unavailable', detail: 'Chưa cấu hình file ngân sách (thiếu secret ID sheet hoặc budget-sheet.json).' }))
  );

  // ---------- quản lý ngân sách trong sheet (mục manage của budget-sheet.json) ----------
  const sheetIO = () => {
    if (!sheets || !cfg.budgetSheet?.manage) throw new Error('Chưa cấu hình quản lý ngân sách (secret ID sheet và mục manage của budget-sheet.json).');
    return sheets;
  };
  const monthArg = z.string().regex(/^\d{4}-\d{1,2}$/).optional().describe('Tháng dạng YYYY-MM; bỏ trống = tháng hiện tại (giờ VN)');
  const rowAmounts = z.array(z.object({ row: z.number().int().min(2), amount: z.number().int().positive() })).min(1).max(200);
  const transferList = z.array(z.object({ from_row: z.number().int().min(2).optional(), to_row: z.number().int().min(2), amount: z.number().int().positive() })).min(1).max(100);
  // Thay đổi ngân sách sheet đi kèm một plan Meta (cùng yêu cầu, một link duyệt): dựng bằng đúng builder của plan_budget_*.
  const buildBudgetChange = async ({ month, additional, transfers, allocation }) => {
    const kinds = [additional, transfers, allocation].filter(Boolean);
    if (kinds.length !== 1) throw new Error('budget_change cần đúng một trong additional / transfers / allocation.');
    const read = sheetIO().read;
    if (additional) return buildBudgetAdditionalPlan({ read, cfg, month, items: additional });
    if (transfers) return buildBudgetTransferPlan({ read, client, cfg, month, transfers });
    return buildBudgetAllocationPlan({ read, cfg, month, items: allocation });
  };
  // Plan ngân sách sheet kèm luôn spend_cap của các camp thuộc dòng bị đổi (một yêu cầu = một link).
  const withCaps = (plan) => addSpendCapsToSheetPlan(plan, { client, cfg, budgetLookup: budget });
  const SPEND_CAP_TOO = ' Plan tự kèm đổi Campaign spending limit của các camp thuộc dòng bị đổi theo tổng mới (ghi sheet trước rồi gửi Meta, một link): không lập plan_spend_cap riêng. Limit mới phải ≥ số đã chi + mức tối thiểu; plan cảnh báo số cần thêm thì báo người dùng, Meta vẫn từ chối thì thôi.';
  // Các tham số của MỘT bài (plan_post_ads): dùng cho bài đơn ở ngoài và cho từng phần tử của items.
  const POST_ITEM = {
    post: z.string().describe('Link bài hoặc ID <page>_<post>'),
    adset_id: z.string().regex(/^\d+$/).optional().describe('Chỉ khi gắn bài vào ad set có sẵn chưa có ad nào (người dùng yêu cầu, thường sau plan dừng giữa chừng); khi có thì bỏ mọi tham số khác trừ post'),
    campaign_name: z.string().min(1).max(400).optional().describe('Tên campaign đầy đủ theo naming (bắt buộc khi không có adset_id)'),
    adset_name: z.string().min(1).max(400).optional().describe('Tên ad set đầy đủ theo naming; thành phần location quyết định tỉnh được chọn. Mặc định location = region của campaign; người dùng nói bài chạy vùng hẹp hơn nằm trong region (ví dụ camp cả nước, bài chạy một miền) thì ghi location theo người dùng, không theo camp'),
    campaign_id: z.string().regex(/^\d+$/).optional().describe('Chỉ khi có nhiều campaign trùng tên và người dùng đã chọn'),
    advantage_audience: z.boolean().optional().describe('Chỉ khi người dùng nói rõ bật (true) hoặc tắt Advantage+ audience; bỏ trống => mặc định của rule (tắt)'),
    placements: z
      .object({
        publisher_platforms: z.array(z.enum(['facebook', 'instagram', 'messenger', 'audience_network'])).min(1),
        facebook_positions: z.array(z.string()).optional(),
        instagram_positions: z.array(z.string()).optional(),
        messenger_positions: z.array(z.string()).optional(),
        audience_network_positions: z.array(z.string()).optional(),
      })
      .optional()
      .describe('Chỉ khi người dùng bảo tắt Advantage+ placements và nêu vị trí muốn chạy; bỏ trống => Advantage+ placements (mặc định)'),
    track_by_user: z.boolean().optional().describe('true khi người dùng đã nói rõ track (không nhắc gợi ý track trong plan)'),
    objective_by_user: z.boolean().optional().describe('Chỉ khi người dùng nói rõ chọn camp khác mặc định theo định dạng bài (objective_by_format của rule)'),
    new_campaign: z.boolean().optional().describe('Chỉ khi người dùng nói rõ muốn tạo THÊM một campaign cùng tên dù đã có: hai camp chia spend_cap theo ngân sách tổng'),
    daily_budget_vnd: z.union([z.number().int().positive(), z.string()]).optional().describe('Ngân sách ngày của ad set. Chỉ truyền khi người dùng nêu số; bỏ trống thì tool gợi ý theo budget_suggestion của rule'),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Chỉ khi người dùng nêu ngày kết thúc (bài khuyến mại kết thúc trước cuối tháng): YYYY-MM-DD giờ VN, ad set dừng 23:59 ngày đó. Không nêu thì bỏ trống, không hỏi'),
    no_budget_row_confirmed: z.boolean().optional().describe('Người dùng đã đồng ý rõ ràng tạo khi không có dòng ngân sách'),
    last_day_confirmed: z.boolean().optional().describe('Bài có ngày dừng chỉ còn chạy đúng ngày cuối: người dùng đã đồng ý rõ ràng vẫn set'),
    live: z
      .object({
        lifetime_budget_vnd: z.union([z.number().int().positive(), z.string()]).describe('Ngân sách trọn đời của ad set live, người dùng nêu'),
        end_time: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/).describe('Giờ kết thúc "YYYY-MM-DD HH:mm" giờ VN, người dùng nêu; không nêu thì hỏi'),
      })
      .optional()
      .describe('Chỉ khi chạy một phiên live (mục live của rule); bỏ daily_budget_vnd, end_date, campaign_id, new_campaign'),
  };
  const SHEET_SCOPE = 'Chỉ dòng của nền tảng và nhóm ngân sách service quản lý; không bao giờ đụng nền tảng khác, không thêm / xoá dòng.';

  registerTool(
    'report_budget',
    {
      title: 'Báo cáo ngân sách theo sheet',
      description: `Báo cáo ngân sách của tháng từ file ngân sách: trần, đã phân bổ, chưa phân bổ, từng dòng tổng / đã chi trên Meta / còn / dự kiến cuối tháng / số bài đang chạy. Chỉ đọc. ${SHEET_SCOPE} Thiếu tab tháng hay trần thì báo nhắc (không chặn).`,
      inputSchema: { month: monthArg, filter: z.string().max(100).optional().describe('Lọc dòng theo chữ trong nhãn (ví dụ tên ngành hay vùng)') },
      annotations: READ,
    },
    run(async ({ month, filter }) => budgetReportMarkdown(cfg, await budgetOverview({ read: sheetIO().read, client, cfg, ym: parseMonthArg(month) }), { filter }))
  );

  registerTool(
    'suggest_budget_allocation',
    {
      title: 'Gợi ý phân bổ ngân sách đầu tháng',
      description: `Gợi ý số tiền initial cho các dòng còn trống của tháng theo MỨC ĐÃ PHÂN BỔ của tháng gần nhất (không chia theo tỷ trọng chi): chi thực tế không lệch nhiều thì giữ nguyên mức, lệch nhiều thì hạ theo số đã chi; số làm tròn theo mức hợp lệ của rule (plan phân bổ có số khác bị chặn). Mặc định chỉ gợi ý nhóm hạng mục tháng nào cũng chạy theo rule; hạng mục khác dùng phần để dư. Không chia hết trần: phần còn lại để dư cho phát sinh. Dòng tháng trước bằng 0 hoặc không chi thì không gợi ý; dòng mới thì người dùng tự nhập. Chỉ đọc, KHÔNG lập plan. Trình bày gọn; người dùng đồng ý (có thể sửa số) thì gọi plan_budget_allocation. ${SHEET_SCOPE}`,
      inputSchema: {
        month: monthArg,
        reserve_pct: z.number().int().min(0).max(90).optional().describe('Chỉ khi người dùng nêu: mức tối thiểu (% phần trần chưa phân bổ) để dư cho phát sinh, dưới mức này thì cảnh báo; bỏ trống = mặc định của rule'),
        all_tracks: z.boolean().optional().describe('true chỉ khi người dùng yêu cầu phân bổ cả các hạng mục ngoài nhóm mặc định của rule (ví dụ Shopping Funnel, Promotion); bỏ trống = chỉ nhóm mặc định'),
        use_spend: z.boolean().optional().describe('false khi người dùng muốn giữ nguyên mức tháng trước mọi dòng, không kiểm tra chi thực tế; bỏ trống = có kiểm tra'),
      },
      annotations: READ,
    },
    run(async ({ month, reserve_pct, use_spend, all_tracks }) => allocationMarkdown(cfg, await suggestAllocation({ read: sheetIO().read, client, cfg, ym: parseMonthArg(month), reservePct: reserve_pct, useSpend: use_spend ?? true, allTracks: all_tracks ?? false })))
  );

  registerTool(
    'suggest_budget_transfers',
    {
      title: 'Gợi ý điều chuyển ngân sách trong tháng',
      description: `Gợi ý điều chuyển giữa các dòng theo tình hình thực tế: dòng dự kiến chi thiếu (tốc độ chi gần đây, ngân sách ngày đang chạy) nhận từ dòng dự kiến dư (ưu tiên dòng không còn bài chạy) hoặc phần trần chưa phân bổ. Chỉ đọc, KHÔNG lập plan. Người dùng đồng ý thì gọi plan_budget_transfer. ${SHEET_SCOPE}`,
      inputSchema: { month: monthArg },
      annotations: READ,
    },
    run(async ({ month }) => {
      const ov = await budgetOverview({ read: sheetIO().read, client, cfg, ym: parseMonthArg(month) });
      return transfersMarkdown(cfg, ov, suggestTransfers(cfg, ov));
    })
  );

  registerTool(
    'read_taxonomy',
    {
      title: 'Tra bảng phân loại sản phẩm',
      description: 'Tra bảng phân loại sản phẩm 3 cấp (ngành, nhóm, pillar, mã ad thực tế, mã chi tiết) trong file ngân sách theo tên sản phẩm, mã hay pillar. Chỉ đọc. Dùng khi đặt tên campaign / ad set (pillar, content).',
      inputSchema: { query: z.string().max(100).optional().describe('Ví dụ: tã, sữa bột, DPR, AnDam; bỏ trống = số nhóm theo ngành') },
      annotations: READ,
    },
    run(async ({ query }) => readTaxonomy(sheetIO().read, cfg.budgetSheet, { query }))
  );

  registerTool(
    'plan_budget_allocation',
    {
      title: 'Lập plan phân bổ ngân sách đầu tháng',
      description: `Lập plan ghi initial vào các dòng còn trống (ô trống hoặc 0) của tháng hiện tại hoặc tháng sau; tổng không vượt trần initial (trần chưa khai báo thì chỉ cảnh báo). Không ghi gì cho tới khi người duyệt; lúc chạy server đọc lại sheet, ô nào đổi thì dừng. ${SHEET_SCOPE}${SPEND_CAP_TOO}`,
      inputSchema: { month: monthArg, items: rowAmounts.describe('[{ row: số dòng trong tab, amount: VNĐ }]') },
      annotations: PLAN,
    },
    run(async ({ month, items }, extra) => {
      await assertNotHalted();
      return saveAndShow(await withCaps(await buildBudgetAllocationPlan({ read: sheetIO().read, cfg, month, items })), extra);
    })
  );

  registerTool(
    'plan_budget_transfer',
    {
      title: 'Lập plan điều chuyển ngân sách',
      description: `Lập plan điều chuyển ngân sách giữa các dòng (ghi cột adjusted): mỗi khoản trừ dòng nguồn, cộng dòng đích; bỏ from_row = lấy từ phần trần initial chưa phân bổ. Dòng nguồn không được xuống dưới số đã chi. Chỉ tháng hiện tại hoặc tháng sau. ${SHEET_SCOPE}${SPEND_CAP_TOO}`,
      inputSchema: {
        month: monthArg,
        transfers: transferList,
      },
      annotations: PLAN,
    },
    run(async ({ month, transfers }, extra) => {
      await assertNotHalted();
      return saveAndShow(await withCaps(await buildBudgetTransferPlan({ read: sheetIO().read, client, cfg, month, transfers })), extra);
    })
  );

  registerTool(
    'plan_budget_additional',
    {
      title: 'Lập plan chia khoản ngân sách xin thêm',
      description: `Lập plan cộng thêm vào cột additional của các dòng (khoản xin thêm giữa tháng, ngoài trần initial); tổng additional không vượt tổng các dòng trần additional (chưa có thì chỉ cảnh báo, nhắc người dùng ghi khoản xin thêm vào tab trần). ${SHEET_SCOPE}${SPEND_CAP_TOO}`,
      inputSchema: { month: monthArg, items: rowAmounts.describe('[{ row, amount: số cộng thêm VNĐ }]') },
      annotations: PLAN,
    },
    run(async ({ month, items }, extra) => {
      await assertNotHalted();
      return saveAndShow(await withCaps(await buildBudgetAdditionalPlan({ read: sheetIO().read, cfg, month, items })), extra);
    })
  );

  registerTool(
    'plan_post_ads',
    {
      title: 'Lập plan chạy quảng cáo từ bài viết có sẵn',
      description:
        'Lập plan chạy một bài viết có sẵn: campaign trùng tên đã có (tính cả camp đang tắt) thì thêm 1 ad set + 1 ad vào đó, ' +
        `chưa có thì tạo campaign + 1 ad set + 1 ad. Trạng thái khi tạo theo tài khoản: ${cfg.createStatus === 'ACTIVE' ? 'ACTIVE, duyệt xong là chạy ngay (camp có sẵn đang tắt thì vẫn giữ tắt, plan cảnh báo)' : 'PAUSED, bật bằng plan_set_status'}; ad và creative tên cố định. Không ghi gì lên Meta, trả bảng và link duyệt. ` +
        'Trước khi gọi: get_rules, read_post, soạn campaign_name và adset_name đúng naming (tên campaign ghi tháng bắt đầu chạy), hỏi người dùng những gì rule bắt hỏi. ' +
        'Tool tự tìm dòng ngân sách (có thể xem trước bằng read_budget). Không tìm được dòng: phải hỏi người dùng có chắc chắn tạo không, DỪNG chờ câu trả lời, chỉ đặt no_budget_row_confirmed = true khi người dùng trả lời đồng ý rõ ràng trong tin nhắn sau câu hỏi; không tự suy ra từ lệnh "chạy bài này". ' +
        'Có nhiều campaign trùng tên thì hỏi người dùng rồi truyền campaign_id. ' +
        'Bài có ngày dừng mà chỉ còn chạy đúng ngày cuối: tool dừng, hỏi người dùng có chắc chắn set không, chỉ đặt last_day_confirmed = true khi người dùng đồng ý rõ ràng. ' +
        'Phiên live (khi rule có mục live trong post-ads.json): truyền live; luôn tạo camp mới 1-1-1 kể cả khi đã có camp live trùng tên, ngân sách trọn đời kèm giờ kết thúc, chạy ngay, không spend_cap; tên camp và format ad set theo mục live của rule. Người dùng không nêu giờ kết thúc hoặc ngân sách thì PHẢI hỏi, không tự đoán. ' +
        'Tool tự đặt Campaign spending limit: camp mới (hoặc camp mới nhất) nhận ngân sách tổng trừ phần các camp khác cùng dòng (camp đang bật tính theo spend_cap, camp đang tắt tính theo số đã chi); dưới mức tối thiểu thì để trống và cảnh báo, không chặn. ' +
        'Gắn bài vào ad set CÓ SẴN chưa có ad (ví dụ plan trước dừng giữa chừng sau khi tạo ad set, get_plan cho biết ID ad set đã tạo): truyền adset_id và post, bỏ campaign_name, adset_name và các tham số khác; chỉ tạo creative + ad, ad set giữ nguyên. Ad set đã có ad thì tool từ chối.',
      inputSchema: {
        ...POST_ITEM,
        post: z.string().optional().describe('Link bài hoặc ID <page>_<post> (một bài). Nhiều bài trong cùng một đề xuất thì dùng items'),
        items: z
          .array(z.object(POST_ITEM))
          .min(2)
          .max(20)
          .optional()
          .describe('Nhiều bài trong CÙNG một đề xuất (mỗi phần tử như một bài: post, campaign_name, adset_name… hoặc post + adset_id): tất cả vào MỘT plan, một link duyệt. Bỏ các tham số một bài ở ngoài; budget_change vẫn để ở ngoài, dùng chung'),
        budget_change: z
          .object({
            month: monthArg,
            additional: rowAmounts.optional().describe('Như plan_budget_additional: [{ row, amount }] cộng thêm vào cột additional'),
            transfers: transferList.optional().describe('Như plan_budget_transfer: [{ from_row?, to_row, amount }] ghi cột adjusted'),
            allocation: rowAmounts.optional().describe('Như plan_budget_allocation: [{ row, amount }] ghi initial cho dòng còn trống'),
          })
          .optional()
          .describe('Chỉ khi CÙNG đề xuất có đổi ngân sách trong sheet (ví dụ "thêm 5tr rồi chạy bài", kể cả dòng không có bài nào trong đề xuất): đúng một trong additional / transfers / allocation. Ô sheet nằm luôn trong plan này, một link duyệt: server ghi sheet trước rồi mới gửi Meta; spending limit tính theo tổng sau khi ghi. KHÔNG lập plan_budget_* hay plan_spend_cap riêng cho cùng yêu cầu. Số phải đủ lớn để limit mới ≥ số đã chi + mức tối thiểu; plan cảnh báo số cần thêm thì báo người dùng, Meta vẫn từ chối thì thôi'),
      },
      annotations: PLAN,
    },
    run(async (a, extra) => {
      await assertNotHalted();
      const single = Object.fromEntries(Object.keys(POST_ITEM).filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));
      if (a.items && Object.keys(single).length) throw new Error(`Dùng items thì bỏ các tham số một bài ở ngoài (${Object.keys(single).join(', ')}).`);
      const list = a.items ?? [single];
      if (!list[0]?.post) throw new Error('Thiếu post (hoặc items).');
      const names = list.filter((x) => !x.adset_id).map((x) => x.campaign_name);
      if (list.some((x) => x.new_campaign) && list.length > 1 && new Set(names).size < names.length) throw new Error('new_campaign (tạo thêm camp cùng tên) không đi chung với bài khác cùng tên campaign trong một đề xuất: tách bài đó ra.');
      const items = list.map((x, i) => {
        const where = list.length > 1 ? `Bài ${i + 1}: ` : '';
        if (x.adset_id) {
          const extraArgs = Object.keys(x).filter((k) => !['post', 'adset_id'].includes(k) && x[k] !== undefined);
          if (extraArgs.length) throw new Error(`${where}gắn bài vào ad set có sẵn chỉ nhận post và adset_id (bỏ ${extraArgs.join(', ')}): ad set giữ nguyên cài đặt.`);
          return { post: x.post, adsetId: x.adset_id };
        }
        if (!x.campaign_name || !x.adset_name) throw new Error(`${where}thiếu campaign_name hoặc adset_name (chỉ bỏ được khi gắn bài vào ad set có sẵn bằng adset_id).`);
        return {
          post: x.post,
          campaignName: x.campaign_name,
          adsetName: x.adset_name,
          campaignId: x.campaign_id,
          newCampaign: x.new_campaign === true,
          objectiveByUser: x.objective_by_user === true,
          trackByUser: x.track_by_user === true,
          advantageAudience: x.advantage_audience,
          placements: x.placements,
          dailyBudget: x.daily_budget_vnd,
          endDate: x.end_date,
          noBudgetRowConfirmed: x.no_budget_row_confirmed === true,
          lastDayConfirmed: x.last_day_confirmed === true,
          live: x.live ? { lifetimeBudget: x.live.lifetime_budget_vnd, endTime: x.live.end_time } : undefined,
        };
      });
      if (a.budget_change && items.every((x) => x.adsetId)) throw new Error('budget_change chỉ đi cùng bài tạo ad set mới; chỉ đổi ngân sách thì dùng plan_budget_*.');
      const budgetPlan = a.budget_change ? await buildBudgetChange(a.budget_change) : undefined;
      const plan = await buildPostAdsBatch(client, cfg, items, { budgetPlan, budgetLookup: budget });
      return saveAndShow(plan, extra);
    })
  );

  registerTool(
    'plan_combine',
    {
      title: 'Gộp các plan của cùng một đề xuất thành một link',
      description:
        'Một lần đề xuất = MỘT link duyệt. Đề xuất có nhiều loại thay đổi mà một tool plan_* không làm hết (ví dụ chạy bài + tắt camp khác + đổi ngân sách ngày): ' +
        'lập từng plan_* như bình thường (KHÔNG đưa link của chúng cho người dùng), rồi gọi tool này với mọi plan_id; chỉ đưa link của plan gộp. ' +
        'Plan cũ bị huỷ, link cũ không dùng được. Ô sheet ghi trước, rồi thao tác Meta theo thứ tự plan_ids. Trùng lặp được gộp; mâu thuẫn (cùng ô hoặc cùng trường hai giá trị) thì từ chối, khi đó lập lại một plan đúng. ' +
        'Chạy nhiều bài và đổi ngân sách sheet thì dùng thẳng plan_post_ads với items và budget_change, không cần gộp. Chỉ gộp plan đang chờ duyệt.',
      inputSchema: { plan_ids: z.array(z.string()).min(2).max(20).describe('plan_id của các plan cần gộp, theo thứ tự muốn chạy') },
      annotations: PLAN,
    },
    run(async ({ plan_ids }, extra) => {
      await assertNotHalted();
      const parts = await loadPlansToCombine(store, plan_ids);
      const merged = mergePlans(cfg, parts, { description: `Gộp ${parts.length} plan: ${parts.map((p) => p.description).join(' · ')}` });
      const rec = await savePlan(store, cfg, merged, { requestedBy: emailOf(extra) });
      await cancelMerged(store, parts.map((p) => p.plan_id), rec.plan_id);
      return planMarkdown(rec, cfg);
    })
  );

  registerTool(
    'plan_set_status',
    {
      title: 'Lập plan bật/tắt',
      description: 'Lập plan bật (ACTIVE) hoặc tắt (PAUSED) campaign/ad set/ad. Không ghi gì lên Meta. Trả bảng và link duyệt.',
      inputSchema: { status: z.enum(['ACTIVE', 'PAUSED']), ids: z.array(z.string().regex(/^\d+$/)).min(1).max(50) },
      annotations: PLAN,
    },
    run(async ({ status, ids }, extra) => {
      await assertNotHalted();
      return saveAndShow(await buildSetStatusPlan(client, cfg, status, ids), extra);
    })
  );

  registerTool(
    'plan_set_budget',
    {
      title: 'Lập plan đổi ngân sách ngày',
      description:
        'Lập plan đổi ngân sách NGÀY của một hoặc nhiều ad set (VNĐ, số nguyên) trong MỘT plan, một link duyệt: một ad set thì truyền adset_id + amount_vnd, nhiều ad set (ví dụ sau optimize_spend) thì truyền items. ' +
        'Không giới hạn bước tăng; chỉ bị trần ngân sách ngày của tài khoản. ' +
        'Ad set mới tạo hoặc agent vừa đổi ngân sách chưa đủ số giờ tối thiểu của rule (min_change_hours) thì bị từ chối; ' +
        'chỉ đặt allow_within_min_hours = true khi người dùng yêu cầu rõ đổi sớm cho đúng ad set này. Không ghi gì lên Meta.',
      inputSchema: {
        adset_id: z.string().regex(/^\d+$/).optional(),
        amount_vnd: z.union([z.number().int().positive(), z.string()]).optional().describe('Ví dụ 600000 hoặc "600.000"'),
        allow_within_min_hours: z.boolean().optional().describe('Chỉ khi người dùng yêu cầu rõ đổi ngân sách sớm cho đúng ad set này'),
        items: z
          .array(z.object({ adset_id: z.string().regex(/^\d+$/), amount_vnd: z.union([z.number().int().positive(), z.string()]), allow_within_min_hours: z.boolean().optional() }))
          .min(1)
          .max(50)
          .optional()
          .describe('Nhiều ad set trong một plan; khi có thì bỏ adset_id / amount_vnd'),
      },
      annotations: PLAN,
    },
    run(async ({ adset_id, amount_vnd, allow_within_min_hours, items }, extra) => {
      await assertNotHalted();
      if (items) {
        if (adset_id || amount_vnd !== undefined) throw new Error('Truyền items hoặc adset_id + amount_vnd, không cả hai.');
        return saveAndShow(await buildSetBudgetsPlan(client, cfg, items, { store }), extra);
      }
      if (!adset_id || amount_vnd === undefined) throw new Error('Thiếu adset_id và amount_vnd (hoặc items).');
      return saveAndShow(await buildSetBudgetPlan(client, cfg, adset_id, amount_vnd, { store, allowWithinMinHours: !!allow_within_min_hours }), extra);
    })
  );

  registerTool(
    'plan_spend_cap',
    {
      title: 'Lập plan cập nhật Campaign spending limit theo file ngân sách',
      description:
        'Tính lại spend_cap cho mọi campaign cùng dòng ngân sách với campaign_id: camp đang chạy tạo gần nhất nhận ngân sách tổng trừ phần các camp khác ' +
        '(camp đang bật tính theo spend_cap, camp đang tắt tính theo số đã chi); camp đang bật chưa có spend_cap thì đặt bằng phần còn lại nếu đủ mức tối thiểu. ' +
        'Dùng khi ngân sách tổng trong sheet đổi giữa tháng. Không bao giờ chặn vì ngân sách, chỉ cảnh báo. Không ghi gì lên Meta, trả bảng và link duyệt.',
      inputSchema: { campaign_id: z.string().regex(/^\d+$/) },
      annotations: PLAN,
    },
    run(async ({ campaign_id }, extra) => {
      await assertNotHalted();
      return saveAndShow(await buildSpendCapPlan(client, cfg, campaign_id, budget), extra);
    })
  );

  registerTool(
    'plan_rename_campaign',
    {
      title: 'Lập plan đổi tên campaign',
      description: 'Lập plan đổi tên campaign theo quy ước đặt tên (đọc get_rules naming-convention trước). Không ghi gì lên Meta.',
      inputSchema: { campaign_id: z.string().regex(/^\d+$/), new_name: z.string().min(1).max(400) },
      annotations: PLAN,
    },
    run(async ({ campaign_id, new_name }, extra) => {
      await assertNotHalted();
      return saveAndShow(await buildRenameCampaignPlan(client, cfg, campaign_id, new_name), extra);
    })
  );

  registerTool(
    'plan_create_from_template',
    {
      title: 'Lập plan tạo từ template',
      description: 'Lập plan tạo campaign/ad set/ad từ template (mọi đối tượng PAUSED). Guard chặn nếu giai đoạn hiện tại chưa mở tạo mới.',
      inputSchema: {
        template: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
        vars: z.union([z.record(z.string(), z.any()), z.array(z.record(z.string(), z.any())).max(50)]),
      },
      annotations: PLAN,
    },
    run(async ({ template, vars }, extra) => {
      await assertNotHalted();
      return saveAndShow(buildCreatePlan(cfg, template, loadTemplate(template, cfg.rules.dir), vars), extra);
    })
  );

  registerTool(
    'get_plan',
    { title: 'Xem plan', description: 'Xem bảng, trạng thái, người duyệt và kết quả của một plan.', inputSchema: { plan_id: z.string() }, annotations: { readOnlyHint: true, openWorldHint: false } },
    run(async ({ plan_id }) => {
      const rec = await store.getPlan(plan_id);
      if (!rec) throw new Error(`Không có plan ${plan_id}.`);
      return planMarkdown(rec, cfg);
    })
  );

  registerTool(
    'apply_plan',
    {
      title: 'Apply plan đã được người duyệt',
      description:
        'Chạy lại một plan ĐÃ DUYỆT mà chưa chạy được. Thường không cần: bấm "Duyệt và chạy" trên trang duyệt là server đã chạy; ' +
        'xem kết quả bằng get_plan. Chỉ gọi khi người dùng yêu cầu chạy lại. ' +
        'Server từ chối nếu plan chưa duyệt, bị đổi, hết hạn, đã chạy, vượt giới hạn/ngày hoặc đang dừng khẩn cấp.',
      inputSchema: { plan_id: z.string() },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    run(async ({ plan_id }, extra) => {
      const r = await applyPlan(store, client, cfg, plan_id, { by: emailOf(extra), sheets });
      const doneList = r.done.map((d) => `- ✓ #${d.n} ${d.what} → ${d.id}`).join('\n');
      if (r.ok) return `Hoàn tất ${r.done.length}/${r.total} thao tác.\n${doneList}`;
      return [
        `⚠️ DỪNG ở thao tác #${r.failedAt}/${r.total}: ${r.error}`,
        r.done.length ? `Đã làm (đối tượng tạo mới ở trạng thái theo plan):\n${doneList}` : 'Chưa thao tác nào được thực hiện.',
        'Các thao tác còn lại KHÔNG được thực hiện. Không tự lập lại; hỏi người dùng.',
      ].join('\n');
    })
  );

  return server;
}
