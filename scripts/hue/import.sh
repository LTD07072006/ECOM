#!/usr/bin/env bash
# Stage the OSM files and audit against the published boundaries before replacing them.
set -euo pipefail
cd "$(dirname "$0")/../.."
stage=$(mktemp -d public/.hue-import.XXXXXXXX)
trap 'rm -rf "$stage"' EXIT
cp public/hue/{OSM.md,city.geojson,wards.geojson} "$stage/"
run=(uv run --with duckdb --with shapely==2.2.0 --with pyproj==3.8.0 --with numpy)
"${run[@]}" scripts/hue/osm.py --out "$stage"
"${run[@]}" scripts/hue/roads.py --roads "$stage/roads.geojson" --wards "$stage/wards.geojson"
"${run[@]}" scripts/hue/quality.py --data "$stage" --previous docs/qa/hue-quality.json --report "$stage/quality.json"
mv "$stage"/{roads,pois,companies}.geojson public/hue/
mv "$stage/quality.json" docs/qa/hue-quality.json
