# TMDT — Rà soát giao diện, tình huống biên và trợ lý xKiro

> Bản ghi trước khi chuyển sang GLM-5.3. Các liên kết trong thư mục `output` chỉ có trên máy kiểm thử.

**14/12/2026 · feat/district-grid-all-provinces · f156050**

**Ưu tiên sửa luồng xem chi tiết và so sánh địa bàn.** Người dùng chọn đúng xã nhưng có thể thấy phần liên hệ thay vì hồ sơ vừa chọn. Sau khi so sánh ba xã, họ có thể gặp cả một nhóm ô bị khóa mà không thấy cách bỏ chọn. Chưa cần bỏ tính năng chính.

## Phạm vi và độ tin cậy

Kiểm tra bằng Chromium desktop trên Next dev, dữ liệu demo cục bộ, không kết nối PostGIS thật, nền bản đồ giả lập. Mở 8 trang ở VI 1280×720 và EN 1366×768, thêm kiểm tra riêng ở 1440×900. Không thấy tràn ngang toàn trang hay ngoại lệ JavaScript chưa xử lý trong 16 lượt chính. Có cảnh báo hydration và lỗi mạng nêu dưới đây. Đây là đánh giá của kỹ sư qua thao tác và ảnh, chưa có thử nghiệm với người dùng cuối.

Bằng chứng cục bộ ở [thư mục kiểm tra](../../output/playwright/ecom-retest/final-fix/audit-f156050/). Các liên kết ảnh và JSON cần thư mục này trên máy. Chưa chạy lại toàn bộ E2E, production build, thiết bị di động, gửi hỗ trợ, email hay gọi model thật.

## Lỗi đã tái hiện và điều kiện nghiệm thu

### 1. Ưu tiên cao — Mở xã cuối danh sách nhưng không thấy hồ sơ

- Vào bản đồ → Đà Nẵng → Xã, phường, đặc khu → cuộn xuống cuối → Xem thông tin của Xã Tam Mỹ. Lưới 94 mục bị thay bằng một khối ngắn, trình duyệt giữ vị trí gần cuối trang. Nút quay lại ở y = −1.955 px trên VI, −1.874 px trên EN. Focus rơi về body. [Ảnh sau khi bấm](../../output/playwright/ecom-retest/final-fix/audit-f156050/grid-vi-detail.png).
- Trong [DistrictPanel](../../src/features/profile/DistrictPanel.tsx), chuyển focus tới tiêu đề chi tiết sau khi render, chừa khoảng cho header cố định. Khi quay lại, khôi phục bộ lọc, vị trí cuộn và focus trên đúng thẻ vừa mở.
- Nghiệm thu bằng chuột và Enter ở thẻ đầu, giữa, cuối. Tiêu đề và nút quay lại phải cùng nằm trong vùng nhìn.

### 2. Ưu tiên cao — Lựa chọn ẩn khóa cả nhóm so sánh tiếp theo

- Chọn Hải Vân, Liên Chiểu, Hòa Khánh rồi chuyển loại sang “Tất cả” trong nhóm tham khảo. Bảng vẫn giữ ba xã cũ. Cả 4/4 checkbox mới bị vô hiệu hóa, không có nút bỏ chọn trong bảng. Tái hiện ở cả hai ngôn ngữ. [Ảnh](../../output/playwright/ecom-retest/final-fix/audit-f156050/grid-vi-compare.png) · [Kết quả EN](../../output/playwright/ecom-retest/final-fix/audit-f156050/grid-en.json).
- [DistrictPanel](../../src/features/profile/DistrictPanel.tsx) giữ một mảng lựa chọn chung, khóa ô mới khi đủ ba, nhưng chỉ cho gỡ tại thẻ đang hiển thị. Thêm danh sách “Đã chọn 3/3”, nút bỏ từng mục và “Bỏ chọn hết” bên ngoài vùng lọc. Đổi nhãn “Tất cả” thành “Tất cả cụm trọng điểm”.
- Nghiệm thu với 0, 1, 2, 3 lựa chọn, thử mục thứ tư rồi lọc ẩn toàn bộ. Luôn gỡ được một mục và thêm mục mới mà không cần nhớ loại cũ.

### 3. Ưu tiên vừa — Xóa bộ lọc vẫn giữ loại khu vực

Chọn “Khu vực công nghiệp”, nhập chuỗi không khớp rồi bấm “Xóa bộ lọc”. Ở cả VI/EN vẫn còn loại `industrial`, chỉ hiện 1 kết quả và nút xóa biến mất. Handler chỉ đặt lại từ khóa và ngành. Nếu loại là phạm vi cố định, đổi nhãn thành “Xóa từ khóa và ngành”. Nếu là bộ lọc, đặt lại cả loại, giữ nút khi bất kỳ điều kiện nào khác mặc định. [Dữ liệu VI](../../output/playwright/ecom-retest/final-fix/audit-f156050/grid-vi.json).

### 4. Ưu tiên vừa — Sai nhãn loại đơn vị và dễ hiểu sai kỳ dữ liệu

