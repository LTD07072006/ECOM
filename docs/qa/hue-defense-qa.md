# Huế · 12 câu chất vấn khi bảo vệ, câu trả lời dùng được

Kiểm tra ngày **17/12/2026** trên mốc `12a57c6beda3003c68b24df755a6885395b1d4ba`. Tài liệu này chỉ trả lời câu hỏi và chỉ ra chỗ tra ngược; mọi con số đọc từ `public/hue/` và các hàm trong `src/features/hue` tại mốc đó, trừ hai số cấp thành phố đọc từ công bố của Huế (ghi rõ nguồn ngay cạnh). Không gọi dịch vụ sống, không dùng mô hình AI, không dùng khóa bí mật.

**Ai đọc gì trước:** kịch bản nói 7 phút ở [`hue-coffee-demo.md`](hue-coffee-demo.md); slide offline ở [`hue-demo.html`](hue-demo.html); nguồn, giấy phép và khoảng trống ở [`../research/hue-market-evidence.md`](../research/hue-market-evidence.md).

## Nói gì, không nói gì

Sáu cách viết dưới đây là ranh giới giữa một câu bảo vệ được và một câu bị bắt lỗi. Cột trái dùng được, cột phải không.

| Dùng được | Không dùng được | Vì sao |
|---|---|---|
| Thành phố Huế **1.190.336 người** và **4.947,11 km²**, mật độ **240,6 người/km²** (Niên giám thống kê 2025, cổng TTĐT Huế) | "Huế có 1.432.986 người" | 1.432.986 là **tổng quy mô dân số trong hồ sơ sắp xếp đơn vị hành chính 2025**, khác khái niệm và lớn hơn 242.650 người (**+20,39%**). Trang dùng số hồ sơ theo từng phường, xã; không cộng, không quy đổi, không trộn hai nguồn trong một phép chia ([chi tiết](../research/hue-market-evidence.md), mục 2). |
| **968 điểm kinh doanh mẫu**: 951 cơ sở Overture 18/11/2026 + 17 node OSM 03/12/2026 | "968 doanh nghiệp", "968 công ty" | Overture `place` không có mã số thuế, loại hình pháp lý hay ngày thành lập; đây là **cơ sở/địa điểm ghi nhận theo nguồn**, không phải danh bạ pháp nhân. |
| **1.042 doanh nghiệp đăng ký mới năm 2025** (PL.V05.01, mã tỉnh 46) | "Huế có 1.042 doanh nghiệp" | Chỉ tiêu đếm **lượt đăng ký trong năm**, không phải tồn kho doanh nghiệp đang hoạt động. |
| Lớp GIS Huế 191 đọc được **nhưng chưa có quyền tái phân phối**, nên **0 pháp nhân đã xác minh** được phát hành | "có 3.182 doanh nghiệp trong lớp 191" | `copyrightText` rỗng, không `accessInformation`, không Công bố mở theo NĐ 194/2025 Điều 26; giữ `access_right = 'restricted'`. |
| Trong 1 km quanh Mọt có **21 điểm di tích/du lịch** theo **danh mục thị trường** (gồm bảo tàng, cổng nghi môn, gallery) | "hai trang đếm mâu thuẫn" | Trang Mặt bằng cũng đếm 21; trước đây đếm **20** theo **nhóm POI** du lịch, không gồm nhóm văn hoá. Hiệu đúng một điểm: `way/118540998` (Trung tâm Nghệ thuật Điềm Phùng Thị, museum) cách tâm **979,49 m**. Toàn thành phố: **262 so với 236** (16 museum, 5 ceremonial_gate, 3 gallery, 1 obelisk, 1 stupa). Hai phép đếm khác predicate, không phải lỗi làm tròn hay mất điểm. |
| Trang **Khách hàng**: bảng "Đếm điểm trong vòng bán kính" **luôn cộng bốn nguồn** (cùng ngành, lưu trú, trường học, di tích) | "bảng và bản đồ cùng một con số" | Bản đồ và câu gợi ý đi theo **nguồn đang bật**; mặc định chỉ bật "cùng ngành". Tại Mọt 1 km: bảng 81 + 147 + 13 + 21 = **262**; bản đồ mặc định **81** ghim. |

Hai câu về dân số và về 968 điểm là hai câu dễ mất điểm nhất, nên luyện nói đúng nguyên văn cột trái.

## Mười hai câu

