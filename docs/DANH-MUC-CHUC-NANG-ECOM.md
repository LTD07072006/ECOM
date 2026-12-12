# Danh mục chức năng ECOM

**Tài liệu lịch sử:** đối chiếu `main` tại `37f00f4` (05/12/2026). Danh mục bên dưới mô tả cả những trang và API đã gỡ. Xem [README](../README.md) để biết các tính năng đang phục vụ.

Danh mục này ghi chức năng ứng dụng, API và công cụ vận hành hiện diện trong mã nguồn. Cột điều kiện cho biết khi nào có thể dùng chức năng với dữ liệu thật. Xem thao tác từng bước tại [Hướng dẫn ECOM từ A đến Z](HUONG-DAN-ECOM-A-Z.md).

## 1. Bản đồ và tra cứu địa bàn

**Điểm vào** `/` · Khách công khai.

| Chức năng | Phạm vi và điều kiện |
| --- | --- |
| Bản đồ Việt Nam tương tác | Phóng to, thu nhỏ, di chuyển và chọn tỉnh. Có danh sách tỉnh và ô tìm kiếm để điều hướng bằng bàn phím. |
| Ranh giới hành chính | Hiển thị 34 đơn vị cấp tỉnh của bản nền đã công bố, kèm nguồn và giấy phép. |
| Tìm địa bàn | Tìm theo tên, tên không dấu, bí danh hoặc mã hành chính. API hỗ trợ điều kiện cấp địa bàn và chỉ tiêu. |
| Bản đồ tô màu chỉ tiêu | Hiển thị giá trị theo tỉnh và chú giải. Cho phép chuyển về chế độ chỉ xem ranh giới. |
| Nhóm chỉ tiêu vĩ mô | Dân số, GRDP, tăng trưởng, bán lẻ, FDI, doanh nghiệp, lực lượng lao động và nhân lực theo phạm vi quan sát đã nạp. |
| Chọn kỳ, nguồn và bản dữ liệu | Chọn nguồn hoặc kỳ có trong danh mục và xem kỳ, đơn vị, phương pháp, độ phủ, chất lượng và giấy phép của giá trị. |
| Bộ lọc theo ngưỡng | Lọc khoảng min/max, kết hợp nhiều tiêu chí và hiển thị trường hợp thiếu dữ liệu hoặc không đạt. |
| Lớp hạ tầng | Bật các điểm hạ tầng có trong bộ công bố, gồm sân bay, cảng và các điểm tham chiếu phù hợp với lớp đang xem. |
| Xu hướng theo thời gian | Xem nhiều kỳ của chỉ tiêu, giữ điều kiện tương thích và ghi nguồn ở từng kỳ. |
| Điểm bán lẻ và đối thủ thí điểm | Xem điểm bán của lớp pilot, mở địa điểm khảo sát khi có liên kết. Độ phủ giới hạn theo nguồn pilot. |
| Chia sẻ góc nhìn bản đồ | Khôi phục lớp, bộ lọc, địa bàn hoặc lựa chọn so sánh từ URL được chia sẻ. |
| Giao diện Việt và Anh | Đổi ngôn ngữ, lưu lựa chọn, định dạng ngày và số theo ngôn ngữ. Có đường chuyển nhanh tới nội dung chính. |

## 2. Hồ sơ địa phương, shortlist và vùng tự chọn

**Điểm vào** `/` · Khách công khai.

