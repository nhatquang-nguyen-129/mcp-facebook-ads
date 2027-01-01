# Quy ước đặt tên — KidsPlaza

Tên là **khoá nối số chi tiêu thực tế trên Meta với đúng một dòng trong file ngân sách**
(Google Sheet `kids-gspread-budget-marketing-main`, mỗi tháng một tab `mMMYYYY`).
Tên sai một ký tự thì dòng chi tiêu đó không ghép được vào ngân sách và rơi khỏi báo cáo.

> Phần kiểm tra bằng máy nằm ở [`policy.json`](policy.json) → `naming`. Hiện là **bản nháp, code chưa thực thi**.
> Danh sách giá trị lấy từ tab **Taxonomy** của file ngân sách. Taxonomy đổi thì sửa cả file này và `policy.json`.

## 0. Lộ trình chốt quy tắc

Quy tắc được chốt **tuần tự theo từng nền tảng**, mỗi nền tảng lần lượt từng thành phần. Thành phần chưa chốt thì
tạm theo Taxonomy / file ngân sách và có thể còn thay đổi.

| Nền tảng | Trạng thái |
|---|---|
| **Dùng chung mọi nền tảng** | Đã chốt: `budget_group` (mục A.1), `region` (mục A.2), `category_level_1` (mục A.3) |
| **Facebook** | **Đang chốt.** `optimization` đã chốt đủ 6 objective. Đã chốt: cấu trúc tên campaign, dấu ngăn `|`, tag `[AI]` ở tên ad (mục 3), `objective`, `budget_group`, `region`, `category_level_1` (dùng chung), `year`, `month`, `optimization` của `Reach`, `Engage`, `Traffic`, `Lead`, `App`, `Sales` (toàn bộ `optimization` của Facebook). Các thành phần còn lại: tạm theo Taxonomy |
| Google | Chưa bắt đầu |
| TikTok | Chưa bắt đầu |
| Zalo | Chưa bắt đầu |

Ký hiệu trong file: ✅ đã chốt · 🟡 tạm (theo Taxonomy, chờ quy tắc) · ⏳ chưa có.

---

## A. Thành phần dùng chung mọi nền tảng

Các thành phần ở mục này có **cùng giá trị và cùng ý nghĩa trên mọi nền tảng** (Facebook, Google, TikTok, Zalo…).
Quy tắc riêng của từng nền tảng chỉ được **thu hẹp** chúng, không được thêm giá trị mới.

### A.1 `budget_group` ✅

Nhóm ngân sách: tiền lấy từ nguồn nào. Đúng 7 giá trị, viết IN HOA đúng như dưới:

| Giá trị | Ý nghĩa | Phạm vi / điều kiện |
|---|---|---|
| `KIDS` | Ngân sách hệ thống | Hoạt động chung của toàn hệ thống: ngành hàng, khu vực, thương hiệu, funnel… |
| `SUP` | Ngân sách Supplier (nhà cung cấp) | Chương trình do nhà cung cấp tài trợ (ví dụ CDP Enfa) |
| `STORE` | Ngân sách hoạt náo, khai trương | **Chỉ áp dụng cho cửa hàng**: khai trương, sinh nhật cửa hàng/khu vực, hoạt náo tại điểm bán |
| `ECOM` | Ngân sách Ecommerce | **Chỉ cho chương trình dành riêng cho kênh Online** |
| `HR` | Ngân sách tuyển dụng | Chỉ quảng cáo tuyển dụng |
| `CS` | Ngân sách chăm sóc khách hàng | Cụ thể là **lớp học tiền sản** |
| `FES` | Ngân sách sự kiện Festival | **Chỉ xuất hiện từ tháng 8 đến tháng 11 hằng năm** (`month` ∈ `Aug` `Sep` `Oct` `Nov`) |

Quy tắc:

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| B1 | `budget_group` chỉ nhận 7 giá trị trên, phân biệt hoa thường (`KIDS`, không viết `Kids`). | ✅ policy.json |
| B2 | `FES` chỉ hợp lệ khi `month` là `Aug`, `Sep`, `Oct` hoặc `Nov`. Tên có `FES` ở tháng khác thì bị chặn. | ✅ policy.json |
| B3 | `budget_group` trong tên phải trùng `budget_group` của dòng ngân sách tương ứng. | ✅ policy.json (khi bật đối chiếu ngân sách) |
| B4 | Chọn đúng nguồn tiền theo nội dung: chương trình của nhà cung cấp → `SUP`; khai trương/sinh nhật cửa hàng → `STORE`; chỉ Online → `ECOM`; tuyển dụng → `HR`; lớp tiền sản → `CS`. Nếu không rõ thì **hỏi**, không tự đoán. | Claude + người duyệt |

### A.2 `region` ✅

Phạm vi địa lý mà chiến dịch phủ, tính ở **mức vùng**. Bán lẻ chia quy mô hoạt động theo vùng, và hiện công ty
**chỉ có 2 miền**. Đúng 3 giá trị, viết IN HOA:

| Giá trị | Ý nghĩa | Dùng khi |
|---|---|---|
| `NAT` | Nationwide, toàn quốc | Quảng cáo chạy ở quy mô **toàn quốc** |
| `NOR` | North, miền Bắc | Quảng cáo chỉ phủ **miền Bắc** |
| `SOU` | South, miền Nam | Quảng cáo chỉ phủ **miền Nam** |

Tham khảo, các địa bàn đã xuất hiện trong ngân sách tháng 12/2026:
- `NOR`: Hải Dương, Bắc Ninh, Nam Định, Hải Phòng, Quảng Ninh, Hà Nội (Cầu Giấy, Hà Đông, Đông Anh), Hưng Yên.
- `SOU`: TP. Hồ Chí Minh, Đồng Nai, Bình Dương.

Quy tắc:

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| R1 | `region` chỉ nhận `NAT`, `NOR`, `SOU`, phân biệt hoa thường. | ✅ policy.json |
| R2 | `region` trong tên phải trùng `region` của dòng ngân sách tương ứng. | ✅ policy.json (khi bật đối chiếu ngân sách) |
| R3 | **`budget_group = STORE` đi với `region = NAT` → luôn hỏi lại người dùng** trước khi lập plan. Hoạt náo, khai trương cực kỳ hiếm khi chạy toàn quốc. Không chặn, nhưng plan phải có cảnh báo, và chỉ tiếp tục khi người dùng xác nhận rõ ràng. | ⚠️ policy.json (cảnh báo + bắt xác nhận) |
| R4 | **Không có giá trị vùng nào ngoài 3 giá trị trên.** Nếu yêu cầu, file ngân sách hoặc địa bàn mới không thuộc miền Bắc / miền Nam hiện có (ví dụ miền Trung), Claude **không tự dùng hay tự tạo mã vùng mới**. Claude phải dừng, nêu rõ tình huống, đề xuất phương án và hỏi người dùng. Thay đổi quy mô vùng ảnh hưởng rất lớn tới ngân sách và báo cáo; chỉ áp dụng sau khi quy tắc này được cập nhật. **Miền Trung chưa có kế hoạch triển khai nên không đặt `region` cho miền Trung**: agent không đưa tỉnh miền Trung vào targeting, gặp thì dừng và báo. | Claude + người duyệt |
| R5 | Vùng nhắm thực tế của quảng cáo phải nằm trong `region`: `NOR`/`SOU` không được nhắm địa bàn của miền kia; `NAT` nhắm mọi tỉnh thành có cửa hàng. Danh sách: [adset.md](adset.md) S11. | ⏳ policy.json |

### A.3 `category_level_1` ✅

Mã **ngành hàng cấp 1**. Đúng 8 giá trị, viết đúng chữ hoa / thường như dưới:

| Giá trị | Ngành hàng |
|---|---|
| `Prenatal` | Mẹ bầu, sau sinh |
| `Nutrition` | Sữa, thực phẩm nói chung |
| `Diaper` | Bỉm tã |
| `Infant` | Đồ sơ sinh |
| `Gear` | Đồ dùng |
| `Fashion` | Thời trang |
| `Other` | Ngoài phạm vi các ngành hàng trên |
| `All` | Tất cả sản phẩm |

> **Ghi chú:** việc xếp một chương trình vào ngành nào mang tính **chủ quan**, và hiện **không có ràng buộc đáng kể**:
> chọn sai ngành không gây ảnh hưởng nghiêm trọng. Vì vậy chỉ áp các quy tắc nhẹ dưới đây.
> Có thể siết lại sau, ví dụ ràng buộc `pillar` ↔ ngành.

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| K1 | `category_level_1` chỉ nhận 8 giá trị trên, phân biệt hoa thường (`Nutrition`, không viết `nutrition`). | ✅ policy.json |
| K2 | **Chép nguyên** `category_level_1` từ dòng ngân sách tương ứng. Claude không tự suy ra hay "sửa lại" ngành, kể cả khi thấy cách xếp chưa hợp lý (ví dụ cùng thương hiệu nhưng khác ngành ở hai dòng). Nếu thấy bất thường thì chỉ ghi chú cho người dùng. | ✅ policy.json (khi bật đối chiếu ngân sách) |
| K3 | Khi chưa có dòng ngân sách mà phải đề xuất ngành: chọn theo bảng trên. Phân vân giữa các ngành thì nêu phương án, **không cần dừng hỏi**, vì người duyệt sẽ soát trên bảng plan. | Claude + người duyệt |

## 1. Campaign Facebook

### 1.1 Cấu trúc ✅

```
objective|budget_group|region|category_level_1|year|month|optimization|track|pillar|group
```

- **10 thành phần dữ liệu**, đúng thứ tự trên, ngăn cách bằng **một dấu `|`**, không có dấu cách hai bên.
- Áp dụng như nhau cho camp agent tạo và camp **tạo thủ công** (gồm mọi camp `Lead`, `Traffic`, `Sales`, `App` và camp `Engage`
  ngoài phạm vi agent, campaign.md C7–C8). Tên campaign và tên ad set **không** gắn tag AI (N14).
- Dấu hiệu "do agent tạo" chỉ nằm ở **tên ad**: tiền tố `[AI] ` (mục 3). Lý do: phần lớn việc của agent là thêm ad set / ad
  vào camp người tạo sẵn, nên chỉ tag ở ad mới phân biệt được phần agent làm. Lọc trên Ads Manager: tên ad chứa `[AI]`.
- Platform luôn là **Facebook** nên **không** có trong tên. Chỉ dòng ngân sách có `platform = Facebook` mới được
  dùng để đặt tên campaign trong công cụ này.

| # | Thành phần | Trạng thái | Ý nghĩa | Giá trị hợp lệ | Lấy từ cột sheet |
|---|---|---|---|---|---|
| 1 | `objective` | ✅ | Mục tiêu campaign, ứng với ô **Campaign objective** khi setup | Bảng 1.2 | `objective` |
| 2 | `budget_group` | ✅ | Nhóm ngân sách (dùng chung, mục A.1) | `KIDS` `SUP` `STORE` `ECOM` `HR` `CS` `FES` | `budget_group` |
| 3 | `region` | ✅ | Phạm vi vùng (dùng chung, mục A.2) | `NAT` `NOR` `SOU` | `region` |
| 4 | `category_level_1` | ✅ | Ngành hàng cấp 1 (dùng chung, mục A.3) | `Prenatal` `Nutrition` `Diaper` `Infant` `Gear` `Fashion` `Other` `All` | `category_level_1` |
| 5 | `year` | ✅ | Năm **bắt đầu chạy** (mục 1.8) | 4 chữ số, ví dụ `2026` | `month` (`2026-12`) |
| 6 | `month` | ✅ | Tháng **bắt đầu chạy** (mục 1.8) | `Jan` `Feb` `Mar` `Apr` `May` `Jun` `Jul` `Aug` `Sep` `Oct` `Nov` `Dec` | `month` (`2026-12` → `Dec`) |
| 7 | `optimization` | ✅ | Performance goal, theo cặp platform + objective (không dùng chung) | Mục 1.3 | `optimization` |
| 8 | `track` | ✅ | Loại hoạt động | Chữ theo mục 1.4, phải khớp sheet | `track` |
| 9 | `pillar` | ✅ `Category`, SUP · 🟡 khác | Trụ nội dung / khu vực / sự kiện | Chữ theo mục 1.4, phải khớp sheet | `pillar` |
| 10 | `group` | ✅ `Category` (TG11, TG12) · 🟡 khác | Nhóm chi tiết / thương hiệu / hoạt động con | Chữ theo mục 1.4, phải khớp sheet | `group` |
| 11 | `AI` | ✅ | Đánh dấu camp do công cụ tạo | Luôn đúng chữ `AI` | — (cố định) |

### 1.2 `objective` ↔ Campaign objective trên Meta ✅

Chỉ 6 giá trị. Thành phần `objective` trong tên **phải khớp** objective thực tế của campaign:

| Trong tên | Ô "Campaign objective" (Ads Manager) | Giá trị API |
|---|---|---|
| `Reach` | Awareness (Nhận biết) | `OUTCOME_AWARENESS` |
| `Engage` | Engagement (Tương tác) | `OUTCOME_ENGAGEMENT` |
| `Lead` | Leads (Khách hàng tiềm năng) | `OUTCOME_LEADS` |
| `Traffic` | Traffic (Lưu lượng truy cập) | `OUTCOME_TRAFFIC` |
| `App` | App promotion (Quảng bá ứng dụng) | `OUTCOME_APP_PROMOTION` |
| `Sales` | Sales (Doanh số) | `OUTCOME_SALES` |

