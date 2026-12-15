# Nghiệm thu bản đồ nghiên cứu thị trường Huế

> **Mốc lịch sử, không dùng số cũ cho slide.** [Bản đối soát 16/12/2026](../research/hue-defense.md) cập nhật 2.935 POI (1.750 có tên), 17 điểm công ty OSM + 951 cơ sở Overture trong mẫu và 2 điểm chờ duyệt ngoài mẫu.

Đối chiếu đặc tả 25 đề xuất và 35 tình huống, SHA-256 `963d28591750d66b41e633271918db67260d0061720b0346d5cd2adcb6e90237`. Bản gốc `e9e34ace39412e4233959391cda7ce048bcaba3d` đã có #26. Bản ứng dụng được kiểm tra và đo cuối: `ce091567f0717ac979df59dccfb88c3c16283e1b`. Các commit tiếp theo chỉ lưu bằng chứng. Không triển khai lên máy chủ.

**Kết luận:** 21/25 mục đạt trong phạm vi nghiệm thu cục bộ; 4 mục có giới hạn về nguồn, dịch vụ, thiết bị hoặc hiệu năng. 35/35 tình huống hồi quy có bằng chứng trong phạm vi ghi ở từng dòng, gồm 34 đạt và 1 có giới hạn về định danh. Không phải 60 phép thử độc lập trên trình duyệt. “Đạt” áp dụng cho tiêu chí nghiệm thu, không bao gồm mọi ý tưởng mở rộng. “Giới hạn” chỉ rõ phần chưa thể kết luận.

- [Nguồn sơ cấp và quyền sử dụng](../research/hue-roadmap-sources.md) · [Quy tắc nhập OSM](../../public/hue/OSM.md) · [Báo cáo chất lượng](hue-quality.json) · [Đối chiếu PostGIS](hue-postgis.md) · [Kịch bản tám phút và phiếu dự phòng](hue-coffee-demo.md).
- Dưới đây, `U: tên` chỉ `tests/features/hue-<tên>.test.ts`; **B** là [10 ca Chromium trên /hue](../../tests/e2e/hue.spec.ts); **R** là [5 ca chịu lỗi và hồi quy](../../tests/e2e/hue-resilience.spec.ts). **Đo riêng** là thao tác bổ sung trên bản dựng cục bộ, không phải ca trong CI. Mã ứng dụng ở [src/features/hue](../../src/features/hue/), trang ở [src/app/hue](../../src/app/hue/).

## Bốn đợt tích hợp

