# ops-facebook-ads

Công cụ **nội bộ, chạy local** (không deploy) để Claude Code vận hành Meta Ads qua Marketing API.
Nguyên tắc: **an toàn hơn tiện lợi**. Agent chỉ được đọc báo cáo và *lập plan*; con người duyệt rồi mới `apply`.

- Tiền tệ **VND** — tiền tệ không có số lẻ: **1 đơn vị API = 1 VNĐ**, không nhân/chia 100.
- Múi giờ **Asia/Saigon**.
- Node.js ≥ 20, phụ thuộc duy nhất: `dotenv`.

📚 **Tài liệu đầy đủ: [docs/](docs/README.md)**: [cài đặt & file .env](docs/01-cai-dat-env.md) ·
[chạy agent](docs/02-chay-agent.md) · [CLI](docs/03-cli.md) · [an toàn & khẩn cấp](docs/04-an-toan-khan-cap.md) ·
[kiến trúc](docs/05-kien-truc.md)

## Phạm vi

| Được phép | Cấm tuyệt đối |
|---|---|
| Đọc báo cáo (Insights) | Cài đặt tài khoản quảng cáo, `spend_cap` của tài khoản |
| Tạo campaign / adset / ad / adcreative (luôn PAUSED, tên có tiền tố `[AI]`) | Thanh toán, funding source |
| Bật / tắt (ACTIVE / PAUSED) | Người dùng, phân quyền, Business Manager |
| Đổi ngân sách, bid, targeting, end_time | Đăng bài Page, nhắn tin |

Các giới hạn được thực thi trong code ở [src/guard/](src/guard/) (allowlist endpoint + field, trần ngân sách,
bước thay đổi tối đa, tiền tố tên, `.halt`, hash plan) và lặp lại ở cấu hình Claude Code (`.claude/settings.json`).

---

## 1. Các bước phía Meta (bạn tự làm, không nhờ agent)

Trong **Business Settings** (business.facebook.com/settings):

1. **System User** → *Add* → loại **thường (Employee)**, **KHÔNG** chọn Admin.
2. **Gán tài sản cho System User**:
   - **Ad account**: chỉ bật **"Quản lý chiến dịch"** (Manage campaigns) và **"Xem hiệu quả"** (View performance).
     KHÔNG bật "Quản lý tài khoản quảng cáo" (Manage ad account) — `check` sẽ báo đỏ nếu có task `MANAGE`.
   - **Page**: chỉ **Quảng cáo** (Advertise) và **Phân tích** (Analyze). Không cấp tạo nội dung, nhắn tin, quản lý Page.
3. **Generate token** cho System User, chỉ tick:
   - `ads_management`, `ads_read`
   - thêm `pages_show_list`, `pages_read_engagement` **chỉ khi** chạy quảng cáo từ bài viết có sẵn (template `tin-nhan-chi-nhanh` cần).
   - KHÔNG tick `business_management`, `pages_manage_posts`, `pages_messaging` (bị `check` chặn).
4. **Account spending limit**: trong *Ads Manager → Billing & payments → Payment settings → Account spending limit*,
   tự đặt một trần chi tiêu cho tài khoản. Đây là chốt chặn cuối cùng phía Meta, công cụ không (và không được phép) chạm vào.

## 2. Cài đặt

```bash
npm install
npm test          # unit test guard, không gọi Meta
```

### Dán token vào `.env` (bạn tự làm)

`.env` đã có sẵn tên biến, giá trị trống. **Tự mở bằng editor** và điền:

```
META_ACCESS_TOKEN=<dán token System User>
META_AD_ACCOUNT_ID=<số ID tài khoản, có/không act_>
META_PAGE_ID=<ID Page>
META_API_VERSION=v24.0          # đổi sang phiên bản Graph API hiện hành nếu cần
META_MAX_DAILY_BUDGET=2000000   # trần ngân sách/ngày cho MỘT đối tượng (VNĐ)
META_MAX_BUDGET_STEP_PCT=20     # mỗi lần tăng ngân sách tối đa 20% (giảm không giới hạn)
META_NAME_PREFIX=[AI]
```

- Không dán token vào khung chat với Claude, không commit `.env` (đã có trong `.gitignore`).
- Các giá trị chỉ được đọc từ file `.env`, không đọc từ biến môi trường của shell (để không thể nới trần bằng `VAR=... node cli.js`).

### Kiểm tra quyền

```bash
node cli.js check
```

Thoát mã ≠ 0 và in **CẢNH BÁO ĐỎ** nếu: System User có task `MANAGE` trên ad account; token có scope
`business_management` / `pages_manage_posts` / `pages_messaging`; tiền tệ khác VND; hoặc Page cấp thừa task
ngoài Quảng cáo/Phân tích. Chỉ dùng công cụ khi `check` xanh.

Sau đó **Reload Window** trong VS Code (`Cmd+Shift+P` → *Developer: Reload Window*) để Claude Code nạp
`CLAUDE.md`, subagent, skill và `.claude/settings.json`.

## 3. Lệnh

```bash
node cli.js check
node cli.js report  [--level campaign|adset|ad] [--days 7 | --since 2026-12-01 --until 2026-12-14] [--result <action_type>]
node cli.js analyze [--days 7 | --since ... --until ...]       # chỉ ra camp đắt, tần suất ≥ 3.0
node cli.js plan create-from-template tin-nhan-chi-nhanh --vars vars/dot-1.json
node cli.js plan set-status PAUSED <id> [id...]
node cli.js plan set-budget <id> 350000 [--lifetime] [--force]
node cli.js apply plans/<file>.json
node cli.js panic                                               # CHỈ con người
```

