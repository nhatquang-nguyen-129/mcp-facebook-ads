# Quy tắc cấp Ad set

> Khung, cần điền. Dòng nào kiểm tra được bằng máy thì đồng bộ sang `policy.json` → `adset`.
> Đặt tên: xem [naming-convention.md](naming-convention.md) mục 2 (chưa chốt).

## Bắt buộc

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| S1 | Trạng thái khi tạo như campaign.md C1 (prod: `ACTIVE`) | ✅ guard |
| S2 | Mỗi ad set có **ngân sách ngày** riêng (`daily_budget`), không dùng `lifetime_budget`; ≤ `META_MAX_DAILY_BUDGET`. **Ngoại lệ:** ad set của camp Livestream dùng ngân sách trọn đời kèm giờ kết thúc (campaign.md C27). Phân biệt với ngân sách tổng: [campaign.md](campaign.md) C12–C14 | ✅ guard (trần) · ⏳ bản vá 01 (chặn `lifetime_budget`) |
| S3 | `optimization_goal` hợp với mục tiêu campaign (naming bảng 1.3) | ⏳ policy.json |
| S4 | Chạy theo bán kính quanh chi nhánh (không áp dụng cho `Category`): trong khoảng _(điền: ví dụ 1–15 km)_ | ⏳ policy.json |
| S5 | Tuổi, giới tính, ngôn ngữ của `Category` theo S12. Các `track` khác: _(điền)_ | ⏳ policy.json |
| S6 | Ngân sách/ngày tối thiểu _(điền: ví dụ ≥ 100.000 ₫)_ | ⏳ policy.json |
| S7 | **Advantage+ audience mặc định tắt** (`advantage_audience = 0`) khi người dùng không nói gì; người dùng bảo bật thì bật cho lần đó. Ad set luôn ghi rõ 0 hoặc 1 để Meta không tự chọn. Tắt thì gửi kèm `targeting_optimization = none` (thiếu thì Ads Manager vẫn hiện nhãn Advantage+ on); luôn gửi `individual_setting.geo = 0` để Meta không mở rộng ra ngoài tỉnh đã chọn (S11). Hai trường này lấy theo ad set tạo tay | guard (bắt ghi rõ 0 hoặc 1) + code (`plan_post_ads` tham số `advantage_audience`) |
| S8 | Toạ độ lấy từ bảng khu vực (naming 6.3), không tự đoán | ⏳ policy.json |
| S9 | **Vị trí hiển thị mặc định Advantage+ placements** (tự động, không gửi danh sách placement) khi người dùng không nói gì; người dùng bảo tắt thì chạy placement thủ công theo vị trí người dùng nêu | code (`plan_post_ads` tham số `placements`) |
| S10 | **Lịch chạy** (giờ VN), **luôn áp dụng cho mọi ad set, chỉ trừ camp Livestream** (chạy ngay khi bật, kết thúc theo giờ người dùng nêu, campaign.md C27): chỉ có chạy ngay hoặc 00:00 hôm sau, không đặt `start_time` theo ngày bắt đầu của khuyến mại. Không lấy từ `start_date` / `end_date` của file ngân sách. **Bắt đầu:** set trước 20:00 thì chạy ngay (không gửi `start_time`); set từ 20:00 trở đi thì `start_time` = **00:00 ngày hôm sau**, để ad set không tiêu dồn ngân sách ngày trong vài giờ cuối. Giờ tính lúc `apply`, không phải lúc lập plan. **Kết thúc:** theo S17. Nếu 00:00 hôm sau rơi sang tháng mới thì dừng và hỏi, vì tên camp phải theo tháng bắt đầu chạy (naming Y2). | ⏳ CLI (chưa có trong code) |
| S16 | **Bật ad set / campaign từ 20:00 trở đi:** agent cảnh báo và đề xuất bật từ 00:00 hôm sau, người dùng quyết. **Tạm hoãn:** gộp vào phần cảnh báo chung của agent, chốt sau. Lý do: ở tài khoản tạo `PAUSED`, tạo buổi chiều mà bật buổi tối thì `start_time` không còn tác dụng. Ở prod tạo `ACTIVE` (C1) thì S10 đã lo giờ bắt đầu, S16 chỉ còn cho việc bật đối tượng có sẵn. | Claude |
| S17 | **Mặc định không gửi `end_time`.** Chỉ đặt `end_time` khi ad set chứa bài **`PRM` loại (b)**: thời gian chạy kết thúc **trước** thời gian chạy của cả campaign (naming AS1, AS2). Khi đó `end_time` = 23:59 ngày kết thúc của bài. Ví dụ: bài khuyến mại **đến hết cuối tuần** → ad set chạy từ lúc set (theo S10) đến 23:59 Chủ nhật của cuối tuần đó; ngân sách S18 (c) chia theo số ngày từ lúc bắt đầu đến ngày dừng. Đây là mặc định, không đặt `start_time` theo ngày bắt đầu khuyến mại. Không vượt quá tháng của campaign. **Không đặt `end_time`:** mọi ad set `AWO`, và ad set `PRM` loại (a), tức chỉ đúng trong tháng, trùng thời gian chạy của cả campaign. Với các ad set này, agent không gửi ngày dừng lên API mà **cảnh báo về chi tiêu và thời gian** (campaign.md C18); cuối tháng vẫn phải tắt vì camp `Category` không chạy vắt tháng (C17). Bài `PRM` mà người dùng **không nêu ngày kết thúc** thì mặc định là loại (a): không gửi `end_time`, giống `AWO`, **không hỏi**; chỉ đặt `end_time` khi người dùng nêu ngày kết thúc (quyết định 2026-12-24). **Khuyến mại lặp lại hằng tuần** (vd. chỉ chạy cuối tuần, nhiều tuần trong tháng): **mỗi tuần một ad set riêng**, mỗi ad set có `end_time` của tuần đó. Mặc định bài của tuần này **không dùng lại** cho các tuần sau; chỉ bật lại ad set cũ khi người dùng chỉ thị riêng. | ⏳ CLI (chưa có trong code) |
| S18 | **Gợi ý ngân sách ngày khi tạo ad set (mọi camp trừ Livestream): các post trong camp chi gần bằng nhau trong tháng, mức chuẩn 100.000 ₫/ngày.** Đây là **gợi ý lúc tạo**; người dùng nêu số thì theo người dùng (plan ghi kèm mức gợi ý). Không dùng Budget Scheduling của Meta. **(a) Post đầu tháng:** 100.000 ₫/ngày. **(b) Post set sau, không có ngày dừng:** `khoảng cách` = số đã chi trung bình trong tháng của các post **đang chạy** trong camp (ad set ACTIVE, không có ngày dừng); camp chưa có post nào đang chạy thì `khoảng cách` = 100.000 ₫ × số ngày đã qua của tháng (người dùng chốt 2026-12-25). Ngân sách ngày = 100.000 ₫ + `khoảng cách` ÷ **7 ngày** (tháng còn ít hơn 7 ngày thì chia cho số ngày còn lại), **làm tròn lên 50.000 ₫**, **không quá 400.000 ₫**. Không đặt 400.000 ₫ chỉ vì post lên sau: đuổi quá nhanh khó kiểm soát. Ví dụ post kia đã chi 1.000.000 ₫ → 100.000 + 1.000.000 ÷ 7 ≈ 242.857 → **250.000 ₫**, đuổi kịp sau khoảng 7 ngày. Plan ghi ngày dự kiến đuổi kịp; khi đó đề xuất hạ về 100.000 ₫ bằng plan đổi ngân sách (S19). **(c) Post có ngày dừng** (có `end_time`, thường là bài `PRM`): cố gắng **vừa qua 1.000.000 ₫**, mong muốn tổng trong khoảng **1.000.000–1.500.000 ₫**: 1.000.000 ₫ ÷ số ngày chạy, làm tròn lên 10.000 ₫, **không dưới 100.000 ₫**; **được vượt 400.000 ₫/ngày** (chỉ bị trần ngân sách ngày của tài khoản), ví dụ 2 ngày → 500.000 ₫/ngày. Bài kéo dài mà giữ sàn 100.000 ₫ làm tổng vượt 1.500.000 ₫ (từ 16 ngày) thì vẫn giữ sàn, plan cảnh báo; người dùng nêu số làm tổng vượt 1.500.000 ₫ cũng cảnh báo. **Bài chỉ còn chạy đúng ngày cuối** (set đúng ngày dừng, hoặc set sau 20:00 hôm trước nên bắt đầu đúng ngày dừng): thường không set, agent **dừng và hỏi** người dùng; chỉ lập plan khi người dùng đồng ý rõ ràng (`last_day_confirmed`), khi đó đặt đủ 1.000.000 ₫ trong ngày. Các con số nằm ở `post-ads.json` mục `budget_suggestion`. **(d) Không đọc được số đã chi** của các post trong camp (ví dụ Meta giới hạn số lần gọi API): không đoán khoảng cách, ước theo ngày đặt trong tháng: 100.000 ₫ + 50.000 ₫ cho mỗi 5 ngày đã qua (ngày 1–5: 100.000 ₫, 6–10: 150.000 ₫, 11–15: 200.000 ₫, 16–20: 250.000 ₫, 21–25: 300.000 ₫, 26–30: 350.000 ₫, ngày 31: 400.000 ₫), tối đa 400.000 ₫; plan cảnh báo, lập lại plan sau vài phút để có gợi ý theo số đã chi (`post-ads.json` `budget_suggestion.unknown_spend`). | code (`plan_post_ads`) |
| S19 | **Chỉnh ngân sách giữa chừng: không chỉnh dồn dập.** Người dùng hỏi chi tiêu của một camp thì agent gọi `review_spend` (nhiều camp, hằng ngày: `optimize_spend`, S26) và trình bày gợi ý: post đang đuổi mà **sẽ kịp trước lần được đổi tiếp theo** (48 giờ) thì hạ bớt, mức mới = 100.000 ₫ + phần còn thiếu ÷ 2 ngày, làm tròn xuống 50.000 ₫, để kịp vừa lúc rồi về 100.000 ₫, tránh đuổi vượt; đã kịp thì về 100.000 ₫; post ở mức chuẩn tụt xa thì gợi ý mức đuổi theo S18 b; post có ngày dừng chưa tới 1.000.000 ₫ thì gợi ý mức cho số ngày còn lại (được vượt 400.000 ₫), dự kiến vượt 1.500.000 ₫ thì gợi ý hạ để tổng về gần 1.000.000 ₫. Mức chung = số đã chi trung bình của các post đang chạy ở 100.000 ₫. Chỉ là gợi ý, người dùng đồng ý mới lập plan. **Không đổi ngân sách một ad set khi chưa qua 48 giờ** kể từ lúc tạo hoặc lần đổi ngân sách trước của agent (`min_change_hours`); chỉ đổi sớm hơn khi người dùng yêu cầu rõ cho đúng ad set đó (`plan_set_budget` tham số `allow_within_min_hours`, plan cảnh báo). Post đuổi kịp mức chung (S18 b) thì đề xuất hạ về 100.000 ₫. **Không giới hạn bước tăng** (người dùng chốt 2026-12-27): chỉ trần ngân sách ngày của tài khoản (`META_MAX_DAILY_BUDGET`) chặn số tiền. Không đặt hay tăng ngân sách ngày của một post vượt **400.000 ₫** (từ 500.000 ₫ Facebook có thể cảnh báo ngân sách cao hơn bình thường), trừ khi người dùng yêu cầu. | Guard chặn vượt trần ngày; code chặn đổi trong 48 giờ (`plan_set_budget`), chỉ tính lần đổi của agent, không tính sửa tay trên Ads Manager. Gợi ý: `review_spend` |
| S20 | **Thêm post làm vượt ngân sách tổng:** agent đưa 2 phương án kèm số tiền cụ thể để người dùng chọn: (1) post mới chỉ dùng phần còn lại; (2) giảm đều các post đang chạy. | Claude |
| S26 | **Tối ưu chi tiêu hằng ngày** (người dùng chốt 2026-12-27). Người dùng ra lệnh "tối ưu chi tiêu" (có thể kèm camp cụ thể hoặc ngành hàng / thành phần tên camp) thì agent gọi `optimize_spend`. **Mục tiêu duy nhất hiện có: chi tiêu** — các bài trong cùng camp chi gần bằng nhau theo barem S18, S19 (mức chuẩn 100.000 ₫, tối đa 400.000 ₫, post có ngày dừng vừa qua 1.000.000 ₫); tối ưu theo CPA, ROAS làm sau. **(a) Phạm vi:** không nêu camp hay ngành thì quét **mọi camp đang chạy của tháng thuộc các track agent được làm** (`account.json`), bỏ camp Livestream (ngân sách trọn đời). **(b) Không tiêu hết:** bài chạy trọn đủ 3 ngày mà trung bình chi 3 ngày gần nhất dưới 70% ngân sách ngày thì **không gợi ý tăng**, chỉ cảnh báo (tăng cũng không chi thêm; xem lại bài, đối tượng). **(c) Dự kiến vượt ngân sách tổng** của dòng trong sheet (C14) khi áp đề xuất: chỉ cảnh báo, không chặn, không tự cắt; kèm **gợi ý điều chuyển** từ các dòng còn dư tiền cùng KIDS · Facebook (campaign.md C29 d). Chỉ là gợi ý; người dùng ra lệnh điều chuyển thì agent lập `plan_budget_transfer`. **(d) Duyệt:** người dùng đồng ý thì gộp mọi ad set vào **một** `plan_set_budget` (tham số `items`), một link duyệt; ad set chưa qua 48 giờ (S19) ghi riêng, không đưa vào plan. Ngưỡng ở `budget_suggestion.under_delivery` của `post-ads.json`. | code (`optimize_spend`, `plan_set_budget` items) |
| S11 | **Vị trí địa lý theo từng ad set**, chọn cả tỉnh / thành (province) theo bảng bên dưới. **Không bao giờ chọn Vietnam (country)**: `location = NAT` nghĩa là chọn đủ các tỉnh thành có cửa hàng (hiện 12). Mặc định lấy hết phạm vi `region` của campaign, `location` ghi đúng mã `region` (`NAT`, `NOR`, `SOU`). Người dùng có thể cho mỗi ad set chạy một miền hoặc một tỉnh, miễn nằm trong `region` của campaign: ví dụ camp `NAT` mà người dùng nói "bài này chạy NOR" thì ad set ghi `location = NOR` và chỉ chọn tỉnh miền Bắc, không theo `NAT` của camp. Các ad set khác trong cùng camp không bị ảnh hưởng. Plan ghi rõ khi ad set hẹp hơn camp. **Page tỉnh** (campaign.md C28): ad set mặc định chạy riêng tỉnh của Page, `location` = mã tỉnh (`HPG`, `HDG`…, khai báo ở `location` của Page trong pages.json); ghi khác thì plan cảnh báo. Tỉnh đã chọn phải khớp `location` trong tên ad set (naming AS3). | ⏳ policy.json |
| S12 | **Đối tượng của `Category`** theo bảng đối tượng bên dưới | ⏳ policy.json |
| S13 | **Sở thích, tệp tuỳ chỉnh, tệp tương tự, tệp loại trừ: mặc định không chọn** | ⏳ policy.json |
| S14 | **Giá thầu mặc định Highest volume** (`bid_strategy = LOWEST_COST_WITHOUT_CAP`), không đặt `bid_amount`. **`billing_event` mặc định `IMPRESSIONS`** (trả tiền theo lượt hiển thị). **`destination_type`** (Conversion location trong Ads Manager): camp `Engage` · `PPE` là "On your ad" → gửi `ON_POST`; camp `Reach` không có conversion location nên không gửi | ⏳ policy.json |
| S15 | **Camp `Reach` · `CPR`: Frequency control mặc định Cap 5 lần mỗi 7 ngày** (`frequency_control_specs`: `event = IMPRESSIONS`, `max_frequency = 5`, `interval_days = 7`). Không áp dụng cho `Engage`. | ⏳ policy.json |

