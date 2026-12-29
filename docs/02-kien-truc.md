# 02 — Kiến trúc: MCP server trên Google Cloud, Claude gọi qua custom connector

> Trạng thái (2026-12-22): **code giai đoạn 0–2 đã có trên `branch_1x`, chưa deploy, chưa thử với Meta thật.** Xem mục 10.
> Làm trên `branch_1x`, version `1.8.0`. Repo đổi tên thành `mcp-facebook-ads`.
> Bỏ hẳn cách chạy trên laptop (CLI cho terminal, `.env`, hook `.halt`, skill và subagent của Claude Code). Giữ làm lõi:
> guard, xử lý tiền VND, client Meta, lập plan và apply, cùng test của chúng.
> Chiều gọi: **Claude (app điện thoại / web / desktop) gọi tool của MCP server.** Server không gọi Claude API.

## 1. Mục tiêu

- Ra lệnh từ **app Claude trên điện thoại** (gói Pro), không cần laptop. Ví dụ: "set ads bài này cho Bỉm, 500.000 ₫/ngày".
- **An toàn bằng code, không bằng lời hứa.** Mọi việc tiêu tiền phải qua guard và qua bước duyệt của người, cả hai đều chạy
  trên server. Claude hiểu sai hay bị lừa cũng không tự apply được.
- **Token Meta chỉ nằm trong Secret Manager.** Không tool nào trả token về cho Claude.
- **Nhiều business model:** mỗi bộ `COMPANY` / `DEPARTMENT` một thư mục `rules/{COMPANY}/{DEPARTMENT}/` (phần riêng từng tài khoản ở `accounts/{ACCOUNT}/`). Thêm business là thêm rule và deploy service mới với bộ biến môi trường mới, không sửa code.
  Code không gắn cứng tên, track, mã rule hay mô tả tool của business nào: phần đó nằm trong `agent.json` (hướng dẫn và mô tả tool nối thêm, `rule_refs` cho mã rule;
  code chỉ ghi khoá `{rule:<khoá>}`, không có mã thì bỏ trống), `post-ads.json` (cấu trúc tên campaign, vị trí track), `account.json` (track được làm) và `templates/`.
  Rule chọn duy nhất theo biến môi trường: `rules/{COMPANY}/{DEPARTMENT}` + `accounts/{ACCOUNT}`, cộng các file nằm thẳng trong `rules/{COMPANY}/` dùng chung cả công ty (ví dụ `ad-defaults.json`: Ad transparency đi theo Business Manager; file tài khoản ghi đè cùng khoá). Không có thư mục thì service từ chối khởi động (không có rule mặc định, không mượn rule business khác);
  `policy_version` băm cả đường dẫn `{COMPANY}/{DEPARTMENT}`; plan ghi `context` (`kids · marketing · main`) và apply từ chối plan của ngữ cảnh khác (`PLAN_CONTEXT`). Test: `test/isolation.test.js`.

Không nằm trong phạm vi v2: mở rộng quyền ngoài mục Phạm vi của `CLAUDE.md` (thanh toán, tài khoản, Business Manager, đăng bài,
nhắn tin vẫn cấm). Giai đoạn 1 KidsPlaza (chỉ camp `Category`) vẫn áp dụng, và giờ được guard thực thi.

## 2. Sơ đồ

```
 App Claude (điện thoại / web / desktop)
   Project "KidsPlaza Ads"  ── hướng dẫn ngắn: plan → trình bảng → chờ duyệt → apply
   Custom connector         ── URL Cloud Run, đăng nhập OAuth bằng Google
        │ MCP (HTTPS)
        ▼
 ┌────── GCP project: mcp-ads-external-agent-prod (asia-southeast1) ─────────┐
 │                                                                            │
 │  Cloud Run: {COMPANY}-service-mcp-facebook-ads-{DEPARTMENT}-{ACCOUNT}      │
 │   (mỗi tài khoản một service, cùng image, biến môi trường riêng)          │
 │   ├─ /mcp        tool cho Claude: rules, report, plan, apply …             │
 │   ├─ /approve    trang duyệt plan cho NGƯỜI (đăng nhập Google)             │
 │   ├─ /halt       kill switch cho NGƯỜI                                     │
 │   └─ core (dùng lại src/ của v1): guard · money · plan · apply · meta      │
 │        │                │                       │                          │
 │  Secret Manager     Firestore               Cloud Logging                  │
 │  {COMPANY}_secret_… plans · actions ·       log có che token               │
 │                     control/halt                                           │
 │                                                                            │
 │  Cloud Scheduler (giai đoạn sau): cảnh báo cuối tháng, vượt ngân sách …    │
 └────────────────────────────────────────────────────────────────────────────┘
        │ Graph API, token lấy từ Secret Manager lúc chạy
        ▼
 Meta Marketing API  (system user quyền tối thiểu như v1 · account spending limit là chốt chặn cuối)

 GCP project report (đã có) ── chỉ cấp BigQuery Data Viewer trên dataset cần đọc, nếu agent cần
```

