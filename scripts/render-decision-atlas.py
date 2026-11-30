"""Render the decision page's atlas from the checked-in COD-AB boundaries."""

import gzip
import json
from math import cos, radians
from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data/sprint1/province-boundaries.json.gz"
DESTINATION = ROOT / "src/features/decision/assets/vietnam-provinces.webp"
WIDTH, HEIGHT = 1080, 760
WEST, EAST = 96, 124
SOUTH, NORTH = 5, 24.75
LONGITUDE_SCALE = cos(radians((SOUTH + NORTH) / 2))
SCALE = min(WIDTH / ((EAST - WEST) * LONGITUDE_SCALE), HEIGHT / (NORTH - SOUTH))


def project(coordinate):
    longitude, latitude = coordinate
    return (
        (longitude - (WEST + EAST) / 2) * LONGITUDE_SCALE * SCALE + WIDTH / 2,
        ((SOUTH + NORTH) / 2 - latitude) * SCALE + HEIGHT / 2,
    )


def main():
    with gzip.open(SOURCE, "rt", encoding="utf-8") as source:
        features = json.load(source)["features"]

    image = Image.new("RGBA", (WIDTH, HEIGHT))
    grid = ImageDraw.Draw(image)
    for longitude in range(98, 124, 2):
        grid.line([project((longitude, SOUTH)), project((longitude, NORTH))], "#91c7d62d")
    for latitude in range(6, 25, 2):
        grid.line([project((WEST, latitude)), project((EAST, latitude))], "#91c7d62d")

    land = Image.new("RGBA", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(land)
    for feature in features:
        geometry = feature["geometry"]
        polygons = geometry["coordinates"]
        if geometry["type"] == "Polygon":
            polygons = [polygons]
        for exterior, *holes in polygons:
            draw.polygon(
                [project(point) for point in exterior],
                fill="#346670",
                outline="#99d8d1",
                width=2,
            )
            for hole in holes:
                draw.polygon([project(point) for point in hole], fill="#00000000")

    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    Image.alpha_composite(image, land).save(DESTINATION, "WEBP", quality=87)


if __name__ == "__main__":
    main()
