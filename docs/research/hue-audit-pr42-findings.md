# ECOM Huế — Post-PR #42 Audit Research Findings

- **Base commit:** `ae3e928` (`feat/hue-vietmap-clarity-p0p1`)
- **Method:** 4 parallel read-only `gemini-helium` research workers inspecting primary source code and live GeoJSON datasets under `public/hue/`.

## R1 (P0.1)

Commit SHA: `ae3e928` (`feat/hue-vietmap-clarity-p0p1`)  
Method: Read-only static inspection of `HueWorkspace.tsx`, `share-state.ts`, `useHueShare.ts`, `hue-display-policy.ts`, `wemap-map.ts`, `HueMap.tsx`, `HueMapProviders.tsx`, `HueSearch.tsx`, `hue-basemap.ts`, `local-context.ts`, `pmtiles-buildings.ts`, `useFieldwork.ts`, `studies/StudyMap.tsx`, `studies/Atlas.tsx`, `studies/study.ts`, `hue-detail-panel.tsx`, `src/app/styles/hue-search.css`, `src/app/styles/hue-map-modes.css`, `src/app/styles/hue-workspace.css`, and unit tests (`hue-display-policy.test.ts`, `hue-share.test.ts`, `hue-vietmap-maplibre-policy.test.ts`, `hue-basemap-modes-ui.test.ts`). Note: CSS files live under `src/app/styles/` (not `src/features/hue/`).

---

### 1. Initial Layer Defaults vs "Bật lại tất cả lớp" (`population` key)
- **Exact layer key:** `"population"` (one of 6 keys in `shareLayers` at [share-state.ts:61-68](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/share-state.ts:61) and `HUE_POLICY_LAYERS` at [hue-display-policy.ts:30-37](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-display-policy.ts:30)). There is no `"choropleth"` key.
- **Current initialization & reuse of `defaultVisible`:**
  - `defaultVisible` at [HueWorkspace.tsx:165-172](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:165) sets **all 6 layers to `true`** (including `population: true`).
  - `useState<Record<Layer, boolean>>(defaultVisible)` at [HueWorkspace.tsx:311-312](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:311) initializes `visible`.
  - "Bật lại tất cả lớp" button handler at [HueWorkspace.tsx:1578-1596](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:1578) reuses `defaultVisible` directly (`userLayerOverrides: { ...defaultVisible }` when `displayPolicy.policyActive`, else `setVisible(defaultVisible)`).
  - `<HueSearch visible={defaultVisible} ... />` at [HueWorkspace.tsx:1762-1764](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:1762) uses `visible` to gate `pois` and `companies` search scopes ([HueSearch.tsx:238,322-330,628,853](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueSearch.tsx:238)).
  - **Mutating `defaultVisible` in place would break "Bật lại tất cả lớp"** and accidentally change field mode behavior.
- **Separation of normal map mode vs Chấm vị trí (`fieldMode`) & gap analysis:**
  - `field = work.mode !== "map"` at [HueWorkspace.tsx:416](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:416) (`FieldMode = "map" | "sites" | "discover"` in [useFieldwork.ts:19](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/useFieldwork.ts:19)).
  - `work.gapActive = mode === "sites" && gap` at [useFieldwork.ts:141](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/useFieldwork.ts:141) decorates ward polygons with `properties.fillColor`.
  - **Leak:** [HueWorkspace.tsx:653](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:653) sets `const shown = field ? defaultVisible : visible;` and [HueWorkspace.tsx:676-683,1751-1753](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:676) passes `opacity = field ? (work.gapActive ? 0.82 : 0.25) : wardFilters.opacity`. That means both `sites` (when `gapActive === false`) and `discover` currently show automatic population fill at `0.25`.
  - **Clean separation:** Keep `allLayersVisible` (all 6 `true`) for "Bật lại tất cả lớp" and `HueSearch`, define `initialHueVisible = { ...allLayersVisible, population: false }` for `HueWorkspace`'s initial `visible` state, and set `shown = field ? { ...allLayersVisible, population: work.gapActive } : visible` (and `opacity = field ? (work.gapActive ? 0.82 : 0) : wardFilters.opacity`).

---

### 2. Display Policy (`hue-display-policy.ts`)
Tracing `resolveHueDisplayPolicy` ([hue-display-policy.ts:283-554](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-display-policy.ts:283)):

| Path / Mode | `effectiveVisible.population` | `wardFillOpacity` | `selectionFillOpacity` | Source Lines |
|---|---|---|---|---|
| Non-VIETMAP (`wemap`, `local`) or `isStudyTab: true` | `Boolean(input.userVisible.population)` | `clampUnitOpacity(input.wardOpacity, 0.82)` | `LEGACY_SELECTION_FILL_OPACITY` (`0.16`) | [hue-display-policy.ts:70,295-339](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-display-policy.ts:295) |
| VIETMAP `original` | `overrides.population === true` | `0` if off, else manual or `interpolateVietmapAutoPopulationOpacity(zoom)` | `0` | [hue-display-policy.ts:354-419](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-display-policy.ts:354) |
| VIETMAP `analysis` | `overrides.population ?? true` | `0` if off, else manual or `0.3` (`VIETMAP_ANALYSIS_DEFAULT_POPULATION_OPACITY`) | `VIETMAP_ANALYSIS_SELECTION_FILL_OPACITY` (`0.08`) | [hue-display-policy.ts:76-77,421-475](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-display-policy.ts:421) |
| VIETMAP `explore` | `overrides.population ?? sitesGapRequiresPopulation` | `0` if off, else manual or `interpolateVietmapAutoPopulationOpacity(zoom)` (0.25 at z≤10 → 0 at z≥17) | `interpolateVietmapSelectionFillOpacity(zoom)` (0.08 at z≤10 → 0.02 at z≥17) | [hue-display-policy.ts:79-105,477-554](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-display-policy.ts:477) |

- **How `/hue` differs from Địa bàn & study tabs:**
  - `HueWorkspace.tsx:668-700` is the **only** caller of `resolveHueDisplayPolicy` (passing `isStudyTab: false`).
  - `StudyMap.tsx:281-305` (used by `Atlas.tsx:595` for Địa bàn with `properties.fillColor` thematic fills) passes `study` and **does not pass `displayPolicy`**.
- **How to set `selectionFillOpacity = 0` for all `/hue` modes & zooms without touching study tabs:**
  - In `resolveHueDisplayPolicy`: gate on `!input.isStudyTab`:
    - Return `selectionFillOpacity: input.isStudyTab ? LEGACY_SELECTION_FILL_OPACITY : 0` in the non-VIETMAP branch ([line 323](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-display-policy.ts:323)).
    - Return `selectionFillOpacity: 0` in both `analysis` ([line 456](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-display-policy.ts:456)) and `explore` ([line 537](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-display-policy.ts:537)). (`original` already returns `0`.)
    - Note: `selectionOutlineColor`, `selectionOutlineWidth`, `hue-selected-outline`, `hue-selected-wards-line`, `hue-selected-line`, `hue-selected-point`/`hue-selected-halo`/`hue-selected-point-pin`, and `HueDetailPanel` are untouched.
  - Note on `analysis` mode: if automatic population fill should also be off by default in `analysis`, change line 425 from `overrides.population ?? true` to `overrides.population ?? sitesGapRequiresPopulation` (or `false`); otherwise only toggling `population` on explicitly paints choropleth. Confirm with product intent whether `analysis` mode stays intentional opt-in choropleth.
  - **Existing tests expecting non-zero `selectionFillOpacity`:**
    - [tests/features/hue-display-policy.test.ts:180-181](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/tests/features/hue-display-policy.test.ts:180) (`explore` z=15.2 expects `0.03`).
    - [tests/features/hue-display-policy.test.ts:360-362](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/tests/features/hue-display-policy.test.ts:360) (`analysis` expects `VIETMAP_ANALYSIS_SELECTION_FILL_OPACITY`).
    - [tests/features/hue-display-policy.test.ts:406-408](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/tests/features/hue-display-policy.test.ts:406) (non-VIETMAP tests expect `LEGACY_SELECTION_FILL_OPACITY` without `isStudyTab: true`).
    - [tests/features/hue-vietmap-maplibre-policy.test.ts:658-660](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/tests/features/hue-vietmap-maplibre-policy.test.ts:658) (asserts local restore sets `hue-selected-fill` `fill-opacity` to `0.16`).

---

### 3. Map Rendering (`wemap-map.ts` & `HueMap.tsx`)
Four concrete bugs cause fill restoration, init flashing, or unwanted 3D polygon coverage:

1. **Legacy restore in `applyHueDisplayPolicy` ignores `policy.selectionFillOpacity`:**
   - [wemap-map.ts:2436-2439](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/wemap-map.ts:2436) hardcodes:
     ```ts
     setLayout("hue-selected-fill", "visibility", "visible");
     setPaint("hue-selected-fill", "fill-color", LEGACY_SELECTION_OUTLINE_COLOR);
     setPaint("hue-selected-fill", "fill-opacity", wemapSelectionFillOpacity); // 0.16!
     ```
   - Switching from VIETMAP back to WeMap or Local (same MapLibre instance, no remount) always forces `0.16` selection fill back ON even if `policy.selectionFillOpacity === 0`.
   - Fix: drive visibility (`policy.selectionFillOpacity > 0 ? "visible" : "none"`) and `"fill-opacity"` from `policy.selectionFillOpacity`.

2. **Init/basemap flash of `0.82` ward fill and `0.16` selection fill:**
   - `wemapLayers()` creates `hue-wards-fill` with `"fill-opacity": wemapDefaultFillOpacity` (`0.82`) at [wemap-map.ts:1076-1083](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/wemap-map.ts:1076) and `hue-selected-fill` with `"fill-opacity": wemapSelectionFillOpacity` (`0.16`) at [wemap-map.ts:1320-1328](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/wemap-map.ts:1320).
   - `createWemapRenderer` ([wemap-map.ts:3257-3310](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/wemap-map.ts:3257)) accepts no `displayPolicy` option; `HueMap.tsx:813-831` calls `renderer_.setData`, `renderer_.setVisible(visibleRef.current)`, and only *then* `renderer_.setDisplayPolicy(...)`.
   - Switching between `vietmap` (`maplibre`) and `wemap` (`wemap`) remounts the renderer ([HueMap.tsx:527,730](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueMap.tsx:527)), creating both layers with default opacities before `setDisplayPolicy` runs.
   - `drawBasemap()` calls `applyWardPaint()` at [wemap-map.ts:3980](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/wemap-map.ts:3980) (writing `wemapWardFillOpacity(requestedOpacity, basemapMode)` = `0.82` to `hue-wards-fill`) **before** `if (currentDisplayPolicy) syncDisplayPolicy()` at [wemap-map.ts:4030](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/wemap-map.ts:4030).
   - Fix: pass `initialDisplayPolicy` (or `initialSelectionFillOpacity`) into `createWemapRenderer` / `wemapLayers` (defaulting to `0.16` when omitted so study tabs keep their legacy behavior), and skip `applyWardPaint`'s `hue-wards-fill` opacity write when `currentDisplayPolicy` is present (or let `syncDisplayPolicy` own it immediately after `addLayer`).

