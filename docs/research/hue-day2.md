# Research ngày 2 — Huế (2A + 2B) tại HEAD `631d388`

- **SHA / worktree:** `631d388b72519fbb0b849cfaa7ac6ea723a89963` (nhánh `main...origin/main`). `git status --short --branch` sạch; `git diff --stat` và `git diff --cached --stat` rỗng; chưa có `docs/hue/day2-handoff.md`.
- **Phương pháp:** đọc mã, test, tài liệu và metadata dữ liệu trong clone read-only; chạy `bun -e` đọc `public/hue/*.geojson` và các module thuần; chạy một test đơn vị Top 5 (`bun test tests/features/hue-top-sites-ranking.test.ts -t "real snapshot city cafe"`). Không sửa repo, không gọi production/DB/dịch vụ trả phí; chưa chạy trình duyệt/Playwright/build/PDF thật.
- **Nguồn chính thức tham chiếu trong repo:** `public/hue/OSM.md`, `data/communes/README.md`, `docs/research/hue-market-evidence.md`, `docs/qa/hue-defense-qa.md`, `docs/research/hue-top-sites-pdf.md`.

## 1. Kết luận ưu tiên

1. **P0 — D11/D21:** thứ tự ca lưu lượng sai khi hai ca cùng ngày nhập ngược hoặc đảo mảng. `newerObservation` chỉ so `observedAt` dạng ngày rồi tie-break bằng `id`; không đọc `timeWindow`. Test read-only tái hiện đúng `30/15 → 120 người/giờ` thay vì ca muộn `90/15 → 360`.
2. **P0 — D12:** `validateObservation` chỉ kiểm tra `observedAt` không rỗng; chấp nhận `2026-02-30`, `24:61`; `toVnDateOnly` phụ thuộc múi giờ máy và để `Date.parse` tự dồn ngày (`2026-02-30T20:30:00+07:00 → 2026-03-02`; `2026-12-22T20:30` ra `2026-12-23` khi process chạy UTC).
3. **P0 — D16:** khi tắt tài chính, `price_assumed` (giá bán dự kiến) không bị loại khỏi bảng bằng chứng/phụ lục; câu hỏi thứ 3 (“Giá nào?”) vẫn in `Dự kiến: 35.000 ₫` dù `publicReport: true`.
4. **P1 — D22:** PDF đọc chính vẫn in mã nội bộ: cột nhóm in `row.group` (`competitor_price`, `site_operations`, `territory_population`, `customer`) và quyết định in `reasonCodes` (`verified_demand`, `capacity_below_break_even`…). Test hiện tại còn khẳng định `verified_demand` phải có trong PDF.
5. **P1 — D13:** một điểm bị `deferred_*` vẫn bị `resolveDeferBothReason` gán nhãn “Tạm hoãn” (và `buildExecutiveSummary` đặt `decisionStatus = "defer_both"`), trái yêu cầu 1 điểm phải đánh giá riêng và gợi ý thêm B; chưa có một hàm trạng thái quyết định dùng chung cho verdict/Tóm tắt/sáu câu hỏi/shortlist/PDF/AI.
6. **P1 — D14/D15:** Top 5 thật khớp số audit (xem §4) nhưng UI/PDF chưa đưa cảnh báo `0 POI cùng ngành` đủ mạnh trước khi chọn, chưa hiện tổng POI tham chiếu/ngày nguồn/độ ổn định; `Compare` ghi cứng `sampleBusinessesCount: 968`, `verifiedLegalCount: 0`, bỏ qua `reviewBusinessesCount` nên mất 2 điểm chờ duyệt.
7. **P1 — D20:** CSS kích thước khung bản đồ Compare tại `compare.css:1394–1397` cho `clamp(17rem, 36dvh, 25rem)` = **~276 px ở 768** và **~324 px ở 900** (không đạt 300/350 px). **D18:** Atlas chưa có trạng thái rõ `Chưa tải / Đang tải / Đã tải / Tải lại`, chỉ có nút tải khi thiếu `data.roads`.

## 2. Phase 5 — Thời gian, múi giờ, trạng thái quyết định (2A)

