# Báo cáo Kiểm chứng Độ xác thực Dữ liệu Huế (`DATA-01` & `DATA-02`)

- **Mốc kiểm tra:** `main` tại `5685a8ac82675c86ff6029e9ff3d28634c047399` (bản clone sạch `scratch/ecom-main`)
- **Phương pháp:** Kiểm đếm cấu trúc toàn bộ tệp `public/hue/*.geojson`, `data/hue/places.json`, các script nhập dữ liệu (`scripts/hue/businesses.py`, `scripts/hue/osm.py`), đối chiếu mã nguồn `/hue/*`, và kiểm chứng chéo **31 địa điểm cụ thể** (17 cơ sở kinh doanh + 14 POI) cùng số liệu thống kê chính thức TP. Huế (2024–2026) qua nguồn công khai trên web.

---

## 1. Kết luận tổng quan: Dữ liệu có phải dữ liệu thật không?

**Có — 100% dữ liệu bản đồ trong `/hue/*` là dữ liệu nguồn mở có thật, KHÔNG có dữ liệu bịa hay sinh ngẫu nhiên.** Mọi tọa độ, tên cơ sở, đường phố, dân số và ranh giới đều xuất phát từ ảnh chụp thật của **HOT OpenStreetMap (03/12/2026)**, **Overture Maps Places (18/11/2026, nguồn Meta/CDLA)**, **OCHA COD-AB** và **số liệu hành chính/thống kê 2025 của TP. Huế**. Riêng dữ liệu khảo sát sơ cấp (`DATA-02`) hoàn toàn **không nạp sẵn dữ liệu giả** (0 phiếu mặc định, tất cả ô tài chính khởi tạo rỗng).

**Tuy nhiên, "dữ liệu nguồn thật" KHÔNG đồng nghĩa với "phản ánh đầy đủ và đúng thực tế thị trường Huế":**
- **Độ phủ thấp và lệch nặng về lõi đô thị:** `968` cơ sở mẫu chỉ bằng **~1,1%–1,8%** tổng cơ sở kinh doanh thật tại Huế; `pois.geojson` thiếu **~70%** cơ sở lưu trú, **~83%** trường học và **8/20** di sản lớn; **~70%** dữ liệu dồn vào 5 phường trung tâm.
- **Nhiễu phân loại & trùng lặp thật từ nguồn Meta/OSM:** Nhiều địa danh công cộng, trường học, chùa chiền và cả Vườn quốc gia Phong Nha – Kẻ Bàng (Quảng Bình) bị lọt vào lớp cơ sở kinh doanh; 68 nhóm bị trùng tên/lệch ghim tới `3,64 km`; 2 cặp `review` OSM bị đảo ngược ghim đúng xã sang `review`.
- **Méo kết quả Top 5 toàn thành phố:** Do vùng ven thiếu POI cà phê trên OSM (`matchedCafe = 0`), thuật toán chấm cạnh tranh thấp đã đẩy **chùa chiền và trường học vùng ven** lên Top 5 vị trí mở quán cà phê ở bán kính 1 km.

---

## 2. Kiểm chứng `DATA-01` Phần A — `companies.geojson` (970 điểm: 951 Overture + 19 OSM)

### 2.1 Nguồn gốc & Cấu trúc thực tế
- **951 Overture Places (`source="overture"`, `sourceDate="2026-11-18"`, `sample=true`, `verification="unverified"`):** Lọc từ tệp Parquet Overture (`scripts/hue/businesses.py`) với `sources.dataset = ['meta', 'Overture']`, `confidence >= 0.75` (trung vị `0,8453`), `address = null` cho **100% (`951/951`)**.
- **19 OSM `osm-company` (`17 sample=true` + `2 review`):** Trích từ 34 node OSM liên tiếp (`node/14305328583`–`14305374241`) thuộc **1 đợt import hàng loạt đại lý tôn thép / VLXD** (`19/19` có địa chỉ, gần như 100% ngành tôn thép/xây dựng).
- **Tập trung địa bàn cực đoan:** Top 5 phường (`Thuận Hóa` 235, `Phú Xuân` 152, `An Cựu` 138, `Vỹ Dạ` 122, `Thanh Thủy` 46) chiếm **693/970 (`71,44%`)**; **5/40 xã/phường có 0 cơ sở** (`Phong Quảng`, `A Lưới 3`, `A Lưới 4`, `A Lưới 5`, `Long Quảng`).

