# Nghiệm thu /hue: bản đồ, sàng lọc vị trí và khảo sát Huế

Mốc kiểm thử lịch sử: `cee80b76f2c19e73588ae2075562cb37f9f9063b`, so với #27 `c0f767642edee8d685c9907f65b8a41f2ec34845`. Hướng dẫn và số liệu dưới đây cập nhật ngày 16/12/2026 từ phiên bản #28 (`fcc57b3`). [Slide chạy cục bộ](hue-demo.html) · [Nguồn và quyền](../research/hue-defense.md) · [Bộ nhập](hue-gis-import.md) · [Ma trận gốc](hue-acceptance.md). Đạt ở đây là đạt trong phạm vi kiểm thử nêu rõ, không phải xác nhận thực địa. “Một phần” là có thao tác dùng được nhưng còn thiếu nguồn hoặc chức năng. Không cộng các bộ kiểm thử có phần giao nhau.

## Thử trực tiếp trên bản đồ

- Mở `/hue`, không lọc. **Kinh doanh** mở danh sách 968 vị trí mẫu (17 điểm công ty OSM, 951 cơ sở Overture), không cần từ khóa. Gõ `nguyen danh`, chọn Công Ty TNHH Nguyễn Danh ở phường Hương An (19804). Thẻ ghi địa chỉ 9 Đường số 3, Cụm công nghiệp An Hòa, Hương An, Huế; WGS84 **16.48849, 107.54121** (vĩ độ trước); hai nguồn node/14305328583 và node/14305374217 là **một** vị trí chưa xác minh. Đóng, chọn **Địa điểm**, tìm `mot`: Mọt, quán cà phê, 13 Kiệt 64 Nguyễn Công Trứ, Thuận Hóa, **16.46958, 107.59834**, node/9852477504. Giờ thiếu để trống có nhãn. Không suy diễn địa chỉ pháp lý.
- Điểm công ty là vòng tím, cơ sở là vòng chàm, từ zoom 13 và có tên từ 14; địa điểm có tên từ zoom 13, đường từ 15, có thể tắt nhãn. SDK tránh va chạm, không bảo đảm mọi tên cùng xuất hiện. Tại 107.518412,16.481214 (kinh độ trước), thử cụm ở zoom 13 và danh sách chồng ở 17: chọn riêng node/14305374229 thay cho node/14305328595. Danh sách nêu loại, địa chỉ nếu có, địa bàn và ID. Thống kê ở dưới bản đồ; không cần mở bảng phân tích để tra điểm.
- Kích thước lịch sử ở `cee80b7`, không áp dụng cho bố cục hiện tại. Đo trực tiếp `getBoundingClientRect` (px CSS, Chromium, lần lượt toàn cảnh → công ty → quán, 1 lượt/kích thước): 1366×768 canvas ban đầu 916×432 tại (405,282), thẻ khi chọn 328×512 tại (994,236). 390×844 canvas 364×331 tại (13,478); khi chọn, nhãn cả hai điểm ở y=220–275, bảng kéo bắt đầu y=372. Kiểm tra tên, nguồn, tọa độ, đóng và không tràn ngang bằng [E2E](../../tests/e2e/hue-fieldwork.spec.ts). Không phải máy điện thoại thật.

## Chọn nơi khảo sát, không chọn mặt bằng thuê

**Chấm vị trí → So sánh 3 quán mẫu → Ăn uống → 1 km**. Tất cả điểm ăn uống kể cả tâm, không riêng cà phê. Tâm là POI công khai, không phải tin cho thuê. Chỉ số sàng lọc; OSM 03/12/2026, Overture 18/11/2026; dân số theo hồ sơ sắp xếp 2025.

| Theo thứ tự ghim | POI mọi loại | Ăn uống | Công ty OSM + cơ sở Overture | Đoạn chính + nội bộ | Mật độ × πr² | Phân vị nhu cầu / cạnh tranh đảo / tiếp cận | Điểm |
|---|---:|---:|---:|---:|---:|---|---:|
| A · Mọt, Thuận Hóa | 661 | 301 | 1 + 136 | 27 + 207 | 41.053,60 | 97,37 / 2,63 / 97,37 | 64,21 |
| B · Highlands Coffee, An Cựu | 166 | 71 | 0 + 147 | 35 + 240 | 10.397,71 | 92,11 / 7,89 / 100 | 64,61 |
| C · Mr. Rado, Vỹ Dạ | 62 | 26 | 0 + 48 | 14 + 226 | 17.478,93 | 92,11 / 7,89 / 97,37 | 63,95 |

