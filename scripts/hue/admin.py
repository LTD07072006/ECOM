"""Dissolve the 40 Huế commune polygons into the city outline used by the map.

Input is either the pre-cut extract or the nationwide OCHA COD-AB file; both
are filtered on adm1_pcode VNM.011, so no caller has to cut first. Names are
joined to the statistics catalogue (parent 46) and the 2025 resettlement
profiles; every join must be unique, otherwise the run stops.

Geometry is copied coordinate for coordinate. Nothing is simplified, snapped or
rounded, because the road and POI workers cut against the same polygons. Only
the city outline is derived, by unioning the 40 polygons with Shapely.

Usage:
    uv run --with shapely scripts/hue/admin.py PATH [--out DIR]

    PATH  vnm_admin2.geojson (nationwide) or an already filtered extract
          such as /tmp/hue46-admin/hue.raw.json.
    --out output directory, default public/hue.

Writes wards.geojson (40 features, one per commune) and city.geojson (one
feature). Source: OCHA COD-AB Việt Nam, CC BY 3.0 IGO. Check with
    uv run --with shapely scripts/hue/admin.py PATH
    bun test tests/features/hue-admin.test.ts
"""

import argparse
import json
import re
import sys
import unicodedata
from hashlib import sha256
from pathlib import Path

import shapely
from shapely.geometry import shape
from shapely.validation import explain_validity

PROVINCE_CODE = "46"
ADM1_PCODE = "VNM.011"
WARD_COUNT = 40
ROOT = Path(__file__).resolve().parents[2]
AREA_TOLERANCE_DEG2 = 1e-12
OVERLAP_TOLERANCE_DEG2 = 1e-12


def fold(value):
    """Diacritics, case and punctuation away, so names compare before joining."""
    text = unicodedata.normalize("NFD", value.lower().replace("đ", "d"))
    text = "".join(char for char in text if unicodedata.category(char) != "Mn")
    return re.sub(r"[^a-z0-9]+", "", text)


def plain_name(official):
    """'Phường Phú Xuân' -> 'Phú Xuân'; the type prefix is not part of the join."""
    head, _, tail = official.partition(" ")
    return tail if head in {"Phường", "Xã", "Thị trấn", "Đặc khu"} else official


def load_json(path):
    try:
        with path.open(encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, json.JSONDecodeError) as error:
        raise SystemExit(f"cannot read {path}: {error}") from error


def load_wards(path):
    wards = {entry["code"]: entry for entry in load_json(path) if entry["parent"] == PROVINCE_CODE}
    if len(wards) != WARD_COUNT:
        raise SystemExit(f"{path}: expected {WARD_COUNT} communes under {PROVINCE_CODE}, got {len(wards)}")
    return wards


def load_profiles(path):
    profiles = load_json(path)[PROVINCE_CODE]
    if len(profiles) != WARD_COUNT:
        raise SystemExit(f"{path}: expected {WARD_COUNT} profiles, got {len(profiles)}")
    return profiles


def cut_features(source):
    features = load_json(source)["features"]
    cut = [item for item in features if item["properties"].get("adm1_pcode") == ADM1_PCODE]
    if len(cut) != WARD_COUNT:
        raise SystemExit(f"{source}: expected {WARD_COUNT} features with adm1_pcode {ADM1_PCODE}, got {len(cut)}")
    return cut


def normalize_ring(ring):
    """Keep coordinate order and values; only close an unclosed ring."""
    try:
        points = [[float(x), float(y)] for x, y, *_ in ring]
    except (TypeError, ValueError) as error:
        raise SystemExit(f"non-numeric coordinate in ring start {ring[0]!r}: {error}") from error
    return points if points[0] == points[-1] else [*points, points[0]]


def normalize_geometry(geometry):
    kind = geometry["type"]
    if kind == "Polygon":
        return {"type": "Polygon", "coordinates": [normalize_ring(ring) for ring in geometry["coordinates"]]}
    if kind == "MultiPolygon":
        return {
            "type": "MultiPolygon",
            "coordinates": [[normalize_ring(ring) for ring in polygon] for polygon in geometry["coordinates"]],
        }
    raise SystemExit(f"unexpected geometry type {kind}: wards must be polygons")


