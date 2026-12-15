#!/usr/bin/env python3
"""HUE-01 / HUE-25 importer for GIS Huế layer 191 (company locations).

Rights are not settled. The ArcGIS metadata of `SERVICE` has an empty
`copyrightText`, publishes no redistribution terms, and the five earlier queries
all timed out without returning a record — see
docs/research/hue-site-scoring.md. Being able to query is not a licence, so this
script opens no socket at all: `--live` is refused, and pages have to be staged
offline by an operator who holds a written permission. `--fetch-plan` prints the
exact page URLs that operator should request, so nothing about offset order or
page size is left to memory.

Offline pages are ArcGIS query payloads (`features[].attributes` plus
`geometry.x`/`geometry.y`, `outSR=4326`), stored as `page-<offset>.json` with
offsets 0, 200, 400 … The staged request contract is `resultRecordCount=200`
plus `orderByFields=OBJECTID`, so record order is deterministic and a repeated,
short or missing page fails the run instead of being silently absorbed.

Output goes to `--out` as `points.geojson` and `report.json`. Any target path
inside `public/` is refused: this importer never replaces a published file.

Usage:
    python3 scripts/hue/gis191.py --pages /tmp/hue191 --out /tmp/hue191-out \
        --source-date 2026-12-15 --authorization APPROVAL-REF

    --fetch-plan URLS   print the staged page URLs (offsets 0,200,400 …) and
                        exit; no network access, no output written
    --live              refused: no permission exists for this layer
    --authorization REF reference for the permission that allowed staging,
                        recorded in the report
    --wards PATH        ward polygons for containment (default
                        public/hue/wards.geojson, read-only)
    --source-url        provenance URL written per point (default: query URL)

Exit codes: 0 imported, 2 refused or untrustworthy input (nothing written).
"""

from __future__ import annotations

import argparse
import json
import unicodedata
from collections import Counter
from datetime import date
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[2]
SERVICE = (
    "https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/"
    "BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191"
)
PAGE_SIZE = 200
MAX_PAGES = 100
# Huế after the 2025 arrangement: lon 107.03–108.19, lat 15.99–16.74. The
# envelope is wide enough for a new survey and narrow enough to expose a
# swapped axis (see LON/LAT in scripts/hue/quality.py).
LON = (106.0, 109.0)
LAT = (15.5, 17.0)
# Only these properties reach the output; anything else in the source
# attributes (phone numbers, owners, notes) stays behind.
OUTPUT_FIELDS = (
    "id",
    "name",
    "kind",
    "ward",
    "address",
    "enterpriseCode",
    "verification",
    "branch",
    "source",
    "sourceUrl",
    "sourceDate",
    "sourceId",
)
# Source field candidates, compared after norm_key(). Layer 191 is called an
# administrative basemap, so its names match neither OSM nor the registry; an
# unmapped required field fails the run and lists what the page really has.
FIELD_ALIASES = {
    "objectId": ("objectid", "fid", "oid", "gid"),
    "name": (
        "ten",
        "tendoanhnghiep",
        "tencongty",
        "tendoiky",
        "tendangky",
        "tengiaodich",
        "name",
    ),
    "kind": ("nganh", "nganhnghe", "tenloaihinh", "loaihinh", "loainganh", "loai", "kind"),
    "address": ("diachi", "diachihientai", "diachitruso", "diadiem", "address"),
    "enterpriseCode": (
        "madoanhnghiep",
        "madn",
        "masodn",
        "masothue",
        "mst",
        "madkkd",
        "madinhdanh",
        "madoituong",
    ),
}
REQUIRED = ("objectId", "name")


def norm_key(value: str) -> str:
    """Lowercase and drop everything that is not a-z0-9, diacritics included."""
    text = "".join(
        ch
        for ch in unicodedata.normalize("NFD", value)
        if unicodedata.category(ch) != "Mn"
    )
    text = text.replace("đ", "d").replace("Đ", "D").lower()
    return "".join(ch for ch in text if ch.isalnum())


