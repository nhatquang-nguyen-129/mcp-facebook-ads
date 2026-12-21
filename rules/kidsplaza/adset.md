# Quy tắc cấp Ad set

> Khung, cần điền. Dòng nào kiểm tra được bằng máy thì đồng bộ sang `policy.json` → `adset`.
> Đặt tên: xem [naming-convention.md](naming-convention.md) mục 2 (chưa chốt).

## Bắt buộc

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| S1 | Tạo mới luôn `PAUSED` | ✅ guard |
| S2 | Mỗi ad set có **ngân sách ngày** riêng (`daily_budget`), không dùng `lifetime_budget`; ≤ `META_MAX_DAILY_BUDGET`. Phân biệt với ngân sách tổng: [campaign.md](campaign.md) C12–C14 | ✅ guard (trần) · ⏳ bản vá 01 (chặn `lifetime_budget`) |
| S3 | `optimization_goal` hợp với mục tiêu campaign (naming bảng 1.3) | ⏳ policy.json |
| S4 | Bán kính quanh chi nhánh trong khoảng _(điền: ví dụ 1–15 km)_ | ⏳ policy.json |
| S5 | Tuổi tối thiểu _(điền: ví dụ ≥ 18)_ | ⏳ policy.json |
| S6 | Ngân sách/ngày tối thiểu _(điền: ví dụ ≥ 100.000 ₫)_ | ⏳ policy.json |
| S7 | `advantage_audience`: _(điền: 0 hay 1)_ | ⏳ policy.json |
| S8 | Toạ độ lấy từ bảng khu vực (naming 6.3), không tự đoán | ⏳ policy.json |
| S9 | _(điền: placement: tự động hay chỉ FB/IG/Messenger?)_ | |
| S10 | _(điền: lịch chạy, giờ trong ngày; `end_time` cho camp `Category`: đề xuất 23:59 ngày cuối tháng hoặc `end_date` của dòng ngân sách, campaign.md C18)_ | |

## Khuyến nghị

- _(điền: số ad / ad set, khi nào mở rộng bán kính, khi tần suất ≥ 3 thì làm gì…)_

## Lịch sử thay đổi

| Ngày | Người sửa | Thay đổi | Lý do |
|---|---|---|---|
| 2026-12-15 | Claude (khung) | Tạo khung | |
| 2026-12-21 | Người dùng chốt, Claude soạn | S2: luôn ngân sách ngày ở ad set | Phong cách set ads của người dùng |
