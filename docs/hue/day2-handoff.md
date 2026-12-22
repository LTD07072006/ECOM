# Huế · bàn giao ngày 2

## 2A · Nghiệp vụ và quyền riêng tư

Nền `main` tại `631d388b72519fbb0b849cfaa7ac6ea723a89963`, clone sạch, `git diff --stat`, staged và untracked đều rỗng trước khi làm. Không dùng DB thật. Xem [nghiên cứu và đối soát độc lập](../research/hue-day2.md) cho nguồn, phương pháp, mẫu số, độ nhạy và kết quả trước sửa. Không suy SHA triển khai từ SHA audit.

| Ca | Tái hiện và thay đổi | Kiểm tra |
|---|---|---|
| D11 | Chromium trên bản gốc trả 120 thay vì 360 lượt/giờ khi nhập tối trước sáng. `research-flow/date-time.ts`, `surveys.ts`, `evidence-selector.ts`: xếp theo ngày giờ quan sát, lấy đầu cửa sổ khi chỉ có ngày, không dùng giờ nhập. ID chỉ phân giải hòa; ca thiếu giờ cùng ngày không đẩy ca biết giờ xuống, có cờ `latestOrderingAmbiguous`. `buildTrafficSummary` trả từng ca, tổng hợp có điều kiện theo hướng, mốc và khoảng không chồng nhau; không dùng tốc độ gộp làm ca cuối. `PrimarySurveyPanel`, `evidence`, `DecisionHistoryPanel` dùng dữ liệu cùng phiên. | Unit PASS: 90/15 = 360, 30/15 = 120, gộp 240; sửa, xóa, đảo thứ tự, lưu lại. |
| D12 | Trước: UTC trả 23/12 thay vì 22/12 cho 20:30 không offset; cả hai TZ nhận 30/2. Ngày không giờ giữ lịch Việt Nam, datetime không offset dùng giờ Huế, có offset quy về UTC+7. Ca qua đêm cần ngày kết thúc. Giữ nhãn ca cũ; thiếu phút không suy ra tốc độ. Phiên cũ giữ bản ghi ngày lỗi để sửa, `excludedInvalidDateIds` loại khỏi chỉ số. Import báo lỗi; không ghi đè kho version lạ. | Unit PASS: 2 process TZ, đồng ý lưu, quota, ngày nhuận và bản cũ. |
| D13 | Trước: 1 điểm có thể bị gán hoãn cả hai. Không diễn giải thiếu đường là 0. | PASS 13 test D13: deriveDecisionState/deriveSummaryDecision/deriveShortlistDecision trong decision-state.ts phân biệt empty, single, missing_layers, invalid_weights, uncomparable, tie, prioritize_survey, defer_all và verified_sufficient. Dùng chung cho thẻ tóm tắt, sáu câu hỏi, lịch sử và shortlist. Không khẳng định thuê chỉ từ điểm GIS. |
| D14–15 | `site-ranking`, `TopSitesPanel`, `Compare`: 2.935 dòng → 1.185 không tên, 4 trùng tọa độ, 1.746 mốc; 1.718 có điểm, 28 thiếu tiếp cận, 1 loại sau chấm vì quá gần. Đếm cơ sở trong vòng từ scorer, không gán 968 toàn TP cho A và B. Danh sách kiểm tra giới hạn theo ngành và vòng. 0 cùng ngành không chứng minh không có đối thủ, không xác nhận nhà trống. | PASS đơn vị xếp hạng, 8 test/302 assertion; đối soát 2 bán kính × 2 bộ trọng số ở phụ lục. |
| D16 | Trước: bản tắt vẫn có 35.000 ở câu trả lời và `price_assumed`. `report-addon` và `compare-snapshot` loại giá dự kiến, thuê, công suất, kịch bản và thông tin tài chính từng điểm khi tắt; giá quan sát được dựng từ hàng nguồn riêng. In trình duyệt chỉ dùng phần báo cáo công khai. | Unit PASS; QA nhập 35.000, A 37.891, B 41.234, định phí 30.123.456, biến phí 15.000, 30 ngày, công suất 40. Khác fixture D07 định phí 30 triệu. |

