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
| C6 | **Campaign spending limit (`spend_cap` của campaign):** agent chỉ đặt cho camp `track = Category`, theo C19 (khi tạo mới, khi thêm bài vào camp chưa có limit) và C21 (ngân sách tổng đổi). Chỉ ở campaign; ad set, ad không có. Giới hạn chi tiêu của **tài khoản** luôn bị cấm. | guard (chỉ campaign, ≥ mức tối thiểu C22; tài khoản có `allow_create`) |
| C7 | **Phạm vi tạo của agent: chỉ camp chạy từ bài viết có sẵn.** Agent chỉ tạo (và nhân bản) campaign objective **`Reach`** và **`Engage`**, với ad dùng **bài viết có sẵn của Page** (`object_story_id`, ad.md A2). Với `Engage`, chỉ 8 mã `optimization` chạy được bằng bài có sẵn: `PPE` `ThruPlay` `2sView` `Mess` `Event` `Remind` `ProfileLike` `ProfileVisit`; các mã `LDP` `CPC` `CPA` `Purchase` `Call` tạo thủ công. Camp "Create ad" (dựng creative mới, catalog / Product Sales…) luôn thủ công, gồm cả camp `Reach` tối ưu **store location** (content carousel). Mục đích: agent làm tốt việc đơn giản, lặp lại; không tự tạo camp có rất nhiều tuỳ chỉnh khiến người ra lệnh rối hơn tự thao tác. | ⏳ policy.json + guard (chưa có trong code) |
| C8 | **Objective `Lead`, `Traffic`, `Sales`, `App`: chỉ tạo thủ công.** Khi được yêu cầu tạo hoặc nhân bản camp các objective này, agent **dừng, không lập plan**, báo người dùng tự thao tác trên Ads Manager, và chỉ hỗ trợ: đề xuất **tên đúng quy ước** (naming 1.3), đối chiếu dòng ngân sách, checklist setup. Lý do: camp Lead cần tạo form; Traffic / Sales / App cần link, pixel, sự kiện, catalog, app… nhiều tuỳ chọn nhỏ. | ⏳ policy.json + guard (chưa có trong code) |
| C9 | **Với mọi camp đang có, kể cả camp tạo tay và camp thuộc C8**, agent vẫn được: đọc báo cáo, bật / tắt, đổi ngân sách, qua quy trình plan → duyệt → apply và đủ giới hạn của guard (trần ngân sách, bước 20%). | ✅ guard (thao tác hiện có) |
| C10 | **Camp tạo thủ công:** agent chỉ đề xuất tên 10 thành phần (tên campaign không có tag AI, naming N14). Sau khi người dùng tạo xong, agent có thể **kiểm tra lại** (chỉ đọc): tên, dòng ngân sách, goal thật của ad set. Lệnh `audit` chưa có, xem naming mục 7. | ⏳ code |
| C11 | **Giai đoạn 1 (đang áp dụng): agent chỉ thay đổi campaign ngành hàng (`track = Category`)**, gồm bật / tắt và đổi tên campaign, đổi **ngân sách ngày của ad set** trong các campaign đó. Chưa tạo mới, chưa có thao tác nào khác trên ad set / ad. Camp `track` khác hoặc tên sai quy ước: agent từ chối, người dùng tự làm. Đọc báo cáo vẫn được với mọi camp. Trong giai đoạn này C11 **thu hẹp** C7 và C9; mở thêm khi người dùng chốt. | ⏳ guard: bản vá `docs/patches/01-guard-chi-camp-category.patch`, chờ người dùng áp dụng |

**Thuật ngữ:** người dùng gọi camp `Reach` và `Engage` là chiến dịch **branding** (không phải performance). Với branding, mục tiêu là các post chi đều nhau
([adset.md](adset.md) S18), không dồn tiền vào post có chi phí / kết quả thấp.

## Cấu trúc và ngân sách ✅

**Cấu trúc 1 - N - N:** 1 campaign có nhiều ad set, **mỗi ad set có đúng 1 ad**. Ví dụ `1-3-3` là 1 campaign, 3 ad set, 3 ad;
`1-5-5` là 1 campaign, 5 ad set, 5 ad.

**Hai loại ngân sách, không được lẫn:**

