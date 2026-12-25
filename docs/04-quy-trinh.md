# 04 — Quy trình đầu cuối: từ app Claude đến lệnh POST lên Meta

Tài liệu này đi theo **một lệnh** từ lúc gõ trên điện thoại đến lúc Meta nhận thay đổi, để thấy rõ mỗi bước chạy ở đâu,
gọi gì và ai được làm gì. Chi tiết thiết kế xem [02 — Kiến trúc](02-kien-truc.md).

Ví dụ xuyên suốt: **tăng ngân sách ngày của ad set `555` từ 1.000.000 ₫ lên 1.100.000 ₫.**

## 1. Các thành phần

| Thành phần | Nằm ở đâu | Vai trò |
|---|---|---|
| **App Claude** | Điện thoại | Chỉ hiển thị chat. Không gọi server của mình |
| **Claude (model)** | Server của Anthropic | Hiểu câu lệnh, quyết định gọi tool nào. Lời gọi tool **xuất phát từ đây** |
| **Cloud Run** `kids-service-mcp-facebook-ads-marketing-main` | GCP, project `mcp-ads-external-agent-prod` (test: `…-marketing-test`). Mỗi tài khoản một service, ngữ cảnh cố định bằng biến môi trường `COMPANY` / `DEPARTMENT` / `ACCOUNT` | Server của repo này: nhận lời gọi tool, chạy guard, gọi Meta |
| **Secret Manager** | GCP | Giữ token Meta, ID tài khoản… |
| **Firestore** | GCP | Trí nhớ của server: plan, trạng thái duyệt, audit log, kill switch (mục 7) |
| **Trình duyệt** | Điện thoại | Mở trang `/approve` để duyệt |
| **Meta Graph API** | `graph.facebook.com` | Nhận lệnh đọc (GET) và ghi (POST) |

Có hai đường riêng đi vào Cloud Run:

```
Đường 1 (Claude):   Điện thoại ─► Anthropic ──HTTPS /mcp──────► Cloud Run ──► Meta (chỉ GET)
Đường 2 (người):    Điện thoại ─► trình duyệt ──HTTPS /approve──► Cloud Run ──► Meta (POST)
```

Lệnh **ghi** lên Meta chỉ đi theo đường 2, tức là khi người bấm nút.

## 2. Khởi động server (mỗi khi Cloud Run bật một instance)

[src/server.js](../src/server.js):

1. Đọc `COMPANY`, `PROJECT`, `DEPARTMENT`, `ACCOUNT`, kiểm tra tên service khớp bộ biến. Đọc bí mật từ **Secret Manager** (tên ghép từ bộ biến) vào bộ nhớ. Bí mật không nằm trong repo, image hay biến môi trường.
2. Kết nối **Firestore** database riêng của tài khoản.
3. Mở cổng HTTPS tại URL Cloud Run cấp, ví dụ `https://kids-service-mcp-facebook-ads-marketing-main-xxxx.a.run.app` (biến `PUBLIC_URL`).

## 3. Kết nối connector (làm một lần)

1. Trên claude.ai, thêm custom connector với URL `<PUBLIC_URL>/mcp`.
2. Anthropic gọi `/register`, rồi `/authorize`. Server chuyển sang trang đăng nhập Google.
3. Google trả về `/oauth/google/callback`. Server kiểm tra email có trong `ALLOWED_EMAILS` không.
4. Server cấp cho Anthropic một **access token** (kèm refresh token để tự gia hạn).

Từ đây mỗi lời gọi tool đều mang `Authorization: Bearer <token>`. Token sai hoặc hết hạn thì server trả 401.

Lần đăng nhập này chỉ chứng minh "connector thuộc người được phép". Nó **không** phải là duyệt thay đổi: sau đó mọi lời gọi
tool đều do Claude thực hiện.

## 4. Ra lệnh trong chat → lập plan (chưa ghi gì lên Meta)

**Bước 1. Gõ trên điện thoại:**

> "Tăng ngân sách ad set Catalog NAT của camp Sữa bột lên 1.100.000"

Tin nhắn đi lên server Anthropic, nơi Claude xử lý.

**Bước 2. Claude gọi các tool chỉ đọc.** Mỗi lần gọi là một request:

```
POST <PUBLIC_URL>/mcp
Authorization: Bearer <token connector>
{"method":"tools/call","params":{"name":"get_rules","arguments":{"topic":"adset"}}}
```

- `get_rules`: đọc quy tắc KidsPlaza (barem ngân sách…).
- `list_campaigns`: tìm ad set `555`. Server gọi `GET graph.facebook.com/v24.0/act_<id>/campaigns`.