Tái lập: Bun 1.4.5, `bun install --frozen-lockfile`; `bun test tests/features/hue-day2* tests/features/hue-history-evidence.test.ts tests/features/hue-top-sites-ranking.test.ts`. Sau build, `E2E_BASE_URL=http://127.0.0.1:34822 HUE_PROOF_DIR=/tmp/hue02-checks/proof bun x playwright test tests/e2e/hue-research-session.spec.ts tests/e2e/hue-top-sites.spec.ts`. Dùng UI đồng ý lưu, không tạo phiên bằng storage. Chọn `.rf-history-row` và kiểm tra `.rf-history-diff tr[data-site-id]` theo tọa độ sáu chữ số, không dùng vị trí dòng làm định danh. Dữ liệu thử không phải khảo sát thực.

Bản 2A đầu: PASS build, lint, format, i18n, typecheck, D01–03, D10 và D11–12 qua Chromium ở UTC và Asia/Ho_Chi_Minh. Có 9 tệp VI/EN đã trích bằng pdftotext, gồm A/B tắt → bật → tắt, Top 5 và kết hợp trong /tmp/hue02-checks/first/pdf. Lần đầu Playwright 11/12: mở lại hộp xuất sau khi bật tài chính còn giữ dấu chọn. Đã sửa openDialog để yêu cầu chọn lại. Unit từng đỏ test riêng tư mới, đã sửa và chạy lại 55 test mục tiêu thành công. Cần chạy lại cổng trên bản cuối. Kết quả từng lần xem /tmp/hue02-checks/{first,second,final}/. Chưa có bằng chứng phát hành.

Lần hai, trước 2B: PASS diff, format, lint, i18n, typecheck, unit (3.192 đạt, 55 bỏ qua), build, 12/12 Playwright mục tiêu, 9 PDF qua kiểm tra giá. Review độc lập phát hiện mã nội bộ, nhãn EN và ngắt số cần xử lý ở D22.

## 2B · Desktop, báo cáo và bản đồ

Mốc vẫn là `631d388` trên main. Các thay đổi 2A và 2B đều chưa stage. Không thay dữ liệu xuất bản, cấu hình WeMap, khóa hay phiên bản kho. 951 không phải tổng số công ty: đây là phần Overture; 951 + 17 OSM = 968 mẫu, cộng 2 OSM chờ rà soát = 970 dòng. Nguồn: `market-metrics.ts`, kiểm đếm lớp companies và audit đính kèm.

- D17–18: Atlas báo trạng thái đường, dùng chung subscription và thử lại, giữ nạp thủ công do GeoJSON 14 MiB. Nạp không có nghĩa là yêu cầu người dùng đổi nền. Chọn phường rồi dùng CTA Khách hàng truyền mã, ngành, bán kính, không sinh tâm. Hai khái niệm dân số năm 2025 không quy đổi cho nhau. Thẻ phường có chiều cao theo nội dung ở desktop.
- D19: Khách hàng hướng dẫn đặt A hoặc nạp ví dụ trên bản đồ. Không mặc định đồng ý lưu. POI bốn nhóm khác với số phiếu, WTP khác với chi lần cuối. Giữ chuyển trang từ header; CTA trong vùng làm việc chỉ hiện khi có tâm.
- D20: Mặt bằng 0 điểm chỉ có bản đồ A; nút thêm theo A/B/C. Chọn “Đi tới…” để mở đúng tab và đưa focus tới tiêu đề. Công cụ phụ trong “Thêm”, giữ điều khiển ghim, đo, toàn màn hình. Hộp chia sẻ nhắc URL chỉ nhận tối đa A/B. Độ nhạy Top 5 dùng lại weightSensitivity, so trong chính nhóm được chọn ở 500/750 m × 40/35/25 và 60/20/20, không phải thứ hạng toàn thành phố khi đổi tập ứng viên. 8 test xếp hạng/324 assertion.
- D21: Thực địa có bộ lọc tập trung quanh ghim, không sửa POI. Xem ca mới nhất và số ca tại ngăn đếm; về Mặt bằng theo scope. Bản sắc Huế giữ màn hình, tìm kiếm, ảnh và chuyển nền hiện có. Không thêm deep link thay tâm.
- D22: Tách chẩn đoán trùng khỏi số mốc bị loại; nhãn nhóm, lý do và nguồn thay mã/path; tọa độ địa điểm theo vĩ độ, kinh độ; GeoJSON vẫn kinh độ, vĩ độ. Bảng chứng cứ dùng ký hiệu mốc thay ID tọa độ lặp. Kiểm tra tệp thật bằng pdftotext -layout, pdfinfo và pdftoppm.
- /hue: ảnh chỉ lấy theo ID và bỏ cả khung nếu lỗi. Giữ tên, bán kính, tọa độ thập phân và thao tác nhanh; định dạng khác, nguồn, tra cứu và biểu đồ nằm trong mục mở rộng. Không lọc POI vì thiếu ảnh. Review UX độc lập chạy 48 test/298 assertion; nhóm thẻ và tọa độ 120/120.

