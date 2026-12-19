# Huế ECOM — Comprehensive UI, Architecture & Runtime Overhaul Audit

- **Date:** 2026-12-19
- **Branch / Base Commit:** `feat/hue-vietmap-clarity-p0p1` (`0422d6a`)
- **Methodology:** 5-worker parallel primary-source audit (R1 Header/Footer/Credits, R2 AI Assistant, R3 `/hue` Analytics & Charts, R4 `/impeccable` Design System & Cross-Page Bug Hunt, R5 Live Playwright Chromium Runtime Audit across 58 route/viewport/locale loads).
- **Baseline Screenshots:** `/home/tretrauit/.t3/userdata/providers/antigravity/e4d159578bfd4c4da9949167df4730be5445e9008f07cc8bcea17d4f34238ecc/antigravity-acp/brain/c42021c0-1ba0-4d20-acca-9161a552bdcf/ui-overhaul-evidence/before/`

---

## 1. Header, Footer & Data Credits Architecture (R1 + R5)

### 1.1 Header Height Discrepancy
- **Root cause:** `src/components/SiteHeader.tsx:146,176-179` applies `data-compact="true"` exclusively when `pathname === "/hue"`.
- **Measured desktop heights (`1920×1080` & `1366×768`):**
  - `/hue`: `35px` (1 cramped row, controls squeezed to `30–34px`, brand shrunk to `14px`).
  - All other 8 routes (`/hue/atlas`, `/hue/customers`, `/hue/compare`, `/hue/fieldwork`, `/hue/heritage`, `/credits`, `/inquiries/status`, `/privacy/inquiries`): `97.2px` (2 stacked rows: brand/actions row + bordered nav row).
  - Mobile/tablet (`862×698` & `390×844`): `108.2px` on all routes.
  - Breakpoint mismatch: between `64rem` (`1024px`) and `68rem` (`1088px`), compact rules shrink brand/CTA/select to `30–34px` while `.site-nav-disclosure` stays `44px`.

### 1.2 Cluttered Inline Data Credits & Incomplete `/credits`
- **Inline strips rendered directly on maps/study pages:**
  1. `src/features/hue/HueMap.tsx:1825-1832` (`<p className="hue-map-credits">`, fixed `22px` single-line strip that clips mid-text at the right edge on desktop study columns and `390px` mobile).
  2. `src/features/hue/engines/LeafletFieldworkMap.tsx:1577` (unlinked plain-text `.hue-map-credits`).
  3. `src/features/hue/engines/OpenLayersCompareMap.tsx:2394` (unlinked plain-text `.hue-map-credits`).
  4. `src/features/hue/HueMapModes.tsx:194-203` (`.hue-map-modes-credit` `0.62rem` corner credit).
  5. `src/features/hue/HueWorkspace.tsx:2145-2186` (closed `<details className="hue-sources">` hiding `/credits`, `/privacy/inquiries`, `/inquiries/status`).
  6. `src/features/hue/studies/StudyWorkspace.tsx:197-227` (bottom inline `<footer id="study-sources">` duplicating credits).
- **`/credits` omissions (`src/app/credits/page.tsx`):** Missing VIETMAP, OpenFreeMap/OpenMapTiles, Esri World Imagery, Leaflet, OpenLayers, Proj4js (UTM 48N), Valhalla/OSRM, GSO PX-Web (`PL.V02.01, PL.V05.01, PL.V08.01`), NQ 1675/NQ-UBTVQH15, `hue.gov.vn`, and local files `public/hue/maplibre-LICENSE.txt` and `public/hue/local/SOURCES.md`.

### 1.3 Missing Global `<SiteFooter>`
- `src/app/layout.tsx:39-45` renders only `<SiteHeader />{children}`. No `<SiteFooter>` exists.
- Utility routes (`/credits`, `/inquiries/status`, `/privacy/inquiries`, `/admin/ai`, `error.tsx`, `not-found.tsx`) have zero footer landmarks or cross-links.

---

## 2. AI Assistant ("Trợ lý AI") Disappearance & Bugs (R2 + R4)

