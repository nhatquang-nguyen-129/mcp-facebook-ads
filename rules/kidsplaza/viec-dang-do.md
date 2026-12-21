# Việc đang dở (cập nhật 2026-12-21)

Đọc file này trước khi làm tiếp. Xong mục nào thì xoá mục đó và ghi quy tắc vào file tương ứng.

## Đã xong

- **Cấp campaign** của `track = Category`: tên, các tham số gửi lên Meta, campaign spending limit, chọn `Reach` / `Engage`.
- **Cấp ad set** của `Category`: vị trí, đối tượng, placement, giá thầu, tần suất, giờ bắt đầu / kết thúc, barem ngân sách và cách hạ theo mốc (S18–S20).

## Quy tắc chờ người dùng chốt

| # | Việc | Ghi chú | File sẽ sửa |
|---|---|---|---|
| 1 | Thêm bài mới vào camp đã có: **tạo ad set mới theo mặc định** hay **nhân bản ad set có sẵn**? | Claude đề xuất tạo mới, người dùng chưa trả lời. `duplicate.md` D8 vẫn ghi nhân bản; nếu giữ thì phải chốt cách chọn ad set nguồn | duplicate, adset |
| 2 | `angle`, `content`, `type` trong tên ad set | Người dùng hẹn làm sau. Hiện phải hỏi mỗi lần tạo | naming |
| 3 | Bài `PRM` "cuối tuần" lặp lại nhiều tuần | Một ad set hay mỗi tuần một ad set? | adset S17 |
| 4 | Ad set chỉ chọn vài tỉnh | Phần `location` trong tên ghi thế nào? | naming |
| 5 | Tỉnh miền Trung | Chưa thuộc `region` nào (naming A.2 R4); chốt trước khi mở cửa hàng ở đó | naming, adset S11 |
| 6 | Tên ad và creative, các tuỳ chọn cấp ad | Chưa bắt đầu | naming, ad |
| 7 | Mức tối thiểu của campaign spending limit | Người dùng kiểm tra trên Ads Manager | campaign C22 |
| 8 | Pillar của các track ngoài `Category` và `SUP` | | naming |

## Việc của người dùng

- Áp bản vá guard, vì hiện guard **vẫn chặn giảm ngân sách quá 20%**: `git apply docs/patches/03-guard-chi-chan-tang-ngan-sach.patch`
- Tạo `.env` theo `docs/01-cai-dat-env.md`, rồi chạy `node cli.js check`. Chưa có token nên chưa thử được gì với API thật.
- Đánh dấu xong bản vá `01` trong `CLAUDE.md`, mục "Việc đang tiến hành".

## Code còn thiếu

- **Tạo mới đang bị chặn:** guard đang ở giai đoạn 1 nên cấm tạo mới, và chưa cho gửi `spend_cap` ở campaign.
- Guard và `panic` vẫn dùng tiền tố `[AI]`, chưa theo đuôi `|AI`. Code chưa đọc `policy.json`.
- CLI chưa có lệnh: đọc sheet ngân sách, liệt kê campaign, thêm ad set vào campaign đã có, đọc bài viết (định dạng ảnh / video), tra mã tỉnh thành.
- Việc hạ ngân sách theo mốc và không chỉnh 2 ngày liền nhau (S19) chỉ dựa vào Claude tự tuân thủ.
- **Test trên Windows:** `npm test` không chạy được với Node 20 vì `test/*.test.js` không được mở rộng. Tạm dùng
  `node --test test/guard.test.js test/scope.test.js test/tooling.test.js`. Còn 3 test `.halt` / `panic` / `apply` lỗi `EPERM`
  do Windows không cho tạo symlink.
