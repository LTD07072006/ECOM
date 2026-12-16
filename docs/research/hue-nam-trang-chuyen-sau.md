# Huế: năm trang để đi từ chọn địa bàn đến quyết định khảo sát

**Khuyến nghị:** giữ [Thị trường Huế](https://ecommerce-int3506e.tretrauit.me/hue) làm bản đồ tự do. Dùng năm vị trí còn lại cho năm quyết định khác nhau. AI là hành động ngay cạnh bằng chứng, không chiếm một mục menu. Đây là phương án nghiên cứu, không phải quyết định đổi phạm vi sản phẩm, xóa trang hay bật dịch vụ.

| Vị trí hiện tại → trang đề xuất | Câu hỏi của nhóm mở điểm kinh doanh | Đầu ra chuyển sang bước kế |
|---|---|---|
| Bản đồ cấp tỉnh `/` → **Chọn địa bàn** | Nên khảo sát những phường, xã nào trước? | 2–3 địa bàn và nguyên nhân chọn/loại |
| Nghiên cứu khách hàng `/customer-research` → **Khách hàng & cạnh tranh** | Cụm dịch vụ nào đáng kiểm chứng với khách hàng? | Cụm phố, giả thuyết và mẫu khảo sát |
| Kịch bản đầu tư `/decision` → **So sánh mặt bằng** | A hay B chịu được mức thuê dự kiến? | Bảng A/B, ngưỡng hòa vốn và điều kiện đảo thứ hạng |
| Khảo sát & logistics `/site-visit` → **Đường tiếp cận & thực địa** | Đến bằng đường nào, cần kiểm tra gì tại chỗ? | Danh sách điểm dừng và biên bản khảo sát |
| Hướng dẫn nhà đầu tư `/investor-guide` → **Di sản, mùa vụ & thủ tục** | Sự kiện hoặc ràng buộc địa phương nào cần xác minh trước khi ký? | Lịch kiểm chứng, đầu mối và hồ sơ hỏi cơ quan có thẩm quyền |

Đây là ánh xạ **vị trí menu**, không đề nghị đổi đích URL cũ ngay. Nguồn menu: `src/components/SiteHeader.tsx`, `tests/e2e/shell-navigation.spec.ts`. Tiêu chí chọn theo thứ tự: giúp ra quyết định có thể kiểm tra, tận dụng bằng chứng Huế, khác chức năng khám phá của `/hue`, giữ được luồng nghiệp vụ của `PRODUCT.md`. Đánh đổi lớn nhất: đặt Huế lên đầu làm giảm khả năng tìm thấy công cụ so sánh toàn quốc. Nếu thu hút đầu tư toàn quốc vẫn là mục tiêu chính, dùng sáu mục này **trong không gian Huế**, không thay menu toàn hệ thống.

## Kiểm chứng từ đường dẫn được gửi

[Liên kết gốc](https://ecommerce-int3506e.tretrauit.me/hue?sel=wards:19789&radius=5) chọn **Phường Thuận Hóa (19789)**, không phải Phú Xuân (19753). Hồ sơ hành chính 2025: 98.923 người, 7,57 km². Đây không phải dân số trong vòng 5 km. Trong tệp POI, lọc `properties.ward` = "19789" cho **977 điểm**, trong đó **636 có tên**. Thẻ chi tiết nhận tập đã lọc qua `namedMapPoints`; số toàn phường dùng tập rộng hơn. Ghi rõ cả hai mẫu số, không chọn một số làm “đúng” cho mọi câu hỏi. Có 235 điểm trong tệp cơ sở của phường, không đồng nghĩa 235 pháp nhân.

**5 km là giá trị đã đặt, chưa có tâm.** Khi chỉ chọn phường, hiện “Chọn điểm để quét 5 km”; không tự lấy tâm hình học. Chỉ POI/cơ sở có tọa độ hợp lệ mới tự tạo tâm từ lựa chọn nếu chưa có tâm tường minh và bán kính 0,25–15 km. Tâm do người dùng đặt được ưu tiên; tối đa hai tâm. Tách chọn phường, lọc theo phường và quét xuyên ranh giới. Không suy ra thời gian đi đường từ vòng tròn.

Căn cứ: public/hue/{wards,pois,companies}.geojson; trong `src/features/hue/` xem `wards.ts`, `HueWorkspace.tsx`, `points.ts`, `hue-detail-panel.tsx`, `workspace-data.ts`, `share-state.ts`, `useHueShare.ts`; kiểm thử `tests/features/hue-share.test.ts`. Các tên tệp Huế dưới đây tính từ cùng thư mục tính năng.

### Ví dụ: chọn nơi khảo sát quán cà phê

Từ Thuận Hóa, chủ động chọn hai mốc công cộng trong dữ liệu: [A – Cà phê Chân Cầu](https://www.openstreetmap.org/node/13764151602) và [B – Mọt](https://www.openstreetmap.org/node/9852477504). Đây là mốc so sánh, không phải mặt bằng đang cho thuê. [Mở hai tâm, 5 km](https://ecommerce-int3506e.tretrauit.me/hue?survey=107.5616013,16.4539007;107.5983449,16.4695754&radius=5) · [thu xuống 500 m](https://ecommerce-int3506e.tretrauit.me/hue?survey=107.5616013,16.4539007;107.5983449,16.4695754&radius=0.5).

| Tâm | Bán kính | Toàn bộ POI | Trong đó thuộc 19789 | Loại cafe | Loại hotel |
|---|---:|---:|---:|---:|---:|
| A | 5 km | 1.893 | 977 | 268 | 132 |
| B | 5 km | 1.850 | 977 | 266 | 130 |
| A | 500 m | 8 | 4 | 1 | 1 |
| B | 500 m | 377 | 349 | 41 | 61 |

Tính lại trên bản chụp cục bộ bằng `surveyCircles` và `pointInShape` trong `survey.ts`, từng vòng riêng trên cả 2.935 POI không lọc tên hoặc phường, đếm theo `kind`, **gồm cả mốc**. Không cộng hai vòng chồng nhau. Đây là phép tính độc lập, không phải số đọc từ giao diện hoặc xác nhận cơ sở còn mở.

**Quyết định:** ở 5 km hai nơi gần như giống nhau về số điểm cà phê. Ở 500 m, cử người đến B để kiểm tra cạnh tranh và khách lưu trú, đến A để kiểm tra liệu dữ liệu có bỏ sót hàng quán. Đếm cùng khung giờ ngày thường và cuối tuần, ghi lối vào, chỗ dừng xe và giá thuê thực. Chỉ sau đó mới thử hòa vốn. Không kết luận A thiếu cung hoặc B đông khách từ POI.

## Năm bản đồ, năm việc cụ thể

Các tỷ lệ dưới đây là **đề xuất hiển thị**, không cam kết độ chính xác đo đạc. Dùng chung dữ liệu, bộ lọc và liên kết “Mở trong Thị trường Huế”. Không dựng năm bản sao của `HueWorkspace.tsx`.

1. **Chọn địa bàn — toàn thành phố → phường/xã.** Tô màu 40 đơn vị theo một chỉ tiêu mỗi lần: dân số hồ sơ/km², POI/km² hoặc độ phủ. So sánh nhóm bờ Bắc và bờ Nam sông Hương theo danh sách quy ước, không ngoại suy hai nhóm cho cả thành phố. Hiện riêng vùng thiếu dữ liệu. Khác bảng xếp hạng đã có: người dùng đặt điều kiện loại trừ và lưu lý do chọn 2–3 nơi. AI giải thích địa bàn nào bị loại khi đổi từ số tuyệt đối sang mật độ, kèm tử và mẫu. Nền tảng: `ward-analysis.ts`, `wards.ts`, `river.ts`.
2. **Khách hàng & cạnh tranh — cụm phố 500 m–5 km.** Bật riêng nguồn hút khách giả định (lưu trú, trường học, điểm tham quan), điểm cùng ngành và độ phủ khảo sát. Soi khu quanh phố đi bộ phía nam sông Hương và cụm di tích phía bắc; chuyển từ cụm sang điểm có tên khi phóng to. AI đối chiếu hai vòng cùng bán kính và soạn câu hỏi kiểm chứng, ví dụ “Khách đến từ nơi lưu trú gần đây hay đi làm qua?”. Chỉ nối kết quả khảo sát đã tổng hợp, đủ mẫu và có phạm vi phù hợp; không định vị người trả lời. Dùng `competition.ts`, `MarketAnalysis.tsx`, `food-survey.ts` và giữ luồng ghi `src/app/api/customer-research/surveys/route.ts`.
3. **So sánh mặt bằng — hai khung đồng tỷ lệ 250–1.000 m.** Đồng bộ ngành, bán kính, lớp đường và chú giải; đánh dấu phần giao nhau, điểm đại diện chưa xác minh, khoảng trống dữ liệu. Kết hợp so điểm sẵn có với giá thuê, chi phí cố định, biên đóng góp mỗi đơn và ngày mở cửa do người dùng nhập. Tính đơn hòa vốn/ngày bằng chi phí cố định tháng chia cho biên đóng góp mỗi đơn và số ngày mở tháng, làm tròn lên; thiếu đầu vào hoặc mẫu số không dương thì dừng. AI giải thích điều kiện đảo lựa chọn theo bảng độ nhạy đã tính, không tự sinh giá thuê hay dự báo doanh thu. Căn cứ: `SiteComparison.tsx`, `site-score.ts`, `site-comparison-gaps.ts`, `src/features/decision/capex-opex.ts`.
4. **Đường tiếp cận & thực địa — hành lang qua cầu → phố z12 → kiệt z14.** Chọn cầu Trường Tiền, Phú Xuân hoặc Dã Viên nếu có hình học; soi 250 m hai đầu cầu, đường nối và điểm dừng. Đường thẳng qua sông không phải lộ trình. AI lập phiếu kiểm tra lối vào, chỗ quay xe và khung giờ giao hàng cho từng điểm, rồi liệt kê mục còn thiếu sau chuyến đi. Khi không có dịch vụ tính tuyến, chỉ hiển thị thứ tự dự kiến, không vẽ vùng 15 phút. Không suy khả năng xe tải đi qua từ nhãn kiệt. Căn cứ: `river.ts`, `roads.ts`, `fieldwork.ts`, `HueDirections.tsx`, `src/app/api/hue/route/route.ts`; [trang khảo sát](https://ecommerce-int3506e.tretrauit.me/site-visit) báo thiếu dịch vụ vùng thời gian trong mẫu kiểm tra.
5. **Di sản, mùa vụ & thủ tục — thành phố → cụm di tích 1–3 km + lịch tháng.** Lọc Đại Nội, các lăng, làng nghề và sự kiện có địa điểm, ngày và nguồn; sự kiện chỉ biết cấp thành phố để trên lịch, không gán tọa độ giả. So sánh lịch khảo sát trước/trong sự kiện. AI tạo danh sách câu hỏi về biển hiệu, sử dụng mặt bằng và tổ chức giao hàng; mỗi mục ghi cơ quan, nguồn, ngày rà soát hoặc “chưa xác minh”. Không biến vòng gần di tích thành ranh bảo vệ, lịch thành lưu lượng khách, hay bản đồ thành giấy phép. Dùng `heritage-calendar.ts`, `craft-atlas.ts`, `src/features/decision/LegalReadinessChecklist.tsx`; đối chiếu [UNESCO](https://whc.unesco.org/en/list/678/), [Trung tâm Bảo tồn Di tích Cố đô Huế](https://hueworldheritage.org.vn/), [phụ lục kế hoạch của thành phố](https://hue.gov.vn/Portals/0/Uploads/VBPL/Nam2026/Thang1/00.00.H57-500-KH-UBND-2025-PL2_signed.pdf). Không tự lặp lịch sang năm khác.

## Dữ liệu nào có thể dùng, dữ liệu nào phải xin thêm?

| Trạng thái | Bằng chứng và giới hạn |
|---|---|
| Đã đóng gói | `public/hue/`: ranh thành phố, 40 đơn vị, 30.444 đoạn đường, 2.935 POI, 970 bản ghi cơ sở. Đây là số dòng trước lọc, không phải tổng cơ sở đang kinh doanh. Không cộng POI với cơ sở. Theo nhãn trong `wards.ts` và `public/hue/OSM.md`: hồ sơ hành chính 2025, OSM 03/12/2026, Overture 18/11/2026; giữ riêng từng kỳ, không gọi là dữ liệu trực tiếp. |
| Quyền từng lớp | Giữ ghi công và nghĩa vụ tương ứng: [OSM/ODbL](https://www.openstreetmap.org/copyright), [OCHA/HDX](https://data.humdata.org/dataset/cod-ab-vnm) – [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/), [Overture Places](https://docs.overturemaps.org/guides/places/) và `public/hue/CDLA-Permissive-2.0.txt`. Không áp giấy phép một lớp cho toàn bộ sản phẩm xuất ra. |
| Nền WeMap | [Kiểu nền](https://docs.wemap.asia/api-docs/maps/v2/vector-styles) và [ô vector](https://docs.wemap.asia/api-docs/maps/v2/vector-tiles) là khả năng kỹ thuật. `hue-basemap.ts` và `src/app/api/site-visit/wemap/[...asset]/route.ts` dùng nền trực tuyến khi cấu hình cho phép, kiểu osm-bright, nguồn tối đa z14 dù tài liệu mô tả đến z18. Phóng to thêm không tự có lối vào, thửa đất hay tầng nhà. Tăng chi tiết bằng lớp chuyên đề; kiểm tra hợp đồng, hạn mức, quyền lưu ô, in và xuất ảnh trước khi mở rộng. |
| Cần tiếp nhận, chưa công bố trong bộ Huế | [Danh mục GIS Huế](https://gishue.hue.gov.vn/server/rest/services?f=json) và [nền hành chính 2026](https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer?f=json) gợi ý đường, bến bãi, cơ quan. Dịch vụ du lịch/ngập 2025 không phản hồi ổn định trong lần thử; không coi im lặng là không ngập. [Thống kê Huế](https://thongkehue.nso.gov.vn/) và [niên giám](https://hue.gov.vn/Nien-giam-thong-ke) cần đối chiếu khái niệm dân số, cấp địa lý, năm và quyền trước khi nối. Đọc được danh mục không đồng nghĩa được phát hành lại. Không dùng dữ liệu thô lớp 191. |
| Phải thu thập hoặc thỏa thuận | Lưu lượng theo giờ, doanh số, giá thuê, mặt bằng trống, tải trọng, ngập theo thời điểm, ranh bảo vệ và quy hoạch pháp lý. Cần đơn vị chịu trách nhiệm, giấy phép, ngày hiệu lực, mã địa bàn, kiểm tra thực địa; thiếu thì để trống có lý do. Không dành trang riêng cho ngập hoặc quy hoạch trước khi đủ điều kiện. |

## AI: trả lời bằng chứng nào, được gửi gì?

Hiện `src/components/SiteHeader.tsx` ẩn trợ lý tại `/hue`. Luồng chat chung không tự biết tập POI trên bản đồ. Mở lại nút không giải quyết được điều đó. Đề xuất:

- Tính số bằng mã trước. Mỗi kết quả mang mã bằng chứng, phiên bản (`dataset-version.ts`), kỳ, nguồn, đơn vị, phạm vi, bộ lọc, mẫu số và hạn chế. Kiểm tra lại trên máy chủ hoặc dùng bản tổng hợp đã phê duyệt; không tin số tùy ý từ trình duyệt. Câu trả lời có nút xem đúng lớp và phép tính.
- Gửi cho mô hình bảng tổng hợp tối thiểu với nhãn A/B. Không gửi tọa độ riêng, ghi chú thô, thông tin liên hệ hoặc câu trả lời cá nhân. Thông báo nơi xử lý và xin phép trước khi gửi; chia sẻ tâm trên URL là lựa chọn riêng. Giữ giới hạn truy cập, che dữ liệu cá nhân và không tự nộp yêu cầu đầu tư.
- Kiểm số, nguồn, URL **và phạm vi**; sai hoặc không có AI thì trả bảng quy tắc. Ví dụ: “B có 41 điểm cafe trong 500 m, tính cả mốc; chưa có số khách. Hãy đếm khách theo ca.” Không lấy thống kê cấp tỉnh lấp vào phường. Dùng lại kiểm tra hiện có ở `src/features/ai/{investor-chat,investor-chat-intent,chat-routing}.ts`, `src/app/api/ai/chat/route.ts`, `tests/features/chat-grounding.test.ts`; cần bổ sung bằng chứng cấp phường và kiểm thử sai phạm vi.

## Ưu tiên và chuyển đổi nếu được duyệt

- **P0:** thống nhất tên mẫu số, trạng thái chưa có tâm và liên kết qua lại. Một mẫu 1366×768 rồi một mẫu 390×844 trên URL gốc cho thấy ở di động ô tìm kiếm chồng công cụ khoảng 24 px khi mở “Đo và vẽ”. Mỗi trang chỉ nên có một bản đồ chính và một bảng trượt, có danh sách thay thế; không chồng thêm chat. Xem `src/app/styles/hue-workspace.css`.
- **P1:** thử Chọn địa bàn → Khách hàng & cạnh tranh → So sánh mặt bằng. Chỉ tải đường khi cần, không buộc trang đầu đọc gần 14 MB đường. Dùng chung bộ lọc, phân biệt vị trí chọn và vùng tính. Đo khả năng lập danh sách A/B có nguồn và giải thích được khác biệt 500 m/5 km trước khi mở AI.
- **P2:** thêm thực địa và di sản, nối phiếu xác minh với [yêu cầu hỗ trợ](https://ecommerce-int3506e.tretrauit.me/inquiries/status) có mã theo dõi. Chỉ mở lớp mới khi nguồn, quyền và độ ổn định đạt yêu cầu. Không biến ghi chú cục bộ thành khảo sát đã gửi.
- **Chuyển menu sau cùng:** thử đường dẫn con dưới `/hue/`, giữ trang toàn quốc và bốn luồng cũ qua liên kết phụ. Chưa chuyển hướng cố định. Giữ query hợp lệ, ngôn ngữ, liên kết cũ, khảo sát ghi được, mô hình chi phí, pháp lý, tra cứu yêu cầu và quyền riêng tư. Kiểm thử VI/EN, hai kích thước trên, tải lại liên kết, lỗi mất lớp/AI/tuyến và quay về menu cũ. Xem `src/lib/i18n/locale.ts`, `src/app/api/inquiries/{route.ts,status/route.ts}`, `tests/e2e/shell-navigation.spec.ts`.

**Vì sao không chọn phương án khác?** Năm bài giới thiệu dễ xuất bản nhưng không dẫn tới so sánh hay ghi khảo sát. Chia theo năm vùng làm khó việc so xuyên sông và lặp công cụ. Dồn tất cả vào một trang tiết kiệm điều hướng nhưng làm bảng điều khiển vốn dài trên điện thoại khó dùng hơn. Năm trang theo quyết định tốn công giữ trạng thái đồng nhất, đổi lại mỗi trang có đầu ra kiểm chứng được. Đây là khuyến nghị theo tiêu chí sản phẩm, chưa phải kết quả thử nghiệm người dùng.

## Phạm vi kiểm chứng

Bốn nhánh độc lập: giao diện và URL (hai kích thước theo thứ tự trên), dữ liệu và quyền (sáu trang công khai, danh mục và tài liệu nguồn), AI (mã và GET chỉ đọc), kiến trúc (năm trang và luồng hiện hữu). Đối chiếu lại mã phường, số POI có tên và bốn phép quét cục bộ. Checkout `b68235c5d75226248a51696ecd74fb35bab68784` và main tham chiếu `79004a88ddacbf3f4134076bb32029d47db40a68` cùng cây `a867e67cd061a2d99d996a66bee897ba8403dbd9`. [Health](https://ecommerce-int3506e.tretrauit.me/api/health) không chứng thực SHA bản đang chạy. Không gọi AI hoặc định tuyến trả phí; chưa kiểm trực tiếp hai liên kết minh họa, quyền hợp đồng hoặc mức độ đại diện của mẫu POI.