| Mục | Kết quả | Đối chiếu và giới hạn |
|---|---|---|
| HUE-01 | Giới hạn | `U: osm, points`. 456 POI thương mại có tên, loại phù hợp và đường từ nguồn, nằm trong 2.936 POI. Riêng 34 node công ty → 19 vị trí: 17 mẫu và 2 cần duyệt, 15 cặp trùng tên và tọa độ giữ cả ID. Không node nào có mã doanh nghiệp để đếm pháp nhân. Có nguồn, địa chỉ khi có và mức xác minh; không dùng tâm xã. Chưa có quyền nhập GIS Huế 191; không nhập Overture. Không coi 456 là công ty đã đăng ký. |
| HUE-02 | Giới hạn | `U: map-view, wemap`; B đổi nền, phát sinh yêu cầu tile, giữ canvas và lựa chọn, ghi công, lỗi và thử lại. SDK WeMap thật, chỉ proxy cùng nguồn; đường thành công dùng style, metadata và tile rỗng mô phỏng. Proxy cục bộ không có khóa trả 204; chưa xác nhận hình ảnh hay quyền dịch vụ trực tuyến. |
| HUE-03 | Đạt | `U: map-view, map-clusters`. Đo riêng 1440×900: tâm 107.588,16.46 ở zoom 11,6 đọc được Phú Xuân và Thuận Hóa bên trên điểm; 107.265,16.245 ở 10,1 đọc được A Lưới 1–5. Tắt nhãn loại cả vùng bấm ẩn, không nhân đôi chữ của nền. Không bổ sung nhãn sông hay số nhà không có nguồn. |
| HUE-04 | Đạt | `U: wards, ward-controls, workspace`; B/R. Chọn theo mã hoặc vùng, bỏ chọn, cô lập, chỉnh độ trong, xem giáp ranh, xuất GeoJSON. Viền và tô màu độc lập; chỉ cần một trong hai để chọn phần trong. |
| HUE-05 | Đạt | `U: wards, ward-controls`. 130.247/10,38 ≈ 12.548 người/km² ở Phú Xuân; 27.862/592,48 ≈ 47 ở Phong Điền. Đổi chỉ tiêu cập nhật thẻ, màu và chú giải 5–7 khoảng, chia đều/phân vị; không chia cho 0. Dùng diện tích hồ sơ 2025, xem cảnh báo dưới đây. |
| HUE-06 | Đạt | `U: roads`; R xác nhận 259/30.444 đoạn, đặt lại khi tắt đường; B chọn Kiệt 2 Lê Thánh Tôn. Đường nhỏ từ zoom 12, kiệt từ 14. 679 đoạn qua nhiều địa bàn có số mét phân bổ. Lọc chỉ kiệt ẩn cả đường chính, cần bỏ lọc để xem tiếp cận. |
| HUE-07 | Đạt | `U: osm, points, consistency`. Đếm `kind` tệp gốc: 407 nhà hàng, 328 thờ tự, 318 cà phê (83 không tên), 151 khách sạn, 92 đồ ăn nhanh, 92 trường, 91 nhiên liệu, 72 tiện lợi. 1.185 POI không tên; hai xã chưa ghi nhận. Không tự điền điện thoại/website. |
| HUE-08 | Đạt | `U: workspace-detail, search`; B VI → EN → VI giữ Phú Xuân, 130.247 ↔ 130,247 và chính canvas cũ. Địa danh và thuộc tính gốc không dịch. |
| HUE-09 | Đạt | `U: search, roads, consistency, map-clusters`. `phu xuan` phân biệt phường, cầu ba đoạn và POI; tô cả tuyến liên thông, cho xem từng đoạn. 1.897 tuyến có tên, phân biệt tuyến rời bằng địa bàn và ID đại diện. |
| HUE-10 | Đạt | `U: search, consistency`; B. `19753` → Phú Xuân, `cong ty` → 17; đi qua 17 dòng bằng phím, đo riêng bấm lần lượt 17 dòng thu 17 liên kết OSM khác nhau. 30 dòng/trang, có tổng và phân trang. Lọc `kind=cafe` đúng 318; tìm chữ còn có thể khớp tên ngành khác. |
| HUE-11 | Đạt | B kiểm tra 4 loại × 3 kích thước (1366×768, 1440×900, 390×844): tiêu đề, số chính và nút đóng trong vùng nhìn; đóng trả tiêu điểm. `U: workspace-detail` kiểm tra ba mức bảng kéo. |
| HUE-12 | Đạt | `U: map-clusters`; B mở cụm thực, chọn riêng điểm trùng. Đo riêng `querySourceFeatures` lúc SDK `idle`, zoom 8,60, khử trùng theo `cluster_id` hoặc ID điểm: toàn bộ 13 cụm chứa 2.933 + 3 lẻ; cà phê 6 cụm chứa 317 + 1; khách sạn 5 cụm chứa 151 + 0. |
| HUE-13 | Đạt | `U: map-clusters`; R chọn nhanh. Vùng dùng viền và màu nhẹ, không đánh dấu từng đỉnh; đường đậm theo tuyến, vòng công ty ưu tiên hơn chấm POI; một lựa chọn chính ngoài so sánh. |
| HUE-14 | Đạt | `U: tools`; B đo không chọn nhầm vùng, hủy, nhập tọa độ, sao chép “Vĩ độ 16.47152, Kinh độ 107.60120”. GeoJSON vẫn kinh độ trước. Có toàn màn hình/dự phòng, tỷ lệ, đo, vẽ, bán kính; không tự lấy GPS. Không làm các tùy chọn in/ảnh. |
| HUE-15 | Giới hạn | `U: share`; B kiểm F5, Back, chia sẻ hai tâm và mở trong ngữ cảnh Chromium mới 390×844. Bỏ riêng tham số sai, chờ tệp chứa ID, báo ID mất; chỉ đưa tâm nhập tay vào lịch sử khi chủ động chia sẻ. Chưa thử trên thiết bị vật lý thứ hai. |
| HUE-16 | Đạt | `U: stats`; B Phú Xuân → đặt lại. Toàn thành phố: 1.432.986 người, 40 đơn vị, 30.444 đoạn, 2.936 POI, 17 điểm mẫu. Phú Xuân: 130.247 người, 10,38 km², 488 POI, chưa có điểm công ty mẫu. Khung nhìn dùng hộp bao đoạn, không suy ra dân số. |
| HUE-17 | Đạt | `U: ward-analysis`; B tải CSV. Tối đa năm địa bàn, ba cột mỗi bảng; hoán đổi, bỏ ở giới hạn và khi ngoài bộ lọc. Dữ liệu theo nhóm, trên 10.000 dân, đường/kiệt, kỳ và độ phủ. |
| HUE-18 | Đạt | `U: survey, tools`; B nhập từng phím `0.75`, từ chối 60 km, đổi nhanh, xóa. Biên được tính, hợp khử trùng: hai tâm thử chồng nhau có 40 + 155 − 17 = 178 POI. Hai tâm demo có 81,61/73,14 km đường đã cắt. Cảnh báo vượt biên lấy mẫu, không nội suy dân số. |
| HUE-19 | Đạt | `U: market, consistency`; B. Cà phê: 318 toàn thành phố, 80 Phú Xuân, 139 Thuận Hóa; vòng 1 km A/B là 56/96 kể cả tâm, 55/95 điểm khác. Gần nhất khác tọa độ 17/109 m. Có cảnh báo thưa và hạn chế địa bàn. Dịch vụ bổ trợ dùng mọi nhóm trong địa bàn. |
| HUE-20 | Đạt | `U: market, map-clusters`; B đổi trường → khách sạn → cà phê → mọi POI. Chuyển điểm/cụm/nhiệt, không vẽ chồng toàn bộ chấm; chỉnh bán kính, cường độ và độ trong. Nhiệt là độ tập trung ghi nhận, không phải nhu cầu. Không làm nhiệt công ty vì mẫu nhỏ. |
| HUE-21 | Đạt | `U: ward-analysis` so cả hai tốp năm trên 40 đơn vị. Dân số: Phú Xuân, Thuận Hóa, An Cựu, Thuận An, Chân Mây - Lăng Cô. POI: Thuận Hóa, Phú Xuân, Thủy Xuân, Vỹ Dạ, Kim Long. Đổi ngành tính lại; xử lý đồng hạng và thiếu số. |
| HUE-22 | Đạt | `U: coffee-score`; B chặn tổng sai, đặt lại. Dân số/giáo dục/cạnh tranh/đường/du lịch/hỗ trợ: 25/20/20/15/10/10%. Đủ 25/40 địa bàn; 15 nơi không có ghi nhận cà phê không được xếp. Thuận Hóa 78,32; Phú Xuân 75,23. Điểm toàn phường, không dự báo doanh thu. |
| HUE-23 | Giới hạn | `U: loading`; B/R và bảng đo bên dưới. Ưu tiên địa giới, gom tải cùng URL, hủy yêu cầu cũ, thử lại khi đang chờ hoặc lỗi, một bản đồ. Vẫn tải trọn lớp đường để tìm và thống kê; thời gian tương tác tăng. Chưa dùng vector tiles địa phương hoặc Web Worker. |
| HUE-24 | Đạt | [7 ca PostGIS](../../tests/db/hue-spatial.integration.test.ts) trên DB tạm: GiST, `ST_DWithin`, gần nhất, `ST_Covers`, `ST_Intersection`, mét theo `geography`. Hai tập cà phê trùng ID và thứ tự; mọi POI vòng B là 729 thay vì 728 do ellipsoid khác mặt cầu. Không thêm phụ thuộc DB cho trang. |
| HUE-25 | Đạt | [Bộ kiểm tra](../../scripts/hue/quality.py), [nhập tạm](../../scripts/hue/import.sh), `U: consistency`, B và [CI](../../.github/workflows/release-checks.yml). So số lượng, hàm băm, hình học, gán lại điểm, trùng và chiều dài. `changes` so lần trước; số cố định thuộc ảnh chụp riêng. `auditSha` là mốc kiểm dữ liệu, không phải HEAD. 13 đạt, 1 cảnh báo, 0 lỗi. |

