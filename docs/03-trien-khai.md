# 03 — Triển khai lên Google Cloud và nối với Claude

Làm sau [tài liệu 01](01-cai-dat.md) (system user Meta, project GCP). Các lệnh `gcloud` dưới đây
**không in hay nhận giá trị bí mật nào**; bí mật luôn nhập qua Console hoặc sinh ngẫu nhiên và chuyển thẳng vào Secret Manager.

## Quy ước đặt tên (giống các repo ETL)

Mỗi **tài khoản** là một bộ biến môi trường `COMPANY` / `PROJECT` / `DEPARTMENT` / `ACCOUNT` và một service Cloud Run riêng,
deploy từ **cùng một image**. Mọi tên tài nguyên ghép từ bộ biến này, code không gắn cứng business nào
(`src/deployment.js`). Rule riêng của business nằm ở `rules/{COMPANY}/{DEPARTMENT}/`, phần riêng từng tài khoản ở `accounts/{ACCOUNT}/`, phần chung cả công ty (Ad transparency theo BM) ở `rules/{COMPANY}/ad-defaults.json`.

Project chung: `mcp-ads-external-agent-prod` (`external` = hệ thống ads bên ngoài như Meta, tách với các hệ thống ads nội bộ sau này),
vùng `asia-southeast1`. Tài khoản của KidsPlaza (bản test trên BM dự phòng đã thử xong và xoá ngày 2026-12-25):

| | **general** (prod) |
|---|---|
| Meta | BM KidsPlaza |
| App / system user Meta | `kids-app-mcp-ads-mkt` / `kids-su-mcp-ads-mkt` (dùng chung cho mọi tài khoản của BM KidsPlaza) |
| Biến | `COMPANY=kids` `DEPARTMENT=mkt` `ACCOUNT=general` |
| Cloud Run service | `kids-service-mcp-facebook-ads-mkt-general` |
| Service account | `sa-runtime-mcp-facebook-ads` (Cloud Run) / `sa-deploy-build-artifact-reg` (Cloud Build trigger) |
| Cloud Build trigger | `kids-trigger-mcp-facebook-ads-mkt-general` (nhánh `main`) |
| Google OAuth client | `kids-oauth2-mcp-facebook-ads-mkt-general` |
| Firestore database | `kids-firestore-mcp-facebook-ads-mkt-general` |
| Secret | `kids_secret_mkt_…_general` |
| Rule | `rules/kids/mkt/` (phần riêng tài khoản ở `accounts/general/`) |
| Connector trên claude.ai | `kids-connector-mcp-ads-mkt` |

| Tài nguyên | Mẫu tên | Code kiểm tra? |
|---|---|---|
| Secret | `{COMPANY}_secret_{DEPARTMENT}_{trường}_{ACCOUNT}` (bảng ở bước 4) | ✅ chỉ đọc đúng tên này |
| Cloud Run service | `{COMPANY}-service-mcp-facebook-ads-{DEPARTMENT}-{ACCOUNT}` (≤ 49 ký tự) | ✅ tên khác thì từ chối khởi động |
| Cloud Run Job | `{COMPANY}-job-{DEPARTMENT}-facebook-{ACCOUNT}-{action}-{target}-{frequency}-{trigger}` (≤ 63 ký tự) | ✅ tên khác thì từ chối chạy |
| Cloud Scheduler | `{COMPANY}-scheduler-{DEPARTMENT}-facebook-{ACCOUNT}-{action}-{target}-ict-{giờ}` (ví dụ `…-ict-3000`) | Không (chỉ quy ước) |
| Firestore database | `{COMPANY}-firestore-mcp-facebook-ads-{DEPARTMENT}-{ACCOUNT}` | ✅ chỉ mở đúng database này |
| Service account | `sa-runtime-mcp-facebook-ads` (chạy Cloud Run), `sa-deploy-build-artifact-reg` (build), giống ETL `sa-{vai trò}-{ứng dụng}`, Google giới hạn 30 ký tự. Thêm tài khoản thứ hai vào cùng project thì tạo runtime SA riêng, ví dụ `sa-runtime-mcp-fb-ads-{ACCOUNT}` | Không (chỉ quy ước) |
| Cloud Build trigger | `{COMPANY}-trigger-mcp-facebook-ads-{DEPARTMENT}-{ACCOUNT}` | Không (chỉ quy ước) |
| Google OAuth client | `{COMPANY}-oauth2-mcp-facebook-ads-{DEPARTMENT}-{ACCOUNT}`, loại *Web application* | Không (chỉ quy ước) |
| Image | `asia-southeast1-docker.pkg.dev/{PROJECT}/mcp-facebook-ads/v{version}` | Không |
| App Meta | `{COMPANY}-app-mcp-ads-{DEPARTMENT}`, mỗi BM một app, gắn đúng BM đó lúc tạo, dùng chung cho các tài khoản quảng cáo của BM; không dùng chung app ETL | Không (chỉ quy ước) |
| System user Meta | `{COMPANY}-su-mcp-ads-{DEPARTMENT}`, mỗi BM một system user, dùng chung cho các tài khoản quảng cáo của BM (mỗi service vẫn chỉ ghi lên đúng tài khoản trong secret của mình) | Không (chỉ quy ước) |