S7, S9–S15, S18 là **mặc định**: người dùng không nói gì thì áp dụng luôn, không cần hỏi (trừ ngày dừng của bài `PRM`, S17). Người dùng nói khác thì làm theo,
và bảng plan ghi rõ mục nào khác mặc định.

### Tỉnh thành theo `region` ✅

Các tỉnh thành KidsPlaza có cửa hàng, tên theo Ads Manager:

| `region` | Tỉnh / thành |
|---|---|
| `NOR` (9) | Hanoi, Haiphong, Bắc Ninh, Quảng Ninh, Vĩnh Phúc, Hải Dương, Hưng Yên, Nam Định, Thái Nguyên |
| `SOU` (3) | Ho Chi Minh City, Đồng Nai, Bình Dương |
| `NAT` (12) | Tất cả tỉnh thành ở hai dòng trên, **không phải** cả nước Việt Nam |

Mã `location` của từng tỉnh: naming mục 2.

Mở cửa hàng ở tỉnh mới thì người dùng báo để thêm vào bảng; agent không tự thêm.

### Đối tượng của `Category` ✅

| Loại | Áp dụng | Tuổi | Giới tính | Ngôn ngữ |
|---|---|---|---|---|
| Mẹ bầu | `pillar = MeBau` | 18–35 | Nữ | Tất cả |
| Chung | Mọi `pillar` còn lại | 22–44 | Tất cả | Tất cả |

