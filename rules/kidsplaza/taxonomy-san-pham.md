# Phân loại sản phẩm 3 cấp — KidsPlaza

Nguồn: tab Taxonomy của file kế hoạch Digital (người dùng quản lý). Cập nhật 2026-12-22. Bảng này là bản chép để agent đọc;
**sửa ở sheet trước, rồi chép lại vào đây**, hai nơi phải khớp.

| Cấp | Cột trong sheet | Mã | Dùng ở |
|---|---|---|---|
| 1 | Division | `category_level_1` (`Prenatal`, `Nutrition`…) | Tên campaign, thành phần 4 ([naming-convention.md](naming-convention.md) A.3) |
| 2 | Item Category | **Không có mã**. Tên tiếng Việt chính là `pillar` (vd. "Ăn dặm" ≈ `AnDam`) | Tham khảo |
| 3 | Product Group | **3 chữ cái IN HOA**, không trùng nhau | Tên ad set: `content` khi `angle = Catalog` (naming AS8) |

**Phân loại chính thức theo cấp 1.** Mỗi mã cấp 3 thuộc đúng một nhóm cấp 2 và một ngành cấp 1.

Quy ước mã cấp 3 cho quần áo, giày dép (nhiều biến thể theo mùa, giới tính):

| Vị trí | Ý nghĩa |
|---|---|
| Chữ 1 | Nhóm: `N` sơ sinh basic · `B` sơ sinh thời trang bé trai · `G` sơ sinh thời trang bé gái · `M` thời trang bé trai · `F` thời trang bé gái |
| Chữ 2 | Loại: `T` áo · `P` quần · `S` bộ · `B` body · `D` váy, đầm · `O` quần yếm · `J` áo khoác · `Z` giày · `L` dép, sandal · `H` mũ (`MHT`, `FHT`) |
| Chữ 3 | Biến thể: `S` dài Xuân - Hè · `W` dài Thu - Đông · `H` cộc · `N` 3 lỗ. Mã không có biến thể dùng chữ riêng (`NGS`, `BOV`, `BJK`…) |

Ngành 8 (Dịch vụ, chính sách) và 9 (Vật tư, dụng cụ, tài sản) không chạy quảng cáo nên không đặt mã.

## 1. `Prenatal` — Mẹ bầu và sau sinh

**111 · Sữa cho mẹ**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `MML` | Maternity Powdered Milk | Sữa bột cho mẹ | 11111 |
| `MRD` | Maternity Ready-to-Drink | Sữa nước cho mẹ | 11112 |

**112 · Thực phẩm cho mẹ**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `MSU` | Maternity Supplement | Thực phẩm chức năng cho mẹ | 11211 |
| `MNF` | Maternity Nutrition Food | Thực phẩm dinh dưỡng cho mẹ | 11212 |

**113 · Vệ sinh cho mẹ**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `MOC` | Maternity Oral Care | Răng, tai, miệng cho mẹ | 11311 |
| `FWS` | Feminine Wash | Dung dịch vệ sinh cho mẹ | 11312 |
| `MPD` | Maternity Pad | Bỉm, BVS cho mẹ | 11313 |

**114 · Mỹ phẩm cho mẹ**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `MCS` | Maternity Cosmetics | Mỹ phẩm cho mẹ | 11411 |
| `MBT` | Maternity Bath | Tắm, gội cho mẹ | 11412 |

**115 · Thời trang cho mẹ**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `MUW` | Maternity Underwear | Đồ lót và phụ kiện cho mẹ | 11512 |
| `PPA` | Postpartum Apparel | Quần áo sau sinh | 11513 |
| `HBG` | Hospital Bag | Túi đi sinh | 11514 |

**116 · Đồ dùng chăm bé**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `BPM` | Breast Pump | Máy hút sữa và phụ kiện | 11611 |
| `BFA` | Breastfeeding Accessories | Thấm sữa, trữ sữa, trợ ty | 11612 |
| `MCL` | Milk Cooler | Giữ nhiệt, bình ủ sữa, đá khô | 11613 |

**117 · Sách nhạc cho mẹ**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `MBM` | Maternity Books and Music | Sách nhạc cho mẹ | 11711 |

**118 · Sức khỏe, an toàn cho mẹ**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `CDM` | Condom | Bao cao su | 11811 |

