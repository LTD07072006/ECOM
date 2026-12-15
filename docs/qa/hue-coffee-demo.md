# Kịch bản demo 8 phút — chọn vị trí mở quán cà phê (Huế)

Tài liệu QA cho bài trình diễn 8 phút ở mục 7 của roadmap 25 đề xuất. Mỗi đoạn một phút, mỗi bước gắn với một điều khiển có thật trên trang `/hue` và một con số tính lại từ dữ liệu đã công bố.

- **Base SHA**: `abe3fb2fed3f85010fe8efc91a568c85f42a94d5` (đã xác minh bằng `git rev-parse HEAD` trong worktree riêng trước khi làm).
- **Dữ liệu**: `public/hue/{city,wards,roads,pois,companies}.geojson` trên đúng SHA trên — ảnh chụp OSM 03/12/2026, dân số và diện tích theo hồ sơ sắp xếp 2025.
- **Không làm gì thêm**: không chạy dev server, không sửa mã nguồn, không thêm proxy, không tạo dữ liệu, không push. Tệp duy nhất được thêm là tài liệu này.
- **Cách đọc nhãn**: `[đã kiểm]` = đọc mã nguồn của điều khiển hoặc số do Bun tính từ dữ liệu; `[chưa kiểm]` = hành vi trình duyệt, chưa chạy nên không được coi là đã nghiệm thu.

## Phương pháp

Ba nguồn bằng chứng, không có nguồn nào là quan sát trình duyệt:

1. **Điều khiển trên trang**: đọc trực tiếp mã của component đang mount trong `src/features/hue/`, ghi rõ tệp và dòng. Mỗi yêu cầu một lần đọc, theo đúng thứ tự yêu cầu.
2. **Số liệu**: hai script Bun tạm (không commit, nằm ngoài repo) import chính các module thuần của trang — `competition.ts`, `survey.ts`, `coffee-score.ts`, `points.ts`, `share-state.ts` — rồi nạp năm tệp GeoJSON trên. Vì dùng đúng hàm trang dùng, con số khớp với giao diện, không phải tính lại bằng công thức khác.
3. **Đối chiếu độc lập**: một phép haversine viết riêng (R = 6371 km) đếm lại quán trong 1 km và khoảng cách quán gần nhất; kết quả trùng khít đầu ra module (56/96 và 16,9 m/109,1 m).

Đơn vị và mẫu của từng phép đo:

| Phép đo | Mẫu | Cỡ mẫu | Thứ tự | Đơn vị |
|---|---|---|---|---|
| Toạ độ tâm | một POI theo ID OSM | 1 mỗi tâm | tâm A rồi tâm B | độ (lat, lon), WGS84 |
| Quán trong vòng | một POI `kind = cafe` có khoảng cách ≤ bán kính, **tính cả chính tâm** | 318 quán toàn thành phố, lọc theo vòng | thứ tự feature trong `pois.geojson` | điểm |
| Gần nhất khác tâm | một POI `cafe` trừ chính tâm | như trên | tăng dần theo khoảng cách | km, báo bằng mét |
| Đường chính | một đoạn đường thuộc 8 lớp `majorRoadKinds` | 30.444 đoạn, lọc theo vòng | tăng dần theo khoảng cách tới tim đường | mét |
| Dịch vụ bổ trợ | một POI thuộc nhóm `education`, `lodging`, `tourism` | 2.936 POI, lọc theo vòng | thứ tự feature | điểm |
| Chiều dài đường đã cắt | một đoạn thẳng giữa hai đỉnh liên tiếp | 2.871 đoạn (A) / 2.694 đoạn (B) đóng góp > 0 km | feature rồi đỉnh trong LineString | km (haversine) |
| Ranh giới | một điểm mẫu trên viền vòng tròn (72 đỉnh) | 72 điểm mẫu mỗi vòng | thứ tự đỉnh | điểm ngoài địa giới |

Khoảng cách là đường chim bay; chưa có quãng đường đi thực tế. Dân số chỉ có theo phường, xã; vòng bán kính không nội suy hay cộng dồn dân số (`src/features/hue/survey.ts:10-17`).

