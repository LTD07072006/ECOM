# Research Report — Huế Study AT Fixes (AT-01, AT-02, AT-04, AT-05, AT-06)

- **Baseline commit:** `5685a8ac82675c86ff6029e9ff3d28634c047399` (`main`)
- **Scope:** AT-01, AT-02, AT-04, AT-05, AT-06 (**AT-03 explicitly excluded**)
- **Method:** Static trace of primary source files & tests + read-only empirical profiling of `rankTopSites` on the published `public/hue/*.geojson` snapshot (`40` wards / `122,787` vertices, `1` city / `9,366` vertices, `30,444` roads / `341,912` vertices, `2,935` POIs, `970` companies, `1,746` valid candidates).

---

## Executive Summary

| Issue | Primary Files | Root Cause | Fix Strategy (Contract-Safe) |
|---|---|---|---|
| **AT-01** | `Atlas.tsx:427-437, 613-653, 1220`, `study.ts:166-240`, `StudyWorkspace.tsx:107-108, 162-164` | Atlas CTA (`Khách hàng →`) builds `?ward=${picked}&...` from single local `picked` (drops wards 2–3, leaks removed `picked`, misses restored `scope.wards`, and triggers `explicit=true` in `studyScope` which wipes `saved.centers`), whereas `SiteHeader` (`/hue/customers`) restores full `sessionStorage["hue.study.v1"]`. | Build Atlas → Customers CTA via `atlasCustomersHref(scope)` from `scope.wards` (all 1–3 wards) with `from=atlas`; clear stale `picked` on remove/clear; allow `studyScope` to preserve `saved.centers` only on `from=atlas` (when no `sel=` / `survey=`), keeping `SiteHeader` at plain `/hue/customers` and `?sel=wards:...` clearing `centers`. |
| **AT-02** | `Customers.tsx:773-901`, `customers.css:9-55` | `Customers.tsx` passes `scope.wards` to `<StudyMap selectedCodes={scope.wards}>`, `buildScopeKey`, and `scopedSurveySamples`, but **never renders ward names anywhere in the visible UI** — even while `noCenters` copy explicitly refers to "phường đang chọn". | Resolve `scope.wards` → published ward names (`props.code \|\| props.id` → `props.name`, fallback `code`, never double-prefixing `Phường`) and render a prominent scope badge inside `.hue-customers-intro-actions` (zero extra vertical rows at 1366×768) plus a context line inside `.hue-customers-empty-map` when `centers.length === 0`. |
| **AT-04** | `atlas-data.ts:374-448`, `Atlas.tsx:911-943` | `classifyAtlas` always returns 5 fixed `buckets` (including `count: 0, from: null`), and `Atlas.tsx:928-941` renders every bucket verbatim (`—` `0`) plus formats single-value buckets as `X–X`. | Keep `classifyAtlas` returning all 5 buckets (required by `hue-atlas.test.ts:195-210`). Add pure UI helpers `visibleAtlasBuckets()` and `atlasBucketRange()` in `atlas-data.ts` to filter `count > 0` buckets in `Atlas.tsx`, format `fromText === toText` as a single value `X` (not `X–X`), and show an honest empty-metric hint when `0` buckets are populated. |
| **AT-05** | `Atlas.tsx:902-908, 1187-1230, 1291-1493`, `atlas.css:175-180, 428-464`, `Compare.tsx` | (1) `Atlas.tsx:903` renders `So sánh (N) →` linking to `/hue/compare`, which **never reads `hue.atlas.shortlist.v1`** (only `scope.wards`/`scope.centers`); (2) table column 8 is labelled ambiguous `"Chọn"`/`"Đã chọn"` alongside row-click Map Scope; (3) no visual distinction or bridge between Map Scope and Shortlist. | Repoint `Atlas.tsx:902-908` to `#hue-atlas-shortlist` with accurate ready/not-ready label; rename column 8 to `"Rút gọn"` / `"Shortlist"` (`"+ Rút gọn"` / `"Trong DS"`, keeping `white-space: nowrap` & `data-picked`); add clear in-scope row/badge visual cues; add explicit one-click `"Áp dụng danh sách rút gọn làm phạm vi bản đồ"` bridge button in shortlist section. |
| **AT-06** | `site-score.ts`, `roads.ts`, `competition.ts`, `site-candidates.ts`, `site-ranking.ts` | Cold `rankTopSites` (1,746 candidates) takes **9.35 s @ 500 m** and **13.42 s @ 1 km** (warm: **655 ms**). Dominated by: linear 30,444-road box scan + uncached `lineParts()` allocations + 32.4% irrelevant road kinds + duplicate `pointToRoadMetres` (`4.08 s` @ 500 m / `12.84 s` @ 1 km); unindexed 122,787-vertex ward scanlines (`1.89 s` / `5.01 s`); unindexed linear POI/company scans (`1.11 s` / `1.74 s`); 9,366-vertex `insideTerritory` repeated in both `buildSiteCandidates` (`629 ms`) and `prepareSite` (`684 ms`). | Add 100% bit-for-bit identical spatial indices (`WeakMap`-cached): (1) road uniform spatial grid + cached parsed segments + scorable role bitmask + single-pass distance; (2) latitude-band edge index for polygon rings (`competition.ts` + `site-score.ts`) + scanline early-exit; (3) point spatial grid + cached metadata for POIs/companies; (4) `WeakMap` cache for `buildSiteCandidates` + time-sliced yielding keeping `TOP_BATCH_SIZE = 32`. Projected: **9.35 s → ~0.4–0.6 s** cold, **655 ms → <15 ms** warm, **0 math diff**. |