## Hồi quy

| Mục | Kết quả | Phép kiểm và quan sát |
|---|---|---|
| EC-01 | Đạt | R tắt cả sáu lớp, còn công cụ, canvas và nút khôi phục. |
| EC-02 | Đạt | R tắt lớp đang chọn, xóa thẻ và `sel`; giữ lựa chọn nếu vẫn còn lớp hợp lệ. |
| EC-03 | Đạt | R và `U: map-view` tắt viền, giữ tô màu và chọn vùng; chiều ngược lại dùng mặt trong suốt. |
| EC-04 | Đạt | R từ 259 đoạn tắt đường, bỏ và khóa lọc kiệt; bật lại 30.444. |
| EC-05 | Đạt | `U: stats, points`, báo cáo QA: Nam Đông và Long Quảng chưa ghi nhận POI. |
| EC-06 | Đạt | B Phú Xuân báo “Chưa có điểm trong mẫu”; có 27/40 đơn vị như vậy. |
| EC-07 | Đạt | `U: search, workspace-detail, points`: loại và địa bàn thay cho tên thiếu; giữ ID. |
| EC-08 | Đạt | `U: workspace-detail` đường không tên `way/4848` có mã phụ và loại đường VI/EN; 27.391 đoạn không tên không bị loại khỏi bản đồ. |
| EC-09 | Đạt | B tại 107.518412,16.481214 mở hai lựa chọn, chọn `node/14305374229` thay vì `node/14305328595`. |
| EC-10 | Giới hạn | Đo riêng `review=1`, tìm `hung huy group`: cùng địa chỉ nguồn, hai mã `node/14305374224` và `node/14305328590`, Hưng Lộc và Lộc An. Phân biệt được bản ghi, chưa xác minh hai pháp nhân bằng mã đăng ký. |
| EC-11 | Đạt | `U: points, osm` thử hai cơ sở cùng tên khác tọa độ; giữ riêng cả hai điểm cần duyệt ngoài mẫu. Không tuyên bố đó là chi nhánh thật. |
| EC-12 | Đạt | B `phuong phu xuan`, `cho dong ba`, `kiet 2 le thanh ton` khớp tên có dấu. |
| EC-13 | Đạt | B `19753` trả Phú Xuân đầu tiên, chọn ghi `wards:19753`. |
| EC-14 | Đạt | `U: search` gợi ý đổi từ khóa; R danh sách rỗng khi không khớp. |
| EC-15 | Đạt | R 64 ký tự, dấu cách và 448 ký tự; trang và thanh bên không tràn ngang, Escape xóa được. |
| EC-16 | Đạt | R sáu lần chọn liên tiếp, chỉ còn Thuận Hóa `19789`. |
| EC-17 | Đạt | R phóng 12 lần, thu ba lần, còn một canvas và chọn tiếp được. |
| EC-18 | Đạt | R 1024×700 → 1440×820 → 1366×768; chiều rộng canvas lệch khung tối đa 3 px, còn chọn được. |
| EC-19 | Đạt | R chuyển thẻ trình duyệt rồi quay về, giữ một canvas và tương tác. |
| EC-20 | Đạt | B F5 và Back phục hồi lựa chọn, ngữ cảnh mới đọc lại hai tâm, ngành và 56/96. Giới hạn thiết bị như mục chia sẻ. |
| EC-21 | Đạt | R chặn GeoJSON POI, phần khác hoạt động; thử lại riêng tệp lỗi, hết báo lỗi. |
| EC-22 | Đạt | R giữ phản hồi chậm, thấy đang tải và thử lại trước khi tệp cũ xong. `U: loading` phản hồi cũ không ghi đè kể cả khi bỏ qua hủy. |
| EC-23 | Đạt | R cho WebGL trả `null`, còn tìm kiếm bàn phím, danh sách và thông báo thay thế. |
| EC-24 | Đạt | B lỗi proxy, thử lại, không thay canvas và không mất lớp địa phương. Không cần dịch vụ thật để kiểm đường lỗi. |
| EC-25 | Đạt | R chọn sát mép, kiểm hình chữ nhật của nhãn trong canvas, bảng không bị cắt. |
| EC-26 | Đạt | B đổi VI/EN hai chiều, không dựng lại canvas; `U: workspace-detail, tools, market` kiểm nhãn và định dạng. |
| EC-27 | Đạt | B 1366×768: bốn loại đối tượng đều hiện tên, thông tin chính và nút đóng. |
| EC-28 | Đạt | B 390×844: thẻ ba mức và khảo sát hai tâm không làm tràn trang khi đường đang tải. |
| EC-29 | Đạt | B tìm, phím mũi tên, Enter, chuyển tiêu điểm tới đóng, Escape trở lại ô tìm. |
| EC-30 | Đạt | `U: wards, stats, coffee-score` bỏ mẫu số thiếu/bằng 0, không hiện NaN hay Infinity; phân biệt 0 đo được với thiếu lớp. |
| EC-31 | Đạt | `U: survey, market` vòng cắt biên, ngoài thành phố và lỗ polygon. Đối chiếu 5 km tại 107.6463,16.5508: 31/72 mẫu ngoài vùng. Có thể sót phần vượt biên rất hẹp giữa các mẫu. |
| EC-32 | Đạt | PostGIS `way/242927538`: ba phần tổng 10.591,2 m, không nhân ba; bộ nhập mặt cầu 10.614,4 m. Phần chung biên gán một lần theo mã nhỏ nhất. |
| EC-33 | Đạt | B bảng so sánh đổi 80/139 → 488/978 đồng thời lớp nhiệt 318 → 2.936; vẫn bỏ được đơn vị ngoài bộ lọc. |
| EC-34 | Đạt | B tải CSV 2 và 40 dòng, kiểm mã, 80/139, `industry=cafe`, kỳ 2025 và 03/12/2026, không có tâm riêng tư. `U: ward-analysis` kiểm đơn vị và chống công thức. |
| EC-35 | Đạt | `U: loading` và đo riêng trên bản sao standalone: thêm một xuống dòng vào bản sao `companies.geojson`, tải lại cùng trình duyệt; cả năm URL đổi `c947fdbe9e1a7f48` → `ac878aa368acd449`, mỗi lượt năm HTTP 200 có byte truyền. Không sửa tệp công bố. |

