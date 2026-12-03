# HƯỚNG DẪN BẢO VỆ BÀI TẬP LỚN (BTL) — ECOM VIETNAM MARKET ENTRY

> Tài liệu chuẩn hóa kịch bản thuyết trình 5 phút, bảng ánh xạ 1-1 từ tài liệu nghiên cứu sang mã nguồn thực tế, và bộ câu hỏi phản biện thường gặp cho phiên bảo vệ BTL.

---

## 1. Tổng quan & Tách bạch 3 trạng thái nghiệm thu (§8.3)

Hệ thống hỗ trợ quyết định gia nhập thị trường Việt Nam (**ECOM Vietnam Market Entry**) kết hợp dữ liệu địa lý–kinh tế 34 tỉnh/thành (theo đơn vị hành chính Việt Nam 2025), quy trình nghiên cứu nhu cầu khách hàng (Marketing Research), mô hình chấm điểm đa tiêu chí có kiểm soát bằng chứng (`Decision Support`), kho đối thủ/nhà phân phối kiểm chứng 4 mắt, danh mục pháp lý 2025–2026 và 2 luồng AI Copilot chống suy diễn số liệu.

Tuân thủ nguyên tắc §8.3 của tài liệu nghiên cứu, nhóm tách bạch rõ 3 trạng thái khi báo cáo trước Hội đồng:

| Trạng thái (§8.3) | Phạm vi cụ thể |
| --- | --- |
| **Đã thiết kế** | Khung phân tích Market Entry 4 lớp (thứ cấp, needs/wants & phân khúc 4 chiều, đối thủ/POI kiểm chứng, pháp lý–ưu đãi), bộ câu hỏi Phụ lục B.1, ma trận rủi ro R1–R6 và tiêu chuẩn nghiệm thu T01–T06. |
| **Đã xây dựng & kiểm thử phần mềm** | Web app Next.js 15 + PostGIS hoàn chỉnh: bản đồ 34 tỉnh (`/`), so sánh 7 ngành + biểu đồ SVG + Nút Demo 1-click + Hồ sơ Market Entry hợp nhất (`/decision`), quy trình 4 mắt khảo sát (`/internal/surveys`) & `market_actors` (`/internal/reviews`), điều phối yêu cầu & AI Draft Reply (`/internal/inquiries`), AI Chat Copilot đa lượt (`InvestorChatWidget`), tuân thủ PII Luật `91/2025/QH15` và kiểm tra 535 unit/API/smoke tests + 32 DB integration tests. |
| **Giới hạn thực nghiệm (ngoài phạm vi BTL)** | Do quy mô BTL, nhóm **không tự bịa** dữ liệu khảo sát 120 mẫu hay danh sách đối thủ thật: khi chưa có khảo sát thật duyệt 4 mắt (`is_demo = false`), hệ thống chủ động **từ chối chấm điểm chính thức** và gắn nhãn thiếu dữ liệu (M03) thay vì làm giả số liệu. |

### Chỉ số kiểm thử đã xác minh trên mã nguồn hiện tại
- **Unit / API / Smoke tests:** `535 pass`, `0 fail`, `12 skip` (`19,156 expect()` trên `146` tệp; 12 skip gồm 3 test SIGTERM scheduler trên Windows và 9 test cần cờ `RUN_DB_TESTS=1`).
- **PostgreSQL / PostGIS Integration tests (`bun run test:db`):** `32 pass`, `0 fail` (`319 expect()` trên `17` tệp).
- **Typecheck / Format / Lint:** `0` lỗi TypeScript (`tsc --noEmit`), `0` lỗi/cảnh báo Biome (`format:check` & `lint`).
- **Production Build:** `next build` thành công (`12/12` trang tĩnh & toàn bộ API route).
- **Benchmark hiệu năng hành trình (`/api/health` → `/` → `/decision` → export):** `p50 = 1,173 ms`, `p95 = 2,027 ms` (ngân sách mục tiêu `<= 12,000 ms`).

---

## 2. Bảng ánh xạ 1-1: Tài liệu nghiên cứu → Màn hình, API & Mã nguồn

