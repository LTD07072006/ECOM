#!/usr/bin/env python3
"""HUE-01 / HUE-25 importer for GIS Huế layer 191 (company locations).

No network access happens unless the operator passes `--live`. Live mode needs
an explicit written-authorisation reference and its date, reads the fixed
official HTTPS endpoint only, and fetches the five published fields:

    OBJECTID, ten, maDoanhNghiep, tenLoaiHinh, diaDiem

`tenLoaiHinh` is the enterprise legal form, never an industry. Pages are
requested with `resultRecordCount=200`, `orderByFields=OBJECTID` and
`outSR=4326`; the service's `returnCountOnly` count is read first and compared
with the records the pages actually hold, so a short, repeated, missing or
truncated page fails instead of being absorbed. Transient failures (timeout,
429, 5xx including 504) are retried a bounded number of times with a pause.

Pages can also be staged by the operator (`--pages DIR`, `page-<offset>.json`)
and imported offline; `--fetch-plan N` prints the page URLs without fetching.

Output is `points.geojson`, `report.json` and a standalone `preview.html` in a
new `--out` directory. All content is built before anything is written and the
directory appears by rename, so a failed run leaves no partial output. Targets
inside the project are refused: private results must stay outside version control.

`preview.html` opens with no server and no network: points over ward outlines,
search, zoom, a detail panel, and bilingual VI/EN text. Source text is embedded
as escaped JSON and rendered with textContent under a no-network CSP.

Usage:
    python3 scripts/hue/gis191.py --live --authorization REF-… \
        --authorization-date 2026-12-15 --source-date 2026-12-15 \
        --out /tmp/hue191-out

    python3 scripts/hue/gis191.py --pages /tmp/hue191 --out /tmp/hue191-out \
        --source-date 2026-12-15 --authorization OTHER-REF

    --fetch-plan N      print the page URLs (offsets 0,200,400 …) and exit; no
                        network call, nothing written
    --live              fetch explicitly; needs --authorization and
                        --authorization-date, and is refused without them
    --timeout SECONDS   per-request timeout, default 60 (cold service calls are slow)
    --wards PATH        ward polygons for containment (default
                        public/hue/wards.geojson, read-only)
    --source-url        provenance URL written per point; must be the canonical
                        layer 191 query URL

Exit codes: 0 imported, 2 refused or untrustworthy input (nothing written).
"""

from __future__ import annotations

import argparse
import json
import shutil
import tempfile
import unicodedata
import urllib.error
import urllib.request
from collections import Counter
from datetime import date
from pathlib import Path
from time import sleep
from typing import Any
from urllib.parse import urlencode, urlsplit

from gis191_preview import build_preview

ROOT = Path(__file__).resolve().parents[2]
SERVICE = (
    "https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/"
    "BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191"
)
# Minimal request: the five fields the published layer actually carries. No
# phone numbers, owners or notes are ever requested.
LIVE_FIELDS = ("OBJECTID", "ten", "maDoanhNghiep", "tenLoaiHinh", "diaDiem")
PAGE_SIZE = 200
MAX_PAGES = 100
TIMEOUT = 60.0
ATTEMPTS = 3
BACKOFF = (1.0, 3.0)
RETRY_STATUS = frozenset({429, 500, 502, 503, 504})
OFFICIAL_HOST = "gishue.hue.gov.vn"
USER_AGENT = "hue-gis191-import/2 (local operator, offline preview)"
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
    "legalForm",
    "ward",
    "address",
    "enterpriseCode",
    "verification",
    "branch",
    "branchCandidate",
    "source",
    "sourceUrl",
    "sourceDate",
    "sourceId",
)
# Source field candidates, compared after norm_key(). Layer 191 is called an
# administrative basemap, so its names match neither OSM nor the registry; an
# unmapped required field fails the run and lists what the page really has.
# `tenLoaiHinh` maps to legalForm only: it is a legal form, not an industry.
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
    "kind": ("nganh", "nganhnghe", "linhvuc", "loainganh", "kind"),
    "legalForm": ("tenloaihinh", "loaihinhdoanhnghiep", "loaihinh", "legalform"),
    "address": ("diachi", "diadiem", "diachihientai", "diachitruso", "address"),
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
    "declaredBranch": ("lachinhanh", "chinhanh", "loaidiem", "branch"),
}
REQUIRED = ("objectId", "name")


