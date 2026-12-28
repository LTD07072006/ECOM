# Nguồn nghiên cứu và giới hạn phòng vệ cho case Huế

## Phạm vi và cách đọc

Tài liệu này đọc mã nguồn tại HEAD `b2526afd71c089a7a1b3ec9f24ef9a299ed57904`. Dẫn chiếu có dạng `file:dòng`. Các con số dưới đây là số tái lập được từ fixture, test hoặc snapshot trong repository. Chúng phục vụ sàng lọc nghiên cứu, không phải kết luận pháp lý, doanh thu, sức mua hay khả năng sinh lời chắc chắn.

## 1. Luồng nghiên cứu sáu lớp

- **City / ranh giới nghiên cứu** lấy OCHA COD-AB, hợp 40 đơn vị, ngày 18/02/2026. **Wards / phường-xã** cũng từ OCHA COD-AB/HDX cùng ngày. **Roads / đoạn đường** và **POIs / điểm dịch vụ** lấy OpenStreetMap qua HOT, snapshot 03/12/2026. **Population / dân số hồ sơ** lấy hồ sơ hành chính 2026. **Companies / cơ sở mẫu** là lớp Overture và OSM đã sàng lọc. Metadata sáu lớp, đơn vị, nguồn và kỳ được khai báo tại `src/features/hue/layer-overview.ts:91-130`.
- Hàm tổng hợp lớp đếm động theo GeoJSON đã nạp, giữ các trạng thái loading, failed, missing, hidden và zoom-gated, không biến dữ liệu thiếu thành 0 (`src/features/hue/layer-overview.ts:1-8`, `src/features/hue/layer-overview.ts:255-285`). Đếm POI, café có tên và café không tên nằm ở `src/features/hue/layer-overview.ts:166-196`.
- Snapshot chất lượng tại `docs/qa/hue-quality.json:362-378` ghi **40 wards, 30.444 road segments, 3.053 đoạn có tên, 259 đoạn kiệt/ngõ/ngách/hẻm có tên, 2.935 POI, 1.754 POI có tên, 456 điểm establishment, 951 companies, 772 companies mẫu, 179 companies review, dân số hồ sơ 1.432.986, 38/40 wards có POI và 35/40 wards có companies**.
- Nguồn, kỳ và giới hạn của OSM/HOT, Overture, OCHA được ghi lại trong `docs/qa/hue-quality.json:53-62` và quy tắc làm sạch OSM tại `public/hue/OSM.md:9-15`, `public/hue/OSM.md:62-63`. POI và companies là hai cách nhìn khác nhau, không cộng để suy ra số pháp nhân (`public/hue/OSM.md:115`).

## 2. GIS 40/35/25 và diễn giải điểm

- Café và nhóm ngành F&B dùng trọng số **nhu cầu 40, cạnh tranh 35, tiếp cận 25** tại `src/features/hue/site-score.ts:152-163`.
- Nhu cầu là proxy dân cư và cơ sở mẫu. Ở chế độ đa phường, công thức là tổng mật độ dân cư theo tỷ trọng phường nhân diện tích vòng tròn cộng companies mẫu OSM + Overture, loại bản ghi review. Ở chế độ tâm phường, dùng mật độ phường tâm cộng companies mẫu (`src/features/hue/site-score.ts:2449-2465`). Do đó điểm không phải doanh thu hay khảo sát nhu cầu.
- Mỗi trục được chuẩn hóa bằng midrank percentile, điểm hòa được chia giữa các bản ghi bằng nhau (`src/features/hue/site-score.ts:2155-2168`, `src/features/hue/site-score.ts:2920-2928`). Điểm tổng dùng percentile thô chưa làm tròn rồi mới làm tròn hiển thị (`src/features/hue/site-score.ts:2972-2984`).
- Test case chính tái lập tại bán kính 500 m thứ tự **C Lam Cafè 61,84 > A Mọt 59,87 > B Highlands 53,29** (`tests/features/hue-master-demo-case.test.ts:100-119`, `tests/features/hue-compare-demo-cases.test.ts:80-85`). Ở bán kính 1 km, điểm gần nhau hơn là **A 63,16, B 62,70, C 62,50**, chênh lệch dưới 1 điểm (`tests/features/hue-compare-demo-cases.test.ts:88-106`). Vì vậy thứ hạng phụ thuộc bán kính và phạm vi.

## 3. Top 5 và cách chọn

