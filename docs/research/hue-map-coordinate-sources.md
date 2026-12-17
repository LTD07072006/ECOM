# Huế: tọa độ, dữ liệu phân tích và nền bản đồ

Đối chiếu bản `f2bacc3df50ccc27dcda9a06ba87061d200189e1`. Đếm một lần từng tệp GeoJSON, sau đó kiểm tra điểm trong đa giác theo [wardCodesAt](../../src/features/hue/radius-focus.ts) và đo đường chim bay bằng [distanceKm](../../src/features/hue/points.ts).

- [40 phường, xã](../../public/hue/wards.geojson) có 1.432.986 người. Tính mật độ từ dân số và `areaKm2` hồ sơ, không từ diện tích hình vẽ. Có [30.444 đoạn đường](../../public/hue/roads.geojson), 3.053 đoạn có tên.
- [2.935 POI](../../public/hue/pois.geojson) gồm 1.750 điểm có tên. Dùng toàn bộ để phân tích, không biến những điểm thiếu tên thành kết quả tìm tên. Bảy nhóm trình bày cần gộp từ [13 nhóm nghiệp vụ](../../src/features/hue/points.ts), không bỏ các loại ít gặp. Hai địa bàn thực sự có 0 POI; không đồng nhất với lớp chưa tải.
- [970 dòng cơ sở](../../public/hue/companies.geojson): 968 mẫu (951 Overture, 17 OSM), 2 chỉ để rà soát. Chỉ Overture có `confidence` và `sourceDate`; để trống trường thiếu trong CSV. Mã địa bàn của cả 3.905 điểm khớp đa giác trong ảnh chụp này.
- Huong Giang Tourist JSC (`overture/2332cccb-ae4c-41c8-9333-da0057e96c20`) ở `[107.57525, 16.46419]`, Phú Xuân (19753), độ tin cậy 0,755, ngày 18/11/2026. Tới [Cầu Trường Tiền, way/1431129413](../../src/features/hue/sights-data.ts) `[107.5887855, 16.4689507]` là **1,5374 km**, không phải 1,42 km. Đây không phải chiều dài tuyến đường.

## Quy ước hiển thị và chia sẻ

- [RFC 7946 §3.1.1 và §4](https://www.rfc-editor.org/rfc/rfc7946#section-3.1.1) quy định GeoJSON theo WGS84, kinh độ trước vĩ độ. Ô tìm và bản sao Lat, Lng ghi rõ thứ tự ngược lại. Giữ 6–7 chữ số cho chi tiết điểm. Với DMS, làm tròn tổng số phần mười giây rồi chia lấy độ, phút, giây để không sinh `60.0″`.
- [RFC 4180 §2](https://www.rfc-editor.org/rfc/rfc4180#section-2) quy định CRLF, dấu phẩy, nhân đôi dấu nháy trong ô có nháy. Chống công thức bảng tính là bước riêng, xem [csvCell](../../src/features/hue/wards.ts).
- [WeMap GL JS](https://github.com/1fimo/WeMap-GL-JS) (gói `wemap-gl-js@0.0.4`, `README.md` và khai báo `Map` trong `wemap-gl.d.ts`) cung cấp `addLayer`, `addSource`, `setStyle`, `flyTo`. Phân biệt đổi style với đổi engine. [Bộ chuyển nền](../../src/features/hue/hue-basemap.ts) dùng proxy cùng nguồn; không truyền token máy chủ xuống trình duyệt. [Lớp địa phương](../../public/hue/local/SOURCES.md) cung cấp thủy hệ và công trình không cần tải thêm từ nhà cung cấp.
- [Liên kết điểm công khai](../../src/features/hue/hue-detail-panel.tsx) dùng mã điểm thay cho tọa độ. Tọa độ nhập riêng chỉ để tra cứu tại máy, không đưa vào URL, yêu cầu AI hoặc chỉ đường.
