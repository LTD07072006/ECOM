# Nghiệm thu ECOM desktop sau sửa

Bản cục bộ tại nhánh `t3/desktop-ecom-audit-fixes`, HEAD `aab7214f728726745c7550c1ed801bc14ad861d1`, gồm thay đổi chưa commit. Chưa commit, push, mở PR hoặc triển khai. Neon High vòng ba đã xác nhận **Đạt — đủ điều kiện demo trên desktop cục bộ**: 16/16 FE, 14/14 hồi quy và SYNC-01 đạt, cả bốn phát hiện bổ sung sau vòng hai đã khắc phục. Không còn mã mở trong phạm vi nghiệm thu này.

Tài liệu chuẩn là [audit ngày 13/12/2026](2026-12-13-ecom-audit.md). [Theo dõi trước sửa](../../output/playwright/ecom-retest/baseline/tracker.md) giữ cách tái hiện, điều kiện đạt và trạng thái ban đầu đủ 31 mã. [Mã băm nhập](../../output/playwright/ecom-retest/baseline/import.sha256) ghi 18 tệp sửa đợt một, audit và 18 ảnh gốc. [Bàn giao Hydrogen vòng một](../../output/playwright/ecom-retest/hydrogen/handoff.md) và [vòng hai](../../output/playwright/ecom-retest/hydrogen-round2/handoff.md) ghi trách nhiệm, nguyên nhân và kiểm tra.

GPT đang chạy bằng Codex GPT 6.1 Sol High theo yêu cầu chuyển model của người dùng. Hydrogen và Neon được chọn qua Antigravity bằng các ID model `gemini-4-hydrogen` và `gemini-4-neon`, provider xác nhận model thực thi lần lượt `gemini-4-hydrogen-high` và `gemini-4-neon-high`. Hydrogen dùng mặc định, Neon dùng `thought_level=high`. Lượt Hydrogen đầu hết hạn mức được ghi nhận, không tính là triển khai thành công. Các lượt sau đã hoàn tất.

## Môi trường và bằng chứng

Next.js cục bộ `http://127.0.0.1:3147`, `ECOM_LOCAL_DEMO_CATALOG=1`, không có DATABASE_URL hoặc RUN_DB_TESTS. Chromium Headless Shell 1255, ANGLE SwiftShader, zoom 100%. Chỉ 1366×768, 1280×720, 1440×900, 1920×1080 và VI/EN. API ghi/AI/đo hành trình được giả lập trong các tình huống ghi. Không gửi email, hỗ trợ hoặc AI thật. Không dùng website triển khai làm máy chủ thử.

Đã áp dụng cả Playwright và webapp-testing. [Danh sách E2E cuối](../../output/playwright/ecom-retest/fix-round4/e2e-list-final.log) có 141 ca/29 tệp, không chạy toàn bộ danh sách. Các ca desktop được chọn theo tệp và dòng. Các ca mobile/tablet trong tệp hỗn hợp không được chạy. Bộ mới chỉ có bốn kích thước desktop.

Ký hiệu bằng chứng bên dưới

- N1 — [review Neon vòng một](ecom-neon-review.md), bằng chứng độc lập trong [neon/](../../output/playwright/ecom-retest/neon/). Chỉ tái sử dụng phần không đổi sau review và phải được reviewer vòng cuối chấp nhận.
- N2 — [review Neon vòng hai](ecom-neon-review.md), bảng R2.4 kết luận riêng đủ31 mã trên bản61331a7f. [Chức năng và PDF](../../output/playwright/ecom-retest/neon-round2/functional/functional-report.json), [ma trận64](../../output/playwright/ecom-retest/neon-round2/matrix64/results.json), [E2E26/27 với một race test đã điều tra](../../output/playwright/ecom-retest/neon-round2/pw-e2e/run.log), [hash trước](../../output/playwright/ecom-retest/neon-round2/freeze-before.json) và [sau](../../output/playwright/ecom-retest/neon-round2/freeze-after.json) là bằng chứng độc lập theo từng mã. FE04 đã đạt tiêu chí nguồn không đè nút, lỗi khoảng trắng phát sinh được theo riêng R2-P2-01.
- M — [Ma trận độc lập N3](../../output/playwright/ecom-retest/neon-round3/matrix64/results.json), 64 tổ hợp được reviewer chấp nhận theo tiêu chí sản phẩm; số đếm thô63/1 do cảnh báo driver SwiftShader được giải thích tại phần kết luận, không che cảnh báo.
- P — [24 PDF A4 độc lập N2](../../output/playwright/ecom-retest/neon-round2/functional/functional-report.json) và [PDF/ảnh trang](../../output/playwright/ecom-retest/neon-round2/pdfs/), được N3 chấp nhận theo hash module guide không đổi; bốn dự án × VI/EN × đóng/mở/hỗn hợp, text đủ, giữ tên, không điều hướng, khôi phục trạng thái.
- I — [Tích hợp parent bản cuối30/30](../../output/playwright/ecom-retest/fix-round4/integrated.log), [N3 tự chạy15/15 phần ảnh hưởng](../../output/playwright/ecom-retest/neon-round3/pw-e2e/run.log). Các log lỗi vòng trước vẫn được giữ và giải thích ở phần lịch sử.
- U — [Kiểm tra parent bản cuối](../../output/playwright/ecom-retest/fix-round4/checks-results.json), [N3 kiểm lại độc lập](../../output/playwright/ecom-retest/neon-round3/checks-summary.json), [build bản cuối](../../output/playwright/ecom-retest/fix-round4/build-results.json). Test bỏ qua live-DB không tính là đạt.

## 16 lỗi FE