| Chức năng | Phạm vi và điều kiện |
| --- | --- |
| Hồ sơ đầu tư địa phương | Xem dữ liệu kinh tế, thị trường, đầu tư, doanh nghiệp, lao động và danh mục KCN theo tỉnh. |
| Tra nguồn đến từng giá trị | Xem nguồn, kỳ, chất lượng, phiên bản, phương pháp, điều kiện truy cập và lý do thiếu dữ liệu khi có. |
| Xem địa bàn bên trong tỉnh | Duyệt địa bàn dưới cấp tỉnh; hiển thị ranh giới chi tiết khi có bộ công bố tương ứng. |
| Thông số hạ tầng KCN | Xem thông số như điện, nước, xử lý nước thải, diện tích hoặc nguồn tham chiếu khi có. |
| Kết nối đường bộ từ hồ sơ | Xem ước tính tuyến giữa địa điểm và điểm hạ tầng; đọc nhãn phương án thay thế và nguồn. |
| Hiển thị tương đương ngoại tệ | Đọc quy đổi từ tỷ giá có kỳ và nguồn, nơi màn hình hỗ trợ. |
| Shortlist địa bàn | Lưu và bỏ lưu địa bàn trên trình duyệt, chuyển lựa chọn qua luồng so sánh hoặc nghiên cứu ngành. |
| So sánh 2–3 địa bàn | Đối chiếu từng chỉ tiêu, chênh lệch và lý do loại hàng lệch kỳ, đơn vị, phạm vi hoặc nguồn. |
| Xuất dữ liệu địa bàn | Tải JSON/CSV kèm dữ liệu và nguồn để đối soát. |
| Tạo vùng A và B | Tập hợp tối đa 10 tỉnh mỗi vùng bằng bản đồ, danh sách hoặc tìm kiếm. |
| Tổng hợp và so sánh vùng | Tính dân số, lực lượng lao động, chênh lệch và độ phủ trên các tập phù hợp. |
| Lưu và xuất so sánh vùng | Lưu/mở lại trên thiết bị, chia sẻ URL, tải CSV/JSON hoặc in và lưu PDF. |

## 3. Nghiên cứu ngành và hỗ trợ quyết định

**Điểm vào** `/decision`, `/investor-guide` · Khách công khai.

| Chức năng | Phạm vi và điều kiện |
| --- | --- |
| Kịch bản theo 7 ngành | Bán lẻ, sản xuất, logistics, doanh nghiệp, trung tâm dữ liệu & AI, bán dẫn & CNC, nông nghiệp CNC & chuỗi lạnh. |
| Hồ sơ giả thuyết nghiên cứu | Ghi nhóm khách mục tiêu, giả thuyết và tiêu chí để xác định phạm vi so sánh. |
| Sàng lọc KCN | Lọc theo ngành, diện tích, loại hạ tầng lân cận và vùng lương; hiển thị thông tin còn thiếu. |
| Bộ lọc tỉnh theo ngành | Lọc theo ngưỡng của bộ chỉ tiêu, điều kiện gần hạ tầng hoặc nạp tỉnh từ shortlist. |
| So sánh và chọn tỉnh mốc | Đọc bảng chỉ tiêu, chênh lệch tuyệt đối, phần trăm và nguồn quan sát. |
| Biểu đồ so sánh | Xem cột nhóm, định vị hai trục hoặc radar tùy kịch bản và chỉ tiêu đủ dữ liệu. |
| Bằng chứng nhu cầu B2C/B2B | Xem khảo sát đã công bố, nhóm khách, cỡ mẫu, kỳ, phương pháp, nguồn và trạng thái xác minh. |
| Biểu đồ phân bố khảo sát | Xem chênh lệch giữa các địa bàn và giá trị khảo sát khi có số liệu cho câu hỏi đang xem. |
| Ghi nguồn khảo sát tham khảo | Bổ sung thông tin đã biết vào kịch bản để bàn giao nghiên cứu. Quy trình xác minh thuộc khu nội bộ. |
| Điểm đầu tư B-Lite | Tính theo trọng số và bằng chứng đủ điều kiện. Hiển thị tiêu chí chưa đạt khi chưa thể tính điểm chính thức. |
| What-if và độ nhạy | Thử thay trọng số, xem đóng góp và thay đổi thứ hạng; kết quả mang nhãn tham khảo. |
| Bộ tiêu chí ngành chuyên biệt | Gợi ý tiêu chí cần xác minh theo ngành, gồm dữ liệu trung tâm dữ liệu, bán dẫn/CNC và nông nghiệp công nghệ cao/chuỗi lạnh. |
| Mô phỏng CAPEX/OPEX | So sánh cấu phần đầu tư và vận hành theo giả định người dùng nhập. |
| Cơ hội đầu tư, ưu đãi và liên hệ IPA | Tra cứu theo phạm vi công bố và nguồn. Kết quả phụ thuộc dữ liệu phù hợp từng ngành và tỉnh. |
| Danh mục tác nhân thị trường | Tra cứu các tác nhân đã xác minh theo ngành/địa bàn, kèm nguồn và ngày rà soát. |
| Checklist pháp lý | Xem văn bản, yêu cầu chuẩn bị và tình trạng rà soát; kết luận pháp lý cần chuyên gia/cơ quan có thẩm quyền. |
| Lộ trình đầu tư | Xem các bước cho sản xuất trong KCN, sản xuất ngoài KCN, logistics hoặc bán lẻ; theo dõi tiến độ trên trình duyệt. |
| Kịch bản Demo BTL | Nạp nhanh ba tỉnh và các điểm trình diễn từ bản đồ đến truy vết kết quả. |
| Xuất kịch bản và Executive Brief | Tải JSON/CSV của kịch bản, Markdown của bản tóm tắt hoặc bản in A4. |
| Hồ sơ gia nhập thị trường bốn lớp | Xuất Markdown/JSON cho chỉ tiêu thứ cấp, bằng chứng nhu cầu và điểm, cạnh tranh, pháp lý và ưu đãi. |
| Lưu/đọc snapshot kịch bản qua API | Hợp đồng riêng tại `/api/decision/snapshots`, khác snapshot hồ sơ dự án và snapshot báo cáo inquiry. |

