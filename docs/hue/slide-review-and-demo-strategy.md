# Đánh giá chi tiết bộ slide `mrmx3jp_hue_v3.pptx` & Chiến thuật thuyết trình tập trung Demo + Market Research

- **Tệp slide đánh giá:** `mrmx3jp_hue_v3.pptx` (27 slide: 25 slide chính + 2 slide Phụ lục, 0 ghi chú diễn giả).
- **Mốc hệ thống đối chiếu:** Repo `D:\ECOM-main`, nhánh `main`, commit **`b2526af`** (`27/12/2026` — đã hoàn tất Đợt 1–3 F01–F10, 20 kịch bản JSON + 1 Master Case 5 trang, Bản sắc Huế 3D Vệ tinh + Quốc Học Huế, và **mặc định WeMap SDK trên toàn bộ 6/6 bản đồ**).
- **Học phần & Nhóm:** `INT3506E - Thương mại điện tử` · GV: `Bùi Quang Hưng` · `Nhóm 5`.

---

## 1. Đánh giá tổng quan & Chấm điểm bộ slide hiện tại

### 1.1 Điểm mạnh đáng giữ của bộ slide
1. **Tư duy khoa học & trung thực dữ liệu rất tốt:** Bộ slide phân biệt nhất quán giữa *điểm sàng lọc GIS* và *dự báo doanh thu/lãi*, không bịa phiếu khảo sát, giải thích rõ hai con số dân số (`1.432.986` vs `1.190.336`) và trình bày chặt chẽ quy trình làm sạch công ty (`951 → 772 + 179`, `38` xác minh MST).
2. **Mạch câu hỏi nghiên cứu rõ ràng:** Có hệ thống `RQ1–RQ4` ở đầu (Slide 04) và bảng trả lời tương ứng ở cuối (Slide 24).
3. **Ba slide phân tích nòng cốt rất có trọng lượng:** Slide 08 (làm sạch dữ liệu công ty), Slide 09–10 (công thức `40/35/25` và phép tính minh bạch cho điểm `C`), và Slide 20 (đảo hạng khi đổi bán kính `250 m → 1 km`).
4. **Hệ thống thị giác nhất quán:** Bảng màu xanh–trắng sạch, dễ đọc trên máy chiếu, không lạm dụng hiệu ứng.

### 1.2 Chấm điểm bộ slide hiện tại (so với năng lực thực tế của hệ thống `b2526af`)

| Trục đánh giá | Điểm hiện tại | Tiềm năng của hệ thống | Nhận xét cốt lõi |
|---|---:|---:|---|
| **1. Đáp ứng yêu cầu đề bài (6 lớp + WeMap SDK)** | **6,5 / 10** | **9,5 / 10** | Đủ 6 lớp, nhưng **tự trừ điểm nặng** vì slide chụp ảnh nền MapLibre cũ và tự ghi *"chưa kiểm thử WeMap bằng token thật"* (Slide 17, 19, 22) dù hệ thống thật đã chạy WeMap mặc định trên 6/6 bản đồ. |
| **2. Chiều sâu Market Research** | **7,0 / 10** | **9,5 / 10** | Mới dừng ở mức mô tả GIS + bảng đếm cơ bản. Bỏ sót hàng loạt kết quả Market Research đã có trong repo: kiểm chứng 15 đối thủ & 6 mặt bằng thực tế, khoá `28/40` đơn vị mẫu mỏng (F06), top 5 đối thủ gần nhất (F08), vùng đi bộ `5/10/15` phút Bờ Nam vs Bờ Bắc (F05), và sửa lỗi "vách đá cạnh tranh `0→1`" (`v3-smoothed`). |
| **3. Gắn kết Thương mại điện tử (`INT3506E`)** | **5,0 / 10** | **9,2 / 10** | **Điểm yếu lớn nhất.** Slide 12 dùng ví dụ hòa vốn giả định sách giáo khoa (`45 tr / 27k = 56 ly`), hoàn toàn không khai thác mô hình **đa kênh O2O (`0% → 30%` đơn qua sàn giao đồ ăn chịu phí 25% + đóng gói 3k)** và **đứt gãy mùa mưa lũ Huế (`30 → 23` ngày)** đã cài sẵn trong app (F03, F04, F07, F09). |
| **4. Mức độ sẵn sàng cho Live Demo** | **5,5 / 10** | **9,8 / 10** | 25 slide chính quá dài (dễ lố giờ, bóp nghẹt phần demo). Slide 23 chép nguyên bảng kịch bản cũ (`demo-script-5min.md`) phải nhảy vào `/hue/compare` tới **4 lần**, bỏ quên vũ khí **nút `Kịch bản` 1-click (Master Case đồng bộ 5 tab)**. |
| **5. Độ khớp với mã nguồn & Hình thức PPTX** | **6,0 / 10** | **9,5 / 10** | Lạc hậu ở commit `972485f` (`26/12/2026`); nhiều lỗi layout (pill góc phải bị cắt chữ ở 22 slide, chồng chữ ở Slide 13, vỡ số bảng ở Slide 18); `0` speaker notes. |
| **Tổng điểm bộ slide hiện tại** | **6,0 / 10** | **9,5 / 10** | **Hệ thống đang mạnh hơn bộ slide rất nhiều.** Nếu giữ nguyên bộ slide này để bảo vệ, nhóm sẽ tự làm giảm ít nhất **2–3 điểm** so với những gì đã làm được. |

---

## 2. Các lỗi nghiêm trọng PHẢI SỬA NGAY trước khi bảo vệ

### Nhóm A — Lỗi nội dung lạc hậu & "tự trừ điểm" so với hệ thống thật (`b2526af`)

1. **Slide 22 (Hạn chế, dòng 5) — Lỗi tự sát về WeMap SDK:**
   - Hiện ghi: *"Chưa kiểm thử nền WeMap bằng token thật → Cấu hình token và kiểm tra lại toàn bộ bản đồ"*.
   - Thực tế tại `b2526af`: Đã cấu hình token WeMap thật qua proxy máy chủ (`/api/site-visit/wemap/[...asset]`) và **đặt WeMap làm nền mặc định trên toàn bộ 6/6 trang bản đồ** (`/hue`, `/hue/atlas`, `/hue/customers`, `/hue/compare`, `/hue/fieldwork`, `/hue/heritage`).
   - **Bắt buộc:** Xóa ngay dòng hạn chế sai sự thật này; thay bằng hạn chế thực tế hơn (ví dụ: *phụ thuộc nguồn dữ liệu mở OSM/Overture và chưa có khảo sát khách hàng sơ cấp ngoài hiện trường*).