- Tìm mã 20333 cho ra Đặc khu Hoàng Sa, nhưng thẻ ghi “Phường / Xã” và “Ward / Commune”. Nhãn đang gắn chung cho mọi đơn vị hiện hành. Dùng loại đơn vị từ dữ liệu hoặc nhãn chung “Đơn vị cấp xã”. Placeholder còn gợi ý quận/huyện dù đang lọc cấp xã. Nên gợi ý “Tên hoặc mã xã, phường, đặc khu”.
- Thẻ này hiển thị dân số 0 và mật độ 0. Chưa có căn cứ kết luận số 0 là dữ liệu thiếu. Cần phân biệt 0, null và diện tích không hợp lệ khi kiểm nguồn. Không tự chuyển 0 thành thiếu dữ liệu.
- Sau khi chọn năm 2026, URL có `NSO_POP_PROJECTION-2026`. Hồ sơ Tam Mỹ vẫn ghi năm 2025, đúng với [nguồn cấp xã](../../src/features/geography/commune-reference.ts). Lưới chưa hiển thị kỳ ngay cạnh số liệu. Thêm “Hồ sơ cấp xã 2025” một lần trên lưới. [Lớp dân số 2026](../../src/features/map/provincial-2026.ts) dùng phương án mức sinh trung bình tại 01/07, khác dân số trung bình năm. Giữ thông tin phương pháp trong chi tiết nguồn, tách rõ GRDP sáu tháng đầu năm. Lượt này kiểm URL sau chọn, chưa kiểm F5.

### 5. Tỷ giá và hydration

- **Ưu tiên vừa, đã tái hiện** — Ở chế độ demo không có DB, API tỷ giá trả 503. Để tách lỗi hạ tầng khỏi lỗi giao diện, giả lập lần đầu 503 và các lần sau có dữ liệu. Chuyển Đà Nẵng → Hà Nội → Đà Nẵng cùng kỳ 2025, chỉ có một yêu cầu và không lần nào hiện quy đổi. [Log thử phục hồi](../../output/playwright/ecom-retest/final-fix/audit-f156050/fx.json). [FxEquivalent](../../src/features/fx/FxEquivalent.tsx) lưu cả Promise trả mảng rỗng do lỗi, không có hạn dùng. Nên loại mục bị lỗi khỏi cache, giới hạn tần suất thử lại, giữ số VND gốc và tránh dùng tỷ giá kỳ trước khi đổi kỳ. Kiểm tra lần hai nhận 200 và hiện quy đổi mà không tải lại trang.
- **Theo dõi, chưa xác định nguyên nhân** — [Lần mở Customer Research EN ở 1366×768](../../output/playwright/ecom-retest/final-fix/audit-f156050/customer-research-en.json) có cảnh báo React về thuộc tính HTML khác khi hydrate. Bốn lượt riêng 1440×900, hai VI và hai EN, không gặp lại. Lần đầu chỉ lưu phần đầu thông báo. Chưa đủ cơ sở quy lỗi cho một component. Khi tái kiểm, ghi toàn bộ diff SSR/client trước khi tương tác tại 1366×768, cả tải nguội và tải ấm.

## Đánh giá UX và những phần nên tinh gọn

[Ảnh bản đồ và lưới](../../output/playwright/ecom-retest/final-fix/audit-f156050/sheet.jpg) · [Bốn trang nghiệp vụ](../../output/playwright/ecom-retest/final-fix/audit-f156050/modules.jpg) · [Trang hỗ trợ và ghi nguồn](../../output/playwright/ecom-retest/final-fix/audit-f156050/others.jpg)

| Trang | Điều nên giữ | Thay đổi đề xuất |
|---|---|---|
| Bản đồ | Bốn cột rộng 295 px ở VI và 316,5 px ở EN. Năm, Play, thanh công cụ riêng và nguồn ở phần chi tiết | Tên thẻ và “Xem thông tin” gọi cùng một hàm. Giữ một điểm bấm rõ, có tên địa bàn cho trình đọc màn hình. 94 thẻ sẽ giảm được 94 điểm dừng Tab trùng. Giữ checkbox riêng. |
| Nghiên cứu khách hàng | Tách mẫu và bản ghi tự nhập, vẫn xem được khi DB mất kết nối | Gộp các dòng trạng thái PostGIS. Đổi “Xem bằng chứng trong /decision” thành “Xem trong kịch bản”. Chỉ hiện đồng bộ dữ liệu mẫu trong chế độ dành cho demo. Phân biệt 715 người trả lời với 12 bản ghi. |
| Kịch bản | Nạp mẫu, sàng lọc, xuất PDF | Hai vùng chọn ngành có mục đích khác nhau. Ghi rõ ngành để lọc địa điểm và ngành để phân tích. Thu gọn mô hình chi phí nhà máy khi đang xem bán lẻ. |
| Khảo sát địa điểm | Tìm địa chỉ, ghim và lớp hạ tầng | Khi dịch vụ thời gian lái xe chưa khả dụng, giữ một dòng trạng thái và thu gọn điều khiển phụ. Chưa đánh giá chất lượng tuyến thật. |
| Hướng dẫn đầu tư | Chọn loại dự án và in danh mục | Nêu tiến độ ngay cạnh loại đang chọn. Không cần thêm bước hướng dẫn trước danh mục. |
| Quyền riêng tư và tra cứu | Biểu mẫu tra cứu ngắn. Chưa cấu hình email thì hiện trạng thái rõ | Nêu nơi tìm mã tham chiếu. Cất mã phiên bản thông báo trong phần chi tiết, vẫn lưu cùng hồ sơ. |
| Ghi nguồn | Trang riêng dễ đọc | Giữ đường dẫn tới nguồn và giấy phép. Không thêm lại thanh đáy bản đồ. |

