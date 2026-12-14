"""Recompute the 2025 GHSL urban population share from downloaded tiles and public commune features."""
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.windows import Window
from pyproj import Transformer
from shapely.geometry import shape, Point, box
from shapely import transform
from shapely import make_valid

def calculate(folder, boundaries):
    root = Path("data/communes")
    profiles = json.loads((root / "profiles.json").read_text())
    project = Transformer.from_crs("EPSG:4326", "ESRI:54009", always_xy=True)
    tiles = []
    for path in folder.glob("GHS_POP_E2025_GLOBE_R2023A_54009_100_V1_0_*.tif"):
        pop = rasterio.open(path)
        smod = rasterio.open(folder / path.name.replace("POP", "SMOD").replace("_100_", "_1000_"))
        assert pop.bounds == smod.bounds and pop.crs == smod.crs == project.target_crs
        tiles.append((box(*pop.bounds), pop, smod.read(1)))
    result = {}
    missing = []
    with rasterio.Env(GDAL_CACHEMAX=32000000):
        for province, units in profiles.items():
            result[province] = {}
            for code, row in units.items():
                source = row.get("sourceCode", code)
                feature = json.loads((boundaries / (source + ".geo")).read_text(encoding="utf8"))
                geom = make_valid(shape(feature["geometry"]))
                assert geom.covers(Point(row["longitude"], row["latitude"])), code
                polygon = transform(geom, project.transform, interleaved=False)
                total = urban = unknown = 0
                remaining = polygon
                for bounds, pop, classes in tiles:
                    if not polygon.intersects(bounds):
                        continue
                    remaining = remaining.difference(bounds)
                    part = polygon.intersection(bounds)
                    if part.area == 0:
                        continue
                    window = pop.window(*part.bounds)
                    c, r = int(max(0, window.col_off)), int(max(0, window.row_off))
                    w = min(pop.width - c, int(window.width) + 2)
                    h = min(pop.height - r, int(window.height) + 2)
                    win = Window(c, r, w, h)
                    mask = geometry_mask([part], (h,w), pop.window_transform(win), invert=True)
                    y,x = np.where(mask)
                    weights = pop.read(1, window=win)[y,x].astype(float)
                    weights[weights < 0] = 0
                    labels = classes[(y+r)//10, (x+c)//10]
                    total += weights.sum()
                    urban += weights[np.isin(labels, [21,22,23,30])].sum()
                    unknown += weights[~np.isin(labels, [10,11,12,13,21,22,23,30])].sum()
                if remaining.area > 1 or total < 1 or unknown > total * .01 or not row["population"]:
                    missing.append((code,round(remaining.area),round(total),round(unknown)))
                    continue
                result[province][code] = round(100 * urban / (total-unknown), 1)
            print(province,len(result[province]),flush=True)
    print("Excluded",len(missing),missing[:20], "Long Bien",result["01"].get("00145"))
    if len(missing)>30:
        raise ValueError("Check tile coverage")
    (folder/"urban.json").write_text(json.dumps(result,indent=2,sort_keys=True)+"\n",newline="\n")
    (folder/"excluded.json").write_text(json.dumps(missing))

if __name__ == "__main__":
    calculate(Path(sys.argv[1]),Path(sys.argv[2]))
