# Huế Audit PR #43 — Primary-Source Findings & Implementation Blueprint

- **Base commit:** `29e7acdd2ea48d6141b0a600c23bdcc497c0cc85` (`29e7acd`)
- **Branch:** `feat/hue-audit-pr43-fixes`
- **Dataset snapshot:** `public/hue/*.geojson` (`SITE_REFERENCE_VERSION = 486b49f895ada229`)
- **Primary audit source:** `ECOM-Hue-Audit-PR43-T3.md`
- **Research swarm:** 4 parallel read-only workers (`R1`–`R4`) on `antigravity_3` / `gemini-helium` (`thought_level: xhigh`)

---

## 0. Verified Ground-Truth Dataset Counts (`public/hue/*.geojson` @ `29e7acd`)

| Layer | Verified Counts | Critical Interpretation Rules |
|---|---|---|
| `city.geojson` | 1 polygon feature | City outline |
| `wards.geojson` | 40 wards; 40/40 positive `population`; sum = **1,432,986** | Label as *"tổng hồ sơ theo kỳ dữ liệu"* (2025 administrative profile), never current population. Ward `19753` (`Phường Phú Xuân`): `population = 130,247`, `areaKm2 = 10.38`, `pcode = "VNM.011.019"`. |
| `pois.geojson` | **2,935** total, **1,750** named, **2,930** unique coord pairs (5 distinct-ID co-located pairs), 0 invalid ward codes | Ward `19753`: **488** total, **275** named. **2 zero-POI wards:** `20179` (`Xã Nam Đông`), `20182` (`Xã Long Quảng`). Never merge distinct-ID POIs sharing coordinates. |
| `companies.geojson` | **970** total (`968` `sample: true`, `2` `sample: false`), 0 invalid ward codes | Ward `19753`: **152** (`overture-place`, `verification = "unverified"`). `sample: true` (968) = `951` `overture-place` + `17` `osm-company`, **all 968 `verification = "unverified"`**; 2 out-of-sample rows have `verification = "review"`. **0 verified records.** **5 zero-sample-company wards:** `19873` (`Phường Phong Quảng`), `20050` (`Xã A Lưới 5`), `20071` (`Xã A Lưới 3`), `20101` (`Xã A Lưới 4`), `20182` (`Xã Long Quảng`). Never auto-verify the 17 OSM records. |
| `roads.geojson` | **30,444** segments across 40 wards; `259` `alley: true`; `27,391` unnamed | Positive `alley: true` length in **12/40** wards; **28/40** wards have none (*"Chưa ghi nhận trong mẫu"*). |
| Heritage bridgeheads (`250 m`) | **5** named bridges, **31** road segments, **172** unique POIs (**85** named) | Keep segment & POI units explicit in UI and exports; never imply `172` is bridge count. |

---

## 1. P0.1 — AI Ward Scope (`R1`)

### Root Causes
1. `src/features/hue/HueWorkspace.tsx:2298-2308` passes `scope={{ wards: compare, ... }}` to `HueAiDrawer`, ignoring `selection`. When opening `/hue?sel=wards:19753`, searching `"phu xuan"`, or clicking a ward/POI, `compare` remains `[]`, causing rule-based AI answers to return `"Chưa chọn phường/xã"` and an empty `"Xem phép tính"` drawer.
2. Both AI triggers (`SiteHeader.tsx:248` via `hue:open-ai` event and `HueAiDrawer.tsx:111` floating launcher) open the same `HueAiDrawer` outside `HueMap` (so it also works when WebGL is disabled).
3. `src/features/hue/studies/StudyAI.tsx:148-158, 323-326` flags stale scope but lacks a pre-ask scope banner (ward name, 5-digit code, active mode), lacks a `Phường đang xem` / `Nhóm so sánh` mode switcher, and does not close an open `"Xem phép tính"` / `"sources"` panel on scope change.
4. `src/features/hue/HueWorkspace.tsx:2158-2162` does not validate ward codes against `/^\d{5}$/` and `collections.wards`.
5. `StudyAI.tsx:505`, `study-ai-evidence.ts:68,374,387,657-658,675-676,733-734`, `study-ai.ts:406,410`, `study-ai-server.ts:252-253`, and `market-metrics.ts:9,65-66,162` still describe sample companies as `"dòng công ty đã duyệt"` / `"approved company rows"`, implying verification.