### 2.2 Độ phủ so với thống kê chính thức TP. Huế (2024–2026)

| Mẫu số thực tế TP. Huế | Số liệu chính thức | Tỷ lệ phủ của `968` điểm mẫu | Nhận xét |
|---|---:|---:|---|
| Doanh nghiệp đang hoạt động (2026, `hue.gov.vn`) | **~7.300** *(2025: ~6.700–6.947; 2024: ~6.100)* | **13,26%** trước làm sạch → **10,58%** (`772` mẫu, **37 DN xác minh VietQR/GDT**) | Overture thiên B2C; đã loại nhiễu & gắn `verifiedBusiness` |
| Cơ sở SXKD cá thể phi NLTS (TĐTKT 2021, `nso.gov.vn`) | **53.751** *(khác khái niệm HKD thuế trực tiếp: **>20.300 HKD**, `nhandan.vn`)* | **1,80%** trước làm sạch → **1,44%** (`772` mẫu) | Trước đây ghi nhầm là "hộ thuế quản lý"; nay tách rõ 2 mẫu số |
| Doanh nghiệp + Cơ sở SXKD cá thể (Tổng điều tra KT 2026) | **~87.459** *(7.300 DN + 80.159 cơ sở)* | **1,11%** | Độ phủ toàn thị trường rất thấp |

### 2.3 Kết quả kiểm chứng chéo 17 bản ghi mẫu ngoài thực tế
- **Doanh nghiệp thật & đúng vị trí (9/17):** `Công Ty TNHH Mỹ Hoàng` (MST `3300367759`, 87 Nguyễn Sinh Cung, Vỹ Dạ), `Công Ty TNHH Nguyễn Danh` (MST `3300454881`, nhà máy CCN An Hòa, Hương An), `Mitsubishi Huế` (141 Nguyễn Tất Thành, Thanh Thủy), `Saigontourist Travel` (30 Lê Lợi, Thuận Hóa), `Phong Vũ` (130 Hùng Vương, Thuận Hóa), `Văn phòng Luật sư Công Khánh` (26 Lê Viết Lượng, Vỹ Dạ), `Xuân Vinh Huế - 62 Tố Hữu` (Vỹ Dạ, hơi lệch loại hình), `Máy Văn Phòng Nhật An - Tâm An Printer Huế` (lệch ghim ~800 m sang Thuận Hóa), `Phong BvB 336 Phan Chu Trinh` (tiệm cắt tóc nam thật, nhưng lẫn vào lớp B2B `professional_service`).
- **Doanh nghiệp thật nhưng LỖI GHIM / LỖI KHỬ TRÙNG (4/17):**
  - `Công Ty TNHH Hùng Huy Group` (MST `3301758226`, địa chỉ thật ở **Xã Hưng Lộc**) và `Công Ty TNHH Tôn Thép VLXD Dương Phát` (MST `3301761469`, địa chỉ thật ở **Phường Dương Nỗ**): cả 2 đều bị lệch ghim `4,3–4,6 km` và `scripts/hue/osm.py` chọn ID nhỏ hơn nên gắn nhầm **tọa độ sai xã** làm `sample=true`, đẩy **tọa độ đúng xã** sang `review`!
  - `Công ty TNHH Tôn Thép Tường Nhi` (MST `3301737699`, địa chỉ Tứ Hạ / Hương Trà): ghim OSM rơi sang `Xã Đan Điền`.
  - `Điện máy Hồng Trí - 39 Phan Đăng Lưu - Huế`: tiệm thật ở Phú Xuân nhưng xuất hiện **2 lần cách nhau 3,64 km** (bản thứ 2 rơi tận Thuận Hóa, lọt qua cửa sổ khử trùng `±0,001°`). Tổng cộng có **68 nhóm trùng tên (141 dòng = 14,5%)**.
- **Nhiễu phi doanh nghiệp / sai ngành nghiêm trọng lọt từ Meta (4/17 + nhiều ví dụ khác):**
  - `Cầu Trường Tiền Huế` → gắn nhãn `professional_service`!
  - `Trường THCS Tôn Thất Tùng` (trường công lập) → gắn nhãn `automotive_service`!
  - `Trường Chính trị Nguyễn Chí Thanh` → gắn nhãn `supplier_or_distributor`!
  - `Sunshine Hostel Hue` → gắn nhãn `attorney_or_law_firm` (lọt qua regex `osm.py:425` vì thiếu từ khóa `hostel`)!
  - `Phong Nha - Ke Bang National Park` (Quảng Bình, cách Huế ~200 km) → bị ghim giữa `Phường Thuận Hóa` (`travel_service`)!

