# Quy tắc cấp Ad / Creative

> Khung, cần điền. Dòng nào kiểm tra được bằng máy thì đồng bộ sang `policy.json` → `ad`.
> Đặt tên: xem [naming-convention.md](naming-convention.md) mục 3–4: ad và creative do agent tạo có tiền tố `[AI] `, phần sau tự do.

## Bắt buộc

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| A1 | Tạo mới luôn `PAUSED` | ✅ guard |
| A2 | Nguồn: **chỉ** bài viết có sẵn của Page (`object_story_id`). Công cụ không đăng bài mới, không tự dựng creative mới (ảnh/video tải lên, nội dung, link) — việc đó làm thủ công (campaign.md C7) | ✅ guard (không có quyền đăng bài) · ⏳ policy.json |
| A3 | Mỗi ad set có **đúng 1 ad** (cấu trúc 1-N-N, [campaign.md](campaign.md)) | ⏳ policy.json |
| A7 | Tên ad bắt đầu bằng `[AI] `, phần sau do người dùng chốt (agent chỉ gợi ý theo hook); tên creative giống tên ad. Trùng tên cũ không sao (naming AD1–AD4) | ⏳ guard (hiện bắt `[AI]` ở mọi tầng) · ⏳ policy.json |
| A8 | **Page phải là Page KidsPlaza**, ít nhất với camp `Category`: bài viết thuộc Page khai báo ở `META_PAGE_ID` (ID không ghi vào repo), tức `object_story_id` có dạng `<META_PAGE_ID>_<post_id>`. Bài của Page khác thì dừng và báo, không tạo | ⏳ guard · ⏳ policy.json |
| A9 | Bài viết phải còn công khai, chưa xoá hay ẩn | ⏳ code (CLI chưa đọc được bài) |
| A10 | Định dạng bài (ảnh / video…) khớp `format` trong tên ad set (naming mục 2). Trước khi CLI đọc được bài: agent hỏi người dùng định dạng, bảng plan hiện link bài để soát | ⏳ code · Claude + người duyệt |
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
| 2026-12-22 | Người dùng chốt, Claude soạn | A7: tên ad `[AI] ` + tên tự do, creative giống tên ad | Tag AI chuyển từ campaign xuống ad |
| 2026-12-22 | Người dùng chốt, Claude soạn | A8–A10: bài của Page KidsPlaza (ít nhất camp Category), còn công khai, định dạng khớp `format` của ad set | Rule cứng trước khi tạo ad |