## Nền số liệu dùng chung

Tính từ năm tệp trên SHA `abe3fb2` `[đã kiểm]`:

| Chỉ số | Giá trị | Nguồn |
|---|---:|---|
| Đơn vị hành chính | 40 (21 phường, 19 xã) | `wards.geojson` |
| Dân số hồ sơ / diện tích hồ sơ | 1.432.986 người / 4.947,14 km² | tổng `wards.geojson` |
| Đoạn đường | 30.444 (3.053 có tên, 259 đoạn kiệt/ngõ có tên, 226 tên khác nhau) | `roads.geojson` |
| POI | 2.936 (318 quán cà phê, 83 trong đó không tên; 407 nhà hàng; 151 khách sạn; 92 trường học; nhóm du lịch 237) | `pois.geojson` |
| Điểm công ty | 19 feature = 17 điểm trong mẫu công bố + 2 điểm chờ duyệt | `companies.geojson` |

Con số 17 khớp mục HUE-01; 19 là tổng feature, hai điểm `verification = review` bị bộ lọc mặc định loại khỏi số "điểm công ty (mẫu)" trong `src/features/hue/scope-stats.ts:210-217`.

## Hai tâm khảo sát

Hai quán có thật trong `pois.geojson`, lấy theo đúng thứ tự yêu cầu:

| | Tâm A | Tâm B |
|---|---|---|
| ID | `node/10612962605` | `node/10650977389` |
| Tên trong nguồn | không có (hiển thị "Điểm chưa có tên trong nguồn") | `đa:mê` |
| Loại | `cafe` | `cafe` |
| Phường, xã | 19753 — Phường Phú Xuân | 19789 — Phường Thuận Hóa |
| Địa chỉ / giờ mở cửa | không có | 34 Chu Văn An · Mo-Su 06:30-21:30 |
| Mức xác minh | Chưa xác minh | Chưa xác minh |
| Toạ độ (lat, lon) | 16.4691946, 107.5756567 | 16.4695871, 107.5954703 |

Hai tâm cách nhau **2,113 km**, nên hai vòng 1 km không giao nhau: hợp của hai vòng bằng đúng tổng hai vòng (1.038 POI = 310 + 728, cộng 1 điểm công ty).

## Tính toán theo thứ tự yêu cầu

Bán kính 1 km, `industry = cafe`, không lọc phường xã, không lọc nhóm điểm — đúng trạng thái mặc định của trang.

### 1. Toạ độ tâm lấy từ dữ liệu `[đã kiểm]`

A: `16.4691946, 107.5756567`. B: `16.4695871, 107.5954703`. Đây là trường `geometry.coordinates` đảo thứ tự thành (vĩ độ, kinh độ) như thẻ chi tiết in ra (`src/features/hue/PointControls.tsx:536`).

### 2. Quán quan sát được trong 1 km, tính cả chính tâm

| | Tâm A | Tâm B |
|---|---:|---:|
| "Đối thủ trong vòng" như giao diện đếm | **56** | **96** |
| Trong đó chính tâm (cách 0 m) | 1 | 1 |
| Quán khác tâm | **55** | **95** |
| Mật độ | 17,83 quán/km² | 30,56 quán/km² |

Giao diện in số 56 và 96 vì `competitorsWithin` không loại chính tâm (`src/features/hue/competition.ts:149-178`); dòng "Gần nhất" vì thế hiện đúng quán đang chọn ở 0 m. Khi đọc cạnh tranh, dùng 55 và 95.

### 3. Quán gần nhất không phải chính tâm

| | Tâm A | Tâm B |
|---|---|---|
| Gần nhất khác tâm | `node/2660458350` (không tên) — **16,9 m** | `node/6200116217` "TA Café & Bakery" — **109,1 m** |
| Kế tiếp | `node/4691674989` "Nhi's" — 204,6 m | `node/4857190228` "Cay Coffee" — 122,0 m |
| Thứ ba | `node/2264793612` "Xiao" — 214,0 m | `node/4829979622` (không tên) — 123,5 m |

