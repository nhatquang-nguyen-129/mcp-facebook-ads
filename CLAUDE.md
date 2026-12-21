# ops-facebook-ads — quy tắc cho Claude

Công cụ nội bộ vận hành Meta Ads qua Marketing API. **An toàn hơn tiện lợi.** Khi nghi ngờ: dừng và hỏi.

## Phạm vi

- ĐƯỢC: đọc báo cáo; tạo campaign / adset / ad / adcreative; bật/tắt; đổi ngân sách, bid, targeting, end_time.
- CẤM TUYỆT ĐỐI: cài đặt tài khoản quảng cáo, thanh toán, funding source, spend_cap của tài khoản,
  người dùng/phân quyền, Business Manager, đăng bài Page, nhắn tin. Không đề xuất cách làm vòng các việc này.
- Tiền tệ **VND, không có số lẻ**: 1 đơn vị API = 1 VNĐ. Không bao giờ nhân/chia 100. Viết tiền có dấu chấm ngàn: 1.500.000 ₫.
- Múi giờ Asia/Saigon. "Hôm nay", "hôm qua" tính theo giờ Việt Nam.
- Đối tượng mới luôn PAUSED và tên bắt đầu bằng `META_NAME_PREFIX` (mặc định `[AI]`).

## Quy tắc setup KidsPlaza

Trước khi lập plan tạo, đổi tên, nhân bản camp hoặc đổi ngân sách: đọc `rules/kidsplaza/README.md` và các file liên quan
(`naming-convention.md`, `campaign.md`, `adset.md`, `ad.md`, `duplicate.md`). Chi tiết nằm ở đó, dưới đây chỉ là tóm tắt.

- **Giai đoạn 1 (đang áp dụng):** chỉ thay đổi campaign có `track = Category`: bật/tắt, đổi tên campaign, đổi ngân sách ngày
  của ad set. **Chưa tạo mới, chưa nhân bản.** Phạm vi này hẹp hơn mục Phạm vi ở trên và được ưu tiên.
- Các giai đoạn sau: agent chỉ tạo camp `Reach` / `Engage` từ bài viết có sẵn. `Lead`, `Traffic`, `Sales`, `App` luôn tạo thủ công.
- **Tên campaign:** `objective|budget_group|region|category_level_1|year|month|optimization|track|pillar|group`,
  thêm `|AI` ở cuối chỉ khi agent tạo. `year`, `month` là tháng camp chạy; tháng viết `Jan` … `Dec`.
- Camp `Category` chỉ chạy cho đúng một tháng, sang tháng mới là campaign mới.
- **Ngân sách:** luôn là ngân sách ngày ở ad set, không dùng lifetime. Cấu trúc 1-N-N, mỗi ad set đúng 1 ad.
  Ngân sách tổng = `initial_budget` + `adjusted_budget` (âm hoặc dương) + `additional_budget`; không đặt số tổng vào ngân sách ngày.

## Việc đang tiến hành (cập nhật 2026-12-21)

- [ ] Áp `docs/patches/01-guard-chi-camp-category.patch` để guard tự chặn camp ngoài `Category`. Trước khi áp, giới hạn
  giai đoạn 1 chỉ dựa vào Claude tự tuân thủ.
- [ ] Code vẫn dùng tiền tố `[AI]` (guard, `panic`, template, `/tao-camp`), chưa theo đuôi `|AI`. `policy.json` là bản nháp, code chưa đọc.
- [ ] Chốt cấp ad set: tên, ad set nguồn để nhân bản, `end_time`.
- [ ] Chốt pillar cho các track ngoài `Category` và `SUP`.
- [ ] CLI còn thiếu: liệt kê camp, thêm ad set vào camp có sẵn, tạo camp theo tên mới, `audit`.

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

## Git, versioning & commit

### Branch

- Mỗi major version có một branch phát triển `branch_{X}x`. Không commit thẳng lên `main`. Branch hiện tại: `branch_1x`.
- `main` = production; chỉ nhận code đã ổn định từ `branch_{X}x`.

### Push

- Push lên `branch_{X}x` tương ứng. Không push thẳng `main`, không force push.
- Trước khi push: `npm test` phải đạt, và không có token, `.env`, `plans/`, `logs/` trong commit.

### Versioning `X.Y.Z` (bắt đầu từ `1.0.0`)

| Phần | Tăng khi | Ví dụ | Reset |
|---|---|---|---|
| `X` (major) | Thay đổi **lớn về kiến trúc**: đổi quy trình plan/apply, đổi cơ chế guard, đổi cấu trúc file plan | `1.4.2 → 2.0.0` | `Y = 0`, `Z = 0`, mở branch mới `branch_{X}x` |
| `Y` (minor) | Thay đổi **vừa về tính năng**: thêm lệnh CLI, thêm template, thêm nền tảng hoặc nhóm quy tắc | `1.4.2 → 1.5.0` | `Z = 0` |
| `Z` (hotfix) | **Bản vá (hotfix)**: sửa lỗi nhỏ, không đổi tính năng | `1.4.2 → 1.4.3` | – |

- Bản phát hành chỉ tăng `Z` (`Z + 1`) gọi là **bản vá (hotfix)**.
- Nguồn version duy nhất: `version` trong `package.json`.
- Khi phát hành lên `main`: cập nhật `package.json` và gắn git tag `vX.Y.Z`.

### Commit message

- **Đúng một câu tiếng Anh hoàn chỉnh**, **bắt đầu bằng động từ ở thì quá khứ** (Added, Updated, Fixed, Refactored, Removed, Renamed, Moved…).
- **Không dùng bất kỳ dấu câu nào**: không dấu phẩy, chấm, chấm phẩy, hai chấm, gạch nối, ngoặc, không có dấu chấm cuối câu. Không dùng tiền tố kiểu `feat:` / `fix:`.
- Nối các ý bằng từ nối như `and`, `with`, `for`, `to`, `in`, `from`.
- Không viết tên file có dấu chấm (vd. `policy.json`) — mô tả bằng chữ (vd. `policy config`).
- Một commit = một thay đổi có ý nghĩa; nếu câu cần quá nhiều `and` thì tách commit.
- **Không thêm bất kỳ dòng trailer nào** (kể cả `Co-Authored-By` ghi credit Claude) — message chỉ gồm đúng một câu.

Ví dụ đúng:

```
Added guard scope that limits agent changes to Category campaigns
Updated naming rules with English month codes for campaign names
```

Ví dụ sai:

```
feat: add guard scope              # tiền tố + không phải thì quá khứ
Added guard scope, naming rules    # dấu phẩy
Fixed bug.                         # dấu chấm + không đủ ý
```
