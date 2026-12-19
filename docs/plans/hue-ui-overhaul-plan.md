# Huế ECOM — Architectural & `/impeccable` UI Overhaul Plan

- **Mode:** `/impeccable` **Operate** mode (precision, restraint, earned familiarity, cohesive editorial cartographic system for Huế — cool paper `#edf3f6` / `#f5f8fa`, deep ink `#0d1e2b`, maritime primary `#174b68`, teal accent `#05544b`).
- **Base:** `feat/hue-vietmap-clarity-p0p1` (`0422d6a`), preserving ALL prior P0.1, P0.2, P1, `hue-site-score.v2`, WeMap SDK, VIETMAP, and 6-layer invariants.
- **Zero-Workaround Rule:** Fix every defect at its structural/SVG/CSS/React root. No `!important` band-aids, no `display: none` hiding broken markup.

---

## 1. Architectural Decisions

### A. Unified Balanced Header + Shared `<SiteFooter>` + Consolidated `/credits` (Slice W1)
1. **Single unified `<SiteHeader>` across ALL routes:**
   - Remove the `/hue`-only `data-compact="true"` split (`SiteHeader.tsx:146,178`).
   - Design ONE balanced single-row desktop header (`>= 72rem` / `1152px`): comfortable height **`52–56px`** (not tiny `35px`, not bulky 2-row `97px`), with `min-height: 38–40px` nav links, `min-height: 40–44px` controls/CTA (preserving accessibility & touch target parity), crisp active tab indicator, and smooth tablet/mobile disclosure `< 68rem`.
   - Remove dead `<InvestorChatWidget />` mount from `SiteHeader.tsx:248` and dead `chat.css` import from `src/app/layout.tsx:5`.
   - Add a clean, always-discoverable **`Trợ lý AI` / `AI Assistant`** button in `.site-header-actions` on `/hue` and `/hue/*` routes that dispatches `window.dispatchEvent(new CustomEvent("hue:open-ai"))`.
2. **Proper shared `<SiteFooter>` (`src/components/SiteFooter.tsx`):**
   - Mounted in `src/app/layout.tsx` below `{children}` so EVERY route (`/hue`, `/hue/*`, `/credits`, `/inquiries/status`, `/privacy/inquiries`, error/404) has a consistent, restrained editorial footer.
   - Contains: brand & concise Huế market intelligence descriptor, quick links to the 6 Huế tabs, dedicated links to **`/credits` (Nguồn dữ liệu & giấy phép / Data credits & licences)**, **`/inquiries/status`**, and **`/privacy/inquiries`**, plus a clean attribution summary pointing to `/credits` for full licences.
3. **Remove cluttered inline credit strips & upgrade `/credits`:**
   - Remove `.hue-map-credits` inline bars from `HueMap.tsx`, `LeafletFieldworkMap.tsx`, `OpenLayersCompareMap.tsx`, and `.hue-map-modes-credit` from `HueMapModes.tsx`.
   - Remove redundant inline `<footer id="study-sources">` from `StudyWorkspace.tsx` (replaced by global `<SiteFooter>`).
   - Remove `<details className="hue-sources">` from `HueWorkspace.tsx` (in W3, since global `<SiteFooter>` owns those links & `/credits` owns full attributions).
   - Upgrade `src/app/credits/page.tsx` to be the comprehensive, structured, bilingual (VI & EN) source-of-truth covering: OpenStreetMap (ODbL 1.0), Overture Places (CDLA-Permissive-2.0), OCHA HDX COD-AB v01 (CC BY 3.0 IGO), 2025 administrative profiles & GSO PX-Web (`PL.V02.01, PL.V05.01, PL.V08.01`) & NQ 1675/NQ-UBTVQH15 & `hue.gov.vn`, WeMap, VIETMAP, Google Maps, OpenFreeMap/OpenMapTiles, Esri World Imagery, MapLibre GL (`maplibre-LICENSE.txt`), Leaflet, OpenLayers, Proj4js (UTM 48N), Valhalla/OSRM, `local/SOURCES.md`, and photo credit manifests.

