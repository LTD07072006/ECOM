import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueBasemapAttribution } from "../../src/features/hue/HueBasemapAttribution";
import { hueCompactBasemapAttribution } from "../../src/features/hue/hue-basemap-attribution";
import { middleware } from "../../src/middleware";

const root = join(import.meta.dir, "../..");

describe("P0.3 · compact on-map basemap attribution helper & component", () => {
	test("maps every basemap provider to its required legal attribution segments", () => {
		const osm = hueCompactBasemapAttribution({ provider: "osm", locale: "vi" });
		expect(osm?.provider).toBe("osm");
		expect(osm?.ariaLabel).toBe("Ghi công nền bản đồ");
		expect(osm?.segments).toEqual([
			{
				label: "© OpenStreetMap contributors",
				href: "https://www.openstreetmap.org/copyright",
			},
		]);

		const satellite = hueCompactBasemapAttribution({
			provider: "satellite",
			locale: "en",
		});
		expect(satellite?.provider).toBe("satellite");
		expect(satellite?.ariaLabel).toBe("Basemap attribution");
		expect(satellite?.segments).toEqual([
			{
				label: "Tiles © Esri · Maxar, Earthstar Geographics",
				href: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer",
			},
			{
				label: "© OpenStreetMap contributors",
				href: "https://www.openstreetmap.org/copyright",
			},
		]);

		const wemap = hueCompactBasemapAttribution({
			provider: "wemap",
			locale: "vi",
		});
		expect(wemap?.segments).toEqual([
			{ label: "WeMap", href: "https://wemap.vn" },
			{
				label: "© OpenStreetMap contributors",
				href: "https://www.openstreetmap.org/copyright",
			},
		]);

		const vietmap = hueCompactBasemapAttribution({
			provider: "vietmap",
			locale: "en",
		});
		expect(vietmap?.segments).toEqual([
			{ label: "© VIETMAP", href: "https://maps.vietmap.vn/" },
			{
				label: "© OpenStreetMap contributors",
				href: "https://www.openstreetmap.org/copyright",
			},
		]);

		const openfreemap = hueCompactBasemapAttribution({
			provider: "openfreemap",
			locale: "en",
		});
		expect(openfreemap?.provider).toBe("openfreemap");
		expect(openfreemap?.segments).toEqual([
			{ label: "OpenFreeMap", href: "https://openfreemap.org" },
			{ label: "© OpenMapTiles", href: "https://www.openmaptiles.org" },
			{
				label: "Data from OpenStreetMap",
				href: "https://www.openstreetmap.org/copyright",
			},
		]);

		const localVi = hueCompactBasemapAttribution({
			provider: "local",
			locale: "vi",
		});
		expect(localVi?.segments).toEqual([
			{
				label: "© OpenStreetMap contributors",
				href: "https://www.openstreetmap.org/copyright",
			},
			{ label: "Nguồn", href: "/credits" },
		]);

		const localEn = hueCompactBasemapAttribution({
			provider: "local",
			locale: "en",
		});
		expect(localEn?.segments).toEqual([
			{
				label: "© OpenStreetMap contributors",
				href: "https://www.openstreetmap.org/copyright",
			},
			{ label: "Credits", href: "/credits" },
		]);
	});

	test("switches to openfreemap attribution when extraCredits activates OpenFreeMap over local/wemap", () => {
		const upgraded = hueCompactBasemapAttribution({
			provider: "local",
			locale: "vi",
			extraCredits: [
				{
					label: "Nền vector: OpenFreeMap · © OpenStreetMap contributors",
					href: "https://openfreemap.org/",
				},
			],
		});
		expect(upgraded?.provider).toBe("openfreemap");
		expect(upgraded?.segments).toEqual([
			{ label: "OpenFreeMap", href: "https://openfreemap.org" },
			{ label: "© OpenMapTiles", href: "https://www.openmaptiles.org" },
			{
				label: "Data from OpenStreetMap",
				href: "https://www.openstreetmap.org/copyright",
			},
		]);
	});

	test("hides custom attribution overlay when Google Dynamic Map is active", () => {
		expect(
			hueCompactBasemapAttribution({
				provider: "local",
				locale: "vi",
				googleActive: true,
			}),
		).toBeNull();

		const html = renderToStaticMarkup(
			createElement(HueBasemapAttribution, {
				provider: "local",
				locale: "vi",
				googleActive: true,
			}),
		);
		expect(html).toBe("");
	});

	test("renders compact always-visible single-line aside with clickable links and never .hue-map-credits", () => {
		const html = renderToStaticMarkup(
			createElement(HueBasemapAttribution, {
				provider: "satellite",
				locale: "vi",
			}),
		);
		expect(html).toContain('class="hue-map-attribution"');
		expect(html).not.toContain("hue-map-credits");
		expect(html).not.toContain("<details");
		expect(html).toContain('data-testid="hue-map-attribution"');
		expect(html).toContain('data-basemap="satellite"');
		expect(html).toContain('aria-label="Ghi công nền bản đồ"');
		expect(html).toContain(
			'href="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer"',
		);
		expect(html).toContain("Tiles © Esri · Maxar, Earthstar Geographics");
	});
});