## 4. Mặt bằng, khảo sát địa điểm và logistics

**Điểm vào** `/parcels`, `/inventory`, `/inventory/<listingId>`, `/site-visit` · Khách công khai; lưu vào dự án cần quyền chỉnh sửa.

| Chức năng | Phạm vi và điều kiện |
| --- | --- |
| Danh mục lô công nghiệp | Xem lô đất, nhà xưởng, kho. Lọc theo mã tỉnh, diện tích, trạng thái thuê và hạn bàn giao. |
| Bản đồ ranh giới lô | Chọn lô từ bảng hoặc bản đồ, xem loại lô, diện tích, tình trạng, ngày xác nhận và nhãn demo. |
| Danh mục mặt bằng tham chiếu | Mở trang từng mặt bằng, xem nguồn và so sánh tối đa ba bản ghi. |
| Lưu lô hoặc mặt bằng vào dự án | Thêm vào tập ứng viên dự án có quyền chỉnh sửa. |
| Tìm và ghim ứng viên khảo sát | Chọn từ tìm kiếm địa chỉ khi WeMap hỗ trợ, nhập tọa độ hoặc đặt ghim trên bản đồ. |
| Đọc ngữ cảnh quanh vị trí | Xem các điểm hạ tầng lân cận và lọc theo loại. |
| Định tuyến và bằng chứng tuyến | Tính quãng đường/thời gian theo đích công bố. Ghi nguồn, ngày tính và nhãn ước tính khi không có tuyến trực tiếp. |
| Ma trận tới cùng đích | So sánh tối đa 3 ứng viên đến cùng đích và đọc kết quả theo từng hàng. |
| Mạng kết nối nhiều đích | Tính tới tập điểm logistics và làm nổi bật lựa chọn tương ứng trên bản đồ. |
| Lộ trình tối đa 5 điểm dừng | Thêm, bỏ, đổi thứ tự điểm; tính chặng, tổng hợp và tạo liên kết chia sẻ. |
| Vùng tiếp cận 10/20/30 phút | Vẽ vùng theo mạng đường Valhalla được cấu hình. Đếm hạ tầng, điểm bán và các điểm được đánh dấu là đối thủ. |
| Vận tốc mô hình và nguồn giao thông | Ghi rõ chế độ dùng vận tốc mô hình, nguồn giao thông có sẵn hoặc không khả dụng. Dữ liệu giao thông trực tiếp cần feed phù hợp. |
| Sàng lọc ngập theo vị trí, lô hoặc tuyến | Xem mức phủ, độ sâu, lớp nguy cơ, kỳ, chu kỳ lặp, độ phân giải, nguồn và nhãn mô phỏng. |

