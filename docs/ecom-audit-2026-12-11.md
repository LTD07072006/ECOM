# Audit ECOM: giao diện, tải trang và code không còn dùng

## Phạm vi và kết luận

Audit bắt đầu từ `c87102a`, nhánh có thanh tìm kiếm thu gọn. Production lúc đo vẫn chạy `88e9c2b`. So sánh hai bản này chỉ dùng để phân biệt hành vi đang phát hành với hành vi thử nghiệm, không phải một benchmark trước/sau.

Quét cả 7 trang công khai, 31 route API và đường dẫn từ Next, middleware, script, test và cấu hình triển khai đến mã nguồn. Kiểm tra Chromium cục bộ ở 320/390/768/1440 CSS px, tiếng Việt ở hai cỡ nhỏ và tiếng Anh ở hai cỡ lớn. Dùng viewport giả lập, không đại diện cho số liệu người dùng thật. DB cục bộ tương đương cấu hình CI, không chứa khảo sát production. Phần vận hành được rà từ mã và cấu hình; không chạy tác vụ ghi vào production.

**12/20.** App có nhận diện bản đồ riêng, nhưng thứ tự thao tác trên màn hình nhỏ và cách tải dữ liệu chưa đồng nhất. Không có bằng chứng để kết luận toàn bộ site đạt WCAG AA.

| Mục | Điểm | Bằng chứng chính |
| --- | ---: | --- |
| Khả năng tiếp cận | 3/4 | Các trang có tiêu đề, landmark và điều khiển có nhãn. Có bài kiểm thử bàn phím, Escape, focus và tương phản; chưa kiểm tra với trình đọc màn hình thật. |
| Tốc độ | 2/4 | Bản đồ còn tải SDK và dữ liệu riêng sau khi khung trang xuất hiện. Mọi trang tải chung các bộ từ điển. |
| Responsive | 2/4 | Không tràn ngang trong 28 lượt quét. Ở 320 px, trang chủ chỉ còn 188 px bản đồ trong màn hình đầu tại mẫu đo. |
| Nhất quán thiết kế | 2/4 | Màu và kiểu nền lặp ở năm file CSS. Các trang còn dùng nhiều quy ước khác nhau cho bộ lọc và trạng thái. |
| Tính nhất quán triển khai | 3/4 | Bản đồ, chú giải và nguồn dữ liệu có vai trò rõ; các trang phụ vẫn giữ cấu trúc khác nhau theo từng đợt phát triển. |

Công cụ quét tĩnh trả **272** cảnh báo và ghi chú, phần lớn về cỡ chữ, bán kính và màu so với `DESIGN.md`. Đây không phải 272 lỗi người dùng; không dùng tổng thô để tính điểm.

## Ưu tiên sửa

### P1. Đưa thao tác tìm và chọn địa bàn lên trước các điều khiển phụ

- **Thanh tìm kiếm desktop.** Nhánh `c87102a` để nhãn Filters chồng khoảng 29 px lên nút so sánh ở 1440 px: cột của nút chiếm gần hết chiều rộng. Đã đổi để nhãn bộ lọc giữ đúng chiều rộng và nút so sánh được xuống dòng. Bài kiểm thử đo cả hộp chữ, không chỉ hai hộp nút.
- **Bản đồ.** Các công cụ lọc chỉ tiêu và tìm lân cận còn đứng sau danh sách 34 tỉnh trên điện thoại. Ở mẫu Chromium 320×844, bản đồ bắt đầu quanh y=656. Tìm kiếm, lớp dữ liệu, năm và nhu cầu khách hàng cạnh tranh cùng một chỗ. Đo ở một lượt tải cục bộ, sau khi trình duyệt bắt đầu vẽ; giá trị có thể đổi khi bản đồ và nhiều lớp hoàn tất. Trong [`MapWorkspace.tsx`](../src/features/map/MapWorkspace.tsx) và [`map.css`](../src/app/styles/map.css), tách phần luôn thấy thành tìm kiếm, bản đồ và bộ chọn chỉ tiêu; gom năm, lớp phụ và tùy chọn nâng cao vào một nút mở rõ ràng. Trên desktop, cột phải nên trả lời “đang xem địa bàn nào” trước khi liệt kê lựa chọn. Đừng thêm thẻ trang trí.
- **Nghiên cứu khách hàng.** Màn hình 390 px mở ra bằng mô tả, hành động PostGIS và bộ lọc; kết quả và AI nằm sau chúng. Biểu đồ kênh còn cộng tỷ lệ của từng bản ghi rồi gắn nhãn tỷ lệ tổng, dẫn đến giá trị như 385%. Chốt đơn vị và mẫu số với định nghĩa dữ liệu trước khi đổi cách tính. Nhãn mức sẵn lòng trả và tần suất đang rút gọn thành các hàng khó phân biệt. Xem [`CustomerResearchStudio.tsx`](../src/features/customer-research/CustomerResearchStudio.tsx), phần status, filters rồi dashboard. Đưa tóm tắt kết quả lên trước, giữ trạng thái nguồn ở một dòng, gom các nút đồng bộ/đọc lại thành tác vụ phụ. Giữ nhãn dữ liệu mẫu và thông báo khi không có bản ghi.
- **Kịch bản và Khảo sát & logistics.** Hai trang có trạng thái chờ nhưng người dùng khó phân biệt “đã chuyển trang” với “đã thao tác được”. Giữ tiêu đề và khung ổn định, báo đang tải ngay tại khu vực biểu mẫu hoặc bản đồ. Đo thời điểm mở được điều khiển đầu tiên, không chỉ thời điểm nhìn thấy tiêu đề.