Trạng thái là kết luận nghiệm thu độc lập trên bản cuối `404ba345`. N3 tự chạy mới toàn bộ phần map/search/CSS/FE-01; phần không đổi được đối chiếu hash và chấp nhận bằng chứng độc lập N2, kết hợp mở trang và unit mới N3. Chi tiết lý do tái sử dụng nằm trong từng hàng của bảng R3.4 báo cáo Neon.

| Mã | Mức | Người sửa | Nguyên nhân, tệp liên quan | Trước → sau tự kiểm | Kiểm thử và bằng chứng | Trạng thái cuối | Kết luận Neon |
| --- | --- | --- | --- | --- | --- | --- | --- |
| FE-01 | P1 | Hydrogen | Offset header cố định; `src/app/styles/decision.css`, `src/features/decision/RetailScenario.tsx` | Thanh bước bị che → offset theo header, tiêu đề/focus nhìn thấy, chuột và phím đúng bước |I: FE-01 bốn desktop, 5 bước hai chiều; ecom-hydration; N1 đạt; [bằng chứng N3](ecom-neon-review.md#L520) | Đạt | Đạt, Mới N3; [N3 FE-01](ecom-neon-review.md#L520) |
| FE-02 | P1 | GPT | Kỳ hiển thị không theo dữ liệu; `src/features/map/time-series.ts`, `src/features/map/TimeSeriesSlider.tsx`, `src/features/map/MapWorkspace.tsx` | 2022 hiện trên FDI 2025 → resolver kỳ hợp lệ, lớp một kỳ dừng chạy |time-series unit; N1 luồng Dân số→TMĐT→FDI/Lao động và nhãn hồi tố; [bằng chứng N3](ecom-neon-review.md#L521) | Đạt | Đạt, Mới N3; [N3 FE-02](ecom-neon-review.md#L521) |
| FE-03 | P1 | GPT | Parser loại derived/UUID, không lưu năm; `src/features/map/url-state.ts`, `src/features/map/MapWorkspace.tsx` | Chia sẻ về Dân số → khôi phục lớp/năm/bộ lọc, chấp nhận UUID hợp lệ |Unit đỏ trước/đạt sau; I searchable-select:150; N1 mở context mới/F5/liên kết cũ; [bằng chứng N3](ecom-neon-review.md#L522) | Đạt | Đạt, Mới N3; [N3 FE-03](ecom-neon-review.md#L522) |
| FE-04 | P1 | GPT | Grid không dành chỗ cho nguồn; `src/app/styles/map.css`, `src/features/map/MapWorkspace.tsx` | Nguồn đè nút → hàng max-content, canvas có chiều cao riêng |I mở nguồn/so sánh/copy thật ở 8 tổ hợp; N1 đạt trước hồi quy FE-07; điều tra hit-test 1920 VI; [bằng chứng N3](ecom-neon-review.md#L523) | Đạt | Đạt, Mới N3; [N3 FE-04](ecom-neon-review.md#L523) |
| FE-05 | P1 | GPT | Kết quả và bộ lọc cùng lớp nổi; `src/features/search/GeoSearch.tsx`, `src/app/styles/map.css` | Kết quả che nút → bố trí tách, đóng bằng Escape, xóa search khi reset quốc gia |N1 tìm Hà Nội, lọc số không tên/sửa ngưỡng/Escape; I reset search; regression 04; [bằng chứng N3](ecom-neon-review.md#L524) | Đạt | Đạt, Mới N3; [N3 FE-05](ecom-neon-review.md#L524) |
| FE-06 | P1 | Hydrogen | details đóng không in hồ sơ; `src/features/guide/InvestorLicensingRoadmap.tsx`, `src/features/guide/guide-print.css` | PDF thiếu giấy tờ → mở khi in rồi phục hồi, bỏ điều hướng, giữ tên dự án |P đủ 8 dự án/ngôn ngữ × 3 trạng thái; I print media; N1 PDF độc lập; [bằng chứng N3](ecom-neon-review.md#L525) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 FE-06](ecom-neon-review.md#L525) |
| FE-07 | P2 audit / P1 review | GPT | Fit/resize, grid kéo canvas, tile vô hình và ready trước paint; `src/features/map/ProvinceMap.tsx`, `src/app/styles/map.css`, `src/features/map/MapWorkspace.tsx`, `src/app/styles/loading.css` | Cắt cực Bắc/Nam và treo tải → fit theo khung thực, height còn lại, init theo style, chỉ ready sau paint |M 8/8 map; I 8 map cases + layout:52; ảnh map-contact; N1 phát hiện hồi quy; N2 và N3 xác nhận khắc phục; [bằng chứng N3](ecom-neon-review.md#L526) | Đạt | Đạt, Mới N3; [N3 FE-07](ecom-neon-review.md#L526) |
| FE-08 | P2 | GPT | Popover neo trái trong rail hẹp; `src/app/styles/map.css`, `src/features/map/AdminBreadcrumbBar.tsx` | Tràn ngang → neo phải và giới hạn không gian, giữ đủ danh sách |N1 mở/lọc/chọn mục cuối 98 mục, đo document; M; regression 03/10; [bằng chứng N3](ecom-neon-review.md#L527) | Đạt | Đạt, Mới N3; [N3 FE-08](ecom-neon-review.md#L527) |
| FE-09 | P2 | GPT | Thiếu legend riêng; `src/features/map/MapWorkspace.tsx`, `src/app/styles/map.css` | Vòng nhu cầu không giải thích → màu/ngưỡng, cỡ mẫu, nguồn và trạng thái mẫu, tắt thì bỏ legend |N1 FDI bật/tắt nhu cầu, đối chiếu customer-needs-overlay.ts; M; [bằng chứng N3](ecom-neon-review.md#L528) | Đạt | Đạt, Mới N3; [N3 FE-09](ecom-neon-review.md#L528) |
| FE-10 | P2 | Hydrogen | Nguồn full-span làm phát sinh cột grid; research studio/module.css | 4 thẻ chỉ 57% hàng → 4 cột bằng nhau, nguồn ngoài grid |I FE-10/11 đo tổng thẻ+khe=hàng; M VI/EN 4 kích thước; N1; [bằng chứng N3](ecom-neon-review.md#L529) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 FE-10](ecom-neon-review.md#L529) |
| FE-11 | P2 | GPT + Hydrogen | toFixed và đếm dạng phân số; studio, SurveyDistributionChart, TimeSeriesSlider | Dấu số lẫn ngôn ngữ → Intl theo locale, tỷ lệ 0–100 nối %, đếm tỉnh/phường riêng |I KPI/biểu đồ/giá trị gốc VI/EN; U weighted rates; N1 đối chiếu số; [bằng chứng N3](ecom-neon-review.md#L530) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 FE-11](ecom-neon-review.md#L530) |
| FE-12 | P2 | Hydrogen | Wizard giữ ngành khởi tạo riêng; `src/features/decision/SiteScreeningWizard.tsx`, `src/features/decision/RetailScenario.tsx` | Nạp bán lẻ vẫn sản xuất → đồng bộ theo preset, ghi phạm vi giả định |I đổi ngành rồi nạp lại, đối chiếu selector/bảng/chart VI/EN; N1; [bằng chứng N3](ecom-neon-review.md#L531) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 FE-12](ecom-neon-review.md#L531) |
| FE-13 | P2 | Hydrogen | Chart không dùng dictionary; `src/features/decision/decision-charts.ts`, `src/features/decision/ProvinceComparisonCharts.tsx` | SVG lẫn EN ở VI → nhãn/đơn vị khớp bảng, giữ tên nguồn gốc |I FE-12/13 SVG labels/units VI/EN; N1; [bằng chứng N3](ecom-neon-review.md#L532) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 FE-13](ecom-neon-review.md#L532) |
| FE-14 | P2 | Hydrogen | Tên mặc định lưu cứng; `src/features/site-visit/site-visit-state.ts`, `src/features/site-visit/SiteVisitMap.tsx` | Pinned location trộn VI → dịch khi hiển thị, giữ tên thật khi kéo/đổi tiếng |I FE-14 và FE-14b ghim/kéo/đổi VI↔EN; N1; [bằng chứng N3](ecom-neon-review.md#L533) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 FE-14](ecom-neon-review.md#L533) |
| FE-15 | P2 | Hydrogen | Bước construction/retail dùng chung; `src/features/guide/licensing-roadmap.ts`, `src/features/guide/InvestorLicensingRoadmap.tsx` | Bán lẻ có hồ sơ nhà xưởng → tách nhánh từ nội dung đã có, đổi nhãn hoàn thành và thời gian còn lại |I FE-15 4 tracks/count/progress; P; N1 xác minh UI, không thay thẩm định nghiệp vụ/pháp lý; [bằng chứng N3](ecom-neon-review.md#L534) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 FE-15](ecom-neon-review.md#L534) |
| FE-16 | P2 | Hydrogen | Lời mời liên hệ không theo cấu hình; privacy/inquiries/page.tsx | Không email vẫn mời viết → dùng cùng điều kiện cho contact và chỉ dẫn |I FE-16 no-contact VI/EN; U trống/mẫu/hợp lệ giả lập; N1 nhánh local không email; [bằng chứng N3](ecom-neon-review.md#L535) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 FE-16](ecom-neon-review.md#L535) |

## 14 mã hồi quy đợt một

Giữ riêng mã số 01–14. Giá trị kỳ vọng theo danh mục mẫu thực đang thử, không lấy con số website cũ làm kỳ vọng. Bản nền 706 đạt/50 bỏ qua/0 lỗi, bản sau sửa 719 đạt/50 bỏ qua/0 lỗi.

| Mã | Mức | Người phụ trách | Nguyên nhân, tệp | Trước → sau | Kiểm thử, bằng chứng | Trạng thái cuối | Kết luận Neon |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | P1 | Hydrogen | Tỷ lệ không trọng số; research data/studio | KPI lệch chart → cùng tổng tỷ lệ×mẫu/tổng mẫu, gom mã tỉnh |U customer-research-summary; I KPI Hà Nội; N1; [bằng chứng N3](ecom-neon-review.md#L541) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 01](ecom-neon-review.md#L541) |
| 02 | P1 | Hydrogen | Điền trường thiếu; research repository | Suy diễn phường/kênh/tần suất → giữ thiếu, bảo toàn 0 và thập phân |U customer-research-repository và summary; N1; [bằng chứng N3](ecom-neon-review.md#L542) | Đạt | Đạt, Mới N3; [N3 02](ecom-neon-review.md#L542) |
| 03 | P1 | GPT | Giới hạn 80; AdminBreadcrumbBar | 98 nhãn/80 mục → 98/98 và chọn cuối |N1 danh sách đầy đủ; I chọn Đà Nẵng có98; [bằng chứng N3](ecom-neon-review.md#L543) | Đạt | Đạt, Mới N3; [N3 03](ecom-neon-review.md#L543) |
| 04 | P1 | GPT | Tên rỗng bị bỏ qua; GeoSearch | Lọc số không gửi → đúng query và xóa kết quả cũ |N1 numeric query thật local trả34; unit local bundle; [bằng chứng N3](ecom-neon-review.md#L544) | Đạt | Đạt, Mới N3; [N3 04](ecom-neon-review.md#L544) |
| 05 | P1 | GPT | Giữ dữ liệu cũ khi lỗi; MapWorkspace | Xã cũ/lỗi thành rỗng → reset phụ thuộc, báo lỗi và retry |N1 mock503 districts→retry132 Hà Nội; I cold profile chunk; [bằng chứng N3](ecom-neon-review.md#L545) | Đạt | Đạt, Mới N3; [N3 05](ecom-neon-review.md#L545) |
| 06 | P1 | Hydrogen | Báo lưu khi POST/storage lỗi; research studio | Báo thành công sai → cảnh báo bền, giữ dữ liệu để xuất |I POST503+localStorage full qua5s; N1; [bằng chứng N3](ecom-neon-review.md#L546) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 06](ecom-neon-review.md#L546) |
| 07 | P2 | Hydrogen | Không chuẩn hóa dấu; research data | ba dinh rỗng → khớp Ba Đình |U normalized search; I FE10/11; N1; [bằng chứng N3](ecom-neon-review.md#L547) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 07](ecom-neon-review.md#L547) |
| 08 | P2 | Hydrogen | Nhãn lặp/không giới hạn; research form | Kênh không rõ/giá trị quá mức → label riêng, tổng và max API |I tổng60%, mẫu1000001 bị chặn; N1; [bằng chứng N3](ecom-neon-review.md#L548) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 08](ecom-neon-review.md#L548) |
| 09 | P2 | Hydrogen | Thiếu keyboard/tabpanel; research studio | Mất bản nháp/không chuyển phím → Arrow/Home/End và giữ form |I survey↔MIS; N1 ARIA/keyboard; [bằng chứng N3](ecom-neon-review.md#L549) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 09](ecom-neon-review.md#L549) |
| 10 | P2 | GPT | Nhãn/danh sách chưa locale; breadcrumb/SearchableSelect | EN còn VI/khó đóng → đúng label và focus/Escape/outside |N1 VI/EN keyboard; I select reload; [bằng chứng N3](ecom-neon-review.md#L550) | Đạt | Đạt, Mới N3; [N3 10](ecom-neon-review.md#L550) |
| 11 | P2 | GPT | Skip/ARIA trỏ ID sai; SiteHeader/site-visit loading/chat | Đích không tồn tại → header/loading/workspace dùng #site-visit-main, các quan hệ ARIA có đích |N1 skip Enter/site visit; U public-copy guard; [bằng chứng N3](ecom-neon-review.md#L551) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 11](ecom-neon-review.md#L551) |
| 12 | P2 | Hydrogen | Control sẵn trước restore; RetailScenario | Ngành trở trống → khóa trước hydrate/restore |I hydration VI/EN + preset; N1; [bằng chứng N3](ecom-neon-review.md#L552) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 12](ecom-neon-review.md#L552) |
| 13 | P2 | GPT | Demo bỏ kỳ/chất lượng/tên; local-bundle | Không tìm da nang/lọc sai → lọc thống nhất theo kỳ/quality/numeric |U local-bundle 2024/2025/2099/verified; N1; [bằng chứng N3](ecom-neon-review.md#L553) | Đạt | Đạt, Mới N3; [N3 13](ecom-neon-review.md#L553) |
| 14 | P2 | Hydrogen | Email mẫu hiển thị; privacy page | Link .test → ẩn và báo chưa công bố |U inquiry notice/ecom modules; I FE16; N1; [bằng chứng N3](ecom-neon-review.md#L554) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 14](ecom-neon-review.md#L554) |

## SYNC-01

| Mã | Mức | Người sửa | Nguyên nhân, tệp | Trước → sau | Kiểm thử, bằng chứng | Trạng thái cuối | Neon |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SYNC-01 | Rủi ro audit | Hydrogen | Gộp seed+user, fallback candidates, giới hạn một lô25; research data/studio/repository | Có thể gửi lại/bỏ phần dư → chỉ ID chờ, chống lặp bằng ref, chia lô, xác nhận từng lô, retry phần chưa xong |I SYNC-01 mock 0/1/25/26, double-click, 503 lô2, retry đúng1 ID; U batching và repository; [bằng chứng N3](ecom-neon-review.md#L560) | Đạt | Đạt, N3 mới + N2 được chấp nhận theo hash; [N3 SYNC-01](ecom-neon-review.md#L560) |

Phân biệt gửi lại request với bản ghi trùng server. Test client kiểm tra số request/ID, pending và trạng thái xác nhận. Repository dùng code CR-id để cập nhật khi ID tồn tại. Neon vòng hai đã kiểm mock0/1/25/26, bấm lặp, lỗi lô2 và retry chỉ ID user-sync-26. Chưa chạy live PostgreSQL nên không chứng nhận một server thật không tạo trùng trong mọi tranh chấp đồng thời.

## Phát hiện bổ sung sau review và kiểm tra

Neon vòng một phát hiện FE-07 P1, map chậm/ready trước paint P1, UUID URL P2, Suspense decision P2, pre-hydration research P2, search reset P3 và padding clear P3. Đã sửa trong phạm vi giao. Parent phát hiện thêm Suspense các panel map và checkbox guide trước hydrate, bổ sung local fallback và khóa control cho tới hydrate. Không che lỗi bằng force-click, ẩn overflow toàn trang hoặc tắt test.

Bằng chứng đỏ trước/đạt sau được giữ tại `fix-round3/profile-before.log`, `profile-after.log`, các log cleanup trước/sau và unit URL. Lượt tích hợp cũ và ma trận cũ có lỗi vẫn giữ nguyên. Server Node Next dev được dùng để giảm vấn đề truyền chunk khi Bun dev, build không chạy đồng thời dev.

## Đánh giá đủ 14 dòng tinh gọn

| Dòng audit | Thực hiện trực tiếp | Phần cần quyết định sản phẩm | Bằng chứng/phạm vi |
| --- | --- | --- | --- |
| Bản đồ · Dân số/Kinh tế/TMĐT | Đồng nhất kỳ và nhãn hồi tố FE-02/03 | Bỏ slider, giảm lặp năm là thay cách tương tác, chưa áp dụng | N1 time series; giữ cả slider/nút năm/play |
| Bản đồ · Đầu tư/Lao động | Chỉ một kỳ thì dừng play, ghi kỳ duy nhất, tách số tỉnh có giá trị và coverage hình học | Đưa coverage hoàn toàn vào details | N1 FE-02, M |
| Bản đồ · Địa bàn/nhu cầu/vùng | Ghi phạm vi lọc, copy phân biệt Bản đồ và vùng A/B, legend nhu cầu, giữ xóa có xác nhận | Phân nhóm lại khu vực phân tích/đơn vị hành chính và chuyển mô tả | FE04/05/08/09, N1 |
| Nghiên cứu · Thanh chung | Tách pending user và seed, không cộng nhầm mẫu vào sync, nhãn trạng thái nguồn | Đổi toàn bộ PostGIS thành Làm mới, dời quản lý sang phần khác | SYNC-01, I |
| Nghiên cứu · Tổng quan | Bộ lọc trước KPI, rỗng chỉ một reset, không render AI khi không records | Thiết kế chips điều kiện đang lọc | I cleanup VI/EN, M |
| Nghiên cứu · Nhập khảo sát | Ẩn filter overview/MIS, giữ draft, nhãn tỷ lệ (%) và tổng/validation | Không có thay luồng thêm | I form và N1 08/09 |
| Nghiên cứu · MIS | Wrap mô tả, sticky cột tỉnh, tách khoảng cách/màu danger cho xóa, giữ confirm | Mở rộng chi tiết dài từng dòng | I cleanup scroll ngang nhận đúng tỉnh, dismiss confirm |
| Kịch bản · Ngành/Lọc | Sửa bước bị che, đồng bộ và nêu phạm vi ngành | Dời presenter guide, thu giả định theo ngành, bỏ mã tài liệu | FE01/12, giữ mọi chức năng |
| Kịch bản · So sánh/Bằng chứng | Dịch chart/đơn vị, giữ nguồn và cảnh báo | Gom nguồn theo mã dẫn, gom PDF/CSV/JSON/Markdown | FE13; chưa thay quy tắc bằng chứng |
| Kịch bản · Liên hệ | Giữ ngữ cảnh và xác nhận hiện có | Hợp nhất form theo kịch bản và hỗ trợ chung | Không gửi hỗ trợ thật |
| Khảo sát/logistics | Sửa tên ghim và giữ địa chỉ thật | Thay 0 bằng chưa chọn, đổi thứ tự, thu vùng chưa kết nối/chọn hàng loạt | FE14; không bỏ tính năng |
| Hướng dẫn | Chỉ hiện thời gian còn lại khi có bước hoàn thành, sửa print/progress/track | Đưa chọn dự án lên trước toàn bộ intro | I cleanup, P, FE06/15 |
| Hỗ trợ/trợ lý | Không gọi AI thật, giữ consent và thao tác gửi hiện có | Thu optional fields, gợi ý 2–3 câu theo context | Đây là đề xuất sản phẩm, chưa đổi luồng |
| Tra cứu/quyền riêng tư/nguồn | FE16 đồng nhất contact; giữ hai trường tra cứu, giấy phép và trích dẫn gốc | Tách giải thích VI khỏi trích dẫn kỹ thuật EN sâu hơn | M, N1, I FE16 |

## Bản khóa và kiểm tra cuối trước review vòng hai

HEAD `aab7214f728726745c7550c1ed801bc14ad861d1`, dấu SHA256 tổng `61331a7f984aec7d73cf3e0178413b07aede6c40f841e0306a6e96e588a993d2`. [Danh mục 593 tệp và mã băm](../../output/playwright/ecom-retest/fix-round3/freeze/source.json) bao gồm cả mã/test mới, cùng [status](../../output/playwright/ecom-retest/fix-round3/freeze/status.txt), [diff staged](../../output/playwright/ecom-retest/fix-round3/freeze/staged.patch), [diff chưa stage](../../output/playwright/ecom-retest/fix-round3/freeze/unstaged.patch) và [untracked](../../output/playwright/ecom-retest/fix-round3/freeze/untracked.txt). Audit và 18 ảnh gốc có mã băm khớp bản nhập. Không thay mã sau khi bàn giao.

| Lệnh hoặc phép thử | Đạt | Lỗi | Bỏ qua | Bằng chứng |
| --- | --- | --- | --- | --- |
| `bun run typecheck` | exit 0 | 0 | 0 | [log](../../output/playwright/ecom-retest/fix-round3/checks-typecheck.log) |
| `bun run lint` | 580 tệp, exit 0 | 0, không cảnh báo/thông tin | 0 | [log](../../output/playwright/ecom-retest/fix-round3/checks-lint.log) |
| `bun run format:check` | 579 tệp, exit 0 | 0 | 0 | [log](../../output/playwright/ecom-retest/fix-round3/checks-format-check.log) |
| `bun run i18n:check` | exit 0 | 0 | 0 | [log](../../output/playwright/ecom-retest/fix-round3/checks-i18n-check.log) |
| `bun run test` | 719 | 0 | 50 live-DB | [log](../../output/playwright/ecom-retest/fix-round3/checks-test.log), 769 test/190 tệp |
| `bun run build` | exit 0, 142,17 giây | 0 | 0 | [log](../../output/playwright/ecom-retest/fix-round3/build-build.log), [exit code](../../output/playwright/ecom-retest/fix-round3/build-results.json) |
| `git diff --check` | exit 0 | 0 | 0 | [log](../../output/playwright/ecom-retest/fix-round3/checks---check.log) |
| `bunx playwright test tests/e2e --list` | 138 test/29 tệp được liệt kê | 0 | Không thực thi bằng lệnh này | [danh sách](../../output/playwright/ecom-retest/fix-round3/e2e-list-final.log) |
| 27 ca E2E tích hợp desktop đã chọn | 26 | 1 hit-test copy VI 1920×1080 | 0 | [log giữ nguyên](../../output/playwright/ecom-retest/fix-round3/integrated-frozen.log) |
| Chẩn đoán lại đúng ca hit-test, giữ assertion/timeout | 3 | 0 | 0 | [log](../../output/playwright/ecom-retest/fix-round3/copy-hit-debug.log), trace trong `copy-hit-debug/`; chỉ bổ sung attachment tọa độ/đích nhận click |
| Ma trận mở trang 64 tổ hợp | 61 lượt gốc, 8/8 guide chạy lại | 3 cảnh báo guide lượt gốc | 0 | M ở trên; tổng theo phạm vi sau chạy lại đủ 64/64, không đổi kết quả gốc |
| PDF 4 loại dự án × VI/EN × 3 trạng thái | 24 PDF | 0 | 0 | P ở trên, so đủ giấy tờ, tên và trạng thái in |
| Privacy render component với trống/mẫu/hợp lệ giả lập × VI/EN | 6 | 0 | 0 | [kết quả](../../output/playwright/ecom-retest/fix-round3/privacy-branches.json), [script process cô lập](../../output/playwright/ecom-retest/fix-round3/privacy-branches.tsx); chỉ mock headers và cấu hình, không gửi email |

Khi bàn giao vòng hai, ca hit-test hỏng sau mở nguồn và cuộn tới nút, phép đo tức thời trả `false`. Ba lần chạy lại có trace đều đạt nhưng chưa chứng minh nguyên nhân. Neon vòng hai sau đó xác nhận FE-04 đạt và tìm ra nguyên nhân riêng R2-P2-01 bên dưới. Log lỗi và cả ba lần chạy lại được giữ làm lịch sử điều tra.

Dev server đã được dừng đúng PID của đợt này trước build. Sau build khởi động lại bằng Node trên cổng 3147, [readiness](../../output/playwright/ecom-retest/fix-round3/server-readiness.json) xác nhận `/`, `/api/map/provinces`, `/api/map/layers` đều 200. Parent không mở browser trong thời gian Neon thử để tránh tranh chấp SwiftShader. [Review vòng hai](t3-thread://v2/e80919fe-c761-4b43-b6ed-5a221df5dcb3/thread:delegated-task:command%3Amcp%3A6169003c-ce9d-40fc-a941-7fb9e8b56f71%3Adelegate-task%3Aecom-neon-review-round2-frozen-61331a7f) đã được giao bằng `gemini-4-neon`, `thought_level=high`, cùng checkout. Vòng hai đã hoàn tất, model thực thi được xác nhận là `gemini-4-neon-high`. [Báo cáo độc lập](ecom-neon-review.md) và bằng chứng trong `neon-round2/` ghi đủ kết quả. Vòng hai xác nhận 16/16 FE, 14/14 hồi quy và SYNC-01 đạt nhưng yêu cầu sửa lỗi bổ sung trước demo.

## Sửa phát hiện vòng hai trước review vòng ba

Neon đã tự tái hiện nguyên nhân của ca hit-test cũ. Sau khi chunk RegionPanel mount, rail trải hai hàng làm hàng stage phình ra, tạo khoảng trắng 850–930 px. FE-04 không còn bị phần nguồn đè nút, nhưng bố cục mới này vẫn cản trở trình diễn. Không lấy ba lần chạy lại đạt làm kết luận đã hết lỗi.

| Mã bổ sung | Mức | Người xử lý | Nguyên nhân và thay đổi | Bằng chứng trước/sau | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| R2-P2-01 | P2 | GPT | `src/app/styles/map.css`, hàng controls đổi từ auto sang minmax(auto,1fr); rail cao được hấp thụ ở hàng này, stage vẫn cao theo canvas/nguồn | [Test đỏ trước sửa](../../output/playwright/ecom-retest/fix-round4/grid-before.log) đo gap931,625px, [ca sau sửa đầu tiên](../../output/playwright/ecom-retest/fix-round4/grid-after-first.log) đạt; test mới đo gap0–32px sau đủ hai nguồn và region panel | Đạt — N3 tự kiểm mới, xem R3.2 báo cáo Neon |
| R2-P3-01 | P3 | GPT | `src/features/search/GeoSearch.tsx`, reset đánh dấu query rỗng đã đóng, xóa metadata nhưng giữ bộ lọc; thay điều kiện mới cho chạy lại | Hai ca VI/EN kiểm0 request mới và0 results qua hai chu kỳ debounce250ms, giữ ngưỡng500000 rồi đổi1000000 vẫn tìm được | Đạt — N3 tự kiểm mới, xem R3.2 báo cáo Neon |
| R2-T-01 | Race test | GPT | `ecom-map-retest.spec.ts` đợi đủ hai summary nguồn và RegionPanel đã mount trước khi mở/đo; giữ hit-test/click thường/clipboard thật, thêm đo khoảng trắng | Không hạ assertion hoặc tăng timeout; test gap mới thất bại931,625px trên CSS trước sửa | Đạt — N3 tự kiểm mới, xem R3.2 báo cáo Neon |
| R2-T-02 | Race test | GPT | `ecom-modules.spec.ts` chờ strip nằm đúng vị trí sticky dưới header trước hit-test; giữ cuộn mượt thật, không đổi sản phẩm; mở rộng FE-01 cảVI/EN | Giữ đủ5bước xuôi/ngược chuột/phím, đo header/heading/hit-target ở4desktop | Đạt — N3 tự kiểm mới, xem R3.2 báo cáo Neon |

Bản đối chiếu bốn tệp trước sửa được chuyển ra ngoài repository, vị trí và hash tại [before-backup.json](../../output/playwright/ecom-retest/fix-round4/before-backup.json). Lượt typecheck đầu vòng này quét nhầm các snapshot `.tsx` trong evidence nên báo lỗi đường dẫn. Đã chuyển snapshot ra ngoài repository, không sửa tsconfig hoặc bỏ test để che lỗi; [log gốc](../../output/playwright/ecom-retest/fix-round4/snapshot-scan-checks-typecheck.log) vẫn giữ. Typecheck sau chuyển đạt. Audit, ảnh gốc và báo cáo Neon được bảo toàn.

## Kết quả bản sửa vòng bốn được Neon vòng ba nghiệm thu

[Bản khóa mới](../../output/playwright/ecom-retest/fix-round4/freeze/source.json) có SHA256 `404ba345965b16c35ee9ccf120d3fa4dabd542836610a47ce477c14e6f1eb7b6`, HEAD giữ nguyên, 593 tệp và 19/19 audit/ảnh gốc khớp. [So sánh với bản Neon vòng hai](../../output/playwright/ecom-retest/fix-round4/changes-since-round2.json) xác nhận chỉ đổi đúng bốn tệp `src/app/styles/map.css`, `src/features/search/GeoSearch.tsx`, `ecom-map-retest.spec.ts`, `ecom-modules.spec.ts`, không thêm hoặc mất tệp mã/test. [Hash các runner bằng chứng](../../output/playwright/ecom-retest/fix-round4/freeze/harness.json) được lưu riêng. Bản report và evidence không thuộc mã sản phẩm được khóa.

| Kiểm tra bản mới | Kết quả | Bằng chứng |
| --- | --- | --- |
| typecheck, lint, format:check, i18n:check, git diff --check | Tất cả exit0, không cảnh báo lint | [Kết quả từng lệnh](../../output/playwright/ecom-retest/fix-round4/checks-results.json) |
| `bun run test` khi đã đóng Chromium/dev | 719 đạt, 50 bỏ qua live-DB, 0 lỗi, 20.553 assertions/190 tệp | [Log cuối](../../output/playwright/ecom-retest/fix-round4/checks-test.log) |
| `bun run build` khi dev đã dừng | exit0, 108,84 giây | [Log](../../output/playwright/ecom-retest/fix-round4/build-build.log), [exit code](../../output/playwright/ecom-retest/fix-round4/build-results.json) |
| E2E desktop chọn theo tệp/dòng, workers1 | 30 đạt, 0 lỗi, 0 bỏ qua; gồm FE-01 VI/EN, hai ca reset mới, 8 gap/source/copy, cold profile, hydration và module flows | [Log](../../output/playwright/ecom-retest/fix-round4/integrated.log), [exit code](../../output/playwright/ecom-retest/fix-round4/integrated-result.json) |
| R2-P2-01 khoảng cách stage→controls sau đủ hai nguồn+region | Cả8 tổ hợp16px, trước sửa931,625px | Các `region-layout.json` trong [kết quả E2E](../../output/playwright/ecom-retest/fix-round4/integrated/), [ảnh](../../output/playwright/ecom-retest/fix-round4/sources-contact.png) |
| Danh sách E2E | 141 test/29 tệp, chỉ liệt kê; không chạy mobile/tablet | [Danh sách cuối](../../output/playwright/ecom-retest/fix-round4/e2e-list-final.log) |
| Ma trận 64 tổ hợp trên server khởi động lại | 64/64 theo phạm vi sau chạy lại trang tra cứu; 8/8 map ready+painted+khung/credit trong viewport | [Kết quả hợp theo cell](../../output/playwright/ecom-retest/fix-round4/matrix-merged-results.json), [lượt gốc58/64](../../output/playwright/ecom-retest/fix-round4/matrix/results.json), [tra cứu chạy lại8/8](../../output/playwright/ecom-retest/fix-round4/matrix-status-recheck/results.json) |

Lượt unit chạy cùng Chromium trước đó có 718 đạt/50 bỏ qua/1 lỗi ở `a slow primary leaves time for all three fallbacks`, budget600ms nhưng callback hoàn tất sau857ms. Mã AI/test AI không thay đổi, không tăng timeout hoặc sửa điều kiện. Sau khi đóng browser và dev, toàn bộ unit đạt719/50/0. [Log lượt lỗi](../../output/playwright/ecom-retest/fix-round4/browser-contention-checks-test.log) được giữ, tách khỏi log cuối.

Lượt ma trận gốc có sáu cảnh báo hydration ở input trang tra cứu, diff chỉ có `style={{caret-color:"transparent"}}` do chế độ chụp ẩn caret mặc định của Playwright chèn trước hydrate. Chạy lại riêng cả8 tổ hợp tra cứu với `caret="initial"`, không thay source và không lọc console, đạt8/8. Kết quả hợp gồm56 cell ngoài tra cứu và8 cell tra cứu chạy lại, không sửa hoặc coi lượt gốc58/64 là64/64. [Kiểm hash sau test](../../output/playwright/ecom-retest/fix-round4/post-test-source-check.json) xác nhận không thay bất kỳ tệp nào trong593 tệp khóa.

N3 đã xác nhận 589/593 tệp không đổi từ N2, bao gồm mã guide, research, decision, site-visit, privacy, dữ liệu, dictionary và header. Reviewer chấp nhận tái sử dụng bằng chứng độc lập N2 cho 24 PDF A4, SSR quyền riêng tư 6/6, SYNC-01 và các luồng tương tác của module không đổi, kết hợp ma trận mở trang 64 tổ hợp và unit mới N3. Mọi phần map/search/CSS/FE-01 đã được reviewer tự chạy lại ở N3. Không dùng kết quả tự kiểm của parent thay kết luận độc lập.

## Nghiệm thu độc lập cuối và kết luận demo

[Nhiệm vụ Neon High vòng ba](t3-thread://v2/e80919fe-c761-4b43-b6ed-5a221df5dcb3/thread:delegated-task:command%3Amcp%3A6169003c-ce9d-40fc-a941-7fb9e8b56f71%3Adelegate-task%3Aecom-neon-review-round3-frozen-404ba345) đã hoàn tất. T3 xác nhận model yêu cầu `gemini-4-neon`, tùy chọn `thought_level=high`, model thực thi `gemini-4-neon-high` trên Antigravity. Reviewer không sửa mã sản phẩm, cấu hình hoặc test chấm. [Báo cáo độc lập](ecom-neon-review.md#L450) bảo toàn cả ba vòng.

| Nghiệm thu cuối N3 | Đạt | Lỗi | Bỏ qua | Bằng chứng |
| --- | --- | --- | --- | --- |
| 16 lỗi FE | 16 | 0 | 0 | Bảng R3.4-A trong báo cáo Neon; từng hàng phía trên liên kết đúng mã |
| 14 hồi quy 01–14 | 14 | 0 | 0 | Bảng R3.4-B, kỳ vọng theo dữ liệu mẫu thực thử |
| SYNC-01 | 1 | 0 | 0 | Bảng R3.4-C, xác nhận client/API mock, không khẳng định live PostgreSQL |
| 4 phát hiện R2 | 4 | 0 | 0 | [Kiểm tra sâu](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json), R3.2 |
| E2E phần chịu ảnh hưởng, tự chạy mới bởi N3 | 15 | 0 | 0 | [Log](../../output/playwright/ecom-retest/neon-round3/pw-e2e/run.log), [exit code](../../output/playwright/ecom-retest/neon-round3/pw-e2e/summary.json) |
| Unit mới N3 | 719 | 0 | 50 live-DB | [Log](../../output/playwright/ecom-retest/neon-round3/check-unit.log), 20.553 assertions/190 tệp |
| typecheck, lint, format:check, i18n:check, git diff --check | Tất cả exit0 | 0 | 0 | [Từng lệnh N3](../../output/playwright/ecom-retest/neon-round3/checks-summary.json) |
| Ma trận mở trang N3 | 64 tổ hợp được reviewer chấp nhận theo tiêu chí sản phẩm | 0 lỗi sản phẩm | 0 | [JSON gốc](../../output/playwright/ecom-retest/neon-round3/matrix64/results.json), xem phân loại cảnh báo bên dưới |

Ma trận N3 giữ nguyên số đếm thô **63 đạt / 1 bị đánh dấu lỗi** vì ô WebGL đầu `/ vi 1366×768` có bốn cảnh báo driver SwiftShader `GPU stall due to ReadPixels`. Reviewer đã đọc đủ console, xem ảnh và kiểm dữ liệu cell này: HTTP200, không tràn ngang, ready+painted, attribution trong viewport, không lỗi JavaScript/hydration hoặc request bất ngờ. N3 phân loại đây là cảnh báo driver phần mềm và chấp nhận **64/64 theo tiêu chí sản phẩm**, không sửa JSON hoặc lọc bỏ cảnh báo. Toàn bộ ma trận có0 hydration warning và0 unexpected console error. Probe nền thật OpenFreeMap đạt, `stageBottom=751,39` và `creditBottom=742,39` trong viewport768.

N3 trì hoãn RegionPanel1,5giây, đo độ giật riêng do mount **0px**, nguồn đóng/mở đủ2mục đều gap16px ở8/8tổ hợp, hit đúng nút và clipboard có `province=`. N3 kiểm reset numeric filter cảVI/EN qua650ms không gửi request mới, không mở lại kết quả, xóa metadata nhưng giữ ngưỡng; đổi ngưỡng tìm tiếp bình thường, khoảng sai không gửi request và reset hủy được request chậm đang chạy. Không phát hiện test đạt giả hoặc hồi quy mới.

[Hash trước](../../output/playwright/ecom-retest/neon-round3/freeze-before.json) và [sau review](../../output/playwright/ecom-retest/neon-round3/freeze-after.json) xác nhận593/593tệp khớp SHA256 `404ba345965b16c35ee9ccf120d3fa4dabd542836610a47ce477c14e6f1eb7b6`, không thêm/mất/đổi tệp mã, audit và18ảnh gốc19/19khớp. Parent chỉ cập nhật báo cáo và bằng chứng sau nghiệm thu, không sửa mã hoặc test.

**Có thể demo trên desktop cục bộ** với `ECOM_LOCAL_DEMO_CATALOG=1`, Chromium zoom100%, bốn kích thước vàVI/EN đã nêu. Bản sửa chưa commit, chưa push, chưa mởPR, chưa triển khai lên website thật. Không còn mã audit bị chặn trong phạm vi này. Năm mươi test live-DB bị bỏ qua; gửi email/hỗ trợ/AI thật, PostgreSQL đồng thời, định tuyến thực địa và hạ tầng production không thuộc kết luận đã đạt. Các đề xuất tinh gọn cần quyết định sản phẩm vẫn giữ riêng trong bảng14dòng, không coi là chức năng đã được duyệt để xóa hoặc đổi nghiệp vụ.