## 5. Tài khoản và dự án chọn địa điểm

**Điểm vào** `/portal`, `/portal/verify`, `/projects`, `/projects/<projectId>`, `/projects/join` · Tài khoản portal hoặc operator theo nghiệp vụ.

| Chức năng | Phạm vi và điều kiện |
| --- | --- |
| Đăng nhập qua email | Gửi liên kết dùng một lần cho tài khoản có quyền, xác minh phiên và hỗ trợ đăng xuất. |
| Danh sách dự án | Xem và mở các dự án được cấp quyền. |
| Tạo và cập nhật hồ sơ | Đặt tên, chọn ngành, tỉnh mục tiêu, ngân sách và diện tích cần tìm. |
| Phân quyền dự án | Owner, editor, viewer. Owner thêm thành viên và thu hồi quyền; editor quản lý nội dung được cấp. |
| Nhận lời mời cũ qua liên kết | Chấp nhận token của cơ chế truy cập dự án cũ tại `/projects/join`; quản lý thành viên hiện hành nằm trong tab Thành viên. |
| Xóa dự án | Owner thực hiện thao tác xóa theo quyền hệ thống. |
| Ứng viên thủ công | Thêm hoặc xóa địa điểm có tên, tọa độ, địa chỉ và ghi chú; dùng địa điểm trong khảo sát/phân tích. |
| Nhập ứng viên hàng loạt | Đọc CSV tối đa 2.000 dòng, xem trước trên bản đồ, báo lỗi theo dòng, phát hiện trùng và ghi các dòng hợp lệ. Tệp chỉ có địa chỉ cần bổ sung tọa độ trước. |
| Snapshot dự án | Chụp nội dung dự án theo thời điểm và xem lại trong lịch sử. |
| Yêu cầu hỗ trợ từ dự án | Gửi inquiry kèm ngữ cảnh dự án và xem mã đã liên kết. |
| Memo chia sẻ có kiểm soát | Tạo bản tóm tắt, cấp link có mật khẩu và hạn, cho phép mở tại `/memo/<token>` và thu hồi. |

## 6. Phân tích dự án, khảo sát thực địa và RFI

**Điểm vào** tab **Phân tích**, **Lịch khảo sát**, **RFI**, **Thông báo** của dự án; `/field/<projectId>`, `/rfi/<token>`, `/partner`.

| Chức năng | Phạm vi và điều kiện |
| --- | --- |
| Phân tích ứng viên | Chọn ứng viên trong dự án và mở vùng tiếp cận, vận tải, TCO hoặc ngập. |
| Vùng tiếp cận dự án | Tính vùng theo mạng đường với cấu hình dự án; có ước tính mô phỏng khi điều kiện cho phép. |
| Thời gian vận tải | Ước tính thời gian tới điểm hạ tầng với cấu hình đường và loại phương tiện. |
| Điểm tham chiếu | Thêm hoặc bỏ các điểm như đối thủ để sử dụng trong phân tích dự án. |
| Chồng lấn vùng tiếp cận | So mức giao vùng theo ứng viên, điểm tham chiếu và mốc thời gian. |
| Tính tổng chi phí sở hữu | So các phương án theo giả định chi phí do người dùng nhập. |
| Lên lịch khảo sát | Gắn lịch, thời gian, trạng thái và ghi chú cho ứng viên. |
| Checklist hiện trường | Ghi kết quả khảo sát theo từng mục và theo dõi tiến độ. |
| Ảnh thực địa và GPS | Chụp/tải ảnh, ghi vị trí và độ chính xác khi trình duyệt có quyền, xem ảnh trong hồ sơ dự án. |
| Làm việc khi mất mạng | Xếp hàng cập nhật checklist/ảnh trên thiết bị, thử gửi lại khi có mạng và hiển thị trạng thái đồng bộ. |
| Tạo RFI | Khai báo bộ câu hỏi, người nhận và ứng viên liên quan theo quyền dự án. |
| Trả lời hoặc từ chối RFI | Đi qua liên kết được cấp hoặc cổng đối tác, ghi nhận câu trả lời và theo dõi trạng thái. |
| Xem và đóng RFI | Đối chiếu phản hồi theo người nhận; đóng yêu cầu theo quyền. |
| Lưu tiêu chí tìm lô | Lưu hoặc xóa tìm kiếm theo tỉnh, diện tích, loại, tình trạng và bàn giao. |
| Kiểm tra thay đổi dự án | Quét lô mới đạt điều kiện, trạng thái thuê thay đổi và bản phát hành mới. |
| Thông báo trong ứng dụng | Xem danh sách, lọc chưa đọc và đánh dấu đã đọc. |
| Đăng ký email theo dự án | Bật/tắt email cho tài khoản portal. Gửi thật cần nhà cung cấp mail, cấu hình HTTPS và worker. |

