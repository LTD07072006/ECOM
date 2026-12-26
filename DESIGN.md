---
name: Vietnam Market Intelligence
description: Bản tin địa bàn — a map-first workspace for comparing places and verifying investment evidence in Vietnam.
colors:
  shell-ink: "#142d43"
  shell-ink-raised: "#1d3c55"
  shell-on-ink: "#eef5f8"
  shell-on-ink-muted: "#c6d7e2"
  shell-on-ink-accent: "#7fd8c8"
  bg-ground: "#edf3f6"
  bg-surface: "#f5f8fa"
  bg-card: "#ffffff"
  bg-muted: "#dfe9ef"
  text-primary: "#101f2b"
  text-secondary: "#475569"
  text-placeholder: "#64748b"
  border-subtle: "#dde7ed"
  border-control: "#c2d2dd"
  accent-primary: "#174b68"
  accent-primary-deep: "#103b52"
  accent-teal: "#086b60"
  accent-teal-deep: "#05544b"
  status-success-fg: "#047857"
  status-success-bg: "#ecfdf5"
  status-warning-fg: "#92400e"
  status-warning-bg: "#fffbeb"
  status-error-fg: "#b91c1c"
  status-error-bg: "#fef2f2"
  status-info-fg: "#1e40af"
  status-info-bg: "#eff6ff"
typography:
  headline:
    fontFamily: "Be Vietnam Pro, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Be Vietnam Pro, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "Be Vietnam Pro, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Be Vietnam Pro, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
rounded:
  control: "6px"
  panel: "10px"
spacing:
  space-1: "0.25rem"
  space-2: "0.5rem"
  space-3: "0.75rem"
  space-4: "1rem"
  space-5: "1.5rem"
  space-6: "2rem"
  space-8: "3rem"
components:
  button-primary:
    backgroundColor: "{colors.accent-primary}"
    textColor: "{colors.bg-card}"
    rounded: "6px"
    padding: "0.45rem 0.9rem"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.accent-primary-deep}"
  control-input:
    backgroundColor: "{colors.bg-card}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.control}"
    height: "44px"
---

# Design System: Vietnam Market Intelligence

## Overview

**Creative North Star: “Bản tin địa bàn”**

The app reads like a working atlas. The ink-blue frame keeps navigation in one place; cool paper makes dense figures and evidence easy to scan. Use rules to separate work areas and save strong color for a selected place or a meaningful state. Public, operator and field work share the same visual grammar.

## Colors

Ink frames navigation and marks primary actions. Cool paper is the page ground; use white for inputs and bounded work areas. Teal connects active navigation and the selected place. Keep text on ink within its lighter blue and teal palette. Pair warning, success, error and unavailable colors with a visible label.

Choropleth pigments encode quantities. Keep the ramps, no-data hatch, legend and evidence linked; never use the selection accent as a substitute for an indicator value.

## Typography

Be Vietnam Pro serves Latin and Vietnamese from app-hosted assets. Use the heading hierarchy to establish priority and tabular numerals for comparable figures, rows and sources. JetBrains Mono is for coordinates and record ids only.

The type scale has seven steps: 12, 13, 14, 16, 18, 22 and 28 px. Workspaces read at 13 to 14 px, reading pages at 16 px, and nothing goes below 12 px because Vietnamese diacritics close up. `tests/features/design-scale.test.ts` fails on any other size. Labels use sentence case: no uppercase or tracked-out eyebrows.
 Keep guide prose at a measure of up to 68ch. Do not tighten the map title past `-0.02em`.

## Layout

Keep the map broad and the search/profile rail compact. At phone widths show search and the map before supporting detail. In site visits, the map belongs before the route inputs on phones; on desktop the map and controls work side by side. Keep data table overflow local to the table. The 68rem navigation breakpoint swaps the desktop row for a labelled disclosure rather than clipping links.

## Elevation & Depth

Working surfaces are flat and separated by fine rules. Menus and the open assistant drawer can cast a shadow because they sit over the workspace. The closed assistant belongs in the header so it cannot cover forms or map attribution.

## Shapes

Use the shared 6px control and 10px panel radii (`--r-ctl`, `--r-panel`). Do not mark a card with a coloured side stripe; say its status in text. Use 44px targets for primary actions. Dividers, table headers and grouped fields should carry more of the layout than decorative containers.

## Components

- **Navigation:** Use the shared ink header and route labels. The desktop active state has a teal rule; the mobile disclosure names the current route in text and closes on Escape, returning focus to its trigger.
- **Controls:** Use shared inputs and buttons. Keep a two-pixel focus outline, lighter on ink. Status badges and empty states must say what happened.
- **Map:** Keep the selected boundary, search result and profile coordinated. Street mode lets the selected area's basemap show through, while indicator mode restores the data fill. Basemap credit and published boundary/metric citations have different jobs; retain both. Prefer WeMap when configured and keep local analytical geometry on fallback.
- **Source assets:** When rendered, the decision atlas uses Cục Thống kê / OCHA HDX COD-AB boundaries (CC BY 3.0 IGO). It is context, not a statistical indicator. `scripts/render-decision-atlas.py` regenerates the image from the checked-in boundary data.

## Do's and Don'ts

- Do keep the place, value, period and source together during comparison.
- Do keep all navigation and actions reachable by keyboard in both locales.
- Don't float persistent controls over the map or the active form.
- Don't imply that a missing layer, unavailable route or simulated estimate is a measured result.