### D11 · Hai ca cùng ngày, nhập ngược
- `src/features/hue/research-flow/surveys.ts:983–991`: `newerObservation` so `Date.parse(observedAt)`, hòa thì `row.id > prior.id`; form tạo `id` bằng `makeObservationId` và `observedAt` chỉ là ngày (`PrimarySurveyPanel.tsx:290,332,371`; input `type="date"` tại `:939,1218,1306`). `timeWindow` không tham gia xếp thứ tự.
- `src/features/hue/research-flow/evidence-selector.ts:352–395`: `buildTrafficSummary` chỉ chọn một `latest` theo `newerObservation`, không chuẩn hóa cửa sổ thành thời điểm bắt đầu/kết thúc, không trả danh sách ca hoặc tốc độ gộp; `PrimarySurveyPanel.tsx:1396+` chỉ liệt kê dòng, không tính lại thứ tự.
- Tái hiện read-only: `TZ` mặc định, hai bản ghi cùng `observedAt: "2026-12-22"`, `timeWindow` lần lượt `18:00–18:15` (90 người) và `08:00–08:15` (30 người) → `newerObservation(r18, r08) === false`, summary trả `latestPeopleCount: 30`, `latestTimeWindow: "08:00–08:15"`, `latestRatePerHour: 120`. Đúng lỗi D11/§5.1.
- `surveys.ts:472–481,567–582`: chỉ kiểm tra `observedAt` khác rỗng và `timeWindow` khác rỗng; không kiểm tra giờ hợp lệ, độ dài dương khớp cửa sổ, qua nửa đêm hay định dạng `HH:mm–HH:mm`. `computeTrafficRatePerHour` có ở `surveys.ts:1148` nhưng chỉ dùng cho một bản ghi; không có fallback ca cũ thiếu thời lượng (giữ `null` là đúng, nhưng chưa có test hồi quy cho hai ca).

### D12 · Múi giờ, nhập liệu, tương thích
- `evidence-selector.ts:217–233`: `toVnDateOnly` nhận diện ngày `YYYY-MM-DD` có kiểm tra lịch; với chuỗi có giờ dùng `Date.parse` không gắn múi giờ. Kết quả chạy hai process:
  - `TZ=UTC`: `toVnDateOnly("2026-12-22T20:30") === "2026-12-23"`, `toVnDateOnly("2026-12-22T18:30:00Z") === "2026-12-23"`.
  - `TZ=Asia/Ho_Chi_Minh`: chuỗi trước ra `"2026-12-22"`, chuỗi sau ra `"2026-12-23"` → không nhất quán theo quy ước “datetime không offset là giờ Huế”.
- `toVnDateOnly("2026-02-30T20:30:00+07:00") === "2026-03-02"`; `validateObservation` với `observedAt: "2026-02-30"` trả `{valid:true, errors:[]}` (vì `validateBase` không validate ngày). `Date.parse("24:61")` còn dồn thành năm 1961 nếu đi qua `Date.parse`; validation chỉ cần chuỗi khác rỗng nên cũng nhận.
- `surveys.ts:1189–1246` (`hydrate` traffic), `:1249–1360` (customer/price): dùng chung `validateObservation` nhưng không có bộ phân tích ngày/giờ dùng chung với form/JSON import/thống kê; `observedAt` lưu nguyên chuỗi thô, không chuẩn hóa hay từ chối lịch sai. `evidence-selector.ts:230` tiếp tục phụ thuộc `Date.parse` khi hiển thị.

