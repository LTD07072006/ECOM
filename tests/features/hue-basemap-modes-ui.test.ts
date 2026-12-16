import { describe, expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { hueMapModes } from "../../src/features/hue/hue-basemap";
import {
	HueMapModes,
	type HueMapModesProps,
} from "../../src/features/hue/HueMapModes";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

// React 19 types put `children` in the provider props, but the linter requires
// the third createElement argument. Widening the element type once keeps both.
const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
	children?: unknown;
}) => ReactElement;

const Modes = HueMapModes as unknown as (
	props: HueMapModesProps,
) => ReactElement;

function render(locale: Locale, props: HueMapModesProps): string {
	return renderToStaticMarkup(
		createElement(Provider, { locale }, createElement(Modes, props)),
	);
}

const noop = () => undefined;

describe("Huế basemap mode switcher", () => {
	test("renders one accessible radio per mode with the current one checked", () => {
		const html = render("vi", { mode: "dark", onModeChange: noop });
		const inputs = [
			...html.matchAll(
				/<input[^>]*type="radio"[^>]*name="hue-map-mode"[^>]*>/g,
			),
		].map((match) => match[0]);
		expect(inputs).toHaveLength(hueMapModes.length);
		for (const mode of hueMapModes) expect(html).toContain(`value="${mode}"`);
		const checked = inputs.filter((input) => input.includes("checked"));
		expect(checked).toHaveLength(1);
		expect(checked[0]).toContain('value="dark"');
		expect(html).toContain('data-mode="dark"');
		expect(html).toContain("Chế độ bản đồ");
		expect(html).toContain("Tối (Heatmap)");
		expect(html).toContain("Dùng phím mũi tên");
	});

	test("switching the prop moves the checked thumbnail", () => {
		const html = render("vi", { mode: "3d", onModeChange: noop });
		const checked = [...html.matchAll(/<input[^>]*checked[^>]*>/g)].map(
			([match]) => match,
		);
		expect(checked).toHaveLength(1);
		expect(checked[0]).toContain('value="3d"');
		expect(html).toContain("Bản đồ 3D");
	});

	test("English copy is rendered for an English reader", () => {
		const html = render("en", { mode: "light", onModeChange: noop });
		expect(html).toContain("Basemap mode");
		expect(html).toContain("WeMap light");
		expect(html).toContain("arrow keys");
		expect(html).not.toContain("Chế độ bản đồ");
	});

	test("keeps WeMap and OpenStreetMap attribution on every mode", () => {
		for (const mode of hueMapModes) {
			const html = render("vi", { mode, onModeChange: noop });
			expect(html).toContain('href="https://docs.wemap.asia/web-sdk"');
			expect(html).toContain("WeMap");
			expect(html).toContain("OpenStreetMap");
		}
	});

	test("degrades gracefully when the proxied basemap is down", () => {
		const ready = render("vi", { mode: "dark", onModeChange: noop });
		expect(ready).not.toContain("data-basemap-status");
		const failed = render("vi", {
			mode: "dark",
			onModeChange: noop,
			basemapStatus: "failed",
		});
		expect(failed).toContain('data-basemap-status="failed"');
		expect(failed).toContain("dữ liệu nội bộ");
		// Modes stay selectable: the ward blocks and data layers are local.
		expect([...failed.matchAll(/<input[^>]*disabled/g)]).toHaveLength(0);
		const loading = render("vi", {
			mode: "light",
			onModeChange: noop,
			basemapStatus: "loading",
		});
		expect(loading).toContain('data-basemap-status="loading"');
		expect(loading).toContain("Đang tải");
	});

	test("3D explains that buildings need the WeMap vector when offline", () => {
		const online = render("en", { mode: "3d", onModeChange: noop });
		expect(online).toContain("Ward blocks");
		expect(online).not.toContain("need the WeMap vector");
		const offline = render("en", {
			mode: "3d",
			onModeChange: noop,
			basemapStatus: "unsupported",
		});
		expect(offline).toContain("need the WeMap vector");
	});
});