## 7. Inquiry và báo cáo steward

**Điểm vào** nút **Yêu cầu hỗ trợ**, `/inquiries/status`, `/privacy/inquiries`, `/internal/inquiries`.

| Chức năng | Phạm vi và điều kiện |
| --- | --- |
| Gửi inquiry công khai | Nhận email, nội dung, dữ liệu tùy chọn và đồng thuận; đính kèm bối cảnh địa bàn, shortlist hoặc kịch bản khi có. |
| Phát mã và tra cứu | Trả mã tham chiếu và cho phép tra cứu bằng mã cùng email đã gửi. |
| Thông báo quyền riêng tư | Công bố chủ thể phụ trách dữ liệu và kênh liên hệ. Nhận inquiry trên production phụ thuộc cấu hình này. |
| Kiểm tra và hạn chế spam | Kiểm tra định dạng, chặn dữ liệu không hợp lệ, honeypot và hạn mức yêu cầu. |
| Danh sách và bộ lọc nội bộ | Lọc trạng thái, quốc gia, ngành, địa bàn, ngày và phân trang. |
| Chi tiết và provenance inquiry | Xem thông tin gửi, dữ liệu dự án/kịch bản liên quan và lịch sử xử lý. |
| Trạng thái và lý do đóng | Quản lý mới, đã liên hệ, đủ điều kiện, đóng. Lý do gồm spam, trùng, ngoài phạm vi và đã xử lý. |
| Ghi chú, kiểm soát đồng thời và audit | Lưu nội dung nội bộ, theo dõi người thực hiện và phát hiện bản ghi thay đổi trong lúc chỉnh sửa. |
| Ẩn danh theo yêu cầu | Ghi nhận ticket và lý do, xử lý thông tin định danh theo quyền steward. |
| KPI nghiệp vụ | Tổng yêu cầu, phân bố trạng thái/lý do đóng, tỷ lệ và thời gian tới các mốc chuyển trạng thái. |
| Xu hướng và phân nhóm | Đọc báo cáo theo kỳ giờ Việt Nam, phân theo quốc gia, ngành và địa bàn. |
| CSV an toàn | Xuất dữ liệu báo cáo dùng bộ lọc, giới hạn trường hiển thị và bảo vệ dữ liệu xuất. |
| Xem trước rồi lưu snapshot | Chọn kỳ/bộ lọc, kiểm tra chỉ số, tạo bản lưu có phiên bản công thức và lịch sử. |
| Xem, tải CSV và so sánh snapshot | Mở bản đã lưu, tải nội dung cố định và so các kỳ tương thích. |
| Đính chính có liên kết bản gốc | Lưu bản đính chính với tham chiếu, theo dõi audit và thời hạn lưu. |
| Email giao dịch và cảnh báo steward | Hàng đợi thông báo inquiry dùng transport đã cấu hình, có chế độ xem trước cho vận hành. |