| | Ngân sách ngày | Ngân sách tổng |
|---|---|---|
| Nằm ở | Từng ad set trên Meta (`daily_budget`) | Một dòng trong file ngân sách, ứng với một campaign. Camp `Category` tạo mới: đặt thêm vào Campaign spending limit (C19) |
| Đơn vị | ₫ / ngày / ad set | ₫ cho cả kỳ chạy của dòng đó (tháng) |
| Dùng để | Điều khiển tốc độ chi | Giới hạn và đối chiếu tổng chi |

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| C12 | Khi nói tới tiền, agent luôn ghi rõ là **ngân sách ngày của ad set** hay **ngân sách tổng của campaign**. Người dùng nói "ngân sách" mà chưa rõ loại nào thì hỏi lại. | Claude |
| C13 | Không bao giờ lấy số tổng trong file ngân sách đặt thẳng vào `daily_budget`. | Claude + người duyệt |
| C14 | Khi đổi ngân sách ngày, agent đối chiếu với tổng: **đã chi + (tổng ngân sách ngày các ad set đang bật × số ngày còn lại)** so với ngân sách tổng. Số ngày còn lại tính đến **ngày cuối tháng** của camp (camp `Category` chạy trọn tháng, C17), gồm cả hôm nay; không dựa vào `start_date` / `end_date` của dòng ngân sách (C25). Vượt thì cảnh báo trước khi trình plan. Không tìm được dòng ngân sách thì bỏ qua phép so này và ghi rõ trong plan. | Claude (CLI chưa tính) |
| C15 | **Ngân sách tổng = `initial_budget` + `adjusted_budget` + `additional_budget`** (ô trống = 0). Cả ba là số trong file ngân sách, không phải ngân sách ngày. | Claude (CLI chưa đọc sheet) |
| C16 | Ngân sách tổng = 0 (ví dụ `initial` 5.000.000 ₫, `adjusted` -5.000.000 ₫) nghĩa là tiền đã chuyển đi hết: agent **không chặn** (sheet có thể quên điều chỉnh), chỉ báo người dùng; trang duyệt hiện *Not eligible due to a total budget of 0 ₫*. Đã chi vượt tổng cũng chỉ hiện *Not eligible due to spending … over the total budget*, không chặn. | Claude |
| C17 | **Camp `track = Category` chỉ chạy duy nhất cho một tháng.** Mặc định mỗi dòng ngân sách của mỗi tháng có một campaign riêng; được có **nhiều hơn 1** khi set nhầm phải set lại hoặc khi người dùng chủ ý (C19). Agent không tự tạo camp thứ hai nếu người dùng chưa nói rõ. Sang tháng mới thì tạo campaign mới, không dùng lại, không chạy vắt tháng. Camp của tháng nào thì ghi ở `year` / `month` trong tên (naming 1.8). | Claude (CLI chưa có lệnh) |
| C18 | Camp `Category` phải **dừng khi hết tháng**, gồm cả ad set `AWO` và ad set `PRM` không có `end_time` ([adset.md](adset.md) S17), vì camp không chạy vắt tháng (C17). Không gửi `end_time` để làm việc này; agent **cảnh báo về chi tiêu** (đã chi so với ngân sách tổng, C14) **và thời gian** (số ngày còn lại của tháng), nêu các ad set / camp còn bật, rồi tắt qua plan → duyệt → apply hoặc người dùng tự tắt. | Claude |
| C19 | **Campaign spending limit (`spend_cap`) của các camp `Category` cùng một dòng ngân sách cộng lại theo đúng ngân sách tổng** (C15). Camp cùng dòng = cùng các thành phần tên khớp với sheet và cùng tháng, gồm cả camp tạo tay và các camp trùng tên (chủ ý set 2 camp cùng tên). Cách tính phần đã dùng: **camp đang bật** tính theo `spend_cap`; **camp đã tắt** tính theo **số đã chi**, không theo `spend_cap`. Agent rà soát camp nào bật, camp nào tắt để đề xuất. **Camp mới** (hoặc camp đang chạy tạo gần nhất) nhận `spend_cap` = ngân sách tổng − phần đã dùng của các camp khác. **Camp đang bật chưa có `spend_cap`** (thường là camp tạo tay): bắt buộc đặt bằng phần còn lại nếu ≥ mức tối thiểu (C22), không thì để trống. **Không bao giờ chặn:** phần còn lại dưới mức tối thiểu, tổng vượt ngân sách tổng hay sheet chưa cập nhật thì chỉ cảnh báo trong plan. Đúng số VNĐ, không nhân/chia 100. Không có dòng khớp: theo C25, không đặt `spend_cap`. Giới hạn này không thay cho việc dừng cuối tháng (C18). | code (`plan_post_ads`, `plan_spend_cap`) |
| C20 | **Luôn tắt chia sẻ ngân sách giữa các ad set** (`is_adset_budget_sharing_enabled = false`), để ngân sách ngày của từng ad set đúng số đã duyệt. | ⏳ policy.json (template đã đặt) |
| C21 | **Ngân sách tổng đổi giữa tháng** (`adjusted_budget`, `additional_budget`): phần chênh mặc định vào **camp đang chạy tạo gần nhất** của dòng, qua plan → duyệt → apply (`plan_spend_cap`). Ví dụ BimTa thêm 3.000.000 ₫: 10.000.000 ₫ → 13.000.000 ₫. Meta chỉ cho sửa `spend_cap` khi mức mới **cao hơn số đã chi ít nhất 2.000.000 ₫** (mức tối thiểu C22); không đủ thì giữ nguyên, chỉ cảnh báo. | code (`plan_spend_cap`, chỉ tài khoản có `allow_create`) |
| C22 | Số định đặt thấp hơn mức tối thiểu Meta cho phép: vẫn tạo camp nhưng **không đặt** `spend_cap`, và ghi cảnh báo trong plan, không chặn. Mức tối thiểu: **2.000.000 ₫** (`min_spend_cap` trong `budget-sheet.json`). **Sửa** `spend_cap` của camp có sẵn: mức mới phải ≥ số đã chi trong tháng + 2.000.000 ₫ (Meta chặn nếu thấp hơn), không đủ thì giữ nguyên và cảnh báo. | guard + code |
| C23 | **Mặc định chọn camp theo định dạng bài viết** (`Category`): bài **video / reel** → camp **`Reach`** (`CPR`); bài **ảnh, album, chỉ có chữ** → camp **`Engage`** (`PPE`). Người dùng nói rõ camp khác thì làm theo. Hoạt động riêng như livestream theo naming TG12, không theo dòng này. Tháng đó không có dòng ngân sách `Reach` / `Engage` tương ứng thì cảnh báo theo C25, không tự chuyển sang camp kia. | code (`plan_post_ads` dừng nếu tên camp khác mặc định mà người dùng chưa nói rõ: `objective_by_user`; `read_post` hiện camp mặc định; bảng `objective_by_format` trong `post-ads.json`) |
| C25 | **Bảng ngân sách là nguồn tham khảo, không phải điều kiện bắt buộc.** Bảng nhập tay nên có thể thiếu dòng. Agent tìm dòng khớp theo các thành phần tên camp (naming mục 1); **không** dùng `start_date` / `end_date` để khớp hay để tính lịch chạy (với `Category` hai cột này thường chỉ là ngày đầu và ngày cuối tháng). **Tìm được dòng:** lấy ngân sách tổng (C15), dùng cho `spend_cap` (C19) và phép so C14, S20. **Không tìm được:** không chặn; agent báo *"Campaign … không có trong bảng ngân sách, có chắc chắn tạo không?"* và chỉ lập plan khi người dùng trả lời đồng ý rõ ràng. Plan ghi cảnh báo "không có dòng ngân sách" để người duyệt thấy, không đặt `spend_cap`, bỏ qua phép so ngân sách tổng. Đồng ý cho camp này không áp dụng cho camp khác. | Claude + tool (chưa có lệnh đọc sheet) |
| C26 | **Track `HeroSKU`: sản phẩm / thương hiệu có ngân sách chạy riêng trong tháng.** Danh sách theo **bảng ngân sách của tháng đó**: các dòng `track = HeroSKU`, tên ghi `HeroSKU|<pillar>|<group>` theo dòng (ví dụ `HeroSKU|Hoppi|Hoppi`, `HeroSKU|Meiji|Meiji`). Loại camp và cách set như `Category` (chỉ `Reach` / `Engage` từ bài có sẵn, C23, ad set, ad, spend_cap). Page mặc định là Page chính. **Gợi ý, không chặn:** người dùng không nói rõ track mà bài chỉ nhắc **đúng một** sản phẩm có dòng HeroSKU thì agent gợi ý camp HeroSKU của sản phẩm đó; bài nhắc nhiều sản phẩm hoặc lẫn sản phẩm khác thì chạy `Category`. Dòng có thể ghi chung (ví dụ `Meiji|Meiji`) trong khi tháng đó chỉ một dòng sản phẩm được chạy, nên luôn để người dùng quyết. Agent chỉ đọc chữ trong bài, không nhận ra sản phẩm trong ảnh / video. | code (`read_post` gợi ý, `plan_post_ads` cảnh báo nếu chưa có `track_by_user`; `suggest_tracks` trong `budget-sheet.json`) |
| C27 | **Camp Livestream** (người dùng gửi link một phiên live đang phát, thường là live ngành hàng thuộc ngân sách `Category`). **(a) Luôn là campaign mới**, cấu trúc **1-1-1** (1 camp, 1 ad set, 1 ad), không thêm vào camp có sẵn, kể cả khi đã có camp live trùng tên cùng dòng ngân sách (nhiều camp live trùng tên là bình thường). **(b) Tên:** `Engage|…|ThruPlay|<track>|<pillar>|Livestream` (naming TG12), ví dụ `Engage|KIDS|NAT|Nutrition|2026|Dec|ThruPlay|Category|SuaBot|Livestream`; ngân sách live là **dòng riêng** trong sheet (`Category\|SuaBot\|Livestream`), tìm theo tên như mọi camp. **(c) Setup:** như camp `Engage` thường, trừ tối ưu **ThruPlay** (`optimization_goal` THRUPLAY, conversion location On your ad, Engagement type Video plays) và các tuỳ chọn riêng của live (Live video ad, vị trí live Facebook). **(d) Ngân sách trọn đời** (`lifetime_budget`) ở ad set **kèm giờ kết thúc** (ngoại lệ của C2–C4 và adset.md S2). Người dùng không nêu giờ kết thúc hay ngân sách thì **luôn hỏi**, không tự đoán. Ngân sách trên **10.000.000 ₫** thì cảnh báo, không chặn; guard chỉ chặn trên trần tuyệt đối `META_MAX_LIFETIME_BUDGET` (mặc định 30.000.000 ₫, đề xuất của Claude, chờ người dùng chốt). **(e) Lịch chạy:** chạy ngay khi bật, **bỏ qua quy tắc 20:00** (adset.md S10). **(f) Tạm thời không đặt Campaign spending limit**, không chia spend_cap với các camp khác (C19, C21 không áp dụng). | `plan_post_ads` tham số `live` (bản test) · tên trường Graph API của Live video ad chưa kiểm với Meta |
| C24 | **Xác định định dạng bài viết:** đọc qua API khi có. Chưa có API thì chỉ tự nhận khi link rõ ràng (`/videos/`, `/watch`, `/reel/`, `/share/v/`, `/share/r/` → `Video`; `/photo`, `/photos/` → `Post`). Link khác (`/posts/`, `permalink.php`, `/share/p/`…) thì hỏi người dùng. | ⏳ CLI (chưa có lệnh đọc bài viết) |