### 4. Đường chính lân cận (ba tuyến gần nhất, cách tim đường)

| | Tâm A | Tâm B |
|---|---|---|
| 1 | Nguyễn Trãi · `secondary` · 363,2 m | Lê Lợi · `secondary` · 158,4 m |
| 2 | Nguyễn Trãi · `secondary` · 553,9 m | Đập Đá · `secondary` · 292,5 m |
| 3 | Cầu Cửa Nhà Đồ · `secondary` · 576,5 m | Đập Đá · `secondary` · 317,2 m |

Chỉ tám lớp `motorway/trunk/primary/secondary` và link của chúng được coi là đường chính (`src/features/hue/competition.ts:210-219`).

### 5. Dịch vụ bổ trợ trong 1 km

| Nhóm | Tâm A | Tâm B |
|---|---:|---:|
| Giáo dục | 12 | 13 |
| Lưu trú | 7 | **146** |
| Du lịch | **59** | 22 |

Đọc từ lớp chưa lọc ngành; xem mục công tắc ngành bên dưới.

### 6. Chiều dài đường đã cắt và số điểm theo bán kính

Chiều dài chỉ tính phần nằm trong vòng, không báo chiều dài nguyên tuyến (`src/features/hue/survey.ts:484-520`).

| Bán kính | A: quán | A: POI | A: đường (km) | A: GD/LT/DL | B: quán | B: POI | B: đường (km) | B: GD/LT/DL |
|---:|---:|---:|---:|---|---:|---:|---:|---|
| 250 m | 6 | 39 | 6,32 | 0/0/16 | 21 | 266 | 4,76 | 2/73/9 |
| 500 m | 24 | 132 | 23,70 | 2/1/47 | 43 | 410 | 15,41 | 3/103/15 |
| **1 km** | **56** | **310** | **81,61** | **12/7/59** | **96** | **728** | **73,14** | **13/146/22** |
| 2 km | 149 | 919 | 270,17 | 29/64/75 | 172 | 1.294 | 276,35 | 34/174/81 |
| 3 km | 239 | 1.607 | 540,01 | 53/188/99 | 244 | 1.658 | 572,86 | 53/186/104 |
| 5 km | 271 | 1.934 | 1.144,07 | 66/204/126 | 265 | 1.863 | 1.177,91 | 71/201/116 |

Số POI ở bán kính lớn bão hoà dần vì vòng đã trùm gần hết vùng lõi đô thị đã ghi nhận. Ở 1 km, A có 310 POI trong 13 nhóm (ăn uống 108, du lịch 59, mua sắm 28, giáo dục 12, lưu trú 7…), B có 728 POI trong 13 nhóm (ăn uống 337, lưu trú 146, mua sắm 81, du lịch 22, giáo dục 13…) và 1 điểm công ty (`node/14305328588` "Công Ty TNHH Mỹ Hoàng", 87 Nguyễn Sinh Cung, Phường Vỹ Dạ, cách B 648 m).

Kiểm tra quy mô: 81,61 km đường trong 3,14 km² là mật độ rất cao nhưng hợp lý cho lõi đô thị có kiệt; cả thành phố có 8.906,28 km đường theo `wardMeters` trên 4.947,14 km².

### 7. Ranh giới

| | Tâm A | Tâm B |
|---|---|---|
| Tâm nằm trong địa giới Huế | có | có |
| Khoảng cách tới biên thành phố | 11,90 km | 11,15 km |
| Vòng 1 km vượt địa giới | không | không |
| Cảnh báo viền (`borderWarnings`) | không có | không có |

Cả hai vòng nằm sâu trong địa giới nên phần "vượt ranh giới, thiếu dữ liệu ngoài thành phố" không xuất hiện; chỉ cần nhắc khi kéo bán kính lên 5 km về phía đông hoặc nam.

## Công tắc ngành và cách không lọc mất POI bổ trợ

Trang có ba bộ lọc khác nhau, dễ nhầm:

- **Ngành phân tích** — ô chọn `#hue-industry` trong bảng lớp (`src/features/hue/HueWorkspace.tsx:526`) và các chip cùng tên trong khối Phân tích thị trường (`src/features/hue/MarketAnalysis.tsx:222-240`). Số trên chip đọc toàn phạm vi phường xã chưa lọc ngành: Tất cả POI 2.936 · Cà phê 318 · Nhà hàng 407 · Khách sạn 151 · Trường học 92 · Du lịch 237 (nhóm, không phải một `kind` OSM).
- **Nhóm địa điểm** — filter "Nhóm địa điểm" của `PointControls`, tác động lên lớp điểm được vẽ.
- **Phường, xã đang chọn** — phạm vi không gian.

Ba đường đọc khác nhau, đã đối chiếu mã:

| Khối | Đọc từ | Hệ quả |
|---|---|---|
| Đối thủ, mật độ, danh sách khoảng cách | `data = mapData` — lớp điểm **sau mọi bộ lọc** (ngành, nhóm, phường xã) | Bật `cafe` thì chỉ còn quán; bỏ nhóm "Ăn uống" thì về 0 |
| Dịch vụ bổ trợ, đường chính, ranh giới | `raw = territory` — lớp điểm chỉ lọc theo phường xã | Không bị công tắc ngành hay nhóm điểm cắt |
| Bảng "POI theo nhóm" của khối Bán kính | `data = mapData` | Bật `cafe` thì bảng chỉ còn nhóm Ăn uống |

Bằng chứng cho dòng thứ ba, cùng một tâm 1 km:

| | Tâm A | Tâm B |
|---|---:|---:|
| POI trong vòng khi ngành = Tất cả POI | 310 | 728 |
| POI trong vòng khi ngành = Cà phê | **56** | **96** |
| Chiều dài đường đã cắt | 81,61 km (không đổi) | 73,14 km (không đổi) |

Nói cách khác: bật ngành cà phê là đúng cho phần đối thủ, nhưng đừng đọc khối Bán kính lúc đó để kết luận "quanh đây không có trường học". Nếu cần bảng đầy đủ, đặt ngành về "Tất cả POI" trước khi đọc, hoặc đọc khối Dịch vụ bổ trợ (12/7/59 và 13/146/22).

Nếu phần bổ trợ bị đọc từ lớp đã lọc ngành, kết quả sẽ là 0/0/0 cho cả hai tâm — đã tính để xác nhận bẫy này. Cùng cơ chế, lọc phường xã cũng cắt số đối thủ mà không có thông báo: với phường 19789, tâm B tụt từ 96 xuống 80 quán và lưu trú từ 146 xuống 136; tâm A giữ 56 và 12/7/59. Trình diễn nên để phạm vi "Toàn thành phố" khi so hai tâm.

Một chi tiết nữa: "Điểm công ty (mẫu)" đếm 17, không phải 19, vì hai feature `review` bị loại; `market` và khối bán kính đếm công ty trong vòng theo feature còn lại.

## So sánh với điểm toàn thành phố

Bảng điểm HUE-22 xếp 40 đơn vị theo sáu chỉ tiêu tỷ lệ trên diện tích đơn vị, chuẩn hoá 0–100 trên **25 đơn vị xếp được** (15 đơn vị còn lại không xếp vì chưa ghi nhận quán nào — thiếu dữ liệu, không phải 0):

| Hạng | Đơn vị | Điểm | Quán ghi nhận | Mật độ dân số | Tin cậy |
|---:|---|---:|---:|---:|---|
| 1 | Phường Thuận Hóa (19789) | **78,32** | 139 | 13.067,77 người/km² | cao |
| 2 | Phường Phú Xuân (19753) | **75,23** | 80 | 12.547,88 người/km² | cao |

Hai đơn vị này đúng là hai phường chứa hai tâm, và chúng đứng đầu toàn thành phố — nên bảng điểm không phân biệt được A với B. Lý do: điểm là **tương đối trong thành phố**, tính theo **toàn diện tích phường** (7,57 km² và 10,38 km²), không theo vòng 1 km. Ví dụ chỉ tiêu cạnh tranh của Thuận Hóa là 18,36 quán/km² cấp phường và bị 0 điểm, trong khi 1 km quanh tâm B có 30,56 quán/km². Ngược lại, đọc vòng 1 km là **tuyệt đối tại chỗ**, không so được với điểm phường.

