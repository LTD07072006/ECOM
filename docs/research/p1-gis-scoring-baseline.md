# P1.1 — Nền tảng Chấm điểm GIS, Ma trận Độ nhạy & Phân tích Hòa vốn (Case Study: Mở Quán Cà Phê tại TP. Huế)

- **Ngày chạy kiểm chứng:** `24/12/2026`
- **Mốc mã nguồn:** nhánh `main`, commit `11c3a96` (`11c3a96361db7545e155e86f09e9cb8137ea93d4`)
- **Phương pháp:** Chạy trực tiếp các hàm thật trong `src/features/hue/` (`buildSiteCandidates`, `rankTopSites`, `scoreSitesDetailed`, `buildCompareAnalysis` — gọi nội bộ `buildVerdict`, `computeDemandReferenceComponents`, `compareDemandNormalization`, `financeReadout`, `ordersToMatchOrBeat`, `buildCumulativeCashFlow`, `evaluateCandidate`) bằng **Bun 1.4.5** trên bộ dữ liệu xuất bản `public/hue/*.geojson`. Script chạy tạm đặt ngoài repo nên không làm thay đổi mã nguồn hay dữ liệu.
- **Tuyên bố phạm vi:** Mọi điểm số GIS là **bách phân vị sàng lọc tương đối** so với tập tâm phường tham chiếu (`n = 38` ở `0.5 km` và `1.0 km`; `n = 36` ở `0.25 km`), **không** phải dự báo doanh thu, xác suất thành công hay kết luận pháp lý. Các con số tài chính ở Mục 6 là **kịch bản giả định minh họa** do người phân tích tự nhập để kiểm chứng công thức trong code, không phải báo giá thuê thật.

---

## 1. Mốc dữ liệu & phiên bản công thức

| Thuộc tính / Tệp | Giá trị xác nhận từ code | Ghi chú |
|---|---|---|
| `SITE_REFERENCE_VERSION` | `bbd65b10320ea05a` | Khớp `SITE_REFERENCE_COUNTS` cho cả 5 lớp |
| `SITE_FORMULA_VERSION` | `hue-site-score.v2` | Chế độ cầu mặc định cho ngành hẹp `cafe`: `multi-ward` (lưới giao cắt 25×25) |
| `SITE_CANDIDATE_RULES` | `hue-site-candidates.v2` | Loại POI phi thương mại (`NON_COMMERCIAL_CANDIDATE_KINDS`) |
| `DEMAND_NORM_FORMULA_VERSION` | `hue-site-score.v3-norm-preview` | Xem trước P1.3 chuẩn hóa cầu độc lập (`pPop`, `pSites`) |
| `public/hue/city.geojson` | `1` đối tượng | Đường bao toàn TP. Huế |
| `public/hue/wards.geojson` | `40` đơn vị | `38/40` đơn vị có POI tham chiếu; 2 xã có `0` POI: `20179` (`Xã Nam Đông`), `20182` (`Xã Long Quảng`) |
| `public/hue/roads.geojson` | `30.444` đoạn | Dùng tính `main`, `local`, khoảng cách thẳng tới tim đường chính gần nhất |
| `public/hue/pois.geojson` | `2.935` POI | Riêng `kind="cafe"`: **`318` POI** toàn TP (`235` có tên); **Phường Thuận Hóa (`19789`)**: **`139` POI** (`116` có tên) |
| `public/hue/companies.geojson` | `881` điểm | `862` Overture Places (`overture-place`) + `17` OSM mẫu + `2` OSM `review` (sau làm sạch commit `11c3a96`) |

**Công thức thô 3 trục trong `src/features/hue/site-score.ts`:**
- **Cầu (`demand`, dòng 1854–1855):** `raw.demand = proxy + companies`, trong đó `proxy` là dân số cư trú ước tính trong vòng hình học theo mật độ phân bố đều của các phường giao cắt (dùng quy mô dân số hồ sơ sắp xếp 2025, tổng 40 phường = `1.432.986`, **khác** dân số trung bình Niên giám `1.190.336`).
- **Cạnh tranh (`competition`, dòng 2884–2887):** bách phân vị midrank nghịch đảo trên `-(countedCompetitorCount)` — ít quán cà phê ghi nhận hơn thì điểm cạnh tranh cao hơn.
- **Tiếp cận (`access`, dòng 1856):** `raw.access = main + local` — cộng ngang số đoạn đường chính và số đoạn đường hẻm/nội bộ cắt vòng (chưa phân biệt trọng số).
- **Trọng số mặc định `cafe`:** `40 / 35 / 25` (`demand / competition / access`).

---

## 2. Top 5 vị trí xếp hạng cao nhất (ngành `cafe`, trọng số `40/35/25`)

### 2.1 Tập ứng viên toàn TP. Huế sau bộ lọc `hue-site-candidates.v2`

| Bước lọc (`buildSiteCandidates`) | Số lượng |
|---|---:|
| Tổng POI đầu vào (`examined`) | `2.935` |
| Loại — không tên (`candidate:unnamed`) | `-1.185` |
| Loại — phi thương mại (`candidate:non-commercial`) | `-684` |
| Loại — trùng tọa độ (`candidate:duplicate-coordinate`) | `-2` |
| **Ứng viên hợp lệ (`valid`)** | **`1.064`** |
| Chấm đủ 3 trục (`eligible`) | `1.063` *(loại 1 điểm do `reason:sparse` / `missing:access`)* |

### 2.2 Top 5 toàn TP. Huế — bán kính `0.5 km` (`diverse: true`, khoảng cách tối thiểu `250 m`)

