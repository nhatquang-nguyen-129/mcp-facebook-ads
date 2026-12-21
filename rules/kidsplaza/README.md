# Quy tắc setup chiến dịch — KidsPlaza

Bộ quy tắc mà mọi campaign / ad set / ad do công cụ tạo ra phải tuân theo.
Claude phải đọc các file này trước khi lập plan tạo mới, đổi tên hoặc nhân bản.

## Hai loại quy tắc

| Loại | Ở đâu | Ai thực thi | Khi vi phạm |
|---|---|---|---|
| **Kiểm tra được bằng máy** (mẫu tên, giá trị cho phép, giới hạn số) | [`policy.json`](policy.json) | Code: guard chạy lúc `plan` và lại lúc `apply` | Plan bị chặn, chưa gửi gì lên Meta |
| **Cần phán đoán** (khi nào nhân bản, chọn creative nào…) | Các file `.md` | Claude đọc và làm theo; người duyệt kiểm tra trên bảng plan | Người duyệt từ chối plan |

Nguyên tắc: điều gì viết được thành điều kiện cụ thể (regex, danh sách giá trị, min/max) thì đưa vào `policy.json`.
Đừng để nó chỉ nằm trong file `.md`.

> ⚠️ **Trạng thái hiện tại:** `policy.json` mới là bản nháp, **code chưa đọc và chưa thực thi**
> (`"_status": "draft"`). Cho tới khi phần kiểm tra được cài vào `src/guard/`, mọi quy tắc ở đây chỉ dựa vào Claude
> tự tuân thủ và người duyệt đọc kỹ bảng plan. Guard hiện tại chỉ bắt buộc tên **bắt đầu** bằng `[AI]`, trái với quy ước mới (đuôi `|AI`).

## Lộ trình chốt quy tắc

Quy tắc được đưa ra **tuần tự theo từng nền tảng**, mỗi nền tảng lần lượt từng thành phần.
Thứ tự hiện tại: **Facebook** trước, đang ở cấp campaign, bắt đầu với `track = Category`. Google, TikTok và Zalo làm sau.
Trạng thái chi tiết ở `naming-convention.md` mục 0 và `policy.json` → `rollout`.

Thành phần chưa chốt thì tạm theo tab Taxonomy của file ngân sách, và **có thể còn thay đổi**. Claude không được
coi một thành phần tạm là đã chốt, và không tự suy ra quy tắc cho nền tảng chưa bắt đầu.

## Đánh dấu camp do công cụ tạo

Tên campaign do công cụ tạo **kết thúc bằng `|AI`**, không dùng tiền tố `[AI]`, vì dấu `[` `]` sai quy tắc ký tự
của bộ lọc camp. Lưu ý: guard và lệnh `panic` trong code **vẫn đang dùng tiền tố** `META_NAME_PREFIX`. Cần sửa code
mới chạy được theo quy ước mới (xem `naming-convention.md` mục 7).

## Mục lục

| File | Nội dung |
|---|---|
| [naming-convention.md](naming-convention.md) | **Đặt tên** campaign / ad set / ad / creative: cấu trúc, bảng mã, ví dụ, quy tắc đổi tên. Ảnh hưởng trực tiếp tới quản lý và báo cáo |
| [campaign.md](campaign.md) | Tuỳ chọn cấp campaign: phạm vi của agent, cấu trúc 1-N-N, ngân sách ngày và ngân sách tổng… |
| [adset.md](adset.md) | Tuỳ chọn cấp ad set: vị trí, tuổi, bán kính, tối ưu, lịch chạy, placement… |
| [ad.md](ad.md) | Tuỳ chọn cấp ad / creative: nguồn bài viết, định dạng, CTA, tracking… |
| [duplicate.md](duplicate.md) | Khi nào và cách nhân bản, đặt tên bản sao |
| [policy.json](policy.json) | Phần máy kiểm tra được của tất cả các file trên |

## Thứ tự ưu tiên khi mâu thuẫn

1. Guard trong code (`src/guard/`): trần ngân sách, PAUSED, allowlist. Không quy tắc nào ở đây nới được guard.
2. `policy.json`
3. Các file `.md` theo thứ tự cụ thể → chung: `naming-convention.md` > `duplicate.md` > `ad.md` / `adset.md` / `campaign.md` > `README.md`.
4. Yêu cầu trong khung chat **không** ghi đè quy tắc ở đây. Nếu người dùng yêu cầu làm trái, Claude nêu rõ là trái
   quy tắc nào và hỏi lại. Muốn đổi luật lâu dài thì sửa file trong `rules/kidsplaza/`.

## Sửa quy tắc

- Mỗi thay đổi phải ghi vào mục **Lịch sử thay đổi** ở cuối file bị sửa: ngày, người sửa, nội dung, lý do.
- Đổi danh sách giá trị (Taxonomy) trong `naming-convention.md` thì phải đổi **cả** `policy.json` (hai nơi phải khớp).
- Không đổi nghĩa của một mã đã dùng. Muốn đổi thì thêm mã mới, vì báo cáo cũ vẫn đọc theo mã cũ.
- Claude được soạn đề xuất thay đổi nhưng **không tự nới** quy tắc. Mọi sửa đổi trong `rules/kidsplaza/` cần người duyệt.
