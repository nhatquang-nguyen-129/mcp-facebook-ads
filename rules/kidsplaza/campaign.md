# Quy tắc cấp Campaign

> Cấu trúc, ngân sách và phạm vi của agent đã chốt; phần Khuyến nghị còn chờ. Dòng nào kiểm tra được bằng máy thì đồng bộ sang `policy.json` → `campaign`.
> Đặt tên: xem [naming-convention.md](naming-convention.md) mục 1 (đã chốt).

## Bắt buộc

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| C1 | Tạo mới luôn `PAUSED` | ✅ guard |
| C2 | Objective của campaign khớp thành phần `objective` trong tên (naming bảng 1.2: Reach→Awareness, Engage→Engagement…) | ⏳ policy.json |
| C3 | `special_ad_categories`: `[]` (chỉnh nếu ngành của bạn thuộc nhóm đặc biệt) | ⏳ policy.json |
| C4 | `buying_type`: `AUCTION` | ⏳ policy.json |
| C5 | **Ngân sách đặt ở ad set (ABO), luôn là ngân sách ngày.** Không đặt ngân sách ở campaign, không dùng ngân sách trọn đời (`lifetime_budget`). | ⏳ guard (bản vá 01) |
| C6 | Agent không đặt spend cap của campaign. | ✅ guard (chặn `spend_cap`) |
| C7 | **Phạm vi tạo của agent: chỉ camp chạy từ bài viết có sẵn.** Agent chỉ tạo (và nhân bản) campaign objective **`Reach`** và **`Engage`**, với ad dùng **bài viết có sẵn của Page** (`object_story_id`, ad.md A2). Với `Engage`, chỉ 8 mã `optimization` chạy được bằng bài có sẵn: `PPE` `ThruPlay` `2sView` `Mess` `Event` `Remind` `ProfileLike` `ProfileVisit`; các mã `LDP` `CPC` `CPA` `Purchase` `Call` tạo thủ công. Camp "Create ad" (dựng creative mới, catalog / Product Sales…) luôn thủ công. Mục đích: agent làm tốt việc đơn giản, lặp lại; không tự tạo camp có rất nhiều tuỳ chỉnh khiến người ra lệnh rối hơn tự thao tác. | ⏳ policy.json + guard (chưa có trong code) |
| C8 | **Objective `Lead`, `Traffic`, `Sales`, `App`: chỉ tạo thủ công.** Khi được yêu cầu tạo hoặc nhân bản camp các objective này, agent **dừng, không lập plan**, báo người dùng tự thao tác trên Ads Manager, và chỉ hỗ trợ: đề xuất **tên đúng quy ước** (naming 1.3), đối chiếu dòng ngân sách, checklist setup. Lý do: camp Lead cần tạo form; Traffic / Sales / App cần link, pixel, sự kiện, catalog, app… nhiều tuỳ chọn nhỏ. | ⏳ policy.json + guard (chưa có trong code) |
| C9 | **Với mọi camp đang có, kể cả camp tạo tay và camp thuộc C8**, agent vẫn được: đọc báo cáo, bật / tắt, đổi ngân sách, qua quy trình plan → duyệt → apply và đủ giới hạn của guard (trần ngân sách, bước 20%). | ✅ guard (thao tác hiện có) |
| C10 | **Camp tạo thủ công không gắn `|AI`** (naming N14). Agent chỉ đề xuất tên 10 thành phần. Sau khi người dùng tạo xong, agent có thể **kiểm tra lại** (chỉ đọc): tên, dòng ngân sách, goal thật của ad set. Lệnh `audit` chưa có, xem naming mục 7. | ⏳ code |
| C11 | **Giai đoạn 1 (đang áp dụng): agent chỉ thay đổi campaign ngành hàng (`track = Category`)**, gồm bật / tắt và đổi tên campaign, đổi **ngân sách ngày của ad set** trong các campaign đó. Chưa tạo mới, chưa có thao tác nào khác trên ad set / ad. Camp `track` khác hoặc tên sai quy ước: agent từ chối, người dùng tự làm. Đọc báo cáo vẫn được với mọi camp. Trong giai đoạn này C11 **thu hẹp** C7 và C9; mở thêm khi người dùng chốt. | ⏳ guard: bản vá `docs/patches/01-guard-chi-camp-category.patch`, chờ người dùng áp dụng |

## Cấu trúc và ngân sách ✅

**Cấu trúc 1 - N - N:** 1 campaign có nhiều ad set, **mỗi ad set có đúng 1 ad**. Ví dụ `1-3-3` là 1 campaign, 3 ad set, 3 ad;
`1-5-5` là 1 campaign, 5 ad set, 5 ad.

**Hai loại ngân sách, không được lẫn:**