| Hạng | Tên điểm (`osm_id`) | `kind` | Phường (`code`) | Tọa độ (`lon, lat`) | Điểm tổng | D / C / A (%) | Cà phê cạnh tranh | Cơ sở KD (`companies`) | Dân số bán kính (`proxy`) | Đường (`main` / `local`) | Đường chính gần nhất |
|---:|---|---|---|---|---:|---|---:|---:|---:|---|---|
| 1 | `P.K Home` (`node/6831990515`) | `bakery` | Phường Phú Xuân (`19753`) | `107.5698051, 16.4798402` | **85,92** *(85.9211)* | 94,74 / 65,79 / 100,00 | **0** *(thin)* | 6 | 9.855,08 | 0 / 96 | *Không có trong vòng* (`null`) |
| 2 | `Kim chi` (`node/14284517411`) | `stationery` | Phường Phú Xuân (`19753`) | `107.5787486, 16.4918345` | **85,26** *(85.2632)* | 94,74 / 65,79 / 97,37 | **0** *(thin)* | 3 | 8.034,20 | 13 / 66 | Đào Duy Anh (`secondary`, `23,8 m`) |
| 3 | `Minh Bia Lạnh` (`node/13243337501`) | `pub` | Phường An Cựu (`19815`) | `107.6081414, 16.4554369` | **84,87** *(84.8684)* | 92,11 / 65,79 / 100,00 | **0** *(thin)* | 21 | 2.599,43 | 3 / 98 | Hoàng Quốc Việt (`secondary`, `403,0 m`) |
| 3 | `Winmart` (`node/13432080155`) | `convenience` | Phường Vỹ Dạ (`19777`) | `107.6012426, 16.4833055` | **84,87** *(84.8684)* | 92,11 / 65,79 / 100,00 | **0** *(thin)* | 13 | 3.190,52 | 6 / 83 | Phạm Văn Đồng (`primary`, `14,1 m`) |
| 5 | `Doanh Nghiệp Tư Nhân Vinh Bình` (`node/14305374235`) | `trade` | Phường Phú Xuân (`19753`) | `107.5586973, 16.4796214` | **84,61** *(84.6053)* | 94,74 / 65,79 / 94,74 | **0** *(thin)* | 4 | 5.906,65 | 18 / 51 | Tăng Bạt Hổ (`secondary`, `3,2 m`) |

*Ghi chú:* Khi đặt `diverse: false` (`skipped = 0`), vị trí thứ 5 là `2T Baby` (`node/13432085510`, `baby_goods`, Vỹ Dạ, `107.6012299, 16.4832274`, đồng hạng 3 ở `84,8684`, cách `Winmart` < 250 m nên bị lọc bởi quy tắc đa dạng hóa). Chỉ duy nhất `Vinh Bình` có `address` trong OSM (`45 Tăng Bạt Hổ, P. Tây Lộc, Q. Phú Xuân, TP. Huế`); 4 điểm còn lại đều `address: null`.

### 2.3 Top 5 toàn TP. Huế — bán kính `1.0 km` (`diverse: true`, khoảng cách tối thiểu `250 m`)

| Hạng | Tên điểm (`osm_id`) | `kind` | Phường (`code`) | Tọa độ (`lon, lat`) | Điểm tổng | D / C / A (%) | Cà phê cạnh tranh | Cơ sở KD (`companies`) | Dân số bán kính (`proxy`) | Đường (`main` / `local`) | Đường chính gần nhất |
|---:|---|---|---|---|---:|---|---:|---:|---:|---|---|
| 1 | `nhà Na` (`node/4646235189`) | `guest_house` | Phường Dương Nỗ (`19909`) | `107.6015127, 16.5070861` | **81,12** *(81.1184)* | 84,21 / 69,74 / 92,11 | **0** *(thin)* | 4 | 4.849,96 | 7 / 190 | Đường Thuận An (`trunk`, `54,0 m`) |
| 2 | `Doanh Nghiệp Tư Nhân Kim Thuận` (`node/14305328596`) | `trade` *(review)* | Phường Hương An (`19804`) | `107.558191, 16.492516` | **79,87** *(79.8684)* | 86,84 / 69,74 / 82,89 | **0** *(thin)* | 11 | 5.793,78 | 20 / 143 | Nguyễn Văn Linh (`secondary`, `388,7 m`) |
| 3 | `Quầy Thuốc Y Học Cổ Truyền Việt Nhật` (`node/5295612123`) | `pharmacy` | Phường Thanh Thủy (`19969`) | `107.6259602, 16.459327` | **76,91** *(76.9079)* | 86,84 / 69,74 / 71,05 | **0** *(thin)* | 4 | 5.533,25 | 16 / 109 | Đường tỉnh 1 (`secondary`, `11,7 m`) |
| 4 | `Nhà thuốc Thiên Thai` (`node/13947938742`) | `pharmacy` | Phường An Cựu (`19815`) | `107.5899041, 16.4291053` | **76,64** *(76.6447)* | 89,47 / 69,74 / 65,79 | **0** *(thin)* | 4 | 8.621,22 | 11 / 107 | Võ Văn Kiệt (`primary`, `203,5 m`) |
| 5 | `Trung tâm Thương mại Quảng Điền ( chợ Sịa)` (`node/5811636624`) | `supermarket` | Xã Quảng Điền (`19867`) | `107.5128999, 16.5812157` | **74,28** *(74.2763)* | 73,68 / 69,74 / 81,58 | **0** *(thin)* | 6 | 2.858,97 | 24 / 136 | Nguyễn Vịnh (`secondary`, `71,8 m`) |

*Ghi chú:* Khi đặt `diverse: false`, vị trí thứ 5 là `Nhà Thuốc Mai Hiền` (`node/5295612125`, `pharmacy`, `3 Thiên Thai`, An Cựu, `107.5901719, 16.4303857`, đồng hạng 4 ở `76,6447`). `Doanh Nghiệp Tư Nhân Kim Thuận` (`node/14305328596`) mang nhãn `verification="review"` (trùng tọa độ với `node/14305374230`) và địa chỉ nguồn ghi `296 Lý Thái Tổ, P. Hương Sơ, TP. Huế`.