### D13 · Không ra quyết định khi thiếu đầu vào
- `ExecutiveSummaryCard.tsx:180–261`: `resolveDeferBothReason` chỉ trả `null` khi rỗng; với **1 điểm** đã `deferred_capacity/deferred_constraint`, `length !== 2` nên trả `isDeferBoth: true` và headline `"Tạm hoãn theo kịch bản..."`. `buildExecutiveSummary` (`:782–798`) gán `decisionStatus = "defer_both"`; `buildSixQuestions` dùng kết quả này cho Q1. Trái D13: 1 điểm phải đánh giá riêng A, gợi ý thêm B, không kết luận hoãn cả hai.
- `compare-analysis.ts:890–1280` có các trạng thái `empty/single/...` riêng; `ExecutiveSummaryCard` tự tính `deferBoth`; `report-addon.ts:461` và `compare-snapshot.ts` tự suy `deferAll` (chỉ cần `keep === 0`) → nhiều nguồn sự thật, chưa có hàm trạng thái quyết định dùng chung cho verdict, Tóm tắt 30 giây, sáu câu hỏi, shortlist, PDF và ngữ cảnh AI.
- `compare-analysis.ts:914–990`: 0 điểm/1 điểm đã có headline hướng dẫn đúng (không tuyên bố thắng); `compare-analysis.ts:1050–1140` có `roads-unloaded`; nhưng thiếu trạng thái chung cho “đủ GIS thiếu giá thuê/khảo sát” và “đã kiểm chứng đủ” theo bảng D13. `evaluation.ts:396–658` có `priority_survey/undetermined/shortlisted` nhưng không được ánh xạ nhất quán sang mọi bề mặt.

## 3. Phase 6 — Độ phủ, kiểm chứng, xuất dữ liệu

### D14 · Top 5 đáng tin cậy
- Chạy thật `bun test tests/features/hue-top-sites-ranking.test.ts -t "real snapshot city cafe"`: **PASS**, `valid=1746 eligible=1718 selected=5`; script đọc `public/hue` xác nhận `skipped=1`, `rejected` gồm `candidate:unnamed=1185`, `candidate:duplicate-coordinate=4`, `reason:sparse=28` (trong đó `missing:access=28`, `axis:access:sparse=28`), top 5: `P.K Home` 85.92, `Kim chi` 85.26, `Minh Bia Lạnh` 84.87, `Winmart` 84.87, `Cau Thuy Van` 84.87 — **tất cả `matchedPoiCount=0`, `countedCompetitorCount=0`, `thinSample=true`**.
- `TopSitesPanel.tsx:649–656` có cảnh báo `thin` cạnh hạng; nhưng `:714–722` chỉ hiện `countedCompetitorCount`/`matchedPoiCount` khi mở chi tiết, nhãn “Đối thủ đã tính” dễ hiểu là số đối thủ thật; không hiện tổng POI tham chiếu (`sampleSize`), ngày nguồn (`osmSnapshotDate`), độ ổn định/ma trận độ nhạy, và không có câu “0 ghi nhận không phải 0 thực tế / chưa xác nhận nhà cho thuê” ngay cạnh hạng trước khi chọn.
- `report/compare-snapshot.ts:238–298` (`buildTopOnlyResearchAddon`) chỉ truyền `sameIndustryCount` từ `countedCompetitorCount`, không truyền `sampleSize`/độ ổn định; PDF Top 5 chỉ có cảnh báo mẫu mỏng chung (`export-pdf.ts:311–318,1492–1498`), không cảnh báo riêng từng hạng. `site-ranking.ts:265–278`: `skipped=1` là bước khoảng cách tối thiểu sau khi chấm, **không phải** 28 điểm `sparse`; đã xác nhận đúng nguồn gốc “1 bỏ qua”.
- `site-score.ts:1021–1052,2150–2153`: `thinSample = matchedPoiCount < 10`; 0 POI vẫn được chấm competition percentile 65,79 ở P.K Home (điểm giữ nguyên theo D14) — cần cảnh báo và không diễn giải là “không có cạnh tranh”.

