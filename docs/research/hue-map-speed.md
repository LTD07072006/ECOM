# Huế · Tốc độ tải dữ liệu và dựng bản đồ

Mốc đối chiếu: `b341b5895f681561cd64cf5b4444bbfc7b9b4472` (PR #32). Đo tại máy cục bộ, không dùng khóa WeMap. Các số dung lượng đĩa không phải lượng truyền qua mạng.

## Đường tải ban đầu

[Trang bản đồ](../../src/app/hue/page.tsx) lấy [phiên bản chung của năm tệp](../../src/features/hue/dataset-version.ts). [Bộ nạp](../../src/features/hue/dataset-loading.ts) dùng URL có phiên bản, gộp lượt tải trùng và chỉ chạy lớp đường khi cả thành phố và phường đã tải xong hoặc báo lỗi. Dân số dùng chung hình học của phường. [Các trang chuyên đề](../../src/features/hue/studies/StudyWorkspace.tsx) có nhu cầu khác: không tự tải đường nếu chưa cần. Không dùng cách đó để trì hoãn dữ liệu chính trên /hue.

Bản production tại mốc trên: Resource Timing của Chromium (1366×768, /hue?sel=wards:19815, năm phiên mới, mạng loopback) cho thấy yêu cầu phường bắt đầu sau 416–540 ms, đường sau 996–1246 ms. Một lượt tải mới truyền khoảng 4,99 MB gồm cả JS/CSS. Lượt tải lại chỉ truyền khoảng 17 kB nhưng vẫn phải phân tích và dựng bản đồ. [Next.js compress](https://nextjs.org/docs/app/api-reference/config/next-config-js/compress) mô tả nén mặc định; không suy ra cấu hình CDN từ phép đo cục bộ.

## Dữ liệu gốc

Đếm hình học và kích thước tệp trong [public/hue](../../public/hue); cột gzip là nén ngoại tuyến mức 9, không phải transferSize.

| Tệp | Byte | gzip -9 | Feature | Đỉnh hình học | Số thập phân lớn nhất |
|---|---:|---:|---:|---:|---:|
| `roads.geojson` | 14.001.474 | 2.738.978 | 30.444 | 341.912 | 7 |
| `wards.geojson` | 2.924.282 | 767.015 | 40 | 122.787 | 15 |
| `pois.geojson` | 950.871 | 96.856 | 2.935 | 2.935 | 7 |
| `companies.geojson` | 456.541 | 64.116 | 970 | 970 | 7 |
| `city.geojson` | 236.128 | 69.406 | 1 | 9.366 | 15 |
| **Tổng** | **18.569.296** | **3.736.371** | 34.390 | 477.970 | |

## Chi phí xử lý và lựa chọn

- [WeMap GL JS 0.0.4](https://www.npmjs.com/package/wemap-gl-js/v/0.0.4) trong [bun.lock](../../bun.lock): sau khi cài, xem dist/wemap-gl-dev.js:70907–70939. Với đối tượng GeoJSON, _updateWorkerData gọi JSON.stringify trên luồng chính. Worker gọi JSON.parse (56332) và dựng chỉ mục geojsonvt (56282) hoặc cụm. Hồ sơ CPU Chromium ghi nhận _updateWorkerData và thu gom rác khi tải. Không thể coi thời điểm canvas xuất hiện là lúc dữ liệu đã vẽ.
- [Renderer](../../src/features/hue/wemap-map.ts) trước đây khởi tạo bằng dữ liệu trước khi chờ SDK, rồi gửi lại phần thay đổi. Đọc dữ liệu mới nhất ngay sau khi SDK sẵn sàng. Chỉ dựng chỉ mục thứ hai cho khối phường khi dùng 3D, lấy chiều cao theo [mật độ](../../src/features/hue/hue-map-modes.ts). Không đổi dữ liệu phân tích hay số chữ số tọa độ để giảm dung lượng.
- [Quan hệ giáp ranh](../../src/features/hue/wards.ts) so hai đỉnh chung sau làm tròn năm chữ số. Mã số thay khóa chuỗi: kinh độ nhân 20 triệu ô, lớn hơn toàn dải vĩ độ 18 triệu ô và vẫn dưới giới hạn số nguyên chính xác. Đối chiếu danh sách đã sắp thứ tự cho 40 phường cho kết quả giống hệt. [Thuộc tính đường](../../src/features/hue/roads.ts) và [số điểm theo phường](../../src/features/hue/workspace-data.ts) dùng lại theo tham chiếu của dữ liệu bất biến, không theo tên hay mã có thể trùng giữa các bản phát hành.
- [Hướng dẫn xử lý GeoJSON](https://docs.mapbox.com/help/troubleshooting/working-with-large-geojson-data/) và [chi phí cập nhật nguồn](https://docs.mapbox.com/help/troubleshooting/mapbox-gl-js-performance/) giải thích chi phí theo số đỉnh và lớp. Đây là tham khảo kỹ thuật, không thay cho kiểm tra mã SDK WeMap. Giữ riêng nguồn đánh dấu lựa chọn và vị trí so sánh; không giảm độ chính xác đường hoặc thay bộ điểm [chấm vị trí](../../src/features/hue/site-score.ts).
