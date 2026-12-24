# P2.2 — Phân tích Định lượng Độ lệch Xếp hạng GIS, Điểm mù OSM & Độ nhạy Lỗi Dữ liệu (TC4 & TC5)

- **Ngày thực hiện:** `24/12/2026`
- **Mốc mã nguồn & dữ liệu:** nhánh `main`, commit `11c3a96` (`SITE_REFERENCE_VERSION = bbd65b10320ea05a`, `hue-site-score.v2`, `hue-site-candidates.v2`)
- **Phương pháp:** Chạy trực tiếp `buildSiteCandidates`, `scoreSitesDetailed`, `rankTopSites` và `compareDemandNormalization` bằng **Bun 1.4.5** trên `public/hue/*.geojson` (script tạm đặt ngoài repo; **không** sửa tệp mã nguồn hay dữ liệu sản phẩm). Mọi mô phỏng thêm/bớt POI ở Mục 2 chỉ thực hiện trong bộ nhớ (`version` riêng để buộc tính lại trực tiếp tập chuẩn 38 phường, không dùng cache cũ).
- **Nguồn lỗi đối chứng:** 6 điểm gắn nhãn sai `kind="cafe"` và 3 quán lớn bị thiếu trên OSM trích từ `docs/research/p1-competitors-verified.md`.

---

## 1. Cơ chế méo Top 5 (`OSM Blind-Spot`) trên `1.063` ứng viên hợp lệ

Sau bộ lọc `hue-site-candidates.v2`, toàn TP. Huế có `1.064` ứng viên thương mại hợp lệ, trong đó **`1.063`** ứng viên chấm đủ 3 trục (`cafe`, trọng số mặc định `40/35/25`, `referenceSize = 38` tâm phường).

### 1.1 Phân bố điểm theo nhóm mật độ cà phê ghi nhận (`matchedPoiCount`)

**Bán kính `0.5 km` (`n = 1.063`):**

| Nhóm ứng viên | `n` | Tỷ trọng | Điểm TB | Trung vị | Độ lệch chuẩn (`sd`) | Min – Max | TB `D / C / A` (%) | `proxy` TB | `companies` TB |
|---|---:|---:|---:|---:|---:|---|---|---:|---:|
| `matched = 0` | `141` | **13,3%** | 54,58 | 50,07 | **16,24** | 28,03 – **85,92** | 45,66 / **65,79** / 53,16 | 855 | 1,4 |
| `matched = 1..2` | `126` | 11,9% | 50,51 | 53,62 | 14,97 | 21,71 – 70,72 | 64,23 / 18,78 / 72,97 | 1.885 | 4,3 |
| **`matched <= 2`** | **`267`** | **25,1%** | 52,66 | 51,25 | 15,76 | 21,71 – **85,92** | 54,43 / 43,60 / 62,51 | 1.341 | 2,8 |
| `matched = 3..9` | `137` | 12,9% | 62,52 | 63,95 | 5,06 | 36,12 – 67,17 | 93,28 / 8,23 / 89,32 | 7.333 | 21,6 |
| **`thinSample (< 10)`** *(ngưỡng code)* | **`404`** | **38,0%** | 56,00 | 60,86 | 13,94 | 21,71 – **85,92** | 67,60 / 31,61 / 71,60 | 3.373 | 9,2 |
| **`matched >= 10`** *(mật độ thực)* | **`659`** | **62,0%** | **59,72** | **59,93** | **3,43** | 52,57 – **65,79** | 96,26 / **3,23** / 80,36 | 9.369 | 35,8 |
| `matched >= 30` | `381` | 35,8% | 58,38 | 58,88 | 3,21 | 52,83 – 64,61 | 96,23 / 2,20 / 76,46 | 9.426 | 42,1 |

**Bán kính `1.0 km` (`n = 1.063`):**