### P1. Giảm phần phải tải, thay vì tải trước thêm route

1. Hai bộ vẽ bản đồ. [`ProvinceMap.tsx`](../src/features/map/ProvinceMap.tsx#L85) dùng MapLibre; [`SiteVisitMap.tsx`](../src/features/site-visit/SiteVisitMap.tsx#L105) tải `wemap-gl-js`. Hai chunk động khoảng **292 KB và 485 KB gzip** trong build audit. Thử dùng một bộ vẽ cho cả hai, vẫn dùng WeMap làm nguồn bản đồ. Chỉ bỏ SDK sau khi đã chứng minh tra địa chỉ, tuyến đường, ghim, ghi công và fallback giữ nguyên. Đây là kích thước file build, không phải mức giảm thời gian đã đo.
2. Từ điển trong header. [`src/lib/i18n/index.ts`](../src/lib/i18n/index.ts#L1) nhập cả sáu bộ từ điển; chunk chung chứa xấp xỉ **127 KB gzip** từ bản build. Thử tách danh mục từ điển server/client hoặc tải phần ngôn ngữ khi người dùng chọn. Phải giữ ngôn ngữ SSR, chuyển ngôn ngữ tức thời cho VI/EN và tiêu đề tab đúng. Không cache chung RSC giữa các locale.
3. Ranh giới tỉnh và dữ liệu kịch bản. [`database-repository.ts`](../src/features/geography/database-repository.ts#L511) xuất GeoJSON 6 chữ số. Bản audit đo xấp xỉ **559 KB gzip**. Đo topology, vùng chọn, đảo, sai số và tải khi zoom trước khi dùng bản hiển thị đơn giản hơn. Không đổi hình học gốc hoặc hạ độ chính xác xuất dữ liệu chỉ để giảm byte. [`decision/page.tsx`](../src/app/decision/page.tsx#L41) đọc nhiều nguồn cùng lúc; đo kích thước RSC thực tế và số lần lấy kết nối trước khi tách chi tiết ra khỏi luồng mở trang.
4. Prefetch document và Next.js là hai cơ chế. Production công bố `speculation-rules: /cdn-cgi/speculation`; phép thử `Sec-Purpose: prefetch` cho `/decision` trả **503** trong khi GET bình thường trả **200**. Đã thấy RSC của Next trả 200. Không dùng lỗi 503 đó để kết luận preload Next hỏng. Nhánh audit đã có preload khung Kịch bản/Nghiên cứu và tín hiệu chờ. Đo trên cùng origin khi bản mới được triển khai; tắt Speed Brain theo hostname là thí nghiệm riêng, không kèm vào dọn code.

### P1. Không báo thất bại toàn bộ khi đã ghi một phần

[`surveys/route.ts`](../src/app/api/customer-research/surveys/route.ts#L64) lặp qua batch và [`repository.ts`](../src/features/customer-research/repository.ts#L362) mở transaction theo từng bản ghi. Bản ghi đầu có thể đã được công bố khi bản ghi sau không tồn tại địa bàn; người dùng vẫn nhận lỗi cho cả batch. Lần xử lý riêng cần một transaction cấp batch hoặc hợp đồng trả kết quả từng bản ghi, kèm bài test với hàng đầu hợp lệ và hàng kế tiếp thất bại. Không đổi hợp đồng ghi trong lần xóa UI này.

### P2. Làm rõ điều khiển trên bản đồ khảo sát và hướng dẫn

- Nút chọn/bỏ chọn tất cả trên Khảo sát & logistics có chiều cao đo được khoảng 19 px; summary tài liệu bắt buộc trên Hướng dẫn khoảng 23 px. Tăng vùng bấm và kiểm tra khoảng cách theo WCAG 2.5.8 trước khi kết luận vi phạm.
- Nhiều thông báo, chú giải và nút ghim đè lên bản đồ khảo sát ở 320/390 px. Đưa trạng thái nguồn và thao tác đặt ghim ra ngoài khung; giữ tên điều khiển, ghi công và thao tác bàn phím.

### P2. Giữ một nguồn màu dùng chung; cập nhật tài liệu theo route thực tế

- Năm stylesheet lặp palette `--lane-*`; Nghiên cứu kế thừa palette qua class `decision-page`. Một lần gom nên giữ nguyên màu hiệu lực hiện có, đặc biệt là màu cảnh báo riêng của Khảo sát & logistics. Đừng lấy khác biệt token làm bằng chứng màu đang sai nếu chưa đo trên trạng thái cụ thể.
- README vẫn hướng dẫn dashboard nội bộ; [`monitoring/email.ts`](../src/features/monitoring/email.ts#L132) tạo link `/projects/:id` trong khi không còn page tương ứng. Không bỏ scheduler hay đổi email production trong đợt này. Bước sau đối chiếu runbook và cách quản lý đăng ký nhận thư trước khi đổi link hoặc hành vi.

## Phần đã tối giản bằng pstack

Áp dụng *Subtract Before You Add* và *Minimize Reader Load*: lập đồ thị import từ app, middleware, script và test; đối chiếu tên file, dynamic import và điểm vào triển khai. Xóa 21 file UI/CSS không thể truy cập sau khi các route cũ bị gỡ, đồng thời bỏ một dòng import `internal.css` ở root layout. Riêng lượt này xóa **6.380 dòng**, không thêm dependency. Lượt chỉnh tiếp theo bỏ ảnh atlas trong trang Kịch bản: CSS luôn ẩn ảnh nhưng Next vẫn phát preload ưu tiên cho tệp 27.816 byte. Giữ ảnh nguồn và script tái tạo phục vụ hồ sơ thiết kế; bản đang chạy không còn tham chiếu chúng. Giữ nguyên service/repository, script bảo trì, test hiện có, schema, migration, bản ghi và toàn bộ 31 API.

*Cách giữ nguyên hành vi.* So sánh 28 cặp trang/viewport trước/sau, dùng cùng fixture và bản build production local. Tất cả trả HTTP 200, không có lỗi JavaScript đã bắt được, không có tràn ngang và vị trí khung bản đồ không thay đổi trong phép đo. CSS build giảm **14.370 byte thô** trên tổng các file CSS. Đây là số byte build, không phải số byte một người dùng tải hoặc cam kết về tốc độ.

## Kiểm thử và điểm chưa đạt

Bản dọn UI qua build, typecheck, lint, format, pilot smoke và 664 bài DB. Chromium chạy toàn bộ ở lượt xóa UI đạt 83/84. Bài `scenario-evidence-state.spec.ts` không nhận được sự kiện tải JSON khi cố tình mô phỏng lỗi đọc khảo sát. Cùng lỗi đã xuất hiện ở lượt chạy trước khi audit trên nhánh `c87102a` và đã từng qua khi chạy riêng; chưa xác định nguyên nhân. Lượt cuối có sửa nhãn desktop và bỏ preload atlas: 28 lượt tải trang vẫn HTTP 200, sáu bài bố cục bản đồ qua, riêng kiểm thử xuất JSON tái hiện timeout. Không coi release gate là đã qua.

## Ranh giới xác minh

- Chưa kiểm thử xKiro, tra địa chỉ WeMap hay định tuyến thật để xác nhận có thể thay SDK. Không ghi vào production hoặc chỉnh Cloudflare.
- Không có RUM, Safari/iOS thật hay xác minh WCAG toàn phần. Mẫu Chromium cold-load trên loopback chỉ định hướng; dùng kiểm thử production với dữ liệu thực khi tối ưu runtime.
- Không coi module chỉ được test/CLI dùng là mã chết. Không xoá API công khai chỉ vì trình duyệt hiện không gọi chúng.
