# mcp-facebook-ads — quy tắc cho Claude

MCP server nội bộ trên Google Cloud Run để Claude vận hành Meta Ads qua custom connector. **An toàn hơn tiện lợi.** Khi nghi ngờ: dừng và hỏi.

**Trạng thái (2027-01-02, `branch_2x`, version 2.0.0):** đã thử xong trên tài khoản test (BM dự phòng, đã xoá cả rule `rules-test/` lẫn tài nguyên GCP),
đang lên prod `ACCOUNT=general`. Claude (app) gọi tool của server qua custom connector; server không gọi Claude API.
Trong repo này, Claude Code chỉ phát triển code và quy tắc; không có đường vận hành Meta từ laptop nữa (bản cũ chạy local nằm trong lịch sử git trước tag `v1.0.0`).

## Phạm vi

- ĐƯỢC: đọc báo cáo; tạo campaign / adset / ad / adcreative; bật/tắt; đổi ngân sách, bid, targeting, end_time; Campaign spending limit (`spend_cap` của campaign, theo sheet ngân sách); sửa 3 cột ngân sách trong sheet ngân sách cho dòng KIDS · Facebook qua plan (campaign.md C29: phân bổ, điều chuyển, bổ sung; không bao giờ chuyển tiền giữa các nền tảng).
- CẤM TUYỆT ĐỐI: cài đặt tài khoản quảng cáo, thanh toán, funding source, spend_cap của tài khoản,
  người dùng/phân quyền, Business Manager, đăng bài Page, nhắn tin. Không đề xuất cách làm vòng các việc này.
- Tiền tệ **VND, không có số lẻ**: 1 đơn vị API = 1 VNĐ. Không bao giờ nhân/chia 100. Viết tiền có dấu chấm ngàn: 1.500.000 ₫.
- Múi giờ Asia/Saigon. "Hôm nay", "hôm qua" tính theo giờ Việt Nam.
- Đối tượng mới ở trạng thái theo `create_status` của tài khoản (account.json): `general` (prod) tạo `ACTIVE` từ 2026-12-25, mặc định `PAUSED`; template luôn `PAUSED`. Ad mới tên đúng là `META_NAME_PREFIX` + ` Ad` (mặc định `[AI] Ad`); campaign, ad set không gắn tiền tố.

## Quy tắc setup KidsPlaza

Trước khi lập plan tạo, đổi tên, nhân bản camp hoặc đổi ngân sách: đọc `rules/kids/mkt/README.md` và các file liên quan
(`naming-convention.md`, `campaign.md`, `adset.md`, `ad.md`, `taxonomy-san-pham.md`). Quy trình thêm bài mới nằm ở `adset.md`. Chi tiết nằm ở đó, dưới đây chỉ là tóm tắt.

- **Phạm vi của `general` (người dùng chốt 2026-12-25, y hệt bản test):** `allow_create: true`, track `Category`, `HeroSKU`, `Local`, `Promotion` (`account.json`; `Promotion` là camp khuyến mãi của tháng theo dòng ngân sách, chỉ Page chính, thêm 2027-01-01, campaign.md C30).
  Agent tạo camp / ad set / ad từ bài có sẵn bằng `plan_post_ads`, tạo ACTIVE (duyệt xong là chạy; camp có sẵn đang tắt thì giữ tắt, plan cảnh báo): `Reach` · `CPR`, `Engage` · `PPE`, `Engage` · `ThruPlay` (Live).
  Đổi trạng thái, tên campaign, ngân sách ngày ad set như giai đoạn 1. HeroSKU (campaign.md C26) chỉ là gợi ý theo dòng ngân sách của tháng khi người dùng không nói rõ track.
  `Lead`, `Traffic`, `Sales`, `App` luôn tạo thủ công. Phạm vi này hẹp hơn mục Phạm vi ở trên và được ưu tiên.