Tên app và system user dùng `mcp-ads` thay cho `mcp-facebook-ads`: Meta không cho tên app chứa "facebook", "fb", "meta", "instagram".

**Quy tắc đặt tên** (người dùng chốt 2027-01-02): `DEPARTMENT` viết tắt (`mkt`). `ACCOUNT` là một từ tiếng Anh chữ thường theo mục đích chính của tài khoản, tối đa 14 ký tự (giới hạn tên service và job): `general` là tài khoản chung hiện tại, tài khoản chuyên sau này ví dụ `cpas`, `leadgen`. Code từ chối tên chung chung `main`, `default`, `prod`, `production`, `primary`.

Cloud Run và Firestore không cho dấu `_` nên dùng `-`; secret giữ `_` như ETL. Mỗi tài khoản đọc đúng secret, database của mình,
và service account của tài khoản chỉ được cấp quyền trên đúng các tài nguyên đó (bước 2, 4). Môi trường (`prod` / `test`, nhãn **[TEST]**) ghi trong `accounts/{ACCOUNT}/account.json`.

Người dùng **không cần nói** công ty, phòng ban hay tài khoản trong chat: connector trỏ tới đúng một service, ngữ cảnh do biến môi trường
cố định và Claude không đổi được. Kết quả `get_status`, trang duyệt và hướng dẫn server gửi Claude đều ghi `kids · mkt · general`.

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
DEPARTMENT=mkt
ACCOUNT=general
SERVICE=$COMPANY-service-mcp-facebook-ads-$DEPARTMENT-$ACCOUNT
DB=$COMPANY-firestore-mcp-facebook-ads-$DEPARTMENT-$ACCOUNT
SA_NAME=sa-runtime-mcp-facebook-ads
SA=$SA_NAME@$PROJECT.iam.gserviceaccount.com
S=${COMPANY}_secret_${DEPARTMENT}                  # tiền tố secret
IMAGE=$REGION-docker.pkg.dev/$PROJECT/mcp-facebook-ads/v2.0.0   # đúng version trong package.json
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
gcloud iam service-accounts create $SA_NAME --display-name="$SA_NAME" --description="Runtime identity for Meta Ads MCP service"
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
2. **Credentials → Create credentials → OAuth client ID** → *Web application*, tên `$COMPANY-oauth2-mcp-facebook-ads-$DEPARTMENT-$ACCOUNT`.
   *Authorized JavaScript origins*: để trống (đăng nhập chạy phía server).
   *Authorized redirect URIs*: `https://<URL service>/oauth/google/callback`, chỉ một URI này cho cả trang duyệt lẫn connector của Claude.
   URL service có dạng cố định `https://$SERVICE-<số project>.$REGION.run.app` nên điền được trước khi deploy; deploy xong so lại với URL thật ở bước 5.
3. Ghi lại **Client ID** (không bí mật, đặt vào biến `GOOGLE_OAUTH_CLIENT_ID` ở bước 5). **Client secret** dán vào Secret Manager ở bước 4;
   Google chỉ hiện client secret lúc tạo, nên chép ngay (hoặc tải file JSON) rồi xoá file sau khi đã dán vào Secret Manager.

