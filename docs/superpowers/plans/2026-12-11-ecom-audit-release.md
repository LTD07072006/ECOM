# ECOM audit follow-up and release plan

**Goal:** Resolve the verified user-facing and release-gate findings from [the audit](../../ecom-audit-2026-12-11.md), reduce avoidable page weight, and deploy the verified result through Lunacy.

**Design decision:** Keep the working-atlas identity and existing workflows. Another rail-only polish would leave phone layout, research accuracy and latency untouched. A wholesale rewrite would risk map evidence, saved links and operations. Keep the map, primary results and next action visible; move occasional controls behind named disclosures, and remove duplicated or unreachable code only when callers and tests agree.

**Guardrails:** Next 15, Bun, PostGIS, WeMap-first same-origin assets and Cloudflare Tunnel. No production data writes for verification, no credentials in source or output, no public port, and no unverified API removals. Preserve locale, exact analytical geometry, navigation history, evidence/source semantics, keyboard focus and existing operators. Use local fixture databases for test mutations.

## Parallel coverage

| Slice | Deliverable | Verification |
| --- | --- | --- |
| JSON export | Diagnose the observed failed-evidence download timeout and fix its root cause. | Repeat exact failing Chromium path; both JSON and dossier exports retain explicit unavailable evidence. |
| Provincial map | Partially visible 320 px map, controls below map before the long list, compact disclosure, correct focus/order and desktop rail. | 320/390/768/1152/1440, VI/EN, filtered and selected states; compare placement and load stability. |
| Research interface | Honest normalized channel shares with defined denominator, visible demo provenance/results/AI, distinguish similar labels and demote PostGIS maintenance. | Data regression tests, empty/seed/published/mixed and 320/390/1440 renders, PostGIS freshness. |
| Site Visit and guide | One map renderer if compatible while retaining WeMap style, geocoder/routing, attribution and fallback. Move overlay chrome away from map, fix small targets, localization and hierarchy. | Real local UI at phone/desktop, fixture and WeMap asset/fallback paths; explain anything that requires a live credential. |
| Shell performance | Trim all-language and route CSS costs; useful intent prefetch for locale-sensitive routes without caching sensitive/fresh data, and maintain loading feedback. | Test no eager route reads, locale and stale-data behavior, compare actual artifact payloads. |
| Map/decision data | Cut redundant published reads and serialized decision data; reduce display geometry bytes only at a separately verified display seam. | Pin full geometry/export contracts; check topology and release freshness, measure same inputs and bytes before/after. |
| Survey and operations | Atomic survey batch (or explicit established contract if incompatible), truthful docs and retired-route email handling with scheduler still intact. | Force later record rejection; verify no partial change. Test active operational links and preserve established mail/retention contracts. |

## Integration and release

- [ ] Verify the audited deletion checkpoint, and re-review each worker diff in a fresh worker per two to four writers.
- [ ] Run release DB and Chromium suites, typecheck, lint, format, production build, and pilot smoke. Verify 7 public routes at 320/390/768/1440, selected and empty states, keyboard and motion; measure meaningful interaction readiness with paired builds where possible.
- [ ] Commit each verified slice, push the branch, open a PR and wait for passing required GitHub checks before merging to `main`.
- [ ] Verify Lunacy's CI/deploy for the resulting `main` SHA, healthy container and public Cloudflare ingress. Confirm actual WeMap asset use, fallback, live navigation and read-only public route smoke. Audit Cloudflare speculative prefetch separately and change a setting only if the hostname behavior and safe scope are established.
- [ ] Report exact SHAs, deploy run, measured results, and limits. Do not count unverified slices as passing.
