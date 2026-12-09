# ECOM architecture deepening

Status: approved for implementation planning. The product decisions below were agreed during the parallel exploration. No refactor is authorized by this document alone.

## Intent

Give each rule one owner so callers agree and regressions can be tested through the module interface. Start with the six issues demonstrated or traced at `37f00f4`. Keep existing public links, saved project data, provider behavior, and access checks unless a change is explicitly described below. No new dependencies, general workflow framework, provider consolidation, or multi-device conflict resolution.

## Approaches

- **Selected: six small feature-owned modules.** Put ranking, sync, route identity, import admission, assessment, and query ownership next to their respective domain rules. Reuse PostGIS, browser storage, and routing adapters. Each module should remove duplicated coordination or make an invariant testable at its existing seam.
- **Patch individual callers.** The smallest response to any one symptom, but it leaves competing ranking rules, checklist lifecycles, and duplicate checks in place. Use narrow fixes within the selected modules instead.
- **Build shared infrastructure first.** A global query registry, generic outbox, or unified routing layer would require more callers to migrate before any of the reproduced failures are fixed. Share only policy or mechanics that have multiple real callers now.

## Workstreams

### 1. Published cohort selection

Map, profile, and numeric search share a default ranking per indicator and geography level: count distinct places with usable observations, then prefer the more recent period on a tie. Preserve deterministic tie-breakers. An explicit period restricts the eligible cohorts before ranking. If that period has no usable observations, keep it selected and show no usable data for that period: no numeric-search matches or comparison values, and no fallback to another period. A data gap is not a missing place or a database error. Keep existing response envelopes and expose the state to callers that already accept a period; do not add new period controls. Side-by-side comparison keeps ranking usable coverage among selected places. Do not change boundaries or infrastructure release selection.

Start with `src/features/geography/cohort-policy.ts`, `src/features/geography/database-repository.ts`, and `src/features/map/layer-repository.ts`. Keep selection policy in one module; leave query execution and presentation to existing callers. Test in PostGIS with an older full release, a newer partial release padded with unavailable rows, tied coverage, and an explicit period.

### 2. Field checklist sync

One checklist sync module owns the local draft for each project and survey, serialized sends for each survey, and acknowledgement of only the revision actually sent. Ignore stale load responses after switching surveys. Keep offline drafts usable on reload. Retry transient errors; show a permanently rejected revision as unsynced with a reason and a way to correct or discard it. A rejected revision does not retry automatically; correcting it creates a new revision. Revisions and acknowledgement are local to the device. The existing successful checklist write response acknowledges the exact request in flight; delete its pending record only if an atomic storage check confirms that revision is still current. Do not add server revision fields or a database migration. Keep legacy pending checklist drafts on upgrade, and leave the photo queue and server-side multi-device conflict behavior alone.

Start with `src/features/field/FieldCompanion.tsx`, `src/features/field/offline-queue.ts`, and the existing checklist read/write path. Test with controlled browser storage and delayed responses: A is sent, B is queued, A completes, B survives; switching surveys never shows or writes the old survey's items; a permanent rejection remains visible without a retry loop.

### 3. Site-visit routing

Identify an estimate by the ordered origin and destination coordinates sent in the request and the destination's catalogue ID. Use the existing request precision; do not round further for matching. The current route adapter fixes profile and provider selection, so no new client settings or cross-visit cache are needed. If a calculation option ever becomes caller-selectable, include it in identity. Reorder or remove stops and immediately exclude results that no longer describe a current leg. Reuse unchanged results during the same visit, retaining the original measurement time and status. Distinguish not yet calculated, live, baseline, and unavailable. Unavailable legs stay visible but contribute no distance, duration, or map line. Baseline estimates retain their provenance. Keep existing provider selection and URL payloads.

Start with `src/features/site-visit/SiteVisitWorkspace.tsx`, `src/features/site-visit/itinerary.ts`, and `src/features/site-visit/route-assessment.ts`. Test a delayed A → B response after reordering, a longer itinerary with one unchanged leg, and a baseline plus an unavailable leg in the same result.

### 4. Candidate site import

Preview remains read-only and advisory. Commit re-reads the shortlist and reapplies the same CSV duplicate rule under the project write lock. Skip rows that became duplicates and report them in the commit result; save the other valid rows subject to existing limits. Preserve in-file duplicate labels and manual/parcel admission behavior. Keep parsing outside the lock where possible; do not duplicate the distance rule in SQL.

Start with `src/features/candidate-import/parse.ts`, `src/app/api/projects/[projectId]/candidates/import/route.ts`, and `src/features/projects/repository.ts`. Test concurrent identical commits, a mixed import with newly duplicated rows, and a preview that performs no writes. Preserve existing response shape unless callers and contract tests are updated together.

### 5. Scenario assessment

One assessment module owns evidence selection and distinguishes official from exploratory results. Official assessment requires eligible verified evidence plus valid macro inputs under the existing scoring policy. If the read succeeds but there is no eligible verified evidence—including demo-only, draft-only, no match, or a mix of unverified evidence—retain macro screening where the existing policy allows it and the macro inputs qualify; otherwise show insufficient evidence. Self-reported drafts remain useful for exploration but do not replace verified evidence. A failed evidence read is explicitly unavailable and never generates an official evidence claim; independently eligible macro screening can still be shown as such. Carry the same status and provenance into display and export. Preserve scoring mathematics, survey publication and review, and the existing result labels.

Start with `src/features/decision/scenario-evidence.ts`, `src/features/decision/RetailScenario.tsx`, `src/features/decision/ScenarioEvidencePanel.tsx`, and the published survey read path. Test verified plus self-reported evidence, demo-only and no-match scenarios, a database read failure, and provenance consistency in exports. Check the evidence read path as well as the decision page for the difference between no studies and a failed read.

### 6. Shareable state

Feature-owned codecs retain their current keys, formats, and validation. Share only the mechanics for replacing or removing keys owned by the current workspace; preserve unrelated keys such as `lang`. A saved project visit does not rewrite the public share URL. Existing links and persisted visits still read, and calculated routes and nearby filters are not shared. Do not rename overlapping keys or introduce a global registry.

Start with `src/features/map/url-state.ts`, `src/features/map/MapWorkspace.tsx`, `src/features/site-visit/site-visit-state.ts`, `src/features/site-visit/SiteVisitWorkspace.tsx`, and `src/features/decision/CapexOpexSimulator.tsx`. Test existing links, update and removal of owned keys, unrelated-key preservation, and saved project visit round trips.

## Integration and acceptance

Design can proceed in parallel. Keep each workstream independently reviewable. Sequence changes to `SiteVisitWorkspace.tsx` and any shared decision fixtures rather than editing them concurrently; independent work can run in separate checkouts. Pin each regression before changing its rule, run existing affected tests, then verify the integrated build, PostGIS release suite, and Chromium release suite. The prior audit recorded eight Chromium failures at this baseline; separate them from new regressions and do not describe the release gate as green unless it passes. Authorization, GPS, health checks, and email findings from the earlier audit are outside these six workstreams.

The builder decides private module names, exact types, and storage mechanics that preserve the stated behavior. The next step after design approval is a dependency-aware implementation plan, not implementation itself.