Mỗi câu có ba phần: trả lời nói trong 30–60 giây, chỗ tra ngược khi bị hỏi sâu, và phần còn thiếu phải nhận là thiếu.

**1. Tại sao nhóm chọn Huế?**

Huế có đủ sáu lớp dữ liệu công khai cho đúng một thành phố, và ba đặc điểm địa lý khiến câu hỏi "đặt quán ở đâu" có nội dung thật: sông Hương chia đôi đô thị qua năm cây cầu có tên, mật độ kiệt/ngõ rất khác nhau giữa các phường, và một lớp di sản tạo mùa vụ. Sau sắp xếp 2025 thành phố còn **40 đơn vị cấp xã (21 phường, 19 xã)**, đủ nhỏ để phân tích từng địa bàn mà vẫn so sánh được toàn thành phố. Quy mô: **1.190.336 người** trên **4.947,11 km²**, mật độ **240,6 người/km²** (Niên giám 2025).

Tra ngược: NQ 1675/NQ-UBTVQH15 Điều 1 khoản 40; `public/hue/wards.geojson` có đúng 40 hình, 21 tên bắt đầu "Phường".

Còn thiếu: chưa có bảng dân số cấp phường của niên giám, nên mẫu số theo phường là số hồ sơ sắp xếp (xem câu 3).

**2. Dữ liệu 40 phường, xã lấy từ đâu?**

Hình học từ **OCHA COD-AB v02** (bản 1 hiệu lực 18/02/2026, CC BY 3.0 IGO) — dùng để gán điểm vào đơn vị, không phải ranh giới pháp lý. Tên và mã đối chiếu **danh mục hành chính của Cục Thống kê** (mã cha 46); số đơn vị khớp NQ 1675. Dân số và diện tích lấy từ **hồ sơ sắp xếp 2025** của từng đơn vị.

Tra ngược: `public/hue/wards.geojson`, `public/hue/city.geojson`, `data/communes/profiles.json` (khóa 46); quy tắc đọc ở `data/communes/README.md`.

Còn thiếu: cộng diện tích hình học OCHA được **4.838,3 km²**, hụt **108,8 km² (−2,20%)** so với 4.947,11 km² của niên giám; chưa biết chênh phân bố theo xã nào. Vì vậy mọi mật độ trên trang là *dân số hồ sơ chia diện tích hồ sơ*, không chia trên hình học.

**3. Tại sao dân số khác Niên giám thống kê?**

Hai nguồn trả lời hai câu hỏi khác nhau. Hồ sơ sắp xếp ghi **"quy mô dân số" tại thời điểm lập đề án**: cộng 40 đơn vị được **1.432.986 người**, **4.947,14 km²**. Niên giám 2025 công bố **1.190.336 người**, **4.947,11 km²**, mật độ **240,6 người/km²**. Chênh **242.650 người (+20,39%)**. Trang giữ số hồ sơ theo từng phường để so sánh nội bộ, ghi rõ nhãn "dân số hồ sơ", và **không** quy đổi, không trộn hai nguồn: nếu trộn sẽ ra 289,66 người/km², sai 20,4%. Hệ quả đã nói rõ trên slide: nếu một nguồn khác cho mật độ khác thì **thứ hạng mật độ có thể đảo** giữa Thuận Hóa (98.923 / 7,57 km² → 13.068) và Phú Xuân (130.247 / 10,38 km² → 12.548). Bảng dân số cấp phường của niên giám **chưa xác nhận được**, nên trang không đổi nguồn và không vẽ kịch bản đó như số liệu.

Tra ngược: `data/communes/profiles.json`, `data/sprint1/population-2025.json`, `docs/research/hue-market-evidence.md` mục 2–3.

Còn thiếu: bản in niên giám 2025 không mở toàn văn trên cổng thành phố, nên **chưa xác nhận được phương pháp** và chưa có bảng cấp phường. Cũng chưa có bản gốc Đề án 401/ĐA-CP: số 1.432.986 hiện chỉ đọc qua bản đồ sáp nhập và trang tra cứu.

**4. Làm sao xác định một POI thuộc phường nào?**

Point-in-polygon trên địa giới OCHA, không đọc tên đường và không nội suy. **2.935 POI**, phủ **38/40** đơn vị; hai xã **Nam Đông** và **Long Quảng** chưa có POI nào nên hiện xám, không phải "không có quán". **1.185/2.935** POI không có tên trong nguồn nhưng vẫn được đếm theo mã loại OSM.