**119 · Thực phẩm gia đình**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `FMF` | Family Food | Thực phẩm gia đình | 11911 |
| `FRZ` | Frozen Food | Thực phẩm đông lạnh | 11912 |
| `FRT` | Fruit | Hoa quả | 11913 |
| `VEG` | Vegetable | Rau củ | 11914 |
| `FSE` | Family Seasoning | Gia vị gia đình | 11915 |

**120 · Vệ sinh nhà cửa**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `DSW` | Dishwashing Liquid | Nước rửa chén đĩa | 12011 |
| `FLC` | Floor Cleaner | Nước lau bếp, lau sàn | 12012 |

## 2. `Nutrition` — Sữa bột, thực phẩm cho bé

**211 · Sữa cho bé**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `PWD` | Powdered Milk | Sữa bột công thức | 21111 |
| `RTD` | Ready-to-Drink | Sữa nước cho bé | 21112 |

**212 · Váng sữa, sữa chua, phô mai**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `FER` | Fermented Food | Váng sữa, sữa chua, phô mai | 21211 |

**213 · Ăn dặm**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `CER` | Cereal | Bột ăn dặm, gạo | 21311 |
| `SNK` | Snack | Bánh ăn dặm, thực phẩm 4-12m | 21312 |
| `BEV` | Beverage | Cháo, cơm, mì, thực phẩm chế biến - ăn liền | 21313 |
| `IML` | Instant Meal | Nước ép, trà, nước dinh dưỡng | 21314 |
| `PUR` | Puree | Trái cây nghiền, dinh dưỡng đóng lọ | 21315 |
| `TSN` | Toddler Snack | Bánh, kẹo dinh dưỡng, thực phẩm + 1 year | 21316 |
| `SEA` | Seasoning | Gia vị, thực phẩm chế biến | 21317 |

**214 · Thực phẩm chức năng cho bé**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `VTM` | Vitamin and Supplement | Thực phẩm chức năng cho bé | 21411 |

## 3. `Diaper` — Bỉm, tã cho bé

**311 · Bỉm, tã cho bé**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `INS` | Insert | Miếng lót | 31111 |
| `PDP` | Pant Diaper | Tã quần | 31112 |
| `TDP` | Tape Diaper | Tã dán | 31113 |

## 4. `Infant` — Đồ sơ sinh

**411 · Quần áo sơ sinh - basic**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `NTS` | Newborn Top Long Sleeve Spring Summer | Áo sơ sinh dài tay Xuân - Hè | 41111 |
| `NTW` | Newborn Top Long Sleeve Autumn Winter | Áo sơ sinh dài tay Thu - Đông | 41112 |
| `NTN` | Newborn Top Sleeveless | Áo sơ sinh 3 lỗ | 41113 |
| `NTH` | Newborn Top Short Sleeve | Áo sơ sinh cộc tay | 41114 |
| `NPS` | Newborn Pants Long Spring Summer | Quần sơ sinh dài Xuân - Hè | 41115 |
| `NPW` | Newborn Pants Long Autumn Winter | Quần sơ sinh dài Thu - Đông | 41116 |
| `NPH` | Newborn Pants Short | Quần sơ sinh cộc | 41117 |
| `NSN` | Newborn Set Sleeveless | Bộ quần áo sơ sinh 3 lỗ | 41118 |
| `NSS` | Newborn Set Long Sleeve Spring Summer | Bộ quần áo sơ sinh dài tay Xuân - Hè | 41119 |
| `NSW` | Newborn Set Long Sleeve Autumn Winter | Bộ quần áo sơ sinh dài tay Thu - Đông | 41120 |
| `NSH` | Newborn Set Short Sleeve | Bộ quần áo sơ sinh cộc tay | 41121 |
| `NBS` | Newborn Bodysuit Long Spring Summer | Body sơ sinh dài Xuân - Hè | 41122 |
| `NBW` | Newborn Bodysuit Long Autumn Winter | Body sơ sinh dài Thu - Đông | 41123 |
| `NBH` | Newborn Bodysuit Short | Body sơ sinh cộc | 41124 |
| `NGS` | Newborn Gift Set | Set quà tặng sơ sinh, combo đồ đi sinh | 41125 |