Các giá trị `Video`, `Search`, `Pmax`, `Demand`, `GDN`, `Shopping`, `Local`, `Install`, `Community` trong Taxonomy
là của nền tảng khác, **không** dùng cho campaign Facebook.

### 1.3 `optimization` ✅

`optimization` **không dùng chung**. Giá trị hợp lệ phụ thuộc vào cặp **platform + objective**. Trên Facebook, nó ứng với
phần **Conversion → Performance goal** khi setup ad set (một số objective còn có Conversion location / Engagement type).
Thành phần `optimization` trong tên phải khớp performance goal thực của ad set (giá trị API `optimization_goal`).

> **Phạm vi tạo của agent** ([campaign.md](campaign.md) C7–C9): agent chỉ **tạo** camp `Reach` và `Engage` từ bài viết có sẵn.
> `Lead`, `Traffic`, `Sales`, `App` chỉ tạo **thủ công**. Quy ước tên trong mục này áp dụng cho **mọi** camp, kể cả camp tạo tay,
> để báo cáo ghép được với ngân sách. Với camp tạo tay, agent chỉ đề xuất tên và đối chiếu ngân sách.

**Nguyên tắc chọn giá trị hợp lệ (O1):** Meta cho phép set performance goal nào thì tên cho phép mã đó, kể cả khi
gần như không bao giờ dùng (ví dụ `Traffic` + `CPR`). Chỉ hạn chế khi **trùng khoá**: cùng một tên có thể ứng với hai
cách setup khác nhau (ví dụ cùng mã nhưng khác conversion location), khiến báo cáo không phân biệt được. Việc khuyên
nên set thế nào để tối ưu là **lớp quy tắc riêng** (cảnh báo / gợi ý), không chặn ở bước đặt tên.

