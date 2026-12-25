# 03 — Triển khai lên Google Cloud và nối với Claude

Làm sau [tài liệu 01](01-cai-dat.md) (system user Meta, project GCP). Các lệnh `gcloud` dưới đây
**không in hay nhận giá trị bí mật nào**; bí mật luôn nhập qua Console hoặc sinh ngẫu nhiên và chuyển thẳng vào Secret Manager.

## Quy ước đặt tên (giống các repo ETL)

Mỗi **tài khoản** là một bộ biến môi trường `COMPANY` / `PROJECT` / `DEPARTMENT` / `ACCOUNT` và một service Cloud Run riêng,
deploy từ **cùng một image**. Mọi tên tài nguyên ghép từ bộ biến này, code không gắn cứng business nào
(`src/deployment.js`). Rule riêng của business nằm ở `rules/{COMPANY}/{DEPARTMENT}/`, phần riêng từng tài khoản ở `accounts/{ACCOUNT}/`.

Project chung: `mcp-ads-external-agent-prod` (`external` = hệ thống ads bên ngoài như Meta, tách với các hệ thống ads nội bộ sau này),
vùng `asia-southeast1`. Hai tài khoản của KidsPlaza:

| | **test** (làm trước) | **main** (prod) |
|---|---|---|
| Meta | BM dự phòng | BM KidsPlaza |
| App / system user Meta | `kids-app-mcp-ads-marketing-test` / `kids-su-mcp-ads-marketing-test` | `kids-app-mcp-ads-marketing-main` / `kids-su-mcp-ads-marketing-main` |
| Biến | `COMPANY=kids` `DEPARTMENT=marketing` `ACCOUNT=test` | `COMPANY=kids` `DEPARTMENT=marketing` `ACCOUNT=main` |
| Cloud Run service | `kids-service-mcp-facebook-ads-marketing-test` | `kids-service-mcp-facebook-ads-marketing-main` |
| Service account | `kids-sa-mcpads-marketing-test` | `kids-sa-mcpads-marketing-main` |
| Firestore database | `kids-firestore-mcp-facebook-ads-marketing-test` | `kids-firestore-mcp-facebook-ads-marketing-main` |
| Secret | `kids_secret_marketing_…_test` | `kids_secret_marketing_…_main` |
| Rule | `rules-test/kids/marketing/` (bản copy riêng, `RULES_ROOT=rules-test`) | `rules/kids/marketing/` |
| Connector trên claude.ai | `Meta Ads · kids · TEST` | `Meta Ads · kids · marketing` |

| Tài nguyên | Mẫu tên | Code kiểm tra? |
|---|---|---|
| Secret | `{COMPANY}_secret_{DEPARTMENT}_{trường}_{ACCOUNT}` (bảng ở bước 4) | ✅ chỉ đọc đúng tên này |
| Cloud Run service | `{COMPANY}-service-mcp-facebook-ads-{DEPARTMENT}-{ACCOUNT}` (≤ 49 ký tự) | ✅ tên khác thì từ chối khởi động |
| Firestore database | `{COMPANY}-firestore-mcp-facebook-ads-{DEPARTMENT}-{ACCOUNT}` | ✅ chỉ mở đúng database này |
| Service account | `{COMPANY}-sa-mcpads-{DEPARTMENT}-{ACCOUNT}` (Google giới hạn 30 ký tự) | Không (chỉ quy ước) |
| Image | `asia-southeast1-docker.pkg.dev/{PROJECT}/mcp-facebook-ads/v{version}` | Không |
| App Meta | `{COMPANY}-app-mcp-ads-{DEPARTMENT}-{ACCOUNT}`, mỗi BM một app, gắn đúng BM đó lúc tạo; không dùng chung app ETL | Không (chỉ quy ước) |
| System user Meta | `{COMPANY}-su-mcp-ads-{DEPARTMENT}-{ACCOUNT}` | Không (chỉ quy ước) |

Tên app và system user dùng `mcp-ads` thay cho `mcp-facebook-ads`: Meta không cho tên app chứa "facebook", "fb", "meta", "instagram".