## Thêm bài mới ✅

Quy trình chính của agent với `track = Category` (gần như mọi việc là camp mới, bài mới). Chỉ áp dụng cho `Reach` / `Engage`
trong phạm vi [campaign.md](campaign.md) C7. Giai đoạn 1 (C11) chưa cho tạo mới: agent chỉ chuẩn bị tên, số tiền, phương án.

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| S21 | **Luôn tạo ad set mới, không nhân bản** (không dùng endpoint `/copies` của Meta). Không thay bài trong ad đang chạy. Lý do: bảng plan thấy và guard kiểm tra được từng trường; bản sao mang theo `end_time`, ngân sách, ad cũ. | ✅ guard (chặn `/copies`) |
| S22 | **Ad set mẫu (không bắt buộc):** người dùng chỉ ra một ad set có sẵn thì agent **đọc** thiết lập của nó rồi ghi từng trường vào lệnh tạo mới. Giữ: vị trí, tuổi, giới tính, ngôn ngữ, placement, giá thầu, tần suất, đối tượng. **Luôn tính lại, không lấy từ mẫu:** tên (naming mục 2), ngân sách ngày (S18), `start_time` (S10), `end_time` (S17), ad và creative (bài mới). Không có mẫu thì dùng mặc định S7–S18. | Claude + người duyệt |
| S23 | Ad set tạo theo mẫu vẫn phải thoả **mọi quy tắc hiện hành**, kể cả khi mẫu được tạo theo quy tắc cũ. Trường nào của mẫu lệch quy tắc thì bảng plan đánh dấu, người dùng quyết. | Claude + người duyệt |
| S24 | Tên ad set theo naming mục 2, không có `Copy` / `- Copy`, không thêm `v{N}` (naming N9). | ⏳ policy.json |
| S25 | **Ad set trống do plan dừng giữa chừng** (đã tạo ad set nhưng lỗi ở creative / ad): người dùng yêu cầu thì gắn bài vào đúng ad set đó bằng `plan_post_ads` với `adset_id` (chỉ tạo creative + ad), không tạo ad set mới. Chỉ khi ad set **chưa có ad nào**, cùng tài khoản, chưa xoá, bài được chạy cho campaign của ad set. Ad set giữ nguyên ngân sách, giờ chạy, đối tượng | ✅ code và guard (đếm lại số ad lúc chạy, phải còn 0) |