Tra ngược: `src/features/hue/wards.ts`, `src/features/hue/points.ts`, `public/hue/pois.geojson`.

Còn thiếu: một điểm nằm sát biên có thể thuộc đơn vị khác nếu địa giới lệch; chưa đối chiếu từng POI với thực địa.

**5. Làm sao xử lý đoạn đường đi qua nhiều phường?**

Mỗi **way** OSM được cắt vào đa giác thành phố rồi cắt theo địa giới để tính chiều dài trong từng đơn vị; một tuyến nhiều đốt vẫn là nhiều đoạn nguồn, và trong phép đếm vòng bán kính **mỗi đoạn chỉ tính một lần** dù nó cắt vòng nhiều chỗ. Tổng: **30.444 đoạn**, **3.053 đoạn có tên**, **259 đoạn kiệt/ngõ/ngách có tên** với **226 tên khác nhau**.

Tra ngược: `src/features/hue/roads.ts`, `src/features/hue/competition.ts` (`majorRoadsWithin`, `supportWithin`), `public/hue/roads.geojson`.

Còn thiếu: mức chia đoạn của OSM ảnh hưởng điểm "tiếp cận" — một con đường bị chia nhỏ nhiều có thể được điểm cao hơn. Đã ghi trong slide giới hạn; không sửa bằng cách gộp đoạn tự đặt.

**6. 968 doanh nghiệp có phải đều là công ty thực tế không?**

Không. **951** là cơ sở từ **Overture Places 18/11/2026** (confidence ≥ 0,75, 27 nhóm ngành, trải 35/40 địa bàn), **17** là node OSM 03/12/2026; **2** điểm đang chờ duyệt bị loại khỏi mọi phép tính. Đây là **điểm ghi nhận theo nguồn**, không có mã số thuế, không xác nhận trụ sở hay tình trạng hoạt động, ngành theo nguồn có thể sai. Lớp duy nhất có dấu hiệu pháp lý là **GIS Huế lớp 191** (`maDoanhNghiep`, `tenLoaiHinh`), nhưng lớp đó **chưa có quyền tái phân phối**: metadata không có `copyrightText`, không `accessInformation`, không nằm trong Công bố mở nào; theo Luật Dữ liệu số 60/2024 Điều 21 khoản 4 và NĐ 194/2025 Điều 26 thì không có công bố mở là không có điều kiện sử dụng. Vì vậy **số pháp nhân đã xác minh được phát hành là 0**. Nếu cần một con số doanh nghiệp hợp pháp để trích dẫn: **1.042 doanh nghiệp đăng ký mới năm 2025** (PL.V05.01, mã tỉnh 46) — đăng ký mới, không phải đang hoạt động.

Tra ngược: `public/hue/companies.geojson`, `public/hue/CDLA-Permissive-2.0.txt`, `docs/research/hue-market-evidence.md` mục 3–4.

Còn thiếu: chưa có danh sách pháp nhân đã kiểm chứng (đề xuất 100–300 hồ sơ có mã số thuế) và chưa có trả lời bằng văn bản của Sở KH&CN/đơn vị vận hành GIS Huế về phạm vi từng trường được phát hành lại.

**7. Làm sao phát hiện và loại bỏ điểm trùng giữa OSM và Overture?**

Không định danh bằng tên. Quy tắc sàng lọc: bỏ **15** điểm Overture cách một POI hoặc điểm công ty OSM **không quá ~50 m** *và* trùng tên sau chuẩn hoá (bỏ dấu, khoảng cách, dấu câu; bằng nhau hoặc một chuỗi chứa chuỗi kia từ 5 ký tự); tiếp đó bỏ **26** tên gợi ý ngành không khớp nhóm dịch vụ đã chọn (chợ, khách sạn, nhà hàng). Trong 992 ứng viên đã lọc trước, có **70 cặp** cách nhau ≤ 10 m nhưng **không** coi là cùng cơ sở — hai hàng xóm không phải một chỗ. Cùng tên trong 50 m là **dấu hiệu**, không phải định danh.

Tra ngược: `scripts/hue/osm.py`, `scripts/hue/businesses.py`, `docs/research/hue-defense.md` (mục Overture).

Còn thiếu: tên viết khác có thể bị sót, tên thương hiệu gần nhau có thể bị loại nhầm. Không có mã pháp nhân để xác nhận cùng chủ.

