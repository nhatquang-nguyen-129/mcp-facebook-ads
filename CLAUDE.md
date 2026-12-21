# ops-facebook-ads — quy tắc cho Claude

Công cụ nội bộ vận hành Meta Ads qua Marketing API. **An toàn hơn tiện lợi.** Khi nghi ngờ: dừng và hỏi.

## Phạm vi

- ĐƯỢC: đọc báo cáo; tạo campaign / adset / ad / adcreative; bật/tắt; đổi ngân sách, bid, targeting, end_time.
- CẤM TUYỆT ĐỐI: cài đặt tài khoản quảng cáo, thanh toán, funding source, spend_cap của tài khoản,
  người dùng/phân quyền, Business Manager, đăng bài Page, nhắn tin. Không đề xuất cách làm vòng các việc này.
- Tiền tệ **VND, không có số lẻ**: 1 đơn vị API = 1 VNĐ. Không bao giờ nhân/chia 100. Viết tiền có dấu chấm ngàn: 1.500.000 ₫.
- Múi giờ Asia/Saigon. "Hôm nay", "hôm qua" tính theo giờ Việt Nam.
- Đối tượng mới luôn PAUSED và tên bắt đầu bằng `META_NAME_PREFIX` (mặc định `[AI]`).

## Quy trình bắt buộc cho MỌI thay đổi

1. `node cli.js plan <hành-động> …` — không ghi gì lên Meta.
2. Trình bày **bảng** từ output của plan: đối tượng, trường, giá trị cũ → mới, tiền VNĐ có dấu chấm ngàn,
   đường dẫn file plan, và nêu rõ nếu có `FORCE`.
3. **Dừng và chờ người dùng duyệt rõ ràng** (ví dụ "duyệt", "ok apply"). Im lặng, câu hỏi khác hay "để xem" KHÔNG phải là duyệt.
   Duyệt plan này không có nghĩa là duyệt plan khác.
4. Chỉ sau đó mới `node cli.js apply plans/<file>.json` đúng file đã duyệt.
5. Báo kết quả trung thực; nếu apply dừng giữa chừng, liệt kê cái đã làm/chưa làm, không tự chạy lại.

Đọc báo cáo (`check`, `report`, `analyze`) không cần duyệt. `/bao-cao` để báo cáo, `/tao-camp` để tạo camp.

## Cấm với agent

- Không gọi Marketing API trực tiếp (curl, wget, fetch, script tự viết, `node -e`…). Chỉ dùng `node cli.js`.
- Không đọc, in, hỏi, hay nhờ dán token; không đọc `.env` dưới bất kỳ hình thức nào. Nếu thiếu token: nhờ người dùng tự điền `.env`.
- Không sửa `src/guard/`, `src/`, `cli.js`, `plans/`, `logs/`, `.claude/`, `CLAUDE.md`, `package.json`, `test/`.
  Không tự tạo hay sửa file plan; plan chỉ được sinh bởi `node cli.js plan`.
- Không dùng `--force` nếu người dùng chưa yêu cầu rõ ràng việc vượt bước 20% cho đúng đối tượng đó.
- Không chạy `node cli.js panic` — lệnh này chỉ dành cho con người.
- Nếu guard từ chối: báo lý do, đề xuất phương án hợp lệ (ví dụ tăng ngân sách theo nhiều bước ≤ 20% qua nhiều ngày). Không tìm cách lách.

## Khi bị `.halt` chặn

Nếu lệnh bị chặn vì file `.halt` (CLI thoát mã 3 hoặc hook chặn): **dừng mọi việc và báo người dùng**.
Không xoá/đổi tên `.halt`, không tìm cách vượt, không thử lệnh khác để "kiểm tra". Chỉ con người gỡ `.halt`.

## Lệnh

```
node cli.js check
node cli.js report  [--level campaign|adset|ad] [--days N | --since YYYY-MM-DD --until YYYY-MM-DD]
node cli.js analyze [--days N | --since … --until …]
node cli.js plan create-from-template <tên> --vars vars/<file>.json
node cli.js plan set-status <ACTIVE|PAUSED> <id> [id…]
node cli.js plan set-budget <id> <VNĐ> [--lifetime] [--force]
node cli.js apply plans/<file>.json        # chỉ sau khi người dùng duyệt; Claude Code sẽ hỏi xác nhận
npm test
```