- **Tên campaign:** `objective|budget_group|region|category_level_1|year|month|optimization|track|pillar|group`,
  không gắn tag AI (ad set cũng vậy). `year`, `month` là tháng camp chạy; tháng viết `Jan` … `Dec`.
- **Tag AI chỉ ở tên ad:** ad do agent tạo luôn tên đúng là `[AI] Ad` (creative cũng vậy), không đặt tên khác, trùng tên không sao.
  Tên campaign và ad set không kiểm tra và không bao giờ gắn tiền tố, kể cả khi tạo mới hay đổi tên. Bài viết phải thuộc một Page trong `rules/kids/mkt/accounts/general/pages.json` và Page đó phải được phép cho track của camp (ad.md A8):
  người dùng chỉ gửi bài, Claude gọi `read_post` với `campaign_id` (hoặc `track`) trước khi lập plan; KHÔNG ĐƯỢC CHẠY thì dừng.
- Camp `Category` chỉ chạy cho đúng một tháng, sang tháng mới là campaign mới.
- **Ngân sách:** luôn là ngân sách ngày ở ad set, không dùng lifetime. Cấu trúc 1-N-N, mỗi ad set đúng 1 ad.
  Ngân sách tổng = `initial_budget` + `adjusted_budget` (âm hoặc dương) + `additional_budget`; không đặt số tổng vào ngân sách ngày.
- **Page tỉnh (campaign.md C28):** mọi Page không phải KidsPlaza.vn tích xanh, không Instagram, track `Local`, không chia ngành (`All`, Live `Other`), 1 camp mỗi loại mỗi tỉnh mỗi tháng, người dùng phải nói tên Page cụ thể. Page KidsPlaza Hồ Chí Minh (từ 2027-01-01) set được qua duyệt nhưng camp chia theo ngành (`Local|HoChiMinh|<ngành cấp 2>`). Page tỉnh và Page HCM chỉ đổi qua duyệt, không bao giờ vào job tối ưu tự động (`auto_optimize: false` trong `pages.json`).
- **Ngoại lệ Livestream (campaign.md C27):** luôn camp mới 1-1-1, ngân sách trọn đời ở ad set kèm giờ kết thúc (thiếu giờ hay ngân sách thì hỏi), cảnh báo trên 10.000.000 ₫, chạy ngay bỏ qua 20:00, tạm không đặt `spend_cap`.

## Việc đang tiến hành (cập nhật 2026-12-22)

Đọc mục này trước khi làm tiếp. Xong việc nào thì xoá dòng đó và ghi quy tắc vào file tương ứng trong `rules/kids/mkt/`.

**Đã chốt** (chi tiết trong `rules/kids/mkt/`):
- Campaign `Category`: tên, tham số gửi Meta, campaign spending limit, chọn `Reach` / `Engage`.
- Ad set `Category`: vị trí, đối tượng, placement, giá thầu (`billing_event` IMPRESSIONS, `destination_type` ON_POST cho Engage·PPE),
  tần suất, giờ chạy (bài khuyến mại đến cuối tuần: từ lúc set đến 23:59 Chủ nhật), barem và cách hạ ngân sách (S18–S20).
- Tên ad set: `location` (mã 3 ký tự, `NAT` / `NOR` / `SOU`), `angle` = `Catalog` / `Announcement` / `Acquisition` (naming AS3–AS13).
- Tên ad / creative do agent tạo: cố định `[AI] Ad` (guard kiểm tra ở ad); kiểm tra trước khi tạo ad: Page KidsPlaza, bài công khai, định dạng khớp (ad.md A7–A10).
- Mặc định ad: chỉ Use existing post, không gắn nút, tắt Advantage+ creative và multi-advertiser ads, Instagram `cuahangmevabekidsplaza` (chỉ Page chính),
  `url_tags` UTM cố định, `tracking_specs` = Pixel + app KidsPlaza như ad tạo tay, Product events để mặc định (ad.md A2–A6, A11–A14, giá trị trong `ad-defaults.json`).