> **Phát hiện quan trọng từ Top 5 sau `hue-site-candidates.v2`:**  
> Bộ lọc đã loại sạch chùa chiền, trường học, nghĩa trang và hạ tầng công cộng khỏi Top 5 (cải thiện rõ rệt so với giai đoạn trước `11c3a96`). Tuy nhiên, **10/10 điểm Top 5 (cả `0.5 km` và `1.0 km`) vẫn có `matchedPoiCount = 0` (`thinSample = true`)** — phần lớn là hiệu thuốc, tiệm tạp hóa, đại lý tôn thép/VLXD (`trade`) hoặc văn phòng phẩm tại các vùng ít phủ quán cà phê trên OSM. Do đó, **không thể chọn mặt bằng Case Study trực tiếp từ Top 5 toàn TP**, mà phải lọc trong địa bàn mục tiêu (Phường Thuận Hóa) và kiểm chứng thực địa.

### 2.4 Tham chiếu bổ sung: Top 5 khi lọc riêng Phường Thuận Hóa (`wardCode = "19789"`, `549` ứng viên hợp lệ)

| Bán kính | Hạng | Tên điểm (`osm_id`, `kind`) | Tọa độ | Điểm tổng | D / C / A (%) | Cà phê | Cơ sở KD | `proxy` | `main`/`local` |
|---|---:|---|---|---:|---|---:|---:|---:|---|
| `0.5 km` | 1 | `Amber Homestay Huế` (`node/13706048892`, `hotel`) | `107.561803, 16.4539125` | **70,07** | 94,74 / 22,37 / 97,37 | 1 | 2 | 6.364,22 | 25 / 55 |
| `0.5 km` | 2 | `43 House Coffee` (`node/13245044001`, `cafe`) | `107.5864399, 16.4481962` | **67,17** | 97,37 / 9,21 / 100,00 | 4 | 23 | 10.200,71 | 0 / 90 |
| `0.5 km` | 3 | `Thúy Mỳ Quảng` (`node/11618094592`, `restaurant`) | `107.5893097, 16.4509373` | **66,58** | 94,74 / 10,53 / 100,00 | 3 | 21 | 8.978,24 | 0 / 91 |
| `0.5 km` | 4 | `BA.LO` (`node/11400859601`, `cafe`) | `107.584938, 16.4504375` | **66,38** | 97,37 / 7,89 / 98,68 | 7 | 23 | 10.263,40 | 1 / 86 |
| `0.5 km` | 4 | `WinMart+` (`node/13664777539`, `convenience`) | `107.5914507, 16.4522284` | **66,38** | 94,74 / 11,84 / 97,37 | 2 | 25 | 7.457,98 | 0 / 86 |
| `1.0 km` | 1 | `Ben Ngu Market` (`way/513649271`, `marketplace`) | `107.5839407, 16.4552145` | **67,11** | 100,00 / 7,89 / 97,37 | 40 | 88 | 40.724,88 | 17 / 230 |
| `1.0 km` | 2 | `Amber Homestay Huế` (`node/13706048892`, `hotel`) | `107.561803, 16.4539125` | **66,78** | 92,11 / 19,74 / 92,11 | 2 | 7 | 14.273,43 | 27 / 172 |
| `1.0 km` | 3 | `Hoàng Hạc Cafe` (`node/11402784077`, `cafe`) | `107.5823135, 16.4576874` | **66,45** | 100,00 / 7,89 / 94,74 | 40 | 61 | 40.743,37 | 36 / 186 |
| `1.0 km` | 4 | `Trạm Dung Coffee` (`node/13415094601`, `cafe`) | `107.5814613, 16.460159` | **65,79** | 100,00 / 7,89 / 92,11 | 46 | 52 | 40.572,64 | 44 / 149 |
| `1.0 km` | 5 | `BA.LO` (`node/11400859601`, `cafe`) | `107.584938, 16.4504375` | **65,66** | 94,74 / 7,89 / 100,00 | 31 | 78 | 36.788,09 | 11 / 283 |

---

## 3. Ba điểm ứng viên thực tế tại lõi Phường Thuận Hóa (Case Study)

Cả 3 điểm đều trích trực tiếp từ `public/hue/pois.geojson` (`kind="cafe"`, có địa chỉ đường phố rõ ràng, nằm trong lõi Phường Thuận Hóa `19789`, `thinSample = false` ở cả hai bán kính):

| Mã | Tên điểm (`osm_id`) | Địa chỉ OSM | Tọa độ (`lon, lat`) | Vai trò đại diện trong Case Study |
|---|---|---|---|---|
| **A** | **`Mọt`** (`node/9852477504`) | `13 Kiệt 64 Nguyễn Công Trứ` | `107.5983449, 16.4695754` | Mốc B đang dùng trong `demoCenters` & `SiteComparison.tsx`; cụm kiệt cà phê – phố Tây (Nguyễn Công Trứ – Võ Thị Sáu – Phạm Ngũ Lão) |
| **B** | **`Highlands Coffee`** (`node/7127627927`) | `38 Lê Lợi` | `107.5933372, 16.4694958` | Mặt tiền trục chính **Lê Lợi** ven sông Hương, gần cầu Trường Tiền & trung tâm thương mại |
| **C** | **`Lam Cafè`** (`node/6448927585`) | `100 Nguyễn Huệ` | `107.5909898, 16.4581855` | Phố trung tâm loại 2 trục **Nguyễn Huệ**, đối chứng cụm ĐH Khoa Học / ĐH Sư Phạm / Hai Bà Trưng |

*(Đối chứng phụ giữ lại từ `demoCenters` A: **`Cà phê Chân Cầu`**, `node/13764151602`, `16/254 Kiệt 254 Bùi Thị Xuân`, `107.5616013, 16.4539007` — `thinSample = true` với chỉ `1` quán ở `0.5 km` và `2` quán ở `1.0 km`.)*

### 3.1 Chỉ số chi tiết (`cafe`, ghim tự do — không loại `anchorId`, trọng số `40/35/25`)