Cloud Run và Firestore không cho dấu `_` nên dùng `-`; secret giữ `_` như ETL. Tài khoản `test` đọc secret `_test`, database `…-test`
và rule trong `rules-test/` (bản copy riêng cả file `.md` lẫn `policy.json`, xoá được khi thử xong), và service account test chỉ được cấp quyền trên đúng các tài nguyên đó (bước 2, 4), nên bản test không chạm
được dữ liệu của `main`. Môi trường (`prod` / `test`, nhãn **[TEST]**) ghi trong `accounts/{ACCOUNT}/account.json`.

Người dùng **không cần nói** công ty, phòng ban hay tài khoản trong chat: connector trỏ tới đúng một service, ngữ cảnh do biến môi trường
cố định và Claude không đổi được. Kết quả `get_status`, trang duyệt và hướng dẫn server gửi Claude đều ghi `kids · marketing · main`.

### Cấu hình gcloud riêng, không ảnh hưởng project khác trên máy

Máy đang đăng nhập gcloud cho project khác (ví dụ pipeline data ads) thì **không** chạy `gcloud config set project` trên cấu hình
mặc định: lệnh đó đổi project mặc định của cả máy, pipeline dựa vào project mặc định sẽ chạy nhầm sang project này.
Cũng **không** chạy `gcloud auth application-default login`: lệnh đó ghi đè đăng nhập mà code pipeline đang dùng, và deploy không cần nó.

Tạo một cấu hình gcloud riêng (làm 1 lần):

```bash
gcloud config configurations list                  # ghi nhớ cấu hình đang active (thường là "default")
gcloud config configurations create mcp-ads        # lệnh này tự chuyển sang cấu hình mới
gcloud auth login                                  # chỉ thêm tài khoản, không xoá đăng nhập cũ (bỏ qua nếu dùng chung tài khoản)
gcloud config set account <email-dung-cho-mcp>
gcloud config set project mcp-ads-external-agent-prod
gcloud config configurations activate default      # trả máy về cấu hình cũ cho pipeline
```

Mỗi lần làm việc với project này, mở terminal mới và chỉ bật cấu hình riêng **trong terminal đó** (đóng terminal là hết):

```bash
export CLOUDSDK_ACTIVE_CONFIG_NAME=mcp-ads
gcloud config list                                 # kiểm tra: project = mcp-ads-external-agent-prod
PROJECT=mcp-ads-external-agent-prod
REGION=asia-southeast1
COMPANY=kids
DEPARTMENT=marketing
ACCOUNT=test                                       # main khi làm prod
RULES_ROOT=rules-test                              # rules khi làm prod
SERVICE=$COMPANY-service-mcp-facebook-ads-$DEPARTMENT-$ACCOUNT
DB=$COMPANY-firestore-mcp-facebook-ads-$DEPARTMENT-$ACCOUNT
SA_NAME=$COMPANY-sa-mcpads-$DEPARTMENT-$ACCOUNT
SA=$SA_NAME@$PROJECT.iam.gserviceaccount.com
S=${COMPANY}_secret_${DEPARTMENT}                  # tiền tố secret
IMAGE=$REGION-docker.pkg.dev/$PROJECT/mcp-facebook-ads/v1.0.0   # đúng version trong package.json
```

## 1. API và Artifact Registry (một lần cho cả project)

```bash
gcloud services enable run.googleapis.com secretmanager.googleapis.com firestore.googleapis.com \
  cloudbuild.googleapis.com artifactregistry.googleapis.com sheets.googleapis.com
gcloud artifacts repositories create mcp-facebook-ads --repository-format=docker --location=$REGION
```

`sheets.googleapis.com` (Google Sheets API) để đọc sheet ngân sách.

## 2. Firestore và service account (mỗi tài khoản)

```bash
gcloud firestore databases create --database=$DB --location=$REGION --type=firestore-native
gcloud iam service-accounts create $SA_NAME --display-name="mcp-facebook-ads $COMPANY $DEPARTMENT $ACCOUNT"
# Chỉ được vào đúng database của tài khoản mình (IAM condition theo tên database):
gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$SA --role=roles/datastore.user \
  --condition="expression=resource.name == \"projects/$PROJECT/databases/$DB\",title=only-$ACCOUNT-db"
```

