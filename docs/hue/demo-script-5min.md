# Kịch bản demo 5 phút — Nghiên cứu thị trường TP Huế

> **Mục tiêu:** Trình bày trọn vẹn luồng nghiên cứu thị trường Huế từ dữ liệu không gian đến quyết định & báo cáo PDF trong **5 phút**.  
> **Lưu ý trung thực dữ liệu:** Mọi con số dùng để chạy thử ở màn hình khảo sát, tài chính hay đối chiếu chưa có thực địa đều phải **nói rõ là dữ liệu thử/kịch bản (demo/fixture)**. Hai mốc **A — Cà phê Chân Cầu** (`107.5616013, 16.4539007`) và **B — Mọt** (`107.5983449, 16.4695754`) là mốc công cộng tham chiếu, chưa phải mặt bằng cho thuê.

---

## Timeline chi tiết

### `0:00 – 0:45` · Tổng quan GIS & Bản đồ dữ liệu (`/hue/atlas` & `/hue`)
- **Mở:** `/hue/atlas` → chuyển nhanh sang `/hue`.
- **Thao tác nhấp chuột:**
  1. Trên `/hue/atlas`, lướt qua **6 lớp GIS** trên bản đồ WeMap SDK (ranh giới 40 xã/phường, đường giao thông, POI, cụm/cơ sở mẫu...).
  2. Chuyển sang `/hue`, bấm bật/tắt nhanh một lớp cơ sở kinh doanh mẫu để cho thấy **968 cơ sở mẫu** có tọa độ.
- **1 ý chính cần nhấn mạnh:** Đây là nền dữ liệu không gian **40 xã/phường** TP Huế với **968 cơ sở mẫu** (chưa xác minh pháp nhân) — dùng để **sàng lọc khu vực**, chưa đủ để kết luận mở quán.

### `0:45 – 1:30` · So sánh A/B & Bằng chứng 4 phía (`/hue/compare`)
- **Mở:** `/hue/compare` (đã có mốc mẫu A — `Cà phê Chân Cầu` và B — `Mọt`).
- **Thao tác nhấp chuột:**
  1. Dừng ở thẻ **`ExecutiveSummaryCard`** (Tóm tắt 30 giây + 6 câu hỏi chung) ngay đầu phần luồng nghiên cứu.
  2. Bấm nút **"Xem căn cứ"** để mở **`EvidenceDrawer`** (Bảng căn cứ bốn phía).
  3. Cuộn chỉ vào 4 nhóm: *Địa bàn và dân số*, *Khách hàng*, *Đối thủ và giá*, *Mặt bằng và vận hành*, cùng nhãn trạng thái (*Đã có nguồn* / *Chưa khảo sát* / *Thiếu lớp* / *Kịch bản*).
- **1 ý chính cần nhấn mạnh:** Hệ thống tách bạch dữ liệu **công bố**, **quan sát**, **giả định** và **suy tính**, và **không** cho phép lấy điểm GIS làm căn cứ tuyên bố "sẵn sàng thuê" khi nhóm khách hàng và mặt bằng còn trống.

### `1:30 – 2:15` · Thu thập khảo sát sơ cấp (`/hue/customers` & `/hue/fieldwork`)
- **Mở:** `/hue/customers` → chuyển sang `/hue/fieldwork` (nếu cần demo biểu mẫu thực địa).
- **Thao tác nhấp chuột:**
  1. Trong **`PrimarySurveyPanel`**, bấm lần lượt **3 tab độc lập**: *Khách hàng*, *Giá đối thủ*, *Lưu lượng*.
  2. Chỉ vào **Kế hoạch mẫu** (`site × ngày thường/cuối tuần × sáng/trưa/tối`) và quy tắc đếm lưu lượng (bắt buộc nhập thời lượng phút > 0; ví dụ `90 người / 15 phút = 360 lượt/giờ` ≠ đơn hàng).
  3. Chỉ vào nút **Xuất / Nhập JSON** để gộp phiếu giữa các thành viên nhóm (có bước xem trước xung đột).
- **1 ý chính cần nhấn mạnh:** Ba loại quan sát sơ cấp tách rời hoàn toàn, thiết kế **zero PII** (không tên, SĐT, email, GPS cá nhân), và **không** cộng kế hoạch mẫu hay bản tóm tắt nhóm vào số phiếu cá nhân. *(Nhãn rõ: nếu có dòng nhập sẵn để demo thì đó là dữ liệu thử.)*