| Điểm | Bán kính | Điểm tổng | D / C / A (%) | Cà phê / Nhóm rộng (`food`) | Cơ sở KD (`point`/`est`) | Dân số bán kính (`proxy`) | `main` / `local` | Đường chính gần nhất | Tỷ trọng phường (`wardShares`) |
|---|---|---:|---|---|---|---|---|---|---|
| **A — Mọt** | `0.5 km` | **59,87** *(59.8684)* | 94,74 / 2,63 / 84,21 | `41` / `180` *(n=377)* | `43` (`1` / `42`) | `7.756,48` | `7` / `51` | Bà Triệu (`trunk`, `70,5 m`) | Thuận Hóa `57,5%`, Vỹ Dạ `42,5%` |
| **B — Highlands 38 Lê Lợi** | `0.5 km` | **53,29** *(53.2895)* | 94,74 / 2,63 / 57,89 | `43` / `182` *(n=409)* | `31` (`0` / `31`) | `9.792,77` | `9` / `17` | Lê Lợi (`secondary`, `16,6 m`) | Thuận Hóa `83,6%`, Phú Xuân `9,0%`, Vỹ Dạ `7,4%` |
| **C — Lam Cafè 100 Nguyễn Huệ** | `0.5 km` | **61,84** *(61.8421)* | 97,37 / 5,26 / 84,21 | `14` / `41` *(n=100)* | `38` (`0` / `38`) | `10.169,36` | `1` / `56` | Nguyễn Huệ (`secondary`, `9,9 m`) | Thuận Hóa `98,8%`, An Cựu `1,2%` |
| *Chân Cầu (đối chứng)* | `0.5 km` | *70,07 (70.0658)* | *94,74 / 22,37 / 97,37* | *`1` / `2` (thin)* | *`2` (`0` / `2`)* | *`6.322,98`* | *`27` / `53`* | *Cầu Nguyễn Hoàng (`89,0 m`)* | *Thuận Hóa `59,1%`, Kim Long `24,1%`, Thủy Xuân `16,8%`* |
| **A — Mọt** | `1.0 km` | **63,16** *(63.1579)* | 94,74 / 2,63 / 97,37 | `81` / `301` *(n=661)* | `132` (`1` / `131`) | `27.597,79` | `27` / `207` | Bà Triệu (`trunk`, `70,5 m`) | Vỹ Dạ `56,9%`, Thuận Hóa `39,9%`, Phú Xuân `3,3%` |
| **B — Highlands 38 Lê Lợi** | `1.0 km` | **62,70** *(62.6974)* | 94,74 / 1,32 / 97,37 | `100` / `351` *(n=767)* | `135` (`1` / `134`) | `34.470,46` | `45` / `202` | Lê Lợi (`secondary`, `16,6 m`) | Thuận Hóa `51,3%`, Vỹ Dạ `26,4%`, Phú Xuân `22,3%` |
| **C — Lam Cafè 100 Nguyễn Huệ** | `1.0 km` | **62,50** *(62.5000)* | 94,74 / 2,63 / 94,74 | `73` / `176` *(n=417)* | `133` (`0` / `133`) | `37.118,55` | `25` / `196` | Nguyễn Huệ (`secondary`, `9,9 m`) | Thuận Hóa `87,1%`, An Cựu `12,7%`, Vỹ Dạ `0,2%` |
| *Chân Cầu (đối chứng)* | `1.0 km` | *66,78 (66.7763)* | *92,11 / 19,74 / 92,11* | *`2` / `14` (thin)* | *`7` (`0` / `7`)* | *`13.871,12`* | *`27` / `170`* | *Cầu Nguyễn Hoàng (`89,0 m`)* | *Kim Long `37,4%`, Thủy Xuân `33,3%`, Thuận Hóa `29,2%`* |

*Lưu ý về `anchorId` exclusion (thay thế chính quán đang có vs ghim tự do cạnh quán):*
- Tại `0.5 km`: loại `anchorId` không làm đổi điểm của A (`59,87`), B (`53,29`), C (`61,84`), nhưng đẩy `Cà phê Chân Cầu` từ `70,07` (`1` đối thủ) vọt lên **`85,26`** (`0` đối thủ, `+15,20` điểm!).
- Tại `1.0 km`: loại `anchorId` đẩy `Highlands Coffee (38 Lê Lợi)` từ `62,70` (`100` đối thủ) lên **`63,16`** (`99` đối thủ, **bằng đúng điểm `Mọt`**). Vì vậy, khi trình bày cần luôn ghi rõ chế độ **ghim tự do** (`anchorId` không tự động loại trừ).

---

## 4. So sánh cặp (`buildCompareAnalysis` / `buildVerdict`) & ma trận ổn định

*(Hàm `buildVerdict` là hàm nội bộ trong `src/features/hue/compare-analysis.ts:859`, được gọi qua `buildCompareAnalysis`.)*