3. **`hue-wards-hit` (transparent click/hover target):**
   - Created transparent (`fill-opacity: 0`) at [wemap-map.ts:1087-1091](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/wemap-map.ts:1087), forced to `fill-opacity: 0` in both branches of `applyHueDisplayPolicy` ([lines 2165, 2419](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/wemap-map.ts:2165)).
   - Visibility is `policy.wardHitLayerInteractive` on VIETMAP ([line 1993](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/wemap-map.ts:1993)) and `visible.wards || visible.population` in legacy ([line 1576](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/wemap-map.ts:1576)). Safe to keep as-is so ward click/hover stays alive with `population: false`.

4. **`hue-wards-extrusion` in 3D covers the whole city even when `population` is off:**
   - `hueBasemapPlan()` ([wemap-map.ts:362-378](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/wemap-map.ts:362)) unconditionally pushes `hueWardExtrusionLayer(hueWardExtrusionSourceId)` whenever `mode === "3d"`, with `layout: { visibility: "visible" }` and `fill-extrusion-opacity: 0.78` ([hue-basemap.ts:531-556](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-basemap.ts:531)).
   - Neither `hueVietmapLayerVisibility`, `wemapLayerVisibility`, `applyVisible`, nor `applyHueDisplayPolicy` ever toggles `"hue-wards-extrusion"`.
   - Meanwhile 3D buildings (`hue-buildings-extrusion` in [hue-basemap.ts:563](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-basemap.ts:563), `hue-local-building-extrusion` in [local-context.ts:331,503](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/local-context.ts:503), `hue-ms-buildings-extrusion` in [pmtiles-buildings.ts:214,305](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/pmtiles-buildings.ts:214)) and local water/green fills are completely independent layers.
   - Fix: control `"hue-wards-extrusion"` visibility in `applyHueDisplayPolicy` (both branches) and `applyVisible` / `drawBasemap` using `showWardFill` (`population && wardFillOpacity > 0` and `mode === "3d"`). Leave `hue-buildings-extrusion`, `hue-local-building-extrusion`, `hue-ms-buildings-extrusion`, water, and green layers untouched.

---

### 4. URL Share-State (`share-state.ts`) & `userLayerOverrides` Sync (`HueWorkspace.tsx`)
- **64-combination encode/decode analysis (`layers` query param):**
  - `defaultShareState().visible` ([share-state.ts:111-118](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/share-state.ts:111)) currently sets all 6 layers to `true`.
  - `encodeShareState` ([share-state.ts:314-315](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/share-state.ts:314)) currently checks `if (shown.length !== shareLayers.length) put("layers", shown.join(","));` — hardcoding 6/6 as the omitted default!
  - `decodeShareState` ([share-state.ts:470-481](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/share-state.ts:470)):
    - Missing `layers` param → keeps `defaultShareState().visible`.
    - `?layers=` (empty string) → `shown.size === 0 && params.get("layers") === ""` → all 6 `false`.
    - `?layers=unknown` (non-empty, zero valid tokens) → keeps `defaultShareState().visible` + logs `unknown` issue.
    - Any non-empty valid subset (including all 6) → sets exact booleans.
  - **Fix for population-OFF default across all 64 combinations:**
    - Change `defaultShareState().visible.population` to `false` (default = `city,wards,roads,pois,companies`).
    - In `encodeShareState`, replace `if (shown.length !== shareLayers.length)` with comparing `shown` against `baseShown = shareLayers.filter((layer) => base.visible[layer] === true)` (`if (!sameList(shown, baseShown)) put("layers", shown.join(","));`).
    - Result: default 5-on/population-off omits `layers` (clean `/hue`); explicit 6/6 all-on emits `layers=city,wards,roads,pois,population,companies`; 0/6 emits `layers=`; all other 61 subsets emit their exact comma list. All 64 combinations round-trip cleanly.
    - **Existing test impact:** [tests/features/hue-share.test.ts:79-82,128,207-224,270](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/tests/features/hue-share.test.ts:79) mostly compares against `defaultShareState()`, so existing assertions stay green; add an exhaustive 64-combo round-trip test.
  - **Legacy URL compatibility tradeoff:** Old links generated before this change with all 6 layers ON omitted `layers` (because 6/6 was the old default). Under the new default, those legacy URLs without `layers` are indistinguishable from a fresh `/hue` visit and will open with `population: false`. Old links that *explicitly* contain `layers=...` (with or without `population`) continue to decode identically.

- **`useHueShare` vs `userLayerOverrides` mismatch (`HueWorkspace.tsx`):**
  - `useHueShare` ([HueWorkspace.tsx:919-956](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:919)) reads `state: { visible }` and writes back via `apply: { setVisible }`.
  - When `displayPolicy.policyActive` (VIETMAP active):
    - `handleToggle` ([HueWorkspace.tsx:1037-1059](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:1037)), "Bật lại tất cả lớp" ([lines 1581-1591](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:1581)), `onPoiGroup` ([lines 1963-1973](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:1963)), and `onCompanyKind` ([lines 1985-1995](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:1985)) mutate **only** `vietmapModeState.userLayerOverrides`, never `visible`. → URL stays stale!
    - Conversely, `apply.setVisible` from `useHueShare` (loading `?layers=...`) and `selectFeature` ([lines 999-1004](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:999)) mutate **only** `visible`, never `userLayerOverrides`. → Shared `?layers=` params are ignored for `roads`/`population`/`companies` in `explore` and for all 6 layers in `original`/`analysis`!
    - Also `MarketAnalysis` ([line 2039](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:2039)) and `openMode("map")` ([line 1281](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:1281)) read raw `visible` instead of effective visibility.
  - **Sync plan (user intent vs temporary hides):** Do **not** feed `displayPolicy.effectiveVisible` directly to `useHueShare` (it mixes in temporary `mode-original` offs, `vietmap-explore-default`, zoom-threshold hides, and contextual auto-ons). Instead:
    - Derive a pure `shareVisible` (user intent) = `visible` merged with explicit `userLayerOverrides` (`{ ...visible, ...vietmapModeState.userLayerOverrides }`), excluding `original`-mode temporary zeroes or un-overridden zoom/loading states (alternatively update both `visible` and `userLayerOverrides` in every user toggle/reset/deck handler while keeping `original` mode isolated).
    - Wrap `apply.setVisible` (called on URL decode/popstate) to update `visible` AND, if the URL explicitly carried `layers`, mirror those explicit booleans into `userLayerOverrides` for the active VIETMAP purpose.

---

### 5. Mobile `.hue-search` Overlap with `.hue-vietmap-purpose-pill`
- **Root cause (confirmed selector typo in 2 CSS files):**
  - Actual rendered class in [HueMapProviders.tsx:434-436](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueMapProviders.tsx:434) and [hue-map-modes.css:226,275](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/app/styles/hue-map-modes.css:226) (and E2E [hue-vietmap.spec.ts:169](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/tests/e2e/hue-vietmap.spec.ts:169)) is **`.hue-vietmap-purpose-pill`**.
  - Both mobile rules mistakenly match `.hue-vietmap-purpose` (missing `-pill` suffix), so **neither ever fires**:
    1. [src/app/styles/hue-search.css:470-472](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/app/styles/hue-search.css:470): `.hue-map:has(.hue-vietmap-purpose) .hue-search { inset-block-start: 7.5rem; }` — never matches, so on viewports `<= 40rem` `.hue-search` stays at `inset-block-start: 4rem` (line 466) and overlaps the wrapped `.hue-vietmap-purpose-pill` inside `.hue-tools`.
    2. [src/app/styles/hue-workspace.css:1884-1886](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/app/styles/hue-workspace.css:1884): `.hue-map-first .hue-tools:has(.hue-vietmap-purpose) { flex-wrap: wrap; }` — never matches, so `.hue-tools` fails to wrap cleanly at `<= 48rem`.
- **Fix:** Update both `:has(.hue-vietmap-purpose)` selectors to `:has(.hue-vietmap-purpose-pill)` (and verify on 390px viewport that `7.5rem` clears the wrapped `.hue-tools` height including any `.hue-vietmap-mode-indicator` / reset button).

---

### Concrete Fix Plan for W1
1. **`HueWorkspace.tsx`**: Split `allLayersVisible` (all 6 `true`, for "Bật lại tất cả lớp" + `HueSearch`) from `initialHueVisible` (`population: false`, for initial `visible` state). Scope `field` mode so `population` is ON only when `work.gapActive` (and `opacity: 0` when `!work.gapActive`). Sync user layer toggles / resets / deck actions / `useHueShare` `apply.setVisible` between `visible` and `userLayerOverrides` without leaking temporary `original`/zoom/loading hides. Pass `displayPolicy.effectiveVisible.pois` to `MarketAnalysis`.
2. **`hue-display-policy.ts`**: Return `selectionFillOpacity: 0` for all `/hue` modes (`!input.isStudyTab`) and zooms across WeMap, Local, and VIETMAP (`original`, `explore`, `analysis`), keeping `LEGACY_SELECTION_FILL_OPACITY` only when `input.isStudyTab === true`. Confirm whether `analysis` mode should also default `population` to `false`.
3. **`wemap-map.ts` & `HueMap.tsx`**: Drive `hue-selected-fill` visibility & opacity from `policy.selectionFillOpacity` in the `!policy.policyActive` branch (remove hardcoded `0.16` restore). Pass initial policy/selection fill opacity into `createWemapRenderer` / `wemapLayers` and avoid `applyWardPaint` overwriting `hue-wards-fill` opacity before `syncDisplayPolicy`. Gate `"hue-wards-extrusion"` visibility on `population && wardFillOpacity > 0` (and `mode === "3d"`), keeping 3D buildings, water, green, and transparent `hue-wards-hit` intact.
4. **`share-state.ts`**: Set `defaultShareState().visible.population = false` and compare `shown` against `baseShown` in `encodeShareState` so default omits `layers`, explicit 6/6 emits `layers=city,wards,roads,pois,population,companies`, and 0/6 emits `layers=`.
5. **CSS**: Fix `.hue-vietmap-purpose` → `.hue-vietmap-purpose-pill` in `src/app/styles/hue-search.css:470` and `src/app/styles/hue-workspace.css:1884`.
6. **Tests**: Update assertions in `hue-display-policy.test.ts` and `hue-vietmap-maplibre-policy.test.ts` for `/hue` `selectionFillOpacity === 0` (while adding explicit `isStudyTab: true` checks for legacy `0.16`). Add exhaustive 64-combo `share-state` round-trip tests and 3D `hue-wards-extrusion` visibility tests.

`ISSUES` — 5 confirmed defect groups documented above with exact file paths, line numbers, symbols, tradeoffs, and test impacts; ready for W1 implementation.

---

## R2 (P0.2)

