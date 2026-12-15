#!/usr/bin/env python3
"""Standalone, no-network preview page for GIS Huế layer 191 points.

`build_preview(features, wards_path)` returns one self-contained HTML document:
ward outlines, the imported points, a search box, zoom/pan and a detail panel,
with VI/EN interface text. Nothing is fetched at runtime — the points and the
decimated ward rings are embedded as JSON, dynamic text is written with
`textContent`, and a Content-Security-Policy of `default-src 'none'` blocks any
network or injected resource.

The page is meant to be opened from disk by the operator, next to
`points.geojson` and `report.json`. It is never written under `public/`.

Usage (standalone regeneration):
    python3 scripts/hue/gis191_preview.py --points /tmp/hue191-out/points.geojson \
        --wards public/hue/wards.geojson --out /tmp/hue191-out/preview.html
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
# ~44 m: enough to keep ward shapes readable while the embedded page stays small.
TOLERANCE = 0.0004
POINT_FIELDS = (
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


def read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise SystemExit(f"cannot read {path}: {error}") from error


def clean(value: Any, limit: int = 300) -> str:
    """One-line source text: valid UTF-8, no lone surrogates, bounded length."""
    if value is None:
        return ""
    text = value if isinstance(value, str) else str(value)
    text = text.encode("utf-8", "replace").decode("utf-8")
    text = " ".join(text.split())
    return text[:limit]


def decimate(ring: list[Any], tolerance: float = TOLERANCE) -> list[list[float]]:
    """Keep the shape, drop points closer than `tolerance` to the last kept one."""
    kept: list[list[float]] = []
    for position in ring:
        try:
            lon, lat = float(position[0]), float(position[1])
        except (TypeError, ValueError, IndexError):
            continue
        if not (math.isfinite(lon) and math.isfinite(lat)):
            continue
        if not kept:
            kept.append([round(lon, 6), round(lat, 6)])
            continue
        last = kept[-1]
        if abs(lon - last[0]) + abs(lat - last[1]) >= tolerance:
            kept.append([round(lon, 6), round(lat, 6)])
    if len(kept) < 3:
        return []
    if kept[0] != kept[-1]:
        kept.append(list(kept[0]))
    return kept


def ward_shapes(path: Path) -> list[dict[str, Any]]:
    collection = read_json(path)
    wards: list[dict[str, Any]] = []
    for item in collection.get("features") or []:
        properties = item.get("properties") or {}
        geometry = item.get("geometry") or {}
        kind = geometry.get("type")
        coordinates = geometry.get("coordinates") or []
        if kind == "Polygon":
            polygons = [coordinates]
        elif kind == "MultiPolygon":
            polygons = coordinates
        else:
            continue
        rings: list[list[list[list[float]]]] = []
        for polygon in polygons:
            polygon_rings = [decimate(ring) for ring in polygon]
            polygon_rings = [ring for ring in polygon_rings if ring]
            if polygon_rings:
                rings.append(polygon_rings)
        if not rings:
            continue
        wards.append(
            {
                "code": clean(properties.get("code"), 20),
                "name": clean(properties.get("name")),
                "polygons": rings,
            }
        )
    wards.sort(key=lambda ward: ward["code"])
    if not wards:
        raise SystemExit(f"no ward polygons in {path}")
    return wards


def point_rows(features: list[dict[str, Any]]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for feature in features:
        geometry = feature.get("geometry") or {}
        if geometry.get("type") != "Point":
            continue
        coordinates = geometry.get("coordinates") or []
        if not isinstance(coordinates, list) or len(coordinates) != 2:
            continue
        lon, lat = coordinates
        if isinstance(lon, bool) or isinstance(lat, bool):
            continue
        if not isinstance(lon, (int, float)) or not isinstance(lat, (int, float)):
            continue
        lon, lat = float(lon), float(lat)
        if not (math.isfinite(lon) and math.isfinite(lat)):
            continue
        properties = feature.get("properties") or {}
        row = {
            key: (properties[key] if isinstance(properties[key], bool) else clean(properties[key]))
            for key in POINT_FIELDS
            if key in properties
        }
        row["lon"] = round(lon, 6)
        row["lat"] = round(lat, 6)
        rows.append(row)
    rows.sort(
        key=lambda row: (
            str(row.get("ward") or ""),
            str(row.get("name") or ""),
            str(row.get("id") or ""),
        )
    )
    return rows


def bounds(
    wards: list[dict[str, Any]], rows: list[dict[str, Any]]
) -> list[float]:
    lons = [row["lon"] for row in rows]
    lats = [row["lat"] for row in rows]
    for ward in wards:
        for polygon in ward["polygons"]:
            for ring in polygon:
                for lon, lat in ring:
                    lons.append(lon)
                    lats.append(lat)
    if not lons:
        return [107.0, 15.9, 108.3, 16.8]
    return [min(lons), min(lats), max(lons), max(lats)]


def embed(data: dict[str, Any]) -> str:
    """JSON safe to place inside a <script> block."""
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    return (
        text.replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def build_preview(features: list[dict[str, Any]], wards_path: Path) -> str:
    wards = ward_shapes(wards_path)
    rows = point_rows(features)
    payload = embed(
        {
            "bounds": bounds(wards, rows),
            "wards": wards,
            "points": rows,
        }
    )
    return TEMPLATE.replace("__DATA__", payload)


TEMPLATE = """<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>Huế GIS 191 — xem trước / preview</title>
<style>
:root { color-scheme: light dark; --fg:#1f2933; --muted:#5c6b7a; --bg:#f7f8fa; --card:#fff; --line:#d9e0e8; --accent:#0b6bcb; --ward:#9fb3c8; }
@media (prefers-color-scheme: dark) { :root { --fg:#e6edf3; --muted:#9aa7b4; --bg:#0f141a; --card:#151c24; --line:#263140; --accent:#5aa9f0; --ward:#3b4b5e; } }
* { box-sizing: border-box; }
body { margin:0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background:var(--bg); color:var(--fg); }
header { display:flex; flex-wrap:wrap; gap:12px; align-items:flex-end; justify-content:space-between; padding:14px 18px; background:var(--card); border-bottom:1px solid var(--line); }
h1 { font-size:1.05rem; margin:0 0 4px; }
h2 { font-size:.95rem; margin:0 0 10px; }
.subtle { margin:0; color:var(--muted); font-size:.85rem; }
.controls { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
input[type=search] { min-width:240px; padding:7px 10px; border:1px solid var(--line); border-radius:8px; background:var(--bg); color:var(--fg); }
button { padding:6px 10px; border:1px solid var(--line); border-radius:8px; background:var(--card); color:var(--fg); cursor:pointer; }
button.active { border-color:var(--accent); color:var(--accent); }
.lang, .zoom { display:flex; gap:6px; }
main { display:flex; gap:14px; padding:14px 18px; align-items:flex-start; flex-wrap:wrap; }
.mapwrap { flex:1 1 640px; min-width:320px; }
#map { width:100%; height:min(72vh, 760px); background:var(--card); border:1px solid var(--line); border-radius:12px; touch-action:none; user-select:none; cursor:grab; }
#map:active { cursor:grabbing; }
.ward { fill:var(--ward); fill-opacity:.16; stroke:var(--muted); stroke-width:.8; vector-effect:non-scaling-stroke; }
.ward-label { fill:var(--fg); font-size:9px; paint-order:stroke; stroke:var(--card); stroke-width:2.5px; pointer-events:none; }
.point { fill:var(--accent); fill-opacity:.78; stroke:none; cursor:pointer; }
.point:hover, .point:focus { fill:#e8590c; outline:none; r:5; }
.point.selected { fill:#e8590c; stroke:var(--fg); stroke-width:1; r:5.5; }
.hint { color:var(--muted); font-size:.8rem; margin:8px 2px 0; }
#empty { color:var(--muted); font-size:.85rem; }
aside { flex:0 1 330px; background:var(--card); border:1px solid var(--line); border-radius:12px; padding:14px; min-width:260px; }
dl { display:grid; grid-template-columns:auto 1fr; gap:6px 12px; margin:0; font-size:.85rem; }
dt { color:var(--muted); }
dd { margin:0; word-break:break-word; }
@media (max-width:720px) { aside { flex:1 1 100%; } }
</style>
</head>
<body>
<header>
  <div>
    <h1 data-i18n="title">Xem trước điểm GIS Huế — lớp 191</h1>
    <p class="subtle"><span data-i18n="shown">Đang hiển thị</span> <strong id="shown">0</strong> / <strong id="total">0</strong> <span data-i18n="points">điểm</span></p>
  </div>
  <div class="controls">
    <input id="search" type="search" autocomplete="off" placeholder="Tìm theo tên, mã, địa chỉ, phường…" aria-label="Tìm kiếm">
    <div class="lang" role="group" aria-label="Ngôn ngữ / Language">
      <button type="button" data-lang="vi" class="active">VI</button>
      <button type="button" data-lang="en">EN</button>
    </div>
    <div class="zoom" role="group" aria-label="Thu phóng / Zoom">
      <button type="button" id="zoom-in" data-i18n="zoomIn">Phóng to</button>
      <button type="button" id="zoom-out" data-i18n="zoomOut">Thu nhỏ</button>
      <button type="button" id="reset" data-i18n="reset">Đặt lại</button>
    </div>
  </div>
</header>
<main>
  <div class="mapwrap">
    <svg id="map" viewBox="0 0 1000 760" role="img" aria-label="Bản đồ điểm doanh nghiệp và ranh giới phường, xã">
      <g id="viewport">
        <g id="wards"></g>
        <g id="labels"></g>
        <g id="points"></g>
      </g>
    </svg>
    <p id="empty" hidden data-i18n="empty">Không có điểm khớp tìm kiếm.</p>
    <p class="hint" data-i18n="hint">Kéo để di chuyển, lăn chuột để thu phóng, bấm vào điểm để xem chi tiết.</p>
  </div>
  <aside id="detail" aria-live="polite">
    <h2 data-i18n="detail">Chi tiết điểm</h2>
    <p id="detail-empty" data-i18n="detailEmpty">Chưa chọn điểm nào.</p>
    <dl id="detail-fields" hidden>
      <dt data-i18n="name">Tên</dt><dd data-field="name"></dd>
      <dt data-i18n="kind">Ngành</dt><dd data-field="kind"></dd>
      <dt data-i18n="legalForm">Loại hình</dt><dd data-field="legalForm"></dd>
      <dt data-i18n="ward">Phường, xã</dt><dd data-field="ward"></dd>
      <dt data-i18n="address">Địa chỉ</dt><dd data-field="address"></dd>
      <dt data-i18n="enterpriseCode">Mã doanh nghiệp</dt><dd data-field="enterpriseCode"></dd>
      <dt data-i18n="verification">Xác minh</dt><dd data-field="verification"></dd>
      <dt data-i18n="branch">Chi nhánh (nguồn khai báo)</dt><dd data-field="branch"></dd>
      <dt data-i18n="candidate">Ứng viên chi nhánh (cùng mã, khác tọa độ)</dt><dd data-field="candidate"></dd>
      <dt data-i18n="coordinates">Tọa độ</dt><dd data-field="coordinates"></dd>
      <dt data-i18n="source">Nguồn</dt><dd data-field="source"></dd>
      <dt data-i18n="sourceDate">Ngày nguồn</dt><dd data-field="sourceDate"></dd>
      <dt data-i18n="sourceUrl">URL nguồn</dt><dd data-field="sourceUrl"></dd>
    </dl>
  </aside>
</main>
<script>
const DATA = __DATA__;
const TEXT = {
  vi: {
    title: "Xem trước điểm GIS Huế — lớp 191",
    shown: "Đang hiển thị", points: "điểm",
    search: "Tìm theo tên, mã, địa chỉ, phường…",
    empty: "Không có điểm khớp tìm kiếm.",
    hint: "Kéo để di chuyển, lăn chuột để thu phóng, bấm vào điểm để xem chi tiết.",
    detail: "Chi tiết điểm", detailEmpty: "Chưa chọn điểm nào.",
    name: "Tên", kind: "Ngành", legalForm: "Loại hình", ward: "Phường, xã",
    address: "Địa chỉ", enterpriseCode: "Mã doanh nghiệp", verification: "Xác minh",
    branch: "Chi nhánh (nguồn khai báo)",
    candidate: "Ứng viên chi nhánh (cùng mã, khác tọa độ)",
    coordinates: "Tọa độ", source: "Nguồn", sourceDate: "Ngày nguồn",
    sourceUrl: "URL nguồn", zoomIn: "Phóng to", zoomOut: "Thu nhỏ", reset: "Đặt lại",
    yes: "Có", no: "Không", blank: "—"
  },
  en: {
    title: "Huế GIS 191 point preview",
    shown: "Showing", points: "points",
    search: "Search name, code, address, ward…",
    empty: "No point matches this search.",
    hint: "Drag to pan, scroll to zoom, click a point for details.",
    detail: "Point details", detailEmpty: "No point selected.",
    name: "Name", kind: "Industry", legalForm: "Legal form", ward: "Ward",
    address: "Address", enterpriseCode: "Enterprise code", verification: "Verification",
    branch: "Branch (source-declared)",
    candidate: "Branch candidate (same code, different coordinates)",
    coordinates: "Coordinates", source: "Source", sourceDate: "Source date",
    sourceUrl: "Source URL", zoomIn: "Zoom in", zoomOut: "Zoom out", reset: "Reset",
    yes: "Yes", no: "No", blank: "—"
  }
};
const WIDTH = 1000, HEIGHT = 760, PAD = 28, SVGNS = "http://www.w3.org/2000/svg";
const RAD = Math.PI / 180;
const node = (name, attrs = {}) => {
  const element = document.createElementNS(SVGNS, name);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  return element;
};
const normalize = (value) => (value || "").normalize("NFD")
  .replace(/[\\u0300-\\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const merc = (lon, lat) => [lon * RAD, -Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2))];
const bounds = Array.isArray(DATA.bounds) && DATA.bounds.length === 4 ? DATA.bounds : [107, 15.9, 108.3, 16.8];
const [x0, y0] = merc(bounds[0], bounds[3]);
const [x1, y1] = merc(bounds[2], bounds[1]);
const spanX = Math.max(x1 - x0, 1e-6), spanY = Math.max(y1 - y0, 1e-6);
const scale = Math.min((WIDTH - 2 * PAD) / spanX, (HEIGHT - 2 * PAD) / spanY);
const project = (lon, lat) => {
  const [x, y] = merc(lon, lat);
  return [PAD + (x - x0) * scale, PAD + (y - y0) * scale];
};
const wardLayer = document.getElementById("wards");
const labelLayer = document.getElementById("labels");
const pointLayer = document.getElementById("points");
const wardLabels = new Map();
for (const ward of DATA.wards || []) {
  const parts = [];
  for (const polygon of ward.polygons || []) {
    for (const ring of polygon || []) {
      if (!Array.isArray(ring) || ring.length < 3) continue;
      const points = ring.map((position) => {
        const [x, y] = project(Number(position[0]), Number(position[1]));
        return `${x.toFixed(2)} ${y.toFixed(2)}`;
      });
      parts.push(`M${points.join("L")}Z`);
    }
  }
  const path = node("path", { d: parts.join(" "), class: "ward", "fill-rule": "evenodd" });
  wardLayer.appendChild(path);
  const first = ward.polygons && ward.polygons[0] && ward.polygons[0][0];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const position of first || []) {
    const [x, y] = project(Number(position[0]), Number(position[1]));
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const label = node("text", {
    x: Number.isFinite(minX) ? (minX + maxX) / 2 : WIDTH / 2,
    y: Number.isFinite(minY) ? (minY + maxY) / 2 : HEIGHT / 2,
    class: "ward-label", "text-anchor": "middle"
  });
  label.textContent = ward.name || ward.code || "";
  labelLayer.appendChild(label);
  wardLabels.set(String(ward.code || ""), { label, name: ward.name || ward.code || "" });
}
const entries = [];
for (const row of DATA.points || []) {
  if (!Number.isFinite(row.lon) || !Number.isFinite(row.lat)) continue;
  const [cx, cy] = project(row.lon, row.lat);
  const circle = node("circle", { cx, cy, r: 3.2, class: "point", tabindex: "0" });
  circle.setAttribute("role", "button");
  circle.setAttribute("aria-label", row.name || row.id || "");
  const title = node("title");
  title.textContent = `${row.name || ""} — ${row.address || ""}`;
  circle.appendChild(title);
  circle.addEventListener("click", (event) => { event.stopPropagation(); select(row); });
  circle.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(row); }
  });
  pointLayer.appendChild(circle);
  const haystack = normalize([row.name, row.address, row.enterpriseCode, row.ward,
    row.kind, row.legalForm, row.id].filter(Boolean).join(" "));
  entries.push({ row, circle, haystack, ward: String(row.ward || "") });
}
const svg = document.getElementById("map");
const viewport = document.getElementById("viewport");
const searchInput = document.getElementById("search");
const shownOutput = document.getElementById("shown");
const totalOutput = document.getElementById("total");
const empty = document.getElementById("empty");
const detailFields = document.getElementById("detail-fields");
const detailEmpty = document.getElementById("detail-empty");
const camera = { k: 1, tx: 0, ty: 0 };
let language = "vi";
let selectedRow = null;
function blank(value) {
  return value === null || value === undefined || value === "" ? TEXT[language].blank : String(value);
}
function detailValue(row, key) {
  if (key === "coordinates") return `${row.lon.toFixed(6)}, ${row.lat.toFixed(6)}`;
  if (key === "branch" || key === "candidate") {
    const value = key === "branch" ? row.branch : row.branchCandidate;
    return value === true ? TEXT[language].yes : TEXT[language].no;
  }
  return blank(row[key]);
}
function select(row) {
  selectedRow = row;
  detailEmpty.hidden = true;
  detailFields.hidden = false;
  for (const cell of detailFields.querySelectorAll("[data-field]")) {
    cell.textContent = detailValue(row, cell.dataset.field);
  }
  for (const entry of entries) entry.circle.classList.toggle("selected", entry.row === row);
}
function applyFilter() {
  const query = normalize(searchInput.value.trim());
  let shown = 0;
  const counts = new Map();
  for (const entry of entries) {
    const match = !query || entry.haystack.includes(query);
    entry.circle.style.display = match ? "" : "none";
    if (match) {
      shown += 1;
      counts.set(entry.ward, (counts.get(entry.ward) || 0) + 1);
    }
  }
  for (const [code, entry] of wardLabels) {
    entry.label.textContent = `${entry.name} (${counts.get(code) || 0})`;
  }
  shownOutput.textContent = String(shown);
  empty.hidden = shown !== 0;
}
function applyText() {
  document.documentElement.lang = language;
  for (const element of document.querySelectorAll("[data-i18n]")) {
    const text = TEXT[language][element.dataset.i18n];
    if (text) element.textContent = text;
  }
  searchInput.placeholder = TEXT[language].search;
  searchInput.setAttribute("aria-label", TEXT[language].search);
  for (const button of document.querySelectorAll("[data-lang]")) {
    button.classList.toggle("active", button.dataset.lang === language);
  }
  if (selectedRow) select(selectedRow);
  applyFilter();
}
function applyCamera() {
  viewport.setAttribute("transform",
    `translate(${camera.tx} ${camera.ty}) scale(${camera.k})`);
}
function zoomAt(px, py, factor) {
  const k = Math.min(40, Math.max(0.5, camera.k * factor));
  const ratio = k / camera.k;
  camera.tx = px - (px - camera.tx) * ratio;
  camera.ty = py - (py - camera.ty) * ratio;
  camera.k = k;
  applyCamera();
}
function clientPoint(event) {
  const rect = svg.getBoundingClientRect();
  return [
    ((event.clientX - rect.left) / Math.max(rect.width, 1)) * WIDTH,
    ((event.clientY - rect.top) / Math.max(rect.height, 1)) * HEIGHT
  ];
}
svg.addEventListener("wheel", (event) => {
  event.preventDefault();
  const [x, y] = clientPoint(event);
  zoomAt(x, y, event.deltaY < 0 ? 1.15 : 1 / 1.15);
}, { passive: false });
let drag = null;
svg.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  if (event.target instanceof Element && event.target.closest(".point")) return;
  drag = { x: event.clientX, y: event.clientY, tx: camera.tx, ty: camera.ty, id: event.pointerId };
  svg.setPointerCapture(event.pointerId);
});
svg.addEventListener("pointermove", (event) => {
  if (!drag || event.pointerId !== drag.id) return;
  const rect = svg.getBoundingClientRect();
  camera.tx = drag.tx + ((event.clientX - drag.x) / Math.max(rect.width, 1)) * WIDTH;
  camera.ty = drag.ty + ((event.clientY - drag.y) / Math.max(rect.height, 1)) * HEIGHT;
  applyCamera();
});
const endDrag = (event) => {
  if (!drag || (event.pointerId !== undefined && event.pointerId !== drag.id)) return;
  drag = null;
};
svg.addEventListener("pointerup", endDrag);
svg.addEventListener("pointercancel", endDrag);
document.getElementById("zoom-in").addEventListener("click", () => zoomAt(WIDTH / 2, HEIGHT / 2, 1.3));
document.getElementById("zoom-out").addEventListener("click", () => zoomAt(WIDTH / 2, HEIGHT / 2, 1 / 1.3));
document.getElementById("reset").addEventListener("click", () => {
  camera.k = 1; camera.tx = 0; camera.ty = 0;
  applyCamera();
  searchInput.value = "";
  applyFilter();
});
for (const button of document.querySelectorAll("[data-lang]")) {
  button.addEventListener("click", () => {
    language = button.dataset.lang === "en" ? "en" : "vi";
    applyText();
  });
}
searchInput.addEventListener("input", applyFilter);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") { searchInput.value = ""; applyFilter(); }
});
totalOutput.textContent = String(entries.length);
applyCamera();
applyText();
</script>
</body>
</html>
"""


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--points", type=Path, required=True)
    parser.add_argument("--wards", type=Path, default=ROOT / "public/hue/wards.geojson")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    collection = read_json(args.points)
    features = collection.get("features") if isinstance(collection, dict) else None
    if not isinstance(features, list):
        raise SystemExit(f"{args.points} has no features list")
    html = build_preview(features, args.wards)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(html, encoding="utf-8")
    print(f"preview {len(features)} points -> {args.out}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