**Bước 3. Claude gọi `plan_set_budget`** với `{"adset_id":"555","amount_vnd":1100000}`.

Trên Cloud Run ([src/core/plans.js](../src/core/plans.js)):

1. Kiểm tra kill switch trong Firestore. Đang bật thì dừng ngay.
2. `GET graph.facebook.com/v24.0/555` để đọc ngân sách hiện tại (1.000.000 ₫) và tên campaign.
3. **Guard** ([src/guard/](../src/guard/)) kiểm tra:
   - campaign có track `Category` không;
   - mức tăng +10%, dưới ngưỡng 20%;
   - 1.100.000 ₫ không vượt trần 2.000.000 ₫;
   - trường `daily_budget` có trong danh sách được phép.

   Sai bất kỳ điều nào thì trả lỗi `⛔ GUARD` và không lưu gì.
4. Tạo bản ghi plan và **lưu vào Firestore**:

   ```
   plan_id: pl_20261222T091500_ab12cd
   ops:     POST /555  { daily_budget: "1100000" }
   status:  pending_approval
   expires: sau 5 phút
   sha256:  mã băm của nội dung ops
   ```
5. Trả cho Claude bảng markdown và link `<PUBLIC_URL>/approve/pl_20261222T091500_ab12cd`.

**Bước 4. Claude hiện trong chat** bảng 1.000.000 ₫ → 1.100.000 ₫ (+10%) và link duyệt.

Đến đây **chưa có gì được ghi lên Meta**. Claude không có tool nào để duyệt, nên không thể làm tiếp nếu người không bấm.

## 5. Người duyệt → server POST lên Meta

**Bước 5. Chạm link.** Trình duyệt gửi `GET <PUBLIC_URL>/approve/<plan_id>` kèm cookie `mfa_session`.

- Chưa có cookie hoặc cookie hết hạn: chuyển sang đăng nhập Google. Đăng nhập xong thì có cookie dùng 30 ngày.
- Có cookie hợp lệ: server **đọc plan từ Firestore** và dựng trang gồm dòng tóm tắt, mỗi thay đổi một thẻ, nút "Duyệt và chạy".

Trang dựng từ chính bản ghi lưu trong Firestore, không phải từ lời Claude kể lại. Người duyệt thấy đúng cái server sẽ gửi.

**Bước 6. Chạm "Duyệt và chạy".** Trình duyệt gửi `POST <PUBLIC_URL>/approve/<plan_id>` với `csrf`, `sha256`, `decision=approve`.

Trên Cloud Run ([src/web/pages.js](../src/web/pages.js), rồi [src/core/apply.js](../src/core/apply.js)), theo thứ tự:

| # | Kiểm tra / hành động | Sai thì |
|---|---|---|
| 1 | Cookie đăng nhập hợp lệ, email trong danh sách | Chuyển sang đăng nhập |
| 2 | Mã CSRF đúng (chống trang khác giả nút bấm) | 403 |
| 3 | Mã băm trên trang khớp plan trong Firestore | Từ chối, phải tải lại trang |
| 4 | **Ghi duyệt** vào Firestore: `approved`, người duyệt, thời gian | |
| 5 | Kill switch đang tắt | Không chạy; plan giữ trạng thái đã duyệt, có nút "Chạy" để thử lại sau |
| 6 | Hôm nay apply chưa quá `MAX_APPLIES_PER_DAY` (mặc định 20) | Như trên |
| 7 | Chuyển `approved → applying` trong một transaction Firestore, kiểm lại hash và hạn | Từ chối |
| 8 | **Preflight:** `GET /555` lần nữa, chạy lại guard với số liệu mới nhất | Plan bị từ chối, không gửi gì |
| 9 | Kiểm kill switch lần cuối, rồi chạy guard ngay trong hàm gửi | Dừng |
| 10 | **Gửi lệnh ghi lên Meta** | |

Bấm hai lần (mạng chậm) không chạy lại: plan đã qua bước duyệt thì trang chỉ hiện trạng thái hiện tại.

**Bước 7. Lệnh POST thật** ([src/meta.js](../src/meta.js)):

```
POST https://graph.facebook.com/v24.0/555
Authorization: Bearer <token system user Meta, lấy từ Secret Manager>
Content-Type: application/x-www-form-urlencoded

daily_budget=1100000
```

Tiền VND gửi đúng số nguyên, không nhân 100. Meta trả `{"success": true}`.

**Bước 8. Ghi nhận:**

- audit log trong Firestore: ai duyệt, lúc nào, payload gì, Meta trả gì;
- plan chuyển sang `done`;
- trang hiện "✓ Đã chạy xong 1/1 thao tác trên Meta".

