# Bản tin địa bàn Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply one visual system across ECOM and prefer WeMap as the street basemap.

**Architecture:** Keep the existing routes, workspaces, CSS organization and domain logic. Share map style loading through the existing same-origin API; retain the appropriate fallback per map.

**Tech Stack:** Next.js, React, CSS, MapLibre, WeMap GL, Bun, Playwright.

**Spec:** [Surface brief](../../../.impeccable/surfaces/src-app-page-tsx.md).

## Global constraints

No new dependencies, production changes, credentials in the browser, factual copy changes or workflow removals.

## Review focus

Check Vietnamese and English navigation at narrow widths, keyboard focus after opening menus, real map selection and URL state, provider outage, and operator and field states that are hidden until sign-in.

## Independent tracks

- [x] Establish shared tokens, controls, focus and responsive public/internal navigation (`globals.css`, `styles/shell.css`, `SiteHeader.tsx`). Keep every route reachable at 390px and preserve active states.
- [x] Recompose the map and site-visit layouts and carry the same rails, controls, and page rhythm into the decision, guide, projects, inventory and parcel screens (`styles/map.css`, `styles/site-visit.css`, `styles/decision.css`, `styles/read.css`, relevant workspaces). Search and map must remain near the top on phones, with evidence and actions still available.
- [x] Apply the same system to operator and field workspaces, retaining table scrolling, claims and state labels (`styles/internal.css`, `field/[projectId]/field.css` and relevant feature styles).
- [x] Prefer the WeMap style on map canvases with suitable street context, keeping endpoint allowlists and attribution intact. Test deterministic success and provider fallback before relying on a live upstream.
- [x] Integrate and check formatting, lint and types. Run browser coverage for navigation, map selection, provider failure and major workflows. Inspect rendered desktop and mobile screens in both locales, get independent review, and update `DESIGN.md` and `.impeccable/design.json` to match the implementation.

## Verification

The local production build passed. Chromium passed 32 targeted tests for navigation, published map data, provider failure, site visits, investor comparison, CSV import and field checklist recovery. The default Bun suite reported 614 passing, 69 skipped and no failures. The independent verdict pass marked all seven review findings resolved. Real WeMap tiles still require a configured map token; no production deployment was performed.