**412 · Quần áo sơ sinh - thời trang bé trai**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `BTS` | Boy Newborn Top Long Spring Summer | Áo sơ sinh tt dài tay Xuân - Hè BT | 41211 |
| `BTW` | Boy Newborn Top Long Autumn Winter | Áo sơ sinh tt dài tay Thu - Đông BT | 41212 |
| `BPS` | Boy Newborn Pants Long Spring Summer | Quần sơ sinh tt dài Xuân - Hè BT | 41215 |
| `BPH` | Boy Newborn Pants Short | Quần sơ sinh tt cộc BT | 41217 |
| `BSS` | Boy Newborn Set Long Spring Summer | Bộ quần áo sơ sinh tt dài tay Xuân - Hè BT | 41218 |
| `BSW` | Boy Newborn Set Long Autumn Winter | Bộ quần áo sơ sinh tt dài tay Thu - Đông BT | 41219 |
| `BSH` | Boy Newborn Set Short Sleeve | Bộ quần áo sơ sinh tt cộc tay BT | 41220 |
| `BSN` | Boy Newborn Set Sleeveless | Bộ quần áo sơ sinh tt 3 lỗ BT | 41221 |
| `BBS` | Boy Newborn Bodysuit Long Spring Summer | Body sơ sinh tt dài Xuân - Hè BT | 41222 |
| `BBW` | Boy Newborn Bodysuit Long Autumn Winter | Body sơ sinh tt dài Thu - Đông BT | 41223 |
| `BBH` | Boy Newborn Bodysuit Short | Body sơ sinh tt cộc BT | 41224 |
| `BOV` | Boy Newborn Overalls | Quần yếm sơ sinh tt BT | 41225 |
| `BJK` | Boy Newborn Outerwear | Áo khoác, áo phao, gile, len sơ sinh tt BT | 41226 |

**413 · Quần áo sơ sinh - thời trang bé gái**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `GTW` | Girl Newborn Top Long Autumn Winter | Áo sơ sinh tt dài tay Thu - Đông BG | 41312 |
| `GTH` | Girl Newborn Top Short Sleeve | Áo sơ sinh tt cộc tay BG | 41313 |
| `GPH` | Girl Newborn Pants and Dress Short | Quần, đầm sơ sinh tt cộc BG | 41317 |
| `GSS` | Girl Newborn Set Long Spring Summer | Bộ quần áo sơ sinh tt dài tay Xuân - Hè BG | 41318 |
| `GSW` | Girl Newborn Set Long Autumn Winter | Bộ quần áo sơ sinh tt dài tay Thu - Đông BG | 41319 |
| `GSH` | Girl Newborn Set Short Sleeve | Bộ quần áo sơ sinh tt cộc tay BG | 41320 |
| `GSN` | Girl Newborn Set Sleeveless | Bộ quần áo sơ sinh tt 3 lỗ BG | 41321 |
| `GBS` | Girl Newborn Bodysuit Long Spring Summer | Body sơ sinh tt dài Xuân - Hè BG | 41322 |
| `GBW` | Girl Newborn Bodysuit Long Autumn Winter | Body sơ sinh tt dài Thu - Đông BG | 41323 |
| `GBH` | Girl Newborn Bodysuit Short | Body sơ sinh tt cộc BG | 41324 |
| `GDS` | Girl Newborn Dress Long Spring Summer | Váy, đầm sơ sinh tt dài Xuân - Hè BG | 41325 |
| `GDH` | Girl Newborn Dress Short | Váy, đầm sơ sinh tt cộc BG | 41327 |
| `GOV` | Girl Newborn Overalls | Quần, đầm yếm sơ sinh tt BG | 41328 |
| `GJK` | Girl Newborn Outerwear | Áo khoác, áo phao, gile, len sơ sinh tt BG | 41329 |

**414 · Phụ kiện sơ sinh**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `TWL` | Baby Towel | Khăn tắm, khăn sữa, khăn mặt | 41411 |
| `NAC` | Newborn Accessories | Bao tay, bao chân, mũ, yếm, tã | 41412 |
| `PWS` | Prewalker Shoes | Giầy tập đi | 41413 |
| `PSD` | Prewalker Sandals | Sandal, dép tập đi | 41414 |
| `SCK` | Newborn Socks | Tất sơ sinh | 41415 |
| `SWD` | Swaddle | Khăn quấn, khăn ủ, chăn ủ | 41416 |