## 3. Hạ tầng Google Cloud

### 3.1 Project và vùng

| Mục | Giá trị đề xuất | Ghi chú |
|---|---|---|
| Project | `mcp-ads-external-agent-prod` (mới, tách khỏi project report). Mỗi tài khoản (`ACCOUNT=test` BM dự phòng, `ACCOUNT=main` KidsPlaza) có service, secret, Firestore database, service account riêng, tên ghép từ biến môi trường như các repo ETL (tài liệu 03) | Tách mức rủi ro, phân quyền, log, chi phí; thử trên BM dự phòng trước |
| Vùng | `asia-southeast1` (Singapore) | Gần Việt Nam nhất có đủ Cloud Run, Firestore |
| Billing | Gắn tài khoản billing hiện có, đặt **budget alert** riêng (ví dụ 10 USD/tháng) | Cảnh báo chi phí GCP, không liên quan ngân sách ads |

### 3.2 Secret Manager

| Secret | Nội dung | Ai đọc được |
|---|---|---|
Tên theo quy ước ETL `{COMPANY}_secret_{DEPARTMENT}_{trường}_{ACCOUNT}`, ghép trong `src/deployment.js`:

| Secret (`…` = `{COMPANY}_secret_{DEPARTMENT}`) | Nội dung | Ai đọc được |
|---|---|---|
| `…_facebook_token_access_{ACCOUNT}` | Token system user có quyền ghi quảng cáo | Chỉ service account của tài khoản đó |
| `…_facebook_account_id_{ACCOUNT}` | ID tài khoản quảng cáo | như trên |
| `…_budget_account_id_{ACCOUNT}` | ID sheet ngân sách (không bắt buộc) | như trên |
| `…_facebook_oauth_client_{ACCOUNT}` | Client secret của Google OAuth client (đăng nhập connector và trang duyệt) | như trên |
| `…_facebook_key_signing_{ACCOUNT}` | Khoá ký access token của connector và cookie phiên trang duyệt (≥ 32 ký tự ngẫu nhiên) | như trên |

- **Con người tự tạo secret và dán giá trị** trên Console hoặc `gcloud secrets versions add`. Claude không tạo, không đọc, không được hỏi giá trị.
- Server đọc version `latest` lúc khởi động (giống ETL). Xoay token: thêm version mới, deploy lại service, rồi disable version cũ.
- **Token và ID tài khoản quảng cáo chỉ đi qua Secret Manager** (quyết định của người dùng 2026-12-22): không ghi vào repo, không gõ
  vào terminal hay tham số lệnh, không đặt làm biến môi trường dạng chữ thường của Cloud Run.
- Page ID và Instagram ID không bí mật (quyết định 2026-12-23): nằm trong `rules/{COMPANY}/{DEPARTMENT}/accounts/{ACCOUNT}/pages.json` cùng track được dùng mỗi Page.
- `META_API_VERSION` và các trần (`META_MAX_DAILY_BUDGET`, `META_MAX_LIFETIME_BUDGET`; không còn bước tăng ngân sách) không bí mật: là biến môi trường của Cloud Run,
  đổi phải deploy lại, giống v1 chỉ đọc từ `.env`.
- **Không chạy server trên máy khi phát triển:** `npm test` giả lập Meta, Google và Firestore; thử thật thì dùng môi trường test trên
  Cloud Run (BM dự phòng). Không chạy `gcloud auth application-default login` (ghi đè đăng nhập của project khác trên máy). Không còn file `.env`.

### 3.3 Service account

| Service account | Quyền | Dùng cho |
|---|---|---|
| `sa-runtime-mcp-facebook-ads` (mỗi tài khoản một runtime SA nếu cùng project) | `secretmanager.secretAccessor` **trên từng secret của tài khoản đó**, `datastore.user` chỉ trên database của tài khoản đó, Viewer trên sheet ngân sách | Cloud Run của tài khoản |
| `sa-deploy-build-artifact-reg` | Artifact Registry Writer, Logs Writer | Build image (không deploy) |

