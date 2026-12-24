"""Extract a small CDLA-only sample of Overture Places. See public/hue/OSM.md."""

import hashlib
import importlib
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import shapely
from osm import DEDUP_AUTO_DROP_M, ROOT, distance_m, norm, read_json

SHA256 = "d6aa993930798f3a3829c7a6eb6e69af2655b58318e222c74fd9f37722b545a2"
# Use source categories, not guesses from company names. Avoid overlap with the
# restaurant, café and hotel inventory, which is already covered by HOT.
CATEGORIES = {
    "corporate_or_business_office",
    "manufacturer",
    "supplier_or_distributor",
    "building_or_construction_service",
    "technical_service",
    "design_service",
    "printing_service",
    "media_service",
    "financial_service",
    "bank_or_credit_union",
    "travel_service",
    "automotive_service",
    "auto_dealer",
    "agricultural_service",
    "shipping_or_delivery_service",
    "real_estate_service",
    "legal_service",
    "attorney_or_law_firm",
    "professional_service",
    "hardware_home_and_garden_store",
    "electronics_store",
}
CONTACT = re.compile(
    r"(?:\d[ .()/+-]*){8}|https?:|www\.|@|zalo|\b(?:sđt|hotline|tel)\b", re.IGNORECASE
)


def extract(path):
    with path.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != SHA256:
            raise SystemExit("Expected Overture Places 2026-11-18.0 partition 00013")
    wards = []
    for ward in read_json(ROOT / "public/hue/wards.geojson")["features"]:
        poly = shapely.geometry.shape(ward["geometry"])
        shapely.prepare(poly)
        wards.append((ward["properties"]["code"], poly))
    conn = importlib.import_module("duckdb").connect()
    rows = conn.execute(
        """
        SELECT id, geometry::BLOB, names."primary", basic_category, confidence
        FROM read_parquet(?)
        WHERE bbox.xmin BETWEEN 107 AND 108.22 AND bbox.ymin BETWEEN 15.95 AND 16.8
          AND list_transform(sources, lambda s: s.dataset) = ['meta','Overture']
          AND list_transform(sources, lambda s: s.license) = ['CDLA-Permissive-2.0','CDLA-Permissive-2.0']
          AND (operating_status IS NULL OR operating_status = 'open')
          AND confidence >= 0.75 AND names."primary" IS NOT NULL
        ORDER BY confidence DESC, id
    """,
        [str(path)],
    ).fetchall()
    seen = set()
    seen_names: dict[str, list[tuple[float, float]]] = defaultdict(list)
    sites = []
    for uid, geom, name, kind, confidence in rows:
        if not kind or not (kind in CATEGORIES or kind.startswith("b2b_")):
            continue
        name = " ".join(name.split())
        if not 3 <= len(name) <= 100 or CONTACT.search(name):
            continue
        point = shapely.from_wkb(geom)
        lon, lat = round(point.x, 7), round(point.y, 7)
        ward = next(
            (code for code, poly in wards if shapely.contains_xy(poly, lon, lat)), None
        )
        if (
            not ward
            or (lon, lat) in seen
            or re.search(
                r"tuyen dung|vay tien|vay tra gop|ky gui|cam do|tuyen nhan|ban dat|chinh chu|ca cuoc",
                norm(name),
            )
        ):
            continue
        # Spatial same-name deduplication: drop only near-duplicates within
        # DEDUP_AUTO_DROP_M (150 m) so multi-branch chains survive for osm.py.
        # Rows are ordered by confidence DESC, id ASC, so the highest-confidence record wins.
        key = norm(name)
        prior_coords = seen_names[key]
        if any(distance_m(lon, lat, px, py) <= DEDUP_AUTO_DROP_M for px, py in prior_coords):
            continue
        prior_coords.append((lon, lat))
        seen.add((lon, lat))
        sites.append([uid, lon, lat, name, kind, ward, round(confidence, 4)])
    if not sites:
        raise SystemExit("No eligible places")
    print(json.dumps(sites, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    extract(Path(sys.argv[1]))