## 8. Cổng đối tác, dữ liệu khu công nghiệp và tích hợp

**Điểm vào** `/partner`, `/internal/portal`, `/embed/map`, `/api/v1/partner/*` · Tài khoản đối tác, reviewer/steward hoặc client tích hợp.

| Chức năng | Phạm vi và điều kiện |
| --- | --- |
| Quản lý tổ chức portal | Tạo và liệt kê tổ chức nhà đầu tư, tư vấn, chủ đầu tư KCN hoặc IPA; khai báo miền email và tỉnh khi áp dụng. |
| Cấp quyền cập nhật KCN | Gán tổ chức vào khu cụ thể; đối chiếu phạm vi hoạt động theo tỉnh với IPA. |
| Đăng ký KCN mới | Xem trước và ghi danh mục thật từ hồ sơ có provenance, hình học hợp lệ và tổ chức đủ quyền. Dùng CLI `db:register:park`. |
| Đối tác nộp dữ liệu KCN | Gửi cập nhật thông số, ranh giới hoặc danh mục lô, gồm hỗ trợ chuyển từ GeoJSON. |
| Kiểm tra hồ sơ mặt bằng | Kiểm hình học, mã trùng, lô nằm trong khu và quyền tổ chức trước khi đưa vào hàng chờ. |
| Duyệt hồ sơ qua hai người | Xem hàng chờ, ghi nhận lượt kiểm đầu, steward khác thực hiện duyệt cuối hoặc từ chối. |
| Công bố dữ liệu lô theo hồ sơ duyệt | Áp dụng diện tích, tình trạng thuê, bàn giao, ngày xác nhận và thông số khu; dữ liệu demo giữ nhãn và tránh ghi đè hồ sơ thật. |
| Hộp RFI của đối tác | Xem yêu cầu được giao, gửi câu trả lời hoặc từ chối. |
| Quản lý API client | Cấp khóa, gán scope, thiết lập origin và hạn mức, quay vòng hoặc thu hồi. Khóa mới hiển thị một lần. |
| API đọc địa bàn cho đối tác | Tra danh mục địa bàn, hồ sơ chi tiết và bản đồ ranh giới theo scope. |
| API đọc danh mục lô và usage | Lọc lô GeoJSON, xem lượt sử dụng/hạn mức và thông tin của client. |
| Nhúng bản đồ | Token nhúng, giới hạn origin và giao diện bản đồ tại `/embed/map`. |

## 9. Công bố, chất lượng dữ liệu và kiểm duyệt

**Điểm vào** `/internal/releases`, `/internal/surveys`, `/internal/reviews` và các lệnh nhập liệu.