### D23–24 · Nhật ký kiểm chứng local

Thư mục tạm ngoài Git: `/tmp/hue02-checks/`. So sánh `before.log` với `final2/matrix.log` bằng cùng Chromium, zoom mặc định, 18 trạng thái mỗi lượt. Đếm pixel trên đường dọc giữa bản đồ, trong viewport và không trúng nút, toolbar, header, dialog hay thẻ. Đây không phải diện tích hoặc chiều cao CSS. Không thấy tràn ngang hay ảnh hỏng trong các mẫu. Trường hợp cố tình chặn ảnh được thử riêng.

| Trang / trạng thái | 1366×768 trước → sau (px) | 1440×900 trước → sau (px) |
|---|---:|---:|
| Bản đồ đầu trang / chọn phường | 675 → 675 | 807 → 807 |
| Atlas | 507 → 507 | 638 → 638 |
| Khách hàng trống | 508 → 307 | 639 → 438 |
| Khách hàng A/B | 440 → 440 | 571 → 571 |
| Mặt bằng trống / từng khung A/B | 214 → 345 | 261 → 385 |
| Thực địa | 523 → 522 | 523 → 651 |
| Bản sắc Huế | 715 → 715 | 847 → 847 |

Hướng dẫn đặt tâm che một phần bản đồ Khách hàng trống, biến mất sau khi chọn. Ảnh: `before/`, `final2/shots/`. Probe bốn nhóm PASS: chặn lần tải đường Atlas đầu, thử lại và sang Khách hàng; ba phường, Hotel Saigon Morin và Công ty Mỹ Hoàng trên desktop/điện thoại; điều hướng sáu đích Compare. Xem `final2/probe.log`. Bản đồ/Atlas dùng nền cục bộ khi không có cấu hình WeMap. Không xác nhận dịch vụ trực tiếp.

| Phát hiện | Xử lý và chứng cứ |
|---|---|
| P0 Bản kết hợp tắt vẫn lộ cặp 40/44 qua câu hỏi dù kiểm tra giá đạt | RED ở `red-capacity.log`. Truyền điều kiện định tính thay số công suất/hòa vốn khi dựng câu hỏi công khai. Test đơn vị VI/EN và trích tệp mới đạt. Không demo tệp cũ trong first, second hoặc final. |
| P1 Mã vùng tham chiếu còn nguyên trong Top | Dịch ở tóm tắt và phương pháp, nguồn lạ dùng nhãn thiếu. Kiểm tra lại 9 PDF. |
| P1 Lượt final 187/191: attribution Thực địa vượt 1,17 px, khung Compare tràn đáy, thao tác tọa độ và toolbar cũ không mở disclosure | Điều chỉnh chiều cao, nhóm cảnh báo và nút toàn màn hình. Test mở bằng bàn phím và kiểm tra vùng bấm cả hai thanh. Bản thử test click nhầm “Xóa đo” khi chưa đo; sửa để xác nhận disabled và hit-test đủ bốn nút, target3.log PASS. |
| BLOCKED nhân lực | Router báo HTTP 402 ở nghiên cứu lần đầu (retry cùng router thành công), Atlas (tự triển khai) và review 2A cuối (chưa có lượt độc lập thay thế). Review UX độc lập không thay kiểm tra trình duyệt. |