### Fix Plan (`W1`)
- Add pure module `src/features/hue/hue-ai-scope.ts` (`extractValidWardCode`, `resolveHueAiWardScope`):
  - Accepts `dataset === "wards"` (`code || id`) and `dataset === "pois" | "companies"` (`properties.ward`), validating `/^\d{5}$/` and membership in loaded `collections.wards`; returns `null` for `roads`/`city`/invalid codes (never guessing from names).
  - Never mutates `compare`. Exposes `mode: "selected" | "compare"`, `canSwitch`, `wards` (capped at `studyAiMaxWards = 3`), `wardOptions`, `selectedWardCode`, `compareTruncated`.
- Wire `aiWardMode` into `HueWorkspace.tsx`, `HueAiDrawer.tsx`, and `StudyAI.tsx`: display name, 5-digit code, and mode before asking; render switcher when both selected ward and compare list exist; reset open detail panel and flag/reset stale answers on ward change.
- For ward `19753` (Phú Xuân), ensure exact alignment across detail card, AI answer, and `"Xem phép tính"`: **130.247 người · 488 POI, trong đó 275 có tên · 152 cơ sở thuộc mẫu (chưa xác minh)**.
- Preserve consent boundary (`consent: false` never sends `finance` or calls external AI; mock-test `consent: true` payload).

---

## 2. P1.2 — Denominators, Unverified Companies, Zero-Data Wards, Customers & Heritage (`R1`)

### Root Causes
1. `HueMapFallback` (`HueMap.tsx:389-423, 1738-1746`) receives `namedMapPoints` (`1,750`) without `totalPois` (`2,935`), rendering `"Điểm dịch vụ 1.750"`. Ward hover tooltip (`HueMap.tsx:1607`) has the same issue.
2. `HueDetailPanel` (`hue-detail-panel.tsx:517, 539-546`) computes `wardDetail(selection.feature, collections)` instead of using `raw.pois`, showing `275` without `/ 488 tổng`.
3. `points-export.ts:18-31, 117-169` and `HuePointTable.tsx:318-354` omit `verification`, `sample`, and `site_type` columns. `PointControls.tsx:331-414` lacks the explicit filter split between `"Có bằng chứng doanh nghiệp"` (0 rows) and `"Cơ sở kinh doanh tham khảo"` (968 rows).
4. `atlas-data.ts:244, 259-261, 344-348` treats 28/40 zero-alley wards, 5/40 zero-company wards, and 2/40 zero-POI wards as measured `0` instead of `"Chưa ghi nhận trong mẫu"`.
5. `Customers.tsx:110-123` labels `111` as `"Tổng bốn nguồn"` without explicitly clarifying beside the total that it is **not 111 customers**.
6. `Heritage.tsx:1003-1034` shows `5 bridges · 31 road segments · 172 unique POIs` without `85` named POIs and has no unit-preserving export helper.
7. Population totals need explicit `"tổng hồ sơ theo kỳ dữ liệu"` phrasing across summaries and AI limits.