describe("P1.4 · middleware locale cookie persistence & /credits dynamic rendering", () => {
	test("fresh /hue without cookie sets x-ecom-locale: vi and persists ecom_locale=vi without Secure over HTTP", async () => {
		const req = new NextRequest("http://127.0.0.1:3000/hue");
		const res = await middleware(req);
		expect(res.headers.get("x-middleware-request-x-ecom-locale")).toBe("vi");
		const setCookie = res.headers.get("set-cookie") ?? "";
		expect(setCookie).toContain("ecom_locale=vi");
		expect(setCookie).toContain("Path=/");
		expect(setCookie.toLowerCase()).toContain("samesite=lax");
		expect(setCookie.toLowerCase()).not.toContain("secure");
	});

	test("marks ecom_locale cookie Secure when request arrives over HTTPS or x-forwarded-proto: https", async () => {
		const forwarded = new NextRequest("http://127.0.0.1:3000/hue", {
			headers: { "x-forwarded-proto": "https" },
		});
		const forwardedRes = await middleware(forwarded);
		expect(forwardedRes.headers.get("set-cookie")?.toLowerCase()).toContain(
			"secure",
		);

		const directHttps = new NextRequest("https://hue.example.test/hue");
		const directRes = await middleware(directHttps);
		expect(directRes.headers.get("set-cookie")?.toLowerCase()).toContain(
			"secure",
		);
	});

	test("explicit ?lang=en on /hue persists ecom_locale=en and overrides route default", async () => {
		const req = new NextRequest("http://127.0.0.1:3000/hue?lang=en");
		const res = await middleware(req);
		expect(res.headers.get("x-middleware-request-x-ecom-locale")).toBe("en");
		expect(res.headers.get("set-cookie")).toContain("ecom_locale=en");
	});

	test("/credits respects ecom_locale=vi cookie and keeps default en without cookie", async () => {
		const withVi = new NextRequest("http://127.0.0.1:3000/credits", {
			headers: { cookie: "ecom_locale=vi" },
		});
		const viRes = await middleware(withVi);
		expect(viRes.headers.get("x-middleware-request-x-ecom-locale")).toBe("vi");

		const fresh = new NextRequest("http://127.0.0.1:3000/credits");
		const freshRes = await middleware(fresh);
		expect(freshRes.headers.get("x-middleware-request-x-ecom-locale")).toBe(
			"en",
		);
		expect(freshRes.headers.get("set-cookie")).toBeNull();
	});

	test("src/app/credits/page.tsx opts into dynamic rendering and keeps official license names verbatim", () => {
		const source = readFileSync(join(root, "src/app/credits/page.tsx"), "utf8");
		expect(source).toContain('export const dynamic = "force-dynamic";');
		for (const license of [
			"ODbL 1.0",
			"CC BY 3.0 IGO",
			"CDLA-Permissive-2.0",
			"OCHA COD-AB v01",
			"NQ 1675/NQ-UBTVQH15",
			"GSO PX-Web",
		]) {
			expect(source).toContain(license);
		}
		// Natural Vietnamese copy instead of mixed English "engine" labels.
		expect(source).not.toContain("Bản đồ nền, engine & định tuyến");
		expect(source).not.toContain("engine dựng bản đồ WebGL mặc định");
	});
});
