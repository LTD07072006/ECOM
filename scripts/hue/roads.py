#!/usr/bin/env python3
"""Enrich the published Huế road layer with OSM tags and clipped ward lengths.

Runs AFTER scripts/hue/osm.py, which writes public/hue/roads.geojson and
public/hue/wards.geojson. This script adds, per road segment:
  lanes, oneway, surface  from the HOT extract, kept as raw OSM values
  wardMeters              metres of this segment inside each published ward

The feature count and the alley flag are never changed here: a segment that
disappears from the parquet keeps its geometry and simply gains no tag.

Run: uv run --offline --with duckdb --with shapely scripts/hue/roads.py
"""

from __future__ import annotations

import argparse
import importlib
import json
import math
import os
import tempfile
from pathlib import Path
from typing import Any

import shapely

ROOT = Path(__file__).resolve().parents[2]
TAG_FIELDS = ("lanes", "oneway", "surface")
LINE_TYPES = ("LineString", "MultiLineString")
# Mean Earth radius (IUGG). Segment lengths are great-circle metres, not degrees.
EARTH_RADIUS_M = 6371008.8


def read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise SystemExit(f"cannot read {path}: {error}") from error


def read_tags(path: Path) -> dict[str, dict[str, str]]:
    """One row per way, ordered by id so duplicates always resolve the same way."""
    duckdb = importlib.import_module("duckdb")
    con = duckdb.connect()
    rows = con.execute(
        "select id, lanes, oneway, surface from read_parquet(?) "
        "where id is not null order by id, lanes, oneway, surface",
        [str(path)],
    ).fetchall()
    con.close()
    tags: dict[str, dict[str, str]] = {}
    duplicates = 0
    for way_id, lanes, oneway, surface in rows:
        if way_id in tags:
            duplicates += 1
            continue
        values = {"lanes": lanes, "oneway": oneway, "surface": surface}
        tags[way_id] = {
            field: str(value).strip() for field, value in values.items() if value
        }
    if duplicates:
        print(f"duplicate parquet ids skipped: {duplicates}")
    return tags


def read_wards(path: Path) -> list[tuple[str, Any]]:
    """Published wards as (administrative code, polygon), sorted by code."""
    data = read_json(path)
    wards: list[tuple[str, Any]] = []
    for item in data["features"]:
        code = str(item["properties"].get("code") or "").strip()
        if not code:
            raise SystemExit(f"ward without a code: {item['properties']}")
        wards.append((code, shapely.geometry.shape(item["geometry"])))
    if len({code for code, _ in wards}) != len(wards):
        raise SystemExit("duplicate ward codes in the published wards layer")
    wards.sort(key=lambda entry: entry[0])
    return wards


def bounds_hit(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> bool:
    return not (a[2] < b[0] or a[0] > b[2] or a[3] < b[1] or a[1] > b[3])


def haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    lon1, lat1 = a
    lon2, lat2 = b
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = phi2 - phi1
    dlambda = math.radians(lon2 - lon1)
    h = (
        math.sin(dphi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(h)))


def line_parts(geom: Any) -> list[Any]:
    if geom.geom_type == "LineString":
        return [geom]
    if geom.geom_type == "MultiLineString":
        return list(geom.geoms)
    # Collections from an intersection hold points and lines together.
    return [part for part in getattr(geom, "geoms", []) if part.geom_type in LINE_TYPES]


def metres(geom: Any) -> float:
    total = 0.0
    for part in line_parts(geom):
        points = list(part.coords)
        for index in range(1, len(points)):
            total += haversine_m(points[index - 1], points[index])
    return total


def ward_metres(line: Any, wards: list[tuple[str, Any]]) -> dict[str, float]:
    """Split one segment by ward, lowest ward code claiming any shared boundary."""
    box = line.bounds
    candidates = [
        (code, polygon)
        for code, polygon in wards
        if bounds_hit(polygon.bounds, box)
    ]
    claimed: Any = None
    lengths: dict[str, float] = {}
    for code, polygon in candidates:
        part = line.intersection(polygon)
        if claimed is not None:
            part = part.difference(claimed)
        if part.is_empty:
            continue
        measured = metres(part)
        if measured <= 0:
            continue
        rounded = round(measured, 1)
        if rounded > 0:
            lengths[code] = rounded
        claimed = part if claimed is None else claimed.union(part)
    return lengths


def main() -> int:
    parser = argparse.ArgumentParser()
    cache = Path(os.environ.get("HUE46_CACHE", Path(tempfile.gettempdir()) / "hue46-osm"))
    parser.add_argument("--parquet", default=str(cache / "hue_roads_vn411.parquet"))
    parser.add_argument("--roads", default=str(ROOT / "public/hue/roads.geojson"))
    parser.add_argument("--wards", default=str(ROOT / "public/hue/wards.geojson"))
    args = parser.parse_args()

    tags = read_tags(Path(args.parquet))
    wards = read_wards(Path(args.wards))
    roads_path = Path(args.roads)
    roads = read_json(roads_path)
    features = roads.get("features")
    if roads.get("type") != "FeatureCollection" or not isinstance(features, list):
        raise SystemExit(f"{roads_path} is not a FeatureCollection")

    alley_before = sum(1 for item in features if item["properties"].get("alley"))
    tagged = dict.fromkeys(TAG_FIELDS, 0)
    unassigned: list[str] = []
    worst_gap = 0.0
    total_metres = 0.0
    used_wards: set[str] = set()

    for item in features:
        geometry = shapely.geometry.shape(item["geometry"])
        if geometry.geom_type not in LINE_TYPES:
            raise SystemExit(f"road {item['properties'].get('id')} is {geometry.geom_type}")
        properties = item["properties"]
        lengths = ward_metres(geometry, wards)
        properties["wardMeters"] = lengths
        if not lengths:
            unassigned.append(str(properties.get("id")))
            continue
        used_wards.update(lengths)
        length = metres(geometry)
        total_metres += length
        worst_gap = max(worst_gap, abs(sum(lengths.values()) - length))
        way_tags = tags.get(str(properties.get("id")), {})
        for field in TAG_FIELDS:
            value = way_tags.get(field, "")
            if not value:
                properties.pop(field, None)
                continue
            properties[field] = value
            tagged[field] += 1

    alley_after = sum(1 for item in features if item["properties"].get("alley"))
    roads_path.write_text(
        json.dumps(roads, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    print(
        f"roads {len(features)} (alley {alley_after}, was {alley_before}) | "
        f"tags lanes {tagged['lanes']}, oneway {tagged['oneway']}, "
        f"surface {tagged['surface']} | wards {len(wards)} "
        f"(used {len(used_wards)}) | total {total_metres / 1000:.1f} km | "
        f"unassigned {len(unassigned)} | worst ward-sum gap {worst_gap:.2f} m"
    )
    if alley_after != alley_before or len(features) == 0:
        raise SystemExit("road count or alley flag changed; refusing this layer")
    if unassigned:
        print(f"first unassigned ids: {unassigned[:5]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