| Cặp / Nhóm so sánh | Bán kính | Kết luận `verdict.headline.vi` | Dẫn đầu | Á quân | Chênh lệch (`marginRaw`) | Gợi ý đảo hạng (`rankReversal`) |
|---|---:|---|---|---|---:|---|
| **A (`Mọt`) vs B (`Highlands`)** | `0.5 km` | Ưu tiên khảo sát A ở bán kính 500 m | A (`59,87`) | B (`53,29`) | **`+6,58`** | Không có trong ma trận 4×5 |
| **A (`Mọt`) vs C (`Lam Cafè`)** | `0.5 km` | Ưu tiên khảo sát B (`Lam Cafè`) ở bán kính 500 m | C (`61,84`) | A (`59,87`) | **`+1,97`** | Đảo sang `Mọt` ở `0.25 km`, `40/35/25` (`+0,97`) |
| **B (`Highlands`) vs C (`Lam Cafè`)** | `0.5 km` | Ưu tiên khảo sát B (`Lam Cafè`) ở bán kính 500 m | C (`61,84`) | B (`53,29`) | **`+8,55`** | Đảo sang `Highlands` ở `1.0 km`, `40/35/25` (`+0,20`) |
| **A vs B vs C** | `0.5 km` | Ưu tiên khảo sát C ở bán kính 500 m | C (`61,84`) | A (`59,87`) | **`+1,97`** | Đảo sang A (`Mọt`) ở `0.25 km`, `40/35/25` (`+0,97`) |
| **A (`Mọt`) vs B (`Highlands`)** | `1.0 km` | Ưu tiên khảo sát A ở bán kính 1 km | A (`63,16`) | B (`62,70`) | **`+0,46`** *(< 1)* | Không có trong ma trận 4×5 |
| **A (`Mọt`) vs C (`Lam Cafè`)** | `1.0 km` | Ưu tiên khảo sát A ở bán kính 1 km | A (`63,16`) | C (`62,50`) | **`+0,66`** *(< 1)* | Đảo sang `Lam Cafè` ở `0.75 km`, `40/35/25` (`+1,38`) |
| **B (`Highlands`) vs C (`Lam Cafè`)** | `1.0 km` | Ưu tiên khảo sát A (`Highlands`) ở bán kính 1 km | B (`62,70`) | C (`62,50`) | **`+0,20`** *(< 1)* | Đảo sang `Lam Cafè` **cùng bán kính `1.0 km`**, `25/55/20` (`+0,20`) |
| **A vs B vs C** | `1.0 km` | Ưu tiên khảo sát A ở bán kính 1 km | A (`63,16`) | B (`62,70`) | **`+0,46`** *(< 1)* | Đảo sang C (`Lam Cafè`) ở `0.75 km`, `40/35/25` (`+1,38`) |
| *`Chân Cầu` vs `Mọt`* | `0.5 km` | *Ưu tiên khảo sát A ở bán kính 500 m* | *Chân Cầu (`70,07`)* | *Mọt (`59,87`)* | *`+10,20`* | *Không (nhưng `Chân Cầu` `thinSample = 1`)* |
| *`Chân Cầu` vs `Mọt`* | `1.0 km` | *Ưu tiên khảo sát A ở bán kính 1 km* | *Chân Cầu (`66,78`)* | *Mọt (`63,16`)* | *`+3,62`* | *Không trong `v2` (nhưng **đảo hạng ở P1.3 `30/70`**!)* |

**Tổng hợp ma trận `4 bán kính × 5 bộ trọng số` (`20` cấu hình hợp lệ) cho `A = Mọt`, `B = Highlands 38 Lê Lợi`, `C = Lam Cafè 100 Nguyễn Huệ`:**
- **`C` (`Lam Cafè`) dẫn đầu `10/20` cấu hình** (+ `1` hòa), **`A` (`Mọt`) dẫn đầu `9/20` cấu hình** (+ `1` hòa), **`B` (`Highlands 38 Lê Lợi`) dẫn đầu `0/20` cấu hình** (bất lợi nặng ở `0.5 km` do phần sông Hương chiếm diện tích vòng & `local = 17` thấp).
- Chi tiết theo bán kính:
  - `0.25 km` (`ref=36`): `A` thắng `4/5` (`+0,97` đến `+3,47`), hòa với `C` ở `60/20/20`.
  - `0.50 km` (`ref=38`): `C` thắng `5/5` (`+1,32` đến `+2,11`).
  - `0.75 km` (`ref=38`): `C` thắng `5/5` (`+0,79` đến `+2,17`).
  - `1.00 km` (`ref=38`): `A` thắng `5/5` nhưng **mọi chênh lệch đều `< 1` điểm** (`+0,26` đến `+0,53`) → **không đủ vững để chốt thắng thua**.

---

## 5. Ma trận độ nhạy trọng số & Kiểm tra P1.3 chuẩn hóa cầu độc lập

### 5.1 Độ nhạy theo 4 bộ trọng số yêu cầu (`40/35/25`, `50/30/20`, `30/40/30`, `35/35/30`) và bộ chuẩn repo

| Bán kính | Bộ trọng số (D/C/A) | A (`Mọt`) | B (`Highlands`) | C (`Lam Cafè`) | Dẫn đầu | Chênh với á quân | `< 1` điểm? |
|---:|---|---:|---:|---:|---|---:|---|
| `0.5 km` | **`40/35/25`** *(mặc định)* | 59,87 | 53,29 | **61,84** | C (`Lam Cafè`) | `+1,97` | Không |
| `0.5 km` | **`50/30/20`** | 65,00 | 59,74 | **67,11** | C (`Lam Cafè`) | `+2,11` | Không |
| `0.5 km` | **`30/40/30`** | 54,74 | 46,84 | **56,58** | C (`Lam Cafè`) | `+1,84` | Không |
| `0.5 km` | **`35/35/30`** | 59,34 | 51,45 | **61,18** | C (`Lam Cafè`) | `+1,84` | Không |
| `0.5 km` | `60/20/20` *(repo)* | 74,21 | 68,95 | **76,32** | C (`Lam Cafè`) | `+2,11` | Không |
| `0.5 km` | `25/55/20` *(repo)* | 41,97 | 36,71 | **44,08** | C (`Lam Cafè`) | `+2,11` | Không |
| `0.5 km` | `25/25/50` *(repo)* | 66,45 | 53,29 | **67,76** | C (`Lam Cafè`) | `+1,32` | Không |
| `0.5 km` | `34/33/33` *(repo)* | 60,87 | 52,18 | **62,63** | C (`Lam Cafè`) | `+1,76` | Không |
| `1.0 km` | **`40/35/25`** *(mặc định)* | **63,16** | 62,70 | 62,50 | A (`Mọt`) | **`+0,46`** | **Có** |
| `1.0 km` | **`50/30/20`** | **67,63** | 67,24 | 67,11 | A (`Mọt`) | **`+0,39`** | **Có** |
| `1.0 km` | **`30/40/30`** | **58,68** | 58,16 | 57,89 | A (`Mọt`) | **`+0,53`** | **Có** |
| `1.0 km` | **`35/35/30`** | **63,29** | 62,83 | 62,50 | A (`Mọt`) | **`+0,46`** | **Có** |
| `1.0 km` | `60/20/20` *(repo)* | **76,84** | 76,58 | 76,32 | A (`Mọt`) | **`+0,26`** | **Có** |
| `1.0 km` | `25/55/20` *(repo)* | **44,61** | 43,88 | 44,08 | A (`Mọt`) | **`+0,53`** | **Có** |
| `1.0 km` | `25/25/50` *(repo)* | **73,03** | 72,70 | 71,71 | A (`Mọt`) | **`+0,33`** | **Có** |
| `1.0 km` | `34/33/33` *(repo)* | **65,21** | 64,78 | 64,34 | A (`Mọt`) | **`+0,43`** | **Có** |

