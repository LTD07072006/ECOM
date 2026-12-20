# Huế Audit PR #43 — Recheck độc lập (2f0cc49 vs 29e7acd)

- **Kết luận tổng hợp:** Các kiểm tra ban đầu dưới đây chưa phát hiện 5 lỗi tại `2f0cc49`. Các nhóm kiểm tra chuyên sâu đã sửa thiếu tên phường trên trang nghiên cứu (`cf4f915`), sai dòng nguồn OpenFreeMap (`7ce7ae9`), lời nhắc nhập lặp lại (`d5c93f2`) và hai lỗi chồng điều khiển trên máy tính bảng và điện thoại (`8803f0e`).
- **Kiểm tra sau tích hợp tại `8803f0e`:** `bun run test` đạt 2.794, bỏ qua 55 (gồm hạn mức PostgreSQL), không lỗi. Typecheck, lint, format, i18n và build đạt. Playwright chạy `tests/e2e/hue-attribution.spec.ts` và `tests/e2e/hue-mobile-vietmap-matrix.spec.ts` trên máy chủ cục bộ đạt 3/3. Ma trận dùng bản đồ mặc định nếu thiếu cấu hình VIETMAP; kết quả không xác nhận dịch vụ VIETMAP thật.
- **HEAD xác minh:** `2f0cc49dec206ff7f36512528ff9d4e9714a57d2` (`2f0cc49`, làm việc sạch trước khi ghi tài liệu này).
- **Base đối chiếu:** `29e7acdd2ea48d6141b0a600c23bdcc497c0cc85` (`29e7acd`).
- **Phạm vi:** chỉ nguồn nội bộ repo (code, `public/hue/*.geojson`, `docs/research/hue-audit-pr43-findings.md`, `DESIGN.md`, skill `impeccable` `operate.md`/`craft-floor.md`); không đọc `.env`, không gọi dịch vụ/dữ liệu ngoài, không sửa file ngoài tài liệu này.

## 1. Phương pháp tái lập

```bash
git rev-parse HEAD
git status --porcelain
git log --oneline 29e7acdd2ea48d6141b0a600c23bdcc497c0cc85..HEAD
git diff --stat 29e7acdd2ea48d6141b0a600c23bdcc497c0cc85...HEAD
bun test tests/features
bun test tests/api/hue-study-ai.test.ts
bun test tests/smoke
bun run typecheck
bun run lint
bun run format:check
bun run i18n:check
```

Đếm dữ liệu bằng script Bun đọc trực tiếp `public/hue/{wards,pois,companies,roads}.geojson` (không qua mạng). Ghi chú môi trường: worktree cô lập thiếu `node_modules`, đã symlink `node_modules` từ worktree cùng HEAD `t3-dc57a55f-ff11409f2ecdc06d` (đã gitignore) để chạy test; không có file tracked nào bị thay đổi ngoài tài liệu này.

### Ground truth dataset đã xác minh lại

| Lớp | Kết quả |
|---|---|
| `wards.geojson` | 40 features; tổng `population` = **1.432.986**; ward `19753` = Phường Phú Xuân, `population=130247`, `areaKm2=10.38`, `pcode=VNM.011.019` |
| `pois.geojson` | **2.935** tổng, **1.750** có tên, **2.930** cặp toạ độ duy nhất (5 cặp trùng toạ độ nhưng khác ID); ward `19753`: **488** tổng / **275** có tên; 2 ward 0 POI: `20179`, `20182` |
| `companies.geojson` | **970** tổng; **968** `sample:true` (951 Overture + 17 `osm-company`) đều `verification="unverified"`; 2 dòng ngoài mẫu `verification="review"`; **0** đã xác minh; 5 ward 0 công ty mẫu: `19873`, `20050`, `20071`, `20101`, `20182`; ward `19753`: **152** |
| `roads.geojson` | **30.444** đoạn; **259** `alley:true`; **27.391** không tên |

## 2. Đối chiếu acceptance theo từng slice