- Giới hạn Top 5 là hằng số `TOP_SITE_LIMIT = 5` tại `src/features/hue/site-ranking.ts:68-72`.
- Hệ thống xếp theo smoothed score giảm dần, sau đó dùng ID ổn định để phá hòa (`src/features/hue/site-ranking.ts:261-269`). Chỉ site có score hữu hạn mới vào eligible (`src/features/hue/site-ranking.ts:415-426`).
- Selection ưu tiên confidence tier **high**, dùng **medium** để bù đến năm vị trí nếu thiếu, rồi áp dụng khoảng cách tối thiểu khi bật diversity. Low-evidence được chọn thành danh sách riêng (`src/features/hue/site-ranking.ts:457-477`). Với bán kính 500 m, khoảng cách đa dạng tối đa bị chặn ở 250 m (`src/features/hue/site-ranking.ts:188-191`).
- Top 5 vì vậy là shortlist có điều kiện, không phải năm cơ sở tốt nhất tuyệt đối. Cần báo kèm confidence, missing axes và sensitivity matrix, vì score có thể bị loại do thiếu dữ liệu hoặc thay đổi theo bán kính.

## 4. Dữ liệu doanh nghiệp, sơ cấp và kiểm chứng

- Lớp companies có **951 bản ghi, 772 mẫu và 179 cần duyệt**. Trong 772 mẫu có **38 pháp nhân đã xác minh** theo snapshot rà soát, còn các bản ghi không có `verifiedBusiness` và evidence không được gọi là đã xác minh (`public/hue/OSM.md:9`, `public/hue/OSM.md:115`; quy tắc tier tại `src/features/hue/points.ts:24-46`).
- POI có 2.935 bản ghi, 1.754 có tên và 318 café theo snapshot (`docs/qa/hue-quality.json:362-375`). Một điểm POI không đồng nghĩa một pháp nhân hoặc một cửa hàng đang hoạt động.
- Khảo sát sơ cấp lưu các quan sát customer, price, traffic và competitor. Kế hoạch mẫu mặc định tạo mục tiêu cho từng site, hai loại ngày weekday/weekend và ba khung morning/midday/evening (`src/features/hue/survey.ts:328-338`, `src/features/hue/research-flow/surveys.ts:930-950`). Tổng hợp customer chỉ nhận record cá nhân hợp lệ, không cộng group_summary và chặn thống kê tổng hợp khi chưa đạt minSample (`src/features/hue/research-flow/surveys.ts:1091-1108`).
- Phân loại cỡ mẫu là empty, insufficient, exploratory hoặc field_target. Mặc định cần ít nhất 5 cho hiển thị và 30 cho field target (`src/features/hue/research-flow/customer-analytics.ts:22-24`, `src/features/hue/research-flow/customer-analytics.ts:209-220`). Vì vậy mẫu mỏng chỉ tạo tín hiệu thăm dò, không nên diễn đạt như đại diện dân số.

## 5. TAM / SAM / SOM

- Hàm TAM/SAM/SOM yêu cầu đủ trường và mọi đầu vào hữu hạn, không âm. SAM không được vượt TAM, share không quá 1, công suất/ngày và ngày mở phải hợp lệ (`src/features/hue/research-flow/analysis-extension.ts:303-358`).
- Công thức nguồn là **TAM = totalTargetCustomers × monthlyFrequency × avgTicketVnd**; **SAM = serviceableTargetCustomers × monthlyFrequency × avgTicketVnd**; doanh thu theo share = SAM × expectedShareRatio; công suất = maxOrdersPerDay × openDaysPerMonth × avgTicketVnd; **SOM = min(share-limited, capacity)** (`src/features/hue/research-flow/analysis-extension.ts:360-387`). Đơn vị là VND/tháng.
- Hệ thống trả trạng thái incomplete hoặc invalid_assumptions thay vì bịa số khi thiếu dữ liệu. Liên kết thị trường với hòa vốn cũng không đánh dấu khả thi nếu nhu cầu thấp hơn hòa vốn (`src/features/hue/research-flow/analysis-extension.ts:518-520`, `src/features/hue/research-flow/analysis-extension.ts:524-538`).

## 6. Đa kênh, lũ và case tổng thể

- Dòng tiền đa kênh tính online share, phí nền tảng, bao bì, doanh thu và lợi nhuận theo số đơn/ngày × ngày mở. Với hybrid, `onlineShare` được chuẩn hóa, phí nền tảng và bao bì chỉ áp vào phần đơn online (`src/features/hue/compare-finance.ts:1605-1637`).
- Fixture case đặt giá 35.000 đồng, biến phí 12.000 đồng, chi phí cố định của C gồm thuê 18 triệu, payroll 25 triệu, utilities 3 triệu, operations 2 triệu, 100 đơn/ngày và mở 30 ngày (`src/features/hue/demo-cases/master-hue-cafe-market-research.json:180-218`). Test xác nhận tại chỗ lợi nhuận **21,0 triệu/tháng**, hòa vốn **70 đơn/ngày** và với **30% online, phí 25%, bao bì 3.000 đồng**, lợi nhuận **10.425.000 đồng/tháng** (`tests/features/hue-master-demo-case.test.ts:121-144`).
- Gián đoạn lũ trừ số ngày mở, tối thiểu còn một ngày, và có thể nhân số đơn/ngày theo orderDeltaPct (`src/features/hue/compare-finance.ts:1736-1763`). Kịch bản 7 ngày giảm lịch 30 xuống **23 ngày** (`tests/features/hue-master-demo-case.test.ts:145-150`). Đây là kịch bản đóng cửa, không phải quan trắc thủy văn hay xác suất lũ.
- Case tổng thể nối sáu lớp 3D, shortlist 40 phường xuống Thuận Hóa, Phú Xuân, An Cựu, so sánh A/B/C, đa kênh và khảo sát thực địa. Các claim fixture gồm A 41 café/152 POI, C đứng đầu 61,84 và thực địa Lam Cafè 67 đối thủ trong vòng đi bộ 15 phút, 4 trường, 115 companies, đều được test tại `tests/features/hue-master-demo-case.test.ts:88-165`. Fixture mô tả Thuận Hóa là #1 mật độ 13.068 người/km², Phú Xuân #1 dân số 130.247 và An Cựu #3 dân số 55.305 tại `src/features/hue/demo-cases/master-hue-cafe-market-research.json:121-137`.