B hơn C **0,66 điểm**; nên đo thêm tiền thuê, lưu lượng và đối thủ thực tế tại cả hai. Đây không phải chênh lệch có ý nghĩa thống kê. Nhu cầu cộng số điểm kinh doanh mẫu (nay gồm cả Overture) với dân số đại diện theo mật độ địa bàn tâm; diện tích vẫn là cả vòng khi vượt biên. Đường cắt vòng tính một lần mỗi đoạn, không phải chiều dài hay lưu lượng. Mức chia đoạn OSM ảnh hưởng điểm. Không đếm hai điểm cần duyệt. Dùng ảnh chụp đầy đủ, độc lập bộ lọc của chế độ bản đồ.

Mỗi ngành × bán kính dùng một tâm tham chiếu mỗi địa bàn đủ dữ liệu (POI gần trung bình tọa độ POI của địa bàn). Phân vị = 100 × (số thấp hơn + nửa số bằng) / số tâm, đảo dấu số đối thủ trước khi tính. B và C có số đối thủ khác nhau nhưng cùng vị trí giữa các mốc tham chiếu. Mẫu 38 tâm ở 1 km cho ăn uống. Dưới 5 tâm, thiếu lớp quan trọng, địa bàn không có trong mẫu, vòng không có POI hoặc không có đoạn đường phù hợp: không xếp hạng. Mặc định ăn uống 40/35/25, bán lẻ 45/30/25, lưu trú 35/40/25; điều chỉnh hai trọng số, phần còn lại dành cho tiếp cận. Tổng 100%, xem đóng góp và đặt lại. So sánh 2–3 ghim, thử 0,5/1/2 km. Không dùng điểm sáu yếu tố của bảng cà phê toàn phường cũ để so với điểm ghim.

Khoảng trống = dân số hồ sơ / POI cùng ngành. Theo thứ tự có tỷ lệ / ghi nhận 0 nhưng có POI khác / thiếu dữ liệu: ăn uống **29/9/2**, bán lẻ **27/11/2**, lưu trú **24/14/2**. Hai địa bàn thiếu POI: Nam Đông và Long Quảng. Không chia cho 0; vàng và xám không vào hai danh sách. Năm tỷ lệ cao nhất trong nhóm từ trung vị dân số trở lên là gợi ý kiểm tra; năm thấp nhất là dấu hiệu bão hòa, không phải doanh số. Đan Điền chỉ có 1 POI ăn uống trong tổng 4 POI; Hóa Châu 3/11. Cảnh báo mẫu thưa dưới 5 POI ngành không loại bỏ sai lệch độ phủ.

## Ma trận nghiệm thu

