# Phân loại sản phẩm 3 cấp — KidsPlaza

Nguồn duy nhất: tab `category_level_2` của file ngân sách (người dùng quản lý, sửa trực tiếp trên sheet). Repo chỉ giữ phần giải thích;
**bảng mã đầy đủ agent tra bằng tool `read_taxonomy`** (theo tên sản phẩm, mã hay pillar), không chép bảng vào đây.

| Cấp | Cột trong sheet | Mã | Dùng ở |
|---|---|---|---|
| 1 | `category_level_1` | `category_level_1` (`Prenatal`, `Nutrition`…) | Tên campaign, thành phần 4 ([naming-convention.md](naming-convention.md) A.3) |
| 2 | `category_level_2_name` | **Không có mã chữ** (chỉ số `category_level_2_code`). Tên tiếng Việt; cột `pillar` cho giá trị `pillar` của tên campaign (vd. "Ăn dặm" → `AnDam`) | Tên campaign, thành phần 9 |
| 3 | `ad_code` | **Mã chi tiết**: 3 chữ cái IN HOA, mỗi nhóm một mã, không trùng | Phân loại, báo cáo chi tiết |
| 3 | `ad_code_actual` | **Mã thực tế**: gộp các nhóm thường chạy chung, vd. tã quần `PDP` + tã dán `TDP` → `DPR` | **Tên ad set**: `content` khi `angle = Catalog` (naming AS8) |

**Phân loại chính thức theo cấp 1.** Mỗi mã cấp 3 thuộc đúng một nhóm cấp 2 và một ngành cấp 1.

**Agent dùng mã thực tế** khi đặt `content` của ad set. Chỉ dùng mã chi tiết khi người dùng nói rõ muốn tách riêng
(vd. ad set chỉ chạy tã dán → `TDP`). Mã thực tế trùng mã chi tiết ở các nhóm không cần gộp.

Các nhóm đang gộp ở mã thực tế (người dùng xác nhận 2026-12-22):

| Mã thực tế | Gộp các nhóm | Căn cứ |
|---|---|---|
| `MML` | Sữa bột cho mẹ (`MPM`), sữa nước cho mẹ (`MRD`) | Ghi chú của người dùng chỉ có `MML` |
| `DPR` | Tã quần, tã dán | Người dùng: thường chạy chung bỉm tã |
| `NWB` | Quần áo sơ sinh basic và thời trang bé trai / bé gái (41 nhóm, trừ set quà `NGS`) | Ghi chú: Newborn |
| `FWR` | Giày, dép tập đi (`Infant`); giày, dép thời trang (`Fashion`) | Ghi chú: Footwear. Người dùng cho dùng ở cả camp `Infant` và `Fashion` (naming AS8) |
| `FED` | Đồ dùng bé ăn (trừ bình, ly uống nước `TCP`) | Ghi chú: Feeding |
| `APR` | Quần áo thời trang bé trai, bé gái (29 nhóm) | Ghi chú: Apparel |
| `HAT` | Nón, mũ bé trai, bé gái | Ghi chú: Hat |
| `ACS` | Kính, khăn / tất / găng tay, băng đô / nơ / kẹp | Ghi chú: Accessories |

Quy ước mã chi tiết cho quần áo, giày dép (nhiều biến thể theo mùa, giới tính):

| Vị trí | Ý nghĩa |
|---|---|
| Chữ 1 | Nhóm: `N` sơ sinh basic · `B` sơ sinh thời trang bé trai · `G` sơ sinh thời trang bé gái · `M` thời trang bé trai · `F` thời trang bé gái |
| Chữ 2 | Loại: `T` áo · `P` quần · `S` bộ · `B` body · `D` váy, đầm · `O` quần yếm · `J` áo khoác · `Z` giày · `L` dép, sandal · `H` mũ (`MHT`, `FHT`) |
| Chữ 3 | Biến thể: `S` dài Xuân - Hè · `W` dài Thu - Đông · `H` cộc · `N` 3 lỗ. Mã không có biến thể dùng chữ riêng (`NGS`, `BOV`, `BJK`…) |

Ngành 8 (Dịch vụ, chính sách) và 9 (Vật tư, dụng cụ, tài sản) không chạy quảng cáo nên không đặt mã.

## Cột của tab `category_level_2`

| Cột | Ý nghĩa |
|---|---|
| `category_level_1_code`, `category_level_1`, `category_level_1_name` | Ngành cấp 1: số thứ tự, mã dùng trong tên campaign (trống với ngành 7 Đồ chơi), tên tiếng Việt |
| `category_level_2_code`, `category_level_2_name` | Nhóm cấp 2: số 3 chữ số, tên tiếng Việt |
| `pillar` | Giá trị `pillar` của tên campaign cho nhóm cấp 2 này (trống với ngành 7) |
| `category_level_3_code`, `category_level_3_name_en`, `category_level_3_name` | Nhóm sản phẩm cấp 3: mã nhóm 5 chữ số, tên tiếng Anh, tên tiếng Việt |
| `ad_code` | Mã chi tiết (3 chữ IN HOA) |
| `ad_code_actual` | **Mã thực tế**, dùng cho `content` của ad set (naming AS8) |
| `stage`, `stage_repeat` | Giai đoạn của bé, dùng tham khảo |

