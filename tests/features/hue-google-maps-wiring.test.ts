import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	HueMapProviders,
	type HueMapProvidersProps,
} from "../../src/features/hue/HueMapProviders";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
	children?: unknown;
}) => ReactElement;

const Providers = HueMapProviders as unknown as (
	props: HueMapProvidersProps,
) => ReactElement;

function render(locale: Locale, props: Partial<HueMapProvidersProps> = {}) {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(Providers, {
				enabled: false,
				mapType: "roadmap",
				onEnabledChange: () => undefined,
				onMapTypeChange: () => undefined,
				...props,
			}),
		),
	);
}

function source(path: string): string {
	return readFileSync(path, "utf8");
}

/** Every .ts/.tsx file under src, for the "one request host" check. */
function sourceFiles(dir = "src"): string[] {
	return readdirSync(dir).flatMap((entry) => {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) return sourceFiles(path);
		return /\.tsx?$/.test(path) ? [path] : [];
	});
}

describe("the opt-in provider control", () => {
	test("opens unticked, with the type choice disabled", () => {
		const html = render("vi");
		const checkboxes = [...html.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)];
		expect(checkboxes).toHaveLength(1);
		expect(checkboxes[0][0]).not.toContain("checked");
		expect(html).toContain('data-google="off"');
		expect(html).toContain("Bật nền Google Maps");
		expect(html).toContain("<legend");
		// Nothing is selectable before the reader agrees to load Google.
		const radios = [...html.matchAll(/<input[^>]*type="radio"[^>]*>/g)];
		expect(radios).toHaveLength(3);
		for (const [radio] of radios) expect(radio).toContain("disabled");
	});

	test("names the three raster types, checked one at a time", () => {
		const html = render("en", { enabled: true, mapType: "satellite" });
		expect(html).toContain('value="roadmap"');
		expect(html).toContain('value="satellite"');
		expect(html).toContain('value="hybrid"');
		expect(html).toContain("Roadmap");
		expect(html).toContain("Satellite");
		expect(html).toContain("Hybrid");
		const checked = [...html.matchAll(/<input[^>]*checked[^>]*>/g)].map(
			([match]) => match,
		);
		expect(checked.filter((tag) => tag.includes("radio"))).toHaveLength(1);
		expect(checked.join()).not.toContain("disabled");
	});

	test("says who receives what, before the reader turns it on", () => {
		const vi = render("vi");
		const en = render("en");
		expect(vi).toContain("Google nhận vùng bản đồ đang xem");
		expect(vi).toContain("vị trí thiết bị không được gửi");
		expect(en).toContain("Google receives the area you are viewing");
		expect(en).toContain("your device location is not sent");
		// The API's own attribution is never the page's to hide.
		expect(en).toContain("drawn by the API");
		expect(en).toContain("https://cloud.google.com/maps-platform/terms");
	});

	test("reports a failure without claiming the basemap is on", () => {
		const html = render("en", { enabled: true, status: "failed" });
		expect(html).toContain('role="status"');
		expect(html).toContain("could not load");
		expect(html).toContain("WeMap or MapLibre");
	});
});

describe("the provider is mounted on two routes only", () => {
	test("the map page passes it, the other tabs do not", () => {
		expect(source("src/app/hue/page.tsx")).toContain("googleMapsConfig()");
		expect(source("src/app/hue/page.tsx")).toContain("googleMaps={");

		const study = source("src/app/hue/[study]/page.tsx");
		expect(study).toContain('page === "compare"');
		expect(study).toContain("google.available");
	});

	test("no other Huế tab reaches the provider", () => {
		for (const file of readdirSync("src/features/hue/studies")) {
			if (!file.endsWith(".tsx")) continue;
			if (file === "StudyMap.tsx" || file === "StudyWorkspace.tsx") continue;
			const text = source(join("src/features/hue/studies", file));
			expect(text).not.toContain("google-maps");
			expect(text).not.toContain("HueGoogleBasemap");
		}
	});

	test("the compare map hands the key down through the shared props", () => {
		expect(source("src/features/hue/studies/Compare.tsx")).toContain(
			"googleMaps={googleMaps}",
		);
		expect(source("src/features/hue/studies/StudyMap.tsx")).not.toContain(
			"google-maps",
		);
	});
});

describe("no Google request happens before consent", () => {
	test("one module builds the request, and the policy owns no host list", () => {
		const requesting = sourceFiles().filter((path) =>
			source(path).includes("maps.googleapis.com/maps/api/js"),
		);
		expect(requesting).toEqual(["src/features/hue/google-maps.ts"]);
		// Middleware names the hosts through the adapter, never by hand.
		const middleware = source("src/middleware.ts");
		expect(middleware).toContain("googleMapsCsp");
		expect(middleware).not.toContain("khms");
	});

	test("the loader only runs inside the client effect", () => {
		const basemap = source("src/features/hue/HueGoogleBasemap.tsx");
		expect(basemap.startsWith('"use client"')).toBe(true);
		expect(basemap).toContain("loadGoogleMaps(");
		expect(basemap).not.toContain("createElement");
		// Mounted by the map only while the reader has consented.
		const map = source("src/features/hue/HueMap.tsx");
		expect(map).toContain("googleKey && googleOn ?");
		expect(map).toContain("readGoogleMapsConsent()");
		expect(map).toContain("writeGoogleMapsConsent(undefined, enabled)");
		expect(map).toContain("setBackdrop(googleActive)");
	});

	test("the consent default is off on the server and the first client render", () => {
		const map = source("src/features/hue/HueMap.tsx");
		expect(map).toContain("useState(false)");
		// The stored choice is read after mount, never during render.
		expect(map).toContain("useEffect(() => {\n\t\tif (!googleKey) return;");
	});
});

describe("the CSP names Google only where it is offered", () => {
	test("middleware gates the hosts on the path and the configuration", () => {
		const middleware = source("src/middleware.ts");
		expect(middleware).toContain(
			"googleMapsAllowedPath(request.nextUrl.pathname)",
		);
		expect(middleware).toContain("googleMapsConfig().available");
		expect(middleware).toContain("{ googleMaps }");
	});

	test("the policy keeps its baseline when the provider is off", () => {
		const middleware = source("src/middleware.ts");
		// The hosts enter through one opt-in branch, never into the base lists.
		expect(middleware).toContain(
			"const google = googleMapsSources(googleMaps);",
		);
		expect(middleware).toContain("filter(Boolean)");
		expect(middleware).toContain("frame-ancestors 'none'");
	});
});