### Fix Plan (`W1`)
- Thread `rawPois` / `totalPois` into `HueMap`, `StudyMap`, `HueMapFallback`, hover tooltip, and `HueDetailPanel` so UI/charts/AI/exports state `1.750 POI có tên / 2.935 tổng` (city) and `275 POI có tên / 488 tổng` (Phú Xuân).
- Add pure `companyEvidenceTier(feature)` (`"verified-business"` = 0, `"reference"` = 968, `"review"` = 2; never auto-verifying `osm-company`), filter controls in `PointControls.tsx`, and `verification`/`sample`/`site_type`/`source` columns in `HuePointTable.tsx` & `points-export.ts`.
- Append `named_pois` column to `wardScopeCsv` and `compareCsv` (keeping existing column index 6 = `pois` for backwards compatibility).
- Add `atlasCellStatus(row, metric)` (`"missing-layer" | "not-recorded-in-sample" | "recorded"`) in `atlas-data.ts` & `Atlas.tsx` while keeping `null` strictly for unloaded layers and preserving choropleth `fillColor` when switching indicators (`wardMissingColor` for unrecorded-in-sample cells).
- Clarify `Customers.tsx` `"Tổng điểm 4 nguồn (không phải số khách hàng)"` while keeping existing ID deduplication notes (`61 + 36 = 97`).
- Add `totalNamedPois` (85) and unit-preserving `heritageBridgeSummaryCsv` export in `heritage-study.ts` & `Heritage.tsx`.

---

## 3. P0.2 — Fieldwork Duplicate Stops, Context Conflict & Zero-Write Preview (`R2`)

### Root Causes (reproduced live on `29e7acd`)
1. **Identity split:** `areFallbackSitesInPlan` (`fieldwork-plan.ts:988-1011`) checks exact ID OR coordinate tolerance (`SAME_COORD_DEG = 1e-6`) as one global boolean, whereas `mergeCompareHandoffStops` (`fieldwork-plan.ts:1110-1134`) checks exact `stop.id` only. Custom stops `custom:A:...`/`custom:B:...` + Compare handoff POIs `node/13764151602` (`Cà phê Chân Cầu`) / `node/9852477504` (`Mọt`) produce `areFallbackSitesInPlan === true` yet merge `2 → 4` stops (`12 → 24` missing tasks) and map cluster badges `A·1·3` / `B·2·4`. Reverse direction (`POI → custom`) also yields `2 → 4`.
2. **Silent overwrite & unconditional `localStorage` mutation:** `mergeCompareHandoffStops:1122-1129` overwrites `mapAttributes` wholesale. `Fieldwork.tsx:675-685` writes/removes `localStorage` immediately on mount even on URL preview loads, and `Fieldwork.tsx:638-668` auto-commits pending compare handoffs without preview/confirmation.
3. **Context & ward mismatch:** `areFallbackSitesInPlan` ignores `industry` and `radiusKm`, so opening `cafe 0.5 km ward=19909` over a saved `restaurant 1 km` draft prints `"Các điểm này đã có trong phiếu"` without surfacing the context difference or separating filter ward `19909` (Phường Dương Nỗ) from stop ward `19789` (Phường Thuận Hóa). Top-level `wards` is dropped by `sanitizeFieldworkHandoff` and `urlFallbackToHandoff`.
4. **Co-located distinct-ID POIs:** `public/hue/pois.geojson` contains 5 real pairs of distinct-ID POIs sharing exact coordinates (e.g., `node/14305328595` & `node/14305374229`); `findExactPoiMatch` (`fieldwork-plan.ts:823-856`) and `findExactSitePoi` (`Compare.tsx:1140-1162`) pick the first match without detecting ties.
5. **`prefer=B` invisible on URL preview:** `Fieldwork.tsx:1053-1107` reads `compareHandoff` only, ignoring `urlRecovery.preferredSlot`.
6. **B nudge invariant:** `coordinates.ts:430` produces exact `16.4695754, 107.5983449` → east 10 m `16.4695754, 107.5984385` → west 10 m `16.4695754, 107.5983449` (note: unused spherical helper at `LeafletFieldworkMap.tsx:221` gives `107.5984386` and must NOT be used).