## Hiệu năng: cùng máy và quy trình, không chọn lần chạy đẹp nhất

[Mẫu trước](hue-before.json) và [mẫu sau](hue-after.json), mỗi bản ba ngữ cảnh Chromium 156.0.8078.4 mới. Theo thứ tự 1 lạnh → 1 tải lại → 2 lạnh → 2 tải lại → 3 lạnh → 3 tải lại. Production standalone tại `127.0.0.1:3417`, tiếng Việt, nền địa phương, 1366×768 DPR 1, ANGLE/SwiftShader, không bóp mạng hay CPU. p50 lấy phần tử thứ `ceil(n/2)` sau khi sắp tăng dần; p50 chung không phải trung bình hai nhóm. Mỗi mẫu đúng một WebGL và một canvas, tải đủ năm tệp, không lỗi trang/console/yêu cầu hoặc truy cập ngoài.

| Chỉ số p50 | Trước | Sau | Phạm vi |
|---|---:|---:|---|
| Khung WebGL đầu tiên (ms) | 616,2 | 709,2 | 6 lượt, chưa chắc đủ dữ liệu |
| Bấm bản đồ đến khi có thẻ, tính từ đầu điều hướng (ms) | 1.568,9 | 2.035,2 | 6 lượt |
| Bấm lọc kiệt → cập nhật ô chọn (ms) | 14,0 | 29,8 | 6 lượt |
| Bấm lọc kiệt → khung vẽ kế tiếp (ms) | 46,4 | 54,9 | 6 lượt |
| Hiện bản đồ lạnh / tải lại (ms) | 791,8 / 444,4 | 826,2 / 535,6 | 3 + 3 lượt |
| Tương tác lạnh / tải lại (ms) | 1.902,8 / 1.465,6 | 2.168,4 / 2.002,5 | 3 + 3 lượt |
| Vẽ sau lọc lạnh / tải lại (ms) | 116,6 / 46,4 | 75,1 / 47,2 | 3 + 3 lượt |
| Truyền cả trang lạnh / tải lại (byte) | 4.437.633 / 17.715 | 4.709.302 / 26.460 | 3 + 3 lượt |
| Giải nén cả trang (byte) | 19.438.434 | 21.136.828 | 6 lượt |
| Riêng năm GeoJSON giải nén (byte) | 16.717.532 | 18.120.296 | Tổng dung lượng tệp |
| Yêu cầu mỗi trang | 45 | 50 | 6 lượt |