Vì vậy: dùng bảng điểm để chọn phường cần khảo sát, dùng vòng 1 km để mô tả đúng vị trí; không đổi chỗ hai loại số này và không đọc điểm thành dự báo doanh thu.

**Khuyến nghị: chỉ dùng để chọn nơi khảo sát thực địa.** Điểm 78,32 và 75,23 nói "hai phường này đáng đi khảo sát trước", không nói "mở quán ở đây sẽ có khách". Cụ thể:

1. **Khảo sát tâm A trước** (`node/10612962605`): quán không tên, chưa xác minh, 55 quán khác trong 1 km, hàng xóm gần nhất chỉ 16,9 m — cần xác nhận điểm có thật, đang mở, và giá/giờ của cụm quanh đó.
2. **Sau đó khảo sát tâm B** (`node/10650977389`, `đa:mê`): 95 quán khác trong 1 km và 146 cơ sở lưu trú là lợi thế lưu lượng nhưng cũng là mật độ cạnh tranh cao nhất trong hai tâm; cần đếm khách thực tế theo giờ.
3. Ghi lại giờ mở cửa, giá, số chỗ ngồi và tình trạng mặt bằng tại chỗ; dữ liệu OSM không có các trường này.

## Kịch bản 8 đoạn

Mỗi đoạn nêu điều khiển thật, số liệu đã tính, và trạng thái kiểm chứng. Không đoạn nào được coi là đã nghiệm thu trên trình duyệt.

### Đoạn 1 (0–1 phút) — mở Huế, giới thiệu nền, nguồn, kỳ dữ liệu

- Mở `https://ecommerce-int3506e.tretrauit.me/hue` hoặc bản cục bộ ở mục liên kết.
- Chỉ hàng "Thống kê theo phạm vi" (`ScopeStats.tsx:46-93`): Dân số hồ sơ 1.432.986 · Đơn vị hành chính 40 · Đoạn đường 30.444 · POI 2.936 · Điểm công ty (mẫu) 17. Ghi chú cuối khối nêu kỳ dữ liệu 03/12/2026 và hồ sơ 2025.
- Bản đồ do SDK WeMap vẽ trên nền tối giản mặc định; nền đường phố WeMap là tuỳ chọn qua proxy cùng nguồn (`src/features/hue/HueMap.tsx:131`, `src/features/hue/hue-basemap.ts:1-6`).
- `[chưa kiểm]` hành vi tải trang và vẽ bản đồ; số liệu đã kiểm bằng dữ liệu.

### Đoạn 2 (1–2 phút) — dân số và mật độ, Phú Xuân so với Thuận Hóa

- Ô "Chỉ tiêu tô màu" `#hue-ward-metric` (`WardControls.tsx:426-440`): chuyển "Dân số hồ sơ" ↔ "Mật độ dân số".
- Phú Xuân 130.247 người / 10,38 km² = **12.547,88 người/km²**; Thuận Hóa 98.923 / 7,57 = **13.067,77**. Phú Xuân đông dân nhất thành phố nhưng mật độ thấp hơn Thuận Hóa.
- Khối "So sánh và xếp hạng địa bàn" (`WardAnalysis.tsx:28-66`) chọn hai phường này để hiện bảng và cột ngang.
- `[chưa kiểm]` thao tác đổi ô chọn; số đã kiểm.

### Đoạn 3 (2–3 phút) — phóng vào đường chính, tìm một kiệt

