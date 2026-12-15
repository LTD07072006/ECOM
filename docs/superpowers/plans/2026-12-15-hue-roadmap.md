# Huế · Triển khai và kiểm chứng 41 đề xuất

> **Mốc lịch sử, không dùng số cũ cho slide.** [Bản đối soát 16/12/2026](../../research/hue-defense.md) cập nhật 2.935 POI (1.750 có tên), 17 điểm công ty OSM + 951 cơ sở Overture trong mẫu và 2 điểm chờ duyệt ngoài mẫu.

Phần đầu ghi lại kế hoạch 25 mục của #26–27. Phần mở rộng từ `c0f7676` giữ sáu lớp và hành vi camera, ẩn trợ lý riêng ở `/hue`, đưa bản đồ lên trước bảng và dùng nền WeMap khi máy chủ có cấu hình. Xem [ma trận kiểm chứng mới](../../qa/hue-fieldwork.md) cho kết quả và giới hạn.

Mốc đối chiếu: `e9e34ace39412e4233959391cda7ce048bcaba3d` (#26). Phạm vi: `/hue`, dữ liệu công khai và kiểm thử; không thay nền tảng, trợ lý AI hoặc cấu hình triển khai. Tách việc theo mô-đun, không chạy đua. Người tích hợp giữ `HueWorkspace.tsx` và trạng thái dùng chung; mỗi nhóm chỉ ghi vào mô-đun và bài kiểm tra của mình.

Mốc số liệu công khai, dùng chung cho mọi slide và tài liệu: ảnh chụp HOT/OSM 03/12/2026 có **30.444 đoạn đường** (3.053 đoạn có tên, 259 đoạn kiệt/ngõ/ngách/hẻm có tên với 226 tên khác nhau), **2.936 POI** ở 38/40 địa bàn (1.185 điểm không tên) và **17 điểm công ty mẫu cộng 2 điểm chờ duyệt**; hồ sơ sắp xếp 2025 có **40 phường, xã**, **1.432.986 người** và **4.947,1 km²**. Địa giới lấy từ OCHA COD-AB bản 18/02/2026, danh mục từ NSO. Số trước khi cắt không gian (31.046 đoạn, 3.033 POI) chỉ dùng để đối chiếu quy trình, không đưa lên slide. Bộ slide demo offline ở [`docs/qa/hue-demo.html`](../../qa/hue-demo.html); `bun run scripts/check-hue-demo.ts` tính lại từ `public/hue/` và đối chiếu các chỉ tiêu chính và bảng điểm ba quán.

1. **Trước khi sửa:** đối chiếu nguồn gốc, giấy phép và phiên bản trong `docs/research/`. Đo Chromium 1366×768 trên localhost, ba ngữ cảnh mới, mỗi ngữ cảnh một lần tải lạnh rồi tải lại. Lưu mẫu thô trong `docs/qa/`.
2. **HUE-01–07, 25:** kiểm thử trên tệp thật lẫn trường hợp biên trước khi thay bộ nhập, bộ lọc, chú giải và lớp vẽ. Giữ số liệu mẫu ban đầu làm mốc riêng, không đồng nhất cơ sở OSM với pháp nhân. Đối chiếu mã và hình học khi nhập; cắt đường theo địa bàn. Bảo toàn sáu lớp, tìm kiếm và nguồn ghi công ngay cả khi không có nền trực tuyến.
3. **HUE-08–15:** kiểm thử tìm kiếm, khôi phục URL và chọn đối tượng; tích hợp thẻ chi tiết VI/EN, cụm, công cụ, camera vào một phiên WeMap. Thử chuột, bàn phím và ba kích thước trong đặc tả.
4. **HUE-16–22:** kiểm thử chỉ tiêu, biên bán kính, đoạn cắt, điểm số thiếu dữ liệu trước khi tích hợp thống kê, xếp hạng, so sánh và hai tâm. Dùng cùng tập lọc cho bản đồ, danh sách và tệp xuất. Không nội suy dân số hoặc doanh thu.
5. **HUE-23–25:** kiểm tra tải độc lập, phiên bản bộ nhớ đệm, truy vấn PostGIS trên cơ sở dữ liệu tạm và đo lại theo quy trình bước 1. Kiểm tra EC-01–35, kịch bản cà phê tám phút, rà soát chéo mã đã tích hợp. Ghi bằng chứng hoặc giới hạn cho từng dòng trong `docs/qa/`.

6. **HUE-01, 21, 22 mở rộng:** kiểm tra quyền trước khi lấy dữ liệu; chỉ nhập ngoại tuyến, không xuất bản khi thiếu quyền. Chấm 1–3 tâm trên bộ công bố đầy đủ, độc lập bộ lọc khảo sát hai tâm. Tổng điểm dựa trên phân vị nhu cầu đại diện, cạnh tranh và tiếp cận; không phải dự báo dân số thực hoặc doanh thu.
7. **HUE-26–41, BS-01–12:** đối chiếu nguồn và tọa độ công khai trước khi nối trải nghiệm, giữ riêng bằng chứng tại thiết bị. Thử lịch, đổi lịch, giá, nghề, hai bờ và hộ chiếu; không suy ra đồng ý, doanh số hay quan hệ bán hàng.

Mỗi đợt: `bun test tests/features/hue-`, `bun run typecheck`, kiểm tra riêng các luồng vừa đổi và sửa lỗi trước khi tích hợp đợt kế. Cuối đợt 4 chạy lần lượt cổng static, database, browser (bản dựng production cục bộ, PostGIS tạm, Chromium, kiểm tra bố cục). Không công bố một mục đạt chỉ dựa vào kết quả tự báo cáo của nhóm triển khai.