Không cấp quyền mức project cho service account của tài khoản. Agent khác sau này (Google Ads, TikTok…) có service account và secret riêng.

### 3.4 Firestore (Native mode, cùng vùng)

| Collection | Thay cho (v1) | Nội dung |
|---|---|---|
| `plans` | `plans/*.json` + `plans/.index` | Bản ghi plan, xem mục 4 |
| `actions` | `logs/actions.jsonl` | Mỗi thao tác một bản ghi, chỉ thêm, không sửa |
| `control` | file `.halt` | Doc `control/halt`: `{ on, by, at, reason }` |

Security rules của Firestore chặn mọi truy cập từ client; chỉ service account đọc ghi qua server.

### 3.5 Deploy

- Giống ETL: Cloud Build theo push lên `branch_1x` → test → build image `mcp-facebook-ads/v{version}` → Artifact Registry. Deploy làm tay
  cho từng tài khoản (`gcloud run deploy` với bộ biến môi trường của tài khoản).
- Image chứa luôn `rules/` của commit đó. Mỗi plan ghi `policy_version` = version + băm thư mục rule, nên biết plan được kiểm tra theo bản rule nào.
- Cloud Run: `min-instances 0` (tắt khi không dùng), `max-instances 1` (không chạy hai apply song song), ingress all
  (cần cho connector của Claude), mọi đường dẫn đều bắt đăng nhập.
- **Job tối ưu chi tiêu tự động** (Cloud Run Job theo quy ước 7 từ của ETL `{COMPANY}-job-{DEPARTMENT_SHORT}-facebook-{ACCOUNT}-optimize-spend-daily-sched`, mỗi việc một job khai báo ở `JOBS` của `src/deployment.js`, cùng image, lệnh `node src/jobs/optimize-spend.js`):
  Cloud Scheduler chạy mỗi sáng, job đổi ngay ngân sách ngày theo barem, **không link duyệt** (ngoại lệ duy nhất của quy trình duyệt,
  người dùng chốt 2026-12-29); plan vẫn lưu làm bằng chứng, guard và dừng khẩn cấp vẫn chặn, log từng dòng ra Cloud Logging. Không mở HTTP.
  Service account riêng chỉ đọc 3 secret (token, ID tài khoản, ID sheet). Chi tiết: [03-trien-khai.md](03-trien-khai.md) mục 9.

## 4. Bản ghi plan v2 (làm lại file plan)

Plan v2 là **một document trong Firestore** thay cho file JSON + `plans/.index`. Phần `ops` giữ đúng cấu trúc v1 để dùng lại
`validatePlanStructure`, guard và `apply`. Phần mới là trạng thái, người duyệt, hạn dùng và kết quả.

### 4.1 Cấu trúc

```jsonc
{
  "plan_id": "pl_20261222T0915_7f3a",          // do server sinh, không đoán được
  "schema_version": 2,
  "context": "kids · marketing · main",           // ngữ cảnh của service (COMPANY · DEPARTMENT · ACCOUNT)
  "policy_version": "1.0.0+3f9a0c1d2e4b",        // version + băm thư mục rule của image đã kiểm tra plan
  "account_id": "…",                             // act_ id, đối chiếu với biến môi trường lúc apply
  "action": "set-budget",
  "description": "Đổi ngân sách ngày ad set … 500.000 ₫ → 600.000 ₫",
  "ops": [ /* giữ nguyên cấu trúc v1: method, path, params, ref, summary */ ],
  "warnings": [ "…" ],                           // cảnh báo của policy (vd. Đồ chơi, STORE+NAT) để hiện trong bảng
  "sha256": "…",                                 // băm của bản chuẩn hoá {context, policy_version, account_id, ops}
  "status": "pending_approval",
  "created_at": "2026-12-22T09:15:00+07:00",
  "created_via": "mcp",                          // mcp | cli
  "requested_by": "<email người đăng nhập connector>",
  "expires_at": "2026-12-22T13:15:00+07:00",     // quá hạn thì phải lập plan mới
  "approval": null,                              // { by, at, sha256 } khi được duyệt
  "result": null                                 // { done: [...], failed_at, error } sau apply
}
```

### 4.2 Trạng thái

```
pending_approval ──duyệt──► approved ──apply──► applying ──► done
       │                        │                     └────► stopped   (dừng ở lỗi đầu tiên, liệt kê cái đã làm)
       ├──hết hạn──► expired    ├──hết hạn──► expired
       └──từ chối──► rejected   └──preflight guard từ chối──► rejected
```

