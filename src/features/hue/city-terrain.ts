import { AttributionControl, type Map as LibreMap } from "maplibre-gl";
import type { WemapMap } from "./wemap-map";

const source = "hue-regional-dem";

/** Attach after style load, on the MapLibre 3D engine only. */
export function attachCityTerrain(map: WemapMap): () => void {
	// SAFETY: the caller checks the engine; loadSdk erases MapLibre to WemapMap.
	const libre = map as unknown as LibreMap;
	const credit = new AttributionControl({
		compact: true,
		customAttribution: "Mapzen · SRTM/GMTED2010 courtesy of USGS · ETOPO1 NOAA",
	});
	let active = false;
	function disable() {
		if (!active) return;
		active = false;
		if (libre.getTerrain()?.source === source) libre.setTerrain(null);
		libre.removeControl(credit);
	}
	function sync() {
		const zoom = libre.getZoom();
		if (zoom < 9 || zoom >= 12) return disable();
		if (active || libre.getTerrain()) return;
		if (!libre.getSource(source)) {
			libre.addSource(source, {
				type: "raster-dem",
				encoding: "terrarium",
				tiles: ["/hue-dem/{z}/{x}/{y}.png"],
				tileSize: 256,
				minzoom: 9,
				maxzoom: 9,
				// Inset bounds avoid rounding into an unpackaged tile.
				bounds: [106.876, 15.285, 108.984, 17.308],
			});
		}
		active = true;
		libre.addControl(credit, "bottom-right");
		libre.setTerrain({ source, exaggeration: 1 });
	}
	libre.on("zoom", sync);
	sync();
	return () => {
		libre.off("zoom", sync);
		disable();
		if (libre.getSource(source)) libre.removeSource(source);
	};
}
