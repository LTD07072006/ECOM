# Huế: start roads earlier without breaking freshness or streaming

Repository baseline: `f6c1ab98b834680e4335b67229afb20bb4165bfa`. The supplied production observation is a single trace, not a benchmark. Its deployed SHA, cache history, device and network are unknown. On `/hue`, roads started at 3,656 ms and ended at 4,652 ms (996 ms elapsed), with 14,001,474 decoded bytes and 2,789,484 transfer bytes, gzip, `max-age=0` and `CF-Cache-Status: DYNAMIC`. `/` returned 308 with `Location: /hue`. No production requests or before/after measurements were made for this note.

## Which delay can we remove?

More time elapsed before roads started than during the request. That does **not** attribute 3,656 ms to the boundary gate. [HuePage](../../src/app/hue/page.tsx) awaits the layer version and headers before emitting document-only fetch preloads for wards and city. [layerVersion](../../src/features/hue/dataset-version.ts) stats the files concurrently but reads and hashes them serially on a stamp miss. Check cold-process server time separately from hydration.

[HueWorkspace](../../src/features/hue/HueWorkspace.tsx#L299) requests POIs and companies independently. Only city and wards must settle (success **or failure**) before roads start. The [loader](../../src/features/hue/dataset-loading.ts) joins in-flight requests, retains completed collections in memory and awaits `response.json()`. Network completion therefore isn't map readiness.

First trial: overlap the road transfer with hydration using a document fetch hint, keeping the boundary hints and render order. Match the loader’s exact versioned URL, fetch mode and credentials ([HTML preload matching](https://html.spec.whatwg.org/multipage/links.html#link-type-preload)). Check for duplicate transfers and slower first boundaries on constrained links. Compare with simply removing the request gate if hints contend. Preserve cancellation, stale-response rejection and retry behavior covered by [loading tests](../../tests/features/hue-loading.test.ts).

## Cache only bytes the URL identifies

[Next public assets](https://nextjs.org/docs/app/api-reference/file-conventions/public-folder) default to `public, max-age=0`, which permits storage but gives no fresh lifetime. [DYNAMIC](https://developers.cloudflare.com/cache/concepts/cache-responses/#dynamic) does not establish why this zone skipped caching or whether the browser can reuse a validator.

The [version](../../src/features/hue/dataset-version.ts) is one digest across all layers: changing a POI invalidates roads too. The [URL builder](../../src/features/hue/dataset-loading.ts#L26) adds `?v=` and, on retries, `&retry=` with fetch cache mode `reload`. A query alone does not pin the underlying mutable file: an old tab can request yesterday’s version after deployment and receive today’s bytes on a miss. Do not give arbitrary `?v=` requests a year of immutable caching.

Prefer retained, per-file fingerprinted assets generated from the published bytes, with long public freshness only on successful immutable responses ([RFC 8246](https://www.rfc-editor.org/rfc/rfc8246#section-2)). Keep unversioned [download links](../../src/features/hue/hue-workspace-copy.ts) revalidatable. If retaining queries, validate the version against served bytes, preserve it in the [edge cache key](https://developers.cloudflare.com/cache/how-to/cache-keys/#query-string), bypass retries and avoid caching errors. Verify validators, active rules, old tabs and rollback across two releases. Browser reload alone cannot guarantee edge bypass.

## Root alias

[Middleware](../../src/middleware.ts#L104) maps `/` to `/hue`, clears the query and returns before locale handling. A [308](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.9) preserves the method and can be cached heuristically. It costs an extra navigation on a cold root visit, not on a direct `/hue` visit. Previously cached redirects may outlive an alias rollout.

If `/` must stay visible, serve the same page internally for that exact path, retaining `/hue` as canonical. Explicitly decide which query parameters survive; do not silently forward formerly discarded values. Test both paths for locale, CSP, hydration, reload and client navigation. Keep other retired paths and `/hue/*` intact; update the [redirect contract](../../tests/smoke/retired-routes.test.ts) only for intentional changes.

## Stream private chat separately from public layers

[Chat POST](../../src/app/api/ai/chat/route.ts#L97) negotiates NDJSON, aborts on cancellation and sends `X-Accel-Buffering: no`; [observeApi](../../src/lib/api-operations.ts#L350) applies `private, no-store`. Preserve authorization, limits, JSON fallback and cancellation. A stream of progress events does not prove upstream token streaming. Parse complete newline-delimited records across arbitrary byte boundaries, not one record per network chunk.

- At [nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_buffering), check for `proxy_ignore_headers X-Accel-Buffering`. If needed, disable **response** buffering only for the chat location, preserving existing proxy and security directives. Request buffering is a different setting. Check compression and idle timeouts before changing them. nginx can consume the header without exposing it downstream.
- [Cloudflare Configuration Rules](https://developers.cloudflare.com/rules/configuration-rules/settings/#response-body-buffering) allow prefix inspection in Standard mode. None streams directly but can disable inspection-dependent protections. Confirm availability and security impact before any narrow exception; never disable inspection zone-wide. Keep chat out of shared caches. No live nginx config, zone rules or actual chunk cadence were verified.
- Test a free synthetic delayed NDJSON fixture through origin, nginx and edge using an unbuffered reader. Timestamp first complete record and final record; verify the first arrives before completion, disconnect cancels work, and errors after headers are handled in-band. Compare compressed and identity responses. Do not invoke a billed model.

## Measurement contract

Record deployed SHA for each build. Take **three sequential samples per condition before, then three after** with the same browser, location, device, throttling and instrumentation. Separate `/` from `/hue`, fresh profiles from repeat visits, and cold processes from warm ones. Keep HTTP caching enabled for reuse tests. Save all raw samples and medians: redirect and document timing, boundary completion, roads start/end and byte counts ([Resource Timing](https://www.w3.org/TR/resource-timing-2/)), status, validators, encoding, cache headers, request count, first usable map and road paint. Repeat the same sampling rule for each fixture path and encoding. Reject an earlier request that delays usable boundaries or produces duplicate downloads. No speedup is established here.