### Fix Plan (`W2`)
- Build ONE pure identity, preview, and merge/conflict pipeline in `src/features/hue/studies/fieldwork-plan.ts` shared identically by preview, URL import, and internal Compare handoff:
  - Carry top-level `wards?: string[]` through `CompareFieldworkHandoff`, `sanitizeFieldworkHandoff`, and `urlFallbackToHandoff`.
  - Update `findExactPoiMatch` (and `Compare.tsx` `findExactSitePoi`) to detect multi-ID coordinate ties and refuse ambiguous auto-binding.
  - Per-stop status (`"exact" | "upgradeable" | "missing" | "conflict"`): exact ID first → NEVER merge distinct-ID POIs sharing coordinates → single-candidate custom↔POI upgrade only when unambiguous and same context (preserving all observations, notes, timestamps, measurements, checklist ticks, route order, user-nudged coordinates, and emitting `idMap` to remap `target`, `outcome`, `activeAnchor`, `photos`, `preferredSiteId`).
  - Support explicit conflict actions (`keep-existing`, `merge-and-upgrade`, `update-context`, `new-session` archiving the old draft without silent loss).
  - Add pure `detectLegacyDuplicateStops` & `mergeLegacyDuplicateStops` (strictly custom↔POI pairs, never distinct-ID POIs) with preview + explicit confirmation UI.
  - Gate `localStorage` persistence in `Fieldwork.tsx` behind explicit user mutations (`0` writes on preview URL load), surface `prefer=B` in preview without reordering stops, and clearly separate filter ward (`19909` Dương Nỗ) from each stop's actual ward (`19789` Thuận Hóa).
  - Add CSV & GeoJSON download/export helpers on `/hue/fieldwork` synced with nudged coordinates if helpful while preserving existing clipboard/DMS/UTM/Google Maps URLs and privacy invariants.

---

## 4. P0.3 — Legal On-Map Basemap Attribution & P1.4 — `/credits` Locale Sync (`R3`)

### Root Causes
1. **P0.3:** PR #43 removed `.hue-map-credits` bars while leaving native attribution controls off across all three map engines:
   - `LeafletFieldworkMap.tsx:606` sets `attributionControl: false` while loading `tile.openstreetmap.org` (violates OSMF Tile Usage Policy §2) and Esri World Imagery.
   - `OpenLayersCompareMap.tsx:1058-1060` omits OpenLayers' `Attribution` control despite `osmSource`/`satelliteSource` metadata.
   - `HueMap.tsx` + `wemap-map.ts:723` set `attributionControl: false` and dropped `extraCredits` (OpenFreeMap on `Customers`) and `footerCredit`.
2. **P1.4:** `src/lib/i18n/locale.ts:57-64` defaults `/hue` to `"vi"` and `/credits` to `"en"`, while `src/middleware.ts:135-142` only writes `ecom_locale` cookie when `?lang=` is in the URL. Visiting `/hue` fresh mounts `RootLayout`/`LocaleProvider` in `"vi"`, so soft-navigating via footer `<Link href="/credits">` keeps header/footer in Vietnamese while Server Component `src/app/credits/page.tsx` reads `x-ecom-locale: en` and renders English body text. Direct `/credits` renders entirely in English. Existing Playwright tests masked this by pre-seeding `ecom_locale` cookies.

### Fix Plan (`W3`)
- **P0.3:** Create a shared compact 1-line, always-visible, high-contrast `<HueBasemapAttribution>` overlay component (`.hue-map-attribution`, NOT `.hue-map-credits`, never behind a toggle/collapse button, never shrinking canvas height so `hue-qa-matrix.spec.ts` `≤ 2 px` and `hue-map-frame.spec.ts` stay exact):
  - `osm`: `© OpenStreetMap contributors` → `https://www.openstreetmap.org/copyright`
  - `satellite` (Esri): `Tiles © Esri · Maxar, Earthstar Geographics` → `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer` (also update `satelliteSource` in `OpenLayersCompareMap.tsx:903`)
  - `wemap`: `WeMap · © OpenStreetMap contributors`
  - `vietmap`: `© VIETMAP` → `https://maps.vietmap.vn/`
  - `openfreemap` (re-wiring `extraCredits` in `HueMap.tsx`): `OpenFreeMap · © OpenMapTiles · Data from OpenStreetMap`
  - `local` / fallback: `© OpenStreetMap contributors` · `/credits`
  - `googleActive`: omit custom bar so Google's own canvas attribution stands unobstructed.
  - Mount cleanly without overlapping controls: `LeafletFieldworkMap` bottom-right inside relative wrapper; `OpenLayersCompareMap` inside a shared bottom-dock flex column with `.ol-compare-coords-bar`; `HueMap`/`StudyMap` positioned clear of `.hue-readout`, `.hue-route-tools`, `.hue-map-modes`, `.hue-toolbox`, `.study-engine-badge`, and `.maplibregl-ctrl-logo`.
