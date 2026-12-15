# Khảo sát thị trường toàn thành phố Huế (46)

> **Mốc lịch sử, không dùng số cũ cho slide.** [Bản đối soát 16/12/2026](hue-defense.md) cập nhật 2.935 POI (1.750 có tên), 17 điểm công ty OSM + 951 cơ sở Overture trong mẫu và 2 điểm chờ duyệt ngoài mẫu.

Kiểm tra ngày 15/12/2026, trên nền ECOM `fd707c5`. Câu hỏi: trong mỗi phường, xã có bao nhiêu dân theo hồ sơ sắp xếp và bản đồ ghi nhận được những tuyến đường, dịch vụ, địa điểm công ty nào? Số điểm ít có thể do thiếu dữ liệu, không chứng minh thiếu dịch vụ.

## Địa giới và dân số

- [OCHA COD-AB Việt Nam, HDX](https://data.humdata.org/dataset/cod-ab-vnm), [GeoJSON](https://data.humdata.org/dataset/3cb544a9-9d04-4f54-94e2-93230efd8ceb/resource/cbba8fa0-277c-483e-a0eb-41f01519318d/download/vnm_admin_boundaries.geojson.zip), bản 1 hiệu lực 18/02/2026, [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/). Trích `vnm_admin2.geojson` theo `adm1_pcode=VNM.011`, không coi pcode là mã Việt Nam. Kiểm tra tất cả hình bằng Shapely: 40/40 hợp lệ, tổng diện tích trừ diện tích hợp dưới 10⁻¹² độ vuông. Hợp các xã, phường để có đường bao thành phố cùng nguồn. Đây là hình học phục vụ phân tích, không dùng phân định pháp lý.
- Theo [danh mục](../../data/sprint1/administration.json) từ [Cục Thống kê](https://danhmuchanhchinh.nso.gov.vn/Doi_Chieu_Moi.aspx), ghép tên chuẩn hóa trong mã cha `46` được 40/40; lấy mã chuỗi để tra [hồ sơ](../../data/communes/profiles.json) từ [bản đồ sắp xếp 2025](https://sapnhap.bando.com.vn/), [quy tắc đọc và sai khác](../../data/communes/README.md). Dân số ở đây là quy mô dùng khi sắp xếp, đơn vị người, **không phải điều tra hiện tại**. Tổng hồ sơ 1.432.986 khác [dãy dân số cấp tỉnh](../../data/sprint1/population-2025.json); không thay thế lẫn nhau. Tổng diện tích hồ sơ 4.947,1 km² khác bảng HDX khoảng 125 km², riêng A Lưới 4 chênh khoảng 94 km². Không suy ra mật độ từ hai nguồn.

## Đường, kiệt và địa điểm

[HOT Raw Data API – đường](https://production-raw-data-api.s3.amazonaws.com/ISO3/VNM/_layers/osm/roads.parquet) và [POI](https://production-raw-data-api.s3.amazonaws.com/ISO3/VNM/_layers/osm/points_of_interest.parquet), ảnh chụp tệp 03/12/2026, tọa độ CRS84 (kinh độ, vĩ độ). Lọc DuckDB theo `adm1_pcode='VN411'` (Thua Thien Hue, nhãn cũ) được 31.046 đoạn và 3.033 POI **trước** kiểm tra không gian. Chỉ 3.092 đoạn có `name`; 1.230 POI thiếu cả `name` và `name_vi`. Cắt theo hình học mới, không lấy huyện cũ làm xã. Đếm đoạn, không phải phố duy nhất. Nhận diện kiệt/ngõ/ngách/hẻm theo tên không bao quát các lối không tên; đường dân cư hoặc dịch vụ không mặc nhiên là kiệt.

Sau khi giao với hợp 40 đa giác, tệp công bố còn **30.444 đoạn** (3.053 đoạn có tên, 259 đoạn kiệt/ngõ/ngách/hẻm có tên) và **2.936 POI** ở 38/40 địa bàn; tệp công ty tách riêng có 17 điểm mẫu và 2 điểm chờ duyệt. Dùng đúng các số sau cắt này trong slide và biên bản; [quy tắc xử lý](../../public/hue/OSM.md) ghi lại từng bước loại. Số trước cắt chỉ để đối chiếu quy trình.

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), qua HOT. Phần trích và biến đổi dữ liệu OSM được cung cấp theo [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), giữ thông báo nguồn, liên kết giấy phép và tệp dữ liệu máy đọc được. Dữ liệu hành chính ghi nguồn riêng như trên.

## Công ty: phân biệt địa điểm và hồ sơ đăng ký

[GIS Huế, lớp 191 – Trụ sở doanh nghiệp](https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191) từng trả về 3.182 OBJECTID khi truy vấn `returnIdsOnly` trong [khảo sát trước](hue-roadmap-sources.md). [Lần kiểm tra lại](hue-site-scoring.md) không tái lập được số này: cả năm truy vấn đếm đều hết thời gian chờ. Truy vấn thuộc tính và hình học hết thời gian trong lần kiểm tra; chưa xác nhận trùng mã, độ chính xác hay quyền phát hành lại. Không sao chép, không quy đổi số ID thành số doanh nghiệp.

Phương án mở kiểm tra trực tiếp trên POI HOT ở trên: 34 node có `name` bắt đầu bằng “Công ty” không phân biệt hoa thường, 17 tên và 19 vị trí khác nhau, toàn bộ nằm trong hợp 40 đa giác. Nhiều tên trùng tọa độ hoặc rất gần nhau. Đây là mẫu địa điểm thiên về ngành tôn thép, **không phải danh bạ đầy đủ**, không xác nhận trụ sở, tình trạng pháp lý hay hoạt động. Không gán tâm xã cho công ty. Có thể kiểm tra từng node qua liên kết OSM.

## Dựng bản đồ

[WeMap Web SDK](https://docs.wemap.asia/web-sdk), [GeoJSON](https://docs.wemap.asia/web-sdk/api-reference/sources), [lớp hiển thị](https://docs.wemap.asia/web-sdk/guides/add-your-data/style-layers), [gói 0.0.4](https://www.npmjs.com/package/wemap-gl-js/v/0.0.4). Thử bằng Chromium: URL `wemap://` thiếu token gây lỗi ngay khi khởi tạo; đối tượng style nội tuyến cho phép khởi tạo SDK, thêm nguồn và lớp không dùng token. Dùng gói đã khóa trong dự án, không sao chép bản phân phối SDK. Không suy diễn quyền dùng dịch vụ nền trả phí; cần xác nhận điều khoản SDK với nhà cung cấp trước khi phát hành vì gói chỉ tham chiếu `LICENSE.txt` nhưng thiếu tệp đó.
