# Hướng dẫn sử dụng và vận hành ECOM từ A đến Z

**Tài liệu lịch sử:** đối chiếu `main` tại `37f00f4` (05/12/2026). Bản đang chạy không phục vụ các trang dự án, mặt bằng, portal, đối tác và dashboard nội bộ mô tả dưới đây. Xem [README](../README.md) để biết các trang và quy trình vận hành hiện hành.

Vietnam Market Intelligence (ECOM) hỗ trợ nghiên cứu thị trường, sàng lọc địa điểm và phối hợp với đơn vị hỗ trợ đầu tư tại Việt Nam. Một hành trình điển hình bắt đầu từ bản đồ, đi qua hồ sơ địa bàn và bằng chứng nhu cầu, sau đó chuyển sang dự án chọn địa điểm, khảo sát thực địa, yêu cầu thông tin và hồ sơ bàn giao.

Các đường dẫn như `/decision` nằm sau địa chỉ máy chủ. Khi chạy trên máy, ghép với `http://127.0.0.1:3000`. Tên nút dưới đây ưu tiên giao diện tiếng Việt. Các mục có thể phụ thuộc quyền, dữ liệu đã công bố hoặc dịch vụ đã cấu hình.

## Mục lục

- [01. Bắt đầu](#01-bắt-đầu)
- [02. Vai trò và quyền truy cập](#02-vai-trò-và-quyền-truy-cập)
- [03. Bản đồ và hồ sơ địa bàn](#03-bản-đồ-và-hồ-sơ-địa-bàn)
- [04. Nghiên cứu ngành và ra quyết định](#04-nghiên-cứu-ngành-và-ra-quyết-định)
- [05. Tra cứu mặt bằng và khảo sát logistics](#05-tra-cứu-mặt-bằng-và-khảo-sát-logistics)
- [06. Dự án chọn địa điểm](#06-dự-án-chọn-địa-điểm)
- [07. Cổng đối tác và API đối tác](#07-cổng-đối-tác-và-api-đối-tác)
- [08. Yêu cầu hỗ trợ và báo cáo steward](#08-yêu-cầu-hỗ-trợ-và-báo-cáo-steward)
- [09. Dữ liệu công bố và quy trình kiểm duyệt](#09-dữ-liệu-công-bố-và-quy-trình-kiểm-duyệt)
- [10. Trợ lý AI](#10-trợ-lý-ai)
- [11. Cài đặt vận hành và xử lý sự cố](#11-cài-đặt-vận-hành-và-xử-lý-sự-cố)
- [12. Kiểm thử và nghiệm thu](#12-kiểm-thử-và-nghiệm-thu)
- [13. Danh mục trang và API](#13-danh-mục-trang-và-api)

## 01. Bắt đầu

### Cài và mở trên máy

1. Cài Git, Bun theo phiên bản `packageManager` trong [package.json](../package.json) và Docker Desktop với Linux Engine. Mở PowerShell tại thư mục dự án. Trên máy mới, chạy các lệnh sau.

   ```powershell
   git clone https://github.com/LTD07072006/ECOM.git
   Set-Location ECOM
   bun run setup:local
   ```

2. Setup cài dependencies theo lockfile, tạo `.env` nếu thiếu, khởi động PostgreSQL/PostGIS, đợi database, chạy migration và nhập dữ liệu nền cùng Wave 2. Nếu chỉ cần chuẩn bị database, dùng `bun run setup:local --setup-only`.
3. Mở URL in ở terminal. Chọn **VI** hoặc **EN** trong thanh đầu trang, hoặc thêm `?lang=vi` vào URL. Trang công khai mặc định tiếng Anh và khu nội bộ mặc định tiếng Việt khi chưa lưu lựa chọn.
4. Mở `/api/health` và kiểm tra kết nối. Trong terminal thứ hai, chạy `docker compose ps db` và `bun run db:check`. Database có dữ liệu nền sẵn sàng thường trả `database=ready`, `publicationStatus=published`.
5. Muốn chạy lại trên database đã chuẩn bị, dùng `bun run dev --hostname 127.0.0.1`. Với bản build, dùng `bun run build` rồi `bun run start --hostname 127.0.0.1`. Nhấn Ctrl+C để dừng web. `docker compose stop db` dừng database và giữ volume.

### Chọn hành trình theo mục tiêu

| Mục tiêu | Điểm bắt đầu | Kết quả |
| --- | --- | --- |
| So sánh thị trường của vài tỉnh | `/` → tìm và lưu địa bàn | Bảng so sánh hoặc CSV/JSON kèm nguồn |
| So sánh cụm nhiều tỉnh | `/` → **So sánh vùng tự chọn** | Tổng dân số, lao động, độ phủ và báo cáo vùng |
| Sàng lọc theo ngành và mức độ phù hợp | `/decision` | Kịch bản, lý do đủ hoặc thiếu bằng chứng, checklist và hồ sơ xuất |
| Tìm lô, khảo sát tuyến và lập dự án | `/parcels`, `/inventory`, `/site-visit`, `/projects` | Danh sách ứng viên, tuyến, bằng chứng khảo sát, RFI và memo |
| Gửi hoặc xử lý yêu cầu hỗ trợ | Nút **Yêu cầu hỗ trợ** hoặc `/internal/inquiries` | Mã tra cứu công khai hoặc hồ sơ xử lý và báo cáo nội bộ |
| Duyệt tài liệu, dữ liệu hay hồ sơ đối tác | `/internal/releases`, `/internal/surveys`, `/internal/reviews`, `/internal/portal` | Bản công bố, chứng cứ xác minh và audit theo vai trò |

## 02. Vai trò và quyền truy cập

| Vai trò | Làm được gì | Cách vào |
| --- | --- | --- |
| Khách công khai | Tra cứu, so sánh, làm kịch bản, gửi và tra cứu inquiry, xem dữ liệu được phép công bố | Mở trực tiếp các trang công khai |
| Nhà đầu tư hoặc tư vấn đã đăng ký | Tạo dự án, vào các dự án có tên mình trong danh sách thành viên, thao tác theo quyền dự án | Nhập email công việc tại `/portal`, mở liên kết đăng nhập một lần trong email |
| Đối tác chủ đầu tư KCN hoặc IPA | Xem các khu được cấp quyền, nộp cập nhật và trả lời RFI được giao | Đăng nhập qua `/portal`, mở `/partner` |
| Owner / editor / viewer | Owner quản lý thành viên và xóa dự án. Owner và editor quản lý nội dung. Viewer xem dữ liệu được chia sẻ và có thể đổi tùy chọn thông báo của chính mình. Thao tác RFI còn kiểm tra loại tài khoản | `/projects`, sau đó mở riêng từng dự án |
| Steward | Xử lý inquiry, báo cáo, chuẩn bị hoặc công bố dữ liệu theo từng luồng, điều hành cổng, thực hiện duyệt cuối khi quy trình yêu cầu | Token operator ở khu nội bộ |
| Reviewer | Rà soát và duyệt release, nguồn khảo sát, chứng cứ, pháp lý hoặc hồ sơ đối tác theo từng luồng | Token reviewer riêng. Một số thao tác chỉ cho reviewer |
| Khách có liên kết | Đọc memo có mật khẩu hoặc trả lời một yêu cầu RFI qua liên kết riêng | `/memo/<token>` hoặc `/rfi/<token>`; quyền gói gọn trong tài liệu hoặc yêu cầu đó |
| Hệ thống đối tác | Gọi API theo scope và hạn mức đã cấp | Khóa API riêng do steward cấp |

`401` thường là phiên thiếu hoặc hết hạn. `403` là thao tác vượt quyền. Một dự án trả `404` nếu tài khoản không thuộc dự án. Quyền reviewer hoặc steward và quyền thành viên dự án được kiểm tra riêng. Trên staging và production, dùng danh tính riêng qua `ECOM_OPERATORS`. Setup local có thể cấp token reviewer và steward dùng cho máy thử.

## 03. Bản đồ và hồ sơ địa bàn

### Tìm kiếm, lớp dữ liệu và xu hướng

1. Mở `/`. Tìm theo tên, bí danh, tên không dấu hoặc mã hành chính. Chọn kết quả bằng chuột hoặc bàn phím. Có thể chọn một tỉnh ngay trên bản đồ hoặc từ danh sách cạnh bản đồ.
2. Trong **Lớp bản đồ**, chọn chế độ ranh giới, chỉ tiêu hoặc hạ tầng. Nhóm dữ liệu phủ các chủ đề dân số, GRDP, tăng trưởng, bán lẻ, FDI, doanh nghiệp, lực lượng lao động và nhân lực, tùy kỳ và nguồn công bố. Các lớp điểm cho biết loại công trình và nguồn. Bật từng lớp để đọc chú giải.
3. Đổi kỳ hoặc nguồn nếu có lựa chọn. Chọn tỉnh để xem giá trị, đơn vị, chất lượng, độ phủ và nguồn. Giữ nguyên kỳ và nguồn khi đối chiếu nhiều tỉnh. Màu thiếu dữ liệu và giá trị `null` thể hiện chưa có quan sát phù hợp.
4. Dùng bộ lọc theo ngưỡng hoặc mở **Tiêu chí lọc bổ sung**. Mỗi tiêu chí chọn chỉ tiêu/kỳ rồi nhập min, max hoặc cả hai. Các điều kiện được áp dụng đồng thời. Khi tỉnh biến mất khỏi danh sách, đọc số lượng bị loại vì thiếu dữ liệu và kiểm tra lại đơn vị hoặc ngưỡng.
5. Trong **Xu hướng theo thời gian**, chọn chỉ tiêu và nguồn tương thích. Đọc mốc thời gian và phương pháp trước khi diễn giải chênh lệch. Trong lớp bán lẻ pilot, bấm điểm để xem nhãn và mở địa điểm khảo sát khi có liên kết. Độ phủ điểm pilot chỉ phản ánh các bản ghi có trong bộ đang dùng.
6. Chia sẻ bằng URL đã áp dụng lớp, bộ lọc và địa bàn. Người nhận mở URL trên cùng môi trường dữ liệu để đối chiếu. Dùng danh sách tỉnh và ô tìm kiếm nếu thiết bị không hiển thị được canvas bản đồ.

### Hồ sơ và so sánh địa bàn

1. Mở **Hồ sơ đầu tư** của tỉnh. Các nhóm gồm bối cảnh thị trường, kinh tế, đầu tư, doanh nghiệp, lao động, KCN và kết nối. Mở nguồn và giới hạn của số liệu, kỳ so sánh, thông tin hạ tầng, giá trị quy đổi khi có tỷ giá và tài liệu liên hệ đi kèm.
2. Nếu hồ sơ có phần địa bàn bên trong tỉnh, xem danh mục đơn vị hành chính và liên kết nguồn. Số liệu cấp tỉnh chỉ mô tả phạm vi tỉnh. Chỉ dùng số liệu cho huyện/xã khi tài liệu ghi đúng cấp và kỳ.
3. Dùng **Lưu địa bàn** để đưa vào shortlist của trình duyệt. Chọn 2–3 địa bàn cùng cấp, bấm **So sánh**, chọn kỳ chung nếu được cung cấp và đọc giải thích theo từng hàng. Hệ thống giữ những chỉ tiêu đủ điều kiện đối chiếu và ghi lý do loại giá trị lệch kỳ, đơn vị, phạm vi hoặc bộ dữ liệu.
4. Tải JSON/CSV từ shortlist để bàn giao số liệu có nguồn, kỳ và chất lượng. Dùng liên kết hành động để mở kịch bản, lưu vào dự án hoặc gửi yêu cầu hỗ trợ khi nút xuất hiện. CSV trình bày trong Excel nên giữ cột mã hành chính ở kiểu văn bản để giữ số 0 ở đầu.

### Vùng gồm nhiều tỉnh

1. Mở **So sánh vùng tự chọn**, chọn Vùng A hay B và thêm tỉnh bằng ô tìm kiếm, tỉnh đang xem hoặc chế độ chọn trên bản đồ. Mỗi vùng tối đa 10 tỉnh.
2. Xem tổng `POP_AVG` và `LABOR_FORCE`, độ phủ, nguồn, kỳ và chênh lệch B − A. Kiểm tra tỉnh cùng xuất hiện ở hai vùng trước khi diễn giải. Hệ thống trình bày phần thiếu hoặc không tương thích, còn tổng chỉ có ý nghĩa theo đúng phạm vi được hiển thị.
3. Đặt tên và lưu để mở lại trên cùng thiết bị. Dùng URL, JSON, CSV hoặc **In so sánh / lưu PDF** để bàn giao cho người khác. Bản lưu trên thiết bị và thành viên dự án là hai cơ chế lưu riêng.

## 04. Nghiên cứu ngành và ra quyết định

### Dựng kịch bản

1. Mở `/decision`. Chọn **Bán lẻ**, **Sản xuất**, **Logistics**, **Doanh nghiệp**, **Trung tâm dữ liệu & AI**, **Bán dẫn & CNC** hoặc **Nông nghiệp CNC & Chuỗi lạnh**. Ghi phân khúc mục tiêu và giả thuyết để người khác hiểu phạm vi.
2. Dùng **Sàng lọc địa điểm đầu tư** nếu muốn lọc KCN theo mức phù hợp ngành, diện tích, hạ tầng lân cận và vùng lương. Kiểm tra bằng chứng thiếu ở mỗi kết quả. Trong phần kịch bản cấp tỉnh, nhập ngưỡng các chỉ tiêu ngành hoặc điều kiện lân cận điểm hạ tầng.
3. Chọn 2–3 tỉnh từ kết quả hoặc nạp từ shortlist. Chọn địa bàn làm mốc. Đọc bảng chỉ tiêu, chênh lệch tuyệt đối hoặc phần trăm khi tính được, kỳ và nguồn từng hàng. Dùng biểu đồ so sánh phù hợp, chẳng hạn cột nhóm, hai trục hoặc radar nếu màn hình có đủ dữ liệu.
4. Đọc phần **Bằng chứng nhu cầu**. Lọc phân khúc B2C/B2B khi có nghiên cứu phù hợp và kiểm tra cỡ mẫu, cửa sổ thời gian, cách lấy mẫu, ghi chú giới hạn, tỉnh được phủ và trạng thái xác minh. Thông tin tự khai hoặc giả thuyết nhập trong kịch bản hỗ trợ bàn giao nghiên cứu.

### Đọc đúng kết quả chấm điểm

- Chỉnh trọng số từng tiêu chí sao cho tổng bằng 100%. Cùng một bộ trọng số áp dụng cho tất cả tỉnh. **Kiểm tra bằng chứng và tính điểm** sử dụng tiêu chí và nguồn đủ điều kiện, cùng với bằng chứng nhu cầu được xác minh và tương thích. Xem lý do nếu nút bị khóa, ví dụ sai tổng trọng số, thiếu vùng so sánh, kỳ không khớp, chưa phê duyệt chỉ tiêu hoặc chưa có nhóm khảo sát đủ điều kiện.
- **What-if** cho phép khảo sát độ nhạy trong phạm vi giao diện cho phép. Kiểm tra tiêu chí dùng, chiều tốt/xấu và thay đổi thứ hạng khi điều chỉnh trọng số. Kết quả này mang nhãn tham khảo. Dân số, điểm bán, kết quả tìm kiếm AI và số liệu mẫu cần giữ đúng vai trò bối cảnh.
- **Kịch bản Demo BTL** nạp nhanh Hà Nội, TP.HCM và Đà Nẵng khi dữ liệu nền có đủ. Dùng để đi qua các bước T01–T06 và minh họa lý do hệ thống từ chối điểm chính thức khi thiếu bằng chứng. [Kịch bản trình diễn BTL](BAO-VE-BTL.md)

### Từ kết quả nghiên cứu đến hồ sơ bàn giao

1. Xem **Cơ hội đầu tư**, **Ưu đãi**, **Tác nhân thị trường** và **Checklist pháp lý** ở phần kết quả theo ngành và địa bàn. Một kết quả trống có thể do chưa có bản ghi đúng bộ lọc hoặc chưa công bố. Mở nguồn trước khi liên hệ IPA, đơn vị tư vấn hoặc đối tác.
2. Với ngành có bộ tiêu chí chuyên biệt, mở gói chuyên ngành để xem thông tin cần xác minh. Dùng bộ mô phỏng CAPEX/OPEX để so các giả định chi phí. Ghi nguồn, ngày và đơn vị của từng giả định. Tại `/investor-guide`, chọn sản xuất trong KCN, sản xuất ngoài KCN, logistics hoặc bán lẻ. Mở từng bước để xem hồ sơ, cơ quan và thời gian tham khảo, rồi đánh dấu mục đã chuẩn bị. Trạng thái checklist lưu theo lộ trình trong trình duyệt.
3. Tải kịch bản JSON/CSV, bản tóm tắt điều hành Markdown hoặc bản in A4. **Hồ sơ gia nhập thị trường** xuất Markdown/JSON với bốn lớp gồm chỉ tiêu thứ cấp, nhu cầu và phân khúc kèm kết quả chấm điểm, bối cảnh cạnh tranh, pháp lý và ưu đãi. Trong hồ sơ, đối chiếu số liệu quan sát với giả định, nguồn, trạng thái điểm và phần thiếu dữ liệu. Khu vực pháp lý hỗ trợ chuẩn bị hồ sơ và trao đổi với chuyên gia có thẩm quyền.

## 05. Tra cứu mặt bằng và khảo sát logistics

### Phân biệt hai danh mục

| Đường dẫn | Thao tác | Trường nên kiểm tra |
| --- | --- | --- |
| `/parcels` | Lọc lô đất, nhà xưởng hoặc kho theo tỉnh, diện tích, trạng thái thuê và mốc bàn giao. Chọn trên bảng hoặc bản đồ. Lưu lô về dự án có quyền chỉnh sửa | Ranh giới lô, loại, diện tích, trạng thái, ngày xác nhận, bàn giao và nhãn demo |
| `/inventory`, `/inventory/<listingId>` | Mở danh mục tham chiếu và trang chi tiết từng mặt bằng, đối chiếu các bản ghi bên cạnh nhau và lưu mục phù hợp vào dự án khi có quyền | Nguồn, đơn vị vận hành, ngày rà soát, trường công bố và các thông tin còn phải hỏi lại |

Danh mục lô có thể trống trên bản cài mới. Chỉ ở database thử nghiệm, có thể chạy `bun run db:seed:parcels` để luyện thao tác với dữ liệu được gắn nhãn demo. Kiểm tra lại ngày xác nhận và điều kiện thuê với đơn vị quản lý trước khi sử dụng trong hồ sơ thực tế.

### Bản đồ khảo sát và tuyến

1. Mở `/site-visit` từ hồ sơ, dự án hoặc đường dẫn trực tiếp. Tìm địa chỉ nếu geocoder WeMap khả dụng, nhập tọa độ hoặc đặt ghim. Kiểm tra tên và vị trí ghim trước khi tính tuyến.
2. Chọn nhóm điểm hạ tầng quanh ứng viên. Mở chi tiết điểm hoặc chọn đích như sân bay, cảng, ICD và nút giao có trong danh mục. Bấm tính tuyến. Tách số đo theo đường, ngày tính và nguồn khỏi phương án ước tính khi provider không trả tuyến. Đối chiếu cổng vào thực tế và hạn chế xe tải khi cần.
3. Thêm tối đa 3 ứng viên vào bảng so sánh và tính đến cùng đích. Khu vực mạng logistics cho phép chọn nhiều đích. Bấm một dòng để xem đối tượng và tuyến liên quan trên bản đồ. Dùng **Lộ trình** với tối đa 5 điểm dừng, đổi thứ tự rồi tính lại để đọc tổng và chặng thiếu tuyến.
4. Với Valhalla đã cấu hình, chạy **Vùng tiếp cận theo thời gian di chuyển** để vẽ vùng 10, 20, 30 phút. Xem số điểm bán và hạ tầng theo từng mốc. Đánh dấu điểm bán nào là đối thủ của kịch bản để bảng đếm mục đã chọn. Đọc nhãn vận tốc mô hình, trạng thái nguồn giao thông và phạm vi dữ liệu điểm bán.
5. Dùng nút chia sẻ lộ trình hoặc mở ứng viên từ dự án. Liên kết khảo sát công khai có thể chứa vị trí ghim hoặc điểm dừng, nên kiểm tra nội dung trước khi chuyển tiếp một vị trí đang đàm phán.

Các công cụ **Phân tích** trong dự án có luồng cấu hình vùng tiếp cận riêng qua `ISOCHRONE_URL`. Vùng 10/20/30 phút của `/site-visit` dùng `ECOM_VALHALLA_URL`. Phần 11 mô tả hai biến.

## 06. Dự án chọn địa điểm

### Tạo và phân quyền dự án

1. Nhà đầu tư hoặc tư vấn dùng `/portal` để yêu cầu liên kết đăng nhập. Email cần thuộc tổ chức được cấu hình hoặc tài khoản được mời. Mở link trong email để hoàn tất tại `/portal/verify`. Người vận hành có thể đăng nhập bằng token operator theo màn hình dự án.
2. Mở `/projects`, chọn tạo dự án, đặt tên và chọn ngành. Trong **Tổng quan**, điền diện tích tối thiểu, ngân sách tối đa và địa bàn mục tiêu. Các giá trị này mô tả tiêu chí của nhóm và cần cập nhật khi đề bài thay đổi.
3. Trong **Thành viên**, owner thêm thành viên theo email hoặc định danh được form hỗ trợ, chọn quyền xem hoặc chỉnh sửa. Người được mời đăng nhập bằng đúng tài khoản rồi mở dự án trong `/projects`. Thu hồi quyền tại danh sách thành viên khi kết thúc cộng tác. Đường dẫn `/projects/join#…` dành cho lời mời theo token từ cơ chế truy cập dự án cũ.
4. Dùng danh sách `/projects` để chuyển dự án. Kiểm tra tên dự án trước khi lưu thành viên hoặc ứng viên. Chỉ owner có quyền xóa dự án.

### Thêm ứng viên, xem trước và nhập CSV

1. Trong **Ứng viên**, nhập tên, tọa độ, địa chỉ và ghi chú nếu có. Có thể lưu từ danh mục lô hoặc danh mục tham chiếu khi màn hình cung cấp hành động lưu. Địa bàn đã lưu ở shortlist công khai và tập ứng viên trong dự án là hai danh sách khác nhau.
2. Dùng **Nhập CSV** cho danh sách lớn. Tệp có tiêu đề cùng tối đa 2.000 dòng dữ liệu. Tên và cả hai tọa độ là bắt buộc ở phiên bản này. Dùng độ thập phân WGS84, dấu chấm thập phân, `lat` là vĩ độ và `lng` là kinh độ.

   ```csv
   name,address,lat,lng
   Phương án A,Hà Nội,21.0285,105.8542
   Phương án B,Đà Nẵng,16.0544,108.2022
   ```

3. Tải tệp và xem trước. Kiểm tra ghim, trạng thái từng dòng, dòng thiếu tọa độ, tọa độ ngoài Việt Nam và bản ghi trùng trong tệp hoặc dự án. Sửa số liệu nguồn rồi nhập lại nếu cần. Xác nhận các dòng hợp lệ. Nếu chỉ có địa chỉ, tra tọa độ trong màn hình khảo sát trước khi lập CSV.

### Phân tích ứng viên

1. Mở **Phân tích** và chọn ứng viên. Lưu ý các điểm có thể chưa gán được tỉnh nếu tọa độ nằm trên ranh giới hoặc trong vùng chồng lấn.
2. Dùng vùng tiếp cận cho ô tô hoặc chế độ xe tải khi có. So sánh các mốc thời gian và số điểm hạ tầng. Khi `ISOCHRONE_URL` thiếu hoặc mạng định tuyến không dùng được, đọc nhãn mô phỏng và giả định vận tốc. Dùng bảng thời gian vận tải đến điểm tham chiếu để lập phương án khảo sát.
3. Thêm **Điểm tham chiếu** như đối thủ hoặc điểm nội bộ có ý nghĩa với dự án. Chạy phân tích chồng lấn và đọc tỷ lệ giao giữa các vùng tiếp cận theo mốc thời gian. Đối chiếu kết quả với loại điểm, dữ liệu mạng đường và phương pháp trả về.
4. Nhập chi phí và giả định vào **Mô hình tổng chi phí sở hữu (TCO)**. Đối chiếu đơn vị, công suất, thời hạn và thành phần chi phí giữa các phương án.
5. Chạy **Sàng lọc ngập lụt** tại ứng viên, lô hoặc tuyến tiếp cận khi có dữ liệu phù hợp. Đọc tỷ lệ được bao phủ, lớp độ sâu, chu kỳ lặp, kỳ dữ liệu, độ phân giải và nguồn. Kết quả **Chưa ghi nhận vùng ngập** chỉ nói về lớp đang dùng. **Thiếu dữ liệu** và **Mô phỏng** cần được ghi riêng trong kết luận khảo sát.

### Lịch khảo sát, checklist và ảnh thực địa

1. Trong **Lịch khảo sát**, chọn ứng viên, ngày giờ và ghi chú. Theo dõi và cập nhật trạng thái lịch theo tiến độ.
2. Mở công cụ hiện trường `/field/<projectId>`, đăng nhập trước khi ra thực địa và chọn lịch. Đánh dấu các mục checklist, thêm nhận xét và chụp/tải ảnh. Cho phép trình duyệt lấy vị trí nếu cần lưu GPS. Kiểm tra tọa độ và độ chính xác trước khi dùng làm bằng chứng. Giới hạn ảnh phía máy chủ là 3 MiB mỗi ảnh.
3. Khi mất mạng, giữ tab hoặc dữ liệu trình duyệt để hàng đợi cục bộ còn tồn tại. Mở lại khi có mạng, đăng nhập nếu phiên hết hạn, đồng bộ và kiểm tra số mục còn chờ. Cuối buổi, đối chiếu mục đã đồng bộ và ảnh tại **Lịch khảo sát** trong dự án.

### RFI, thông báo và hồ sơ chia sẻ

| Mục | Cách thực hiện | Kết quả |
| --- | --- | --- |
| **RFI** | Chọn ứng viên và người nhận, tạo nhóm câu hỏi văn bản, số hoặc dạng khác do form hỗ trợ. Gửi hoặc chia sẻ link trả lời cho đúng người nhận. Theo dõi trạng thái, mở câu trả lời và đóng yêu cầu khi xong. | Đối tác trả lời từ `/partner` hoặc từ `/rfi/<token>` với link được cấp. Chủ dự án đọc bảng trả lời và bản tóm tắt trong tab RFI. |
| **Thông báo** | Lưu bộ lọc lô theo tỉnh/diện tích/loại/trạng thái/bàn giao. Bấm **Kiểm tra ngay** nếu có quyền, hoặc chờ lịch quét. Đọc thông báo lô mới, thay đổi thuê hoặc bản dữ liệu mới; có thể đánh dấu đã đọc. | Người có tài khoản portal có thể bật email cho dự án. Máy chủ phải cấu hình Resend và chạy tác vụ theo lịch để gửi thật. Email dẫn về dự án cần đăng nhập. |
| **Snapshot** | Mở tab **Snapshot**, lưu bản chụp theo kịch bản hoặc dữ liệu dự án mà màn hình đang dùng, rồi mở lại lịch sử. | Bản chụp dùng cho đối chiếu quyết định tại từng thời điểm. Báo cáo inquiry theo kỳ nằm ở một màn hình khác. |
| **Memo chia sẻ** | Trong **Snapshot**, đặt nhãn, mật khẩu từ 10 ký tự và hạn 1–30 ngày. Gửi liên kết và mật khẩu qua hai kênh phù hợp. Thu hồi link trong danh sách khi bàn giao xong. | Người nhận vào `/memo/<token>`, mở bằng mật khẩu và xem bản tóm tắt đã tạo theo phạm vi chia sẻ. |
| **Gửi hỗ trợ từ dự án** | Trong **Snapshot**, mở khu vực yêu cầu hỗ trợ, kiểm tra nội dung và đồng ý thông báo dữ liệu trước khi gửi. | Mã inquiry liên kết với dự án. Địa bàn được gắn với ứng viên khi ranh giới xác định duy nhất. |

## 07. Cổng đối tác và API đối tác

### Đăng ký tổ chức và cập nhật KCN

1. Steward vào `/internal/portal`, đăng ký tổ chức nhà đầu tư, tư vấn, chủ đầu tư KCN hoặc IPA. Nhập tên, miền email được phép và mã tỉnh khi áp dụng. Với chủ đầu tư KCN, cấp quyền cho đúng mã khu. IPA có thể thấy các khu thuộc tỉnh được cấp theo quy tắc hệ thống.
2. Với khu thật mới, chuẩn bị hồ sơ có quyền công bố, mã tỉnh, tổ chức, nguồn HTTPS, ranh giới GeoJSON WGS84 và provenance `license`, `reviewedBy`, `reviewedOn`, `approvalRef`. Dùng biểu mẫu rồi chạy kiểm tra trước khi áp dụng.

   ```powershell
   bun run db:register:park --file=approved-park.json
   bun run db:register:park --file=approved-park.json --apply
   ```

3. Đối tác đăng nhập `/portal` rồi mở `/partner`. Chọn khu được cấp quyền, nộp thông số hạ tầng và/hoặc hồ sơ lô theo form/GeoJSON. Mã lô trong một hồ sơ phải duy nhất. Vùng lô phải hợp lệ và nằm trong ranh giới khu. Kiểm tra ngày xác nhận, tình trạng thuê và bàn giao.
4. Người kiểm tra mở hàng đợi tại `/internal/portal`, đối chiếu nguồn rồi đánh dấu đã kiểm hoặc từ chối. Một steward khác người kiểm tra xác nhận cuối để cập nhật danh mục. Nếu ranh giới thay đổi trong thời gian đợi duyệt, gửi lại dữ liệu đã đối chiếu.
5. Đối tác mở mục RFI để xem và trả lời yêu cầu của mình. Đọc câu hỏi, đơn vị và hạn trước khi gửi. Đính dẫn chứng được phép chia sẻ khi bên yêu cầu cần xác minh.

Các bước và tệp mẫu nằm trong [Bộ triển khai pilot](uat/phase3-pilot/README.md) và [Checklist vận hành](uat/operational-readiness.md).

### Tích hợp máy với API hoặc widget nhúng

1. Steward vào `/internal/portal` → quản trị API đối tác. Tạo client có tên, scope cần thiết, hạn mức và danh sách HTTPS origin được phép. Màn hình hiển thị khóa mới một lần. Cất ngay khóa vào secret manager của dịch vụ gọi API.
2. Gọi các endpoint đối tác theo hợp đồng OpenAPI với header `Authorization: Bearer …` hoặc `x-api-key` theo cơ chế được hỗ trợ. Các chức năng hiện có gồm bản đồ tỉnh, danh mục/hồ sơ địa bàn, lô và xem lượt sử dụng. Ví dụ dưới đây đọc giới hạn và lượt sử dụng với khóa đã nạp trong PowerShell.

   ```powershell
   $baseUrl = 'http://127.0.0.1:3000'
   $headers = @{ Authorization = "Bearer $env:ECOM_PARTNER_KEY" }
   Invoke-RestMethod -Uri "$baseUrl/api/v1/partner/usage" -Headers $headers
   ```

3. Để nhúng bản đồ, cấp quyền widget và dùng token nhúng với origin dự kiến. Kiểm tra iframe tại đúng origin, thời hạn token và quy tắc `frame-ancestors`. Quay vòng hoặc thu hồi khóa khi kết thúc tích hợp. [Hợp đồng Partner API](openapi.yaml)

## 08. Yêu cầu hỗ trợ và báo cáo steward

### Nhà đầu tư gửi và tra cứu

1. Chọn **Yêu cầu hỗ trợ** từ đầu trang, hồ sơ, shortlist hoặc kịch bản. Kiểm tra ngữ cảnh địa bàn hoặc dự án đi kèm. Điền email liên hệ, nội dung và các trường cần thiết. Mở thông báo tại `/privacy/inquiries` và xác nhận trước khi gửi.
2. Lưu mã dạng `INQ-YYYY-XXXXXXXX` và dùng chính email đã gửi tại `/inquiries/status`. Trang tra cứu hiển thị trạng thái công khai. Ghi chú vận hành, lý do xử lý nội bộ và audit thuộc phạm vi steward.
3. Yêu cầu chỉnh sửa hoặc xóa dữ liệu theo thông tin liên hệ của đơn vị phụ trách trong trang quyền riêng tư. Giữ mã yêu cầu để đơn vị phụ trách đối chiếu.

### Steward xử lý hồ sơ

1. Mở `/internal/inquiries`, đăng nhập bằng token steward. Lọc theo trạng thái, quốc gia, ngành, địa bàn hoặc khoảng ngày rồi mở chi tiết.
2. Xem thông tin liên hệ, nội dung, ngữ cảnh địa bàn/kịch bản và lịch sử. Ghi ghi chú nội bộ, cập nhật từ **Mới** sang **Đã liên hệ**, **Đủ điều kiện** hoặc **Đóng** theo nghiệp vụ. Khi đóng, chọn lý do phù hợp như đã xử lý, trùng, ngoài phạm vi hoặc spam. Tải lại hồ sơ nếu có tranh chấp phiên bản.
3. Nếu cần, dùng trợ lý soạn phản hồi và câu hỏi làm rõ. Đọc lại toàn bộ nội dung trước khi sử dụng với nhà đầu tư. Thao tác tạo bản nháp không gửi thư.
4. Với yêu cầu quyền riêng tư đã được xác nhận, mở thao tác ẩn danh, chọn lý do, ghi mã ticket và xác nhận theo giao diện. Kiểm tra hiển thị hồ sơ sau xử lý và audit. Xử lý ẩn danh/hết hạn là thao tác có ảnh hưởng đến dữ liệu, thử trước trên môi trường nghiệm thu.

### Báo cáo thời gian thực và snapshot theo kỳ

1. Đối chiếu danh sách đã lọc, KPI, xu hướng theo ngày/tuần và nhóm quốc gia, ngành, địa bàn. Khoảng báo cáo dùng múi giờ Việt Nam. Công thức `inquiry-funnel-v4` dựa trên sự kiện chuyển trạng thái, vì vậy đóng trực tiếp và chuyển theo từng bước có thể cho các KPI khác nhau.
2. Dùng xuất CSV an toàn từ màn hình inquiry để đối chiếu các trường được phép. Các trường nhận diện và ghi chú nội bộ được giới hạn theo hợp đồng export. Đọc giới hạn số dòng và bộ lọc thực sự áp dụng trước khi dùng file.
3. Trong **Báo cáo**, chọn kỳ và bộ lọc, xem trước, rồi lưu snapshot. Khi cần lấy lại đúng báo cáo đã lưu, mở lịch sử và chọn tải CSV của snapshot. Dữ liệu inquiry thay đổi sau thời điểm tạo không tự cập nhật nội dung snapshot.
4. Đối chiếu hai kỳ bằng các snapshot có bộ lọc nghiệp vụ, múi giờ và phiên bản công thức tương thích. Kỳ có thể khác nhau. Kiểm tra chênh lệch và lý do hệ thống từ chối nếu hai bản khác điều kiện.
5. Nếu cần chỉnh báo cáo đã lưu, mở bản gốc và tạo bản đính chính. Giữ tham chiếu để xem cả hai bản và audit. Các bản có quy tắc hết hạn theo retention.

## 09. Dữ liệu công bố và quy trình kiểm duyệt

### Dữ liệu hành chính, Wave 2 và bản ranh giới

1. Các manifest repo cung cấp nền địa giới và chỉ tiêu có kỳ, chủ sở hữu, độ mới và nguồn. Chạy `bun run db:import` và `bun run db:import:wave2` ở chế độ kiểm tra mặc định. Khi cần cập nhật schema, apply migration trên database đích trước rồi kiểm tra. [Nền hành chính](sprint1-data-foundation.md) · [Danh mục Wave 2](sprint3-wave2.md)
2. Ở môi trường dùng chung, đặt `REQUIRE_RELEASE_APPROVAL=1`. Dùng `--stage` cho gói import. Reviewer mở `/internal/releases`, kiểm tra checksum, phạm vi, phương pháp, giấy phép, dữ liệu lỗi và giới hạn rồi duyệt. Steward khác danh tính mở cùng batch và công bố. Công bố nền hành chính trước khi stage Wave 2. Sau thay đổi, kiểm tra cùng một tỉnh ở bản đồ, hồ sơ và export.
3. Dùng bảng độ phủ/độ mới trên dashboard để nhận diện nguồn quá hạn, giới hạn truy cập hoặc lỗi hình học. Ghi lý do khi ngừng công bố và đối chiếu audit. Chỉ dùng `--publish` trực tiếp cho khởi tạo local nơi cho phép.
4. Với ranh giới, chạy audit và xuất GeoJSON để xác định vùng giao nhau. Bản nền ghim trong repo đã được ghi nhận có 57 cặp chồng lấn, khoảng 8,92 km². Mở gói đối chiếu, rà từng cặp với chủ dữ liệu và xác minh phạm vi 34 tỉnh trước khi nhập bản hiệu chỉnh.

   ```powershell
   bun run db:audit:boundaries
   bun run db:audit:boundaries --review-geojson
   bun run db:audit:boundaries --strict
   bun run db:import:boundaries --file=approved-boundaries.json
   bun run db:import:boundaries --file=approved-boundaries.json --stage
   ```

   Chế độ strict đánh dấu chưa đạt khi còn chồng lấn hoặc hình học lỗi. Với tệp đã duyệt, `--stage` đưa vào quy trình phát hành. CLI có thêm `--apply` cho môi trường được phép công bố trực tiếp. [Audit ranh giới](boundary-overlap-audit.md) · [Biểu mẫu đối soát](uat/phase3-pilot/README.md)

### Thu thập và xác minh khảo sát nhu cầu

1. Chốt ngành, câu hỏi, tỉnh, thời gian, phương pháp, thiết kế mẫu và phân khúc B2C/B2B. Ghi các chiều phân khúc theo địa lý, nhóm khách/tổ chức, hành vi, nhu cầu. Ghi tiêu chí loại phản hồi và giới hạn suy rộng. Giữ chứng từ gốc theo quyền truy cập của đơn vị khảo sát.
2. Tạo CSV thô **đã ẩn danh** từ biểu mẫu pilot. Tổng hợp từng chỉ tiêu. `UNMET_NEEDS_RATE` đo nhu cầu chưa được đáp ứng. Các mã còn lại mô tả kênh mua, khoảng sẵn lòng chi trả, tần suất hoặc tiêu chí nhà cung cấp B2B. Nguồn tự khai và dữ liệu giao dịch có ý nghĩa khác nhau.

   ```powershell
   bun run survey:aggregate --file=raw-responses.csv --indicator=UNMET_NEEDS_RATE --out=aggregates.csv
   ```

3. Steward vào `/internal/surveys`, tạo bản nháp, điền nguồn HTTPS, metadata và khai báo phương pháp/mẫu. Bỏ đánh dấu DEMO khi nhập khảo sát thật. Chọn file hoặc dán CSV/TSV gồm `provinceCode,sampleSize,optionLabel,valuePercent`. Mã tỉnh theo bản công bố, ví dụ `01`. Với `UNMET_NEEDS_RATE`, một dòng mỗi tỉnh. Ghi `0` nếu quan sát thực sự bằng 0%, và giữ tổng cỡ mẫu đúng với nghiên cứu.
4. Kiểm tra bảng xem trước, lưu nháp và mở **Kiểm tra chất lượng**. Xem độ phủ, tỉnh chưa có mẫu, cỡ mẫu, kỳ, nguồn, trạng thái và lý do chưa đủ điều kiện chấm điểm. Khi bản nháp đạt điều kiện công bố, steward bấm **Công bố**.
5. Reviewer đối chiếu hồ sơ gốc, kiểm tra mẫu và quyền công bố, mở báo cáo rồi **Xác minh khảo sát đã công bố** bằng tham chiếu nguồn. Sau đó thử cùng ngành/phân khúc/tỉnh trên `/decision`. Đưa bản về nháp để sửa theo luồng cho phép và xác minh lại sau công bố. [Quy trình thu thập và 5 chỉ tiêu](uat/phase3-pilot/pilot-survey-protocol.md)

### Kiểm duyệt chứng cứ, pháp lý và tác nhân thị trường

| Mục tại `/internal/reviews` | Người chuẩn bị | Người kiểm tra và kết quả |
| --- | --- | --- |
| Chứng cứ địa điểm | Steward nộp mã khu, trường kiểm chứng như diện tích, vùng, điện, nước thải, mức phù hợp ngành hoặc hạ tầng, nguồn HTTPS và ngày xác minh/hết hạn | Reviewer duyệt, từ chối hoặc tái xác minh có ghi chú. Trạng thái đi theo từng chứng cứ. |
| Hồ sơ checklist pháp lý | Chuẩn bị nguồn chính thức, mã văn bản hoặc điều khoản, tài liệu đối chiếu và kết luận của chuyên gia nếu có | Reviewer ghi tình trạng văn bản và mức rà soát của yêu cầu, ghi chú và ngày xem lại. Chỉ dùng nhãn đã được tư vấn xác minh khi có hồ sơ tương ứng. |
| Tác nhân thị trường | Steward tạo bản nháp theo ngành/phạm vi, loại tác nhân, tên, nguồn công khai, căn cứ sử dụng lại và thông tin rà soát | Reviewer kiểm tra, xác minh, từ chối hoặc thu hồi theo trạng thái. Các mục đủ điều kiện mới hiển thị cho nhà đầu tư. |

### Nguồn ngập và các tập bổ sung

- Nguồn ngập cần đa giác vùng phủ, vùng nguy cơ theo độ sâu, chu kỳ lặp, kỳ, độ phân giải, giấy phép và tham chiếu phê duyệt. Chạy `bun run db:seed:flood --file=approved-flood.json` để xem trước, rồi thêm `--apply` cho hồ sơ được duyệt. Dữ liệu demo chỉ dùng ở database thử nghiệm qua `bun run db:seed:flood`.
- `bun run db:seed:legal` nạp danh mục tham chiếu pháp lý và ưu đãi theo bộ tích hợp. `bun run fx:import` và `bun run pxweb:stage` phục vụ nạp tỷ giá hoặc chuẩn bị dữ liệu thống kê PXWeb cho đội vận hành. Kiểm tra nguồn, kỳ, đơn vị, điều khoản và tham số của script trước khi áp dụng.
- Tệp tham chiếu KCN và danh mục lô có vòng đời khác nhau. Để công bố lô thật, đăng ký khu thật và dùng cổng duyệt ở phần 07. [Từ điển dữ liệu](data-dictionary.md) · [Runbook phát hành](sprint4-release-runbook.md)

## 10. Trợ lý AI

| Chức năng đang có | Thao tác | Khi dịch vụ mô hình thiếu hoặc lỗi |
| --- | --- | --- |
| **Copilot nhà đầu tư** | Mở nút chat ở góc màn hình, hỏi về địa bàn, thị trường, ngành, hạ tầng hoặc bước chuẩn bị. Hỏi tiếp trong hội thoại. Mở nguồn và kiểm tra kỳ của kết quả | Dùng câu trả lời theo quy tắc dựa trên bằng chứng có sẵn. Khách chưa đăng nhập mặc định ở chế độ này. |
| **Tìm mặt bằng bằng câu tự nhiên** | Tại `/parcels`, mô tả loại lô, tỉnh, ngưỡng diện tích, hạn bàn giao hoặc tiêu chí ngập. Đọc bộ lọc được hiểu, ứng viên và trường chưa rõ | Bộ phân tích theo quy tắc vẫn dùng được. Các kết quả dựa trên danh mục ECOM và phụ thuộc độ phủ của danh mục. |
| **Trích xuất PDF** | Tại `/internal/portal`, chọn hồ sơ KCN hoặc văn bản pháp lý, chọn PDF tối đa 20 MiB và nhập mã khu nếu form yêu cầu. Xem trang, trích dẫn và giá trị bị loại. Sau khi đối chiếu, một người xác nhận và người có quyền theo quy trình áp dụng | Báo thiếu cấu hình, thiếu quyền hoặc lỗi dịch vụ. Bản nháp cần kiểm chứng trước khi áp dụng. |
| **Tóm tắt RFI** | Mở tab **RFI** của dự án, chọn yêu cầu và so bản tóm tắt với câu trả lời của từng ứng viên | Có chế độ tổng hợp theo quy tắc. Kết quả chỉ sử dụng câu trả lời có trong RFI. |
| **Soạn phản hồi inquiry** | Steward mở chi tiết yêu cầu, tạo bản nháp và xem các câu hỏi làm rõ | Có bản nháp theo quy tắc. Gửi thư là bước do người vận hành thực hiện. |

### Bật nhà cung cấp trong backend ECOM

1. Cấp `ANTHROPIC_API_KEY` hoặc loại chứng thực Anthropic được code hỗ trợ qua `ANTHROPIC_AUTH_TOKEN` tại máy chủ. Lưu trong secret manager hoặc `.env` bỏ qua bởi Git. Khởi động lại web sau khi cập nhật.
2. Code cho phép đổi model theo tác vụ qua `ECOM_AI_SCREENING_MODEL`, `ECOM_AI_EXTRACTION_MODEL`, `ECOM_AI_RFI_MODEL`, `ECOM_AI_CHAT_MODEL`, `ECOM_AI_INQUIRY_MODEL`. Thứ tự là biến của tác vụ, `ECOM_AI_MODEL`, rồi mặc định trong source. Với Compose, kiểm tra biến nào được truyền trong `environment`; đưa các biến tùy chỉnh cần dùng vào cấu hình dịch vụ khi triển khai.
3. Giữ `ECOM_PUBLIC_AI_CHAT=0` nếu chỉ muốn người đăng nhập đủ điều kiện dùng mô hình. Bật `1` khi đã có hạn mức và chấp thuận cho khách công khai gọi mô hình. Trường hợp chưa cấu hình chứng thực vẫn chạy luồng quy tắc khi chức năng hỗ trợ.
4. Chạy `bun run ops:readiness` để kiểm tra cấu hình. Với tài khoản được phép thử có chi phí, chạy thêm `--probe` để kiểm tra tìm kiếm và đọc PDF mẫu. Chỉ gửi tài liệu được phép chuyển cho nhà cung cấp. Kiểm tra câu trả lời khi thiếu nguồn và đối chiếu số trang hoặc bộ lọc với dữ liệu gốc.

Để dùng **xKiro cho Copilot nhà đầu tư**, đặt `ECOM_AI_CHAT_PROVIDER=xkiro` và `XKIRO_API_KEY` tại máy chủ. Dùng `XKIRO_CHAT_MODEL` để đổi model mặc định `deepseek/deepseek-v4.1-flash`. Khởi động lại web sau khi đổi. Các tác vụ AI khác vẫn dùng Anthropic. Giữ `ECOM_PUBLIC_AI_CHAT=0` và chỉ bật cho QA trên loopback và không đưa cấu hình hoặc khóa vào Git.

Ở bản này, ứng dụng triển khai Anthropic cho các tác vụ AI, riêng chat có thể tùy chọn xKiro như trên. OpenAI và Ollama cần tích hợp nhà cung cấp riêng. Việc đăng nhập Codex Desktop hoặc CLI dùng cho công cụ phát triển, còn backend ECOM đọc cấu hình của quá trình chạy ứng dụng. [Mã cấu hình AI](../src/features/ai/client.ts) · [Checklist kiểm chứng](uat/operational-readiness.md)

## 11. Cài đặt vận hành và xử lý sự cố

### Nhóm cấu hình lúc triển khai

| Nhóm | Biến và cách dùng |
| --- | --- |
| PostgreSQL | `DATABASE_URL`, `POSTGRES_PASSWORD`. Cổng local mặc định `55432`, user/database `market_entry`. Nếu app chạy trong Docker cùng database, cấu hình `ECOM_CONTAINER_DATABASE_URL` với địa chỉ `db:5432`. Staging dùng Managed PostGIS với TLS xác minh và role theo chức năng. |
| Quyền operator | `ECOM_OPERATORS`, `ECOM_REQUIRE_NAMED_OPERATORS=1`, `ECOM_SESSION_SECRET`. Dùng reviewer và steward khác định danh, theo dõi expiry, quay vòng và thu hồi. Token reviewer/steward tạo bởi setup dùng cho local theo chế độ được phép. |
| Ingress, hạn mức, widget | `ECOM_TRUSTED_PROXY_TOKEN` và `ECOM_QUOTA_HMAC_KEY` ở server; `ECOM_EMBED_SECRET` và danh sách origin nếu dùng nhúng. `ECOM_ALLOW_DIRECT_INGRESS=1` dành cho loopback/CI. Production công khai đi qua reverse proxy được cấu hình. |
| WeMap | `NEXT_PUBLIC_WEMAP_TOKEN` dùng khi khởi tạo chức năng phía trình duyệt. Hạn chế origin/referrer cho key trình duyệt. `WEMAP_MAP_TOKEN` dùng khi tải style/tile phía máy chủ, `WEMAP_SERVER_TOKEN` cho định tuyến. Kiểm tra hiển thị bản đồ và tính tuyến riêng. |
| Valhalla | `ECOM_VALHALLA_URL` cho vùng thời gian ở `/site-visit`, `ECOM_VALHALLA_TOKEN` nếu gateway cần xác thực. Chỉ bật `ECOM_VALHALLA_LIVE_TRAFFIC=1` khi có nguồn trực tiếp đã xác nhận phạm vi. `ISOCHRONE_URL` dùng cho luồng vùng tiếp cận và thời gian vận tải ở Phân tích dự án. |
| Email và đăng nhập portal | `ECOM_MAIL_TRANSPORT=log\|disabled\|resend`, `RESEND_API_KEY`, `ECOM_MAIL_FROM`. Cho cảnh báo steward, đặt `ECOM_STEWARD_NOTIFY_EMAIL`. Cho email dự án, đặt `ECOM_PROJECT_EMAIL_ORIGIN` là origin HTTPS. Những người tham gia dùng đúng địa chỉ đã đăng ký/mời. |
| Quyền riêng tư | `INQUIRY_PRIVACY_CONTROLLER` và `INQUIRY_PRIVACY_EMAIL` là tên và liên hệ của đơn vị phụ trách. Điền trước khi mở nhận inquiry production. Kiểm tra nội dung trang `/privacy/inquiries`. |
| AI | Cấu hình tại phần 10. Luồng tìm kiếm và chat có đường chạy theo quy tắc, còn upload PDF cần dịch vụ mô hình. |

Lấy cấu trúc từ [`.env.example`](../.env.example). Tách secret và dữ liệu nội bộ khỏi Git, CSV bàn giao, ảnh chụp và log. Khi từ PowerShell truyền biến vào Compose, kiểm tra cấu hình bằng `docker compose config --quiet` để chỉ xác nhận cú pháp. Mẫu `ECOM_OPERATORS` dưới đây dùng giá trị giả. Khi cấp thật, tạo token base64url riêng cho từng người.

```text
ECOM_OPERATORS=[{"id":"steward-demo","role":"steward","token":"<token riêng>"},{"id":"reviewer-demo","role":"reviewer","token":"<token riêng>"}]
```

### Vận hành định kỳ

1. **Phát hành ứng dụng.** Dùng migration, kiểm tra catalog, build standalone hoặc image production. Các profile Compose cục bộ gồm `app`, `dev`, `retention`, `mail` và `routing`. Với staging, dùng cấu hình riêng, Managed PostGIS, role tối thiểu, reverse proxy và bí mật từ secret manager. Chạy `bun run ops:staging:preflight --strict` trước triển khai. [Runbook staging](uat/phase4-staging/staging-deployment-runbook.md)
2. **Mail và giám sát dự án.** Với Compose local được cấu hình gửi thật, dùng `docker compose --profile mail up -d --build mail project-monitors`. `bun run monitors:run` tạo thông báo theo dữ liệu được quét. `bun run mail:flush --dry-run` chỉ xem hàng chờ. Khi đã duyệt địa chỉ và bật transport, tác vụ scheduler chuyển thư qua provider. Thử opt-in, nhận thư trong hộp thư QA được phép, opt-out và thu hồi quyền.
3. **Dọn dữ liệu hết hạn.** Chạy `bun run db:cleanup:inquiries` để xem số lượng trước. Khi đã duyệt và có sao lưu, dùng `--apply` theo runbook. Scheduler retention chạy định kỳ. Dùng `bun run db:retention:monitor` để đối chiếu lần chạy thành công, lỗi và tác vụ chạy quá lâu. Snapshot đính chính đang được giữ có thể cần giữ lại bản gốc.
4. **Quan sát vận hành.** Mở `/internal/observability` bằng phiên operator hợp lệ. Chọn cửa sổ 1, 6, 12 hoặc 24 giờ. Kiểm tra lưu lượng, P50/P95, lỗi 5xx, giới hạn 429, số lần dùng dữ liệu dự phòng và từng chặng hành trình. Dùng `bun run bench:journey --origin=https://staging.example.vn --rounds=5 --strict` trên môi trường kiểm thử được phép để đo ngân sách hiệu năng. [Runbook quan sát](phase-9-production-observability-runbook.md)
5. **Cập nhật và phục hồi.** Trước migration dữ liệu thật, kiểm tra người phụ trách, sao lưu và phương án quay lại. Với runtime role riêng, áp dụng quyền sau migration theo [grants.sql](../database/roles/grants.sql). Sau đổi image, kiểm tra `/api/health`, trang chính và CSS; đối chiếu kết quả dữ liệu với bản trước khi mở lại cho người dùng.

### Khắc phục nhanh

| Triệu chứng | Kiểm tra và xử lý |
| --- | --- |
| Bun không có trong PowerShell | Mở terminal mới, kiểm tra `Get-Command bun`. Nếu cài mặc định trên Windows, kiểm tra `$env:USERPROFILE\.bun\bin\bun.exe`. |
| Docker báo lỗi pipe hoặc HTTP 500 từ engine | Mở Docker Desktop, chờ Linux Engine sẵn sàng, chạy `docker info --format "{{.OSType}}"` rồi `docker compose up -d db`. |
| PostgreSQL báo `ECONNREFUSED` hoặc `28P01` | Đối chiếu host/cổng với `docker compose ps db`. Với `28P01`, dùng lại mật khẩu tương ứng volume đang có, cập nhật chuỗi kết nối cục bộ và kiểm tra lại. Giữ volume dữ liệu. |
| Trang chạy nhưng giao diện chỉ có HTML | Kiểm tra đúng cổng, tab Network với `/_next/static/*.css` hoặc các asset tương ứng. Dừng đúng tiến trình web cũ, chạy lại build và `bun run start` sau khi build xong. |
| Bản đồ hiện ranh giới nhưng thiếu nền hoặc tuyến | Kiểm tra catalog qua `db:check`, sau đó kiểm tra riêng quyền style/tile, geocoder và routing của WeMap. Đọc nhãn ước tính trong khảo sát thay cho tuyến từ provider khi tuyến thật thiếu. |
| Bảng trống hoặc nút chấm điểm khóa | Xem bộ lọc, kỳ, vùng, trạng thái công bố, nguồn và lý do trong báo cáo chất lượng. Với mẫu khảo sát hoặc bản pilot, giữ đúng nhãn khi bàn giao. |
| Không nhận được link email hoặc thông báo | Kiểm tra tài khoản đã mời, miền email, spam, transport và hàng chờ. `log` là chế độ ghi log cục bộ. Chạy thử qua provider được cấp phép. |
| AI chỉ trả kết quả theo quy tắc | Kiểm tra chứng thực, model, quyền login và `ECOM_PUBLIC_AI_CHAT`. Phân biệt kết quả theo quy tắc với probe kết nối Anthropic. |
| `409`, thao tác duyệt bị từ chối | Đọc trạng thái bản ghi, cập nhật lại màn hình để lấy phiên bản gần nhất, rồi đối chiếu vai trò và quy tắc hai người. |
| `429` hoặc `503` | Xem `Retry-After` nếu có, đợi hạn mức, kiểm tra dashboard, cấu hình proxy và trạng thái nhà cung cấp. |

## 12. Kiểm thử và nghiệm thu

### Kiểm tra kỹ thuật

```powershell
bun install --frozen-lockfile
bun run typecheck
bun run lint
bun run format:check
bun run test
```

Để kiểm tra cùng PostgreSQL thật và trình duyệt, chuẩn bị database **riêng cho QA** rồi migrate, nạp dữ liệu nền và các bộ demo cần dùng. Dùng `bun run test:db` cho tích hợp và `bun run test:e2e` với Chromium, URL QA và token QA theo README. Cổng phát hành CI bổ sung kiểm tra migration, build, smoke test và container. Không trỏ các bài tích hợp có ghi hoặc xóa dữ liệu vào môi trường nghiệp vụ. [Cách chạy kiểm thử](../README.md#kiểm-thử) · [Workflow phát hành](../.github/workflows/release-checks.yml)

### Ca nghiệm thu theo nghiệp vụ

| Người nghiệm thu | Ca tối thiểu và đầu ra cần lưu |
| --- | --- |
| Nhà đầu tư mới | Chọn tỉnh, lọc đồng thời, xem hồ sơ và xu hướng, so sánh tỉnh/vùng rồi xuất dữ liệu có nguồn. Lặp lại ở kích thước điện thoại và bằng bàn phím. |
| Nhóm nghiên cứu | Nạp khảo sát đã ẩn danh, steward công bố, reviewer xác minh. Kiểm tra một ca đủ điều kiện và một ca thiếu mẫu hoặc lệch kỳ. Lưu trạng thái điểm, dữ liệu và hồ sơ bốn lớp. |
| Nhóm chọn địa điểm | Tạo dự án, mời viewer và editor, nhập CSV có dòng lỗi/trùng, mở phân tích và khảo sát hiện trường, đồng bộ ảnh, gửi RFI, chia sẻ memo và thu hồi. Kiểm tra viewer ở luồng chỉnh sửa. |
| Chủ khu và steward | Đăng ký khu có hồ sơ nguồn, đối tác nộp lô, hai người khác nhau duyệt. Kiểm tra lô ngoài khu bị loại và dữ liệu demo không thay hồ sơ đã xác nhận. |
| Chủ dữ liệu GIS | Đối chiếu ranh giới và nguồn, thử điểm nằm trong một tỉnh và điểm chồng lấn. Kiểm tra vùng ngập đủ phủ, thiếu phủ và demo. Lưu kết quả đối soát với giấy phép và version. |
| Steward inquiry | Gửi và tra cứu từ góc nhìn khách, cập nhật trạng thái kể cả đóng trực tiếp, lưu audit, xuất snapshot, so sánh hai kỳ, tạo đính chính và thử ẩn danh bằng dữ liệu QA. |
| Vận hành dịch vụ | Đo thời gian tải trang và từng chặng, probe tuyến WeMap, vùng Valhalla, AI và gửi thư trong phạm vi đã duyệt. Kiểm tra luồng dự phòng, riêng bản mô hình và dữ liệu giao thông trực tiếp. |
| Chủ sản phẩm và pháp chế | Đối chiếu phiên bản pháp lý, hồ sơ đồng thuận, ngày ký duyệt, bản ghi UAT và quyết định cho phép triển khai. Lưu riêng người ký cho từng hạng mục. |

### Phân biệt mức sẵn sàng

| Hạng mục | Cần xác nhận tại môi trường đích |
| --- | --- |
| Khảo sát và chấm điểm chính thức | Repo có luồng nhập, duyệt và từ chối khi thiếu điều kiện. Phiên bản dữ liệu kèm repo chưa chứng minh có khảo sát thực địa theo phân khúc đủ điều kiện. |
| Ranh giới | Số 57 cặp là của bản nền đã kiểm định. Dùng `db:audit:boundaries` để biết bản dữ liệu hiện được công bố và tình trạng trên môi trường mới. |
| Mặt bằng, ngập | Dữ liệu demo hiện diện trong repo để kiểm thử. Đếm riêng bản đã có phê duyệt, ngày xác nhận và nguồn trên đích. |
| WeMap, traffic, AI và email | Có mã nguồn và cấu hình. Khả năng chạy thực tế phụ thuộc chứng thực, hạn mức, loại dữ liệu cung cấp, cho phép gửi tài liệu và xác nhận giao thư. |
| Pháp lý, UAT | Hồ sơ ký xác nhận của chuyên gia, chủ dữ liệu và người dùng pilot là bằng chứng nghiệm thu thực tế. |

Đợt rà soát tài liệu chạy `bun run test` với **569 ca đạt, 64 ca bỏ qua, 0 ca lỗi**. Kiểm tra PostgreSQL cục bộ trả `ECONNREFUSED` tại cổng `55432`, còn Docker Engine trả HTTP 500. Các ca PostgreSQL, trình duyệt và provider live cần chạy lại khi môi trường sẵn sàng. [Ma trận nghiệm thu](acceptance-matrix.md) · [Bộ biên bản staging](uat/phase4-staging/README.md)

## 13. Danh mục trang và API

Các giá trị giữa `< >` là mã do hệ thống tạo. Tra đúng bản ghi từ giao diện để lấy mã.

| Trang | Mục đích |
| --- | --- |
| `/` | Bản đồ, lớp, tìm kiếm, hồ sơ, so sánh, shortlist, vùng tự chọn |
| `/decision` | Kịch bản ngành, bằng chứng, scoring, mô phỏng, xuất hồ sơ |
| `/site-visit` | Khảo sát địa điểm, tuyến, hạ tầng và vùng thời gian |
| `/parcels` | Danh mục lô, lọc và tìm mặt bằng bằng câu tự nhiên |
| `/inventory` | Danh mục tham chiếu mặt bằng |
| `/inventory/<listingId>` | Chi tiết, nguồn và thao tác lưu một mặt bằng |
| `/investor-guide` | Lộ trình và checklist chuẩn bị đầu tư |
| `/inquiries/status` | Tra cứu yêu cầu bằng mã và email |
| `/privacy/inquiries` | Thông báo xử lý dữ liệu inquiry |
| `/portal` | Xin link đăng nhập và vào cổng |
| `/portal/verify` | Hoàn tất đăng nhập từ liên kết email |
| `/partner` | Cổng đối tác, cập nhật KCN và trả lời RFI |
| `/projects` | Danh sách và tạo dự án |
| `/projects/<projectId>` | Không gian nghiệp vụ dự án và 8 tab |
| `/projects/join` | Nhận lời mời theo token của cơ chế truy cập cũ |
| `/field/<projectId>` | Checklist, ảnh GPS và hàng đợi đồng bộ hiện trường |
| `/rfi/<token>` | Trả lời RFI theo liên kết |
| `/memo/<token>` | Mở hồ sơ chia sẻ bằng mật khẩu |
| `/embed/map` | Widget bản đồ nhúng |
| `/internal/inquiries` | Inquiry, bản nháp phản hồi và báo cáo steward |
| `/internal/releases` | Độ phủ, độ mới, duyệt và công bố dữ liệu |
| `/internal/surveys` | Nhập, kiểm tra chất lượng, công bố và xác minh khảo sát |
| `/internal/reviews` | Rà soát chứng cứ, pháp lý và tác nhân thị trường |
| `/internal/portal` | Tổ chức, duyệt đối tác, khóa tích hợp và bản nháp PDF |
| `/internal/observability` | Chỉ số API, hạn mức và hiệu năng hành trình |

Code và hợp đồng bao phủ **90 đường dẫn API**. Dùng bảng tra cứu nhóm dưới đây để tìm đúng đường dẫn. [OpenAPI đầy đủ](openapi.yaml)

| Nhóm | Endpoint đại diện và phạm vi |
| --- | --- |
| Bản đồ và địa bàn | `/api/map/provinces`, `/api/map/layers`, `/api/geographies`, `/api/geographies/compare`, `/api/geographies/export` |
| Kịch bản và dữ liệu ngành | `/api/decision/evidence`, `/api/decision/incentives`, `/api/decision/market-actors`, `/api/decision/snapshots`, `/api/opportunities`, `/api/fx` |
| Địa điểm, mạng đường và ngập | `/api/parcels`, `/api/flood/*`, `/api/site-visit/*`, các API proximity, road-route, isochrone và freight-times trong `/api/map/*` |
| Dự án và tài liệu | `/api/projects/*`, `/api/rfi-responses/*`, `/api/memo/*` |
| Cổng đăng nhập và đối tác | `/api/portal/*`, `/api/partner/*`, `/api/v1/partner/*` |
| Inquiry và quản trị | `/api/inquiries`, `/api/inquiries/status`, `/api/internal/*` |
| AI công khai | `/api/ai/chat`, `/api/ai/screen`; AI nội bộ theo `/api/internal/*` và luồng RFI trong dự án |
| Vận hành | `/api/health`, `/api/observability/journey`, `/api/internal/observability` |

### Điểm tra cứu cho người bảo trì

| Thành phần | Vị trí | Dùng để đối chiếu |
| --- | --- | --- |
| Trang và API Next.js | [src/app](../src/app) | Đường dẫn, quyền ở cửa API, kiểu input/output và điều kiện hiển thị |
| Nghiệp vụ theo tính năng | [src/features](../src/features) | Thành phần UI, logic chấm điểm, kiểm duyệt, xuất file và truy vấn PostgreSQL |
| Dữ liệu và phiên bản schema | [src/db/schema.ts](../src/db/schema.ts) · [drizzle](../drizzle) · [data](../data) | Quan hệ, migration, manifest dữ liệu công bố, dữ liệu mẫu |
| Giới hạn và dữ liệu trả về | [OpenAPI](openapi.yaml) · [Từ điển dữ liệu](data-dictionary.md) | Scope, lỗi, kỳ, đơn vị, provenance, trạng thái và quy tắc chia sẻ |
| Bằng chứng kiểm thử | [tests](../tests) · [Ma trận nghiệm thu](acceptance-matrix.md) | Test công thức, API, tích hợp database và hành trình trình duyệt |

Khi thay đổi một nghiệp vụ, cập nhật mục tương ứng trong hướng dẫn, hợp đồng API nếu có, và bằng chứng kiểm thử. Nếu các tài liệu cũ ghi số tính năng khác, đối chiếu đường dẫn, quyền và schema với commit đang triển khai.