## Giới hạn, lệch và điểm cần nói rõ

1. Snapshot OSM/HOT ngày 03/12/2026, hồ sơ OCHA ngày 18/02/2026 và rà soát companies ngày 25/12/2026 khác kỳ. Không coi chúng là một cuộc điều tra đồng thời (`src/features/hue/layer-overview.ts:91-130`, `docs/qa/hue-quality.json:53-62`).
2. Population là hồ sơ dùng để xếp hạng, không phải điều tra hiện tại. POI, companies, mật độ và percentile là proxy. Không suy ra số khách, sức mua, doanh thu, pháp nhân hay tình trạng mở cửa từ các proxy này (`docs/research/hue-market-research.md:7-10`, `src/features/hue/site-score.ts:2449-2465`).
3. Có lệch dữ liệu lịch sử trong tài liệu cũ. `docs/research/hue-defense.md:35-45` ghi mẫu 968/970 và một bảng điểm cũ, trong khi snapshot hiện tại là 951 companies, 772 mẫu, 179 review tại `docs/qa/hue-quality.json:372-378`. Khi trình bày nên ưu tiên HEAD và `hue-quality.json`.
4. Case finance là giả định đầu vào, gồm giá, đơn, thuê, lương, chi phí, phí nền tảng, ngày đóng cửa. Bật ramp-up, seasonality hoặc flood-year là tùy trạng thái UI (`src/features/hue/studies/Compare.tsx:7546-7554`). Kết quả dương không phải bảo đảm lợi nhuận.
5. Số mẫu sơ cấp dưới minSample bị chặn hoặc gắn nhãn exploratory. Không lấy median nhóm đã tổng hợp để thay cho response cá nhân (`src/features/hue/research-flow/surveys.ts:1091-1108`, `src/features/hue/research-flow/customer-analytics.ts:209-220`).
6. Top 5 có ưu tiên confidence và khoảng cách, nên có thể không trùng bảng xếp hạng score thô. Cần công bố bán kính, weights, candidate mode, excluded IDs và sensitivity matrix đi cùng kết quả (`src/features/hue/site-ranking.ts:457-480`).
7. Case “7 ngày lũ” chỉ trừ ngày mở. Nó không mô hình hóa giao thông, mất điện, hư hỏng, nhu cầu giảm, giao hàng hoặc chi phí khắc phục. `orderDeltaPct` mặc định 0 trong fixture (`tests/features/hue-master-demo-case.test.ts:145-149`).
8. File `docs/demo-cases/master-hue-cafe-market-research.json` và bản sao `src/features/hue/demo-cases/master-hue-cafe-market-research.json` đang tương đương nội dung tại HEAD, nhưng quy trình nên kiểm tra cả hai khi thay fixture. Dữ liệu xuất bản trong `public/hue` có thể không bao phủ mọi nguồn ngoài năm GeoJSON được audit (`docs/qa/hue-quality.json:1-35`).

## Số liệu then chốt

- 40 phường/xã; dân số hồ sơ 1.432.986.
- 30.444 đoạn đường; 3.053 có tên; 259 kiệt/ngõ/ngách/hẻm có tên.
- 2.935 POI; 1.754 POI có tên; 318 café; 456 establishment.
- 951 companies; 772 mẫu; 179 review; 38 pháp nhân xác minh trong mẫu.
- GIS café 40/35/25: C 61,84, A 59,87, B 53,29 tại 500 m.
- Tại chỗ C: +21,0 triệu đồng/tháng; hòa vốn 70 đơn/ngày.
- Hybrid 30% online: +10.425.000 đồng/tháng.
- Lũ 7 ngày: 30 xuống 23 ngày mở trong kịch bản.
- Thực địa Lam Cafè: 67 café, 4 trường, 115 companies trong vòng đi bộ 15 phút.