- **P1.4:**
  - In `src/middleware.ts:135-142`: when `!isUiLocale(cookie)` and `defaultLocaleForPath(pathname)` resolves to `"vi"` on `/hue` (or `?lang=` overrides), persist `ecom_locale=<locale>` with protocol-aware `secure` (`https:` or `x-forwarded-proto === "https"`).
  - In `src/app/credits/page.tsx`: export `dynamic = "force-dynamic"` and ensure `<title>`, header, footer, body, and `<html lang>` synchronize cleanly across `/hue` → footer `/credits`, reload, new tab, EN toggle, and VI toggle while keeping official license names (`ODbL 1.0`, `CC BY 3.0 IGO`, `CDLA-Permissive-2.0`, `BSD 3-Clause`) intact.

---

## 5. P1.1 — Mobile VIETMAP HUD, P1.3 — Demand Normalization & Operate-Mode Map UX (`R4`)

### Root Causes
1. **P1.1 (2 bugs):**
   - On mobile VIETMAP (`390×844`), `.hue-map-first .hue-tools` (`hue-workspace.css:1917-1929`) wraps to 3–4 rows (`bottom ≈ 138px`) while `.hue-search` is hardcoded at `inset-block-start: 7.25rem` (`116px`) inside child 2 (`hue-search.css:463-472`), causing `-22px` overlap.
   - Breakpoint mismatch: `.hue-tools` wraps at `max-width: 48rem` (`768px`), while `.hue-search` shifts only at `max-width: 40rem` (`640px`), colliding across `641–768px`.
2. **P1.3:**
   - `site-score.ts:1113` computes `demand = proxy + companies` (adding thousands of population proxy to single/double-digit establishments). At 500 m, A (`6,323 + 3 = 6,326`) and B (`7,756 + 46 = 7,802`, 15.3× more sampled sites) tie at `pctD = 94.74`.
   - Under independent normalization on the exact same 38-ward reference set (`50/50` pop/sites): Cà phê 500 m shifts from `70.1 / 59.9 (A +10.2)` to `66.9 / 60.4 (A +6.5)` and A wins `16/20` (vs `v2` `20/20`); Nhà hàng 1 km shifts from `71.7 / 72.4 (B +0.7)` to `70.1 / 72.7 (B +2.6)`.
   - `compare-analysis.ts` has no `< 1 pt` small-margin guidance bullet.
3. **Operate-Mode Map UX (`DESIGN.md` + `impeccable` `craft-floor.md` / `operate.md`):**
   - Mobile `.hue-tools` combines blur + border + shadow (ghost card) when docked full-width.
   - Control/panel radii vary across `6px`/`0.4rem`/`0.45rem`/`10px`/`12px` instead of `DESIGN.md`'s `8px` control / `12px` panel tokens.
   - `customers.css:10-18` floats `.study-map .hue-tools` absolutely while the other 4 study tabs use the shared in-flow `study.css` bar.
   - Mobile `.hue-basemap-menu-popover` right-anchors and can clip off the left edge at `320px`.

