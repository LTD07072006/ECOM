import { describe, expect, test } from "bun:test";
import { hueMapCredits } from "../../src/features/hue/hue-basemap";
import {
	googleBasemapFor,
	browserGoogleMapsLoader,
	type GoogleMapsApi,
	type GoogleMapsLoader,
	type GoogleMapsScriptElement,
	type GoogleMapsStorage,
	googleMapTypes,
	googleMapsAllowedPath,
	googleMapsConfig,
	googleMapsConsent,
	googleMapsConsentKey,
	googleMapsConsentValue,
	googleMapsCredits,
	googleMapsCspHosts,
	googleMapsDefaultCamera,
	googleMapsMapOptions,
	googleMapsScriptUrl,
	loadGoogleMaps,
	readGoogleMapsConsent,
	writeGoogleMapsConsent,
} from "../../src/features/hue/google-maps";
import { buildContentSecurityPolicy } from "../../src/middleware";
import { hueBackdropColor } from "../../src/features/hue/wemap-map";

/* ---------------------------------------------------------------- fixtures */

const env = (values: Record<string, string | undefined>) => values;

/** A loader that records every injected script and never loads one itself. */
function fakeLoader(maps: GoogleMapsApi | undefined) {
	const created: GoogleMapsScriptElement[] = [];
	const appended: GoogleMapsScriptElement[] = [];
	const loader: GoogleMapsLoader = {
		createScript: () => {
			const script: GoogleMapsScriptElement = { src: "" };
			created.push(script);
			return script;
		},
		appendScript: (script) => {
			appended.push(script);
		},
		readMaps: () => maps,
	};
	return { created, appended, loader };
}

function memoryStorage(initial: Record<string, string> = {}) {
	const values = new Map(Object.entries(initial));
	const storage: GoogleMapsStorage = {
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => {
			values.set(key, value);
		},
		removeItem: (key) => {
			values.delete(key);
		},
	};
	return { values, storage };
}

/* ------------------------------------------------------------------ config */

describe("opt-in Google Maps configuration", () => {
	test("is off when the operator configured no key", () => {
		expect(googleMapsConfig(env({}))).toEqual({
			available: false,
			reason: "unconfigured",
		});
		expect(googleMapsConfig(env({ GOOGLE_MAPS_BROWSER_KEY: "   " }))).toEqual({
			available: false,
			reason: "unconfigured",
		});
	});

	test("hands the key to the page only when one is configured", () => {
		const config = googleMapsConfig(
			env({ GOOGLE_MAPS_BROWSER_KEY: " test-key " }),
		);
		expect(config.available).toBe(true);
		expect(config.available && config.apiKey).toBe("test-key");
	});

	test("the kill switch wins over a configured key, in every spelling", () => {
		for (const value of ["1", "true", "TRUE", "yes", "on"]) {
			expect(
				googleMapsConfig(
					env({
						GOOGLE_MAPS_BROWSER_KEY: "test-key",
						GOOGLE_MAPS_KILL_SWITCH: value,
					}),
				),
			).toEqual({ available: false, reason: "kill-switch" });
		}
		expect(
			googleMapsConfig(
				env({
					GOOGLE_MAPS_BROWSER_KEY: "test-key",
					GOOGLE_MAPS_KILL_SWITCH: "0",
				}),
			).available,
		).toBe(true);
	});
});

/* --------------------------------------------------------------- script URL */

describe("the Maps JavaScript API request", () => {
	test("is a single https request with no library and no callback", () => {
		const url = new URL(googleMapsScriptUrl("test-key"));
		expect(url.origin).toBe("https://maps.googleapis.com");
		expect(url.pathname).toBe("/maps/api/js");
		expect(url.searchParams.get("key")).toBe("test-key");
		expect(url.searchParams.get("loading")).toBe("async");
		// No `libraries`: the raster Dynamic Map needs none of the paid libraries.
		expect(url.searchParams.get("libraries")).toBeNull();
		expect(url.searchParams.get("callback")).toBeNull();
	});

	test("encodes a key instead of pasting it into the query", () => {
		const url = new URL(googleMapsScriptUrl("a b&c=d"));
		expect(url.searchParams.get("key")).toBe("a b&c=d");
	});

	test("refuses an empty key rather than requesting an anonymous map", () => {
		expect(() => googleMapsScriptUrl("  ")).toThrow();
	});
});

/* ---------------------------------------------------------------- path gate */

describe("the two routes the provider may appear on", () => {
	test("opens only /hue and /hue/compare", () => {
		expect(googleMapsAllowedPath("/hue")).toBe(true);
		expect(googleMapsAllowedPath("/hue/compare")).toBe(true);
	});

	test("stays closed on every other Huế tab and on retired routes", () => {
		for (const pathname of [
			"/",
			"/hue/atlas",
			"/hue/fieldwork",
			"/hue/customers",
			"/hue/heritage",
			"/hue/compare/",
			"/hue/compare/extra",
			"/huế",
			"/decisions",
		])
			expect(googleMapsAllowedPath(pathname)).toBe(false);
	});
});

/* ------------------------------------------------- provider ↔ basemap switch */