### D15 · Đối soát số lượng và bốn nguồn
- Phân rã thật khớp: `2.935 = 1.185 không tên + 4 trùng tọa độ + 1.746 hợp lệ` (`tests/features/hue-top-sites-candidates.test.ts:180–192`; script read-only xác nhận). `1.746 = 1.718 có điểm + 28 thiếu điểm` (`reason:sparse`, thiếu access) khớp script; `1 bỏ qua` là `skipped` ở bước chọn cách nhau ≥250 m (`site-ranking.ts:265–278`).
- `Compare.tsx:2269–2278` và `:2370–2379` truyền cứng `sampleBusinessesCount: 968`, `verifiedLegalCount: 0`, `competitorListTotal: matchedPoiCount`; không truyền `reviewBusinessesCount` (2 điểm chờ duyệt) và không suy 968/2 từ `data.companies` → phụ lục có thể bỏ mất nhóm 2 điểm review, trái yêu cầu “không ghi cứng số audit”.
- Dân số: `legal-subset.ts:431–446` có `populationProvenance` 1.190.336 (niên giám 2025) vs 1.432.986 (hồ sơ sắp xếp 2025), `convertible:false`; `evidence.ts:342–379` dùng đúng hai nguồn, `report-addon.ts:155–164` lại ghi cứng chuỗi giới hạn “Chênh lệch dân số 1.432.986 vs 1.190.336”. `evidence.ts:834–867` xử lý `competitors_checked` dạng `0 / 41` và chặn chia 0 khi `listTotal=0` — đúng hướng D14/D15; cần test hồi quy khóa hành vi này.
- `docs/research/hue-market-evidence.md:25–33,63–78` ghi rõ 1.432.986 chỉ đọc qua bản đồ sáp nhập/trang tra cứu, chưa có bản gốc Đề án 401; không được trộn hai nguồn. Báo cáo research này chưa chạy lại truy vấn độc lập hai vùng (một có đối thủ/một không) ngoài script Top 5 ở trên — ghi nhận giới hạn.

### D16 · Quyền riêng tư PDF và bản in
- `research-flow/report-addon.ts:206–214` và `report/compare-snapshot.ts:210–221`: khi `includeFinance=false`, chỉ lọc `op_capacity` và `op_rent`; **không lọc `price_assumed`** (`evidence.ts:935–963`, giá bán dự kiến giả định) và không lọc các mã tài chính khác có thể phát sinh từ `sixQuestions`/`caveat`.
- `ExecutiveSummaryCard.tsx:447–461`: `expectedPrice` luôn được ghép vào câu trả lời “Giá nào?” kể cả `publicReport: true`; `Compare.tsx:2542–2556` đưa `publicQuestions` vào `buildResearchReportAddon`, nên PDF tắt tài chính vẫn có thể in “Dự kiến: 35.000 ₫” (và `price_assumed` trong phụ lục). `sanitizePublicText` (`report-addon.ts:169–176`) chỉ thay GPS/email/điện thoại, không xóa số liệu tài chính/ghi chú riêng.
- `export-pdf.ts:1347–1397` chỉ vẽ khối tài chính khi `snapshot.includeFinance && addon.financeIncluded`; `scrubResearchAddonFinance` đã xóa `siteFinance/financeSummary` khi tắt. Nhưng `candidateDecisions`/`sixQuestions` vẫn có thể mang số từ `evidence.ts:1279–1300` (`topLimitation`, break-even/capacity) hoặc expected price ở trên; test PDF hiện có (`tests/features/hue-report-pdf.test.ts:1018–1052`) chỉ kiểm tra chuỗi tài chính của fixture, không có fixture `price_assumed`/expectedPrice và còn khẳng định `verified_demand` phải xuất hiện.
- Tắt/bật trong cùng phiên: `ExportPdf.tsx:248,277–308` dùng biến cục bộ `effectiveFinance`; khi tắt chỉ shallow-copy `researchAddon` rồi để `buildCompareReportSnapshot` scrub. Cần bổ sung test hồi quy bật→tắt với đủ `price_assumed`, expected price, capacity, break-even, ghi chú riêng; chưa chạy PDF thật/`pdftotext`/`pdftoppm` trong nghiên cứu này.

## 4. Phase 7–8 — Desktop, PDF, build (2B)