| Nhóm ứng viên | `n` | Tỷ trọng | Điểm TB | Trung vị | Độ lệch chuẩn (`sd`) | Min – Max | TB `D / C / A` (%) | `proxy` TB | `companies` TB |
|---|---:|---:|---:|---:|---:|---|---|---:|---:|
| `matched = 0` | `91` | **8,6%** | 48,47 | 44,01 | **14,30** | 27,43 – **81,12** | 36,87 / **69,74** / 37,25 | 1.411 | 0,8 |
| `matched = 1..2` | `109` | 10,3% | 45,00 | 46,25 | 14,49 | 21,91 – 71,64 | 52,09 / 27,46 / 58,20 | 3.373 | 4,5 |
| **`matched <= 2`** | **`200`** | **18,8%** | 46,58 | 44,54 | 14,47 | 21,91 – **81,12** | 45,16 / 46,70 / 48,66 | 2.480 | 2,8 |
| `matched = 3..9` | `59` | 5,6% | 58,40 | 63,29 | 9,54 | 31,45 – 67,50 | 83,25 / 9,86 / 86,60 | 10.896 | 24,5 |
| **`thinSample (< 10)`** *(ngưỡng code)* | **`259`** | **24,4%** | 49,27 | 48,62 | 14,38 | 21,91 – **81,12** | 53,84 / 38,31 / 57,31 | 4.397 | 7,8 |
| **`matched >= 10`** *(mật độ thực)* | **`804`** | **75,6%** | **63,06** | **63,16** | **1,62** | 58,88 – **67,11** | 95,20 / **3,95** / 94,39 | 33.505 | 111,2 |
| `matched >= 30` | `724` | 68,1% | 62,90 | 63,16 | 1,59 | 58,88 – 67,11 | 95,35 / 3,51 / 94,12 | 34.237 | 116,2 |

> **Giải thích nghịch lý trung bình (hiệu ứng gộp nhóm):** Điểm **trung bình** của nhóm `matched = 0` thực ra *thấp hơn* nhóm `matched >= 10` (`-5,14` điểm ở `0.5 km`; `-14,59` điểm ở `1.0 km`) vì nhóm `0` gộp cả các xã vùng núi thưa dân (A Lưới, Khe Tre) có `D` và `A` cực thấp. Tuy nhiên, độ phân tán `sd` của nhóm `0` lớn gấp **`4,7×`** (`0.5 km`) đến **`8,8×`** (`1.0 km`). Ngay khi một vùng ven *đông dân* bị mù dữ liệu cà phê trên OSM (`matched = 0`), điểm `C` tự động nhận thưởng **`65,79%` – `69,74%`** (`+23,0` đến `+24,4` điểm tổng ở trọng số 35%), đẩy trần điểm lên **`85,92`** (`0.5 km`) và **`81,12`** (`1.0 km`), bỏ xa điểm cao nhất của toàn bộ nhóm `matched >= 10` (**`65,79`** ở `Quán Cây Sung`, Phú Xuân và **`67,11`** ở `Ben Ngu Market`, Thuận Hóa — chênh lần lượt **`+20,13`** và **`+14,01` điểm**!).

### 1.2 Tỷ lệ chiếm lĩnh Top K thuần theo điểm số (không lọc địa bàn, không giãn cách 250 m)

| Nhóm xếp hạng | `0.5 km`: ngưỡng điểm | `matched = 0` | `matched <= 2` | `thinSample (< 10)` | `1.0 km`: ngưỡng điểm | `matched = 0` | `matched <= 2` | `thinSample (< 10)` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Top 5** | `>= 84,87` | **5/5 (`100%`)** | **5/5 (`100%`)** | **5/5 (`100%`)** | `>= 76,64` | **5/5 (`100%`)** | **5/5 (`100%`)** | **5/5 (`100%`)** |
| **Top 10** | `>= 81,64` | **10/10 (`100%`)** | **10/10 (`100%`)** | **10/10 (`100%`)** | `>= 71,64` | **10/10 (`100%`)** | **10/10 (`100%`)** | **10/10 (`100%`)** |
| **Top 20** | `>= 76,97` | **20/20 (`100%`)** | **20/20 (`100%`)** | **20/20 (`100%`)** | `>= 68,09` | **14/20 (`70%`)** | **20/20 (`100%`)** | **20/20 (`100%`)** |
| **Top 50** | `>= 68,36` | **39/50 (`78%`)** | **50/50 (`100%`)** | **50/50 (`100%`)** | `>= 65,66` | 16/50 (`32%`) | 26/50 (`52%`) | 31/50 (`62%`) |
| **Top 100** | `>= 65,33` | 43/100 (`43%`) | 68/100 (`68%`) | 97/100 (`97%`) | `>= 65,39` | 17/100 (`17%`) | 27/100 (`27%`) | 36/100 (`36%`) |