## 4. Secret (mỗi tài khoản)

| Secret (`$S` = `kids_secret_mkt`) | Giá trị | Bắt buộc |
|---|---|---|
| `${S}_facebook_token_access_${ACCOUNT}` | Token system user có quyền **ghi** quảng cáo ([tài liệu 01](01-cai-dat.md) mục 1). **Không** dùng chung token chỉ đọc `kids_secret_all_facebook_token_access_system` của ETL | ✓ |
| `${S}_facebook_account_id_${ACCOUNT}` | ID tài khoản quảng cáo, chỉ chữ số (bỏ `act_`) | ✓ |
| `${S}_budget_account_id_${ACCOUNT}` | ID sheet ngân sách (phần giữa `/d/` và `/edit` trong link sheet) | Không: chưa có thì tắt cảnh báo theo ngân sách |
| `${S}_facebook_oauth_client_${ACCOUNT}` | Client secret ở bước 3 | ✓ |
| `${S}_facebook_key_signing_${ACCOUNT}` | Khoá ký token, ngẫu nhiên, ≥ 32 ký tự, mỗi tài khoản một khoá | ✓ |

Secret thuộc về từng project: secret đã có ở project data (của ETL)
**không** dùng được ở đây. Tạo lại secret cùng tên trong `mcp-ads-external-agent-prod` và nhập lại giá trị; không cấp quyền chéo project.

Token, ID tài khoản, ID sheet, client secret: Console → Secret Manager → **Create secret** → dán giá trị. Khoá ký sinh và chuyển thẳng
vào Secret Manager, không hiện ra màn hình:

```bash
openssl rand -base64 48 | gcloud secrets create ${S}_facebook_key_signing_${ACCOUNT} --data-file=-
```

Cấp quyền đọc cho service account trên **từng** secret của tài khoản mình:

```bash
for f in facebook_token_access facebook_account_id budget_account_id facebook_oauth_client facebook_key_signing; do
  gcloud secrets add-iam-policy-binding ${S}_${f}_${ACCOUNT} --member=serviceAccount:$SA --role=roles/secretmanager.secretAccessor
done
```

Sheet ngân sách: mở sheet → **Share** → thêm email `$SA` với quyền **Viewer**. Server chỉ xin quyền đọc sheet.

## 5. Build và deploy

Build giống ETL: Cloud Build chạy test, build image và push lên Artifact Registry; **không** deploy.

```bash
gcloud builds submit --config=cloudbuild.yaml
```

Đổi version: sửa `version` trong `package.json` và `_IMAGE` trong `cloudbuild.yaml` cùng lúc.

Deploy lần đầu cho tài khoản (mỗi tài khoản một service, cùng image):

