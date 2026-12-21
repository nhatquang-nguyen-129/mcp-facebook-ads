# 04 — An toàn và quy trình khẩn cấp

## Quy trình khẩn cấp (làm theo ĐÚNG thứ tự)

Khi Claude làm điều bạn không yêu cầu, chi tiêu tăng bất thường, hoặc nghi lộ token:

1. **Esc** trong khung Claude Code để ngắt agent ngay.
2. **Tạo `.halt`** ở gốc dự án, từ terminal của bạn:
   ```bash
   touch .halt
   ```
   Từ lúc này mọi lệnh CLI (trừ `panic`) thoát mã 3, và mọi thao tác Bash/Edit/Write của Claude bị hook chặn.
3. **Tắt các camp `[AI]`**, chọn một trong hai cách:
   - Ads Manager → lọc tên chứa `[AI]` → tắt hết; hoặc
   - từ terminal của bạn (không qua Claude):
     ```bash
     node cli.js panic
     ```
4. **Revoke token**: Business Settings → Users → System users → chọn user → **Revoke tokens**.

Sau khi điều tra (xem `logs/actions.jsonl`, lịch sử thay đổi trên Ads Manager):
tạo token mới → dán vào `.env` → `node cli.js check` → **tự tay** `rm .halt`.

## Các lớp bảo vệ

| Lớp | Ở đâu | Chặn gì | Độ tin cậy |
|---|---|---|---|
| 1. Quyền phía Meta | Business Settings | System user không Admin, task tối thiểu, scope tối thiểu, Account spending limit | **Cao nhất**: ranh giới thật |
| 2. Guard trong code | `src/guard/` | Allowlist endpoint và field, PAUSED + tiền tố, trần ngày, bước %, `.halt`, hash plan | Cao, có unit test |
| 3. Cấu hình Claude Code | `CLAUDE.md`, `.claude/settings.json`, hook | Deny đọc `.env`, deny sửa code/plan, deny `curl`/`panic`…, `apply` luôn hỏi | Phòng thủ chiều sâu, không tuyệt đối |

Lớp 3 không kín hoàn toàn: shell có nhiều cách đọc file mà danh sách deny không liệt kê hết.
Vì vậy **đừng bỏ qua lớp 1**.

### Guard chặn cụ thể những gì

- Chỉ cho `POST /act_<ID>/{campaigns,adsets,ads,adcreatives}` của **đúng** tài khoản trong `.env`.
- Chỉ cho `POST /<id>` khi đối tượng (đọc từ API) là campaign/adset/ad thuộc đúng tài khoản, với field ∈
  `status, daily_budget, lifetime_budget, name, bid_amount, targeting, end_time`.
- `status` chỉ ACTIVE/PAUSED (không DELETED/ARCHIVED).
- Mọi thứ khác đều bị chặn: `POST /act_<ID>` (cài đặt tài khoản, spend_cap), users, business, Page feed, messages, DELETE…
- Tạo mới: `status=PAUSED` bắt buộc, tên phải có tiền tố, cấm `spend_cap`/`funding_source`/`business*`.
- Đổi tên đối tượng `[AI]` thì phải giữ tiền tố (để `panic` vẫn tìm thấy).

## Những việc KHÔNG làm

- Không dán token vào chat, issue, tài liệu, ảnh chụp màn hình.
- Không chọn "Yes, and don't ask again" cho lệnh `apply`.
- Không chạy Claude Code ở chế độ bypass permissions trong dự án này.
- Không sửa `.claude/settings.json` để nới quyền khi đang vận hành. Nếu cần sửa, đóng Claude Code trước rồi tự sửa.
- Không commit `plans/`, `logs/`, `vars/`, `.env` (`.gitignore` đã chặn, nhưng vẫn nên kiểm tra `git status` trước khi commit).

## Những gì được commit và không được commit

| Commit | Không commit (đã có trong `.gitignore`) |
|---|---|
| `cli.js`, `src/`, `test/`, `templates/`, `docs/` | `.env`, `.env.*` (trừ `.env.example`) |
| `.env.example` (chỉ tên biến) | `plans/`, `logs/`, `*.jsonl`, `vars/*` |
| `CLAUDE.md`, `.claude/settings.json`, `.claude/agents/`, `.claude/skills/` | `.claude/settings.local.json`, `CLAUDE.local.md` |
| `package.json`, `package-lock.json` | `node_modules/`, `.halt`, báo cáo xuất (`*.csv`, `*.xlsx`), file khoá (`*.pem`, `*.key`…) |