### Quy trình: thêm một bài mới từ một dòng ngân sách

1. **Tìm dòng ngân sách** khớp với camp định tạo hoặc định thêm bài, lấy ngân sách tổng ([campaign.md](campaign.md) C15). Không dùng `start_date` / `end_date`.
   Tìm được mà tổng = 0 thì vẫn lập plan, báo người dùng kiểm tra sheet (C16). **Không tìm được thì không chặn:** hỏi *"Campaign … không có trong bảng ngân sách, có chắc chắn tạo không?"*,
   người dùng đồng ý rõ ràng mới làm tiếp, plan ghi cảnh báo (C25).
2. **Tìm campaign đang có** cho hạng mục này: khớp **mọi** thành phần tên, gồm cả `year` / `month` ([campaign.md](campaign.md) C17); tính cả camp đang tắt. Tên campaign không có tag AI (naming N14); camp cũ lỡ có đuôi `|AI` thì bỏ đuôi này khi so.
   **Track:** người dùng thường nói rõ track. Không nói thì xem gợi ý của `read_post`: bài chỉ nhắc đúng một sản phẩm có dòng `HeroSKU` trong tháng thì hỏi người dùng có chạy camp HeroSKU không (campaign.md C26); còn lại chạy `Category`.
3. Rẽ nhánh:
   - **Có đúng 1 campaign:** tạo ad set mới trong campaign đó (S21, S22).
   - **Chưa có campaign** (kể cả khi chỉ có camp của tháng khác): tạo campaign mới, đặt tên theo naming mục 1, kèm 1 ad set và 1 ad.
   - **Có từ 2 campaign trở lên** trong cùng tháng: dừng và hỏi.
