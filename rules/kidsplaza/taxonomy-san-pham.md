# Phân loại sản phẩm 3 cấp — KidsPlaza

Nguồn: tab Taxonomy của file kế hoạch Digital (người dùng quản lý). Cập nhật 2026-12-22. Bảng này là bản chép để agent đọc;
**sửa ở sheet trước, rồi chép lại vào đây**, hai nơi phải khớp.

| Cấp | Cột trong sheet | Mã | Dùng ở |
|---|---|---|---|
| 1 | Division | `category_level_1` (`Prenatal`, `Nutrition`…) | Tên campaign, thành phần 4 ([naming-convention.md](naming-convention.md) A.3) |
| 2 | Item Category | **Không có mã**. Tên tiếng Việt chính là `pillar` (vd. "Ăn dặm" ≈ `AnDam`) | Tham khảo |
| 3 | Product Group | **Mã chi tiết**: 3 chữ cái IN HOA, mỗi nhóm một mã, không trùng | Phân loại, báo cáo chi tiết |
| 3 | Product Group | **Mã thực tế** (cột "Ad Code (thực tế)"): gộp các nhóm thường chạy chung, vd. tã quần `PDP` + tã dán `TDP` → `DPR` | **Tên ad set**: `content` khi `angle = Catalog` (naming AS8) |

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

## 1. `Prenatal` — Mẹ bầu và sau sinh

**111 · Sữa cho mẹ**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `MML` | `MPM` | Maternity Powdered Milk | Sữa bột cho mẹ | 11111 |
| `MML` | `MRD` | Maternity Ready-to-Drink | Sữa nước cho mẹ | 11112 |

**112 · Thực phẩm cho mẹ**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `MSU` | `MSU` | Maternity Supplement | Thực phẩm chức năng cho mẹ | 11211 |
| `PGR` | `PGR` | Maternity Nutrition Food | Thực phẩm dinh dưỡng cho mẹ | 11212 |

**113 · Vệ sinh cho mẹ**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `MOC` | `MOC` | Maternity Oral Care | Răng, tai, miệng cho mẹ | 11311 |
| `FWS` | `FWS` | Feminine Wash | Dung dịch vệ sinh cho mẹ | 11312 |
| `MPD` | `MPD` | Maternity Pad | Bỉm, BVS cho mẹ | 11313 |

**114 · Mỹ phẩm cho mẹ**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `MCS` | `MCS` | Maternity Cosmetics | Mỹ phẩm cho mẹ | 11411 |
| `MBT` | `MBT` | Maternity Bath | Tắm, gội cho mẹ | 11412 |

**115 · Thời trang cho mẹ**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `MUW` | `MUW` | Maternity Underwear | Đồ lót và phụ kiện cho mẹ | 11512 |
| `PPA` | `PPA` | Postpartum Apparel | Quần áo sau sinh | 11513 |
| `HBG` | `HBG` | Hospital Bag | Túi đi sinh | 11514 |

**116 · Đồ dùng chăm bé**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `BPM` | `BPM` | Breast Pump | Máy hút sữa và phụ kiện | 11611 |
| `BFA` | `BFA` | Breastfeeding Accessories | Thấm sữa, trữ sữa, trợ ty | 11612 |
| `MCL` | `MCL` | Milk Cooler | Giữ nhiệt, bình ủ sữa, đá khô | 11613 |

**117 · Sách nhạc cho mẹ**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `MBM` | `MBM` | Maternity Books and Music | Sách nhạc cho mẹ | 11711 |

**118 · Sức khỏe, an toàn cho mẹ**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `CDM` | `CDM` | Condom | Bao cao su | 11811 |

**119 · Thực phẩm gia đình**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `FMF` | `FMF` | Family Food | Thực phẩm gia đình | 11911 |
| `FRZ` | `FRZ` | Frozen Food | Thực phẩm đông lạnh | 11912 |
| `FRT` | `FRT` | Fruit | Hoa quả | 11913 |
| `VEG` | `VEG` | Vegetable | Rau củ | 11914 |
| `FSE` | `FSE` | Family Seasoning | Gia vị gia đình | 11915 |