### B. AI Assistant Restoration & Unification (Slice W2)
1. **Always available & discoverable on `/hue` AND all 5 `/hue/*` tabs:**
   - Create `src/features/hue/HueAiDrawer.tsx`: a clean, non-intrusive slide-over drawer (or anchored panel) wrapping `StudyAI` for `/hue`, synchronized with the currently selected ward/industry/scope on `/hue`, triggered by the header `"Trợ lý AI"` button (`hue:open-ai` event) AND a subtle floating launcher pill in the bottom-right corner below/outside map controls when closed.
   - Enhance `StudyAI.tsx`:
     - Listen to `hue:open-ai` event to expand (`setOpen(true)`), scroll smoothly into view (when inline), and focus the question input.
     - Fix state wipe: remove `key={JSON.stringify([locale, scope])}` from `StudyWorkspace.tsx` so changing a ward/radius/finance input preserves open state, consent, draft, and history (showing a subtle "scope updated" badge if needed).
     - Fix `study-ai.ts`: do not silently drop public sight centres (`publicIds()`), add client fetch timeout (`20s`), surface PII redaction notice transparently when client redacts PII.
     - Fix `study-ai-server.ts` & `study-ai-evidence.ts`: support `study: "map"` for `/hue` map workspace so deterministic `grounded-rules` returns real ward/POI/company statistics for Huế, and forward `AbortSignal` to Anthropic SDK.
     - Fix `src/app/api/hue/study-ai/route.ts` / `src/lib/api-operations.ts`: allow `/api/hue/study-ai` to degrade gracefully to in-memory rate limiting when Postgres or trusted proxy headers are absent in keyless/no-DB production runs, so deterministic `grounded-rules` answers ALWAYS return `200 OK` transparently instead of `503`.
     - Fix CSS/a11y bugs in `StudyAI.tsx` & `study-ai.css`: fix `cursor: progress` on empty-disabled button, fix heading hierarchy (`<h2>` not smaller than nested `<span>`), add `aria-live="polite"`, fix `ul.study-ai-suggest` class mismatch.

### C. `/hue` Desktop Analytics Grid, Section Filter `<select>` & Chart Craft (Slice W3)
1. **Desktop Multi-Column Grid + Section Filter `<select>`:**
   - Below the map on `/hue` (`!field`), wrap the analytics workspace in a unified container (`max-inline-size: var(--hue-deck-width)` = `100rem` / `1600px` matching study pages, `margin-inline: auto`, consistent `gap: 1.25rem`).
   - Add a clean, accessible **Analytics Control Bar** right above the below-map sections containing a native styled `<select>` (`id="hue-section-filter"`, label `Hiển thị khu vực` / `Show section`) with options:
     - `all` — `Tất cả khu vực (lưới tổng quan)` / `All sections (overview grid)`
     - `overview` — `Tổng quan & Xếp hạng (Thống kê + Top 12 + Cơ cấu POI)` / `Overview & Rankings`
     - `screening` — `Ma trận sàng lọc phường, xã` / `Ward screening matrix`
     - `river-radius` — `Hai bờ sông Hương & Bán kính` / `Two river banks & radius`
     - `market-survey` — `Phân tích thị trường & Khảo sát` / `Market & Survey analysis`
     - `ward-compare` — `So sánh & Xếp hạng 40 phường, xã` / `40-ward comparison & ranking`
     - `point-table` — `Danh sách điểm & tọa độ` / `Points & coordinates table`
     - `coffee-legal` — `Đánh giá cà phê & Pháp nhân` / `Coffee score & legal subset`
   - In `all` mode on desktop (`>= 72rem` / `1152px`), arrange cards in a balanced **12-column CSS Grid**:
     - `ScopeStats` spans full width (`1 / -1`) as a compact KPI strip.
     - `Top 12 Wards` (5 cols) + `POI & Company Structure` (7 cols).
     - `Screening Matrix (Scatter)` (7 cols, SVG capped at `max-inline-size: 46rem`) + `Two Banks & Radius` (5 cols, stacked or compact split with SVGs capped at `max-inline-size: 24rem`).
     - `MarketAnalysis` (6 cols) + `SurveyAnalysis` (6 cols) — both properly capped inside the grid with equal visual weight!
     - `WardAnalysis` (`1 / -1`), `HuePointTable` (`1 / -1`, with working `max-block-size: min(32rem, 60dvh)` so sticky `thead` works!), `CoffeeScore` (`1 / -1`, with `max-block-size` + sticky `thead`), `LegalSubset` (`1 / -1`).
   - When a specific section is selected in `<select>`, display ONLY that focused section cleanly at full comfortable reading width (`max-inline-size: 80rem` for charts, full grid for tables).
