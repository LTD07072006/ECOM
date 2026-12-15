#!/usr/bin/env python3
"""Build Huế city OSM layers (roads, POIs, companies) from cached HOT extracts.

Inputs (see public/hue/OSM.md for the full source query and hashes):
  /tmp/hue46-osm/hue_roads_vn411.parquet  HOT roads, adm1_pcode='VN411'
  /tmp/hue46-osm/hue_poi_vn411.parquet    HOT POIs,  adm1_pcode='VN411'
  /tmp/hue46-admin/hue.raw.json           OCHA COD-AB adm2 (40 polygons), adm1 Huế

Run: uv run --with duckdb --with shapely scripts/hue/osm.py
"""

from __future__ import annotations

import argparse
import importlib
import json
import os
import re
import tempfile
import unicodedata
from pathlib import Path
from typing import Any

import shapely
import shapely.wkb
from shapely.geometry import mapping
from shapely.ops import unary_union
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[2]
LINE_TYPES = ("LineString", "MultiLineString")
COMPANY_PREFIX = "cong ty"
ALLEY_WORDS = frozenset(("kiệt", "ngõ", "ngách", "hẻm"))
ALLEY_TOKENS = frozenset(("kiet", "ngach", "hem"))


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


def tokens(value: str) -> set[str]:
    """Unicode-aware word split; diacritics separate ngõ from Ngô."""
    return set(re.findall(r"[^\W_]+", value.lower()))


def is_alley(name: str) -> bool:
    return bool(tokens(name) & ALLEY_WORDS) or bool(tokens(norm(name)) & ALLEY_TOKENS)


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
                    "alley": is_alley(label) if label else False,
                },
            )
        )

    # POIs: points inside the city; the 34 "Công ty" nodes are companies only.
    poi_rows = read_pois(args.poi)
    companies_by_name: dict[str, tuple] = {}
    company_ids = set()
    pois = []
    poi_total = 0
    area_pois = 0
    line_pois = 0
    outside_pois = 0
    for poi_id, name, name_vi, amenity, shop, tourism, man_made, wkb in poi_rows:
        geom = shapely.wkb.loads(bytes(wkb))
        area = geom.geom_type in ("Polygon", "MultiPolygon")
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
        label = (name or name_vi or "").strip()
        row = {
            "amenity": amenity,
            "shop": shop,
            "tourism": tourism,
            "man_made": man_made,
        }
        if norm(label).startswith(COMPANY_PREFIX):
            company_ids.add(poi_id)
            key = norm(label)
            # One node per company name: the lowest numeric OSM node id wins.
            if key not in companies_by_name or _node_num(poi_id) < _node_num(
                companies_by_name[key][0]
            ):
                companies_by_name[key] = (poi_id, label, point, kind_of(row), ward_of(point))
            continue
        poi_total += 1
        pois.append(
            feature(
                point,
                {
                    "id": poi_id,
                    "name": label,
                    "kind": kind_of(row),
                    "ward": ward_of(point),
                },
            )
        )

    companies = [
        feature(
            point,
            {"id": poi_id, "name": label, "kind": kind, "ward": ward},
        )
        for poi_id, label, point, kind, ward in sorted(
            companies_by_name.values(), key=lambda item: item[0]
        )
    ]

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
    print(
        f"roads {road_total} (unnamed {unnamed}, alley {alleys}, "
        f"outside {outside_roads}, area {area_roads}) | "
        f"pois {poi_total} (area {area_pois}, line {line_pois}, "
        f"outside {outside_pois}) | "
        f"companies {len(companies)} from {len(company_ids)} nodes"
    )
    return 0


def _node_num(osm_id: str) -> int:
    match = re.fullmatch(r"node/(\d+)", osm_id)
    if not match:
        raise SystemExit(f"unexpected OSM company id: {osm_id}")
    return int(match.group(1))


if __name__ == "__main__":
    raise SystemExit(main())