2. **Slide 17 & Slide 19 — Ảnh chụp màn hình cũ & chú thích phủ nhận WeMap:**
   - Slide 17 ghi: *"Ảnh chụp ứng dụng ngày 26/12/2026, dùng nền nội bộ MapLibre vì máy chụp chưa có token WeMap"*. Ảnh còn dính lỗi cũ: hiển thị `"Nền nội bộ"`, nhãn cũ `"chưa xác minh"`, và thẻ hover `Phường Thuận Hóa` bị nút `Lớp 5/6` đè lên (đã sửa hoàn toàn ở commit `842b17b`).
   - Slide 19 ghi: *"nền MapLibre. Ảnh chụp ngày 26/12/2026"*.
   - Slide 03 cũng dùng ảnh cũ `"Nền nội bộ"`, chưa có nút `Kịch bản` và bảng `Lớp (6/6)` mới.
   - **Bắt buộc:** Chụp lại ảnh mới trên `http://localhost:3000` ở commit `b2526af` có chấm xanh **`● WeMap`**, bảng `Lớp (6/6)` rõ ràng và không bị đè thẻ hover.
3. **Slide 06 & Slide 15 — Thông tin WeMap & mốc dữ liệu 2025 cũ:**
   - Slide 06 kết luận *"Điểm cần nói rõ là độ phủ dữ liệu và token WeMap"* (tạo cảm giác phòng thủ không cần thiết) và ghi `"hồ sơ 2025"` trong bảng (dễ bị giảng viên hỏi ngay sao cuối 2026 vẫn dùng số 2025 nếu chưa giải thích ngắn gọn rằng đây là hồ sơ sắp xếp 40 ĐVHC mới vận hành từ 01/07/2025).
   - Slide 15 ghi *"Không có token: Trang /hue chuyển sang MapLibre"* — đúng về cơ chế fallback, nhưng nên đổi trọng tâm thành: **Cả 6 trang bản đồ đều chạy mặc định trên WeMap SDK qua proxy bảo mật (không lộ token ra trình duyệt), chỉ hạ cấp MapLibre khi máy chủ thiếu token hoặc sự cố mạng**.
4. **Slide 21 & Slide 27 — Lỗi commit & số liệu kiểm thử cũ:**
   - Đang ghi `commit 972485f (26/12/2026)` và số liệu cũ. Hiện `main` ở **`b2526af` (`27/12/2026`)**, đã bổ sung toàn bộ kiểm thử cho F01–F10, WeMap default 6/6 bản đồ (`71/71` test chính sách WeMap), và 6 bộ kiểm thử kịch bản JSON (`178` tệp test trong `tests/features`, `22` kịch bản E2E Huế).
5. **Slide 23 — Bám kịch bản cũ `docs/hue/demo-script-5min.md` đã lỗi thời:**
   - `demo-script-5min.md` được viết từ giai đoạn đầu (`968` cơ sở mẫu, mốc A = `Cà phê Chân Cầu` & B = `Mọt`), bắt người demo nhảy qua nhảy lại `/hue/compare` tới 4 lần và gõ tay thử `SAM > TAM`.
   - Trong khi thực tế hiện tại nhóm đã có **`docs/demo-cases/master-hue-cafe-market-research.json`** (nút **`Kịch bản`** 1-click) đồng bộ trọn bộ 3 điểm Case Study **A (`Mọt`) – B (`Highlands 38 Lê Lợi`) – C (`Lam Cafè 100 Nguyễn Huệ`)** xuyên suốt cả 5 tab!

### Nhóm B — Lỗi giao diện & trình bày trong file PPTX

| Slide | Lỗi hiển thị phát hiện | Cách sửa |
|---|---|---|
| **Slide 03 → 24** *(22 slide)* | Nhãn mục màu xanh góc trên bên phải (`1 · GIỚI THIỆU`, `2 · DỮ LIỆU & PHƯƠNG PHÁP`, `3 · HỆ THỐNG`, `4 · KẾT QUẢ TẠI HUẾ`, `5 · ĐÁNH GIÁ & KẾT LUẬN`) bị **ngắt 2 dòng và tràn ra ngoài khung pill** (cắt viền trên/dưới). | Nới rộng chiều ngang khung pill (tăng `width` thêm 30–40%) hoặc giảm cỡ chữ từ ~11pt xuống 9–9.5pt, tắt `wrap text` trong Master Slide. |
| **Slide 13** | Tiêu đề **`PostgreSQL + PostGIS`** chồng đè lên dòng mô tả **`Dữ liệu nghiệp vụ của ứng dụng`**. | Tăng chiều cao box hoặc tách 2 dòng `line-spacing` rõ ràng (hoặc đẩy cả slide sang Phụ lục sau khi sửa). |
| **Slide 18** | Dòng tổng **`Toàn thành phố`** trong bảng bị ngắt chữ số sang 2 dòng: `1.432.98` / `6` và `2.93` / `5`. | Nới rộng cột `Dân số` & `PoI`, giảm nhẹ cỡ chữ bảng 1pt hoặc rút ngắn tiêu đề cột (`PoI / 10k dân`, `Cơ sở mẫu`). |
| **Slide 23** | Đưa nguyên bảng nhắc bài nội bộ có cột **`Ý cần nói`** lên slide chiếu cho hội đồng đọc. | Không chiếu bảng nhắc bài; thay bằng 1 slide chuyển cảnh **"Luồng Demo trực tiếp 5 bước"** (dạng sơ đồ mũi tên ngang gọn sạch) và chuyển chi tiết thao tác sang **Speaker Notes**. |
| **Toàn bộ 27 slide** | **`TOTAL_NOTES: 0`** — không có ghi chú diễn giả. | Bổ sung Speaker Notes ngắn cho từng slide (thời lượng mục tiêu + 2 ý chốt phải nói + chuyển nhịp sang người kế tiếp). |

### Nhóm C — Chi tiết đối chiếu số liệu nhỏ cần thống nhất để tránh bị "bắt bẻ" khi demo

1. **Làm tròn điểm số GIS (Slide 10 & 20 vs UI):** Slide ghi `59,9 / 53,3 / 61,8` (1 chữ số thập phân), trong khi UI `/hue/compare` và tài liệu Case Study hiển thị **`59,87 / 53,29 / 61,84`** (và ở `1 km`: **`63,16 / 62,70 / 62,50`**). Nên hiển thị khớp 2 chữ số thập phân như UI (nhất là ở `1 km` để thấy biên cách nhau chỉ `0,66` điểm `< 1` điểm).
2. **Trạng thái quán `Mọt` (Điểm A):** Slide 10, 20, 27 và `docs/research/hue-data-reality-audit.md` (cập nhật `25/12/2026`) ghi chính xác: *"Quán Mọt đã đóng cửa theo thông báo 06/07/2026 (quán Cheo thay thế), chỉ giữ làm mốc đối chiếu OSM 03/12/2026"*. **Lưu ý cho nhóm:** bảng ở `docs/research/hue-cafe-case-study.md` (mốc `24/12/2026`) vẫn ghi Mọt đang mở — khi trả lời hội đồng phải thống nhất dùng thông tin mới nhất (`25/12/2026`: đã đóng cửa, chính đây là **bằng chứng sống** chứng minh vì sao dữ liệu bản đồ OSM không thể thay thế kiểm chứng thực địa!).
3. **Nhãn dữ liệu 2025 vs 2026:** UI đã sạch nhãn `2025` thừa và có bối cảnh vĩ mô 2026 TP. Huế (`GRDP +10,02%`, `101.052` tỷ, `7,66` triệu lượt khách, `53.745` sinh viên). Trên slide chỉ giữ mốc `2025` ở đúng 1 chỗ cần trung thực học thuật: *Hồ sơ sắp xếp 40 ĐVHC mới có hiệu lực từ 01/07/2025 (chưa có Niên giám cấp xã/phường mới 2026)*.

