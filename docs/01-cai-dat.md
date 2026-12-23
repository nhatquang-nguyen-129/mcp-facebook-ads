# 01 — Cài đặt phía Meta và Google Cloud

Toàn bộ trang này **do con người tự làm**. Token và ID tài khoản quảng cáo chỉ được đưa vào **Google Secret Manager
qua giao diện Console**: không ghi vào repo, không gõ ở terminal, không dán vào chat với Claude.
Page ID và Instagram ID không phải bí mật: điền thẳng vào `rules/kids/marketing/accounts/main/pages.json` (mục 3).

## 1. Meta: app, system user và token

Làm cho **từng BM** (BM test trước, BM KidsPlaza sau). Bảng tên, `{ACCOUNT}` = `test` hoặc `main`:

| Tài nguyên | BM test | BM KidsPlaza |
|---|---|---|
| App | `kids-app-mcp-ads-marketing-test` | `kids-app-mcp-ads-marketing-main` |
| System user | `kids-su-mcp-ads-marketing-test` | `kids-su-mcp-ads-marketing-main` |
| Secret token (GCP) | `kids_secret_marketing_facebook_token_access_test` | `kids_secret_marketing_facebook_token_access_main` |
| Secret ID tài khoản (GCP) | `kids_secret_marketing_facebook_account_id_test` | `kids_secret_marketing_facebook_account_id_main` |

**Không** dùng token cá nhân hay token của ETL (`kids_secret_all_facebook_token_access_user`): đó là user token (có `public_profile`),
gắn với một người, thiếu quyền đọc Page và nếu có `ads_management` thì ghi được trên mọi tài khoản của người đó. MCP dùng token của
system user, chỉ có quyền trên tài sản được gán. Tạo token mới không làm token cũ mất hiệu lực: ETL vẫn chạy bình thường.

### 1.1 Tạo app riêng cho MCP

App thuộc **tài khoản Facebook của người tạo** (giao diện developer không có nút đổi BM) và **chỉ gắn được một BM**, chọn lúc tạo.
Mỗi BM một app, không dùng chung app của ETL: thu hồi độc lập, hạn mức API riêng.

1. developers.facebook.com → **My Apps → Create app**.
2. Tên app theo bảng trên. Meta không cho tên app chứa "facebook", "fb", "meta", "instagram", nên dùng `mcp-ads`.
3. **Add use cases**: chỉ tick **Create & manage ads with Marketing API**. Không tick *app ads with Meta Ads Manager*, *Facebook Login*,
   Threads, Instant Game, WhatsApp. Use case chỉ là danh sách quyền **có thể xin**; quyền thật của token chọn ở bước 1.4.
4. Bước **Business portfolio**: chọn đúng BM (BM test cho app `…-test`).
5. Tạo xong, kiểm tra: Business Settings của BM đó (business.facebook.com/settings) → **Accounts → Apps** có app này.
   Chưa có thì **Add → Connect an app ID**.
6. App mới ở mức **Standard access** là đủ (chỉ quản lý tài khoản thuộc chính BM của app), không cần App Review.

### 1.2 Tạo system user

Business Settings → **Users → System users → Add**: tên theo bảng trên, vai trò **Employee**. **Không** chọn Admin.

### 1.3 Gán tài sản cho system user

Chọn system user → **Assign assets**, từng loại, chỉ bật đúng quyền dưới đây:

| Loại | Chọn | Quyền |
|---|---|---|
| **Ad accounts** | Tài khoản quảng cáo của BM | **Manage campaigns**, **View performance**. Không bật *Manage ad account* |
| **Pages** | Page chạy quảng cáo (KidsPlaza.vn; ở test là Page test) | **Advertise** (*Create ads*), **Analyze** (*View insights*). Thiếu Advertise thì không tạo được ad từ bài |
| **Apps** | App ở bước 1.1 | Mức thấp nhất được phép. Thiếu bước này thì app không hiện ở bước 1.4 |

Tài khoản quảng cáo của BM test phải dùng **VND** và múi giờ **Asia/Saigon**.

### 1.4 Tạo token

System user → **Generate new token**:

1. **App**: chọn app ở bước 1.1.
2. **Hạn token**: nên có hạn (ví dụ 60 ngày) và đặt lịch nhắc thay token (xoay token: [tài liệu 03](03-trien-khai.md) bước 8).
3. **Quyền, chỉ tick 4 ô**: `ads_management`, `ads_read`, `pages_show_list`, `pages_read_engagement`.
   **Không** tick `business_management`, `pages_manage_posts`, `pages_messaging`, `read_insights` hay quyền nào khác.
   Không thấy `pages_show_list` / `pages_read_engagement`: App Dashboard → **Use cases** → *Create & manage ads with Marketing API* →
   **Customize** để thêm; vẫn không có thì thêm use case quản lý Page, nhưng lúc tạo token vẫn chỉ tick 4 quyền trên.
   Hai quyền đọc Page cần cho `read_post` (đọc bài, xác định bài thuộc Page nào trước khi lập plan, ad.md A8).
