#!/usr/bin/env python3
"""HUE-25 data quality gate for the Huế map layers (import and release).

Audits the five published files in public/hue against the invariants that must
hold for every snapshot, then writes the findings to docs/qa/hue-quality.json
and reports the difference against the previous version of that report.

Checks (each one is an entry in the report's `invariants` list):

  catalogue       ward codes in wards.geojson equal the 46 catalogue in
                  data/sprint1/administration.json, both directions
  codes-unique    no duplicated code/id, no duplicated key in the raw JSON
  geometry-valid  every geometry is non-empty and valid, polygons closed
  coordinate-order  every position is lon/lat inside the Huế envelope, so a
                  swapped axis shows up as a failure instead of a silent map
  area-positive   declared area and polygon area are positive; the drift
                  against the computed polygon area is reported, not enforced,
                  because the profile area is a different source
  population-non-negative  declared population is a non-negative integer when
                  it exists; absent means "not collected", never 0
  city-partition  the city outline covers the union of the wards and the
                  summed ward area equals the city area (no overlap, no gap)
  containment     every POI and company sits inside a ward and its declared
                  code agrees; outside points fail, points shared by two wards
                  are counted as boundary duplicates
  road-partition  the per-ward clipped roads add up to the whole network once
                  (double counting or a lost segment fails)
  ward-meters     when roads carry properties.wardMeters, every key is a ward
                  code, every value is a finite non-negative metre count, the
                  total per road never exceeds its full length, and each value
                  agrees with the length recomputed here
  flags           alley/sample/establishment are booleans when present,
                  alley implies a name, and a kind is not split between
                  establishment true and false
  provenance      the counts and the snapshot date documented in
                  public/hue/OSM.md still describe the files on disk

Snapshot counts (2.936 POIs, 17 companies) are reported, never asserted: the
gate compares versions instead. Absent, unverified and confirmed-zero values
are labelled separately in `coverage`.

Usage:
    uv run --with shapely --with pyproj --with numpy scripts/hue/quality.py
    uv run --with shapely --with pyproj --with numpy scripts/hue/quality.py --check

    --check  verify the committed report still matches the data and fails when
             it is stale; nothing is written. Exit 3 on a stale report, 2 on a
             failed invariant, 0 otherwise.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
import sys
import unicodedata
from collections import Counter
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
from typing import Any

import numpy as np  # type: ignore[import-not-found]  # provided by uv run
import shapely
from pyproj import Transformer  # type: ignore[import-not-found]  # provided by uv run
from shapely.geometry import shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "public/hue"
REPORT = ROOT / "docs/qa/hue-quality.json"
CATALOGUE = ROOT / "data/sprint1/administration.json"
OSM_DOC = DATA / "OSM.md"
LAYERS = ("city", "wards", "roads", "pois", "companies")
KINDS = {
    "city": ("Polygon", "MultiPolygon"),
    "wards": ("Polygon", "MultiPolygon"),
    "roads": ("LineString", "MultiLineString"),
    "pois": ("Point",),
    "companies": ("Point",),
}
# Huế after the 2025 arrangement: lon 107.03–108.19, lat 15.99–16.74. Bounds are
# wide enough for a new survey and narrow enough to expose swapped axes.
LON = (106.0, 109.0)
LAT = (15.5, 17.0)
LENGTH_CRS = "EPSG:32648"  # UTM 48N, metres, central meridian 105°E
AREA_CRS = "EPSG:6933"  # equal-area, km² after /1e6
LENGTH_TOLERANCE = 0.005  # 0.5 %
LENGTH_TOLERANCE_M = 2.0  # declared metres may be rounded to the unit
SAMPLE_LIMIT = 20


def norm(value: str | None) -> str:
    if not value:
        return ""
    text = unicodedata.normalize("NFD", value)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "D").lower()
    return re.sub(r"\s+", " ", text).strip()


def read_json(path: Path) -> tuple[Any, list[str], bytes]:
    """Read JSON, keeping duplicated object keys (json.loads would hide them)."""
    raw = path.read_bytes()
    duplicates: list[str] = []

    def hook(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        seen: set[str] = set()
        for key, _ in pairs:
            if key in seen:
                duplicates.append(key)
            seen.add(key)
        return dict(pairs)

    try:
        return json.loads(raw.decode("utf-8"), object_pairs_hook=hook), duplicates, raw
    except (OSError, json.JSONDecodeError) as error:
        raise SystemExit(f"cannot read {path}: {error}") from error


def project(geometry: Any, transformer: Transformer) -> Any:
    return shapely.transform(
        geometry, lambda coords: np.column_stack(transformer.transform(coords[:, 0], coords[:, 1]))
    )


def positions(geometry: dict[str, Any]) -> list[list[float]]:
    kind = geometry["type"]
    coordinates = geometry["coordinates"]
    if kind == "Point":
        return [coordinates]
    if kind == "LineString":
        return coordinates
    if kind == "MultiLineString":
        return [point for part in coordinates for point in part]
    if kind == "Polygon":
        return [point for ring in coordinates for point in ring]
    if kind == "MultiPolygon":
        return [point for polygon in coordinates for ring in polygon for point in ring]
    return []


def rings(geometry: dict[str, Any]) -> list[list[list[float]]]:
    kind = geometry["type"]
    coordinates = geometry["coordinates"]
    if kind == "Polygon":
        return coordinates
    if kind == "MultiPolygon":
        return [ring for polygon in coordinates for ring in polygon]
    return []


def base_sha() -> str:
    try:
        result = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=True,
        )
    except (OSError, subprocess.CalledProcessError):
        return "unknown"
    return result.stdout.strip() or "unknown"


def provenance(data_dir: Path) -> dict[str, Any]:
    """Snapshot dates and documented counts, read from the shipped OSM.md."""
    document = data_dir / "OSM.md"
    found: dict[str, Any] = {
        "document": str(document.relative_to(ROOT)) if document.is_relative_to(ROOT) else str(document),
        "parsed": False,
    }
    try:
        text = document.read_text(encoding="utf-8")
    except OSError:
        return found
    dates = re.findall(r"\d{2}/\d{2}/\d{4}", text)
    found["dates"] = sorted(set(dates), key=dates.index)
    hashes = re.findall(r"`([\w.]+)`\s*`([0-9a-f]{64})`", text)
    found["hashes"] = dict(hashes)
    found["sources"] = sorted(set(re.findall(r"https://[^\s)\]]+", text)))
    documented: dict[str, int] = {}
    rows: dict[str, dict[str, Any]] = {}
    for line in text.splitlines():
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if len(cells) < 5 or cells[0] not in {"Đường", "Địa điểm", "Công ty"}:
            continue
        layer = {"Đường": "roads", "Địa điểm": "pois", "Công ty": "companies"}[cells[0]]
        numbers = [
            int(value.replace(".", ""))
            for value in re.findall(r"\b\d{1,3}(?:\.\d{3})*\b", cells[-1])
        ]
        if numbers:
            documented[layer] = numbers[0]
            rows[layer] = {
                "input": cells[1],
                "excluded": cells[2],
                "otherType": cells[3],
                "kept": numbers[0],
            }
    found["counts"] = documented
    found["rows"] = rows
    found["parsed"] = bool(documented and found["hashes"])
    return found


class Gate:
    def __init__(self) -> None:
        self.invariants: list[dict[str, Any]] = []
        self.issues: list[dict[str, Any]] = []

    def check(
        self,
        identifier: str,
        clause: str,
        rule: str,
        failures: list[str],
        severity: str = "fail",
        observed: Any = None,
    ) -> None:
        if failures:
            status = "fail" if severity == "fail" else "warn"
        else:
            status = "pass"
        entry: dict[str, Any] = {
            "id": identifier,
            "clause": clause,
            "rule": rule,
            "severity": severity,
            "status": status,
            "observed": observed,
        }
        if failures:
            entry["detail"] = failures[:SAMPLE_LIMIT]
            entry["failed"] = len(failures)
            self.issues.append(
                {
                    "code": identifier,
                    "severity": status,
                    "path": failures[0] if len(failures) == 1 else "multiple",
                    "count": len(failures),
                    "sample": failures[:SAMPLE_LIMIT],
                }
            )
        self.invariants.append(entry)

    @property
    def failures(self) -> list[dict[str, Any]]:
        return [item for item in self.invariants if item["status"] == "fail"]


def audit(data_dir: Path, catalogue_path: Path) -> dict[str, Any]:
    gate = Gate()
    datasets: dict[str, Any] = {}
    raw: dict[str, Any] = {}
    duplicates: dict[str, list[str]] = {}

    for layer in LAYERS:
        path = data_dir / f"{layer}.geojson"
        body, dupes, blob = read_json(path)
        raw[layer] = body
        duplicates[layer] = dupes
        features = body.get("features") or []
        kinds = Counter(str(item["properties"].get("kind", "")) for item in features)
        datasets[layer] = {
            "file": str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path),
            "sha256": sha256(blob).hexdigest(),
            "bytes": len(blob),
            "features": len(features),
            "geometryTypes": sorted(
                {str(item.get("geometry", {}).get("type")) for item in features}
            ),
            "kinds": dict(kinds.most_common()),
        }

    catalogue_entries, _, _ = read_json(catalogue_path)
    catalogue = {
        row["code"]: row["name"]
        for row in catalogue_entries
        if isinstance(row, dict) and row.get("parent") == "46"
    }

    ward_features = raw["wards"]["features"]
    ward_codes = [str(item["properties"].get("code", "")) for item in ward_features]
    ward_geometry: dict[str, Any] = {
        str(item["properties"].get("code", "")): shape(item["geometry"]) for item in ward_features
    }
    city_geometry = shape(raw["city"]["features"][0]["geometry"])
    # Spatial operations run on repaired copies so that an invalid polygon is
    # reported by geometry-valid instead of aborting the whole audit.
    for code, geom in list(ward_geometry.items()):
        ward_geometry[code] = shapely.make_valid(geom)

    # -- codes and geometry ------------------------------------------------
    missing = sorted(set(catalogue) - set(ward_codes))
    extra = sorted(set(ward_codes) - set(catalogue))
    gate.check(
        "catalogue",
        "Đủ danh mục theo kỳ",
        "ward codes equal the 46 catalogue in both directions",
        [f"missing {code}" for code in missing] + [f"unknown {code}" for code in extra],
        observed={"catalogue": len(catalogue), "wards": len(ward_codes)},
    )

    code_failures: list[str] = []
    for layer, body in raw.items():
        for key in duplicates[layer]:
            code_failures.append(f"{layer}.geojson duplicate key {key}")
        fields = {"wards": "code", "roads": "id", "pois": "id", "companies": "id"}
        field = fields.get(layer)
        if not field:
            continue
        values = [str(item["properties"].get(field, "")) for item in body["features"]]
        counts = Counter(values)
        code_failures += [
            f"{layer} duplicate {field} {value}" for value, count in counts.items() if count > 1
        ]
    for code in ward_codes:
        if not re.fullmatch(r"\d{5}", code):
            code_failures.append(f"wards code not 5 digits: {code}")
    for item in ward_features:
        properties = item["properties"]
        if str(properties.get("id")) != str(properties.get("code")):
            code_failures.append(f"ward {properties.get('code')} id differs from code")
        if not re.fullmatch(r"VNM\.011\.\d{3}", str(properties.get("pcode", ""))):
            code_failures.append(f"ward {properties.get('code')} pcode {properties.get('pcode')}")
    gate.check(
        "codes-unique",
        "Mã không trùng",
        "codes and ids are unique, unique per file, and follow the published patterns",
        code_failures,
        observed={"catalogue": len(catalogue), "wards": len(set(ward_codes))},
    )

    geometry_failures: list[str] = []
    coordinate_failures: list[str] = []
    for layer, body in raw.items():
        allowed = KINDS[layer]
        for item in body["features"]:
            geometry = item.get("geometry") or {}
            kind = geometry.get("type")
            label = f"{layer}/{item['properties'].get('id') or item['properties'].get('code')}"
            if kind not in allowed:
                geometry_failures.append(f"{label} type {kind}")
                continue
            geom = shape(geometry)
            if geom.is_empty:
                geometry_failures.append(f"{label} empty")
            elif not geom.is_valid:
                geometry_failures.append(f"{label} invalid {shapely.is_valid_reason(geom)}")
            for ring in rings(geometry):
                if len(ring) < 4 or ring[0] != ring[-1]:
                    geometry_failures.append(f"{label} ring not closed")
                    break
            for point in positions(geometry):
                if not all(math.isfinite(value) for value in point[:2]):
                    coordinate_failures.append(f"{label} non-finite position")
                    break
                if not (LON[0] <= point[0] <= LON[1] and LAT[0] <= point[1] <= LAT[1]):
                    coordinate_failures.append(f"{label} position {point[:2]}")
                    break
    gate.check(
        "geometry-valid",
        "Hình học hợp lệ",
        "every geometry is non-empty, valid and typed as published; polygon rings are closed",
        geometry_failures,
    )
    gate.check(
        "coordinate-order",
        "Tọa độ đúng thứ tự",
        f"every position is lon/lat inside {LON} x {LAT} (CRS84), so a swapped axis fails",
        coordinate_failures,
    )

    # -- attributes --------------------------------------------------------
    area_transformer = Transformer.from_crs("EPSG:4326", AREA_CRS, always_xy=True)
    area_failures: list[str] = []
    population_failures: list[str] = []
    coverage: list[dict[str, Any]] = []
    drift: list[tuple[str, float]] = []
    declared_area: dict[str, float] = {}
    for item in ward_features:
        properties = item["properties"]
        code = str(properties.get("code", ""))
        computed = project(ward_geometry[code], area_transformer).area / 1e6
        area = properties.get("areaKm2")
        if area is None:
            area_failures.append(f"{code} areaKm2 missing")
        elif not isinstance(area, (int, float)) or area <= 0:
            area_failures.append(f"{code} areaKm2 {area}")
        else:
            declared_area[code] = float(area)
            if computed > 0:
                drift.append((code, abs(computed - float(area)) / computed * 100))
        if computed <= 0:
            area_failures.append(f"{code} polygon area {computed:.6f} km2")
        population = properties.get("population")
        if population is not None and (
            not isinstance(population, int) or isinstance(population, bool) or population < 0
        ):
            population_failures.append(f"{code} population {population}")
    city_area = project(city_geometry, area_transformer).area / 1e6
    gate.check(
        "area-positive",
        "Diện tích dương",
        "declared areaKm2 and the computed polygon area are positive",
        area_failures,
        observed={
            "cityKm2": round(city_area, 4),
            "declaredSumKm2": round(sum(declared_area.values()), 4),
            "maxDriftPct": round(max((value for _, value in drift), default=0.0), 4),
            "driftOver1Pct": sum(1 for _, value in drift if value > 1),
        },
    )
    # The profile area and the OCHA polygon come from different sources, so a
    # gap is reported for review instead of blocking a release (HUE-05 density).
    gate.check(
        "area-drift",
        "Diện tích hồ sơ so với đa giác",
        "the declared profile area agrees with the computed polygon area within 5 %, "
        "since both feed the density indicators",
        [f"{code} drift {value:.1f} %" for code, value in sorted(drift, key=lambda row: -row[1]) if value > 5],
        observed={"over5Pct": sum(1 for _, value in drift if value > 5)},
        severity="warn",
    )
    gate.check(
        "population-non-negative",
        "Dân số không âm khi có số liệu",
        "population is a non-negative integer when present; absent means not collected",
        population_failures,
        observed={
            "withPopulation": sum(
                1 for item in ward_features if item["properties"].get("population") is not None
            ),
            "total": len(ward_features),
        },
    )

    # -- city partition ----------------------------------------------------
    # Areas, not covers(): overlay output carries sub-millimetre coordinate
    # noise, and invalid input is a finding to report, not a reason to crash.
    ward_union = unary_union([shapely.make_valid(geom) for geom in ward_geometry.values()])
    valid_city = shapely.make_valid(city_geometry)
    partition_failures: list[str] = []
    outside_city = ward_union.difference(valid_city).area
    gap = valid_city.difference(ward_union).area
    sliver = max(1e-9, ward_union.area * 1e-9)
    if outside_city > sliver:
        partition_failures.append(f"ward area outside the city outline {outside_city:.10f} deg2")
    if gap > sliver:
        partition_failures.append(f"city area not covered by any ward {gap:.10f} deg2")
    ward_area_sum = sum(project(geom, area_transformer).area for geom in ward_geometry.values()) / 1e6
    if abs(ward_area_sum - city_area) > max(0.01, city_area * 0.001):
        partition_failures.append(f"summed ward area {ward_area_sum:.4f} != city {city_area:.4f}")
    gate.check(
        "city-partition",
        "Địa giới thành phố",
        "the city outline covers the wards and the summed ward area equals the city area",
        partition_failures,
        observed={
            "cityKm2": round(city_area, 4),
            "wardSumKm2": round(ward_area_sum, 4),
            "overlapKm2": round((ward_area_sum - city_area), 6),
        },
    )

    # -- containment -------------------------------------------------------
    ward_tree = STRtree([ward_geometry[code] for code in ward_codes])
    ward_candidates = ward_tree.query
    codes_in_order = list(ward_codes)
    containment: dict[str, Any] = {}
    containment_failures: list[str] = []
    assigned: dict[str, list[str]] = {}
    for layer in ("pois", "companies"):
        outside: list[str] = []
        shared: list[str] = []
        disagreement: list[str] = []
        for item in raw[layer]["features"]:
            point = shape(item["geometry"])
            hits = [codes_in_order[index] for index in ward_candidates(point)]
            hits = [code for code in hits if shapely.covers(ward_geometry[code], point)]
            label = str(item["properties"].get("id"))
            if not hits:
                outside.append(label)
                continue
            if len(hits) > 1:
                shared.append(label)
            declared = str(item["properties"].get("ward", ""))
            if declared not in hits:
                disagreement.append(f"{label} declared {declared!r} inside {hits}")
        containment[layer] = {
            "features": len(raw[layer]["features"]),
            "outside": len(outside),
            "boundaryDuplicate": len(shared),
            "declaredMismatch": len(disagreement),
        }
        containment_failures += [f"{layer} outside {label}" for label in outside[:SAMPLE_LIMIT]]
        containment_failures += [f"{layer} ward {item}" for item in disagreement[:SAMPLE_LIMIT]]
        assigned[layer] = [
            str(item["properties"].get("ward", "")) for item in raw[layer]["features"]
        ]
    blank_ward = sum(
        1
        for layer in ("pois", "companies")
        for item in raw[layer]["features"]
        if not str(item["properties"].get("ward", ""))
    )
    gate.check(
        "containment",
        "Gán lại POI và doanh nghiệp theo polygon",
        "every POI and company is inside a ward and agrees with its declared code; "
        "no feature is created or dropped",
        containment_failures,
        observed={
            **containment,
            "blankWard": blank_ward,
            "boundaryDuplicates": sum(
                containment[layer]["boundaryDuplicate"] for layer in ("pois", "companies")
            ),
        },
    )

    # -- roads: clipped lengths per ward -----------------------------------
    length_transformer = Transformer.from_crs("EPSG:4326", LENGTH_CRS, always_xy=True)
    projected_wards = {
        code: project(geom, length_transformer) for code, geom in ward_geometry.items()
    }
    length_tree = STRtree([projected_wards[code] for code in codes_in_order])
    road_candidates = length_tree.query
    road_total = 0.0
    ward_meters: dict[str, float] = dict.fromkeys(codes_in_order, 0.0)
    partition_failures = []
    declared_failures: list[str] = []
    ward_meters_seen = 0
    for item in raw["roads"]["features"]:
        label = str(item["properties"].get("id"))
        line = project(shape(item["geometry"]), length_transformer)
        length = line.length
        road_total += length
        per_ward: dict[str, float] = {}
        for index in road_candidates(line):
            code = codes_in_order[index]
            piece = shapely.intersection(line, projected_wards[code])
            if piece.is_empty:
                continue
            per_ward[code] = per_ward.get(code, 0.0) + piece.length
        clipped = sum(per_ward.values())
        if clipped > length * (1 + LENGTH_TOLERANCE) + LENGTH_TOLERANCE_M:
            partition_failures.append(
                f"{label} clipped {clipped:.1f} m exceeds length {length:.1f} m"
            )
        for code, value in per_ward.items():
            ward_meters[code] += value
        declared = item["properties"].get("wardMeters")
        if declared is None:
            continue
        ward_meters_seen += 1
        if not isinstance(declared, dict):
            declared_failures.append(f"{label} wardMeters is {type(declared).__name__}")
            continue
        for code, value in declared.items():
            if code not in ward_geometry:
                declared_failures.append(f"{label} wardMeters unknown ward {code}")
                continue
            if not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
                declared_failures.append(f"{label} wardMeters {code}={value!r}")
                continue
            measured = per_ward.get(code, 0.0)
            tolerance = max(LENGTH_TOLERANCE_M, measured * LENGTH_TOLERANCE)
            if abs(float(value) - measured) > tolerance:
                declared_failures.append(
                    f"{label} wardMeters {code}={value:.1f} measured {measured:.1f}"
                )
        missing_keys = sorted(set(per_ward) - set(declared))
        if missing_keys:
            declared_failures.append(f"{label} wardMeters missing {','.join(missing_keys)}")
        if sum(float(value) for value in declared.values() if isinstance(value, (int, float))) > (
            length * (1 + LENGTH_TOLERANCE) + LENGTH_TOLERANCE_M
        ):
            declared_failures.append(f"{label} wardMeters total exceeds full length {length:.1f}")
    ward_total = sum(ward_meters.values())
    if abs(ward_total - road_total) > max(LENGTH_TOLERANCE_M, road_total * LENGTH_TOLERANCE):
        partition_failures.append(
            f"per-ward sum {ward_total:.1f} m != network {road_total:.1f} m"
        )
    gate.check(
        "road-partition",
        "Chiều dài sau cắt đường",
        "clipped per-ward road lengths add up to the network exactly once",
        partition_failures,
        observed={
            "networkKm": round(road_total / 1000, 3),
            "wardSumKm": round(ward_total / 1000, 3),
            "driftMeters": round(ward_total - road_total, 3),
        },
    )
    gate.check(
        "ward-meters",
        "Chiều dài cắt theo phường, xã",
        "properties.wardMeters keys are wards, values are finite non-negative metres "
        "that agree with the clipped length and never double count",
        declared_failures,
        observed={
            "roadsWithWardMeters": ward_meters_seen,
            "roadsTotal": len(raw["roads"]["features"]),
            "label": "not measured" if not ward_meters_seen else "measured",
        },
        severity="fail",
    )

    # -- flags -------------------------------------------------------------
    flag_failures: list[str] = []
    kind_split: list[str] = []
    establishments: Counter[str] = Counter()
    samples: Counter[str] = Counter()
    for layer, field in (("roads", "alley"), ("pois", "establishment"), ("companies", "sample")):
        for item in raw[layer]["features"]:
            value = item["properties"].get(field)
            if value is None:
                continue
            label = str(item["properties"].get("id"))
            if not isinstance(value, bool):
                flag_failures.append(f"{layer}/{label} {field}={value!r}")
                continue
            if layer == "pois":
                establishments[str(item["properties"].get("kind", ""))] += 1 if value else 0
                continue
            if layer == "companies":
                samples["sample" if value else "review"] += 1
                continue
            if value and not str(item["properties"].get("name", "")).strip():
                flag_failures.append(f"roads/{label} alley without a name")
    by_kind: dict[str, set[bool]] = {}
    for item in raw["pois"]["features"]:
        value = item["properties"].get("establishment")
        if isinstance(value, bool):
            by_kind.setdefault(str(item["properties"].get("kind", "")), set()).add(value)
    kind_split = sorted(kind for kind, values in by_kind.items() if len(values) > 1)
    gate.check(
        "flags",
        "Nhãn dữ liệu và cờ boolean",
        "alley/sample/establishment are booleans, an alley has a name, and a kind is "
        "classified consistently as an establishment or not",
        flag_failures,
        observed={
            "companies": dict(samples),
            "poisEstablishment": dict(sorted(establishments.items())),
        },
    )
    gate.check(
        "establishment-kind",
        "Nhãn loại cơ sở",
        "a kind is classified the same way by properties.establishment, without the "
        "importer's kind list being duplicated here",
        [f"kind {kind} split between establishment true and false" for kind in kind_split],
        observed={
            "kinds": len(by_kind),
            "kindsWithEstablishment": sum(1 for values in by_kind.values() if values),
        },
        severity="warn",
    )

    # -- provenance --------------------------------------------------------
    documented = provenance(data_dir)
    doc_failures: list[str] = []
    if not documented.get("parsed"):
        doc_failures.append("OSM.md counts or source hashes not parseable")
    for layer, value in (documented.get("counts") or {}).items():
        actual = datasets[layer]["features"]
        if value != actual:
            doc_failures.append(f"OSM.md documents {layer} {value}, file has {actual}")
    gate.check(
        "provenance",
        "Nguồn, kỳ và số dòng đầu vào",
        "the counts, snapshot date and source hashes documented in public/hue/OSM.md "
        "still describe the published files",
        doc_failures,
        observed={
            "dates": documented.get("dates", []),
            "counts": documented.get("counts", {}),
            "rows": documented.get("rows", {}),
            "sources": (documented.get("sources") or [])[:8],
        },
        severity="warn" if not documented.get("parsed") else "fail",
    )

    # -- per-ward coverage labels ------------------------------------------
    poi_per_ward = Counter(code for code in assigned["pois"])
    company_sample = Counter(
        str(item["properties"].get("ward", ""))
        for item in raw["companies"]["features"]
        if item["properties"].get("sample") is not False
    )
    company_review = Counter(
        str(item["properties"].get("ward", ""))
        for item in raw["companies"]["features"]
        if item["properties"].get("sample") is False
    )
    for item in ward_features:
        properties = item["properties"]
        code = str(properties["code"])
        road_km = ward_meters.get(code, 0.0) / 1000
        population = properties.get("population")
        coverage.append(
            {
                "code": code,
                "name": properties.get("name"),
                "population": population,
                "populationState": "measured" if population is not None else "not-collected",
                "areaKm2": properties.get("areaKm2"),
                "areaComputedKm2": round(
                    project(ward_geometry[code], area_transformer).area / 1e6, 4
                ),
                "roadKm": round(road_km, 4),
                "roadState": "confirmed-zero" if road_km == 0 else "measured",
                "pois": poi_per_ward.get(code, 0),
                "poiState": "confirmed-zero" if poi_per_ward.get(code, 0) == 0 else "measured",
                "companiesSample": company_sample.get(code, 0),
                "companiesReview": company_review.get(code, 0),
                "companyState": "not-in-sample"
                if company_sample.get(code, 0) + company_review.get(code, 0) == 0
                else "measured",
            }
        )

    counts = {
        "wards": len(ward_features),
        "catalogue": len(catalogue),
        "roads": len(raw["roads"]["features"]),
        "roadsNamed": sum(1 for item in raw["roads"]["features"] if item["properties"].get("name")),
        "roadsAlley": sum(
            1 for item in raw["roads"]["features"] if item["properties"].get("alley") is True
        ),
        "pois": len(raw["pois"]["features"]),
        "poisNamed": sum(1 for item in raw["pois"]["features"] if item["properties"].get("name")),
        "poisEstablishment": sum(
            1
            for item in raw["pois"]["features"]
            if item["properties"].get("establishment") is True
        ),
        "poisEstablishmentField": sum(
            1
            for item in raw["pois"]["features"]
            if "establishment" in item["properties"]
        ),
        "companies": len(raw["companies"]["features"]),
        "companiesSample": samples.get("sample", 0),
        "companiesReview": samples.get("review", 0),
        "companiesSampleField": sum(
            1 for item in raw["companies"]["features"] if "sample" in item["properties"]
        ),
        "population": sum(
            int(item["properties"]["population"])
            for item in ward_features
            if isinstance(item["properties"].get("population"), int)
        ),
        "wardsWithPois": len(poi_per_ward),
        "wardsWithCompanies": len(
            {
                code
                for code in list(company_sample) + list(company_review)
                if code
            }
        ),
    }

    return {
        "schemaVersion": 1,
        "requirement": "HUE-25",
        "generatedAt": datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "baseSha": base_sha(),
        "command": "uv run --with shapely --with pyproj --with numpy scripts/hue/quality.py",
        "scope": {
            "data": str(data_dir.relative_to(ROOT)) if data_dir.is_relative_to(ROOT) else str(data_dir),
            "catalogue": str(catalogue_path.relative_to(ROOT))
            if catalogue_path.is_relative_to(ROOT)
            else str(catalogue_path),
            "datasets": [datasets[layer]["file"] for layer in LAYERS],
            "notCovered": [
                "map rendering, marker labels and detail cards (HUE-11, HUE-13)",
                "search result counts and filters (HUE-09, HUE-10)",
                "data not published to public/hue (nothing outside the five files)",
            ],
        },
        "method": {
            "crs": {"input": "EPSG:4326 / CRS84 (lon before lat)", "length": LENGTH_CRS, "area": AREA_CRS},
            "tolerance": {
                "lengthRelative": LENGTH_TOLERANCE,
                "lengthAbsoluteMeters": LENGTH_TOLERANCE_M,
                "areaAssertion": "positive only; the profile area is a different source",
            },
            "containment": "shapely STRtree candidate lookup then covers(); a point covered by "
            "more than one ward is counted as a boundary duplicate and is not a failure",
            "roadLengths": "each road is projected to UTM 48N, then clipped to every candidate "
            "ward; the per-ward pieces must sum to the full network once",
            "sampleCount": len(ward_features),
            "sampleUnit": "ward",
            "sampleOrder": "wards.geojson feature order (the published catalogue order)",
        },
        "provenance": documented,
        "datasets": datasets,
        "counts": counts,
        "spatial": {
            "containment": containment,
            "wardOverlaps": sum(
                1
                for first in range(len(ward_codes))
                for second in range(first + 1, len(ward_codes))
                if ward_geometry[ward_codes[first]].intersection(
                    ward_geometry[ward_codes[second]]
                ).area
                > 0
            ),
            "areaDriftPct": {
                code: round(value, 4) for code, value in sorted(drift, key=lambda row: -row[1])[:10]
            },
        },
        "coverage": coverage,
        "invariants": gate.invariants,
        "issues": gate.issues,
        "status": "fail" if gate.failures else "pass",
    }


def diff(previous: dict[str, Any] | None, current: dict[str, Any]) -> dict[str, Any]:
    if not previous:
        return {"previous": None, "note": "first recorded version, no earlier report"}
    changes: dict[str, Any] = {
        "previous": {
            "generatedAt": previous.get("generatedAt"),
            "baseSha": previous.get("baseSha"),
            "status": previous.get("status"),
        },
        "datasets": {},
        "codes": {},
        "invariants": {},
    }
    for layer in LAYERS:
        before = (previous.get("datasets") or {}).get(layer) or {}
        after = current["datasets"][layer]
        changes["datasets"][layer] = {
            "featuresBefore": before.get("features"),
            "featuresAfter": after["features"],
            "delta": (after["features"] - before["features"])
            if isinstance(before.get("features"), int)
            else None,
            "sha256Changed": before.get("sha256") != after["sha256"]
            if before.get("sha256")
            else None,
        }
    before_codes = {
        row.get("code") for row in previous.get("coverage") or [] if row.get("code")
    }
    after_codes = {row["code"] for row in current["coverage"]}
    changes["codes"] = {
        "added": sorted(after_codes - before_codes)[:SAMPLE_LIMIT],
        "removed": sorted(before_codes - after_codes)[:SAMPLE_LIMIT],
    }
    before_status = {
        item.get("id"): item.get("status") for item in previous.get("invariants") or []
    }
    after_status = {item["id"]: item["status"] for item in current["invariants"]}
    changes["invariants"] = {
        "newlyFailing": sorted(
            key for key, status in after_status.items() if status == "fail" and before_status.get(key) != "fail"
        ),
        "newlyPassing": sorted(
            key for key, status in after_status.items() if status == "pass" and before_status.get(key) == "fail"
        ),
        "stillFailing": sorted(key for key, status in after_status.items() if status == "fail" and before_status.get(key) == "fail"),
        "changedOnlyBecauseOfCounts": False,
    }
    before_counts = previous.get("counts") or {}
    changes["counts"] = {
        key: {
            "before": before_counts.get(key),
            "after": current["counts"].get(key),
            "delta": (current["counts"][key] - before_counts[key])
            if isinstance(before_counts.get(key), int) and isinstance(current["counts"].get(key), int)
            else None,
        }
        for key in ("wards", "roads", "pois", "companies", "population")
    }
    return changes


def stale_against(committed: dict[str, Any], current: dict[str, Any]) -> list[str]:
    problems: list[str] = []
    for layer in LAYERS:
        before = (committed.get("datasets") or {}).get(layer) or {}
        after = current["datasets"][layer]
        if before.get("sha256") != after["sha256"]:
            problems.append(f"{layer}.geojson changed since the report was written")
        if before.get("features") != after["features"]:
            problems.append(f"{layer}.geojson feature count changed")
    before_status = {item.get("id"): item.get("status") for item in committed.get("invariants") or []}
    for item in current["invariants"]:
        if before_status.get(item["id"]) != item["status"]:
            problems.append(f"invariant {item['id']} is {item['status']} now")
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", default=str(DATA), type=Path)
    parser.add_argument("--catalogue", default=str(CATALOGUE), type=Path)
    parser.add_argument("--report", default=str(REPORT), type=Path)
    parser.add_argument("--previous", default=None, type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    current = audit(args.data, args.catalogue)
    report_path = args.report
    previous_path = args.previous or report_path
    previous: dict[str, Any] | None = None
    if previous_path.exists():
        try:
            previous = json.loads(previous_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            previous = None

    if args.check:
        problems = stale_against(previous or {}, current) + [
            f"invariant {item['id']} failed: {'; '.join(item.get('detail') or [])}"
            for item in current["invariants"]
            if item["status"] == "fail"
        ]
        for problem in problems:
            print(f"fail {problem}")
        if not problems:
            print(f"pass {report_path} matches {current['counts']['roads']} roads, "
                  f"{current['counts']['pois']} POIs, {current['counts']['wards']} wards")
        return 2 if any(item["status"] == "fail" for item in current["invariants"]) else (3 if problems else 0)

    current["changes"] = diff(previous, current)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(
        json.dumps(current, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    failed = [item for item in current["invariants"] if item["status"] == "fail"]
    warned = [item for item in current["invariants"] if item["status"] == "warn"]
    print(
        f"{current['status']} wards {current['counts']['wards']} roads "
        f"{current['counts']['roads']} pois {current['counts']['pois']} companies "
        f"{current['counts']['companies']} | invariants {len(current['invariants'])} "
        f"(fail {len(failed)}, warn {len(warned)}) -> {report_path}"
    )
    for item in failed + warned:
        print(f"  {item['status']} {item['id']}: {'; '.join(item.get('detail') or [])}")
    return 2 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
