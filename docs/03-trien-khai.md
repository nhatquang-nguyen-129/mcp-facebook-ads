# 03 — Triển khai lên Google Cloud và nối với Claude

Làm sau [tài liệu 01](01-cai-dat.md) (system user Meta, project GCP, ba secret Meta). Các lệnh `gcloud` dưới đây
**không in hay nhận giá trị bí mật nào**; bí mật luôn nhập qua Console hoặc sinh ngẫu nhiên và chuyển thẳng vào Secret Manager.

Quy ước: project `ops-agents`, vùng `asia-southeast1`, service `meta-ads-agent`. Đổi nếu dùng tên khác.

```bash
gcloud config set project ops-agents
REGION=asia-southeast1
```

## 1. API, Firestore, Artifact Registry

```bash
gcloud services enable run.googleapis.com secretmanager.googleapis.com firestore.googleapis.com \
  cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud firestore databases create --location=$REGION --type=firestore-native
gcloud artifacts repositories create mcp --repository-format=docker --location=$REGION
```

Chặn mọi truy cập Firestore từ client: Console → Firestore → **Rules** → dán nội dung [deploy/firestore.rules](../deploy/firestore.rules) → Publish.

Tuỳ chọn, để Firestore tự dọn dữ liệu OAuth hết hạn: Firestore → **TTL** → thêm policy cho các collection group
`kv_pending`, `kv_code`, `kv_refresh`, trường `expires_at`.

## 2. Service account cho Cloud Run

```bash
gcloud iam service-accounts create meta-ads-runtime --display-name="mcp-facebook-ads runtime"
SA=meta-ads-runtime@ops-agents.iam.gserviceaccount.com
gcloud projects add-iam-policy-binding ops-agents --member=serviceAccount:$SA --role=roles/datastore.user
```

Không cấp quyền nào khác ở mức project. Quyền đọc secret cấp **từng secret** ở bước 4.

## 3. Google OAuth client (đăng nhập bằng Google)

Console → **APIs & Services**:

1. **OAuth consent screen**: User type *External*, trạng thái *Testing*, thêm email của bạn vào *Test users*.
   Scope chỉ cần `openid`, `email`.
2. **Credentials → Create credentials → OAuth client ID** → *Web application*.
   *Authorized redirect URIs* điền sau khi có URL service (bước 6): `https://<URL service>/oauth/google/callback`.
3. Ghi lại **Client ID** (không bí mật). **Client secret** dán vào Secret Manager ở bước 4.

## 4. Thêm hai secret còn lại

Ngoài ba secret ở tài liệu 01 (`meta-access-token`, `meta-ad-account-id`, `meta-page-id`):

| Secret | Cách tạo |
|---|---|
| `google-oauth-client-secret` | Console → Secret Manager → Create secret → dán Client secret ở bước 3 |
| `oauth-signing-key` | Khoá ký token, ngẫu nhiên, ≥ 32 ký tự. Sinh và chuyển thẳng vào Secret Manager, không hiện ra màn hình: `openssl rand -base64 48 \| gcloud secrets create oauth-signing-key --data-file=-` |

Cấp quyền đọc cho service account trên **từng** secret:

```bash
for s in meta-access-token meta-ad-account-id meta-page-id google-oauth-client-secret oauth-signing-key; do
  gcloud secrets add-iam-policy-binding $s --member=serviceAccount:$SA --role=roles/secretmanager.secretAccessor
done
```

## 5. Deploy lần đầu

Cloud Build cần quyền deploy: Console → Cloud Build → **Settings** → bật *Cloud Run Admin* và *Service Account User*.

```bash
gcloud builds submit --config=deploy/cloudbuild.yaml --substitutions=SHORT_SHA=$(git rev-parse --short HEAD)
```

Lần đầu service chưa chạy được vì thiếu `PUBLIC_URL`. Lấy URL rồi đặt biến môi trường:

```bash
URL=$(gcloud run services describe meta-ads-agent --region=$REGION --format='value(status.url)')
gcloud run services update meta-ads-agent --region=$REGION --update-env-vars=\
PUBLIC_URL=$URL,ALLOWED_EMAILS=<email-cua-ban>,GOOGLE_OAUTH_CLIENT_ID=<client-id>,BUSINESS=kidsplaza
```

Ghim version secret để xoay token có kiểm soát (ví dụ `SECRET_VERSION_META_ACCESS_TOKEN=1`); không đặt thì dùng `latest`.

Quay lại bước 3, điền redirect URI `$URL/oauth/google/callback`.

Kiểm tra: mở `$URL/healthz` (phải ra `ok`), rồi mở `$URL/halt`: đăng nhập Google, thấy "Đang hoạt động bình thường".

### Biến môi trường

| Biến | Bắt buộc | Mặc định | Ý nghĩa |
|---|---|---|---|
| `PUBLIC_URL` | ✓ | | URL gốc của service |
| `ALLOWED_EMAILS` | ✓ | | Email được đăng nhập, ngăn bằng dấu phẩy |
| `GOOGLE_OAUTH_CLIENT_ID` | ✓ | | Client ID ở bước 3 |
| `GCP_PROJECT` | ✓ | (Cloud Build đặt) | Project chứa secret và Firestore |
| `BUSINESS` | | `kidsplaza` | Bộ quy tắc `rules/<business>/` |
| `META_MAX_DAILY_BUDGET` | | `2000000` | Trần ngân sách ngày (VNĐ) |
| `META_MAX_BUDGET_STEP_PCT` | | `20` | Bước tăng ngân sách tối đa (%) |
| `META_API_VERSION` | | `v24.0` | Phiên bản Graph API |
| `PLAN_TTL_HOURS` | | `4` | Plan hết hạn sau số giờ này |
| `MAX_APPLIES_PER_DAY` | | `20` | Số plan apply tối đa mỗi ngày |
| `SECRET_VERSION_<KEY>` | | `latest` | Ghim version secret, ví dụ `SECRET_VERSION_META_ACCESS_TOKEN` |

## 6. Deploy tự động

Console → Cloud Build → **Triggers → Connect repository** (GitHub `mcp-facebook-ads`) → Create trigger:
sự kiện *Push to branch* `^branch_1x$`, cấu hình `deploy/cloudbuild.yaml`. Mỗi lần push: chạy test → build → deploy.
Test hỏng thì không deploy.

## 7. Nối với Claude (gói Pro)

1. claude.ai trên web → **Settings → Connectors → Add custom connector**.
   Tên `Meta Ads KidsPlaza`, URL `https://<URL service>/mcp`.
2. Claude mở trang đăng nhập Google: chọn email trong `ALLOWED_EMAILS`.
3. Tạo **Project** "KidsPlaza Ads", phần hướng dẫn (instructions) ghi ngắn:
   > Dùng connector Meta Ads KidsPlaza. Trước khi lập plan, gọi get_rules. Mọi thay đổi: plan → trình bảng → đưa link duyệt →
   > tôi bấm "Duyệt và chạy" trên trang duyệt → khi tôi quay lại, get_plan để báo kết quả. Không tự đặt force.
4. Bật connector trong Project. Từ đây dùng được trên app điện thoại.

Thử an toàn trước: `get_status`, `check`, `report`. Chưa lập plan cho tới khi `check` không còn cảnh báo đỏ.

## 8. Xoay token Meta

1. Tạo token mới ở Business Settings.
2. Secret Manager → `meta-access-token` → **New version** → dán.
3. Nếu đã ghim version: `gcloud run services update meta-ads-agent --region=$REGION --update-env-vars=SECRET_VERSION_META_ACCESS_TOKEN=<số mới>`.
   Không ghim thì deploy lại hoặc đợi instance mới (tối đa vài phút sau khi không còn request).
4. Disable version cũ, revoke token cũ ở Meta.
