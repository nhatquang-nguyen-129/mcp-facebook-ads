---
name: tao-camp
description: Tạo campaign Meta Ads mới từ template (mặc định "tin-nhan-chi-nhanh" — camp Tin nhắn theo bán kính quanh chi nhánh, chạy từ bài viết có sẵn), cho một hoặc nhiều chi nhánh. Lập plan, trình bày bảng, chờ duyệt rồi mới apply.
---

# /tao-camp — tạo camp từ template

Tuân thủ CLAUDE.md. Tiền VND: 1 đơn vị API = 1 VNĐ, không nhân 100.

1. **Thu thập thông tin** cho từng chi nhánh: `chi_nhanh`, `lat`, `lng`, `budget` (VNĐ/ngày), `post_id`
   (ID bài viết trên Page), tuỳ chọn `ban_kinh_km` (mặc định 3), `tuoi_min`/`tuoi_max` (mặc định 22–50).
   Thiếu gì thì hỏi; không tự bịa toạ độ hay post_id. Xem biến ở `templates/<tên>.json` nếu dùng template khác
   (`ls templates/`).
2. **Kiểm tra sơ bộ**: mỗi `budget` ≤ META_MAX_DAILY_BUDGET (mặc định 2.000.000 ₫). Nếu vượt, báo người dùng
   — guard sẽ chặn, không có cách vượt.
3. **Ghi file vars** dạng mảng JSON vào `vars/<YYYYMMDD>-<mô-tả-ngắn>.json` (xem mẫu
   `templates/tin-nhan-chi-nhanh.vars.example.json`). Không ghi vào `plans/`.
4. **Lập plan**: `node cli.js plan create-from-template tin-nhan-chi-nhanh --vars vars/<file>.json`
5. **Trình bày** bảng tóm tắt: từng chi nhánh → campaign / ad set (ngân sách/ngày VNĐ, bán kính, tuổi) /
   creative (bài viết) / ad, tổng ngân sách/ngày nếu bật hết, đường dẫn file plan. Nhắc: mọi thứ tạo ở trạng thái PAUSED.
6. **Dừng, chờ người dùng duyệt rõ ràng.** Không apply khi chưa có câu duyệt.
7. Sau khi duyệt: `node cli.js apply plans/<file>.json`. Báo ID đã tạo. Nếu dừng giữa chừng: liệt kê đã tạo/chưa tạo,
   không tự chạy lại.
8. Hỏi người dùng có muốn bật (ACTIVE) không — nếu có, đó là một plan **mới**:
   `node cli.js plan set-status ACTIVE <id campaign> <id adset> <id ad> …` → trình bày → chờ duyệt → apply.

Nếu bị `.halt` chặn: dừng ngay và báo, không tìm cách vượt.
