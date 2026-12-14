# Báo cáo Review & Kiểm thử Độc lập ECOM trên Desktop — Vòng 1 (Gemini 4 Neon High)

- **Ngày kiểm thử**: 2026-12-13
- **Vai trò**: Kiểm thử & review độc lập (`Gemini 4 Neon High`) — **chỉ đọc mã nguồn/diff, chạy test và lưu bằng chứng**, không chỉnh sửa bất kỳ tệp nào trong `src/**` hoặc `tests/**`.
- **Workspace / Checkout**: `D:\T3-Worktrees\TMDT\t3-1db2a2b2-501ae6bb33dd8ea7` (nhánh `t3/desktop-ecom-audit-fixes`, base HEAD `aab7214`, working tree chứa thay đổi chưa commit của Đợt 1 `01–14` + GPT `FE-02..05, FE-07..09, FE-11` + Hydrogen `FE-01, FE-06, FE-10, FE-11..16, SYNC-01`).
- **Môi trường kiểm thử**:
  - Máy chủ Next.js dev 15.5.29 tại `http://127.0.0.1:3147`, `ECOM_LOCAL_DEMO_CATALOG=1`, không có PostgreSQL thật (`DATABASE_URL=""`).
  - *Lưu ý sự cố vận hành server*: Ở lượt tải `/` liên tiếp thứ 2 trong script debug ban đầu, tiến trình Next dev cũ trên cổng `3147` tự thoát (`ERR_CONNECTION_REFUSED`, không còn listener trên 3147). Neon đã khởi động lại đúng cấu hình (`ECOM_LOCAL_DEMO_CATALOG=1`, `DATABASE_URL=""`, `--max-old-space-size=4096`) với log đầy đủ tại [dev-server.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/dev-server.log) mà không chạm vào `src/` hay `tests/`.
  - Trình duyệt: Playwright Chromium Headless Shell (`chromium_headless_shell-1255`, SwiftShader ANGLE), chỉ kiểm thử **desktop** (zoom 100%, 4 kích thước `1366x768`, `1280x720`, `1440x900`, `1920x1080`, 2 ngôn ngữ `vi` và `en`).
  - Thư viện PDF: `pymupdf` (`fitz`) và `pypdf`.
- **Thư mục bằng chứng độc lập**: `output/playwright/ecom-retest/neon/`

---

## 1. Tóm tắt kết luận nhanh

- **Chất lượng tĩnh & Unit test**: `bun run lint` (**Đạt**, 0 lỗi / 0 cảnh báo trên 577 tệp), `bun run typecheck` (**Đạt**, exit 0), `bun run test` (**Đạt**, **716 pass / 50 skip (live-DB) / 0 fail**, 20.543 assertions).
- **Bộ E2E mới `tests/e2e/ecom-modules.spec.ts` (10 ca, chạy trọn tệp không contention)**: **10/10 Đạt** trong 2,2 phút.
- **Ma trận desktop 64 tổ hợp**:
  - **56/56 tổ hợp non-map Đạt** (`7 route × 4 kích thước × vi/en`: HTTP 200, `scrollWidth === innerWidth`, 0 lỗi console/pageerror/API).
  - **8 tổ hợp trên `/`**: không tràn ngang (`scrollWidth === innerWidth`), nhưng **phát hiện 2 lỗi P1 thực sự** (hồi quy chiều cao `.map-stage` đẩy Mũi Cà Mau & thanh ghi nguồn xuống dưới fold trên `1280x720`, `1366x768`, `1440x900` — khiến **FE-07 Còn lỗi** và làm rớt ca E2E có sẵn `map-workspace-layout.spec.ts:52`; cùng lỗi kiến trúc `ProvinceMap.tsx` khiến `/` chờ 27–55s ở trạng thái `loading` trên SwiftShader và gắn `data-map-status="ready"` trước khi vẽ frame đầu tiên).
- **Tổng hợp phân loại hạng mục yêu cầu**:
  - **Đạt (15/16 FE + SYNC-01 + 14/14 hồi quy)**: `FE-01`, `FE-02`, `FE-03`, `FE-04` *(nhưng CSS của FE-04 gây hồi quy sang FE-07)*, `FE-05`, `FE-06`, `FE-08`, `FE-09`, `FE-10`, `FE-11`, `FE-12`, `FE-13`, `FE-14`, `FE-15`, `FE-16` *(nhánh local không có email thật)*, `SYNC-01`, và toàn bộ hồi quy `01–14`.
  - **Còn lỗi (1/16 FE + các lỗi bổ sung)**: **FE-07 (P1)**; cộng thêm **1 lỗi P1** về hiệu năng/độ tin cậy tải `/` (`ProvinceMap.tsx`), **3 lỗi P2** (`url-state.ts` không chấp nhận UUID layer của local demo catalog; cold-chunk `next/dynamic` trên `/decision` làm unmount tạm về `loading.tsx`; bộ lọc `/customer-research` cho thao tác trước hydration không đồng bộ state), và **2 góp ý P3** (nút `×` trên `SearchableSelect` đè nhẹ chữ dài; `GeoSearch` không xóa dòng `"Đã tải hồ sơ…"` khi bấm `Toàn bản đồ Việt Nam`).

---

## 2. Chẩn đoán chuyên sâu 3 điểm nghi vấn

### 2.1. Vì sao tải `/` liên tiếp bị timeout 45–60s chờ `.province-map[data-map-status='ready']`?

Nguyên nhân **không phải** do `/api/map/layers` chặn trực tiếp `ProvinceMap` (đồng nhất với quan sát read-only của Sol tại [report.vi.md](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/sol-debug/report.vi.md): `MapWorkspace.tsx:346–366` nạp layers bằng idle callback riêng, còn `ProvinceMap` chỉ cần `/api/map/provinces` + basemap style). Thực nghiệm trực tiếp trên Chromium cho thấy sự cộng hưởng của **5 nguyên nhân gốc** (3 lỗi trong mã sản phẩm + 2 yếu tố môi trường dev/runner):