---

## 3. Rà soát chi tiết từng slide (Slide 01 → Slide 27)

| # | Tiêu đề hiện tại | Quyết định | Lý do & Hành động chỉnh sửa cụ thể |
|---|---|---|---|
| **01** | Bìa (`ECOM HUẾ · MARKET RESEARCH`) | **Giữ nguyên** | Đẹp, rõ môn học, GV, Nhóm 5. Có thể thêm phụ đề nhỏ: *Hệ thống Nghiên cứu Thị trường & Chọn mặt bằng Đa kênh trên WeMap SDK*. |
| **02** | Mục lục | **Rút gọn** | Đổi lại thành 4 phần gọn thay vì 5 phần dàn trải: *(1) Bài toán & 6 lớp dữ liệu → (2) Phương pháp GIS + Tài chính O2O → (3) Kết quả Case Study Huế → (4) Live Demo & Kết luận*. |
| **03** | Bối cảnh bài toán | **Gộp + Thay ảnh** | Gộp ý cốt lõi với Slide 05 (Đầu vào/Đầu ra). **Thay ảnh chụp mới** có nền `● WeMap`, nút `Kịch bản`, sửa pill góc phải. |
| **04** | Thực trạng và câu hỏi nghiên cứu | **Nâng cấp** | Giữ RQ1–RQ4, nhưng **nâng cấp RQ3/RQ4 hoặc thêm RQ5** gắn với Thương mại điện tử: *Khi mở quán cà phê đa kênh (30% đơn qua sàn giao đồ ăn) và gặp mùa mưa lũ Huế, mặt bằng dẫn đầu GIS có còn giữ được biên lợi nhuận?* |
| **05** | Phát biểu bài toán | **Cắt / Gộp vào S03** | Nội dung trùng lặp với Slide 03 và Slide 06; cắt để tiết kiệm 1 phút cho phần Live Demo. |
| **06** | Đối chiếu với đề bài | **Giữ & Cập nhật** | Slide "ăn điểm chấm rubric" rất quan trọng. Sửa dòng WeMap thành **"Đã tích hợp `wemap-gl-js` và đặt mặc định trên cả 6 bản đồ (qua proxy bảo mật)"**; bỏ câu kết phòng thủ về token; ghi chú gọn mốc dữ liệu 2026 & hồ sơ 40 ĐVHC mới. |
| **07** | Nguồn của sáu lớp dữ liệu | **Đẩy sang Phụ lục** *(hoặc gộp 1 cột vào S06)* | Bảng quá dài để đọc trên sân khấu, trùng thông tin với S06. Gộp tên nguồn gọn vào 1 cột nhỏ của S06, giữ bản đầy đủ ở Phụ lục để phòng thủ khi GV hỏi nguồn. |
| **08** | Làm sạch dữ liệu công ty | **Giữ nguyên (rất mạnh)** | Đây là một trong những slide hay nhất bộ: pipeline 5 bước, `951 → 772 (38 MST) + 179 cần duyệt`. Chỉ sửa lỗi pill góc phải. |
| **09** | Cách chấm điểm một vị trí | **Giữ & Bổ sung 1 dòng** | Giữ công thức `40/35/25`. Bổ sung 1 dòng chốt về nâng cấp thuật toán **`v3-smoothed`**: *làm trơn vùng `0` đối thủ (prior ≤ 20%), tách riêng `lowEvidenceSites` để không đẩy chùa/trường học vùng ven lên Top 5*. |
| **10** | Ví dụ tính điểm ở 500 m | **Giữ & Chuẩn hóa số** | Đổi số sang 2 chữ số thập phân khớp UI (`59,87 / 53,29 / 61,84`). Nhấn mạnh việc **Mọt đã đóng cửa 07/2026** như minh chứng sống vì sao cần bước đối chiếu thực địa. |
| **11** | Khảo sát thực địa: phần bản đồ không biết | **Nâng cấp (thêm F05)** | Giữ bảng 3 phiếu & `60` phiếu mục tiêu, nhưng bổ sung thêm nửa phải nói về **công cụ thực địa đã làm**: *Vùng đi bộ `5/10/15` phút theo mạng đường (F05), quét hành lang đầu cầu `250 m`, tọa độ UTM 48N & xuất CSV/GeoJSON*. |
| **12** | Quy mô thị trường và điểm hòa vốn | **THAY THẾ HOÀN TOÀN** | **Bỏ ví dụ giả định sách giáo khoa (`700 tr / 56 ly`)**. Thay bằng kết quả thật chạy từ chính app trên **Case Study C (`Lam Cafè`, thuê 18 tr, 100 ly/ngày)**: so sánh 3 kịch bản **Tại chỗ (`+21,0 tr/tháng`, BE 70 ly) → 30% Online phí sàn 25% + 3k đóng gói (`+10,43 tr/tháng`, BE 83 ly) → +7 ngày ngập lụt Huế (`−3,21 tr/tháng`, BE 108 ly)**. Đây là slide ghi điểm đậm nhất cho môn Thương mại điện tử! |
| **13** | Kiến trúc tổng thể | **Đẩy sang Phụ lục** | Quá nặng về kỹ thuật phần mềm (Next.js/PostgreSQL/PostGIS), làm loãng mạch Market Research. Sửa lỗi đè chữ `PostgreSQL + PostGIS` rồi để ở Phụ lục phòng thủ khi GV hỏi kiến trúc. |
| **14** | Sáu trang, sáu câu hỏi | **Giữ & Nâng cấp làm cầu nối Demo** | Slide bản đồ hành trình tuyệt vời. Cập nhật mô tả ngắn gắn với tính năng mới (F01 6 lớp, F06/F08 khách hàng & khoảng trống, F02–F10 so sánh + đa kênh + PDF A4, F05 đi bộ 5/10/15m, Vệ tinh 3D Bản sắc + Quốc Học Huế). |
| **15** | Tích hợp WeMap SDK | **Rút gọn hoặc Đẩy sang Phụ lục** | Không nên mất 1 phút thuyết trình đọc `addSource/addLayer` trên slide; chỉ cần 1 dòng khẳng định ở Slide 06 và **chứng minh trực tiếp bằng mắt trên Live Demo**. Đẩy chi tiết kỹ thuật (đã cập nhật 6/6 map mặc định WeMap) sang Phụ lục. |
| **16** | Trợ lý AI có căn cứ | **Đẩy sang Phụ lục** | Tính năng bổ trợ, không phải trọng tâm rubric Market Research. Đưa vào slide chính dễ bị GV hỏi sâu lệch trọng tâm hoặc gây loãng thời gian. |
| **17** | Bản đồ sáu lớp của Huế | **Chụp lại ảnh WeMap mới** | **Bắt buộc thay toàn bộ 2 ảnh** bằng ảnh nền `● WeMap` 3D (commit `b2526af`), bảng `Lớp (6/6)` mở gọn, không dính lỗi đè hover, xóa chú thích *"chưa có token WeMap"*. |
| **18** | Dữ liệu theo địa bàn | **Nâng cấp (thêm F06 + Sửa bảng)** | Sửa lỗi vỡ số `1.432.986` và `2.935`. Thêm 1 hộp nhấn mạnh kết quả **F06 Khoảng trống thị trường**: *`28/40` xã/phường có `< 3` quán cà phê được khoá vào nhóm `Cần xác minh` (không suy diễn 0 đối thủ = thị trường trống)* + 1 dòng bối cảnh vĩ mô 2026 Huế (`GRDP +10,02%`, `7,66M` lượt khách, `53.745` SV). |
| **19** | So sánh điểm A và điểm C | **Chụp lại WeMap + Thêm F02/F08** | Thay ảnh chụp MapLibre cũ bằng ảnh `● WeMap` mới nhất (hiển thị **F02 Top 3 & giải thích lựa chọn** hoặc đối chiếu **F08 Top 5 đối thủ gần nhất**). Thêm kết quả kiểm chứng từ xa `15` đối thủ + `6` tin rao mặt bằng (`8–12 tr` kiệt A vs `15–22 tr` phố loại 2 C vs `18–35+ tr` trục chính B). |
| **20** | Đổi bán kính thì thứ hạng đổi | **Giữ & Nâng cấp nhẹ** | Slide phân tích rất tốt. Cập nhật số thập phân khớp UI (`59,87 / 61,84` ở `500 m`; `63,16 / 62,70 / 62,50` ở `1 km`) và nhấn mạnh quy tắc hệ thống: **biên `< 1` điểm ở `1 km` (cách nhau `0,66` điểm) → không đủ vững để chốt chỉ bằng GIS**. |
| **21** | Kiểm thử | **Đẩy sang Phụ lục** | Quá kỹ thuật cho môn Thương mại điện tử. Cập nhật lên commit **`b2526af` (`27/12/2026`)**, `178` file test `tests/features`, `22` spec E2E Huế, rồi đặt ở Phụ lục để trả lời khi GV hỏi độ tin cậy kỹ thuật. |
| **22** | Hạn chế và hướng phát triển | **Giữ & Sửa khẩn cấp dòng 5** | **Xóa ngay dòng "Chưa kiểm thử nền WeMap bằng token thật"!** Thay bằng 4 hạn chế thật, sâu sắc: (1) chưa có khảo sát sơ cấp ngoài hiện trường, (2) mới xác minh `38/772` DN, (3) độ phủ OSM lệch về 5 phường lõi (`2` xã 0 POI), (4) trọng số `40/35/25` cần hiệu chỉnh theo doanh thu thật. |
| **23** | Demo 5 phút | **Thay thiết kế** | Bỏ bảng nhắc bài nội bộ (`Ý cần nói`). Đổi thành **1 slide chuyển cảnh trực quan "Live Demo — 1 Kịch bản tổng, 6 màn hình WeMap"** (vẽ thanh tiến trình ngang 6 bước: `/hue → /hue/atlas → /hue/customers → /hue/compare → /hue/fieldwork → /hue/heritage`) để chiếu ngay trước khi bấm `Alt+Tab` sang trình duyệt. |
| **24** | Kết luận: trả lời câu hỏi nghiên cứu | **Giữ & Bổ sung chốt kinh doanh** | Bổ sung kết luận cho khía cạnh **Thương mại điện tử & vận hành**: *Shortlist ưu tiên khảo sát **#1 Cụm C (`100 Nguyễn Huệ`, thuê mục tiêu 15–18 tr)** → **#2 Cụm A (kiệt NCT, thuê 8–12 tr)** → **Tạm hoãn B (`Lê Lợi`)**; bắt buộc kiểm soát tỷ trọng giao hàng app dưới ngưỡng an toàn và dự phòng quỹ 7 ngày ngập lụt.* |
| **25** | Xin cảm ơn! | **Giữ nguyên** | Sạch, gọn. Có thể thêm dòng nhỏ link GitHub / QR hoặc tên 5 thành viên nhóm. |
| **26** | Phụ lục — Công nghệ và cách chạy | **Cập nhật** | Cập nhật mục Bản đồ: **WeMap SDK là nền mặc định trên cả 6 trang bản đồ**; mục F05 đi bộ: **tự tính trực tiếp trên mạng đường cục bộ (`local-walking-isochrone.ts`), không bắt buộc Valhalla**. |
| **27** | Phụ lục — Nguồn và tài liệu | **Cập nhật** | Đổi commit sang **`b2526af` (`27/12/2026`)**, bổ sung `docs/research/hue-cafe-case-study.md`, `docs/demo-cases/master-hue-cafe-market-research.json`. |