- Bộ lọc "Đường phố, kiệt và ngõ" (`RoadControls.tsx:33-52`): gõ `Kiệt 2` vào "Tên đường, kiệt"; dòng kết quả báo số đoạn và tuyến liên thông.
- Ví dụ thật gần tâm A: **Kiệt 2 Lê Thánh Tôn** (`way/39418954`, phường 19753, 270,3 m, cách A 984 m); **Kiệt 2 Tình Thương** (`way/39418366`, 90,8 m, cách A 507 m). Toàn thành phố có 259 đoạn kiệt/ngõ có tên, 226 tên khác nhau; trong 1 km quanh A có 15 đoạn kiệt có tên.
- Cảnh báo thật: nếu bật ô kiệt ở mức zoom rộng, lớp đường chính biến mất vì `roadsForDisplay` chỉ giữ đoạn `alley` có tên (`src/features/hue/workspace-search.ts:139-155`). Vì vậy phóng tới zoom 14 trước, rồi mới bật.
- `[chưa kiểm]` bộ lọc và nét đứt theo zoom; tên, chiều dài, phường đã kiểm.

### Đoạn 4 (3–4 phút) — lọc cà phê, trường học, khách sạn và xem cụm dịch vụ

- Công tắc "Ngành phân tích" về "Quán cà phê" (chip hiện 318) và "Hiển thị POI" `#hue-mode` chọn "Bản đồ nhiệt" hoặc "Gom cụm" (`HueWorkspace.tsx:502-534`).
- Số đã tính trong 1 km: A có 108 điểm ăn uống, 12 giáo dục, 7 lưu trú, 59 du lịch; B có 337 ăn uống, 13 giáo dục, **146 lưu trú**, 22 du lịch. Cụm dịch vụ rõ nhất là lưu trú quanh B — phù hợp để giải thích "gần khách sạn" nhưng phải nói đó là mật độ điểm ghi nhận, không phải nhu cầu.
- `[chưa kiểm]` lớp nhiệt và cụm; số nhóm đã kiểm.

### Đoạn 5 (4–5 phút) — mở một điểm công ty, chỉ toạ độ, nguồn, mức xác minh

- Điểm gợi ý: `node/14305328588` "Công Ty TNHH Mỹ Hoàng", 87 Nguyễn Sinh Cung, Phường Vỹ Dạ (19777), `trade`, cách tâm B 648 m, thuộc mẫu công bố, mức xác minh "Chưa xác minh".
- Thẻ chi tiết in Loại hình, Nhóm, Mã phường xã, Địa chỉ, Giờ mở cửa, Mức xác minh, Mã doanh nghiệp, Toạ độ WGS84 (vĩ độ, kinh độ), Nguồn OSM kèm liên kết ID, và nút "Sao chép toạ độ" / "Lưu điểm cần khảo sát" (`PointControls.tsx:594-792`).
- Nói rõ: điểm trong mẫu OSM, không phải hồ sơ đăng ký kinh doanh; 2 điểm `review` chưa được tính vào mẫu.
- `[chưa kiểm]` mở thẻ, sao chép clipboard, lưu localStorage.

### Đoạn 6 (5–6 phút) — chọn hai vị trí, vẽ cùng bán kính 1 km

- Chọn quán A trên bản đồ (hoặc trong danh sách điểm của khối bán kính) rồi bấm **"Dùng điểm đang chọn"**; làm lại với B. Khối "Bán kính và vùng khảo sát" nhận tối đa hai tâm và gắn nhãn "Tâm A"/"Tâm B" (`SurveyAnalysis.tsx:31-45, 357-420`; `HueWorkspace.tsx:209-219`).
- Bấm chip **1 km**; hoặc đặt tâm trực tiếp bằng công cụ "Bán kính" trên bản đồ (`HueTools.tsx:31-45`).
- Số đã tính: A 310 POI · 81,61 km đường đã cắt; B 728 POI · 73,14 km; hợp hai vòng 1.038 POI vì hai tâm cách 2,113 km.
- `[chưa kiểm]` thao tác đặt tâm và vẽ vòng.

### Đoạn 7 (6–7 phút) — so đối thủ, dịch vụ bổ trợ, đường và độ đầy đủ