**120 · Vệ sinh nhà cửa**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `DSW` | `DSW` | Dishwashing Liquid | Nước rửa chén đĩa | 12011 |
| `FLC` | `FLC` | Floor Cleaner | Nước lau bếp, lau sàn | 12012 |

## 2. `Nutrition` — Sữa bột, thực phẩm cho bé

**211 · Sữa cho bé**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `PWD` | `PWD` | Powdered Milk | Sữa bột công thức | 21111 |
| `RTD` | `RTD` | Ready-to-Drink | Sữa nước cho bé | 21112 |

**212 · Váng sữa, sữa chua, phô mai**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `FER` | `FER` | Fermented Food | Váng sữa, sữa chua, phô mai | 21211 |

**213 · Ăn dặm**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `CER` | `CER` | Cereal | Bột ăn dặm, gạo | 21311 |
| `SNK` | `SNK` | Snack | Bánh ăn dặm, thực phẩm 4-12m | 21312 |
| `IML` | `IML` | Instant Meal | Cháo, cơm, mì, thực phẩm chế biến - ăn liền | 21313 |
| `BEV` | `BEV` | Beverage | Nước ép, trà, nước dinh dưỡng | 21314 |
| `PUR` | `PUR` | Puree | Trái cây nghiền, dinh dưỡng đóng lọ | 21315 |
| `TSN` | `TSN` | Toddler Snack | Bánh, kẹo dinh dưỡng, thực phẩm + 1 year | 21316 |
| `SEA` | `SEA` | Seasoning | Gia vị, thực phẩm chế biến | 21317 |

**214 · Thực phẩm chức năng cho bé**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `VTM` | `VTM` | Vitamin and Supplement | Thực phẩm chức năng cho bé | 21411 |

## 3. `Diaper` — Bỉm, tã cho bé

**311 · Bỉm, tã cho bé**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `INS` | `INS` | Insert | Miếng lót | 31111 |
| `DPR` | `PDP` | Pant Diaper | Tã quần | 31112 |
| `DPR` | `TDP` | Tape Diaper | Tã dán | 31113 |

## 4. `Infant` — Đồ sơ sinh

**411 · Quần áo sơ sinh - basic**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `NWB` | `NTS` | Newborn Top Long Sleeve Spring Summer | Áo sơ sinh dài tay Xuân - Hè | 41111 |
| `NWB` | `NTW` | Newborn Top Long Sleeve Autumn Winter | Áo sơ sinh dài tay Thu - Đông | 41112 |
| `NWB` | `NTN` | Newborn Top Sleeveless | Áo sơ sinh 3 lỗ | 41113 |
| `NWB` | `NTH` | Newborn Top Short Sleeve | Áo sơ sinh cộc tay | 41114 |
| `NWB` | `NPS` | Newborn Pants Long Spring Summer | Quần sơ sinh dài Xuân - Hè | 41115 |
| `NWB` | `NPW` | Newborn Pants Long Autumn Winter | Quần sơ sinh dài Thu - Đông | 41116 |
| `NWB` | `NPH` | Newborn Pants Short | Quần sơ sinh cộc | 41117 |
| `NWB` | `NSN` | Newborn Set Sleeveless | Bộ quần áo sơ sinh 3 lỗ | 41118 |
| `NWB` | `NSS` | Newborn Set Long Sleeve Spring Summer | Bộ quần áo sơ sinh dài tay Xuân - Hè | 41119 |
| `NWB` | `NSW` | Newborn Set Long Sleeve Autumn Winter | Bộ quần áo sơ sinh dài tay Thu - Đông | 41120 |
| `NWB` | `NSH` | Newborn Set Short Sleeve | Bộ quần áo sơ sinh cộc tay | 41121 |
| `NWB` | `NBS` | Newborn Bodysuit Long Spring Summer | Body sơ sinh dài Xuân - Hè | 41122 |
| `NWB` | `NBW` | Newborn Bodysuit Long Autumn Winter | Body sơ sinh dài Thu - Đông | 41123 |
| `NWB` | `NBH` | Newborn Bodysuit Short | Body sơ sinh cộc | 41124 |
| `NGS` | `NGS` | Newborn Gift Set | Set quà tặng sơ sinh, combo đồ đi sinh | 41125 |