D16/D22: thư mục final2/pdf, final2/render và final2/extract.log. Tải qua UI, đọc bytes và metadata, pdftotext -layout, pdfinfo, pdffonts, pdftoppm. VI: A/B tắt, bật và tắt lại đều 6 trang, Top 4, kết hợp 7. EN: A/B tắt hai lần 6 trang, Top 4, kết hợp 6. Be Vietnam Pro nhúng; xem trang đầu, trang 4 và trang cuối hai bản kết hợp (review.png). Có vector nội bộ và nguồn. Bản bật phân biệt giá dự kiến chung 35.000 với giá áp dụng A 37.891, B 41.234; bản tắt không có ba giá, định phí hoặc cặp công suất/hòa vốn. Nhận xét định tính về điều kiện vận hành vẫn hiện. In Chromium có tên Mọt, không có các giá/định phí/ghi chú QA đã dò. Chưa duyệt trực quan mọi trang, chưa chạy riêng PDF tên cực dài, trống, A/B/C và EN bật; không coi là đã bao phủ mọi đầu vào.

### Kết quả trước review độc lập · final2 (đã được thay thế)

- PASS local: `git diff --check`, `bun run format:check`, `bun run lint`, `bun run i18n:check`, `bun run typecheck`. Unit không bật DB: 3.196 đạt, 55 bỏ qua theo cấu hình; PostGIS dùng DB tạm đã migrate/seed: 3.246 đạt, 0 lỗi, 352 tệp. Không cộng hai bộ. Build production và pilot 5 vòng đạt. Playwright release **191/191 đạt, 0 bỏ qua, 17,6 phút**. Xem final2/results và các log cùng tên. Sau sửa assertion Xóa đo, chạy riêng ca toolbar và lặp format/lint/typecheck đều đạt.
- D01–03, D07–10, D11–12, D19 và thẻ /hue: PASS Chromium (S1→S2→S3, đảo giờ và reload, A/B/C, đổi scope, đổi giá chủ động, chọn ảnh thật/thiếu/lỗi và bàn phím). D04–06, D13: PASS bộ unit về consent, quota, phiên cũ, giá và trạng thái quyết định. D14–15: PASS kiểm đếm và lặp xếp hạng; D16: PASS fixture tệp và in. D17–21: PASS ma trận local, WeMap thật BLOCKED. D22 PASS trên tệp đã nêu, các biến thể chưa chạy không tính đạt. D23–24 PASS local, GitHub CI/CD CHƯA CHẠY.
- Lệnh bổ sung: `bun run test`, `bun run test:release db`, `bun run build`, `bun run test:pilot http://127.0.0.1:34822 5`, `bun run test:release e2e`. Top 5 cà phê 500 m, Chromium headless, cùng build và bộ POI, từ click đến đủ 5 dòng và 5 ghim: phiên mới 7.223 / 6.625 / 6.252 ms, trung vị **6.625 ms**; lặp cùng phiên 1.243 / 1.134 / 1.113 ms, trung vị **1.134 ms**. Xem final2/time-{1,2}.log và e2e.log. Có thử hủy và đổi phạm vi. Không xóa cache máy chủ; có tác vụ song song. Không so tốc độ với máy audit.
- Docker build production và maintenance, /api/health published, UID khác 0, retention monitor, Trivy 0.76.2 CRITICAL --ignore-unfixed: PASS (final2/docker2.log). Bun audit ngưỡng high không phát hiện lỗi ở ngưỡng đó. Quality kiểm 30.444 đường, 2.935 POI, 40 phường, 13 test đạt (final/quality*.log, final/audit.log).
- Sẵn sàng demo local với fixture đã kiểm. Chưa đề xuất phát hành vô điều kiện: thiếu kiểm chứng WeMap thật, review nghiệp vụ độc lập cuối và biến thể PDF nêu trên. Không có P0/P1 còn tái hiện ở các ca đã chạy. Chưa có SHA triển khai, không tự commit/push hay CD.

### Kết quả thay thế sau review · final4

**Dùng lượt này thay cho kết luận final2 và final3.** Nền vẫn là `631d388b72519fbb0b849cfaa7ac6ea723a89963`. Phạm vi: 51 tệp đã theo dõi, 9 tệp mới, chưa stage. Lượt review độc lập mới đã thực hiện trên final3; reviewer xác nhận D12, D14, D16 và phát hiện thêm hai lỗi D15. Đã sửa cả hai, chạy lại kiểm thử và đọc tệp mới; không coi đây là lượt review độc lập thứ hai. Log tái hiện: `/tmp/hue02-checks/review3/{red.log,red12.log,red15.log}`.