**Nguyên tắc gộp mã (O2):** mã `optimization` ghi **bản chất kết quả**, không ghi mọi chi tiết setup. Các performance
goal **cùng bản chất** dùng chung một mã (ví dụ `Lead` gồm cả "Maximize number of leads" và "Maximize number of
conversion leads"). Đặt tên là một chuyện, chọn performance goal là chuyện khác: khi một mã ứng với nhiều goal mà
yêu cầu chưa nói rõ, **agent phải hỏi lại** người dùng muốn tối ưu theo goal cụ thể nào trước khi lập plan, không tự chọn.

**Bid không ảnh hưởng tên (O3):** chiến lược giá thầu (Highest volume, Cost per result goal, Bid cap, ROAS goal…) và
việc chạy có bid hay không bid **không liên quan** đến đặt tên. Hai camp cùng performance goal, một camp có bid, một camp
không bid, mang **cùng mã** `optimization`. Đổi bid (`bid_amount`, chiến lược giá thầu) **không** phải đổi tên. Lưu ý:
mã `ROAS` là goal tối ưu **giá trị** (`VALUE`), không phải chiến lược giá thầu "ROAS goal". Camp `Purchase` đặt cost
cap vẫn là `Purchase`. Quy tắc về bid nằm ở `adset.md`.

Danh sách đầy đủ trong Taxonomy (mọi nền tảng):
`CPR` `CPM` `AdLift` `ThruPlay` `2sView` `LDP` `CPC` `PPE` `CPA` `Mess` `Lead` `Purchase` `Event` `Remind`
`ProfileVisit` `ProfileLike` `Install` `ROAS` `StoreVisit` `6sView` `TrueView` `Follow` `ViewerRetention`
`Call` (mã mới, đã thêm vào Taxonomy ngày 15/12/2026) `StoreSet` (mã mới 28/12/2026, người dùng thêm vào Taxonomy).

#### 1.3.0 Mã chuyển đổi dùng chung: `CPA`, `Purchase`, `ROAS` ✅

Trên Meta, mọi loại chuyển đổi dùng **cùng goal** `OFFSITE_CONVERSIONS`. Thứ phân biệt là **sự kiện** đi kèm
(`promoted_object.custom_event_type`). Ba mã được định nghĩa theo goal **và** sự kiện, áp dụng cho mọi objective Facebook:

| Mã | Tối ưu gì | `optimization_goal` | Sự kiện (`custom_event_type`) | Kết quả báo cáo |
|---|---|---|---|---|
| `CPA` | Số chuyển đổi của sự kiện **khác Purchase** (Add to cart, View content, Complete registration, Initiate checkout…) | `OFFSITE_CONVERSIONS` | mọi sự kiện **trừ** `PURCHASE` | chi phí / sự kiện |
| `Purchase` | **Số đơn** mua | `OFFSITE_CONVERSIONS` | `PURCHASE` | chi phí / đơn |
| `ROAS` | **Giá trị** đơn mua | `VALUE` | `PURCHASE` | doanh thu / chi phí |

**Nơi xuất hiện** (theo O1: Meta cho set thì cho phép; chỉ hạn chế khi trùng khoá):

| objective | `CPA` | `Purchase` | `ROAS` | Lý do |
|---|---|---|---|---|
| `Reach` | ✗ | ✗ | ✗ | Awareness không có goal chuyển đổi |
| `Traffic` | ✗ | ✗ | ✗ | Traffic không có goal chuyển đổi |
| `Engage` | ✅ Website | 🟡 Website | ✗ | Engagement có "Maximize number of conversions" ở Website. `Purchase` chờ xác nhận Meta có cho chọn sự kiện Purchase trong Engagement; Engagement không có tối ưu giá trị |
| `Lead` | ✅ Website | 🟡 Website | ✗ | Leads có goal conversions ở Website. Sự kiện Lead / Complete registration trên website là `CPA`, không phải `Lead` (L2). `Purchase` chờ xác nhận Meta cho chọn sự kiện Purchase trong Leads |
| `Sales` | ✅ mọi location | ✅ mọi location | ✅ mọi location | Đủ cả ba; location không vào tên (O2, SL1–SL3) |
| `App` | ✅ App | ✅ App | ✅ App | Sự kiện trong app (SDK / app events). Location duy nhất là App nên không trùng khoá (AP2) |

Quy tắc:

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| CV1 | Định nghĩa theo sự kiện như bảng trên. `CPA` **không** được tối ưu sự kiện `PURCHASE`; `Purchase` **chỉ** tối ưu `PURCHASE`. Tối ưu giá trị luôn là `ROAS`, không phải `Purchase`. | ✅ policy.json |
| CV2 | Mỗi camp `CPA` chỉ tối ưu **một** sự kiện. Bảng plan phải hiện tên sự kiện để người duyệt thấy. | ✅ policy.json |
| CV3 | Báo cáo dòng `CPA` luôn kèm cột sự kiện (lấy từ ad set qua API); không cộng chi phí / kết quả của các sự kiện khác nhau. | Claude (báo cáo) |
| CV4 | **Trùng khoá theo location:** tên không ghi location, nên `CPA` / `Purchase` / `ROAS` mặc định **chỉ location Website**; riêng objective `App` là location App (1.3.5), objective `Sales` dùng mọi location (1.3.6, O2). Location khác dùng được khi phần của objective đó có quy tắc riêng. | ✅ policy.json |
| CV5 | Khi một sự kiện giữa phễu có dòng ngân sách riêng thường xuyên, có thể thêm mã riêng (ví dụ `ATC`) theo O1; tên cũ không bị ảnh hưởng. | Người dùng quyết |

#### 1.3.1 Facebook · `Reach` (Awareness) ✅

`Reach` là tên quen gọi của objective **Awareness**. Awareness cho phép 5 performance goal, và cả 5 đều có mã trong Taxonomy; riêng `REACH` có 2 mã theo location (`CPR`, `StoreSet`):

| `optimization` | Performance goal (Ads Manager) | `optimization_goal` (API) | Ghi chú |
|---|---|---|---|
| `CPR` | Maximize reach of ads | `REACH` | Location = Geographical area (vùng, tỉnh). Camp chạy bài video của agent |
| `StoreSet` | Maximize reach of ads, location = **Store sets** (Ads Manager hiện "Unique reach") | `REACH` | Trùng khoá với `CPR` (O1) nên có mã riêng: camp Reach target theo bộ cửa hàng (ví dụ StoreToanQuoc). **Tạo tay**, agent không tạo, không gắn bài ([campaign.md](campaign.md) C7); dòng ngân sách riêng, không tự phân bổ đầu tháng |
| `CPM` | Maximize number of impressions | `IMPRESSIONS` | |
| `AdLift` | Maximize ad recall lift | `AD_RECALL_LIFT` | |
| `ThruPlay` | Maximize ThruPlay views | `THRUPLAY` | Cần creative video |
| `2sView` | Maximize 2-second continuous video plays | `TWO_SECOND_CONTINUOUS_VIDEO_VIEWS` | Cần creative video |

Các giá trị còn lại của Taxonomy **không** hợp lệ với Facebook `Reach`, ví dụ `PPE`, `LDP`, `ROAS`,
`6sView` (TikTok), `TrueView` (Google).

#### 1.3.2 Facebook · `Engage` (Engagement) ✅

> Agent chỉ **tạo** camp `Engage` với 8 mã chạy từ bài viết có sẵn: `PPE` `ThruPlay` `2sView` `Mess` `Event` `Remind`
> `ProfileLike` `ProfileVisit`. Các mã `LDP` `CPC` `CPA` `Purchase` `Call` cần website / pixel / số điện thoại, **tạo thủ công**
> ([campaign.md](campaign.md) C7). Mọi mã trong bảng vẫn hợp lệ cho tên.

Phần Conversion của Engagement có ba tầng: **Conversion location → Engagement type → Performance goal**.
Tên **chỉ ghi performance goal**. Mỗi mã ứng với đúng một bộ location + type + goal theo bảng dưới (tra 1-1 trong
`policy.json`). Ad set setup lệch bảng thì bị chặn. Bid strategy, Frequency control, Value rules không thuộc tên
(xem `adset.md`).

| `optimization` | Conversion location | Engagement type | Performance goal | `optimization_goal` (API) | Ghi chú |
|---|---|---|---|---|---|
| `PPE` | On your ad | Post engagement | Maximize engagement with a post | `POST_ENGAGEMENT` | |
| `ThruPlay` | On your ad | Video plays | Maximize ThruPlay views | `THRUPLAY` | Cần creative video |
| `2sView` | On your ad | Video plays | Maximize 2-second continuous video plays | `TWO_SECOND_CONTINUOUS_VIDEO_VIEWS` | Cần creative video |
| `Event` | On your ad | Event responses | Maximize event responses | `EVENT_RESPONSES` | **Chỉ** chạy nhắc/phản hồi sự kiện trên Page (E1) |
| `Remind` | On your ad | Reminders set | Maximize reminders set | `REMINDERS_SET` | |
| `Mess` | Messaging apps | — | Maximize number of conversations | `CONVERSATIONS` | |
| `ProfileLike` | Facebook Page | — | Maximize Page likes | `PAGE_LIKES` | Thích / theo dõi Facebook Page |
| `ProfileVisit` | Instagram or Facebook profile | — | Maximize profile visits | `PROFILE_AND_PAGE_ENGAGEMENT` | Một goal chung cho FB và IG (E3) |
| `Call` | Calls | — | Maximize number of calls | `QUALITY_CALL` | Hiếm dùng |
| `LDP` | Website | — | Maximize number of landing page views | `LANDING_PAGE_VIEWS` | 🟡 soát nhãn Ads Manager. Cần pixel |
| `CPC` | Website | — | Maximize number of link clicks | `LINK_CLICKS` | 🟡 soát nhãn. Chỉ Website (E4) |
| `CPA` | Website | — | Maximize number of conversions | `OFFSITE_CONVERSIONS` + sự kiện ≠ Purchase | 🟡 soát nhãn. Định nghĩa ở 1.3.0 |
| `Purchase` | Website | — | Maximize number of conversions | `OFFSITE_CONVERSIONS` + `PURCHASE` | 🟡 chờ xác nhận Meta cho chọn sự kiện Purchase trong Engagement (1.3.0) |

Quy tắc riêng của `Engage`:

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| E1 | `Event` trong `Engage` **chỉ** là *event responses*: chạy nhắc / phản hồi sự kiện tạo trên Facebook Page. **Không** dùng `Event` cho conversion event của quảng cáo chuyển đổi (pixel / app event); conversion event trong `Engage` dùng `CPA` (location Website); mua hàng tối ưu theo giá trị dùng `Sales`. | ✅ policy.json |
| E2 | **Không có `Follow` trên Facebook.** Meta không có performance goal riêng cho lượt theo dõi, và không tách Follow của Facebook với Instagram. Muốn tăng theo dõi Facebook Page → `ProfileLike`; muốn tăng theo dõi Instagram → `ProfileVisit` rồi đo follower trong Insights. `Follow` để dành cho nền tảng khác (ví dụ TikTok). | ✅ policy.json |
| E3 | `ProfileVisit` dùng cùng một goal cho cả Facebook Page và Instagram profile. Đích đến (chỉ IG, chỉ FB, hay cả hai) **không** thể hiện trong tên, sẽ quy định ở `adset.md`. `PROFILE_VISIT` là goal của objective Traffic, không dùng ở `Engage`. | ✅ policy.json |
| E4 | **Trùng khoá theo location (theo O1).** Location **Website** được dùng: `LDP`, `CPC`, `CPA`. `Engage` + `LDP` không trùng `Traffic` + `LDP` vì `objective` trong tên khác nhau. Location **App** cũng có Link clicks và App events, trùng mã `CPC`/`CPA` với Website, mà tên không ghi location, nên `CPC`/`CPA` mặc định **chỉ đi với Website**; location App chưa dùng được với `Engage` cho tới khi có quy tắc riêng (ví dụ mã riêng). | ✅ policy.json |
| E5 | `CPR`, `CPM` không hợp lệ: Meta báo "Maximize reach and impression no longer available for Engagement". | ✅ policy.json |

`ThruPlay` và `2sView` xuất hiện ở cả `Reach` và `Engage` (ví dụ livestream). Mã `optimization` giống nhau, nhưng
thành phần `objective` trong tên khác nhau, nên tên vẫn phân biệt được.

#### 1.3.3 Facebook · `Traffic` ✅

> Chỉ tạo thủ công ([campaign.md](campaign.md) C8). Agent đề xuất tên, đọc báo cáo, bật/tắt, đổi ngân sách.

| `optimization` | Conversion location | Performance goal | `optimization_goal` (API) | Ghi chú |
|---|---|---|---|---|
| `LDP` | Website | Maximize number of landing page views | `LANDING_PAGE_VIEWS` | Cần pixel trên website. Đang dùng ở ngân sách T12/2026 (CDP Enfa) |
| `CPC` | Website | Maximize number of link clicks | `LINK_CLICKS` | |
| `CPR` | Website | Maximize daily unique reach | `REACH` | Meta cho set, hiếm dùng |
| `CPM` | Website | Maximize number of impressions | `IMPRESSIONS` | Meta cho set, hiếm dùng |
| `ProfileVisit` | Instagram or Facebook profile | Maximize profile visits | `PROFILE_VISIT` | Khác goal với `Engage` + `ProfileVisit` (`PROFILE_AND_PAGE_ENGAGEMENT`) |
| `Call` | Calls | Maximize number of calls | `QUALITY_CALL` | Hiếm dùng |

Quy tắc riêng của `Traffic`:

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| T1 | **Trùng khoá theo location.** Trong Traffic, Meta cho Link clicks / Daily unique reach / Impressions ở cả 3 location Website, App và Messaging apps. Tên không ghi location nên `CPC`, `CPR`, `CPM` mặc định **chỉ đi với Website**. Location **App** và **Messaging apps** chưa dùng được với Traffic. Khi cần, phải thêm quy tắc (ví dụ mã riêng) trước. | ✅ policy.json |
| T2 | `ProfileVisit` và `Call` có ở cả `Engage` và `Traffic`. Thành phần `objective` trong tên khác nhau nên không trùng khoá; cả hai đều hợp lệ. | ✅ policy.json |
| T3 | Các mã khác của Taxonomy không có performance goal tương ứng trong Traffic: `PPE`, `ThruPlay`, `2sView`, `Mess`, `Lead`, `CPA`, `Purchase`, `ROAS`, `Event`, `Remind`, `ProfileLike`, `Install`, `AdLift`, và các mã của nền tảng khác. | ✅ policy.json |

#### 1.3.4 Facebook · `Lead` (Leads) ✅

> **Agent không tạo camp `Lead`** ([campaign.md](campaign.md) C8). Camp Lead cần tạo form và có rất nhiều tuỳ chọn nhỏ,
> nên chỉ setup **thủ công**. Quy ước tên dưới đây vẫn áp dụng cho camp tạo tay, để báo cáo ghép được với ngân sách;
> agent chỉ đề xuất tên và đối chiếu ngân sách.

Conversion location trên Ads Manager (đã đối chiếu ảnh chụp 15/12/2026): **Single**: Instagram live video, Website,
Instant forms, Messenger, Instagram, WhatsApp, Calls, App. **Multiple**: Website and instant forms, Website and calls,
Instant forms and Messenger. Performance goal của từng location chưa đối chiếu.

| `optimization` | Conversion location | Performance goal | `optimization_goal` (API) | Ghi chú |
|---|---|---|---|---|
| `Lead` | Instant forms | Maximize number of leads | `LEAD_GENERATION` | Một mã, hai goal (O2). **Phải hỏi** goal nào (L1) |
| `Lead` | Instant forms | Maximize number of conversion leads | `QUALITY_LEAD` | Cần gửi trạng thái lead từ CRM về Meta (Conversions API) |
| `CPA` | Website | Maximize number of conversions | `OFFSITE_CONVERSIONS` + sự kiện ≠ Purchase | Gồm sự kiện Lead, Complete registration trên website (L2, 1.3.0) |
| `Purchase` | Website | Maximize number of conversions | `OFFSITE_CONVERSIONS` + `PURCHASE` | 🟡 chờ xác nhận Meta cho chọn sự kiện Purchase trong Leads |
| `Call` | Calls | Maximize number of calls | `QUALITY_CALL` | Hiếm dùng |
| `Mess` | Messenger, Instagram, WhatsApp | Maximize number of leads (qua hội thoại) | `LEAD_GENERATION` | Lead thu qua tin nhắn, cả 3 kênh (L5, O2) |

Quy tắc riêng của `Lead`:

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| L1 | `Lead` gồm hai goal cùng bản chất (O2). Nếu yêu cầu chưa nói rõ, agent **hỏi lại** muốn tối ưu "số lead" (`LEAD_GENERATION`) hay "lead chuyển đổi" (`QUALITY_LEAD`). Bảng plan phải hiện goal đã chọn. | ✅ policy.json (bắt khai báo goal) |
| L2 | `Lead` chỉ đi với location **Instant forms**. Lead thu trên **website** (sự kiện Lead / Complete registration) dùng `CPA`, vì cùng mã `Lead` ở hai location sẽ trùng khoá. Báo cáo vẫn thấy sự kiện Lead nhờ CV3. | ✅ policy.json |
| L3 | Location **App**, **Instagram live video** và các location gộp (Website and instant forms, Website and calls, Instant forms and Messenger) hiếm dùng, chưa có mã: kết quả cộng từ nhiều nguồn, trùng khoá với các mã đơn. Cần thì thêm quy tắc trước. | ✅ policy.json |
| L5 | `Mess` trong `Lead` là **số lead thu qua hội thoại** (`LEAD_GENERATION`, location Messenger, Instagram hoặc WhatsApp; kênh cụ thể không vào tên); trong `Engage` là **số cuộc trò chuyện** (`CONVERSATIONS`). Hai tên `Lead|…|Mess` và `Engage|…|Mess` khác `objective` nên không trùng khoá, mỗi tên đều rõ nghĩa. Báo cáo không cộng kết quả `Mess` giữa hai objective. | ✅ policy.json |
| L4 | `CPR`, `CPM`, `PPE`, `ThruPlay`, `2sView`, `LDP`, `CPC`, `ROAS`, `Event`, `Remind`, `ProfileLike`, `ProfileVisit`, `Install`, `AdLift`, `Follow` không có goal tương ứng trong Leads. | ✅ policy.json |

#### 1.3.5 Facebook · `App` (App promotion) ✅

> Chỉ tạo thủ công ([campaign.md](campaign.md) C8). Quy ước tên dùng cho báo cáo và lệnh `audit`. Nhãn Ads Manager chưa
> đối chiếu ảnh chụp; ngân sách tháng 12/2026 chưa có dòng `App`.

Conversion location luôn là **App**. Áp dụng cho cả App promotion thường và Advantage+ app campaign.

| `optimization` | Performance goal | `optimization_goal` (API) | Ghi chú |
|---|---|---|---|
| `Install` | Maximize number of app installs | `APP_INSTALLS` | Một mã, hai goal (O2, AP1) |
| `Install` | Maximize number of app installs with an app event | `APP_INSTALLS_AND_OFFSITE_CONVERSIONS` | Cài app, ưu tiên người có khả năng làm sự kiện |
| `CPA` | Maximize number of app events | `OFFSITE_CONVERSIONS` + sự kiện app ≠ Purchase | Theo 1.3.0 (CV1–CV3), gồm camp re-engagement người đã cài |
| `Purchase` | Maximize number of app events (Purchase) | `OFFSITE_CONVERSIONS` + `PURCHASE` | Theo 1.3.0 |
| `ROAS` | Maximize value of conversions | `VALUE` + `PURCHASE` | Theo 1.3.0 |
| `CPC` | Maximize number of link clicks | `LINK_CLICKS` | Meta cho set, hiếm dùng (O1) |

Quy tắc riêng của `App`:

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| AP1 | `Install` gồm hai goal cùng bản chất là **lượt cài** (O2). Người tạo tay tự chọn; lệnh `audit` chấp nhận cả hai. | ✅ policy.json |
| AP2 | Location duy nhất là App nên `CPA` / `Purchase` / `ROAS` / `CPC` của `App` không trùng khoá với các mã cùng tên ở Website của objective khác: `objective` trong tên đã khác. | ✅ policy.json |
| AP3 | `Install` **chỉ** dùng cho objective `App`. | ✅ policy.json |
| AP4 | Các mã khác không có goal tương ứng trong App promotion: `CPR`, `CPM`, `AdLift`, `ThruPlay`, `2sView`, `LDP`, `PPE`, `Mess`, `Lead`, `Event`, `Remind`, `ProfileVisit`, `ProfileLike`, `Call`, `Follow`. | ✅ policy.json |

#### 1.3.6 Facebook · `Sales` ✅

> Chỉ tạo thủ công ([campaign.md](campaign.md) C8). Quy ước tên dùng cho báo cáo và lệnh `audit`.
> Nhãn Ads Manager chưa đối chiếu ảnh chụp. Ngân sách tháng 12/2026: mọi dòng `Sales` Facebook là `ROAS`.

Quy tắc gọn: **tối ưu giá trị → `ROAS`; còn lại liên quan mua hàng → `Purchase`; chuyển đổi không phải mua hàng → `CPA`.**
Location **không** vào tên (O2): mua hàng là mua hàng, dù đơn đến từ web, app, cửa hàng hay tin nhắn.

| `optimization` | Conversion location | Performance goal | `optimization_goal` (API) |
|---|---|---|---|
| `ROAS` | Website, App, Website and app, Website and in-store | Maximize value of conversions | `VALUE` + `PURCHASE` |
| `Purchase` | Website, App, Website and app, Website and in-store | Maximize number of conversions (sự kiện Purchase) | `OFFSITE_CONVERSIONS` + `PURCHASE` |
| `Purchase` | Messaging apps (Messenger, Instagram, WhatsApp) | Maximize number of purchases through messaging | goal mua qua tin nhắn (mã API chưa xác minh) |
| `CPA` | Website, App, Website and app | Maximize number of conversions (sự kiện ≠ Purchase) | `OFFSITE_CONVERSIONS` + sự kiện khác |
| `LDP` `CPC` `CPM` `CPR` | Website (và location có goal tương ứng) | Landing page views / Link clicks / Impressions / Daily unique reach | `LANDING_PAGE_VIEWS` / `LINK_CLICKS` / `IMPRESSIONS` / `REACH` |
| `Mess` | Messaging apps | Maximize number of conversations | `CONVERSATIONS` |
| `Call` | Calls | Maximize number of calls | `QUALITY_CALL` |

Quy tắc riêng của `Sales`:

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| SL1 | Mọi camp **tối ưu giá trị** (`VALUE`) là `ROAS`, ở bất kỳ location nào. | ✅ policy.json |
| SL2 | Mọi camp **tối ưu mua hàng theo số lượng** là `Purchase`: sự kiện Purchase ở Website / App / Website and app / Website and in-store, và mua hàng qua tin nhắn. Location không vào tên; `audit` đọc location thật để tách khi cần. | ✅ policy.json |
| SL3 | Chuyển đổi **không phải mua hàng** (Add to cart, View content, Initiate checkout, Complete registration…) là `CPA`, theo CV1–CV3. | ✅ policy.json |
| SL4 | `LDP` `CPC` `CPM` `CPR` `Mess` `Call`: Meta cho set, hiếm dùng; giữ mã riêng theo O1, không gộp vào `CPA` (vì không phải goal chuyển đổi). | ✅ policy.json |
| SL5 | Không vào tên: bật catalog (Advantage+ catalog ads), Advantage+ sales campaign hay manual, bid strategy (O3), attribution. | — |
| SL6 | `Install`, `Lead`, `PPE`, `ThruPlay`, `2sView`, `AdLift`, `Event`, `Remind`, `ProfileLike`, `ProfileVisit`, `Follow` không hợp lệ với `Sales`. | ✅ policy.json |

### 1.4 `track`, `pillar`, `group` (đã chốt cấu trúc phân cấp ✅ · danh sách giá trị 🟡)

**Phân cấp ✅.** Ba thành phần là ba tầng từ lớn đến nhỏ: **`track` > `pillar` > `group`**.

| Tầng | Ý nghĩa | Ví dụ |
|---|---|---|
| `track` | Lớn nhất: **loại hoạt động** chiến dịch phục vụ | `Category` = chạy cho ngành hàng; `Local` = chạy cho khu vực / Page; `Funnel` = phễu mua hàng |
| `pillar` | Nhánh trong `track` | `Category\|SuaBot`, `Local\|HoChiMinh`, `Funnel\|BimTa` |
| `group` | Chiến dịch nhỏ hơn trong `pillar` | `Local\|HoChiMinh\|AnDam`, `Funnel\|SuaBot\|Aptamil`, `Category\|BimTa\|Livestream` |

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| TG1 | **Mọi chiến dịch đều có đủ 3 thành phần** `track`, `pillar`, `group`, không bỏ trống. | ✅ policy.json |
| TG2 | **`pillar` và `group` được trùng nhau** khi không còn gì nhỏ hơn để ghi (`Category\|BimTa\|BimTa`, `HeroSKU\|Meiji\|Meiji`). Đây là cách ghi đúng, không phải lỗi, không cần sửa. | ✅ |
| TG3 | Với `track = Category`, `pillar` / `group` **không thừa** so với `category_level_1`: ngành cấp 1 có thể chia thành nhiều chiến dịch nhỏ hơn. Ví dụ `Nutrition` có cả `SuaBot`, `SuaNuoc`, `AnDam`, `Vitamin`; `Diaper` chỉ có `BimTa`. | — |

**Danh sách `track` hiện có** (giới hạn nhưng **không đóng**: được thêm `track` mới, miễn khớp dòng ngân sách; agent ghi chú cho người dùng khi gặp `track` chưa có trong bảng):

| `track` | Loại hoạt động | Người dùng thường gọi là… |
|---|---|---|
| `Category` | Chạy cho **ngành hàng** | "chiến dịch ngành hàng", "camp ngành", "camp sữa bột / bỉm…" |
| `Local` | Chạy cho **khu vực / Page địa phương** | "camp khu vực", "camp Page Hải Dương", "camp HCM" |
| `HeroSKU` | Đẩy **sản phẩm / thương hiệu chủ lực** | "hero SKU", "camp Meiji / Hoppi" |
| `Funnel` | **Phễu mua hàng** (Shopping Funnel) | "camp phễu", "shopping funnel", "camp bán hàng theo hãng" |
| `Opening` | **Khai trương** cửa hàng | "camp khai trương" |
| `Birthday` | **Sinh nhật** cửa hàng / khu vực | "camp sinh nhật" |
| `Activation` | **Hoạt náo** tại điểm bán | "camp hoạt náo" |
| `Promotion` | **Khuyến mãi / sự kiện** (Black Friday…) | "camp khuyến mãi", "camp Black Friday" |
| `Awareness` | **Nhận diện thương hiệu** hệ thống | "camp nhận diện", "brand" |
| _tên nhà cung cấp_ (`Nestle`, `Enfa`…) | **Chỉ với `budget_group = SUP`**: chương trình do nhà cung cấp tài trợ (TG6) | "camp Nestle", "camp NCC", "CTKM Nan", "CDP Enfa" |

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| TG4 | **Tìm chiến dịch theo `track`.** Khi người dùng nói tới một loại chiến dịch (báo cáo, bật/tắt, đổi ngân sách, tạo mới), agent xác định đối tượng bằng thành phần `track` trong tên, theo bảng trên. Ví dụ "chạy / tắt / báo cáo chiến dịch ngành hàng" → chỉ các camp có `track = Category`; "camp ngành sữa bột" → `track = Category` và `pillar = SuaBot`. Không đoán theo chữ tự do trong tên hay theo objective. Nếu câu nói khớp nhiều `track` hoặc không khớp `track` nào thì hỏi lại, và luôn liệt kê danh sách camp tìm được trong bảng plan để người dùng soát. | Claude + người duyệt |
| TG6 | **`budget_group = SUP` → `track` luôn là tên nhà cung cấp theo quy ước nội bộ của KidsPlaza** (không bắt buộc đúng tên pháp nhân; ví dụ `Nestle`, `Enfa`), **không** phải tên chương trình. Một nhà cung cấp luôn dùng **đúng một** tên, giữ nguyên qua các tháng; tên mới thì agent ghi chú cho người dùng. Lý do: nhà cung cấp yêu cầu nghiệm thu, khi hoàn trả ngân sách phải báo cáo **theo nhà cung cấp**, nên báo cáo gom theo `track`. Ví dụ CTKM sữa Nan và sữa Nutren đều của Nestlé → `track = Nestle`, `pillar` = từng chương trình: `SUP\|…\|Nestle\|CTKMNestleNanT112026\|…` và `SUP\|…\|Nestle\|CTKMNestleNutrenT112026\|…`. `group` = hoạt động con (minigame…) hoặc lặp lại `pillar` (TG2). | Claude + người duyệt |
| TG7 | Với SUP, `pillar` được ghi **đợt nghiệm thu** dạng `T{MM}{YYYY}` ở cuối (`CTKMNestleNanT112026`, `CDPEnfaT122026`), vì mỗi đợt là một lần nghiệm thu riêng. | Claude + người duyệt |
| TG8 | Tên nhà cung cấp làm `track` **chỉ** dùng cho SUP. Chiến dịch không phải SUP nhắc tới thương hiệu thì để thương hiệu ở `pillar` / `group` (ví dụ `HeroSKU\|Meiji\|Meiji`, `Funnel\|SuaBot\|Aptamil`). | Claude + người duyệt |
| TG5 | `track` mới (chưa có trong bảng): **không chặn**, miễn khớp dòng ngân sách và đúng quy tắc chữ. Agent ghi chú cho người dùng để bổ sung vào bảng. | Claude |

**`pillar` theo từng `track`.** Không phải `track` nào cũng có `pillar` cố định. Chốt lần lượt, bắt đầu từ các `track` cố định:

| `track` | `pillar` | Trạng thái |
|---|---|---|
| `Category` | **Cố định**: ngành hàng cấp 2, bảng dưới | ✅ |
| SUP (tên nhà cung cấp) | Không cố định: theo từng chương trình (TG6, TG7) | ✅ |
| `HeroSKU` | Không cố định: theo dòng `track = HeroSKU` của bảng ngân sách tháng đó, `pillar` và `group` thường là tên sản phẩm / thương hiệu (`HeroSKU|Hoppi|Hoppi`, campaign.md C26) | ✅ |
| `Local` | Page tỉnh (campaign.md C28): `pillar` = tên tỉnh viết liền (`HaiPhong`, `HaiDuong`, `BinhDuong`, `BacNinh`, `QuangNinh`, `NamDinh`, `DongNai`), `group` lặp lại `pillar` (Live: `Livestream`); `category_level_1` = `All` (Reach, Engage Post) hoặc `Other` (Engage Live). Ví dụ `Engage\|KIDS\|NOR\|All\|2026\|Dec\|PPE\|Local\|HaiPhong\|HaiPhong`. **Riêng Page Hồ Chí Minh** (campaign.md C28 e): `pillar` = `HoChiMinh`, chia theo ngành: `category_level_1` = ngành cấp 1, `group` = ngành cấp 2 (theo TG9), ví dụ `Reach\|KIDS\|SOU\|Nutrition\|2027\|Jan\|CPR\|Local\|HoChiMinh\|SuaBot` | ✅ |
| `Promotion` | Không cố định: theo dòng `track = Promotion` của bảng ngân sách tháng đó, `pillar` và `group` đúng như dòng (campaign.md C30) | ✅ |
| `Funnel`, `Opening`, `Birthday`, `Activation`, `Awareness` | Chưa chốt | 🟡 |

`pillar` của `track = Category`:

| `category_level_1` | `pillar` |
|---|---|
| `Prenatal` | `MeBau` |
| `Nutrition` | `SuaBot` `SuaNuoc` `AnDam` `Vitamin` |
| `Diaper` | `BimTa` |
| `Infant` | `DoSoSinh` `GiatXa` |
| `Gear` | `DoDung` |
| `Fashion` | `ThoiTrang` |

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| TG9 | `track = Category` → `pillar` thuộc bảng trên và đúng `category_level_1` tương ứng. Ngành cấp 2 chưa có trong bảng thì agent hỏi lại, không tự đặt. | ⏳ policy.json |
| TG10 | Bộ chiến dịch `Category` **cố định trong tháng và chỉ chạy cho tháng đó** ([campaign.md](campaign.md) C17). Có bài viết mới thì thêm ad set / ad vào campaign đã có của hạng mục đó; chỉ tạo campaign mới khi hạng mục **chưa có** campaign ([adset.md](adset.md) mục Thêm bài mới). | Claude + người duyệt |
| TG11 | `track = Category` → **mặc định `group` = `pillar`** (`Category\|SuaBot\|SuaBot`). Agent dùng luôn, không cần hỏi. | ⏳ policy.json |
| TG12 | Ngoại lệ của TG11: người dùng nêu một **hoạt động riêng** (ví dụ "set up 1 camp livestream ngành hàng") → `group` = tên hoạt động (`Category\|BimTa\|Livestream`). Agent **gợi ý lại tên đầy đủ và chờ người dùng xác nhận**, không tự đặt. Chưa nói rõ ngành nào thì hỏi ngành trong cùng lần gợi ý. Tên vẫn phải khớp dòng ngân sách (N7); chưa có dòng khớp thì báo. | Claude + người duyệt |

**Quy tắc chữ** (áp cho cả 3 thành phần):

- **Không dấu, không dấu cách, không ký tự đặc biệt**. Chỉ gồm chữ cái `A-Z a-z` và chữ số `0-9`.
- Viết **PascalCase**: viết hoa chữ đầu mỗi từ (`HoChiMinh`, `BeDenLaTang`, `So10ChoCoDienHanoi`).
- **Phải trùng khớp từng ký tự** với ô tương ứng của dòng ngân sách, phân biệt hoa thường.
- Giá trị đã dùng trong tháng 12/2026 (tham khảo):
  - `track`: `Category` `Awareness` `Local` `HeroSKU` `Promotion` `Funnel` `Activation` `Opening` `Birthday` `Enfa`
  - `pillar` / `group`: tên ngành (`SuaBot`, `BimTa`…), khu vực (`HoChiMinh`, `HaiPhong`…), thương hiệu (`Moony`, `Meiji`…),
    sự kiện (`So10ChoCoDienHanoi`, `CDPEnfaT122026`…), hoạt động (`Livestream`, `Promotion`, `MinigameZalo`…)

### 1.5 Quy tắc chung

| # | Quy tắc | Trạng thái |
|---|---|---|
| N1 | Đúng 10 thành phần dữ liệu, cả camp agent tạo lẫn camp tạo tay. Đúng thứ tự, ngăn bằng `|`, không dấu cách quanh `|`. | ✅ |
| N2 | Không tiền tố trước `objective`, không gì sau `group`: không `[AI]`, không `|AI`. Tag AI chỉ ở tên ad (mục 3). | ✅ |
| N3 | ~~Không thành phần dữ liệu nào bắt đầu bằng `AI`~~. Bỏ ngày 2026-12-22 vì campaign không còn đuôi `|AI`. | – |
| N4 | `objective` thuộc 6 giá trị ở bảng 1.2 và khớp objective thực của campaign. | ✅ |
| N5 | Giá trị phân biệt hoa thường, viết **đúng như Taxonomy / sheet** (`Engage`, không viết `engage` hay `ENGAGE`). | 🟡 |
| N6 | Không thành phần nào được rỗng hoặc chứa `|`. | ✅ |
| N7 | Mỗi tên campaign ứng với **đúng một dòng** `platform = Facebook` trong tab ngân sách. Lúc tạo, dòng đó khớp **mọi** thành phần, trong tab của tháng ghi ở `year`/`month` (Y5). Không có dòng khớp thì không được tạo campaign. Phải thêm dòng vào ngân sách trước. | 🟡 |
| N8 | Thành phần `category_level_1` là bắt buộc: có dòng ngân sách chỉ khác nhau ở thành phần này. | ✅ |
| N9 | Không thêm hậu tố tự do (`Copy`, `test`, `new`, `v2`, ngày…) ở bất cứ đâu trong tên campaign / ad set. Tên ad không áp quy tắc này (mục 3). | 🟡 |
| N10 | Không đổi tên campaign đã có chi tiêu, trừ khi sửa lỗi. Lý do phải ghi trong plan. | 🟡 |
| N11 | `budget_group` theo mục A.1 (B1–B4), kể cả điều kiện `FES` chỉ tháng 08–11. | ✅ |
| N12 | `region` theo mục A.2 (R1–R5): `STORE` + `NAT` phải hỏi lại; không tự dùng mã vùng mới. | ✅ |
| N13 | `category_level_1` theo mục A.3 (K1–K3): 8 giá trị, chép nguyên từ dòng ngân sách. | ✅ |
| N14 | **Campaign không gắn tag AI** (đổi ngày 2026-12-22, trước đây camp agent tạo có đuôi `|AI`). Camp agent tạo và camp tạo tay cùng một dạng tên; muốn biết phần nào do agent làm thì xem ad có tiền tố `[AI] `. | ✅ |
| N15 | **Các camp `Category` chung một dòng ngân sách dùng cùng tên** (10 thành phần giống nhau). Không thêm chữ để phân biệt; khác biệt như store location xem ở ad set. Khi thao tác, agent xác định camp bằng **ID**; có nhiều camp trùng tên thì liệt kê kèm ID và hỏi người dùng chọn. | ✅ |

### 1.6 Ví dụ (theo ngân sách tháng 12/2026)

Camp agent tạo và camp tạo tay cùng một dạng tên, không có tag AI (N14).

| Dòng ngân sách | Tên campaign |
|---|---|
| 02. Ngành hàng Sữa bột · Facebook · Engage · PPE | `Engage|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot` |
| 11. Khu vực HCM · SuaBot · Facebook · Reach · CPR | `Reach|KIDS|SOU|Nutrition|2026|Dec|CPR|Local|HoChiMinh|SuaBot` |
| 25. Shopping Funnel · Moony · Facebook · Sales · ROAS | `Sales|KIDS|NAT|Diaper|2026|Dec|ROAS|Funnel|BimTa|Moony` |
| Matilia (Prenatal) · Facebook · Sales · ROAS | `Sales|KIDS|NAT|Prenatal|2026|Dec|ROAS|Funnel|MeBau|Matilia` |
| Matilia (Infant) · Facebook · Sales · ROAS | `Sales|KIDS|NAT|Infant|2026|Dec|ROAS|Funnel|MeBau|Matilia` |
| 30. Khai trương số 10 · Livestream · ThruPlay | `Engage|STORE|NOR|Other|2026|Dec|ThruPlay|Opening|So10ChoCoDienHanoi|Livestream` |
| 31. Sinh nhật HP · Lead | `Lead|STORE|NOR|Other|2026|Dec|Lead|Birthday|HaiPhong|HaiPhong` |
| CDP Enfa T12 · Traffic · LDP | `Traffic|SUP|NAT|Nutrition|2026|Dec|LDP|Enfa|CDPEnfaT122026|CDPEnfaT122026` |

Ví dụ **sai**:

```
[AI] Engage|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot        ← tag [AI] chỉ đặt ở tên ad (mục 3), không ở campaign
Engage|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot|AI          ← campaign không gắn đuôi |AI, kể cả camp agent tạo (N2)
Engage | KIDS | NAT | Nutrition | 2026 | 12 | PPE | Category | SuaBot | SuaBot   ← có dấu cách quanh |
Engagement|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot      ← objective không thuộc 6 giá trị
Video|KIDS|NAT|Nutrition|2026|Dec|TrueView|Category|SuaBot|SuaBot       ← objective của nền tảng khác
Engage|KIDS|NAT|2026|Dec|PPE|Category|SuaBot|SuaBot                     ← thiếu category_level_1
Engage|KIDS|NAT|Nutrition|2026|12|PPE|Category|SuaBot|SuaBot           ← month phải là Dec, không viết số (Y1)
Engage|KIDS|NAT|Nutrition|2026|December|PPE|Category|SuaBot|SuaBot     ← month chỉ 3 chữ cái: Dec (Y1)
Engage|KIDS|NAT|Nutrition|2026|2026-12|PPE|Category|SuaBot|SuaBot      ← month sai định dạng
Engage|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|Sữa Bột|SuaBot          ← có dấu, có dấu cách
Engage|Kids|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot          ← budget_group phải viết IN HOA (B1)
Engage|FES|NAT|Other|2026|Dec|PPE|Festival|Festival|Festival           ← FES chỉ tháng 08–11 (B2)
Engage|MKT|NAT|Other|2026|Dec|PPE|Category|SuaBot|SuaBot              ← budget_group không thuộc 7 giá trị (B1)
Engage|KIDS|CEN|Nutrition|2026|Dec|PPE|Local|DaNang|SuaBot             ← mã vùng mới chưa có trong quy tắc, phải hỏi (R4)
Engage|KIDS|Nor|Nutrition|2026|Dec|PPE|Local|HaiPhong|SuaBot           ← region phải viết IN HOA (R1)
Engage|KIDS|NAT|Milk|2026|Dec|PPE|Category|SuaBot|SuaBot               ← category_level_1 không thuộc 8 giá trị (K1)
Engage|KIDS|NAT|nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot          ← sai chữ hoa/thường (K1)
Reach|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot           ← Reach không có performance goal PPE (1.3.1)
Reach|KIDS|NAT|Nutrition|2026|Dec|6sView|Category|SuaBot|SuaBot        ← 6sView là của TikTok; Facebook dùng 2sView/ThruPlay (1.3.1)
Engage|KIDS|NAT|Nutrition|2026|Dec|CPR|Category|SuaBot|SuaBot          ← Engagement không còn tối ưu reach/impression (E5)
Engage|KIDS|NAT|Other|2026|Dec|Follow|Category|Fanpage|Fanpage         ← Facebook không có goal Follow; dùng ProfileLike / ProfileVisit (E2)
Sales|KIDS|NAT|Diaper|2026|Dec|Event|Funnel|BimTa|Moony               ← Event chỉ là phản hồi sự kiện Page trong Engage; conversion dùng CPA/Purchase (E1)
Engage|KIDS|NAT|Nutrition|2026|Dec|Install|Category|SuaBot|SuaBot      ← Install thuộc objective App, Engage không có goal cài app (E4)
Traffic|KIDS|NAT|Nutrition|2026|Dec|PPE|Category|SuaBot|SuaBot         ← Traffic không có goal post engagement (T3)
Sales|ECOM|NAT|All|2026|Dec|Install|Funnel|App|App                       ← Install chỉ dùng cho objective App (AP3)
Lead|KIDS|NAT|Prenatal|2026|Dec|QualityLead|Category|MeBau|MeBau       ← conversion leads vẫn là Lead (O2, L1)
```

Ví dụ **phải hỏi lại** (không sai cú pháp, nhưng chưa được làm ngay):

```
Engage|STORE|NAT|Other|2026|Dec|PPE|Opening|KhaiTruongMoi|KhaiTruongMoi   ← STORE chạy toàn quốc (R3)
```

### 1.7 Dùng tên trong báo cáo

1. Tên campaign không cho biết camp do ai tạo. Muốn biết phần nào agent làm thì xem ad có tiền tố `[AI] ` (mục 3). Tên cũ lỡ có đuôi `|AI` thì bỏ đuôi này trước khi tách.
2. Tách phần còn lại theo `|` thành đúng 10 cột, trùng tên với cột của file ngân sách. Khác 10 cột là tên sai quy ước.
3. Ghép với dòng ngân sách theo `objective, budget_group, region, category_level_1, optimization, track, pillar, group`
   và `platform = Facebook`, trong **tab của tháng phát sinh chi tiêu**. **Không** ghép theo `year`/`month` trong tên,
   vì camp chạy vắt tháng có chi tiêu ở nhiều tab. Riêng `Category` không chạy vắt tháng: chi tiêu ngoài tháng ghi trong tên là bất thường, phải báo.

Kết quả cho ra: **ngân sách tháng, đã chi, % đã chi so với % thời gian đã trôi qua** của từng dòng.
Tên nào không đúng cấu trúc hoặc không khớp dòng ngân sách nào sẽ bị báo **"tên sai quy ước"**.

### 1.8 `year`, `month` ✅

`year` và `month` ghi **tháng bắt đầu chạy** của chiến dịch, theo giờ Asia/Saigon, không phải tháng set camp.

`month` viết bằng **tên tháng tiếng Anh, 3 chữ cái, viết hoa chữ đầu**:

| 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `Jan` | `Feb` | `Mar` | `Apr` | `May` | `Jun` | `Jul` | `Aug` | `Sep` | `Oct` | `Nov` | `Dec` |

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| Y1 | `year` = năm bắt đầu chạy, 4 chữ số (`2026`). `month` = tháng bắt đầu chạy, đúng 12 giá trị trên, phân biệt hoa thường. Không viết số (`12`), không viết đầy đủ (`December`). | ⏳ policy.json |
| Y2 | Tháng bắt đầu chạy là tháng (giờ VN) của `start_time` **sớm nhất** trong các ad set của campaign. Không đặt `start_time`, hoặc `start_time` đã qua, thì tính là lúc `apply`; khi đó nếu apply sang tháng khác với tên trong plan thì phải lập plan mới. | ⏳ policy.json |
| Y3 | Camp `Category` không chạy vắt tháng ([campaign.md](campaign.md) C17). Camp khác nếu chạy vắt tháng thì **giữ nguyên** tên theo tháng bắt đầu (N10). | Claude + người duyệt |
| Y4 | Campaign tạo bằng cách nhân bản mang tháng bắt đầu chạy của **bản sao**, không theo bản gốc. | ⏳ policy.json |
| Y5 | Lúc tạo, `year` / `month` trong tên phải trùng tháng của **tab ngân sách** dùng để đối chiếu: `2026|Dec` ↔ `m122026`. | ⏳ policy.json |

Ví dụ set trước camp cho tháng sau (cách làm chuẩn vào cuối tháng):

| | Giá trị |
|---|---|
| Ngày set (apply) | 28/12/2026 |
| `start_time` của ad set | 01/01/2027 00:00 (giờ VN) |
| Tên campaign | `Engage|KIDS|NAT|Nutrition|2027|Jan|PPE|Category|SuaBot|SuaBot` |
| Dòng ngân sách đối chiếu | tab **`m012027`** |

## 2. Ad set Facebook 🟡

Ví dụ (theo mã mới; ad set thật cũ ghi `VN|…` hoặc `NAT|…`): `VIE|All|2244|Broad|Video|PRM|Catalog|PWD|BellamyOrganicGuard`. 9 thành phần, ngăn bằng `|`.

| # | Tên (cột trong `etl-facebook-ads`) | Ví dụ | Ý nghĩa | Trạng thái |
|---|---|---|---|---|
| 1 | `location` | `VIE` | Nơi ad set chạy: cả vùng, một miền hoặc một tỉnh; mã 3 ký tự; cả vùng ghi `VIE`, miền dùng chung mã với `region` của campaign (AS3) | ✅ |
| 2 | `gender` | `All` | Giới tính: `All`, `Female`, `Male` (AS4) | ✅ |
| 3 | `age` | `2244` | Tuổi đầu và tuổi cuối viết liền: `2244`, `1835` (AS4) | ✅ |
| 4 | `audience` | `Broad` | Đối tượng rộng, không chọn sở thích hay tệp; mặc định của agent (AS6) | ✅ |
| 5 | `format` | `Video` | Định dạng quảng cáo của ad set; agent chỉ xử lý `Post` (ảnh, album, chỉ có chữ), `Video` (video, reel) và `Live` (ad set của camp Livestream, campaign.md C27) (AS5) | ✅ |
| 6 | `strategy` | `PRM` | Loại thời hạn của bài viết: `AWO` hoặc `PRM` (AS1) | ✅ |
| 7 | `angle` | `Catalog` | Góc nội dung của bài: `Catalog`, `Acquisition`, `Announcement` (AS7) | ✅ |
| 8 | `content` | `PWD` | Chi tiết hơn `angle`. Với `Catalog`: mã nhóm sản phẩm cấp 3, 3 chữ cái (AS8); với `Announcement`, `Acquisition`: `Other` (AS10, AS12) | ✅ |
| 9 | `type` | `BellamyOrganicGuard` | Chi tiết nhất. Với `Catalog`: tên nhãn (AS9); với `Announcement`: `HotDeal`, `Gift`, `Minigame` (AS11); với `Acquisition`: `Participants`, `Employee` (AS13) | ✅ |

| # | Quy tắc | Máy kiểm tra? |
|---|---|---|
| AS1 | Thành phần 6 chỉ có 2 giá trị, là **nhãn nội dung của ad trong ad set, tính toàn cục**, không phải một bước của quy trình setup. **`AWO`** (always on): bài không khuyến mại, không giới hạn thời gian, **chạy lại được cho các tháng sau**. **`PRM`** (promotion): bài có nội dung khuyến mại hoặc giới hạn thời gian chạy. `PRM` có 2 loại: **(a)** chỉ đúng trong tháng đó, trùng thời gian chạy của cả campaign; **(b)** có ngày kết thúc **trước** thời gian chạy của cả campaign (vd. chỉ cuối tuần, một khoảng ngày). | ⏳ policy.json |
| AS2 | Bài `PRM` mặc định là loại (a) ở AS1: không đặt `end_time` ([adset.md](adset.md) S17), **không hỏi**. Chỉ khi người dùng nêu ngày kết thúc thì là loại (b) và đặt `end_time` = 23:59 ngày đó (quyết định 2026-12-24). | Claude + người duyệt |
| AS3 | `location` theo bảng dưới, phải khớp tỉnh thành thật của ad set và nằm trong `region` của campaign: camp `NAT` dùng được mọi mã, camp `NOR` chỉ `NOR` và các tỉnh miền Bắc, camp `SOU` chỉ `SOU` và các tỉnh miền Nam. **Cả vùng ở ad set ghi `VIE`, không ghi `NAT`** (người dùng chốt 2027-01-01, để tên ad set không trùng tên camp); miền vẫn dùng chung mã với `region` (`NOR`, `SOU`); mọi mã `location` đều 3 ký tự. `VIE` là các tỉnh thành có cửa hàng (hiện 12), **không phải** Vietnam (country) ([adset.md](adset.md) S11). **Ghi theo phạm vi tỉnh thật:** đúng 1 tỉnh → mã tỉnh 3 ký tự; nhiều tỉnh cùng miền → mã miền (`NOR` / `SOU`); tỉnh Bắc và Nam đan xen → `VIE`. Khi tên rộng hơn targeting thật (nhiều tỉnh nhưng chưa đủ cả miền hoặc cả 12 tỉnh), bảng plan phải liệt kê các tỉnh thật. Với camp `Category`, trường hợp này gần như không xảy ra. Ad set có sẵn có thể mang mã cũ `VN` / `NAT` / `MB` / `MN`: agent đọc hiểu là `VIE` / `VIE` / `NOR` / `SOU`, không tự đổi tên; ad set mới ghi mã cũ thì plan từ chối kèm mã đúng (`adset_location_legacy` trong post-ads.json). | ✅ |
| AS4 | `gender` chỉ có `All`, `Female`, `Male`. `age` là 4 chữ số viết liền, 2 số đầu là tuổi nhỏ nhất, 2 số cuối là tuổi lớn nhất. Cả hai phải khớp cài đặt thật của ad set: đối tượng chung là `All\|2244`, mẹ bầu là `Female\|1835` ([adset.md](adset.md) S12). | ⏳ policy.json |
| AS5 | `format` là định dạng quảng cáo của ad set. **Agent chỉ thao tác ad set `Post`, `Video` và `Live`.** Ad set của camp Livestream (campaign.md C27) luôn ghi `Live`, không ghi `Video` hay `Post`, ví dụ `VIE|All|2244|Broad|Live|PRM|Catalog|PWD|Mixed`. Định dạng khác (Carousel, Catalog…) agent không tạo, không bật / tắt, không đổi ngân sách; chỉ đọc báo cáo, người dùng tự làm. Không xác định được định dạng thì cũng dừng và báo. | ⏳ policy.json + guard (chưa có trong code) |
| AS6 | `audience`: agent mặc định ghi `Broad`, khớp với cài đặt không chọn sở thích hay tệp ([adset.md](adset.md) S13). Người dùng yêu cầu chọn sở thích hoặc tệp thì không được ghi `Broad`; agent hỏi mã cần dùng. | ⏳ policy.json |
| AS7 | `angle`, `content`, `type` **sâu dần**: `angle` là góc nội dung, `content` chi tiết hơn, `type` chi tiết nhất. `angle` có 3 giá trị: **`Catalog`** — bài có các sản phẩm **chung một nhóm sản phẩm cấp 3** ([taxonomy-san-pham.md](taxonomy-san-pham.md)); **`Acquisition`** — bài thu lead, tìm khách hàng; **`Announcement`** — mọi bài còn lại. | ✅ |
| AS8 | `angle = Catalog` → `content` là **mã nhóm sản phẩm cấp 3, đúng 3 chữ cái IN HOA**, theo [taxonomy-san-pham.md](taxonomy-san-pham.md). **Mặc định dùng mã thực tế** (gộp các nhóm thường chạy chung, vd. tã quần + tã dán = `DPR`); chỉ dùng mã chi tiết khi người dùng nói rõ muốn tách riêng. Nhóm chưa có mã thì agent hỏi, không tự đặt. Phân loại 3 cấp: **ngành cấp 1** (`category_level_1`, mục A.3, cách phân loại **chính thức**) → **nhóm cấp 2** (không có mã; tên tiếng Việt chính là `pillar`, vd. "Ăn dặm" ≈ `AnDam`) → **mã cấp 3**. **Bắt buộc:** mã `content` phải thuộc `category_level_1` của campaign (camp `Nutrition` → `PWD`, `CER`… được; `PDP` không được). Không thuộc thì agent dừng, không lập plan, báo người dùng. **Ngoại lệ (người dùng chốt):** `FWR` gộp cả giày, dép tập đi (`Infant`) và giày, dép thời trang (`Fashion`), dùng được ở camp `Infant` và `Fashion`. | ✅ |
| AS9 | `angle = Catalog` → `type` là **tên nhãn**, mức chung nhất mà vẫn bao hết sản phẩm trong bài: **một dòng sản phẩm** → tên dòng (`BellamyOrganic`); **nhiều dòng của cùng một nhãn** → tên nhãn (`Bellamy`); **nhiều nhãn lẫn lộn** → `Mixed`. Viết liền, hoa chữ đầu mỗi từ, không dấu, không khoảng trắng. | ✅ |
| AS10 | `angle = Announcement` → `content` **luôn là `Other`**. `Announcement` dùng cho mọi bài nằm ngoài bài chạy sản phẩm (bài sản phẩm gộp được một mã thì đặt `Catalog`). Xét toàn cục, `Catalog` phổ biến nhất. Trong `Announcement`, `HotDeal` chiếm khoảng 90%; `Gift` và `Minigame` ít hơn. Không kiểm tra `category_level_1` như AS8. | ✅ |
| AS11 | `angle = Announcement` → `type` là một trong: **`HotDeal`** — bài bán hàng nhưng sản phẩm không gộp được vào một mã `Catalog` (vd. bỉm và sữa lẫn lộn); **`Gift`** — bài chủ yếu là tặng quà; **`Minigame`** — bài minigame. Bài không thuộc 3 loại này, hoặc không rõ loại nào là chính, thì agent **hỏi**, không tự đặt giá trị mới. | ✅ |
| AS12 | `angle = Acquisition` → `content` **luôn là `Other`**. Không kiểm tra `category_level_1` như AS8. | ✅ |
| AS13 | `angle = Acquisition` → `type`: **`Participants`** — thu lead, tìm người tham gia (case chính, vd. camp `Category` có thu lead); **`Employee`** — tuyển dụng, chỉ dùng cho camp tuyển dụng (`budget_group = HR`). **Agent hiện không xử lý camp tuyển dụng**: gặp ad set `Employee` hoặc camp `HR` thì chỉ đọc báo cáo, không tạo, không bật / tắt, không đổi tên hay ngân sách, báo người dùng tự làm. Loại khác thì agent **hỏi**, không tự đặt giá trị mới. | ✅ |

**Mã cho `content` (`angle = Catalog`):** xem [taxonomy-san-pham.md](taxonomy-san-pham.md), phân loại sản phẩm 3 cấp (ngành cấp 1 → nhóm cấp 2 → mã nhóm sản phẩm cấp 3).

Ví dụ phần cuối tên ad set: chỉ Bellamy Organic → `Catalog|PWD|BellamyOrganic`; nhiều dòng Bellamy → `Catalog|PWD|Bellamy`;
nhiều nhãn sữa bột lẫn lộn → `Catalog|PWD|Mixed`.
Bài khác: bỉm và sữa lẫn lộn → `Announcement|Other|HotDeal`; tặng quà → `Announcement|Other|Gift`; minigame → `Announcement|Other|Minigame`.
Bài thu lead trong camp `Category` → `Acquisition|Other|Participants`; bài tuyển dụng → `Acquisition|Other|Employee` (agent không xử lý).

| `location` | Ad set chạy |
|---|---|
| `VIE` | Mọi tỉnh thành **có cửa hàng** (hiện 12), campaign ghi `NAT`; không phải cả nước Vietnam |
| `NOR` | Mọi tỉnh miền Bắc **có cửa hàng** (hiện 9) |
| `SOU` | Mọi tỉnh miền Nam **có cửa hàng** (hiện 3) |
| Mã 3 ký tự | Riêng một tỉnh, theo bảng mã dưới |

**Mã 63 tỉnh thành** (tên theo Ads Manager, trước sáp nhập 2025). Bản để người dùng theo dõi: tab Location của file kế hoạch Digital; hai nơi phải khớp. **In đậm** = đang có cửa hàng, dùng được ngay:

| Miền | Mã |
|---|---|
| Bắc (25) | **`HNI` Hà Nội** · **`HPG` Hải Phòng** · **`BNH` Bắc Ninh** · **`QNH` Quảng Ninh** · **`VPC` Vĩnh Phúc** · **`HDG` Hải Dương** · **`HYN` Hưng Yên** · **`NDH` Nam Định** · **`TNN` Thái Nguyên** · `BGG` Bắc Giang · `BKN` Bắc Kạn · `CBG` Cao Bằng · `DBN` Điện Biên · `HGG` Hà Giang · `HNM` Hà Nam · `HBH` Hòa Bình · `LCU` Lai Châu · `LSN` Lạng Sơn · `LCI` Lào Cai · `NBH` Ninh Bình · `PTO` Phú Thọ · `SLA` Sơn La · `TBH` Thái Bình · `TQG` Tuyên Quang · `YBI` Yên Bái |
| Trung (19) | `THA` Thanh Hóa · `NAN` Nghệ An · `HTH` Hà Tĩnh · `QBH` Quảng Bình · `QTI` Quảng Trị · `HUE` Thừa Thiên Huế · `DNG` Đà Nẵng · `QNM` Quảng Nam · `QNI` Quảng Ngãi · `BDH` Bình Định · `PYN` Phú Yên · `KHA` Khánh Hòa · `NTN` Ninh Thuận · `BTN` Bình Thuận · `KTM` Kon Tum · `GLI` Gia Lai · `DLK` Đắk Lắk · `DNO` Đắk Nông · `LDG` Lâm Đồng |
| Nam (19) | **`HCM` TP. Hồ Chí Minh** · **`DNI` Đồng Nai** · **`BDG` Bình Dương** · `VTU` Bà Rịa - Vũng Tàu · `BPC` Bình Phước · `TNH` Tây Ninh · `LAN` Long An · `TGG` Tiền Giang · `BTE` Bến Tre · `TVH` Trà Vinh · `VLG` Vĩnh Long · `DTP` Đồng Tháp · `AGG` An Giang · `KGG` Kiên Giang · `CTO` Cần Thơ · `HUG` Hậu Giang · `STG` Sóc Trăng · `BLU` Bạc Liêu · `CMU` Cà Mau |

Mọi mã `location` đúng 3 ký tự IN HOA, không trùng nhau; cả vùng ghi `VIE` (campaign ghi `NAT`), miền dùng chung mã với `region` (`NOR`, `SOU`), không trùng mã tỉnh nào. Ad set gồm nhiều tỉnh
nhưng chưa đủ một miền: ghi mã miền (`NOR` / `SOU`); tỉnh Bắc và Nam đan xen: ghi `VIE` (AS3). Chạy quốc tế thì dùng tài khoản quảng cáo khác, không thêm mã quốc gia.

**Có mã không có nghĩa là được chạy.** Tỉnh chưa có cửa hàng thì agent không tự đưa vào ad set. Khi mở cửa hàng ở tỉnh mới, người dùng
báo để thêm tỉnh đó vào danh sách ở [adset.md](adset.md) S11; `VIE`, `NOR`, `SOU` tự gồm thêm tỉnh đó cho các ad set tạo **sau** ngày thêm.
Tỉnh miền Trung không thuộc `region` nào và không được dùng (A.2 R4): miền Trung chưa có kế hoạch triển khai. Khi có kế hoạch thì người dùng chốt `region` trước.

## 3. Ad Facebook ✅

```
[AI] Ad
```

| # | Quy tắc | Trạng thái |
|---|---|---|
| AD1 | Ad do agent tạo **luôn tên đúng là `[AI] Ad`** (một dấu cách sau `]`). Đây là dấu hiệu duy nhất cho biết phần do agent làm (N14). Agent không thêm tiền tố vào ad tạo tay và không đổi tên ad `[AI] Ad`. | ✅ guard |
| AD2 | **Không đặt tên khác, không gợi ý tên** theo bài viết (bỏ quy tắc tên tự do ngày 2026-12-23). | ✅ guard |
| AD3 | **Trùng tên ad không sao**: mọi ad do agent tạo cùng tên `[AI] Ad`. Phân biệt bằng ID ad và bài viết. | ✅ |
| AD4 | Ad tạo tay không có `[AI] `. Tên ad không dùng để ghép ngân sách hay báo cáo theo dòng. | ✅ guard (khi đổi tên) |

## 4. Ad creative Facebook ✅

Tên creative **giống tên ad**: `[AI] Ad`. Guard không kiểm tra tên creative.

## 5. Checklist cho Claude trước khi lập plan tạo / đổi tên campaign

- [ ] Tên campaign đúng 10 thành phần, không tiền tố, không đuôi `|AI` (N1, N2, N14). Tag `[AI] ` chỉ đặt ở tên ad (mục 3).
- [ ] `objective` thuộc 6 giá trị và khớp objective của campaign (bảng 1.2, N4).
- [ ] `optimization` hợp lệ với cặp Facebook + `objective` (1.3) và khớp performance goal (`optimization_goal`) của ad set. `Reach` chỉ nhận `CPR` `StoreSet` `CPM` `AdLift` `ThruPlay` `2sView`. `Engage` chỉ nhận `PPE` `ThruPlay` `2sView` `Event` `Remind` `Mess` `ProfileLike` `ProfileVisit` `Call` `LDP` `CPC` `CPA` (+ `Purchase` 🟡) (`CPC`/`CPA`/`Purchase` chỉ location Website, E4, CV4), và conversion location / engagement type của ad set phải đúng bảng 1.3.2. `Traffic` nhận `LDP` `CPC` `CPR` `CPM` `ProfileVisit` `Call`; `CPC`/`CPR`/`CPM` chỉ với location Website (T1). `Lead` nhận `Lead` (Instant forms, hỏi goal L1) `CPA` `Call` `Mess` (+ `Purchase` 🟡); lead trên website là `CPA` (L2).
- [ ] Có dòng ngân sách `platform = Facebook` khớp đủ các thành phần (N7), trong tab của **tháng bắt đầu chạy** (Y5). Không có thì dừng và báo.
- [ ] Đúng 10 thành phần, ngăn bằng `|`, không dấu cách, không thành phần rỗng (N1, N6).
- [ ] `budget_group` đúng nguồn tiền (A.1). Nếu là `FES` thì `month` phải từ `Aug` đến `Nov`. Không rõ nguồn thì hỏi.
- [ ] `region` là `NAT`, `NOR` hoặc `SOU` (A.2). Nếu `STORE` + `NAT` thì dừng và hỏi lại. Nếu gặp địa bàn hay vùng mới thì dừng, đề xuất và hỏi.
- [ ] `category_level_1` thuộc 8 giá trị (A.3) và chép nguyên từ dòng ngân sách. Không tự sửa ngành, bất thường thì chỉ ghi chú.
- [ ] Các giá trị khác đúng chính tả Taxonomy / sheet, phân biệt hoa thường (N5).
- [ ] `year` 4 chữ số, `month` 3 chữ cái tiếng Anh (`Dec`) = **tháng bắt đầu chạy** (giờ VN), trùng tab ngân sách (1.8).
- [ ] Bảng plan hiện tên đầy đủ để người duyệt soát.

## 6. Câu hỏi còn mở

1. Nhiều campaign có được dùng **cùng một tên** (cùng một dòng ngân sách) không? `Category`: được, đã chốt ở N15. Các `track` khác: chưa chốt. Cách nhận biết camp store location qua ad set: chốt cùng mục 2.
2. Các thành phần 🟡: chốt lần lượt theo lộ trình ở mục 0.
3. `pillar` của các `track` còn lại (`Category` đã chốt, TG9); danh sách khu vực / Page cho `Local`, `Birthday` (nối `region`, giải R5)?
4. Mẫu tên cửa hàng cho `Opening` (`So10ChoCoDienHanoi` vs `88TonDucThangHaiPhong`)?
5. Ngoài SUP (TG7), có cho ghi thời gian trong `pillar` / `group` không?

## 7. Ảnh hưởng tới code

Tag AI chuyển xuống tên ad (2026-12-22). Trạng thái code:

- **Guard** (`src/guard/rules.js`, `checkAiAdName`) — ✅ đã sửa 2026-12-23: chỉ kiểm tra tên **ad**. Tạo ad phải đúng
  `META_NAME_PREFIX` + ` Ad` (`[AI] Ad`); ad đang tên `[AI]…` chỉ được giữ tên `[AI] Ad`; ad tạo tay không được gắn tiền tố.
  Tên campaign, ad set, creative không kiểm tra; không gắn tiền tố vào campaign / ad set là việc Claude tự tuân thủ (N2).
- **Dừng khẩn cấp** (`src/core/emergency.js`) tắt mọi ad, ad set, campaign đang chạy có tên bắt đầu bằng `[AI]`: gồm ad của agent
  và campaign cũ lỡ có tiền tố.

Giá trị `META_NAME_PREFIX` mặc định `[AI]` vẫn dùng được.

Guard hiện **chưa giới hạn objective** khi tạo ([campaign.md](campaign.md) C7–C8). Cần thêm vào `src/guard/rules.js`:
chỉ cho tạo campaign `OUTCOME_AWARENESS` / `OUTCOME_ENGAGEMENT`; từ chối `OUTCOME_LEADS`, `OUTCOME_TRAFFIC`, `OUTCOME_SALES`,
`OUTCOME_APP_PROMOTION`; với `OUTCOME_ENGAGEMENT` chỉ cho `optimization_goal` của 8 mã dùng bài có sẵn; adcreative chỉ nhận
`object_story_id`. Bật/tắt và đổi ngân sách giữ nguyên cho mọi camp (C9).

Sau khi sửa, `panic` chỉ chạm ad agent tạo, không chạm phần người dựng.

**Lệnh kiểm tra sau khi tạo tay (chưa có):** thêm một tool MCP chỉ đọc, ví dụ `audit`, rà các camp (gồm camp tạo tay)
và báo: tên sai quy ước; không khớp dòng ngân sách nào; `optimization` trong tên lệch `optimization_goal` / sự kiện thật của ad set
(ví dụ tên `Purchase` mà ad set tối ưu sự kiện khác); campaign hoặc ad set có tag AI; ad agent tạo (thấy trong log) mà thiếu tiền tố `[AI] `. Chỉ đọc, không sửa gì.
Trước khi sửa code, chỉ có Claude tự tuân thủ quy tắc này.

## Lịch sử thay đổi

| Ngày | Người sửa | Thay đổi | Lý do |
|---|---|---|---|
| 2026-12-15 | Claude (khung ban đầu) | Tạo cấu trúc, bảng mã mẫu | Khởi tạo bộ quy tắc |
| 2026-12-15 | Người dùng chốt, Claude soạn | Chốt cấu trúc tên campaign 10 thành phần theo file ngân sách; bỏ bảng mã mẫu; để trống ad set / ad / creative | Nối tên campaign với dòng ngân sách để báo cáo |
| 2026-12-15 | Người dùng chốt, Claude soạn | Thay tiền tố `[AI]` bằng đuôi `|AI` (thành phần thứ 11); thêm N3; chốt quy tắc theo lộ trình từng nền tảng, Facebook trước, bắt đầu với `objective` | `[ ]` sai quy tắc ký tự của bộ lọc camp; quy tắc được đưa ra tuần tự |
| 2026-12-15 | Người dùng chốt, Claude soạn | Chốt `budget_group` (7 giá trị, ý nghĩa, phạm vi) dùng chung mọi nền tảng; thêm mục A, quy tắc B1–B4 (FES chỉ tháng 08–11), N11 | Chốt thành phần thứ 2 theo lộ trình |
| 2026-12-15 | Người dùng chốt, Claude soạn | Chốt `region` (NAT/NOR/SOU) dùng chung mọi nền tảng; mục A.2, quy tắc R1–R5: STORE+NAT phải hỏi lại, vùng mới phải đề xuất và hỏi; thêm N12 | Chốt thành phần thứ 3 theo lộ trình |
| 2026-12-15 | Người dùng chốt, Claude soạn | Chốt `category_level_1` (8 ngành hàng cấp 1) dùng chung mọi nền tảng; mục A.3, quy tắc nhẹ K1–K3; thêm N13 | Chốt thành phần thứ 4; phân ngành mang tính chủ quan, ràng buộc nhẹ |
| 2026-12-15 | Người dùng chốt, Claude soạn | Chốt `year`/`month` = thời điểm set chiến dịch (giờ VN), không phải tháng ngân sách; mục 1.8, quy tắc Y1–Y4; sửa N7 và cách ghép báo cáo (theo tháng phát sinh chi tiêu) | Chiến dịch có thể chạy vắt tháng |
| 2026-12-15 | Người dùng chốt, Claude soạn | Thêm Y5: lúc tạo, đối chiếu dòng ngân sách theo **tháng bắt đầu chạy** (start_time sớm nhất của ad set), không theo tháng tạo; sửa N7, checklist | Cuối tháng set trước camp cho tháng sau |
| 2026-12-15 | Người dùng chốt, Claude đối chiếu | `optimization` không dùng chung, đi theo cặp platform + objective; chốt Facebook `Reach` (Awareness) = `CPR` `CPM` `AdLift` `ThruPlay` `2sView` kèm `optimization_goal` API; ghi chú Engage không còn CPR/CPM | Đối chiếu performance goal Awareness với Taxonomy |
| 2026-12-15 | Người dùng chốt, Claude đối chiếu | Chốt Facebook `Engage` = `PPE` `ThruPlay` `2sView` `Event` `Remind` `Mess` `ProfileLike` `ProfileVisit` `Call` (mã mới), tra 1-1 location/type/goal; quy tắc E1–E5: `Event` chỉ là sự kiện Page, không có `Follow` trên Facebook, loại Website/App | Kiểm tra đủ nhãn cho Engagement; Meta không tách goal Follow cho FB/IG |
| 2026-12-15 | Người dùng chốt, Claude đối chiếu | Thêm nguyên tắc O1 (cho phép mọi goal Meta cho set, chỉ hạn chế khi trùng khoá; tối ưu là lớp quy tắc riêng). Chốt Facebook `Traffic` = `LDP` `CPC` `CPR` `CPM` `ProfileVisit` `Call`; T1–T3: `CPC`/`CPR`/`CPM` chỉ location Website | Không chặn tổ hợp hiếm dùng nhưng hợp lệ |
| 2026-12-15 | Người dùng chốt, Claude soạn | Sửa `Engage` theo O1: mở location Website (`LDP` `CPC` `CPA`); E4 chỉ còn hạn chế trùng khoá (`CPC`/`CPA` chỉ Website, chưa dùng location App); sửa E1 | E4 cũ chặn cả tổ hợp không trùng khoá |
| 2026-12-15 | Người dùng chốt, Claude soạn | Thêm 1.3.0: định nghĩa `CPA` (sự kiện ≠ Purchase) / `Purchase` (số đơn) / `ROAS` (giá trị) theo goal + sự kiện, bảng nơi xuất hiện theo objective, quy tắc CV1–CV5; `Engage` thêm `Purchase` 🟡 | Purchase là chuyển đổi đặc biệt, kèm value; tách khỏi CPA để báo cáo không cộng lẫn |
| 2026-12-15 | Người dùng chốt, Claude soạn | Thêm O2 (goal cùng bản chất dùng chung mã, agent hỏi lại goal cụ thể). Chốt Facebook `Lead`: `Lead` = Instant forms (`LEAD_GENERATION` hoặc `QUALITY_LEAD`), `CPA`, `Call`, `Purchase` 🟡, `Mess` 🟡; L1–L4 | Conversion leads không đủ khác để tách mã; đặt tên khác với chọn goal |
| 2026-12-15 | Người dùng chốt, Claude soạn | Chốt `Lead` + `Mess` = lead qua tin nhắn (`LEAD_GENERATION`, Messenger); thêm L5 | `Engage|Mess` và `Lead|Mess` khác objective, không trùng khoá |
| 2026-12-15 | Người dùng chốt, Claude soạn | Thêm O3: bid / no bid và chiến lược giá thầu không ảnh hưởng tên; đổi bid không đổi tên | Bid là thiết lập ad set, không phải bản chất kết quả |
| 2026-12-15 | Người dùng chốt, Claude soạn | Agent không tạo camp `Lead` (thủ công, campaign.md C7); đối chiếu danh sách location Leads theo ảnh chụp; `Mess` gồm Messenger / Instagram / WhatsApp; L3 thêm Instagram live video | Camp Lead cần tạo form, nhiều tuỳ chọn nhỏ, hiếm dùng nhiều location |
| 2026-12-15 | Người dùng chốt, Claude soạn | Phạm vi tạo của agent: chỉ `Reach` / `Engage` từ bài viết có sẵn; `Lead`, `Traffic`, `Sales`, `App` tạo thủ công; quy ước tên vẫn áp dụng cho camp tạo tay | Agent hạn chế tự tạo camp nhiều tuỳ chỉnh |
| 2026-12-15 | Người dùng chốt, Claude soạn | Camp tạo tay **không** gắn `|AI` (10 thành phần), thêm N14, sửa N1/N2, 1.1, 1.7, checklist; agent chỉ tạo `Engage` với 8 mã dùng bài có sẵn; ghi lệnh `audit` (kiểm tra sau khi tạo tay) vào việc cần sửa code | Camp "Create ad" quá nhiều tuỳ chọn, rule không đủ; kiểm tra sau thay vì để agent dựng |
| 2026-12-15 | Claude đối chiếu, người dùng yêu cầu chốt | Chốt Facebook `App`: `Install` (`APP_INSTALLS` / `APP_INSTALLS_AND_OFFSITE_CONVERSIONS`), `CPA`, `Purchase`, `ROAS` (location App), `CPC`; AP1–AP4; cập nhật 1.3.0 hàng `App`; `Sales` thành 1.3.6 | Theo lộ trình; App chỉ tạo thủ công nên mã dùng cho báo cáo / audit |
| 2026-12-15 | Người dùng chốt, Claude soạn | Chốt Facebook `Sales`: `ROAS` = tối ưu giá trị; `Purchase` = mọi tối ưu mua hàng (mọi location, kể cả qua tin nhắn); `CPA` = chuyển đổi không phải mua hàng; SL1–SL6; CV4 thêm ngoại lệ `Sales`. `optimization` Facebook chốt đủ 6 objective | Mua hàng là mua hàng, location không vào tên (O2) |
| 2026-12-15 | Người dùng chốt, Claude soạn | Chốt phân cấp `track` > `pillar` > `group`: bắt buộc đủ 3 (TG1), `pillar` = `group` hợp lệ khi không còn gì nhỏ hơn (TG2), không thừa so với `category_level_1` (TG3). Danh sách giá trị vẫn 🟡 | Mỗi ngành cấp 1 có thể chia nhỏ khác nhau |
| 2026-12-15 | Người dùng chốt, Claude soạn | `track` có giới hạn nhưng không đóng (TG5); bảng `track` + cách người dùng gọi; TG4: tìm chiến dịch theo `track` ("chiến dịch ngành hàng" → `track = Category`) | `track` là khoá để agent xác định đúng nhóm chiến dịch |
| 2026-12-15 | Người dùng chốt, Claude soạn | TG6–TG8: SUP → `track` = tên nhà cung cấp (vd `Nestle`), `pillar` = chương trình + đợt `T{MM}{YYYY}`; tên NCC chỉ làm `track` với SUP | Nhà cung cấp nghiệm thu, hoàn trả ngân sách báo cáo theo nhà cung cấp |
| 2026-12-15 | Người dùng chốt, Claude soạn | TG6: tên nhà cung cấp theo quy ước nội bộ KidsPlaza (không cần đúng tên công ty), một NCC một tên cố định; `Enfa` hợp lệ | Làm rõ TG6 |
| 2026-12-21 | Người dùng chốt, Claude soạn | `pillar` chốt theo từng `track`; TG9: `pillar` của `Category` cố định theo ngành cấp 2; TG10: camp `Category` cố định trong tháng, bài mới thêm vào campaign đã có | Không phải `track` nào cũng có `pillar` cố định |
| 2026-12-21 | Người dùng chốt, Claude soạn | TG10: hạng mục chưa có campaign thì được tạo mới | Theo duplicate.md D8 |
| 2026-12-21 | Claude rà soát | Sửa ví dụ camp tạo tay còn `|AI`, checklist 11 thành phần, trạng thái `track` / `pillar` / `optimization`; TG10, Y3 theo campaign.md C17; thêm câu hỏi mở 6 | Khớp các quy tắc chốt sau |
| 2026-12-21 | Người dùng chốt, Claude soạn | `year` / `month` = **tháng bắt đầu chạy** (trước đó là tháng set); `month` viết tên tiếng Anh 3 chữ cái (`Dec`); viết lại 1.8 (Y1–Y5), sửa ví dụ, B2, N7, 1.7, checklist | Tên camp set trước cho tháng sau không trùng camp tháng này |
| 2026-12-21 | Người dùng chốt, Claude soạn | Chốt `group` của `Category`: TG11 mặc định lặp lại `pillar`; TG12 có hoạt động riêng (livestream…) thì agent gợi ý lại tên và chờ xác nhận | Camp ngành hàng thường không còn gì nhỏ hơn để ghi |
| 2026-12-21 | Người dùng chốt, Claude soạn | N15: các camp `Category` chung một dòng ngân sách dùng cùng tên, phân biệt ở ad set | Ví dụ 2 camp Reach, một camp store location tạo tay |
| 2026-12-21 | Người dùng chốt, Claude soạn | Mục 2: khung tên ad set từ ví dụ thật; chốt `AWO` / `PRM` (AS1, AS2). Các thành phần khác chờ xác nhận | Bài khuyến mại có thời hạn, cần đặt ngày dừng |
| 2026-12-21 | Người dùng chốt, Claude soạn | Mục 2: tên 9 thành phần ad set theo `etl-facebook-ads`; AS3: mã `location` (`VN`, `MB`, `MN`, mã tỉnh 2 ký tự) | Campaign `NAT` vẫn có ad set chạy riêng một miền hoặc một tỉnh |
| 2026-12-21 | Người dùng chốt, Claude soạn | AS3: mã tỉnh đổi từ 2 sang 3 ký tự (`HCM`, `HNI`, `BNH`…), bộ mã do Claude đề xuất | Ràng buộc chặt hơn, không trùng nhau |
| 2026-12-21 | Người dùng chốt, Claude soạn | AS3: cấp mã 3 ký tự cho đủ 63 tỉnh thành; `VN` / `MB` / `MN` tính theo tỉnh có cửa hàng | KidsPlaza đang mở thêm tỉnh mới |
| 2026-12-21 | Người dùng chốt, Claude soạn | AS4: `gender`, `age`; AS5: agent chỉ thao tác ad set `Post`, `Video` | Các định dạng khác do người dùng tự làm |
| 2026-12-21 | Người dùng chốt, Claude soạn | AS6: `audience` mặc định của agent là `Broad` | Ngành hàng không chọn sở thích hay tệp |
| 2026-12-22 | Người dùng chốt, Claude soạn | AS2: chỉ `PRM` có thời gian chạy giới hạn mới đặt ngày dừng | Khớp adset.md S17 |
| 2026-12-22 | Người dùng chốt, Claude soạn | AS1: `AWO` / `PRM` là nhãn nội dung toàn cục, không phải bước setup; `AWO` chạy lại được cho các tháng sau; `PRM` có 2 loại: (a) chỉ trong tháng, trùng camp; (b) kết thúc trước camp. AS2: hỏi loại (a) hay (b) | Làm rõ nghĩa nhãn |
| 2026-12-22 | Người dùng chốt, Claude soạn | TG10: trỏ sang adset.md mục Thêm bài mới (duplicate.md đã xoá) | Gộp quy trình vào adset.md |
| 2026-12-22 | Người dùng chốt, Claude soạn | Mục 2: AS7 `angle` (`Catalog`, `Acquisition`, `Announcement`), sâu dần tới `content`, `type`; AS8 `Catalog` → `content` là mã ngành cấp 2 3 chữ cái (`PWD`, `RTD`); AS9 `type` là tên dòng / tên nhãn / `Mixed`. Việc `content` khớp `pillar` là đề xuất của Claude | Chốt 3 thành phần cuối của tên ad set, bắt đầu từ `Catalog` |
| 2026-12-22 | Người dùng cung cấp, Claude soạn | Mục 2: bảng 53 mã nhóm sản phẩm cho `content` của `Catalog`, chép từ ghi chú của người dùng, sắp theo ngành cấp 1; ngành cấp 1 / `pillar` của các mã ghi chú để trống là đề xuất của Claude (🟡) | Thay dòng "chờ" trong bảng mã |
| 2026-12-22 | Người dùng chốt, Claude soạn | Bảng mã nhóm sản phẩm: phân loại chính thức theo ngành cấp 1, `pillar` chỉ tham khảo; `WIP` → `Infant`, `BST` → `Gear`, `INS` (miếng lót) → `Diaper`. AS8: đề xuất kiểm tra đổi từ khớp `pillar` sang thuộc `category_level_1` của campaign | Ngành cấp 1 là cách phân loại chính |
| 2026-12-22 | Người dùng chốt, Claude soạn | Mã `content` của `Catalog` chuyển sang phân loại 3 cấp (cấp 1 `category_level_1` → cấp 2 không mã, là `pillar` → mã cấp 3), bảng ở taxonomy-san-pham.md, thay bảng 53 mã cũ; sửa AS7, AS8 | Theo tab Taxonomy của file kế hoạch Digital |
| 2026-12-22 | Người dùng chốt, Claude soạn | AS8: `content` mặc định dùng mã thực tế (gộp nhóm thường chạy chung, vd. `DPR`), mã chi tiết chỉ khi người dùng muốn tách | Thực tế ít khi tách tã dán / tã quần |
| 2026-12-22 | Claude sửa | AS7–AS9 đổi trạng thái sang ✅ vì policy.json đã có; policy ghi `Catalog` là nhóm cấp 3 thay cho ngành cấp 2 cũ | Đồng bộ trạng thái |
| 2026-12-22 | Người dùng chốt, Claude soạn | AS8: mã `content` bắt buộc thuộc `category_level_1` của campaign, sai thì dừng; ngoại lệ tạm `FWR` (dùng được ở `Infant` và `Fashion`) | Người dùng duyệt đề xuất |
| 2026-12-22 | Người dùng chốt, Claude soạn | AS8: `FWR` thành ngoại lệ chính thức, dùng ở camp `Infant` và `Fashion` | Thực tế giày tập đi và giày thời trang chạy chung |
| 2026-12-22 | Người dùng chốt, Claude soạn | AS10, AS11: `Announcement` → `content` luôn `Other`, `type` là `HotDeal` / `Gift` / `Minigame`; bài nhiều nhóm sản phẩm không gộp được thì là `HotDeal` | Chốt phần tên ad set cho bài ngoài sản phẩm |
| 2026-12-22 | Người dùng chốt, Claude soạn | AS12, AS13: `Acquisition` → `content` luôn `Other`, `type` là `Participants` (chính) hoặc `Employee` (tuyển dụng, agent không xử lý) | Chốt phần tên ad set cho bài thu lead |
| 2026-12-22 | Người dùng chốt, Claude soạn | AS10: ghi tỷ lệ, `Catalog` phổ biến nhất toàn cục; trong `Announcement`, `HotDeal` khoảng 90% | Người dùng làm rõ con số 90% |
| 2026-12-22 | Người dùng chốt, Claude soạn | AS3: `location` theo phạm vi tỉnh thật. 1 tỉnh ghi mã tỉnh, nhiều tỉnh cùng miền ghi `MB` / `MN`, Bắc và Nam đan xen ghi `VN`. Plan liệt kê tỉnh thật khi tên rộng hơn targeting | Với camp Category, ad set vài tỉnh lẻ gần như không xảy ra |
| 2026-12-22 | Người dùng chốt, Claude soạn | AS3: mã vùng của `location` đổi `VN` / `MB` / `MN` → `NAT` / `NOR` / `SOU`, dùng chung với `region` của campaign; mọi mã `location` 3 ký tự. Chạy quốc tế thì dùng tài khoản khác | Đồng bộ với mã tỉnh 3 ký tự |
| 2026-12-22 | Người dùng xác nhận | AS3: ad set chạy vài tỉnh cùng miền dùng chung mã miền `NOR` / `SOU` | Xác nhận đề xuất của Claude |
| 2026-12-22 | Người dùng chốt | R4, mục 6: miền Trung chưa có kế hoạch triển khai, không đặt `region`, không xử lý; agent gặp tỉnh miền Trung thì dừng và báo | Không cần chốt mã vùng lúc này |
| 2026-12-22 | Người dùng chốt, Claude soạn | Bỏ đuôi `|AI` ở tên campaign (mọi camp 10 thành phần); tag AI chuyển xuống tên ad dạng tiền tố `[AI] `; bỏ N3; sửa 1.1, N1, N2, N9, N14, N15, ví dụ, 1.7, checklist, mục 7. Chốt mục 3 (AD1–AD4: phần sau tiền tố tự do, trùng tên không sao) và mục 4 (creative giống tên ad) | Agent chủ yếu thêm ad set / ad vào camp người tạo, chỉ tag ở ad mới phân biệt được; tên ad khó ràng buộc bằng rule và ít ảnh hưởng hơn tên camp / ad set |
| 2026-12-23 | Người dùng chốt, Claude sửa code | Mục 7: guard chỉ bắt tiền tố `[AI]` ở ad | Tag AI chỉ áp dụng cho ad |
| 2026-12-23 | Người dùng chốt, Claude soạn | Mục 3–4: tên ad và creative do agent tạo cố định `[AI] Ad`, bỏ AD2 tên tự do và ví dụ theo hook; campaign / ad set không kiểm tra, không gắn tiền tố | Không cần đặt tên mới cho ad |
| 2026-12-25 | Người dùng chốt, Claude sửa code | AS5: ad set của camp Livestream ghi `format = Live` | Phân biệt ad set live với video thường |
| 2026-12-25 | Người dùng chốt, Claude soạn | Chốt `pillar` của `Local` cho Page tỉnh: tên tỉnh, không chia ngành (`All`, Live `Other`), campaign.md C28 | Page tỉnh chạy chung mọi ngành |
| 2026-12-28 | Người dùng chốt, Claude soạn | Thêm mã `StoreSet` cho Facebook `Reach` target theo Store sets (trùng khoá với `CPR` theo O1): camp tạo tay, dòng ngân sách riêng, không tự phân bổ | Agent chọn camp Reach để chạy video không nhầm sang camp store |
| 2027-01-01 | Người dùng chốt, Claude soạn | Chốt `pillar` của `Promotion` theo dòng ngân sách của tháng (campaign.md C30); Page Hồ Chí Minh dùng `Local\|HoChiMinh\|<ngành cấp 2>` (C28 e) | Mở track Promotion và Page Hồ Chí Minh cho agent |
| 2027-01-01 | Người dùng chốt, Claude sửa code | AS3: cả vùng ở tên ad set ghi `VIE` thay `NAT` (tên ad set không trùng tên camp), miền vẫn `NOR` / `SOU` chung với `region`; mã cũ `NAT`, `VN` ở ad set mới bị từ chối, ad set có sẵn không đổi tên | Dễ phân biệt ad set với campaign khi lọc |
