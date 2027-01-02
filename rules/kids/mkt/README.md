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
> tự tuân thủ và người duyệt đọc kỹ bảng plan. Riêng tên ad `[AI] Ad` thì guard đã kiểm tra.

## Lộ trình chốt quy tắc

Quy tắc được đưa ra **tuần tự theo từng nền tảng**, mỗi nền tảng lần lượt từng thành phần.
Thứ tự hiện tại: **Facebook** trước, đang ở cấp ad set, bắt đầu với `track = Category`. Việc còn dở: mục "Việc đang tiến hành" trong `CLAUDE.md` ở thư mục gốc. Google, TikTok và Zalo làm sau.
Trạng thái chi tiết ở `naming-convention.md` mục 0 và `policy.json` → `rollout`.

Thành phần chưa chốt thì tạm theo tab Taxonomy của file ngân sách, và **có thể còn thay đổi**. Claude không được
coi một thành phần tạm là đã chốt, và không tự suy ra quy tắc cho nền tảng chưa bắt đầu.

## Nguyên tắc mặc định (mọi tầng: campaign, ad set, ad)

1. **Người dùng không nói gì về một mục thì dùng mặc định của mục đó**, không hỏi lại.
2. Người dùng nói khác thì làm theo cho đúng lần đó, trừ khi trái quy tắc bắt buộc. Không tự đổi mặc định.
3. Bảng plan liệt kê các mặc định đã dùng và đánh dấu mục nào khác mặc định, để người duyệt soát.
4. Mục **không có mặc định** thì phải hỏi, gộp tất cả vào **một lần hỏi**, không tự đoán.

Mặc định hiện có cho camp `Category` (chi tiết ở file ghi trong cột Quy tắc):

| Tầng | Mục | Mặc định | Quy tắc |
|---|---|---|---|
| Campaign | `Engage` hay `Reach` | Video / reel → `Reach`; ảnh, album, chữ → `Engage` | campaign C23 |
| Campaign | `group` trong tên | Lặp lại `pillar` | naming TG11 |
| Campaign | Buying type · Special ad categories | Auction · không khai báo | campaign C3, C4 |
| Campaign | Campaign spending limit (camp mới, dòng có 1 camp) | Bằng ngân sách tổng | campaign C19 |
| Campaign | Chia sẻ ngân sách giữa các ad set | Tắt | campaign C20 |
| Ad set | Vị trí | **Toàn quốc = các tỉnh thành có cửa hàng (hiện 12)**, không phải Vietnam (country). Campaign `NOR` / `SOU` thì lấy cả miền đó | adset S11 |
| Ad set | Tuổi, giới tính | 22–44, tất cả; `MeBau`: 18–35, nữ | adset S12 |
| Ad set | Ngôn ngữ · sở thích, tệp | Tất cả · không chọn (`Broad`) | adset S12, S13 |
| Ad set | Advantage+ audience · vị trí hiển thị | Tắt · Advantage+ placements | adset S7, S9 |
| Ad set | Giá thầu | Highest volume | adset S14 |
| Ad set | Tần suất (`Reach` · `CPR`) | Cap 5 lần mỗi 7 ngày | adset S15 |
| Ad set | Ngân sách ngày | Chuẩn 100.000 ₫; mọi bài bám bài lý tưởng chạy 100.000 ₫/ngày từ ngày 1, set sau thì đặt cao vừa đủ rồi chỉ giữ hoặc hạ dần (mỗi lần tối đa 100.000 ₫, cách nhau ít nhất 24 giờ), không tăng; ưu đãi ngắn (có ngày dừng, tối đa 7 ngày) nhắm khoảng 1.200.000 ₫, dài hơn tính như bài thường | adset S18, S19 |
| Ad set | Bắt đầu | Ngay; từ 20:00 thì 00:00 ngày hôm sau | adset S10 |
| Ad set | Kết thúc | `AWO`: không đặt | adset S17 |
| Ad set, ad | Số ad mỗi ad set | 1 | ad A3 |
| Mọi tầng | Trạng thái khi tạo | Theo `create_status` của tài khoản: `general` (prod) là `ACTIVE`, mặc định `PAUSED` | campaign C1 |

**Không có mặc định, phải hỏi nếu thiếu:** ngành hàng; bài viết (và định dạng bài nếu không xác định được);
`angle`, `content`, `type` trong tên ad set (chưa có quy tắc).

## Đánh dấu phần do công cụ tạo

Chỉ **tên ad** do công cụ tạo mới gắn tag: tên cố định `[AI] Ad` (naming mục 3). Tên campaign và ad set **không** gắn tag AI, vì agent
chủ yếu thêm ad set / ad vào camp người tạo sẵn. Guard chỉ kiểm tra tên ad: tạo ad phải đúng `[AI] Ad`, ad do AI tạo
giữ nguyên tên đó, ad tạo tay không được gắn tiền tố. Tên campaign / ad set không kiểm tra (xem `naming-convention.md` mục 7).

## Mục lục