**Commit:** `ae3e928` (`feat/hue-vietmap-clarity-p0p1`)  
**Method (read-only, no files edited):** Inspected `Fieldwork.tsx`, `LeafletFieldworkMap.tsx`, `fieldwork-plan.ts`, `fieldwork.css`, `StudyPointReadout.tsx`, `point-readout.ts`, `StudyWorkspace.tsx`, `study.ts`, `Compare.tsx`, `compare-analysis.ts`, `coordinates.ts`, `share-state.ts`, `hue-routing.ts`, `useHueShare.ts`, and tests `hue-fieldwork-study.test.ts`, `hue-fieldwork-leaflet.test.ts`, `hue-compare-ui.test.ts`.

---

### 1. `focusPoint` vs `fieldPin` mismatch & coordinate readout/nudge/undo (`Fieldwork.tsx`)

**Root cause**
- `focusPoint` is computed at [Fieldwork.tsx:809](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Fieldwork.tsx:809):
  ```ts
  const focusPoint = (corridor ? corridor.midpoint : scope.centers[0]) ?? null;
  ```
  It is **static** after corridor selection or handoff — it never tracks `fieldPin` or the selected stop.
- `fieldPin` is separate state initialized once at [Fieldwork.tsx:469-471](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Fieldwork.tsx:469-471) (`scope.centers[0] ?? defaultFieldPin`).
- Clicking stop 2 on the Leaflet map ([LeafletFieldworkMap.tsx:781-787](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/engines/LeafletFieldworkMap.tsx:781-787)) calls `callbacksRef.current.onFieldPinChange({ lat: row.coordinates.lat, lon: row.coordinates.lon })`, which updates `fieldPin` only ([Fieldwork.tsx:750-756](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Fieldwork.tsx:750-756)).
- Because the **top coordinate block** (`<StudyPointReadout>`, [Fieldwork.tsx:875-882](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Fieldwork.tsx:875-882)) and map accessible label ([Fieldwork.tsx:862-867](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Fieldwork.tsx:862-867)) read `focusPoint` (`scope.centers[0]`, i.e., A `16.4539007, 107.5616013`) while the pin card reads `fieldPin` (B `16.4695754, 107.5983449`), clicking stop 2 leaves the top readout stuck at A.
- Also note: `Fieldwork.tsx` imports `nudgeCoordinates` from `LeafletFieldworkMap.tsx:208` (spherical `METRES_PER_DEGREE_LAT = 111_320`) instead of `coordinates.ts:430` (WGS84 ellipsoidal `nudgeCoordinates`, already used by `StudyPointReadout.tsx:10`), so nudging in `fieldwork-pin-card` diverges slightly from `StudyPointReadout`. There is also **no undo** state for nudges, and `addCurrentPinStop` ([Fieldwork.tsx:681-700](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Fieldwork.tsx:681-700)) stamps a new custom stop without preserving an anchor coordinate.

**Audit of every coordinate-outputting UI element in `Fieldwork.tsx`**
| Element | Lines | Source today | Outputs / Actions |
| --- | --- | --- | --- |
| Map `label` (`placeDetail`) | `862-867` | `focusPoint` | Accessible name DD |
| Top `<StudyPointReadout>` | `875-882` | `focusPoint` | DD, DMS, UTM, WGS84 + copy buttons (`DD`, `DMS`, `UTM`, `WGS84`, `GeoJSON`) via [StudyPointReadout.tsx:170-176](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/StudyPointReadout.tsx:170-176) |
| Pin card readouts | `887-898` | `fieldPin` | DD (`formatPointDD`), DMS (`formatPointDMS`), UTM 48N (`formatUtm48N`) — **missing GeoJSON & copy buttons** |
| Pin nudge controls | `899-958` | `fieldPin` | `5/10/25 m` steps, N/S/W/E buttons (`LeafletFieldworkMap.nudgeCoordinates`) — **no undo / reset-to-anchor** |
| Pin card links & add | `959-1003` | `fieldPin` | `addCurrentPinStop`, `buildGoogleMapsPlaceUrl` (passes `corridor?.name` even for non-corridor pins!), `buildGoogleMapsDirectionsUrl` (driving/walking) |
| Bridge end `<StudyPointReadout>` | `1065-1077` | `end.coordinates` | Fixed anchor A/B (correct to stay anchored) |
| Route origin radio `pin:field` | `585-591` | `fieldPin` | Used as routing origin `[lat, lon]` |
| Route result Google Maps links | `1368-1409` | `routeFor.route.destination` | Driving, walking, view place |
| `FieldStopCard` map badge | `1554-1566` | `row.coordinates` | `formatPointDD(row.coordinates)` (`source: "map"`) |
| `fieldPlanSummary` draft & copy | `642-655`, `790-798` | `row.coordinates` | `toFixed(6)` N/E ([fieldwork-plan.ts:1118](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/fieldwork-plan.ts:1118)) + `navigator.clipboard.writeText` |

**Concrete fix plan for W2**
1. Replace ambiguous `fieldPin`/`focusPoint` split with explicit working-coordinate state + preserved anchor:
   - `activeAnchor: { kind: "stop" | "center" | "corridor" | "custom"; id: string | null; label?: string; slot?: CompareSiteSlot; coordinates: Coordinates }` (original immutable source coordinate — never mutated by drag/nudge).
   - `workingPoint: Coordinates` (single source of truth for top `<StudyPointReadout>`, pin card DD/DMS/UTM/GeoJSON/copy, Google Maps links, `pin:field` routing origin, draggable ⌖ pin).
   - `nudgeHistory: Coordinates[]` (push previous `workingPoint` before each nudge/drag; reset on selecting a different stop/anchor). Add **Hoàn tác dịch chuyển** (undo last step) and **Về tọa độ gốc** (restore `activeAnchor.coordinates`).
