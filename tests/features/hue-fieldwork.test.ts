import { expect, test } from "bun:test";
import {
	fieldGeometry,
	readStops,
	resolveStops,
	stopIds,
} from "../../src/features/hue/fieldwork";
import type { Selection } from "../../src/features/hue/model";

const place: Selection = {
	dataset: "pois",
	feature: {
		type: "Feature",
		properties: { id: "node/4", name: "A" },
		geometry: { type: "Point", coordinates: [107, 16] },
	},
};

test("a local passport stores unique public references, not coordinates or feedback", () => {
	const stops = stopIds([place, place]);
	expect(stops).toEqual([{ dataset: "pois", id: "node/4" }]);
	expect(readStops("bad")).toEqual([]);
	expect(readStops('[null,{}, {"dataset":"constructor","id":"x"}]')).toEqual(
		[],
	);
	expect(resolveStops(stops, {})).toEqual([]);
	expect(
		resolveStops(stops, {
			pois: { type: "FeatureCollection", features: [place.feature] },
		}),
	).toEqual([place]);
});

test("three catchment rings and labelled pins use GeoJSON order without shifting the source", () => {
	const pins = [107.1, 107.2, 107.3].map((lon) => ({
		lon,
		lat: 16,
		name: "A",
	}));
	const rows = fieldGeometry(pins, 1, []).features;
	expect(rows.filter((f) => f.geometry.type === "Polygon")).toHaveLength(3);
	expect(
		rows
			.filter((f) => f.geometry.type === "Point")
			.map((f) => [f.properties?.letter, f.geometry]),
	).toEqual(
		pins.map((p, i) => ["ABC"[i], { type: "Point", coordinates: [p.lon, 16] }]),
	);
	expect(fieldGeometry([], 1, [place]).features[0].geometry).toEqual(
		place.feature.geometry,
	);
	expect(fieldGeometry([], 1, []).features).toHaveLength(0);
});