def build(source):
    wards = load_wards(ROOT / "data/sprint1/administration.json")
    profiles = load_profiles(ROOT / "data/communes/profiles.json")
    features = cut_features(source)

    by_name = {}
    for code, entry in wards.items():
        key = fold(plain_name(entry["name"]))
        if key in by_name:
            raise SystemExit(f"duplicate catalogue name {entry['name']!r}: {by_name[key]} and {code}")
        by_name[key] = code

    out, seen_codes, seen_pcodes = [], set(), set()
    for feature in features:
        props = feature["properties"]
        raw_name = props.get("adm2_name") or ""
        code = by_name.get(fold(raw_name))
        if code is None:
            raise SystemExit(f"no catalogue commune for {raw_name!r}")
        if code in seen_codes:
            raise SystemExit(f"duplicate join for {raw_name!r} -> {code}")
        seen_codes.add(code)

        pcode = props.get("adm2_pcode") or ""
        if not pcode.startswith(ADM1_PCODE + ".") or pcode in seen_pcodes:
            raise SystemExit(f"bad or duplicate adm2_pcode {pcode!r} for {raw_name!r}")
        seen_pcodes.add(pcode)

        profile = profiles.get(code)
        if profile is None:
            raise SystemExit(f"no profile for {code} ({raw_name!r})")
        population, area_km2 = profile.get("population"), profile.get("areaKm2")
        if not isinstance(population, int) or population <= 0:
            raise SystemExit(f"population {population!r} for {code} ({raw_name!r})")
        if not isinstance(area_km2, (int, float)) or area_km2 <= 0:
            raise SystemExit(f"areaKm2 {area_km2!r} for {code} ({raw_name!r})")

        geometry = normalize_geometry(feature["geometry"])
        out.append(
            {
                "type": "Feature",
                "properties": {
                    "id": code,
                    "name": wards[code]["name"],
                    "code": code,
                    "pcode": pcode,
                    "population": population,
                    "areaKm2": area_km2,
                },
                "geometry": geometry,
            }
        )

    if seen_codes != set(wards):
        raise SystemExit(f"unjoined communes: {sorted(set(wards) - seen_codes)}")
    out.sort(key=lambda item: item["properties"]["code"])
    return out


def dissolve(ward_features):
    """City outline from the same polygons, so the two files share one boundary."""
    merged = shapely.union_all(
        [shape(feature["geometry"]).buffer(0) for feature in ward_features],
    )
    if merged.is_empty or not merged.is_valid:
        raise SystemExit("city union is empty or invalid")
    rings = []
    for polygon in shapely.get_parts(merged):
        exterior, *holes = (normalize_ring(shapely.get_coordinates(ring)) for ring in shapely.get_rings(polygon))
        rings.append([exterior, *holes])
    return {"type": "MultiPolygon" if len(rings) > 1 else "Polygon", "coordinates": rings if len(rings) > 1 else rings[0]}


def checks(ward_features, city):
    failures = []
    shapes = [shape(feature["geometry"]) for feature in ward_features]

    for feature, geometry in zip(ward_features, shapes, strict=True):
        props = feature["properties"]
        if not geometry.is_valid:
            failures.append(f"{props['code']} invalid: {explain_validity(geometry)}")
        if geometry.is_empty or geometry.area <= 0:
            failures.append(f"{props['code']} empty or zero area")
        minx, miny, maxx, maxy = geometry.bounds
        if not (102 < minx < 109 and 102 < maxx < 109 and 10 < miny < 23 and 10 < maxy < 23):
            failures.append(f"{props['code']} outside Vietnam: {geometry.bounds}")

    total = sum(geometry.area for geometry in shapes)
    merged = shape(city)
    if not merged.is_valid:
        failures.append(f"city invalid: {explain_validity(merged)}")
    if abs(merged.area - total) > AREA_TOLERANCE_DEG2:
        failures.append(f"city area {merged.area!r} differs from ward sum {total!r}")

    for index, geometry in enumerate(shapes):
        for other in range(index + 1, len(shapes)):
            overlap = geometry.intersection(shapes[other]).area
            if overlap > OVERLAP_TOLERANCE_DEG2:
                codes = (ward_features[index]["properties"]["code"], ward_features[other]["properties"]["code"])
                failures.append(f"{codes[0]} and {codes[1]} overlap by {overlap} deg2")

    if failures:
        raise SystemExit("geometry checks failed:\n  " + "\n  ".join(failures))
    return {
        "wards": len(ward_features),
        "wardAreaDeg2": round(total, 9),
        "cityAreaDeg2": round(merged.area, 9),
        "cityParts": len(shapely.get_parts(merged)),
    }


def write(path, collection):
    payload = json.dumps(collection, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    path.parent.mkdir(parents=True, exist_ok=True)
    content = (payload + "\n").encode()
    path.write_bytes(content)
    label = path.relative_to(ROOT) if path.is_relative_to(ROOT) else path
    return {"path": str(label), "bytes": len(content), "sha256": sha256(content).hexdigest()}


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("source", type=Path, help="nationwide vnm_admin2.geojson or a filtered extract")
    parser.add_argument("--out", type=Path, default=ROOT / "public/hue", help="output directory (default public/hue)")
    args = parser.parse_args(argv)

    ward_features = build(args.source)
    city = {
        "type": "Feature",
        "properties": {"id": PROVINCE_CODE, "name": "Thành phố Huế"},
        "geometry": dissolve(ward_features),
    }
    report = checks(ward_features, city["geometry"])
    written = [
        write(args.out / "wards.geojson", {"type": "FeatureCollection", "features": ward_features}),
        write(args.out / "city.geojson", {"type": "FeatureCollection", "features": [city]}),
    ]
    print(json.dumps({"source": str(args.source), "checks": report, "written": written}, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