> **Cảnh báo khi set ads (TX1):** ngành Đồ chơi **mặc định không chạy ads**, nên không cần `category_level_1`. Agent không tự đề xuất hay lập plan cho ngành này. Khi plan hoặc thông báo set ads có ad set dùng mã `content` thuộc ngành 7 (khi tra `read_taxonomy`, cột `category_level_1` trống), agent phải cảnh báo rõ trong bảng plan: "Ngành Đồ chơi mặc định không chạy ads, xác nhận đúng ý?" và chờ người dùng xác nhận riêng trước khi lập plan tiếp. Cảnh báo không áp dụng cho nhóm 418 Đồ chơi sơ sinh (thuộc ngành 4 Infant).

## Cần người dùng xem lại

- **Ngành 7 Đồ chơi** chưa có giá trị `category_level_1` (A.3 chỉ có 8 giá trị). Người dùng cho biết ngành này gần như không chạy ads nên chưa cần chốt; khi có camp Đồ chơi thì mới thêm (vd. `Toy`) hoặc xếp vào `Other`. Đã có cảnh báo TX1.

## Lịch sử thay đổi

| Ngày | Người sửa | Thay đổi | Lý do |
|---|---|---|---|
| 2026-12-22 | Người dùng chốt cấu trúc, Claude đặt mã | Tạo bảng 3 cấp từ tab Taxonomy: điền mã cấp 1 cho ngành 1–6 và 184 mã cấp 3 còn trống (12 mã đã có giữ nguyên) | Thay bảng mã rời rạc trong ghi chú |
| 2026-12-22 | Người dùng yêu cầu, Claude đặt mã | Thêm cột mã thực tế (sheet cột K "Ad Code (thực tế)"): gộp 11 nhóm theo ghi chú của người dùng và cột `CFD` của sheet; agent dùng mã thực tế cho `content` của ad set | Một số nhóm luôn chạy chung, vd. tã quần + tã dán = `DPR` |
| 2026-12-22 | Người dùng chốt, Claude soạn | Bỏ `CFD`: cấp 2 không có mã nên mã này không tồn tại; xoá ở cột cấp 2 của sheet. Mã thực tế của Váng sữa và Ăn dặm dùng mã cấp 3 riêng (`FER`, `CER`, `SNK`, `BEV`, `IML`, `PUR`, `TSN`, `SEA`) vì nhóm này có chạy riêng | Người dùng xác nhận |
| 2026-12-22 | Người dùng duyệt, Claude sửa | Đổi chéo 21313 → `IML` Instant Meal (cháo, cơm, mì ăn liền) và 21314 → `BEV` Beverage (nước ép, trà) ở cả sheet và repo. Sheet đã bỏ 2 cột mã cấp 2, cột mã thực tế giờ là cột I | Hai cặp tên và mã bị đảo |
| 2026-12-22 | Người dùng yêu cầu, Claude soạn | Thêm cảnh báo TX1: set ads dùng mã ngành 7 Đồ chơi phải cảnh báo và chờ xác nhận | Ngành Đồ chơi gần như không bao giờ chạy ads |
| 2026-12-22 | Người dùng chốt | TX1: ngành Đồ chơi mặc định không chạy ads, không cần `category_level_1`; agent không tự đề xuất, người dùng yêu cầu rõ thì vẫn cảnh báo và chờ xác nhận | Bỏ việc chốt `category_level_1` cho Đồ chơi |
| 2026-12-22 | Người dùng duyệt, Claude sửa | Đổi mã chi tiết ở sheet và repo: sữa bột cho mẹ `MML` → `MPM` (để `MML` chỉ là mã gộp), `MNF` → `PGR`, `SKC` → `DER` (mã chi tiết trùng mã thực tế, bỏ khỏi bảng gộp). `FWR` gộp 2 ngành cấp 1 là ngoại lệ chính thức | Bớt nhầm lẫn giữa mã chi tiết và mã thực tế |
| 2026-12-22 | Người dùng xác nhận | Chốt 8 mã gộp thực tế: `MML`, `DPR`, `NWB` (tách `NGS`), `FWR`, `FED` (tách `TCP`), `APR`, `HAT`, `ACS` | Đúng thực tế chạy |
| 2026-12-27 | Người dùng chốt, Claude soạn | Bảng mã đầy đủ chuyển hẳn lên tab `category_level_2` của file ngân sách (đã làm sạch, thêm cột `pillar`, bỏ ngành 8, 9); repo chỉ giữ phần giải thích, agent tra bằng `read_taxonomy` | Một nguồn duy nhất, không phải chép tay hai nơi |