```bash
gcloud run deploy $SERVICE --image=$IMAGE --region=$REGION --service-account=$SA \
  --min-instances=0 --max-instances=1 --concurrency=20 --allow-unauthenticated \
  --set-env-vars=COMPANY=$COMPANY,PROJECT=$PROJECT,DEPARTMENT=$DEPARTMENT,ACCOUNT=$ACCOUNT,ALLOWED_EMAILS=<email-cua-ban>,GOOGLE_OAUTH_CLIENT_ID=<client-id>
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

> Mọi biến `META_MAX_*`: không đặt thì dùng mặc định, `0` = không giới hạn, số nguyên dương = giới hạn (test `config` kiểm tra mọi biến `META_MAX_*` trong code).

| Biến | Bắt buộc | Mặc định | Ý nghĩa |
|---|---|---|---|
| `COMPANY` | ✓ | | Tiền tố công ty trong tên secret, service, database, thư mục rule (`kids`) |
| `PROJECT` | ✓ | | Project GCP chứa secret và Firestore |
| `DEPARTMENT` | ✓ | | Phòng ban, viết tắt (`mkt`) |
| `ACCOUNT` | ✓ | | Tài khoản, đặt theo mục đích (`general`; sau này ví dụ `cpas`). Không dùng `main`, `default`, `prod`: code từ chối |
| `PUBLIC_URL` | ✓ | | URL gốc của service |
| `ALLOWED_EMAILS` | ✓ | | Email được đăng nhập, ngăn bằng dấu phẩy |
| `GOOGLE_OAUTH_CLIENT_ID` | ✓ | | Client ID ở bước 3 |
| `META_MAX_DAILY_BUDGET` | | `2000000` | Trần ngân sách ngày (VNĐ), cũng là trần `bid_amount`. `0` = không giới hạn |
| `META_API_VERSION` | | `v24.0` | Phiên bản Graph API |
| `PLAN_TTL_MINUTES` | | `5` | Link duyệt (và plan) hết hạn sau số phút này kể từ lúc lập plan |
| `MAX_APPLIES_PER_DAY` | | `20` | Số plan apply tối đa mỗi ngày |
| `META_MAX_LIFETIME_BUDGET` | | trống (không giới hạn) | Trần ngân sách trọn đời của ad set Livestream (VNĐ). Vượt thì guard chặn cả lúc lập plan lẫn lúc apply. `0` = không giới hạn |
| `SESSION_TTL_DAYS` | | `30` | Số ngày đăng nhập trang duyệt còn hiệu lực (tối đa 90). Hạ xuống thì phiên cũ quá số ngày mới hết hạn ngay |

Secret luôn đọc version `latest` (giống ETL). Plan ghi phiên bản bộ rule (`version` + băm thư mục rule): sửa rule rồi deploy lại thì
plan lập theo rule cũ không chạy được, phải lập lại.

## 6. Build tự động

Console → Cloud Build → **Triggers → Connect repository** (GitHub `mcp-facebook-ads`) → Create trigger:
sự kiện *Push to branch* `^main$`, cấu hình `cloudbuild.yaml`. Code lên `main` qua PR từ `branch_2x`; mỗi lần `main` nhận code: chạy test → build → push image.
Test hỏng thì không có image. Deploy vẫn làm tay theo bước 5.

## 7. Nối với Claude (gói Pro)

1. claude.ai trên web → **Settings → Connectors → Add custom connector**.
   Tên `kids-connector-mcp-ads-mkt` (cùng khuôn với Meta app `kids-app-mcp-ads-mkt`), URL `https://<URL service>/mcp`. Tài khoản có `environment: test` thì mọi kết quả tool
   và trang duyệt đều có nhãn **[TEST]**. Mỗi phiên chat chỉ bật một connector để Claude không gọi nhầm tài khoản.
2. Claude mở trang đăng nhập Google: chọn email trong `ALLOWED_EMAILS`.
3. Tạo **Project** "KidsPlaza Ads", phần hướng dẫn (instructions) ghi ngắn:
   > Trước khi lập plan, gọi get_rules. Mọi thay đổi: plan → trình bảng → đưa link duyệt →
   > tôi bấm "Duyệt và chạy" trên trang duyệt → khi tôi quay lại, get_plan để báo kết quả.
4. Bật connector trong Project. Từ đây dùng được trên app điện thoại.

Thử an toàn trước: `get_status`, `check`, `report`. Chưa lập plan cho tới khi `check` không còn cảnh báo đỏ.

## 8. Xoay token Meta

1. Tạo token mới ở Business Settings.
2. Secret Manager → `${S}_facebook_token_access_${ACCOUNT}` → **New version** → dán.
3. Tạo revision mới để instance đọc lại secret: `gcloud run deploy $SERVICE --image=$IMAGE --region=$REGION`.
4. Disable version cũ, revoke token cũ ở Meta.

## 9. Job tối ưu chi tiêu tự động (Cloud Scheduler + Cloud Run Job)