---

## AT-01 — Hai đường điều hướng sang Khách hàng truyền phạm vi khác nhau

### 1. All Navigation Paths to `/hue/customers`

| Path | Location | Current `href` / Behavior | Scope Received on `/hue/customers` |
|---|---|---|---|
| **Top Nav (Desktop, Sheet, Mobile)** | `src/components/SiteHeader.tsx:135, 278-295, 356-360` | Plain `/hue/customers` (no query) | `StudyWorkspace.tsx:107-108` calls `studyScope("", stored, loaded)` → `explicit = false` → restores full `saved.wards` (up to 3), `saved.centers`, `saved.industry`, `saved.radiusKm` from `sessionStorage["hue.study.v1"]`. |
| **Footer** | `src/components/SiteFooter.tsx:10, 48-54` | Plain `/hue/customers` | Same as `SiteHeader`. |
| **Atlas Study CTA (`Khách hàng →`)** | `src/features/hue/studies/Atlas.tsx:427-437` → `StudyWorkspace.tsx:167, 213-219` | When `picked !== null`: `/hue/customers?ward=${picked}&radius=${scope.radiusKm}&industry=${scope.industry}`. When `picked === null`: `/hue/customers`. | When `picked !== null`: `studyScope(search, stored, loaded)` sets `explicit = true` (`study.ts:174-181`) → `wards = [picked]` (single ward), `centers = []` (wipes `saved.centers`), `industry`, `radiusKm`. |
| **Compare / StudyAI / Guide links** | `Compare.tsx:2622`, `study-ai.ts:493`, `guide-content.ts:83` | Plain `/hue/customers` | Restores `sessionStorage["hue.study.v1"]`. |

### 2. Exact Inconsistencies Found

1. **Multi-ward truncation (`Atlas.tsx:428-437`):** `scope.wards` holds up to `3` wards (`scopeLimit = 3`, persisted to `hue.study.v1` by `StudyWorkspace.tsx:163`). Clicking `SiteHeader` `/hue/customers` carries all `2–3` wards. Clicking CTA `Khách hàng →` only emits `ward=${picked}` — silently dropping the other 1–2 wards.
2. **Stale `picked` after deselection (`Atlas.tsx:613-625, 1220`):**
   - `toggleScope(code)` removes `code` from `scope.wards` (`Atlas.tsx:614-618`) without clearing `picked`.
   - `Bỏ chọn cả phạm vi` (`Atlas.tsx:1220`) calls `update({ wards: [] })` without clearing `picked`.
   - Result: After removing all wards (`0/3 địa bàn`), `SiteHeader` passes `wards: []`, while CTA `Khách hàng →` still carries `?ward=<removed-code>` and resurrects the removed ward in Customers.
3. **Pre-existing `scope.wards` ignored by CTA (`Atlas.tsx:427-429`):** Opening `/hue/atlas?sel=wards:19789` or returning to `/hue/atlas` with `scope.wards = ["19789"]` leaves `picked === null`, so `reportNextAction` is never invoked and the CTA omits `?ward=...` (violating D17–18 if `sessionStorage` is disabled or opened in a new tab).
4. **`explicit = true` wipes `saved.centers` (`study.ts:174-205`):** If the user already placed A/B centers in the tab (e.g., Customers/Compare → Atlas → Customers), clicking `SiteHeader` keeps `saved.centers` (`explicit = false`), whereas clicking Atlas CTA sets `explicit = true` with `state.surveyCenters = []` and wipes `centers` to `[]`.

### 3. Existing Test Contracts That Must Be Preserved

- **`tests/e2e/shell-navigation.spec.ts:13, 21, 95`**, **`tests/e2e/hue-studies.spec.ts:252, 257`**, **`tests/e2e/hue-live-qa.spec.ts:117-118`**, **`tests/smoke/home.test.ts:119`**: `SiteHeader` link to Customers MUST stay exact `href="/hue/customers"` (no query string).
- **`tests/features/hue-study.test.ts:25-33`**: `studyScope("?sel=wards:19789&radius=5", previous)` (where `previous.centers = demoCenters`) MUST return `{ wards: ["19789"], centers: [], industry: "cafe", radiusKm: 5 }`. External ward-selection links must never inherit old centers and never auto-synthesize a center.
- **`tests/features/hue-study.test.ts:37-43`** & **`share-state.ts:8, 692`**: Private `centers` coordinates MUST NEVER be written into URLs unasked.
- **`docs/hue/day2-handoff.md:25` (D17–18)**: *"Chọn phường rồi dùng CTA Khách hàng truyền mã, ngành, bán kính, không sinh tâm."*
- **`tests/features/hue-compare-fieldwork-link.test.ts:179`**: `studyNextHref("atlas")` (with no handoff) MUST return `"/hue/customers"`.
- **`tests/features/hue-research-session.test.ts:170-172`**: `studyScope("returned=fieldwork", study)` MUST still return `study` (non-explicit query preserves `saved`).

### 4. Concrete Fix Plan (AT-01)

