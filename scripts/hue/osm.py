#!/usr/bin/env python3
"""Build Huế city OSM layers (roads, POIs, companies) from cached HOT extracts.

Inputs (see public/hue/OSM.md for the full source query and hashes):
  /tmp/hue46-osm/hue_roads_vn411.parquet  HOT roads, adm1_pcode='VN411'
  /tmp/hue46-osm/hue_poi_vn411.parquet    HOT POIs,  adm1_pcode='VN411'
  /tmp/hue46-admin/hue.raw.json           OCHA COD-AB adm2 (40 polygons), adm1 Huế

Run: uv run --with duckdb --with shapely scripts/hue/osm.py

Output is a rebuild of one snapshot: no sampling and no name-only merging. POIs
keep every eligible source object; companies keep one reference node per name plus any
same-name node at a different coordinate, flagged for review.
"""

from __future__ import annotations

import argparse
import importlib
import json
import os
import re
import tempfile
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import shapely
import shapely.wkb
from shapely.geometry import mapping
from shapely.ops import unary_union
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[2]
LINE_TYPES = ("LineString", "MultiLineString")
AREA_TYPES = ("Polygon", "MultiPolygon")
COMPANY_PREFIX = "cong ty"
# Not a destination: unsafe access instructions, reviewed 2026-12-15.
EXCLUDED_IDS = {"node/12622178803"}
ALLEY = re.compile(r"(?:^|\s)(?:kiệt|ngõ|ngách|hẻm|kiet|ngach|hem)\s+\S", re.I)
# Categories that describe a trading site rather than public infrastructure.
COMMERCIAL_AMENITY = frozenset(
    {
        "restaurant",
        "cafe",
        "fast_food",
        "bar",
        "pub",
        "food_court",
        "bank",
        "bureau_de_change",
        "atm",
        "fuel",
        "pharmacy",
        "marketplace",
        "car_rental",
        "car_wash",
        "driving_school",
        "veterinary",
        "internet_cafe",
        "nightclub",
        "casino",
        "cinema",
    }
)
COMMERCIAL_TOURISM = frozenset(
    {"hotel", "guest_house", "hostel", "motel", "apartment", "camp_site", "resort"}
)


def norm(value: str | None) -> str:
    """Lowercase, strip diacritics, collapse whitespace."""
    if not value:
        return ""
    text = unicodedata.normalize("NFD", value)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "D").lower()
    return re.sub(r"\s+", " ", text).strip()


def unit_key(value: str | None) -> str:
    """Same as norm, without the administrative prefix (phường/xã/đặc khu)."""
    text = norm(value)
    return re.sub(r"^(phuong|xa|dac khu|thi tran|tt)\s+", "", text)


def kind_of(row: dict) -> str:
    for key in ("amenity", "shop", "tourism", "man_made"):
        if row.get(key):
            return str(row[key])
    return ""


def is_commercial(amenity: str | None, shop: str | None, tourism: str | None) -> bool:
    """A trading category, not a civic or infrastructure one."""
    return bool(shop) or amenity in COMMERCIAL_AMENITY or tourism in COMMERCIAL_TOURISM


def address_of(full: str | None, housenumber: str | None, street: str | None) -> str | None:
    """Address as recorded by OSM; a bare house number is not an address."""
    text = (full or "").strip()
    if text:
        return text
    road = (street or "").strip()
    if not road:
        return None
    number = (housenumber or "").strip()
    return f"{number} {road}".strip()


def coords(geom: dict[str, Any]):
    """Round coordinates to 7 decimals (~1 cm) to keep files small."""
    if geom["type"] == "Point":
        return [round(geom["coordinates"][0], 7), round(geom["coordinates"][1], 7)]
    if geom["type"] == "LineString":
        return [
            [round(x, 7), round(y, 7)] for x, y in geom["coordinates"]
        ]
    if geom["type"] == "MultiLineString":
        return [
            [[round(x, 7), round(y, 7)] for x, y in part] for part in geom["coordinates"]
        ]
    if geom["type"] == "Polygon":
        return [
            [[round(x, 7), round(y, 7)] for x, y in ring] for ring in geom["coordinates"]
        ]
    if geom["type"] == "MultiPolygon":
        return [
            [[[round(x, 7), round(y, 7)] for x, y in ring] for ring in part]
            for part in geom["coordinates"]
        ]
    raise ValueError(geom["type"])