**Quy tắc chờ người dùng chốt:**
- [ ] Pillar của các track ngoài `Category` và `SUP` → naming.
- [ ] Cảnh báo chung của agent (hẹn làm sau): gom cảnh báo bật từ 20:00 (adset S16), cuối tháng (campaign C18), vượt ngân sách tổng (C14).

**Việc của người dùng:**
- [ ] Prod (`ACCOUNT=general`): app `kids-app-mcp-ads-mkt` và system user `kids-su-mcp-ads-mkt` trên BM KidsPlaza (gán ad account và 8 Page có track), 5 secret `kids_secret_mkt_…_general` (nhập qua Console), share sheet ngân sách cho service account `sa-runtime-mcp-facebook-ads`,
  thêm redirect URI của service general vào Google OAuth client, custom connector `kids-connector-mcp-ads-mkt` trên claude.ai.
- [ ] Đổi tên thư mục local thành `mcp-facebook-ads` (đóng VS Code trước). Repo GitHub đã đổi tên, `git remote` đã cập nhật.
- [ ] Xoá `.claude/skills`, `.claude/agents`, hook `.halt` và các dòng `node cli.js` trong `.claude/settings.json` (Claude bị chặn sửa `.claude/`).
- [ ] Sheet ngân sách: đổi quyền của service account `sa-runtime-mcp-facebook-ads` thành **Editor** (để ghi plan ngân sách đã duyệt), điền tab `budget_cap` mỗi tháng (dòng `initial` đầu tháng, dòng `additional` khi xin thêm), xoá tab `category_level_2_backup` sau khi kiểm tra.
- [ ] Lọc thử tên ad chứa `[AI]` trên Ads Manager; nếu `[` `]` làm lỗi bộ lọc thì đổi tiền tố (ví dụ `AI_`).

- [ ] `instagram_id` của Page chính (`cuahangmevabekidsplaza`) còn trống trong `pages.json`: chưa có thì ad của Page chính không gửi tài khoản Instagram (không bắt buộc).

**Code còn thiếu:**
- [ ] Guard chưa đọc `policy.json` (bản nháp): một số quy tắc đã chốt (tên campaign / ad set…) chưa được máy kiểm tra. Spending limit tối thiểu đã vào guard qua `min_spend_cap` của `budget-sheet.json`.
  Phần ad đã vào guard: chỉ Use existing post (danh sách field được phép), `[AI] Ad`, `url_tags` và `tracking_specs` (`ad-defaults.json`), không CTA, tắt multi-advertiser ads, 1 ad mỗi ad set.