1. **`src/features/hue/studies/study.ts`**:
   - Add pure helper `atlasCustomersHref(scope: Pick<StudyScope, "wards" | "industry" | "radiusKm">): string | null`:
     - If `scope.wards.length === 0`, return `null` (so `StudyWorkspace` falls back to plain `/hue/customers`).
     - Otherwise return `"/hue/customers?" + new URLSearchParams({ from: "atlas", ward: scope.wards.slice(0, 3).join(","), radius: String(scope.radiusKm), industry: scope.industry }).toString()`.
     - Never includes `survey` / coordinates; never synthesizes a center.
   - In `studyScope(query, stored, data)` (`study.ts:166-240`):
     - Parse `const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);`
     - `const fromAtlas = params.get("from") === "atlas" && !state.selection && state.surveyCenters.length === 0;`
     - For `centers`:
       ```ts
       const centers = explicit
           ? center
               ? [center]
               : fromAtlas
                   ? saved.centers
                   : state.surveyCenters
           : saved.centers;
       ```
     - **Verification against every contract:**
       - Fresh session (`saved.centers = []`) + Atlas CTA (`?from=atlas&ward=19789,19753&radius=0.5&industry=cafe`) → `wards: ["19789", "19753"], centers: []` (no center synthesized; D17–18 satisfied; works even in new tab without `sessionStorage`!).
       - Existing A/B session (`saved.centers = [A, B]`) + Atlas CTA vs `SiteHeader` `/hue/customers` → **both** yield identical `{ wards: scope.wards, centers: [A, B], industry: scope.industry, radiusKm: scope.radiusKm }`!
       - External deep link `?sel=wards:19789&radius=5` → `fromAtlas === false` → `centers: []` (`hue-study.test.ts:27` preserved 100%).
2. **`src/features/hue/studies/Atlas.tsx`**:
   - Replace `picked`-driven `useEffect` (`Atlas.tsx:428-437`) with `scope.wards`-driven handoff:
     ```ts
     useEffect(() => {
         if (!reportNextAction) return;
         const href = atlasCustomersHref(scope);
         reportNextAction(href ? { href } : null);
         return () => reportNextAction(null);
     }, [reportNextAction, scope.wards, scope.industry, scope.radiusKm]);
     ```
   - Sync/clear stale `picked`:
     - In `toggleScope` (`Atlas.tsx:614-618`), when removing `code`, if `picked === code`, set `setPicked(remaining.at(-1) ?? null)`.
     - In `Bỏ chọn cả phạm vi` (`Atlas.tsx:1220`), call `setPicked(null)` alongside `update({ wards: [] })`.
     - Add a guard effect (or derive effective highlight) so if `picked && !scope.wards.includes(picked)` after a reset (`StudyWorkspace.tsx:280`), `picked` clears cleanly.
3. **`src/features/hue/studies/StudyWorkspace.tsx`** (optional safety hardening):
   - Keep `useEffect` persisting `scope` to `sessionStorage`, and also call `storeStudyScope` synchronously inside `update`'s updater callback or before navigation so rapid programmatic clicks on `SiteHeader` never read a pre-effect `sessionStorage`.

---

## AT-02 — Tên phường chưa nổi bật sau khi chuyển sang Khách hàng

### 1. Root Cause

- In `src/features/hue/studies/Customers.tsx`, `scope.wards` is only wired to:
  - `buildScopeKey` (`Customers.tsx:464`) — internal storage key
  - `selectResearchEvidenceSummary` (`Customers.tsx:598`) — hidden inside closed `EvidenceDrawer`
  - `scopedSurveySamples` (`Customers.tsx:681`) — bottom-of-page survey aggregate
  - `<StudyMap selectedCodes={scope.wards} />` (`Customers.tsx:853`) — subtle boundary outline only
- The top bar `.hue-customers-intro` (`Customers.tsx:773-834`) displays only industry (`Quán cà phê`) and radius (`500 m`). The empty-map prompt `.hue-customers-empty-map` (`Customers.tsx:874-900`) and panel `noCenters` note (`Customers.tsx:98-99`: *"Trang không tự lấy tâm hình học từ phường đang chọn"*) reference a selected ward without ever displaying its name.

### 2. Existing Test & Layout Contracts to Preserve

- **Viewport / Above-the-fold map budget (`tests/e2e/hue-research-session.spec.ts:378-406, 434-489` — D09):** At both `1366×768` and `1440×900` (empty state AND after loading 2 demo centers with `.rf-survey-launch` visible), `.study-map` MUST have **`>= 300 px` visible height at `scrollY === 0`** and **`scrollWidth <= clientWidth` (`0` overflow)**.
- **Mobile horizontal overflow (`tests/e2e/hue-studies.spec.ts:175-180`):** `scrollWidth <= innerWidth` at `390×844` (EN) and `1366×768` (VI).
- **Empty state contract (`tests/e2e/hue-research-session.spec.ts:97-143` — D19):** Must NEVER auto-create a center from `scope.wards`; empty-map region must retain explicit `Đặt tâm A trên bản đồ` and `Tải hai tâm ví dụ công khai` buttons.
- **No double admin prefix (`tests/e2e/hue-live-qa.spec.ts:328` pattern):** `data.wards` `properties.name` already includes `"Phường "` / `"Xã "` (e.g. `"Phường Thuận Hóa"`); NEVER prepend `"Phường "`.
- **Minimal-fixture resilience (`tests/features/hue-customers.test.ts:79, 501`):** Unit test passes `scope.wards = ["19789"]` with `data.wards = collection([])`; name lookup must gracefully fall back to the raw ward code `"19789"`.
- **Guide label check (`tests/features/hue-guide.test.ts:384-395`)** & **Customers unit tests (`tests/features/hue-customers.test.ts:523-560, 690-737`)**: Keep all existing headings, total labels, and intro assertions intact.

### 3. Concrete Fix Plan (AT-02)

