# Quy tắc nhân bản (Duplicate)

> Khung, cần điền. **Lệnh `plan duplicate` chưa có trong CLI.** Hiện guard chặn endpoint `/copies` của Meta.
> Thiết kế dự kiến: đọc đối tượng gốc → dựng thao tác tạo mới → đi qua guard + `policy.json`, không dùng `/copies`.

## Bắt buộc

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| D1 | Bản sao luôn `PAUSED` | ✅ guard (mọi tạo mới) |
| D2 | Tên bản sao theo naming convention, không có `Copy` / `- Copy`, không thêm `v{N}` (naming N9). Tên ad set / ad: chờ naming mục 2–3 | ⏳ policy.json |
| D3 | Bản sao phải thoả mọi quy tắc hiện hành, kể cả khi bản gốc được tạo theo quy tắc cũ | ⏳ policy.json |
| D4 | Tối đa _(điền)_ bản sao trong một plan | ⏳ policy.json |
| D5 | Ngân sách bản sao không cộng dồn vượt _(điền: tổng trần/ngày cho mỗi khu vực?)_ | ⏳ policy.json |
| D6 | `track = Category`: nhân bản ở cấp **ad set**, trong cùng campaign (D8). Các `track` khác: _(điền)_ | ⏳ policy.json |
| D7 | _(điền: bản gốc xử lý thế nào sau khi nhân: giữ chạy / tắt / để nguyên?)_ | |
| D8 | **Bài viết mới của `track = Category`:** nếu hạng mục đã có campaign thì nhân bản một ad set cũ trong đó, ad mới chạy bài mới; **chưa có thì tạo campaign mới**, đặt tên theo quy ước. Không thay bài trong ad đang chạy. | Claude + người duyệt |

### Quy trình D8: thêm một bài mới từ một dòng ngân sách

1. **Đọc dòng ngân sách**, lấy các thành phần tên và ngân sách tổng ([campaign.md](campaign.md) C15). Tổng = 0 thì dừng.
2. **Tìm campaign đang có** cho hạng mục này: khớp **mọi** thành phần tên, gồm cả `year` / `month` ([campaign.md](campaign.md) C17), chỉ bỏ qua đuôi `|AI`; tính cả camp đang tắt.
3. Rẽ nhánh:
   - **Có đúng 1 campaign:** nhân bản một ad set trong campaign đó thành ad set mới. _(điền: tiêu chí chọn ad set nguồn)_
   - **Chưa có campaign** (kể cả khi chỉ có camp của tháng khác): tạo campaign mới, đặt tên theo naming mục 1, kèm 1 ad set và 1 ad. _(điền: thiết lập ad set lấy từ đâu)_
   - **Có từ 2 campaign trở lên** trong cùng tháng: dừng và hỏi.
4. **Tính ngân sách ngày** cho ad set mới từ phần còn lại của ngân sách tổng (C14), trình người dùng quyết.
5. Ad set mới có đúng 1 ad, chạy bài mới (`object_story_id`). Mọi thứ tạo ra đều `PAUSED`.
6. Trình bảng plan, chờ duyệt, rồi mới apply.

Chỉ áp dụng cho `Reach` / `Engage` trong phạm vi [campaign.md](campaign.md) C7.

**Chưa chạy được bằng công cụ:** CLI chưa có lệnh liệt kê campaign, thêm ad set / ad vào campaign đã có, hay tạo campaign theo tên mới;
`report` chỉ hiện camp có chi tiêu nên **không** đủ để kết luận "chưa có camp". Trước khi có lệnh, agent chỉ chuẩn bị tên, số tiền
và phương án, người dùng tự thao tác trên Ads Manager.

## Khi nào nhân bản thay vì sửa

- _(điền, ví dụ: muốn đổi đối tượng/vị trí của ad set đã có chi tiêu → nhân bản rồi sửa bản sao,
  để không làm hỏng dữ liệu học của bản gốc và giữ báo cáo tách bạch)_
- _(điền, ví dụ: chỉ đổi ngân sách ±20% → sửa trực tiếp, không nhân bản)_

## Lịch sử thay đổi

| Ngày | Người sửa | Thay đổi | Lý do |
|---|---|---|---|
| 2026-12-15 | Claude (khung) | Tạo khung | |
| 2026-12-21 | Người dùng chốt, Claude soạn | D8 và quy trình: bài mới của `Category` → nhân bản ad set trong campaign đã có; D6 cho `Category`; bỏ `v{N}` ở D2 | Camp ngành hàng cố định trong tháng; `v{N}` trái naming N9 |
| 2026-12-21 | Người dùng chốt, Claude soạn | D8: chưa có campaign cho hạng mục thì tạo mới (trước đó là dừng và hỏi); viết lại quy trình bắt đầu từ dòng ngân sách | Quy trình thêm bài mới của người dùng |
| 2026-12-21 | Người dùng chốt, Claude soạn | D8: chỉ tìm camp trong đúng tháng; camp tháng khác coi như chưa có | campaign.md C17 |
| 2026-12-21 | Người dùng chốt, Claude soạn | D8 bước 2: khớp cả `year` / `month` | Tháng trong tên là tháng chạy |