| Mục tài liệu | Yêu cầu cốt lõi | Màn hình / Route | Mã nguồn chính |
| --- | --- | --- | --- |
| **§1.1–§1.3** | Phạm vi "marketplace", tín hiệu kiểm chứng, giới hạn dùng số liệu, không đánh đồng quy mô tỉnh với lợi nhuận dự án | `/`, `/decision` | [src/features/geography/catalog.ts](file:///d:/TMDT/src/features/geography/catalog.ts), [src/features/decision/model.ts](file:///d:/TMDT/src/features/decision/model.ts) |
| **§2.1–§2.3** | Phân biệt người dùng vs. đối tượng nghiên cứu; phân khúc B2C/B2B × 4 chiều (Địa lý, Nhân khẩu/Tổ chức, Hành vi, Needs/Wants) | `/decision`, `/internal/surveys` | [src/features/decision/survey-framework.ts](file:///d:/TMDT/src/features/decision/survey-framework.ts), [src/features/decision/SurveyQualityPanel.tsx](file:///d:/TMDT/src/features/decision/SurveyQualityPanel.tsx) |
| **§2.4** | Kết hợp dữ liệu thứ cấp + sơ cấp, không suy rộng mẫu thí điểm, tổng hợp ẩn danh | `/internal/surveys`, CLI `survey:aggregate` | [src/features/decision/pilot-survey-aggregator.ts](file:///d:/TMDT/src/features/decision/pilot-survey-aggregator.ts) |
| **§2.5** | Đủ 5 mã chỉ tiêu Needs/Wants: `UNMET_NEEDS_RATE`, `PURCHASE_CHANNEL_PREFERENCE`, `WILLINGNESS_TO_PAY_BAND`, `PURCHASE_FREQUENCY`, `B2B_SUPPLIER_CRITERIA` kèm cảnh báo riêng | `/decision`, `/internal/surveys`, `GET /api/decision/evidence` | [src/features/decision/survey-framework.ts](file:///d:/TMDT/src/features/decision/survey-framework.ts), [src/features/decision/SurveyDistributionChart.tsx](file:///d:/TMDT/src/features/decision/SurveyDistributionChart.tsx) |
| **§3.1–§3.4** | Bản đồ + 2 năng lực (Marketing Research + Decision Support), kiến trúc demo nhẹ | `/`, `/decision`, `/site-visit` | [src/app/page.tsx](file:///d:/TMDT/src/app/page.tsx), [src/app/decision/page.tsx](file:///d:/TMDT/src/app/decision/page.tsx), [src/app/site-visit/page.tsx](file:///d:/TMDT/src/app/site-visit/page.tsx) |
| **§4.1** | Khung địa lý Quốc gia – 34 Tỉnh (sau 2025) – Xã/phường, ánh xạ crosswalk 63 → 34 | `/`, CLI `db:import:boundaries` | [src/features/admin/province-crosswalk-2025.ts](file:///d:/TMDT/src/features/admin/province-crosswalk-2025.ts), [src/db/import-boundaries.ts](file:///d:/TMDT/src/db/import-boundaries.ts) |
| **§4.2–§4.4** | Danh mục nguồn, kiểm soát 4 mắt (`steward` tạo nháp ≠ `reviewer` duyệt), `market_actor` đa ngành sạch bản quyền (R4) | `/internal/reviews`, `/internal/surveys`, `GET/POST/PATCH /api/internal/market-actors` | [src/db/schema.ts](file:///d:/TMDT/src/db/schema.ts), [src/features/decision/market-actors.ts](file:///d:/TMDT/src/features/decision/market-actors.ts), [src/features/decision/market-actors-repository.ts](file:///d:/TMDT/src/features/decision/market-actors-repository.ts), [src/features/decision/ReviewWorkflowDashboard.tsx](file:///d:/TMDT/src/features/decision/ReviewWorkflowDashboard.tsx) |
| **§4.5** | Bảo vệ dữ liệu cá nhân & bản quyền bản đồ; phân quyền tối thiểu DB roles | APIs & DB | [database/roles/grants.sql](file:///d:/TMDT/database/roles/grants.sql), [src/features/decision/pilot-survey-aggregator.ts](file:///d:/TMDT/src/features/decision/pilot-survey-aggregator.ts) |
| **§5.1–§5.4** | Mô hình đa tiêu chí B-Lite, phân biệt "quan sát" vs. "kết luận", tách What-if tham khảo, biểu đồ SVG, xuất Hồ sơ 4 lớp | `/decision` | [src/features/decision/RetailScenario.tsx](file:///d:/TMDT/src/features/decision/RetailScenario.tsx), [src/features/decision/ProvinceComparisonCharts.tsx](file:///d:/TMDT/src/features/decision/ProvinceComparisonCharts.tsx), [src/features/decision/market-entry-dossier.ts](file:///d:/TMDT/src/features/decision/market-entry-dossier.ts), [src/features/decision/btl-demo-preset.ts](file:///d:/TMDT/src/features/decision/btl-demo-preset.ts) |
| **§6** | Danh mục pháp lý tham khảo (`91/2025/QH15`, `122/2025/QH15`, `342/2026/NĐ-CP`), **không** cấp nhãn "Đủ điều kiện gia nhập thị trường" | `/decision`, `/internal/reviews`, AI Copilot | [src/features/decision/legal-readiness.ts](file:///d:/TMDT/src/features/decision/legal-readiness.ts), [src/features/decision/LegalReadinessChecklist.tsx](file:///d:/TMDT/src/features/decision/LegalReadinessChecklist.tsx) |
| **§7.1–§7.2** | Hỗ trợ 7 ngành (không chỉ bán lẻ); không đưa giả định giá bán chưa kiểm chứng vào chấm điểm | `/decision` | [src/features/decision/VerticalPackPanel.tsx](file:///d:/TMDT/src/features/decision/VerticalPackPanel.tsx), [src/features/decision/CapexOpexSimulator.tsx](file:///d:/TMDT/src/features/decision/CapexOpexSimulator.tsx) |
| **§8.2 (T01–T06)** | Checklist T01 (Map) → T02 (Search) → T03 (Compare) → T04 (Customer insight) → T05 (Decision score) → T06 (Traceability export) | `/` → `/decision` | Thanh hướng dẫn [BtlDemoPresetBar.tsx](file:///d:/TMDT/src/features/decision/BtlDemoPresetBar.tsx), [market-entry-dossier.ts](file:///d:/TMDT/src/features/decision/market-entry-dossier.ts) |
| **AI Copilot (Mở rộng kiểm soát chặt)** | Trợ lý hỏi đáp đa lượt cho nhà đầu tư & Trợ lý soạn thư + 3–5 câu hỏi làm rõ cho Steward (chống bịa số, ẩn PII) | Widget góc màn hình, `/internal/inquiries` | [src/features/ai/investor-chat.ts](file:///d:/TMDT/src/features/ai/investor-chat.ts), [src/features/ai/inquiry-reply-service.ts](file:///d:/TMDT/src/features/ai/inquiry-reply-service.ts) |

---

## 3. Kịch bản Demo trực tiếp 5 phút (Live Demo Script)

### Chuẩn bị trước khi lên thuyết trình
1. Đảm bảo container PostgreSQL (`vietnam-investor-platform-db`, cổng `55432`) đang chạy.
2. Chạy `bun run start` (hoặc `bun run dev`), mở sẵn trình duyệt tại `http://localhost:3000`.
3. Mở sẵn 2 tab: Tab 1 tại `/`, Tab 2 tại `/decision`.

### Lộ trình trình diễn từng phút (`0:00 → 5:00`)

| Thời gian | Bước kiểm thử | Thao tác trực tiếp trên màn hình | Thông điệp cần nhấn mạnh với Hội đồng |
| --- | --- | --- | --- |
| **0:00 – 0:45** | **T01 (Map Layer)** | Trên `/`, phóng to/chọn 1 tỉnh (Hà Nội hoặc TP.HCM), bật lớp KCN/cảng/sân bay, chỉ vào phần ghi nguồn bản đồ. | Hệ thống dùng PostGIS quản lý 34 đơn vị cấp tỉnh (2025), công khai nguồn và giấy phép từng lớp dữ liệu. |
| **0:45 – 1:45** | **T02–T03 + Biểu đồ SVG** | Chuyển sang `/decision`, bấm 1 lần nút **`Tải kịch bản Demo BTL 1-click`**. Lướt xuống Bảng so sánh Hà Nội – TP.HCM – Đà Nẵng và chuyển đổi giữa **Cột nhóm theo tiêu chí** ↔ **Định vị 2 trục** (hoặc đổi thử sang ngành *Sản xuất* để mở **Biểu đồ Radar đa tiêu chí**). | Chỉ tiêu có đơn vị, kỳ, phiên bản dữ liệu và chênh lệch % rõ ràng; ô nào thiếu dữ liệu giữ nguyên `N/A`, không điền 0 giả. |
| **1:45 – 2:45** | **T04–T05 + What-if + `market_actors`** | Trên thanh lộ trình Demo, bấm **`Thử Chấm điểm T04/T05`** → chỉ vào thông báo **từ chối chấm điểm chính thức** → bấm **`Xem Xếp hạng What-if`** → cuộn qua phần Khảo sát Needs/Wants (§2.5), Môi trường cạnh tranh `market_actors` (M03/R4) và Danh mục Pháp lý (`342/2026/NĐ-CP`, `122/2025/QH15`). | Đây là điểm khác biệt cốt lõi so với web thông thường: thiếu khảo sát thật thì từ chối cho điểm chính thức; What-if chỉ mang tính tham khảo; pháp lý chỉ ghi nhận nguồn tham chiếu, không tự phong "đủ điều kiện". |
| **2:45 – 3:45** | **AI Copilot đa lượt** | Bấm **`Mở Trợ lý AI Copilot`** (tự bật widget kèm câu hỏi mẫu Hà Nội – TP.HCM – Đà Nẵng & NĐ `342/2026/NĐ-CP`) → bấm **Gửi**. (Có thể gõ thêm SĐT/email giả định để cho thấy AI tự che thành `[REDACTED]`). | AI chỉ trả lời trên dữ liệu thật lấy từ PostgreSQL (`verifyChatReply` hậu kiểm toàn bộ con số), tự động ẩn PII theo Luật `91/2025/QH15` và nêu rõ khoảng trống dữ liệu. |
| **3:45 – 4:30** | **T06 + Quản trị 4 mắt** | Bấm **`Xuất Hồ sơ Market Entry (.md)`** (hoặc `.json`), mở nhanh file vừa tải chỉ rõ 4 lớp dữ liệu + mục `remainingDataGaps`. Nếu còn thời gian, mở nhanh `/internal/reviews` hoặc `/internal/inquiries` giới thiệu quy trình duyệt 4 mắt & AI soạn nháp cho Steward. | Một cú click xuất trọn bộ Hồ sơ 4 lớp có khả năng truy xuất nguồn gốc, đồng thời chỉ rõ những gì còn phải khảo sát tiếp. |
| **4:30 – 5:00** | **Kết luận (§8.3)** | Tóm lại 3 trạng thái: Đã thiết kế – Đã xây phần mềm & kiểm thử tự động – Giới hạn thực địa ngoài phạm vi BTL. | Khẳng định tính trung thực khoa học: phần mềm là khung công cụ chuẩn hóa, không tự tạo ra dữ liệu thị trường thay cho nghiên cứu thực địa. |

---

## 4. Bộ 10 câu hỏi phản biện thường gặp & Cách trả lời ngắn gọn

### Q1. Tại sao hệ thống lại từ chối chấm điểm chính thức (T04/T05) thay vì tự tính điểm từ dân số hay doanh thu bán lẻ?
- **Trả lời:** Theo §2.4 và quy tắc M03 trong tài liệu thiết kế, **quy mô thị trường vĩ mô (dân số, tổng mức bán lẻ) không đồng nghĩa với nhu cầu chưa được đáp ứng của phân khúc mục tiêu**. Nếu hệ thống vẫn xuất "Điểm chính thức" khi chưa có khảo sát khách hàng thật (`is_demo = false`, đã duyệt 4 mắt), nhà đầu tư sẽ hiểu nhầm dữ liệu thứ cấp là bằng chứng nhu cầu. Vì vậy hệ thống bắt buộc từ chối chấm điểm chính thức và chỉ cho phép xem bảng **What-if tham khảo** có gắn cảnh báo.

### Q2. Làm thế nào để đảm bảo AI Copilot không "bịa số liệu" (hallucination) khi trả lời nhà đầu tư?
- **Trả lời:** Nhóm áp dụng kiến trúc **RAG có hậu kiểm số học 2 lớp** trong [investor-chat.ts](file:///d:/TMDT/src/features/ai/investor-chat.ts) và [investor-chat-intent.ts](file:///d:/TMDT/src/features/ai/investor-chat-intent.ts):
  1. AI không trả lời tự do mà nhận gói `ChatEvidenceBundle` trích xuất trực tiếp từ PostgreSQL cho đúng tỉnh/ngành đang hỏi.
  2. Hàm `verifyChatReply()` tách mọi con số trong câu trả lời của LLM và đối chiếu với tập số hợp lệ (`buildAllowedEvidenceNumbers`). Nếu phát hiện bất kỳ con số lạ nào không có trong DB, hệ thống tự động hủy câu trả lời LLM và rơi về `composeDeterministicReply()` (sinh câu trả lời 100% từ dữ liệu gốc DB).

### Q3. Nếu máy chấm không có `ANTHROPIC_API_KEY` hoặc hết hạn mức Claude API, chức năng AI có lỗi không?
- **Trả lời:** Không lỗi. Khi `aiConfigured()` là `false` hoặc gọi API thất bại, cả 2 luồng AI đều chuyển mượt sang bộ tổng hợp quy tắc chuẩn xác từ PostgreSQL (`model: "grounded-rules"`), vẫn trả về đầy đủ số liệu tỉnh, lô KCN, văn bản pháp lý, trích dẫn và cảnh báo thiếu dữ liệu.

### Q4. Hệ thống tuân thủ Luật Bảo vệ dữ liệu cá nhân `91/2025/QH15` (hiệu lực 01/01/2026) như thế nào?
- **Trả lời:** Thể hiện ở 3 tầng thực tế trong code:
  1. **Nhập liệu khảo sát (`pilot-survey-aggregator.ts`):** Chặn nhập các cột chứa PII thô (email, SĐT, CCCD, họ tên) và chỉ lưu **số liệu tổng hợp theo tỉnh/phân khúc**, không lưu danh tính cá nhân người trả lời.
  2. **AI Copilot & AI Draft Reply:** Hàm `redactPii()` tự động phát hiện và che email, số điện thoại, số CCCD trước khi gửi văn bản cho AI; Luồng 2 còn không đọc `email`/`name`/`organization` của người hỏi vào ngữ cảnh AI và chặn soạn nháp đối với yêu cầu đã ẩn danh (`anonymized_at !== null`).
  3. **Quản trị lưu trữ & truy vấn (`grants.sql`):** Tách riêng role `ecom_runtime` và `ecom_retention`, hỗ trợ ẩn danh theo hạn lưu trữ và ẩn bộ lọc nhạy cảm bằng HMAC.

### Q5. Luật Thương mại điện tử `122/2025/QH15` và Nghị định `342/2026/NĐ-CP` được tích hợp ở đâu? Tại sao hệ thống không kết luận dự án "Đủ điều kiện đầu tư"?
- **Trả lời:** Được tích hợp trực tiếp trong [legal-readiness.ts](file:///d:/TMDT/src/features/decision/legal-readiness.ts), đồng bộ vào PostgreSQL, bộ lọc ngành Bán lẻ / Doanh nghiệp trên `/decision`, AI Copilot và Hồ sơ Market Entry hợp nhất. Theo §6 của tài liệu, hệ thống chỉ cung cấp checklist rà soát văn bản pháp quy (`"Nguồn pháp lý đã ghi nhận — Cần kiểm tra theo ngành/địa điểm"`), tuyệt đối không dùng nhãn `"Đủ điều kiện gia nhập thị trường"` vì điều kiện thực tế phụ thuộc vào mã ngành CPC/VSIC, quy mô vốn và thẩm quyền phê duyệt địa phương do luật sư thẩm định.

### Q6. Tại sao bảng `market_actors` (đối thủ, nhà phân phối, nhà cung cấp) không cào sẵn từ Google Maps cho phong phú?
- **Trả lời:** Tuân thủ quy tắc rủi ro **R4** trong tài liệu: dữ liệu tự cào (scraping) vi phạm bản quyền nguồn/bản đồ và dễ sai lệch thực tế. Bảng `market_entry.market_actors` khóa chặt bằng CHECK constraint ở tầng PostgreSQL (`source_url ~ '^https://'`, `license_verified = true`, `is_demo = false`, `verified_by <> created_by`), buộc mọi bản ghi công khai phải đi qua quy trình 2 người (Steward nhập nguồn hợp pháp → Reviewer độc lập xác nhận).

### Q7. Tại sao 5 chỉ tiêu Needs/Wants (§2.5) không cộng chung thành 1 điểm số?
- **Trả lời:** Mỗi chỉ tiêu có bản chất đo lường khác nhau: chỉ `UNMET_NEEDS_RATE` (%) được phép chuẩn hóa đưa vào chấm điểm nhu cầu có điều kiện; còn `PURCHASE_CHANNEL_PREFERENCE` là câu hỏi đa lựa chọn (tổng > 100%), `WILLINGNESS_TO_PAY_BAND` là khoảng giá tự khai (không phải giá bán thực), `PURCHASE_FREQUENCY` phụ thuộc khoảng hồi tưởng (`recallPeriod`) và `B2B_SUPPLIER_CRITERIA` chỉ áp dụng cho phân khúc B2B gắn vai trò người mua (`buyerRole`). Hệ thống hiển thị kèm cảnh báo ngữ cảnh riêng cho từng mã.

### Q8. Hệ thống xử lý việc sáp nhập/thay đổi đơn vị hành chính Việt Nam 2025 (từ 63 xuống 34 tỉnh/thành) như thế nào?
- **Trả lời:** Khung địa lý sử dụng phiên bản **34 tỉnh/thành sau sáp nhập 2025** làm trục chính trong `geo_units`, đồng thời duy trì bảng ánh xạ [province-crosswalk-2025.ts](file:///d:/TMDT/src/features/admin/province-crosswalk-2025.ts) giúp cả bộ tìm kiếm, URL kịch bản và AI Copilot hiểu được tên tỉnh cũ (ví dụ *Bình Dương*, *Bà Rịa – Vũng Tàu*, *Quảng Nam*) và ánh xạ chính xác về đơn vị hiện hành kèm thông báo minh bạch.

### Q9. Điểm số "What-if tham khảo" khác gì với "Điểm chính thức"?
- **Trả lời:** **Điểm chính thức** yêu cầu đủ cả dữ liệu thứ cấp hợp lệ cùng kỳ lẫn bằng chứng khảo sát nhu cầu thật (`is_demo = false`) khớp đúng bộ tỉnh đã chọn. Khi thiếu điều kiện đó, **What-if tham khảo** chỉ xếp hạng tương đối dựa trên trọng số người dùng tự chọn đối với các chỉ tiêu kinh tế–xã hội đã công bố và luôn hiển thị cảnh báo *"Exploratory What-if rankings are non-official contextual comparisons only"*.

### Q10. Với quy mô BTL chưa đi khảo sát thực tế 120 mẫu hay thuê đơn vị pháp lý ký biên bản, giá trị thực chất của sản phẩm nằm ở đâu?
- **Trả lời:** Sản phẩm giải quyết trọn vẹn bài toán **kỹ thuật và quản trị dữ liệu Market Entry**: biến một khung lý thuyết nghiên cứu thị trường phức tạp (6 nhóm yếu tố, 4 chiều phân khúc, 5 chỉ tiêu §2.5, kiểm soát 4 mắt, tuân thủ 3 luật/nghị định 2025–2026 và xuất hồ sơ truy xuất nguồn gốc) thành một hệ thống phần mềm chạy thật trên PostGIS, có hàng rào tự kiểm soát chống bịa số liệu (từ cả mô hình toán lẫn AI) và sẵn sàng nạp dữ liệu thật ngay khi triển khai thực nghiệm.