def refuse(message: str) -> int:
    print(f"refused: {message}", flush=True)
    return 2


def fail(message: str) -> int:
    print(f"failed: {message}", flush=True)
    return 2


def query_url(offset: int) -> str:
    """The one request shape every page must be staged with."""
    return f"{SERVICE}/query?" + urlencode(
        {
            "where": "1=1",
            "outFields": "*",
            "returnGeometry": "true",
            "outSR": "4326",
            "orderByFields": "OBJECTID",
            "resultOffset": str(offset),
            "resultRecordCount": str(PAGE_SIZE),
            "f": "json",
        }
    )


def read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise SystemExit(f"cannot read {path}: {error}") from error


def load_pages(directory: Path) -> list[tuple[int, dict[str, Any]]]:
    """Read page-<offset>.json files in offset order."""
    if not directory.is_dir():
        raise SystemExit(f"not a directory: {directory}")
    pages: list[tuple[int, dict[str, Any]]] = []
    for path in directory.iterdir():
        prefix, _, suffix = path.stem.partition("-")
        if path.suffix != ".json" or prefix != "page" or not suffix.isdigit():
            raise SystemExit(f"unexpected file in --pages: {path.name}")
        try:
            offset = int(suffix)
        except ValueError as error:
            raise SystemExit(f"bad page offset in {path.name}") from error
        pages.append((offset, read_json(path)))
    pages.sort(key=lambda entry: entry[0])
    return pages