---

## 3. Kiểm chứng `DATA-01` Phần B — `pois.geojson`, `wards.geojson`, `roads.geojson`

### 3.1 Kiểm chứng 14 POI ngoài thực tế & Hai mốc mẫu A/B
- **13/14 POI xác nhận 100% có thật và đúng địa chỉ/vị trí:**
  - **Mốc mẫu B — `Mọt` (`node/9852477504`, `13 Kiệt 64 Nguyễn Công Trứ`, Thuận Hóa):** Có thật trong ảnh chụp OSM `03/12/2026`, ngay cùng kiệt với `Hanok Cafe` và `OLD MONEY cafe & cocktails`; **cập nhật 25/12/2026:** Google Maps ghi nhận đã **đóng cửa vĩnh viễn** theo thông báo chủ quán `06/07/2026` (quán `"Cheo"` thay thế), nên chỉ giữ làm mốc đối chứng lịch sử OSM `03/12/2026`.
  - Các địa điểm khác khớp chuẩn: `Hotel Saigon Morin` (30 Lê Lợi), `Trường THPT chuyên Quốc Học Huế` (12 Lê Lợi), `Quán Hạnh` (11 Phó Đức Chính), `Bánh Bèo Nậm Lọc Bà Đỏ` (8 Nguyễn Bỉnh Khiêm), `Cơm hến Hoa Đông` (64 Kiệt 7 Ưng Bình, giờ mở 07:00–21:30 khớp thực tế), `Hoàng Hạc Cafe` (18A Nguyễn Huệ), `Amber Homestay Huế` (20 Kiệt 254 Bùi Thị Xuân), `Trung tâm Y tế A Lưới` (Xã A Lưới 2), `Nhà Máy Tôn Bảo Khánh Thủy Dương` (doanh nghiệp thật bị ghi trùng 2 node OSM), `CHÙA KHÁNH LONG` (chùa thật ở Mỹ Thượng).
- **1/14 chưa có dấu vết trực tuyến (cần kiểm thực địa):**
  - **Mốc mẫu A — `Cà phê Chân Cầu` (`node/13764151602`, `16/254 Kiệt 254 Bùi Thị Xuân`, Thuận Hóa):** Địa chỉ kiệt có thật, sát **Cầu Nguyễn Hoàng** (khánh thành 26/03/2025) và chỉ cách `Amber Homestay Huế` (có thật) **21 m**, nhưng chưa tìm thấy trang/danh bạ công khai trên mạng cho tên quán này.

### 3.2 Khoảng trống độ phủ OSM so với thực tế Huế

| Nhóm dữ liệu | Trong tệp hiện tại | Thực tế chính thức TP. Huế | Tỷ lệ phủ / Độ lệch |
|---|---:|---:|---|
| Toàn bộ cơ sở lưu trú | **266** *(151 `hotel`)* | **887–893** cơ sở lưu trú *(199–202 khách sạn)* | **~29,8%** *(riêng khách sạn ~75%)* |
| Trường phổ thông & mầm non | **98** *(92 `school` + 6 `kindergarten`)* | **569** trường *(361 phổ thông + 208 mầm non)* | **~17,2%** *(riêng mầm non chỉ **2,9%**)* |
| 20 di sản tiêu biểu (`sights-data.ts`) | **12/20** nằm trong `pois.geojson` | **20/20** | Thiếu **8/20** (Lăng Tự Đức, Minh Mạng, Đồng Khánh, Kỳ Đài, Cung An Định, Ga Huế...) |
| Phân bố POI theo 40 phường/xã | Top 5 phường = **2.030/2.935** (`69,17%`) | 40 phường/xã | **2 xã = 0 POI** (`Nam Đông`, `Long Quảng`); **12/40 địa bàn < 10 POI** |
| Kiệt / ngõ (`roads.geojson`) | **259** đoạn `alley: true` | Hàng nghìn kiệt/hẻm | **22.187** đoạn `residential`/`service` (`72,88%`) không tên trên OSM |
| Ranh giới `Xã A Lưới 4` (`20101`) | Polygon OCHA: **139,61 km²** | Diện tích chính thức: **233,65 km²** | Hụt **−40,0%** (lệch `+67,4%`), chiếm 86% sai số diện tích toàn TP |