1. **Resolve ward names in `Customers.tsx`** (via `useMemo` over `data.wards` and `scope.wards`):
   - Build a `Map<string, string>` from `data.wards?.features ?? []` reading `code = (props.code || props.id)` → `name = props.name || code`.
   - Map `scope.wards` to `{ code, name: wardNameMap.get(code) ?? code }`.
2. **Prominent scope badge in `.hue-customers-intro-actions` (`Customers.tsx:804-833`):**
   - When `selectedWards.length > 0`, render **first** inside `.hue-customers-intro-actions`:
     ```tsx
     <span
       className="hue-customers-scope-badge"
       data-testid="customers-ward-scope"
     >
       {locale === "vi"
         ? `${selectedWards.length > 1 ? `Địa bàn (${selectedWards.length})` : "Địa bàn"}: ${selectedWards.map((w) => w.name).join(", ")}`
         : `${selectedWards.length > 1 ? `Areas (${selectedWards.length})` : "Area"}: ${selectedWards.map((w) => w.name).join(", ")}`}
     </span>
     ```
   - Style `.hue-customers-scope-badge` in `src/features/hue/studies/customers.css` with high visual salience (`background: var(--lane-teal-tint); border-color: var(--accent-teal-deep); color: var(--accent-teal-deep); font-weight: 650; max-inline-size: 100%; overflow-wrap: anywhere;`) — sits inline in the existing `.hue-customers-intro` row so it adds **0 px** of vertical height on `1366×768` and `1440×900` (preserving the `>= 300 px` map height budget!).
3. **Contextual ward cue inside `.hue-customers-empty-map` (`Customers.tsx:874-900`) & panel empty note (`Customers.tsx:1199-1203`):**
   - Inside `.hue-customers-empty-map` (floated over the map canvas — **0 px** layout height cost), when `selectedWards.length > 0`, render a concise highlighted line:
     - VI: `Phạm vi địa bàn: ${selectedWards.map((w) => w.name).join(", ")}`
     - EN: `Selected area: ${selectedWards.map((w) => w.name).join(", ")}`
   - Keep the explicit copy explaining no center is auto-created and keep both explicit CTA buttons unchanged.
   - Optionally in `.hue-customers-intro` `<p>` (left side), keep the existing sentence compact (avoid wrapping to 3+ lines on `1366×768` which would shrink visible map height).

---

## AT-04 — Sau lọc chỉ còn một địa bàn, chú giải vẫn có các khoảng trống

### 1. Root Cause

- `classifyAtlas(rows, key, bins = 5)` (`src/features/hue/studies/atlas-data.ts:374-448`) always creates `count = 5` buckets (`index: 0..4`). When exclusion thresholds leave only 1 unit (e.g. Thuận Hóa, density `13,068`), bucket `0` gets `count: 1, from: 13067.76, to: 13067.76` while buckets `1..4` have `count: 0, from: null, to: null`.
- `Atlas.tsx:927-942` iterates over all `classification.buckets` without filtering:
  - Renders 4 empty rows showing **`—`** with count **`0`**.
  - Formats the single-unit bucket as **`13.068–13.068`** (`from === to` or same rounded display string).
  - If exclusions drop all 40 units (`kept.length === 0`), it renders 5 empty **`—` `0`** rows.

### 2. Existing Test Contracts That Must Be Preserved

- **`tests/features/hue-atlas.test.ts:192-211`**: Explicitly asserts `classifyAtlas(rows, "population")` returns `buckets` of length `5`, counts `[1, 1, 1, 1, 0]`, and `buckets[4].from === null`. **Therefore `classifyAtlas` MUST NOT drop empty buckets.**
- **`tests/features/hue-p1-denominators-evidence.test.ts:408-441`**: Asserts `classifyAtlas` `notRecorded` / `fill` counts and `Chưa ghi nhận trong mẫu` / `Not recorded in sample` legend rows.
- **`tests/features/hue-atlas-above-fold.test.ts:118-175`**: Asserts `Chú giải` sits after `hue-atlas-ranking` and before `hue-atlas-3d` and `Điều kiện loại trừ`; asserts folded `copy.classNote` still contains `"Năm lớp chia theo phân vị"`. **Do NOT alter `copy.classNote`.**

### 3. Concrete Fix Plan (AT-04)

1. **`src/features/hue/studies/atlas-data.ts`** (keep `classifyAtlas` 100% unchanged; add two pure display helpers):
   - `visibleAtlasBuckets(buckets: readonly AtlasBucket[]): AtlasBucket[]`:
     ```ts
     export function visibleAtlasBuckets(
       buckets: readonly AtlasBucket[],
     ): AtlasBucket[] {
       return buckets.filter(
         (bucket) =>
           bucket.count > 0 && bucket.from !== null && bucket.to !== null,
       );
     }
     ```
   - `atlasBucketRange(bucket: AtlasBucket, metric: AtlasMetric, locale: Locale): string`:
     ```ts
     export function atlasBucketRange(
       bucket: AtlasBucket,
       metric: AtlasMetric,
       locale: Locale,
     ): string {
       if (bucket.from === null || bucket.to === null) return "—";
       const from = atlasNumber(bucket.from, metric.decimals, locale);
       const to = atlasNumber(bucket.to, metric.decimals, locale);
       return from === to ? from : `${from}–${to}`;
     }
     ```
     - Comparing formatted strings (`from === to`) handles both exact `bucket.from === bucket.to` (single unit or ties) AND distinct floats that format identically at `metric.decimals` (avoiding `12.548–12.548`).