| Chức năng | Phạm vi và điều kiện |
| --- | --- |
| Nguồn và phiên bản dataset | Theo dõi chủ sở hữu, giấy phép, checksum, kỳ, quyền truy cập, ngày rà soát và tình trạng công bố. |
| Nạp nền hành chính và Wave 2 | Kiểm tra manifest, staging và công bố theo quyền. Hỗ trợ khởi tạo local theo cấu hình. |
| Rà độ phủ và độ mới | Xem ma trận độ phủ, dữ liệu cần xem lại, nguồn bị thu hồi, quyền công bố và lỗi hình học. |
| Quy trình phát hành qua hai vai trò | Reviewer duyệt batch, steward khác công bố hoặc ngừng công bố theo nghiệp vụ; lưu audit. |
| Audit ranh giới | Tìm hình học lỗi và phần chồng lấn; xuất báo cáo JSON, Markdown hoặc GeoJSON phục vụ đối soát. |
| Nạp bản ranh giới hiệu chỉnh | Kiểm tra file nguồn, đưa bản hợp lệ qua staging hoặc áp dụng nếu môi trường cho phép. |
| Tổng hợp khảo sát đã ẩn danh | Chuyển dữ liệu thô thành số liệu theo tỉnh và chỉ tiêu; cảnh báo mẫu thấp. |
| Nhập khảo sát thực địa | Tạo bản nháp từ CSV/TSV, chọn phân khúc B2C/B2B, kỳ, phương pháp, cỡ mẫu và tham chiếu nguồn. |
| Kiểm tra chất lượng khảo sát | Hiển thị lỗi từng dòng, thiếu tỉnh, kiểm tra nguồn, cỡ mẫu, kỳ, trạng thái xác minh và điều kiện chấm điểm. |
| Công bố, xác minh và thu hồi khảo sát | Steward công bố, reviewer xác minh theo nguồn; có luồng thu hồi và đưa về bản nháp theo trạng thái cho phép. |
| Kiểm duyệt chứng cứ địa điểm | Steward nộp chứng cứ về diện tích, điện, nước thải, ngành hoặc hạ tầng; reviewer duyệt, từ chối hoặc tái xác minh. |
| Kiểm duyệt pháp lý | Xem và cập nhật tình trạng văn bản, yêu cầu, tham chiếu, ghi chú và lịch rà soát với vai trò reviewer. |
| Kiểm duyệt tác nhân thị trường | Steward tạo nháp; reviewer độc lập kiểm tra nguồn/quyền sử dụng lại, xác minh, từ chối hoặc thu hồi. |
| Nạp nguồn ngập có hồ sơ | Kiểm tra nguồn, kỳ, độ phân giải, vùng phủ, đa giác nguy cơ và phê duyệt trước khi dùng để sàng lọc. |
| Chuẩn bị và nhập tập dữ liệu bổ sung | Stage chỉ tiêu thống kê PXWeb, nhập tỷ giá, nạp danh mục pháp lý và ưu đãi theo công cụ vận hành. |
| Nạp bộ demo theo nhãn | Chuẩn bị lô công nghiệp và ngập demo cho QA, giữ phân loại nguồn khi hiển thị và chấm điểm. |

## 10. Trợ lý AI và chế độ theo quy tắc

**Điểm vào** nút chat, `/parcels`, tab RFI của dự án, chi tiết inquiry và `/internal/portal`.

| Chức năng | Phạm vi và điều kiện |
| --- | --- |
| Copilot hỏi đáp nhà đầu tư | Hội thoại nhiều lượt theo chủ đề thị trường, địa bàn, ngành, hạ tầng và chuẩn bị đầu tư; trả bằng chứng nguồn. |
| Chuyển câu tìm mặt bằng thành bộ lọc | Hiểu câu tiếng Việt hoặc Anh, lọc theo dữ liệu danh mục, trình bày tiêu chí và dữ liệu chưa đủ. |
| Tóm tắt phản hồi RFI | Tổng hợp nội dung theo ứng viên hoặc câu hỏi và đối chiếu với câu trả lời có trong hồ sơ. |
| Soạn bản nháp trả lời inquiry | Gợi ý nội dung và câu hỏi làm rõ cho steward xem lại trước khi dùng. |
| Trích xuất PDF thông số KCN | Tách điện, nước, diện tích và thông tin liên quan thành bản nháp, gắn trang và trích dẫn. |
| Trích xuất PDF văn bản pháp lý | Tạo bản nháp checklist theo tài liệu nguồn phục vụ reviewer. |
| Hàng đợi bản nháp AI | Xem nguồn, bản trích, trạng thái; xác nhận, áp dụng hoặc bỏ bản nháp theo quyền. |
| Cấu hình model theo tác vụ | Anthropic hỗ trợ cấu hình model mặc định và riêng cho chat, tìm kiếm, PDF, RFI và inquiry. |
| Chế độ theo quy tắc | Chat, tìm mặt bằng, RFI và soạn phản hồi có luồng theo quy tắc khi phù hợp. Trích xuất PDF cần nhà cung cấp được cấu hình và có quyền gọi. |

## 11. Vận hành, phân quyền và chất lượng kỹ thuật

**Điểm vào** `/api/health`, `/internal/observability`, Docker, CLI và CI.