**412 · Quần áo sơ sinh - thời trang bé trai**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `NWB` | `BTS` | Boy Newborn Top Long Spring Summer | Áo sơ sinh tt dài tay Xuân - Hè BT | 41211 |
| `NWB` | `BTW` | Boy Newborn Top Long Autumn Winter | Áo sơ sinh tt dài tay Thu - Đông BT | 41212 |
| `NWB` | `BPS` | Boy Newborn Pants Long Spring Summer | Quần sơ sinh tt dài Xuân - Hè BT | 41215 |
| `NWB` | `BPH` | Boy Newborn Pants Short | Quần sơ sinh tt cộc BT | 41217 |
| `NWB` | `BSS` | Boy Newborn Set Long Spring Summer | Bộ quần áo sơ sinh tt dài tay Xuân - Hè BT | 41218 |
| `NWB` | `BSW` | Boy Newborn Set Long Autumn Winter | Bộ quần áo sơ sinh tt dài tay Thu - Đông BT | 41219 |
| `NWB` | `BSH` | Boy Newborn Set Short Sleeve | Bộ quần áo sơ sinh tt cộc tay BT | 41220 |
| `NWB` | `BSN` | Boy Newborn Set Sleeveless | Bộ quần áo sơ sinh tt 3 lỗ BT | 41221 |
| `NWB` | `BBS` | Boy Newborn Bodysuit Long Spring Summer | Body sơ sinh tt dài Xuân - Hè BT | 41222 |
| `NWB` | `BBW` | Boy Newborn Bodysuit Long Autumn Winter | Body sơ sinh tt dài Thu - Đông BT | 41223 |
| `NWB` | `BBH` | Boy Newborn Bodysuit Short | Body sơ sinh tt cộc BT | 41224 |
| `NWB` | `BOV` | Boy Newborn Overalls | Quần yếm sơ sinh tt BT | 41225 |
| `NWB` | `BJK` | Boy Newborn Outerwear | Áo khoác, áo phao, gile, len sơ sinh tt BT | 41226 |

**413 · Quần áo sơ sinh - thời trang bé gái**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `NWB` | `GTW` | Girl Newborn Top Long Autumn Winter | Áo sơ sinh tt dài tay Thu - Đông BG | 41312 |
| `NWB` | `GTH` | Girl Newborn Top Short Sleeve | Áo sơ sinh tt cộc tay BG | 41313 |
| `NWB` | `GPH` | Girl Newborn Pants and Dress Short | Quần, đầm sơ sinh tt cộc BG | 41317 |
| `NWB` | `GSS` | Girl Newborn Set Long Spring Summer | Bộ quần áo sơ sinh tt dài tay Xuân - Hè BG | 41318 |
| `NWB` | `GSW` | Girl Newborn Set Long Autumn Winter | Bộ quần áo sơ sinh tt dài tay Thu - Đông BG | 41319 |
| `NWB` | `GSH` | Girl Newborn Set Short Sleeve | Bộ quần áo sơ sinh tt cộc tay BG | 41320 |
| `NWB` | `GSN` | Girl Newborn Set Sleeveless | Bộ quần áo sơ sinh tt 3 lỗ BG | 41321 |
| `NWB` | `GBS` | Girl Newborn Bodysuit Long Spring Summer | Body sơ sinh tt dài Xuân - Hè BG | 41322 |
| `NWB` | `GBW` | Girl Newborn Bodysuit Long Autumn Winter | Body sơ sinh tt dài Thu - Đông BG | 41323 |
| `NWB` | `GBH` | Girl Newborn Bodysuit Short | Body sơ sinh tt cộc BG | 41324 |
| `NWB` | `GDS` | Girl Newborn Dress Long Spring Summer | Váy, đầm sơ sinh tt dài Xuân - Hè BG | 41325 |
| `NWB` | `GDH` | Girl Newborn Dress Short | Váy, đầm sơ sinh tt cộc BG | 41327 |
| `NWB` | `GOV` | Girl Newborn Overalls | Quần, đầm yếm sơ sinh tt BG | 41328 |
| `NWB` | `GJK` | Girl Newborn Outerwear | Áo khoác, áo phao, gile, len sơ sinh tt BG | 41329 |