2. **Scatter Plot Root-Cause Fix (`HueAnalyticsDeck.tsx`):**
   - **Never** let the scatter SVG scale to `1702px`. Cap `.hue-deck-scatter-svg` to `max-inline-size: 44rem` (in grid) / `54rem` (focused), with balanced `viewBox="0 0 680 380"` and crisp `r = 4 + 7 * sqrt(pop / maxPop)`.
   - **Eliminate quadrant label collisions permanently:**
     1. Default to a **square-root (`sqrt`) scale** (with a clean `Tuyến tính` / `Căn bậc hai (dễ đọc)` toggle) so the 36 lower-density wards spread out cleanly across the plot instead of piling into a `22×26px` corner!
     2. Move the 4 quadrant descriptions **OUT of the inner SVG data area** into a crisp, semantic 2×2 HTML quadrant legend strip (`ul.hue-scatter-quadrants`) directly below/above the SVG showing each quadrant's name + ward count, OR compact corner badges positioned strictly in dedicated outer plot padding with `pointer-events: none` and zero overlap with any data point! Putting concise corner indicators in outer margins + a 2×2 HTML quadrant summary guarantees **0 text–circle collisions** across all 4 matrix modes (`poi`, `sample`, `sector`, `support`) and all viewports!
   - Fix `CumulativeCashFlowChart` (`padLeft: 68`) and `SiteMultiRadiusChart` / `SiteRadarChart` legibility in `HueCharts.tsx`.