### 3.3 Lệch thực tế trong Top 5 quán cà phê toàn thành phố
- Khi chạy `rankTopSites` toàn thành phố cho ngành `cafe`, vì OSM vùng ven thiếu quán cà phê (`matchedCafe = 0` nhận điểm cạnh tranh rất cao) và `buildSiteCandidates` lấy **mọi POI có tên**, kết quả Top 5 ở bán kính **1 km** đề xuất: `#1 CHÙA KHÁNH LONG` (`place_of_worship`), `#2 Trường Mầm non Phú Mỹ 1` (`school`), `#3 nhà Na`, `#4 Duong No` (`place_of_worship`), `#5 Trường THCS Mỹ Thượng` (`school`) — **100% có `matchedCafe = 0`** (vùng mù OSM chứ không phải "không có đối thủ").

### 3.4 Hai con số dân số 2025 (`1.432.986` vs `1.190.336`) — Đều là số thật!
- **`1.190.336` người:** **Dân số trung bình** theo **Niên giám Thống kê TP. Huế 2025** (Cục Thống kê / NSO, mật độ `240,6 người/km²`), chỉ công bố tổng cấp thành phố.
- **`1.432.986` người:** **Quy mô dân số** cộng từ **40 hồ sơ sắp xếp ĐVHC năm 2025** (Nghị quyết `1675/NQ-UBTVQH15`), theo luật gồm **dân số thường trú (CSDLQG về dân cư) + dân số tạm trú quy đổi** (sinh viên, lao động, khách lưu trú). Chênh lệch **`+242.650` người (+20,39%)** là do khác định nghĩa pháp lý – thống kê; mã nguồn (`src/features/hue/legal-subset.ts:431-447`) đã khóa `convertible: false` không cho quy đổi lẫn nhau.

---

## 4. Kiểm chứng `DATA-02` — Khảo sát khách hàng, Giả định tài chính & Cỡ mẫu

### 4.1 Có dữ liệu khảo sát bịa / nạp sẵn không?
- **KHÔNG.** Toàn bộ `/hue/*` xuất xưởng với **0 phiếu khảo sát khách hàng, 0 báo giá đối thủ, 0 lượt đếm lưu lượng, 0 giá món ăn** và **tất cả ô tài chính trong `Compare.tsx` / `ResearchBrief` / `MarketDepthPanel` đều rỗng (`""` / `null`)**.
- Mọi lưu trữ sơ cấp nằm cục bộ trên trình duyệt (`localStorage`) và chỉ ghi khi bật consent (mặc định `false`).
- Tệp `scripts/seed-customer-surveys.ts` (3 bộ khảo sát giả lập `isDemo: true`) thuộc route quốc gia `/customer-research` (5 tỉnh Hà Nội, TP.HCM, Đà Nẵng, Hải Phòng, Cần Thơ — **không có Huế** và `/hue/*` không truy vấn).

### 4.2 Đối chiếu các con số kịch bản QA/Demo với thị trường Huế 2025–2026
*(Các con số dưới đây không tự điền vào app, chỉ xuất hiện ở fixture QA `D07`, kịch bản demo 500 triệu hoặc gợi ý câu hỏi Q4 trong `PrimarySurveyPanel.tsx`.)*