### `2:15 – 3:15` · Quy mô thị trường & Hòa vốn (`/hue/compare` → `MarketDepthPanel`)
- **Mở:** Quay lại `/hue/compare`, cuộn tới **`MarketDepthPanel`**.
- **Thao tác nhấp chuột:**
  1. Nhập hoặc chỉ vào **bộ số ca thử (gắn nhãn rõ: Dữ liệu thử / kịch bản giả định)** cho các ô: `TAM`, `SAM`, `Số đơn/khách/tháng`, `Giá trị đơn TB`, `Thị phần kỳ vọng`, `Số đơn tối đa/ngày`, `Số ngày mở cửa/tháng`.
  2. Chỉ vào 3 thanh **TAM / SAM / SOM** dùng chung mẫu số TAM và trạng thái **Ngưỡng hòa vốn vs Trần công suất**.
  3. Thử chỉnh nhanh `SAM > TAM` hoặc chỉ vào thông báo chặn lỗi để thấy cơ chế ràng buộc toán học, rồi đưa về giá trị hợp lệ.
  4. Lướt nhanh mục **Độ ổn định ma trận** (số cấu hình dẫn đầu / hòa / đảo hạng).
- **1 ý chính cần nhấn mạnh:** Công cụ khóa chặt tính nhất quán (`SAM ≤ TAM`, biên đóng góp dương mới tính hòa vốn) và nhắc rõ số cấu hình dẫn đầu chỉ đo **độ ổn định thứ hạng GIS**, không phải xác suất thành công kinh doanh.

### `3:15 – 4:15` · Đối chiếu thực địa & Ba trục độc lập (`/hue/compare` → `VerificationPanel`)
- **Mở:** Vẫn ở `/hue/compare`, cuộn tới **`VerificationPanel`**.
- **Thao tác nhấp chuột:**
  1. Chỉ vào **3 cột đánh giá độc lập**: *1. Sàng lọc GIS*, *2. Chất lượng bằng chứng*, *3. Khả thi vận hành*.
  2. Chỉ vào **4 loại kiểm tra**: *Hiện diện* (`presence`), *Giá* (`price`), *Giá thuê* (`rent`), *Pháp lý* (`legal`).
  3. Chỉ vào **Bảng đối chiếu bản đồ vs thực địa** với 3 trạng thái: *Khớp* (`match`), *Mâu thuẫn* (`conflict`), *Chưa thể kiểm chứng* (`unverifiable`).
- **1 ý chính cần nhấn mạnh:** Một điểm có thể đứng cao về GIS nhưng vẫn ở trạng thái *Chưa đủ bằng chứng* hoặc *Chưa xác nhận giá thuê* — hệ thống **không** gộp 3 trục thành một con số "độ tin cậy %" tự bịa. *(Nhãn rõ: các dòng ví dụ nếu có chỉ là fixture minh họa cơ chế đối chiếu.)*

### `4:15 – 5:00` · Lịch sử quyết định & Xuất báo cáo PDF (`/hue/compare` → `DecisionHistoryPanel` & `ExportPdf`)
- **Mở:** Cuộn tới **`DecisionHistoryPanel`**, sau đó bấm nút **`Tải PDF nâng cao`**.
- **Thao tác nhấp chuột:**
  1. Chỉ vào khu vực **chụp nhanh quyết định** (snapshot trước/sau), diff thay đổi, phân loại danh sách rút gọn (*Giữ / Hoãn / Loại*), và mục **Theo dõi kết quả (`OutcomeRecord`)**.
  2. Bấm **"Tải PDF nâng cao"** để mở hộp thoại **`ExportPdf`**.
  3. Bật/tắt tùy chọn **"Số liệu tài chính do bạn nhập"** rồi bấm **"Tải PDF"** để minh họa chế độ xuất có/không kèm tài chính.
- **1 ý chính cần nhấn mạnh:** Mọi thay đổi quyết định đều có dấu vết **trước/sau** gắn phiên bản dữ liệu & trọng số, và tệp PDF tự bảo vệ riêng tư (không tự chèn ghi chú riêng, bản nháp thực địa, lịch sử AI hay GPS cá nhân).

---

## Checklist chuẩn bị trước khi bấm giờ (30 giây)
- [ ] Mở sẵn 3 tab trình duyệt: `/hue/atlas`, `/hue/compare`, `/hue/customers` (và `/hue/fieldwork` nếu muốn mở song song).
- [ ] Kiểm tra mốc mẫu A (`Cà phê Chân Cầu`) và B (`Mọt`) đã hiển thị trên `/hue/compare`.
- [ ] Nhắc khán giả ngay đầu bài: **công cụ đã sẵn sàng; dữ liệu thực địa Huế đang được tách biệt rõ khỏi dữ liệu thử/kịch bản.**