### D17–D21 · Frontend/desktop
- **D20:** `src/features/hue/studies/compare.css:1394–1397` (trong `@media screen and (min-width: 64.0625rem)` bắt đầu `:1333`) đặt `.study-compare-map .study-map` và `.study-compare-placeholder` `block-size: clamp(17rem, 36dvh, 25rem)`. Tại 1366×768 (`dvh` ≈ 7,68 px) → **276,48 px**; tại 1440×900 → **324 px**, dưới mục tiêu 300/350 px. Đây là nguyên nhân trực tiếp mốc audit “khung A ~274 px”. `compare.css:1080–1100` còn có `min-block-size: 17rem` khi `max-width: 76rem`.
- **D18:** `studies/Atlas.tsx:695–707` chỉ đổi KPI “Đường và kiệt, ngõ” thành nút `loadRoads` khi `!data.roads`; không có nhãn trạng thái `Chưa tải/Đang tải/Đã tải/Tải lại` dù `StudyWorkspace.tsx:65–108` có `subscribeDataset` và `ROADS_INTENT_KEY`. Nút ở `Atlas.tsx:750–757` và `:823–825` không hiển thị đang tải/lỗi. Chưa kiểm tra runtime 12 trạng thái D17.
- **D19:** `studies/Customers.tsx:804–826` đặt nút “Tải hai tâm ví dụ công khai” cạnh link “Chuyển sang Mặt bằng →”; `:99–101,1155,1275,1325` có thông báo `noCenters` trong panel/nơi khác, nhưng trên bản đồ không có overlay hướng dẫn riêng và hành động đặt tâm A bị tách giữa intro (`loadExamples`) và panel (`armPick`). Cần thống nhất một CTA chính khi chưa có tâm; chưa đo runtime sau khi đóng drawer.
- **D21:** Thực địa dùng chung `PrimarySurveyPanel` và `evidence-selector`; vì D11 sai thứ tự, giao diện Thực địa/lịch sử cũng hiển thị `120 người/giờ` thay vì `360` khi nhập ca tối trước rồi ca sáng. Chưa kiểm tra Heritage/3D/ảnh runtime.

### D22 · Báo cáo đọc được
- `report/export-pdf.ts:1147–1176`: bảng bằng chứng in nguyên `row.group` (mã nội bộ như `competitor_price`, `site_operations`, `territory_population`, `customer`) và `formatEvidenceStatusLabel` (`:1081–1105`) fallback trả nguyên `status` lạ; `:1204–1223` in `reasonCodes.join(", ")` thô. Cần từ điển nhãn VI/EN theo bảng D22 và test cấm mã nội bộ ở phần đọc chính. `tests/features/hue-report-pdf.test.ts:1042` hiện còn `expect(text).toContain("verified_demand")` — test cũ đang khóa hành vi trái đặc tả, phải sửa cùng bản vá.
- Bản đồ vector/sources/credit có module `report/report-map.ts`, `report/draw-report-map.ts`, `report/pdf-copy.ts:251,537`; chưa chạy render thật. `pdf-copy.ts:186–205,458–477` có tiêu đề cột nhưng không có từ điển dịch nhóm/trạng thái cho dữ liệu evidence.
- D16 và D22 liên quan nhau: sửa lọc tài chính ở nơi tạo dữ liệu (`buildResearchReportAddon` + `scrubResearchAddonFinance`) trước khi render, không chỉ xóa chuỗi sau định dạng.

### D23–D24 · Kiểm thử và build
- Chưa có `docs/hue/day2-handoff.md`, chưa có diff ngày 2; worktree sạch tại `631d388`. Các test hiện hành liên quan: `hue-top-sites-ranking.test.ts` PASS một ca thật; `hue-report-pdf.test.ts` có test PDF nhưng cần bổ sung D16; chưa chạy toàn bộ `bun run test`, typecheck/lint/format, build, Playwright, PostGIS hay kiểm tra Docker/CI. Không có bằng chứng production/CD; không tự chấm PASS toàn bộ D11–D24.

## 5. Ghi nhận phương pháp và giới hạn

- Đã kiểm chứng bằng mã nguồn, test đơn vị Top 5 và các script Bun read-only trong `/tmp/hue02-research2/` (không ghi repo): `newerObservation`/`buildTrafficSummary` tái hiện D11; `toVnDateOnly` và `validateObservation` tái hiện D12; `rankTopSites` thật cho số audit D14/D15.
- Chưa chạy: Playwright/Chromium (D17–D22), đo viewport thực, PDF thật + `pdftotext`/`pdftoppm`, `bun run test` đầy đủ, `bun run build`, CI. Các kết luận UI/PDF ở trên là trace tĩnh, không thay thế bằng chứng runtime.
- Kết luận nghiên cứu: **ISSUES** — có đủ lỗi hành vi cụ thể (D11, D12, D13 một điểm, D16 rò giá dự kiến, D22 mã nội bộ, D20 chiều cao bản đồ, D18/D19/D14/D15 gaps) để 2A/2B ưu tiên sửa và bổ sung test trước khi nghiệm thu.