| Hạng mục | Kịch bản QA / Demo | Thực tế thị trường TP. Huế (2025–2026) | Đánh giá độ sát thực tế |
|---|---|---|---|
| **Giá bán / đơn** | `35.000đ` (Q4 & D07) · `45.000đ` (Demo 500M) | Cà phê cóc: `12k–20k`; Cà phê muối gốc (Nguyễn Lương Bằng): `20k–25k`; Quán học tập/trung cấp (Mọt, khu Bà Triệu/Phan Chu Trinh): **`24k–60k`** (phổ biến `25k–45k`); Chuỗi Lê Lợi (Highlands): `29k–65k` | **`35k` rất sát** phân khúc quán học tập/trung cấp; **`45k`** thuộc nhóm cận cao cấp hoặc đơn >1 món |
| **Biến phí / đơn** | `15.000đ` (`42,9%` của `35k`) · `18.000đ` (`40%` của `45k`) | Nguyên liệu + ly mang đi cho 1 ly cà phê pha máy/cà phê muối: **`7.200–10.000đ`** (~25–35% giá bán) | **An toàn / hơi cao** nếu chỉ bán 1 ly tại chỗ; hợp lý nếu đã gộp bánh/topping hoặc phí app giao đồ ăn (`20–25%`) |
| **Định phí / tháng (gồm thuê)** | `30 triệu` (D07) · `45 triệu` (Demo 500M: thuê 15M + lương 20M + điện/vận hành 10M) | Mặt bằng nhỏ/trong kiệt/khu SV: **`5–12M`**; đường trung tâm loại 2 (Nguyễn Huệ/Bến Nghé/Phạm Ngũ Lão 80–120 m²): **`18–30M`**; trục lớn (Hùng Vương/Trường Chinh/Lê Lợi): **`30–70M+`**. Lương part-time SV: `18k–28k/giờ` (~`10–20M/tháng`) | **`30M` chỉ đúng cho quán nhỏ trong kiệt/khu SV** (quá thấp với đường lớn); **`45M` sát thực tế** quán nhỏ–vừa trên phố trung tâm loại 2 |
| **Ngưỡng `minSample = 5`** | Khóa thống kê khách hàng & giá món | Sai số biên 95% CI: **$\pm 43,8\%$** (khoảng tin cậy chính xác cho `3/5` là `14,7%–94,7%`) | **Không đại diện** — chỉ là ngưỡng bảo vệ riêng tư/chống hiển thị 1–4 phiếu |
| **Kế hoạch `30 phiếu/điểm`** | `6 khung giờ × 5 phiếu` | Sai số biên tổng: **$\pm 17,9\%$** (từng khung `n=5` vẫn $\pm 43,8\%$, mẫu thuận tiện phi xác suất) | Phù hợp **khảo sát thăm dò thực địa sinh viên**; đại diện cấp phường (`98k–130k` dân, 95% CI, $\pm 5\%$) cần **$n \approx 384$** mẫu ngẫu nhiên |

### 4.3 Hai lỗi nhỏ về giá trị mặc định form phát hiện thêm ở `PrimarySurveyPanel.tsx`
1. `src/features/hue/research-flow/PrimarySurveyPanel.tsx:190-191`: Form đếm lưu lượng khởi tạo khung giờ `"08:00-09:00"` (60 phút) nhưng thời lượng `"15"` (15 phút), khiến bấm lưu ngay sẽ bị chính validator `:471` từ chối nếu người dùng không sửa 1 trong 2 ô.
2. `src/features/hue/research-flow/PrimarySurveyPanel.tsx:155-157`: Ô câu hỏi Q4 chọn sẵn `"near_35k"` thay vì trống (`""`), dễ tạo thiên lệch mặc định khi nhập nhanh.

---

## 5. Gợi ý cách trình bày trước hội đồng (ngắn gọn, trung thực)
1. **Khẳng định nguồn gốc thật:** 100% lớp GIS đến từ nguồn mở/chính thức kiểm chứng được (HOT OSM `03/12/2026`, Overture `18/11/2026`, OCHA 2026, Niên giám & NQ `1675/2025`); không bịa dữ liệu doanh nghiệp, không bịa phiếu khảo sát.
2. **Nêu rõ 3 giới hạn bắt buộc:** (a) `968` cơ sở là **mẫu mở thiên về B2C/Facebook**, không phải tổng số `~7.300` doanh nghiệp hay `~46.451` hộ kinh doanh; (b) `2.935` POI thiếu phủ nặng ngoài 5 phường lõi → Top 5 toàn TP chỉ để sàng lọc sơ bộ, cần lọc theo phường mục tiêu và kiểm chứng vùng `n = 0`; (c) `n = 5` là ngưỡng tối thiểu hiển thị, `n = 30` là mục tiêu thực địa khám phá, chưa phải mẫu đại diện thống kê (`n ≈ 384`).
3. **Đề xuất hướng làm sạch dữ liệu nếu có đợt tiếp theo:** Mở rộng regex lọc phi doanh nghiệp cho Overture (loại `cầu`, `trường`, `chùa`, `hostel`, `villa`, `national park`, `bưu điện`), nâng cửa sổ khử trùng tên Overture cho cùng thành phố, sửa thứ tự ưu tiên chọn `sample=true` cho 2 cặp OSM `review` theo khớp xã từ `address`, và loại `place_of_worship`/`school`/`grave_yard` khỏi tập ứng viên Top 5 mở quán thương mại.