Không cấp quyền nào khác ở mức project. Quyền đọc secret cấp **từng secret** ở bước 4.

Chặn mọi truy cập Firestore từ client: Console → Firestore → chọn database → **Rules** → dán nội dung [deploy/firestore.rules](../deploy/firestore.rules) → Publish.

Tuỳ chọn, để Firestore tự dọn dữ liệu OAuth hết hạn: Firestore → **TTL** → thêm policy cho các collection group
`kv_pending`, `kv_code`, `kv_refresh`, trường `expires_at`.

## 3. Google OAuth client (đăng nhập bằng Google)

Console → **APIs & Services**:

1. **OAuth consent screen**: User type *External*, trạng thái *Testing*, thêm email của bạn vào *Test users*.
   Scope chỉ cần `openid`, `email`.
2. **Credentials → Create credentials → OAuth client ID** → *Web application*.
   *Authorized redirect URIs* điền sau khi có URL service (bước 5): `https://<URL service>/oauth/google/callback`.
   Một client dùng chung được cho nhiều tài khoản: thêm redirect URI của từng service.
3. Ghi lại **Client ID** (không bí mật). **Client secret** dán vào Secret Manager ở bước 4.

## 4. Secret (mỗi tài khoản)

| Secret (`$S` = `kids_secret_marketing`) | Giá trị | Bắt buộc |
|---|---|---|
| `${S}_facebook_token_access_${ACCOUNT}` | Token system user có quyền **ghi** quảng cáo ([tài liệu 01](01-cai-dat.md) mục 1). **Không** dùng chung token chỉ đọc `kids_secret_all_facebook_token_access_system` của ETL | ✓ |
| `${S}_facebook_account_id_${ACCOUNT}` | ID tài khoản quảng cáo, chỉ chữ số (bỏ `act_`) | ✓ |
| `${S}_budget_account_id_${ACCOUNT}` | ID sheet ngân sách (phần giữa `/d/` và `/edit` trong link sheet) | Không: chưa có thì tắt cảnh báo theo ngân sách |
| `${S}_google_oauth_client_${ACCOUNT}` | Client secret ở bước 3 | ✓ |
| `${S}_mcp_key_signing_${ACCOUNT}` | Khoá ký token, ngẫu nhiên, ≥ 32 ký tự, mỗi tài khoản một khoá | ✓ |

Secret thuộc về từng project: secret cùng tên đã có ở project data (ví dụ `kids_secret_marketing_facebook_account_id_main` của ETL)
**không** dùng được ở đây. Tạo lại secret cùng tên trong `mcp-ads-external-agent-prod` và nhập lại giá trị; không cấp quyền chéo project.

Token, ID tài khoản, ID sheet, client secret: Console → Secret Manager → **Create secret** → dán giá trị. Khoá ký sinh và chuyển thẳng
vào Secret Manager, không hiện ra màn hình:

```bash
openssl rand -base64 48 | gcloud secrets create ${S}_mcp_key_signing_${ACCOUNT} --data-file=-
```

Cấp quyền đọc cho service account trên **từng** secret của tài khoản mình:

```bash
for f in facebook_token_access facebook_account_id budget_account_id google_oauth_client mcp_key_signing; do
  gcloud secrets add-iam-policy-binding ${S}_${f}_${ACCOUNT} --member=serviceAccount:$SA --role=roles/secretmanager.secretAccessor
done
```

Sheet ngân sách: mở sheet → **Share** → thêm email `$SA` với quyền **Viewer**. Server chỉ xin quyền đọc sheet.

## 5. Build và deploy

Build giống ETL: Cloud Build chạy test, build image và push lên Artifact Registry; **không** deploy.

```bash
gcloud builds submit --config=deploy/cloudbuild.yaml
```

Đổi version: sửa `version` trong `package.json` và `_IMAGE` trong `deploy/cloudbuild.yaml` cùng lúc.