2. **`src/features/hue/studies/Atlas.tsx:926-943`**:
   - Compute `const populatedBuckets = visibleAtlasBuckets(classification.buckets);`
   - When `!active.categorical`:
     - If `populatedBuckets.length > 0`, render `<ul className="hue-atlas-legend">` with `populatedBuckets` and `atlasBucketRange(bucket, active, locale)`.
     - If `populatedBuckets.length === 0`, render a concise `.hue-hint` status line (VI: `"Không có đơn vị đang giữ nào có số liệu cho chỉ tiêu này."`, EN: `"No kept unit has a figure for this metric."`) instead of 5 empty `— 0` rows — while keeping the secondary status legend (`noFigure` when `missingCodes.size > 0` or keeping it, `notRecorded`, `excluded`) below it.
   - Note on `noFigure` (`Atlas.tsx:946-953`): currently shows `Chưa có số liệu` `0` even when `missingCodes.size === 0`; keeping it gated on `missingCodes.size > 0` (matching `notRecorded` and `excluded`) OR keeping it visible when no buckets exist is cleaner — verify no test expects `Chưa có số liệu` when `missingCodes.size === 0` (confirmed: `hue-atlas*.test.ts` and `hue-p1-denominators-evidence.test.ts` do not).

---

## AT-05 — Phạm vi bản đồ và danh sách rút gọn dễ bị nhầm

### 1. Root Causes & Collision Points

1. **Broken cross-page link (`Atlas.tsx:902-908`):**
   ```tsx
   {shortlist.length >= shortlistMin ? (
     <Link className="hue-atlas-compare-link" href="/hue/compare">
       {locale === "vi"
         ? `So sánh (${shortlist.length}) →`
         : `Compare (${shortlist.length}) →`}
     </Link>
   ) : null}
   ```
   - **`Compare.tsx` NEVER reads `hue.atlas.shortlist.v1`** (verified by grep across `Compare.tsx`: it only uses `scope.wards` and `scope.centers`).
   - Clicking `So sánh (2) →` navigates to `/hue/compare` without carrying the shortlisted wards, AND appears even when `shortlistReady(shortlist)` is `false` (before reasons are filled in). Meanwhile the real shortlist comparison table lives on the same page at `#hue-atlas-shortlist` (`Atlas.tsx:1456-1492`).
2. **Ambiguous controls in `Bảng đơn vị` (`Atlas.tsx:1291-1398`):**
   - Column 1 (`Đơn vị`): clicking the ward name adds it to **Map Scope** (`scope.wards`, max 3, session-scoped via `hue.study.v1`), but `aria-pressed="true"` only removes the dotted underline (`atlas.css:439-443`) — very low visual salience.
   - Column 8 (`Chọn` / `Đã chọn`, EN `Pick` / `Picked`): adds/removes from **Shortlist** (`hue.atlas.shortlist.v1`, max 3, `localStorage`), using the same verb ("chọn") as the page H1 (`Chọn địa bàn`) and Map Scope (`Bỏ chọn cả phạm vi`).
   - Table caption (`Atlas.tsx:1296-1303`) mixes both counters on one line (`Đang xem 1 địa bàn · 1/3 nơi đã chọn, cần ít nhất 2`).
3. **Separated sections with no bridge (`Atlas.tsx:1187-1230` vs `1400-1493`):**
   - Map Scope and Shortlist sit hundreds of pixels apart (separated by Banks table + 40-row Units table), both capped at `/3`, with no way to apply a vetted Shortlist as Map Scope.

### 2. Existing Test Contracts That Must Be Preserved

- **`tests/features/hue-study-qa05-qa07.test.ts:119-138`** & **`tests/e2e/hue-qa-matrix.spec.ts:1073-1109` (QA-07)**:
  - Keep `section[aria-labelledby="hue-atlas-scope"]` heading text `"Phạm vi bản đồ (0/3 địa bàn)"` / `"Phạm vi bản đồ (1/3 địa bàn)"`.
  - Keep button text `"Bỏ chọn cả phạm vi"`.
  - Keep `section[aria-labelledby="hue-atlas-wards"]` `tbody tr th button` with `data-ward={row.code}`, `aria-pressed={scope.wards.includes(row.code)}`, and `onClick={() => selectWard(row.code)}`.
  - Keep `const selectWard =` calling `setPicked(code)` and `addScope(code)`.
- **`tests/features/hue-study-tab-fixes.test.ts:263-270` (§5.4b)**: `.hue-atlas tbody td button {` MUST retain `white-space: nowrap`.
- **`tests/features/hue-atlas-above-fold.test.ts:117-208`**: Keep panel order (Ranking → Legend → 2D/3D → Exclusions) and no `!important` in `atlas.css`.
- **`tests/features/hue-atlas.test.ts`** & **`tests/features/hue-guide.test.ts:28`**: Keep `shortlistStorageKey = "hue.atlas.shortlist.v1"` and all `atlas-data.ts` shortlist APIs unchanged.

### 3. Concrete Fix Plan (AT-05)

1. **Fix `Atlas.tsx:902-908` link target & copy:**
   - Replace `<Link href="/hue/compare">` with an in-page anchor `<a className="hue-atlas-compare-link" href="#hue-atlas-shortlist">`:
     - When `ready`: VI `So sánh danh sách rút gọn (${shortlist.length}) ↓` / EN `Compare shortlist (${shortlist.length}) ↓`
     - When `shortlist.length >= shortlistMin && !ready`: VI `Ghi lý do danh sách rút gọn (${shortlist.length}) ↓` / EN `Write shortlist reasons (${shortlist.length}) ↓`