Mỗi sáng Cloud Scheduler chạy một **Cloud Run Job** cùng image với service. Job chạy `optimize_spend` cho track trong `auto_optimize.tracks` rồi **đổi ngay**
ngân sách ngày các ad set theo barem, **không link duyệt** (người dùng chốt 2026-12-29, adset.md S26 e). Plan vẫn lưu Firestore làm bằng chứng
(người lập, người duyệt ghi `scheduler:optimize`), guard chạy lại lúc gửi Meta, dừng khẩn cấp chặn. Code không giới hạn số lần chạy: chạy bao nhiêu lần một ngày do lịch của Cloud Scheduler quyết; chạy lại thì ad set vừa đổi bị khoá 24 giờ nên không đổi lại.
Cấu hình trong `post-ads.json` `auto_optimize`: `tracks` (chỉ tự động cho `Category`, `HeroSKU`, `Promotion`; Page ghi `auto_optimize: false` trong `pages.json`, như Page tỉnh, thì job bỏ mọi track có Page đó), `lock_slack_minutes` (60). Không giới hạn số ad set hay tổng tăng; chốt chặn là barem và trần ngày `META_MAX_DAILY_BUDGET` của job.
Kết quả in từng dòng ra **Logs** của job, bằng tiếng Anh, mỗi dòng có tag `[OPTIMIZE]`; cuối log là bảng tổng kết kiểu dbt dạng pivot, các dòng bảng không gắn tag (camp chỉ ghi ở dòng đầu nhóm, ad set, trước → sau, `SUCCESS` / `SKIP` / `BLOCKED` / `ERROR` / `NOT_RUN`) và dòng `Done. SUCCESS=… TOTAL=…`. Service, connector và các tool khác không đổi.

Làm trên Console, mỗi tài khoản một lần:

1. **Service account của job** `sa-job-mcp-facebook-ads` (ít quyền hơn service):
   - Secret Manager Secret Accessor trên **đúng 3 secret** `${S}_facebook_token_access_${ACCOUNT}`, `${S}_facebook_account_id_${ACCOUNT}`,
     `${S}_budget_account_id_${ACCOUNT}`. **Không** cấp khoá ký, OAuth client. Cấp trên từng secret bằng **Add principal**, không cấp ở cấp project.
   - Cloud Datastore User (cấp project) để lưu plan và nhật ký vào Firestore.
   - Share sheet ngân sách quyền **Viewer** (job chỉ đọc).
2. **Cloud Run → Jobs → Create job**:
   - Tên **đúng** theo quy ước 7 từ của job ETL `{COMPANY}-job-{DEPARTMENT}-facebook-{ACCOUNT}-{action}-{target}-{frequency}-{trigger}`:
     `kids-job-mkt-facebook-general-optimize-spend-daily-sched`; sai tên thì job từ chối chạy. Job sau này (cảnh báo, spend_cap…) mỗi việc một job
     cùng image, thêm vào `JOBS` của `src/deployment.js`.
   - Image: cùng `$IMAGE` với service. Container command `node`, arguments `src/jobs/optimize-spend.js`.
   - Biến môi trường bắt buộc: `COMPANY`, `PROJECT`, `DEPARTMENT`, `ACCOUNT` (giống service).
     Nên đặt **giống service**: `META_MAX_DAILY_BUDGET` (trần ngày, mặc định 2.000.000 ₫, chốt chặn chính của job), `MAX_APPLIES_PER_DAY`
     (plan của job tính chung, mặc định 20), `META_API_VERSION` nếu service có đặt. `META_MAX_LIFETIME_BUDGET`, `META_NAME_PREFIX`, `PLAN_TTL_MINUTES`
     không ảnh hưởng job (job chỉ đổi ngân sách ngày, tự duyệt ngay), đặt hay không đều được.
     Không cần `PUBLIC_URL`, `ALLOWED_EMAILS`, `GOOGLE_OAUTH_CLIENT_ID`, `SESSION_TTL_DAYS`.
   - Service account `sa-job-mcp-facebook-ads`. Tasks 1, **max retries 0**, task timeout 10 phút, memory 512 MiB.
3. **Tab Triggers → Add scheduler trigger**: frequency `30 0 * * *` (00:30), timezone `Asia/Ho_Chi_Minh`, service account riêng
   `sa-scheduler-mcp-facebook-ads` chỉ có **Cloud Run Invoker trên đúng job này** (tab Permissions của job), retry 0.
   Thiếu quyền này thì Scheduler báo `Failed` với `PERMISSION_DENIED` (403) và job không chạy lần nào.
4. Thử: **Execute** job một lần, xem tab **Logs** của lần chạy (lọc `[OPTIMIZE]`). Bấm lại bao nhiêu lần cũng được: ad set vừa đổi bị khoá 24 giờ nên không đổi thêm, không có gì cần đổi thì log kết thúc bằng `NO_CHANGE`.