---

## 4. Tóm tắt: Nên LƯỢC BỚT gì & Nên THÊM gì?

### 4.1 Cấu trúc tinh gọn đề xuất: Từ **25 slide chính** → **14 slide chính + 6 slide Phụ lục**

> **Nguyên tắc vàng:** Giảm gần **45% số slide chính** để tổng thời gian nói slide chỉ tốn **~4,5 – 5 phút**, dồn toàn bộ **5,5 – 6 phút vàng** cho **Live Demo trực tiếp trên WeMap SDK** và **1 phút chốt quyết định**.

| Phần | Cấu trúc mới (14 slide chính) | Nguồn từ bộ slide cũ |
|---|---|---|
| **Mở đầu** *(~1 phút)* | **S01.** Bìa<br>**S02.** Bối cảnh, bài toán & 5 câu hỏi nghiên cứu (có yếu tố O2O & mùa lũ Huế)<br>**S03.** Đối chiếu 7/7 yêu cầu đề bài (6 lớp dữ liệu + **WeMap mặc định 6/6 trang**) | S01<br>Gộp S03 + S04 + S05<br>Nâng cấp S06 (gộp cột nguồn từ S07) |
| **Dữ liệu & Phương pháp** *(~1,5 phút)* | **S04.** Làm sạch dữ liệu công ty (`951 → 772`, `38 MST`, tách `179` nghi ngờ)<br>**S05.** Công thức chấm điểm `40/35/25` & thuật toán chống méo `v3-smoothed`<br>**S06.** Kiểm chứng thực địa & Vùng đi bộ `5/10/15` phút (những gì bản đồ không biết) | S08<br>S09 (thêm v3-smoothed)<br>Nâng cấp S11 (thêm F05 & cầu Trường Tiền) |
| **Kết quả Market Research & TMĐT tại Huế** *(~2 phút)* | **S07.** Toàn cảnh 6 lớp trên **WeMap 3D** & Phân bố địa bàn + **F06 Khoảng trống thị trường**<br>**S08.** So sánh 3 ứng viên A/B/C tại `500 m` & Độ nhạy đổi bán kính `250 m → 1 km` (biên `< 1` điểm)<br>**S09.** **[MỚI — ĂN ĐIỂM TMĐT]** Mô phỏng Tài chính Đa kênh (`0% → 30%` Online) & Cú sốc ngập lụt Huế (`30 → 23` ngày) trên điểm C<br>**S10.** Bằng chứng đối chiếu giá 15 đối thủ & 6 mặt bằng thật → Khuyến nghị Shortlist (`C > A`, hoãn `B`) | Gộp ảnh WeMap mới (S17) + bảng sửa (S18)<br>Gộp S10 + S19 + S20 (số 2 chữ số)<br>**Thay hoàn toàn S12**<br>**Mới** (rút từ `hue-cafe-case-study.md`) |
| **Chuyển sang Live Demo** *(~5,5–6 phút live)* | **S11.** Bản đồ hành trình 6 trang & Luồng **Live Demo 1-click (`Kịch bản tổng`)** | Gộp S14 + thay S23 thành sơ đồ ngang |
| **Kết luận** *(~1 phút)* | **S12.** Trả lời câu hỏi nghiên cứu & Quyết định kinh doanh cuối cùng<br>**S13.** Hạn chế trung thực & Hướng phát triển *(đã xóa lỗi WeMap)*<br>**S14.** Xin cảm ơn! | Nâng cấp S24<br>Sửa S22<br>S25 |
| **Phụ lục phòng thủ Q&A** *(6 slide, không trình bày nếu không bị hỏi)* | **A1.** Bảng nguồn & xử lý chi tiết 6 lớp (từ S07)<br>**A2.** Kiến trúc hệ thống & Bảo mật proxy WeMap (từ S13 + S15, sửa overlap)<br>**A3.** Trợ lý AI có căn cứ chống bịa số (từ S16)<br>**A4.** Kiểm chứng xếp hạng bằng dấu vết số từ xa & Sửa vách đá `0→1` (`v2 → v3-smoothed`)<br>**A5.** Bộ kiểm thử tự động & CI (`b2526af`, `178` unit/feature + `22` E2E Huế, từ S21)<br>**A6.** Công nghệ, cách chạy & Tài liệu tham chiếu (từ S26 + S27 cập nhật) | Đẩy toàn bộ phần nặng kỹ thuật xuống đây |

