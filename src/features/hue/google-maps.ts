/**
 * Opt-in Google Maps basemap: the operator configuration, the consent record,
 * the one request it makes, the Dynamic Map options and its credit.
 *
 * Nothing here touches Google. A deployment without
 * `GOOGLE_MAPS_BROWSER_KEY` renders no provider control, and a reader who never
 * ticks the consent box never loads the script — so the page makes zero Google
 * requests by default. Middleware imports this module too, so it stays free of
 * React, MapLibre and any provider SDK.
 */

/** The Dynamic Maps raster types the provider control offers. */
export const googleMapTypes = ["roadmap", "satellite", "hybrid"] as const;
export type GoogleMapType = (typeof googleMapTypes)[number];

/** Lương river centre, used only when the live camera is unusable. */
export const googleMapsDefaultCamera: GoogleMapsCamera = {
	center: [107.5909, 16.4637],
	zoom: 12,
};

/** A camera as the map canvas already reports it: lng/lat and a zoom. */
export type GoogleMapsCamera = {
	center: [number, number];
	zoom: number;
};

/* ------------------------------------------------------------------ config */

const googleMapsKeyEnv = "GOOGLE_MAPS_BROWSER_KEY";

export type GoogleMapsConfig =
	| { available: false; reason: "unconfigured" | "kill-switch" }
	| { available: true; apiKey: string };

function truthy(value: string | undefined): boolean {
	return /^(?:1|true|yes|on)$/i.test(value?.trim() ?? "");
}

/**
 * Read at request time, like the WeMap tokens, so the image builds without a
 * key. The key is restricted by the operator to the Maps JavaScript API on the
 * site's origin; the runbook holds the restriction list and the kill switch.
 */
export function googleMapsConfig(
	env: Record<string, string | undefined> = process.env,
): GoogleMapsConfig {
	const apiKey = env[googleMapsKeyEnv]?.trim();
	if (!apiKey) return { available: false, reason: "unconfigured" };
	// A kill switch the operator can flip without touching the key: budget spent,
	// an unexpected bill, or a licence question.
	if (truthy(env.GOOGLE_MAPS_KILL_SWITCH))
		return { available: false, reason: "kill-switch" };
	return { available: true, apiKey };
}

/**
 * The only routes the provider may appear on. The two maps that carry the
 * six data layers; the other Huế tabs, the credits page and the retired routes
 * keep the WeMap and MapLibre basemaps.
 */
export function googleMapsAllowedPath(pathname: string): boolean {
	return pathname === "/hue" || pathname === "/hue/compare";
}

/**
 * Which basemap the provider control selects, in the map's own `Basemap` terms:
 * on, the WeMap tiles stop and Google draws beneath the data canvas; off, the
 * basemap the page opened with comes back.
 */
export function googleBasemapFor(
	enabled: boolean,
	onlineBasemap: boolean,
): "local" | "wemap" {
	if (enabled) return "local";
	return onlineBasemap ? "wemap" : "local";
}

/* ----------------------------------------------------------------- request */

/**
 * The one external request. No `libraries`: a raster Dynamic Map needs none of
 * the paid ones, so Places, Routes, Geocoding and Street View stay uncalled.
 */
export function googleMapsScriptUrl(apiKey: string): string {
	const key = apiKey.trim();
	if (!key) throw new Error("google-maps-key-missing");
	return `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&v=weekly`;
}

/**
 * Every host the API, its tiles and its fonts come from, by directive. Explicit
 * hosts only: no wildcard, so a host that serves user content is never listed.
 */
export const googleMapsCsp = {
	script: ["https://maps.googleapis.com"],
	style: ["https://fonts.googleapis.com"],
	font: ["https://fonts.gstatic.com"],
	image: [
		"https://maps.googleapis.com",
		"https://maps.gstatic.com",
		"https://khms0.googleapis.com",
		"https://khms1.googleapis.com",
		"https://khms2.googleapis.com",
		"https://khms3.googleapis.com",
		"https://mt0.googleapis.com",
		"https://mt1.googleapis.com",
		"https://mt2.googleapis.com",
		"https://mt3.googleapis.com",
	],
	connect: ["https://maps.googleapis.com", "https://maps.gstatic.com"],
} as const;

/** Every one of those hosts, deduplicated, for tests and review. */
export const googleMapsCspHosts: readonly string[] = [
	...new Set(Object.values(googleMapsCsp).flat()),
];

/* ----------------------------------------------------------------- options */

