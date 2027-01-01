# Diễn tập demo Huế: nên đi khảo sát điểm nào trước?

Ba người tập hai lượt, mỗi lượt đúng 10 phút. Mục tiêu là chọn điểm để đi kiểm tra, chưa quyết định ký thuê. Đây là kế hoạch, không phải biên bản đã chạy hay kết quả phỏng vấn.

## Chuẩn bị trước khi bấm giờ

- A dẫn chuyện và giữ giờ. B điều khiển bản đồ. C trình bày tài chính và giữ bản dự phòng. Mở trước `/hue`, `/hue/compare`, `/hue/heritage` bằng tiếng Việt.
- Trên từng trang tương ứng, dùng **Kịch bản → Nhập JSON** với [sáu lớp](demo-cases/hue/01-hue-6-layers-urban-core.json) và [đa kênh, mưa lũ](demo-cases/compare/03-compare-multichannel-flood-cashflow.json). Kiểm tra A/B/C và các ô tài chính sau khi nạp; đặt lại các biến theo từng bước dưới đây, đừng suy từ tên tệp.
- Tại trang so sánh, giữ ít nhất hai điểm, mở **Tải PDF nâng cao → Tải tóm tắt quyết định 1 trang A4**. Lưu cục bộ, mở thử khi ngắt mạng và kiểm tra nội dung trước khi chiếu. Lưu riêng ảnh các bước mà PDF không thể hiện, kèm giả định và ngày chụp. Không đưa thông tin liên hệ hoặc ghi chú riêng lên màn hình.

## Lượt 1 — chạy trực tiếp (10 phút)

| Thời gian | Người dẫn | Thao tác và câu hỏi cần trả lời |
| --- | --- | --- |
| 00:00–01:00 | A | Đặt câu hỏi: quán cà phê cần khách đi bộ và đơn giao hàng thì nên khảo sát điểm nào trước? Phân biệt giá rao, giả định và số đã xác nhận. |
| 01:00–02:30 | B | `/hue`: mở **Lớp**. Với cả sáu lớp đang bật, tắt một lớp rồi bật lại. **5/6** là đang bật năm lớp; **6/6** là bật cả sáu. Đây không phải số trang chạy WeMap hay bằng chứng mọi lớp đã tải thành công. Chỉ tên nền đang hiển thị. |
| 02:30–04:30 | B | `/hue/compare`: chọn **Đi bộ 5/10/15 phút** (F05), bật **Đi bộ theo mạng đường cục bộ (OSM)**. Đối chiếu ba mốc gần sông Hương với vòng bán kính: muốn sang bờ kia phải đi qua cầu. Không suy số khách từ diện tích vùng đi bộ. B chuyển lời: “Nếu khách đặt qua sàn thì chi phí đổi thế nào?” |
| 04:30–06:00 | C | Giữ điểm C (Lam Cafè) và 30 ngày mở cửa. Trong **Kịch bản bán đa kênh**, đọc **Hòa vốn/ngày** và **Lãi vận hành tháng** ở **Tại chỗ** (0% online). Chuyển sang **Kết hợp**, nhập tỷ lệ đơn online 30%, phí nền tảng 25%, đóng gói 3.000 đ/đơn giao. Đọc lại hai chỉ số để giải thích chi phí O2O. |
| 06:00–07:30 | C | Giữ mô hình kết hợp. Trong **Kịch bản gián đoạn mưa lũ**, đổi **Ngày gián đoạn/tháng (0–15)** từ 0 lên 7, biến động đơn/ngày giữ 0%. Kiểm tra 30 → 23 ngày mở, tiền thuê và định phí tháng không đổi. Đọc mức hòa vốn và dấu của lãi mới ngay trên màn hình. Bảy ngày là giả định, không phải lịch sử ngập của điểm C. |
| 07:30–08:30 | C | Xuất bản A4 như bước chuẩn bị. Chỉ rõ thông tin nào có trên báo cáo và thông tin nào phải xem trong bảng đa kênh. |
| 08:30–09:15 | B | `/hue/heritage`: chuyển nền sang **Cố đô → Chùa Thiên Mụ** (chọn địa danh trong danh sách). Cho xem mô hình khi tải được; không dùng di tích làm bằng chứng về doanh thu. |
| 09:15–10:00 | A | Nêu điểm ưu tiên theo kết quả vừa thấy, điều kiện khiến nhóm đổi lựa chọn và việc cần xác minh với bên cho thuê. Dừng ở 10:00. |