### 1.3 "Vách đá" bách phân vị cạnh tranh (`competition` cliff trên tập chuẩn `n = 38`)

| Số quán cà phê trong vòng | `0` | `1` | `2` | `3` | `5` | `10` | `20` | `40` | `80` | `100` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`0.5 km`** `compPct` (%) | **65,79** | **22,37** | 11,84 | 10,53 | 7,89 | 5,26 | 5,26 | 2,63 | — | — |
| **`1.0 km`** `compPct` (%) | **69,74** | **32,89** | 19,74 | 13,16 | 7,89 | 7,89 | 7,89 | 7,89 | 2,63 | 1,32 |

Chỉ chuyển từ **`0` → `1` quán cà phê** làm `compPct` rơi thẳng đứng **`-43,42` điểm %** ở `0.5 km` (**`-15,20` điểm tổng**) và **`-36,85` điểm %** ở `1.0 km` (**`-12,90` điểm tổng**). Ngược lại, trong vùng lõi sầm uất (`10` → `40` quán ở `1.0 km`), cả 30 quán chênh nhau **không đổi `7,89%`**. Cơ chế bậc thang cực dốc quanh `0` chính là nguyên nhân gốc đẩy vùng mù OSM thống trị tuyệt đối Top 20 toàn TP.

---

## 2. Kiểm thử mô phỏng tác động các lỗi OSM đã xác minh (`S0`–`S3`)

### 2.1 Thiết lập mô phỏng trong bộ nhớ (không sửa `public/hue/pois.geojson`)

- **Loại bỏ 6 điểm gắn nhãn sai `kind="cafe"` (`S1`, `pois = 2.929`):** `node/9921286565` (`Cơm Tấm Thúng` — cách A `536 m`, B **`44 m`**, C `1.325 m`), `node/12662571223` (`Bưu Điện` — cách A `1.014 m`, B `631 m`, C `712 m`), `node/7575035488` (`Quần cháy` — cách A `1.240 m`, B `859 m`, C `582 m`), `node/9878274422` (`Binancians` — cách A **`282 m`**, B **`364 m`**, C `1.549 m`), `node/13691386901` (`Không gian sáng tạo tuổi thơ` — cách A `1.492 m`, B `1.029 m`, C `843 m`), `node/4658714790` (`Ding tea` — cách A **`307 m`**, B `717 m`, C `1.346 m`).
- **Bổ sung tạm 3 quán lớn thiếu trên OSM (`S2`, `pois = 2.938`):**
  1. `Highlands Coffee (Vincom Plaza Huế, 50A Hùng Vương)` tại mốc `way/749331141` (`107.5942459, 16.4628089` — cách A `870 m`, B `750 m`, C `620 m`).
  2. `Highlands Coffee VTV Huế (02 Lý Thường Kiệt)` tại đầu bắc tuyến `way/39421529` (`107.5908844, 16.4635796` — cách A `1.038 m`, B `708 m`, C `600 m`).
  3. `July Coffee (109 Nguyễn Huệ)` tại mốc sát cạnh `node/6448927585` (`107.5909898, 16.4581855` — cách A `1.490 m`, B `1.282 m`, C `0 m`).
- **Kết hợp (`S3`, `pois = 2.932`):** Loại 6 điểm sai **và** bổ sung 3 quán thiếu. Cả 4 kịch bản đều dùng `referenceSize = 38` tính trực tiếp.

### 2.2 Kết quả đối chiếu trên 3 điểm Case Study (`A = Mọt`, `B = Highlands 38 Lê Lợi`, `C = Lam Cafè`)