class FetchError(Exception):
    """A live request failed in a way the operator has to see."""


Point = tuple[float, float]
Ring = list[Point]
WardPolygon = list[Ring]
Ward = tuple[str, list[WardPolygon], tuple[float, float, float, float]]


def norm_key(value: str) -> str:
    """Lowercase and drop everything that is not a-z0-9, diacritics included."""
    text = "".join(
        ch
        for ch in unicodedata.normalize("NFD", value)
        if unicodedata.category(ch) != "Mn"
    )
    text = text.replace("đ", "d").replace("Đ", "D").lower()
    return "".join(ch for ch in text if ch.isalnum())


DECLARED_TRUE = frozenset(
    norm_key(value)
    for value in ("1", "true", "yes", "y", "có", "chi nhánh", "chi nhanh", "branch")
)


def refuse(message: str) -> int:
    print(f"refused: {message}", flush=True)
    return 2


def fail(message: str) -> int:
    print(f"failed: {message}", flush=True)
    return 2


def query_url(offset: int) -> str:
    """The one request shape every page is fetched with."""
    return f"{SERVICE}/query?" + urlencode(
        {
            "where": "1=1",
            "outFields": ",".join(LIVE_FIELDS),
            "returnGeometry": "true",
            "outSR": "4326",
            "orderByFields": "OBJECTID",
            "resultOffset": str(offset),
            "resultRecordCount": str(PAGE_SIZE),
            "f": "json",
        }
    )


def count_url() -> str:
    """Service-side record count, used to cross-check the pages."""
    return f"{SERVICE}/query?" + urlencode(
        {"where": "1=1", "returnCountOnly": "true", "f": "json"}
    )


