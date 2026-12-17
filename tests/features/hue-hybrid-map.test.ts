import { describe, expect, test } from "bun:test";
import {
	type HueMapCreditsOptions,
	hueMapCredits,
} from "../../src/features/hue/hue-basemap";
import type { Layer, MapEngine, MapProps } from "../../src/features/hue/model";
import {
	hueEngineFallback,
	hueInitialBasemap,
	hueMapEngine,
	hueRoadLabelVisibility,
	type WemapClusterSource,
	wemapBasemapKind,
	wemapClusterExpansionZoom,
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

/**
 * §5.1. The general page opens on the genuine WeMap SDK whenever the server has
 * a token, hands its canvas to the local MapLibre engine for the manual switch
 * or for a failed SDK, and keeps the same detailed street names on both.
 */
describe("§5.1 the general page opens on the real SDK", () => {
	test("a token puts the main page on the WeMap SDK at once", () => {
		const basemap = hueInitialBasemap(true);
		expect(basemap).toBe("wemap");
		expect(hueMapEngine(true, basemap)).toBe("wemap");
	});

	test("no token opens the same page on the local MapLibre engine", () => {
		const basemap = hueInitialBasemap(false);
		expect(basemap).toBe("local");
		expect(hueMapEngine(true, basemap)).toBe("maplibre");
	});

	test("a study tab keeps the genuine SDK without a token", () => {
		expect(hueInitialBasemap(true)).toBe("wemap");
		expect(hueMapEngine(undefined, hueInitialBasemap(true))).toBe("wemap");
		// No token: the tab still draws with the SDK, on its plain local basemap.
		expect(hueMapEngine(undefined, "local")).toBe("wemap");
	});
});

describe("§5.1 a failed SDK hands the main page to MapLibre", () => {
	test("an SDK that cannot start falls back to the local engine", () => {
		expect(hueEngineFallback({ hybrid: true, engine: "wemap" })).toBe("local");
		// The fallback really changes the engine the next mount uses.
		expect(hueMapEngine(true, "local")).toBe("maplibre");
	});

	test("a browser without WebGL keeps its message, not a second dead engine", () => {
		expect(
			hueEngineFallback({ hybrid: true, engine: "wemap", unsupported: true }),
		).toBeNull();
	});

	test("a study tab reports the error instead of swapping its engine", () => {
		expect(
			hueEngineFallback({ hybrid: undefined, engine: "wemap" }),
		).toBeNull();
		expect(hueEngineFallback({ hybrid: false, engine: "wemap" })).toBeNull();
	});

	test("a local engine has nowhere left to fall back to", () => {
		expect(hueEngineFallback({ hybrid: true, engine: "maplibre" })).toBeNull();
	});

	test("the fallback credits MapLibre and stops crediting WeMap tiles", () => {
		const labels = (engine: MapEngine) =>
			hueMapCredits({ locale: "vi", engine, wemapBasemap: false })
				.map(({ label }) => label)
				.join(" · ");
		expect(labels("maplibre")).toContain("MapLibre GL");
		expect(labels("maplibre")).not.toContain("WeMap");
		// Switching back to the SDK credits its tiles again.
		expect(
			hueMapCredits({ locale: "vi", engine: "wemap", wemapBasemap: true })
				.map(({ label }) => label)
				.join(" · "),
		).toContain("WeMap");
	});
});

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

describe("§5.1 detailed street names are shared by both engines", () => {
	test("the local street and alley names replace the single road label", () => {
		expect(hueRoadLabelVisibility(allVisible, true)).toEqual({
			roadLabel: false,
			street: true,
			alley: true,
		});
	});

	test("the label switch takes the street names with it", () => {
		expect(hueRoadLabelVisibility(allVisible, false)).toEqual({
			roadLabel: false,
			street: false,
			alley: false,
		});
	});

	test("the roads layer owns its own names", () => {
		expect(
			hueRoadLabelVisibility({ ...allVisible, roads: false }, true),
		).toEqual({ roadLabel: false, street: false, alley: false });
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
		expect(maplibre.logoPosition).toBe("bottom-left");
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