- Chỉ **người** chuyển `pending_approval → approved`, qua trang `/approve`. Không có MCP tool nào làm việc này.
- `approved → applying` đổi trong **một transaction Firestore**: hai lệnh apply cùng lúc thì chỉ một lệnh chạy.
- `done`, `stopped`, `rejected`, `expired` là trạng thái cuối. Không chạy lại; cần làm tiếp thì lập plan mới (giống v1).

### 4.3 Điều kiện để apply

Apply được kích hoạt khi người duyệt bấm **"Duyệt và chạy"** trên `/approve` (hoặc "Chạy" với plan đã duyệt mà chưa chạy được),
hoặc khi Claude gọi `apply_plan(plan_id)` theo yêu cầu chạy lại. Cả hai chỉ gửi lên Meta khi **tất cả** đúng:

1. `status = approved` và `approval.sha256` = `sha256` tính lại từ nội dung plan (plan không bị sửa sau khi duyệt).
2. Chưa quá `expires_at`.
3. `control/halt.on = false`, kiểm tra lại trước **từng** thao tác.
4. `account_id` khớp biến môi trường; `policy_version` khớp image đang chạy (deploy rule mới thì plan cũ phải lập lại).
5. Preflight: đọc lại đối tượng từ Meta và chạy lại toàn bộ guard + policy, như v1.
6. Plan gộp (op `SHEET` đứng đầu, sau đó op Meta; ví dụ `plan_post_ads` với `items` / `budget_change`, `plan_budget_*` kèm spend_cap, `plan_combine`; một lần đề xuất một link): preflight đọc lại cả sheet lẫn Meta, có lỗi thì không ghi gì cả; khi chạy ghi sheet trước (một lệnh), ghi lỗi thì dừng, không gửi Meta; Meta lỗi giữa chừng thì sheet đã ghi giữ nguyên và nằm trong `result.done`.

### 4.4 So với v1

| | v1 | v2 |
|---|---|---|
| Nơi lưu | `plans/*.json`, hash trong `plans/.index` | Firestore `plans/{plan_id}`, hash trong chính bản ghi |
| Chống sửa plan | Hash file khớp index | Hash khớp lúc duyệt; client không ghi được Firestore |
| Duyệt | Người gõ "duyệt" trong chat, Claude tự giữ quy tắc | Người bấm trên `/approve`, server ghi nhận |
| Chống chạy lại | Tìm hash trong `logs/actions.jsonl` | Transaction đổi trạng thái |
| Hạn dùng | Không có | `expires_at`, mặc định 5 phút |

Lõi plan/apply làm việc qua một interface lưu trữ: Firestore khi chạy thật, bộ nhớ trong khi chạy test.

## 5. MCP tool cho Claude

| Tool | Ghi lên Meta? | Mô tả |
|---|---|---|
| `get_rules(topic?)` | Không | Trả rule markdown và policy của ngữ cảnh service đang chạy. Nguồn duy nhất, không copy rule vào Project |
| `check()` | Không | Kiểm tra quyền token và tài khoản, báo đỏ nếu quyền nguy hiểm |
| `report(...)`, `analyze(...)` | Không | Như v1 |
| `list_campaigns(filter)` | Không | Lệnh còn thiếu ở v1 |
| `read_post(url_or_id)` | Không | Định dạng, công khai, thuộc Page nào (ad.md A8–A10) |
| `read_budget(campaign_name)` | Không | Dòng ngân sách trong sheet: tổng, đã chi, còn lại |
| `report_budget(month?)`, `suggest_budget_allocation(month?)`, `suggest_budget_transfers(month?)` | Không | Ngân sách của nhóm và nền tảng service quản lý trong sheet: trần, đã phân bổ, đã chi, dự kiến; gợi ý phân bổ đầu tháng và điều chuyển (rule business, KidsPlaza campaign.md C29) |
| `read_taxonomy(query?)` | Không | Tra bảng phân loại sản phẩm ở tab taxonomy của file ngân sách |
| `plan_budget_allocation`, `plan_budget_transfer`, `plan_budget_additional` | Không | Plan ghi sheet ngân sách (op `SHEET`): chỉ 3 cột ngân sách, dòng của nền tảng + nhóm được quản lý, tháng hiện tại / tháng sau, trong trần; lúc chạy đọc lại ô, đổi thì dừng (guard `src/guard/sheet.js`) |
| `optimize_spend(goal?, campaign_id?, filters?)` | Không | Tối ưu chi tiêu hằng ngày nhiều camp (rule business, KidsPlaza adset.md S26): gợi ý ngân sách ngày, cảnh báo bài không tiêu hết / dự kiến vượt tổng kèm gợi ý điều chuyển |
| `review_spend(campaign_id)` | Không | Chi tiêu tháng từng ad set của một campaign và gợi ý chỉnh ngân sách ngày theo rule (adset.md S18, S19); không lập plan |
| `plan_set_status`, `plan_set_budget` (một hoặc nhiều ad set), `plan_rename_campaign` | Không | Tạo bản ghi plan, trả bảng + **link duyệt** |
| `plan_combine(plan_ids)` | Không | Gộp các plan đang chờ duyệt của cùng một đề xuất thành một plan (một link); plan cũ bị huỷ (`result.merged_into`). Trùng lặp được gộp, mâu thuẫn thì từ chối |
| `plan_create_from_template` | Không | Tạo từ template; guard chặn khi giai đoạn hiện tại chưa mở tạo mới. `plan_create_post_ads` theo rule KidsPlaza làm sau |
| `get_status` | Không | Kill switch, số plan đã apply hôm nay, phiên bản bộ rule |
| `get_plan(plan_id)` | Không | Xem bảng và trạng thái |
| `apply_plan(plan_id)` | **Có** | Chỉ chạy khi đủ điều kiện mục 4.3; plan ngân sách thì ghi sheet thay vì Meta |