Đối chiếu từng mã nền và các ca EC ở [bảng #27](hue-acceptance.md). Bảng sau ghi phần kiểm lại và thay đổi. Tệp kiểm thử dưới `tests/features/hue-*.test.ts` và `tests/e2e/hue*.spec.ts`. Số đo hiệu năng và cache lịch sử trong bảng gốc không phải phép đo mới.

| Phạm vi | Kết quả | Bằng chứng, phần còn thiếu |
|---|---|---|
| HUE-01 | Một phần | 968 vị trí mẫu ở 35 địa bàn + 2 chờ duyệt, không đếm pháp nhân. 25 ca GIS giả lập (155 phép kiểm), chưa có phép xuất bản dữ liệu GIS. |
| HUE-02 | Một phần | Không khóa dùng nền trơn. Với cấu hình giả, chặn proxy ở trình duyệt trả 503: một yêu cầu tự động, không lộ giá trị thử trong HTML/URL, còn một canvas. Kiểm thử thành công dùng style và tile mô phỏng, không xác nhận dịch vụ thật. |
| HUE-03, HUE-04, HUE-05, HUE-06, HUE-07 | Đạt cục bộ | Nhãn theo zoom, địa giới, mật độ, đường/kiệt, phân nhóm POI; map-view, wards, roads, points, consistency. Sáu lớp giữ nguyên. |
| HUE-08, HUE-09, HUE-10, HUE-11, HUE-12, HUE-13, HUE-14 | Đạt cục bộ | VI/EN, tuyến, tìm theo lớp, bảng kéo, cụm/chồng, lựa chọn và đo vẽ. Ví dụ và kích thước ở trên. |
| HUE-15 | Một phần | URL/F5/Back của bản đồ và khảo sát hai tâm giữ nguyên; ghim chấm mới chỉ trong phiên, không đưa vào URL. Không thử thiết bị vật lý thứ hai. |
| HUE-16, HUE-17, HUE-18, HUE-19, HUE-20 | Đạt cục bộ | Thống kê, so địa bàn, khảo sát vùng, đối thủ và nhiệt; stats, ward-analysis, survey, market và E2E #27. |
| HUE-21, HUE-22 | Đạt theo phạm vi ba ngành | Bảng vùng, hai tốp năm, vòng ghim, trọng số và kết luận; site-score, site-comparison-gaps và fieldwork. Không mô hình y tế/AI. |
| HUE-23 | Một phần | Tải song song có thử lại, lỗi từng lớp, không dựng lại canvas. Tính trước 38 tâm × 3 ngành × 3 bán kính và khung bao đường, không trì hoãn tải đường. |
| HUE-24, HUE-25 | Đạt cục bộ | Bộ hồi quy PostGIS tạm, kiểm nhất quán dữ liệu và bộ nhập ngoại tuyến. Trang không phụ thuộc PostGIS. |
| HUE-26, HUE-27, HUE-28, HUE-29 | Một phần | 11 ảnh điểm đến có ghi công, chín neo POI và hai mốc tham quan bổ sung; ba công trình trong mục lễ hội; lọc mốc, triều vua, trạng thái, kiến trúc. UNESCO 678 là quần thể. Thiếu bộ phân hạng đầy đủ và lớp lịch sử được phép, chưa xác nhận hiện trạng mới. |
| HUE-30 | Một phần | Tìm công trình gần nhất, dẫn nguồn quản lý; không có đa giác bảo vệ hợp pháp, không phán quyết khả năng kinh doanh. |
| HUE-31, HUE-32, HUE-33 | Một phần | 37 ứng viên theo tên; lọc món, giờ phục vụ khác giờ mở cửa, giá theo phần và đơn vị, trung vị, cỡ mẫu, ngày, xóa. Chưa có mẫu thực địa hoặc chuỗi nguyên liệu xác minh. |
| HUE-34, HUE-35 | Một phần | Ghi món chay và tuổi thương hiệu theo bằng chứng; chưa chuyển lịch âm Việt, chưa xác nhận lịch ngày chay, năm thành lập, chuỗi chi nhánh thật. |
| HUE-36, HUE-37 | Một phần | 12 địa danh, 8 neo, hai vai trò sản xuất có nguồn ở cấp làng (Thủy Xuân, Thanh Tiên). Không có hồ sơ nghệ nhân đồng ý công bố, không định vị nhà riêng. |
| HUE-38, HUE-39 | Một phần | 8 mục sản phẩm/trải nghiệm, không phải 8 chứng nhận. Một nguồn nêu gia vị Bún bò Huế 5 sao; thiếu quyết định, thời hạn, đơn vị, kênh bán. Ba liên hệ khảo sát chưa xác minh. Có lọc và ghi bằng chứng, không ghép công ty theo tên. |
| HUE-40 | Một phần | Tính lịch, ngân sách và đặt cọc áo dài theo đầu vào. Thiếu thời lượng để kết thúc chưa biết, không tự điền giá. |
| HUE-41 | Một phần | So bốn phường đại diện, đoạn cầu, đếm quanh hai đầu 250 m và khoảng cách thẳng. Thiếu Cầu Bạch Hổ, đường dẫn có thể nằm trong đoạn cầu; không có mạng đi bộ hay ranh hai bờ chính thức. |
| BS-01, BS-02 | Một phần | Cơm hến và Cồn Hến; lọc nghề, phân biệt nơi làm/trải nghiệm/bán. Không lấy tên quán, vị trí gần hoặc cùng loại hàng làm chứng cứ. |
| BS-03, BS-04 | Một phần | 5 sự kiện, 4 neo; lọc theo ngày Việt Nam, mô phỏng chuyển và khôi phục ngày khai mạc. Tra 1 km Ngọ Môn: 146 điểm ăn uống/mua sắm, 34 có giờ; chưa biết giờ tan diễn. Kế hoạch áo dài tính theo đầu vào. |
| BS-05, BS-06 | Một phần | Tại mục di sản, xem cạnh nhau ảnh cục bộ hoặc phát/dừng âm thanh sau xác nhận quyền, nhập nguồn và lời chép. Đổi điểm/đóng xóa phiên; không tự phát hay tải lên. Chưa có kho được phép, thanh trượt ảnh đồng góc hoặc thống kê lượt nghe. |
| BS-07, BS-08, BS-09, BS-10 | Một phần | Hai bờ, mùa thanh trà tách khỏi tồn kho, bối cảnh Tam Giang và A Lưới. Chưa có xác nhận trong ngày, ba mắt xích, lịch đón khách, bản ghi hoặc sự đồng ý kể chuyện. |
| BS-11, BS-12 | Một phần | Hành trình 7 điểm, đổi thứ tự, giữ điểm bắt buộc, gợi ý ngày mưa theo loại. Không bảo đảm có mái che, giờ/giá, đường an toàn. Tự báo ghé, phản hồi lưu máy, chỉ tổng hợp khi đồng ý, có xóa. Không có xác nhận tại điểm, chuyển đổi nhiều người, chia sẻ hành trình hoặc mẫu đại diện. |
| EC-01, EC-02, EC-03, EC-04, EC-05, EC-06, EC-07, EC-08, EC-09 | Hồi quy đạt | Lớp, trạng thái trống, tên thiếu, chọn chồng; hue-resilience, hue, map-clusters, points. |
| EC-10, EC-11 | Giới hạn nhận dạng | Tách ID, địa chỉ và tọa độ; thử chi nhánh bằng dữ liệu tổng hợp, không xác nhận pháp nhân thật. |
| EC-12, EC-13, EC-14, EC-15, EC-16, EC-17, EC-18, EC-19, EC-20 | Hồi quy đạt | Tìm, bàn phím, đổi zoom/cỡ/thẻ, khôi phục URL #27. Không bao gồm ghim chấm mới. |
| EC-21, EC-22, EC-23, EC-24, EC-25, EC-26, EC-27, EC-28, EC-29 | Hồi quy đạt | Hỏng/chậm, thiếu WebGL, lỗi nền, mép bản đồ, VI/EN, màn hình và bàn phím. |
| EC-30, EC-31, EC-32, EC-33, EC-34, EC-35 | Hồi quy theo bộ kiểm | Mẫu số, biên, đường qua nhiều phường, thay lọc, CSV và phiên bản. Đã thay tệp dữ liệu công khai trong nhánh; không thử lại đổi cache trên máy chủ thật. |

## Kiểm lại bản tích hợp

Bản dựng production `d239c5e9ff7f5aeebae260d9d0e848528e78ba95`, không DB, cổng 3431: [đối chiếu năm lượt mỗi bản](hue-defense-baseline.md). Cả 20 lần tương tác kiểm ba điểm đúng và hiện trên màn hình trong 37,7–152,3 ms. Chỉ vẽ lại vòng khi bản đồ đủ hiện (từ 25% canvas); khi trở lên, đọc các vòng A/B/C theo bán kính hiện tại. Không coi số đo trên một máy là cam kết cho thiết bị khác. [Kịch bản và bản dự phòng](hue-coffee-demo.md); trình đối chiếu slide kiểm 141 phép so (mỗi phép một khẳng định), không kiểm tự động mọi câu văn.

## Số đo lịch sử của `cee80b7` (không dùng video và số đo cũ cho bản bảo vệ mới)

- `bun test tests/features/hue- scripts/hue/gis191.test.ts`: 624/624, 30 tệp, 1.729.152 phép kiểm. Riêng GIS 18/18, 79 phép kiểm. `bun run scripts/check-hue-demo.ts`: 79 dòng kiểm đạt, 22 số liệu so sánh. Không kiểm tự động mọi câu trên slide.
- Bản dựng cô lập `env -i`, `bun --no-env-file run build`, standalone tại 127.0.0.1:3487, không DB/Docker: Chromium 19/19 trong ba tệp Huế. Không gắn hay gọi chat ở /hue. Tiếp đó chạy một vòng cổng cục bộ theo thứ tự static (kiểu, lint, định dạng, diff, sinh schema không đổi), database (PostGIS tạm, 1.407/1.407, 224 tệp), browser (build, pilot, E2E 184/184, kiểm bố cục 32/32). Không truy cập production.
- Video dự phòng ngoài Git: `hue-cafe-cee80b7.mp4`, H.264 1440×960, 57,72 giây, 1.443 khung, không tiếng. FFprobe đọc luồng; FFmpeg giải mã hết không lỗi; đối chiếu 12 khung lấy cách 5 giây. SHA-256 `e6bb3a52e53a16099022fbca23ca424936e235d54915f08a2a0e2407eed1e747`. Cùng thư mục có ảnh overview, company, cafe ở hai kích thước.
- Ba lượt rà soát độc lập tại `ef3ae47331d6db973e6de9e354635170a690bf39`, không phải xác nhận độc lập bản cuối. Đã sửa lỗi ghi đè mẫu, thừa nhận thiếu dữ liệu, nguồn và đơn vị, lọc bán lẻ, quyền nhập, kiểm từng cột slide và tràn di động. Phần sau do người tích hợp kiểm thử. Cảnh báo kiểu Python ở trình tính GHSL cũ nằm ngoài phạm vi, không sửa tệp này.
- Muốn tăng quy mô công ty: cần quyền lấy, lưu và tái phân phối kèm điều kiện ghi công/sửa/gỡ, dịch vụ 191 ổn định hoặc bản xuất theo ngày. Hoặc danh sách hợp pháp và hợp đồng địa mã hóa cho phép lưu, tái sử dụng, có hạn mức và chi phí được duyệt. Không có bản ghi GIS mới. Thử nghiệm bản sắc cần khảo sát 3 món tại 12–20 cơ sở ở ≥2 địa bàn, 2 nghề có xác nhận nơi làm và bán, giờ sự kiện và quyền tư liệu. Chưa thu 200–500 quan sát giá có nguồn, đơn vị và thời điểm; phiếu cục bộ không phải khảo sát toàn thành phố.