4. **Tính ngân sách ngày** cho ad set mới theo S18, đối chiếu phần còn lại của ngân sách tổng (C14, S20). Không có dòng ngân sách thì vẫn tính theo S18, bỏ qua phép đối chiếu.
5. **Kiểm tra bài trước khi lập plan:** gọi `read_post` với link bài và `campaign_id` của camp ở bước 3 (camp mới thì đưa `track`).
   Tool đọc Page thật của bài trên Meta và đối chiếu với `pages_by_track` trong [pages.json](accounts/main/pages.json) (ad.md A8), kiểm tra bài còn công khai (A9).
   **KHÔNG ĐƯỢC CHẠY** thì dừng, báo lý do, không lập plan. Người dùng chỉ gửi bài, không cần nói bài thuộc Page nào.
6. Ad set mới có đúng 1 ad, chạy bài mới (`object_story_id`), creative tạo mới trong cùng plan. Trạng thái khi tạo theo campaign.md C1 (prod: `ACTIVE`).
   Guard kiểm tra lại Page với track ở lệnh tạo ad, cả lúc lập plan và lúc chạy plan đã duyệt.
7. Trình plan gọn, chờ duyệt, rồi mới apply. **Một lần đề xuất = một link duyệt:** nhiều bài thì một `plan_post_ads` với `items` (không lập từng bài); cùng đề xuất có thêm / điều chuyển / phân bổ ngân sách trong sheet cho dòng của camp (ví dụ "thêm 5tr rồi chạy bài") thì gộp vào `plan_post_ads` bằng `budget_change` (campaign.md C21, C29), không lập plan ngân sách hay plan spending limit riêng.