**415 · Đồ dùng sơ sinh**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `BTL` | Bottle | Bình sữa | 41511 |
| `NIP` | Nipple | Núm ty, phụ kiện | 41512 |
| `PCF` | Pacifier | Ty ngậm | 41513 |
| `BGR` | Bath Gear | Thau, ghế, nón tắm, đồ dùng tắm | 41514 |
| `FMD` | Formula Dispenser | Chia sữa bột | 41515 |
| `BBR` | Bottle Brush and Rack | Cọ, giá úp bình sữa | 41516 |
| `STH` | Storage and Hangers | Tủ, giỏ, móc phơi | 41517 |
| `WRM` | Warmer and Sterilizer | Máy đun nước, hâm sữa, tiệt trùng | 41518 |

**416 · Vệ sinh sơ sinh**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `WIP` | Wipes | Khăn ướt, khăn khô | 41611 |
| `BCL` | Bottle Cleanser | Nước rửa bình sữa, đồ dùng | 41612 |
| `LND` | Laundry | Nước giặt quần áo | 41613 |
| `UOC` | Umbilical and Oral Care | Băng rốn, nước muối, rơ lưỡi | 41614 |
| `EAR` | Ear Care | Vệ sinh tai cho bé | 41615 |
| `CLP` | Clipper | Cắt tóc, bấm móng | 41616 |

**417 · Mỹ phẩm cho bé**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `BTH` | Bath | Tắm, gội cho bé | 41711 |
| `RAS` | Rash | Kem hăm, phấn rôm | 41712 |
| `MSG` | Massage Oil | Dầu, kem mát xa | 41713 |
| `SKC` | Skin Care | Dưỡng da, son môi, chống nắng, nước hoa | 41714 |

**418 · Đồ chơi sơ sinh**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `TTH` | Teether | Ngậm nướu, cắn răng | 41811 |
| `PGY` | Play Gym | Kệ chữ A | 41812 |
| `RTL` | Rattle | Xúc xắc, bóp chíp | 41813 |
| `PMT` | Play Mat | Thảm chơi | 41814 |
| `MOB` | Crib Mobile | Đồ chơi treo nôi | 41815 |

**419 · Chăm sóc sức khỏe sơ sinh**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `HMN` | Health Monitor | Nhiệt kế, huyết áp, cân sức khỏe | 41911 |
| `NAS` | Nasal Care | Hút mũi, xông mũi, dụng cụ uống thuốc | 41912 |
| `REP` | Repellent | Trị/đuổi muỗi, côn trùng | 41913 |
| `MDC` | Medicine Cabinet | Tủ thuốc cho bé | 41914 |

**420 · Xe đẩy, địu**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `STR` | Stroller | Xe đẩy | 42011 |
| `CRR` | Baby Carrier | Địu | 42012 |

**421 · Đồ dùng bé ngủ**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `BNC` | Bouncer | Ghế rung, xích đu | 42111 |
| `CRB` | Crib | Giường, nôi, cũi | 42112 |
| `BDS` | Bedding Set | Bộ quây, ga, nệm | 42113 |
| `BLP` | Blanket and Pillow | Chăn, gối, màn chụp | 42114 |
| `SMT` | Sleeping Mat | Chiếu, tấm lót cho bé | 42115 |
| `NLT` | Night Light | Đèn ngủ | 42116 |

## 5. `Gear` — Đồ dùng

**511 · Đồ dùng bé ăn**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `TCP` | Training Cup | Bình, ly uống nước | 51111 |
| `HCH` | High Chair | Ghế ăn | 51112 |
| `FDB` | Feeding Bottle | Bình tập ăn | 51113 |
| `BIB` | Bib | Yếm ăn | 51114 |
| `FPT` | Food Prep Tool | Dụng cụ chế biến thức ăn | 51115 |
| `TBW` | Tableware | Tô, dĩa, chén, muỗng, đũa | 51116 |
| `FPR` | Food Processor | Đồ dùng xay, nấu thức ăn | 51117 |
| `FST` | Food Storage | Chia, trữ thức ăn | 51118 |

