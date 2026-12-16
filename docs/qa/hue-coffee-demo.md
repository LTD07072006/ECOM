# Tám phút chọn nơi khảo sát quán cà phê ở Huế

**Quyết định cần đưa ra:** đi khảo sát điểm nào trước, chưa quyết định thuê mặt bằng. Chuẩn bị hai thẻ trên cùng bản dựng cục bộ: `/hue` và [liên kết hai tâm](http://127.0.0.1:3417/hue?survey=107.5756567,16.4691946;107.5954703,16.4695871&radius=1&industry=cafe). Đặt tiếng Việt, không cô lập phường, không lọc nhóm điểm. Dùng nền tối giản để không phụ thuộc dịch vụ bên ngoài.

## Kịch bản nói và thao tác

| Phút | Thao tác | Điều cần chỉ ra |
|---|---|---|
| 0–1 | Mở Huế, đợi hàng thống kê hiện 30.444 đoạn đường. Chỉ nguồn ở cuối trang. | SDK WeMap vẽ dữ liệu địa phương. 40 phường, xã; 1.432.986 người theo hồ sơ 2025. Ranh giới OCHA 18/02/2026. 2.935 POI từ OSM/HOT 03/12/2026 sau khi loại một điểm chỉ dẫn ở nguồn, và 968 điểm kinh doanh mẫu: 951 Overture 18/11/2026 cộng 17 node OSM 03/12/2026. |
| 1–2 | Mở **Phường, xã**. Đổi **Dân số hồ sơ** sang **Mật độ dân số**. Thêm Phú Xuân và Thuận Hóa vào bảng so sánh. | Phú Xuân đông dân hơn (130.247 so với 98.923), nhưng mật độ thấp hơn (12.548 so với 13.068 người/km²). So sánh không phải cô lập địa bàn. |
| 2–3 | Tìm `cau phu xuan`, chọn tuyến cầu rồi đóng. Tìm `kiet 2 le thanh ton`, chọn kiệt. | Tuyến cầu gồm ba đoạn. Kiệt hiện từ zoom 14. Bộ lọc chỉ giữ kiệt có tên sẽ ẩn đường chính; bỏ lọc trước khi phân tích tiếp cận. Khoảng cách đến tim đường không phải lộ trình đi bộ. |
| 3–4 | Trong **Lớp dữ liệu**, chọn **Bản đồ nhiệt**. Lần lượt chọn Trường học, Khách sạn, Quán cà phê. Chuyển sang **Gom cụm** và phóng vào trung tâm. | Bản đồ hiện 83 trường, 127 khách sạn và 235 quán cà phê có tên. Phân tích tính cả 83 quán chưa có tên, tổng cộng 318 quán. Màu đậm cho biết nhiều điểm được ghi nhận, không chứng minh đông khách. |
| 4–5 | Tìm `cong ty tnhh my hoang`. Chỉ địa chỉ, mức xác minh, tọa độ và nguồn. Đóng bảng. | Công Ty TNHH Mỹ Hoàng, 87 Nguyễn Sinh Cung, Vỹ Dạ, [node/14305328588](https://www.openstreetmap.org/node/14305328588). Chưa xác minh. Đây là điểm OSM, không phải hồ sơ pháp nhân. |
| 5–6 | Mở **Đo và vẽ → Bán kính**. Nhập hai cặp dưới đây, theo thứ tự **kinh độ rồi vĩ độ**, bấm **Thêm điểm** sau mỗi cặp. Chọn **1 km**. Nếu chậm, chuyển sang thẻ hai tâm đã chuẩn bị. | Hai tâm là điểm quán đã có trong nguồn, dùng làm mốc chứ không phải mặt bằng trống. Cách nhau 2,113 km, hai vòng không giao nhau và đều nằm trong Huế. |
| 6–7 | Đọc **Phân tích thị trường** với ngành Quán cà phê. Sau đó chọn **Tất cả POI** để xem bảng **So sánh vùng**, rồi trở về Quán cà phê. | 56 và 96 điểm gồm chính tâm; còn 55 và 95 quán khác. B có nhiều điểm lưu trú, A có nhiều điểm du lịch hơn. So sánh thêm chiều dài đường đã cắt, không cộng dân số các phường giao vòng. |
| 7–8 | Xem bảng điểm mặc định và bấm **Chia sẻ trạng thái bản đồ**. Mở liên kết trong cửa sổ mới. | Đi A trước để xác minh quán không tên và điểm kế bên cách 17 m. Sau đó kiểm tra quanh B xem khách lưu trú có ghé quán không. Đếm khách cùng khung giờ, hỏi giá thuê và kiểm tra chỗ đỗ xe. Chưa dự báo doanh thu. |

## Phiếu đối chiếu tại chỗ

| Trong 1 km | A · Phú Xuân | B · Thuận Hóa |
|---|---|---|
| Nguồn | [Quán không tên](https://www.openstreetmap.org/node/10612962605) | [đa:mê](https://www.openstreetmap.org/node/10650977389), 34 Chu Văn An |
| Kinh độ, vĩ độ | `107.5756567, 16.4691946` | `107.5954703, 16.4695871` |
| Quán ghi nhận / km² | 17,83 | 30,56 |
| Khác tọa độ tâm, gần nhất | node/2660458350 · 16,9 m | TA Café & Bakery · node/6200116217 · 109,1 m |
| Đường chính gần nhất | Nguyễn Trãi · 363 m | Lê Lợi · 158 m |
| Giáo dục / lưu trú / du lịch | 12 / 7 / 59 | 13 / 146 / 22 |
| Đường trong vòng | 81,61 km | 73,14 km |
| Tất cả POI / điểm kinh doanh mẫu | 310 / 63 | 728 / 138 |
| Khoảng cách đến biên Huế | 11,90 km | 11,15 km |

Điểm mặc định xếp **Thuận Hóa 78,32** và **Phú Xuân 75,23** trên toàn bộ diện tích phường, không phải hai vòng trên. Chỉ 25/40 địa bàn đủ điều kiện; 15 nơi chưa ghi nhận quán không được coi là nơi ít cạnh tranh. Đối thủ theo bộ lọc điểm; dịch vụ bổ trợ tính trên mọi nhóm trong địa bàn. Cô lập Thuận Hóa làm vòng B chỉ còn 80 quán. Trở lại toàn thành phố để so hai tâm.

### Đổi bán kính để thử độ nhạy

GD/LT/DL là số điểm giáo dục, lưu trú và du lịch. Đọc từng dòng từ A đến B, cùng bán kính. Tổng mỗi vòng tính cả tâm. Không cộng hai vòng chồng nhau.

| Bán kính | A: quán | A: POI | A: đường (km) | A: GD/LT/DL | B: quán | B: POI | B: đường (km) | B: GD/LT/DL |
|---:|---:|---:|---:|---|---:|---:|---:|---|
| 250 m | 6 | 39 | 6,32 | 0/0/16 | 21 | 266 | 4,76 | 2/73/9 |
| 500 m | 24 | 132 | 23,70 | 2/1/47 | 43 | 410 | 15,41 | 3/103/15 |
| **1 km** | **56** | **310** | **81,61** | **12/7/59** | **96** | **728** | **73,14** | **13/146/22** |
| 2 km | 149 | 919 | 270,17 | 29/64/75 | 172 | 1.293 | 276,35 | 34/174/80 |
| 3 km | 239 | 1.606 | 540,01 | 53/188/98 | 244 | 1.657 | 572,86 | 53/186/103 |
| 5 km | 271 | 1.933 | 1.144,07 | 66/204/125 | 265 | 1.862 | 1.177,91 | 71/201/115 |

Tính bằng `surveyAnalysis` và `analyzeSurveyCenter` trên năm tệp trong `public/hue/`; chọn hai ID trên, thứ tự A rồi B. Khoảng cách đường chim bay theo mặt cầu, tính cả biên. [Đối chiếu PostGIS](hue-postgis.md) cho cùng số quán. Với tất cả POI, cách tính ellipsoid cho B là 729 thay vì 728. Không đổi phương pháp giữa hai tâm. Cột điểm kinh doanh mẫu là 63 (0 công ty OSM + 63 cơ sở Overture) và 138 (1 + 137) trên vòng 1 km, tính cả 951 điểm Overture 18/11/2026 và 17 node OSM 03/12/2026, không tính 2 điểm chờ duyệt.

## Dự phòng

Chuẩn bị khi còn mạng: cài phụ thuộc và dựng trước bằng `bun install --frozen-lockfile` và `bun run build` trong môi trường thử nghiệm đã cấu hình. Chạy `bun run start --hostname 127.0.0.1 --port 3417`. Kiểm tra cả hai thẻ trước buổi nói. Không cần khóa WeMap cho nền tối giản. Nếu WebGL không dùng được, dùng tìm kiếm và bảng số liệu; nếu tệp lỗi, mở **Tệp dữ liệu → Thử lại**, không đọc số thiếu thành 0. Nếu không thể khôi phục, dùng phiếu này và nói rõ đó là ảnh chụp dữ liệu.

Kiểm thử Chromium trong `tests/e2e/hue.spec.ts` bao phủ các thao tác chính, gồm nhập hai tâm và mở liên kết trong ngữ cảnh 390×844 mới. Đây là kịch bản chia thời lượng, không phải biên bản bấm giờ người thuyết trình; chưa xác nhận dịch vụ nền trực tuyến hay thiết bị vật lý thứ hai.

### Slide offline và phương án không cần cơ sở dữ liệu

Bộ slide `docs/qa/hue-demo.html` không có script, ảnh, biểu định kiểu ngoài hay phông tải từ mạng: mở bằng `file://` là đủ. Gói lại bằng một lệnh; lệnh sẽ từ chối đóng gói nếu ai đó thêm script hoặc tài nguyên ngoài:

```bash
bun run scripts/hue-demo-package.ts        # -> dist/hue-demo/index.html (dist/ bị gitignore)
xdg-open dist/hue-demo/index.html          # trình duyệt đọc trực tiếp, không cần mạng
```

Fallback trên localhost khi máy đã có Node/Python nhưng không có Next, không có cơ sở dữ liệu, không có mạng:

```bash
cd dist/hue-demo && python3 -m http.server 8791 --bind 127.0.0.1
# mở http://127.0.0.1:8791/ ; chọn cổng khác nếu 8791 đang bận
```

Đã đo trong Chromium 1248 với `offline: true` và chặn mọi yêu cầu ngoài `file://`: 9 slide, 2 bảng, 0 yêu cầu ngoài, 0 script, 0 ảnh; phông và màu nền vẫn áp dụng. Lệnh từ chối đóng gói cũng đã thử bằng một bản sao có thẻ `<script>`.

### Chụp lại bản demo sau khi triển khai

`scripts/hue-demo-capture.ts` chỉ đọc: đặt cookie ngôn ngữ `vi`, không đăng nhập, không gửi bí mật, không ghi gì lên máy chủ. Màn hình lưu vào `dist/hue-demo-capture/` (bị gitignore). Mặc định trỏ vào bản dựng cục bộ; sau khi triển khai, thêm `--base`:

```bash
bun run scripts/hue-demo-capture.ts --base https://ecommerce-int3506e.tretrauit.me
```

Lệnh mở `/hue?industry=cafe&poimode=heat&survey=107.5756567,16.4691946;107.5954703,16.4695871&radius=1`, đợi hàng thống kê hiện `30.444`, `2.935`, `968`, kiểm tra chế độ nhiệt báo `235` điểm có tên và hai tâm báo `56`/`96` quán, rồi mở slide bằng `file://` để chụp. Trình duyệt lấy từ `E2E_CHROMIUM_PATH` hoặc mặc định `~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`; đổi bằng `--chromium`. Bất kỳ chỉ tiêu nào lệch thì lệnh thoát mã 1, nên ảnh chụp chỉ được coi là bằng chứng khi lệnh PASS.

### Quay lại sau khi xác nhận bản triển khai

Quay ở 1366×768, hồ sơ sạch, không dùng phiên có khảo sát riêng. Mở `/hue` và xác nhận tiếng Việt, sáu lớp cùng nền WeMap hoặc ghi rõ nền tối giản. Tắt rồi bật **Quán cà phê** để thấy số ghim đổi. Trong **Kinh doanh**, lần lượt chọn `nguyen danh` và `Mitsubishi Huế`, chỉ rõ nguồn và hình minh họa. Đóng thẻ, chọn **Chấm vị trí → So sánh 3 quán mẫu**, đọc ba điểm ở 1 km (64,21 / 64,61 / 63,95), chuyển 500 m rồi về 1 km. Bấm **Trở lại bản đồ** và chờ thấy A/B/C. Trong **Khám phá Huế**, chọn Ngọ Môn rồi Kỳ Đài, cho thấy tác giả ảnh và liên kết chỉ đường. Không dùng lại video của mốc `cee80b7`.

Con số ba quán trong [bộ slide](hue-demo.html) không lấy từ ảnh chụp mà tính lại từ `public/hue/`: `bun run scripts/check-hue-demo.ts` so từng ô của bảng với `scoreSites` và so các chỉ tiêu lớp dữ liệu, gồm `951` điểm Overture, `17` node OSM, `35/40` địa bàn có điểm kinh doanh và `27` nhóm ngành.