**Tương tác chậm hơn 466,3 ms (29,7%)**; vẽ sau lọc tăng 8,5 ms chung dù giảm ở nhóm lạnh. Đã tránh tính lại tổng đường, phân nhóm tuyến khi chưa tìm, dựng lại polygon và đọc bố cục mỗi khung hình. Chưa có bằng chứng nhanh hơn bản gốc. Riêng đường vẫn 14.001.474 byte sau giải nén. Sáu lượt trên localhost không đại diện cho điện thoại, GPU thật hay mạng di động; không quy toàn bộ chênh lệch cho một nguyên nhân.

Tái lập ở hai thư mục thử nghiệm sạch, dùng đúng hai SHA đầu trang. Ở mốc gốc chưa có công cụ: lấy `git show b1afeb9:scripts/hue-benchmark.ts > scripts/hue-benchmark.ts` từ kho có lịch sử nhánh này. Chạy `bun install --frozen-lockfile`, `bun run build`, rồi `bun run scripts/start-standalone.ts --hostname 127.0.0.1 --port 3417`. Đợi `/hue` trả thành công. Ở cửa sổ khác, đặt `E2E_CHROMIUM_PATH` tới Chromium nêu trên rồi chạy `bun run scripts/hue-benchmark.ts --origin=http://127.0.0.1:3417 --label=before --out=/tmp/hue-before.json`; dừng máy chủ trước khi đổi bản. Lặp lại với công cụ trong bản mới và đổi cả hai chữ `before` thành `after`. Phần `method.commands` của tệp gốc là ví dụ `after` dùng chung, nhãn thực tế nằm ở `label`. Công cụ mới ghim `ecom_locale=vi` để khớp ngôn ngữ cũ, nhận URL có phiên bản, xóa trạng thái lọc trước tải lại và kiểm ô lọc đã sẵn sàng.