2. **Disambiguate `Bảng đơn vị` columns & row states (`Atlas.tsx:1291-1398`, `atlas.css`):**
   - Column 8 header (`columnAdd`): change `"Chọn"` → **`"Rút gọn"`** (VI), `"Pick"` → **`"Shortlist"`** (EN).
   - Column 8 button text: change `"Chọn"` / `"Đã chọn"` → **`"+ Rút gọn"`** / **`"Trong DS"`** (VI), **`"+ Shortlist"`** / **`"Shortlisted"`** (EN), keeping `data-picked={picked ? "true" : "false"}` and `white-space: nowrap`.
   - Column 1 (`Đơn vị`): add `data-in-scope={scope.wards.includes(row.code) ? "true" : undefined}` on `<tr>` (styled with subtle teal left highlight/tint in `atlas.css`) and a small visual inline pill (`Phạm vi` / `Scope`) next to the ward name when in `scope.wards` (without changing `button`'s `data-ward`, `aria-pressed`, or accessible name match for `"Phường Thuận Hóa"`).
   - Update `wardHint`, `scopeNote`, and `shortlistHeading` (`Danh sách rút gọn 2–3 nơi` / `Shortlist of 2–3 places`) + `shortlistHint` to state clearly:
     - **Phạm vi bản đồ (`scope.wards`)** = địa bàn tô nổi trên bản đồ và mang sang tab **Khách hàng** / **Mặt bằng** (lưu theo phiên thẻ).
     - **Danh sách rút gọn (`shortlist`)** = 2–3 địa bàn có lý do để so sánh song song ngay trên trang **Địa bàn** (lưu trình duyệt).
3. **Add explicit one-click bridge in `#hue-atlas-shortlist` (`Atlas.tsx:1400-1455`):**
   - When `shortlist.length > 0`, add a button `"Đưa danh sách rút gọn vào phạm vi bản đồ"` / `"Apply shortlist to map scope"` (`onClick={() => { const codes = shortlist.map((e) => e.code).slice(0, scopeLimit); update({ wards: codes }); setPicked(codes[0] ?? null); }}`), disabled when `scope.wards` already matches the shortlist codes in set/order.
4. **Update prose in `src/features/hue/guide/guide-content.ts:451-452`** to match the renamed `"Rút gọn"` / `"Shortlist"` column (safe: `hue-guide.test.ts` does not assert `"Chọn"`/`"Pick"`).

---

## AT-06 — Top 5 có thể mất nhiều thời gian ở lượt đầu

### 1. Empirical Profiling on Real Published Snapshot (`public/hue/*.geojson`)

Measured via read-only Bun script against `SITE_REFERENCE_VERSION` (`1,746` valid named POI candidates from `2,935` POIs, `40` wards with `122,787` total vertices, `1` city polygon with `9,366` vertices, `30,444` roads with `341,912` total vertices, `970` companies):

| Operation (1,746 candidates, `cafe`, citywide) | 500 m (ms) | Share (500 m) | 1,000 m (ms) | Share (1 km) | Key Metric |
|---|---:|---:|---:|---:|---|
| `roadsBoxScanAndDist` | **4,077.8** | **43.6%** | **12,837.2** | **~64%** | `30,444` boxes scanned linearly × `1,746` = `53.2M` checks; avg `170.6` (`500m`) / `520.4` (`1km`) `pointToRoadMetres` calls/cand; `9,869` (`32.4%`) roads are neither major nor local! |
| `wardCircleIntersection` | **1,892.4** | **20.2%** | **5,008.5** | **~25%** | `122,787` vertices across 40 wards; `ringEdgesInBand` scans all vertices of every bbox-overlapping ward per candidate (`20–30M` edge checks + array allocations) |
| `poisScan` (`pointsInRadius` + `pointProperties`) | **814.3** | **8.7%** | **1,448.9** | **~7%** | No spatial grid: `2,935 × 1,746 = 5.12M` Haversine calls + `{lon,lat}` allocations; `pointProperties` called twice per hit (`113.5` / `288.7` avg hits) |
| `insideTerritory` (in `prepareSite`) | **683.8** | **7.3%** | **642.6** | **~3%** | Linear ray-cast across all `9,366` city vertices × `1,746` = `16.4M` edge checks |
| `buildSiteCandidates` | **629.1** | **6.7%** | **629.1** | **~3%** | Uncached + runs same unindexed `9,366`-vertex `insideTerritory` on ~`1,750` POIs; also makes **warm** runs take **`654.8 ms`** |
| `companiesScan` | **292.0** | **3.1%** | **287.7** | **~1.5%** | No spatial grid: `970 × 1,746 = 1.69M` Haversine calls |
| Remainder (`wardAt`, `referenceSamples` `.map()`, `layerCountsSignature`, `topSiteSensitivity`, `55` batch yields) | **~965.2** | **10.3%** | — | — | In Chromium, `55 × setTimeout(resolve, 0)` adds `220–800 ms` of 4 ms+ timer clamping + 55 React re-renders |
| **Total `rankTopSites` cold (Bun)** | **9,354.6 ms** | **100%** | **13,422.2 ms** | **100%** | **Warm @ 500 m: `654.8 ms`** (almost entirely uncached `buildSiteCandidates`!) |

Road dataset breakdown (`public/hue/roads.geojson`):
- Total: `30,444` features (`341,912` vertices, avg `11.2` vertices/road)
- Major (`motorway`/`trunk`/`primary`/`secondary` + `_link`): `1,821` (`6.0%`)
- Local (`alley === true || kind === "residential"`): `18,754` (`61.6%`)
- **Neither major nor local (ignored by `rawPillars`!)**: **`9,869` (`32.4%`)**

### 2. Exact Hot-Loop Bottlenecks Identified

1. **`roads.ts:89-113, 454-494` (`pointToRoadMetres`)**:
   - Calls `lineParts(feature.geometry)` → `positions(coords)` which **allocates a new `Position[]` and copies every `[lon, lat]` tuple on every single call** (~`298,000` calls @ 500 m, ~`909,000` calls @ 1 km!).
   - Calls `Math.cos((point[1] * Math.PI) / 180)` inside `pointToSegmentMetres` on **every segment** (~`3M–10M` trig calls!).
   - Calls `Math.hypot` on every segment instead of comparing squared metres and calling `Math.hypot` once for the winning segment.
2. **`site-score.ts:440-482, 1081-1111` (`roadsFromBoxes` + `rawPillars`)**:
   - Linear scan over all `30,444` road boxes on every candidate instead of a uniform spatial grid built from `RoadBoxes` (or `boxOfGeometry`).
   - Evaluates `pointToRoadMetres` on `9,869` non-major, non-local road features that `rawPillars` immediately discards.
   - `roadsInRadius` computes `pointToRoadMetres` to filter, discards the distance, and then `rawPillars:1091` calls `pointToRoadMetres` a **second time** for every major road.
   - `majorRoadKinds.includes(props.kind)` does an O(8) array scan per road instead of `Set.has` / precomputed role table.
3. **`competition.ts:532-585` & `site-score.ts:575-586, 620-780` (Polygon Ray-Casting & Scanline)**:
   - `ringContains` linearly loops over all `9,366` city vertices (twice per candidate: once in `buildSiteCandidates`, once in `prepareSite`) and ~`3,000` ward vertices in `wardAt`.
   - `intersectCircleWithCells` calls `ringEdgesInBand` over all vertices of every bbox-overlapping ward on every candidate (`site-score.ts:708-729`), allocating fresh `Edge[]` tuples per candidate, allocates `xs`/`flags`/`assigned`/`inWard` per row × 25 rows, and continues testing remaining wards on a scanline even after `100%` of `rowLons` are assigned.
4. **`site-score.ts:373-386, 1027-1071` (`pointsInRadius` + `pointProperties`)**:
   - Linear scan over all `2,935` POIs + `970` companies per candidate (no spatial grid!).
   - `pointProperties(feature)` (`points.ts:90-119`) is uncached and called **twice** per hit POI (`site-score.ts:1034` and `competition.ts:155`).
5. **`site-candidates.ts:119-216` + `site-ranking.ts:60, 192-194, 267-311`**:
   - `buildSiteCandidates` has no cache, causing warm runs to still pay `629 ms`.
   - `rankTopSites` yields unconditionally via `setTimeout(resolve, 0)` every 32 candidates (`55` yields = `220–800 ms` Chromium timer clamp + 55 React re-renders).

### 3. Existing Test Contracts That Must Be Preserved

- **Bit-for-bit scoring & parity (`tests/features/hue-top-sites-ranking.test.ts:336-476`, `tests/features/hue-site-reference.test.ts:207-352`, `tests/features/hue-site-score-regression.test.ts:52-191`):**
  - `SITE_FORMULA_VERSION === "hue-site-score.v2"`, `SITE_CANDIDATE_RULES === "hue-site-candidates.v1"`, `CIRCLE_GRID_N = 25` (`489` samples), exact `distanceKm <= radiusKm`, exact `pointToRoadMetres <= radiusKm * 1000`, exact midrank percentiles, exact tie-breaking (`TOP_TIE_EPSILON = 1e-6`), exact `topSiteSensitivity` matrix, and fast vs direct equivalence (`SITE_REFERENCE_SAMPLES`).
- **Batch progress & mid-run abort contract (`tests/features/hue-top-sites-ranking.test.ts:421-428, 840-851`):**
  - `progress.calls` MUST start with `[0, total]`, end with `[total, total]`, increase strictly, and when aborting on `done > 0` for `42` items MUST equal `[[0, 42], [32, 42]]` → **keep `TOP_BATCH_SIZE = 32` for progress reporting & abort checks!**
- **Cancel button reachability (`tests/e2e/hue-top-sites.spec.ts:126-128`):** First yield must still allow the browser to paint and handle a cancel click before completing a large run.
- **Immutability / reversed-input determinism (`tests/features/hue-top-sites-candidates.test.ts:219-227, 315-323`):** `WeakMap` caches keyed on `FeatureCollection` object identity automatically miss when a test passes a newly constructed/reversed `FeatureCollection`.

### 4. Concrete Optimization Plan (AT-06 — Zero Math Change)

1. **Polygon Latitude-Band Edge Index (`competition.ts` + `site-score.ts`)**:
   - Build a `WeakMap<Position[], RingBandIndex>` on any ring with `>= 32` vertices:
     - Store `[minX, minY, maxX, maxY]`, uniform `bandCount` (`min(256, max(16, ceil(len / 16)))`), flat `Float64Array` of non-horizontal edges `[x0, y0, x1, y1]`, and per-band `Int32Array` edge index lists.
     - Keep exact IEEE-754 crossing test `y0 > lat !== y1 > lat` and `((x1 - x0) * (lat - y0)) / (y1 - y0) + x0` (same edge ordering & arithmetic as `ringContains` / `scanlineRingFlags`).
   - Use it in `ringContains` (`competition.ts:532`) → accelerates `insideTerritory`, `geometryContains`, `buildSiteCandidates`, and `wardAt` by **30–100×**.
   - Export/reuse the same `RingBandIndex` in `intersectCircleWithCells` (`site-score.ts:664-780`):
     - Query each scanline `rowLat` directly against the single band for `rowLat` (eliminating `ringEdgesInBand` scanning 122,787 vertices per candidate!).
     - Skip candidate wards whose `cell.box` does not overlap `[rowLons[0], rowLat, rowLons[rowLons.length - 1], rowLat]`.
     - Track `assignedCount` per scanline row and `break` as soon as `assignedCount === rowLons.length` (preserves exact first-match-in-published-order while skipping remaining neighbor wards for interior rows).
     - Reuse module-level scratch arrays (`xs`, `assigned`, `inWard`) instead of allocating per row.
2. **Cached Road Segments + Scorable Road Spatial Grid + Single-Pass Distance (`roads.ts` + `site-score.ts`)**:
   - In `roads.ts`: cache `lineParts(geometry)` in a `WeakMap<GeoJSON.Geometry, Position[][]>` (or flat `Float64Array` per part). In `pointToRoadMetres(point, feature)`, hoist `scaleX = EQUATOR_M * Math.cos((point[1] * Math.PI) / 180)` outside the segment loop, track minimum squared distance `(bestDx, bestDy)` in the inner loop, and call `Math.hypot(bestDx, bestDy)` once at return (bit-for-bit identical!).
   - In `site-score.ts`: build a `WeakMap<GeoJSON.FeatureCollection, RoadSpatialIndex>` once per `data.roads`:
     - Uses `roadBoxes(data)` quads when present (fast decode, <5 ms), else `boxOfGeometry`.
     - Indexes features into a uniform grid (`cellDeg = 0.01`) with a `Uint8Array` role flag (`0 = other`, `1 = major`, `2 = local`), pre-parsed `id`/`name`/`kind` for major roads, and flat `Float64Array` boxes `[west, south, east, north]`.
     - `rawPillars` queries ONLY scorable roads (`role === 1 || role === 2`, skipping `9,869` irrelevant roads = `32.4%` fewer checks), deduplicates grid hits with a reusable generation-counter `Int32Array` (zero `Set` allocation), and computes `pointToRoadMetres` **once** per candidate road (reusing `meters` for `nearestMajorRoad`, eliminating the 2nd distance pass).
     - Public `nearestRoadWithin` / `roadsInRadius` keeps querying all roads via the all-road grid for exact behavior.
3. **Point Spatial Grid + Pre-parsed Metadata (`site-score.ts` & `points.ts`)**:
   - Cache `pointProperties` in a `WeakMap<GeoJSON.Feature, PointProperties>` in `points.ts` (note: check no caller mutates the returned object — or return cached readonly metadata inside `site-score.ts`'s `PointGrid` to be 100% mutation-proof!).
   - Build a `WeakMap<GeoJSON.FeatureCollection, PointGrid>` (`cellDeg = 0.015`) over `uniqueFeaturesOf(collection)` storing flat `Float64Array` `lons`/`lats` + pre-classified POI `id`/`kind`/`group` and company `role` (`review` / `establishment` / `companyPoint`).
   - Query cells intersecting conservatively padded `circleBox(point, radiusKm)` (`±1e-5°` padding), then apply the exact `distanceKm(point, coords) <= radiusKm` predicate.
4. **Candidate Cache + Per-Batch Hoisting + Time-Sliced Yielding (`site-candidates.ts`, `site-score.ts`, `site-ranking.ts`)**:
   - Cache `buildSiteCandidates(data, wardCode)` in nested `WeakMap`s keyed on `(data.pois, data.wards, data.city)` + `wardCode` (returning shallow clones of `{ candidates, rejected }` so callers cannot mutate the cache).
   - In `scoreSitesDetailed` (`site-score.ts:2244`), precompute `layerCountsSignature(data)` and reference sample arrays (`demandVals`, `negCompVals`, `accessVals`, `wardCodeSet`) **once per call** instead of per pin.
   - In `rankTopSites` (`site-ranking.ts:267-311`), keep `TOP_BATCH_SIZE = 32`, keep calling `onProgress(scored, total)` + `throwIfAborted(signal)` every 32 items (preserving `[[0, 42], [32, 42]]`), and only `await yieldToMain()` on `start === 0` or when `performance.now() - sliceStart >= 16` ms (avoiding 55 forced browser timer clamps while remaining immediately cancellable and responsive at 60 fps).

### 5. Verification Plan for AT-06 Bit-for-Bit Equivalence

Before and after implementing AT-06, run a snapshot diff test comparing ALL `1,746` candidates (`scoreRaw`, `score`, `percentilesRaw`, `percentiles`, `proxyRaw`, `companies`, `matchedPoiCount`, `countedCompetitorCount`, `main`, `local`, `nearestMajorRoad`, `sampleSize`, `missingAxes`, `axisStates`, `wardShares`) plus `topSiteSensitivity` across `cafe` & `restaurant` at `0.25`, `0.5`, `0.75`, `1` km, alongside existing `hue-top-sites-ranking.test.ts`, `hue-site-reference.test.ts`, and `hue-site-score-regression.test.ts`.