### Fix Plan (`W4`)
- **P1.1:** Align `@media (max-width: 48rem)` across `hue-workspace.css` and `hue-search.css`: put `.hue-map-first .hue-tools` into normal flex flow (`position: relative; inset: auto;`) inside `HueMap`'s existing flex column, and set `.hue-search` / `.hue-map:has(.hue-vietmap-purpose-pill) .hue-search` to `inset-block-start: 0.5rem` (guaranteeing `search.top - tools.bottom >= 8px` across `320..768px`, VI/EN, 125% font, landscape, open suggestions, and keyboard, while keeping all desktop `> 48rem` rules and `hue-map-first-hud.test.ts` / `hue-layout-fixes.test.ts` contracts untouched). Guard `.hue-basemap-menu-popover` horizontal bounds on narrow screens.
- **P1.3:** Preserve `hue-site-score.v2` (`70,1 / 59,9`, `71,9 / 58,9`, `71,7 / 72,4`, `20/20` café, `prefer=B`) completely untouched. Add pure `src/features/hue/site-demand-sensitivity.ts` (`computeDemandReferenceComponents`, `compareDemandNormalization` with explicit `70/30`, `50/50`, `30/70` sub-weights on the exact `36`/`38`-ward reference sets), add `< 1 pt` small-margin survey-both guidance in `src/features/hue/compare-analysis.ts`, and render an opt-in side-by-side sensitivity block inside `Compare.tsx`'s `"Vì sao có điểm này?"` panel (never calling scores revenue or foot traffic).
- **Map UX/UI (`Operate` mode):** Solid crisp docked mobile `.hue-tools` (`var(--lane-card)`, single bottom rule, no ghost-card blur/shadow), consistent `8px`/`12px` radii and `2px` focus rings on touched HUD controls/popovers, align `/hue/customers` toolbar with shared `study.css` in-flow toolbar (if no test pins absolute positioning), and preserve `resolveHueDisplayPolicy` 20/20 + `5/6` default + Atlas choropleth invariants.

---

## 6. Parallel Writer Slice Boundaries (Phase 2)

| Worker | Scope | Primary Files | Worktree Isolation |
|---|---|---|---|
| **W1** | P0.1 + P1.2 | `hue-ai-scope.ts`, `HueWorkspace.tsx`, `HueAiDrawer.tsx`, `StudyAI.tsx`, `study-ai*.ts`, `market-metrics.ts`, `HueMap.tsx` (fallback/hover only), `StudyMap.tsx` (`totalPois` prop), `hue-detail-panel.tsx`, `workspace-data.ts`, `points.ts`, `PointControls.tsx`, `points-export.ts`, `HuePointTable.tsx`, `share-state.ts`, `wards.ts`, `ward-analysis.ts`, `atlas-data.ts`, `Atlas.tsx`, `Customers.tsx`, `heritage-study.ts`, `Heritage.tsx`, `ScopeStats.tsx`, `HueAnalyticsDeck.tsx`, `hue-workspace-copy.ts` | `worktree` |
| **W2** | P0.2 | `studies/fieldwork-plan.ts`, `studies/Fieldwork.tsx`, `studies/Compare.tsx` (`findExactSitePoi` tie check only), `tests/features/hue-fieldwork-*.test.ts` | `worktree` |
| **W3** | P0.3 + P1.4 | `HueBasemapAttribution.tsx`, `hue-attribution.css`, `hue-basemap.ts`, `LeafletFieldworkMap.tsx`, `OpenLayersCompareMap.tsx`, `HueMap.tsx` (attribution + `extraCredits` only), `StudyMap.tsx` (badge clearance), `src/middleware.ts`, `src/app/credits/page.tsx`, attribution & credits tests | `worktree` |
| **W4** | P1.1 + P1.3 + Map UX | `hue-workspace.css`, `hue-search.css`, `hue-map-modes.css`, `customers.css`, `site-demand-sensitivity.ts`, `compare-analysis.ts`, `Compare.tsx` (sensitivity panel only), `compare.css`, P1.1/P1.3 unit & Playwright tests | `worktree` |