**Chưa đề nghị xóa Play, lớp vi mô, so sánh hoặc trợ lý.** Nếu cần giảm số nút, ưu tiên bỏ hành động trùng trên thẻ và gom trạng thái kỹ thuật. Đo thời gian tìm một xã, quay lại và đổi một mục so sánh trước khi bỏ chức năng.

## Trợ lý AI nối xKiro

**Thử `openai/gpt-6.2-sol` trước cho câu hỏi khó**, đối chiếu với `deepseek/deepseek-v4.1-flash` đang mặc định. Nếu chỉ muốn kiểm tra đường truyền, dùng model mặc định. Nếu muốn kiểm chéo câu trả lời khó, có thể thêm `openai/gpt-6.3-astra` làm đối chứng. Chưa có phép đo cho thấy model nào trả lời đúng nhất hoặc nhanh nhất trên dữ liệu TMDT.

- Danh mục live xKiro ngày 14/12/2026 có 147 mục. Worker gợi ý Sol cho nhóm phức tạp. Giá niêm yết đầu vào/đầu ra trên một triệu token lần lượt là 2/10 cho Sol, 0,3/1,2 cho DeepSeek và 8/40 cho Astra. Đây là giá trong danh mục, chưa phải chi phí thực tế. Có thể thử `qwen/qwen3.8-max:free` làm phương án dự phòng nếu tài khoản cho phép.
- [Ứng dụng](../../src/features/ai/client.ts) dùng một cặp chính và dự phòng qua `XKIRO_CHAT_MODEL` và `XKIRO_CHAT_FALLBACK_MODEL`. Mặc định dự phòng là `qwen/qwen3.8-omni-flash:free`. Ứng dụng không tự kế thừa phân luồng của worker. Khi có cấu hình quản trị, [investor-chat](../../src/features/ai/investor-chat.ts) có thể chọn CLIProxy. Kiểm tra provider thực dùng trước khi đo.
- [API chat](../../src/app/api/ai/chat/route.ts) có thể trả lời theo dữ liệu mà không gọi model khi khách chưa đăng nhập. “Kiểm tra kết nối” chỉ đọc danh mục. Để đo đúng, ghi lại model thật sự trả lời, số lần thử và việc có dùng câu trả lời dựng sẵn hay không.
- [Bộ gọi model](../../src/features/ai/openai-compatible-chat.ts) giới hạn mặc định 22 giây/lượt, 44 giây tổng, 4.096 token đầu ra và kiểm JSON. Cần thử model đầu trả sai JSON, 429, timeout, cả hai model lỗi và người dùng rời trang. Qua đọc mã, [nhánh xKiro trực tiếp](../../src/features/ai/xkiro-chat.ts) chưa truyền `routeSignal` vào bộ gọi chung. Chưa đo việc hủy ở gateway.
- **Bộ đo đề xuất** gồm 12 câu VI và 12 câu EN, mỗi model chạy cùng bằng chứng ẩn danh. Chia đều cho tra cứu số liệu, so sánh nhiều tỉnh, dữ liệu thiếu hoặc lệch kỳ và câu hỏi tiếp nối. Ví dụ “Có thể dùng dân số Tam Mỹ trên thẻ này làm số năm 2026 không?” hoặc “So sánh ba xã khi thiếu vai trò kinh tế”. Loại câu trả lời bịa nguồn, sai đơn vị hoặc suy đoán số liệu thiếu. Trong số còn lại, chọn theo tỷ lệ đúng dữ liệu, JSON hợp lệ, thời gian p50/p95, tỷ lệ dự phòng và chi phí trên câu đạt. Chưa gửi dữ liệu tới model hay thay cấu hình.

## Kiểm tra kỹ thuật

[39/39 unit test đạt](../../output/playwright/ecom-retest/final-fix/audit-f156050/targeted.log), 0 bỏ qua, 0 lỗi. Năm tệp trong `tests/features` gồm `province-districts.test.ts`, `commune-reference.test.ts`, `ward-choropleth.test.ts`, `xkiro-chat.test.ts` và `investor-chat.test.ts`. Các test kiểm tra mã 34 tỉnh và cụm tham khảo, xử lý dữ liệu xã, gọi xKiro giả lập và xác thực câu trả lời. Không suy rộng thành kiểm chứng dữ liệu thực địa hoặc chất lượng model.