**414 · Phụ kiện sơ sinh**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `TWL` | `TWL` | Baby Towel | Khăn tắm, khăn sữa, khăn mặt | 41411 |
| `NAC` | `NAC` | Newborn Accessories | Bao tay, bao chân, mũ, yếm, tã | 41412 |
| `FWR` | `PWS` | Prewalker Shoes | Giầy tập đi | 41413 |
| `FWR` | `PSD` | Prewalker Sandals | Sandal, dép tập đi | 41414 |
| `SCK` | `SCK` | Newborn Socks | Tất sơ sinh | 41415 |
| `SWD` | `SWD` | Swaddle | Khăn quấn, khăn ủ, chăn ủ | 41416 |

**415 · Đồ dùng sơ sinh**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `BTL` | `BTL` | Bottle | Bình sữa | 41511 |
| `NIP` | `NIP` | Nipple | Núm ty, phụ kiện | 41512 |
| `PCF` | `PCF` | Pacifier | Ty ngậm | 41513 |
| `BGR` | `BGR` | Bath Gear | Thau, ghế, nón tắm, đồ dùng tắm | 41514 |
| `FMD` | `FMD` | Formula Dispenser | Chia sữa bột | 41515 |
| `BBR` | `BBR` | Bottle Brush and Rack | Cọ, giá úp bình sữa | 41516 |
| `STH` | `STH` | Storage and Hangers | Tủ, giỏ, móc phơi | 41517 |
| `WRM` | `WRM` | Warmer and Sterilizer | Máy đun nước, hâm sữa, tiệt trùng | 41518 |

**416 · Vệ sinh sơ sinh**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `WIP` | `WIP` | Wipes | Khăn ướt, khăn khô | 41611 |
| `BCL` | `BCL` | Bottle Cleanser | Nước rửa bình sữa, đồ dùng | 41612 |
| `LND` | `LND` | Laundry | Nước giặt quần áo | 41613 |
| `UOC` | `UOC` | Umbilical and Oral Care | Băng rốn, nước muối, rơ lưỡi | 41614 |
| `EAR` | `EAR` | Ear Care | Vệ sinh tai cho bé | 41615 |
| `CLP` | `CLP` | Clipper | Cắt tóc, bấm móng | 41616 |

**417 · Mỹ phẩm cho bé**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `BTH` | `BTH` | Bath | Tắm, gội cho bé | 41711 |
| `RAS` | `RAS` | Rash | Kem hăm, phấn rôm | 41712 |
| `MSG` | `MSG` | Massage Oil | Dầu, kem mát xa | 41713 |
| `DER` | `DER` | Skin Care | Dưỡng da, son môi, chống nắng, nước hoa | 41714 |

**418 · Đồ chơi sơ sinh**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `TTH` | `TTH` | Teether | Ngậm nướu, cắn răng | 41811 |
| `PGY` | `PGY` | Play Gym | Kệ chữ A | 41812 |
| `RTL` | `RTL` | Rattle | Xúc xắc, bóp chíp | 41813 |
| `PMT` | `PMT` | Play Mat | Thảm chơi | 41814 |
| `MOB` | `MOB` | Crib Mobile | Đồ chơi treo nôi | 41815 |