Deploy lần đầu cho tài khoản (mỗi tài khoản một service, cùng image):

```bash
gcloud run deploy $SERVICE --image=$IMAGE --region=$REGION --service-account=$SA \
  --min-instances=0 --max-instances=1 --concurrency=20 --allow-unauthenticated \
  --set-env-vars=COMPANY=$COMPANY,PROJECT=$PROJECT,DEPARTMENT=$DEPARTMENT,ACCOUNT=$ACCOUNT,RULES_ROOT=$RULES_ROOT,ALLOWED_EMAILS=<email-cua-ban>,GOOGLE_OAUTH_CLIENT_ID=<client-id>
# Lần đầu service chưa chạy được (thiếu PUBLIC_URL) nên status.url còn trống: lấy URL Cloud Run đã cấp sẵn trong annotation.
URL=$(gcloud run services describe $SERVICE --region=$REGION --format='value(metadata.annotations."run.googleapis.com/urls")' | tr -d '[]"' | cut -d, -f1)
echo $URL   # phải có dạng https://$SERVICE-<số project>.$REGION.run.app, trống thì dừng lại
gcloud run services update $SERVICE --region=$REGION --update-env-vars=PUBLIC_URL=$URL
```

Lệnh `gcloud run deploy` đầu tiên báo *container failed to start* là bình thường (chưa có `PUBLIC_URL`); log ghi rõ lý do.
Xem log khởi động: `gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="'$SERVICE'"' --limit=10 --freshness=15m --format="value(timestamp,textPayload)"`.

Lần sau chỉ đổi image: `gcloud run deploy $SERVICE --image=$IMAGE --region=$REGION` (giữ nguyên biến môi trường).
`--max-instances=1` vì giới hạn số plan/ngày đếm trong một instance.

Quay lại bước 3, điền redirect URI `$URL/oauth/google/callback`.

Kiểm tra: mở `$URL/health` (phải ra `ok`; không dùng `/healthz` vì Cloud Run giữ riêng đường dẫn kết thúc bằng z), rồi mở `$URL/halt`: đăng nhập Google, thấy "Đang hoạt động bình thường".
Service từ chối khởi động (xem log Cloud Run) nếu thiếu biến, tên service không khớp bộ biến, thiếu secret bắt buộc hay chưa có thư mục
`rules/$COMPANY/$DEPARTMENT/accounts/$ACCOUNT`.

### Biến môi trường

| Biến | Bắt buộc | Mặc định | Ý nghĩa |
|---|---|---|---|
| `COMPANY` | ✓ | | Tiền tố công ty trong tên secret, service, database, thư mục rule (`kids`) |
| `PROJECT` | ✓ | | Project GCP chứa secret và Firestore |
| `DEPARTMENT` | ✓ | | Phòng ban / thương hiệu (`marketing`) |
| `ACCOUNT` | ✓ | | Tài khoản (`main`, `test`) |
| `RULES_ROOT` | test | `rules` | Thư mục gốc của rule. Tài khoản test đặt `rules-test`. `rules/` chỉ được chứa tài khoản prod, `rules-test/` chỉ chứa tài khoản test, lệch thì từ chối khởi động |
| `PUBLIC_URL` | ✓ | | URL gốc của service |
| `ALLOWED_EMAILS` | ✓ | | Email được đăng nhập, ngăn bằng dấu phẩy |
| `GOOGLE_OAUTH_CLIENT_ID` | ✓ | | Client ID ở bước 3 |
| `META_MAX_DAILY_BUDGET` | | `2000000` | Trần ngân sách ngày (VNĐ) |
| `META_MAX_LIFETIME_BUDGET` | | `30000000` | Trần tuyệt đối ngân sách trọn đời của ad set Livestream (VNĐ, campaign.md C27) |
| `META_MAX_BUDGET_STEP_PCT` | | `20` | Bước tăng ngân sách tối đa (%) |
| `META_API_VERSION` | | `v24.0` | Phiên bản Graph API |
| `PLAN_TTL_MINUTES` | | `5` | Link duyệt (và plan) hết hạn sau số phút này kể từ lúc lập plan |
| `MAX_APPLIES_PER_DAY` | | `20` | Số plan apply tối đa mỗi ngày |

