import { describe, expect, test } from "bun:test";
import type { MapEngine, MapProps } from "../../src/features/hue/model";
import {
	hueMapCredits,
	type HueMapCreditsOptions,
} from "../../src/features/hue/hue-basemap";
import {
	hueMapEngine,
	maplibreWorkerUrl,
	wemapBasemapKind,
	wemapClusterExpansionZoom,
	type WemapClusterSource,
	wemapMapOptions,
	wemapStyle,
} from "../../src/features/hue/wemap-map";

/** The engine the general map draws with, from the basemap it is showing. */
describe("hybrid engine choice", () => {
	test("legacy maps keep the WeMap SDK on either basemap", () => {
		expect(hueMapEngine(false, "local")).toBe("wemap");
		expect(hueMapEngine(false, "wemap")).toBe("wemap");
		// A study tab passes no hybrid flag at all.
		expect(hueMapEngine(undefined, "local")).toBe("wemap");
	});

	test("the hybrid map draws the local basemap with MapLibre", () => {
		expect(hueMapEngine(true, "local")).toBe("maplibre");
	});

	test("the WeMap basemap toggle still mounts the real SDK", () => {
		expect(hueMapEngine(true, "wemap")).toBe("wemap");
	});
});

describe("local style per engine", () => {
	test("the WeMap SDK keeps the glyph template its validator requires", () => {
		const style = wemapStyle();
		expect(style.glyphs).toBe("/hue/fonts/{fontstack}/{range}.pbf");
	});

	test("a MapLibre style asks for no glyph range it cannot serve", () => {
		const style = wemapStyle({ glyphs: false });
		expect(style.glyphs).toBeUndefined();
		// Text is rasterised from the local font family, so nothing is fetched.
		expect(JSON.stringify(style)).not.toContain("fontstack");
		expect(JSON.stringify(style)).not.toContain("http");
	});
});

describe("map options per engine", () => {
	const maplibre = wemapMapOptions("maplibre");
	const wemap = wemapMapOptions("wemap");

	test("MapLibre draws its own glyphs and shows its mark", () => {
		expect(maplibre.localIdeographFontFamily).toBe("Arial, sans-serif");
		expect(maplibre.maplibreLogo).toBe(true);
		// The mode strip already owns the lower-left corner of the canvas.
		expect(maplibre.logoPosition).toBe("bottom-right");
		expect(maplibre.localFontFamily).toBeUndefined();
		// The page renders its own attribution list, so the control stays off.
		expect(maplibre.attributionControl).toBe(false);
	});

	test("the WeMap SDK keeps its own local text and stays unbranded", () => {
		expect(wemap.localFontFamily).toBe("Arial, sans-serif");
		expect(wemap.localIdeographFontFamily).toBeUndefined();
		expect(wemap.maplibreLogo).toBeUndefined();
		expect(wemap.logoPosition).toBeUndefined();
		expect(wemap.attributionControl).toBe(false);
	});

	test("neither engine carries a style URL, token or tile host", () => {
		for (const options of [maplibre, wemap])
			expect(JSON.stringify(options)).not.toContain("http");
	});

	test("MapLibre's worker chunk is named where the bundle can find it", () => {
		// Without it the worker fails and every GeoJSON source stays unparsed.
		expect(
			maplibreWorkerUrl("http://localhost:3000/_next/static/chunks/app.js"),
		).toBe(
			"http://localhost:3000/_next/static/chunks/maplibre-gl/dist/maplibre-gl-worker.mjs",
		);
	});
});

describe("basemap kinds per engine", () => {
	test("MapLibre never loads the proxied WeMap style", () => {
		expect(wemapBasemapKind("maplibre", "wemap")).toBe("local");
		expect(wemapBasemapKind("maplibre", "local")).toBe("local");
	});

	test("the SDK keeps both basemaps", () => {
		expect(wemapBasemapKind("wemap", "wemap")).toBe("wemap");
		expect(wemapBasemapKind("wemap", "local")).toBe("local");
	});
});

describe("cluster expansion across the two runtimes", () => {
	test("MapLibre 6 resolves the expansion zoom as a promise", async () => {
		const source = {
			getClusterExpansionZoom: (id: number) => {
				expect(id).toBe(7);
				return Promise.resolve(13.5);
			},
		};
		expect(await wemapClusterExpansionZoom("maplibre", source, 7)).toBe(13.5);
	});

	test("a rejected promise is no expansion at all", async () => {
		const source = {
			getClusterExpansionZoom: () => Promise.reject(new Error("no cluster")),
		};
		expect(await wemapClusterExpansionZoom("maplibre", source, 7)).toBeNull();
	});

	test("the WeMap SDK answers through its callback", async () => {
		const source: WemapClusterSource = {
			getClusterExpansionZoom(id, callback) {
				expect(id).toBe(9);
				callback?.(null, 11);
				return source;
			},
		};
		expect(await wemapClusterExpansionZoom("wemap", source, 9)).toBe(11);
	});

	test("a callback error is no expansion at all", async () => {
		const source: WemapClusterSource = {
			getClusterExpansionZoom(_id, callback) {
				callback?.(new Error("no cluster"), Number.NaN);
				return source;
			},
		};
		expect(await wemapClusterExpansionZoom("wemap", source, 9)).toBeNull();
	});

	test("a non-finite answer never zooms", async () => {
		const source = {
			getClusterExpansionZoom: () => Promise.resolve(Number.NaN),
		};
		expect(await wemapClusterExpansionZoom("maplibre", source, 3)).toBeNull();
	});
});

describe("map credits per engine", () => {
	const labels = (options: HueMapCreditsOptions) =>
		hueMapCredits(options).map(({ label }) => label);

	test("MapLibre is credited for what it draws, WeMap is not", () => {
		const credits = hueMapCredits({ locale: "en", engine: "maplibre" });
		expect(credits.map(({ label }) => label).join(" · ")).toContain(
			"MapLibre GL",
		);
		const maplibre = credits.find(({ label }) => label.includes("MapLibre GL"));
		expect(maplibre?.href).toBe("https://maplibre.org/");
		expect(labels({ locale: "en", engine: "maplibre" }).join()).not.toContain(
			"WeMap",
		);
	});

	test("the WeMap basemap is credited only while it draws", () => {
		expect(
			labels({ locale: "en", engine: "wemap", wemapBasemap: true }).join(),
		).toContain("WeMap");
		expect(
			labels({ locale: "en", engine: "wemap", wemapBasemap: false }).join(),
		).not.toContain("WeMap");
		// A hybrid map that fell back to the SDK plain basemap credits no tiles.
		expect(
			labels({ locale: "vi", engine: "wemap", wemapBasemap: false }).join(),
		).not.toContain("WeMap");
	});

	test("sources and licences stay in both locales", () => {
		for (const locale of ["vi", "en"] as const) {
			for (const engine of ["maplibre", "wemap"] as MapEngine[]) {
				const credits = hueMapCredits({ locale, engine, wemapBasemap: true });
				const text = credits.map(({ label }) => label).join(" · ");
				expect(text).toContain("OpenStreetMap");
				expect(text).toContain("Overture");
				expect(text).toContain("OCHA");
				for (const { href } of credits) expect(href.length).toBeGreaterThan(0);
			}
		}
	});
});

test("the hybrid map is a prop of the shared map props", () => {
	const props: Pick<MapProps, "hybrid"> = { hybrid: true };
	expect(props.hybrid).toBe(true);
});