## Phụ lục đối soát độc lập

- **Phương pháp:** đối chiếu đường chạy từ `buildSiteCandidates` → `rankTopSites` → `scoreSitesDetailed`; sau đó đếm lại độc lập bằng Python trực tiếp trên GeoJSON (không dùng hàm sản phẩm làm đáp án). Với bán kính POI dùng Haversine, tâm `[lng,lat]`, ngưỡng `distance <= radius`. Mỗi lần sensitivity dùng Bun, dữ liệu 5 lớp thật và scorer hiện hành.

## D15 — đối soát bước đếm

`public/hue/pois.geojson` có 2.935 feature (kiểm đếm độc lập bằng JSON); tất cả đều Point và có ID. Đếm `properties.name` sau trim: **1.185 không tên**, **1.750 có tên**. Trong 1.750 có tên, tọa độ có **1.746 tọa độ duy nhất** và **4 dòng dư** tại 4 nhóm tọa độ trùng nhau. Suy ra 2.935 = 1.185 + 1.750 và 1.750 = 1.746 + 4; các nhóm này được dựng từ nhau tuần tự nên là các số loại trừ nhau ở các bước đã nêu.

Truy vết code: `src/features/hue/site-candidates.ts` bỏ bản ghi không tên ở `candidate:unnamed`, sau đó loại ID trùng và tọa độ trùng qua hai lần `dedupe`, chọn đại diện ổn định. Nên với file hiện tại, tập ứng viên toàn thành phố kỳ vọng 1.746. `src/features/hue/site-ranking.ts` chấm tập này, rồi mới xét giới hạn khoảng cách tối thiểu: `min(250m, radius/2)` khi bật diversity. Kết quả trực tiếp từ chạy thực tế 500 m/40-35-25 cho **examined 2.935 / valid 1.746 / scored 1.746 / eligible 1.718 / skipped 1**. Phân biệt rõ: 28 không có điểm là `1.746 - 1.718`, sau scoring; **1 skipped** khác bước, là ứng viên có điểm bị bỏ khi chọn danh sách Top 5 do quá gần một điểm đã chọn. Không gộp 1 vào 28. Lưu ý, do vòng chọn dừng khi đủ 5 site, `skipped` phản ánh số bị loại trước khi điền Top 5, không phải số toàn bộ ứng viên gần trong cả danh sách.

`companies.geojson` có **970** features; generated reference `site-reference.generated.ts` khai báo companies 970, POI 2.935, wards 40, roads 30.444, city 1. Sai khác với nội dung hướng dẫn/Compare có lúc ghi **951** cơ sở là một điểm cần rà soát đồng bộ nguồn/kỳ; không cộng lớp công ty với POI. Nguồn guide ghi POI HOT Raw Data API ngày 03/12/2026, Overture 18/11/2026, nhưng các GeoJSON không nhúng metadata ngày/nguồn ở FeatureCollection; thời điểm trong UI là mô tả công bố, không thể xác minh độc lập từ tệp.

## D14 — POI cùng ngành, hai phép đếm độc lập

Bộ lọc cafe trong `market-categories.ts` chỉ khớp `kind === "cafe"`; không suy ra ngành từ tên. Kiểm đếm Python trực tiếp các feature có tọa độ hợp lệ, `kind == cafe`, trong vòng tròn đóng 500 m:

| Mốc | POI cùng ngành trong 500 m | POI có tên mọi nhóm trong 500 m | Cận cafe gần nhất (ngoài vòng) |
|---|---:|---:|---|
| P.K Home `[107.5698051,16.4798402]` | 0 | 2 | 573,6 m — Tinh Tâm Quán |
| Minh Bia Lạnh `[107.6081414,16.4554369]` | 0 | 2 | 708,4 m — Cafe TÀU |