### 5.2 Kiểm tra P1.3 chuẩn hóa cầu độc lập (`pop/sites` = `70/30`, `50/50`, `30/70`, `ref = 38` phường)

Trong `v2`, `raw.demand = proxy + companies` bị **dân số (`6.000–37.000`) lấn át hoàn toàn số cơ sở KD (`2–135`)**. Khi tách riêng `pPop` và `pSites` qua `compareDemandNormalization` (`hue-site-score.v3-norm-preview`):

**Nhóm Case Study 3 điểm tại Thuận Hóa (`A = Mọt`, `B = Highlands 38 Lê Lợi`, `C = Lam Cafè 100 Nguyễn Huệ`):**

| Bán kính | `pop / sites` | `pPop` / `pSites` (A · B · C) | `v2` → `norm` (A) | `v2` → `norm` (B) | `v2` → `norm` (C) | Dẫn đầu & chênh | Đổi hạng? |
|---:|---|---|---|---|---|---|---|
| `0.5 km` | `70/30` | `94,74/97,37` · `94,74/97,37` · `97,37/97,37` | 59,87 → **60,18** (`+0,32`) | 53,29 → **53,61** (`+0,32`) | 61,84 → **61,84** (`0,00`) | C (`+1,66`) | Không |
| `0.5 km` | `50/50` | nt | 59,87 → **60,39** (`+0,53`) | 53,29 → **53,82** (`+0,53`) | 61,84 → **61,84** (`0,00`) | C (`+1,45`) | Không |
| `0.5 km` | `30/70` | nt | 59,87 → **60,61** (`+0,74`) | 53,29 → **54,03** (`+0,74`) | 61,84 → **61,84** (`0,00`) | C (`+1,24`) | Không |
| `1.0 km` | `70/30` | `94,74/97,37` · `94,74/97,37` · `94,74/97,37` | 63,16 → **63,47** (`+0,32`) | 62,70 → **63,01** (`+0,32`) | 62,50 → **62,82** (`+0,32`) | A (`+0,46`) | Không |
| `1.0 km` | `50/50` | nt | 63,16 → **63,68** (`+0,53`) | 62,70 → **63,22** (`+0,53`) | 62,50 → **63,03** (`+0,53`) | A (`+0,46`) | Không |
| `1.0 km` | `30/70` | nt | 63,16 → **63,89** (`+0,74`) | 62,70 → **63,43** (`+0,74`) | 62,50 → **63,24** (`+0,74`) | A (`+0,46`) | Không |

**Đối chứng cặp mẫu `demoCenters` (`A = Cà phê Chân Cầu`, `B = Mọt`):**

| Bán kính | `pop / sites` | `v2` → `norm` (`Chân Cầu`) | `v2` → `norm` (`Mọt`) | Dẫn đầu & chênh | Đổi hạng? |
|---:|---|---|---|---|---|
| `0.5 km` | `70/30` | 70,07 → **67,86** (`-2,21`) | 59,87 → **60,18** (`+0,32`) | Chân Cầu (`+7,67`) | Không |
| `0.5 km` | `50/50` | 70,07 → **66,38** (`-3,68`) | 59,87 → **60,39** (`+0,53`) | Chân Cầu (`+5,99`) | Không |
| `0.5 km` | `30/70` | 70,07 → **64,91** (`-5,16`) | 59,87 → **60,61** (`+0,74`) | Chân Cầu (`+4,30`) | Không |
| `1.0 km` | `70/30` | 66,78 → **65,36** (`-1,42`) | 63,16 → **63,47** (`+0,32`) | Chân Cầu (`+1,88`) | Không |
| `1.0 km` | `50/50` | 66,78 → **64,41** (`-2,37`) | 63,16 → **63,68** (`+0,53`) | Chân Cầu (`+0,72`, **< 1**) | Không |
| `1.0 km` | **`30/70`** | 66,78 → **63,46** (`-3,32`) | 63,16 → **63,89** (`+0,74`) | **`Mọt` (`+0,43`, < 1)** | **CÓ — đảo hạng!** |

*Ý nghĩa phân tích:* Chuẩn hóa P1.3 làm lộ rõ nhược điểm của `v2`: **`Cà phê Chân Cầu`** có `pSites = 76,32–80,26` thấp hơn hẳn `Mọt` (`97,37`), nên khi đặt trọng số cao cho mật độ cơ sở kinh doanh (`30/70` ở `1.0 km`), vị thế dẫn đầu `+3,62` của `Chân Cầu` **đảo ngược sang `Mọt`**. Trong khi đó giữa 3 quán lõi Thuận Hóa, chênh lệch tại `1.0 km` chỉ `0,46` điểm dưới mọi cấu hình → **phần quyết định phải đến từ chi phí thuê, lưu lượng thực tế và đối chiếu thực địa**.

---

## 6. Công thức hòa vốn & quy tắc chuyển trạng thái khả thi

### 6.1 Công thức chuẩn dùng chung (`compare-finance.ts`, `scenario.ts`, `analysis-extension.ts`)

1. **Biên đóng góp / đơn:** `contribution = price - variableCost` (bắt buộc `> 0`).
2. **Định phí / tháng (`monthlyFixed`):**
   - Chế độ tách (`costMode = "split"`): `rent + otherFixedCost` (trong `compare-finance.ts`: `rent + payroll + utilities + operations`).
   - Chế độ gộp (`costMode = "combined"`): `fixedCostVnd` (mặc định coi là đã gồm tiền thuê trừ khi `fixedCostIncludesRent === false`, tránh cộng trùng).
   - `fitOut` (chi phí đầu tư ban đầu) **không** cộng vào định phí tháng; chỉ trừ một lần ở tháng 0 để tính `paybackMonths` và dòng tiền lũy kế (`buildCumulativeCashFlow`).