### P0.1 — AI ward scope
- Pure resolver `src/features/hue/hue-ai-scope.ts:57,88`: chỉ nhận `wards` (`code`/`id`) hoặc `pois`/`companies` (`properties.ward`), kiểm tra `/^\d{5}$/` + membership `collections.wards`; từ chối `roads`/`city`/mã sai; không mutate `compare`; cap nhóm so sánh còn 3 (`studyAiMaxWards`), có `mode`, `canSwitch`, `compareTruncated`.
- Nối đúng vào `HueWorkspace.tsx:432-456` (`resolvedAiScope`), `HueAiDrawer.tsx:19,54-57`, `StudyAI.tsx:209-213,366-421`: banner hiển thị tên + mã 5 số + chế độ trước khi hỏi, radio `Phường đang xem`/`Nhóm so sánh` khi có cả hai, cảnh báo cap >3, reset panel `Xem phép tính`/nguồn khi scope đổi (`StudyAI.tsx:236-242`), gắn cờ stale (`StudyAI.tsx:359-362,516-520`).
- Đối chiếu Phú Xuân: AI answer/evidence/limits đúng chuỗi `130.247 người · 488 POI, trong đó 275 có tên · 152 cơ sở thuộc mẫu (chưa xác minh)` (`study-ai-evidence.ts:657-658`; test `tests/features/hue-p0-ai-scope.test.ts:216-241`). Detail card dùng `wardPoiCounts` + copy `Cơ sở mẫu (chưa xác minh)` với cùng số liệu.
- Từ ngữ "approved/đã duyệt" đã thay bằng "sample establishments (unverified)/cơ sở thuộc mẫu (chưa xác minh)" trong `study-ai.ts`, `study-ai-evidence.ts`, `study-ai-server.ts`, `market-metrics.ts`, `hue-workspace-copy.ts`; test chặn chuỗi cũ (`hue-p0-ai-scope.test.ts:243-343`). API test consent/no-consent vẫn xanh (`tests/api/hue-study-ai.test.ts`).

### P1.2 — Denominators, evidence, zero-data wards, Customers, Heritage
- `wardPoiCounts` (`workspace-data.ts:122`) tách named/total từ lớp POI gốc; truyền `rawPois`/`totalPois` từ `HueWorkspace.tsx:1892-1895` và `StudyMap.tsx:325-326` vào `HueMap.tsx` (fallback/hover/facts), `hue-detail-panel.tsx:522-550`; `HueMapFallback` hiển thị `1.750 POI có tên / 2.935 tổng`, ward `19753` hiển thị `275 / 488`.
- `companyEvidenceTier` (`points.ts:35`) trả `verified-business=0`, `reference=968`, `review=2`, không tự xác minh `osm-company`; `PointControls.tsx` có split filter + thông báo rỗng; `HuePointTable.tsx` và `points-export.ts` thêm `source/site_type/sample/verification` (CSV fields có `site_type`, `sample`, `verification`).
- CSV giữ index 6 = `POI`/`POI (điểm)`, append `named_pois` cuối `wardScopeCsv`/`compareCsv` (`wards.ts:653-708`, `ward-analysis.ts:360-402`); test kiểm tra cả header index 6 và giá trị 488/275 (`hue-p1-denominators-evidence.test.ts:239-270`).
- `atlasCellStatus` (`atlas-data.ts:310`) tách `missing-layer` / `not-recorded-in-sample` / `recorded`; 28 ward alley, 5 ward companies, 2 ward POI vào `notRecorded`; `Atlas.tsx:457-460,499-501,1081-1092` giữ `wardMissingColor` cho ô chưa ghi nhận và hiển thị text/legend riêng.
- `Customers.tsx:119-124,894-898,967-971`: caption + header `Tổng điểm 4 nguồn (không phải số khách hàng)` / `4-source POI total (not customers)`; giữ nguyên ghi chú dedup.
- `bridgePoiSummary` (`heritage-study.ts:269`) trả `totalPois=172`, `totalNamedPois=85` (5 cầu: 44/28/7/6/0); `heritageBridgeSummaryCsv` (`:312`) có cột đơn vị riêng; `Heritage.tsx` hiển thị `85 có tên / 172 POI duy nhất` + nút xuất CSV.

### P0.2 — Fieldwork duplicate stops, conflict context, zero-write preview
- Pipeline thống nhất `resolveFieldworkImportPreview` (`fieldwork-plan.ts:1349`) + `applyFieldworkImport` (`:1717`): thứ tự khớp exact ID → chặn 2 POI khác ID trùng toạ độ → custom↔POI upgrade khi đơn nghĩa & cùng context → conflict/missing; `resolveExactPoiAtCoord` (`:860`) và `findExactSitePoi` (`Compare.tsx:1191-1240`) đều trả `null`/ambiguous khi có >1 ID trùng toạ độ (5 cặp thật trong dataset).
- `sanitizeFieldworkHandoff` mang `wards` và `preferredSlot`/`preferredSiteId`; `parseCompareUrlFallback` đọc `prefer=B` (`:950-1045`); `urlFallbackToHandoff` giữ `wards` + `preferredSlot` (`:1048-1062`); UI preview hiển thị filter ward vs stop ward (`Fieldwork.tsx:1503-1545`) và gợi ý `prefer` không đổi thứ tự stops (`Fieldwork.tsx:1302-1375`).
- Conflict actions trong `Fieldwork.tsx:1560-1615`: `keep-existing` (đóng/giữ), `update-context`, `new-session` archive (`archiveFieldworkSession`), `merge-and-upgrade`/`addMissing`; `applyFieldworkImport` preserve observations/notes/timestamps/measurements/checklist/route order/nudged coordinates, trả `idMap` remap target/outcome/activeAnchor/photos/preferredSiteId; không downgrade POI→custom.
- Legacy duplicate: `detectLegacyDuplicateStops` (`:2077`) chỉ ghép custom↔POI, bỏ qua cặp POI khác ID; `mergeLegacyDuplicateStops` (`:2141`) preserve dữ liệu; `Fieldwork.tsx:1142-1155` remap state.
- Zero-write: mount chỉ `localStorage.getItem` (`Fieldwork.tsx:763-820`), ghi/xoá chỉ khi `planDirtyRef` được set bởi thao tác người dùng (`commitStops`); preview URL/handoff không tự commit. Test `hue-fieldwork-p02.test.ts` có đủ 10 kịch bản (bao gồm import idempotent, nudge round-trip B, privacy, CSV/GeoJSON/DMS/URL).