1. **[Lỗi sản phẩm — Nguyên nhân chính] Layer OSM ẩn bằng `raster-opacity: 0` thay vì `visibility: "none"`**:
   - Tại [ProvinceMap.tsx:394-402](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/ProvinceMap.tsx#L394-L402), layer `street-basemap` dùng `paint: { "raster-opacity": 0 }` nhưng không đặt `layout: { visibility: "none" }`.
   - MapLibre vẫn coi layer này là hiển thị nên tải, giải mã và upload toàn bộ raster tile OSM cho viewport dù opacity bằng 0: đo thực tế ở `1280x720` là **9 tile**, `1366x768` là **12 tile**, `1440x900` là **25 tile**, `1920x1080` là **35 tile**.
2. **[Lỗi sản phẩm — Nguyên nhân chính] `initializeLayers()` khóa trên `view.isStyleLoaded()`**:
   - Tại [ProvinceMap.tsx:513](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/ProvinceMap.tsx#L513): `if (!view.isStyleLoaded()) return;` (trái với [SiteVisitMap.tsx:149](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/site-visit/SiteVisitMap.tsx#L149) dùng `if (!map.getStyle()) return;`).
   - Trong MapLibre GL, `isStyleLoaded()` trả về `false` chừng nào còn **bất kỳ** tile/sprite/glyph nào đang in-flight. Vì vậy trên CPU WebGL (SwiftShader), ngay cả khi stub OSM trả về PNG 1×1 trong 1ms, việc tải/decode/upload 25–35 tile vô hình vẫn giữ `data-map-status="loading"` kéo dài **27,6s ở `1440x900`** và **55,1s ở `1920x1080`**; còn khi đi mạng thật sang `OpenFreeMap`, chỉ cần vài vector tile/glyph chậm là kẹt `loading` > 25–65s (tái hiện trực tiếp ở ca `ui-redesign.spec.ts:110` trong [pw-desktop-batch2.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pw-desktop-batch2.log#L247-L263)).
3. **[Lỗi sản phẩm] `ResizeObserver` re-trigger `fitBounds` & `setStatus("ready")` bắn trước khi paint frame đầu**:
   - [ProvinceMap.tsx:487-499](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/ProvinceMap.tsx#L487-L499): mỗi khi kích thước `.map-stage` thay đổi (ví dụ khi legend hoặc dòng trạng thái tìm kiếm làm lưới CSS kéo giãn chiều cao), `ResizeObserver` gọi `view.resize()` + `view.fitBounds(bounds, ...)`, hủy và gửi lại các yêu cầu tile.
   - [ProvinceMap.tsx:1177](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/ProvinceMap.tsx#L1177): `setStatus("ready")` chạy ngay sau `addSource`/`addLayer`, **trước** khi MapLibre render xong frame GeoJSON đầu tiên. Chụp ảnh [devtools-en-probe.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/devtools-en-probe.png) ngay sau `ready` cho thấy canvas vẫn chỉ là nền xanh đậm `#132e2c` (khớp hoàn toàn với phát hiện của orchestrator trên `round2-parallel/matrix/home-en-1280.png`).
4. **[Yếu tố Next.js dev server + CPU 4 luồng]**:
   - Trong [dev-server.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/dev-server.log#L58-L65), khi route còn ấm và không tranh chấp CPU: `GET /` mất **210ms**, `/api/map/provinces` mất **106ms** (`durationMs: 19`), `/api/map/layers` mất **172ms** (`durationMs: 42`).
   - Nhưng trong vòng lặp 8 route của ma trận 64 tổ hợp, `onDemandEntries` mặc định của Next dev (giữ tối đa 5 route) đẩy `/` và `/api/map/layers`, `/api/observability/journey`, `/api/geographies` khỏi bộ nhớ, gây biên dịch lại tốn **10,1s–24,2s** ([dev-server.log:11-16](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/dev-server.log#L11-L16), [dev-server.log:895-920](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/dev-server.log#L895-L920)). Khi 2 tiến trình SwiftShader chạy song song trên máy 4 CPU logic, CPU đạt 100%, khiến thời gian HTTP wall-time nhảy từ `19–42ms` lên `16–22s`.
5. **[Lỗi script runner đợt 1]**:
   - `output/playwright/ecom-retest/round1/run_desktop_audit.py:151` chờ `[data-map-status='ready'], [data-map-status='error']`, trong khi `ProvinceMap.tsx` dùng trạng thái kết thúc `'unavailable'` (dòng 1180, 1198) và `'empty'` (dòng 342), không có `'error'`.

---

### 2.2. Kiểm tra FE-07 (khung Việt Nam, Mũi Cà Mau, thanh ghi nguồn) và badge `"1 Issue"` của Next DevTools

#### A. Kết quả đo & soi ảnh FE-07 — **Còn lỗi (P1)**

Bản sửa của GPT trong [ProvinceMap.tsx](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/ProvinceMap.tsx#L140) (bỏ `maxBounds`, tính bounds từ mọi đỉnh polygon và đặt `countryPadding = { top: 16, right: 16, bottom: 56, left: 16 }`) **đã giải quyết được phần cắt bên trong bản thân canvas `.province-map`**: ở mọi ảnh cắt riêng `.map-stage`, toàn bộ lãnh thổ Việt Nam từ cực Bắc đến Mũi Cà Mau và thanh `.province-map-credit` đều nằm trọn bên trong canvas (`top_margin_px = 14–15px`, `bottom_margin_px = 65–80px`).

**Tuy nhiên, ở cấp độ viewport desktop (`scrollY = 0`), sửa đổi CSS Grid của FE-04 trong [map.css:1359](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/map.css#L1359) và [map.css:1500-1514](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/map.css#L1500-L1514) đã làm `.map-stage` bị kéo giãn theo chiều cao cột 34 tỉnh bên phải (`.workspace-panel`), đẩy Mũi Cà Mau và toàn bộ thanh attribution xuống dưới fold ở 3/4 kích thước desktop chuẩn:**

| Kích thước & trạng thái | `.map-stage` rect (`y..bottom`, `h`) | `.province-map-credit` (`y..bottom`) | Lệch dưới fold (`stage.bottom - vh`) | Kết quả trực quan ở `scrollY = 0` | Ảnh bằng chứng |
|---|---:|---:|---:|---|---|
| `1366x768` (mở đầu) | `y=295..878` (`h=583`) | `y=834..869` | **+110px** | Mũi Cà Mau chạm mép đáy 768px; **thanh ghi nguồn mất 100% dưới fold** | [fe07-initial-viewport-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-initial-viewport-1366x768.png), [canvas](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-initial-canvas-1366x768.png) |
| `1366x768` (sau bấm `Toàn bản đồ Việt Nam`) | `y=320..902` (`h=582`) | `y=858..893` | **+134px** | Tệ hơn thêm 25px do `GeoSearch` giữ dòng `"Đã tải hồ sơ..."`; phần cực Nam Cà Mau và attribution bị cắt khỏi viewport | [fe07-after-reset-viewport-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-after-reset-viewport-1366x768.png) |
| `1280x720` (sau bấm `Toàn bản đồ Việt Nam`) | `y=320..878` (`h=559`) | `y=834..869` | **+158px** | **Toàn bộ ĐBSCL, Mũi Cà Mau và thanh ghi nguồn lọt dưới fold 720px** | [fe07-after-reset-viewport-1280x720.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-after-reset-viewport-1280x720.png), [canvas](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-after-reset-canvas-1280x720.png) |
| `1440x900` (resized / E2E) | `y+h = 935px` (ban đầu), `968px` (sau reset) | `bottom > 900` | **+35px..+68px** | **Làm hỏng trực tiếp ca E2E có sẵn `tests/e2e/map-workspace-layout.spec.ts:52`** (`expect(map.y + map.height).toBeLessThanOrEqual(920)` → nhận `934.96875`) | [fe07-resized-viewport-1440x900.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-resized-viewport-1440x900.png), [pw-desktop-batch2.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pw-desktop-batch2.log#L45-L60) |
| `1920x1080` | `bottom=1084` | `bottom=1075 <= 1080` | +4px (credit nằm trong 1080px) | Hiển thị trọn vẹn Việt Nam và thanh ghi nguồn | [fe07-resized-viewport-1920x1080.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-resized-viewport-1920x1080.png) |

**Cơ chế kỹ thuật**: Trong `.workspace.database-map-workspace`, cột phải `.workspace-panel` (`grid-area: rail`, cao ~1100px vì 34 tỉnh) trải qua hàng 3 (`stage`) và hàng 4 (`controls`). Khi FE-04 đổi hàng 3 từ kích thước cố định `clamp(24rem, calc(100dvh - 18rem), 50rem)` sang `max-content` ([map.css:1359](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/map.css#L1359)) và đổi `.map-stage` từ `height: ...` sang `height: auto; min-height: ...` ([map.css:1507-1514](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/map.css#L1507-L1514)), CSS Grid phân bổ chiều cao dư của `rail` (và chiều cao khi mở `Chi tiết nguồn`) vào `.map-stage`.

#### B. Badge `"1 Issue"` của Next DevTools trên `/`

- Khi tải sạch `/` (cả `vi` và `en`, có stub 200 cho tile ngoài), Next DevTools hiển thị **0 Issue** (chỉ có biểu tượng `N` bình thường, không có pill đỏ `"1 Issue"`): xem [fe06_en_devtools_probe.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe06_en_devtools_probe.json#L81-L119) và [devtools-en-probe.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/devtools-en-probe.png).
- Nguyên nhân badge `"1 Issue"` xuất hiện trong `round1/probe-map.png` là cơ chế `intercept-console-error.js` của Next.js 15 DevTools đếm các `console.error` phía client — cụ thể là lỗi mạng `AJAXError: Failed to fetch` / `503` từ MapLibre khi tải tile/style bên ngoài (`tile.openstreetmap.org` / `tiles.openfreemap.org`) hoặc `/api/fx?period=2025` trả 503 khi không có DB. Không có React runtime crash hay hydration error trên `/`.

---

### 2.3. Xác minh FE-06 (Xuất PDF A4 thật trên `/investor-guide`, đóng vs mở `<details>`) — **Đạt**

Neon tự chạy xuất PDF A4 thật (`page.pdf(format="A4", print_background=True)`) cho **đủ 4 loại dự án × cả 2 ngôn ngữ `vi` và `en`** ở trạng thái đóng toàn bộ, mở toàn bộ (và trạng thái hỗn hợp cho `vi`), đối chiếu text bằng cả **`pymupdf` (`fitz`)** lẫn **`pypdf`**, và render PNG từng trang để soi trực quan:

| Ngôn ngữ | Loại dự án | Số trang (đóng / mở) | `pymupdf` khớp 100% (`closed == open`) | `pypdf` khớp 100% (`closed == open`) | Độ dài text `fitz` | Có tiêu đề loại dự án (`banner`) | Có skip-link / header? | Khôi phục trạng thái `<details>` sau in |
|---|---|---:|:---:|:---:|---:|:---:|:---:|:---:|
| `vi` | Sản xuất trong KCN / KCNC / KKT | 5 / 5 | Có | Có | 5.206 ký tự | Có | Không | Khôi phục 100% |
| `vi` | Sản xuất ngoài KCN (thuê / giao đất trực tiếp) | 5 / 5 | Có | Có | 5.799 ký tự | Có | Không | Khôi phục 100% |
| `vi` | Kho vận, Trung tâm Logistics & Cold-Chain | 5 / 5 | Có | Có | 5.190 ký tự | Có | Không | Khôi phục 100% |
| `vi` | Phân phối, Bán lẻ & Thương mại điện tử | 4 / 4 | Có | Có | 4.142 ký tự | Có | Không | Khôi phục 100% |
| `en` | Manufacturing inside Industrial / Hi-Tech Park | 5 / 5 | Có | Có | 5.097 ký tự | Có | Không | Khôi phục 100% |
| `en` | Manufacturing outside Industrial Park (direct land) | 5 / 5 | Có | Có | 5.653 ký tự | Có | Không | Khôi phục 100% |
| `en` | Warehousing, Logistics Hub & Cold-Chain | 5 / 5 | Có | Có | 5.091 ký tự | Có | Không | Khôi phục 100% |
| `en` | Retail Distribution & E-Commerce | 4 / 4 | Có | Có | 4.046 ký tự | Có | Không | Khôi phục 100% |

- **Lưu ý kỹ thuật về `pypdf` vs `pymupdf`**: Với font `Be Vietnam Pro` nhúng từ Chromium, `pypdf` chèn thêm khoảng trắng giữa các tổ hợp dấu tiếng Việt, khiến so khớp chuỗi con ngây thơ trên `pypdf` dễ báo thiếu giả; tuy nhiên chính `pypdf` vẫn xác nhận `closed_text === open_text` tuyệt đối, còn `pymupdf` (`fitz`) trích xuất sạch nguyên văn tiếng Việt (đủ `"Loại hình dự án: ..."`, `"Hồ sơ cần chuẩn bị"`, `"Đề xuất dự án đầu tư"`, `"Điều lệ công ty"`, `"ENT"`).
- **Kiểm tra trực quan ảnh trang PDF**: Đã xem trực tiếp các ảnh render từ PDF tại [fe06-vi-manufacturing_in_ip-closed-p1.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pdfs/fe06-vi-manufacturing_in_ip-closed-p1.png), [p2](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pdfs/fe06-vi-manufacturing_in_ip-closed-p2.png), [p3](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pdfs/fe06-vi-manufacturing_in_ip-closed-p3.png), [fe06-vi-retail-closed-p1.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pdfs/fe06-vi-retail-closed-p1.png), [p2](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pdfs/fe06-vi-retail-closed-p2.png), [p3](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pdfs/fe06-vi-retail-closed-p3.png): không còn skip-link/header/nút nổi, các bước và danh mục hồ sơ mở đầy đủ kể cả khi người dùng in lúc đang đóng `<details>`, ngắt trang A4 sạch, không đứt nửa thẻ bước.
- **Bằng chứng**: [test_fe06_pdf.py](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/test_fe06_pdf.py), [verify_pdfs_offline.py](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/verify_pdfs_offline.py), [fe06_en_devtools_probe.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe06_en_devtools_probe.json), và 20 tệp PDF + PNG trong `output/playwright/ecom-retest/neon/pdfs/`.

---

## 3. Bảng phân loại toàn diện FE-01..FE-16, SYNC-01 và Hồi quy 01–14

### 3.1. Các hạng mục FE-01..FE-16 và SYNC-01

| Mã | Trạng thái | Tóm tắt xác minh độc lập & đối chiếu dữ liệu | Bằng chứng |
|---|---|---|---|
| **FE-01** | **Đạt** | Thanh điều hướng 5 tab ở desktop (`1280/1366/1440/1920`, `vi`/`en`) không tràn, không mất mục; chuyển trang hai chiều bằng chuột và bàn phím giữ active state đúng. | `ecom-modules.spec.ts` #1 (10/10 clean), `shell-navigation.spec.ts` (4/4 pass) |
| **FE-02** | **Đạt** | Chuyển sang `Vốn đăng ký FDI trong năm` và `Lực lượng lao động từ 15 tuổi` hiển thị đúng `"Chỉ có dữ liệu 2025"`, ẩn nút Chạy (`play=0`) và ẩn thanh chọn năm (`ticks=0`); quay lại `Dân số trung bình` khôi phục đủ `2022–2025`. | [neon_scenarios_report.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/neon_scenarios_report.json#L15-L22), [fe02-fdi-single-period.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/fe02-fdi-single-period.png) |
| **FE-03** | **Đạt** *(có lưu ý P2 ngoài phạm vi ECOM)* | Chọn `Thương mại điện tử` → `2022` → sao chép URL ra `http://127.0.0.1:3147/?lang=vi&year=2022&layer=ecom-derived%3A%3AECOM_PENETRATION`. Mở context mới và bấm F5 đều giữ đúng lớp TMĐT 2022 + hồi tố `-26,9% so với 2025`. Tham số sai (`year=1999&layer=invalid`) tự fallback sạch về Dân số 2025. *(Lưu ý riêng: ở chế độ local demo, các lớp thống kê không phải ECOM dùng UUID nên bị `parseLayerId` từ chối — xem lỗi P2 #3).* | [neon_scenarios_report.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/neon_scenarios_report.json#L4-L14), [fe03-ecom-2022-vi.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/fe03-ecom-2022-vi.png) |
| **FE-04** | **Đạt** *(gây tác dụng phụ FE-07)* | Khi mở `So sánh vùng` đồng thời mở toàn bộ `Chi tiết nguồn` trong cột chú giải, `elementFromPoint` tại tâm nút `Sao chép liên kết · Bản đồ` trúng trực tiếp `<button>` (`insideSelf: true`) trên đủ 4 kích thước `1280/1366/1440/1920`. *(Nhưng chính CSS Grid `max-content` + `.map-stage { height: auto }` của FE-04 gây lỗi P1 FE-07).* | [neon_scenarios_report.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/neon_scenarios_report.json#L112-L177), [fe04-sources-share-1366.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/fe04-sources-share-1366.png), [fe04-sources-share-1280.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/fe04-sources-share-1280.png) |
| **FE-05** | **Đạt** | Dropdown kết quả tìm kiếm và popover `Bộ lọc` (`POP_AVG >= 500000` → 34 tỉnh) không che nhau và không che nút `Mở so sánh vùng` (`insideSelf: true`); phím `Escape` đóng sạch cả hai. | [neon_scenarios_report.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/neon_scenarios_report.json#L25-L75), [fe05-search-hanoi.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/fe05-search-hanoi.png), [fe05-filter-pop.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/fe05-filter-pop.png) |
| **FE-06** | **Đạt** | 8/8 bài xuất PDF A4 thật (4 loại dự án × `vi`/`en`, đóng vs mở) khớp text 100% trên cả `pymupdf` & `pypdf`, không có skip-link/header, có banner loại dự án, khôi phục trạng thái `<details>` sau in. | Mục 2.3; `output/playwright/ecom-retest/neon/pdfs/*` |
| **FE-07** | **Còn lỗi (P1)** | Bên trong canvas `.province-map` đã đủ Việt Nam + credit, **nhưng** ở cấp viewport desktop (`scrollY=0`), `.map-stage` bị giãn xuống dưới fold **+110px/+134px** (`1366x768`), **+158px** (`1280x720`) và **935px > 920px** (`1440x900`), cắt Mũi Cà Mau/ĐBSCL và làm mất hoàn toàn thanh attribution khỏi viewport đầu tiên, đồng thời làm rớt `map-workspace-layout.spec.ts:52`. | Mục 2.2; [fe07-initial-viewport-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-initial-viewport-1366x768.png), [fe07-after-reset-viewport-1280x720.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-after-reset-viewport-1280x720.png), [pw-desktop-batch2.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pw-desktop-batch2.log#L45-L60) |
| **FE-08** | **Đạt** | Chọn Đà Nẵng → mở `Chọn phường/xã (98)`: popover căn phải nằm hoàn toàn trong viewport (`popoverRight <= innerWidth`, `scrollWidth === innerWidth`) ở cả 4 kích thước; chọn được phường/xã cuối danh sách (`Xã Tam Mỹ`). | [neon_scenarios_report.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/neon_scenarios_report.json#L84-L109), [fe08-wards-danang-1366.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/fe08-wards-danang-1366.png) |
| **FE-09** | **Đạt** | Bật `Nhu cầu khách hàng` vẽ vòng tròn dữ liệu và hiện chú giải riêng (`< 65%`, `65% – < 75%`, `≥ 75%`, ghi chú cỡ mẫu, liên kết `Khảo sát khách hàng · Có dữ liệu mẫu`); tắt lớp thì chú giải biến mất (`count=0`). | [neon_scenarios_report.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/neon_scenarios_report.json#L23-L24), [fe09-fdi-needs-legend.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/fe09-fdi-needs-legend.png) |
| **FE-10** | **Đạt** | Trên `/customer-research`, 4 thẻ KPI chia đều 100% bề rộng khung ở đủ 4 kích thước desktop; dòng trạng thái nguồn tách riêng khỏi lưới KPI. | `ecom-modules.spec.ts` #5 (pass), [reg01-research-hanoi-hydrated.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/reg01-research-hanoi-hydrated.png) |
| **FE-11** | **Đạt** | Định dạng số tiếng Việt nhất quán (dấu `,` thập phân, dấu `.` hàng nghìn) trên KPI (`71,6%`, `70,3%`), biểu đồ cột, bảng MIS, biểu đồ `/decision`, và badge hồi tố trên bản đồ (`-26,9% so với 2025`); độ phủ hiển thị `7 tỉnh · 12 phường/xã` (VI) / `provinces · wards` (EN). | `ecom-modules.spec.ts` #5 & #6 (pass), [neon_scenarios_report.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/neon_scenarios_report.json#L8) |
| **FE-12** | **Đạt** *(có lưu ý P2 cold-chunk)* | Bấm `Nạp kịch bản mẫu` trên `/decision` đồng bộ ngành sang `retail` cho cả Wizard và Scenario, giữ ghi chú phạm vi ngành và đồng bộ lại sau khi người dùng đổi tay. *(Lưu ý: khi chunk `next/dynamic` chưa ấm, màn hình chớp unmount về `loading.tsx` — xem lỗi P2 #4).* | `ecom-modules.spec.ts` #2 (pass), [matrix-decision-vi-1366.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/matrix-decision-vi-1366.png) |
| **FE-13** | **Đạt** | Biểu đồ cột, radar và scatter trên `/decision` có nhãn, đơn vị và `<title>`/`aria-label` SVG khớp số liệu bảng so sánh ở cả `vi` và `en`. | `ecom-modules.spec.ts` #2 (pass) |
| **FE-14** | **Đạt** | Trên `/site-visit`, ghim điểm / kéo ghim / đổi ngôn ngữ hiển thị đúng `Vị trí đã ghim` (VI) và `Pinned location` (EN), đồng thời vẫn giữ nguyên tên địa điểm thật (ví dụ `Khu công nghiệp Hòa Lạc`) khi tải từ URL/gợi ý. | `ecom-modules.spec.ts` #8 & #9 (pass), `site-visit.spec.ts` (9/9 pass), [matrix-site-visit-vi-1366.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/matrix-site-visit-vi-1366.png) |
| **FE-15** | **Đạt** | Tiến độ hiển thị `Bước đã hoàn thành` (VI) / `Completed steps` (EN); bước 3 của nhóm Bán lẻ đã tách riêng thành `Giấy phép kinh doanh & lập cơ sở bán lẻ (ENT)` — `Sở Công Thương` — `Nghị định 09/2018/NĐ-CP`, không còn lẫn nhà xưởng/PCCC xây dựng/văn phòng. | `ecom-modules.spec.ts` #3 (pass), [fe06-vi-retail-closed-p3.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pdfs/fe06-vi-retail-closed-p3.png) |
| **FE-16** | **Đạt (nhánh local)** | Trên `/privacy/inquiries` (môi trường không cấu hình email thật) ở cả `vi` và `en` × 4 kích thước: không còn chuỗi `example.test`, không còn câu hướng dẫn mâu thuẫn `"Viết cho đầu mối quyền riêng tư ở trên"`, banner thông báo và ghi chú quyền khớp nhau. *(Nhánh có biến môi trường email thật được kiểm qua unit test `ecom-modules.test.ts`, cần xác minh lại khi deploy thật).* | `ecom-modules.spec.ts` #10 (pass), [matrix-privacy-inquiries-vi-1366.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/matrix-privacy-inquiries-vi-1366.png) |
| **SYNC-01** | **Đạt** | Kiểm chứng đủ `0, 1, 25, 26` bản ghi người dùng chờ đồng bộ: nút đồng bộ chặn double-click khi đang chạy, tách bạch bản ghi `seed` và `user`; khi lô 2 (bản ghi 26) lỗi HTTP 503, 25 bản ghi đầu được đánh dấu đồng bộ xong, chỉ còn 1 bản ghi (`user-sync-26`) chờ và retry gửi lại đúng 1 bản ghi duy nhất đó. | `ecom-modules.spec.ts` #7 (pass), `customer-research-repository.test.ts` (unit pass) |

### 3.2. Kiểm tra hồi quy Đợt 1 (`01–14`)

| Mã hồi quy | Trạng thái | Ghi chú kiểm chứng |
|---|---|---|
| **01** (Lọc tỉnh/phường/ngành trên `/customer-research`) | **Đạt** *(có lưu ý P2 pre-hydration)* | Sau hydration: chọn `Hà Nội` → `201` người tham gia, tỷ lệ `70,3%` khớp đồng bộ giữa KPI và biểu đồ cột; lọc phường `ba dinh` → `86` ([fe06_en_devtools_probe.json:63-68](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe06_en_devtools_probe.json#L63-L68), [reg01-research-hanoi-hydrated.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/reg01-research-hanoi-hydrated.png)). |
| **02** (Điều hướng desktop không mất mục) | **Đạt** | `shell-navigation.spec.ts` 4/4 pass + ma trận 56/56 non-map không tràn. |
| **03** (Ward picker không tràn ngang) | **Đạt** | Đạt cả 4 kích thước desktop (trùng xác minh FE-08). |
| **04** (Bộ lọc & Search trên `/`) | **Đạt** | `POP_AVG >= 500000` trả 34 tỉnh, không che nút so sánh, Escape đóng sạch. |
| **05** (Lỗi 503 tải danh sách phường/xã + `Thử lại`) | **Đạt** | Giả lập 503 trên `/api/geographies/:id/districts` → hiện alert `"Không tải được danh sách khu vực. Thử lại"` → bấm `Thử lại` nạp đủ 132 phường/xã Hà Nội ([neon_scenarios_report.json:110-111](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/neon_scenarios_report.json#L110-L111)). |
| **06** (Đồng bộ locale số & chuỗi VI/EN) | **Đạt** | Kiểm chứng qua `ecom-modules.spec.ts` #5/#6 và `en_map_check` ([neon_scenarios_report.json:182-191](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/neon_scenarios_report.json#L182-L191)). |
| **07** (Khớp chéo số liệu KPI vs Biểu đồ vs Dữ liệu gốc) | **Đạt** | Toàn quốc `715` / `71,6%`, Hà Nội `201` / `70,3%`, khớp giữa KPI, biểu đồ cột và dữ liệu nguồn. |
| **08–09** (Trạng thái rỗng, reset bộ lọc, nguồn trên `/customer-research`) | **Đạt** | Pass trong `ecom-modules.spec.ts` #5 và unit tests `customer-research-summary.test.ts`. |
| **10** (A11y ward picker & bản dịch EN trên `/`) | **Đạt** | Mở popover focus ngay vào `admin-ward-search`, Escape trả focus về `admin-ward-picker-toggle`, bấm ngoài đóng popover, đơn vị `million USD` & `Backcast` dịch đầy đủ ([neon_scenarios_report.json:182-191](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/neon_scenarios_report.json#L182-L191)). |
| **11–12** (Validation & hydrate trên `/decision` và `/inquiries/status`) | **Đạt** | `/inquiries/status` chặn submit rỗng (`valueMissing: true` cho cả `referenceCode` và `email`); `/decision` pass `ecom-modules.spec.ts` #2 và `ui-redesign.spec.ts` `k`. |
| **13–14** (Tách nhánh lỗi & đường dẫn kiểm thử không phụ thuộc DB) | **Đạt** | `bun run test` 716 pass / 50 skip live-DB / 0 fail; `map-loading-feedback.spec.ts` pass. |

---

## 4. Tổng hợp kết quả các lệnh kiểm thử đã tự chạy

| Lệnh / Bộ kiểm thử | Kết quả | Thời gian | Ghi chú & Log |
|---|---:|---:|---|
| `bun run lint` | **PASS** (0 lỗi, 0 cảnh báo / 577 tệp) | ~2s | Biome sạch hoàn toàn |
| `bun run typecheck` | **PASS** (exit 0) | ~5s | `tsc --noEmit` sạch |
| `bun run test` | **PASS** (716 pass, 50 skip live-DB, 0 fail) | 6,86s | 190 tệp, 20.543 `expect()` |
| `bunx playwright test tests/e2e/ecom-modules.spec.ts` (Lượt 1 — chạy lúc còn contention CPU với `serial-check.py`) | 8/10 pass, 2 fail | ~3,5m | 2 ca fail do cold-chunk Suspense (`/decision`) và timeout 75s dưới contention (`FE-16`). Artifacts: `neon/pw-ecom-modules/` |
| `bunx playwright test tests/e2e/ecom-modules.spec.ts` (Lượt 2 — chạy đơn lẻ sạch, trọn tệp 10 ca) | **10/10 PASS** | 2,2m | Toàn bộ 10/10 ca đạt trong 1 lần chạy duy nhất. Artifacts: `neon/pw-ecom-modules-clean/` |
| Neon kịch bản độc lập + ma trận non-map (`run_neon_scenarios.py`) | **56/56 non-map PASS** + toàn bộ kịch bản FE-02..05, FE-08..09, FE-11, #03/#04/#05/#10 **PASS** | ~2,5m | [neon_scenarios_report.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/neon_scenarios_report.json) |
| Neon kiểm chứng FE-07 & DevTools (`test_fe07_and_devtools.py`, `test_fe06_en_and_devtools_probe.py`) | **FE-07 FAIL (P1)**; **FE-06 EN 4/4 PASS**; **DevTools 0 Issue** | ~2m | [fe06_en_devtools_probe.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe06_en_devtools_probe.json), ảnh `neon/debug/fe07-*.png` |
| Neon kiểm chứng FE-06 VI PDF (`test_fe06_pdf.py` + `verify_pdfs_offline.py`) | **4/4 VI tracks PASS** (closed == open == mixed) | ~1m | `neon/pdfs/fe06-vi-*.pdf` & `*.png` |
| Playwright Desktop E2E Batch 1 (24 ca từ 10 tệp spec) | **14 PASS / 10 FAIL** | 6,3m | [pw-desktop-batch1.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pw-desktop-batch1.log) — phân tích chi tiết bên dưới |
| Playwright Desktop E2E Batch 2 (39 ca desktop-only từ 6 tệp spec, loại trừ ca mobile/390/320/phone/tablet) | **28 PASS / 11 FAIL** | 12,4m | [pw-desktop-batch2.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pw-desktop-batch2.log) — phân tích chi tiết bên dưới |
| `tests/e2e/districts-and-simulator.spec.ts` | **Không chạy (loại trừ theo quy tắc desktop-only)** | — | Cả 3 ca trong tệp đều ép `setViewportSize({ width: 375/390 })` ở cuối ca. |

### Phân loại nguyên nhân các ca FAIL trong Desktop E2E Batch 1 (10 ca) & Batch 2 (11 ca)

- **Lỗi sản phẩm thực sự (3 ca)**:
  1. `map-workspace-layout.spec.ts:52` → **Hồi quy P1 từ FE-04/FE-07**: `map.y + map.height = 934.96875` vượt ngưỡng `<= 920` ở `1440x900`.
  2. `searchable-select.spec.ts:150` → **Lỗi P2 local-demo URL sharing**: `parseLayerId` trong `url-state.ts:49-72` không nhận UUID layer của `local-bundle.ts` (`6f7e77dc-0a9a-4792-a2ce-4ee9e537a20f`), tự reset về `Average Population` sau reload.
  3. `ui-redesign.spec.ts:110` → **Biểu hiện thực tế của Lỗi P1 tải bản đồ**: `.province-map` kẹt `data-map-status="loading"` > 25s khi nạp `openfreemap` kết hợp recompile `/api/observability/journey` (24,2s).
- **Khác biệt dữ liệu Local Demo Catalog (`ECOM_LOCAL_DEMO_CATALOG=1`) vs PostGIS thật (9 ca — bị chặn bởi môi trường không có DB)**:
  - `customer-research.spec.ts:59, 115`: yêu cầu `data.mode === "database"` (nhận `"unavailable"`).
  - `map-filter-share.spec.ts:9, 60, 84`, `map-workspace-layout.spec.ts:431`, `retail-scenario.spec.ts:121`, `ui-redesign.spec.ts:575`: kiểm tra đúng hoa/thường `"Average population"` và `"Hà Nội"`, trong khi `local-bundle.ts` xuất `"Average Population"` và `"Thành phố Hà Nội"`.
  - `map-research.spec.ts:6`: tìm phiên bản dữ liệu `PL.V08.01-2025`, trong khi `local-bundle.ts` dùng `1.0.0`.
- **Đặc thù Next.js dev mode (biên dịch nóng / bundle chưa nén / click trước hydration) (9 ca)**:
  - `site-visit-craft.spec.ts:56`: kiểm tra kích thước JS giải mã `< 1.400.000` bytes, nhưng Next dev trả bundle chưa nén (`2.840.956` bytes).
  - `site-visit-craft.spec.ts:195`, `searchable-select.spec.ts:113`: thao tác click/check ngay sau `domcontentloaded` trước khi React hoàn tất hydration nên checkbox/dropdown không đổi state.
  - `investor-workspace.spec.ts:102`, `regions.spec.ts:4`, `map-workspace-layout.spec.ts:183`, `ui-redesign.spec.ts:267, 312, 349`: Next dev tự động evict và biên dịch lại `/api/geographies` (10,1s) và `/api/geographies/[geoId]` (10,9s) ngay trong lúc chạy test, làm vượt timeout 10s của assertion.

---

## 5. Danh sách lỗi & khuyến nghị cần xử lý (xếp theo mức độ)

### [P1-01] FE-07 & Hồi quy bố cục: `.map-stage` giãn quá chiều cao viewport desktop (`1280x720`, `1366x768`, `1440x900`), cắt Mũi Cà Mau và thanh attribution xuống dưới fold

- **Tệp & dòng**:
  - [src/app/styles/map.css:1359](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/map.css#L1359) (`grid-template-rows: auto auto max-content auto auto;`)
  - [src/app/styles/map.css:1500](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/map.css#L1500) (`grid-template-rows: auto;`)
  - [src/app/styles/map.css:1507-1514](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/map.css#L1507-L1514) (`.map-stage { height: auto; min-height: ...; }`)
- **Bước tái hiện**:
  1. Mở `http://127.0.0.1:3147/` ở `1366x768`, `1280x720`, hoặc `1440x900` (`vi` hoặc `en`), giữ nguyên `scrollY = 0`.
  2. Tùy chọn: tìm `Đà Nẵng` hoặc `Hà Nội`, chọn tỉnh rồi bấm `Toàn bản đồ Việt Nam`.
- **Thực tế**: `.map-stage` bị giãn theo chiều cao `.workspace-panel` (34 tỉnh), có đáy ở `878–902px` (`1366x768`), `878px` (`1280x720`), `935–968px` (`1440x900`). Mũi Cà Mau / ĐBSCL bị cắt khỏi viewport đầu tiên, `.province-map-credit` tụt hoàn toàn xuống dưới fold, và `tests/e2e/map-workspace-layout.spec.ts:52` fail (`934.97 > 920`).
- **Kỳ vọng**: Toàn bộ `.map-stage` (bao gồm Mũi Cà Mau và thanh `.province-map-credit`) nằm gọn trong viewport đầu tiên ở `1366x768`, `1280x720`, `1440x900`, `1920x1080`, đồng thời khi mở `Chi tiết nguồn` trong `.stage-legend-column` vẫn không đè lên `.stage-controls-slot` (giữ trọn FE-04).
- **Hướng sửa gợi ý**: Giữ `grid-template-rows: auto auto max-content auto auto` ở `.workspace.database-map-workspace` (để cột chú giải mở rộng đẩy `.stage-controls-slot` xuống sạch cho FE-04), nhưng cố định chiều cao `.map-stage` (không để `height: auto` giãn theo `rail` hay legend) và đặt `align-self: start` trên `.map-stage`, với công thức chiều cao trừ đúng phần header + stage-head + map-toolbar (`calc(100dvh - ...)`).
- **Bằng chứng**: [fe07-initial-viewport-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-initial-viewport-1366x768.png), [fe07-after-reset-viewport-1280x720.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-after-reset-viewport-1280x720.png), [fe07-resized-viewport-1440x900.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-resized-viewport-1440x900.png), [pw-desktop-batch2.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pw-desktop-batch2.log#L45-L60).

---

### [P1-02] Độ tin cậy & hiệu năng nạp bản đồ `/`: tải 9–35 raster tile OSM vô hình, khóa `isStyleLoaded()` và gắn `ready` trước khi vẽ frame

- **Tệp & dòng**:
  - [src/features/map/ProvinceMap.tsx:394-402](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/ProvinceMap.tsx#L394-L402) (`street-basemap` dùng `raster-opacity: 0` thay vì `layout: { visibility: "none" }`)
  - [src/features/map/ProvinceMap.tsx:513](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/ProvinceMap.tsx#L513) (`if (!view.isStyleLoaded()) return;`)
  - [src/features/map/ProvinceMap.tsx:487-499](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/ProvinceMap.tsx#L487-L499) (`ResizeObserver` gọi `fitBounds` lặp không debounce)
  - [src/features/map/ProvinceMap.tsx:1177](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/ProvinceMap.tsx#L1177) (`setStatus("ready")` trước khi MapLibre hoàn tất render đầu tiên)
- **Bước tái hiện**: Mở `/` liên tiếp ở `1440x900` / `1920x1080` trên Chromium SwiftShader (cả chế độ stub tile và mạng thật).
- **Thực tế**:
  - Trên `1440x900` và `1920x1080`, MapLibre tải 25–35 tile OSM dù `raster-opacity: 0`, giữ `data-map-status="loading"` từ **27,6s đến 55,1s** (hoặc timeout > 25–65s khi dùng OpenFreeMap thật).
  - Ngay thời điểm `data-map-status="ready"` được gắn, canvas vẫn có thể chỉ là nền xanh trống `#132e2c` chưa vẽ tỉnh ([devtools-en-probe.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/devtools-en-probe.png)).
- **Kỳ vọng**: Không tải tile OSM khi chưa cần nền đường phố (`layout: { visibility: "none" }`); khởi tạo lớp ranh giới tỉnh ngay khi style đã có (`view.getStyle()` như `SiteVisitMap.tsx:149`) để không bị tile nền bên ngoài chặn choropleth; đồng thời chỉ báo `ready` (hoặc có thuộc tính `data-map-painted`) sau khi frame đầu tiên đã render.
- **Bằng chứng**: [dev-server.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/dev-server.log), [devtools-en-probe.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/devtools-en-probe.png), [pw-desktop-batch2.log:247-273](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pw-desktop-batch2.log#L247-L273).

---

### [P2-01] Chia sẻ URL chọn lớp thống kê ngoài ECOM bị mất sau reload khi chạy `ECOM_LOCAL_DEMO_CATALOG=1`

- **Tệp & dòng**: [src/features/map/url-state.ts:49-72](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/url-state.ts#L49-L72) (`parseLayerId`) vs [src/features/geography/local-bundle.ts](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/geography/local-bundle.ts)
- **Bước tái hiện**: Ở chế độ local demo catalog, mở `/`, đổi `Tô màu tỉnh theo` sang `Mật độ dân số` (UUID `6f7e77dc-0a9a-4792-a2ce-4ee9e537a20f`), sau đó tải lại trang (F5).
- **Thực tế**: `parseLayerId()` chỉ cho phép `"boundaries"`, `"ecom-derived::..."`, hoặc mảng JSON 6 phần tử của PostGIS, nên lọc bỏ UUID và tự quay về `Average Population` (`24421692-474b-4cac-a9b3-60494b0c98f1`).
- **Kỳ vọng**: `parseLayerId()` chấp nhận định dạng UUID hợp lệ (regex UUID v4 chuẩn) hoặc `local-bundle.ts` phát ID cùng chuẩn 6-tuple như PostGIS để URL chia sẻ hoạt động đồng nhất giữa local demo và production.
- **Bằng chứng**: [pw-desktop-batch1.log:231-255](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/pw-desktop-batch1.log#L231-L255) (`tests/e2e/searchable-select.spec.ts:150`).

---

### [P2-02] Nạp `next/dynamic` trên `/decision` không có `<Suspense>` cục bộ làm unmount cả trang về `loading.tsx` khi chunk chưa ấm

- **Tệp & dòng**: [src/features/decision/RetailScenario.tsx:86-130](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/decision/RetailScenario.tsx#L86-L130)
- **Bước tái hiện**: Mở `/decision` khi các chunk `next/dynamic` (`CapexOpexSimulator`, `ProvinceComparisonCharts`, `SiteScreeningWizard`, …) chưa nằm trong cache trình duyệt hoặc mạng/dev-server chậm, sau đó bấm `Nạp kịch bản mẫu`.
- **Thực tế**: React 19 đẩy Suspense lên tới `src/app/decision/loading.tsx`, làm toàn bộ `<RetailScenario />` biến mất và hiện lại màn hình `"Đang tải dữ liệu đã công bố…"` trong vài giây (tái hiện trong Lượt 1 `ecom-modules.spec.ts` #2 tại `output/playwright/ecom-retest/neon/pw-ecom-modules/`).
- **Kỳ vọng**: Bọc vùng kết quả động bằng `<Suspense fallback={...}>` cục bộ hoặc cấp `loading` cho `dynamic(...)` để thanh preset và biểu mẫu không bị unmount khi chunk con đang tải.

---

### [P2-03] Bộ lọc trên `/customer-research` cho phép chọn trước khi React hydrate dẫn đến lệch trạng thái DOM và số liệu

- **Tệp & dòng**: [src/features/customer-research/CustomerResearchStudio.tsx:876-945](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/customer-research/CustomerResearchStudio.tsx#L876-L945)
- **Bước tái hiện**: Mở `/customer-research` và chọn ngay `Hà Nội` ở `<select>` Tỉnh/Thành ngay sau `domcontentloaded` trước khi bundle client hydrate xong.
- **Thực tế**: Ô `<select>` hiển thị `Hà Nội` nhưng KPI và biểu đồ vẫn giữ số liệu toàn quốc (`715` người, `71,6%`) vì sự kiện `onChange` xảy ra trước hydration và component không đồng bộ lại giá trị DOM hoặc khóa control lúc chưa hydrate (khác với `/decision` đã xử lý bằng `hydrated`).
- **Kỳ vọng**: Vô hiệu hóa nhẹ bộ lọc cho tới khi hydrated hoặc đọc/đồng bộ giá trị DOM của `<select>` trong `useEffect` khi mount.
- **Bằng chứng**: [fe10-fe11-research-hanoi-vi.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/fe10-fe11-research-hanoi-vi.png) vs [reg01-research-hanoi-hydrated.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/reg01-research-hanoi-hydrated.png).

---

### [P3-01] `GeoSearch` không xóa dòng trạng thái `"Đã tải hồ sơ…"` khi bấm `Toàn bản đồ Việt Nam`

- **Tệp & dòng**: [src/features/map/MapWorkspace.tsx:832-841](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/MapWorkspace.tsx#L832-L841), [src/features/map/MapWorkspace.tsx:897-912](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/map/MapWorkspace.tsx#L897-L912), [src/features/search/GeoSearch.tsx:171-175](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/search/GeoSearch.tsx#L171-L175)
- **Thực tế**: Sau khi chọn tỉnh rồi bấm `Toàn bản đồ Việt Nam`, `AdminBreadcrumbBar` reset nhờ `key={profile?.id}`, nhưng `<GeoSearch>` vẫn giữ nguyên chuỗi tìm kiếm và dòng `"Đã tải hồ sơ Thành phố Hà Nội."`, vừa sai ngữ cảnh (hồ sơ đã đóng) vừa làm `.workspace-search` cao thêm +25px đẩy `.map-stage` xuống thấp hơn.
- **Bằng chứng**: [fe07-after-reset-viewport-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/debug/fe07-after-reset-viewport-1366x768.png).

---

### [P3-02] Nút xóa `×` trong `SearchableSelect` đè nhẹ ký tự cuối của tên chỉ tiêu dài

- **Tệp & dòng**: [src/app/styles/controls.css:20-23](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/controls.css#L20-L23) (`.searchable-select-control input { padding-right: 2.25rem; }`) bị quy tắc `.control-input` hoặc style sau đó ghi đè padding phải trên toolbar bản đồ.
- **Thực tế**: Khi chọn chỉ tiêu tên dài như `Tỷ lệ mua sắm trực tuyến (TMĐT)...` hoặc `Vốn đăng ký FDI...`, chữ chạy sát/chạm vào biểu tượng `×`.
- **Bằng chứng**: [fe03-ecom-2022-vi.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/fe03-ecom-2022-vi.png), [fe04-sources-share-1366.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon/scenarios/fe04-sources-share-1366.png).

---

## 6. Phụ lục: Toàn vẹn checkout & danh mục bằng chứng

- **Xác nhận không sửa mã sản phẩm / mã test**: Kiểm tra `git status --short src/ tests/` xác nhận working tree giữ nguyên đúng trạng thái trước khi Neon bắt đầu; không có tệp nào trong `src/**` hoặc `tests/**` được tạo mới hay chỉnh sửa bởi Neon.
- **Danh mục tệp bằng chứng tại `output/playwright/ecom-retest/neon/`**:
  - Script tự chạy: `debug_3_issues.py`, `test_fe07_and_devtools.py`, `test_fe06_pdf.py`, `verify_pdfs_offline.py`, `test_fe06_en_and_devtools_probe.py`, `run_neon_scenarios.py`.
  - Log hệ thống & Playwright: `dev-server.log`, `pw-desktop-batch1.log`, `pw-desktop-batch2.log`, `pw-ecom-modules/`, `pw-ecom-modules-clean/`, `pw-batch1/`, `pw-batch2/`.
  - Dữ liệu & ảnh debug FE-07 / DevTools: `debug/fe06_en_devtools_probe.json`, `debug/devtools-en-probe.png`, `debug/fe07-initial-viewport-1366x768.png`, `debug/fe07-initial-canvas-1366x768.png`, `debug/fe07-after-reset-viewport-1366x768.png`, `debug/fe07-after-reset-viewport-1280x720.png`, `debug/fe07-after-reset-canvas-1280x720.png`, `debug/fe07-resized-viewport-1440x900.png`, `debug/fe07-resized-viewport-1920x1080.png`.
  - PDF & ảnh trang PDF FE-06: `pdfs/fe06-{vi,en}-{manufacturing_in_ip,manufacturing_outside_ip,logistics,retail}-{closed,open,mixed}.pdf` và `pdfs/fe06-vi-*-closed-p*.png`.
  - Báo cáo & ảnh ma trận + kịch bản: `scenarios/neon_scenarios_report.json` và `scenarios/*.png`.


---

# Báo cáo Review & Kiểm thử Độc lập ECOM trên Desktop — Vòng 2 (Gemini 4 Neon High)

- **Ngày kiểm thử**: 2026-12-13
- **Vai trò**: Reviewer & kiểm thử độc lập Vòng 2 (`Gemini 4 Neon High`) — làm trực tiếp, không tạo subagent, **không sửa bất kỳ mã sản phẩm, cấu hình hay test chấm nào**, chỉ ghi bằng chứng mới vào `output/playwright/ecom-retest/neon-round2/` và nối tiếp (append) báo cáo vào tệp này (bảo toàn toàn bộ Vòng 1 phía trên).
- **Dấu bản thử & xác minh bản khóa (read-only)**:
  - Nhánh: `t3/desktop-ecom-audit-fixes`, HEAD: `aab7214f728726745c7550c1ed801bc14ad861d1` (cùng thay đổi chưa commit của Đợt 1 + Đợt sửa FE + các bản vá hậu N1).
  - Bản khóa đối chiếu: [source.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/fix-round3/freeze/source.json).
  - SHA256 tổng kỳ vọng & thực tế: `61331a7f984aec7d73cf3e0178413b07aede6c40f841e0306a6e96e588a993d2` (**593/593 tệp khớp tuyệt đối**, `missing: []`, `added: []`, `changed: []`, cả trước và sau review).
  - Audit gốc + 18 ảnh trong `output/playwright/audit-desktop/`: **19/19 khớp `baseline/import.sha256`**.
  - Bằng chứng hash: [verify_freeze.py](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/verify_freeze.py), [freeze-before.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/freeze-before.json), [freeze-after.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/freeze-after.json).
- **Môi trường kiểm thử**:
  - Máy chủ Node Next dev tại `http://127.0.0.1:3147` (PID `22216` do parent khởi động, duy trì ổn định suốt Vòng 2, không phải khởi động lại), `ECOM_LOCAL_DEMO_CATALOG=1`, `NEXT_TELEMETRY_DISABLED=1`, không có `DATABASE_URL`/`RUN_DB_TESTS`.
  - Xác nhận sẵn sàng trước thử: `GET /api/map/provinces` (200, `1.967.893` bytes), `GET /api/map/layers` (200, `98.343` bytes), `GET /` (200, `48.140` bytes).
  - Trình duyệt: Playwright Chromium Headless Shell (`chromium_headless_shell-1255`, SwiftShader ANGLE), `workers=1`, chạy tuần tự không song song, chỉ desktop zoom 100% (`1366x768`, `1280x720`, `1440x900`, `1920x1080`, VI/EN).
  - Thư viện PDF: `pymupdf` (`fitz`). Không ghi dữ liệu thật, không gửi email/hỗ trợ/AI thật.
- **Thư mục bằng chứng Vòng 2**: `output/playwright/ecom-retest/neon-round2/`

---

## R2.1. Tóm tắt kết luận cho Demo Desktop & Phán quyết Nghiệm thu

- **Phán quyết nghiệm thu bản hiện tại**: **CHƯA NGHIỆM THU HOÀN TOÀN (CÒN 1 LỖI BỐ CỤC SẢN PHẨM MỨC P2 PHÁT SINH TỪ BẢN VÁ CSS GRID + 2 RACE TRONG TEST E2E)**.
- **Tiến bộ lớn so với Vòng 1**:
  - Toàn bộ **7/7 lỗi Neon Vòng 1** (`P1-01` FE-07, `P1-02` hiệu năng & paint bản đồ, `P2-01` UUID URL, `P2-02` cold Suspense `/decision`, `P2-03` pre-hydration `/customer-research`, `P3-01` reset `GeoSearch`, `P3-02` padding `SearchableSelect`) đều đã được khắc phục thực chất và xác minh độc lập.
  - Thời gian tải `/` giảm từ **27,6–55,1s** (Vòng 1) xuống còn **4,6–9,0s** (Vòng 2), `hiddenOsmCount = 0`, `data-map-painted="true"` đồng bộ ảnh canvas thật, và **8/8 ảnh chụp bản đồ `/` + probe nền thật OpenFreeMap** đều hiển thị trọn vẹn từ cực Bắc tới Mũi Cà Mau kèm thanh ghi nguồn trong viewport đầu tiên.
  - **Không phát hiện sai lệch số liệu nghiệp vụ hay test đạt giả kiểu hạ điều kiện/force-click/tắt test**: các số liệu cốt lõi giữ nguyên (`715 / 71,6%` toàn quốc, `201 / 70,3%` Hà Nội, `86` `ba dinh`, `2.856.383` Đà Nẵng, `98` phường/xã Đà Nẵng, `132` Hà Nội, `31/34` FDI, `-26,9%` hồi tố TMĐT 2022).
- **Lý do chưa chốt nghiệm thu không điều kiện (điểm chặn thực tế trước demo)**:
  - Điều tra lỗi `copy-hit` tại `tests/e2e/ecom-map-retest.spec.ts:253` (`vi 1920x1080`) đã **tái hiện và chứng minh được nguyên nhân gốc**: không phải nguồn đè lên nút sao chép (`FE-04`), mà là **lỗi bố cục CSS Grid mức P2 (`R2-P2-01`)** tại [src/app/styles/map.css:1359](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/map.css#L1359) (`grid-template-rows: auto auto max-content auto auto`). Khi người dùng bấm **`Mở so sánh vùng`** (luồng demo bắt buộc Bước 3 trong audit), cột `.workspace-panel` (`rail`, trải hàng 3–4) nở cao thêm ~1.100px khiến CSS Grid dồn phần chiều cao dư vào **hàng 3 (`stage`)**, tạo ra **khoảng trống trắng khổng lồ 850–930 px** ngay giữa đáy bản đồ/chú giải với thanh công cụ lớp bản đồ (`.stage-controls-slot`), đồng thời đẩy giật nút `Sao chép liên kết · Bản đồ` xuống thêm **+792 px** ra ngoài viewport ngay khi chunk `RegionPanel` mount xong.
  - Đề xuất: Parent sửa dứt điểm `R2-P2-01` (1–2 dòng CSS trong `map.css` để hàng 4 hoặc cột phải không kéo giãn hàng 3) và khuyến nghị siết 2 điểm race trong test E2E (`R2-T-01`, `R2-T-02`), rồi kiểm chứng lại nhanh để chốt nghiệm thu demo desktop.

---

## R2.2. Điều tra chuyên sâu điểm chưa rõ `copy-hit` (`ecom-map-retest.spec.ts:253`, `vi 1920x1080`) & ca FAIL `FE-01` (`ecom-modules.spec.ts:98`)

### A. Kết luận điều tra lỗi `copy-hit` (`vi 1920x1080`) — **LỖI SẢN PHẨM P2 (`R2-P2-01`) + RACE TEST (`R2-T-01`)**

Đối chiếu `paint-timing.json` + `error-context.md` của lượt fail gốc trong `fix-round3/integrated-frozen/` và tái hiện trực tiếp qua [investigate_copy_hit.py](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/investigate_copy_hit.py) ([investigation.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/copy-hit-investigation/investigation.json)):

1. **Bằng chứng timeline trong lượt fail gốc (`fix-round3/integrated-frozen/.../paint-timing.json:301-309`)**:
   - `20.861 ms`: click `.province-row` (`Đà Nẵng`) → bắt đầu `GET /api/geographies/b33aa56e-...` (mất `2.441 ms` → xong lúc `23.302 ms`).
   - `22.035 ms`: click `.workspace-compare` → bắt đầu tải dynamic chunk `RegionPanel_tsx.js` (mất `2.029 ms` → xong lúc `24.064 ms`).
   - Trong `error-context.md:149-167`, chỉ có `Chi tiết nguồn` #1 mở (`[active]`), còn `Chi tiết nguồn` #2 của Đà Nẵng vẫn **đóng** → chứng tỏ lúc vòng lặp `.layer-legend-details > summary.all()` chạy, profile Đà Nẵng chưa kịp render xong.
2. **Tái hiện trực tiếp trên Chromium (`normal_vi_1920` trong `investigation.json`)**:
   - Ngay sau `copy.scrollIntoViewIfNeeded()` (trước khi chunk `RegionPanel` mount): `scrollY = 377`, `stageRect.bottom = 686.4`, `controlsRect.top = 702.4`, `copyRect.top = 720.4..752.4` → `hit = true` ([normal_vi_1920_immediate.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/copy-hit-investigation/normal_vi_1920_immediate.png)).
   - Chỉ 2 giây sau, **không hề cuộn hay bấm gì thêm**, khi `RegionPanel` mount xong (`afterSettleNoRescroll`): `stageRect.bottom = 619.9`, `legendRect.bottom = 507.3`, nhưng **`controlsRect.top` nhảy vọt từ `702.4` xuống `1494.625` (+792 px!)** và **`copyRect.top` nhảy xuống `1512.625` (nằm ngoài viewport `1080 px`)** → `document.elementFromPoint(1481.5, 1528.6)` trả về **`null`** → `button.contains(null) === false` ([normal_vi_1920_after_settle.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/copy-hit-investigation/normal_vi_1920_after_settle.png))!
   - Ngay cả sau khi mở đủ cả 2 `Chi tiết nguồn` và cuộn lại đến nút sao chép (`afterAllOpenRescroll` & `allViewportsBothSummariesOpen`):
     - `1920x1080`: `legendRect.bottom = -345.2`, `controlsRect.top = +505.6` → **khoảng trắng trống 850,8 px** ngay giữa bản đồ/chú giải và bảng điều khiển lớp ([normal_vi_1920_all_open.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/copy-hit-investigation/normal_vi_1920_all_open.png)).
     - `1366x768`: `legendRect.bottom = -582.0`, `controlsRect.top = +349.6` → **khoảng trắng trống 931,6 px**!
     - Sau khi cuộn lại tới nút, `hit = true` ở cả 4 kích thước (`1280/1366/1440/1920`), khẳng định **không có chồng lấn từ phần nguồn (`FE-04`)**.
3. **Nguyên nhân kỹ thuật trong sản phẩm**:
   - Tại [src/app/styles/map.css:1359](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/map.css#L1359), `.workspace.database-map-workspace` khai báo `grid-template-rows: auto auto max-content auto auto` với vùng `rail` (`.workspace-panel`) trải qua hàng 3 (`stage`) và hàng 4 (`controls`). Theo thuật toán tính track CSS Grid cho phần tử span qua track `max-content` và `auto`, phần chiều cao dư của `rail` khi `RegionPanel` mở (~2.200 px tổng) bị phân bổ vào hàng 3 (`max-content`). Vì `.map-stage` giờ đã cố định `align-self: start; height: var(--desktop-map-height)`, hàng 3 phình ra thành một khoảng trống ~850–930 px ở cột trái, đẩy tụt toàn bộ `.stage-controls-slot` xuống dưới và gây nhảy bố cục mạnh khi mở so sánh vùng.
   - Đồng thời, ở lượt `copy-hit-debug.log` (3/3 pass của parent) và lượt `ecom-map-retest.spec.ts` (9/9 pass của Neon), test chỉ pass khi `RegionPanel` kịp tải trước `scrollIntoViewIfNeeded()` hoặc sau `copyHit` — không chứng minh hết lỗi!

### B. Kết luận điều tra ca FAIL duy nhất trong lượt chạy E2E của Neon (`tests/e2e/ecom-modules.spec.ts:98`, `FE-01`) — **RACE TEST (`R2-T-02`), KHÔNG PHẢI LỖI SẢN PHẨM**

- Trong lượt chạy trọn 27 ca E2E desktop của Neon ([pw-e2e/run.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pw-e2e/run.log)), ca #16 `FE-01` fail tại dòng 98 (`Expected "#sector-title", Received null`).
- Kiểm chứng trực tiếp bằng [run_functional_and_pdfs.py](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/run_functional_and_pdfs.py) ([functional-report.json:234-362](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L234-L362)):
  - Nút `"Tới Bảng so sánh"` gọi `scrollIntoView({ behavior: "smooth" })` ([RetailScenario.tsx:176-179](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/decision/RetailScenario.tsx#L176-L179)).
  - Ngay sau khi click (`immediateAfterJump`), trình duyệt mới cuộn tới `scrollY = 32`, thanh `nav.decision-steps` còn ở `y = 1764 px` (ngoài viewport 768 px) nên `elementFromPoint` trả `null`.
  - Khi hiệu ứng cuộn mượt kết thúc (`settledAfterJump`, `scrollY = 3064`), `headerBottom = 97.19`, `navTop = 106` (`>= headerBottom`), cả 5 nút đều hit đúng `href`, toàn bộ 9 lượt click xuôi/ngược (`0→1→2→3→4→3→2→1→0`) và điều hướng phím `Tab`/`Shift+Tab`+`Enter` đều đạt 100% ([fe01-decision-steps-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/screenshots/fe01-decision-steps-1366x768.png)).

---

## R2.3. Tổng hợp lệnh kiểm thử độc lập đã tự thực thi (Vòng 2)

| Hạng mục / Lệnh | Pass | Fail | Skip | Phân loại & Bằng chứng |
|---|---:|---:|---:|---|
| `bun run lint` | 580 files | 0 | 0 | **Đạt** — [check-lint.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/check-lint.log) |
| `bun run format:check` | 579 files | 0 | 0 | **Đạt** — [check-format.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/check-format.log) |
| `bun run i18n:check` | 0 problems | 0 | 0 | **Đạt** — [check-i18n.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/check-i18n.log) |
| `bun run typecheck` | exit 0 | 0 | 0 | **Đạt** — [check-typecheck.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/check-typecheck.log) |
| `git diff --check` | exit 0 | 0 | 0 | **Đạt** — [check-gitdiff.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/check-gitdiff.log) |
| `bun run test` (190 tệp, 20.553 `expect()`) | **719** | **0** | **50** *(live-DB)* | **Đạt (bỏ qua 50 bài live-DB do không có PostgreSQL; không tính skip = pass)** — [check-unit.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/check-unit.log) |
| `bun output/.../test_privacy_ssr.tsx` (SSR cô lập `FE-16`) | **6** | **0** | **0** | **Đạt** (trống / `.test` / hợp lệ giả lập × VI/EN, không gửi thư) — [privacy-ssr-results.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/privacy-ssr-results.json) |
| Playwright E2E 27 ca desktop (`workers=1`: `ecom-cleanup` 2, `ecom-hydration` 4, `ecom-map-retest` 9, `ecom-modules` 10, `map-workspace-layout:52` 1, `searchable-select:150` 1) | **26** | **1** *(test race FE-01)* | **0** | `ecom-map-retest` **9/9 PASS**, `map-workspace-layout:52` **PASS**, `searchable-select:150` **PASS**, `ecom-hydration` **4/4 PASS**, `ecom-cleanup` **2/2 PASS**, `ecom-modules` **9/10** (1 fail là race smooth-scroll `R2-T-02`) — [pw-e2e/run.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pw-e2e/run.log) |
| Ma trận 64 tổ hợp độc lập (`8 routes × 4 sizes × VI/EN`) + Probe nền thật | **64** *(56 ở lượt 1 + 8 `/site-visit` sau sửa PNG stub của script)* | **0** | **0** | **64/64 Đạt** (`HTTP 200`, `overflow=false`, 0 pageerror, 0 hydration warning kể cả 8/8 `/investor-guide`, 8/8 `/` `ready+painted+0 hidden OSM+stage/credit<=vh` trong 4,6–9,0s); Probe nền thật OpenFreeMap **Đạt** (`stageBottom=751,4 <= 768`) — [matrix64/results.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/matrix64/results.json), [functional-report.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json) |
| Kiểm chứng 24 PDF A4 thật (`FE-06` & `FE-15`: 4 loại dự án × VI/EN × đóng/mở/hỗn hợp) | **24** | **0** | **0** | **24/24 Đạt** (`pymupdf` khớp text 100%, 0 thiếu giấy tờ, có tên dự án, không rò điều hướng/skip-link, khôi phục `<details>` 100%, đã xem ảnh render PNG) — `neon-round2/pdfs/*` |
| Kịch bản tương tác chuyên sâu (FE-01..FE-09, resize/reset, ward 98/98 trên 3 cỡ, 503 retry 132, P3-01/02) | Đạt tất cả tiêu chí chính | 0 chặn FE | 0 | Phát hiện thêm `R2-P3-01` (quá trình reset quốc gia khi đang giữ bộ lọc số tự kích lại `Đang tìm…` sau 250ms) — [functional-report.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json) |

---

## R2.4. Bảng kết luận độc lập đủ 31 mã (tách biệt 16 FE, SYNC-01 và 14 hồi quy `01–14`)

### A. 16 lỗi FE (`FE-01`..`FE-16`) và `SYNC-01`

| Mã | Mức audit | Kết luận Vòng 2 | Xác minh độc lập Vòng 2 / Phạm vi tái sử dụng N1 | Bằng chứng Vòng 2 |
|---|---|---|---|---|
| **FE-01** | P1 | **Đạt** *(test `ecom-modules:98` có race smooth-scroll `R2-T-02`)* | Tự kiểm lại toàn bộ 5 bước xuôi/ngược chuột + bàn phím trên `/decision` ở `1366x768` (và kiểm tra không tràn 4 cỡ): `navTop=106 >= headerBottom=97,19`, tiêu đề đích không bị che. | [functional-report.json:234-362](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L234-L362), [fe01-decision-steps-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/screenshots/fe01-decision-steps-1366x768.png) |
| **FE-02** | P1 | **Đạt** | Tự kiểm lại: chọn `Dân số 2022` → `TMĐT` → bấm `Chạy 2022→2025` rồi đang chạy chuyển sang `Đầu tư` (FDI) và `Lao động`: dừng chạy, hiện `"Chỉ có dữ liệu 2025"`, `ticks=0`, `playBtns=0`. | [functional-report.json:165-176](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L165-L176) |
| **FE-03** | P1 | **Đạt** *(đã sửa P2-01 UUID)* | Tự kiểm lại: `TMĐT 2022` + `min=10` → bấm nút sao chép thật → mở context mới & F5 giữ đúng lớp, năm `2022`, nhãn hồi tố `-26,9% so với 2025`, `min=10`; tham số sai (`year=2099&layer=invalid-garbage`) fallback về `Dân số trung bình, 2025`; lớp UUID local demo sống qua reload (`searchable-select:150` PASS + `map-url-state.test.ts` PASS). | [functional-report.json:148-164,179](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L148-L164), [pw-e2e/run.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pw-e2e/run.log) |
| **FE-04** | P1 | **Đạt tiêu chí không đè nguồn — NHƯNG gây lỗi bố cục mới P2 (`R2-P2-01`)** | Mở đủ cả 2 `Chi tiết nguồn` + `So sánh vùng`, phần nguồn không đè lên nút sao chép ở cả 4 cỡ (`hit=true`, bấm sao chép thật nhận URL có `province=`). **Tuy nhiên** CSS Grid hàng 3 `max-content` + `rail` tạo khoảng trống 850–930 px và làm nhảy bố cục nút sao chép khi `RegionPanel` mount (xem `R2-P2-01`). | [investigation.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/copy-hit-investigation/investigation.json), [normal_vi_1920_after_settle.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/copy-hit-investigation/normal_vi_1920_after_settle.png) |
| **FE-05** | P1 | **Đạt** *(có lưu ý nhỏ `R2-P3-01`)* | Tự kiểm lại trên `1366/1280/1440`: tìm `ha noi` không che `Bộ lọc` (`filtersHit=true`) và `Mở so sánh vùng` (`compareHit=true`); lọc chỉ số không tên `POP_AVG >= 500000` trả 34 tỉnh, đổi ngưỡng `3000000`/`2000000` hoạt động đúng, `Escape` đóng sạch không chọn nhầm tỉnh. | [functional-report.json:131-137,181-228](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L131-L137) |
| **FE-06** | P1 | **Đạt** | Tự chạy lại hoàn toàn vì `/investor-guide` đã sửa sau N1: **24/24 PDF A4 thật** (4 loại × VI/EN × đóng/mở/hỗn hợp) khớp text 100%, 0 thiếu giấy tờ, hiện tên dự án, không rò skip-link/nav, khôi phục trạng thái `<details>`, đã soi ảnh PNG từng trang. | [functional-report.json:363-500](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L363-L500), [render-vi-retail-closed-p1.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pdfs/render-vi-retail-closed-p1.png), [p2](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pdfs/render-vi-retail-closed-p2.png) |
| **FE-07** | P2 audit / P1 N1 | **Đạt (đã khắc phục từ N1)** | Tự kiểm mới hoàn toàn: 8/8 ảnh `/` (VI/EN × 1366/1280/1440/1920) + probe nền thật OpenFreeMap + chuỗi resize `1366→1280→1440→1920→1366` + reset `Toàn bản đồ Việt Nam` đều thấy trọn Việt Nam (cực Bắc đến Mũi Cà Mau) + thanh ghi nguồn trong viewport (`stageBottom <= vh`, `creditBottom <= vh`), `data-map-painted="true"` khớp canvas thật, `map-workspace-layout.spec.ts:52` PASS. | [home-vi-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/matrix64/screenshots/home-vi-1366x768.png), [home-vi-1280x720.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/matrix64/screenshots/home-vi-1280x720.png), [real-basemap-probe-vi-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/matrix64/screenshots/real-basemap-probe-vi-1366x768.png), [fe07-after-reset-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/screenshots/fe07-after-reset-1366x768.png) |
| **FE-08** | P2 | **Đạt** | Tự kiểm lại trên `1366x768`, `1280x720`, `1440x900`: Đà Nẵng mở đủ `98/98` phường/xã, `popoverRight < innerWidth`, `scrollWidth === innerWidth` (`overflow: false`), chọn được mục cuối `Xã Tam Mỹ`. | [functional-report.json:181-228](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L181-L228) |
| **FE-09** | P2 | **Đạt** | Tự kiểm lại trên lớp FDI: bật `Nhu cầu khách hàng` vẽ rõ vòng tròn màu cam/đỏ theo cỡ mẫu + hiện đủ chú giải (`< 65%`, `65% – < 75%`, `≥ 75%`, ghi chú cỡ mẫu, `Khảo sát khách hàng · Có dữ liệu mẫu`); tắt lớp chú giải mất (`count=0`). | [functional-report.json:177-178](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L177-L178), [fe09-needs-circles-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/screenshots/fe09-needs-circles-1366x768.png) |
| **FE-10** | P2 | **Đạt** | Tự chạy lại vì `/customer-research` đã sửa sau N1: `ecom-modules.spec.ts` #20 PASS đo 4 thẻ KPI phủ 100% bề rộng khung ở đủ 4 cỡ desktop, dòng nguồn tách riêng ngoài lưới; soi ảnh `customer-research-vi-1366x768.png`. | [pw-e2e/run.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pw-e2e/run.log), [customer-research-vi-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/matrix64/screenshots/customer-research-vi-1366x768.png) |
| **FE-11** | P2 | **Đạt** | Tự kiểm lại: định dạng VI/EN nhất quán (`71,6%`, `70,3%`, `7 tỉnh · 12 phường/xã`, `-26,9% so với 2025`), giữ nguyên phép tính có trọng số (`bun run test` + `ecom-modules.spec.ts` #20 + `ecom-hydration.spec.ts` #4/#6). | [pw-e2e/run.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pw-e2e/run.log) |
| **FE-12** | P2 | **Đạt** *(đã sửa P2-02 cold Suspense)* | Tự kiểm lại: `ecom-modules.spec.ts` #17 PASS (đồng bộ ngành khi nạp mẫu, đổi tay sang Logistics rồi nạp lại về Retail) + `ecom-hydration.spec.ts` #3/#5 PASS (trì hoãn dynamic chunk không làm unmount trang). | [pw-e2e/run.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pw-e2e/run.log) |
| **FE-13** | P2 | **Đạt** | Tự kiểm lại qua `ecom-modules.spec.ts` #17 PASS & `ecom-modules.test.ts`: nhãn, đơn vị, `<title>`/`aria-label` SVG khớp bảng ở cả VI & EN. | [pw-e2e/run.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pw-e2e/run.log) |
| **FE-14** | P2 | **Đạt** | Tự kiểm lại qua `ecom-modules.spec.ts` #23/#24 PASS & ma trận 8/8 `/site-visit`: dịch nhãn ghim mặc định khi ghim/kéo/đổi VI↔EN và giữ nguyên tên thật `Khu công nghiệp Hòa Lạc`. | [pw-e2e/run.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pw-e2e/run.log), [site-visit-clean-vi-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/screenshots/site-visit-clean-vi-1366x768.png) |
| **FE-15** | P2 | **Đạt (phạm vi UI/nội dung có sẵn; không thay thẩm định pháp lý)** | Tự kiểm lại vì `/investor-guide` đã sửa sau N1: `ecom-modules.spec.ts` #18 PASS, `ecom-cleanup.spec.ts` #1/#2 PASS (ẩn thời gian còn lại khi `completed=0`, hiện khi `>0`, khóa control trước hydrate), soi ảnh PDF `render-en-retail-closed-p3.png` xác nhận tách bước 3 bán lẻ ENT khỏi xây dựng KCN. | [pw-e2e/run.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pw-e2e/run.log), [render-en-retail-closed-p3.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pdfs/render-en-retail-closed-p3.png) |
| **FE-16** | P2 | **Đạt** *(3 nhánh trống / `.test` / hợp lệ giả lập)* | Tự kiểm lại qua `ecom-modules.spec.ts` #25 PASS (nhánh local không email × 4 cỡ × VI/EN), ảnh `privacy-inquiries-vi-1366x768.png`, và SSR cô lập `test_privacy_ssr.tsx` **6/6 PASS** (không gửi thư). Cần cấu hình email thật khi deploy. | [privacy-ssr-results.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/privacy-ssr-results.json), [privacy-inquiries-vi-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/matrix64/screenshots/privacy-inquiries-vi-1366x768.png) |
| **SYNC-01** | Rủi ro audit | **Đạt (client/mocked API; chưa có live PostgreSQL)** | Tự chạy lại `ecom-modules.spec.ts` #22 PASS (`0/1/25/26`, double-click chỉ gửi 1 POST, batch 2 lỗi 503 giữ 25 bản ghi đầu đã xác nhận và retry gửi đúng `["user-sync-26"]`, không lẫn `seed-`) + unit `customer-research-repository.test.ts` PASS. | [pw-e2e/run.log](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/pw-e2e/run.log) |

### B. 14 mã hồi quy Đợt 1 (`01–14`)

| Mã hồi quy | Mức | Kết luận Vòng 2 | Xác minh trực tiếp Vòng 2 vs Tái sử dụng N1 (nếu có) |
|---|---|---|---|
| **01** | P1 | **Đạt** | Tự kiểm lại (vì research đã sửa sau N1): `ecom-modules.spec.ts` #20 + `ecom-hydration.spec.ts` #4/#6 + unit `customer-research-summary.test.ts` PASS (`Hà Nội`: `201` người, `70,3%` khớp KPI & biểu đồ). |
| **02** | P1 | **Đạt** | Tự kiểm lại: `bun run test` (`customer-research-repository.test.ts` & `summary`) PASS. |
| **03** | P1 | **Đạt** | Tự kiểm lại: Đà Nẵng `98/98` mục & chọn `Xã Tam Mỹ` trên `1366/1280/1440` ([functional-report.json:181-228](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L181-L228)). |
| **04** | P1 | **Đạt** | Tự kiểm lại: `POP_AVG >= 500000` (tên trống) trả đúng `34` tỉnh ([functional-report.json:131](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L131)). |
| **05** | P1 | **Đạt** | Tự kiểm lại: giả lập HTTP 503 `/api/geographies/:id/districts` trên Hà Nội → hiện alert `"Không tải được danh sách khu vực."` → bấm `Thử lại` nạp đủ `132` mục ([functional-report.json:229-232](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L229-L232)) + `ecom-map-retest.spec.ts` cold profile chunk PASS. |
| **06** | P1 | **Đạt** | Tự kiểm lại (vì research đã sửa sau N1): `ecom-modules.spec.ts` #21 PASS (POST 503 + `localStorage` `QuotaExceededError` giữ banner cảnh báo qua 5,4s). |
| **07** | P2 | **Đạt** | Tự kiểm lại: `ecom-modules.spec.ts` #20 PASS (Hà Nội + `ba dinh` → `86`). |
| **08** | P2 | **Đạt** | Tự kiểm lại: `ecom-modules.spec.ts` #20 PASS (chặn tổng kênh 60%) + unit validation mẫu/text. |
| **09** | P2 | **Đạt** | Tự kiểm lại: `ecom-modules.spec.ts` #20 PASS (Arrow keys chuyển tab, ẩn filterBar khi nhập khảo sát, giữ nháp qua MIS quay lại). |
| **10** | P2 | **Đạt** | Tự kiểm lại: `searchable-select:150` PASS, ma trận 4 cỡ EN `/` không lẫn chuỗi VI, chọn phường/xã & Esc hoạt động *(tái sử dụng thêm xác minh focus/outside-click EN chi tiết từ N1 vì `AdminBreadcrumbBar.tsx` không đổi sau N1)*. |
| **11** | P2 | **Đạt** | Tự kiểm lại: `ecom-modules.spec.ts` #23 kiểm `a.skip-link` → `#site-visit-main` + unit `public-copy-guard.test.ts` PASS *(tái sử dụng kiểm tra nhấn Enter skip-link từ N1 vì `SiteHeader.tsx`/`site-visit/loading.tsx` không đổi sau N1)*. |
| **12** | P2 | **Đạt** | Tự kiểm lại (vì `/decision` đã sửa sau N1): `ecom-hydration.spec.ts` #3/#5 + `ecom-modules.spec.ts` #17 PASS. |
| **13** | P2 | **Đạt** | Tự kiểm lại: `bun run test` (`local-bundle.test.ts`) PASS + lọc số `34`/`0`/`2M` trên local demo catalog. |
| **14** | P2 | **Đạt** | Tự kiểm lại: `ecom-modules.spec.ts` #25 + `test_privacy_ssr.tsx` 6/6 PASS (ẩn `.test`). |

---

## R2.5. Danh sách lỗi / vấn đề còn lại & phản biện Vòng 2 (xếp theo mức độ)

### [R2-P2-01 — Lỗi sản phẩm] Khoảng trắng 850–930 px và nhảy bố cục `+792 px` đẩy `.stage-controls-slot` ra ngoài viewport khi mở `"Mở so sánh vùng"` (`RegionPanel`)

- **Mức độ**: **P2** (ảnh hưởng trực tiếp luồng demo Bước 3 trên bản đồ và là nguyên nhân gốc tạo ra lỗi `copy-hit` tại `ecom-map-retest.spec.ts:253`).
- **Tệp & dòng**: [src/app/styles/map.css:1356-1367](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/map.css#L1356-L1367) (`grid-template-rows: auto auto max-content auto auto;`) kết hợp [src/app/styles/map.css:1507-1518](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/app/styles/map.css#L1507-L1518) (`.map-stage { align-self: start; height: var(--desktop-map-height, ...); }`).
- **Bước tái hiện**:
  1. Mở `http://127.0.0.1:3147/` ở `1366x768` hoặc `1920x1080` (`vi` hoặc `en`).
  2. Chọn `Thành phố Đà Nẵng`, bấm **`Mở so sánh vùng`**, cuộn xuống dưới bản đồ.
- **Thực tế**: Khi `RegionPanel` mount trong cột phải `.workspace-panel` (`grid-area: rail`, span hàng 3 và hàng 4), CSS Grid phân bổ chiều cao dư của `rail` vào hàng 3 (`max-content`), đẩy `.stage-controls-slot` xuống thêm **+792 px** (`1920x1080`) và để lại **khoảng trắng trống 850,8 px** (`1920x1080`) đến **931,6 px** (`1366x768`) ngay dưới bản đồ và cột chú giải.
- **Kỳ vọng**: `.stage-controls-slot` luôn nằm sát ngay dưới `max(map-stage, stage-legend-column)` (không có khoảng trống hàng trăm px và không bị đẩy giật khi `RegionPanel` mở), đồng thời vẫn giữ nguyên `FE-04` (phần nguồn mở rộng đẩy `.stage-controls-slot` xuống sạch) và `FE-07` (`.map-stage` giữ chiều cao vừa viewport đầu tiên).
- **Hướng sửa gợi ý cho Parent**: Đổi hàng 4 (`controls`) sang `minmax(auto, 1fr)` (hoặc `1fr`, kết hợp `align-self: start` trên `.stage-controls-slot`) hoặc gom `stage` + `controls` trong cùng một cột trái flex/grid độc lập với `rail`, để chiều cao dư của `rail` luôn mở rộng phía dưới `.stage-controls-slot` thay vì xen vào giữa hàng 3 và hàng 4.
- **Bằng chứng**: [investigation.json](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/copy-hit-investigation/investigation.json), [normal_vi_1920_immediate.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/copy-hit-investigation/normal_vi_1920_immediate.png), [normal_vi_1920_after_settle.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/copy-hit-investigation/normal_vi_1920_after_settle.png), [normal_vi_1920_all_open.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/copy-hit-investigation/normal_vi_1920_all_open.png).

---

### [R2-P3-01 — Quirk UX nhỏ] `GeoSearch` tự kích hoạt lại truy vấn `"Đang tìm…"` sau 250 ms khi bấm `"Toàn bản đồ Việt Nam"` nếu bộ lọc số đang bật

- **Mức độ**: **P3** (không chặn luồng chuẩn không bật lọc số).
- **Tệp & dòng**: [src/features/search/GeoSearch.tsx:48-58](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/search/GeoSearch.tsx#L48-L58) và [src/features/search/GeoSearch.tsx:86-147](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/src/features/search/GeoSearch.tsx#L86-L147).
- **Bước tái hiện**: Mở `Bộ lọc` trên `GeoSearch`, đặt `Dân số trung bình >= 2000000`, chọn `Đà Nẵng`, sau đó bấm **`Toàn bản đồ Việt Nam`**.
- **Thực tế**: `resetVersion` xóa `query` và `selected` nhưng giữ `minVal="2000000"`, làm `canQueryByFilter` trở thành `true` ngay lập tức → 250 ms sau reset, `GeoSearch` tự hiện `"Đang tìm…"` và bung danh sách kết quả dù người dùng vừa bấm quay về toàn cảnh Việt Nam.
- **Kỳ vọng**: Sau country reset, giữ giá trị bộ lọc số trong bảng `Bộ lọc` nhưng chỉ kích hoạt tìm kiếm lại khi người dùng chủ động gõ hoặc sửa bộ lọc (không tự pop dropdown sau reset).
- **Bằng chứng**: [functional-report.json:138-145](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/functional-report.json#L138-L145), [fe07-after-reset-1366x768.png](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/output/playwright/ecom-retest/neon-round2/functional/screenshots/fe07-after-reset-1366x768.png).

---

### [R2-T-01 & R2-T-02 — Độ ổn định test E2E (không phải lỗi sản phẩm, không đạt giả nhưng dễ flaky/thiếu nhánh)]

1. **`R2-T-01` ([tests/e2e/ecom-map-retest.spec.ts:234-246](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/tests/e2e/ecom-map-retest.spec.ts#L234-L246))**: Sau khi bấm `.province-row` (`Đà Nẵng`) và `.workspace-compare`, test chưa chờ profile Đà Nẵng (`Chi tiết nguồn` thứ 2 trong `.selected-place-summary`) và `RegionPanel` mount xong trước khi duyệt `.layer-legend-details > summary.all()`. Nên chờ `await expect(page.locator(".layer-legend-details > summary")).toHaveCount(2)` và vùng so sánh hiển thị trước khi mở cả hai `Chi tiết nguồn` và đo `copyHit` (đồng thời nên thêm assertion không có khoảng trống bất thường giữa `.map-stage-body` và `.stage-controls-slot`).
2. **`R2-T-02` ([tests/e2e/ecom-modules.spec.ts:63-102](file:///D:/T3-Worktrees/TMDT/t3-1db2a2b2-501ae6bb33dd8ea7/tests/e2e/ecom-modules.spec.ts#L63-L102))**: Sau khi bấm `"Tới Bảng so sánh"` (cuộn mượt `behavior: "smooth"`), test đo ngay `elementFromPoint` trên `nav.decision-steps` trước khi cuộn kết thúc, gây fail chập chờn `Expected "#sector-title", Received null` (tái hiện 1/1 trong lượt 27 ca của Neon). Nên dùng `expect.poll` đợi `nav.decision-steps` đạt vị trí sticky bên dưới header trước khi kiểm hit-test 5 nút.

---

## R2.6. Nhận xét về tinh gọn, phân biệt môi trường và các điểm còn cần xác nhận

- **Đánh giá các hạng mục tinh gọn đã làm sau N1**:
  - `/customer-research` rỗng chỉ còn đúng 1 nút đặt lại bộ lọc, không render khối AI (`research-ai count=0`); bảng MIS cố định cột tỉnh khi cuộn ngang (`position: sticky`, `|offset| <= 2px`), nút xóa bản ghi thiết bị tách màu danger và có `confirm` (từ chối dialog giữ nguyên dữ liệu) — **Đạt** (`ecom-cleanup.spec.ts` 2/2 PASS).
  - `/investor-guide` ẩn `Thời gian còn lại dự kiến` khi `completed = 0`, chỉ hiện khi `completed > 0`; khóa checkbox/track/print/reset trước hydrate (`aria-busy="true"`) — **Đạt** (`ecom-cleanup.spec.ts` 2/2 PASS + ảnh PDF `render-vi-retail-closed-p1.png`).
  - Các đề xuất tinh gọn còn lại thuộc quyết định sản phẩm (bỏ slider bản đồ, đổi tên PostGIS, dời presenter guide trên `/decision`, thu gọn form hỗ trợ…) được ghi nhận đúng ranh giới trong `docs/qa/ecom-desktop-retest.md`, không làm thay đổi số liệu hay nghiệp vụ.
- **Phân biệt rõ lỗi môi trường dev / không có DB với lỗi sản phẩm**:
  - **Không phải lỗi sản phẩm**: 50 unit test live-DB bị `skip` (không tính đạt); `/api/fx?period=2025` trả 503 do không có PostgreSQL; `INQUIRY_PRIVACY_*` dùng nhánh chưa công bố ở môi trường cục bộ; tính tuyến/Valhalla, AI thật, gửi email/hỗ trợ thật chưa kiểm chứng trên hạ tầng thật.
  - **Lỗi sản phẩm thật cần sửa trước demo**: `R2-P2-01` (khoảng trống 850–930 px và nhảy bố cục khi mở `RegionPanel` trên `/`), cùng quirk nhỏ `R2-P3-01` (`GeoSearch` tự tìm lại sau reset nếu đang giữ bộ lọc số).

---

## R2.7. Phụ lục bằng chứng Vòng 2 (`output/playwright/ecom-retest/neon-round2/`)

- Xác minh bản khóa read-only: `verify_freeze.py`, `freeze-before.json`, `freeze-after.json`.
- Kiểm tra tĩnh & unit: `checks-summary.json`, `check-lint.log`, `check-format.log`, `check-i18n.log`, `check-typecheck.log`, `check-gitdiff.log`, `check-unit.log`.
- SSR quyền riêng tư `FE-16`: `test_privacy_ssr.tsx`, `privacy-ssr-results.json`.
- Điều tra `copy-hit` (`R2-P2-01`): `investigate_copy_hit.py`, `copy-hit-investigation/investigation.json`, `normal_vi_1920_{immediate,after_settle,all_open}.png`, `delayed_profile_vi_1920_*.png`.
- Bộ 27 ca E2E Playwright desktop (`workers=1`): `pw-e2e/run.log`, `pw-e2e/results/**`.
- Ma trận 64 tổ hợp + Probe nền thật OpenFreeMap: `run_matrix_64.py`, `matrix64/results.json`, `matrix64/screenshots/*.png`.
- Kiểm chứng chức năng chuyên sâu + 24 PDF A4 thật + ảnh render PNG: `run_functional_and_pdfs.py`, `capture_fe09.py`, `functional/functional-report.json`, `functional/screenshots/*.png`, `pdfs/fe06-*.pdf` (24 tệp) và `pdfs/render-*.png`.



---

# Báo cáo Review & Kiểm thử Độc lập ECOM trên Desktop — Vòng 3 (Gemini 4 Neon High)

- **Ngày kiểm thử**: 2026-12-13
- **Model yêu cầu & thực thi**: Yêu cầu **Gemini 4 Neon High** (`gemini-4-neon`, Antigravity harness trong T3 Code, thực thi **Gemini 4 Neon (High)**).
- **Vai trò & ranh giới**: Reviewer & kiểm thử độc lập Vòng 3 — tự thực thi trực tiếp, không tạo agent con, **không sửa mã sản phẩm, cấu hình hay test chấm**, không reset/stash/clean/commit/push/PR/deploy. Chỉ ghi bằng chứng mới vào `output/playwright/ecom-retest/neon-round3/` và nối tiếp báo cáo Vòng 3 vào cuối tệp này (bảo toàn nguyên vẹn Vòng 1 và Vòng 2).
- **Xác minh bản khóa (read-only) trước và sau kiểm thử**:
  - Nhánh: `t3/desktop-ecom-audit-fixes`, HEAD: `aab7214f728726745c7550c1ed801bc14ad861d1` (cùng các thay đổi chưa commit của Đợt 1 + Đợt sửa FE + bản vá hậu N1 + 4 tệp sửa hậu N2).
  - Bản khóa đối chiếu: [fix-round4/freeze/source.json](../../output/playwright/ecom-retest/fix-round4/freeze/source.json).
  - SHA256 tổng kỳ vọng & thực tế (trước và sau): `404ba345965b16c35ee9ccf120d3fa4dabd542836610a47ce477c14e6f1eb7b6` (**593/593 tệp khớp tuyệt đối**, `missing: []`, `added: []`, `changed: []`).
  - Đối chiếu độc lập với bản khóa Vòng 2 (`61331a7f984aec7d73cf3e0178413b07aede6c40f841e0306a6e96e588a993d2`): xác nhận **chỉ đúng 4 tệp thay đổi**, `added: []`, `removed: []`:
    1. [src/app/styles/map.css](../../src/app/styles/map.css#L1356-L1368)
    2. [src/features/search/GeoSearch.tsx](../../src/features/search/GeoSearch.tsx#L48-L61)
    3. [tests/e2e/ecom-map-retest.spec.ts](../../tests/e2e/ecom-map-retest.spec.ts#L7-L71)
    4. [tests/e2e/ecom-modules.spec.ts](../../tests/e2e/ecom-modules.spec.ts#L47-L193)
  - Audit gốc (`docs/qa/2026-12-13-ecom-audit.md`) + 18 ảnh trong `output/playwright/audit-desktop/`: **19/19 khớp `baseline/import.sha256`** cả trước và sau review.
  - Bằng chứng hash: [verify_freeze.py](../../output/playwright/ecom-retest/neon-round3/verify_freeze.py), [freeze-before.json](../../output/playwright/ecom-retest/neon-round3/freeze-before.json), [freeze-after.json](../../output/playwright/ecom-retest/neon-round3/freeze-after.json).
- **Môi trường kiểm thử**:
  - Máy chủ Node Next dev tại `http://127.0.0.1:3147` (PID `1548`, duy trì ổn định suốt Vòng 3, không cần khởi động lại), `ECOM_LOCAL_DEMO_CATALOG=1`, `NEXT_TELEMETRY_DISABLED=1`, không có `DATABASE_URL`/`RUN_DB_TESTS`.
  - Xác nhận sẵn sàng trực tiếp trước thử: `GET /` (200, `48.163` bytes), `GET /api/map/provinces` (200, `1.967.893` bytes), `GET /api/map/layers` (200, `98.343` bytes).
  - Trình duyệt: Playwright Chromium Headless Shell (`chromium_headless_shell-1255`, SwiftShader ANGLE), chạy tuần tự `workers=1` không song song trình duyệt, chỉ desktop zoom 100% (`1366x768`, `1280x720`, `1440x900`, `1920x1080`, VI/EN).
  - Không ghi dữ liệu thật, không gửi email/hỗ trợ/AI thật; không dùng kết quả tự chạy của parent thay cho kết luận review độc lập.
- **Thư mục bằng chứng Vòng 3**: `output/playwright/ecom-retest/neon-round3/`

---

## R3.1. Phán quyết Nghiệm thu Demo Desktop

- **Phán quyết cuối cùng**: **ĐẠT — ĐỦ ĐIỀU KIỆN DEMO TRÊN DESKTOP** *(trong phạm vi bản cục bộ `ECOM_LOCAL_DEMO_CATALOG=1`, trình duyệt Chromium desktop zoom 100% ở `1366x768`, `1280x720`, `1440x900`, `1920x1080`, VI/EN và các giới hạn môi trường ghi rõ ở mục R3.6; chưa triển khai thực tế)*.
- **Tóm tắt lý do chốt đạt**:
  - Cả **4/4 vấn đề Vòng 2** (`R2-P2-01`, `R2-P3-01`, `R2-T-01`, `R2-T-02`) đều đã được khắc phục thực chất bằng bản sửa tối giản, sạch và được Neon Vòng 3 kiểm chứng độc lập cả trên mã nguồn, E2E, kịch bản stress-test (trì hoãn chunk `RegionPanel`, trì hoãn/hủy request tìm kiếm) lẫn ảnh chụp thực tế.
  - **Không còn lỗi chặn P1/P2** và không phát hiện hồi quy mới hay biểu hiện test đạt giả (không giảm assertion, không `force: true`, không tắt smooth scrolling hay `reducedMotion`, không lọc bỏ console warning).
  - Toàn bộ **31/31 mã gốc** (`16/16 FE`, `14/14 hồi quy 01–14` và `SYNC-01`) đều **Đạt**, tách rõ phần kiểm thử mới tại Vòng 3 và phần tái sử dụng có căn cứ hash từ Vòng 2.

---

## R3.2. Phản biện & Xác minh Độc lập 4 Phát hiện Vòng 2

| Mã | Mức / Loại | Đánh giá mã nguồn & diff | Kiểm chứng độc lập Vòng 3 | Phán quyết Vòng 3 |
|---|---|---|---|---|
| **R2-P2-01** | P2 sản phẩm (`map.css`) | Đổi đúng 1 dòng tại [map.css:1360](../../src/app/styles/map.css#L1360): `grid-template-rows: auto auto max-content minmax(auto, 1fr) auto;` (kết hợp `.stage-controls-slot { align-self: start; }` dòng 1440). Khi `.workspace-panel` (`rail`, span hàng 3–4) nở cao lúc `RegionPanel` mount, track `minmax(auto, 1fr)` ở hàng 4 hấp thụ toàn bộ phần dư thay vì kéo giãn hàng 3 (`max-content`). Không đụng kích thước canvas hay `FE-07`. | **Stress-test trì hoãn chunk `RegionPanel` 1,5s** ([deep-report.json:2-249](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L2-L249)): khi chunk `RegionPanel` mount xong (cao `1.744–2.217 px`) mà **không cuộn lại**, độ giật do mount **`mountOnlyShiftPx = 0,0 px`** ở cả `vi 1920x1080`, `vi 1366x768` và `en 1366x768` *(lưu ý nhỏ ở `vi 1366x768`: bản thân nút `.workspace-compare` đổi nhãn khi bấm làm `.workspace-search` tăng 1 dòng `+9,69 px` ngay lúc bấm — trước khi chunk mount — còn lúc `RegionPanel` mount dịch chuyển `0,0 px`, nút sao chép vẫn trong viewport và `copyHit.hit = true`)*. Đo đủ **8/8 tổ hợp** (`vi/en × 4 cỡ`, nguồn đóng và mở đủ cả 2 `Chi tiết nguồn` xác nhận `open: true`): `sourcesClosedGap = 16 px`, `bothOpenGap = 16 px` (so với `850,8–931,6 px` trước sửa), `overlapLegend = false`, `overlapCanvas = false`, `overflowX = false`, `copyHit.hit = true`, `clipboard` có `province=`. Soi ảnh [r2-p2-cold-region-vi-1920x1080.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/r2-p2-cold-region-vi-1920x1080.png), [r2-p2-cold-region-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/r2-p2-cold-region-vi-1366x768.png) và [sources-and-copy.png](../../output/playwright/ecom-retest/neon-round3/pw-e2e/results-13/ecom-map-retest-desktop-ma-11a29--source-sharing-vi-1366x768/sources-and-copy.png): không còn khoảng trắng hay cắt canvas/credit. | **Đạt (Đã khắc phục triệt để)** |
| **R2-P3-01** | P3 sản phẩm (`GeoSearch.tsx`) | Trong effect `resetVersion` ([GeoSearch.tsx:48-61](../../src/features/search/GeoSearch.tsx#L48-L61)): đặt `setSelected("")` (query rỗng đã dismiss) thay vì `null`, xóa `setFilterMeta(null)`, vẫn giữ nguyên `indicator`/`minVal`/`maxVal`/`period`/`quality`, hủy request đang chạy bằng `selection.current?.abort()`. Mọi control tìm kiếm/bộ lọc (`#geo-search-input`, `level`, `indicator`, `minVal`, `maxVal`, `period`, `quality`, `clearFilters`) đều gọi `setSelected(null)` khi thay đổi nên tìm lại bình thường. | Kiểm chứng đủ **7 nhánh** ở cả **VI và EN** ([deep-report.json:444-529](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L444-L529)): (1) lọc số không tên ban đầu `POP_AVG >= 500000` trả đúng **34** tỉnh (hồi quy 04 nguyên vẹn); (2) đổi ngưỡng `3M → 16`, `2M → 20`; (3) khoảng không hợp lệ `min > max` gửi **0** request, hiện đúng cảnh báo, `0` kết quả; (4) nhấn `Escape` đóng sạch bảng lọc và kết quả, trả focus về `#geo-search-input`, không chọn nhầm tỉnh; (5) bấm `Toàn bản đồ Việt Nam` / `Full Vietnam map` quan sát **650 ms** (> 2,6 chu kỳ debounce 250ms): **0** request mới, `0` kết quả, `status = ""`, `filterMeta = 0`, mở lại bộ lọc vẫn giữ `min = "500000"`, đổi thành `1000000` tìm lại ngay (**30** kết quả — [r2-p3-resumed-vi.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/r2-p3-resumed-vi.png)); (6) reset khi đang có `/api/geographies` chạy chậm 1,2s: hủy request thật (`abortedReqsCount = 1`), sau 1,5s vẫn `0` kết quả và `status = ""`; (7) reset khi đang có khoảng không hợp lệ (`min > max`): `0` request, `0` kết quả, giữ thông báo khoảng không hợp lệ tương ứng với ngưỡng đang bảo lưu (nhất quán, không lỗi). | **Đạt (Đã khắc phục triệt để)** |
| **R2-T-01** | Race test (`ecom-map-retest.spec.ts`) | Bổ sung chờ đủ 2 summary nguồn (`toHaveCount(2)`) và `.region-panel` hiển thị trước khi mở cả 2 nguồn và đo; thêm phép đo thực chất `controlsGap` trong `[0, 32]` (đã fail đỏ ở `931,625 px` trên CSS cũ tại [grid-before.log](../../output/playwright/ecom-retest/fix-round4/grid-before.log)), giữ nguyên hit-test tâm nút, click thường (không `force`) và đọc clipboard thật. | Tự chạy độc lập toàn tệp 11/11 ca **PASS** ([pw-e2e/run.log](../../output/playwright/ecom-retest/neon-round3/pw-e2e/run.log)); 8/8 `region-layout.json` tự sinh đều ghi nhận `controlsGap = 16 px`. Không có dấu hiệu đạt giả. | **Đạt (Khẳng định không đạt giả)** |
| **R2-T-02** | Race test (`ecom-modules.spec.ts`) | Mở rộng `FE-01` chạy đủ cả **VI và EN**, bổ sung `expect.poll` đợi `nav.decision-steps` vào đúng vị trí sticky dưới `header.site-header` (`stepsBox.y >= headerBottom - 1 && <= headerBottom + 16`) trước khi đo hit-test, giữ nguyên cuộn mượt thật (không `reducedMotion`, không tắt smooth scrolling), giữ đủ hit-test 5 liên kết, 9 lượt click xuôi/ngược, hit-test tiêu đề đích, `Tab`/`Shift+Tab`+`Enter` và vòng 4 kích thước desktop. Nếu lỗi FE-01 tái phát (`top < headerBottom`), cả `poll` lẫn hit-test đều sẽ thất bại. | Tự chạy độc lập `FE-01` VI & EN: **2/2 PASS** ([pw-e2e/run.log](../../output/playwright/ecom-retest/neon-round3/pw-e2e/run.log)), đồng thời tự đo độc lập tại [deep-report.json:658-727](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L658-L727) (`headerBottom = 97,2`, `stepsTop = 106,0`, `allLinksHit = true` cả VI & EN; ảnh [fe01-decision-steps-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe01-decision-steps-vi-1366x768.png), [fe01-decision-steps-en-1366x768.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe01-decision-steps-en-1366x768.png)). | **Đạt (Khẳng định không đạt giả)** |

---

## R3.3. Tổng hợp Lệnh Kiểm thử Độc lập Đã Tự Thực thi (Vòng 3)

| Hạng mục / Lệnh | Đạt | Lỗi | Bỏ qua | Phân loại & Bằng chứng Vòng 3 |
|---|---:|---:|---:|---|
| `bun run lint` | 580 files | 0 | 0 | **Đạt** (0 warning/info, 1,22s) — [check-lint.log](../../output/playwright/ecom-retest/neon-round3/check-lint.log) |
| `bun run format:check` | 579 files | 0 | 0 | **Đạt** (0,72s) — [check-format.log](../../output/playwright/ecom-retest/neon-round3/check-format.log) |
| `bun run i18n:check` | 0 problems | 0 | 0 | **Đạt** (0,11s) — [check-i18n.log](../../output/playwright/ecom-retest/neon-round3/check-i18n.log) |
| `bun run typecheck` | exit 0 | 0 | 0 | **Đạt** (5,62s) — [check-typecheck.log](../../output/playwright/ecom-retest/neon-round3/check-typecheck.log) |
| `git diff --check` | exit 0 | 0 | 0 | **Đạt** (0,10s) — [check-gitdiff.log](../../output/playwright/ecom-retest/neon-round3/check-gitdiff.log) |
| `bun run test` (chạy tách khỏi browser, 190 tệp, 20.553 `expect()`) | **719** | **0** | **50** *(live-DB)* | **Đạt** (5,69s; 50 bài live-DB bị skip do không có PostgreSQL, **không tính skip là đạt**) — [check-unit.log](../../output/playwright/ecom-retest/neon-round3/check-unit.log), [checks-summary.json](../../output/playwright/ecom-retest/neon-round3/checks-summary.json) |
| 15 ca E2E desktop chịu ảnh hưởng (`workers=1`, Chromium 1255): `ecom-map-retest.spec.ts` (11), `ecom-modules.spec.ts --grep "FE-01:"` (2), `map-workspace-layout.spec.ts:52` (1), `searchable-select.spec.ts:150` (1) | **15** | **0** | **0** | **Đạt 15/15** (~5 phút, exit 0; 8/8 `region-layout.json` có `controlsGap = 16 px`) — [pw-e2e/run.log](../../output/playwright/ecom-retest/neon-round3/pw-e2e/run.log), [pw-e2e/summary.json](../../output/playwright/ecom-retest/neon-round3/pw-e2e/summary.json) |
| Ma trận mở trang 64 tổ hợp độc lập (`8 routes × 4 desktop × VI/EN`, `caret="initial"`, không lọc console warning) + Probe nền thật | **64/64** *(phạm vi sản phẩm; 1 ô đầu có 4 notice GL driver SwiftShader)* | **0 lỗi sản phẩm** | **0** | **64/64** HTTP 200, `overflowX = false`, 0 pageerror, 0 unexpected console error, **0 hydration warning** (kể cả 8/8 `/inquiries/status` và 8/8 `/investor-guide`), 8/8 `/` `ready + painted + 0 hidden OSM + stage/credit <= vh`; ô đầu `/ vi 1366x768` ghi nhận nguyên bản 4 cảnh báo driver phần mềm SwiftShader (`GL Driver Message: GPU stall due to ReadPixels`, không phải lỗi sản phẩm/hydration). Probe nền thật OpenFreeMap **Đạt** (`basemapProvider = "openfreemap"`, `stageBottom = 751,39 <= 768`, `creditBottom = 742,39 <= 768`, 0 console error/warning) — [matrix64/results.json](../../output/playwright/ecom-retest/neon-round3/matrix64/results.json), [run_matrix_64.py](../../output/playwright/ecom-retest/neon-round3/run_matrix_64.py) |
| Kịch bản kiểm tra sâu `R2-P2-01` (cold `RegionPanel`), `R2-P3-01` (7 nhánh VI/EN), diễn tập checklist bản đồ & `FE-01` VI/EN | **Toàn bộ tiêu chí Đạt** | **0** | **0** | [run_deep_scenarios.py](../../output/playwright/ecom-retest/neon-round3/run_deep_scenarios.py), [deep-report.json](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json), ảnh `deep/screenshots/*.png` |

---

## R3.4. Bảng Kết luận Độc lập Đủ 31 Mã Gốc (Tách biệt 16 FE, 14 Hồi quy `01–14` và `SYNC-01`)

> **Quy tắc tái sử dụng bằng chứng Vòng 2**: Đối chiếu SHA256 giữa bản khóa Vòng 2 (`61331a7f...`) và Vòng 3 (`404ba345...`) khẳng định **589/593 tệp không đổi**, bao gồm toàn bộ mã nguồn `guide`, `customer-research`, `decision`, `site-visit`, `privacy`, `dictionaries`, `shared header`, `repository/data`. Mọi hạng mục thuộc map/search/CSS/FE-01 đã được **chạy mới độc lập hoàn toàn ở Vòng 3**; các phần tương tác sâu của module không thay đổi (như 24 PDF A4 thật, SSR quyền riêng tư 6/6, SYNC-01 mock 0/1/25/26) được **tái sử dụng có đối chiếu hash từ bằng chứng độc lập Vòng 2 của chính Neon** (không dùng kết quả chạy của parent), kèm mở trang mới trên ma trận 64 tổ hợp và unit test mới 719/50/0 ở Vòng 3.

### A. 16 lỗi FE (`FE-01`..`FE-16`)

| Mã | Mức audit | Kết luận Vòng 3 | Nguồn bằng chứng (Mới V3 / Tái dùng N2) & Lý do phạm vi | Bằng chứng |
|---|---|---|---|---|
| **FE-01** | P1 | **Đạt** | **Mới V3** (do sửa `ecom-modules.spec.ts`): chạy mới `FE-01` VI & EN **2/2 PASS** + tự kiểm độc lập `headerBottom = 97,2`, `stepsTop = 106,0`, 5/5 nút hit đúng `href`, cuộn mượt thật, chuột 2 chiều + bàn phím + 4 cỡ desktop. | [pw-e2e/run.log](../../output/playwright/ecom-retest/neon-round3/pw-e2e/run.log), [deep-report.json](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L658-L727), [fe01-vi](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe01-decision-steps-vi-1366x768.png), [fe01-en](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe01-decision-steps-en-1366x768.png) |
| **FE-02** | P1 | **Đạt** | **Mới V3**: diễn tập lại luồng Dân số 2022 → TMĐT → đang `Chạy` chuyển sang Đầu tư (FDI) & Lao động: dừng chạy, hiện `"Chỉ có dữ liệu 2025"`, `ticks = 0`, `playBtns = 0`. | [deep-report.json](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L598-L611), [fe09-fdi](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe09-fdi-needs-legend-1366x768.png) |
| **FE-03** | P1 | **Đạt** | **Mới V3**: sao chép thật `TMĐT 2022 + min=10` → mở context mới & F5 giữ đúng lớp, năm 2022, hồi tố `-26,9% so với 2025`, `min=10`; URL sai (`year=2099&layer=invalid-garbage`) fallback Dân số 2025; URL cũ không năm (`layer=ecom-derived::ECOM_PENETRATION`) mặc định 2025; `searchable-select.spec.ts:150` (UUID local demo) **PASS**. | [deep-report.json](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L578-L597), [pw-e2e/run.log](../../output/playwright/ecom-retest/neon-round3/pw-e2e/run.log) |
| **FE-04** | P1 | **Đạt** *(đã xóa hồi quy `R2-P2-01`)* | **Mới V3** (do sửa `map.css` & `ecom-map-retest.spec.ts`): 8/8 tổ hợp mở đủ 2 `Chi tiết nguồn` + `RegionPanel`: nguồn không đè nút sao chép, `controlsGap = 16 px`, `mountOnlyShiftPx = 0,0 px` khi chunk lạnh mount, `copyHit = true`, clipboard có `province=`. | [deep-report.json](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L2-L443), [r2-p2-cold-vi-1920](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/r2-p2-cold-region-vi-1920x1080.png), [pw-e2e/run.log](../../output/playwright/ecom-retest/neon-round3/pw-e2e/run.log) |
| **FE-05** | P1 | **Đạt** *(đã xóa quirk `R2-P3-01`)* | **Mới V3** (do sửa `GeoSearch.tsx`): lọc số không tên (`34`/`16`/`20`), invalid range (`0` req), `Escape` đóng sạch trả focus không chọn tỉnh, country reset không tự tìm lại qua 650ms (`0` req), hủy pending request đang chạy, đổi ngưỡng tiếp tục tìm (`30`). | [deep-report.json](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L444-L529), [r2-p3-resumed-vi](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/r2-p3-resumed-vi.png), [pw-e2e/run.log](../../output/playwright/ecom-retest/neon-round3/pw-e2e/run.log) |
| **FE-06** | P1 | **Đạt** | **Tái dùng N2 + mở trang mới V3**: hash toàn bộ `src/features/guide/**` & `src/app/investor-guide/**` không đổi so với N2; tái dùng 24/24 PDF A4 thật (4 dự án × VI/EN × đóng/mở/hỗn hợp khớp text 100%, khôi phục `<details>`, 0 rò điều hướng) từ N2 + xác nhận mới 8/8 `/investor-guide` sạch (0 hydration warning) ở ma trận V3. | N2: `neon-round2/pdfs/*`, `neon-round2/functional/functional-report.json`; V3: [matrix64/results.json](../../output/playwright/ecom-retest/neon-round3/matrix64/results.json), [investor-guide-vi](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/investor-guide-vi-1366x768.png) |
| **FE-07** | P2 audit / P1 N1 | **Đạt** | **Mới V3** (do sửa `map.css`): 8/8 ảnh `/` (VI/EN × 4 cỡ) + probe nền thật OpenFreeMap + chuỗi resize `1366→1280→1440→1920→1366` + reset `Toàn bản đồ Việt Nam` + `map-workspace-layout.spec.ts:52` **PASS** đều hiển thị trọn Việt Nam (cực Bắc đến Mũi Cà Mau) & thanh ghi nguồn trong viewport (`stageBottom <= vh`, `creditBottom <= vh`, `hiddenOsmCount = 0`). | [matrix64/results.json](../../output/playwright/ecom-retest/neon-round3/matrix64/results.json), [home-vi-1366](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/home-vi-1366x768.png), [probe-vi-1366](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/real-basemap-probe-vi-1366x768.png), [deep-report.json](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L531-L577) |
| **FE-08** | P2 | **Đạt** | **Mới V3** (do sửa `map.css`): Đà Nẵng mở đủ `98/98` phường/xã trên đủ 4 kích thước (`1366/1280/1440/1920`), `popoverRight < innerWidth`, `overflowX = false`, chọn được mục cuối `Xã Tam Mỹ`. | [deep-report.json](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L612-L654), [fe08-ward](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe08-ward-picker-1366x768.png) |
| **FE-09** | P2 | **Đạt** | **Mới V3**: bật `Nhu cầu khách hàng` trên FDI hiện đủ chú giải (`< 65%`, `65% – < 75%`, `≥ 75%`, ghi chú cỡ mẫu, `Khảo sát khách hàng · Có dữ liệu mẫu`); tắt lớp chú giải biến mất (`needsOffCount = 0`). | [deep-report.json](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L604-L605), [fe09-fdi](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe09-fdi-needs-legend-1366x768.png) |
| **FE-10** | P2 | **Đạt** | **Tái dùng N2 + mở trang mới V3**: hash `src/features/customer-research/**` không đổi; tái dùng E2E `ecom-modules` #20 (N2) đo 4 thẻ KPI phủ 100% khung ở 4 cỡ + xác nhận trực quan mới trên [customer-research-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/customer-research-vi-1366x768.png) và 8/8 ma trận V3. | N2: `neon-round2/pw-e2e/run.log`; V3: [matrix64/results.json](../../output/playwright/ecom-retest/neon-round3/matrix64/results.json), [customer-research-vi](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/customer-research-vi-1366x768.png) |
| **FE-11** | P2 | **Đạt** | **Mới V3 (bản đồ + unit + ảnh research) + Tái dùng N2 (E2E research)**: bản đồ V3 giữ định dạng VI `-26,9% so với 2025`, `2.856.383`, ảnh `/customer-research` V3 ghi `715`, `71,6%`, `7 tỉnh · 12 phường/xã`; unit V3 `719/50/0` PASS; hash `customer-research` & `decision` không đổi từ N2. | V3: [deep-report.json](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L581), [customer-research-vi](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/customer-research-vi-1366x768.png), [check-unit.log](../../output/playwright/ecom-retest/neon-round3/check-unit.log); N2: `neon-round2/pw-e2e/run.log` |
| **FE-12** | P2 | **Đạt** | **Tái dùng N2 + mở trang mới V3**: hash `src/features/decision/**` không đổi so với N2; tái dùng `ecom-modules` #17 + `ecom-hydration` #3/#5 (N2) + xác nhận mới 8/8 `/decision` (0 lỗi, 0 overflow, ghi chú phạm vi ngành hiển thị) ở V3. | N2: `neon-round2/pw-e2e/run.log`; V3: [matrix64/results.json](../../output/playwright/ecom-retest/neon-round3/matrix64/results.json), [decision-vi](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/decision-vi-1366x768.png) |
| **FE-13** | P2 | **Đạt** | **Tái dùng N2 + xác nhận mới V3 (unit + ảnh VI/EN `/decision`)**: hash `ProvinceComparisonCharts.tsx` & `decision-charts.ts` không đổi; ảnh mới [fe01-vi](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe01-decision-steps-vi-1366x768.png) và [fe01-en](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe01-decision-steps-en-1366x768.png) cho thấy bảng và biểu đồ khớp ngôn ngữ/đơn vị, kết hợp `bun run test` V3 và `ecom-modules` #17 (N2). | V3: [fe01-vi](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe01-decision-steps-vi-1366x768.png), [fe01-en](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe01-decision-steps-en-1366x768.png), [check-unit.log](../../output/playwright/ecom-retest/neon-round3/check-unit.log); N2: `neon-round2/pw-e2e/run.log` |
| **FE-14** | P2 | **Đạt** | **Tái dùng N2 + mở trang mới V3**: hash `src/features/site-visit/**` không đổi; tái dùng `ecom-modules` #23/#24 (N2) + xác nhận mới 8/8 `/site-visit` đạt ở ma trận V3 (`data-map-status="ready"`, 0 lỗi, 0 overflow). | N2: `neon-round2/pw-e2e/run.log`; V3: [matrix64/results.json](../../output/playwright/ecom-retest/neon-round3/matrix64/results.json) |
| **FE-15** | P2 | **Đạt** *(phạm vi UI/nội dung có sẵn; không thay thẩm định pháp lý)* | **Tái dùng N2 + mở trang mới V3**: hash `src/features/guide/**` không đổi; tái dùng `ecom-modules` #18, `ecom-cleanup` #1/#2 và 24 PDF (N2) + xác nhận mới 8/8 `/investor-guide` sạch (0 hydration warning) ở ma trận V3. | N2: `neon-round2/pw-e2e/run.log`, `neon-round2/pdfs/*`; V3: [matrix64/results.json](../../output/playwright/ecom-retest/neon-round3/matrix64/results.json) |
| **FE-16** | P2 | **Đạt** *(3 nhánh trống / `.test` / hợp lệ giả lập; cần cấu hình email thật khi deploy)* | **Tái dùng N2 + mở trang mới V3 + unit V3**: hash `src/app/privacy/inquiries/page.tsx` không đổi; tái dùng SSR cô lập 6/6 (`privacy-ssr-results.json`, N2) & `ecom-modules` #25 (N2) + xác nhận mới 8/8 `/privacy/inquiries` (0 `.test`, banner chuẩn) & `bun run test` V3. | N2: `neon-round2/privacy-ssr-results.json`; V3: [matrix64/results.json](../../output/playwright/ecom-retest/neon-round3/matrix64/results.json), [privacy-vi](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/privacy-inquiries-vi-1366x768.png) |

### B. 14 mã hồi quy Đợt 1 (`01–14`)

| Mã | Mức | Kết luận Vòng 3 | Nguồn bằng chứng (Mới V3 / Tái dùng N2) & Lý do |
|---|---|---|---|
| **01** | P1 | **Đạt** | **Mới V3 (unit + ma trận)** + **Tái dùng N2 (E2E research)**: `src/features/customer-research/**` không đổi hash; unit `customer-research-summary.test.ts` V3 PASS + N2 `ecom-modules` #20 & `ecom-hydration` #4/#6 (`Hà Nội` `201` / `70,3%` khớp KPI & biểu đồ). |
| **02** | P1 | **Đạt** | **Mới V3**: `bun run test` V3 PASS (`customer-research-repository.test.ts` & `summary`, 0 fail). |
| **03** | P1 | **Đạt** | **Mới V3**: Đà Nẵng `98/98` phường/xã và chọn mục cuối `Xã Tam Mỹ` trên 4 cỡ desktop ([deep-report.json:612-654](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L612-L654)). |
| **04** | P1 | **Đạt** | **Mới V3** (do sửa `GeoSearch.tsx`): tên trống + `POP_AVG >= 500000` trả đúng `34` tỉnh ở cả VI & EN ([deep-report.json:446,488](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L446), `ecom-map-retest.spec.ts` #1/#2 PASS). |
| **05** | P1 | **Đạt** | **Mới V3**: mô phỏng HTTP 503 `/api/geographies/*/districts` trên Hà Nội → hiện `[role="alert"]` `"Không tải được danh sách khu vực."` → bấm `Thử lại` nạp đủ `132` phường/xã ([deep-report.json:655-656](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L655-L656)) + `ecom-map-retest.spec.ts` cold profile chunk PASS. |
| **06** | P1 | **Đạt** | **Tái dùng N2 + unit V3**: `src/features/customer-research/**` không đổi hash; tái dùng N2 `ecom-modules` #21 (POST 503 + `QuotaExceededError` giữ cảnh báo qua 5,4s) + unit V3 PASS. |
| **07** | P2 | **Đạt** | **Mới V3 (unit)** + **Tái dùng N2 (E2E)**: `customer-research` không đổi hash; unit chuẩn hóa dấu V3 PASS + N2 `ecom-modules` #20 (`ba dinh` → `86`). |
| **08** | P2 | **Đạt** | **Mới V3 (unit)** + **Tái dùng N2 (E2E)**: `customer-research` không đổi hash; unit validation V3 PASS + N2 `ecom-modules` #20 (chặn tổng 60%, mẫu 1.000.001). |
| **09** | P2 | **Đạt** | **Tái dùng N2 + ma trận V3**: `customer-research` không đổi hash; tái dùng N2 `ecom-modules` #20 (Arrow/Home/End, ẩn filter khi nhập, giữ nháp qua MIS quay lại). |
| **10** | P2 | **Đạt** | **Mới V3**: `searchable-select.spec.ts:150` PASS, 4/4 cỡ EN `/` không lẫn chuỗi VI ([home-en-1280](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/home-en-1280x720.png)), `ecom-map-retest` EN (reset + ward + sources + copy) PASS, `Escape` đóng popover trên 4 cỡ ([deep-report.json:612-654](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L612-L654)). |
| **11** | P2 | **Đạt** | **Mới V3 (unit)** + **Tái dùng N2/N1**: `SiteHeader.tsx` & `site-visit/loading.tsx` không đổi hash; `bun run test` V3 (`public-copy-guard`) PASS + N2 `ecom-modules` #23 (`a.skip-link` → `#site-visit-main`). |
| **12** | P2 | **Đạt** | **Mới V3 (`FE-01` VI/EN chờ `sectorSelect` enabled sau hydrate)** + **Tái dùng N2**: `RetailScenario.tsx` không đổi hash; `FE-01` V3 PASS + N2 `ecom-hydration` #3/#5 & `ecom-modules` #17 PASS. |
| **13** | P2 | **Đạt** | **Mới V3**: `bun run test` V3 (`local-bundle.test.ts`) PASS + lọc số `34`/`16`/`20`/`30` trên local demo catalog ([deep-report.json:446-528](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json#L446-L528)). |
| **14** | P2 | **Đạt** | **Mới V3 (unit + ma trận 8/8 `/privacy/inquiries`)** + **Tái dùng N2 (SSR 6/6)**: `privacy/inquiries/page.tsx` không đổi hash; không rò `.test`. |

### C. Hạng mục `SYNC-01` (Tách riêng)

| Mã | Mức | Kết luận Vòng 3 | Nguồn bằng chứng (Mới V3 / Tái dùng N2) & Giới hạn |
|---|---|---|---|
| **SYNC-01** | Rủi ro audit | **Đạt** *(client & API giả lập; chưa chạy trên live PostgreSQL)* | **Tái dùng N2 + unit V3**: toàn bộ mã `src/features/customer-research/**` không đổi hash so với bản `61331a7f` đã được Neon Vòng 2 kiểm chứng trực tiếp (`ecom-modules` #22 PASS: `0/1/25/26`, chặn double-click, lỗi HTTP 503 lô 2 giữ 25 bản ghi lô 1 đã xác nhận và retry gửi đúng `["user-sync-26"]`, không lẫn `seed-`), kết hợp unit test Vòng 3 (`customer-research-repository.test.ts`) **PASS**. Không chứng nhận tranh chấp đồng thời trên máy chủ PostgreSQL thật vì không có live DB trong môi trường thử. |

---

## R3.5. Ghi nhận Trực quan, Console & Không Có Lỗi Mới

- **Ma trận 64 tổ hợp với `caret="initial"`**: Loại bỏ hoàn toàn hiện tượng Playwright tự chèn `style="caret-color: transparent"` vào input trước hydrate — **8/8 `/inquiries/status`** và **8/8 `/investor-guide`** đạt **0 cảnh báo hydration** (không lọc console warning).
- **4 cảnh báo console duy nhất trên toàn bộ 64 ô** nằm ở ô WebGL đầu tiên (`/ vi 1366x768`) là thông báo hiệu năng driver đồ họa phần mềm Chromium SwiftShader (`[.WebGL-...]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels`), không phải cảnh báo sản phẩm hay React.
- **Soi ảnh trực tiếp**: Đã kiểm tra các ảnh mới tự chụp ở Vòng 3 gồm [home-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/home-vi-1366x768.png), [home-en-1280x720.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/home-en-1280x720.png), [home-en-1440x900.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/home-en-1440x900.png), [home-en-1920x1080.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/home-en-1920x1080.png), [real-basemap-probe-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/real-basemap-probe-vi-1366x768.png), [r2-p2-cold-region-vi-1920x1080.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/r2-p2-cold-region-vi-1920x1080.png), [r2-p2-cold-region-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/r2-p2-cold-region-vi-1366x768.png), [r2-p3-resumed-vi.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/r2-p3-resumed-vi.png), [fe08-ward-picker-1366x768.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe08-ward-picker-1366x768.png), [fe09-fdi-needs-legend-1366x768.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe09-fdi-needs-legend-1366x768.png), [fe01-decision-steps-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe01-decision-steps-vi-1366x768.png), [fe01-decision-steps-en-1366x768.png](../../output/playwright/ecom-retest/neon-round3/deep/screenshots/fe01-decision-steps-en-1366x768.png), [inquiries-status-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/inquiries-status-vi-1366x768.png), [customer-research-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/customer-research-vi-1366x768.png), [decision-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/decision-vi-1366x768.png), [investor-guide-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/investor-guide-vi-1366x768.png), [privacy-inquiries-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/privacy-inquiries-vi-1366x768.png), [credits-vi-1366x768.png](../../output/playwright/ecom-retest/neon-round3/matrix64/screenshots/credits-vi-1366x768.png), cùng [sources-contact.png](../../output/playwright/ecom-retest/fix-round4/sources-contact.png) của parent và các ảnh `sources-and-copy.png` tự sinh — toàn bộ sạch, Next DevTools hiển thị `N` (0 Issue).

---

## R3.6. Giới hạn Môi trường & Phạm vi Không Xác nhận

1. **Cơ sở dữ liệu (PostgreSQL / PostGIS)**: Môi trường thử dùng `ECOM_LOCAL_DEMO_CATALOG=1`, không có `DATABASE_URL`/`RUN_DB_TESTS`. **50 unit test live-DB bị bỏ qua** (không tính là đạt), `/api/fx` trả 503 khi thiếu DB, và `SYNC-01` mới được kiểm chứng trên API giả lập phía client.
2. **Dịch vụ ngoài (Email / Hỗ trợ / AI / Định tuyến / Bản đồ nền)**: Không gửi email, yêu cầu hỗ trợ hay gọi AI thật. Trong probe nền thật, `/api/site-visit/wemap/style.json` trả HTTP 204 nên bản đồ chuyển dự phòng mượt sang **OpenFreeMap** (HTTP 200); các kịch bản chức năng stub offline nền ngoài để cô lập mạng nhưng không mock payload catalog nội bộ. Chưa kiểm chứng định tuyến Valhalla thực địa hay nhánh cấu hình `INQUIRY_PRIVACY_EMAIL` trên hạ tầng production.
3. **Thiết bị & trình duyệt**: Chỉ kiểm thử **Chromium desktop zoom 100%** ở 4 kích thước (`1366x768`, `1280x720`, `1440x900`, `1920x1080`), VI/EN. Không kiểm thử mobile/tablet, trình duyệt khác, screen reader hay triển khai thực tế.

---

## R3.7. Phụ lục Bằng chứng Độc lập Vòng 3 (`output/playwright/ecom-retest/neon-round3/`)

- Xác minh bản khóa read-only: [verify_freeze.py](../../output/playwright/ecom-retest/neon-round3/verify_freeze.py), [freeze-before.json](../../output/playwright/ecom-retest/neon-round3/freeze-before.json), [freeze-after.json](../../output/playwright/ecom-retest/neon-round3/freeze-after.json).
- Kiểm tra tĩnh & unit test: [checks-summary.json](../../output/playwright/ecom-retest/neon-round3/checks-summary.json), `check-{lint,format,i18n,typecheck,gitdiff,unit}.log`.
- 15 ca E2E desktop chịu ảnh hưởng: [pw-e2e/run.log](../../output/playwright/ecom-retest/neon-round3/pw-e2e/run.log), [pw-e2e/summary.json](../../output/playwright/ecom-retest/neon-round3/pw-e2e/summary.json), `pw-e2e/results-13/**` (8/8 `region-layout.json` = `16 px` + ảnh `initial.png`/`sources-and-copy.png`), `pw-e2e/results-fe01/**`.
- Ma trận 64 tổ hợp (`caret="initial"`) + Probe nền thật: [run_matrix_64.py](../../output/playwright/ecom-retest/neon-round3/run_matrix_64.py), [matrix64/results.json](../../output/playwright/ecom-retest/neon-round3/matrix64/results.json), 65 ảnh `matrix64/screenshots/*.png`.
- Kiểm tra sâu `R2-P2-01` / `R2-P3-01` / Checklist demo / `FE-01`: [run_deep_scenarios.py](../../output/playwright/ecom-retest/neon-round3/run_deep_scenarios.py), [deep/deep-report.json](../../output/playwright/ecom-retest/neon-round3/deep/deep-report.json), `deep/screenshots/*.png`.
