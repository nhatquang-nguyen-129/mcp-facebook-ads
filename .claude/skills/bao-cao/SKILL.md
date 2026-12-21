---
name: bao-cao
description: Báo cáo và phân tích hiệu quả quảng cáo Meta Ads (VND, giờ Asia/Saigon) theo campaign/adset/ad trong một khoảng ngày; chỉ ra camp đắt và nhóm có tần suất ≥ 3.0, kèm gợi ý. Chỉ đọc, không thay đổi gì.
---

# /bao-cao — báo cáo hiệu quả

Chỉ đọc. Tuân thủ CLAUDE.md. Tiền VND: số từ API là VNĐ, không chia 100.

1. Xác định khoảng ngày (mặc định 7 ngày gần nhất, không gồm hôm nay, giờ Asia/Saigon). Người dùng nói
   "hôm qua" → `--days 1`; "tháng này" → `--since <ngày 1> --until <hôm qua>`.
2. Chạy:
   - `node cli.js analyze [--days N | --since YYYY-MM-DD --until YYYY-MM-DD]`
   - nếu cần chi tiết: `node cli.js report --level adset …` hoặc `--level ad`.
3. Trình bày ngắn gọn bằng tiếng Việt:
   - Tổng chi tiêu, tổng kết quả, giá/kết quả trung bình (VNĐ có dấu chấm ngàn).
   - Top camp theo chi tiêu; **camp đắt** (giá/KQ > 1,5× trung vị hoặc tiêu tiền 0 kết quả);
     **tần suất ≥ 3.0** (bão hoà tệp — gợi ý đổi creative/mở rộng bán kính/tuổi).
   - Gợi ý hành động cụ thể (tắt, giảm ngân sách ≤ 20%, tăng ngân sách ≤ 20% cho camp rẻ…).
4. **Không tự lập plan hay apply.** Nếu người dùng muốn làm theo gợi ý: lập plan bằng `node cli.js plan …`,
   trình bày bảng, chờ duyệt (theo CLAUDE.md).

Nếu bị `.halt` chặn: dừng ngay và báo.