- [ ] Ad A11: chưa bắt buộc gửi `degrees_of_freedom_spec` (cần tra danh sách mục của Graph API v24). A13: chưa đọc Instagram thật của Page để so `username`, có thể cần quyền `instagram_basic`. A10: chưa so định dạng bài với `format` của ad set.
- [ ] Tạo mới: `plan_post_ads` (gửi bài là set: camp của tháng có rồi thì thêm ad set + ad, chưa có thì tạo camp + ad set + ad) chỉ chạy ở tài khoản có `allow_create: true` trong `account.json` (`general`, trước là `main`, mở từ 2026-12-25). Cấu hình setup máy đọc ở `post-ads.json`. `spend_cap` của campaign (C19, C21, C22): các camp cùng dòng ngân sách chia theo ngân sách tổng (camp bật tính theo limit, camp tắt tính theo số đã chi; camp mới nhất nhận phần còn lại; camp đang bật chưa có limit phải đặt nếu ≥ `min_spend_cap`), không bao giờ chặn; `new_campaign` để chủ ý tạo thêm camp cùng tên; `plan_spend_cap` khi tổng đổi giữa tháng; một yêu cầu một link: `plan_post_ads` nhận `budget_change` (additional / transfers / allocation), ô sheet đứng đầu cùng plan, limit tính theo tổng sau khi ghi; apply ghi sheet trước, lỗi thì không gửi Meta; `plan_budget_*` cũng tự kèm spend_cap của camp thuộc dòng bị đổi; nhiều bài một plan (`items`, ad set sau nối vào lệnh tạo campaign đầu tiên cùng tên), `plan_combine` gộp plan đang chờ duyệt (`src/core/combine.js`). Guard cho `spend_cap` chỉ ở campaign, ≥ mức tối thiểu, chỉ tài khoản `allow_create` (người dùng cần review `src/guard/rules.js`). Chưa thử với Meta: mức tối thiểu thật, đặt limit thấp hơn số đã chi. Tìm được dòng ngân sách thì không hỏi xác nhận C25; không tìm được thì vẫn hỏi. Chưa thử với Meta thật: `destination_type` ON_POST, `frequency_control_specs`, `is_adset_budget_sharing_enabled`.
- [ ] Livestream (C27, `plan_post_ads` tham số `live`): trường Live video ad (campaign `promoted_object.live_video_destination` FACEBOOK) và Current live video (ad set `live_video_ad_campaign_config.live_video_ad_type` CURRENT_LIVE) đọc từ camp tạo tay, đã điền vào `post-ads.json`, chưa thử gửi khi tạo. Guard cho `lifetime_budget` khi tạo ad set: chỉ khi `optimization_goal` của live, có `end_time`; trần số tiền theo biến môi trường `META_MAX_LIFETIME_BUDGET` của service (không đặt thì không trần), trên 10.000.000 ₫ chỉ cảnh báo (người dùng chốt 2026-12-25). `read_post` chưa kiểm tra video có đang live không. Cách chạy phụ (cùng phiên live thêm 1 camp PPE, C27 g) tạm bỏ qua theo người dùng 2026-12-25.
- [ ] Page vệ tinh chưa có Instagram (`instagram.mode = page`): chưa xác minh Meta xử lý thế nào khi ad set có vị trí Instagram mà không gửi
  tài khoản Instagram. Thử khi có token; nếu Meta bắt buộc thì bỏ vị trí Instagram cho Page đó. Không tự tạo tài khoản Instagram đứng tên Page.