| Bán kính | Kịch bản (`pois`) | A (`Mọt`): điểm (`cafes`, `C%`) | B (`Highlands`): điểm (`cafes`, `C%`) | C (`Lam Cafè`): điểm (`cafes`, `C%`) | Thứ tự | Thay đổi so với `S0` |
|---:|---|---|---|---|---|---|
| `0.5 km` | `S0_baseline` (`2.935`) | **59,87** (`41`, `2,63`) | **53,29** (`43`, `2,63`) | **61,84** (`14`, `5,26`) | `C > A > B` | Gốc |
| `0.5 km` | `S1` `−6` sai (`2.929`) | 59,87 (`39`, `2,63`) | 53,29 (`41`, `2,63`) | 61,84 (`14`, `5,26`) | `C > A > B` | Không đổi |
| `0.5 km` | `S2` `+3` thiếu (`2.938`) | 59,87 (`41`, `2,63`) | 53,29 (`43`, `2,63`) | 61,84 (`15`, `5,26`) | `C > A > B` | Không đổi |
| `0.5 km` | `S3` `−6, +3` (`2.932`) | 59,87 (`39`, `2,63`) | 53,29 (`41`, `2,63`) | 61,84 (`15`, `5,26`) | `C > A > B` | **Không đổi** *(giữ nguyên ở cả `50/30/20`, `30/40/30`, `35/35/30`)* |
| `1.0 km` | `S0_baseline` (`2.935`) | **63,16** (`81`, `2,63`) | **62,70** (`100`, `1,32`) | **62,50** (`73`, `2,63`) | `A > B > C` | Gốc (`TH_rep = 100`) |
| `1.0 km` | **`S1` `−6` sai (`2.929`)** | **63,16** (`78`, `2,63`) | **62,24** (`95`, **`0,00`**) | **62,50** (`70`, `2,63`) | **`A > C > B`** | **Đảo á quân B ↔ C!** (`B=95 > TH_rep=94`) |
| `1.0 km` | **`S2` `+3` thiếu (`2.938`)** | **63,16** (`82`, `2,63`) | **63,16** (`102`, **`2,63`**) | **62,50** (`76`, `2,63`) | **`A = B > C`** | **B nhảy lên hòa #1 với A!** (`B=102 < TH_rep=103`) |
| `1.0 km` | `S3` `−6, +3` (`2.932`) | 63,16 (`79`, `2,63`) | 62,70 (`97`, `1,32`) | 62,50 (`73`, `2,63`) | `A > B > C` | **Triệt tiêu lẫn nhau** (`B=97 = TH_rep=97`) |

**Cơ chế vi mô đã xác minh:** Tại `1.0 km`, tâm đại diện của Phường Thuận Hóa (`Lick N Bite`, `107.5913109, 16.4639465`) là tâm có số quán cà phê cao nhất trong cả 38 tâm phường. Trong `S0`, `B = 100` hòa đúng `TH_rep = 100` (`midrank = 1,32%`). Ở `S1`, loại 6 nhãn sai làm `TH_rep` giảm mạnh hơn `B` (`94` vs `95`), đẩy `B` tụt hẳn xuống `0,00%` (`-0,46` điểm tổng → thua `C`). Ở `S2`, thêm 3 quán thiếu làm `TH_rep` tăng nhanh hơn `B` (`103` vs `102`), đẩy `B` lên `2,63%` (`+0,46` điểm tổng → hòa `A`). Ngoài ra, **Top 5 riêng Phường Thuận Hóa giữ nguyên hoàn toàn thứ tự** dưới `S3` ở cả `0.5 km` (`Amber Homestay` `70,07` → `43 House` `67,17` → `Thúy Mỳ Quảng` `66,58` → `BA.LO` / `WinMart+` `66,38`) và `1.0 km` (`Ben Ngu Market` `67,11` → `Amber Homestay` `66,78` → `Hoàng Hạc` `66,45` → `Trạm Dung` `65,79` → `BA.LO` `65,66`).

> **Kết luận cho Case Study:** Ở `0.5 km`, thứ hạng **`C > A > B` vững trước cả lỗi nhãn sai lẫn quán thiếu đã phát hiện**. Ở `1.0 km`, **A (`Mọt`) vẫn không bị vượt mặt** ở mọi kịch bản, nhưng ranh giới giữa A, B, C nhạy đến **từng 1 quán cà phê** quanh tâm chuẩn `TH_rep` (chỉ cần chênh lệch 1 quán đã nhảy bậc `±0,46` điểm tổng) — củng cố kết luận P1.1 rằng khoảng cách `< 1` điểm ở `1.0 km` **không** đủ để chốt thứ hạng tuyệt đối.