1. **Absent on `/hue` (`src/app/hue/page.tsx:47`):** Neither `StudyAI` nor `InvestorChatWidget` is mounted on `/hue`, which is now the primary landing page (`/` → 308 `/hue`).
2. **Dead mutually-exclusive gate on `InvestorChatWidget`:** `src/components/SiteHeader.tsx:248` mounts `<InvestorChatWidget />` ONLY when `pathname.startsWith("/admin")`, while `src/features/ai/InvestorChatWidget.tsx:153,234` returns `null` when `pathname.startsWith("/admin")`. Result: `InvestorChatWidget` renders `null` on 100% of routes while `src/app/layout.tsx:5` still loads `chat.css` globally.
3. **Buried & broken on `/hue/[study]`:**
   - `StudyAI` sits below the fold (`StudyWorkspace.tsx:161`), starts collapsed (`useState(false)`), and clicking the top `<a href="#study-ai">Hỏi AI</a>` anchor only scrolls without expanding `#study-ai-body`.
   - **State wipe bug (`StudyWorkspace.tsx:163`):** `key={JSON.stringify([locale, scope])}` unmounts and destroys `StudyAI` state (open/closed, consent, draft question, answer, in-flight request) on every ward selection, pin move, radius change, or finance keystroke (`Compare.tsx:4006-4012`).
   - **Silent centre drop (`study-ai.ts:54,62`):** `publicCentre()` returns `true` for catalogue sights (`sendable: false`) while `publicIds()` returns `[]`, silently dropping A/B/C centres with no notice.
   - **Unreachable server PII warning (`study-ai.ts:544` vs `study-ai-server.ts:336`):** Client pre-redacts PII before sending, so server `redactedKinds` is always empty.
   - **Anthropic SDK abort signal dropped (`study-ai-server.ts:284`)** and no client timeout in `askStudyAi()`.
   - **Keyless/No-DB production 503 (`src/lib/api-operations.ts:116,164,279`):** In `NODE_ENV === "production"`, `observeApi("ai_chat", ...)` fails with HTTP `503` before reaching `/api/hue/study-ai` whenever Postgres or `ECOM_TRUSTED_PROXY_TOKEN` is unconfigured — blocking even the file-backed deterministic `grounded-rules` fallback.

---

## 3. `/hue` Below-the-Map Layout, Oversized SVGs & Scatter Collisions (R3 + R5)

1. **Oversized full-width SVGs at `1920×1080`:**
   - `.hue-deck-scatter` and `.hue-deck-split-card` force `grid-column: 1 / -1` (`1728px` wide) in `src/app/styles/hue-analytics-deck.css:295-298` with unbounded `.hue-deck-svg { inline-size: 100%; }` (`:216-222`) and `max-inline-size: none` (`:272-275`).
   - Measured rendered sizes: Scatter plot **`1702 × 895.8 px`** (`2.24×` upscale → `53.7px` bubbles, `21.3px` labels); `RiverCompareChart` **`845 × 501.7 px`** (`2.64×` upscale); `RadiusBreakdownChart` **`845 × 361 px`** (`2.82×` upscale).
2. **Scatter plot quadrant label collisions (20 text–circle overlaps at all desktop viewports):**
   - Two extreme urban outliers (Phường Thuận Hóa `13,068/km²`, Phú Xuân) crush the linear X/Y medians to `cx = 84.5` (`22.5px` from left axis) and `cy = 327.3` (`26.7px` from bottom axis).
   - 90% of wards (36/40) cluster in the bottom-left 20%, and circles render *after* `<text>`, burying `"Mật độ thấp – ít điểm"` / `"Low density – few places"` under **17 overlapping ward bubbles** (16–26 across the 4 matrix modes), touching `"0"` (2 circles) and `"Mật độ cao – nhiều điểm"` (1 circle).
3. **Missing max-width, vertical spacing & scroll caps on `/hue`:**
   - `.hue-survey` (`hue-survey.css:2-15`) and `.hue-score` (`hue-score.css:2-12`) omit `max-width` and top margin, stretching to `1904px` flush against the previous card.
   - `ScopeStats` (`hue-stats.css:6`) touches `HueAnalyticsDeck` with `0px` top margin.
   - `HuePointTable` sticky `thead` (`hue-point-table.css:105-114`) is inert because `.hue-point-table-scroll` lacks `max-block-size`; `CoffeeScore` and `Atlas` 40-row tables lack `max-block-size` and sticky `thead`.
   - Below-the-map sections are a long single-column stack with no desktop multi-column organization and no section visibility dropdown/select.
