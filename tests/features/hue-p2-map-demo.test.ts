import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueAiDrawer } from "../../src/features/hue/HueAiDrawer";
import {
	basemapSwitchPending,
	readMapCamera,
} from "../../src/features/hue/wemap-map";

/**
 * P2 #5 of docs/research/hue-v5-demo-priorities.md: the floating AI button must
 * not cover the chart rows once the map is scrolled past, and a basemap switch
 * must keep the old picture (or say it is loading) until the new provider is
 * actually ready, without moving the ward, the camera or the zoom.
 */

/** Only the four reads `readMapCamera` makes, as a live map exposes them. */
const cameraSource = (zoom = 13.5) => ({
	getCenter: () => ({ lng: 107.5844, lat: 16.4637 }),
	getZoom: () => zoom,
	getPitch: () => 0,
	getBearing: () => 0,
});

describe("a basemap switch keeps the old picture until the new one is ready", () => {
	test("the switch is pending while the picked basemap is not the one drawn", () => {
		expect(
			basemapSwitchPending({
				basemap: "vietmap",
				activeBasemap: "wemap",
				basemapStatus: "loading",
			}),
		).toBe(true);
		// The same basemap repainting is no switch.
		expect(
			basemapSwitchPending({
				basemap: "wemap",
				activeBasemap: "wemap",
				basemapStatus: "loading",
			}),
		).toBe(false);
		// Once ready, nothing is pending.
		expect(
			basemapSwitchPending({
				basemap: "vietmap",
				activeBasemap: "vietmap",
				basemapStatus: "idle",
			}),
		).toBe(false);
		// The plain background arrives at once; it never waits.
		expect(
			basemapSwitchPending({
				basemap: "local",
				activeBasemap: "vietmap",
				basemapStatus: "loading",
			}),
		).toBe(false);
	});

	test("the camera is read whole, so Phú Xuân keeps its centre and zoom", () => {
		// Phú Xuân (19753) as the map holds it before a WeMap ↔ VIETMAP switch.
		const before = readMapCamera(cameraSource());
		expect(before).toEqual({
			center: [107.5844, 16.4637],
			zoom: 13.5,
			pitch: 0,
			bearing: 0,
		});
		expect(readMapCamera(cameraSource())).toEqual(before);

		// A half-built map reports a NaN zoom; it never replaces a camera.
		expect(readMapCamera(cameraSource(Number.NaN))).toBeNull();
	});
});

describe("the floating AI button steps aside for the map", () => {
	const props = {
		locale: "vi" as const,
		data: {},
		scope: {
			wards: ["19753"],
			centers: [{ lon: 107.5844, lat: 16.4637 }],
			industry: "cafe" as const,
			radiusKm: 0.5,
		},
	};

	test("it hides when the map is scrolled past, and comes back", () => {
		const past = renderToStaticMarkup(
			createElement(HueAiDrawer, { ...props, launcherHidden: true }),
		);
		expect(past).toContain('data-testid="hue-ai-launcher"');
		expect(past).toMatch(/data-testid="hue-ai-launcher"[^>]*hidden/);

		const back = renderToStaticMarkup(createElement(HueAiDrawer, props));
		expect(back).not.toMatch(/data-testid="hue-ai-launcher"[^>]*hidden/);
	});

	test("it is not the header trigger, so hiding it keeps the header one", () => {
		const markup = renderToStaticMarkup(createElement(HueAiDrawer, props));
		expect(markup).not.toContain("site-ai-trigger");
	});
});
