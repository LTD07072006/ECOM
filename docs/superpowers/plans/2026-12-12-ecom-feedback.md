# ECOM feedback implementation plan

> Use the Swarm worktrees for independent changes. Verify on production builds before integration.

**Baseline:** `a426927f050afd53054b46eda55707f48dbfcb8b`.

**Design:** Keep the map prominent. Use one page scroll and a condensed filter area. Move license details to a reading page, keeping attribution required beside the map. Use neutral, useful copy; the privacy notice gets more detail, not more filler. Skeletons keep the dimensions of the content they replace.

| Slice | Acceptance |
| --- | --- |
| Map layout | No blank seam under search, no nested province rail scrolling, compact filter groups, desktop and phone keyboard order matches visual order. |
| Credits | Short attribution, nearby credits link, full source/license details, visible provider-required attribution and truthful fallback branding. |
| Loading and search | Skeletons on data-backed routes and client map loading; long selects searchable by keyboard and unaccented Vietnamese; short lists keep native selects. |
| Inquiry and privacy | Readable consent/options in the portal, desktop and phone; explain recorded fields, handling, retention and rights from actual code/config. |
| Copy | Review public copy across all six locales and inline surfaces; shorten inflated strings, keep placeholders, distinguishing labels, notices, source names and translations. |
| AI | Confirm live route mode; server-only allowlisted CLIProxyAPI aliases and fallback, tested locally with mock upstreams. Document authorized backend setup without sending production data to an unapproved account. |

Verify production build, typecheck, lint, format, PostGIS and Chromium suites. Check each screenshot case in VI and EN, key mobile widths and reduced motion. Do not change deployment settings or push/merge without this request authorizing that step.