**419 · Chăm sóc sức khỏe sơ sinh**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `HMN` | `HMN` | Health Monitor | Nhiệt kế, huyết áp, cân sức khỏe | 41911 |
| `NAS` | `NAS` | Nasal Care | Hút mũi, xông mũi, dụng cụ uống thuốc | 41912 |
| `REP` | `REP` | Repellent | Trị/đuổi muỗi, côn trùng | 41913 |
| `MDC` | `MDC` | Medicine Cabinet | Tủ thuốc cho bé | 41914 |

**420 · Xe đẩy, địu**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `STR` | `STR` | Stroller | Xe đẩy | 42011 |
| `CRR` | `CRR` | Baby Carrier | Địu | 42012 |

**421 · Đồ dùng bé ngủ**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `BNC` | `BNC` | Bouncer | Ghế rung, xích đu | 42111 |
| `CRB` | `CRB` | Crib | Giường, nôi, cũi | 42112 |
| `BDS` | `BDS` | Bedding Set | Bộ quây, ga, nệm | 42113 |
| `BLP` | `BLP` | Blanket and Pillow | Chăn, gối, màn chụp | 42114 |
| `SMT` | `SMT` | Sleeping Mat | Chiếu, tấm lót cho bé | 42115 |
| `NLT` | `NLT` | Night Light | Đèn ngủ | 42116 |

## 5. `Gear` — Đồ dùng

**511 · Đồ dùng bé ăn**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `TCP` | `TCP` | Training Cup | Bình, ly uống nước | 51111 |
| `FED` | `HCH` | High Chair | Ghế ăn | 51112 |
| `FED` | `FDB` | Feeding Bottle | Bình tập ăn | 51113 |
| `FED` | `BIB` | Bib | Yếm ăn | 51114 |
| `FED` | `FPT` | Food Prep Tool | Dụng cụ chế biến thức ăn | 51115 |
| `FED` | `TBW` | Tableware | Tô, dĩa, chén, muỗng, đũa | 51116 |
| `FED` | `FPR` | Food Processor | Đồ dùng xay, nấu thức ăn | 51117 |
| `FED` | `FST` | Food Storage | Chia, trữ thức ăn | 51118 |

**512 · Sức khỏe, an toàn**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `SFL` | `SFL` | Safety Lock | Bịt góc, khóa an toàn | 51211 |
| `HRG` | `HRG` | Helmet and Raingear | Nón, mũ bảo hiểm, áo mưa, ô | 51212 |
| `SFG` | `SFG` | Safety Gate | Chặn cửa, giường, cầu thang | 51213 |
| `HYG` | `HYG` | Hygiene | Khẩu trang, nước rửa tay | 51214 |
| `BMN` | `BMN` | Baby Monitor | Thiết bị theo dõi, chăm sóc bé | 51215 |

**513 · Đồ dùng vệ sinh**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `PTY` | `PTY` | Potty | Bô, giấy vệ sinh | 51311 |
| `ORC` | `ORC` | Oral Care | Chăm sóc răng miệng cho bé | 51312 |

**514 · Xe tập đi, ghế ngồi ô tô, xe máy**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `WLK` | `WLK` | Baby Walker | Xe tập đi | 51411 |
| `BST` | `BST` | Baby Seat | Ghế ngồi ô tô | 51412 |
| `MBS` | `MBS` | Motorbike Seat | Ghế, đai xe máy | 51413 |

## 6. `Fashion` — Thời trang cho bé