**8. Tại sao có 2.935 POI nhưng chỉ hiển thị 1.750 điểm có tên?**

**1.185 POI không có tên trong nguồn.** Bản đồ chỉ vẽ điểm có tên, vì một chấm không tên không mở ra thông tin gì; mọi phân tích vẫn đếm **toàn bộ** điểm theo mã loại OSM. Vì vậy trên giao diện luôn có hai con số cho cùng một nhóm: **Quán cà phê 235 điểm đang hiện / 318 điểm được tính**; **Nhà hàng 293 / 407**; **Khách sạn 127 / 151**; **Du lịch 109 / 262**. Nhãn bộ lọc nhanh và nhãn phân tích thị trường ghi rõ điều kiện này.

Tra ngược: `src/features/hue/market-categories.ts` (`marketCategoryCounts`), `src/features/hue/HueMap.tsx` (`categoryHint`), `public/hue/pois.geojson`.

Còn thiếu: chưa có dashboard chất lượng dữ liệu theo từng lớp (tỷ lệ có tên, có địa chỉ, nghi trùng) — đề xuất P1, chưa làm.

**9. Tại sao lựa chọn các trọng số 25%, 20%, 20%, 15%, 10%, 10%?**

Vì đó là hai mô hình khác nhau và cả hai đều công khai. Bảng **chấm điểm mở quán cà phê theo phường** dùng sáu tiêu chí: mật độ dân số 25%, tiếp cận trường học 20%, mức cạnh tranh 20%, tiếp cận giao thông 15%, địa điểm du lịch 10%, dịch vụ bổ trợ 10%. Bảng **so sánh ba điểm ghim** dùng ba trụ phân vị: ăn uống 40/35/25 (nhu cầu/cạnh tranh/tiếp cận), bán lẻ 45/30/25, lưu trú 35/40/25. Trọng số là **lựa chọn sàng lọc minh bạch**, người xem chỉnh được và thấy ngay điểm đóng góp; chưa kiểm định bằng doanh thu. Vì ba quán mẫu chỉ chênh nhau dưới **1 điểm** (64,21 / 64,61 / 63,95), kết luận đúng là "ba tâm gần như tương đương trong mẫu", không phải "Mọt tốt nhất".

Tra ngược: `src/features/hue/site-score.ts`, `src/features/hue/coffee-score.ts`, `scripts/check-hue-demo.ts`.

Còn thiếu: chưa có phân tích độ nhạy trọng số tự động (đổi trọng số xem thứ hạng có ổn định không) — đã có nút chỉnh tay, chưa có bảng độ nhạy.

**10. Tại sao dùng bán kính đường thẳng khi Huế có sông Hương?**

Vì bán kính là thứ dữ liệu chứng minh được, còn thời gian đi lại thì không. Vòng bán kính là **vùng so sánh lặp lại được**, không phải vùng tiếp cận: nó không biết sông, cầu, một chiều hay giờ cao điểm. Trang ghi đúng như vậy và trả lời câu hỏi tiếp cận bằng chỗ khác — trang **Thực địa** đo **khúc cầu Trường Tiền dài 521 m** và đếm quanh hai đầu cầu trong **250 m**: đầu bắc **24 POI (17 có tên)**, đầu nam **48 (27)**. Một vòng bán kính cắt qua sông sẽ **đếm thiếu** phía bên kia; nói rõ điều đó thay vì giả vờ có isochrone.

Tra ngược: `src/features/hue/studies/fieldwork-corridor.ts`, `src/features/hue/studies/fieldwork-plan.ts`, `docs/research/hue-market-evidence.md` (mục Valhalla).

Còn thiếu: chưa có đồ thị liên thông có hướng (tốc độ, hạn chế rẽ, phương tiện) nên chưa có vùng 5/10/15 phút; bộ tích hợp cũ yêu cầu 10/20/30 phút và mô phỏng không chứng minh được việc qua cầu. Không đổi bán kính hay số đoạn đường thành phút.

**11. WeMap SDK được dùng ở đoạn mã nào và đảm nhiệm chức năng gì?**