---

## 3. Tương quan xếp hạng cấp phường (`n = 38` tâm phường có POI)

Tái lập chính xác 38 tâm đại diện phường theo `site-score.ts:1974–2003` (POI ghi nhận gần vị trí trung bình của phường nhất). Với `df = n - 2 = 36`, ngưỡng hai phía `p < 0,05` tương ứng `|t| > 2,028`, `p < 0,01` là `|t| > 2,719`, `p < 0,001` là `|t| > 3,582`.

| Cặp biến kiểm định Spearman ($\rho$, `n = 38`) | `r = 0.5 km` ($\rho$ · `t` · `p`) | `r = 1.0 km` ($\rho$ · `t` · `p`) | Diễn giải |
|---|---|---|---|
| **`scoreRaw` vs `cafesInR`** *(cà phê OSM trong vòng)* | **`+0,0432`** · `0,259` · `0,7971` | **`+0,0877`** · `0,528` · `0,6007` | **Gần bằng 0 — không có ý nghĩa thống kê!** |
| `scoreRaw` vs `wardCafeDensity` *(`cafe/km²` toàn phường)* | `+0,3423` · `2,186` · `0,0354` | `+0,2735` · `1,706` · `0,0966` | Yếu; không bền khi tăng bán kính |
| **`scoreRaw` vs `cosInR`** *(`companies` trong vòng)* | `+0,5194` · `3,647` · `0,0008` | `+0,6670` · `5,371` · `< 0,0001` | Tương quan dương trung bình–mạnh |
| `scoreRaw` vs `wardCoDensity` *(`companies/km²` phường)* | `+0,8143` · `8,418` · `< 0,0001` | `+0,8213` · `8,639` · `< 0,0001` | Rất mạnh (gắn với đô thị hóa) |
| **`scoreRaw` vs `proxyInR`** *(dân số trong vòng)* | **`+0,8630`** · `10,250` · `< 0,0001` | **`+0,8858`** · `11,451` · `< 0,0001` | **Thống trị tuyệt đối điểm tổng `v2`** |
| `scoreRaw` vs `popDensity` *(người/km² phường)* | **`+0,8700`** · `10,588` · `< 0,0001` | **`+0,8908`** · `11,762` · `< 0,0001` | Điểm tổng gần như theo sát mật độ dân cư |
| `scoreRaw` vs `rawDemand` *(`proxy + companies`)* | `+0,8630` · `10,250` · `< 0,0001` | `+0,8853` · `11,424` · `< 0,0001` | Trùng khít `proxyInR` (`proxy` nuốt chửng `companies`) |
| `scoreRaw` vs `accessRaw` *(`main + local`)* | `+0,6157` · `4,689` · `< 0,0001` | `+0,6837` · `5,621` · `< 0,0001` | Mạnh |
| `scoreRaw` vs `norm50` *(P1.3 `50/50`)* | `+0,9314` · `15,358` · `< 0,0001` | `+0,9497` · `18,199` · `< 0,0001` | Thứ hạng tổng thể vẫn tương đồng cao, nhưng **P1.3 tăng liên kết với `cosInR`** (`0,52→0,72` ở `0.5 km`; `0,67→0,80` ở `1.0 km`) |
| **`demandPct` vs `compPct`** *(đánh đổi cầu–cạnh tranh)* | **`-0,4020`** · `-2,634` · `0,0124` | **`-0,4267`** · `-2,831` · `0,0075` | **Đánh đổi nghịch chiều rõ rệt** |
| **`compPct` vs `accessPct`** *(đánh đổi đường–cạnh tranh)* | **`-0,5432`** · `-3,882` · `0,0004` | **`-0,6101`** · `-4,620` · `< 0,0001` | Càng thuận tiện giao thông càng bị phạt cạnh tranh nặng |
| `demandPct` vs `accessPct` | `+0,5388` · `3,837` · `0,0005` | `+0,6856` · `5,650` · `< 0,0001` | Đồng biến mạnh ở đô thị |
| `cafesInR` vs `cosInR` *(hiệu ứng cụm)* | `+0,5010` · `3,473` · `0,0014` | `+0,5532` · `3,985` · `0,0003` | Quán cà phê tụ tập theo cụm kinh doanh thật |
| `cafesInR` vs `accessRaw` *(hiệu ứng cụm)* | `+0,5432` · `3,882` · `0,0004` | `+0,6101` · `4,620` · `< 0,0001` | Quán cà phê tụ tập theo mạng đường dày |

