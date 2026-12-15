# Huế · Triển khai và kiểm chứng 25 đề xuất

Mốc đối chiếu: `e9e34ace39412e4233959391cda7ce048bcaba3d` (#26). Phạm vi: `/hue`, dữ liệu công khai và kiểm thử; không thay nền tảng, trợ lý AI hoặc cấu hình triển khai. Tách việc theo mô-đun, không chạy đua. Người tích hợp giữ `HueWorkspace.tsx` và trạng thái dùng chung; mỗi nhóm chỉ ghi vào mô-đun và bài kiểm tra của mình.

1. **Trước khi sửa:** đối chiếu nguồn gốc, giấy phép và phiên bản trong `docs/research/`. Đo Chromium 1366×768 trên localhost, ba ngữ cảnh mới, mỗi ngữ cảnh một lần tải lạnh rồi tải lại. Lưu mẫu thô trong `docs/qa/`.
2. **HUE-01–07, 25:** kiểm thử trên tệp thật lẫn trường hợp biên trước khi thay bộ nhập, bộ lọc, chú giải và lớp vẽ. Giữ số liệu mẫu ban đầu làm mốc riêng, không đồng nhất cơ sở OSM với pháp nhân. Đối chiếu mã và hình học khi nhập; cắt đường theo địa bàn. Bảo toàn sáu lớp, tìm kiếm và nguồn ghi công ngay cả khi không có nền trực tuyến.
3. **HUE-08–15:** kiểm thử tìm kiếm, khôi phục URL và chọn đối tượng; tích hợp thẻ chi tiết VI/EN, cụm, công cụ, camera vào một phiên WeMap. Thử chuột, bàn phím và ba kích thước trong đặc tả.
4. **HUE-16–22:** kiểm thử chỉ tiêu, biên bán kính, đoạn cắt, điểm số thiếu dữ liệu trước khi tích hợp thống kê, xếp hạng, so sánh và hai tâm. Dùng cùng tập lọc cho bản đồ, danh sách và tệp xuất. Không nội suy dân số hoặc doanh thu.
5. **HUE-23–25:** kiểm tra tải độc lập, phiên bản bộ nhớ đệm, truy vấn PostGIS trên cơ sở dữ liệu tạm và đo lại theo quy trình bước 1. Kiểm tra EC-01–35, kịch bản cà phê tám phút, rà soát chéo mã đã tích hợp. Ghi bằng chứng hoặc giới hạn cho từng dòng trong `docs/qa/`.

Mỗi đợt: `bun test tests/features/hue*`, `bun run typecheck`, kiểm tra riêng các luồng vừa đổi và sửa lỗi trước khi tích hợp đợt kế. Cuối đợt 4 chạy lần lượt cổng static, database, browser (bản dựng production cục bộ, PostGIS tạm, Chromium, kiểm tra bố cục). Không công bố một mục đạt chỉ dựa vào kết quả tự báo cáo của nhóm triển khai.