Gói `wemap-gl-js` **0.0.4** (khai báo trong `package.json`). Phần khởi tạo, nguồn dữ liệu và xử lý sự kiện nằm trong `src/features/hue/wemap-map.ts`: tạo renderer, thêm sáu lớp (địa giới, phường/xã, đường, POI, điểm kinh doanh mẫu, nhãn), bắt sự kiện chọn đối tượng và hover, đổi nền. Tài nguyên nền đi qua proxy nội bộ `src/app/api/site-visit/wemap/[...asset]/route.ts` để không lộ khóa ra URL. Không có token thì trang mở bằng **MapLibre nội bộ với đúng sáu lớp đó**; bản demo chạy được hoàn toàn không cần mạng và không cần token.

Tra ngược: `package.json`, `src/features/hue/wemap-map.ts`, `src/features/hue/hue-basemap.ts` (`hueInitialBasemap`, `hueEngineFallback`, `hueMapEngine`), `src/features/hue/HueMapModes.tsx`.

Còn thiếu: **chưa xác nhận dịch vụ WeMap thật** trong môi trường kiểm thử (trình duyệt kiểm thử không có WebGL, nên cảnh báo "không hỗ trợ WebGL" là giới hạn môi trường, không phải lỗi bản đồ). Quyền **xuất nền bản đồ** không suy ra từ quyền hiển thị; cần đọc hợp đồng trước khi phát hành, và vẫn giữ ghi công OSM/Overture.

**12. Từ hệ thống này, nhóm có thể đưa ra một quyết định kinh doanh cụ thể như thế nào?**

Một quyết định, không phải một dự báo: **đi khảo sát điểm nào trước**. Bài toán 500 triệu đồng được chạy xuyên sáu trang trong 7 phút ([kịch bản](hue-coffee-demo.md)): lọc 40 địa bàn theo mật độ và khoảng trống dịch vụ; kiểm tra sáu lớp dữ liệu; đếm đối thủ trong 1 km quanh hai tâm mẫu; so ba quán đã có trong nguồn; nhập giả định tài chính để ra số đơn hòa vốn; kiểm tra tiếp cận hai đầu cầu; đọc mùa vụ di sản; rồi xuất danh sách điểm cần khảo sát thực địa. Đầu ra là **danh sách khảo sát có lý do**, không phải kết luận thuê mặt bằng: chưa có giá thuê, lưu lượng, chỗ đỗ xe hay doanh thu thực.

Tra ngược: `src/features/hue/studies/Compare.tsx` (`demoBudgetVnd = 500_000_000`), `src/features/hue/compare-finance.ts`, `docs/qa/hue-coffee-demo.md`.

Còn thiếu: toàn bộ số tài chính là **giả định người dùng nhập**, trang không tự điền; chưa có giá thuê thực tế, lưu lượng giao thông hay dữ liệu mặt bằng trống.

## Dự phòng khi máy trình diễn không dựng được bản đồ

Trình duyệt kiểm thử của bên phản biện không có WebGL, và đó là ca phải diễn tập trước, không phải ca hiếm. Hành vi hiện tại trên `/hue`:

1. **Một thông báo duy nhất** cho canvas: "Trình duyệt này không hỗ trợ bản đồ WebGL." Dòng "Đang tải nền WeMap…" **không** hiện cùng lúc nữa — một canvas chưa vẽ được thì không thể đang tải nền.
2. **Hướng dẫn**: bật tăng tốc phần cứng trong cài đặt trình duyệt, và **nút "Thử lại"** dựng lại canvas tại chỗ, không cần tải lại trang.
3. **Bảng điểm dưới canvas vẫn đọc được** dữ liệu đã tải: chọn phường/xã, chọn điểm, đọc toạ độ, xuất CSV. Chỗ thiếu hiện trống, không hiện 0.
4. Nếu tệp dữ liệu lỗi (không phải WebGL): mở **Tệp dữ liệu → Thử lại**; đừng đọc số thiếu thành 0.
5. Nếu máy hoàn toàn không dựng được trang: dùng bộ slide offline `docs/qa/hue-demo.html` (`file://`, không script, không ảnh, không tài nguyên ngoài) và **nói rõ đây là ảnh chụp dữ liệu tại một mốc mã nguồn**, không phải trang sống.

Kiểm thử cho hành vi này: `tests/features/hue-map-notice.test.ts` (một thông báo, có nút thử lại, có bảng dự phòng) và `tests/features/hue-basemap-modes-ui.test.ts`. Chưa chạy trên máy điện thoại thật hay trình duyệt không WebGL thật ngoài môi trường kiểm thử.
