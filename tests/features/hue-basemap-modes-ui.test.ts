import { describe, expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	HueMapModes,
	type HueMapModesProps,
} from "../../src/features/hue/HueMapModes";
import {
	UnifiedBasemapMenu,
	type UnifiedBasemapMenuProps,
} from "../../src/features/hue/HueMapProviders";
import {
	hueBasemapAttributionFor,
	hueMapModes,
} from "../../src/features/hue/hue-basemap";
import { workspaceCopy } from "../../src/features/hue/hue-workspace-copy";
import type { Data } from "../../src/features/hue/model";
import {
	WardControls,
	type WardControlsProps,
} from "../../src/features/hue/WardControls";
import { initialWards } from "../../src/features/hue/wards";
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

const BasemapMenu = UnifiedBasemapMenu as unknown as (
	props: UnifiedBasemapMenuProps,
) => ReactElement;

const Wards = WardControls as unknown as (
	props: WardControlsProps,
) => ReactElement;

function render(locale: Locale, props: HueMapModesProps): string {
	return renderToStaticMarkup(
		createElement(Provider, { locale }, createElement(Modes, props)),
	);
}

function renderMenu(locale: Locale, props: UnifiedBasemapMenuProps): string {
	return renderToStaticMarkup(
		createElement(Provider, { locale }, createElement(BasemapMenu, props)),
	);
}

