import { expect, test } from "bun:test";
import {
	drawField,
	fieldGeometry,
	hueSitesPinSourceId,
} from "../../src/features/hue/fieldwork";
import type { Selection } from "../../src/features/hue/model";
import type { WemapMap } from "../../src/features/hue/wemap-map";

/**
 * FIX-06: the three `So sánh 3 quán mẫu` marks used to share one fieldwork
 * source with the survey rings and the picked places, and every pin edit
 * rewrote the whole survey. They now live on their own `hue-sites-pins` source,
 * and no fieldwork write ever reaches the road source behind the street layer.
 */

type Source = { data?: GeoJSON.FeatureCollection };
type Write = { source: string; features: number };

/** Only the four SDK calls `drawField` makes; every write is recorded. */
function fakeMap() {
	const sources = new Map<string, Source>();
	const layers: { id: string; source?: string }[] = [];
	const writes: Write[] = [];
	const map = {
		sources,
		layers,
		writes,
		getSource(id: string) {
			return sources.get(id);
		},
		addSource(id: string, source: Source) {
			const created: Source & { setData?: unknown } = { data: source.data };
			created.setData = (data: GeoJSON.FeatureCollection) =>
				map.setData(id, data);
			sources.set(id, created);
		},
		addLayer(layer: { id: string; source?: string }) {
			layers.push({ id: layer.id, source: layer.source });
		},
		// A later call writes through the object `getSource` handed back.
		setData(id: string, data: GeoJSON.FeatureCollection) {
			writes.push({ source: id, features: data.features.length });
			const source = sources.get(id);
			if (source) source.data = data;
		},
	};
	return map as unknown as WemapMap & {
		sources: Map<string, Source>;
		layers: { id: string; source?: string }[];
		writes: Write[];
		resourceIds: () => string[];
	};
}

const place: Selection = {
	dataset: "pois",
	feature: {
		type: "Feature",
		properties: { id: "node/4", name: "Mọt" },
		geometry: { type: "Point", coordinates: [107.5616013, 16.4539007] },
	},
};

const pins = [
	{ lon: 107.5616013, lat: 16.4539007 },
	{ lon: 107.5983449, lat: 16.4695754 },
	{ lon: 107.58, lat: 16.47 },
];

test("the comparison marks get their own source, the survey keeps its own", () => {
	const map = fakeMap();
	drawField(map, fieldGeometry(pins, 1, []));
	// The three pins stay three marks, on one source of their own.
	expect(
		map.layers.filter((layer) => layer.source === hueSitesPinSourceId),
	).toEqual([
		{ id: "field-pin-circle", source: hueSitesPinSourceId },
		{ id: "field-letters", source: hueSitesPinSourceId },
	]);
	expect(
		map.sources
			.get(hueSitesPinSourceId)
			?.data?.features.map((feature) => feature.properties?.letter),
	).toEqual(["A", "B", "C"]);
	// The rings and the picked places stay on the fieldwork source.
	const survey = map.sources.get("hue-field")?.data;
	expect(survey?.features).toHaveLength(3);
	for (const feature of survey?.features ?? [])
		expect(feature.properties?.letter).toBeUndefined();
});

test("no fieldwork write touches the road source behind the street layer", () => {
	const map = fakeMap();
	drawField(map, fieldGeometry(pins, 1, [place]));
	drawField(map, fieldGeometry(pins.slice(0, 2), 0.5, [place]));
	for (const id of map.sources.keys()) expect(id).not.toBe("hue-roads");
	expect(map.sources.has("hue-roads")).toBe(false);
	// Two writes on the second call, and only to the two fieldwork sources.
	expect(map.writes.map((write) => write.source)).toEqual([
		"hue-field",
		hueSitesPinSourceId,
	]);
});

test("each fieldwork write stays inside the two fieldwork sources", () => {
	const map = fakeMap();
	drawField(map, fieldGeometry(pins, 1, [place]));
	// The first call creates the two sources; nothing is rewritten yet.
	expect(map.writes).toEqual([]);
	drawField(map, fieldGeometry(pins, 2, [place]));
	expect(map.writes.map((write) => write.source)).toEqual([
		"hue-field",
		hueSitesPinSourceId,
	]);
	// A pin edit rewrites the pin source with fewer marks, and the survey keeps
	// its own features with no letter on any of them.
	drawField(map, fieldGeometry(pins.slice(0, 2), 2, [place]));
	const survey = map.sources.get("hue-field")?.data?.features ?? [];
	expect(survey.some((feature) => feature.properties?.letter)).toBe(false);
	const marks = map.sources.get(hueSitesPinSourceId)?.data?.features ?? [];
	expect(marks.every((feature) => feature.properties?.letter)).toBe(true);
	expect(marks).toHaveLength(2);
});

test("an empty fieldwork state creates no source and no layer", () => {
	const map = fakeMap();
	drawField(map, fieldGeometry([], 1, []));
	expect([...map.sources.keys()]).toEqual([]);
	expect(map.layers).toEqual([]);
	expect(map.writes).toEqual([]);
});
