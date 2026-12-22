# Việc đang dở (cập nhật 2026-12-22)

Đọc file này trước khi làm tiếp. Xong mục nào thì xoá mục đó và ghi quy tắc vào file tương ứng.

## Đã xong

- **Cấp campaign** của `track = Category`: tên, các tham số gửi lên Meta, campaign spending limit, chọn `Reach` / `Engage`.
- **Cấp ad set** của `Category`: vị trí, đối tượng, placement, giá thầu, tần suất, giờ bắt đầu / kết thúc, barem ngân sách và cách hạ theo mốc (S18–S20).
- **Tên ad set, `angle = Catalog`**: `content` theo mã thực tế cấp 3 (bắt buộc thuộc `category_level_1` của campaign, ngoại lệ `FWR`), `type` theo dòng / nhãn / `Mixed` (naming AS7–AS9, taxonomy-san-pham.md).
- **Tên ad set, `angle = Announcement`**: `content` = `Other`, `type` = `HotDeal` / `Gift` / `Minigame` (naming AS10, AS11).
- **Tên ad set, `angle = Acquisition`**: `content` = `Other`, `type` = `Participants`; `Employee` thuộc camp tuyển dụng, agent không xử lý (naming AS12, AS13).
- **`location` của ad set nhiều tỉnh**: mã 3 ký tự; vùng ghi `NAT` / `NOR` / `SOU`; cùng miền ghi `NOR` / `SOU`, Bắc và Nam đan xen ghi `NAT` (naming AS3).
- **Tên ad và creative**: tiền tố `[AI] ` + tên tự do (agent gợi ý theo hook, người dùng chốt), trùng tên không sao; creative giống tên ad. Tên campaign và ad set bỏ tag AI (naming N14, mục 3–4).
- **Kiểm tra trước khi tạo ad** (rule cứng): bài của Page KidsPlaza (`META_PAGE_ID`, ít nhất camp `Category`), còn công khai, định dạng khớp `format` của ad set (ad.md A8–A10).

## Quy tắc chờ người dùng chốt

| # | Việc | Ghi chú | File sẽ sửa |
|---|---|---|---|
| 11 | Phân loại sản phẩm: ngành Đồ chơi chưa có `category_level_1` (ít ưu tiên: ngành này gần như không chạy ads, đã có cảnh báo TX1) | Xem cuối taxonomy-san-pham.md | taxonomy, naming A.3 |
| 13 | Mã tỉnh của Meta (`regions[].key`) cho 12 tỉnh có cửa hàng | Thiếu thì chưa gửi được targeting của ad set. Cần lệnh tra trong CLI (Targeting Search, `adgeolocation`, `region`) hoặc người dùng tự tra; người dùng hẹn làm sau | policy, adset S11 |
| 5 | Tỉnh miền Trung | Chưa thuộc `region` nào (naming A.2 R4); chốt trước khi mở cửa hàng ở đó | naming, adset S11 |
| 6 | Mặc định cấp ad còn lại | Claude đề xuất, chưa chốt: (a) tắt Advantage+ creative (`degrees_of_freedom_spec`); (b) tắt multi-advertiser ads (`contextual_multi_ads`); (c) IG theo tài khoản gắn với Page, không gửi thêm; (d) không gửi `url_tags`; (e) không gửi tracking. A4 (CTA) và A6 (nội dung) đề xuất ghi "không áp dụng, lấy theo bài viết" | ad, policy |
| 7 | Mức tối thiểu của campaign spending limit | Người dùng kiểm tra trên Ads Manager | campaign C22 |
| 8 | Pillar của các track ngoài `Category` và `SUP` | | naming |
| 9 | **Cảnh báo chung của agent**: khi nào cảnh báo, nội dung, hiện ở đâu | Người dùng hẹn làm sau. Gom các cảnh báo đang rải rác: bật từ 20:00 (adset S16), chi tiêu và thời gian cuối tháng (campaign C18), dự kiến vượt ngân sách tổng (C14) | campaign, adset |

## Việc của người dùng
- Tạo `.env` theo `docs/01-cai-dat-env.md`, rồi chạy `node cli.js check`. Chưa có token nên chưa thử được gì với API thật.
- Đánh dấu xong bản vá `01` trong `CLAUDE.md`, mục "Việc đang tiến hành".
- Sửa `CLAUDE.md` (Claude không được sửa file này): mục "Quy tắc setup KidsPlaza" bỏ câu "thêm `|AI` ở cuối chỉ khi agent tạo", thay bằng "tag AI chỉ ở tên ad: tiền tố `[AI] `"; mục "Việc đang tiến hành" trỏ tới file này.
- Lọc thử tên ad chứa `[AI]` trên Ads Manager; nếu dấu `[` `]` làm lỗi bộ lọc thì đổi tiền tố (ví dụ `AI_`).

## Code còn thiếu

- **Tạo mới đang bị chặn:** guard đang ở giai đoạn 1 nên cấm tạo mới, và chưa cho gửi `spend_cap` ở campaign.
- Guard bắt tiền tố `[AI]` ở mọi đối tượng tạo mới, quy ước mới chỉ ở ad; `panic` tắt campaign có `[AI]`, quy ước mới là tắt ad có `[AI]` (naming mục 7). Code chưa đọc `policy.json`.
- Guard chưa kiểm tra `object_story_id` thuộc `META_PAGE_ID` (ad.md A8).
- CLI chưa có lệnh: đọc sheet ngân sách, liệt kê campaign, thêm ad set vào campaign đã có, đọc bài viết (định dạng ảnh / video), tra mã tỉnh thành.
- Việc hạ ngân sách theo mốc và không chỉnh 2 ngày liền nhau (S19) chỉ dựa vào Claude tự tuân thủ.
- **Test trên Windows:** `npm test` không chạy được với Node 20 vì `test/*.test.js` không được mở rộng. Tạm dùng
  `node --test test/guard.test.js test/scope.test.js test/tooling.test.js`. Còn 3 test `.halt` / `panic` / `apply` lỗi `EPERM`
  do Windows không cho tạo symlink.