Plan có nhiều thao tác thì chạy lần lượt. Một thao tác lỗi thì dừng ngay tại đó: plan chuyển sang `stopped`, trang liệt kê việc đã
làm và chưa làm. Không có gì tự chạy lại; cần làm tiếp thì lập plan mới.

## 6. Quay lại chat (không bắt buộc)

Người dùng hỏi "xong chưa?". Claude gọi `get_plan`, server đọc Firestore và trả trạng thái kèm kết quả, Claude báo lại.
`apply_plan` chỉ dùng khi người dùng yêu cầu chạy lại một plan đã duyệt mà chưa chạy được (ví dụ do dừng khẩn cấp).

## 7. Các lần gọi Meta và vai trò của Firestore

### Server gọi Meta khi nào

Chỉ có hai loại lệnh: **GET để đọc**, **POST để ghi**. Với ví dụ trên:

| Lúc | Lệnh | Để làm gì |
|---|---|---|
| Claude tìm ad set | `GET /act_<id>/campaigns`… | Liệt kê campaign / ad set |
| Lập plan | `GET /555` | Đọc ngân sách hiện tại để guard tính % tăng và kiểm track `Category` |
| Bấm duyệt (preflight) | `GET /555` **lần nữa** | Đọc lại số mới nhất: giữa lúc lập plan và lúc duyệt có thể đã vài giờ, ai đó có thể đã sửa tay trên Ads Manager |
| Bấm duyệt (thực thi) | `POST /555` `daily_budget=1100000` | **Lệnh ghi duy nhất** |

Plan có nhiều thao tác thì mỗi thao tác một lệnh POST, chạy lần lượt. Tool báo cáo (`report`, `analyze`) chỉ dùng GET.

### Vì sao cần Firestore

Cloud Run **không nhớ gì giữa các request**. Lập plan là một request (từ Anthropic), bấm duyệt là request khác (từ trình duyệt),
cách nhau vài phút đến vài giờ. Hai request có thể rơi vào hai instance khác nhau, và instance có thể đã tắt khi không có ai dùng.
Firestore là nơi lưu trạng thái chung:

| Lưu gì | Vai trò |
|---|---|
| **Plan** | Nội dung chính xác sẽ gửi, mã băm, hạn 5 phút. Lúc bấm duyệt, server lấy plan từ đây ra chạy; Claude không gửi lại nội dung, nên không thể đổi nội dung sau khi người đã xem |
| **Trạng thái duyệt** | `chờ duyệt → đã duyệt → đang chạy → xong / dừng / từ chối / hết hạn`, ai duyệt, lúc nào. Chuyển trạng thái trong transaction, nên bấm hai lần hay chạy song song cũng chỉ chạy một lần |
| **Audit log** | Mọi sự kiện: tạo plan, duyệt, từng lệnh POST kèm payload và phản hồi của Meta, đăng nhập. Chỉ thêm, không sửa: bằng chứng khi cần tra lại ai đã đổi gì |
| **Kill switch** | Cờ dừng khẩn cấp. Mọi instance đọc chung một cờ; bật trên `/halt` là cả hệ thống dừng |
| **Bộ đếm theo ngày** | Số plan đã apply hôm nay, để chặn khi quá giới hạn |
| **Dữ liệu đăng nhập** | Phiên OAuth của connector, refresh token. Dữ liệu tạm, có hạn dùng |

Tóm lại: **Meta là nơi quảng cáo thật nằm. Firestore là trí nhớ của server**: đã hứa gửi gì, ai đã đồng ý, đã gửi gì,
và có đang bị dừng không.

## 8. Ai làm được gì

| Việc | Claude | Người |
|---|---|---|
| Đọc báo cáo, quy tắc, bài viết | ✓ | ✓ |
| Lập plan (không ghi Meta) | ✓ | |
| Duyệt plan, kích hoạt ghi lên Meta | ✗ | ✓ trên `/approve` |
| Bật / tắt dừng khẩn cấp | ✗ | ✓ trên `/halt` |
| Đổi trần, quy tắc, bí mật | ✗ | Sửa repo / Secret Manager rồi deploy lại |

## 9. Tóm tắt một dòng

```
Gõ lệnh ─► Claude (Anthropic) gọi /mcp ─► Cloud Run GET Meta, chạy guard, lưu plan vào Firestore ─► link
Chạm link, chạm "Duyệt và chạy" ─► Cloud Run kiểm lại tất cả, GET lại ─► POST graph.facebook.com ─► ghi log ─► hiện kết quả
```
