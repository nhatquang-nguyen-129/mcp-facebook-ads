# Quy tắc cấp Ad / Creative

> Khung, cần điền. Dòng nào kiểm tra được bằng máy thì đồng bộ sang `policy.json` → `ad`.
> Đặt tên: xem [naming-convention.md](naming-convention.md) mục 3–4 (chưa chốt).

## Bắt buộc

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| A1 | Tạo mới luôn `PAUSED` | ✅ guard |
| A2 | Nguồn: **chỉ** bài viết có sẵn của Page (`object_story_id`). Công cụ không đăng bài mới, không tự dựng creative mới (ảnh/video tải lên, nội dung, link) — việc đó làm thủ công (campaign.md C7) | ✅ guard (không có quyền đăng bài) · ⏳ policy.json |
| A3 | Mỗi ad set có **đúng 1 ad** (cấu trúc 1-N-N, [campaign.md](campaign.md)) | ⏳ policy.json |
| A4 | _(điền: CTA mặc định, ví dụ "Gửi tin nhắn")_ | ⏳ policy.json |
| A5 | _(điền: tham số URL / UTM nếu có link)_ | ⏳ policy.json |
| A6 | _(điền: ngôn ngữ, nội dung cấm: giá, cam kết hiệu quả…)_ | |

## Khuyến nghị

- _(điền: khi nào thay creative, cách test A/B…)_

## Lịch sử thay đổi

| Ngày | Người sửa | Thay đổi | Lý do |
|---|---|---|---|
| 2026-12-15 | Claude (khung) | Tạo khung | |
| 2026-12-15 | Người dùng chốt, Claude soạn | A2: chỉ bài viết có sẵn, không tự dựng creative mới | Phạm vi tạo của agent (campaign.md C7) |
| 2026-12-21 | Người dùng chốt, Claude soạn | A3: mỗi ad set đúng 1 ad | Cấu trúc 1-N-N |