| File | Nội dung |
|---|---|
| [naming-convention.md](naming-convention.md) | **Đặt tên** campaign / ad set / ad / creative: cấu trúc, bảng mã, ví dụ, quy tắc đổi tên. Ảnh hưởng trực tiếp tới quản lý và báo cáo |
| [campaign.md](campaign.md) | Tuỳ chọn cấp campaign: phạm vi của agent, cấu trúc 1-N-N, ngân sách ngày và ngân sách tổng… |
| [adset.md](adset.md) | Tuỳ chọn cấp ad set: vị trí, tuổi, tối ưu, lịch chạy, placement, ngân sách; **quy trình thêm bài mới** |
| [ad.md](ad.md) | Tuỳ chọn cấp ad / creative: nguồn bài viết, định dạng, CTA, tracking… |
| [taxonomy-san-pham.md](taxonomy-san-pham.md) | Phân loại sản phẩm 3 cấp và mã nhóm sản phẩm cấp 3 (dùng cho `content` của ad set) |
| [accounts/<ACCOUNT>/](accounts/) | `account.json` (môi trường, tên hiển thị, `allow_activate`: agent có được bật đối tượng không, `allow_create`: có được tạo mới không, `tracks`: track agent được làm), `pages.json`, `ad-defaults.json` riêng từng tài khoản: `general` = tài khoản chung của KidsPlaza. File `.md` và `policy.json` dùng chung cho mọi tài khoản trong thư mục này |
| [pages.json](accounts/general/pages.json) | **Page** dùng để chạy quảng cáo: Page ID, Instagram, track được dùng mỗi Page. Code đọc trực tiếp |
| [ad-defaults.json](accounts/general/ad-defaults.json) | Giá trị cố định gửi kèm creative (`url_tags`). Code đọc trực tiếp |
| [../ad-defaults.json](../ad-defaults.json) | Chung cả công ty KidsPlaza, mọi phòng ban và tài khoản: Ad transparency (Advertiser, Payer) của ad set theo BM (ad.md A15). File tài khoản ghi đè cùng khoá |
| [agent.json](agent.json) | Phần riêng của KidsPlaza gửi Claude: `instructions` (nối sau hướng dẫn chung khi kết nối), `tools` (mô tả thêm cho từng tool: Page tỉnh, Livestream, ví dụ tên…), `rule_refs` (khoá → mã rule, ví dụ `live` → `campaign.md C27`, để thông báo của plan dẫn tới đúng mục). Code đọc trực tiếp; đổi mã rule hay đánh số lại thì sửa ở đây |
| [post-ads.json](post-ads.json), [budget-sheet.json](budget-sheet.json), [templates/](templates/) | Cấu hình máy đọc cho tạo bài, sheet ngân sách và mẫu tạo camp. Code đọc trực tiếp |
| [policy.json](policy.json) | Phần máy kiểm tra được của tất cả các file trên |

## Thứ tự ưu tiên khi mâu thuẫn

1. Guard trong code (`src/guard/`): trần ngân sách, trạng thái khi tạo (C1), allowlist. Không quy tắc nào ở đây nới được guard.
2. `policy.json`
3. Các file `.md` theo thứ tự cụ thể → chung: `naming-convention.md` > `ad.md` / `adset.md` / `campaign.md` > `README.md`.
4. Yêu cầu trong khung chat **không** ghi đè quy tắc bắt buộc ở đây (riêng các **mặc định** thì người dùng được chọn khác). Nếu người dùng yêu cầu làm trái, Claude nêu rõ là trái
   quy tắc nào và hỏi lại. Muốn đổi luật lâu dài thì sửa file trong `rules/kids/mkt/`.

## Sửa quy tắc

- Mỗi thay đổi phải ghi vào mục **Lịch sử thay đổi** ở cuối file bị sửa: ngày, người sửa, nội dung, lý do.
- Đổi danh sách giá trị (Taxonomy) trong `naming-convention.md` thì phải đổi **cả** `policy.json` (hai nơi phải khớp).
- Không đổi nghĩa của một mã đã dùng. Muốn đổi thì thêm mã mới, vì báo cáo cũ vẫn đọc theo mã cũ.
- Claude được soạn đề xuất thay đổi nhưng **không tự nới** quy tắc. Mọi sửa đổi trong `rules/kids/mkt/` cần người duyệt.

## Lịch sử thay đổi

| Ngày | Người sửa | Thay đổi | Lý do |
|---|---|---|---|
| 2026-12-21 | Người dùng chốt, Claude soạn | Thêm nguyên tắc mặc định cho mọi tầng và bảng mặc định | Người dùng không nói gì thì agent tự dùng mặc định, chỉ hỏi mục không có mặc định |
| 2026-12-21 | Người dùng chốt, Claude soạn | Bảng mặc định: ngân sách post set sau hạ dần theo mốc | Theo adset S18, S19 |
| 2026-12-21 | Claude soạn | Thêm `viec-dang-do.md` | Ghi lại phần đang dở để làm tiếp |
| 2026-12-22 | Claude soạn | Chuyển nội dung `viec-dang-do.md` vào `CLAUDE.md` mục "Việc đang tiến hành" rồi xoá file | Giữ một nơi duy nhất cho việc tồn đọng, mở ở máy nào cũng thấy |