| | Ngân sách ngày | Ngân sách tổng |
|---|---|---|
| Nằm ở | Từng ad set trên Meta (`daily_budget`) | Một dòng trong file ngân sách, ứng với một campaign |
| Đơn vị | ₫ / ngày / ad set | ₫ cho cả kỳ chạy của dòng đó (tháng) |
| Dùng để | Điều khiển tốc độ chi | Giới hạn và đối chiếu tổng chi |

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| C12 | Khi nói tới tiền, agent luôn ghi rõ là **ngân sách ngày của ad set** hay **ngân sách tổng của campaign**. Người dùng nói "ngân sách" mà chưa rõ loại nào thì hỏi lại. | Claude |
| C13 | Không bao giờ lấy số tổng trong file ngân sách đặt thẳng vào `daily_budget`. | Claude + người duyệt |
| C14 | Khi đổi ngân sách ngày, agent đối chiếu với tổng: **đã chi + (tổng ngân sách ngày các ad set đang bật × số ngày còn lại)** so với ngân sách tổng. Số ngày còn lại tính đến `end_date` của dòng ngân sách, gồm cả hôm nay. Vượt thì cảnh báo trước khi trình plan. | Claude (CLI chưa tính) |
| C15 | **Ngân sách tổng = `initial_budget` + `adjusted_budget` + `additional_budget`** (ô trống = 0). Cả ba là số trong file ngân sách, không phải ngân sách ngày. | Claude (CLI chưa đọc sheet) |
| C16 | Ngân sách tổng = 0 (ví dụ `initial` 5.000.000 ₫, `adjusted` -5.000.000 ₫) nghĩa là tiền đã chuyển đi hết: agent không bật camp hay tăng ngân sách ngày, báo người dùng. | Claude |
| C17 | **Camp `track = Category` chỉ chạy duy nhất cho một tháng.** Mỗi dòng ngân sách của mỗi tháng có một campaign riêng; sang tháng mới thì tạo campaign mới, không dùng lại, không chạy vắt tháng. Camp của tháng nào thì ghi ở `year` / `month` trong tên (naming 1.8). | Claude (CLI chưa có lệnh) |
| C18 | Camp `Category` phải **dừng khi hết tháng**. Ngân sách ngày không tự dừng, nên cuối tháng agent nhắc các camp còn bật. `end_time` là thiết lập ad set, chốt sau ở [adset.md](adset.md) S10. | Claude |

| Cột trong sheet | Ý nghĩa | Dấu |
|---|---|---|
| `initial_budget` | Ngân sách ban đầu | ≥ 0 |
| `adjusted_budget` | Khoản **điều chỉnh**, điều chuyển từ hoặc sang hạng mục khác. **Không** phải số thay thế `initial_budget` | dương hoặc âm |
| `additional_budget` | Tiền **bổ sung**, nằm ngoài ngân sách ban đầu. Báo cáo ghi riêng khoản này | ≥ 0 |

Ví dụ: camp `1-3-3`, mỗi ad set 200.000 ₫/ngày → cả campaign 600.000 ₫/ngày. Còn 10 ngày, đã chi 9.000.000 ₫ → dự kiến
15.000.000 ₫, đem so với ngân sách tổng của dòng đó.

Lưu ý: trần `META_MAX_DAILY_BUDGET` và bước 20% của guard tính cho **từng ad set**, không phải cả campaign.

## Khuyến nghị (Claude cân nhắc, người duyệt kiểm tra)

- _(điền: số ad set tối đa / campaign, khi nào tách campaign mới…)_

## Lịch sử thay đổi

| Ngày | Người sửa | Thay đổi | Lý do |
|---|---|---|---|
| 2026-12-15 | Claude (khung) | Tạo khung | |
| 2026-12-15 | Người dùng chốt, Claude soạn | Thêm C7: agent không tạo camp Lead, yêu cầu thao tác thủ công | Camp Lead cần tạo form, nhiều tuỳ chọn nhỏ |
| 2026-12-15 | Người dùng chốt, Claude soạn | Viết lại C7: agent chỉ tạo camp `Reach` / `Engage` từ bài viết có sẵn; thêm C8 (`Lead`, `Traffic`, `Sales`, `App` chỉ tạo thủ công), C9 (vẫn được đọc báo cáo, bật/tắt, đổi ngân sách mọi camp) | Hạn chế agent tự tạo camp nhiều tuỳ chỉnh, người ra lệnh dễ rối hơn tự làm |
| 2026-12-15 | Người dùng chốt, Claude soạn | C7: `Engage` chỉ 8 mã dùng bài có sẵn, camp "Create ad" luôn thủ công; thêm C10: camp tạo tay không `|AI`, kiểm tra sau khi tạo | Rule không đủ cho camp nhiều tuỳ chọn (đặc biệt Product Sales) |
| 2026-12-21 | Người dùng chốt, Claude soạn | Thêm C11: giai đoạn 1 agent chỉ xử lý campaign `track = Category` | Làm từ từ, mở dần phạm vi |
| 2026-12-21 | Người dùng chốt, Claude soạn | C5: ABO, luôn ngân sách ngày; cấu trúc 1-N-N, mỗi ad set 1 ad; C12–C14 phân biệt ngân sách ngày của ad set và ngân sách tổng; C11 thêm ngân sách ngày của ad set | Phong cách set ads của người dùng |
| 2026-12-21 | Người dùng chốt, Claude soạn | C15–C16: ngân sách tổng = initial + adjusted (âm/dương) + additional | Làm rõ 3 cột ngân sách trong sheet |
| 2026-12-21 | Người dùng chốt, Claude soạn | C17: camp `Category` chỉ chạy cho một tháng; C18: dừng khi hết tháng (cách dừng chờ chốt). Rà soát: C6 (guard đã chặn), C14 tính đến `end_date` | Tiền không lẫn giữa các tháng |
| 2026-12-21 | Người dùng chốt, Claude soạn | C17 xác định tháng theo tên camp; C18 chuyển `end_time` sang adset.md S10 | Tháng trong tên là tháng chạy |