4. **`/hue/compare` chart polish:** `CumulativeCashFlowChart` (`padLeft=56`) risks left-clipping negative million-đồng ticks; `CumulativeCashFlowChart` and `SiteMultiRadiusChart` shrink `9.5px` text to `~8.3–8.7px` and sit left-aligned alone in wide sections.

---

## 4. Proactively Discovered Cross-Page UI, Design System, Responsive & Functional Bugs (R4 + R5)

### Functional & Runtime Visual Bugs
1. **Blank fullscreen button on `/hue/atlas`, `/hue/customers`, `/hue/heritage`:** `src/features/hue/studies/study.css:101-103` sets `.study-map .hue-tools span { display: none; }`, hiding the fullscreen icon inside the toolbar button and leaving a blank white square next to `WeMap`.
2. **Infinite "Loading" state on `/hue/customers`:** `src/features/hue/studies/Customers.tsx:378,387-395,1037` passes `loading={store === null}`; when `localStorage` is empty or unavailable, `store` remains `null` forever.
3. **Mobile `390px` map HUD clipping (`hue-390-top.png`):**
   - Top toolbar clips `"Toàn cản"`, `"Nhãn: bậ"`, and fullscreen icon.
   - Bottom coordinates bar clips `"Sao chép"` and `"GeoJSON"`.
   - `hue-search.css:470-472` pushes search `10.5rem` (`168px`) down when VietMap purpose pills are active.
4. **Basemap switcher glitches:** `Sáng` thumbnail box is flattened/clipped on `/hue`, `/hue/atlas`, `/hue/customers`; on `/hue/heritage`, switcher expands into a tall vertical card covering `Xã A Lưới 2/3/4`.
5. **Desktop `/hue` hero silent clipping (`1024px–1200px`):** `.hue-hero` uses `flex-wrap: nowrap; overflow: hidden;` (`hue-workspace.css:1225-1232`).
6. **Fieldwork Leaflet cluster pin wrapping:** 3-digit cluster counts wrap inside narrow teardrops (`22` / `0`, `16` / `1`).
7. **Empty/missing states:** `Customers.tsx:887-926` empty `<tbody>`, `Customers.tsx:1076` empty `<p>`, `Heritage.tsx:1247` missing positive festival-match feedback, `Atlas.tsx:1080` Pick button label stays `"Chọn"` when already picked, `InquiryStatusLookup.tsx:120` silent clipboard failure.

### Design Tokens, `/impeccable` Craft & Accessibility
8. **Undefined CSS variables:** `--lane-ink-muted`, `--lane-alley`, and `--font-mono` (used 17×) are undefined in `globals.css`.
9. **Palette/token drift:** `.btn-cta` shifts from blue (`#174b68`) to teal (`#05544b`) on hover (`globals.css:351-361`); `.btn-destructive` puts a teal border around red text (`globals.css:385-389`); warm beige leftovers (`#f7f5ef`, `#f4f1ea`) in `compare.css`; thick `2–4px` colored `border-left` accents violating `craft-floor.md` in `compare.css`, `fieldwork.css`, `hue-search.css`, `atlas.css`, `heritage.css`; 3-level nested cards in `compare.css`; Atlas `×` button misaligned by `+10px` via `.hue-clear` (`margin-top: 0.625rem`).
10. **Misleading states:** `study-ai.css:134` shows `cursor: progress` on empty-disabled submit button; `read.css:201` gives non-interactive `.status-stepper li` hover feedback; `StudyAI.tsx:432` applies `.study-ai-suggest` onto `<ul>` instead of wrapper `<div>`.
11. **Accessibility (WCAG):** Unlabeled `role="progressbar"` (`InquiryStatusLookup.tsx:266`), unlabeled `−`/`+` button (`Compare.tsx:3081`), double-state `aria-pressed` toggles (`Customers.tsx:682,825`, `Compare.tsx:2408`), empty `<th scope="col"> </th>` (`Heritage.tsx:1188`), latent `.hue-search-sr` leak (`StudyPointReadout.tsx:468`), missing `tabIndex={-1}` on study `<main>` (`StudyWorkspace.tsx:131`), `StudyAI` missing `aria-live="polite"`.