Mốc POI tự thân có kind bakery (P.K Home) và pub (Minh Bia Lạnh); không được tự coi là cafe và cũng không được tự loại khỏi phạm vi bằng name. Thử thêm Mọt `[107.5983449,16.4695754]`: 2 POI cafe trong 500 m theo truy vấn độc lập; vì thế có vùng có đối thủ ghi nhận. Kết quả này chỉ là các điểm được ghi trong ảnh chụp. Zero ghi nhận không chứng minh không tồn tại quán ngoài đời, thị trường trống hay mặt bằng trống. Ngưỡng “mẫu mỏng” trong code là dưới 10 POI cùng ngành, quy ước sàng lọc chứ không phải độ phủ thị trường.

## D14 — bán kính/trọng số và thứ hạng

Dùng `rankTopSites` hiện hành và cùng tập POI, lần chạy mỗi cấu hình trên data `public/hue/{city,wards,roads,pois,companies}.geojson`, `diverse=true`, không loại ID. Đã ghi `dataVersion: audit`; formula version trong code là `hue-site-score.v2`, candidate rules `hue-site-candidates.v1`. Cấu hình chuẩn 500 m, cafe, 40/35/25 khớp trọng số mặc định (`site-score.ts`): P.K Home 85,92 hạng 1; Kim chi 85,26 hạng 2; Minh Bia Lạnh, Winmart, Cau Thuy Van đồng điểm 84,87, cùng hạng 3 (xếp tie-break ID để hiển thị). Mỗi điểm đều là **mốc POI có tên**, không xác nhận mặt bằng cho thuê.

| Bán kính | Trọng số (nhu cầu/cạnh tranh/tiếp cận) | Hạng/điểm Top 5 | eligible / skipped |
|---|---|---|---|
| 500 m | 40/35/25 | P.K Home 1/85,92; Kim chi 2/85,26; Minh Bia Lạnh 3/84,87; Winmart 3/84,87; Cau Thuy Van 3/84,87 | 1.718 / 1 |
| 500 m | 60/20/20 | P.K Home 1/90,00; Kim chi 2/89,47; Doanh Nghiệp Tư Nhân Vinh Bình 3/88,95; Minh Bia Lạnh 4/88,42; Winmart 4/88,42 | 1.718 / 1 |
| 750 m | 40/35/25 | CHÙA KHÁNH LONG 1/84,74; HP3 BBQ AEONMALL HUẾ 2/83,42; Trường Mầm non Phú Mỹ 1 2/83,42; Trường Cao đẳng Công nghiệp Huế (cơ sở 2) 4/82,11; Trường THCS Mỹ Thượng 4/82,11 | 1.726 / 2 |
| 750 m | 60/20/20 | CHÙA KHÁNH LONG 1/87,37; HP3 BBQ AEONMALL HUẾ 2/86,32; Trường Mầm non Phú Mỹ 1 2/86,32; Trường Cao đẳng Công nghiệp Huế (cơ sở 2) 4/85,26; Trường THCS Mỹ Thượng 4/85,26 | 1.726 / 2 |

Hai cấu hình trọng số ở cùng 500 m đổi danh sách/hạng: P.K Home và Kim chi giữ thứ tự đầu; Vinh Bình vào #3, Minh Bia Lạnh và Winmart đổi từ tie #3 thành tie #4, Cau Thuy Van rời Top 5. Hai bán kính đều chạy cùng toàn tập ứng viên nhưng score/reference/ranking thay đổi; tại 750 m nhóm dẫn đầu chuyển sang các mốc ở Phú Mỹ, do đó không thể gọi khác biệt là chỉ do đổi tập ứng viên. Ngược lại, nếu chọn ward-scope hoặc exclusion khác, tập ứng viên thay đổi và phải báo riêng. `site-sensitivity.ts` hiện có ma trận 5 bộ trọng số, còn matrix Compare đa bán kính; tôi không gọi đó là kết quả một cấu hình đại diện duy nhất.