**611 · Thời trang bé trai**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `APR` | `MTS` | Boy Top Long Spring Summer | Áo thời trang dài tay Xuân - Hè BT | 61111 |
| `APR` | `MTW` | Boy Top Long Autumn Winter | Áo thời trang dài tay Thu - Đông BT | 61112 |
| `APR` | `MTH` | Boy Top Short Sleeve | Áo thời trang cộc tay BT | 61113 |
| `APR` | `MTN` | Boy Top Sleeveless | Áo thời trang 3 lỗ BT | 61114 |
| `APR` | `MPS` | Boy Pants Long Spring Summer | Quần thời trang dài Xuân - Hè BT | 61115 |
| `APR` | `MPW` | Boy Pants Long Autumn Winter | Quần thời trang dài Thu - Đông BT | 61116 |
| `APR` | `MPH` | Boy Pants Short | Quần thời trang cộc BT | 61117 |
| `APR` | `MSS` | Boy Set Long Spring Summer | Bộ quần áo thời trang dài tay Xuân - Hè BT | 61118 |
| `APR` | `MSW` | Boy Set Long Autumn Winter | Bộ quần áo thời trang dài tay Thu - Đông BT | 61119 |
| `APR` | `MSH` | Boy Set Short Sleeve | Bộ quần áo thời trang cộc tay BT | 61120 |
| `APR` | `MSN` | Boy Set Sleeveless | Bộ quần áo thời trang 3 lỗ BT | 61121 |
| `APR` | `MOV` | Boy Overalls | Quần yếm thời trang BT | 61122 |
| `APR` | `MJK` | Boy Outerwear | Áo khoác, áo phao, gile, len thời trang BT | 61123 |

**612 · Thời trang bé gái**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `APR` | `FTS` | Girl Top Long Spring Summer | Áo thời trang dài tay Xuân - Hè BG | 61211 |
| `APR` | `FTW` | Girl Top Long Autumn Winter | Áo thời trang dài tay Thu - Đông BG | 61212 |
| `APR` | `FTH` | Girl Top Short Sleeve | Áo thời trang cộc tay BG | 61213 |
| `APR` | `FTN` | Girl Top Sleeveless | Áo thời trang 3 lỗ BG | 61214 |
| `APR` | `FPS` | Girl Pants Long Spring Summer | Quần thời trang dài Xuân - Hè BG | 61215 |
| `APR` | `FPW` | Girl Pants Long Autumn Winter | Quần thời trang dài Thu - Đông BG | 61216 |
| `APR` | `FPH` | Girl Pants Short | Quần thời trang cộc BG | 61217 |
| `APR` | `FSS` | Girl Set Long Spring Summer | Bộ quần áo thời trang dài tay Xuân - Hè BG | 61218 |
| `APR` | `FSW` | Girl Set Long Autumn Winter | Bộ quần áo thời trang dài tay Thu - Đông BG | 61219 |
| `APR` | `FSH` | Girl Set Short Sleeve | Bộ quần áo thời trang cộc tay BG | 61220 |
| `APR` | `FSN` | Girl Set Sleeveless | Bộ quần áo thời trang 3 lỗ BG | 61221 |
| `APR` | `FDS` | Girl Dress Long Spring Summer | Váy, đầm thời trang dài Xuân - Hè BG | 61222 |
| `APR` | `FDW` | Girl Dress Long Autumn Winter | Váy, đầm thời trang dài Thu - Đông BG | 61223 |
| `APR` | `FDH` | Girl Dress Short | Váy, đầm thời trang cộc BG | 61224 |
| `APR` | `FOV` | Girl Overalls | Quần, đầm yếm thời trang BG | 61225 |
| `APR` | `FJK` | Girl Outerwear | Áo khoác, áo phao, gile, len thời trang BG | 61226 |

