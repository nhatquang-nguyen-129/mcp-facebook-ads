# 01 — Cài đặt và triển khai file `.env`

Toàn bộ trang này **do con người tự làm**. Không nhờ Claude đọc, tạo hay điền `.env`: Claude Code
bị cấu hình cấm đọc/sửa file này và cũng không được hỏi token.

## 1. Chuẩn bị phía Meta

Trong **Business Settings** (business.facebook.com/settings):

1. **Users → System users → Add**: đặt tên (ví dụ `ops-ai`), vai trò **Employee (thường)**. **Không** chọn Admin.
2. **Assign assets** cho system user:
   - **Ad accounts** → chọn tài khoản → chỉ bật **Manage campaigns (Quản lý chiến dịch)** và
     **View performance (Xem hiệu quả)**. Không bật *Manage ad account*.
   - **Pages** → chọn Page → chỉ bật **Advertise (Quảng cáo)** và **Analyze (Phân tích)**.
3. **Generate new token** cho system user:
   - App: app nội bộ của bạn.
   - Hạn token: nên chọn có hạn (ví dụ 60 ngày) và đặt lịch nhắc thay token.
   - Scope **chỉ** tick: `ads_management`, `ads_read`. Thêm `pages_show_list`, `pages_read_engagement`
     nếu chạy quảng cáo từ bài viết có sẵn (template `tin-nhan-chi-nhanh` cần).
   - **Không** tick `business_management`, `pages_manage_posts`, `pages_messaging`.
   - Token chỉ hiển thị một lần. Copy thẳng vào `.env` (bước 3), không lưu ở chỗ khác.
4. **Account spending limit**: Ads Manager → Billing & payments → Payment settings → *Account spending limit*.
   Đặt một trần bạn chấp nhận mất trong trường hợp xấu nhất. Đây là chốt chặn cuối, công cụ không chạm vào.

## 2. Cài phần mềm

- Node.js **≥ 20** (`node --version`).
- VS Code + extension **Claude Code**.

```bash
cd ops-facebook-ads
npm install
npm test            # 72 test, không gọi Meta
```

## 3. Tạo và điền `.env`

### 3.1 Tạo file

`.env` phải nằm ở **gốc dự án** (cùng cấp với `cli.js`). Nếu chưa có:

```bash
cp .env.example .env
chmod 600 .env      # chỉ tài khoản máy của bạn đọc được
```

### 3.2 Điền giá trị

Mở `.env` bằng editor (VS Code, nano…), **không** mở qua Claude. Nội dung đầy đủ:

```dotenv
# Token System User — chỉ ads_management, ads_read (+ pages_show_list, pages_read_engagement)
META_ACCESS_TOKEN=
# ID tài khoản quảng cáo (có hoặc không có tiền tố act_)
META_AD_ACCOUNT_ID=
META_PAGE_ID=
# Phiên bản Graph API, ví dụ v24.0 (để trống = mặc định v24.0)
META_API_VERSION=
# Trần ngân sách/ngày cho MỘT đối tượng, đơn vị VNĐ
META_MAX_DAILY_BUDGET=2000000
# Thay đổi ngân sách tối đa mỗi lần (%) so với giá trị hiện tại
META_MAX_BUDGET_STEP_PCT=20
# Tiền tố bắt buộc cho tên mọi đối tượng do công cụ tạo
META_NAME_PREFIX=[AI]
```

| Biến | Bắt buộc | Lấy ở đâu / ý nghĩa | Ví dụ |
|---|---|---|---|
| `META_ACCESS_TOKEN` | Có | Token system user ở bước 1.3. Dán liền, không có dấu nháy, không có khoảng trắng | `EAAG…` |
| `META_AD_ACCOUNT_ID` | Có | Ads Manager → tham số `act=` trên URL, hoặc Business Settings → Ad accounts | `1234567890` hoặc `act_1234567890` |
| `META_PAGE_ID` | Khi tạo camp từ bài viết | Business Settings → Pages → ID; hoặc Page → Giới thiệu → Minh bạch trang | `1029384756` |
| `META_API_VERSION` | Không | Phiên bản Graph API còn được hỗ trợ (xem changelog Meta). Trống thì dùng `v24.0` | `v24.0` |
| `META_MAX_DAILY_BUDGET` | Không | Trần ngân sách/ngày cho **một** campaign/ad set, **VNĐ, số nguyên**. Mặc định 2.000.000 | `2000000` |
| `META_MAX_BUDGET_STEP_PCT` | Không | Mỗi lần tăng ngân sách được tăng tối đa bao nhiêu % (trừ khi plan có `--force`); giảm không giới hạn. Mặc định 20 | `20` |
| `META_NAME_PREFIX` | Không | Tiền tố bắt buộc trong tên mọi đối tượng do công cụ tạo; `panic` dựa vào nó. Mặc định `[AI]` | `[AI]` |

Lưu ý quan trọng:

- **VND không có số lẻ**: viết `2000000`, **không** viết `200000000` (không nhân 100) và không viết `2,000,000`.
- Giá trị **chỉ được đọc từ file `.env`**, không đọc từ biến môi trường shell. `export META_MAX_DAILY_BUDGET=…`
  không có tác dụng, nên cũng không ai nới trần được bằng cách đó.
- Đổi trần hay bước % thì sửa `.env`. Lệnh tiếp theo dùng giá trị mới ngay. Claude không sửa được file này.
- Muốn quản lý **nhiều tài khoản quảng cáo**: clone dự án ra từng thư mục riêng, mỗi thư mục một `.env` riêng.

### 3.3 Kiểm tra `.env` không bị đưa lên git

```bash
git check-ignore -v .env      # phải in ra dòng .gitignore chặn .env
git status --short            # .env không được xuất hiện
```

## 4. Kiểm tra quyền

```bash
node cli.js check
```

- **Xanh** ("Quyền đạt yêu cầu tối thiểu"): dùng được.
- **CẢNH BÁO ĐỎ**, mã thoát khác 0: có task `MANAGE` trên ad account, có scope cấm, tiền tệ khác VND, hoặc Page
  được cấp thừa quyền. Sửa quyền ở Business Settings, tạo token mới, chạy lại `check`. **Không dùng công cụ cho tới khi xanh.**
- Cảnh báo vàng (múi giờ, scope thừa, thiếu Page…): đọc và tự quyết định.

Lỗi thường gặp:

| Thông báo | Nguyên nhân |
|---|---|
| `META_ACCESS_TOKEN chưa được đặt` | `.env` chưa có token, hoặc `.env` không nằm ở gốc dự án |
| `META_AD_ACCOUNT_ID … không hợp lệ` | Có ký tự ngoài số (ngoài tiền tố `act_`) |
| `Meta API lỗi (HTTP 400, code 190)` | Token sai, hết hạn hoặc đã bị revoke → tạo token mới |
| `Meta API lỗi (… code 200 / 10)` | Thiếu quyền trên tài sản → kiểm tra bước 1.2 |
| `Meta API lỗi (… code 2635)` | `META_API_VERSION` đã ngừng hỗ trợ → đổi sang phiên bản mới |

## 5. Thay token định kỳ / khi nghi lộ

1. Business Settings → System users → chọn user → **Revoke tokens**.
2. Generate token mới (đúng scope ở bước 1.3).
3. Mở `.env`, thay giá trị `META_ACCESS_TOKEN`, lưu.
4. `node cli.js check`.

Tiếp theo: [02 — Chạy agent trong VS Code](02-chay-agent.md).