function renderWards(locale: Locale, props: WardControlsProps): string {
	return renderToStaticMarkup(
		createElement(Provider, { locale }, createElement(Wards, props)),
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

	test("omits inline credit anchors from the switcher while keeping attribution metadata", () => {
		for (const mode of hueMapModes) {
			const html = render("vi", { mode, onModeChange: noop });
			expect(html).not.toContain("hue-map-modes-credit");
			expect(html).not.toContain('href="https://docs.wemap.asia/web-sdk"');
			const credit = hueBasemapAttributionFor(mode);
			expect(credit.href).toBe("https://docs.wemap.asia/web-sdk");
			expect(credit.vi).toContain("WeMap");
			expect(credit.vi).toContain("OpenStreetMap");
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

	test("never mentions WeMap sáng/light/vector when basemap is vietmap", () => {
		for (const locale of ["vi", "en"] as const) {
			for (const mode of hueMapModes) {
				const html = render(locale, {
					mode,
					basemap: "vietmap",
					onModeChange: noop,
				});
				expect(html).not.toContain("WeMap sáng");
				expect(html).not.toContain("WeMap light");
				expect(html).not.toContain("WeMap vector");
				expect(html).not.toContain("vector WeMap");
				expect(html).toContain(
					locale === "vi" ? "VIETMAP sáng" : "VIETMAP light",
				);
				expect(html).toContain("VIETMAP");
			}
		}
	});

	test("shows temporary neutral light override notice in Original mode", () => {
		const vi = render("vi", {
			mode: "light",
			basemap: "vietmap",
			temporaryLightOverride: true,
			onModeChange: noop,
		});
		expect(vi).toContain("Chế độ Nguyên bản tạm dùng nền sáng trung tính");

		const en = render("en", {
			mode: "light",
			basemap: "vietmap",
			temporaryLightOverride: true,
			onModeChange: noop,
		});
		expect(en).toContain("Original mode temporarily uses neutral light style");
	});
});

describe("Unified basemap source menu and VIETMAP purpose modes", () => {
	test("keeps the unavailable WeMap item disabled with a reason and marks the active source", () => {
		const localOnly = renderMenu("vi", {
			online: false,
			vietmapAvailable: false,
			basemap: "local",
			onChange: noop,
			defaultOpen: true,
		});
		expect(localOnly).toContain('aria-haspopup="menu"');
		expect(localOnly).toContain('aria-expanded="true"');
		expect(localOnly).toContain('role="menu"');
		expect(localOnly).toContain("Nền nội bộ");
		expect(localOnly).toContain("✓");
		const wemapItem = [...localOnly.matchAll(/<button\b[^>]*>/g)]
			.map((match) => match[0])
			.find((tag) => tag.includes('data-source="wemap"'));
		expect(wemapItem).toBeDefined();
		expect(wemapItem).toContain("disabled");
		expect(localOnly).toContain("Chưa cấu hình WeMap");
		expect(localOnly).not.toContain('data-source="vietmap"');

		const allThree = renderMenu("en", {
			online: true,
			vietmapAvailable: true,
			basemap: "vietmap",
			onChange: noop,
			defaultOpen: true,
		});
		expect(allThree).toContain('data-source="vietmap"');
		expect(allThree).toContain('data-source="wemap"');
		expect(allThree).toContain('data-source="local"');
		expect(allThree).toContain("Local basemap");
	});

	test("shows loading and fallback reason with retry action", () => {
		const loading = renderMenu("vi", {
			online: true,
			vietmapAvailable: true,
			basemap: "vietmap",
			loading: true,
			onChange: noop,
			defaultOpen: true,
		});
		expect(loading).toContain('data-basemap-status="loading"');
		expect(loading).toContain("Đang tải…");

		const fallback = renderMenu("vi", {
			online: true,
			vietmapAvailable: true,
			basemap: "vietmap",
			activeSource: "local",
			fallbackReason: "HTTP 502",
			onRetry: noop,
			onChange: noop,
			defaultOpen: true,
		});
		expect(fallback).toContain('data-basemap-status="fallback"');
		expect(fallback).toContain("Nền nội bộ");
		expect(fallback).toContain("Đang dùng dự phòng");
		expect(fallback).toContain("HTTP 502");
		expect(fallback).toContain("Thử lại");
	});

	test("renders 3 VIETMAP purpose modes, reset action, and custom indicators", () => {
		const vi = renderMenu("vi", {
			online: false,
			vietmapAvailable: true,
			basemap: "vietmap",
			vietmapPurpose: "original",
			onVietmapPurposeChange: noop,
			onResetDefaults: noop,
			customInOriginal: true,
			temporaryLightOverride: true,
			onChange: noop,
		});
		expect(vi).toContain("Nguyên bản");
		expect(vi).toContain("Khám phá");
		expect(vi).toContain("Phân tích");
		expect(vi).toContain("Khôi phục mặc định");
		expect(vi).toContain("Đang tuỳ chỉnh lớp trên nền Nguyên bản");
		expect(vi).toContain("Chế độ Nguyên bản tạm dùng nền sáng trung tính");

		const en = renderMenu("en", {
			online: false,
			vietmapAvailable: true,
			basemap: "vietmap",
			vietmapPurpose: "analysis",
			onVietmapPurposeChange: noop,
			onResetDefaults: noop,
			onChange: noop,
		});
		expect(en).toContain("Original");
		expect(en).toContain("Explore");
		expect(en).toContain("Analysis");
		expect(en).toContain("Reset defaults");
	});
});

describe("WardControls auto vs manual opacity", () => {
	const emptyData: Data = {
		wards: { type: "FeatureCollection", features: [] },
		pois: { type: "FeatureCollection", features: [] },
		companies: { type: "FeatureCollection", features: [] },
		roads: { type: "FeatureCollection", features: [] },
	};

	test("indicates Auto when vietmapAutoOpacity is active and opacityManual is false", () => {
		const viAuto = renderWards("vi", {
			data: emptyData,
			filters: { ...initialWards, opacityManual: false },
			onChange: noop,
			selection: null,
			onSelect: noop,
			vietmapAutoOpacity: true,
			effectiveOpacity: 0.15,
		});
		expect(viAuto).toContain("15%");
		expect(viAuto).toContain("Tự động");
		expect(viAuto).toContain('min="0"');

		const enManual = renderWards("en", {
			data: emptyData,
			filters: { ...initialWards, opacity: 0, opacityManual: true },
			onChange: noop,
			selection: null,
			onSelect: noop,
			vietmapAutoOpacity: true,
			onResetOpacityAuto: noop,
		});
		expect(enManual).toContain("0%");
		expect(enManual).toContain('class="hue-ward-opacity-reset"');
		expect(enManual).toContain("Auto");
	});
});

describe("Workspace copy additions for VIETMAP & basemap menu", () => {
	test("provides bilingual extra labels, hidden reasons, and co-located picker copy", () => {
		expect(workspaceCopy.vi.labels.on).toBe("Nhãn bổ sung: bật");
		expect(workspaceCopy.vi.labels.off).toBe("Nhãn bổ sung: tắt");
		expect(workspaceCopy.en.labels.on).toBe("Extra labels: on");
		expect(workspaceCopy.en.labels.off).toBe("Extra labels: off");
		expect(workspaceCopy.vi.hiddenReasons["mode-original"]).toBe(
			"Ẩn ở chế độ Nguyên bản",
		);
		expect(workspaceCopy.vi.hiddenReasons["vietmap-explore-default"]).toBe(
			"Mặc định tắt trên VIETMAP Khám phá",
		);
		expect(workspaceCopy.vi.overlapPicker.title).toBe(
			"Chọn cơ sở tại vị trí này",
		);
		expect(workspaceCopy.en.overlapPicker.title).toBe(
			"Select establishment at this location",
		);
	});
});