**613 · Giày, dép**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `FWR` | `MZS` | Boy Shoes Spring Summer | Giày xuân hè bé trai | 61311 |
| `FWR` | `FZS` | Girl Shoes Spring Summer | Giày xuân hè bé gái | 61312 |
| `FWR` | `MZW` | Boy Shoes Autumn Winter | Giày thu đông bé trai | 61313 |
| `FWR` | `FZW` | Girl Shoes Autumn Winter | Giày thu đông bé gái | 61314 |
| `FWR` | `MLS` | Boy Sandals Spring Summer | Dép, sandal xuân hè bé trai | 61315 |
| `FWR` | `FLS` | Girl Sandals Spring Summer | Dép, sandal xuân hè bé gái | 61316 |

**614 · Phụ kiện thời trang**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `HAT` | `MHT` | Boy Hat | Nón, mũ bé trai | 61411 |
| `HAT` | `FHT` | Girl Hat | Nón, mũ bé gái | 61412 |
| `ACS` | `SGL` | Sunglasses | Kính thời trang | 61413 |
| `ACS` | `WAC` | Winter Accessories | Khăn, tất, găng tay, mũ len | 61414 |
| `ACS` | `HAC` | Hair Accessories | Băng đô, nơ, kẹp, vòng | 61415 |
| `BPK` | `BPK` | Backpack | Balo, túi xách cho bé | 61416 |

## 7. _(chưa có `category_level_1`)_ — Đồ chơi

> **Cảnh báo khi set ads (TX1):** ngành Đồ chơi **mặc định không chạy ads**, nên không cần `category_level_1`. Agent không tự đề xuất hay lập plan cho ngành này. Khi plan hoặc thông báo set ads có ad set dùng mã `content` thuộc ngành 7 (bảng dưới), agent phải cảnh báo rõ trong bảng plan: "Ngành Đồ chơi mặc định không chạy ads, xác nhận đúng ý?" và chờ người dùng xác nhận riêng trước khi lập plan tiếp. Cảnh báo không áp dụng cho nhóm 418 Đồ chơi sơ sinh (thuộc ngành 4 Infant).

**711 · Đồ chơi thông minh**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `BLK` | `BLK` | Building Blocks | Đồ chơi lắp ráp, xếp hình | 71111 |
| `ART` | `ART` | Arts and Crafts | Đồ tô màu, cắt dán, đất nặn | 71112 |
| `MUS` | `MUS` | Musical Toy | Đồ chơi đàn nhạc, đồ vật phát nhạc | 71113 |
| `BOK` | `BOK` | Books | Sách, truyện | 71114 |
| `VHR` | `VHR` | Vehicle and Robot | Đồ chơi giao thông, robot | 71115 |
| `WOD` | `WOD` | Wooden Toy | Đồ chơi gỗ | 71116 |
| `FRC` | `FRC` | Friction Toy | Đồ chơi bánh đà | 71117 |
| `ANM` | `ANM` | Animal Toy | Đồ chơi các con vật | 71118 |

**712 · Đồ chơi hướng nghiệp**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `RPL` | `RPL` | Role Play | Đồ chơi nghề nghiệp | 71211 |

**713 · Thú nhồi bông, búp bê**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `PLS` | `PLS` | Plush | Thú nhồi bông | 71311 |
| `DOL` | `DOL` | Doll | Búp bê | 71312 |

**714 · Đồ chơi vận động**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `RDO` | `RDO` | Ride-on | Xe lắc, xe chòi, xe đạp, xe trượt, bập bênh, nhà bóng | 71411 |
| `SWM` | `SWM` | Swim Gear | Phao bơi, bể bơi, đồ bơi | 71412 |

**715 · Pin các loại**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `BAT` | `BAT` | Battery | Pin các loại | 71511 |

**716 · Đồ chơi mùa vụ**

| Mã thực tế | Mã chi tiết | Product group | Tên tiếng Việt | Mã nhóm |
|---|---|---|---|---|
| `SMR` | `SMR` | Summer Toy | Đồ chơi Hè | 71611 |
| `HLD` | `HLD` | Holiday Toy | Đồ chơi dịp lễ | 71612 |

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