- `plan` **không gọi API ghi**. Nó đọc giá trị hiện tại, chạy guard, ghi `plans/<thời gian>_<hành động>.json`,
  thêm SHA-256 vào `plans/.index` và in bảng tóm tắt (đối tượng, cũ → mới, tiền VNĐ có dấu chấm ngàn).
- `apply`: kiểm tra hash khớp `plans/.index` → đọc lại giá trị hiện tại từ API và **chạy lại toàn bộ guard** cho mọi
  thao tác trước khi gửi bất cứ gì → thực thi tuần tự, **dừng ở lỗi đầu tiên** → ghi từng thao tác vào
  `logs/actions.jsonl` (thời gian, endpoint, payload đã che token, kết quả). Một plan chỉ apply được **một lần**.
- `--force` chỉ để vượt **bước tăng 20%** (không vượt được trần ngày) và phải nằm trong plan (hiện chữ `FORCE` trong bảng).
- `lifetime_budget` bị giới hạn bởi `META_MAX_DAILY_BUDGET × số ngày còn lại` và bắt buộc có `end_time`.
- Mã thoát: `0` ok · `1` lỗi · `2` guard từ chối · `3` bị `.halt` chặn · `4` panic không chạy từ terminal.

### Template

`templates/tin-nhan-chi-nhanh.json`: Campaign Tin nhắn (`OUTCOME_ENGAGEMENT`) → Ad set tối ưu `CONVERSATIONS`,
đích `MESSENGER`, nhắm bán kính quanh toạ độ + độ tuổi, ngân sách/ngày ở ad set → Creative từ bài viết có sẵn
(`object_story_id = PAGE_ID_POST_ID`) → Ad. Biến: `{{chi_nhanh}}`, `{{lat}}`, `{{lng}}`, `{{budget}}`, `{{post_id}}`
(+ tuỳ chọn `ban_kinh_km`, `tuoi_min`, `tuoi_max`). `{{PREFIX}}` và `{{PAGE_ID}}` lấy từ `.env`.

Tạo hàng loạt: file vars là **mảng** các bộ biến — xem `templates/tin-nhan-chi-nhanh.vars.example.json`.
Đặt file vars của bạn trong `vars/` (bị gitignore).

> Lưu ý: tên field/enum của Marketing API thay đổi theo phiên bản. Nếu Meta báo lỗi tham số khi `apply`, sửa
> template cho đúng phiên bản `META_API_VERSION` (guard vẫn bảo đảm PAUSED + tiền tố + trần ngân sách).

## 4. Quy trình hằng ngày

1. Mở dự án trong VS Code, chạy `node cli.js check` (hoặc bảo Claude chạy).
2. Gõ `/bao-cao` để xem số liệu và gợi ý, hoặc `/tao-camp` để tạo camp cho chi nhánh.
3. Claude chạy `plan …` và trình bày bảng. **Đọc kỹ bảng** (đối tượng, giá trị cũ → mới, tiền VNĐ).
4. Bạn trả lời duyệt rõ ràng → Claude chạy `apply` → Claude Code **hỏi xác nhận** lệnh `apply` → bạn bấm cho phép.
5. Đối tượng mới tạo luôn **PAUSED**. Bật chạy là một plan `set-status ACTIVE` riêng, cũng phải duyệt.
6. Thỉnh thoảng xem `logs/actions.jsonl`.

## 5. Quy trình khẩn cấp (theo ĐÚNG thứ tự)

1. **Esc** trong khung Claude Code để ngắt agent ngay.
2. **`touch .halt`** ở gốc dự án → mọi lệnh CLI (trừ `panic`) và mọi thao tác Bash/Edit/Write của Claude bị chặn (hook).
3. **Tắt camp `[AI]`**: trên Ads Manager (lọc tên `[AI]`, tắt hết) **hoặc** tự chạy trong terminal:
   ```bash
   node cli.js panic
   ```
   (`panic` chỉ chạy trong terminal tương tác; agent bị cấm chạy lệnh này.)
4. **Revoke token**: Business Settings → System Users → chọn user → *Revoke tokens*.

Sau khi điều tra xong: tạo token mới, dán lại `.env`, chạy `check`, rồi **tự tay** `rm .halt`.

## 6. Các lớp bảo vệ

1. **Phía Meta** (mạnh nhất): System User không Admin, task tối thiểu, token scope tối thiểu, Account spending limit.
2. **Guard trong code** (`src/guard/`): mọi POST đi qua `assertWriteAllowed()`; allowlist endpoint/field; PAUSED + tiền tố;
   trần ngày; bước tăng 20%; `.halt`; hash plan.
3. **Claude Code**: `CLAUDE.md`, `.claude/settings.json` (deny đọc `.env`, deny sửa code/guard/plans/.claude, deny `curl`/`wget`/
   `node -e`/`panic`, `apply` luôn hỏi), hook chặn mọi thao tác khi có `.halt`.

Lớp 3 là phòng thủ chiều sâu, không phải ranh giới tuyệt đối (ví dụ có nhiều cách đọc file qua shell). Ranh giới thật sự là
quyền của token ở lớp 1 — vì vậy đừng bỏ qua các bước ở mục 1.

## Cấu trúc

```
cli.js                 CLI
src/guard/             lớp chặn (allowlist, tiền VND, .halt, hash plan)
src/meta.js            client Graph API (token qua header, POST chỉ qua guard)
src/plan.js            lập plan (chỉ đọc API)
src/apply.js           thực thi plan
src/report.js          report / analyze
src/check.js           kiểm tra quyền
src/panic.js           dừng khẩn cấp
templates/             template + vars mẫu
test/                  unit test (không gọi Meta)
plans/  logs/          dữ liệu vận hành (gitignore)
```