def open_url(url: str, timeout: float) -> bytes:
    """Single transport call; tests replace this to avoid any live request."""
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.hostname != OFFICIAL_HOST:
        raise FetchError(f"refusing a URL outside the official endpoint: {url}")
    request = urllib.request.Request(  # noqa: S310
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:  # noqa: S310
        return response.read()


def request_json(url: str, timeout: float) -> dict[str, Any]:
    """Fetch one JSON object, retrying only transient failures, bounded."""
    last = "no attempt"
    for attempt in range(ATTEMPTS):
        try:
            payload = json.loads(open_url(url, timeout).decode("utf-8"))
        except urllib.error.HTTPError as error:
            last = f"HTTP {error.code}"
            if error.code not in RETRY_STATUS:
                raise FetchError(f"{last} for {url}") from error
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            last = type(error).__name__
        except (UnicodeDecodeError, json.JSONDecodeError) as error:
            raise FetchError(f"malformed JSON from {url}: {error}") from error
        else:
            if not isinstance(payload, dict):
                raise FetchError(f"expected a JSON object from {url}")
            if "error" in payload:
                raise FetchError(f"service error from {url}: {payload['error']}")
            return payload
        if attempt + 1 < ATTEMPTS:
            sleep(BACKOFF[min(attempt, len(BACKOFF) - 1)])
    raise FetchError(f"gave up after {ATTEMPTS} attempts ({last}) for {url}")


def fetch_live(timeout: float) -> tuple[list[tuple[int, dict[str, Any]]], int]:
    """Read the count, then exactly the pages the count implies."""
    counted = request_json(count_url(), timeout)
    count = counted.get("count")
    if isinstance(count, bool) or not isinstance(count, int) or count < 0:
        raise FetchError("service count is not a non-negative integer")
    if count > PAGE_SIZE * MAX_PAGES:
        raise FetchError(f"service count {count} exceeds the {MAX_PAGES}-page budget")
    pages: list[tuple[int, dict[str, Any]]] = []
    for offset in range(0, count, PAGE_SIZE):
        payload = request_json(query_url(offset), timeout)
        if not isinstance(payload.get("features"), list):
            raise FetchError(f"page at offset {offset} has no features list")
        pages.append((offset, payload))
    return pages, count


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
    pages: list[tuple[int, dict[str, Any]]],
    rows: list[dict[str, Any]],
    fields: dict[str, str | None],
    expected_count: int | None = None,
) -> list[dict[str, Any]]:
    """Reject repeated, short, missing or duplicated pages before anything is built."""
    offsets = [offset for offset, _ in pages]
    expected = [index * PAGE_SIZE for index in range(len(pages))]
    ids = [
        [object_id(item["attributes"], fields) for item in payload["features"]]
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
    if expected_count is not None:
        held = sum(len(payload.get("features") or []) for _, payload in pages)
        add(
            "pagination-count",
            []
            if held == expected_count
            else [f"service count {expected_count} but pages hold {held} records"],
        )
    return checks


def normalize_polygons(polygons: list[Any]) -> list[WardPolygon]:
    """Ward rings as float pairs, so containment does no conversion per point."""
    normalized: list[WardPolygon] = []
    for polygon in polygons:
        rings: WardPolygon = []
        for ring in polygon:
            points: Ring = []
            for position in ring:
                try:
                    points.append((float(position[0]), float(position[1])))
                except (TypeError, ValueError, IndexError):
                    continue
            if len(points) >= 3:
                rings.append(points)
        if rings:
            normalized.append(rings)
    return normalized


def wards_with_bounds(path: Path) -> list[Ward]:
    """Ward code, normalized polygons and bounding box, sorted by code."""
    collection = read_json(path)
    wards = []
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
        normalized = normalize_polygons(polygons)
        if not normalized:
            continue
        lons = [lon for polygon in normalized for ring in polygon for lon, _ in ring]
        lats = [lat for polygon in normalized for ring in polygon for _, lat in ring]
        wards.append((code, normalized, (min(lons), min(lats), max(lons), max(lats))))
    if not wards:
        raise SystemExit(f"no ward polygons in {path}")
    wards.sort(key=lambda entry: entry[0])
    return wards


def inside_ring(lon: float, lat: float, ring: Ring) -> bool:
    """Ray casting; the closing point is optional."""
    if len(ring) < 3:
        return False
    inside = False
    x1, y1 = ring[-1]
    for x2, y2 in ring:
        if (y1 > lat) != (y2 > lat):
            crossing = (x2 - x1) * (lat - y1) / (y2 - y1) + x1
            if lon < crossing:
                inside = not inside
        x1, y1 = x2, y2
    return inside


def inside_polygon(lon: float, lat: float, polygon: WardPolygon) -> bool:
    if not polygon or not inside_ring(lon, lat, polygon[0]):
        return False
    return not any(inside_ring(lon, lat, hole) for hole in polygon[1:])


def ward_of(lon: float, lat: float, wards: list[Ward]) -> str:
    for code, polygons, (min_lon, min_lat, max_lon, max_lat) in wards:
        if not (min_lon <= lon <= max_lon and min_lat <= lat <= max_lat):
            continue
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


def declared_branch(attributes: dict[str, Any], fields: dict[str, str | None]) -> bool:
    """True only when the source itself declares this record a branch."""
    key = fields.get("declaredBranch")
    if not key:
        return False
    value = attributes.get(key)
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value == 1
    if isinstance(value, str):
        return norm_key(value) in DECLARED_TRUE
    return False


def build(
    rows: list[dict[str, Any]],
    fields: dict[str, str | None],
    wards: list[Ward],
    source: dict[str, str],
) -> dict[str, Any]:
    """Turn raw rows into points, branch candidates and a list of drops."""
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
        legal_form = str(attributes.get(fields.get("legalForm") or "") or "").strip()
        address = str(attributes.get(fields.get("address") or "") or "").strip()
        code = str(attributes.get(fields.get("enterpriseCode") or "") or "").strip()
        identity = (code, name, kind, legal_form, address, f"{lon:.7f}", f"{lat:.7f}")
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
                "legalForm": legal_form,
                "ward": ward,
                "address": address or None,
                "enterpriseCode": code or None,
                "verification": "unverified",
                "branch": declared_branch(attributes, fields),
                "branchCandidate": False,
                "source": "gis-hue-layer-191",
                "sourceUrl": source["url"],
                "sourceDate": source["date"],
                "sourceId": source_id,
                "_lon": round(lon, 7),
                "_lat": round(lat, 7),
            }
        )

    # Quantify repeated enterprise codes. A code at several coordinates makes
    # its points *candidates* for branches; only a source-declared branch field
    # is reported as a branch, and shared coordinates are counted separately.
    by_code: dict[str, dict[str, Any]] = {}
    by_coord: dict[tuple[float, float], set[str]] = {}
    for point in points:
        code = point["enterpriseCode"]
        coordinate_key = (point["_lon"], point["_lat"])
        if code:
            entry = by_code.setdefault(code, {"count": 0, "coords": set()})
            entry["count"] += 1
            entry["coords"].add(coordinate_key)
        by_coord.setdefault(coordinate_key, set())
        if code:
            by_coord[coordinate_key].add(code)
    candidate_codes = {
        code for code, entry in by_code.items() if len(entry["coords"]) > 1
    }
    for point in points:
        point["branchCandidate"] = bool(point["enterpriseCode"] in candidate_codes)
    shared_coords = {
        coordinate_key
        for coordinate_key, codes in by_coord.items()
        if len(codes) > 1
    }
    counts["enterpriseCodes"] = len(by_code)
    counts["coordinates"] = len(by_coord)
    counts["repeatedCodes"] = sum(
        1 for entry in by_code.values() if entry["count"] > 1
    )
    counts["repeatedCodeRecords"] = sum(
        entry["count"] for entry in by_code.values() if entry["count"] > 1
    )
    counts["candidateBranchGroups"] = len(candidate_codes)
    counts["candidateBranchRecords"] = sum(
        1 for point in points if point["branchCandidate"]
    )
    counts["sharedCoordinates"] = len(shared_coords)
    counts["sharedCoordinateRecords"] = sum(
        1
        for point in points
        if (point["_lon"], point["_lat"]) in shared_coords and point["enterpriseCode"]
    )
    counts["declaredBranches"] = sum(1 for point in points if point["branch"])
    counts["declaredAndCandidate"] = sum(
        1 for point in points if point["branch"] and point["branchCandidate"]
    )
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