Secret luôn đọc version `latest` (giống ETL). Plan ghi phiên bản bộ rule (`version` + băm thư mục rule): sửa rule rồi deploy lại thì
plan lập theo rule cũ không chạy được, phải lập lại.

## 6. Build tự động

Console → Cloud Build → **Triggers → Connect repository** (GitHub `mcp-facebook-ads`) → Create trigger:
sự kiện *Push to branch* `^branch_1x$`, cấu hình `deploy/cloudbuild.yaml`. Mỗi lần push: chạy test → build → push image.
Test hỏng thì không có image. Deploy vẫn làm tay theo bước 5 cho từng tài khoản, test trước rồi mới `main`.

## 7. Nối với Claude (gói Pro)

1. claude.ai trên web → **Settings → Connectors → Add custom connector**.
   Tên `Meta Ads · kids · marketing` (main) hoặc `Meta Ads · kids · TEST` (test), URL `https://<URL service>/mcp`. Ở test, mọi kết quả tool
   và trang duyệt đều có nhãn **[TEST]**. Mỗi phiên chat chỉ bật một connector để Claude không gọi nhầm tài khoản.
2. Claude mở trang đăng nhập Google: chọn email trong `ALLOWED_EMAILS`.
3. Tạo **Project** "KidsPlaza Ads", phần hướng dẫn (instructions) ghi ngắn:
   > Trước khi lập plan, gọi get_rules. Mọi thay đổi: plan → trình bảng → đưa link duyệt →
   > tôi bấm "Duyệt và chạy" trên trang duyệt → khi tôi quay lại, get_plan để báo kết quả. Không tự đặt force.
4. Bật connector trong Project. Từ đây dùng được trên app điện thoại.

Thử an toàn trước: `get_status`, `check`, `report`. Chưa lập plan cho tới khi `check` không còn cảnh báo đỏ.

## 8. Xoay token Meta

1. Tạo token mới ở Business Settings.
2. Secret Manager → `${S}_facebook_token_access_${ACCOUNT}` → **New version** → dán.
3. Tạo revision mới để instance đọc lại secret: `gcloud run deploy $SERVICE --image=$IMAGE --region=$REGION`.
4. Disable version cũ, revoke token cũ ở Meta.

## 9. Tài khoản test (BM dự phòng)

1. **Meta:** trong BM dự phòng, tạo app `kids-app-mcp-ads-marketing-test`, system user và token như [tài liệu 01](01-cai-dat.md) mục 1.1–1.6, chỉ gán ad account và Page của BM dự phòng.
   Token này không có quyền trên tài sản KidsPlaza: cấu hình nhầm cũng không đụng được `main`. Ad account phải dùng **VND** và múi giờ **Asia/Saigon**.
2. **Rule:** rule của test nằm ở bản copy riêng [rules-test/kids/marketing/](../rules-test/kids/marketing/), Page test ở `accounts/test/pages.json`.
   Sửa rule để thử chỉ sửa trong `rules-test/`; ổn rồi mới chép sang `rules/`. Thử xong: xoá thư mục `rules-test/` và dòng `COPY rules-test` trong `Dockerfile`.
   `npm test` báo lỗi nếu file test chứa Page ID, slug hay Instagram của `main`. `tracking_specs` ở test là `null` (không thử phần tracking).
   `accounts/test/account.json` có `allow_activate: false`: guard chặn mọi lệnh bật (ACTIVE), plan bật bị từ chối ngay lúc lập. Mọi thứ agent
   tạo ở test nằm im ở PAUSED, không tiêu tiền. Tài khoản `main` để `true` (bật qua plan → duyệt như cũ).
3. **GCP:** làm bước 2–5 và 7 với `ACCOUNT=test`. Sheet ngân sách test nên là bản sao của sheet thật.
4. **Thử:** `check` → `read_post` với bài của Page test → lập plan, duyệt, chạy. Ổn rồi mới làm `main` (`ACCOUNT=main`).
