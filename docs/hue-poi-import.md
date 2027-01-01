# Offline WeMap POI import for Huế

Use only a local export you have permission to process and redistribute publicly. `--authorized` records your confirmation at invocation, not proof of a licence. Keep the agreement separately. Supply a public batch reference/date and the exact required credit; both become public per feature. Never include secrets, signed URLs or private agreement details. Ensure the consuming map displays the required attribution before publishing.

From the repository root after installing locked dependencies:

```sh
bun scripts/hue-import-pois.ts --authorized 'PUBLIC_BATCH_REFERENCE' 'REQUIRED_CREDIT' export/14/13088/7432.pbf more.geojson
```

Pass individual local files in preferred order, not URLs or directories. The script makes no requests. It uses the lockfile's transitive `@mapbox/vector-tile` and `pbf` packages. XYZ paths must end in `14/x/y.pbf` or `.mvt` (gzip supported, optional `.gz`). Only the `poi` layer is read. No layer means zero candidates. For different schemas, supply a normalized `.geojson` FeatureCollection instead:

```json
{"type":"FeatureCollection","features":[{"type":"Feature","id":"example-1","geometry":{"type":"Point","coordinates":[107.59,16.46]},"properties":{"name":"Example","kind":"cafe"}}]}
```

Only named Point features with two finite WGS84 coordinates inside a shipped ward qualify. Name falls back to `name:vi`; kind falls back to `subclass`, then `class`. Use OSM-style codes; `coffee_shop`, `coffee` and `ca_phe` map to `cafe`. Other kinds retain their folded underscore code. Optional fields: `address`, `openingHours`, feature `id` or property `id`.

A shipped POI (`public/hue/pois.geojson`) wins over an incoming one; otherwise first accepted wins. A match requires the same case/accent/punctuation-normalized name, same normalized kind and distance ≤25 m. No fuzzy or address matching. Different names or kinds can share a location. Check adjacent same-name branches and spelling variants manually.

The only output is `public/hue/pois-wemap.geojson`, a supplemental FeatureCollection. Existing output is refused; archive it and rerun the complete batch to refresh. Empty results write nothing. Properties: stable `wemap/` ID derived from normalized identity and coordinates, `name`, `kind`, ward code `ward`, nullable `address` and `openingHours`, `representative: false`, `establishment: false`, `verification: unverified`, `source: WeMap`, `sourceIds` (namespaced input reference or generated ID), `provenance`, `attribution`. Tile IDs may be tile-local; use `id` for identity. Rebuild after adding or removing the file. Only the two discovery sections on Customers load it and show its credit. Existing map, scoring, reports and AI keep the published baseline. Review the file before deployment: anything in public/ can be downloaded.

Check with `bun test tests/features/hue-import-pois.test.ts`. The fixture is synthetic, not a provider sample.