describe("the provider control's effect on the existing basemaps", () => {
	test("turning Google on releases the WeMap tiles", () => {
		expect(googleBasemapFor(true, true)).toBe("local");
		expect(googleBasemapFor(true, false)).toBe("local");
	});

	test("turning it off restores the basemap the page opened with", () => {
		expect(googleBasemapFor(false, true)).toBe("wemap");
		expect(googleBasemapFor(false, false)).toBe("local");
	});
});

/* ------------------------------------------------------------- map options */

describe("the Dynamic Map options", () => {
	test("offers exactly the three raster types", () => {
		expect([...googleMapTypes]).toEqual(["roadmap", "satellite", "hybrid"]);
		for (const mapType of googleMapTypes) {
			const options = googleMapsMapOptions(mapType, googleMapsDefaultCamera);
			expect(options.mapTypeId).toBe(mapType);
		}
	});

	test("an unknown type falls back to road map instead of an empty canvas", () => {
		const options = googleMapsMapOptions(
			"terrain" as unknown as never,
			googleMapsDefaultCamera,
		);
		expect(options.mapTypeId).toBe("roadmap");
	});

	test("takes its camera from the live map, not a second default", () => {
		const options = googleMapsMapOptions("satellite", {
			center: [107.6, 16.47],
			zoom: 14.5,
		});
		expect(options.center).toEqual({ lat: 16.47, lng: 107.6 });
		expect(options.zoom).toBe(15.5);
		expect(options.isFractionalZoomEnabled).toBe(true);
	});

	test("a non-finite camera never reaches the API", () => {
		const options = googleMapsMapOptions("roadmap", {
			center: [Number.NaN, Number.POSITIVE_INFINITY],
			zoom: Number.NaN,
		});
		expect(options.center).toEqual({
			lat: googleMapsDefaultCamera.center[1],
			lng: googleMapsDefaultCamera.center[0],
		});
		expect(options.zoom).toBe(googleMapsDefaultCamera.zoom + 1);
	});

	test("carries no Places card, no Street View, no control and no key", () => {
		const options = googleMapsMapOptions("hybrid", googleMapsDefaultCamera);
		expect(options.clickableIcons).toBe(false);
		expect(options.streetViewControl).toBe(false);
		expect(options.gestureHandling).toBe("none");
		expect(options.disableDefaultUI).toBe(true);
		expect(options.keyboardShortcuts).toBe(false);
		for (const control of [
			"zoomControl",
			"mapTypeControl",
			"scaleControl",
			"rotateControl",
			"fullscreenControl",
		])
			expect(options[control]).toBe(false);
		expect(JSON.stringify(options)).not.toContain("test-key");
	});
});

/* ----------------------------------------------------------------- consent */

describe("consent", () => {
	test("nothing stored means off", () => {
		expect(googleMapsConsent(null)).toBe(false);
		expect(googleMapsConsent(undefined)).toBe(false);
		expect(googleMapsConsent("")).toBe(false);
		expect(googleMapsConsent("0")).toBe(false);
		expect(googleMapsConsent("yes")).toBe(false);
	});

	test("one stored value records the opt-in, and clearing removes it", () => {
		expect(googleMapsConsent(googleMapsConsentValue(true))).toBe(true);
		expect(googleMapsConsentValue(false)).toBeNull();
	});

	test("reads and writes through the browser store", () => {
		const { values, storage } = memoryStorage();
		expect(readGoogleMapsConsent(storage)).toBe(false);
		writeGoogleMapsConsent(storage, true);
		expect(values.get(googleMapsConsentKey)).toBe("1");
		expect(readGoogleMapsConsent(storage)).toBe(true);
		writeGoogleMapsConsent(storage, false);
		expect(values.has(googleMapsConsentKey)).toBe(false);
		expect(readGoogleMapsConsent(storage)).toBe(false);
	});

	test("a store that throws is off, never an error page", () => {
		const broken: GoogleMapsStorage = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("blocked");
			},
			removeItem: () => {
				throw new Error("blocked");
			},
		};
		expect(readGoogleMapsConsent(broken)).toBe(false);
		expect(() => writeGoogleMapsConsent(broken, true)).not.toThrow();
		expect(readGoogleMapsConsent(null)).toBe(false);
	});
});

/* ------------------------------------------------------------------ loader */