## Cổng kiểm tra và phạm vi kết luận

1. `bun test tests/features/hue-`: 441/441, 21 tệp. `UV_OFFLINE=1 bun test scripts/hue/quality.test.ts scripts/hue/osm-import.test.ts scripts/hue-benchmark.test.ts`: 24/24 với bộ đệm nguồn đã có. `uv run --offline --with shapely==2.2.0 --with pyproj==3.8.0 --with numpy scripts/hue/quality.py --check` khớp báo cáo. Đã dựng lại ba lớp OSM ngoại tuyến và so byte. Cảnh báo diện tích hồ sơ so với hình học: A Lưới 4 (`20101`) lệch 67,4%, A Lưới 5 (`20050`) 5,1%. Không thay mẫu số hồ sơ bằng diện tích polygon.
2. Chạy tuần tự `run-gate.sh static`, `database`, `browser` trong môi trường thử nghiệm: kiểu, lint, định dạng đạt, không đổi lược đồ; 1.242/1.242 trên 216 tệp gồm bảy ca PostGIS thật; dựng production, Chromium 180/180, kiểm tra giao diện 32/32. Các tập kiểm thử có giao nhau, không cộng thành một tổng. Đây là kết quả cục bộ, chưa phải trạng thái CI từ xa.
3. Đo riêng #26: tại 1440×900, zoom 17, chỉ lớp tương ứng, bấm chữ dưới dấu điểm ở Mỹ Hoàng và Chợ Đông Ba → `companies:node/14305328588` và `pois:way/161714451`. Thứ tự ưu tiên khi chồng điểm được kiểm trong `U: map-clusters`. Bản gốc cũng chỉ hiện danh sách khi có từ khóa (`HueWorkspace.tsx` dòng 151 ở mốc gốc); giới hạn đúng là 30, không phải 12.
4. Đối chiếu độc lập sau mỗi đợt: `e2905a5`, `a919861`, `e96dae4`, `6f5c113`. Các phát hiện chính đã sửa: thử lại nền và metadata vector, thiếu lớp bị đọc thành 0, thứ tự tìm kiếm và tiêu điểm, phạm vi đối thủ, độ chính xác điểm, tải treo, hủy tải và kiểm phiên bản. Lần kiểm cuối còn sửa tên phường bị chấm che, mã đường không tên và nhập bán kính thập phân. Các giới hạn dịch vụ, nguồn, thiết bị, lấy mẫu biên và tốc độ nêu ở trên vẫn còn. Kịch bản tám phút đã kiểm các thao tác chính, chưa bấm giờ người thuyết trình.