def records_of(pages: list[tuple[int, dict[str, Any]]]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for offset, payload in pages:
        features = payload.get("features") if isinstance(payload, dict) else None
        if not isinstance(features, list):
            raise SystemExit(f"page at offset {offset} has no features list")
        ref = payload.get("spatialReference")
        if not isinstance(ref, dict) or ref.get("latestWkid", ref.get("wkid")) != 4326:
            raise SystemExit(f"page at offset {offset} requires spatialReference WKID 4326")
        for index, item in enumerate(features):
            if not isinstance(item, dict) or not isinstance(item.get("attributes"), dict):
                raise SystemExit(f"invalid record {index} on page {offset}")
            rows.append(
                {
                    "offset": offset,
                    "index": index,
                    "attributes": item.get("attributes") or {},
                    "geometry": item.get("geometry") or None,
                }
            )
    return rows


def object_id(attributes: dict[str, Any], fields: dict[str, str | None]) -> str:
    key = fields.get("objectId")
    value = attributes.get(key, "") if key else ""
    return str(value).strip() if value is not None else ""


def resolve_fields(rows: list[dict[str, Any]]) -> dict[str, str | None]:
    """Map the layer's field names to our slots; fail loudly when unmapped."""
    available = [key for row in rows[:1] for key in row["attributes"]]
    known = {norm_key(key): key for key in available}
    fields: dict[str, str | None] = {}
    for slot, aliases in FIELD_ALIASES.items():
        fields[slot] = next((known[alias] for alias in aliases if alias in known), None)
    missing = [slot for slot in REQUIRED if not fields.get(slot)]
    if missing:
        raise SystemExit(
            f"unmapped required field(s) {', '.join(missing)}; "
            f"page attributes: {', '.join(available) or '(none)'}"
        )
    return fields


def pagination_checks(
    pages: list[tuple[int, dict[str, Any]]], rows: list[dict[str, Any]], fields: dict[str, str | None]
) -> list[dict[str, Any]]:
    """Reject repeated, short, missing or duplicated pages before anything is built."""
    offsets = [offset for offset, _ in pages]
    expected = [index * PAGE_SIZE for index in range(len(pages))]
    ids = [
        [
            object_id(item["attributes"], fields)
            for item in payload["features"]
        ]
        for _, payload in pages
    ]
    checks: list[dict[str, Any]] = []

    def add(check: str, problems: list[str]) -> None:
        checks.append(
            {
                "id": check,
                "status": "fail" if problems else "pass",
                "detail": problems,
            }
        )

    if not pages:
        add("pagination-offsets", ["no pages"])
    else:
        add(
            "pagination-offsets",
            []
            if offsets == expected
            else [f"page sequence {offsets} is not 0,{PAGE_SIZE},…"],
        )
    add(
        "pagination-page-size",
        [
            f"page {offset}: {len(payload.get('features') or [])} of "
            f"{PAGE_SIZE} records before the last page"
            for position, (offset, payload) in enumerate(pages)
            if position < len(pages) - 1
            and len(payload.get("features") or []) != PAGE_SIZE
        ],
    )
    add(
        "pagination-truncated",
        [
            f"last page {offset} still reports exceededTransferLimit with "
            f"{len(payload.get('features') or [])} records"
            for position, (offset, payload) in enumerate(pages)
            if position == len(pages) - 1 and payload.get("exceededTransferLimit")
        ],
    )
    repeated: list[str] = []
    for left in range(len(pages)):
        if not ids[left]:
            continue
        for right in range(left + 1, len(pages)):
            if ids[left] == ids[right]:
                repeated.append(f"page {offsets[left]} repeats page {offsets[right]}")
                continue
            shared = set(ids[left]) & set(ids[right])
            if shared:
                repeated.append(
                    f"pages {offsets[left]} and {offsets[right]} share "
                    f"{len(shared)} record id(s), e.g. {sorted(shared)[0]}"
                )
    add("pagination-repeated", repeated)
    ordered = [object_id(row["attributes"], fields) for row in rows]
    seen = Counter(ordered)
    add(
        "pagination-record-ids",
        [
            f"record id {key} appears {count} times"
            for key, count in sorted(seen.items())
            if count > 1
        ],
    )
    valid = ordered and all(key.isascii() and key.isdigit() for key in ordered)
    if valid:
        valid = all(int(a) < int(b) for a, b in zip(ordered, ordered[1:], strict=False))
    add("pagination-records", [] if valid else ["missing or unordered object IDs"])
    return checks


def ward_polygons(path: Path) -> list[tuple[str, list[Any]]]:
    """Ward code plus polygon list, sorted by code so containment is stable."""
    collection = read_json(path)
    wards: list[tuple[str, list[Any]]] = []
    for item in collection.get("features") or []:
        code = str(item.get("properties", {}).get("code") or "").strip()
        geometry = item.get("geometry") or {}
        kind = geometry.get("type")
        coordinates = geometry.get("coordinates") or []
        if not code:
            continue
        if kind == "Polygon":
            polygons = [coordinates]
        elif kind == "MultiPolygon":
            polygons = coordinates
        else:
            raise SystemExit(f"ward {code} has geometry {kind}, expected a polygon")
        wards.append((code, polygons))
    if not wards:
        raise SystemExit(f"no ward polygons in {path}")
    wards.sort(key=lambda entry: entry[0])
    return wards


def inside_ring(lon: float, lat: float, ring: list[Any]) -> bool:
    """Ray casting; positions are lon/lat pairs, the closing point is optional."""
    if len(ring) < 3:
        return False
    inside = False
    previous = ring[-1]
    for current in ring:
        x1, y1 = float(current[0]), float(current[1])
        x2, y2 = float(previous[0]), float(previous[1])
        if (y1 > lat) != (y2 > lat):
            crossing = (x2 - x1) * (lat - y1) / (y2 - y1) + x1
            if lon < crossing:
                inside = not inside
        previous = current
    return inside


def inside_polygon(lon: float, lat: float, polygon: list[Any]) -> bool:
    if not polygon or not inside_ring(lon, lat, polygon[0]):
        return False
    return not any(inside_ring(lon, lat, hole) for hole in polygon[1:])


def ward_of(lon: float, lat: float, wards: list[tuple[str, list[Any]]]) -> str:
    for code, polygons in wards:
        if any(inside_polygon(lon, lat, polygon) for polygon in polygons):
            return code
    return ""


def coordinate(row: dict[str, Any]) -> tuple[float, float] | None:
    geometry = row.get("geometry")
    if not isinstance(geometry, dict):
        return None
    x, y = geometry.get("x"), geometry.get("y")
    if isinstance(x, bool) or isinstance(y, bool):
        return None
    if not isinstance(x, (int, float)) or not isinstance(y, (int, float)):
        return None
    return float(x), float(y)


def build(
    rows: list[dict[str, Any]],
    fields: dict[str, str | None],
    wards: list[tuple[str, list[Any]]],
    source: dict[str, str],
) -> dict[str, Any]:
    """Turn raw rows into points, branches and a list of drops with reasons."""
    points: list[dict[str, Any]] = []
    drops: list[dict[str, str]] = []
    identities: dict[tuple[str, ...], str] = {}
    counts: Counter[str] = Counter({"records": len(rows)})

    for row in rows:
        attributes = row["attributes"]
        source_id = object_id(attributes, fields)
        name = str(attributes.get(fields["name"]) or "").strip()
        if not name:
            drops.append({"sourceId": source_id, "reason": "name_missing"})
            continue
        pair = coordinate(row)
        if pair is None:
            drops.append({"sourceId": source_id, "reason": "coordinate_missing"})
            continue
        lon, lat = pair
        if not (LON[0] <= lon <= LON[1] and LAT[0] <= lat <= LAT[1]):
            drops.append({"sourceId": source_id, "reason": "coordinate_out_of_range"})
            continue
        ward = ward_of(lon, lat, wards)
        if not ward:
            drops.append({"sourceId": source_id, "reason": "outside_city"})
            continue
        kind = str(attributes.get(fields.get("kind") or "") or "").strip()
        address = str(attributes.get(fields.get("address") or "") or "").strip()
        code = str(attributes.get(fields.get("enterpriseCode") or "") or "").strip()
        identity = (code, name, kind, address, f"{lon:.7f}", f"{lat:.7f}")
        if identity in identities:
            drops.append(
                {
                    "sourceId": source_id,
                    "reason": "duplicate_record",
                    "duplicateOf": identities[identity],
                }
            )
            continue
        identities[identity] = source_id
        counts["kept"] += 1
        points.append(
            {
                "id": f"gis191/{source_id or len(points) + 1}",
                "name": name,
                "kind": kind,
                "ward": ward,
                "address": address or None,
                "enterpriseCode": code or None,
                "verification": "unverified",
                "branch": False,
                "source": "gis-hue-layer-191",
                "sourceUrl": source["url"],
                "sourceDate": source["date"],
                "sourceId": source_id,
                "_lon": round(lon, 7),
                "_lat": round(lat, 7),
            }
        )

    # One enterprise code at more than one coordinate is a branch, not a duplicate.
    places: dict[str, set[tuple[float, float]]] = {}
    for point in points:
        if point["enterpriseCode"]:
            places.setdefault(point["enterpriseCode"], set()).add(
                (point["_lon"], point["_lat"])
            )
    branch_codes = {code for code, coords in places.items() if len(coords) > 1}
    for point in points:
        point["branch"] = bool(point["enterpriseCode"] in branch_codes)
    counts["branches"] = sum(1 for point in points if point["branch"])
    counts["duplicates"] = sum(
        1 for drop in drops if drop["reason"] == "duplicate_record"
    )
    counts["outsideCity"] = sum(1 for drop in drops if drop["reason"] == "outside_city")
    counts["badCoordinates"] = sum(
        1
        for drop in drops
        if drop["reason"] in {"coordinate_out_of_range", "coordinate_missing"}
    )
    counts["dropped"] = len(drops)

    points.sort(key=lambda point: sort_key(point["sourceId"]))
    features = [
        {
            "type": "Feature",
            "properties": {key: point[key] for key in OUTPUT_FIELDS},
            "geometry": {
                "type": "Point",
                "coordinates": [point["_lon"], point["_lat"]],
            },
        }
        for point in points
    ]
    return {
        "features": features,
        "counts": dict(sorted(counts.items())),
        "drops": drops,
    }


def sort_key(source_id: str) -> tuple[int, int, str]:
    return (0, int(source_id), "") if source_id.isdigit() else (1, 0, source_id)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pages", type=Path, default=None)
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--wards", type=Path, default=ROOT / "public/hue/wards.geojson")
    parser.add_argument("--source-date", default=None)
    parser.add_argument("--source-url", default=f"{SERVICE}/query")
    parser.add_argument("--authorization", default=None)
    parser.add_argument("--fetch-plan", type=int, default=0)
    parser.add_argument("--live", action="store_true")
    args = parser.parse_args()

    if args.fetch_plan:
        for page in range(args.fetch_plan):
            print(query_url(page * PAGE_SIZE))
        return 0
    if args.live:
        return refuse(
            "no permission exists for GIS Huế layer 191 (empty copyrightText, no "
            "redistribution terms); stage pages offline after a written permission "
            "and use --fetch-plan to list the URLs"
        )
    if not args.source_date:
        return refuse("--source-date is required; every point carries its source date")
    if not (args.authorization or "").strip():
        return refuse("--authorization must reference written permission for staging")
    try:
        if date.fromisoformat(args.source_date).isoformat() != args.source_date:
            raise ValueError
    except ValueError:
        return refuse("--source-date must be a valid YYYY-MM-DD date")
    if args.source_url != f"{SERVICE}/query":
        return refuse("--source-url must be the canonical layer 191 query URL")
    if not args.out:
        return refuse("--out is required; nothing is written into public/ by default")
    target = args.out.resolve()
    published = (ROOT / "public").resolve()
    if target == published or published in target.parents:
        return refuse(
            f"--out {args.out} is inside public/; published files are not replaced"
        )
    if target.exists():
        return refuse("--out must be a new directory")
    if args.pages is None:
        return refuse(
            "offline mode; pass --pages DIR with staged page-<offset>.json files"
        )

    try:
        pages = load_pages(args.pages)
        rows = records_of(pages)
        fields = resolve_fields(rows)
    except SystemExit as error:
        return fail(str(error))
    checks = pagination_checks(pages, rows, fields)
    failing = [check for check in checks if check["status"] == "fail"]
    if failing:
        for check in failing:
            print(f"{check['id']}: {'; '.join(check['detail'])}", flush=True)
        return fail("pagination is not reproducible; no output written")

    wards = ward_polygons(args.wards)
    built = build(
        rows, fields, wards, {"url": args.source_url, "date": args.source_date}
    )

    args.out.mkdir(parents=True, mode=0o700)
    (args.out / "points.geojson").write_text(
        json.dumps(
            {"type": "FeatureCollection", "features": built["features"]},
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    report = {
        "source": {
            "service": SERVICE,
            "layer": 191,
            "url": args.source_url,
            "date": args.source_date,
            "mode": "staged-offline",
            "authorization": args.authorization,
            "rights": "not-found",
            "note": (
                "Empty copyrightText, no redistribution terms, earlier queries "
                "timed out. Not publishable until a written permission exists."
            ),
        },
        "pagination": {
            "pageSize": PAGE_SIZE,
            "orderBy": fields["objectId"],
            "pages": len(pages),
            "offsets": [offset for offset, _ in pages],
            "records": len(rows),
        },
        "fields": fields,
        "wards": {
            "path": str(args.wards),
            "polygons": len(wards),
            "assigned": len(
                {feature["properties"]["ward"] for feature in built["features"]}
            ),
        },
        "counts": built["counts"],
        "drops": built["drops"],
        "checks": checks,
    }
    (args.out / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    counts = built["counts"]
    print(
        f"staged pages {len(pages)} records {counts['records']} "
        f"kept {counts['kept']} dropped {counts['dropped']} "
        f"branches {counts['branches']} -> {args.out}",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