describe("lazy script loading", () => {
	test("a namespace the page already loaded needs no request", async () => {
		const { appended, loader } = fakeLoader({ Map: function MapApi() {} });
		expect(await loadGoogleMaps("already-loaded", loader)).toEqual({
			Map: expect.any(Function),
		});
		expect(appended).toHaveLength(0);
	});

	test("injects one script, then resolves with the namespace", async () => {
		const maps: GoogleMapsApi = {};
		const { created, appended, loader } = fakeLoader(maps);
		const request = loadGoogleMaps("one-script", loader);
		expect(appended).toHaveLength(1);
		expect(appended[0].src).toBe(googleMapsScriptUrl("one-script"));
		maps.Map = function MapApi() {};
		(appended[0].onload as () => void)();
		expect(await request).toBe(maps);
		expect(created).toHaveLength(1);
	});

	test("two components share one request", async () => {
		const maps: GoogleMapsApi = {};
		const { appended, loader } = fakeLoader(maps);
		const first = loadGoogleMaps("shared", loader);
		const second = loadGoogleMaps("shared", loader);
		expect(second).toBe(first);
		maps.Map = function MapApi() {};
		(appended[0].onload as () => void)();
		await first;
		expect(appended).toHaveLength(1);
	});

	test("a blocked script rejects, and a retry injects again", async () => {
		const { appended, loader } = fakeLoader(undefined);
		const first = loadGoogleMaps("blocked-once", loader);
		(appended[0].onerror as () => void)();
		await expect(first).rejects.toThrow("google-maps-blocked");

		const retried = loadGoogleMaps("blocked-once", loader);
		expect(appended).toHaveLength(2);
		(appended[1].onerror as () => void)();
		await expect(retried).rejects.toThrow("google-maps-blocked");
	});

	test("a script that loads without the namespace is a failure, not a blank map", async () => {
		const { appended, loader } = fakeLoader({});
		const request = loadGoogleMaps("empty-namespace", loader);
		(appended[0].onload as () => void)();
		await expect(request).rejects.toThrow("google-maps-empty");
	});

	test("the browser loader is the only place that touches the document", () => {
		const scripts: GoogleMapsScriptElement[] = [];
		const api: GoogleMapsApi = { Map: function MapApi() {} };
		const loader = browserGoogleMapsLoader(
			{
				createElement: () => {
					const script: GoogleMapsScriptElement = { src: "" };
					scripts.push(script);
					return script;
				},
				head: { appendChild: () => undefined },
			} as unknown as Pick<Document, "createElement" | "head">,
			{ google: { maps: api } },
		);
		expect(loader.createScript().src).toBe("");
		expect(scripts).toHaveLength(1);
		expect(loader.readMaps()).toBe(api);
	});
});

/* ---------------------------------------------------------------- backdrop */

describe("the data canvas under an opt-in Google basemap", () => {
	test("goes transparent so Google's tiles show through", () => {
		for (const mode of ["light", "dark", "3d", "minimal"] as const)
			expect(hueBackdropColor(mode, true)).toBe("rgba(0,0,0,0)");
	});

	test("keeps its own fill otherwise", () => {
		expect(hueBackdropColor("dark")).toBe("#0f172a");
		expect(hueBackdropColor("light")).not.toBe("rgba(0,0,0,0)");
	});
});

/* -------------------------------------------------------------- attribution */

describe("attribution", () => {
	test("names Google in both locales and links its terms", () => {
		for (const locale of ["vi", "en"] as const) {
			const credit = googleMapsCredits(locale);
			expect(credit.label).toContain("Google");
			expect(credit.href).toContain("google.com");
		}
		expect(googleMapsCredits("vi").label).not.toBe(
			googleMapsCredits("en").label,
		);
	});

	test("the footer credits Google only while its canvas draws", () => {
		const off = hueMapCredits({ locale: "en", engine: "maplibre" });
		expect(off.map(({ label }) => label).join(" · ")).not.toContain("Google");
		const on = hueMapCredits({
			locale: "en",
			engine: "maplibre",
			googleMaps: true,
		});
		expect(on.map(({ label }) => label).join(" · ")).toContain("Google Maps");
		// The local sources keep their credit: Google draws beneath the data layers.
		expect(on.map(({ label }) => label).join(" · ")).toContain("OpenStreetMap");
	});
});

/* ------------------------------------------------------------- CSP allowlist */

describe("content security policy", () => {
	const withoutGoogle = buildContentSecurityPolicy(
		"nonce",
		"frame-ancestors 'none'",
	);
	const withGoogle = buildContentSecurityPolicy(
		"nonce",
		"frame-ancestors 'none'",
		{
			googleMaps: true,
		},
	);

	test("an unconfigured site never names a Google host", () => {
		expect(withoutGoogle).not.toContain("googleapis.com");
		expect(withoutGoogle).not.toContain("gstatic.com");
		expect(withoutGoogle).not.toContain("'unsafe-eval'");
	});

	test("the opt-in policy names the API and tile hosts, and nothing wider", () => {
		expect(withGoogle).toContain("script-src 'self' 'nonce-nonce' blob:");
		for (const host of [
			"https://maps.googleapis.com",
			"https://maps.gstatic.com",
			"https://khms0.googleapis.com",
			"https://khms3.googleapis.com",
		])
			expect(googleMapsCspHosts as readonly string[]).toContain(host);
		// The API's own documented need; it disappears with the key.
		expect(withGoogle).toContain("'unsafe-eval'");
		expect(withGoogle).not.toContain("*");
		expect(withGoogle).not.toContain("googleusercontent");
		expect(withGoogle).not.toContain("streetview");
	});

	test("keeps the nonce and the same-origin baseline", () => {
		expect(withGoogle).toContain("'nonce-nonce'");
		expect(withGoogle).not.toContain("'strict-dynamic'");
		expect(withGoogle).toContain("default-src 'self'");
		expect(withGoogle).toContain("frame-ancestors 'none'");
	});
});
