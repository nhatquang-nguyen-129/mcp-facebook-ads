# Tài liệu mcp-facebook-ads

MCP server chạy trên Google Cloud, để Claude (app điện thoại, web, desktop) vận hành Meta Ads qua custom connector.
Tiền tệ VND (1 đơn vị API = 1 ₫), múi giờ Asia/Saigon. Nguyên tắc: **an toàn hơn tiện lợi**.

| Tài liệu | Dành cho | Nội dung |
|---|---|---|
| [01 — Cài đặt phía Meta và Google Cloud](01-cai-dat.md) | Người cài đặt | System user Meta, project GCP, Secret Manager, xử lý sự cố |
| [02 — Kiến trúc](02-kien-truc.md) | Người quyết định, người sửa code | Cloud Run, Secret Manager, Firestore, bản ghi plan, duyệt phía server, MCP tool, lộ trình |
| [rules/kidsplaza/](../rules/kidsplaza/README.md) | Người set ads, agent | Quy tắc đặt tên, campaign, ad set, ad của KidsPlaza |

## Ba điều không bao giờ được quên

1. **Bí mật chỉ đi qua Secret Manager**, nhập bằng Console. Không dán token hay ID tài khoản vào chat, terminal hay repo.
2. **Mọi thay đổi đi theo plan → người duyệt trên trang duyệt → apply.** Claude không tự duyệt được.
3. Khi có gì bất thường: xem [tài liệu 01](01-cai-dat.md) mục 4.