## Lượt 2 — tập sự cố (10 phút)

Đặt lại dữ liệu và đồng hồ. Giữ nguyên người dẫn và các mốc của lượt 1. Lúc 02:30, A báo giả lập mất mạng. Trong 15 giây, C mở PDF đã lưu, B dùng ảnh F05 và bản đồ địa danh, C dùng ảnh ba trạng thái tài chính. Nói rõ đây là bản lưu; thiếu ảnh thì nêu phần chưa chứng minh được, không đọc số từ trí nhớ. Lúc 07:30, C chỉ cách nhận biết phạm vi của bản A4 thay vì tải lại. A chốt trước khi hết giờ, không cộng thêm thời gian xử lý lỗi.

Sau mỗi lượt, ghi thời lượng thực, bước bị kẹt và người sửa. Nếu quá giờ, cắt phần mô tả giao diện trước, giữ phần so sánh và giới hạn dữ liệu.

| Lượt | Thời lượng thực | Mốc bị kẹt / thời gian mở dự phòng | Việc sửa / người phụ trách |
| --- | --- | --- | --- |
| 1 | | | |
| 2 | | | |

## Phỏng vấn thật sau khi được đồng ý

A đối chiếu [tin rao](research/p1-premises-verified.md) và xin phép từng người cho thuê hoặc đại diện có thẩm quyền cho **MB-01, MB-02, MB-04**. B hỏi, C ghi ẩn danh. Mời riêng người trực tiếp vận hành quán F&B tại Huế để kiểm tra giả định kinh doanh. Không coi điểm C trong mô phỏng là một trong ba tin rao.

> Nhóm em làm bài học phần về chọn mặt bằng ở Huế. Anh/chị có đồng ý dành vài phút trả lời và cho nhóm ghi chú ẩn danh để dùng trong bài không? Anh/chị có thể bỏ qua câu hỏi hoặc dừng bất cứ lúc nào.

Chỉ hỏi tiếp khi được đồng ý. Không ghi âm, không lưu tên, số điện thoại, địa chỉ riêng hay ảnh trò chuyện. Xin phép riêng trước khi trích nguyên văn. Nếu từ chối, dừng và chỉ đánh dấu trạng thái. Không liên lạc được thì để trống câu trả lời, không chép giá rao thay thế.

**Hỏi riêng cho từng mã mặt bằng:**

1. Mặt bằng còn cho thuê không? Giá hiện tại bao nhiêu đồng/tháng, gồm những khoản nào và áp dụng cho phần diện tích nào?
2. Cần đặt cọc bao nhiêu tháng hoặc bao nhiêu đồng? Điều kiện hoàn cọc và kỳ thanh toán thế nào?
3. Trong đợt lũ tháng 10/2025, anh/chị có trực tiếp quan sát mặt bằng không? Nước có vào nhà hoặc làm đường vào bị gián đoạn không? Nếu có, sâu khoảng bao nhiêu so với nền và phải ngừng hoạt động mấy ngày? Ghi rõ nếu chỉ nghe kể hoặc không biết.

**Hai câu cho người vận hành F&B:**

1. Trong một tháng bình thường gần đây, đơn qua sàn chiếm khoảng bao nhiêu phần trăm tổng đơn, phí thực trả và tiền đóng gói mỗi đơn là bao nhiêu?
2. Trong tháng 10/2025, quán mở được bao nhiêu ngày, lượng đơn tại chỗ và đơn giao thay đổi thế nào so với tháng bình thường?

### Phiếu bằng chứng trống

Sao chép mỗi dòng cho một cuộc trao đổi. Giữ bản điền trong phạm vi nhóm; chỉ báo cáo nội dung được phép. Phân biệt “không biết” với số 0. Nếu lời kể khác tin rao, giữ riêng hai nguồn và ghi việc cần kiểm tra lại.

| Mã | Ngày / kênh / vai trò | Trạng thái / đồng ý ghi chú / cho trích | Giá và cọc hoặc chi phí O2O | Lũ 10/2025 / nguồn trực tiếp hay nghe kể | Mã ghi chú ẩn danh / cần xác minh |
| --- | --- | --- | --- | --- | --- |
| MB-01 | | | | | |
| MB-02 | | | | | |
| MB-04 | | | | | |
| F&B | | | | | |