- Đọc khối "Phân tích thị trường" (`MarketAnalysis.tsx:200-330`): "Đối thủ trong vòng" 56 và 96 (nhớ trừ chính tâm: 55 và 95), "Mật độ" 17,8 và 30,6 điểm/km², "Gần nhất" 16,9 m và 109,1 m, "Dịch vụ bổ trợ trong vòng" 12/7/59 và 13/146/22, "Đường chính lân cận" Nguyễn Trãi 363 m và Lê Lợi 158 m.
- Cả hai tâm đều trên ngưỡng "dữ liệu thưa" (10 điểm), nên không có cảnh báo thưa; nhưng 55 so với 95 quán là khác biệt rõ, và B thuộc lõi du lịch nên mật độ ghi nhận cao một phần do mức độ lập bản đồ.
- Nêu giới hạn: khoảng cách là đường chim bay tới điểm hoặc tim đường; chưa có quãng đường đi thực tế (`MarketAnalysis.tsx:60-62`).
- `[chưa kiểm]` hiển thị các thẻ; số đã kiểm.

### Đoạn 8 (7–8 phút) — vị trí khảo sát tiếp theo, chia sẻ, giới hạn

- Kết luận: khảo sát thực địa tâm A trước để xác minh quán không tên và cụm cạnh tranh dày đặc (quán khác gần nhất 16,9 m); sau đó tâm B để kiểm chứng 146 cơ sở lưu trú và 95 quán trong 1 km. Không kết luận "mở ở đây sẽ có khách".
- Bấm nút chia sẻ (`useHueShare`) để thấy URL mang trạng thái; đường dẫn tái lập đã kiểm bằng codec ở mục dưới.
- Nêu giới hạn một lần: dân số chỉ theo phường xã, vòng bán kính không có dân số; POI OSM thiếu 83 quán không tên; 17 điểm công ty là mẫu, không phải danh bạ; điểm HUE-22 không phải dự báo doanh thu.
- `[chưa kiểm]` nút chia sẻ và clipboard.

## Liên kết tái lập và phương án tại chỗ

Đường dẫn đã mã hoá từ chính `encodeShareState` rồi giải lại bằng `decodeShareState`: không lỗi, trả đúng `industry=cafe`, `radius=1`, hai tâm ở trên.

```
/hue?survey=107.5756567,16.4691946;107.5954703,16.4695871&radius=1&industry=cafe
```

- Bản triển khai: `https://ecommerce-int3506e.tretrauit.me/hue?survey=…` (cần mạng, không cần tài khoản hay khoá).
- Bản cục bộ, không cần mạng ngoài: `bun install --frozen-lockfile` rồi `bun run dev`, mở `http://localhost:3000/hue?survey=…&radius=1&industry=cafe`. Lớp dữ liệu đọc từ `public/hue/*.geojson` cùng nguồn; nền mặc định là nền tối giản, không gọi tile và không cần token (`src/features/hue/wemap-map.ts:23-24`).
- Nền đường phố WeMap là tuỳ chọn cần proxy cùng nguồn `/api/site-visit/wemap` và mạng; khi lỗi, bản đồ vẫn giữ nền tối giản (`HueMap.tsx:35`). Trợ lý AI không thuộc kịch bản này.

## Những gì chưa kiểm chứng

- **Không chạy trình duyệt**: không có ảnh chụp, không có bấm thử, không có nghiệm thu giao diện. Mọi mô tả điều khiển là đọc mã, mọi con số là tính bằng Bun. Đây là tài liệu để người trình diễn chạy lại, không phải biên bản đã chạy.
- **Chưa kiểm**: tải trang, vẽ bản đồ, mở thẻ chi tiết, đổi ngành bằng chuột, kéo bán kính, nét đứt kiệt theo zoom, bản đồ nhiệt, nút chia sẻ, clipboard, localStorage "Lưu điểm cần khảo sát".
- **Chưa kiểm**: liên kết trên thiết bị thứ hai và sau F5; chỉ codec được kiểm.
- **Chưa kiểm**: nền WeMap trực tuyến (cần mạng và proxy), trợ lý AI, mọi hành vi phụ thuộc WebGL.
- **Chưa chạy**: `tsc --noEmit`, vì thay đổi duy nhất là tệp Markdown này và không có mã TypeScript nào bị sửa.

## Kiểm tra đã chạy

