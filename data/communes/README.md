# Dữ liệu cấp xã

Ảnh chụp hồ sơ sắp xếp năm 2025 theo địa giới VN_ADMIN_2025_07. Dùng riêng cho cấp xã, kể cả khi đổi năm của lớp tỉnh. Đây là số liệu phục vụ sắp xếp, không phải ước tính dân số thường trú năm 2026.

## Ghép dữ liệu

- [Danh mục Cục Thống kê](https://danhmuchanhchinh.nso.gov.vn/Doi_Chieu_Moi.aspx) và [danh mục ứng dụng](../sprint1/administration.json) xác định 34 mã tỉnh và 3.321 mã cấp xã. Giữ số 0 đầu. Khóa ngoài của profiles.json là mã tỉnh, khóa trong là mã xã. Tại Quảng Ninh, mã tra cứu 00071 và 06978 lần lượt ứng với 07147 và 06970. Giữ mã tra cứu trong sourceCode.
- [Bản đồ sáp nhập](https://sapnhap.bando.com.vn/) cung cấp danh sách qua p.co_dvhc, hồ sơ qua p.co_dvhc_id theo malk và hình học qua pread_json theo id bằng malk. So magoc với mã tỉnh và a02_xa với malk. Đọc dansonguoi và dientichkm2 theo định dạng Việt Nam, dùng người và km². Mật độ bằng dân số chia diện tích, làm tròn tới người/km².
- Có 617 trường hợp thuộc tính dân số hoặc diện tích của hình học khác bảng. Dùng bảng và đánh dấu differs. [Danh sách chênh lệch](../../output/playwright/ecom-retest/commune-profiles/source-differences.json). Kết quả ghép đủ mã không chứng minh từng số đã được kiểm toán độc lập.
- Hai ngoại lệ lấy theo tài liệu địa phương. [Khuôn Lùng, mục 63 trang 38](https://khodulieu.sohoa.tuyenquang.gov.vn/congthongtin/media/dbdda9d629e4a26b3f10f897847c2dd5.pdf#page=38) dùng 8.016 người và 120,28 km². [Bình Sơn, dòng 16 trang 146](https://hondat.kiengiangportal.gov.vn/sites/default/files/OldFiles/812-SNV%20ve%20tai%20lieu%20lay%20y%20kien%20cu%20tri.pdf#page=146) dùng 18.541 người và 183,56 km² vì bảng ghi trùng với Hòn Đất. Hoàng Sa có giá trị 0 theo bảng, không suy luận tình trạng cư trú.
- [UBND phường Cầu Giấy](https://caugiay.hanoi.gov.vn/gioi-thieu-chung/gioi-thieu-chung-2805250626170626104.htm) xác nhận dân số, diện tích, hoạt động kinh tế và trục đường. Chưa có nguồn có thể so sánh trên cả nước cho sức mua, giá thuê, tỷ lệ đô thị hóa và vai trò kinh tế. Giá trị thiếu giữ null.

## Vị trí và giao thông

Dùng trọng tâm đa giác lớn nhất, nếu nằm ngoài thì dùng điểm nội bộ của đa giác. Các cặp điểm trong points theo thứ tự kinh độ, vĩ độ, sáu chữ số thập phân. Chỉ ghép điểm thật cùng tỉnh nằm trong đúng một địa giới, loại điểm GEN-. Đã ghép 99 trong 105 điểm của lần trích xuất. Sáu điểm ngoài ranh giới cần kiểm tra lại tọa độ gồm VSIP Bắc Ninh, Chân Mây, cảng Dung Quất, Chu Lai, Cam Ranh và Long Thành. Số liệu là của địa bàn chứa điểm, không phải số riêng của dự án.

[Danh bạ AIP Việt Nam ngày 22/01/2026](https://aim.vatm.vn/images/stories/vnaic.vn/SanPhamDichVu/AIPVietNam/AIP/2026-01-22-AIRAC/html/eAIP/VV-AD-1.3-en-GB.html) và mục AD 2.2 từng sân bay cung cấp 22 điểm quy chiếu. airports.json lưu kinh độ, vĩ độ, tên và mã IATA theo khóa ICAO. Khoảng cách ngắn nhất tính bằng Haversine với bán kính 6.371 km, làm tròn 0,1 km. 21 điểm nằm trong địa giới tra cứu. Đây là thông tin hạ tầng, không đánh giá chất lượng kết nối hay trạng thái khai thác.

## Kiểm tra

Chạy `bun test tests/features/commune-reference.test.ts tests/features/ward-choropleth.test.ts`. Với E2E_BASE_URL trỏ tới máy cục bộ, chạy `bunx playwright test tests/e2e/administrative-units.spec.ts --workers=1`. API bổ sung thông tin lúc đọc, không thay đổi PostGIS.

## Đối chiếu nguồn công khai tháng 12/2026

Đã so 3.321 hồ sơ API với danh mục theo cặp tỉnh và mã xã. Bảng [từng xã](../../output/playwright/ecom-retest/commune-profiles/public/units.csv) và [từng tỉnh](../../output/playwright/ecom-retest/commune-profiles/public/coverage.csv) thể hiện phạm vi quan sát. Khi mở CSV hãy chọn kiểu văn bản cho cột mã để giữ các số 0 đầu. Ô trống là chưa có quan sát phù hợp. Việc đối chiếu toàn danh mục với các tập nguồn dưới đây không thay thế xác minh độc lập từng chỉ tiêu với từng UBND.

### Đô thị hóa

Có 3.319 ước tính và 2 trường hợp bỏ trống (20333, 22736) do không đủ độ phủ lưới trên toàn địa giới. Kết quả đo tỷ trọng dân số mô hình ở cụm đô thị, bao gồm cả vùng ven. Không dùng dân số hành chính làm mẫu số. Giá trị 100% sau làm tròn không có nghĩa toàn bộ đất là đất đô thị.

- Nguồn European Commission, Joint Research Centre, Global Human Settlement Layer, R2023A V1.0, kỳ mô hình 2025. Dữ liệu [GHS-POP](https://human-settlement.emergency.copernicus.eu/download.php?ds=pop) 100 m và [GHS-SMOD](https://data.europa.eu/data/datasets/a0df7a6f-49de-46ea-9bde-563437a6e2ba?locale=en) 1 km. [Định nghĩa](https://human-settlement.emergency.copernicus.eu/degurbaDefinitions.php).
- Tải hai lớp ở phép chiếu ESRI:54009, các ô R7_C28, R7_C29, R8_C28, R8_C29, R8_C30 và R9_C29. Giải nén giữ tên TIFF. Lưu từng feature gốc của bản đồ sáp nhập theo mã nguồn với đuôi .geo. Chạy `python data/communes/urban.py THU_MUC_TIFF THU_MUC_GEO` với rasterio, numpy, pyproj và shapely >= 2.1. Đối chiếu urban.json trong thư mục TIFF trước khi cập nhật.
- Gán ô 100 m theo tâm trong đa giác. Chia tổng trọng số dân số ở các lớp 21, 22, 23, 30 cho tổng trọng số ở các lớp đó cùng 10, 11, 12, 13. Nhân 100, làm tròn một chữ số. Loại nếu thiếu diện tích trên 1 m², dân số mô hình dưới 1, thiếu nhãn trên 1% trọng số hoặc dân số hồ sơ bằng 0. Sai số có thể lớn ở ranh giới, đặc biệt địa bàn hẹp. Giới hạn độ phân giải và sai số mô hình khác với cách phân loại hành chính của Việt Nam.

### Kinh tế, sức mua, giá thuê

- 381 địa bàn có ghi nhận về hoạt động, hạ tầng hoặc kế hoạch ngành. Tham chiếu [phụ lục Quyết định 42/2026](https://vanban.chinhphu.vn/?classid=1&docid=219154&orggroupid=3&pageid=27160) và [địa chỉ giao dịch Vietcombank tháng 7/2025](https://www.vietcombank.com.vn/-/media/Project/VCB-Sites/VCB/Tin-tuc/2025/Vietcombank/Vietcombank_202507/Vietcombank_20250701/20250701_Phu-luc-dia-chi-moi-CN-va-PGD-dinh-kem-QD-2221.pdf?ts=20250702093820). roles.json lưu số trang PDF theo mã. Nhận dạng chữ trên bản quét, chuẩn hóa tên địa bàn có loại đơn vị và tỉnh, chỉ chấp nhận khi duy nhất sau chuẩn hóa dấu. Chỉ lấy nhóm ngành đọc được. OCR có thể bỏ sót hoặc đọc sai. Chưa duyệt tay toàn bộ bản quét. Các nguồn khác gồm AIP, UBND Cầu Giấy, Long Biên, Tân Uyên và báo cáo hai phường Điện Biên Phủ, Mường Thanh. Chưa đủ để xác định tỷ trọng kinh tế.
- Ghi nhận sức mua dịp Tết ở [Hải Dương](https://cdn.haiphong.gov.vn/gov-hpg/6804/tintuc/2026/3/bao-cao-ktxh-thang-2.2026.signed639081282403763155.pdf#page=2) và [Sơn Mai](https://sonmai.quangngai.gov.vn/upload/2007046/20260222/BC%20t%C3%ACnh%20h%C3%ACnh%20tr%C6%B0%E1%BB%9Bc%2C%20trong%20v%C3%A0%20sau%20T%E1%BA%BFt%20B%C3%ADnh%20Ng%E1%BB%8D%20n%C4%83m%202026%2C.pdf#page=2). Chưa có chỉ số so sánh sức mua hộ dân cho từng xã. Không quy đổi nhận xét theo mùa hay thu nhập cấp tỉnh thành điểm.
- 66 tài sản tại 34 địa bàn Hải Phòng, [niêm yết đợt 1](https://cdn.haiphong.gov.vn/gov-hpg/6768/tintuc/2026/11/phu-luc-1.-danh-muc-cho-thue-theo-pt-niem-yet-gia.signed639307894634311483.pdf), [chào giá cạnh tranh đợt 1](https://cdn.haiphong.gov.vn/gov-hpg/1/tintuc/2026/11/phu-luc-2.-danh-muc-cho-thue-theo-pt-chao-gia-canh-tranh639307629179515699.pdf) và [niêm yết đợt 2](https://cdn.haiphong.gov.vn/gov-hpg/6848/tintuc/2026/11/pl1-niem-yet-gia639311960414240599.pdf). rents.json lưu số sau TPHP, đồng/m²/năm và loại diện tích sàn hoặc đất. Riêng [Long Biên](https://hanoi.gov.vn/tin-dia-phuong/cong-khai-lua-chon-thue-dat-ngan-han-02-khu-dat-thua-dat-tren-dia-ban-phuong-long-bien-4251031090342353.htm) có giá khởi điểm thuê đất đỗ xe. Mức giá chỉ áp dụng cho tài sản và mục đích trong thông báo, chưa xác minh giá giao dịch hoặc mặt bằng bán lẻ trung bình.

Kiểm tra API và Chromium 1366×768 dùng PostGIS cục bộ, thay nền bản đồ bằng lớp trống để cô lập dịch vụ ngoài. Lượt đầu qua API nhưng quá thời gian ở hai luồng giao diện. [Chạy lại hai ngôn ngữ](../../output/playwright/ecom-retest/commune-profiles/public/retry.log) đạt. Đây là tự kiểm của nhóm sửa, chưa có nghiệm thu Neon cho dữ liệu bổ sung.