### P0.3 — On-map basemap attribution
- Component dùng chung `HueBasemapAttribution.tsx:24` + helper `hue-basemap-attribution.ts:67`; map đủ provider: `osm`, `satellite` (Esri/Maxar/Earthstar + URL đúng), `wemap`, `vietmap` (`© VIETMAP` + `https://maps.vietmap.vn/`), `openfreemap` (OpenFreeMap/OpenMapTiles/OSM), `local` (OSM + `/credits`); `googleActive` trả `null` để không che attribution Google.
- Gắn trong `HueMap.tsx:1613-1618`, `LeafletFieldworkMap.tsx:1574-1578` (trong `.fieldwork-leaflet-viewport`), `OpenLayersCompareMap.tsx:2373` (dock chung với `.ol-compare-coords-bar`, đã cập nhật `satelliteSource` attributions `:904-905`), `StudyMap.tsx:314-320` (re-wire `extraCredits` OpenFreeMap).
- CSS `hue-attribution.css` đặt pill tuyệt đối (không co canvas), có lift cho `.hue-readout`, `.hue-route-tools`, `.hue-toolbox`, `.hue-map-modes`, `.study-engine-badge`; commit cuối `2f0cc49` thêm lift mobile 320px/125% và `.hue-ai-launcher` (`study-ai.css:365-366,502-503`). Không còn `.hue-map-credits` trong map.

### P1.4 — `/credits` locale sync
- `middleware.ts:112-151`: `defaultLocaleForPath` chọn `vi` cho `/hue`, `?lang=` override; khi không có cookie UI locale và route default khác `en`, persist `ecom_locale` với `Secure` theo `https:`/`x-forwarded-proto`; `/credits` mặc định `en` không set cookie khi fresh.
- `src/app/credits/page.tsx:17` export `dynamic = "force-dynamic"`, giữ nguyên tên license (`ODbL 1.0`, `CC BY 3.0 IGO`, `CDLA-Permissive-2.0`...); `provider.tsx:60-74` bổ sung persist cookie phía client khi thiếu cookie ở route default không phải `en`.
- Test `hue-attribution-and-credits-locale.test.ts` kiểm tra fresh `/hue` set `vi` + không Secure qua HTTP, Secure qua HTTPS/x-forwarded-proto, `?lang=en` override, `/credits` theo cookie/không cookie, dynamic + license.

### P1.1 — Mobile VIETMAP HUD
- `hue-workspace.css:1933` `@media (max-width:48rem)` đưa `.hue-map-first .hue-tools` về normal flow (`position:relative; inset:auto; flex:none; inline-size:100%; ...`), docked solid (`var(--lane-card)`, 1px bottom rule, bỏ blur/shadow), clamp chiều cao map; `hue-search.css:463` cùng breakpoint 48rem đặt `.hue-search` và biến thể VIETMAP `inset-block-start:0.5rem`; bỏ offset cứng 6rem/7.25rem; popover basemap clamp trong viewport (`hue-workspace.css:1996-2003`); giữ desktop >48rem nguyên vẹn.
- `customers.css:10-18` vẫn absolute theo hợp đồng QA-06 (đã có test pin); `hue-map-modes.css`, `hue-map-providers.css`, `hue-tools.css`, `hue-workspace.css` đồng bộ radius 12px panel / 8px control, có `:active` state; compare panel mới có focus-visible 2px.

