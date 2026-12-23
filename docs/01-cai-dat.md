# 01 — Cài đặt phía Meta và Google Cloud

Toàn bộ trang này **do con người tự làm**. Token và ID tài khoản quảng cáo chỉ được đưa vào **Google Secret Manager
qua giao diện Console**: không ghi vào repo, không gõ ở terminal, không dán vào chat với Claude.
Page ID và Instagram ID không phải bí mật: điền thẳng vào `rules/kidsplaza/pages.json` (mục 3).

## 1. Meta: system user và token

Trong **Business Settings** (business.facebook.com/settings):

1. **Users → System users → Add**: đặt tên (ví dụ `mcp-ads`), vai trò **Employee**. **Không** chọn Admin.
2. **Assign assets** cho system user:
   - **Ad accounts** → chọn tài khoản → chỉ bật **Manage campaigns** và **View performance**. Không bật *Manage ad account*.
   - **Pages** → chọn Page KidsPlaza.vn → chỉ bật **Advertise** và **Analyze**.
3. **Generate new token** cho system user:
   - Hạn token: nên có hạn (ví dụ 60 ngày) và đặt lịch nhắc thay token.
   - Scope **chỉ** tick: `ads_management`, `ads_read`, `pages_show_list`, `pages_read_engagement`.
   - **Không** tick `business_management`, `pages_manage_posts`, `pages_messaging`.
   - Token chỉ hiện một lần. Dán thẳng vào Secret Manager (bước 3), không lưu ở chỗ khác.
4. **Account spending limit**: Ads Manager → Billing & payments → Payment settings → *Account spending limit*.
   Đặt một trần chấp nhận mất trong trường hợp xấu nhất. Đây là chốt chặn cuối, công cụ không chạm vào.

## 2. Google Cloud: project riêng

1. Tạo project mới (đề xuất `ops-agents`), tách khỏi project report. Gắn billing, đặt **budget alert** (ví dụ 10 USD/tháng).
2. Bật API: Secret Manager, Cloud Run, Firestore, Cloud Build, Artifact Registry.
3. Tạo Firestore, Native mode, vùng `asia-southeast1`.

## 3. Secret Manager

Console → **Security → Secret Manager → Create secret**. Tạo từng secret, dán giá trị vào ô *Secret value*:

| Tên secret | Giá trị |
|---|---|
| `meta-access-token` | Token ở bước 1.3 |
| `meta-ad-account-id` | ID tài khoản quảng cáo, chỉ chữ số (bỏ `act_`) |

Page không đặt trong Secret Manager: điền `page_id` (và `instagram_id` nếu có) của từng Page vào
[`rules/kidsplaza/pages.json`](../rules/kidsplaza/pages.json), commit rồi deploy. Mỗi Page phải được gán cho system user ở bước 1.

Sau đó cấp quyền **Secret Manager Secret Accessor** trên **từng secret** (không cấp ở mức project) cho:
- tài khoản Google của người phát triển, để chạy thử trên máy bằng `gcloud auth application-default login`;
- service account `meta-ads-runtime` khi tạo Cloud Run (giai đoạn 1, [tài liệu 02](02-kien-truc.md) mục 3.3).

**Xoay token:** tạo token mới ở Meta → *Add new version* cho `meta-access-token` → đổi số version trong Cloud Run và deploy lại →
disable version cũ → revoke token cũ ở Meta.

## 4. Khi có sự cố

1. Bật kill switch trên trang `/halt` của server (khi đã có, giai đoạn 2).
2. Nếu chưa chắc: tắt service Cloud Run, hoặc disable version của `meta-access-token`.
3. Vào Ads Manager tắt các ad có tên bắt đầu bằng `[AI] `.
4. Revoke token của system user ở Business Settings.