| Mã | Tái hiện trước sửa | Sau sửa và bằng chứng |
|---|---|---|
| D16 P0 | A công suất 40, hòa vốn 44; B đủ điều kiện. Q1 chép từ nhận xét rủi ro và bước tiếp theo, lộ cả thiếu hụt 4. | PASS: ExecutiveSummaryCard tạo đầu vào công khai không lấy lời giải thích riêng, kể cả tiêu đề và điều kiện đổi quyết định. Chọn B, loại A với lý do định tính. Sáu PDF thật sinh từ fixture unit VI/EN: addon tắt → xuất tắt, addon bật → xuất tắt, addon bật → xuất bật. Định phí QA chỉ có khi bật. Cổng dựng PDF lọc lại addon bật nếu đầu ra tắt. |
| D12 P1 | Xóa ngày trên mẫu/phiếu cũ, khi lưu tự điền ngày hiện tại. | PASS: ngày mặc định chỉ ở khởi tạo, cả ba form báo lỗi khi trống. E2E thử xóa ngày trên cả ba form và sửa phiếu khách đã lưu, xác nhận ngày cũ còn nguyên. Unit kiểm lịch sai, giữ dữ liệu legacy. Chưa thao tác riêng từng loại phiếu legacy hỏng qua trình duyệt. |
| D14 | Top-only và kết hợp thiếu mẫu số, ngày nguồn và độ nhạy. | PASS: rankTopSites lưu ma trận theo mốc, UI và PDF đọc cùng kết quả. Bốn PDF Top/kết hợp VI/EN: OSM 2026-12-03, 0 cùng ngành trên 2/10/3/12/11 POI, khoảng hạng 1–5, 1–2, 2–3, 2–3, 2–3, đều 4/4 cấu hình trong nhóm cố định. Không dùng ngày xuất thay ngày nguồn thiếu. |
| D15 | Giới hạn mặc định gắn số audit; bản in cố định số và ngày; PDF lặp dân số TP dưới A/B, mất giải thích. | PASS: bỏ số mặc định, lấy số và ngày theo lớp đang nạp, thử thay mẫu bằng 0 POI và 1 cơ sở. PDF A/B và kết hợp ghi mỗi dân số đúng một lần ở TP Huế, giải thích chênh 242.650 do khác định nghĩa, giữ phạm vi, kỳ và cảnh báo chưa xác minh pháp nhân. Top-only không kèm dân số. Không sửa số mô tả bản phát hành tĩnh trong hướng dẫn/ghi công ngoài báo cáo. |

Tái lập với cùng lệnh của final2; thêm `HUE_PROOF_DIR=/tmp/hue02-checks/final4/mixed bun test tests/features/hue-report-pdf.test.ts` (tạo thư mục trước). Kết quả local **PASS**: diff, format, lint, i18n, typecheck, 3.202 unit đạt/55 bỏ qua do cấu hình, 3.252 đạt ở lượt PostGIS riêng, production build, pilot 5 vòng, Playwright **192/192** trong 17,2 phút. Docker production/maintenance, health published, non-root, retention, Trivy CRITICAL, Bun audit high và 13 kiểm tra quality đạt. Ma trận 18 trạng thái không tràn ngang hay ảnh lỗi. Top 5 đến 5 ghim 6.161 ms, lặp 1.093 ms trong lượt release, không phải benchmark độc lập.

Bằng chứng: `/tmp/hue02-checks/final4/`, đặc biệt results, e2e.log, docker4.log, review-proof.txt, extract.log, matrix.log, shots/, mixed/, pdf/, render/, vi-print.pdf và en-print.pdf. Có 9 tệp qua UI (A/B tắt và tắt lại 7 trang, VI bật 8 trang, Top 4, kết hợp 8), 6 tệp mixed bằng builder và 2 bản in trình duyệt VI/EN. Đã trích chữ, kiểm metadata, xem ảnh render mẫu. Ca mixed là fixture bộ dựng PDF, không phải một phiên khảo sát thực hay thao tác in mixed trực tiếp. Chưa thử WeMap thật, chưa kiểm trực quan mọi trang/biến thể. Sẵn sàng demo local; không còn lỗi tái hiện trong bốn nhóm đã kiểm. CI/CD và chứng thực SHA triển khai thuộc nhóm phát hành, chưa thực hiện ở đây.

