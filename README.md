# mcp-facebook-ads

MCP server nội bộ chạy trên **Google Cloud Run**, để **Claude** (app điện thoại, web, desktop, gói Pro) vận hành Meta Ads qua
**custom connector**. Claude lập plan; con người duyệt trên trang duyệt của server; chỉ khi đó server mới gửi lên Meta.
Nguyên tắc: **an toàn hơn tiện lợi**.

- Tiền tệ **VND**, không có số lẻ: **1 đơn vị API = 1 VNĐ**, không nhân/chia 100.
- Múi giờ **Asia/Saigon**.
- Token, ID tài khoản quảng cáo, Page ID chỉ nằm trong **Secret Manager**.

> **Đang chuyển đổi (2026-12-22, `branch_2x`, version 2.0.0).** Code trong `src/` vẫn là lõi của bản v1 chạy trên laptop
> (guard, tiền VND, client Meta, plan/apply). Phần chạy local đang được gỡ và MCP server đang được dựng theo
> [docs/02-kien-truc.md](docs/02-kien-truc.md). Bản v1 nằm ở `branch_1x`.

📚 **Tài liệu: [docs/](docs/README.md)**: [cài đặt Meta và GCP](docs/01-cai-dat.md) · [kiến trúc](docs/02-kien-truc.md) ·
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
src/guard/      Lớp chặn: allowlist endpoint và field, PAUSED, trần, bước %, phạm vi track, hash plan
src/            Lõi: tiền VND, client Meta, plan, apply, report (đang chuyển sang MCP server)
rules/<biz>/    Quy tắc từng business: markdown cho Claude đọc, policy.json cho guard
templates/      Template tạo đối tượng
test/           node:test, không gọi Meta
docs/           Tài liệu
```