### 4.2 Những gì NÊN LƯỢC BỚT khỏi mạch trình bày chính
1. **Lược Slide 02 (Mục lục), Slide 05 (Phát biểu bài toán trùng lặp), Slide 07 (bảng nguồn chi tiết → gộp gọn vào S06 & Phụ lục):** Giảm phần dạo đầu dài dòng để đi thẳng vào câu chuyện kinh doanh sau 60 giây.
2. **Đẩy toàn bộ phần "kỹ thuật phần mềm" sang Phụ lục:** Slide 13 (Kiến trúc), Slide 15 (Snippet code WeMap), Slide 16 (AI guardrails), Slide 21 (Bảng test count). Môn học là **Thương mại điện tử — Market Research**: giảng viên chấm **tư duy nghiên cứu thị trường, chất lượng dữ liệu, độ trực quan bản đồ WeMap và giá trị ra quyết định kinh doanh**, không chấm số lượng dòng test.
3. **Bỏ ví dụ tài chính giả định sách giáo khoa (Slide 12 cũ):** Một bài nghiên cứu tại Huế mà lấy ví dụ `700 tr / 56 ly` không dính gì đến 3 ứng viên A/B/C sẽ làm đứt mạch logic.
4. **Bỏ bảng kịch bản nội bộ (Slide 23 cũ)** và **xóa mọi câu chữ tự hạ thấp WeMap** (Slide 06, 17, 19, 22).

### 4.3 Những điểm "ĂN TIỀN" ĐÃ CÓ TRONG CODE nhưng đang vắng bóng trên slide — PHẢI THÊM
1. **WeMap SDK mặc định trên toàn bộ 6/6 trang bản đồ (`b2526af`):** Đóng khung rõ ngay trên ảnh chụp và Live Demo (`● WeMap`).
2. **Câu chuyện Thương mại điện tử (O2O Omnichannel) trên đúng điểm C (`Lam Cafè`):**
   - Bán tại chỗ (`0%` online, `100` ly/ngày, giá `35k`, biến phí `12k`, thuê `18 tr`, định phí `48 tr`): hòa vốn **`70` ly/ngày**, lãi **`+21,0 tr/tháng`**, hoàn vốn **`14,3` tháng**, tích lũy 24 tháng **`+204 tr`**.
   - Bán đa kênh **`30%` online** (phí sàn `25%` + đóng gói `3.000đ`/đơn): hòa vốn tăng lên **`83` ly/ngày**, lãi tháng giảm một nửa còn **`+10,43 tr/tháng`**.
   - Cộng **7 ngày ngập lụt đặc thù Huế** (`30 → 23` ngày mở cửa, tiền thuê `18 tr` không đổi — F09): hòa vốn vọt lên **`108` ly/ngày**, tháng đó **lỗ `−3,21 tr`** → minh chứng cực mạnh tại sao nghiên cứu thị trường ở Huế không thể chỉ nhìn mỗi điểm GIS!
3. **Năng lực chống "ảo giác dữ liệu" của hệ thống Market Research:**
   - **F06 Khoảng trống thị trường:** Khóa cứng `28/40` đơn vị mẫu mỏng (`< 3` quán cà phê) vào nhãn **`Cần xác minh`** — không đánh lừa người dùng rằng "0 đối thủ = đại dương xanh".
   - **Thuật toán `hue-top-ranking.v3-smoothed`:** Khắc phục "vách đá cạnh tranh `0→1`" (v2 làm rơi `-15,2` điểm tổng khi có quán đầu tiên, khiến chùa/trường học vùng ven lọt Top 5) → v3 chỉ đưa ứng viên có bằng chứng dày (`tier = high`) vào Top 5 và tách riêng `lowEvidenceSites`.