function finiteOr(value: unknown, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clampZoom(zoom: number): number {
	return Math.min(22, Math.max(0, zoom));
}

/**
 * What one Dynamic Map is built with: the camera the overlay canvas is showing,
 * the raster type the reader picked, and every interaction switched off so the
 * Google canvas never steals a pan, a click or a keyboard shortcut from the
 * overlay that owns the data layers. `clickableIcons: false` is deliberate: a
 * clickable icon is a Places request, which this page never makes.
 */
export function googleMapsMapOptions(
	mapType: GoogleMapType,
	camera: GoogleMapsCamera,
): Record<string, unknown> {
	const [lng, lat] = camera.center;
	const usable = Number.isFinite(lng) && Number.isFinite(lat);
	const [defaultLng, defaultLat] = googleMapsDefaultCamera.center;
	return {
		center: usable ? { lat, lng } : { lat: defaultLat, lng: defaultLng },
		// MapLibre uses a 512px world at z0; Google uses 256px.
		zoom: clampZoom(finiteOr(camera.zoom, googleMapsDefaultCamera.zoom) + 1),
		isFractionalZoomEnabled: true,
		tilt: 0,
		mapTypeId: googleMapTypes.includes(mapType) ? mapType : "roadmap",
		disableDefaultUI: true,
		disableDoubleClickZoom: true,
		draggable: false,
		scrollwheel: false,
		gestureHandling: "none",
		keyboardShortcuts: false,
		clickableIcons: false,
		streetViewControl: false,
		fullscreenControl: false,
		mapTypeControl: false,
		zoomControl: false,
		scaleControl: false,
		rotateControl: false,
		backgroundColor: "#edf3f6",
	};
}

/* ----------------------------------------------------------------- consent */

export const googleMapsConsentKey = "hue.google-maps.consent.v1";

export type GoogleMapsStorage = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
};

/** One stored value records the opt-in; clearing the item is the opt-out. */
export function googleMapsConsent(stored: string | null | undefined): boolean {
	return stored === "1";
}

export function googleMapsConsentValue(enabled: boolean): "1" | null {
	return enabled ? "1" : null;
}

function browserStorage(): GoogleMapsStorage | null {
	try {
		return globalThis.localStorage ?? null;
	} catch {
		// A browser that blocks storage (private mode, a sandboxed frame) is off.
		return null;
	}
}

export function readGoogleMapsConsent(
	storage?: GoogleMapsStorage | null,
): boolean {
	const store = storage ?? browserStorage();
	if (!store) return false;
	try {
		return googleMapsConsent(store.getItem(googleMapsConsentKey));
	} catch {
		return false;
	}
}

export function writeGoogleMapsConsent(
	storage: GoogleMapsStorage | null | undefined,
	enabled: boolean,
): void {
	const store = storage ?? browserStorage();
	if (!store) return;
	try {
		const value = googleMapsConsentValue(enabled);
		if (value === null) store.removeItem(googleMapsConsentKey);
		else store.setItem(googleMapsConsentKey, value);
	} catch {
		// Recording the choice is best effort; this turn still honours it.
	}
}

/* ------------------------------------------------------------------ loader */

/** The part of `google.maps` this adapter uses. */
export type GoogleMapsApi = {
	Map?: unknown;
	importLibrary?: (name: string) => Promise<GoogleMapsApi>;
};

export type GoogleMapsScriptElement = {
	src: string;
	async?: boolean;
	onload?: unknown;
	onerror?: unknown;
};

/**
 * The three browser operations the loader needs, so the loader itself is a pure
 * function a test can drive without a DOM.
 */
export type GoogleMapsLoader = {
	createScript: () => GoogleMapsScriptElement;
	appendScript: (script: GoogleMapsScriptElement) => void;
	readMaps: () => GoogleMapsApi | undefined;
};

export function browserGoogleMapsLoader(
	doc: Pick<Document, "createElement" | "head">,
	win: { google?: { maps?: GoogleMapsApi } },
): GoogleMapsLoader {
	return {
		createScript: () => doc.createElement("script"),
		// SAFETY: the element is the one `createScript` just made, a script node.
		appendScript: (script) => doc.head.appendChild(script as unknown as Node),
		readMaps: () => win.google?.maps,
	};
}

const googleMapsLoads = new Map<string, Promise<GoogleMapsApi>>();

/**
 * Injects the API once per key, and only when called; two maps on a page share
 * the request. A failure leaves nothing cached, so the retry button injects a
 * fresh script instead of replaying a rejected promise.
 */
export function loadGoogleMaps(
	apiKey: string,
	loader: GoogleMapsLoader,
): Promise<GoogleMapsApi> {
	const loaded = loader.readMaps();
	if (loaded?.Map || loaded?.importLibrary) return Promise.resolve(loaded);
	const url = googleMapsScriptUrl(apiKey);
	const pending = googleMapsLoads.get(url);
	if (pending) return pending;
	const request = new Promise<GoogleMapsApi>((resolve, reject) => {
		const script = loader.createScript();
		script.src = url;
		script.async = true;
		script.onload = () => {
			const maps = loader.readMaps();
			if (maps?.Map || maps?.importLibrary) resolve(maps);
			else reject(new Error("google-maps-empty"));
		};
		script.onerror = () => reject(new Error("google-maps-blocked"));
		loader.appendScript(script);
	}).catch((error: unknown) => {
		googleMapsLoads.delete(url);
		throw error;
	});
	googleMapsLoads.set(url, request);
	return request;
}

/* -------------------------------------------------------------- attribution */

/**
 * The API draws Google's own logo and "Map data ©…" inside its canvas; that
 * attribution is never covered, hidden or restyled. This is the extra credit the
 * page footer carries while the canvas is on screen.
 */
export const googleMapsAttribution = {
	href: "https://cloud.google.com/maps-platform/terms",
	vi: "Nền: Google Maps · điều khoản Google Maps Platform",
	en: "Basemap: Google Maps · Google Maps Platform terms",
} as const;

export function googleMapsCredits(locale: "vi" | "en"): {
	label: string;
	href: string;
} {
	return {
		label: googleMapsAttribution[locale],
		href: googleMapsAttribution.href,
	};
}