### P1.3 — Demand normalization & sensitivity
- `site-demand-sensitivity.ts:115,187` pure module `hue-site-score.v3-norm-preview` với preset `70/30`, `50/50`, `30/70`; dùng chung `liveReferenceDemandComponents` (refactor `site-score.ts` chỉ tách computation, `SITE_FORMULA_VERSION` vẫn `hue-site-score.v2`); từ chối sub-weight sai (không silent renormalize); không mutate kết quả v2.
- `compare-analysis.ts:1209-1217` thêm bullet `< 1 điểm` khảo sát cả hai; `Compare.tsx:3338-3475` đặt block `<details>` opt-in trong panel "Vì sao có điểm này?", side-by-side v2 vs normalized, có ghi chú không phải doanh thu/lưu lượng; test tái lập đúng Café 500m 66.9/60.4 (16/20 vs v2 20/20), Restaurant 1km 50/50 +2.6 (v2 +0.7), v2 giữ 70.1/59.9.

### Invariants giữ nguyên
- **WeMap SDK:** `package.json` có `wemap-gl-js@0.0.4`; `wemap-map.ts` không bị sửa trong diff; `StudyMap.tsx` vẫn chọn engine WeMap SDK/local theo token; test basemap/mode xanh.
- **VIETMAP:** chỉnh CSS/attribution, không đổi logic provider; `hue-display-policy` + `hue-vietmap-maplibre-policy` tests xanh (gồm Original/Explore/Analysis, selection fill, opacity stops).
- **6 lớp, mặc định 5/6:** `HueWorkspace.tsx:162-173` `allLayersVisible` 6 lớp, `initialHueVisible` tắt `population` → 5/6; policy/display tests khẳng định `{on:5,total:6}` và các nhánh non-VIETMAP 6/6.
- **v2 scoring:** kết quả v2 không đổi; test `hue-site-score-regression` và `hue-p11-p13` xanh, `SITE_FORMULA_VERSION="hue-site-score.v2"`.

## 3. Kết quả kiểm thử

| Lệnh | Kết quả |
|---|---|
| `bun test tests/features` | **2.652 pass, 14 skip, 0 fail** (2.666 test / 257 file); 14 skip là test DB-backed không liên quan |
| `bun test tests/api/hue-study-ai.test.ts` | **7 pass, 0 fail** |
| `bun test tests/smoke` | **24 pass, 0 fail** |
| Targeted 10 file Hue mới/sửa (`hue-p0-ai-scope`, `hue-p1-denominators-evidence`, `hue-fieldwork-p02`, `hue-attribution-and-credits-locale`, `hue-p11-p13`, `hue-map-first-hud`, `hue-points-export`, `hue-wards`, `hue-compare-openlayers`, `hue-fieldwork-leaflet`) | **154 pass, 0 fail** |
| `bun run typecheck` | pass (tsc không lỗi) |
| `bun run lint` | pass (884 file) |
| `bun run format:check` | pass (883 file) |
| `bun run i18n:check` | pass — `Problems: None` |
| Dataset script Bun | khớp 100% bảng ground truth ở §1 |

## 4. Proven issues

**Không có** lỗi nào được chứng minh trong phạm vi acceptance đã đối chiếu (không có test fail, typecheck/lint/format/i18n lỗi, số liệu dataset lệch, hay invariant nào bị phá).

## 5. Gaps / điểm chưa kiểm chứng runtime

- **Playwright E2E chưa chạy** (`tests/e2e/hue-attribution.spec.ts`, `hue-mobile-vietmap-matrix.spec.ts`, `map-credits.spec.ts`...): môi trường research-only không dựng Next server/browser và không gọi dịch vụ ngoài; chỉ đọc spec + CSS + unit/SSR tests. Vì vậy hình học không-overlap thực tế (gap search-tools ≥ 8px, pill/controls trên 320–768px × VI/EN × 125% font, fullscreen, fallback tile) được kiểm tra gián tiếp qua CSS/test assertions, chưa có screenshot/bounding box thật.
- **Tài liệu audit gốc `ECOM-Hue-Audit-PR43-T3.md` không có trong repo**; acceptance được truy từ `docs/research/hue-audit-pr43-findings.md` (commit `0c16b1d`) + `DESIGN.md` + skill `impeccable`.
- **Quan sát copy không chặn:** một số nhãn ngoài summary/ScopeStats/detail/AI vẫn dùng "Dân số hồ sơ" (ví dụ `HueMap.tsx:127`, `HueCharts.tsx:74`, `atlas-data.ts:66`, `WardAnalysis.tsx:74`, `WardControls.tsx:78`, header CSV `wards.ts:644`, `ward-analysis.ts:347`), chưa thống nhất cụm "tổng hồ sơ theo kỳ dữ liệu". Đây là nhất quán copy, không làm sai số hay phá acceptance đã kiểm.
- Không chạy full `tests/api`/`tests/db` do cần DB/env; chỉ chạy API test liên quan study-ai và smoke.
