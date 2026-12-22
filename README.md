# mcp-facebook-ads

MCP server nội bộ chạy trên **Google Cloud Run**, để **Claude** (app điện thoại, web, desktop, gói Pro) vận hành Meta Ads qua
**custom connector**. Claude lập plan; con người duyệt trên trang duyệt của server; chỉ khi đó server mới gửi lên Meta.
Nguyên tắc: **an toàn hơn tiện lợi**.

- Tiền tệ **VND**, không có số lẻ: **1 đơn vị API = 1 VNĐ**, không nhân/chia 100.
- Múi giờ **Asia/Saigon**.
- Token, ID tài khoản quảng cáo, Page ID chỉ nằm trong **Secret Manager**.

> **Trạng thái (2026-12-22, `branch_2x`, version 2.0.0):** code MCP server đã có và có test, chưa deploy, chưa thử với
> Meta thật. Triển khai theo [docs/03-trien-khai.md](docs/03-trien-khai.md). Bản v1 chạy trên laptop nằm ở `branch_1x`.

📚 **Tài liệu: [docs/](docs/README.md)**: [cài đặt Meta và GCP](docs/01-cai-dat.md) · [kiến trúc](docs/02-kien-truc.md) ·
[triển khai](docs/03-trien-khai.md) ·
[quy tắc KidsPlaza](rules/kidsplaza/README.md)

## Sơ đồ

```
App Claude (Project "KidsPlaza Ads") ──MCP/HTTPS──► Cloud Run: meta-ads-agent ──► Meta Marketing API
                                                     ├─ guard + rules/<business>/policy.json
                                                     ├─ Firestore: plan, duyệt, audit log, halt
                                                     └─ Secret Manager: token, ID tài khoản, Page ID
Người duyệt ──trình duyệt──► /approve, /halt (đăng nhập Google)
```

## Phạm vi

| Được phép | Cấm tuyệt đối |
|---|---|
| Đọc báo cáo (Insights) | Cài đặt tài khoản quảng cáo, `spend_cap` của tài khoản |
| Tạo campaign / adset / ad / adcreative (luôn PAUSED) | Thanh toán, funding source |
| Bật / tắt (ACTIVE / PAUSED) | Người dùng, phân quyền, Business Manager |
| Đổi ngân sách, bid, targeting, end_time | Đăng bài Page, nhắn tin |

Phạm vi thực tế hẹp hơn theo từng business: xem [rules/kidsplaza/](rules/kidsplaza/README.md). Các giới hạn được thực thi
trong code ở [src/guard/](src/guard/) và chạy trên server, không dựa vào việc Claude tự tuân thủ.

## Cấu trúc

```
src/server.js     Điểm vào Cloud Run: Secret Manager → Firestore → mở cổng
src/app.js        Express: OAuth cho connector, /mcp, đăng nhập Google, trang duyệt, /halt
src/mcp/          Tool MCP cho Claude
src/core/         Lập plan, duyệt, apply, dừng khẩn cấp, đọc campaign / bài viết / quy tắc
src/guard/        Lớp chặn: allowlist endpoint và field, PAUSED, trần, bước %, phạm vi track
src/auth/         OAuth provider, đăng nhập Google, token có chữ ký
src/web/          Trang /approve và /halt
src/store/        Kho: Firestore (thật), bộ nhớ (test)
rules/<biz>/      Quy tắc từng business: markdown cho Claude đọc, policy.json (bản nháp, code chưa đọc)
templates/        Template tạo đối tượng
deploy/           Cloud Build, Firestore rules
test/             node:test, không gọi Meta hay Google thật
```

```bash
npm install
npm test
```