- [ ] Đọc sheet ngân sách (`read_budget`, tự gắn vào mọi plan, trang duyệt hiện tổng / đã chi / còn lại): cấu hình ở `budget-sheet.json`. Chưa thử với sheet thật: tên tab `mMMYYYY`, tên cột ở hàng 1, cột `platform`, định dạng cột `month`. Nhiều dòng khớp thì coi như không tìm thấy. Thẻ ngân sách nằm đầu khung mỗi campaign, gọn: tổng / đã chi / còn lại, cuối thẻ là Eligible hoặc cảnh báo (gần hết khi còn ≤ `low_remaining_pct`, dự kiến vượt, đã vượt, hết tiền); cộng chi mọi campaign cùng dòng (tìm theo tên trên tài khoản) và dự kiến chi đến cuối tháng theo C14 (ad set mới tính riêng). Dòng cuối là đúng một câu (Eligible / Eligible with only …% left / Not eligible due to …). Ngân sách chỉ hiển thị, không chặn gì, kể cả tổng ≤ 0 (C16, người dùng chốt 2026-12-25). Chưa tính camp đã archive khi cộng chi và khi chia spend_cap.
- [ ] Quản lý ngân sách trong sheet (campaign.md C29, mục `manage` của `budget-sheet.json`): `report_budget`, `suggest_budget_allocation`, `suggest_budget_transfers`, `plan_budget_allocation` / `_transfer` / `_additional` (op `SHEET`, guard `src/guard/sheet.js`, apply đọc lại ô rồi ghi một lệnh). Chưa thử với sheet thật: quyền ghi của service account, định dạng ô sau khi ghi (RAW), tốc độ đọc adset cả tài khoản. Chưa tính camp đã archive.
- [ ] Bảng phân loại: nguồn duy nhất là tab `category_level_2` của file ngân sách, agent tra bằng `read_taxonomy`; `taxonomy-san-pham.md` chỉ còn phần giải thích.
- [ ] Chưa có tool: `audit`. Chưa có Cloud Scheduler cảnh báo.
- [ ] Job tối ưu chi tiêu tự động (adset.md S26 e, `src/jobs/optimize-spend.js`, `src/core/autooptimize.js`): Cloud Run Job `kids-job-mkt-facebook-general-optimize-spend-daily-sched` (quy ước 7 từ của job ETL, mỗi việc một job ở `JOBS` của `src/deployment.js`) cùng image, Cloud Scheduler 00:30 (service account của trigger cần Cloud Run Invoker trên job), **tự áp dụng không link duyệt** (người dùng chốt 2026-12-29), chỉ track Category, HeroSKU, Promotion (`post-ads.json` `auto_optimize.tracks`; job bỏ mọi track có Page `auto_optimize: false`), log tiếng Anh từng dòng `[OPTIMIZE]` kèm bảng tổng kết cuối. Người dùng tự tạo job, trigger, service account trên Console (docs/03 mục 9). Chưa chạy thật.
- [ ] Quy trình deploy như ETL: Cloud Build trigger theo `main` (PR từ `branch_2x`) cho prod, người dùng tạo trên Console. Cloud Run service không tự lấy image mới khi tag bị push lại, cần thêm bước `gcloud run deploy --image` (quyền Cloud Run Developer + Service Account User). Hiện deploy tay bằng `gcloud builds submit` + `gcloud run deploy`.
- [ ] Tối ưu chi tiêu hằng ngày (S26): `optimize_spend` (mục tiêu `spend`; CPA, ROAS làm sau), `plan_set_budget` nhận `items` (một plan nhiều ad set). Không còn bước tăng 20% (`META_MAX_BUDGET_STEP_PCT` đã bỏ, chỉ trần ngày). Chưa thử với Meta thật: lọc `effective_status` ở cấp tài khoản, số ad set lớn.
- [ ] Ngân sách ngày (S18, S19): `plan_post_ads` gợi ý mức ngày theo bài lý tưởng chạy 100.000 ₫/ngày từ ngày 1 (mức nhỏ nhất giữ rồi hạ dần về chuẩn trong 7 ngày); `plan_set_budget` chặn đổi trong 24 giờ, tối ưu chỉ giữ hoặc hạ dần (mỗi lần không quá 100.000 ₫) theo bài lý tưởng chạy 100.000 ₫/ngày từ ngày 1 (chỉ tính lần đổi của agent, kiểm tra lúc lập plan). Job tối ưu tự động (S26 e) giữ hoặc hạ mỗi sáng, chặn mọi lệnh tăng.
- [ ] Giới hạn số plan apply/ngày kiểm tra trước khi chuyển trạng thái, chưa nguyên tử giữa các plan khác nhau (có thể vượt 1 khi apply song song).

## Quy trình bắt buộc cho MỌI thay đổi (Claude dùng connector)

Server thực thi các bước này bằng code; Claude vẫn phải làm đúng:

1. `get_rules` trước khi lập plan tạo, đổi tên hay đổi ngân sách. Rồi gọi `plan_*`: không ghi gì lên Meta.
2. Trả lời **ngắn** từ kết quả plan: 1–3 dòng tóm tắt (tiền VNĐ có dấu chấm ngàn), nêu rõ mọi cảnh báo. Không dựng bảng, không chép lại chi tiết từng trường: plan chờ duyệt chỉ trả bản gọn, chi tiết nằm trên trang duyệt.
3. Đưa **link duyệt** của đúng plan đó ở **cuối cùng** câu trả lời, riêng một dòng in đậm chữ hoa như plan trả về (`/approve/{plan_id}`; **mỗi lần đề xuất đúng một link**: nhiều bài thì `plan_post_ads` với `items`, kèm đổi ngân sách sheet thì `budget_change`, nhiều loại thay đổi khác thì lập từng `plan_*` rồi gộp bằng `plan_combine` và chỉ đưa link của plan gộp; hết hạn sau 5 phút kể từ lúc lập, quá hạn thì lập plan mới; không có trang danh sách). Chỉ người duyệt được (đăng nhập Google). Trang duyệt chia 3 phần Campaign / Ad set / Ad, mỗi phần tách Tạo mới và Điều chỉnh. Im lặng, câu hỏi khác hay "để xem" không phải là duyệt.
   Người duyệt bấm **"Duyệt và chạy"** thì server gửi lên Meta ngay; Claude không cần gọi `apply_plan`.
4. Khi người dùng quay lại: `get_plan` để đọc kết quả thật. `apply_plan` chỉ dùng khi người dùng yêu cầu chạy lại plan đã duyệt mà chưa chạy được.
   Server từ chối nếu chưa duyệt, plan bị đổi, hết hạn, đã chạy, vượt giới hạn/ngày hoặc đang dừng khẩn cấp.
5. Báo kết quả trung thực; dừng giữa chừng thì liệt kê cái đã làm/chưa làm, không tự lập lại. Ad set đã tạo mà chưa có ad: người dùng yêu cầu thì gắn bài bằng `plan_post_ads` với `adset_id` (adset.md S25).

**Ngoại lệ duy nhất của bước duyệt** (người dùng chốt 2026-12-29): job tối ưu chi tiêu tự động mỗi sáng (Cloud Run Job, adset.md S26 e) tự đổi ngân sách ngày ad set theo barem mà không có link duyệt. Chỉ job làm được việc này; Claude qua connector vẫn phải theo đủ quy trình trên, không có tool nào áp dụng không qua duyệt. Người dùng ngắt bằng Pause trigger trên Cloud Scheduler hoặc `/halt`.

**Plan chỉ để duyệt thay đổi; câu hỏi trả lời trong chat** (người dùng chốt 2026-12-28): hỏi ngân sách, spending limit hiện tại, đề xuất / gợi ý, bài viết hay campaign thì Claude trả lời ngay trong chat bằng tool chỉ đọc (`read_budget`, `report_budget`, `list_campaigns`, `read_post`, `report`, `suggest_*`, `optimize_spend`…), không lập plan và không bảo mở link duyệt để xem. Đề xuất trình bày trong chat, người dùng đồng ý mới lập plan. Hướng dẫn nằm trong `instructions` của server (`src/mcp/server.js`).

Tool chỉ đọc (`get_rules`, `get_status`, `check`, `report`, `analyze`, `list_campaigns`, `read_post`, `optimize_spend`, `read_budget`, `report_budget`, `suggest_budget_allocation`, `suggest_budget_transfers`, `read_taxonomy`, `review_spend`, `get_plan`) không cần duyệt.

## Cấm với agent

- Không gọi Marketing API trực tiếp (curl, wget, fetch, script tự viết, `node -e`…). Chỉ qua tool của MCP server.
- **Bí mật chỉ qua Secret Manager.** Token Meta, ID tài khoản quảng cáo không bao giờ được
  ghi vào repo, gõ vào terminal, dán vào chat hay đặt làm tham số lệnh. Con người tự đưa giá trị vào Google Secret Manager; code đọc
  từ đó lúc chạy. Claude không đọc, in, hỏi, nhờ dán hay tự tạo giá trị bí mật, không đọc `.env` dưới bất kỳ hình thức nào.
  Thiếu bí mật thì nhờ người dùng tự thêm vào Secret Manager.