**512 · Sức khỏe, an toàn**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `SFL` | Safety Lock | Bịt góc, khóa an toàn | 51211 |
| `HRG` | Helmet and Raingear | Nón, mũ bảo hiểm, áo mưa, ô | 51212 |
| `SFG` | Safety Gate | Chặn cửa, giường, cầu thang | 51213 |
| `HYG` | Hygiene | Khẩu trang, nước rửa tay | 51214 |
| `BMN` | Baby Monitor | Thiết bị theo dõi, chăm sóc bé | 51215 |

**513 · Đồ dùng vệ sinh**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `PTY` | Potty | Bô, giấy vệ sinh | 51311 |
| `ORC` | Oral Care | Chăm sóc răng miệng cho bé | 51312 |

**514 · Xe tập đi, ghế ngồi ô tô, xe máy**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `WLK` | Baby Walker | Xe tập đi | 51411 |
| `BST` | Baby Seat | Ghế ngồi ô tô | 51412 |
| `MBS` | Motorbike Seat | Ghế, đai xe máy | 51413 |

## 6. `Fashion` — Thời trang cho bé

**611 · Thời trang bé trai**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `MTS` | Boy Top Long Spring Summer | Áo thời trang dài tay Xuân - Hè BT | 61111 |
| `MTW` | Boy Top Long Autumn Winter | Áo thời trang dài tay Thu - Đông BT | 61112 |
| `MTH` | Boy Top Short Sleeve | Áo thời trang cộc tay BT | 61113 |
| `MTN` | Boy Top Sleeveless | Áo thời trang 3 lỗ BT | 61114 |
| `MPS` | Boy Pants Long Spring Summer | Quần thời trang dài Xuân - Hè BT | 61115 |
| `MPW` | Boy Pants Long Autumn Winter | Quần thời trang dài Thu - Đông BT | 61116 |
| `MPH` | Boy Pants Short | Quần thời trang cộc BT | 61117 |
| `MSS` | Boy Set Long Spring Summer | Bộ quần áo thời trang dài tay Xuân - Hè BT | 61118 |
| `MSW` | Boy Set Long Autumn Winter | Bộ quần áo thời trang dài tay Thu - Đông BT | 61119 |
| `MSH` | Boy Set Short Sleeve | Bộ quần áo thời trang cộc tay BT | 61120 |
| `MSN` | Boy Set Sleeveless | Bộ quần áo thời trang 3 lỗ BT | 61121 |
| `MOV` | Boy Overalls | Quần yếm thời trang BT | 61122 |
| `MJK` | Boy Outerwear | Áo khoác, áo phao, gile, len thời trang BT | 61123 |

**612 · Thời trang bé gái**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `FTS` | Girl Top Long Spring Summer | Áo thời trang dài tay Xuân - Hè BG | 61211 |
| `FTW` | Girl Top Long Autumn Winter | Áo thời trang dài tay Thu - Đông BG | 61212 |
| `FTH` | Girl Top Short Sleeve | Áo thời trang cộc tay BG | 61213 |
| `FTN` | Girl Top Sleeveless | Áo thời trang 3 lỗ BG | 61214 |
| `FPS` | Girl Pants Long Spring Summer | Quần thời trang dài Xuân - Hè BG | 61215 |
| `FPW` | Girl Pants Long Autumn Winter | Quần thời trang dài Thu - Đông BG | 61216 |
| `FPH` | Girl Pants Short | Quần thời trang cộc BG | 61217 |
| `FSS` | Girl Set Long Spring Summer | Bộ quần áo thời trang dài tay Xuân - Hè BG | 61218 |
| `FSW` | Girl Set Long Autumn Winter | Bộ quần áo thời trang dài tay Thu - Đông BG | 61219 |
| `FSH` | Girl Set Short Sleeve | Bộ quần áo thời trang cộc tay BG | 61220 |
| `FSN` | Girl Set Sleeveless | Bộ quần áo thời trang 3 lỗ BG | 61221 |
| `FDS` | Girl Dress Long Spring Summer | Váy, đầm thời trang dài Xuân - Hè BG | 61222 |
| `FDW` | Girl Dress Long Autumn Winter | Váy, đầm thời trang dài Thu - Đông BG | 61223 |
| `FDH` | Girl Dress Short | Váy, đầm thời trang cộc BG | 61224 |
| `FOV` | Girl Overalls | Quần, đầm yếm thời trang BG | 61225 |
| `FJK` | Girl Outerwear | Áo khoác, áo phao, gile, len thời trang BG | 61226 |