3. **Điểm hòa vốn (`orderThresholds`, làm tròn trần an toàn số nguyên):**
   - `breakEvenMonthExact = monthlyFixed / contribution`
   - `breakEvenMonth = exactCeilRatio(monthlyFixed, contribution)`
   - `breakEvenPerDay = exactCeilRatio(monthlyFixed, contribution * openDays)` (`openDays` nguyên, `1..31`, **không tự mặc định `30`** khi người dùng bỏ trống).
4. **Thặng dư hoạt động tháng & ngưỡng tiền thuê:**
   - `surplusMonth = orders * openDays * contribution - monthlyFixed` *(chưa trừ thuế, khấu hao, lãi vay, hao hụt)*.
   - `maxRent = orders * openDays * contribution - (monthlyFixed - rent)`
   - `rentHeadroom = maxRent - rent`
   - `paybackMonths = fitOut > 0 && surplusMonth > 0 ? fitOut / surplusMonth : null`
5. **Ngưỡng đơn so sánh cặp (`ordersToMatchOrBeat`):** `exactThreshold = (du_A + coDinh_B) / (ngayMo_B × bien_B)`.
6. **Liên kết TAM/SAM/SOM (`scenario.ts:47–143`):** Chỉ truyền `demandOrdersPerMonth` từ `computeMarketAndBreakEven` sang `evaluateCandidate` khi khớp đồng thời sản phẩm (`productIdentity`), `avgTicketVnd === effectivePriceVnd`, `maxOrdersPerDay`, và `openDaysPerMonth`.

### 6.2 Biến đầu vào bắt buộc & quy tắc chuyển trạng thái trong `src/features/hue/research-flow/evaluation.ts`

> **Lưu ý tên trạng thái chính xác trong code:**  
> `evaluation.ts` (dòng 5–11) **không** dùng `feasible / marginal / infeasible / insufficient_data`. Hệ thống có đúng **6 trạng thái**: `unranked_missing_data`, `undetermined`, `deferred_constraint`, `deferred_capacity`, `priority_survey`, `shortlisted`. (Riêng `checkCapacityFeasibility` ở `analysis-extension.ts:204–250` có trạng thái riêng: `feasible`, `insufficient_capacity`, `incomplete`, `nonpositive_contribution`, `invalid_assumptions`.)

**Các biến đầu vào chính của `evaluateCandidate`:** `siteId`, `gisScoreRaw`, `priceVnd` (hoặc `productPriceVnd`), `variableCostPerOrderVnd`, `fixedCostVndPerMonth` (hoặc `confirmedRentVndMonth` + `otherFixedCostVndMonth`), `openDaysPerMonth` (1–31), `maxOrdersPerDay` (hoặc `capacityOrdersPerDay`), `demandOrdersPerMonth`, `rentConfirmedByUser` (hoặc `confirmedByUser`), `verificationChecks` (`presence`, `price`, `rent`, `access`, `legal`), `sampleCount`, `surveyed`.

**Thứ tự ưu tiên chuyển trạng thái (`if / else if`, dòng 498–577):**

| Thứ tự | Điều kiện kích hoạt | Trạng thái (`feasibilityStatus`) | Nhãn UI (`STATUS_LABELS`) | `reasonCodes` |
|---:|---|---|---|---|
| 1 | `gisScoreRaw == null` hoặc `missingItems.length > 0` (thiếu lớp bắt buộc / phiếu lệch phạm vi) | `unranked_missing_data` | Thiếu dữ liệu bắt buộc | `missing_required_data` |
| 2 | `invalidScenario` (số âm, `NaN`, `Infinity`) | `undetermined` | Chưa đánh giá được | `invalid_scenario` |
| 3 | `contribution <= 0` (`price <= variableCost`) | `deferred_constraint` | Tạm hoãn do điều kiện bắt buộc | `nonpositive_contribution` |
| 4 | `accessSuitable === false` (`verificationChecks.access === "conflict"`) | `deferred_constraint` | Tạm hoãn do điều kiện bắt buộc | `access_constraint` |
| 5 | Thiếu `capacity` hoặc `monthlyFixed` (chưa xác nhận thuê) hoặc `openDays` hoặc `breakEven` | `undetermined` | Chưa đánh giá được | `missing_capacity_or_confirmed_rent` |
| 6 | `capacity < breakEvenPerDay` | `deferred_capacity` | Tạm loại theo kịch bản công suất | `capacity_below_break_even` |
| 7 | `demandOrdersPerMonth < breakEvenMonth` | `deferred_constraint` | Tạm hoãn do điều kiện bắt buộc | `demand_below_break_even` *(gắn ở dòng 579)* |
| 8 | Có truyền `demandOrdersPerMonth` nhưng (`null`, `!rentConfirmed`, `accessSuitable !== true`, `sampleCount < 5`, hoặc có check `"conflict"`) | `priority_survey` | Ưu tiên khảo sát | `operational_evidence_missing` |
| 9 | `gisScoreRaw >= priorityScoreThreshold` (mặc định `70`) và chưa khảo sát thực địa | `priority_survey` | Ưu tiên khảo sát | `operational_evidence_missing` |
| 10 | Vượt qua toàn bộ kiểm tra trên | `shortlisted` | Giữ trong danh sách rút gọn | `checks_passed` |

*(Cả 6 nhánh chuyển trạng thái trên đã được chạy kiểm thử trực tiếp bằng Bun và đều trả đúng giá trị.)*

### 6.3 Chạy minh họa kịch bản tài chính (GIẢ ĐỊNH — chưa xác nhận chủ nhà)