Ý nghĩa biểu tượng trong log: 🔄 bắt đầu · 🔍 đọc Meta · 📋 đề xuất · ⏳ đang khoá 24 giờ · ⚠️ cảnh báo · 💡 gợi ý điều chuyển ·
🚀 gửi Meta · ✅ đã đổi · ❌ không đổi được · ⛔ đang dừng khẩn cấp · 📊 bảng tổng kết · 🏁 kết thúc. Lần chạy dừng giữa chừng thì job kết thúc với mã lỗi (đỏ trên Console).

**Ngắt tự động:** Cloud Scheduler → job → **Pause** (dừng ngay, không cần deploy); hoặc `auto_optimize.enabled` = `false` rồi deploy; hoặc bật `/halt` (chặn cả service).

**Lên version mới phải cập nhật cả job**, Cloud Run không tự lấy image mới:

```bash
gcloud run deploy $SERVICE --image=$IMAGE --region=$REGION
gcloud run jobs update kids-job-mkt-facebook-general-optimize-spend-daily-sched --image=$IMAGE --region=$REGION
```

Job và service nên cùng image để chạy cùng một bộ rule.

## 10. Tài khoản thử (nếu cần lại)

Bản test trên BM dự phòng (`ACCOUNT=test`, rule riêng `rules-test/`) đã thử xong và xoá ngày 2026-12-25, cả service, secret, Firestore và service account.
Cần thử lại thì thêm `rules/kids/mkt/accounts/test/` (`account.json` với `environment: test`, `allow_activate: false`; `pages.json` chỉ Page của BM dự phòng;
`ad-defaults.json`) rồi làm bước 2–5 và 7 với `ACCOUNT=test`. File `.md`, `post-ads.json`, `budget-sheet.json` dùng chung với `general`.

## 11. Chuyển tên từ `marketing` · `main` sang `mkt` · `general` (2.0.0, một lần)

Code 2.0.0 chỉ đọc tên mới; service và job tên cũ sẽ từ chối khởi động. Làm theo thứ tự, tài nguyên cũ giữ đến khi bản mới chạy ổn:

1. **Secret:** tạo 5 secret `kids_secret_mkt_{trường}_general` (bảng bước 4), nhập lại giá trị như secret cũ; cấp Secret Accessor cho `sa-runtime-mcp-facebook-ads` (cả 5) và `sa-job-mcp-facebook-ads` (đúng 3 secret của job, mục 9).
2. **Firestore:** tạo database `kids-firestore-mcp-facebook-ads-mkt-general` (bước 2). Plan, nhật ký và trạng thái dừng khẩn cấp cũ nằm lại database cũ; khoá 24 giờ của các ad set vừa đổi trước lúc chuyển không mang sang.
3. **Service:** deploy `kids-service-mcp-facebook-ads-mkt-general` (bước 5) với `DEPARTMENT=mkt`, `ACCOUNT=general`, `PUBLIC_URL` là URL mới.
4. **Google OAuth client:** thêm redirect URI của URL mới (bước 3); có thể đổi tên client thành `kids-oauth2-mcp-facebook-ads-mkt-general`.
5. **Connector trên claude.ai:** đổi URL sang service mới (đổi tên thành `kids-connector-mcp-ads-mkt` nếu muốn), kết nối lại.
6. **Job:** tạo `kids-job-mkt-facebook-general-optimize-spend-daily-sched` (mục 9) với `DEPARTMENT=mkt`, `ACCOUNT=general`; trigger `kids-scheduler-mkt-facebook-general-optimize-spend-ict-3000`, lịch `30 0 * * *`, service account của trigger có Cloud Run Invoker trên job.
7. **Cloud Build trigger:** đổi tên thành `kids-trigger-mcp-facebook-ads-mkt-general` (chỉ quy ước).
8. Thử `get_status` qua connector (nhãn `kids · mkt · general`) và **Execute** job một lần, rồi xoá service, job, trigger, Firestore database và secret cũ.

Tên app, system user Meta (`kids-app-mcp-ads-mkt`, `kids-su-mcp-ads-mkt`) và tên file sheet ngân sách chỉ là quy ước: đổi trên Meta / Drive nếu muốn, code không đọc.