### Đối chiếu tiêu chí

| TC | Minh chứng thao tác | Giới hạn và việc cần làm |
|---|---|---|
| 1. Câu hỏi | Chọn ngành, bán kính, phạm vi và hai tâm trước khi đọc kết luận | Thống nhất mặt hàng, cỡ và kênh với chủ quán |
| 2. Bốn phía | Xem dân số, đối thủ/giá, vận hành và khách ở Bằng chứng | Hồ sơ khác niên giám; xác nhận nguồn và kỳ, không cộng mẫu vào dân số |
| 3. Sơ cấp | Đồng ý lưu rồi ghi phiếu, đếm hai ca và so cửa sổ | Một phiếu không đại diện; bổ sung ngày, ca và cách lấy mẫu |
| 4. Phân tích | Đổi 500→750→500, kiểm tra độ nhạy và kịch bản công suất | GIS không xác nhận có nhà cho thuê; đo thực địa và kiểm tra chi phí |
| 5. Kiểm chứng | Xem số đối thủ đã kiểm tra, độ phủ và cảnh báo thiếu lớp | Đối chiếu từng POI, nhất là vùng n=0 |
| 6. Hành động | Lưu các mốc lịch sử, xem chênh lệch và xuất báo cáo | Phân công xác nhận thuê, lối vào, công suất trước khi ký |

Chưa chấm điểm nội bộ: chưa đủ kiểm chứng thực địa để kết luận từng TC >9,3 hoặc tổng >9,5. Khi đủ dữ liệu tính trung bình sáu TC rồi tính 30% GIS + 40% nghiệp vụ + 15% desktop + 15% ổn định từ điểm chưa làm tròn.

### Demo 6 phút (dữ liệu minh họa)

1. 0:00–0:45 Atlas: đọc hai dân số, nạp đường, chọn Phú Xuân. Mở /hue?sel=wards:19753, kiểm tra số liệu và đóng thẻ.
2. 0:45–1:30 Khách hàng: nạp A/B minh họa, cà phê 500 m, phân biệt POI với khách. Chỉ đồng ý lưu trên thiết bị QA.
3. 1:30–3:00 Mặt bằng: xem thiếu gì, tải đường, đổi bán kính và trở lại; chạy Top 5, chỉ cảnh báo không ghi nhận đối thủ. Lưu S1. Nếu nền ngoài lỗi dùng nền cục bộ; không có Valhalla dùng bán kính hình học, không diễn giải là vùng đi bộ.
4. 3:00–4:15 Thực địa: ghi 90/15 lúc 18 giờ trước 30/15 lúc 8 giờ cùng ngày. Xác nhận ca muộn 360/giờ. Quay lại, lưu S2; sửa 90 thành 75, lưu S3.
5. 4:15–5:20 Lịch sử: so S1–S3, đọc B không đổi. Xuất bản tắt tài chính, đối chiếu ngày, nguồn và cảnh báo; xác minh giá thuê và lưu lượng trước khi quyết định.
6. 5:20–6:00 Bản sắc Huế: chọn địa danh, xem 2D/3D và ảnh; không suy ra di sản là mặt bằng.

### Sau CD do nhóm thực hiện

- Đối chiếu commit thật với run CI, digest image và thông tin release. Kiểm tra /api/health có status ok và publicationStatus published; HTTP 200 không chứng minh SHA.
- Mở sáu URL, xác nhận WeMap mặc định Atlas và Bản đồ Huế với cấu hình được cấp, bốn trang còn lại giữ mặc định cũ. Kiểm tra attribution và fallback. Chạy D01–03, D11, D13, D16 chỉ trên dữ liệu QA được phép.
- Nếu phát hiện lộ dữ liệu, sai kết luận, sai ca, mất phiếu hoặc nền bắt buộc lỗi: dừng phát hành. Nhóm có thể phục hồi image trước, hoặc tách sửa giao diện, xuất PDF và selector thành bản vá riêng. Giữ bản diff, bản xuất phiên được người dùng đồng ý và khả năng đọc dữ liệu cũ; không xóa kho cục bộ, không rollback DB cho thay đổi UI.