def write_outputs(target: Path, files: dict[str, str]) -> None:
    """Write every file into a staging directory, then rename it into place."""
    parent = target.parent
    parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f".{target.name}.", dir=parent))
    try:
        for name, text in files.items():
            (staging / name).write_text(text, encoding="utf-8")
        staging.chmod(0o700)
        staging.rename(target)
    except BaseException:
        shutil.rmtree(staging, ignore_errors=True)
        raise


def valid_date(value: str | None) -> bool:
    if not value:
        return False
    try:
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pages", type=Path, default=None)
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--wards", type=Path, default=ROOT / "public/hue/wards.geojson")
    parser.add_argument("--source-date", default=None)
    parser.add_argument("--source-url", default=f"{SERVICE}/query")
    parser.add_argument("--authorization", default=None)
    parser.add_argument("--authorization-date", default=None)
    parser.add_argument("--timeout", type=float, default=TIMEOUT)
    parser.add_argument("--fetch-plan", type=int, default=0)
    parser.add_argument("--live", action="store_true")
    args = parser.parse_args()

    if args.fetch_plan:
        for page in range(args.fetch_plan):
            print(query_url(page * PAGE_SIZE))
        return 0
    if args.live and args.pages is not None:
        return refuse("--live fetches from the service; do not also pass --pages")
    if not valid_date(args.source_date):
        return refuse("--source-date must be a valid YYYY-MM-DD date")
    if not (args.authorization or "").strip():
        return refuse("--authorization must reference written permission")
    if args.live:
        if not valid_date(args.authorization_date):
            return refuse(
                "--live needs --authorization-date YYYY-MM-DD for the written "
                "permission; there is no default fetch"
            )
        if not 5 <= args.timeout <= 300:
            return refuse("--timeout must be between 5 and 300 seconds")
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
    if target == ROOT or ROOT in target.parents:
        return refuse("--out must be outside the project; keep private data out of Git")
    if target.exists():
        return refuse("--out must be a new directory")
    pages_dir = args.pages
    if not args.live and pages_dir is None:
        return refuse(
            "offline mode; pass --pages DIR with staged page-<offset>.json files, "
            "or pass --live with an authorization reference and date"
        )

    try:
        if args.live:
            pages, expected_count = fetch_live(args.timeout)
            mode = "live-fetch"
        else:
            assert pages_dir is not None
            pages, expected_count = load_pages(pages_dir), None
            mode = "staged-offline"
        rows = records_of(pages)
        fields = resolve_fields(rows)
    except (SystemExit, FetchError) as error:
        return fail(str(error))
    checks = pagination_checks(pages, rows, fields, expected_count)
    failing = [check for check in checks if check["status"] == "fail"]
    if failing:
        for check in failing:
            print(f"{check['id']}: {'; '.join(check['detail'])}", flush=True)
        return fail("pagination is not reproducible; no output written")

    try:
        wards = wards_with_bounds(args.wards)
        built = build(
            rows, fields, wards, {"url": args.source_url, "date": args.source_date}
        )
        preview_html = build_preview(built["features"], args.wards)
    except (SystemExit, OSError, ValueError, TypeError) as error:
        return fail(str(error))

    report = {
        "source": {
            "service": SERVICE,
            "layer": 191,
            "url": args.source_url,
            "date": args.source_date,
            "mode": mode,
            "authorization": args.authorization,
            "authorizationDate": args.authorization_date,
            "rights": "operator-declared" if mode == "live-fetch" else "not-found",
            "note": (
                "The operator declares a written permission; this run does not "
                "verify it. Nothing here is publishable as-is."
                if mode == "live-fetch"
                else "Empty copyrightText and no redistribution terms; staged "
                "offline only. Nothing here is publishable as-is."
            ),
        },
        "pagination": {
            "pageSize": PAGE_SIZE,
            "orderBy": fields["objectId"],
            "pages": len(pages),
            "offsets": [offset for offset, _ in pages],
            "records": len(rows),
            "count": expected_count,
            "countMatches": (
                None if expected_count is None else sum(
                    len(payload.get("features") or []) for _, payload in pages
                ) == expected_count
            ),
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
        "preview": {
            "file": "preview.html",
            "points": len(built["features"]),
            "bytes": len(preview_html.encode("utf-8")),
        },
    }
    files = {
        "points.geojson": json.dumps(
            {"type": "FeatureCollection", "features": built["features"]},
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        "report.json": json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        "preview.html": preview_html,
    }
    try:
        write_outputs(target, files)
    except OSError as error:
        return fail(f"cannot write {target}: {error}")
    counts = built["counts"]
    print(
        f"{mode} pages {len(pages)} records {counts['records']} "
        f"kept {counts['kept']} dropped {counts['dropped']} "
        f"candidates {counts['candidateBranchGroups']} -> {target}",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