def feature(geom: Any, props: dict[str, Any]) -> dict[str, Any]:
    body: dict[str, Any] = mapping(geom)
    body["coordinates"] = coords(body)
    return {"type": "Feature", "properties": props, "geometry": body}


def collection(features: list[dict[str, Any]]) -> dict[str, Any]:
    return {"type": "FeatureCollection", "features": features}


def read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise SystemExit(f"cannot read {path}: {error}") from error


def read_roads(path: Path) -> list[tuple]:
    duckdb = importlib.import_module("duckdb")
    con = duckdb.connect()
    rows = con.execute(
        "select id, name, name_vi, highway, geom::BLOB as wkb "
        "from read_parquet(?)",
        [str(path)],
    ).fetchall()
    con.close()
    return rows


def read_pois(path: Path) -> list[tuple]:
    duckdb = importlib.import_module("duckdb")
    con = duckdb.connect()
    rows = con.execute(
        "select id, name, name_vi, amenity, shop, tourism, man_made, "
        "opening_hours, addr_full, addr_housenumber, addr_street, "
        "geom::BLOB as wkb from read_parquet(?)",
        [str(path)],
    ).fetchall()
    con.close()
    return rows


def main() -> int:
    parser = argparse.ArgumentParser()
    scratch = Path(tempfile.gettempdir())
    cache = Path(os.environ.get("HUE46_CACHE", scratch / "hue46-osm"))
    parser.add_argument("--roads", default=cache / "hue_roads_vn411.parquet")
    parser.add_argument("--poi", default=cache / "hue_poi_vn411.parquet")
    parser.add_argument(
        "--admin",
        default=Path(os.environ.get("HUE46_ADMIN", scratch / "hue46-admin"))
        / "hue.raw.json",
        type=Path,
    )
    parser.add_argument("--out", default=str(ROOT / "public/hue"))
    args = parser.parse_args()

    administration = read_json(ROOT / "data/sprint1/administration.json")
    units = {row["code"]: row for row in administration if row.get("parent") == "46"}
    by_key = {unit_key(row["name"]): code for code, row in units.items()}

    raw = read_json(Path(args.admin))
    wards: list[tuple[str, shapely.Geometry]] = []
    for item in raw["features"]:
        if item["properties"]["adm1_pcode"] != "VNM.011":
            continue
        name = item["properties"]["adm2_name"]
        code = by_key.get(unit_key(name))
        if not code:
            raise SystemExit(f"unmatched OCHA unit: {name}")
        wards.append((code, shapely.geometry.shape(item["geometry"])))
    if len(wards) != 40 or len({code for code, _ in wards}) != 40:
        raise SystemExit(f"expected 40 distinct wards, got {len(wards)}")

    city = unary_union([poly for _, poly in wards])
    prepared = [(code, prep(poly)) for code, poly in wards]

    def ward_of(point) -> str:
        for code, poly in prepared:
            if poly.contains(point) or poly.intersects(point):
                return code
        return ""

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    # Roads: clip every segment to the city union, keep unnamed segments.
    roads = []
    seen_roads = set()
    road_rows = read_roads(args.roads)
    road_total = 0
    outside_roads = 0
    area_roads = 0
    for way_id, name, name_vi, highway, wkb in road_rows:
        if way_id in seen_roads:
            continue
        geom = shapely.wkb.loads(bytes(wkb))
        clipped = geom.intersection(city)
        if clipped.is_empty:
            outside_roads += 1
            continue
        if clipped.geom_type not in LINE_TYPES:
            # Area-shaped source features are not road segments.
            area_roads += 1
            continue
        seen_roads.add(way_id)
        road_total += 1
        label = (name or name_vi or "").strip()
        roads.append(
            feature(
                clipped,
                {
                    "id": way_id,
                    "name": label,
                    "kind": highway or "",
                    "alley": bool(ALLEY.search(label)),
                },
            )
        )

    # POIs: points inside the city; the 34 "Công ty" nodes feed the company layer.
    poi_rows = read_pois(args.poi)
    company_nodes: dict[str, list[dict[str, Any]]] = defaultdict(list)
    company_ids = set()
    pois: list[dict[str, Any]] = []
    poi_keys: list[tuple[float, float]] = []
    poi_total = 0
    area_pois = 0
    line_pois = 0
    outside_pois = 0
    with_address = 0
    with_opening_hours = 0
    for (
        poi_id,
        name,
        name_vi,
        amenity,
        shop,
        tourism,
        man_made,
        opening_hours,
        addr_full,
        addr_housenumber,
        addr_street,
        wkb,
    ) in poi_rows:
        if poi_id in EXCLUDED_IDS:
            continue
        geom = shapely.wkb.loads(bytes(wkb))
        area = geom.geom_type in AREA_TYPES
        if area:
            # Area POIs become a point inside their own footprint, never a centroid.
            point = geom.representative_point()
        elif geom.geom_type in LINE_TYPES:
            line_pois += 1
            continue
        else:
            point = geom
        if not (city.contains(point) or city.intersects(point)):
            outside_pois += 1
            continue
        if area:
            area_pois += 1
        px, py = round(point.coords[0][0], 7), round(point.coords[0][1], 7)
        label = (name or name_vi or "").strip()
        row = {
            "amenity": amenity,
            "shop": shop,
            "tourism": tourism,
            "man_made": man_made,
        }
        address = address_of(addr_full, addr_housenumber, addr_street)
        if poi_id.startswith("node/") and norm(label).startswith(COMPANY_PREFIX + " "):
            company_ids.add(poi_id)
            company_nodes[norm(label)].append(
                {
                    "id": poi_id,
                    "name": label,
                    "kind": kind_of(row),
                    "ward": ward_of(point),
                    "point": point,
                    "coord": (px, py),
                    "address": address,
                }
            )
            continue
        poi_total += 1
        if address:
            with_address += 1
        opening = (opening_hours or "").strip()
        if opening:
            with_opening_hours += 1
        pois.append(
            feature(
                point,
                {
                    "id": poi_id,
                    "name": label,
                    "kind": kind_of(row),
                    "ward": ward_of(point),
                    "address": address,
                    "openingHours": opening or None,
                    "representative": area,
                    "establishment": bool(
                        label
                        and (addr_street or "").strip()
                        and is_commercial(amenity, shop, tourism)
                    ),
                    "verification": "representative" if area else "unverified",
                    "sourceIds": [poi_id],
                },
            )
        )
        poi_keys.append((px, py))

    # Shared coordinates are kept as separate points and flagged for review.
    collisions = Counter(poi_keys)
    for item, key in zip(pois, poi_keys, strict=True):
        if collisions[key] > 1:
            item["properties"]["verification"] = "review"

    # Companies: one reference node per name; same-name nodes at another
    # coordinate stay separate and are never merged by name alone.
    companies: list[dict[str, Any]] = []
    for nodes in company_nodes.values():
        nodes.sort(key=lambda node: _node_num(node["id"]))
        reference = nodes[0]
        collocated = [node for node in nodes if node["coord"] == reference["coord"]]
        extras = [node for node in nodes if node["coord"] != reference["coord"]]
        address = next(
            (node["address"] for node in collocated if node["address"]), None
        )
        companies.append(
            feature(
                reference["point"],
                {
                    "id": reference["id"],
                    "name": reference["name"],
                    "kind": reference["kind"],
                    "ward": reference["ward"],
                    "address": address,
                    "sample": True,
                    "verification": "unverified",
                    "sourceIds": [node["id"] for node in collocated],
                },
            )
        )
        for node in extras:
            companies.append(
                feature(
                    node["point"],
                    {
                        "id": node["id"],
                        "name": node["name"],
                        "kind": node["kind"],
                        "ward": node["ward"],
                        "address": node["address"],
                        "sample": False,
                        "verification": "review",
                        "sourceIds": [node["id"]],
                    },
                )
            )
    companies.sort(key=lambda item: _node_num(item["properties"]["id"]))
    for item in companies:
        item["properties"]["siteType"] = "osm-company"
    # Never count a likely OSM match again in the demand proxy. Proximity
    # alone is not evidence: retain unrelated neighbours in the same building.
    def name_key(label):
        return re.sub("[^a-z0-9]", "", norm(label))

    osm_sites = [
        (*item["geometry"]["coordinates"], name_key(item["properties"]["name"]))
        for item in [*pois, *companies] if item["properties"]["name"]
    ]
    overlap = conflicts = 0
    places = read_json(ROOT / "data/hue/places.json")
    for uid, lon, lat, name, kind, ward, confidence in places:
        key = name_key(name)
        if any(
            abs(x - lon) < 0.001 and abs(y - lat) < 0.001
            and ((x - lon) * 106600) ** 2 + ((y - lat) * 111200) ** 2 <= 50**2
            and (key == other or (len(other) > 4 and other in key)
                 or (len(key) > 4 and key in other))
            for x, y, other in osm_sites
        ):
            overlap += 1
            continue
        # Obvious conflicts between the supplied category and the venue name.
        if re.search(r"homestay|khách sạn|nhà nghỉ|resort|bảo tàng|chùa |nhà hàng|^quán |cà phê|cafe|coffee|^chợ |nhà thờ|đặc sản|đậu hủ|bánh lọc", name, re.I):
            conflicts += 1
            continue
        place_id = f"overture/{uid}"
        companies.append(feature(shapely.Point(lon, lat), {
            "id": place_id, "name": name, "kind": kind, "ward": ward,
            "address": None, "source": "overture", "sourceDate": "2026-11-18",
            "sourceIds": [place_id], "confidence": confidence, "siteType": "overture-place",
            "sample": True, "verification": "unverified", "establishment": True,
        }))

    print(f"Places: {len(places)} candidates, {overlap} possible duplicates, {conflicts} category conflicts")
    for filename, data in (
        ("roads.geojson", collection(roads)),
        ("pois.geojson", collection(pois)),
        ("companies.geojson", collection(companies)),
    ):
        (out / filename).write_text(
            json.dumps(data, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

    unnamed = sum(1 for item in roads if not item["properties"]["name"])
    alleys = sum(1 for item in roads if item["properties"]["alley"])
    establishments = sum(1 for item in pois if item["properties"]["establishment"])
    reviewed = sum(1 for item in pois if item["properties"]["verification"] == "review")
    sample = sum(1 for item in companies if item["properties"]["sample"])
    print(
        f"roads {road_total} (unnamed {unnamed}, alley {alleys}, "
        f"outside {outside_roads}, area {area_roads}) | "
        f"pois {poi_total} (area {area_pois}, line {line_pois}, "
        f"outside {outside_pois}, address {with_address}, "
        f"openingHours {with_opening_hours}, establishment {establishments}, "
        f"review {reviewed}) | "
        f"companies {len(companies)} ({sample} sample, "
        f"{len(companies) - sample} review) from {len(company_ids)} OSM nodes and {len(places) - overlap - conflicts} Places"
    )
    return 0


def _node_num(osm_id: str) -> int:
    match = re.fullmatch(r"node/(\d+)", osm_id)
    if not match:
        raise SystemExit(f"unexpected OSM company id: {osm_id}")
    return int(match.group(1))


if __name__ == "__main__":
    raise SystemExit(main())