Không có tool cho: duyệt plan, `halt`/`panic`, đọc hay đổi secret, đổi trần, đổi rule. Những việc đó chỉ con người làm.

## 6. Luồng một lệnh từ điện thoại

```
1. Người   : (Project KidsPlaza Ads) "set ads bài <link> cho Bỉm, 500.000 ₫/ngày"
2. Claude  : get_rules → read_post → list_campaigns → hỏi lại chỗ thiếu (ngành, camp nào…)
3. Claude  : plan_… → server chạy guard + policy → lưu plan → trả bản gọn + link /approve/<plan_id>
4. Claude  : tóm tắt 1–3 dòng, nêu cảnh báo, link duyệt ở dòng cuối (chi tiết nằm trên trang duyệt)
5. Người   : chạm link (phiên đăng nhập giữ 30 ngày) → đọc tóm tắt và thẻ thay đổi (do server dựng, không phải Claude)
             → chạm "Duyệt và chạy"
6. Server  : duyệt → kiểm tra 4.3 → gửi Meta → trang hiện kết quả ngay
7. Claude  : (khi người dùng quay lại chat) get_plan → báo kết quả trung thực, kể cả khi dừng giữa chừng
```

Trang `/approve` dựng bảng **từ chính bản ghi trong Firestore**. Người duyệt cái server sẽ chạy, không phải lời Claude kể lại.
`/approve` (không có plan_id) liệt kê các plan đang chờ duyệt; trang ghim được ra màn hình chính điện thoại (`/manifest.webmanifest`).

## 7. Đăng nhập

- **Connector của Claude:** custom connector trên gói Pro dùng OAuth. Server đóng vai trò OAuth authorization server cho connector
  và ủy quyền đăng nhập cho Google. Chỉ email trong allowlist (biến môi trường) được cấp phiên.
  Không dùng connector không đăng nhập hoặc chỉ dựa vào URL bí mật.
- **Trang `/approve`, `/halt`:** đăng nhập Google, cùng allowlist, phiên giữ 30 ngày để duyệt nhanh trên điện thoại; mỗi lần duyệt vẫn kiểm CSRF và mã băm của plan.
- Đây là phần tốn công nhất của giai đoạn 2. Cần thử sớm với connector thật trước khi làm các phần khác.

## 8. An toàn và khẩn cấp

| Lớp | v2 |
|---|---|
| Quyền Meta | Giữ nguyên v1: system user Employee, chỉ `ads_management`, `ads_read` (+ quyền đọc Page) |
| Guard + policy | Chạy trên server lúc plan, lúc preflight và trước từng thao tác. Guard đọc `policy.json` thật |
| Người duyệt | Trang `/approve`, mục 4.2–4.3 |
| Kill switch | `/halt` bật `control/halt`. Apply đang chạy dừng ở thao tác kế tiếp |
| Dừng mạnh hơn | Người tắt service Cloud Run hoặc disable version secret trên Console |
| Che token | `redact.js` của v1 cho mọi log và mọi kết quả tool |
| Giới hạn tần suất | Tối đa N plan apply mỗi ngày (biến môi trường), vượt thì từ chối |
| Chốt cuối | Account spending limit trên Ads Manager, công cụ không chạm vào |