4. **Dữ liệu kiểm chứng thực tế từ xa (`15` đối thủ + `6` tin rao mặt bằng — P1.2):** Cho thấy nhóm không chỉ ngồi cào GeoJSON mà đã đối chiếu menu thật (`10–35k` phân khúc SV Nguyễn Huệ, `24–45k` quán học tập, `29–80k` chuỗi Lê Lợi), phát hiện `The Coffee House 61 Võ Thị Sáu` đóng cửa, `Mọt` đóng cửa `07/2026`, và nắm khung giá thuê thật `8–12 tr` (kiệt A) vs `15–22 tr` (phố loại 2 C) vs `18–35+ tr` (mặt tiền B).
5. **Vùng đi bộ `5/10/15` phút theo mạng đường thực (F05) & Bản sắc Huế 3D Vệ tinh:**
   - Chứng minh rào cản sông Hương bằng số thật: Bờ Nam (`Lam Cafè`) đi bộ ≤15 phút phủ `67` quán (vs `92` vòng tròn thẳng), Bờ Bắc (`Highlands` đầu cầu Trường Tiền) chỉ phủ `64` quán (vs `107` vòng tròn thẳng) do bị sông và thành nội chắn.
   - Kết màn bằng `/hue/heritage` chế độ **3D Vệ tinh (Esri World Imagery)** có mô hình 3D Đại Nội, sông Hương và **Quốc Học Huế 3D** nối sang kịch bản ngập lụt.
6. **Xuất PDF quyết định 1 trang A4 (F10):** Cho phép ẩn/hiện phần tài chính, không rò ghi chú cá nhân — kết thúc trọn vẹn vòng đời một dự án Market Research.

---

## 5. Chiến thuật thuyết trình tập trung vào Demo & Market Research

### 5.1 Triết lý thuyết trình: *"Slide tạo khung tư duy — Live Demo chốt điểm tuyệt đối"*
- **Phân bổ thời gian chuẩn (tổng 12 phút):**
  - `0:00 – 4:30` (**Slide S01–S11**): Nói nhanh, sắc, không đọc chữ trên bảng. Tập trung vào 3 ý: *(1) Bài toán mở quán cà phê đa kênh tại Huế, (2) Quy trình làm sạch dữ liệu trung thực + công thức 40/35/25, (3) Bất ngờ về tài chính O2O & mùa lũ Huế*.
  - `4:30 – 10:30` (**Live Demo 6 phút liền mạch**): Dùng **đúng 1 cú bấm `Kịch bản tổng`** (`master-hue-cafe-market-research.json`) để toàn bộ 5 tab tự nạp đồng bộ cùng 1 câu chuyện — **không bao giờ phải gõ tay tọa độ, không nhảy ngược tab, không lo bấm nhầm**.
  - `10:30 – 11:30` (**Slide S12–S14**): Chốt khuyến nghị kinh doanh (`Shortlist C > A`, hoãn `B`), nêu trung thực giới hạn hiện tại, mời hội đồng đặt câu hỏi.
- **Nếu hội đồng chỉ cho 10 phút:** Cắt phần Slide xuống `3:30` (lướt nhanh S04, S06, S10) và vẫn giữ trọn **5:30 cho Live Demo** + `1:00` kết luận. **Tuyệt đối không cắt thời gian Live Demo để đọc thêm slide.**

### 5.2 Kịch bản Live Demo 6 phút — 1 đường thẳng, 0 bước thừa

> **Chuẩn bị 2 phút trước khi lên trình bày:**
> 1. Chạy sẵn bản local dự phòng `http://localhost:3000/hue` (đã có token WeMap thật trong `.env`) — ưu tiên demo trên máy local ổn định thay vì phụ thuộc hoàn toàn vào mạng hội trường / Cloudflare tunnel.
> 2. Mở sẵn tab `/hue` ở độ phân giải `1366×768` hoặc `1440×900` (zoom trình duyệt `100%`), tắt các tab thừa.
> 3. Bấm trước kiểm tra nút **`Kịch bản`** → thấy **`Kịch bản tổng · Cà phê Huế (5 trang)`** chạy mượt.