3. **Mobile & `/hue` HUD Craft Fixes (in W3's CSS files):**
   - Fix `hue-workspace.css`: `.hue-hero` uses `flex-wrap: wrap` (no `overflow: hidden` clipping at `1024–1200px`); remove hardcoded `inset-inline-start: 8rem` collision risk.
   - Fix `hue-search.css`: reduce mobile `10.5rem` search offset to a clean compact spacing.
   - Fix `hue-coordinates.css` & `hue-workspace.css`: prevent mobile `390px` clipping of `"Toàn cảnh"`, `"Nhãn: bật"`, fullscreen icon, `"Sao chép"`, and `"GeoJSON"` (wrap cleanly or use horizontal scroll-safe flex with compact mobile padding).
   - Fix `hue-map-modes.css`: fix flattened `Sáng` thumbnail box (`min-block-size`, proper flex-shrink: 0).

### D. `/impeccable` Cross-Page Visual Craft & Proactive Bug Fixes (Slice W4)
1. **Design Tokens & Global Polish (`globals.css`, `read.css`, `hue-story-tour.css`, `hue-directions.css`):**
   - Define missing `--lane-ink-muted`, `--lane-alley`, and `--font-mono`.
   - Fix `.btn-cta` hover hue shift (keep consistent primary hue) and `.btn-destructive` border (use `--status-error-fg` / error border token, not teal).
   - Theme browser surfaces (`::selection`, `font-variant-numeric: tabular-nums` on data/tables, consistent `:focus-visible`).
   - Remove hover styling from non-interactive `.status-stepper li`.
2. **Study Pages CSS & Craft (`study.css`, `atlas.css`, `customers.css`, `compare.css`, `fieldwork.css`, `heritage.css`):**
   - **FIX blank fullscreen button:** remove `.study-map .hue-tools span { display: none; }` in `study.css:101-103` (replace with targeted class rule if any text hint needs hiding, never hiding icon spans!).
   - Fix Heritage basemap switcher vertical expansion and fieldset legend border slicing.
   - Remove thick `2–4px` colored `border-left` stripes (replace with clean 1px hairline + subtle tint/badge per `craft-floor.md`).
   - Replace warm beige `#f7f5ef`/`#f4f1ea` leftovers in `compare.css` with cool-paper surface tokens (`--surface-subtle`, `--lane-rule`).
   - Flatten 3-level nested card borders in `compare.css`, `customers.css`, `fieldwork.css`.
   - Fix Atlas `×` button `+10px` offset (reset `margin-top` on `.hue-clear` inside Atlas chips); add `max-block-size` + sticky `thead` on Atlas 40-row table.
   - Fix Fieldwork Leaflet cluster pin CSS (`white-space: nowrap`, adequate `min-inline-size`) so 3-digit counts (`220`, `161`) never wrap awkwardly.
   - Remove duplicate `.sr-only` in `compare.css`.
3. **Proactive Functional & Accessibility Fixes:**
   - `Customers.tsx`: fix infinite `"Loading"` state when `localStorage` is empty/blocked (track explicit `loaded` boolean state instead of `store === null`); guard empty `<tbody>` and empty `<p>`; fix double-state `aria-pressed`.
   - `Atlas.tsx`: remove duplicate 2D/3D checkbox next to segmented 2D/3D buttons; show `"Đã chọn"` / `"Picked"` when ward is picked; replace `title`-only overflow wards with accessible expandable text.
   - `Compare.tsx`: add `aria-label` + `aria-controls` on `−`/`+` disclosure button; fix double-state `aria-pressed`; give charts a clean responsive grid/max-width wrapper.
   - `Heritage.tsx`: label empty `<th scope="col">`; add positive match message when `surveyDate` matches a festival window; normalize external links with `target="_blank" rel="noopener noreferrer"`.
   - `StudyPointReadout.tsx`: replace `.hue-search-sr` with `.sr-only` and add `::-webkit-details-marker { display: none; }`.
   - `InquiryStatusLookup.tsx`: add `aria-label` to `role="progressbar"` and surface clipboard error feedback.

---

## 2. Disjoint Parallel Worker Ownership (Phase 3)

| Worker | Isolation | Disjoint Files Owned |
|---|---|---|
| **W1** | `worktree` | `src/components/SiteHeader.tsx`, `src/components/SiteFooter.tsx` (new), `src/app/layout.tsx`, `src/app/styles/shell.css`, `src/app/credits/*`, `src/features/hue/HueMap.tsx`, `src/features/hue/HueMapModes.tsx`, `src/features/hue/engines/LeafletFieldworkMap.tsx`, `src/features/hue/engines/OpenLayersCompareMap.tsx`, `src/features/hue/studies/StudyWorkspace.tsx`, credit/header unit & E2E tests |
| **W2** | `worktree` | `src/features/hue/studies/StudyAI.tsx`, `src/features/hue/studies/study-ai.css`, `src/features/hue/studies/study-ai.ts`, `src/features/hue/studies/study-ai-server.ts`, `src/features/hue/studies/study-ai-evidence.ts`, `src/features/hue/HueAiDrawer.tsx` (new), `src/app/api/hue/study-ai/route.ts`, `src/lib/api-operations.ts`, AI unit/API/E2E tests |
| **W3** | `worktree` | `src/features/hue/HueWorkspace.tsx`, `src/features/hue/HueAnalyticsDeck.tsx`, `src/features/hue/HueCharts.tsx`, `src/app/styles/hue-analytics-deck.css`, `src/app/styles/hue-charts.css`, `src/app/styles/hue-workspace.css`, `src/app/styles/hue-stats.css`, `src/app/styles/hue-survey.css`, `src/app/styles/hue-score.css`, `src/app/styles/hue-point-table.css`, `src/app/styles/hue-search.css`, `src/app/styles/hue-coordinates.css`, `src/app/styles/hue-map-modes.css`, analytics/deck tests |
| **W4** | `worktree` | `src/app/globals.css`, `src/app/styles/read.css`, `src/app/styles/hue-story-tour.css`, `src/app/styles/hue-directions.css`, `src/features/hue/studies/study.css`, `atlas.css`, `customers.css`, `compare.css`, `fieldwork.css`, `heritage.css`, `Atlas.tsx`, `Customers.tsx`, `Compare.tsx`, `Heritage.tsx`, `StudyPointReadout.tsx`, `src/features/inquiries/InquiryStatusLookup.tsx` |

*(Orchestrator integrates all 4 worktrees cleanly and wires `<HueAiDrawer>` into `HueWorkspace.tsx` if W2/W3 kept them decoupled, then runs Phase 4 Verifier + visual/E2E verification.)*