### 3.1 Minh họa trực quan sự đảo chiều giữa cụm đô thị thật và vùng mù OSM

| Hạng `0.5 km` | Hạng `1.0 km` | Phường / Xã | Điểm `0.5 km` / `1.0 km` | `cafesInR` (`0.5` / `1.0 km`) | `cosInR` (`0.5` / `1.0 km`) | `proxyInR` (`0.5` / `1.0 km`) |
|---:|---:|---|---|---|---|---|
| **#1** | **#1** | `Phường Dương Nỗ` | **80,86** / **80,92** | **`0` / `0`** | `1` / `4` | `1.207` / `4.832` |
| **#2** | **#2** | `Phường Hương An` | **79,67** / **80,39** | **`0` / `0`** | `5` / `22` | `1.451` / `7.540` |
| **#5** | **#3** | `Xã Quảng Điền` | **66,78** / **70,00** | **`0` / `0`** | `1` / `5` | `713` / `2.645` |
| #7 | #5 | `Phường Vỹ Dạ` *(lõi mở rộng)* | 63,68 / 64,34 | `9` / `53` | `22` / `89` | `4.960` / `21.673` |
| #10 | #6 | `Phường An Cựu` *(lõi mở rộng)* | 61,18 / 64,01 | `2` / `4` | `16` / `49` | `2.599` / `10.118` |
| **#8** | **#11** | **`Phường Thuận Hóa`** *(trung tâm cà phê)* | **63,29** / **61,32** | **`49` / `100`** | **`54` / `137`** | **`10.263` / `40.200`** |
| **#13** | **#9** | `Phường Phú Xuân` *(lõi Bắc sông Hương)* | 59,21 / 61,84 | `21` / `60` | `20` / `78` | `9.855` / `39.420` |

**Kết luận khoa học (TC4 & TC5):**
1. Mô hình `hue-site-score.v2` hiện là **thước đo mật độ dân cư + mạng đường bị bóp méo bởi vách đá cạnh tranh tại `matched = 0`** — giải thích vì sao `scoreRaw` tương quan **rất mạnh** với dân số ($\rho = 0,86\text{–}0,89, p < 0,0001$) nhưng **vô tương quan** với sức hút cụm cà phê thực ($\rho = 0,04\text{–}0,09, p > 0,60$).
2. Giữa các trục có **đánh đổi cụm rõ rệt**: `demandPct` & `accessPct` đều **tương quan nghịch** với `compPct` ($\rho = -0,40$ đến $-0,61, p \le 0,012$). Trong kinh tế học bán lẻ F&B, tụ điểm cà phê vừa là *áp lực cạnh tranh* (hiệu ứng chia khách) vừa là *bằng chứng sức hút cầu* (agglomeration effect). Công thức nghịch đảo thuần túy chỉ mô hình hóa vế phạt mà **không** thưởng cho tín hiệu cầu đã được thị trường kiểm chứng — và khi thiếu dữ liệu OSM (`0` quán), nó phạt **vùng lõi thật** và thưởng **`+23–24` điểm** cho **vùng mù dữ liệu**.
3. **Khuyến nghị nâng cấp cho P3 (ngoài phạm vi ghi của báo cáo này):** (a) Cấm hoặc gắn cờ tách riêng mọi ứng viên `thinSample` (`matched < 10` hoặc `= 0`) ra khỏi bảng xếp hạng Top 5 đầu tư; (b) Chuyển hẳn sang chuẩn hóa cầu độc lập P1.3 (`pPop` / `pSites`, tăng liên kết với `cosInR` lên $\rho = 0,72\text{–}0,80$); (c) Bổ sung kiểm tra `agglomeration` / làm trơn cạnh tranh gần `0` (tránh vách đá `-43,4` điểm % giữa `0` và `1` quán); (d) Phân biệt trọng số giữa đường chính (`main`) và hẻm nội bộ (`local`).