- **Ngữ cảnh theo biến môi trường, giống các repo ETL:** mỗi service Cloud Run có `COMPANY` / `PROJECT` / `DEPARTMENT` / `ACCOUNT` cố định;
  tên secret (`{COMPANY}_secret_{DEPARTMENT}_{trường}_{ACCOUNT}`), service, Firestore database và thư mục rule đều ghép từ đó (`src/deployment.js`).
  Rule chỉ lấy từ `rules/{COMPANY}/{DEPARTMENT}` của service, cộng file nằm thẳng trong `rules/{COMPANY}/` dùng chung mọi phòng ban, tài khoản của công ty (hiện có `ad-defaults.json` với Ad transparency theo BM, tài khoản ghi đè được); thiếu thư mục thì từ chối khởi động, không bao giờ dùng rule của business hay phòng ban khác (test `isolation`).
  Đặt tên (người dùng chốt 2027-01-02): `DEPARTMENT` viết tắt (`mkt`), `ACCOUNT` theo mục đích của tài khoản, tối đa 14 ký tự (`general`, sau này ví dụ `cpas`); code từ chối `main`, `default`, `prod`.
  KidsPlaza: `kids` · `mkt` · `general` (prod, trước 2.0.0 là `marketing` · `main`), project `mcp-ads-external-agent-prod`. Kết quả tool có nhãn **[TEST]**
  thì đang ở tài khoản có `environment: test`. Tài khoản test (BM dự phòng) đã xoá 2026-12-25; cần lại thì thêm `rules/kids/mkt/accounts/test/` (docs/03 mục 10). Không thêm tool nhận company / account làm tham số.
- **Code generic, phần riêng của business chỉ nằm trong `rules/{COMPANY}/{DEPARTMENT}/` hoặc biến môi trường** (quyết định của người dùng 2026-12-23):
  không gắn cứng tên, track, cột sheet hay ID của KidsPlaza trong `src/`. Mô tả tool / hướng dẫn riêng của business ở `agent.json` (`tools`, `instructions`);
  thông báo cần dẫn mã rule thì code ghi `{rule:<khoá>}` và thêm khoá vào `rule_refs` của `agent.json`, không viết thẳng `(campaign.md C27)` trong chuỗi (test `agentconfig` kiểm tra).
- **Page ID và Instagram ID không phải bí mật** (ai có Facebook cũng xem được; quyết định của người dùng 2026-12-23): ghi thẳng
  trong `rules/kids/mkt/accounts/general/pages.json`, cùng tên gọi Page, Instagram và track được dùng Page đó.
- **Repo: Claude được toàn quyền** sửa mọi file, kể cả `src/`, `src/guard/`, `test/`, `package.json`, `docs/`,
  `CLAUDE.md` (quyết định của người dùng 2026-12-22). Vẫn theo mục Git bên dưới, và sửa `src/guard/` thì phải có test và nêu rõ trong
  báo cáo để người dùng review.
- Không tự tạo hay sửa bản ghi plan, audit log, kill switch trong Firestore: plan chỉ sinh bởi tool `plan_*`, log là bằng chứng.
- Không bấm duyệt hay dừng khẩn cấp thay người dùng (kể cả qua trình duyệt): `/approve`, `/halt` chỉ dành cho con người.
- Không viết code thêm tool MCP để duyệt plan, bật/tắt kill switch, đọc bí mật hay đổi trần.
- Nếu guard từ chối: báo lý do, đề xuất phương án hợp lệ (ví dụ hạ số tiền xuống dưới trần ngày, hoặc đợi đủ 24 giờ). Không tìm cách lách.

## Khi bị dừng khẩn cấp

Nếu tool báo **ĐÃ DỪNG KHẨN CẤP**: dừng mọi việc và báo người dùng. Không tìm cách vượt, không thử tool khác để "kiểm tra".
Chỉ con người tắt được trên trang `/halt`.

## Lệnh phát triển