| Lệnh | Kết quả |
|---|---|
| `bun install --frozen-lockfile` | 114 gói, khoảng 0,7 s |
| `bun test tests/features/hue-survey.test.ts tests/features/hue-market.test.ts tests/features/hue-coffee-score.test.ts` | **98 pass, 0 fail, 490 expect, ~1,0 s** |
| Script Bun tính số liệu (tạm, không commit) | chạy được, xuất đủ bảng ở trên |
| Đối chiếu haversine độc lập | trùng module: 56/96 quán, 16,9 m/109,1 m |

## Vấn đề đã chứng minh

1. **"Đối thủ trong vòng" tính cả chính tâm.** 56 và 96 bao gồm quán đang chọn ở 0 m; dòng "Gần nhất" vì thế in chính nó. Đường dẫn: `src/features/hue/competition.ts:149-178` (không loại tâm), `src/features/hue/MarketAnalysis.tsx` (nhãn "Đối thủ trong vòng" và "Gần nhất"). Cách đọc đúng trong demo: 55 và 95.
2. **Công tắc ngành thu nhỏ luôn khối bán kính.** Với ngành cà phê, khối HUE-18 báo 56 và 96 POI thay vì 310 và 728, và bảng nhóm chỉ còn "Ăn uống" — dễ bị đọc thành "không có trường học quanh đây". Đường dẫn: `src/features/hue/HueWorkspace.tsx:692` truyền `data={mapData}` vào `SurveyAnalysis`; `src/features/hue/survey.ts:779-829`.
3. **Lọc phường xã cắt số đối thủ và dịch vụ bổ trợ mà không báo.** Tâm B: 96 → 80 quán, lưu trú 146 → 136 khi chọn phường 19789. Đường dẫn: `src/features/hue/HueWorkspace.tsx:280-296` (`pointScope`), `src/features/hue/competition.ts:395-421`. Không có nhãn cảnh báo trong thẻ tâm.
4. **Bộ lọc nhóm điểm cũng chảy vào số đối thủ.** Bỏ nhóm "Ăn uống" trong `PointControls` (chỉ để lại nhóm Giáo dục) làm số đối thủ của tâm A về **0** thay vì 56, trong khi dịch vụ bổ trợ không đổi. Đường dẫn: `src/features/hue/HueWorkspace.tsx:245-248` (`filterPoints`), `:679-684`.
5. **Ô lọc kiệt vẫn ẩn toàn bộ đường chính.** `roadsForDisplay` chỉ giữ đoạn `alley` có tên, nên bật ở zoom rộng thì đường chính biến mất — đúng hiện trạng HUE-06 ghi trong roadmap. Đường dẫn: `src/features/hue/workspace-search.ts:139-155`. Trong demo: phóng trước, bật sau.

## Kết luận

**PASS** cho phạm vi tài liệu: đã viết `docs/qa/hue-coffee-demo.md`, tám đoạn một phút, tiếng Việt, đủ thứ tự tính toán yêu cầu (toạ độ → quán tính cả tâm → gần nhất khác tâm → đường chính → dịch vụ bổ trợ → km đã cắt và số theo bán kính → ranh giới), có công tắc ngành và bẫy lọc mất POI bổ trợ, có so sánh với điểm toàn thành phố và khuyến nghị khảo sát thực địa, có liên kết tái lập đã kiểm bằng codec và phương án cục bộ không cần mạng.

Bằng chứng: base SHA `abe3fb2fed3f85010fe8efc91a568c85f42a94d5` khớp `git rev-parse HEAD`; 98 test tập trung pass, 0 fail; hai script Bun import module của trang cho ra toàn bộ số trong tài liệu; phép haversine độc lập trùng khít. Năm vấn đề ở trên là hạn chế đã chứng minh bằng mã nguồn, đã ghi trong tài liệu, không sửa mã.

**ISSUES**: các vấn đề 1–5 nằm ngoài phạm vi tài liệu này (không được phép sửa mã); chúng được ghi để người trình diễn đọc đúng số và để chủ sở hữu quyết định sửa sau.

**Không BLOCKED**: không có bước nào phải dừng vì thiếu dữ liệu, thiếu quyền hay lỗi môi trường.