**613 · Giày, dép**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `MZS` | Boy Shoes Spring Summer | Giày xuân hè bé trai | 61311 |
| `FZS` | Girl Shoes Spring Summer | Giày xuân hè bé gái | 61312 |
| `MZW` | Boy Shoes Autumn Winter | Giày thu đông bé trai | 61313 |
| `FZW` | Girl Shoes Autumn Winter | Giày thu đông bé gái | 61314 |
| `MLS` | Boy Sandals Spring Summer | Dép, sandal xuân hè bé trai | 61315 |
| `FLS` | Girl Sandals Spring Summer | Dép, sandal xuân hè bé gái | 61316 |

**614 · Phụ kiện thời trang**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `MHT` | Boy Hat | Nón, mũ bé trai | 61411 |
| `FHT` | Girl Hat | Nón, mũ bé gái | 61412 |
| `SGL` | Sunglasses | Kính thời trang | 61413 |
| `WAC` | Winter Accessories | Khăn, tất, găng tay, mũ len | 61414 |
| `HAC` | Hair Accessories | Băng đô, nơ, kẹp, vòng | 61415 |
| `BPK` | Backpack | Balo, túi xách cho bé | 61416 |

## 7. _(chưa có `category_level_1`)_ — Đồ chơi

**711 · Đồ chơi thông minh**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `BLK` | Building Blocks | Đồ chơi lắp ráp, xếp hình | 71111 |
| `ART` | Arts and Crafts | Đồ tô màu, cắt dán, đất nặn | 71112 |
| `MUS` | Musical Toy | Đồ chơi đàn nhạc, đồ vật phát nhạc | 71113 |
| `BOK` | Books | Sách, truyện | 71114 |
| `VHR` | Vehicle and Robot | Đồ chơi giao thông, robot | 71115 |
| `WOD` | Wooden Toy | Đồ chơi gỗ | 71116 |
| `FRC` | Friction Toy | Đồ chơi bánh đà | 71117 |
| `ANM` | Animal Toy | Đồ chơi các con vật | 71118 |

**712 · Đồ chơi hướng nghiệp**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `RPL` | Role Play | Đồ chơi nghề nghiệp | 71211 |

**713 · Thú nhồi bông, búp bê**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `PLS` | Plush | Thú nhồi bông | 71311 |
| `DOL` | Doll | Búp bê | 71312 |

**714 · Đồ chơi vận động**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `RDO` | Ride-on | Xe lắc, xe chòi, xe đạp, xe trượt, bập bênh, nhà bóng | 71411 |
| `SWM` | Swim Gear | Phao bơi, bể bơi, đồ bơi | 71412 |

**715 · Pin các loại**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `BAT` | Battery | Pin các loại | 71511 |

**716 · Đồ chơi mùa vụ**

| Mã | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|
| `SMR` | Summer Toy | Đồ chơi Hè | 71611 |
| `HLD` | Holiday Toy | Đồ chơi dịp lễ | 71612 |

## Cần người dùng xem lại

- **`BEV` / `IML` (21313, 21314) có vẻ bị đảo** trong sheet: 21313 "Cháo, cơm, mì… ăn liền" đang mang `Beverage` / `BEV`, còn
  21314 "Nước ép, trà, nước dinh dưỡng" mang `Instant Meal` / `IML`. Claude giữ nguyên như sheet, chưa sửa.
- **Ngành 7 Đồ chơi** chưa có giá trị `category_level_1` (A.3 chỉ có 8 giá trị). Cần thêm (vd. `Toy`) hoặc xếp vào `Other`.
- Cột mã cấp 2 trong sheet còn ghi `Complementary Feeding` / `CFD` ở nhóm 212, 213; theo quy ước cấp 2 không có mã.

## Lịch sử thay đổi

| Ngày | Người sửa | Thay đổi | Lý do |
|---|---|---|---|
| 2026-12-22 | Người dùng chốt cấu trúc, Claude đặt mã | Tạo bảng 3 cấp từ tab Taxonomy: điền mã cấp 1 cho ngành 1–6 và 184 mã cấp 3 còn trống (12 mã đã có giữ nguyên) | Thay bảng mã rời rạc trong ghi chú |
