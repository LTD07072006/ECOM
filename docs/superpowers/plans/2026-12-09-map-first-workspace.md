# Map-first Workspace Implementation Plan

> **For agentic workers:** use subagent-driven development with isolated worktrees; add targeted tests before behavior changes.

**Goal:** Make the map the first working surface, make navigation and survey loading faster, and restore a deliberate, accessible assistant and research UI.

**Architecture:** Keep the Bản tin địa bàn visual system and Next.js App Router. Use intent-based route prefetch; put the initial published research read on the server, independent of the browser bundle.

**Tech Stack:** Next.js 15, React 19, CSS, PostGIS, WeMap/MapLibre, Bun, Playwright.

## Approved surface brief

- **Mode:** Operate, on public map and customer research. Keep existing data semantics, locale, navigation, deep links, security and WeMap behavior.
- **Thesis:** The first viewport is a working map, not a stack of feature controls.
- **Visual world:** Keep Bản tin địa bàn’s ink, cool paper and teal. One instrument toolbar, readable data, full-weight actionable buttons. Reduce the solid header area if useful without sacrificing navigation.
- **Story:** Find a place, change indicator/year, read the legend without scrolling away from the map, then open the evidence or assistant.
- **First viewport:** Broad map, short aligned toolbar, legend near the top edge, search/context adjacent on desktop and search before map on phone. Assistant centers on desktop and fills the small viewport without a magic top offset.
- **Finish:** Inspect at 1440 and 390 CSS px, EN+VI; check keyboard/touch and slow network. No deployment without a separate instruction.

## Tracks

- [ ] **Map composition:** `MapWorkspace`, relevant map controls and `styles/map.css`. Add a layout check for visible search, canvas, legend and controls; preserve layers, timeline, overlays, comparison, links and focus order.
- [ ] **Shell and assistant:** `SiteHeader`, `InvestorChatWidget`, shell/chat CSS. Add tests for intent prefetch, mobile disclosure and modal keyboard focus. Prefetch only intended public routes, with appropriate data-saver and stale-data handling; avoid eager all-route fetching. Center a native modal with Escape/focus restoration; check all entry points including scenario-triggered open.
- [ ] **Research studio:** `customer-research/page.tsx`, `CustomerResearchStudio` and its styles. Pass a bounded initial PostGIS read into the studio, remove the initial post-hydration fetch waterfall, keep retry/sync and fresh data semantics, and make the AI control legible on every state. Verify no initial API round-trip, honest failure/recovery, and visible button contrast.
- [ ] **Integrate and verify:** Check types/lint/build, reproduce navigation with throttling, inspect rendered screenshots and regressions, and obtain independent review.

## Review focus

Look for stale survey evidence after mutation and navigation, load competition with WeMap on mobile, modal focus and viewport containment, label wrapping and data-control reachability, and preservation of existing API and modified-click behavior.