```
npm install
npm test                # node --test, không gọi Meta hay Google thật
npm run demo            # xem trang duyệt / dừng khẩn cấp ở http://localhost:8787 với dữ liệu giả, không gọi Meta hay Google, không cần secret
gcloud builds submit --config=cloudbuild.yaml --project=mcp-ads-external-agent-prod   # chỉ khi người dùng yêu cầu deploy
```

## Git, versioning & commit

### Branch

- Mỗi major version có một branch phát triển `branch_{X}x`. Không commit thẳng lên `main`. Branch phát triển hiện tại: `branch_2x` (từ 2.0.0; `branch_1x` dừng ở 1.10.0). `main` là branch mặc định trên GitHub, chứa bản MCP từ 1.0.0 (bản cũ chạy local nằm trong lịch sử git trước tag `v1.0.0`).
- `main` = production; chỉ nhận code đã ổn định từ `branch_{X}x`.

### Push

- Push lên `branch_{X}x` tương ứng. Không push thẳng `main`, không force push.
- Trước khi push: `npm test` phải đạt, và không có token, `.env`, `plans/`, `logs/` trong commit.

### Versioning `X.Y.Z` (bắt đầu từ `1.0.0`)

| Phần | Tăng khi | Ví dụ | Reset |
|---|---|---|---|
| `X` (major) | Thay đổi **lớn về kiến trúc**: đổi quy trình plan/apply, đổi cơ chế guard, đổi cấu trúc file plan | `1.4.2 → 2.0.0` | `Y = 0`, `Z = 0`, mở branch mới `branch_{X}x` |
| `Y` (minor) | Thay đổi **vừa về tính năng**: thêm lệnh CLI, thêm template, thêm nền tảng hoặc nhóm quy tắc | `1.4.2 → 1.5.0` | `Z = 0` |
| `Z` (hotfix) | **Bản vá (hotfix)**: sửa lỗi nhỏ, không đổi tính năng | `1.4.2 → 1.4.3` | – |

- Bản phát hành chỉ tăng `Z` (`Z + 1`) gọi là **bản vá (hotfix)**.
- `Y` và `Z` tối đa 9 (người dùng chốt 2027-01-02): Artifact Registry xếp tag theo chữ nên `v1.10.0` nằm giữa `v1.1.x` và `v1.2.0`. Sau `x.9.z` thì gộp tính năng lên major tiếp theo (vì vậy 1.10.0 được phát hành lại thành 2.0.0).
- Nguồn version duy nhất: `version` trong `package.json`.
- Khi phát hành lên `main`: cập nhật `package.json` và gắn git tag `vX.Y.Z`.

### Commit message

- **Đúng một câu tiếng Anh hoàn chỉnh**, **bắt đầu bằng động từ ở thì quá khứ** (Added, Updated, Fixed, Refactored, Removed, Renamed, Moved…).
- **Không dùng bất kỳ dấu câu nào**: không dấu phẩy, chấm, chấm phẩy, hai chấm, gạch nối, ngoặc, không có dấu chấm cuối câu. Không dùng tiền tố kiểu `feat:` / `fix:`.
- Nối các ý bằng từ nối như `and`, `with`, `for`, `to`, `in`, `from`.
- Không viết tên file có dấu chấm (vd. `policy.json`) — mô tả bằng chữ (vd. `policy config`).
- Một commit = một thay đổi có ý nghĩa; nếu câu cần quá nhiều `and` thì tách commit.
- **Không thêm bất kỳ dòng trailer nào** (kể cả `Co-Authored-By` ghi credit Claude) — message chỉ gồm đúng một câu.

Ví dụ đúng:

```
Added guard scope that limits agent changes to Category campaigns
Updated naming rules with English month codes for campaign names
```

Ví dụ sai:

```
feat: add guard scope              # tiền tố + không phải thì quá khứ
Added guard scope, naming rules    # dấu phẩy
Fixed bug.                         # dấu chấm + không đủ ý
```