**Công cụ:** `plan_post_ads` làm bước 2–7 (tìm campaign trùng tên kể cả camp đang tắt, thêm ad set + ad hoặc tạo camp mới, trạng thái theo C1); tham số setup ở [post-ads.json](post-ads.json).
Chỉ tài khoản có `allow_create: true` (account.json) mới được tạo. Bước 1: tool tự tìm dòng ngân sách theo [budget-sheet.json](budget-sheet.json) (xem trước bằng `read_budget`); không tìm được thì hỏi xác nhận theo C25.
Tỉnh lấy theo `location` của tên ad set; mã tỉnh của Meta tra bằng `search_locations`, người dùng xác nhận rồi mới ghi vào post-ads.json.

## Khuyến nghị

- _(điền: số ad / ad set, khi nào mở rộng bán kính, khi tần suất ≥ 3 thì làm gì…)_

## Lịch sử thay đổi

| Ngày | Người sửa | Thay đổi | Lý do |
|---|---|---|---|
| 2026-12-15 | Claude (khung) | Tạo khung | |
| 2026-12-21 | Người dùng chốt, Claude soạn | S2: luôn ngân sách ngày ở ad set | Phong cách set ads của người dùng |
| 2026-12-21 | Người dùng chốt, Claude soạn | S7, S9, S11–S15: các mặc định về Advantage+ audience, placement, tỉnh thành, đối tượng ngành hàng, giá thầu, tần suất | Theo cách set thật và ảnh chụp Ads Manager |
| 2026-12-21 | Người dùng chốt, Claude soạn | S10: chạy ngay, từ 20:00 thì dời sang 05:00 hôm sau, không đặt `end_time`, không theo sheet. S16 (cảnh báo khi bật muộn) là đề xuất của Claude | Set muộn thì ngân sách ngày dễ bị tiêu dồn |
| 2026-12-21 | Người dùng chốt, Claude soạn | S17: `AWO` không đặt ngày dừng, `PRM` phải có ngày dừng | Bài khuyến mại chỉ đúng trong thời gian nhất định |
| 2026-12-21 | Người dùng chốt, Claude soạn | S11: vị trí đặt theo từng ad set (cả vùng, một miền hoặc một tỉnh), không chọn Vietnam (country) | Camp `NAT` có thể chia mỗi ad set một tỉnh |
| 2026-12-21 | Người dùng chốt, Claude soạn | S18: barem 3.000.000 ₫ mỗi post cho `Category`, ngân sách ngày tính theo số ngày chạy. Cách làm tròn và xử lý khi vượt trần là đề xuất của Claude | Các post chi đều nhau dù set khác thời điểm |
| 2026-12-21 | Người dùng chốt, Claude soạn | Viết lại S18: post mới chạy đuổi tối đa 400.000 ₫/ngày rồi về 100.000 ₫; post ngắn chỉ cần qua 1.000.000 ₫. Thêm S19 (chỉnh giữa chừng), S20 (vượt ngân sách tổng). Mốc 7 ngày cho post ngắn và cách làm tròn là đề xuất của Claude | Dồn tiền quá nhiều làm giảm hiệu quả; các post sớm giao nhau về số đã chi |
| 2026-12-21 | Người dùng chốt, Claude soạn | S18(b), S19: hạ dần 400.000 ₫ → 200.000 ₫ → 100.000 ₫, không chỉnh 2 ngày liền nhau, tăng có kiểm soát và giảm tự do. Cách chia số ngày ở mỗi mốc là đề xuất của Claude | Giữ phân phối ổn định |
| 2026-12-21 | Người dùng chốt, Claude soạn | S18(c): áp dụng cho mọi post có ngày dừng, bỏ mốc 7 ngày | Thời gian chạy của post có ngày dừng không cố định |
| 2026-12-22 | Người dùng chốt, Claude soạn | S17: mặc định không gửi `end_time`, chỉ `PRM` có thời gian chạy giới hạn mới đặt; `PRM` chạy cả tháng không đặt; ad set không có `end_time` thì cảnh báo chi tiêu và thời gian, cuối tháng vẫn tắt | Camp `Category` không chạy vắt tháng, chỉ ngày dừng thật sự cần mới gửi lên API |
| 2026-12-22 | Người dùng chốt, Claude soạn | S10: set từ 20:00 thì `start_time` = 00:00 hôm sau (trước đó 05:00), áp dụng cho mọi ad set; S16 tạm hoãn, gộp vào cảnh báo chung | Người dùng đổi giờ bắt đầu |
| 2026-12-22 | Người dùng chốt, Claude soạn | S10: luôn chạy ngay hoặc 00:00 hôm sau, không ngoại lệ, không đặt `start_time` theo ngày bắt đầu khuyến mại. S17: chỉ `PRM` loại (b) mới đặt `end_time` | Khớp naming AS1 |
| 2026-12-22 | Người dùng chốt, Claude soạn | S17: khuyến mại lặp lại hằng tuần thì mỗi tuần một ad set riêng; mặc định không dùng lại bài tuần trước, chỉ bật lại ad set cũ khi có chỉ thị riêng | Mỗi tuần là một đợt khuyến mại riêng |
| 2026-12-22 | Người dùng chốt, Claude soạn | Thêm mục Thêm bài mới (S21–S24 và quy trình), chuyển từ duplicate.md đã xoá: luôn tạo ad set mới, không nhân bản; ad set mẫu chỉ để đọc thiết lập, tên / ngân sách / giờ chạy / ad luôn tính lại. Sửa ghi chú S19 vì bản vá 03 đã áp | Agent gần như chỉ xử lý camp mới, bài mới; tạo mới thì plan và guard thấy được từng trường |
| 2026-12-22 | Người dùng chốt, Claude soạn | S11: `location` mặc định ghi đúng mã `region` của campaign (`NAT`, `NOR`, `SOU`), bỏ `VN` / `MB` / `MN` | Đồng bộ mã 3 ký tự (naming AS3) |
| 2026-12-22 | Người dùng chốt, Claude soạn | S14: `billing_event` mặc định `IMPRESSIONS`. S17: bài khuyến mại đến cuối tuần chạy từ lúc set đến 23:59 Chủ nhật, ngân sách chia theo số ngày đó | Rà payload POST ad set |
| 2026-12-22 | Người dùng chốt, Claude soạn | S14: `destination_type` = `ON_POST` cho camp `Engage` · `PPE` ("On your ad"); camp `Reach` không gửi. Giá trị `ON_POST` kiểm lại ở lần tạo thật đầu tiên | Rà payload POST ad set |
| 2026-12-23 | Người dùng chốt, Claude sửa code | Quy trình thêm bài mới: thêm bước kiểm tra bài bằng `read_post` với camp / track; guard đối chiếu Page với track ở lệnh tạo ad | Người dùng gửi bài, công cụ tự xác định Page và quyền chạy |
| 2026-12-23 | Người dùng chốt, Claude soạn | Quy trình thêm bài mới bước 1 và 4: không có dòng ngân sách thì cảnh báo, hỏi xác nhận rồi làm tiếp (campaign.md C25) | Bảng nhập tay, có thể quên nhập |
| 2026-12-24 | Người dùng chốt, Claude sửa code | S17: bài `PRM` không nêu ngày kết thúc thì không đặt `end_time`, không hỏi; người dùng nêu ngày thì `end_time` = 23:59 ngày đó (`plan_post_ads` tham số `end_date`) | Phần lớn bài PRM chạy hết tháng; chỉ hỏi khi cần |
| 2026-12-25 | Người dùng chốt | S7, S9: Advantage+ audience mặc định tắt, Advantage+ placements mặc định bật; người dùng yêu cầu thì đổi cho từng lần | Mặc định theo cách set thật, vẫn linh hoạt |
| 2026-12-25 | Người dùng chốt, Claude soạn | S2, S10: ngoại lệ cho camp Livestream (ngân sách trọn đời kèm giờ kết thúc, chạy ngay bỏ qua 20:00), chi tiết ở campaign.md C27 | Phiên live ngắn |
| 2026-12-25 | Người dùng chốt, Claude soạn | S11: ví dụ camp `NAT` mà bài chạy `NOR` thì ad set theo người dùng; plan ghi rõ khi ad set hẹp hơn camp | Mỗi ad set có thể chạy miền khác nhau |
| 2026-12-25 | Người dùng cung cấp, Claude soạn | S7: tắt Advantage+ audience gửi kèm `targeting_optimization = none`, luôn gửi `individual_setting.geo = 0`, theo ad set tạo tay trên Ads Manager | Ad set agent tạo vẫn hiện nhãn Advantage+ on dù API lưu 0 |
| 2026-12-25 | Người dùng chốt, Claude sửa code | S1: trạng thái khi tạo theo campaign.md C1 (prod `ACTIVE`) | Duyệt xong là chạy |
| 2026-12-25 | Người dùng chốt, Claude sửa code | S18: chỉ gợi ý ngân sách lúc tạo, không dùng Budget Scheduling; post set sau = 100.000 ₫ + khoảng cách ÷ 7 ngày, làm tròn lên 50.000 ₫, tối đa 400.000 ₫ (bỏ cách chạy đuổi 400.000 → 200.000 → 100.000); camp chưa có post đang chạy đuổi theo 100.000 ₫ × số ngày đã qua; áp cho mọi camp trừ Livestream. S19: code chặn đổi ngân sách một ad set trong 48 giờ, trừ khi người dùng yêu cầu rõ | Đuổi quá nhanh khó kiểm soát; phân phối cần ổn định |
| 2026-12-25 | Người dùng chốt, Claude sửa code | S19: thêm tool `review_spend` gợi ý chỉnh ngân sách khi người dùng hỏi chi tiêu một camp (hạ bớt khi sắp đuổi kịp trong 48 giờ, về 100.000 ₫ khi đã kịp). Cách tính mức hạ (phần thiếu ÷ 2 ngày, làm tròn xuống) và mức chung là đề xuất của Claude | Tránh đuổi vượt quá sát |
| 2026-12-25 | Người dùng chốt, Claude sửa code | S18 (c): post có ngày dừng được vượt 400.000 ₫/ngày, cố gắng vừa qua 1.000.000 ₫, mong muốn tổng 1.000.000–1.500.000 ₫, giữ sàn 100.000 ₫ (bài dài thì cảnh báo); bài chỉ còn chạy ngày cuối thì dừng hỏi người dùng. S19: `review_spend` gợi ý hạ post có ngày dừng chi quá tay | Bài khuyến mại ngắn cần đủ chi tiêu tối thiểu |
| 2026-12-26 | Người dùng chốt, Claude sửa code | S18 (d): không đọc được số đã chi thì ước theo ngày đặt trong tháng (100.000 ₫ + 50.000 ₫ mỗi 5 ngày, tối đa 400.000 ₫) thay vì coi như camp chưa có post | Lần đầu chạy prod, Meta giới hạn số lần gọi làm gợi ý nhảy lên 400.000 ₫ |
| 2026-12-26 | Người dùng chốt, Claude sửa code | Thêm S25: gắn bài vào ad set trống do plan dừng giữa chừng bằng `adset_id`, không tạo ad set mới | Plan dừng sau bước tạo ad set để lại ad set không có ad |
| 2026-12-27 | Người dùng chốt, Claude soạn | Bỏ giới hạn tăng 20% mỗi lần (S19), chỉ còn trần ngân sách ngày. Thêm S26: tối ưu chi tiêu hằng ngày bằng `optimize_spend`, quét mọi track được phép khi không nêu phạm vi, bài không tiêu hết hay dự kiến vượt tổng chỉ cảnh báo kèm gợi ý điều chuyển, gộp đề xuất vào một plan. Ngưỡng 3 ngày / 70% là đề xuất của Claude | Đuổi chi tiêu theo barem không bị chặn bởi bước tăng |
