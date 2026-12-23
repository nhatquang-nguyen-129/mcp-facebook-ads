# Quy tắc cấp Ad / Creative

> Khung, cần điền. Dòng nào kiểm tra được bằng máy thì đồng bộ sang `policy.json` → `ad`.
> Đặt tên: xem [naming-convention.md](naming-convention.md) mục 3–4: ad và creative do agent tạo luôn tên `[AI] Ad`.

## Bắt buộc

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| A1 | Tạo mới luôn `PAUSED` | ✅ guard |
| A2 | Nguồn: **chỉ** bài viết có sẵn của Page (`object_story_id`). Công cụ không đăng bài mới, không tự dựng creative mới (ảnh/video tải lên, nội dung, link) — việc đó làm thủ công (campaign.md C7) | ✅ guard (bắt buộc `object_story_id`, cấm `object_story_spec` / `asset_feed_spec`) |
| A3 | Mỗi ad set có **đúng 1 ad** (cấu trúc 1-N-N, [campaign.md](campaign.md)) | ⏳ policy.json |
| A7 | Tên ad do agent tạo luôn đúng là `[AI] Ad`, không đặt tên khác, không gợi ý tên; tên creative giống tên ad. Trùng tên cũ không sao (naming AD1–AD4) | ✅ guard (ad) · ⏳ policy.json |
| A8 | **Bài phải thuộc Page trong [pages.json](pages.json)**, và Page đó phải được phép cho track của camp (`pages_by_track`). Hiện camp `Category` chỉ dùng Page `kidsplaza`. `object_story_id` có dạng `<page_id>_<post_id>`. Bài của Page khác thì dừng và báo, không tạo | ✅ `read_post` với `campaign_id` / `track` (Page lấy từ bài thật trên Meta) · ✅ guard: creative chỉ nhận bài của Page trong danh sách; lệnh tạo ad đối chiếu Page với track của camp, lúc lập plan và lúc chạy. Ad phải dùng creative tạo trong cùng plan |
| A9 | Bài viết phải còn công khai, chưa xoá hay ẩn | ⏳ code (CLI chưa đọc được bài) |
| A10 | Định dạng bài (ảnh / video…) khớp `format` trong tên ad set (naming mục 2). Trước khi CLI đọc được bài: agent hỏi người dùng định dạng, bảng plan hiện link bài để soát | ⏳ code · Claude + người duyệt |
| A4 | **Không gắn nút (CTA).** Agent không gửi `call_to_action`, ad dùng bài viết đúng như đang hiển thị trên Page | ⏳ guard · ⏳ policy.json |
| A5 | **`url_tags` luôn gửi đúng chuỗi:** `utm_source={{site_source_name}}&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}`. Không đổi, không thêm bớt tham số; Meta tự thay `{{…}}`. **Tracking (`tracking_specs`): chưa chốt**, người dùng đang xem xét; đến khi chốt agent không gửi | ⏳ guard · ⏳ policy.json |
| A6 | Nội dung: **không áp dụng**. Agent không viết hay sửa nội dung; ad dùng nguyên bài có sẵn (A2) | — |
| A11 | **Tắt Advantage+ creative:** mọi tối ưu creative tự động trong `degrees_of_freedom_spec` đều đặt opt-out, không bật mục nào | ⏳ guard · ⏳ policy.json |
| A12 | **Tắt multi-advertiser ads:** `contextual_multi_ads` đặt opt-out | ⏳ guard · ⏳ policy.json |
| A13 | **Identity:** Facebook Page là Page của bài viết (A8). Instagram theo `instagram.mode` của Page trong [pages.json](pages.json): `linked` = tài khoản gắn với Page, phải khớp `username` (Page `kidsplaza`: `cuahangmevabekidsplaza`), không khớp hoặc chưa gắn thì dừng và báo; `page` = Page chưa có Instagram (Page vệ tinh; **mặc định khi Page không khai báo `instagram`**), không gửi tài khoản Instagram, quảng cáo trên Instagram hiển thị bằng chính Page. Agent không chọn tài khoản Instagram khác, không tạo tài khoản Instagram cho Page | ⏳ code · ⚠️ `page`: chưa thử với Meta |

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
| 2026-12-23 | Người dùng chốt, Claude sửa code | A7: tên ad do agent tạo cố định `[AI] Ad`, bỏ tên tự do và gợi ý theo hook; guard chỉ kiểm tra tên ad | Tag AI chỉ áp dụng cho ad, không cần đặt tên mới |
| 2026-12-22 | Người dùng chốt, Claude soạn | A4: không gắn nút; A6: không áp dụng; A11, A12: tắt Advantage+ creative và multi-advertiser ads; A13: Page `KidsPlaza.vn`, Instagram `cuahangmevabekidsplaza`. A5 (`url_tags`, tracking) để người dùng xem xét | Theo đề xuất của Claude và thiết lập Identity hiện tại trên Ads Manager |
| 2026-12-22 | Người dùng chốt | A5: `url_tags` cố định `utm_source={{site_source_name}}&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}`; `tracking_specs` vẫn chờ chốt | Quy ước UTM người dùng luôn dùng |
| 2026-12-23 | Người dùng chốt, Claude sửa code | A8, A13: nhiều Page trong `pages.json` (Page ID, Instagram ID không bí mật); camp `Category` chỉ dùng Page `kidsplaza`; Page vệ tinh chưa có Instagram thì hiển thị bằng chính Page. A2, A8 vào guard | Có thể chạy thêm Page vệ tinh cùng Business Manager, đổi Page theo track mà không sửa code |
| 2026-12-23 | Người dùng chốt, Claude sửa code | A8: người dùng chỉ gửi bài; `read_post` kết luận được chạy cho camp hay không; guard đối chiếu Page với track ở lệnh tạo ad; ad không dùng creative có sẵn | Không cần biết bài thuộc Page nào |
| 2026-12-23 | Người dùng chốt, Claude sửa code | A13: Page không khai báo `instagram` thì mặc định dùng chính Page; hiện chỉ Page chính có Instagram riêng `cuahangmevabekidsplaza` | Page vệ tinh chưa có Instagram |