| Cột trong sheet | Ý nghĩa | Dấu |
|---|---|---|
| `initial_budget` | Ngân sách ban đầu | ≥ 0 |
| `adjusted_budget` | Khoản **điều chỉnh**, điều chuyển từ hoặc sang hạng mục khác. **Không** phải số thay thế `initial_budget` | dương hoặc âm |
| `additional_budget` | Tiền **bổ sung**, nằm ngoài ngân sách ban đầu. Báo cáo ghi riêng khoản này | ≥ 0 |

Ví dụ: camp `1-3-3`, mỗi ad set 200.000 ₫/ngày → cả campaign 600.000 ₫/ngày. Còn 10 ngày, đã chi 9.000.000 ₫ → dự kiến
15.000.000 ₫, đem so với ngân sách tổng của dòng đó.

Lưu ý: trần `META_MAX_DAILY_BUDGET` và bước tăng 20% của guard tính cho **từng ad set**, không phải cả campaign.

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
| 2026-12-21 | Người dùng chốt, Claude soạn | C19: camp `Category` tạo mới có Campaign spending limit = ngân sách tổng; sửa C6 (trước đó cấm đặt); C20: luôn tắt chia sẻ ngân sách giữa các ad set | Chặn chi vượt ngân sách tổng ngay trên Meta |
| 2026-12-21 | Người dùng chốt, Claude soạn | C17, C19: cho phép nhiều camp chung một dòng ngân sách, `spend_cap` từng camp ≤ ngân sách tổng; C21: cập nhật khi ngân sách đổi; C22: dưới mức tối thiểu thì không đặt. Cảnh báo theo tổng các camp là đề xuất của Claude | Có lúc set lại camp, hoặc chủ ý chạy 2 camp Reach cùng ngành |
| 2026-12-21 | Người dùng chốt, Claude soạn | C7, C19: camp `Reach` tối ưu store location luôn tạo tay | Content là carousel, không chạy từ bài viết có sẵn |
| 2026-12-21 | Người dùng chốt, Claude soạn | C23: video / reel mặc định vào `Reach`, ảnh / album / chữ vào `Engage`. C24 (cách nhận biết định dạng) là đề xuất của Claude | Đỡ phải hỏi chọn camp nào |
| 2026-12-21 | Người dùng chốt, Claude soạn | Thêm thuật ngữ branding = `Reach` / `Engage` | Mục tiêu khác camp performance |
| 2026-12-22 | Người dùng chốt, Claude soạn | C18: cuối tháng tắt cả ad set `AWO` và `PRM` không có `end_time`, bằng cảnh báo chi tiêu và thời gian rồi tắt qua plan, không gửi `end_time` | Khớp adset.md S17 |
| 2026-12-22 | Người dùng chốt | C22: mức tối thiểu của Campaign spending limit là 2.000.000 ₫ | Người dùng kiểm tra trên Ads Manager |
| 2026-12-25 | Người dùng chốt | Thêm C26: track HeroSKU theo dòng ngân sách của tháng, chỉ gợi ý khi bài nhắc đúng một sản phẩm và người dùng không nói rõ track; mở ở tài khoản test trước | Sản phẩm có ngân sách chạy riêng |
| 2026-12-25 | Người dùng chốt | C21, C22: Meta chỉ cho sửa spend_cap khi mức mới cao hơn số đã chi ít nhất 2.000.000 ₫ | Ràng buộc của Meta |
| 2026-12-25 | Người dùng chốt | C6, C19, C21, C22: các camp cùng dòng (kể cả 2 camp trùng tên chủ ý) chia spend_cap theo ngân sách tổng; camp đã tắt tính theo số đã chi; camp mới nhất nhận phần còn lại và phần chênh khi tổng đổi; camp tạo tay chưa có limit phải đặt nếu ≥ 2.000.000 ₫; không bao giờ chặn, chỉ cảnh báo | Kiểm soát chi khi chủ ý chạy 2 camp chung ngân sách |
| 2026-12-25 | Người dùng chốt | C16: tổng ≤ 0 hay đã chi vượt tổng không chặn, chỉ hiện Not eligible trên trang duyệt | Thực tế có lúc quên điều chỉnh sheet |
| 2026-12-25 | Người dùng chốt, Claude soạn | Thêm C27: camp Livestream luôn tạo mới 1-1-1, ngân sách trọn đời kèm giờ kết thúc (luôn hỏi nếu thiếu), cảnh báo trên 10.000.000 ₫, chạy ngay bỏ qua 20:00, tạm không đặt spend_cap. Trần tuyệt đối 30.000.000 ₫ ở guard là đề xuất của Claude | Phiên live ngắn, chạy theo giờ của phiên |
| 2026-12-23 | Người dùng chốt, Claude soạn | Thêm C25: bảng ngân sách chỉ để tham khảo, không có dòng khớp thì cảnh báo và hỏi xác nhận thay vì chặn; không dùng `start_date` / `end_date`. Sửa C14 (số ngày còn lại tính đến cuối tháng), C19 (không có dòng thì không đặt `spend_cap`), C23. Không đặt `spend_cap` khi thiếu dòng là đề xuất của Claude | Bảng nhập tay, có thể quên nhập |