2. Keep `mapFocus` separate from `workingPoint` only for camera recentering (so nudging by 10 m does not hijack the map zoom via `LeafletFieldworkMap.tsx:939-944`), while top `<StudyPointReadout>`, copy controls, GeoJSON, and Google Maps links all consume `workingPoint`.
3. Show original anchor coordinate separately whenever `workingPoint` differs from `activeAnchor.coordinates` (with meter offset), and never overwrite `row.coordinates` (the stop's saved `source: "map"` coordinate) silently on nudge; require explicit action to save a nudged pin as a custom stop.
4. Reuse WGS84 `nudgeCoordinates` from [coordinates.ts:430](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/coordinates.ts:430) in `Fieldwork.tsx` instead of `LeafletFieldworkMap.tsx:208` (or have `LeafletFieldworkMap.nudgeCoordinates` delegate to `coordinates.ts`).
5. Also pass `activeAnchor.label` (not unconditionally `corridor?.name`) to `buildGoogleMapsPlaceUrl` at `Fieldwork.tsx:969-973`.

---

### 2. Interactive A/B & stop markers (`LeafletFieldworkMap.tsx`)

**Current behavior**
- [LeafletFieldworkMap.tsx:740-764](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/engines/LeafletFieldworkMap.tsx:740-764): A/B/C letter markers are created with `interactive: false` and `zIndexOffset: 400`, with no `click`, tooltip, keyboard focus, or ARIA label.
- [LeafletFieldworkMap.tsx:766-789](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/engines/LeafletFieldworkMap.tsx:766-789): Stop markers (`1`, `2`, …) are rendered separately at `zIndexOffset: 650` (`750` when target), handling `click` with `L.DomEvent.stopPropagation(event)` and calling `onFieldPinChange({ lat: row.coordinates.lat, lon: row.coordinates.lon })`.
- Map background click ([LeafletFieldworkMap.tsx:386-391](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/engines/LeafletFieldworkMap.tsx:386-391)) places `fieldPin` at `event.latlng` whenever click propagation is not stopped.
- When a Compare handoff creates stops 1/2 at the exact same source coordinates as centers A/B, **two stacked `L.marker`s** render at the same `[lat, lon]`; the A/B badge underneath is non-interactive and obscured, and neither marker is keyboard-accessible (`divIcon` contains a plain `<span>`).

**Concrete fix plan for W2**
1. Add a colocated grouping helper using **source coordinates** (e.g., exact equality or `distanceKm(center, stop.coordinates) <= 0.002` — never pixel distance) before creating Leaflet markers in `LeafletFieldworkMap.tsx:740-789`:
   - If a center (`A`/`B`/`C`) is colocated with one (or more) stops (`1`/`2`, …), render **one single accessible merged marker** displaying e.g. `A·1` / `B·2` (or primary stop index + slot badge) with `aria-label` naming both slot, stop number, name, and coordinates.
   - If unmerged, render the standalone A/B/C center marker as interactive too.
2. Make every center and stop marker interactive via mouse & keyboard:
   - Render a `<button type="button">` inside `L.divIcon` (or set `keyboard: true`, `tabindex="0"`, `role="button"`, `aria-label`). Note: with `L.marker`, also pass `keyboard: true` (Leaflet default) and handle `keypress`/`keydown` for `Enter` and `Space` with `L.DomEvent.stop(e)` (or `stopPropagation` + `preventDefault`).
   - Stop propagation on `click`, `mousedown`, `dblclick`, and `pointerdown` (`L.DomEvent.stopPropagation(event)` / `L.DomEvent.disableClickPropagation(el)` on the icon element) so clicking or pressing a marker **never** triggers the map click handler at line 386 to drop a free pin.
3. Add callback `onSelectAnchor?: (anchor: { kind: "center" | "stop"; index: number; slot?: string; stopId?: string; coordinates: Coordinates }) => void` so selecting A/B or merged `B·2` passes the exact **source coordinates** (`center.lat/lon` or `row.coordinates.lat/lon`) to `Fieldwork.tsx` (updating `activeAnchor`, `workingPoint`, and selected stop highlight) instead of only calling `onFieldPinChange`.
4. Add active/selected styling (`.is-active` / `aria-pressed="true"`) alongside `.is-target` in [fieldwork.css:402-419](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/fieldwork.css:402-419).

---

### 3. Recommended site handoff (`Compare.tsx` → `Fieldwork.tsx`)

**Current behavior**
- `Compare.tsx` builds `fieldworkPayload` at [Compare.tsx:1835-1858](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:1835-1858) with `{ industry, radiusKm, wards, sites }` only. It omits `analysis.verdict.leader` (defined in [compare-analysis.ts:216-247](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/compare-analysis.ts:216-247) as `leader: RankedSiteRef | null` with `{ index, letter, name, score, scoreRaw }`, populated only when `state === "lead"` — null on tie/single/empty/uncomparable).
- `CompareFieldworkHandoff` ([fieldwork-plan.ts:655-661](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/fieldwork-plan.ts:655-661)) and `sanitizeFieldworkHandoff` ([fieldwork-plan.ts:721-775](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/fieldwork-plan.ts:721-775)) have no `preferredSiteId` / `recommendedSlot` field, so it would be stripped on save/read.
- `buildFieldworkHandoffHref` ([fieldwork-plan.ts:908-955](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/fieldwork-plan.ts:908-955)) only emits `from`, `industry`, `radius`, `ward`, `survey`.
- `Fieldwork.tsx` renders the handoff banner at [Fieldwork.tsx:827-841](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Fieldwork.tsx:827-841) with only a dismiss button and always sets `fieldPin` to `pending.sites[0]?.coordinates` ([Fieldwork.tsx:547-548](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Fieldwork.tsx:547-548)).

**Concrete fix plan for W2**
1. In `fieldwork-plan.ts`:
   - Extend `CompareFieldworkHandoff` and `FieldworkHandoffInput` with optional `preferredSlot?: CompareSiteSlot` (e.g. `"B"`) and `preferredSiteId?: string` (matching either `poiId` or `customStopId(slot, coordinates)`).
   - In `sanitizeFieldworkHandoff`: accept `preferredSlot` only if it matches one of the validated `sites[].slot`, and `preferredSiteId` only if it matches a validated site's `poiId` or derived `customStopId` (otherwise drop silently — never invent or leak extra IDs/finance).
   - Do **not** reorder `sites` or `stops` in `mergeCompareHandoffStops`, and never set `access`/`parking`/`surveyedAt` (no auto-marking visited).
2. In `Compare.tsx:1835-1858`:
   - Derive `const leader = analysis.verdict.state === "lead" ? analysis.verdict.leader : null;`.
   - Include `preferredSlot: leader?.letter` and `preferredSiteId: leader ? (matchedAnchors[leader.index]?.id ?? customStopId(leader.letter, sites[leader.index])) : undefined` (Wait: note `matchedAnchors` decoupling in §5 — use explicit `sourcePoiId` if known, or always compute stable site ID matching `handoffSiteToFieldStop`).
   - Optionally include non-private `?prefer=B` (slot letter only, validated against `/^[ABC]$/` and `sites.length`) in `buildFieldworkHandoffHref` only if clean-session URLs also need the hint; never put any score or cost in the URL.
3. In `Fieldwork.tsx:827-841`:
   - Resolve `preferredSite` from `compareHandoff.preferredSlot` / `compareHandoff.preferredSiteId` against `plan.rows` (matching `row.id === preferredSiteId || row.mapSource.slot === preferredSlot`).
   - When valid, render `"Gợi ý khảo sát B trước"` (EN: `"Suggested: survey B first"`) plus a button (`"Chọn điểm B"` / `"Focus site B"`) that selects that stop/center (updates `activeAnchor`, `workingPoint`, `target`, and pans map) **without** reordering `stops` or changing any checklist field.

---

### 4. Clean-session URL recovery (`Fieldwork.tsx:535-558`)

**Current behavior**
- When opening `?from=compare&industry=restaurant&radius=1&survey=107.5616013%2C16.4539007%3B107.5983449%2C16.4695754` in a clean session (`sessionStorage` and `localStorage` handoff keys absent):
  - `StudyWorkspace.tsx:80-81` calls `studyScope(location.search, stored, loaded)` ([study.ts:122-196](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/study.ts:122-196)).
  - `decodeShareState` ([share-state.ts:564-586](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/share-state.ts:564-586)) parses `survey` (`maxSurveyCenters = 2`, [share-state.ts:80](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/share-state.ts:80)), `radius` (`0.05..50`), and `industry` (enum-validated against `industries`).
  - `Fieldwork.tsx:543` calls `readFieldworkHandoff()`, which returns `null` when both storages are empty.
  - Because lines `544-555` only run when `pending` is non-null, **zero stops are created and no handoff preview banner is shown**; the user only sees two anonymous A/B circles on the map (`scope.centers`) with an empty `"Điểm dừng theo thứ tự"` sheet.
- Note on reload & `localStorage`: `Fieldwork.tsx:559-569` persists `stops` to `localStorage` (`fieldPlanKey = "hue-fieldwork-plan-v1"`). `clearFieldworkHandoff()` ([Fieldwork.tsx:554](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Fieldwork.tsx:554)) clears the handoff key on consumption, so normal reloads keep existing drafts in `stops`. Also note `parseCoordinates` in `share-state.ts:569` accepts any valid WGS84 pair (`[-180..180, -90..90]`), **not** Huế bounds (`hueRouteBounds`: `west: 107, south: 15.98, east: 108.2, north: 16.76` at [hue-routing.ts:31-36](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/hue-routing.ts:31-36)).

**Concrete fix plan for W2**
1. Add a pure helper `parseCompareUrlFallback(search: string, data?: Data)` in `fieldwork-plan.ts`:
   - Trigger only when `params.get("from") === "compare"` and `readFieldworkHandoff()` returned `null`.
   - Parse strictly allowlisted public params only (`from`, `industry`, `radius`, `ward`, `survey`, optional `prefer`) — **ignore every other query key** (so even a manually appended `?rent=...` is ignored and never stored/displayed).
   - Validate each `survey` coordinate pair with `parseCoordinates`, finite check, **and** `hueRouteInsideCity([lon, lat])` (using `hueRouteBounds` at `hue-routing.ts:31-36`). Report rejected/out-of-bounds pairs instead of silently adding them. Deduplicate identical coordinates (tolerance `<= 1e-6`).
   - Do **not** auto-mutate `localStorage` or auto-add stops on load when coming from URL alone; return a preview object `{ industry, radiusKm, wards, sites, rejectedCount }`.
2. In `Fieldwork.tsx`:
   - When `pending` handoff storage is absent and `urlFallback` has ≥ 1 valid site, render a preview banner showing the planned stops (slot A/B, coordinates, industry, radius, any out-of-bounds note) and an explicit button: `"Tạo phiếu từ ${n} điểm"` (e.g. `"Tạo phiếu từ 2 điểm"` / EN: `"Create sheet from 2 stops"`).
   - If **all** parsed URL sites already match existing stops in `stops` (by `customStopId(slot, coords)` or coordinate match within `1e-6` deg, regardless of whether existing draft was created from storage handoff or opening the same link twice), show `"Các điểm này đã có trong phiếu"` and disable duplicate creation (no duplicate rows, no overwrite of field notes/observations).
   - On button click, call `mergeCompareHandoffStops(stops, fallbackHandoff)` — which preserves existing drafts/observations and deduplicates by ID — and dismiss the preview banner.
   - Because `stops` is loaded from `localStorage` first (`Fieldwork.tsx:538`) and URL recovery is preview-only, reloading the page **always preserves existing drafts** and never wipes them.

---

### 5. Decoupling site source name from industry competitor matching (`Compare.tsx`)

**Root cause**
- [Compare.tsx:1099-1118](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:1099-1118): `findExactAnchorPoi(data, center, industry)` filters POIs with `if (!matchesIndustry(feature, industry)) continue;` (line `1106`) before checking proximity (`dist > 0.005`, i.e., 5 m, line `1110`).
- [Compare.tsx:1432-1453](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:1432-1453):
  - `matchedAnchors` calls `findExactAnchorPoi(data, site, scope.industry)` (line `1433`).
  - `siteInputs` sets `name: anchor?.name || \`${text.site} ${letter}\`` (line `1445`).
  - Consequently, switching `scope.industry` from `cafe` to `restaurant` causes A/B (which sit on cafe POIs) to fail `matchesIndustry(feature, "restaurant")`, making `anchor` become `null`, turning their names into `"Điểm A"` / `"Điểm B"` in the readout ([Compare.tsx:2024](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:2024)), table, verdict, and Fieldwork handoff (`poiId: null`, [Compare.tsx:1843](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:1843)).
- **Secondary bug found**: `excludedAnchors` ([Compare.tsx:1250-1252](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:1250-1252)) is keyed by numeric site slot `Record<number, boolean>` instead of explicit POI ID + industry. If a user checks exclusion for a POI at index 0 and later moves pin A onto a different same-industry POI, index 0 stays `true` and silently excludes the new POI (though `findExactAnchorPoi` itself correctly refuses > 5 m auto-exclusion).

**Concrete fix plan for W2**
1. Split `findExactAnchorPoi` into two distinct helpers in `Compare.tsx` (replacing lines `1099-1118`):
   - `findExactSitePoi(data, center): { id: string; name: string; kind: string } | null` — checks `data.pois.features` within `<= 0.005` km (5 m) **without** filtering by `industry`. Used for stable site display identity (`name`), `sourcePoiId`, and handoff `poiId` regardless of selected industry.
   - `matchesCompetitorIndustry(poiFeature, industry)` (reusing `matchesIndustry`) — determines whether that exact-located POI counts as a **same-industry competitor role** (only then show the opt-in exclusion checkbox at [Compare.tsx:2487-2506](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:2487-2506)).
2. Keep `siteInputs` naming decoupled from competitor exclusion:
   - `name: sourcePoi?.name || \`${text.site} ${letter}\`` (always retains the cafe name when switching to Restaurant, optionally badging its original POI kind vs `"ngoài ngành Đang phân tích"`).
   - `anchorId: isSameIndustry && explicitExcludedPoiId === sourcePoi.id ? sourcePoi.id : undefined` — change `excludedAnchors` state from `Record<number, boolean>` to `Record<string, boolean>` (or `Set<string>` keyed by `${industry}:${poiId}`) so exclusion is strictly opt-in per exact POI + industry and **never** auto-excludes a nearest venue or silently carries over after a pin move or industry switch.
3. In `fieldworkPayload` ([Compare.tsx:1843-1844](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:1843-1844)), pass `poiId: sourcePois[site.index]?.id ?? null` and `name: site.name` so OSM identity survives industry switches into Fieldwork.

---

### Result
`ISSUES` — 5 concrete root causes verified with exact lines and fix plan for W2:
1. `Fieldwork.tsx:809` (`focusPoint`) vs `Fieldwork.tsx:469,750` (`fieldPin`) split causes top `<StudyPointReadout>` to stay on A when clicking stop 2 (B); pin card lacks GeoJSON/copy/undo and uses spherical `nudgeCoordinates` instead of `coordinates.ts:430`.
2. `LeafletFieldworkMap.tsx:754-763` marks A/B pins `interactive: false` and renders stops separately at `766-789` without keyboard support or source-coordinate merging.
3. `Compare.tsx:1835-1858` and `fieldwork-plan.ts:655-661,721-775` omit `analysis.verdict.leader` (`preferredSlot` / `preferredSiteId`) from the handoff payload and Fieldwork banner.
4. `Fieldwork.tsx:535-558` only reads `readFieldworkHandoff()` and never provides a preview + explicit `"Tạo phiếu từ 2 điểm"` recovery path for clean-session `?from=compare&...&survey=...` URLs, nor validates URL `survey` coords against `hueRouteBounds`.
5. `Compare.tsx:1099-1118,1432-1453` couples site source name and `poiId` to `matchesIndustry`, dropping cafe names to `"Điểm A/B"` under Restaurant; `excludedAnchors` is index-keyed (`Record<number, boolean>`).

Tests to extend when W2 implements: `tests/features/hue-fieldwork-study.test.ts` (clean-session URL preview, bounds, dedup, `preferredSlot`/`preferredSiteId` sanitization), `tests/features/hue-fieldwork-leaflet.test.ts` (colocated marker merge, keyboard/stop-propagation, WGS84 nudge/undo), and `tests/features/hue-compare-ui.test.ts` (name preservation on industry switch, `preferredSlot` emission, opt-in per-POI exclusion).

---

## R3 (P1-A)

**Commit:** `ae3e928` (`feat/hue-vietmap-clarity-p0p1`)  
**Method:** Read-only code inspection across `src/features/hue/` (`studies/Atlas.tsx`, `studies/atlas-data.ts`, `studies/Customers.tsx`, `studies/customers-analysis.ts`, `studies/Heritage.tsx`, `studies/heritage-study.ts`, `studies/StudyMap.tsx`, `studies/StudyPointReadout.tsx`, `studies/point-readout.ts`, `studies/StudyWorkspace.tsx`, `HueMap.tsx`, `HueWorkspace.tsx`, `WardAnalysis.tsx`, `competition.ts`, `river.ts`, `coordinates.ts`, `CoordinateBadge.tsx`, `src/app/styles/hue-workspace.css`, `src/app/styles/hue-search.css`, plus existing tests) and read-only `bun -e` verification scripts against `public/hue/wards.geojson`, `public/hue/roads.geojson`, and `public/hue/pois.geojson`.

---

### 1. Địa bàn (`/hue/atlas` + `WardAnalysis` on `/hue`)

**Dataset verification (`wards.geojson` + `roads.geojson` via `atlasRows` & `rankAtlasRows`):**
- `alleyDensity` top 5:
  1. `19789` Phường Thuận Hóa — `1.5027` (`11.3752 km / 7.57 km²`, 94 segs)
  2. `19753` Phường Phú Xuân — `0.4337` (`4.5017 km / 10.38 km²`, 41 segs)
  3. `19777` Phường Vỹ Dạ — `0.2567` (`2.2921 km / 8.93 km²`, 18 segs)
  4. `19815` Phường An Cựu — `0.2172` (`3.6293 km / 16.71 km²`, 32 segs)
  5. `19813` **Phường Thủy Xuân** — **`0.0930`** (`3.4434 km / 37.03 km²`, 16 segs; formatted with `decimals: 2` → **`0,09 km/km²`**, rank **5**)
- `boundsCenter(Thủy Xuân)` → `{ lon: 107.5804995, lat: 16.396994499999998 }`.
- `formatPointDD(c)` outputs **`16.396994500000° N, 107.5804995° E`** (12 decimal places on `lat` and 7 on `lon` because [coordinates.ts:79-89](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/coordinates.ts:79) `decimalPlaces()` preserves raw IEEE-754 float digits capped at 12, and [point-readout.ts:61-67](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/point-readout.ts:61) `formatPointDD` passes `Math.abs(point.lat)` / `Math.abs(point.lon)` to `formatDecimal`).

**Exact locations & gaps:**
- **Kiệt density metric definition**: [atlas-data.ts:120-128](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/atlas-data.ts:120) (`key: "alleyDensity"`, `unit: "km/km²"`, `decimals: 2`).
- **Ranking column & caption in Atlas**:
  - [Atlas.tsx:130](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Atlas.tsx:130) (`columnRank: "Hạng"`) / [Atlas.tsx:247](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Atlas.tsx:247) (`columnRank: "Rank"`).
  - [Atlas.tsx:429](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Atlas.tsx:429): `ranked = rankAtlasRows(kept, metric)`. Notice `Atlas.tsx` receives all 40 wards from `StudyWorkspace.tsx` and does **not** filter `ranked` by `scope.wards` (only exclusion rules `kept` narrow it).
  - [Atlas.tsx:1003-1018](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Atlas.tsx:1003) (`hue-atlas-wards` table caption and `<thead>`) does not clarify city-wide rank vs `scope.wards` selection (e.g. when 1 ward is in `scope.wards`, the table still shows all `kept` rows while the panel readout focuses that 1 ward).
- **Ranking column & caption in WardAnalysis (`/hue`)**:
  - [WardAnalysis.tsx:61-62](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/WardAnalysis.tsx:61) (`rankCaption`, `rankColumn: "Hạng"`) and [WardAnalysis.tsx:580-590](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/WardAnalysis.tsx:580).
  - Receives `mapData` (already filtered on `/hue` at [HueWorkspace.tsx:2056](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:2056)), so `rankWards(records, metric, order)` at [WardAnalysis.tsx:186-189](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/WardAnalysis.tsx:186) ranks only the filtered scope (which can be 1 ward).
- **Bbox center coordinate readout**:
  - [Atlas.tsx:515](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Atlas.tsx:515): `reportedPoint = reportedFeature ? boundsCenter(reportedFeature) : null`.
  - [Atlas.tsx:647-654](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Atlas.tsx:647): renders `<StudyPointReadout locale={locale} point={reportedPoint} data={data} place="Tâm khung bao · …" />` **without** `compact`.
  - [StudyPointReadout.tsx:161-176](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/StudyPointReadout.tsx:161) renders `ddText = formatPointDD(point)` directly at line 372, while `compact` mode (lines 162, 266-268) already has `ddCompactText = formatPointDDCompact(point, 5)` (display-only) and full-precision copy values (`formatLatLng(point.lon, point.lat, 6)`, `dotLatLngText`, `geoJsonText`).

**Fix plan for W3 (Địa bàn):**
1. In [Atlas.tsx:130](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Atlas.tsx:130) & `:247`, update `columnRank` to `"Hạng toàn thành phố"` (when no exclusions shrink `kept`) / `"Hạng"` (or keep `"Hạng"` + caption badge `"Hạng toàn thành phố"` when `excluded.length === 0`, or `"Hạng trong tập đang giữ"` when exclusions apply). In [Atlas.tsx:1003-1006](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Atlas.tsx:1003), show `"Đang xem 1 địa bàn"` (or `Đang xem ${scope.wards.length} địa bàn`) when `scope.wards.length > 0` so readers see the difference between the highlighted scope and the full ranked table.
2. In [WardAnalysis.tsx:61-62](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/WardAnalysis.tsx:61) & `:580-590`, distinguish city-wide rank vs filtered scope (`"Hạng toàn thành phố"` vs `"Đang xem 1 địa bàn"` when `records.length === 1` or `< 40`).
3. In [StudyPointReadout.tsx:161](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/StudyPointReadout.tsx:161) (or in [Atlas.tsx:648-653](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Atlas.tsx:648) using `compact` or a display precision prop), shorten the displayed `ddText` for computed `boundsCenter` coordinates (e.g., 5 decimals `16.39699° N · 107.58050° E` via `formatPointDDCompact(point, 5)` or `toFixed(5)`), while keeping `copyItems` (DD/WGS84/GeoJSON) at full precision (existing tests in [hue-study-point-readout.test.ts:159](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/tests/features/hue-study-point-readout.test.ts:159) assert `formatPointDD` keeps 6+ decimals, so keep `formatPointDD` unchanged and use `compact` or a display-only helper in `StudyPointReadout` / `Atlas`).

---

### 2. Khách hàng — Dataset ID-set Proof (Point B, Mọt, 500 m)

**Anchor point:** `demoCenters[1]` = `{ lon: 107.5983449, lat: 16.4695754 }` ([study.ts:45](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/study.ts:45)) → `public/hue/pois.geojson` feature `node/9852477504` (`name: "Mọt"`, `kind: "cafe"`, `ward: "19789"`, `address: "13 Kiệt 64 Nguyễn Công Trứ"`).

**Exact partition / deduplication rule in code:**
- [customers-analysis.ts:86-100](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/customers-analysis.ts:86) `sourceBucket(feature, industry, sources)` assigns each POI to **at most one** bucket, checked strictly in order:
  1. `if (sources.industry && matchesIndustry(feature, industry)) return "industry";` (line 93)
  2. `if (sources.lodging && group === "lodging") return "lodging";` (line 95)
  3. `if (sources.education && group === "education") return "education";` (line 96)
  4. `if (sources.heritage && matchesMarketCategory(kind, heritageCategories)) return "heritage";` (line 97)
- [customers-analysis.ts:144-175](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/customers-analysis.ts:144) `centerCensus()` uses `allSources` (passed from `Customers.tsx:471`) and increments only that single returned bucket.
- [competition.ts:151-161](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/competition.ts:151) `matchesIndustry(feature, "hotel")` matches the narrow market category `hotel` (`kind === "hotel"` only), whereas `poiGroup(kind) === "lodging"` matches **all lodging kinds** (`hotel`, `hostel`, `guest_house`, `apartment`, etc.).

**ID-set proof on `public/hue/pois.geojson` (radius `0.5 km` around `16.4695754, 107.5983449`):**
- Duplicate feature IDs inside 500 m: **`0`** (`[]`).
- Total POIs in `poiGroup(kind) === "lodging"`: **`97`**, broken down by `kind`:
  - `hotel`: **`61`**
  - `hostel`: **`25`**
  - `guest_house`: **`10`**
  - `apartment`: **`1`**
  - (`61 + 25 + 10 + 1 = 97`)
- When `industry = "cafe"`:
  - `industry` bucket: **`41`** (e.g. `node/9851952361`, `node/11402007987`, `node/9852477504` Mọt, `node/12632081307`, `node/6163688791`). Overlap with `lodging` group: **`0`**.
  - `lodging` bucket: **`97`** (all 61 `hotel` + 25 `hostel` + 10 `guest_house` + 1 `apartment`).
  - `education`: **`3`**, `heritage`: **`11`**, `total`: **`152`**.
- When `industry = "hotel"`:
  - `industry` bucket: **`61`** (exact `kind === "hotel"` subset, e.g. `node/2835672457`, `node/11126732605`, `node/10722565705`, `node/7158215105` Flora Hotel, `node/13427871267` Healing homestay).
  - `lodging` bucket: **`36`** (remaining non-`hotel` lodging: 25 `hostel` + 10 `guest_house` + 1 `apartment`, e.g. `node/4774095028` Sharedorm, `node/4516490037` Tigon Hostel, `node/4865957121` Bonjour Hostel, `node/10304450226` Guest House Maika).
  - `education`: **`3`**, `heritage`: **`11`**, `total`: **`111`**.
- **Set-algebra proof:**
  - `hotel.industry ∩ hotel.lodging = ∅` (intersection size **`0`**)
  - `hotel.industry \ cafe.lodging = ∅` (size **`0`**)
  - `hotel.lodging \ cafe.lodging = ∅` (size **`0`**)
  - `(hotel.industry ∪ hotel.lodging) △ cafe.lodging = ∅` (symmetric difference size **`0`**)
  - Therefore **`hotel.industry` (61) and `hotel.lodging` (36) are an exact disjoint partition of `cafe.lodging` (97): `61 + 36 = 97`.**

**Fix plan for W3 (Khách hàng):**
1. In [customers-analysis.ts:65-70](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/customers-analysis.ts:65) / [Customers.tsx:878-882](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Customers.tsx:878): when `scope.industry === "hotel"`, label the `lodging` column/checkbox as **`"Lưu trú khác"`** (EN: `"Other lodging"`) instead of `"Lưu trú"` so readers never think `36` contradicts `97`.
2. In [Customers.tsx:870](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Customers.tsx:870) (`countsNote`), explain the single-bucket priority deduplication (`sourceBucket` assigns each POI once: same-industry first, then remaining lodging/education/heritage) and when `industry === "hotel"` explicitly show `cùng ngành (${counts.industry}) + lưu trú khác (${counts.lodging}) = ${counts.industry + counts.lodging} điểm lưu trú` (`61 + 36 = 97` at point B, 500 m).
3. Add a unit test in [hue-customers.test.ts](file:///home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/tests/features/hue-customers.test.ts) reading `public/hue/pois.geojson` at `demoCenters[1]` (`0.5 km`) asserting: `cafe` → `{ industry: 41, lodging: 97 }`, `hotel` → `{ industry: 61, lodging: 36 }`, disjointness of the two `hotel` ID sets, and union equality with `cafe.lodging` (`61 + 36 === 97`).

---

### 3. Bản sắc Huế — `"Qua sông Hương"` (`6 / 172 / 85`)

**Critical finding — `6 / 172 / 85` are NOT road segments or bridges; they are POIs within 250 m of named bridge ends:**
- [heritage-study.ts:138-144](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/heritage-study.ts:138): `id: "river"`, `label: "Qua sông Hương"`, `definition`: *"Điểm nằm trong 250 m quanh một đầu cầu có tên trong lớp đường. Chỉ tính được sau khi tải lớp đường."*
- [heritage-study.ts:230-246](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/heritage-study.ts:230): `riverPointIds(data)` takes `ends = bridgeSpans(data).flatMap(span => span.ends)` and collects every **POI** ID in `data.pois` within `bridgeScanRadiusKm` (`0.25 km`, [river.ts:186](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/river.ts:186)).
- [Heritage.tsx:921-945](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Heritage.tsx:921) renders the three columns (`Trong vòng` / `Toàn lớp` / `Có tên`):
  - **`6`** = `facet.inside` — 6 POIs inside the active reference circle (reproduced on **`A (Chân Cầu)` at `r = 1 km`** and **`thien-mu` at `r = 2 km`**): `node/13764151602` (`cafe` "Cà phê Chân Cầu"), `node/13706048892` (`hotel` "Amber Homestay Huế"), `way/1431136610` (`bridge` "Cầu Nguyễn Hoàng"), `node/4933612221` (`restaurant` "Huyền An"), `node/4933606424` (`fuel` "Petrolimex"), `node/4511359692` (`hotel` "Khách sạn Nhà hàng tiệc cưới Trúc Xanh").
  - **`172`** = `facet.total` — 172 unique POIs across the whole city within 250 m of the 5 bridges' ends (per-bridge union: Cầu Trường Tiền `72` [24 N / 48 S], Cầu Phú Xuân `62` [34 N / 28 S], Cầu Dã Viên `14` [6 N / 8 S], Cầu Nguyễn Hoàng `6` [4 N / 2 S], Cầu Chợ Dinh `18` [17 N / 2 S]; `72 + 62 + 14 + 6 + 18 = 172`).
  - **`85`** = `facet.named` — 85 of those 172 POIs have a non-empty `name` (`87` are unnamed).
  - Top POI kinds inside the `172`: `cafe` (23), `restaurant` (20), `storage_tank` (16), `toilets` (13), **`bridge` (11)**, `hotel` (9), `atm` (9), `bank` (7), `fountain` (5), `parking` (3).
- **Root UI defect:** `Heritage.tsx` **never renders `group.definition[locale]`** anywhere (zero matches for `definition` in `Heritage.tsx`), so the chip ([Heritage.tsx:690-706](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Heritage.tsx:690)) and table row ([Heritage.tsx:926-944](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Heritage.tsx:926)) only show `"Qua sông Hương | 6 | 172 | 85"` with no unit or definition.

**Road/bridge dataset properties (`public/hue/roads.geojson`, 30,444 features):**
- Actual property keys on `roads.geojson`: **`["alley", "id", "kind", "lanes", "name", "oneway", "surface", "wardMeters"]`**. There is **NO `bridge` property** (`0` features have `bridge`) and no `osm_id` property (the OSM ID is stored in `properties.id`, e.g. `way/39420171`).
- Actual POI property keys on the 172 river POIs: **`["address", "establishment", "id", "kind", "name", "openingHours", "representative", "sourceIds", "verification", "ward"]`**.
- `bridgeCandidateNames` ([river.ts:176-183](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/river.ts:176)) lists **6** candidate bridge names, of which **5** exist in `roads.geojson` totaling **31** road-line segments (`Cầu Bạch Hổ` has **0** matching features):
  - `Cầu Trường Tiền`: 3 segments (`way/39420171`, `way/174759688`, …)
  - `Cầu Phú Xuân`: 3 segments (`way/39420686`, `way/39419121`, …)
  - `Cầu Dã Viên`: 10 segments (`way/1111678126`, `way/1111678124`, …)
  - `Cầu Nguyễn Hoàng`: 12 segments (`way/1369680216`, `way/1369680215`, …)
  - `Cầu Chợ Dinh`: 3 segments (`way/118537588`, `way/1487369322`, …)
  - `Cầu Bạch Hổ`: 0 segments.
- Because `roads.geojson` has no `bridge` tag, bridges can only be grouped by **`properties.name`** (via `bridgeSpans()` in `river.ts:242-275`).

**Fix plan for W3 (Bản sắc Huế):**
1. Rename/clarify the `river` facet label in [heritage-study.ts:139](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/heritage-study.ts:139) (e.g. `"Điểm quanh đầu cầu sông Hương (250 m)"` / EN: `"Points within 250 m of Hương bridgeheads"`) so `172` and `85` are never mistaken for bridges or road segments.
2. Render `group.definition[locale]` as a helper note/subtext in the table row (or tooltip + footnote under `#heritage-counts`) at [Heritage.tsx:926-945](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Heritage.tsx:926), and optionally show the per-bridge breakdown (`5 cầu có dữ liệu / 31 đoạn đường; Cầu Bạch Hổ chưa có trong roads.geojson` + POI counts per bridge end grouped by `span.name`).

---

### 4. WebGL Error Fallback (`/hue`, Địa bàn, Khách hàng, Bản sắc Huế)

**Which pages use WebGL (`StudyMap` → `HueMap`):**
- `/hue` → `HueWorkspace.tsx` → `HueMap` (WebGL) + `HueSearch` + `WardAnalysis` + `HuePointTable`
- `/hue/atlas` (Địa bàn) → [Atlas.tsx:595](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Atlas.tsx:595) → `StudyMap` (WebGL)
- `/hue/customers` (Khách hàng) → [Customers.tsx:544](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Customers.tsx:544) → `StudyMap` (WebGL, `stylePreset="openfreemap"`)
- `/hue/heritage` (Bản sắc Huế) → [Heritage.tsx:567](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Heritage.tsx:567) → `StudyMap` (WebGL, `stylePreset="imperial"`)
- Non-WebGL / hybrid study pages: `/hue/fieldwork` uses `LeafletFieldworkMap` ([Fieldwork.tsx:843](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Fieldwork.tsx:843)); `/hue/compare` defaults to `OpenLayersCompareMap` ([Compare.tsx:2031](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:2031)) with optional `StudyMap` ([Compare.tsx:2055](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:2055)).

**Exact bug keeping `"Đang nối OpenFreeMap…"` stuck after WebGL init fails:**
1. [Customers.tsx:363-364](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Customers.tsx:363): initializes `basemapStatus` to `"loading"` → `c.engineBadge.loading = "MapLibre GL · Đang nối OpenFreeMap…"` ([Customers.tsx:160](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Customers.tsx:160)).
2. [HueMap.tsx:844-853](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueMap.tsx:844): when WebGL fails, `setStatus("unsupported")` or `setStatus("error")` is called, **but no callback reports this failure to `StudyMap` or parent components** (`onMapReadyRef.current?.(null)` runs only in effect cleanup at line 863).
3. [StudyMap.tsx:151-155](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/StudyMap.tsx:151): because `map` stays `null`, the OpenFreeMap `useEffect` hits the early return without ever calling `handlers.current.onStyleStatusChange?.("fallback")` (or an unavailable status).
4. Both badges remain rendered forever:
   - Inside the map frame: [StudyMap.tsx:306-333](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/StudyMap.tsx:306) unconditionally passes `engineBadge` via `{children}` (rendered at [HueMap.tsx:1410](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueMap.tsx:1410), `zIndex: 3`, sitting **above** `.hue-map-fallback` which is `z-index: 2` at [hue-workspace.css:807](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/app/styles/hue-workspace.css:807)!).
   - Inside the side panel: [Customers.tsx:577-584](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Customers.tsx:577) stays on `data-basemap-state="loading"` / `"MapLibre GL · Đang nối OpenFreeMap…"`.

**Tables, search, fallback card & wording behavior on WebGL error:**
- **`HueSearch` on `/hue`**: rendered inside `<HueMap>` as `{children}` ([HueWorkspace.tsx:1762](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueWorkspace.tsx:1762)). `.hue-search` has `z-index: 4` ([hue-search.css:8](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/app/styles/hue-search.css:8)), and `.hue-map-fallback` starts at `inset: 5.75rem 1rem auto; z-index: 2` ([hue-workspace.css:805-808](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/app/styles/hue-workspace.css:805)), so search & point chips stay accessible and pointer-interactive above the fallback card.
- **Tables on all 4 pages**: `WardAnalysis` / `HuePointTable` (`#hue-point-table-heading`, [HuePointTable.tsx:251](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HuePointTable.tsx:251)), `Atlas` (`#hue-atlas-wards`), `Heritage` (`#heritage-counts`), and `Customers` (**missing section `id`** at [Customers.tsx:868](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Customers.tsx:868)) all remain mounted and functional.
- **Missing jump-to-table link in `study` mode**: [HueMap.tsx:373-378](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueMap.tsx:373) wraps the `<a href="#hue-point-table-heading">` inside `{!study && (...)}`, so on Địa bàn, Khách hàng, and Bản sắc Huế the fallback card has **no jump-to-table link** and **no minimal 2D fallback map**.
- **Wording in `HueMap.tsx`:**
  - [HueMap.tsx:109](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueMap.tsx:109) (`unsupported`) and [HueMap.tsx:115](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueMap.tsx:115) (`fallbackTitle`): `"Trình duyệt này không hỗ trợ bản đồ WebGL."` / `"Trình duyệt này không vẽ được bản đồ WebGL"` (EN lines 176, 182). Clearer to scope it explicitly to the current browser session/hardware acceleration (never implying WebGL is broken on all machines or permanently unavailable).

**Fix plan for W3 (WebGL fallback):**
1. Add an optional `onStatusChange?: (status: Status) => void` (or `onMapFailure?: (reason: "unsupported" | "error") => void`) prop to `HueMap` ([HueMap.tsx:383](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueMap.tsx:383)), fired whenever `setStatus(...)` changes at lines 598, 740, 836, 847, 852.
2. In `StudyMap` ([StudyMap.tsx:25](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/StudyMap.tsx:25)), extend `StudyStyleStatus` (or add `mapUnavailable: boolean`), hide the floating `engineBadge` overlay (lines 306-333) when `status` is `"unsupported" | "error"`, and call `onStyleStatusChange?.("unavailable")` / clear `"loading"` so `Customers.tsx`'s panel badge (`lines 577-584`) never stays stuck on `"Đang nối OpenFreeMap…"`. Also reflect unavailable state on `Atlas.tsx:665-672` and `Heritage.tsx:576-578` if needed.
3. Add a `fallbackHref` (defaulting to `#hue-point-table-heading` on `/hue`) and label prop to `HueMapFallback` ([HueMap.tsx:304-380](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueMap.tsx:304)) so all 3 study pages provide a direct jump-to-table action: `#hue-atlas-wards` (Atlas), `#hue-customers-counts` (add `id` at `Customers.tsx:868`), `#heritage-counts` (Heritage). Optionally render a minimal non-WebGL 2D fallback (e.g. lightweight SVG boundary preview or existing Leaflet fallback) inside `HueMapFallback` when `data.wards` is present.
4. Soften `unsupported` / `fallbackTitle` copy in [HueMap.tsx:109-116](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueMap.tsx:109) & `:176-183` to specify *"trong phiên trình duyệt/thiết bị hiện tại"* ("in this browser session/device") rather than implying global WebGL breakage.

---

**Status:** `ISSUES` (all four P1-A items confirmed with exact file/line references and reproducible dataset proofs; ready for W3 implementation).

---

## R4 (P1-B & Regression)

**Commit:** `ae3e928` (`feat/hue-vietmap-clarity-p0p1`) — read-only research, no files edited.
**Method:** Inspected primary sources in `src/features/hue/studies/Compare.tsx`, `src/features/hue/site-score.ts`, `src/features/hue/site-reference.generated.ts`, `src/features/hue/compare-analysis.ts`, `src/features/hue/HueCharts.tsx`, `src/features/hue/studies/Fieldwork.tsx`, `src/features/hue/engines/LeafletFieldworkMap.tsx`, `src/features/hue/studies/fieldwork.css`, `src/features/hue/model.ts`, `src/features/hue/studies/study.ts`, `scripts/hue-site-reference.ts`, and `tests/features/hue-site-reference.test.ts` / `hue-compare-analysis.test.ts`. Executed read-only `bun -e` scripts against `public/hue/{city,wards,roads,pois,companies}.geojson` (`SITE_REFERENCE_VERSION = "486b49f895ada229"`, `SITE_FORMULA_VERSION = "hue-site-score.v2"`).

---

### 1. Mặt bằng — `"Phường giao vòng"` & duplicate `"trong vòng trong vòng"`

#### Calculation & truncation
- **Calculation:** `computeWardCircleIntersection` → `intersectCircleWithCells` ([site-score.ts:664-841](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/site-score.ts:664)) samples a grid (`CIRCLE_GRID_N`) over the circle, assigns each sample point to **at most one** ward polygon (supporting holes via `holeEdges` at lines 716–765, first match in published order), and sets:
  - `wardShares[i].share = count / totalSamples` (line 799), sorted descending by `share` then `code` (line 806).
  - `outsideShare = outsideCount / totalSamples` (line 808) — **never defaults to water**; unassigned samples are explicitly labeled outside published ward polygons (`whyOutsideShare`: `"Ngoài ranh phường công bố: {share}% (không cộng dân cư)"`, [Compare.tsx:296](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:296)). Water overlap is only a separate qualitative caveat (`WATER_OVERLAP_NOTE`, [site-score.ts:75-78](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/site-score.ts:75)).
- **Summary table rendering (BUG — sliced to 2 & integer-rounded):** [Compare.tsx:2828-2845](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:2828) runs `shares.slice(0, 2).map(ws => `${ws.name} (${number(ws.share * 100, 0)}%)`).join(", ")`, omitting:
  - remaining wards (`shares.slice(2)`),
  - `site.scoreResult.outsideShare`,
  - rounding residual (`100 - Σ displayed%`).
  *(By contrast, the expandable explainability box at [Compare.tsx:3060-3085](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:3060) already renders ALL `wardShares` at 1 decimal plus `outsideShare > 0`.)*
- **Verified missing-% examples on A (`Cà phê Chân Cầu`) and B (`Mọt`):**
  - **A @ 500 m:** 3 wards (`sumAll = 100.0000%`, `outside = 0%`): Thuận Hóa `59.10%`, Kim Long `24.13%`, Thủy Xuân **`16.77%`**. `.slice(0, 2)` shows `59% + 24% = 83%` (**16.77% missing** — pure truncation of Thủy Xuân).
  - **A @ 750 m:** 3 wards (`outside = 0%`): Thuận Hóa `40.70%`, Kim Long `33.13%`, Thủy Xuân **`26.18%`**. `.slice(0, 2)` shows `41% + 33% = 74%` (**26.18% truncated**).
  - **A @ 1 km:** 3 wards (`outside = 0%`): Kim Long `37.42%` (`37%`), Thủy Xuân `33.33%` (`33%`), Thuận Hóa `29.24%` (`29%`). Even with all 3 shown, `37 + 33 + 29 = 99%` (**+1% 0-dec rounding residual**; 1-dec sum = `99.9%`, residual `+0.1%`). `.slice(0, 2)` shows `70%` (**29.24% truncated + rounding**).
  - **B @ 1 km:** 3 wards (`outside = 0%`): Vỹ Dạ `56.85%`, Thuận Hóa `39.88%`, Phú Xuân **`3.27%`**. 1-dec sum = `100.1%` (**−0.1% rounding residual**); `.slice(0, 2)` hides `3.27%`.

#### Exact location of duplicate `"trong vòng trong vòng"`
- **VI template:** [Compare.tsx:359-360](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:359):
  `tableScope: "Dòng “{term} trong vòng” đếm đúng ngành {industry} trong vòng {radius}."`
- **VI injected `{term}`** ([Compare.tsx:405-406](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:405), selected via `competitorRowLabel` at [Compare.tsx:2094-2097](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:2094), rendered at [Compare.tsx:2699-2703](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:2699)):
  - `competitorsRow: "Đối thủ cùng ngành trong vòng"`
  - `sameCategoryRow: "Điểm cùng loại trong vòng"`
  - Renders literally: `Dòng “Đối thủ cùng ngành trong vòng trong vòng” đếm đúng ngành ...`
- **EN has the same bug** ([Compare.tsx:769-770](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:769) + lines `816-817`): `"The “Same-industry competitors in the circle in the circle” row..."`.

#### Fix plan for W4
1. Change `tableScope` to `"Dòng “{term}” đếm đúng ngành {industry} trong vòng {radius}."` (VI) and `"The “{term}” row counts exactly {industry} within {radius}."` (EN).
2. In [Compare.tsx:2828-2845](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:2828), show **all** wards by default (or top 2 + inline expandable `"Xem thêm (N phường)"` / `"Show more (N wards)"`), format with 1 decimal (`number(ws.share * 100, 1)` matching line 3067), and separately append non-zero lines for:
   - `"Phường khác: X%"` (when collapsed and `shares.slice(2).length > 0`),
   - `"Ngoài ranh phường: X% (không cộng dân cư)"` (when `outsideShare > 0`, reusing `whyOutsideShare` — never attributing to water),
   - `"Sai số làm tròn: ±X%"` (when `|100 - sumDisplayedPct| >= 0.05` at 1 decimal).

---

### 2. Mặt bằng — `"Chỉ báo nhu cầu"`

- **Where the two quantities are combined:**
  - `rawPillars` ([site-score.ts:1005-1114](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/site-score.ts:1005)): `demand = proxy + companies`, where:
    - `proxy` = area-weighted ward resident density × `πr²` (`site.scoreResult.residentProxy.value` / `proxyRaw`, unit `residents-proxy`),
    - `companies` = `companyPoints + establishments` (OSM `17` + Overture `951`, excluding `verification === "review"` [`2` rows] and `sample === false`; unit sampled sites).
  - `buildPillarExplain` ([site-score.ts:1588-1615](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/site-score.ts:1588)) exposes the **combined** `rawValue: prepared.demandRaw` with unit `"residents-proxy + sampled-sites"` and `formula` string, and `SiteMultiRadiusChart` ([HueCharts.tsx:953, 974](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/HueCharts.tsx:953)) displays `demandProxy` (`r.proxy`, population proxy only) under column header `"Proxy nhu cầu"` / `"Demand proxy"`.
  - Weight label `"Chỉ báo nhu cầu"` / `"Demand proxy"` lives at [Compare.tsx:444, 855](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:444).
  - **Both components are already available uncombined on `EnrichedSiteResult`** ([site-score.ts:2116-2120, 2149-2170](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/site-score.ts:2116)): `residentProxy.value` (`proxyRaw`), `residentProxy.weightedDensityPerKm2`, `activityAttractors.{companies, companyPoints, establishments, reviewCompanies}`.
- **Keep `hue-site-score.v2` formula untouched:** Yes. Do **not** alter `demand = proxy + companies` or `SITE_FORMULA_VERSION`, otherwise all `SITE_REFERENCE_SAMPLES` (`486b49f895ada229`) and regression benchmarks break.
- **Concrete UI fix for W4:**
  - In the explainability table (`#compare-why-score`, [Compare.tsx:2978-2982](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:2978)), when `axis === "demand"`, render the two components separately alongside their units **before** showing the combined raw input to `hue-site-score.v2`:
    - `Dân cư ước tính theo diện tích giao phường: {proxy} người (mật độ {weightedDensity}/km²)`
    - `Cơ sở kinh doanh mẫu: {companies} cơ sở (OSM {companyPoints} + Overture {establishments}; loại {reviewCompanies} cần duyệt)`
    - Note: `Tổng đầu vào xếp hạng (hue-site-score.v2): {demandRaw}` — normalized via midrank percentile against `n={referenceSize}` wards, weight `{weight}%`.
  - Keep/surface the percentile ≠ revenue forecast caveat right next to the **Market tab** weights/radar ([Compare.tsx:3237-3239](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:3237)) and `#compare-why-score` ([Compare.tsx:2938](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:2938)); currently that wording only appears in the print report `scoreNoteValue` ([Compare.tsx:589, 1000](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:589)).

---

### 3. Thực địa — POI dot clutter (`LeafletFieldworkMap.tsx` / `Fieldwork.tsx`)

- **Important color verification:** Our own GeoJSON POI layer `namedPois` ([LeafletFieldworkMap.tsx:345-349, 686-708](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/engines/LeafletFieldworkMap.tsx:345)) renders **all ~1,750 named POIs citywide** unfiltered and unclustered as `L.circleMarker` (`radius: 4.5`) using `colors.pois` = **`#175fc1` (blue)** ([model.ts:88](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/model.ts:88)). The teal-green `#0f766e` elements are the selected ward (`616, 624`), corridor line (`730`), 250 m rings (`745, 748`), and `.fieldwork-stop-pin.is-target` ([fieldwork.css:417](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/fieldwork.css:417)) — while OSM raster tiles (`OSM_TILE_URL`, line 36) also contribute green POI icons underneath.
- **Pane / z-index problem:** [LeafletFieldworkMap.tsx:380-384](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/engines/LeafletFieldworkMap.tsx:380) creates 5 `L.layerGroup()` instances with **no custom Leaflet panes**; every vector (`circleMarker`, `circle`, `polyline`) shares the single `canvasRendererRef` on default `overlayPane` (`zIndex: 400`). DOM markers (`center` `zIndexOffset: 400`, `stop` `650`/`750`, `fieldPin` `900`) share `markerPane` (`zIndex: 600`), so dense POI dots visually compete with the corridor line, rings, and routes.
- **Fix plan for W4 (zero analytics impact — leave `fieldwork-corridor.ts` counts and `data.pois` untouched):**
  1. **Custom Leaflet panes** during map init (`LeafletFieldworkMap.tsx:379`):
     - `basePane` (`zIndex: 350`), `poiPane` (`zIndex: 410`, separate `L.canvas({ pane: "poiPane", padding: 0.5 })`), `corridorPane` (`zIndex: 430`), `routePane` (`zIndex: 450`), `gpsPane` (`zIndex: 470`); keep stop markers (`650`/`750`) and draggable `fieldPin` (`900`) above in `markerPane` (`600` + `zIndexOffset`) or a dedicated `priorityMarkerPane` (`zIndex: 650`).
  2. **Client-side grid clustering / zoom-gated rendering** for `namedPois` inside the `poiGroupRef` effect (`LeafletFieldworkMap.tsx:674-709`): cluster non-selected POIs by screen-pixel grid (e.g. `40–48 px` cells via `map.latLngToContainerPoint`) on `moveend`/`zoomend` — zero new npm dependency needed — displaying compact count pills (or capped dots at low zoom), while always rendering the selected POI individually.
  3. **Corridor/route POI filter toggle** in `LeafletFieldworkMap` toolbar (or passed from [Fieldwork.tsx:843-868](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Fieldwork.tsx:843)): default `"corridor"` when a bridge corridor or active route exists (keep POIs within e.g. `fieldworkScanKm` / `0.25–0.3 km` of corridor bridge ends, route vertices, or `fieldPin`), with toggle to `"all"` / `"off"`. Keep the denominator note (`roleCounts.poiTotal` / `poiNamed`, `Fieldwork.tsx:1483`) strictly unchanged.

---

### 4. `hue-site-score.v2` Regression Verification

#### Sample points
- **A (`Cà phê Chân Cầu`):** `node/13764151602`, `kind: "cafe"`, `ward: "19789"`, `[107.5616013, 16.4539007]` ([study.ts:44](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/study.ts:44))
- **B (`Mọt`):** `node/9852477504`, `kind: "cafe"`, `ward: "19789"`, `[107.5983449, 16.4695754]` ([study.ts:45](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/study.ts:45))

#### Exact 4-row regression results (from `scoreSitesDetailed` on `public/hue/*.geojson`)

| # | Config | A `scoreRaw` | A `score` (2dp) | A 1dp | B `scoreRaw` | B `score` (2dp) | B 1dp | Raw lead (`A−B`) | Thin sample | Audit table check |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| 1 | `cafe`, 500 m, `40/35/25` | `70.06578947368422` | `70.07` | `70.1` | `59.86842105263158` | `59.87` | `59.9` | `A +10.197368` (`+10.2`) | **A: `true` (`n=1 < 10`)**, B: `false` (`41`) | Exact match (`70.1 / 59.9 / A +10.2 + thin`) |
| 2 | `restaurant`, 500 m, `40/35/25` | `71.90789473684212` | `71.91` | `71.9` | `58.94736842105263` | `58.95` | **`58.9`** (2dp→1dp: **`59.0`**) | `A +12.960526` (`+13.0`) | **A: `true` (`n=1 < 10`)**, B: `false` (`96`) | **Double-rounding trap:** `Compare.tsx:2867` passes `result.score` (`58.95`) to `number(..., 1)` → displays `59.0` instead of `58.9`! |
| 3 | `restaurant`, 1 km, `25/25/50` | `71.71052631578947` | `71.71` | `71.7` | `72.36842105263159` | `72.37` | `72.4` | `B +0.657895` (`+0.7`) | **A: `true` (`n=8 < 10`)**, B: `false` (`159`) | Exact match (`71.7 / 72.4 / B +0.7`) |
| 4 | `restaurant`, 1 km, `40/35/25` | `63.55263157894737` | `63.55` | **`63.6`** | `62.236842105263165` | `62.24` | `62.2` | `A +1.315789` (`+1.3`) | **A: `true` (`n=8 < 10`)**, B: `false` (`159`) | **Audit wrote `63.5` (looks truncated)**; actual `scoreRaw` rounds to **`63.6`**. Lead `diffRaw` rounds to `+1.3` (note `63.6 − 62.2 = 1.4`). |

Raw pillar breakdown (`referenceSize = 38` for all 4 rows):
- **A @ 500 m:** `demandRaw = 6325.975978` (`proxy = 6322.975978`, `companies = 3` = `0` OSM + `3` Overture), `access = 80` (`27` main + `53` local), `p_demand = 94.736842`, `p_access = 97.368421`, `p_comp = 22.368421` (`cafe`) / `27.631579` (`restaurant`).
- **B @ 500 m:** `demandRaw = 7802.482999` (`proxy = 7756.482999`, `companies = 46` = `1` OSM + `45` Overture), `access = 58` (`7` main + `51` local), `p_demand = 94.736842`, `p_access = 84.210526`, `p_comp = 2.631579` (`cafe`) / `0` (`restaurant`).
- **A @ 1 km:** `demandRaw = 13880.115543` (`proxy = 13871.115543`, `companies = 9` = `0` OSM + `9` Overture), `access = 197` (`27` main + `170` local), `p_demand = 92.105263`, `p_comp = 10.526316`, `p_access = 92.105263`.
- **B @ 1 km:** `demandRaw = 27734.794806` (`proxy = 27597.794806`, `companies = 137` = `1` OSM + `136` Overture), `access = 234` (`27` main + `207` local), `p_demand = 94.736842`, `p_comp = 0`, `p_access = 97.368421`.

#### 20/20 `cafe` 4×5 matrix verification
**PASS — A leads 20/20** (`aWins: 20, bWins: 0, ties: 0, valid: 20, total: 20`):
- `0.25 km (n=36)`: `40/35/25: A +10.90` · `60/20/20: A +8.61` · `25/55/20: A +11.53` · `25/25/50: A +15.28` · `34/33/33: A +12.40`
- `0.5 km (n=38)`: `40/35/25: A +10.20` · `60/20/20: A +6.58` · `25/55/20: A +13.49` · `25/25/50: A +11.51` · `34/33/33: A +10.86`
- `0.75 km (n=38)`: `40/35/25: A +3.09` · `60/20/20: A +0.79` · `25/55/20: A +5.86` · `25/25/50: A +2.30` · `34/33/33: A +3.01`
- `1 km (n=38)`: `40/35/25: A +3.62` · `60/20/20: A +0.79` · `25/55/20: A +7.70` · `25/25/50: A +0.99` · `34/33/33: A +3.01`

#### Why 250 m has `36` wards vs `38` at 500 m / 750 m / 1 km / 2 km
Verified across all 40 entries of `SITE_REFERENCE_COVERAGE` ([site-reference.generated.ts:73-100+](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/site-reference.generated.ts:73); exclusion rules in `liveReferenceSamplesWithReport`, [site-score.ts:1221-1271](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/site-score.ts:1221)). Out of **40** wards/communes total:
1. **Excluded at ALL radii (`no_poi_in_ward`: 2 → leaves 38):**
   - `20179` **Xã Nam Đông** (`0` POIs in layer)
   - `20182` **Xã Long Quảng** (`0` POIs in layer)
2. **Additionally excluded ONLY at 250 m (`no_road_in_circle`: 2 → leaves 36):**
   - `19918` **Xã Phú Hồ** (`1` POI total; rep POI `node/5326854021` unnamed `attraction` at `[107.6650262, 16.4991768]`; nearest any road `492 m`, nearest scored road `496 m` `way/837007781` `residential`; `0` scored roads in 250 m, `1` in 500 m)
   - `19960` **Phường Phú Bài** (`70` POIs; rep POI `node/11542840820` `"Techcombank ATM"` at `[107.6941774, 16.3912887]`; nearest *any* road `6 m`, **but nearest scored road** [`majorRoadKinds` / `alley` / `residential`] is **`345 m`** `way/905305186` `residential`; `0` scored roads in 250 m, `14` in 500 m)
- **Where to add explanation in `Compare.tsx`:** Right inside `#compare-matrix` ([Compare.tsx:3131-3134](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:3131)), directly alongside the existing `analysis.matrix.interpretationNote[locale]` (*already states lead-rate ≠ probability of business success*, defined in [compare-analysis.ts:571-574](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/compare-analysis.ts:571)), and mirror in the print report section ([Compare.tsx:4521-4523](/home/tretrauit/.t3/worktrees/ECOM/design-ban-tin-dia-ban-f22b40d9ac7f4779/src/features/hue/studies/Compare.tsx:4521)). Derive the exclusion counts dynamically from `SITE_REFERENCE_COVERAGE` (`no_poi_in_ward`, `no_road_in_circle`) so it never goes stale.

---

### Verdict: `ISSUES`
All `hue-site-score.v2` regression math and the 20/20 `cafe` matrix are verified intact (with two display-rounding subtleties noted for Rows 2 & 4). Actionable P1-B defects confirmed for W4:
1. Duplicate `"trong vòng trong vòng"` / `"in the circle in the circle"` in `Compare.tsx:359-360, 405-406, 769-770, 816-817`.
2. `"Phường giao vòng"` summary cell truncates to `.slice(0, 2)` and hides other wards, `outsideShare`, and rounding residual (`Compare.tsx:2828-2845`).
3. Demand axis displays combined `proxy + companies` in `#compare-why-score` without splitting units, and the percentile ≠ revenue forecast caveat is absent next to the Market tab weights/radar (`Compare.tsx:2978-2982, 3237-3239`).
4. `LeafletFieldworkMap.tsx:380-384, 674-709` draws all ~1,750 named POIs unclustered/unfiltered on shared default panes (`#175fc1` blue; `#0f766e` teal-green is corridor/ring/target pin).
5. `#compare-matrix` (`Compare.tsx:3131-3134`) lacks the `36` vs `38` ward-exclusion explanation (already has the lead-rate ≠ success-probability note).
6. Double-rounding in `Compare.tsx:2867` (`number(result.score, 1)` rounds `58.95 → 59.0` instead of `scoreRaw` `58.947 → 58.9`; use `scoreRaw ?? score` for display consistency).

---