| Chức năng | Phạm vi và điều kiện |
| --- | --- |
| Khởi tạo local | Tạo cấu hình còn thiếu, cài phụ thuộc, bật PostgreSQL/PostGIS, áp dụng migration và nạp dữ liệu nền. |
| Dựng và chạy ứng dụng | Development, build production standalone và Docker image production/maintenance; có cấu hình staging riêng. |
| Kiểm tra database và ứng dụng | Đối chiếu kết nối PostGIS, catalog, phiên bản hành chính, ranh giới, độ sẵn sàng và tình trạng công bố. |
| Định danh operator | Cấp token reviewer/steward, phiên đăng nhập, đăng xuất, thu hồi, kiểm tra expiry và audit theo danh tính. |
| Ranh giới truy cập và hạn mức | Phân quyền theo vai trò/thành viên, giới hạn request và scope, reverse proxy tin cậy và origin theo cấu hình. |
| Kiểm tra tích hợp ngoài | Probe WeMap, Valhalla, nguồn giao thông và Anthropic bằng dữ liệu kiểm tra; ghi rõ cấu hình thiếu. |
| Lịch quét dự án | Phát hiện thay đổi theo tiêu chí, chống trùng thông báo và hỗ trợ kiểm tra thủ công. |
| Hàng đợi gửi mail | Gửi, thử lại có giới hạn, hỗ trợ chế độ tắt/log/xem trước, tôn trọng quyền truy cập và lựa chọn nhận email. |
| Retention inquiry và snapshot | Xem trước số mục đến hạn, áp dụng theo quyền vận hành, giữ nhật ký và theo dõi scheduler. |
| Dashboard quan sát | Theo dõi thời gian phản hồi, 5xx, 429, lần dùng phương án dự phòng và cửa sổ đo. |
| Đo hiệu năng theo chặng | Ghi sự kiện tổng hợp cho bản đồ, hồ sơ, so sánh, quyết định và export; có công cụ benchmark hành trình và inquiry. |
| Kiểm tra sẵn sàng local/staging | Dùng readiness, preflight và checklist nghiệm thu có phân biệt dữ liệu, dịch vụ và xác nhận của con người. |
| Kiểm thử và cổng CI | Kiểm tra kiểu, lint, format, hợp đồng OpenAPI, unit, tích hợp PostGIS, Chromium, build và smoke container. |

## Thứ cần xác nhận trước khi vận hành thật

| Hạng mục | Điều kiện cần có |
| --- | --- |
| Điểm đầu tư chính thức | Khảo sát thực địa đã xác minh, cùng địa bàn/phân khúc/kỳ phù hợp và chỉ tiêu được phép chấm điểm. |
| Ranh giới đã hiệu chỉnh | Hồ sơ của chủ dữ liệu, báo cáo kiểm định và phiên bản đã công bố. Bản nền có 57 cặp chồng lấn đã được ghi nhận riêng. |
| Lô và nguồn ngập thật | Hồ sơ nguồn, quyền sử dụng lại, ngày rà soát, phê duyệt và dữ liệu có độ phủ phù hợp. |
| Tuyến, giao thông, AI và mail | Quyền dịch vụ, chứng thực và công suất phù hợp. Kiểm tra riêng luồng thật, luồng dự phòng và kết quả giao thư. |
| Pháp lý và UAT | Biên bản người dùng pilot, chủ dữ liệu và chuyên gia pháp lý có thẩm quyền theo hạng mục. |

## Chỉ mục kỹ thuật

- [Danh sách đủ 25 trang và nơi thao tác](HUONG-DAN-ECOM-A-Z.md#13-danh-mục-trang-và-api)
- [Hợp đồng đầy đủ của 90 đường dẫn API](openapi.yaml)
- [Danh sách lệnh CLI của ứng dụng](../package.json)
- [Từ điển dữ liệu](data-dictionary.md)
- [Ma trận nghiệm thu](acceptance-matrix.md)
- [Checklist sẵn sàng vận hành và dịch vụ](uat/operational-readiness.md)