4. **Generate token** → copy. Token chỉ hiện một lần.

### 1.5 Đưa token vào Secret Manager ngay

Console GCP, project **`mcp-ads-external-agent-prod`** (không phải project data) → **Security → Secret Manager → Create secret**:
tên theo bảng trên, dán token vào *Secret value* → Create. Không lưu token ở chỗ nào khác (note, chat, file).
ID tài khoản quảng cáo (chỉ chữ số, bỏ `act_`) tạo secret theo bảng trên cùng cách.

### 1.6 Kiểm tra token

developers.facebook.com/tools/debug/accesstoken, dán token **trong trình duyệt của bạn** (không dán vào chat) → *Debug*:

- **Type** = `System User`;
- **App** = app ở bước 1.1;
- **Scopes** đúng 4 quyền ở bước 1.4, **không có** `public_profile`.

Sai một trong ba thì revoke token đó (System user → Revoke tokens) và tạo lại.

### 1.7 Giới hạn chi tiêu tài khoản

Ads Manager → Billing & payments → Payment settings → *Account spending limit*. Đặt một trần chấp nhận mất trong trường hợp xấu nhất.
Đây là chốt chặn cuối, công cụ không chạm vào. Ở BM test, ngoài trần này, tài khoản `test` còn bị guard chặn mọi lệnh bật
(`allow_activate: false`), mọi thứ agent tạo nằm ở PAUSED.

## 2. Google Cloud: project riêng

1. Tạo project mới `mcp-ads-external-agent-prod`, tách khỏi project report. Môi trường test (BM dự phòng, làm trước) và prod (KidsPlaza)
   chạy chung project này, mỗi tài khoản (`ACCOUNT=test`, `ACCOUNT=main`) có service, secret, Firestore database riêng: xem [tài liệu 03](03-trien-khai.md). Gắn billing, đặt **budget alert** (ví dụ 10 USD/tháng).
2. Bật API (Console → APIs & Services → Library): **Cloud Run Admin API**, **Secret Manager API**, **Google Cloud Firestore API**
   (không phải *Firestore Key Visualizer API*), **Cloud Build API**, **Artifact Registry API**, **Google Sheets API** (đọc sheet ngân sách). Lệnh tương ứng ở [tài liệu 03](03-trien-khai.md) bước 1.
3. Firestore: mỗi tài khoản một database riêng, tạo ở [tài liệu 03](03-trien-khai.md) bước 2.

## 3. Secret Manager

Console → **Security → Secret Manager → Create secret**. Tên secret theo quy ước của các repo ETL
`{COMPANY}_secret_{DEPARTMENT}_{trường}_{ACCOUNT}`; danh sách đầy đủ ở [tài liệu 03](03-trien-khai.md) bước 4. Hai secret của Meta (ví dụ `ACCOUNT=main`):

| Tên secret | Giá trị |
|---|---|
| `kids_secret_marketing_facebook_token_access_main` | Token ở bước 1.4 (quyền ghi quảng cáo, không dùng chung token chỉ đọc của ETL) |
| `kids_secret_marketing_facebook_account_id_main` | ID tài khoản quảng cáo, chỉ chữ số (bỏ `act_`) |

Page không đặt trong Secret Manager: điền `page_id` (và `instagram_id` nếu có) của từng Page vào
[`rules/kids/marketing/accounts/main/pages.json`](../rules/kids/marketing/accounts/main/pages.json), commit rồi deploy. Mỗi Page phải được gán cho system user ở bước 1.3.

Sau đó cấp quyền **Secret Manager Secret Accessor** trên **từng secret** (không cấp ở mức project) cho service account của
Cloud Run của đúng tài khoản đó (`kids-sa-mcpads-marketing-main`, ở test là `kids-sa-mcpads-marketing-test`), xem [tài liệu 03](03-trien-khai.md) bước 4. Không cần cấp cho tài khoản
cá nhân: không chạy server trên máy (test đã giả lập Google), nên cũng không chạy `gcloud auth application-default login`.

**Xoay token:** tạo token mới ở Meta → *Add new version* cho secret token → deploy lại service (tài liệu 03 bước 8) →
disable version cũ → revoke token cũ ở Meta.

## 4. Khi có sự cố

1. Bật kill switch trên trang `/halt` của server (khi đã có, giai đoạn 2).
2. Nếu chưa chắc: tắt service Cloud Run, hoặc disable version của secret token Meta.
3. Vào Ads Manager tắt các ad có tên bắt đầu bằng `[AI] `.
4. Revoke token của system user ở Business Settings.