| Mốc giờ | Trang | Thao tác trực tiếp (cực gọn) | Câu "đinh" nói với Hội đồng (yếu tố Market Research + TMĐT) |
|---|---|---|---|
| **`0:00 – 1:00`** | **`/hue`** | 1. Chỉ vào chấm xanh **`● WeMap`** và góc nhìn 3D.<br>2. Bấm **`Kịch bản`** → chọn **`Kịch bản tổng`** (1 click nạp đồng bộ toàn bộ 5 trang).<br>3. Bấm mở **`Lớp (6/6)`** → bật/tắt 1–2 lớp (Đường phố & Cơ sở kinh doanh), chỉ mục giải thích `951 = 772 + 179` (`38` MST). | *"Ngay trên nền **WeMap SDK 3D mặc định**, hệ thống hiển thị đủ 6 lớp dữ liệu theo yêu cầu đề bài trên 40 xã/phường. Chỉ với 1 cú bấm `Kịch bản tổng`, toàn bộ 5 màn hình nghiên cứu sẽ chạy trên cùng một hồ sơ mở quán cà phê đa kênh tại Huế."* |
| **`1:00 – 1:45`** | **`/hue/atlas`** | 1. Hệ thống đã tự nạp 3D mật độ + **Shortlist 3 phường lõi**.<br>2. Chỉ vào 3 thẻ Shortlist (`Thuận Hóa` #1 mật độ `13.068/km²`, `Phú Xuân` #1 dân số `130.247`, `An Cựu` #3 dân số gần cụm ĐH Huế). | *"Bước 1 của Market Research là **thu hẹp phễu từ 40 đơn vị còn 3 phường lõi** kèm lý do định lượng thay vì khảo sát dàn trải trên gần 5.000 km²."* |
| **`1:45 – 2:45`** | **`/hue/customers`** | 1. Chỉ bảng đối chiếu 2 tâm A (`Thuận Hóa`: `41` cà phê / `152` POI) vs B (`Phú Xuân`).<br>2. Chỉ khối **F08 Top 5 đối thủ gần nhất** (bấm 1 dòng như `Hanok Cafe 15 m` để bản đồ tự bay tới đúng điểm).<br>3. Cuộn chỉ khối **F06 Khoảng trống thị trường**: `28/40` xã/phường bị khoá **`Cần xác minh`**. | *"Hệ thống không chỉ đếm tổng mà chỉ đích danh **5 đối thủ sát vách** để đi khảo sát menu. Quan trọng hơn, ở ma trận khoảng trống F06, **28/40 xã/phường có dưới 3 quán cà phê đều bị khoá 'Cần xác minh'** — chống lỗi ngụy biện thường gặp là thấy 0 đối thủ trên bản đồ liền tưởng là đại dương xanh."* |
| **`2:45 – 4:30`** | **`/hue/compare`** *(Trọng tâm ăn điểm cao nhất)* | 1. Chỉ **F02 Top 3 & giải thích lựa chọn** ở `500 m`: **C (`Lam Cafè`) `61,84` > A (`Mọt`) `59,87` > B (`Highlands`) `53,29`** (có 2 lý do + 1 rủi ro).<br>2. Bấm đổi bán kính **`500 m → 1 km`**: cho thấy **A đảo lên dẫn đầu `63,16`** nhưng hiện cảnh báo biên cách nhau **`< 1` điểm (`0,66`)** → quay lại `500 m`.<br>3. Cuộn xuống **Tài chính đa kênh & Lũ (F03/F04/F07/F09)** trên điểm C: kéo nhanh từ **`0%` online (`+21,0 tr`, BE `70` ly)** → **`30%` online (`+10,43 tr`, BE `83` ly)** → **`+7` ngày ngập lụt (`−3,21 tr`, BE `108` ly, tiền thuê `18 tr` giữ nguyên)**.<br>4. Bấm **`Tải PDF`** → chọn **`Bản tóm tắt 1 trang A4`** (chỉ tùy chọn ẩn/hiện tài chính) → mở nhanh file PDF vừa tải. | *"Đây là phần cốt lõi kết nối **GIS với Thương mại điện tử**: ở 500 m điểm C dẫn đầu `61,84`, nhưng đổi lên 1 km thứ hạng đảo và 3 điểm cách nhau chưa tới 1 điểm nên không thể chốt chỉ bằng bản đồ. Khi đưa bài toán O2O vào điểm C: nếu bán 30% đơn qua app giao đồ ăn (phí sàn 25% + đóng gói 3k), lãi tụt một nửa; thêm 7 ngày mưa lũ Huế làm dòng tiền đảo sang âm `−3,21` triệu vì tiền thuê không giảm. Cuối cùng, tất cả được gói gọn vào **1 trang PDF A4 quyết định** cho chủ đầu tư."* |
| **`4:30 – 5:20`** | **`/hue/fieldwork`** | 1. Chỉ **F05 Vùng đi bộ `5 / 10 / 15` phút** theo mạng đường thật (Bờ Nam `Lam Cafè` `67` quán vs `92` vòng tròn thẳng; đối chứng Bờ Bắc `64` vs `107` vì rào cản sông Hương).<br>2. Chỉ hành lang đầu cầu `250 m` Cầu Trường Tiền, điểm ghim dịch mặt tiền `+27 m` (tọa độ UTM 48N), phiếu kiểm tra `6/6` và nút xuất **CSV / GeoJSON**. | *"Thay vì vẽ vòng tròn cắt ngang sông Hương, hệ thống tự tính **vùng đi bộ thực tế 5–10–15 phút** trên mạng đường để lập tuyến đi khảo sát, đo khoảng cách thực và xuất dữ liệu thực địa dạng CSV/GeoJSON."* |
| **`5:20 – 6:00`** | **`/hue/heritage`** *(Chốt ấn tượng thị giác)* | 1. Bật nền **Vệ tinh 3D (Esri)** + nghiêng góc nhìn 3D qua Đại Nội, sông Hương, **Quốc Học Huế 3D**.<br>2. Chỉ thẻ dữ liệu lũ lịch sử `10/2025` (`5,05 m` Kim Long) có nút nối thẳng sang kịch bản mô phỏng ngập F09 trên `/hue/compare`. | *"Khép lại bằng bản đồ **Bản sắc Huế 3D Vệ tinh** — nơi bối cảnh di sản (Đại Nội, Quốc Học Huế) và lịch sử ngập lụt địa phương được nối trực tiếp thành biến số rủi ro trong mô hình kinh doanh."* |

### 5.3 Kế hoạch dự phòng (Backup Plan) để KHÔNG BAO GIỜ bị sự cố demo
1. **Chạy local là Phương án A (`http://localhost:3000/hue`), link online là Phương án B:** Không phụ thuộc Wi-Fi hội trường hay Cloudflare Tunnel (tránh tái diễn lỗi `1033`).
2. **Ghi sẵn 1 video màn hình 90 giây** (Full HD, chạy đúng luồng 6 bước trên) để trong thư mục máy trình chiếu — phòng trường hợp máy chiếu không nhận WebGL hoặc Wi-Fi chết không tải được tile vệ tinh Esri/WeMap.
3. **In sẵn hoặc mở sẵn 1 bản PDF 1 trang A4 mẫu (F10)** xuất từ điểm C để mở lên ngay lập tức nếu trình duyệt bị chậm khi xuất file.
4. **Chuẩn bị sẵn bộ file JSON kịch bản** trong `docs/demo-cases/` (phòng khi giám khảo yêu cầu thử một tình huống khác như ngành Nhà hàng, Khách sạn hoặc Kiểm toán xã vùng cao A Lưới → nạp ngay kịch bản lẻ có sẵn trong 2 giây!).

### 5.4 Phân vai gợi ý cho Nhóm 5 (tránh 1 người nói hết hoặc chuyển mic lộn xộn)
- **Thành viên 1 (Mở màn & Bối cảnh — 2 phút):** Trình bày S01–S04 (Bài toán, đối chiếu 6 lớp + WeMap, làm sạch `951 → 772` công ty).
- **Thành viên 2 (Phương pháp & Kết quả TMĐT — 2,5 phút):** Trình bày S05–S10 (Công thức `40/35/25` + `v3-smoothed`, đảo hạng `500 m → 1 km`, tài chính O2O `0% → 30%` & lũ Huế, bảng đối chiếu 15 đối thủ & 6 mặt bằng).
- **Thành viên 3 (Điều khiển chuột Live Demo — không cần nói nhiều, luyện thao tác cực mượt):** Thao tác đúng 6 bước trên màn hình theo nhịp người dẫn.
- **Thành viên 4 (Thuyết minh Live Demo — 6 phút):** Dẫn câu chuyện kinh doanh xuyên suốt 6 màn hình, giữ mắt giao tiếp với giảng viên thay vì cúi nhìn máy tính.
- **Thành viên 5 (Chốt kết luận & Điều phối Q&A — 1 phút + Q&A):** Trình bày S12–S14, nắm chắc các slide Phụ lục `A1–A6` để nhảy thẳng tới slide chứng cứ khi hội đồng đặt câu hỏi.

---

## 6. Bộ câu hỏi phản biện trọng tâm (Q&A Playbook cho Nhóm 5)

| Câu hỏi giảng viên rất dễ hỏi | Cách trả lời ngắn gọn, trúng trọng tâm (15–30 giây) | Bằng chứng mở ngay (nếu cần) |
|---|---|---|
| **1. Các em có thực sự dùng WeMap SDK không hay chỉ dùng ảnh tĩnh / MapLibre?** | *"Có ạ. Nhóm cài trực tiếp gói `wemap-gl-js` (`0.0.4`), nối qua proxy máy chủ `/api/site-visit/wemap/...` để bảo vệ API token và đặt **WeMap là nền mặc định trên cả 6/6 bản đồ**. MapLibre chỉ làm cơ chế dự phòng khi thiếu token hoặc mất kết nối."* | Chấm xanh `● WeMap` ngay trên app + Phụ lục `A2` (`src/features/hue/wemap-map.ts`). |
| **2. Tọa độ công ty lấy từ đâu? Tại sao Huế có ~7.300 DN mà chỉ có 772 điểm?** | *"Nhóm thu thập từ Overture Places (`18/11/2026`) và OpenStreetMap (`03/12/2026`), sau đó lọc độ tin cậy `< 0,75`, khử trùng `150 m`, tách riêng `179` điểm nghi ngờ/lệch phường ra khỏi công thức chấm điểm, giữ lại `772` điểm sạch (tương đương ~10,6% tổng ~7.300 DN) và đã xác minh MST hoạt động qua VietQR/GDT cho `38` doanh nghiệp lõi. Nhóm chọn cách **thà ít mà sạch nguồn** thay vì cào dữ liệu rác không kiểm chứng."* | Slide `S04` + bảng `Lớp (6/6)` trên `/hue`. |
| **3. Tại sao lại có 2 số dân số (`1.432.986` và `1.190.336`)? Sao vẫn còn nhắc hồ sơ 2025?** | *"Cả hai đều là số liệu chính thức: `1.190.336` là dân số trung bình cấp thành phố theo Niên giám thống kê, còn `1.432.986` là tổng quy mô dân số (gồm cả tạm trú quy đổi) từ hồ sơ sắp xếp 40 xã/phường mới theo NQ `1675/NQ-UBTVQH15` (vận hành từ `01/07/2025`, chưa có Niên giám cấp xã/phường mới năm 2026). Hệ thống tách bạch 2 nguồn và khóa không cho quy đổi lẫn nhau."* | Phụ lục `A1` + `docs/research/hue-data-reality-audit.md`. |
| **4. Trọng số `40/35/25` có chủ quan không? Đổi trọng số có đổi kết quả không?** | *"40/35/25 là giả định khởi đầu (khách sạn dùng 35/40/25). Để tránh kết luận chủ quan, hệ thống có **ma trận độ nhạy 4 bán kính × 5 bộ trọng số = 20 cấu hình**. Ở `500 m`, điểm C thắng **8/8 bộ trọng số**; còn ở `1 km`, 3 điểm cách nhau `< 1` điểm nên hệ thống tự cảnh báo không chốt chỉ bằng GIS."* | Mở ma trận độ nhạy trên `/hue/compare` + Slide `S08`. |
| **5. Chưa có khảo sát khách hàng thực tế tại Huế thì mô hình có giá trị gì?** | *"Giá trị cốt lõi của hệ thống là **sàng lọc tiền thực địa (pre-fieldwork screening)**: thu hẹp từ `40` xã/phường (`4.947 km²`) xuống còn **2 cụm ưu tiên (`C` và `A`)** để đi khảo sát trước, đồng thời đã kiểm chứng từ xa `15` đối thủ + `6` mặt bằng thật (phát hiện cả `Mọt` đã đóng cửa `07/2026`) và tích hợp sẵn công cụ nhập 3 loại phiếu sơ cấp (`60` phiếu mục tiêu, zero PII) ngay trên app."* | Slide `S06`, `S10` + `PrimarySurveyPanel` trên `/hue/customers`. |
| **6. Yếu tố "Thương mại điện tử" trong đề tài của nhóm nằm ở đâu?** | *"Nằm ở 3 chỗ gắn trực tiếp với quyết định kinh doanh: (1) Mô phỏng **tài chính bán hàng đa kênh O2O (`0% → 30%` đơn qua app giao đồ ăn)** với phí sàn 25% + đóng gói 3k cho thấy lãi ròng giảm một nửa và ngưỡng hòa vốn tăng từ 70 lên 83 ly/ngày; (2) Kết hợp biến số địa phương (**7 ngày lũ Huế**) để tính sức chịu đựng dòng tiền 24 tháng; (3) Cung cấp nền tảng web GIS ra quyết định có xuất báo cáo 1 trang A4 cho chủ doanh nghiệp."* | Slide `S09` + mô phỏng F03/F04/F07/F09 trực tiếp trên `/hue/compare`. |

---

## 7. Checklist hành động ngay (làm xong trong ~2–3 giờ)

- [ ] **Bước 1 — Sửa Master Slide PPTX:** Mở rộng khung pill mục góc phải (hết cắt chữ trên toàn bộ slide), sửa chồng chữ ở Slide 13 (chuyển sang Phụ lục), sửa vỡ số dòng tổng ở Slide 18.
- [ ] **Bước 2 — Chụp lại 3–4 ảnh màn hình mới từ commit `b2526af` (`http://localhost:3000`):**
  1. `/hue` nền `● WeMap` 3D sau khi bấm `Kịch bản tổng`, mở `Lớp (6/6)` (thay cho Slide 03 & Slide 17).
  2. `/hue/compare` nền `● WeMap` hiển thị F02 Top 3 (`61,84 > 59,87 > 53,29`) (thay cho Slide 19).
  3. `/hue/compare` phần **Tài chính đa kênh (`30%` online) & Lũ (`7` ngày)** (dùng cho Slide S09 mới thay Slide 12 cũ).
  4. *(Tùy chọn)* `/hue/heritage` nền **Vệ tinh 3D** thấy Đại Nội / Quốc Học Huế (đặt ở slide chuyển cảnh Demo S11 để gây ấn tượng thị giác).
- [ ] **Bước 3 — Cắt & sắp xếp lại thành 14 slide chính + 6 Phụ lục:** Xóa dòng *"Chưa kiểm thử WeMap bằng token thật"* ở Slide 22, cập nhật commit `b2526af` (`27/12/2026`), thống nhất điểm số 2 chữ số thập phân, thêm **Speaker Notes** cho từng slide.
- [ ] **Bước 4 — Chạy thử (Dry-run) 2 lần có bấm giờ:** Canh chuẩn `Slide ≤ 4,5 phút` + `Live Demo = 6 phút` + `Kết luận = 1 phút` (tổng `11,5 phút`), quay sẵn video dự phòng 90 giây và lưu 1 bản PDF A4 mẫu.