Lệnh `panic` (tắt mọi ad `[AI]`) chuyển thành nút trên `/halt`, chỉ người bấm.

## 9. Dùng lại code v1

| File v1 | Ở v2 |
|---|---|
| `src/guard/rules.js`, `money.js`, `scope.js`, `errors.js` | Giữ, thêm đọc `policy.json` |
| `src/meta.js`, `redact.js`, `format.js`, `template.js` | Giữ |
| `src/plan.js`, `apply.js` | Tách lõi khỏi phần in ra terminal, làm việc qua interface lưu trữ |
| `src/guard/integrity.js`, `halt.js`, `log.js` | Viết lại trên Firestore (bỏ bản file) |
| `src/config.js` | Token, ID tài khoản đọc từ Secret Manager; Page đọc từ `pages.json`; trần và phiên bản API từ biến môi trường |
| Bỏ | `cli.js`, `src/panic.js` (thành nút trên `/halt`), `dotenv`, `.env.example`, `.claude/skills`, `.claude/agents`, hook `.halt` |
| Mới | `src/mcp/` (server MCP), `src/web/` (trang duyệt, halt), `src/auth/` (OAuth) |

## 10. Lộ trình

| Giai đoạn | Làm gì | Ghi lên Meta? | Xong khi |
|---|---|---|---|
| 0 ✅ (trừ policy) | Bỏ phần local; guard đọc `policy.json`; sửa `npm test` trên Windows; tách lõi plan/apply khỏi terminal; tạo project GCP + secret; config đọc Secret Manager | Không | `npm test` đạt hết, lõi chạy được không cần `.env` |
| 1 ✅ code, chờ deploy | Service account Cloud Run; MCP server chỉ có tool đọc; OAuth; thêm connector | **Không** | Gọi `report` từ app Claude trên điện thoại |
| 2 ✅ code, chờ deploy | Bản ghi plan Firestore, `/approve`, `apply_plan`, `/halt`, audit log | Có | Đổi ngân sách 1 ad set thử từ điện thoại, có duyệt |
| 3 ⏳ có `list_campaigns`, `read_post` | `list_campaigns`, `read_post`, tra mã tỉnh, đọc sheet ngân sách | Không | Lập được plan set ads 1 bài từ link |
| 4 | Cloud Scheduler: cảnh báo cuối tháng, vượt ngân sách, bật sau 20:00 | Không | Cảnh báo tới đúng kênh |

Mỗi giai đoạn merge vào `branch_1x` khi đạt; chỉ lên `main` khi giai đoạn 2 chạy ổn trên tài khoản thật.
Giai đoạn 0 còn thiếu: guard chưa đọc `policy.json` (bản nháp). Giới hạn của giai đoạn 1 KidsPlaza vẫn do `src/guard/scope.js` thực thi.
Khi có kill switch, tool chỉ đọc (`report`, `check`, `get_rules`…) vẫn chạy để xem tình hình; tool lập plan và `apply_plan` bị chặn.

## 11. Chi phí ước tính

Với vài chục lệnh mỗi ngày, Cloud Run (tắt khi không dùng), Firestore, Secret Manager và Cloud Logging đều nằm trong hoặc
gần mức miễn phí, khoảng 0–5 USD/tháng. Cần kiểm lại theo bảng giá GCP hiện hành khi tạo project. Budget alert ở 3.1 báo nếu vượt.
Lượt dùng Claude tính vào gói Pro: mỗi lệnh set ads tốn nhiều lượt hơn một câu chat thường.

## 12. Cần chốt trước khi bắt đầu

- [x] Tên project: `mcp-ads-external-agent-prod` (chung test và prod), vùng `asia-southeast1`.
- [x] Hạn dùng mặc định của plan: 5 phút (người dùng chốt 2026-12-25).
- [ ] Giới hạn số plan apply mỗi ngày.
- [ ] Kênh nhận cảnh báo ở giai đoạn 4 (email, Google Chat, Zalo…).
- [x] Ai viết code v2: người dùng cho Claude toàn quyền với repo (2026-12-22), trừ bí mật phải qua Secret Manager. Sửa `src/guard/`
      vẫn cần test và người dùng review diff.