| Kịch bản giả định | Thuê / Fit-out / Định phí tháng | Giá / Biến phí / Biên | Hòa vốn (`tháng` / `ngày`) | Đơn giả định / ngày | Thặng dư tháng | `maxRent` (`headroom`) | Hoàn vốn (tháng) | `evaluateCandidate` (`rentConfirmed=false`) |
|---|---|---|---:|---:|---:|---:|---:|---|
| **A — Mọt** *(kiệt nhỏ)* | `12M` / `250M` / `38M` | `35k` / `13k` / `22k` | `1.727,27` / **`58`** | `85` *(trần `140`)* | **`+18,1M`** | `30,1M` (**`+18,1M`**) | **`13,81`** *(CF: T14)* | `priority_survey` |
| **B — Highlands 38 Lê Lợi** *(trục chính)* | `45M` / `350M` / `88M` | `45k` / `16k` / `29k` | `3.034,48` / **`102`** | `120` *(trần `200`)* | **`+16,4M`** | `61,4M` (**`+16,4M`**) | **`21,34`** *(CF: T22)* | `priority_survey` |
| **C — Lam Cafè 100 Nguyễn Huệ** *(phố loại 2)* | `22M` / `300M` / `54M` | `35k` / `13k` / `22k` | `2.454,55` / **`82`** | `100` *(trần `160`)* | **`+12,0M`** | `34,0M` (**`+12,0M`**) | **`25,00`** *(CF 24T: `null`)* | `priority_survey` |

- **Ngưỡng đuổi kịp A (`ordersToMatchOrBeat`):** `B` cần **`122` đơn/ngày** (`+2` đơn so với `120`, dư `18,14M`) và `C` cần **`110` đơn/ngày** (`+10` đơn so với `100`, dư `18,60M`) để thắng A (`18,1M`).
- **Đối chiếu ngược chiều vị trí vs tài chính (`financeConflict`):**
  - Ở **`0.5 km`**: **`conflict`** — chỉ số vị trí ưu tiên **C** (`Lam Cafè`), nhưng khoản dư thuê nghiêng về **A** (`Mọt`).
  - Ở **`1.0 km`**: **`aligned`** — cả chỉ số vị trí lẫn khoản dư thuê đều nghiêng về **A** (`Mọt`).

---

## 7. Rà soát mức độ sẵn sàng của repo cho Case Study P1

**Đã sẵn sàng:**
- Toàn bộ engine chấm điểm GIS (`site-score.ts`, `site-ranking.ts`, `site-candidates.ts`), so sánh cặp & ma trận 4×5 (`compare-analysis.ts`), chuẩn hóa P1.3 (`site-demand-sensitivity.ts`), tài chính (`compare-finance.ts`) và luồng đánh giá khả thi (`evaluation.ts`, `scenario.ts`) đều **thuần, chạy xác định, khớp byte với `SITE_REFERENCE_VERSION = bbd65b10320ea05a`**.
- Commit `11c3a96` đã làm sạch `companies.geojson` (`970` → `881`), sửa lỗi form `PrimarySurveyPanel.tsx`, và loại POI tôn giáo/trường học/hạ tầng khỏi Top 5.

**Các điểm nhỏ cần lưu ý / đồng bộ khi hoàn thiện P1 (chưa sửa trong bước này):**
1. **`demoCenters` Mốc A (`Cà phê Chân Cầu`, `16/254 Bùi Thị Xuân`):** Ít dấu vết công khai online (cần kiểm chứng thực địa), `thinSample = true` (`1` quán ở `0.5 km`, `2` quán ở `1.0 km`), lại nhảy **`+15,20` điểm** nếu bật `excludeAnchorIds`, và **đảo hạng sang `Mọt`** ở P1.3 (`1.0 km`, `30/70`). Nên ghi chú rõ hoặc thay bằng cụm có dữ liệu đầy đủ hơn khi bảo vệ chính thức.
2. **Tài liệu chưa đồng bộ sau `11c3a96`:**
   - `docs/qa/hue-coffee-demo.md` vẫn giữ số liệu cũ trước `11c3a96` (`968 điểm kinh doanh mẫu`, `Mọt 64,21` của ngành rộng `food` — khi chạy lại ở `11c3a96` cho ngành hẹp `cafe`, `Mọt = 63,16`, còn `food = 64,21`).
   - `docs/research/hue-data-reality-audit.md` ghi `970/968` cơ sở và Top 5 cũ (chùa/trường học) từ mốc `5685a8ac`; cần chú thích đã được `11c3a96` cập nhật lên `881` (`862 + 17 + 2`) và `hue-site-candidates.v2`.
3. **Khác biệt giữa `SiteComparison.tsx` và `/hue/compare`:** `SiteComparison.tsx` dùng 3 quán mẫu (`Mọt`, `Highlands Coffee` An Cựu `addr=null`, `Mr. Rado` Vỹ Dạ `addr=null`) trên **3 ngành rộng legacy (`food`, `shopping`, `lodging`)**, trong khi Case Study `/hue/compare` dùng **ngành hẹp `cafe` (`multi-ward`)**. Cần nói rõ sự khác biệt này để hội đồng không nhầm số `64,21` (`food`) với `63,16` (`cafe`).
4. **Hạn chế còn tồn tại của thuật toán sàng lọc (nên nêu thẳng trong mục Hạn chế):**
   - `hue-site-candidates.v2` vẫn để lọt ngành thương mại không phù hợp mở quán cà phê (`trade`, `pharmacy`, `supermarket`, `stationery`, `baby_goods`) và **vẫn để `matchedPoiCount = 0` chiếm 10/10 Top 5 toàn TP**.
   - Trục `access` hiện chỉ là `main + local` (cộng ngang không trọng số), dẫn tới các điểm trong hẻm dày đặc không có đường chính cắt vòng (`main = 0, local = 96`) vẫn đạt `access = 100%`.
   - `raw.demand = proxy + companies` trong `v2` thiên lệch mạnh về dân số phường; nên bật song song bảng xem trước P1.3 khi báo cáo.
