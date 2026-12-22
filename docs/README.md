# Tài liệu ops-facebook-ads

Công cụ nội bộ, chạy local, để Claude Code vận hành Meta Ads qua Marketing API.
Tiền tệ VND (1 đơn vị API = 1 ₫), múi giờ Asia/Saigon. Nguyên tắc: **an toàn hơn tiện lợi**.

| Tài liệu | Dành cho | Nội dung |
|---|---|---|
| [01 — Cài đặt và file .env](01-cai-dat-env.md) | Người cài lần đầu | Chuẩn bị phía Meta, cài Node, tạo và điền `.env`, kiểm tra bằng `check` |
| [02 — Chạy agent trong VS Code](02-chay-agent.md) | Người vận hành hằng ngày | Mở Claude Code, `/bao-cao`, `/tao-camp`, subagent `meta-ads`, cách duyệt plan |
| [03 — Tham khảo CLI](03-cli.md) | Người vận hành, người bảo trì | Mọi lệnh, tham số, mã thoát, định dạng plan và log |
| [04 — An toàn và khẩn cấp](04-an-toan-khan-cap.md) | Tất cả | Các lớp bảo vệ, quy trình dừng khẩn cấp, xoay token |
| [05 — Kiến trúc và bảo trì](05-kien-truc.md) | Người sửa code | Cấu trúc thư mục, luồng plan → apply, cách thêm template, chạy test |
| [06 — Kế hoạch kiến trúc v2 trên Google Cloud](06-kien-truc-v2-gcp.md) | Người quyết định, người sửa code | Bản đề xuất: Cloud Run, Secret Manager, Firestore, bản ghi plan v2, duyệt phía server, lộ trình |

## Bắt đầu nhanh

```bash
npm install
cp .env.example .env        # nếu chưa có .env
# tự mở .env bằng editor, điền token/ID (xem tài liệu 01)
chmod 600 .env
npm test
node cli.js check           # phải ra dòng xanh "Quyền đạt yêu cầu tối thiểu"
```

Sau đó trong VS Code: `Cmd+Shift+P` → **Developer: Reload Window**, mở khung Claude Code và gõ `/bao-cao`.

## Ba điều không bao giờ được quên

1. **Không dán token vào khung chat** và không commit `.env`.
2. **Mọi thay đổi đi theo plan → bạn đọc bảng → bạn duyệt → apply.** Claude không được tự apply.
3. Khi có gì bất thường: **Esc → `touch .halt` → tắt camp [AI] → Revoke token** (xem [tài liệu 04](04-an-toan-khan-cap.md)).
