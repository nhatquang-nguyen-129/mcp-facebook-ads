# Quy tắc cấp Ad / Creative

> Dòng nào kiểm tra được bằng máy thì nằm trong guard; giá trị cố định (`url_tags`) ở [ad-defaults.json](accounts/general/ad-defaults.json), Page ở [pages.json](accounts/general/pages.json).
> Đặt tên: xem [naming-convention.md](naming-convention.md) mục 3–4: ad và creative do agent tạo luôn tên `[AI] Ad`.

## Bắt buộc

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| A1 | Trạng thái khi tạo như campaign.md C1 (prod: `ACTIVE`); creative không có trạng thái | ✅ guard |
| A2 | **Ràng buộc bắt buộc: chỉ dùng tuỳ chọn "Use existing post"** (Ad setup trên Ads Manager). Nguồn: **chỉ** bài viết có sẵn của Page (`object_story_id`). Công cụ không đăng bài mới, không tự dựng creative mới (ảnh/video tải lên, nội dung, link) — việc đó làm thủ công (campaign.md C7) | ✅ guard: creative chỉ nhận `name`, `object_story_id`, `url_tags`, `contextual_multi_ads`, `degrees_of_freedom_spec`, `instagram_user_id`; ad chỉ nhận `name`, `status`, `adset_id`, `creative` = `{ creative_id }` (không nhúng creative mới). Field khác bị chặn |
| A3 | Mỗi ad set có **đúng 1 ad** (cấu trúc 1-N-N, [campaign.md](campaign.md)). Không thêm ad vào ad set có sẵn: ad luôn đi cùng ad set tạo mới trong cùng plan | ✅ lúc lập plan và lúc chạy plan |
| A7 | Tên ad do agent tạo luôn đúng là `[AI] Ad`, không đặt tên khác, không gợi ý tên; tên creative giống tên ad. Trùng tên cũ không sao (naming AD1–AD4) | ✅ guard (ad) · ⏳ policy.json |
| A8 | **Bài phải thuộc Page trong [pages.json](accounts/general/pages.json)**, và Page đó phải được phép cho track của camp (`pages_by_track`). Hiện camp `Category` chỉ dùng Page `kidsplaza`; Page tỉnh chỉ chạy camp `Local` của đúng tỉnh mình (`pillars_by_track`, campaign.md C28). `object_story_id` có dạng `<page_id>_<post_id>`. Bài của Page khác thì dừng và báo, không tạo | ✅ `read_post` với `campaign_id` / `track` (Page lấy từ bài thật trên Meta) · ✅ guard: creative chỉ nhận bài của Page trong danh sách; lệnh tạo ad đối chiếu Page với track của camp, lúc lập plan và lúc chạy. Ad phải dùng creative tạo trong cùng plan |
| A9 | Bài viết phải còn công khai, chưa xoá hay ẩn | ✅ `read_post` (bước kiểm tra bài). Lúc chạy plan: không kiểm tra lại, Meta báo lỗi nếu bài đã bị xoá |
| A10 | Định dạng bài (ảnh / video…) khớp `format` trong tên ad set (naming mục 2). `read_post` hiện định dạng bài, người duyệt soát với tên ad set | ⏳ code (chờ chốt bảng đối chiếu định dạng của Meta với `format`) · Claude + người duyệt |
| A4 | **Không gắn nút (CTA).** Agent không gửi `call_to_action`, ad dùng bài viết đúng như đang hiển thị trên Page | ✅ guard (`call_to_action` không có trong field được phép) |
| A5 | **`url_tags` và `tracking_specs` là mặc định không bắt buộc** (quyết định của người dùng 2026-12-24: chạy ads không bắt buộc có tracking). Mỗi giá trị trong [ad-defaults.json](accounts/general/ad-defaults.json) ghi `{ required, default }`: có `default` thì luôn áp khi người dùng không nói gì, plan chỉ thông báo; `required: true` mà thiếu `default` thì dừng; không bắt buộc và không có `default` thì bỏ qua, không gửi. `url_tags` mặc định: `utm_source={{site_source_name}}&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}` (Meta tự thay `{{…}}`). `tracking_specs` mặc định của KidsPlaza: Pixel + app KidsPlaza như ad tạo tay (ad-defaults.json) | ✅ guard: gửi thì phải đúng `default`; không có `default` thì cấm gửi; `required` thì bắt buộc gửi |
| A6 | Nội dung: **không áp dụng**. Agent không viết hay sửa nội dung; ad dùng nguyên bài có sẵn (A2) | — |
| A11 | **Tắt Advantage+ creative:** mọi tối ưu creative tự động trong `degrees_of_freedom_spec` đều đặt opt-out, không bật mục nào | 🟡 guard: gửi thì mọi `enroll_status` phải là `OPT_OUT`. ⏳ chưa bắt buộc gửi: chờ tra danh sách mục của Graph API v24 |
| A12 | **Tắt multi-advertiser ads:** `contextual_multi_ads` đặt opt-out | ✅ guard (bắt buộc `{ enroll_status: "OPT_OUT" }`) |
| A13 | **Identity:** Facebook Page là Page của bài viết (A8). Instagram theo khai báo của Page trong [pages.json](accounts/general/pages.json), cùng nguyên tắc mặc định như A5: `linked` có `instagram_id` thì luôn gửi tài khoản đó (plan thông báo); `required: true` mà chưa có `instagram_id` thì dừng; không bắt buộc thì bỏ qua. Page **không khai báo `instagram`** (mặc định `page`, ví dụ Page tỉnh): không gửi tài khoản Instagram, quảng cáo trên Instagram hiển thị bằng chính Page. Agent không chọn tài khoản Instagram khác, không tạo tài khoản Instagram cho Page | 🟡 guard: `instagram_user_id` chỉ được là `instagram_id` khai báo của Page; Page `required` thì bắt buộc gửi. ⏳ chưa đọc Instagram thật của Page để so `username`. ⚠️ `page`: chưa thử với Meta |
| A14 | **Product events** (mục Tracking, tính năng mới của Meta: catalog KidsPlaza, product set All Products): **để mặc định**, agent không gửi gì, Meta tự áp gợi ý như khi set tay. Chỉ dùng cho báo cáo Product insights, không ảnh hưởng phân phối | ✅ guard (không có field catalog / product set trong danh sách được phép). ⚠️ Khi có token: xem ad đầu tiên do agent tạo có được Meta tự tick như ad tạo tay không |
| A15 | **Ad transparency** (mục của ad set trên Ads Manager): **Advertiser mặc định chọn KIDS PLAZA JOINT STOCK COMPANY** (danh tính đã xác minh, trạng thái Complete), payer trùng advertiser (công tắc "The advertiser and payer are different" tắt). Ad set tạo qua API không tự lấy mặc định của tài khoản nên agent luôn gửi `regional_regulation_identities` theo `rules/kids/ad-defaults.json` (đi theo BM nên khai báo chung cả công ty, mọi phòng ban, tài khoản dưới `rules/kids/` đều dùng; `ad-defaults.json` của tài khoản ghi đè được); giá trị là ID danh tính đã xác minh, không phải Page ID hay Business ID | ✅ code và guard đã có (chỉ gửi đúng danh tính trong `ad-defaults.json`, chưa khai báo thì không gửi); ID `252044718520819` (advertiser và payer) kèm diện `regional_regulated_categories` = `VOLUNTARY_VERIFICATION` (xác minh tự nguyện, Việt Nam chưa có luật bắt buộc) đọc từ ad set tạo tay 2026-12-26; chưa thử tạo qua API |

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
| 2026-12-24 | Người dùng chốt, Claude sửa code | A5, A13: mỗi mặc định (url_tags, tracking_specs, Instagram của Page) có cờ `required`; có mặc định thì áp và thông báo, bắt buộc mà thiếu thì dừng, không bắt buộc và không có thì bỏ qua. Tracking không bắt buộc | Chạy ads không bắt buộc có tracking; plan không báo nhầm phần đúng rule thành thiếu sót |
| 2026-12-23 | Người dùng chốt, Claude sửa code | A2: chỉ tuỳ chọn Use existing post là ràng buộc bắt buộc; guard dùng danh sách field được phép cho creative và ad. A3, A4, A5 (`url_tags`, chặn `tracking_specs`), A12 vào guard; A11, A13 một phần | Không mở đường dựng nội dung mới |
| 2026-12-23 | Người dùng chốt, Claude sửa code | A5: chốt `tracking_specs` theo mục Tracking của ad tạo tay (Pixel và app KidsPlaza, không offline); đặt trong `ad-defaults.json`, guard bắt đúng | Báo cáo ad do agent tạo so được với ad tạo tay |
| 2026-12-23 | Người dùng chốt | A14: Product events để mặc định, agent không gửi | Người dùng cũng để mặc định khi set tay |
| 2026-12-25 | Người dùng chốt, Claude sửa code | A1: trạng thái khi tạo theo campaign.md C1 (prod `ACTIVE`) | Duyệt xong là chạy |
| 2026-12-26 | Người dùng chốt, Claude sửa code | Thêm A15: Ad transparency mặc định chọn KIDS PLAZA JOINT STOCK COMPANY | Ad set tạo qua API không tự lấy mặc định |
| 2026-12-26 | Người dùng gửi, Claude điền | A15: điền ID danh tính `252044718520819` cho advertiser và payer | Đọc từ ad set tạo tay |
| 2026-12-26 | Người dùng chốt, Claude sửa code | A15: chuyển lên `rules/kids/ad-defaults.json`, mặc định cho mọi phòng ban, tài khoản của KidsPlaza | Advertiser, payer đi theo BM |
| 2026-12-26 | Người dùng chốt, Claude sửa code | A15: gửi kèm `regional_regulated_categories` = `VOLUNTARY_VERIFICATION` làm mặc định | Giống hệt ad set tạo tay |
