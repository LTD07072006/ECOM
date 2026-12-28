# Đánh giá ECOM Huế v3 và kịch bản bảo vệ INT3506E

**Tệp được xem** — mrmx3jp_hue_v3.pptx, Nhóm 5, 27 slide, gồm 25 trang trình bày và 2 trang phụ lục. Đã đọc nội dung và xem bản PowerPoint xuất ra của cả 27 trang. Không có slide ẩn hay ghi chú diễn giả trong tệp. Bản trình chiếu gốc được giữ nguyên.

**Mốc đối chiếu** — Slide 21 và 27 ghi [972485f](https://github.com/LTD07072006/ECOM/commit/972485f) ngày 26/12/2026. Repo main lúc rà soát là [b2526af](https://github.com/LTD07072006/ECOM/commit/b2526afd71c089a7a1b3ec9f24ef9a299ed57904). Bản đánh giá này phân biệt nội dung v3, khả năng có trong repo và kết quả nhóm còn cần chứng minh trên máy demo.

## 1. Quyết định biên tập

**Giữ slide 20 làm trung tâm, đưa demo lên trước kết luận, rút còn 9 trang chiếu chính và dành trọn 5 phút cho demo.** Nếu chỉ sửa một ý, hãy cho người xem thấy vì sao C dẫn đầu trên bản đồ nhưng nhóm vẫn cần đi khảo sát cả A và C. Nếu sửa được hai ý, hãy thử cùng một quán trước và sau khi chuyển 30% đơn sang giao hàng.

V3 trả lời tốt câu hỏi địa lý. Điểm yếu là tới trang 19 mới thấy hai điểm cạnh tranh trực tiếp, trong khi trang 13–16 dành bốn lượt chuyển trang liên tiếp cho hệ thống. Trang 23 dùng gần hết 5 phút để xem biểu mẫu, thử nhập sai, lưu và xuất. Hai phát hiện đáng nhớ nhất lại chưa được thao tác trực tiếp trong lịch đó, gồm **đổi bán kính làm đảo hạng** và **đổi kênh làm thay đổi ngưỡng hòa vốn**.

> Lời mở đề xuất cho nhóm. “Chúng em có ngân sách đầu tư giả định 300 triệu đồng cho một quán, nhưng chỉ đủ thời gian khảo sát sâu hai khu vực. Nếu 30% đơn đi qua nền tảng, chúng em nên kiểm tra nơi nào trước và cần biết gì trước khi cân nhắc thuê?”

Đây là bài toán sàng lọc cho BTL. Có thể đạt mục tiêu bằng việc đặt giả thuyết rõ, kiểm tra độ nhạy và thiết kế cách thu bằng chứng phù hợp. Không cần điều tra toàn thành phố. Tuy vậy, việc triển khai được biểu mẫu và việc thu được phản hồi thật phải chấm riêng.

## 2. Những điểm phải xử lý trước khi chiếu

| Ưu tiên | Trang | Phát hiện và cách sửa |
|---|---|---|
| P0 | 18, 24 | **Hai nhóm “năm phường đầu” khác nhau.** Năm phường nhiều POI nhất ở trang 18 có 2.030/2.935 POI = 69,17%, nhưng chỉ 442/772 cơ sở mẫu = 57,25%. Năm phường nhiều cơ sở mẫu nhất có 552/772 = 71,50% khi làm tròn hai chữ số, khoảng 71,5%. Không dùng một chủ ngữ cho cả hai nhóm. |
| P0 | 10 | Các tích ghi trên slide không tái lập được từ số đã làm tròn. 97,4 × 0,4 = 38,96 và 5,3 × 0,35 = 1,855. Không trình bày bằng dấu bằng với 38,9 và 1,8. Dùng D ≈ 97,37, K ≈ 5,26, T ≈ 84,21. Tổng xấp xỉ 61,84. Hệ thống tính từ phân vị gốc. |
| P0 | 11, 23, 27 | Kịch bản 5 phút cũ trong repo dùng A = Chân Cầu, B = Mọt và 968 mẫu. Bài này dùng **A = Mọt, B = Highlands 38 Lê Lợi, C = Lam Cafè 100 Nguyễn Huệ**. Nạp đúng bộ ba của Compare. Đừng nhấn nạp A/B mẫu giữa buổi. |
| P0 | 19, 23 | **377 và 152 đều có lý do.** Tại Mọt 500 m, Mặt bằng đếm 377 POI tất cả nhóm, Khách hàng đếm 152 POI trong bốn nhóm. Cùng có 41 quán cà phê. C ghi 100 POI toàn nhóm và 14 quán. Đặt tên mẫu số ngay trên hình. |
| P0 | 12, 23 | 56 ly/ngày là kết quả đúng của ví dụ riêng, làm tròn lên 45 triệu / (27.000 × 30). Nó không phải số của điểm C. Đổi “lãi mỗi ly” thành “biên đóng góp mỗi ly”. Dùng cùng ca C từ phần chiếu tới demo. |
| P0 | 21, 27 | Các số 3.367/3.367, 200/200 và 13/13 đang được gắn với bản cũ. Không thay mỗi mã commit rồi giữ thành tích. Giữ làm mốc lịch sử nếu có đường dẫn lần chạy, hoặc bỏ bảng này khỏi nội dung chính. Chưa xác minh lại CI tương ứng. |
| P1 | 6, 7, 18, 27 | Tách năm tài liệu gốc và kỳ hiển thị. Lớp hiện ghi “Hồ sơ 2026”. Tài liệu nghiên cứu mô tả nguồn sắp xếp 2025. Không tự đổi thành “điều tra dân số 2026”. Ghi “1.432.986 – tổng quy mô dân số hồ sơ 40 đơn vị, dùng cho chỉ số theo phường”. Niên giám 2025 ghi 1.190.336 theo khái niệm khác. Giữ số thứ hai trong phụ lục. |
| P1 | 10, 20, 27 | Tài liệu case cũ và bản rà soát sau đó ghi khác nhau về Mọt. Bản rà soát 25/12 ghi đã đóng. Cách nói an toàn là “khu vực quanh mốc Mọt trong dữ liệu lịch sử”. Chưa xác nhận thực địa hoặc tình trạng cho thuê hiện nay. |
| P1 | 15, 17, 19, 22 | Ảnh MapLibre có chú thích rõ, vẫn dùng được. Repo mới ưu tiên WeMap trên sáu bản đồ khi cấu hình phù hợp. Chỉ nói “đang chạy WeMap” nếu đã kiểm tra đúng máy và phiên đang chiếu. |

**Câu thay ngay ở slide 24** — “Năm phường có nhiều POI nhất chiếm 69,2% POI và 57,3% số cơ sở mẫu của bộ dữ liệu.” Nhóm này gồm Thuận Hóa, Phú Xuân, Thủy Xuân, Vỹ Dạ, Kim Long. Nếu xếp theo cơ sở mẫu thì An Cựu và Mỹ Thượng thay Thủy Xuân và Kim Long. Có thể bỏ hẳn tỷ lệ thứ hai để tránh làm loãng thông điệp.

## 3. Đọc bài theo sáu tiêu chí Market Research

| Tiêu chí | Bằng chứng trong v3 | Nên cho hội đồng thấy |
|---|---|---|
| TC1 · Câu hỏi và phạm vi | Trang 3–5 nêu khó khăn và RQ1–4. Phần lớn là câu hỏi về bộ dữ liệu. | Một người ra quyết định, một ngành, một giới hạn vốn, hai điểm cần kiểm tra. Giả thuyết có thể bác bỏ là C vẫn dẫn đầu khi mở rộng bán kính và khi bán qua sàn. |
| TC2 · Dữ liệu bốn phía | Trang 6–10, 18–19 giàu dữ liệu địa bàn. Đối thủ chủ yếu là số đếm. | Địa bàn có nguồn. Khách hàng chưa có phiếu thật. Đối thủ có vị trí, cần giá cùng quy cách. Mặt bằng có giả định, thiếu báo giá và kiểm tra lối lấy hàng. Đánh dấu nguồn, quan sát, giả định, suy tính. |
| TC3 · Thu thập sơ cấp | Trang 11 có kế hoạch tốt và thừa nhận chưa thu. | Cho xem 1 phiếu thử, số được mời và hợp lệ, ca khảo sát và trường còn thiếu. Mục tiêu 30/điểm khác ngưỡng 5 phiếu để mô tả thăm dò. Chưa có số liệu để kết luận về phân khúc. |
| TC4 · Phân tích | Trang 20 là bằng chứng mạnh nhất. Trang 12 chưa nối với lựa chọn điểm. | Giữ bán kính làm phép thử thứ nhất. Phép thử thứ hai giữ nguyên địa điểm, giá, sản lượng và chỉ đổi tỷ trọng đơn giao. |
| TC5 · Kiểm chứng | Trang 21 chứng minh nỗ lực kiểm thử phần mềm. | Đối chiếu một mốc cũ với tình trạng cần xác minh, một phép tính bằng tay và một giả định có thể đảo quyết định. CI chỉ trả lời phần kỹ thuật. |
| TC6 · Hành động và cập nhật | Trang 22–24 có hướng phát triển và thứ tự đi khảo sát. | Kết thúc bằng danh sách A/C, điều kiện hoãn, câu cần hỏi và cách lưu lần đánh giá sau. Cho thấy dữ liệu nào sẽ khiến nhóm đổi ý. |

### Thiết kế sơ cấp có thể bảo vệ trong quy mô sinh viên

- **Đối tượng giả định** là người đã mua cà phê gần A hoặc C trong 30 ngày qua. Hỏi lần mua gần nhất, khu vực, hình thức nhận hàng, tổng tiền thực trả và lựa chọn khi có phí giao. Phân biệt giá món, phí giao do khách trả và chiết khấu quán chịu.
- **Sửa câu hỏi trang 11.** “3 phút giá 35 nghìn hay 10 phút giá 25 nghìn” thay cả thời gian lẫn giá. Dùng để mô tả đánh đổi. Nếu muốn đo tác động của phí, giữ món, cỡ, thời gian và chất lượng như nhau, chỉ thay phí. Cho phép đáp án “không mua”.
- **Kế hoạch 60 phiếu** gồm 2 khu vực × 2 loại ngày × 3 ca × 5 phiếu. Đây là hạn ngạch dự kiến. Nêu rõ số thực thu ở thời điểm báo cáo. Nếu không đến Huế, có thể phỏng vấn từ xa người có trải nghiệm phù hợp, ghi cách tuyển và sai lệch tự chọn. Không gán ca quan sát ngoài đường cho người trả lời online.
- **Ví dụ kiểm chứng** gồm giá cùng cỡ, cùng món và cùng kênh ở hai khu vực. Một quán có ba báo giá vẫn là một quán. Ghi ngày, khuyến mại và bằng chứng. Nếu chưa thu, nói đây là kế hoạch. 90 lượt/15 phút chỉ được đưa lên với nhãn “ví dụ nhập thử”, không suy thành 360 khách mua mỗi giờ.

## 4. Biên tập từng slide

Số trang dưới đây là số gốc trong v3. “Phụ lục” nghĩa là giữ để phản biện, không chiếu tuần tự. “Demo” nghĩa là chuyển phần giải thích thành thao tác có kết quả nhìn thấy.

| Trang | Quyết định | Sửa cụ thể và lý do |
|---|---|---|
| 01 · Bìa | Giữ, đổi tiêu đề | “Mở quán cà phê đa kênh ở Huế, nên khảo sát khu vực nào trước?” Để ECOM Huế, môn và nhóm làm dòng phụ. Thay biểu đồ đi lên trang trí bằng bản đồ có A/C để tránh gợi ý đã có tăng trưởng. |
| 02 · Mục lục | Bỏ khỏi mạch nói | Năm dòng lặp lại cấu trúc người xem sắp nghe. Thay bằng một câu nói “Chúng em sẽ chọn hai mốc, đổi một giả định và xem quyết định có đổi không”. |
| 03 · Bối cảnh | Giữ, gộp 05 | Phóng lớn bản đồ, giữ 40 đơn vị và chi phí đi khảo sát. Chỉ giữ 4.947,1 km² nếu ghi là diện tích theo nguồn thống kê. Không dùng lẫn với diện tích tự tính trên hình học. |
| 04 · RQ | Viết lại | Giảm bốn ô khó khăn và bảng bên dưới thành ba câu. Chọn nơi nào, thứ hạng có bền không, giao hàng thay đổi gì? RQ1–2 cũ chuyển thành căn cứ dữ liệu. Nếu giảng viên yêu cầu đủ RQ, giữ bảng đối chiếu ở phụ lục. |
| 05 · Đầu vào/ra | Gộp 03 | Bỏ liệt kê năm ngành. Giới hạn ca cà phê, 3 tâm, 500 m và 1 km. Đầu ra là hai nơi cần kiểm tra và lý do tạm hoãn thuê. |
| 06 · Đối chiếu đề | Phụ lục bắt buộc giữ | Bảng hữu ích nếu giảng viên hỏi về sáu lớp. Ghi 259 đoạn kiệt/ngõ/ngách/hẻm có tên. Chú thích 38 là xác minh pháp nhân, không phải khảo sát hiện trường. |
| 07 · Sáu lớp | Gộp 17 | Trên màn hình chính chỉ giữ tên sáu lớp và độ phủ. Nguồn chi tiết, 31.046 → 30.444, ngày OCHA và hồ sơ dân số sang phụ lục. Dân số là lớp thuộc tính theo phường. |
| 08 · Làm sạch | Phụ lục | Giữ sơ đồ 951 → 772 mẫu + 179 cần duyệt. Vẽ 38 nằm trong 772. Không dạy quy tắc “cùng tên trong 150 m là xóa” cho mọi nguồn. Phân biệt đối chiếu chéo OSM, khoảng cách, địa chỉ và chi nhánh. Dẫn đoạn mã nếu giữ 0,75 và 150–500 m. |
| 09 · GIS | Giữ có chọn lọc | Giữ 40/35/25. Giải thích phân vị trong tập tham chiếu hợp lệ cùng ngành, bán kính. Trục cạnh tranh đảo chiều số quán. Bỏ trọng số khách sạn. Nói rõ ít điểm ghi nhận có thể do thiếu dữ liệu. |
| 10 · Tính mẫu | Gộp 09, bảng đầy đủ sang phụ lục | Giữ 61,84 và khoảng cách C–A 1,97 điểm. Thay phép tính làm tròn sai bằng dòng tính ở mục 2. Ghi “A và B có cùng điểm hai trục”, không suy rằng hai vùng có cùng số khách thực. |
| 11 · Sơ cấp | Giữ, đưa sát demo | Đổi tiêu đề thành “Chúng em sẽ kiểm tra giả thuyết nào tại A và C?”. Phóng lớn 60 phiếu dự kiến và số phản hồi thật. Câu chưa có dữ liệu hiện rất nhỏ. Mỗi mẫu phiếu chỉ cần một câu hỏi. |
| 12 · TAM và hòa vốn | Thay nội dung chính | Ba vòng tròn chỉ được dùng minh họa khái niệm vì chưa có SOM định lượng. Chuyển TAM/SAM/SOM sang phụ lục và thay bằng ca C. Không đưa bộ định phí 45 triệu vào ca C có định phí 48 triệu. |
| 13 · Kiến trúc | Phụ lục | Tách nơi tính GIS, nơi lưu nghiên cứu trên thiết bị và nghiệp vụ máy chủ. Không dùng mũi tên khiến người xem hiểu mọi phiếu tự lên PostgreSQL. |
| 14 · Sáu trang | Chuyển lời dẫn | Nói “Địa bàn để chọn vùng, Mặt bằng để so, Thực địa để bổ sung”. Tránh hứa đã biết khách quanh hai tâm khác nhau thế nào khi mới có chỉ báo không gian. Di sản là bối cảnh, không cần làm một chặng demo riêng. |
| 15 · WeMap | Phụ lục, demo 1 thao tác | Bỏ dải lệnh addSource/addLayer ở phần nói. Chứng minh bằng đổi lớp và mở một điểm. Kiểm tra nền thực tế trước khi tuyên bố SDK đã chạy. |
| 16 · AI | Phụ lục hoặc bỏ | Ví dụ 3.000 so với 2.935 là minh họa. Nếu được hỏi, nêu rõ 2.935 ứng với toàn thành phố. AI không tạo bằng chứng sơ cấp. |
| 17 · Bản đồ | Gộp 07 và 18 | Hai ảnh nhỏ có nhãn khó đọc. Chọn một ảnh toàn màn hình, khoanh Thuận Hóa và ghi chú ảnh MapLibre ngày 26/12 nếu vẫn dùng. Giữ ghi nguồn bản đồ. |
| 18 · Địa bàn | Giữ, rút bảng | Dùng Thuận Hóa 977 POI, 98,8/10.000 dân so với 20,5 chung. Phú Xuân đông dân hơn nhưng mật độ POI thấp hơn. Chỉ kết luận dễ sàng lọc hơn. Bảng 7 cột chuyển dự phòng. |
| 19 · A/C | Giữ làm ảnh dự phòng demo | Giữ cùng tỷ lệ, tâm và màu lớp. Ghi ngay dưới hình “41 quán / 377 POI toàn nhóm” và “14 / 100”. Không biến số quán ít hơn thành bằng chứng thị trường còn trống. |
| 20 · Đảo hạng | Giữ làm cao trào GIS | Có một biểu đồ, hai bảng và một cột giải thích trên cùng trang. Giữ biểu đồ và nhãn trực tiếp cho A, C. Làm B xám. Tại 500 m tô C, tại 1 km tô A. Nói rõ trục tung đang phóng đại khoảng 50–66. |
| 21 · Kiểm thử | Phụ lục | Giữ câu phân biệt kiểm thử phần mềm với hiệu quả thị trường. Thêm liên kết lần chạy, phiên bản và ngày nếu trích số. Không dùng làm bằng chứng rằng các giả định thương mại đúng. |
| 22 · Hạn chế | Gộp kết luận | Giữ ba điều ảnh hưởng quyết định nhất gồm giá thuê thật, nhu cầu theo kênh và khả năng vận hành khi ngập. Chuyển việc cấu hình token thành ghi chú chuẩn bị máy. |
| 23 · Demo | Chuyển thành ghi chú người nói | Không chiếu bảng bấm giờ. Đặt câu hỏi cho lớp dự đoán A hay C, chuyển ngay sang sản phẩm. Dùng lịch 300 giây ở mục 7. |
| 24 · Kết luận | Viết lại sau demo | Sửa mẫu số, nêu điều kiện “ở 500 m” và “khi giao 30%”. Chỉ ra điều gì khiến nhóm đổi lựa chọn. Đóng lại đúng ba câu đã đặt ở đầu. |
| 25 · Cảm ơn | Gộp 24 | Dùng kết luận làm nền hỏi đáp. Đặt cảm ơn ở góc. Giữ ba số quan trọng trên màn hình để trả lời. |
| 26 · Công nghệ | Phụ lục cuối | Giữ sơ đồ kiến trúc ở 13 nếu cần. Chuyển hướng dẫn cài đặt sang README. Không cần chiếu tên biến cấu hình và danh sách lệnh khi bảo vệ nghiệp vụ. |
| 27 · Nguồn | Giữ và làm mới | Tách nguồn dữ liệu, ca tái lập, chứng cứ kiểm thử. Dẫn đúng file JSON và commit đã dùng. Đánh dấu kịch bản A/B cũ không cùng bộ ba. Thông tin Mọt đưa về lần đầu giới thiệu điểm. |

### Nhận xét từ bản kết xuất PowerPoint

- Giữ nền trắng, xanh đậm, số trang và dải kết luận khi có phát hiện mới. Hai dải trên và dưới hiện lặp “ECOM · TP. Huế” cùng tên chương ở hầu hết các trang. Thu gọn để tăng diện tích bản đồ và biểu đồ.
- Các bảng ở 06, 07, 14, 18, 21, 23, 24 tạo nhịp trình bày giống đọc báo cáo. Hai trang liên tiếp nên đổi dạng bằng chứng, chẳng hạn từ bản đồ sang đồ thị thay vì bảng sang bảng.
- Dòng chú thích nhỏ ở 10, 17–21 và 27 có phần cỡ 16 pt. Những điều kiện quan trọng như “mốc lịch sử”, “chưa khảo sát”, “giả định” cần đưa sát con số, nên trên 20 pt nếu có thể. Kiểm tra máy chiếu từ cuối phòng.
- Ở trang 20, nhận diện A/B/C bằng chữ, nét liền hoặc đứt và điểm đánh dấu bên cạnh màu. Tránh dựa hoàn toàn vào màu cam, xanh và xám. Dùng “POI” nhất quán thay cho ba biến thể kiểu chữ.
- Không nhét cả lưu đồ dọc vào một trang ngang. Trích 4 bước “Chọn vùng → So mốc → Thử kênh → Quyết định”. Đặt bản đầy đủ ở tài liệu đọc thêm.

## 5. Chín trang chiếu chính thay cho 25 trang

Giả định có 10 phút gồm 5 phút nói và 5 phút demo, chưa tính hỏi đáp. Đây là phương án biên tập, không phải giới hạn của môn. Nếu chỉ có 5 phút tổng, dùng trang mới 1, 4, 6, 9 trong hai phút và kịch bản rút gọn ba phút.

| Mới | Câu nên đặt trên màn hình | Lấy từ v3 | Thời lượng |
|---|---|---|---:|
| 1 | Với 300 triệu đồng, nên khảo sát đâu khi quán chuyển sang giao hàng? | 1 + 3 | 20 giây |
| 2 | Từ 40 địa bàn, vì sao nghiên cứu sâu Thuận Hóa? | 3–5 + 18 | 35 giây |
| 3 | Sáu lớp cho biết gì và bỏ sót điều gì? | 7 + 8 + 17 | 35 giây |
| 4 | Ba mốc cùng ngành, cùng bán kính, cùng trọng số | 9 + 10 + 19 | 40 giây |
| 5 | Hai nơi cần khảo sát và ba dữ liệu cần thu | 11 + 22 | 40 giây |
| 6 | Nếu tăng bán kính gấp đôi, C có còn đứng đầu? | 20, chưa hiện đáp án | 15 giây |
| — | **Demo trực tiếp, kết thúc ở phần tài chính của C** | 23 chuyển thành ghi chú | **300 giây** |
| 7 | Giao hàng làm thay đổi ngưỡng hòa vốn thế nào? | Thay trang 12 bằng kết quả C | 45 giây |
| 8 | Một đơn mỗi ngày có thể đảo ưu tiên A và C | Bổ sung phép so ở mục 6 | 40 giây |
| 9 | Khảo sát A và C, hoãn quyết định thuê | 22 + 24 + 25 | 30 giây |

Không đọc lại màn hình vừa demo. Trang 7 giải thích nguyên nhân, trang 8 đưa ra phép thử quyết định mới, trang 9 chốt hành động. Đặt trang 20 đầy đủ ngay đầu phụ lục để mở được khi demo lỗi. Có thể giữ bảng yêu cầu đề bài, nguồn, hồ sơ kiểm thử, kiến trúc và AI sau đó.

## 6. Nội dung mới có thể chép sang slide

### Trang 7 mới — Cùng 100 đơn/ngày, vì sao lãi giảm?

Dùng riêng **điểm C, khu vực Lam Cafè**. Giả định một đơn tương ứng một ly, giá 35.000 đ, biến phí 12.000 đ, định phí 48 triệu/tháng đã gồm 18 triệu tiền thuê. Phí sàn 25%, đóng gói 3.000 đ/đơn giao. Số ngày đóng cửa là tình huống thử, không phải dự báo. Tiền ở ba dòng đầu tính bằng triệu đồng/tháng.

| Chỉ tiêu | Tại chỗ, 30 ngày | Kết hợp 30%, 30 ngày | Kết hợp 30%, 23 ngày |
|---|---:|---:|---:|
| Doanh thu | 105 | 105 | 80,5 |
| Phí sàn + bao bì | 0 | 10,575 | 8,1075 |
| Lãi vận hành | **+21** | **+10,425** | **−3,2075** |
| Hòa vốn, đơn/ngày | 70 | 83 | 108 |

**Trên màn hình** chỉ cần ba cột lãi có trục 0 và ba nhãn hòa vốn. Đặt “Mô phỏng” ngay trong tiêu đề. Giữ bảng và phép tính dưới đây cho người thuyết trình.

- Phí sàn trên đơn giao = 35.000 × 25% = 8.750 đ. Chi phí kênh bình quân = 30% × (8.750 + 3.000) = 3.525 đ trên mỗi đơn của quán.
- Biên đóng góp còn 19.475 đ. Số đơn giữ nguyên nên doanh thu không đổi, lãi giảm 3.525 × 3.000 = 10.575.000 đ. Đây là giả định chuyển kênh, chưa tính khách mới.
- Muốn giữ mức lãi 21 triệu với 30% đơn giao, cần làm tròn lên (48 triệu + 21 triệu) / (19.475 × 30) = **119 đơn/ngày**. Công suất 130 trong ca C cho phép thử, chưa chứng minh có thêm 19 đơn/ngày. Đây là câu hỏi TMĐT nên hỏi khách và kiểm tra bằng đơn thực.
- Nghỉ 7 ngày làm mất 7 × 100 × 19.475 = 13.632.500 đ tiền đóng góp. Kịch bản chưa mô hình hóa thiệt hại hàng hóa hay nhu cầu sau ngập.

### Trang 8 mới — Tại sao chưa loại A?

Đây là **phép tính mở rộng từ đầu vào của repo**, chưa phải kết quả kinh doanh hay ảnh chụp ứng dụng. Cùng vốn đầu tư 300 triệu, 30 ngày mở và 30 triệu định phí ngoài thuê mỗi điểm. Giữ giá, phí và bao bì như trên. Giả định cả ba đủ công suất, chưa xác minh công suất A/B.

| Mốc | Đơn/ngày giả định | Thuê/tháng | Lãi tại chỗ | Lãi giao 30% |
|---|---:|---:|---:|---:|
| A · quanh Mọt | 90 | 12 triệu | 20.100.000 đ | **10.582.500 đ** |
| B · Highlands | 105 | 28 triệu | 14.450.000 đ | 3.346.250 đ |
| C · Lam Cafè | 100 | 18 triệu | **21.000.000 đ** | 10.425.000 đ |

C bán hơn A 300 đơn/tháng, tạo thêm 5.842.500 đ biên, nhưng trả thuê cao hơn 6 triệu. A nhỉnh hơn **157.500 đ/tháng**. Chỉ cần C bán thêm 1 đơn/ngày, lãi C tăng 584.250 đ/tháng và vượt A. Chênh lệch này nhỏ hơn sai số hợp lý của giả định sản lượng. Nếu chưa có báo giá thật, không dùng nó để chọn hợp đồng.

**Lời kết đề xuất** — “Ở 500 m, chúng em ưu tiên C theo GIS. Ở 1 km, A vượt lên. Với giả định 30% giao hàng, A và C gần như ngang nhau về lãi. Nếu chỉ đủ một lượt khảo sát cho mô hình kết hợp, chúng em bắt đầu tại A để kiểm tra giả định thuê 12 triệu và 90 đơn/ngày, sau đó đối chiếu C. Chúng em chưa có đủ bằng chứng để đề xuất thuê.”

## 7. Kịch bản demo đúng 5 phút

**Chuẩn bị trước giờ.** Mở một tab Mặt bằng trên đúng bản sẽ chiếu. Nạp bộ ba cà phê qua ca so sánh 500 m. Chuẩn bị ảnh mốc kết quả, một PDF đã mở sẵn và kịch bản tài chính số 03. Nếu muốn bật sáu lớp trên Bản đồ Huế, dùng một tab riêng. Không tìm nút sáu lớp trong Mặt bằng. Kiểm tra phường Thuận Hóa, đúng tên A/B/C và lớp đường đã sẵn sàng.

| Thời gian | Thao tác | Điều người nghe cần thấy |
|---|---|---|
| 0:00–0:30 | Chỉ phạm vi cà phê và ba tâm trong Mặt bằng. | Ba mốc cùng khu vực, không phải ba tin rao. Hỏi “C còn đứng đầu khi đi xa hơn không?” |
| 0:30–1:10 | Chỉ C ở 500 m, so A và B. | C 61,84, A 59,87 và B 53,29. Nêu một lý do C nhỉnh hơn. |
| 1:10–1:45 | Chỉ đổi bán kính sang 1 km. | A 63,16, B 62,70 và C 62,50. Ba mốc cách nhau tối đa 0,66 điểm. Để người xem đọc trước khi nói. |
| 1:45–2:20 | Trở về 500 m. Mở căn cứ và chỉ chỗ chưa có khảo sát. | Chưa có dữ liệu khách và báo giá thuê xác nhận. Nói một câu hỏi sẽ dùng để kiểm tra. Nếu dùng phiếu nhập thử, nói rõ ngay. |
| 2:20–3:30 | Nạp ca tài chính số 03. Chọn C. Đưa số ngày nghỉ về 0, điều chỉnh đơn về 0%, chọn tại chỗ rồi kết hợp 30%. | **Ca số 03 đã đặt sẵn 7 ngày nghỉ.** Phải bỏ gián đoạn trước khi so kênh. Kiểm tra 30 ngày, 100 đơn/ngày, phí 25%, bao bì 3.000 đ. Chỉ lãi 21 → 10,425 triệu, hòa vốn 70 → 83. |
| 3:30–4:05 | Giữ 30% giao, tăng ngày nghỉ từ 0 lên 7. | Mở 23 ngày, lỗ 3,2075 triệu, cần 108 đơn/ngày. Hỏi “Công suất 130 có bảo đảm bán được 108 đơn không?” |
| 4:05–4:35 | Mở khuyến nghị và bản lưu đã chuẩn bị trong hồ sơ thử nếu có. | Chỉ vào dữ liệu còn thiếu, nêu điều kiện đánh giá lại. Không coi lịch sử thử là quan sát thật. |
| 4:35–5:00 | Mở bản PDF chuẩn bị sẵn, chỉ đúng phạm vi, nguồn và kết luận rồi về slide 7 mới. | Nêu rõ mục nào được xuất. Nếu PDF không hiển thị cùng kịch bản giao hàng, chỉ chứng minh phần GIS và dùng ảnh tài chính riêng. |

**Nếu chỉ có 3 phút demo** — 30 giây nhận diện ba điểm, 45 giây đổi bán kính, 65 giây đổi kênh, 20 giây thử lũ và 20 giây chốt hai dữ liệu cần thu. Bỏ thử nhập SAM lớn hơn TAM, chuyển nhiều trang, AI, đăng nhập và chờ tải PDF.

**Nếu gặp sự cố** — Khi dữ liệu đường chưa sẵn sàng, dùng ảnh trang 20 thay cho điểm đang tải. Khi nền WeMap không lên, dùng trang 17 đã ghi đúng nền. Nếu số tiền lệch, kiểm tra ngày nghỉ, điểm đang chọn, phí, bao bì và tổng định phí. Nếu vẫn khác, dùng ảnh có đầu vào, nói rõ đây là bản ghi trước buổi bảo vệ. Không sửa cấu hình hay thay số để khớp kết luận giữa giờ.

