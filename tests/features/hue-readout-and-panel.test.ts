import { describe, expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	formatCopyGeoJson,
	formatCopyLatLon,
	HueMapReadout,
	hueReadoutFormats,
	hueReadoutText,
	resolveReadoutSource,
	selectedPointFromSelection,
} from "../../src/features/hue/HueMapReadout";
import { HueDetailPanel } from "../../src/features/hue/hue-detail-panel";
import {
	generateHueIconSvg,
	HUE_ALL_ICON_KEYS,
	HUE_CATEGORY_ICON_KEYS,
	HUE_ICON_SPECS,
	hueIconDataUrl,
	mapCategoryToIconKey,
} from "../../src/features/hue/hue-map-icons";
import type { SheetSize } from "../../src/features/hue/hue-workspace-copy";
import type { Data, Layer, Selection } from "../../src/features/hue/model";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function renderWithLocale(locale: Locale, node: ReactElement): string {
	return renderToStaticMarkup(createElement(Provider, { locale }, node));
}

const phuXuanWard: GeoJSON.Feature = {
	type: "Feature",
	geometry: {
		type: "Polygon",
		coordinates: [
			[
				[107.55, 16.46],
				[107.59, 16.46],
				[107.59, 16.49],
				[107.55, 16.49],
				[107.55, 16.46],
			],
		],
	},
	properties: {
		id: "19753",
		name: "Phường Phú Xuân",
		code: "19753",
		population: 130_247,
		areaKm2: 10.38,
		pcode: "VNM.011.019",
	},
};

const samplePoi: GeoJSON.Feature = {
	type: "Feature",
	geometry: { type: "Point", coordinates: [107.57602, 16.47388] },
	properties: {
		id: "node/42",
		name: "Cà phê Huế",
		kind: "cafe",
		ward: "19753",
	},
};

const sampleCollections: Data = {
	wards: { type: "FeatureCollection", features: [phuXuanWard] },
	pois: { type: "FeatureCollection", features: [samplePoi] },
	companies: { type: "FeatureCollection", features: [] },
	roads: { type: "FeatureCollection", features: [] },
};

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

function renderDetailPanel(
	locale: Locale,
	selection: Selection | null,
	sheet: SheetSize = "half",
): string {
	return renderWithLocale(
		locale,
		createElement(HueDetailPanel, {
			selection,
			visible: allVisible,
			collections: sampleCollections,
			points: sampleCollections,
			wardFilters: {
				admin: "all",
				codes: [],
				bins: [],
				metric: "population",
				binMode: "equal",
				binCount: 4,
				opacity: 0.35,
			} as never,
			sheet,
			onSheet: () => undefined,
			onClear: () => undefined,
		}),
	);
}

describe("V5 · industry-shaped SVG map icons", () => {
	test("defines the exact §4.2 category palette hex codes and labels", () => {
		expect(HUE_ICON_SPECS.coffee.color).toBe("#B0511B");
		expect(HUE_ICON_SPECS.coffee.shape).toBe("circle");
		expect(HUE_ICON_SPECS.coffee.label.vi).toBe("Cà phê");

		expect(HUE_ICON_SPECS.utensils.color).toBe("#9A4A2E");
		expect(HUE_ICON_SPECS.utensils.shape).toBe("square");
		expect(HUE_ICON_SPECS.utensils.label.vi).toBe("Nhà hàng");

		expect(HUE_ICON_SPECS["bed-double"].color).toBe("#086B60");
		expect(HUE_ICON_SPECS["bed-double"].shape).toBe("rounded");
		expect(HUE_ICON_SPECS["bed-double"].label.vi).toBe("Khách sạn");

		expect(HUE_ICON_SPECS.landmark.color).toBe("#7D2419");
		expect(HUE_ICON_SPECS.landmark.shape).toBe("diamond");
		expect(HUE_ICON_SPECS.landmark.label.vi).toBe("Di tích");

		expect(HUE_ICON_SPECS["building-2"].color).toBe("#174B68");
		expect(HUE_ICON_SPECS["building-2"].shape).toBe("company");
		expect(HUE_ICON_SPECS["building-2"].label.vi).toBe("Doanh nghiệp");

		expect(HUE_ICON_SPECS["graduation-cap"].color).toBe("#0891B2");
		expect(HUE_ICON_SPECS["graduation-cap"].shape).toBe("square");
		expect(HUE_ICON_SPECS["graduation-cap"].label.vi).toBe("Giáo dục");

		expect(HUE_ICON_SPECS.hospital.color).toBe("#C62828");
		expect(HUE_ICON_SPECS.hospital.shape).toBe("square");
		expect(HUE_ICON_SPECS.hospital.label.vi).toBe("Y tế");

		expect(HUE_ICON_SPECS["map-pin"].color).toBe("#0F766E");
		expect(HUE_ICON_SPECS["map-pin"].label.vi).toBe("Đang chọn");
	});

	test("produces the five V5 silhouettes and preserves the separate selected pin", () => {
		const glyphs = new Set<string>();
		for (const key of HUE_CATEGORY_ICON_KEYS) {
			const spec = HUE_ICON_SPECS[key];
			expect(spec.shape).not.toBe("pin");
			const svg = generateHueIconSvg(key);
			expect(svg).toContain(`width="${spec.size}" height="${spec.size}"`);
			glyphs.add(spec.shape);
		}
		expect(glyphs.size).toBe(5);
		expect([...glyphs]).toEqual(
			expect.arrayContaining([
				"circle",
				"square",
				"rounded",
				"diamond",
				"company",
			]),
		);
	});

	test("produces 36-40px selected map-pin SVG with #0F766E fill, 2px white stroke, and bottom-center anchor", () => {
		const spec = HUE_ICON_SPECS["map-pin"];
		expect(spec.size).toBeGreaterThanOrEqual(36);
		expect(spec.size).toBeLessThanOrEqual(40);
		expect(spec.anchor).toBe("bottom");

		const svg = generateHueIconSvg("map-pin");
		expect(svg).toContain('width="38" height="38" viewBox="0 0 38 38"');
		expect(svg).toContain('fill="#0F766E"');
		expect(svg).toContain('stroke="#FFFFFF" stroke-width="2"');
		// Bottom tip sits at horizontal center x=19, bottom edge y=36.
		expect(svg).toContain("19 36");
	});

	test("builds loadable UTF-8 SVG data URLs for MapLibre map.addImage()", () => {
		for (const key of HUE_ALL_ICON_KEYS) {
			const url = hueIconDataUrl(key);
			expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
			const decoded = decodeURIComponent(
				url.replace("data:image/svg+xml;charset=utf-8,", ""),
			);
			expect(decoded).toBe(generateHueIconSvg(key));
		}
	});

	test("maps repo POI groups, OSM kinds, and company kinds to the 7 category icons", () => {
		expect(mapCategoryToIconKey("cafe")).toBe("coffee");
		expect(mapCategoryToIconKey("Cà phê")).toBe("coffee");
		expect(mapCategoryToIconKey("restaurant")).toBe("utensils");
		expect(mapCategoryToIconKey("food")).toBe("utensils");
		expect(mapCategoryToIconKey("hotel")).toBe("bed-double");
		expect(mapCategoryToIconKey("lodging")).toBe("bed-double");
		expect(mapCategoryToIconKey("heritage")).toBe("landmark");
		expect(mapCategoryToIconKey("museum")).toBe("landmark");
		expect(mapCategoryToIconKey("place_of_worship")).toBe("landmark");
		expect(mapCategoryToIconKey("school")).toBe("graduation-cap");
		expect(mapCategoryToIconKey("education")).toBe("graduation-cap");
		expect(mapCategoryToIconKey("hospital")).toBe("hospital");
		expect(mapCategoryToIconKey("pharmacy")).toBe("hospital");
		expect(mapCategoryToIconKey("company", "companies")).toBe("building-2");
		expect(mapCategoryToIconKey("unknown_kind", "companies")).toBe(
			"building-2",
		);
		expect(mapCategoryToIconKey(null)).toBe("building-2");
	});
});

describe("§4.3 · coordinate HUD copy formatting, precision, and source clarity", () => {
	test("formats standard dot-decimal lat, lon and GeoJSON [lon, lat] copy strings", () => {
		expect(formatCopyLatLon(16.47388, 107.57602)).toBe("16.47388, 107.57602");
		expect(formatCopyGeoJson(16.47388, 107.57602)).toBe(
			"[107.57602, 16.47388]",
		);
		expect(formatCopyLatLon(Number.NaN, 107.57602)).toBe("");
		expect(formatCopyGeoJson(95, 107.57602)).toBe("");
	});

	test("preserves raw unrounded precision across DD / DMS / UTM / WGS84 switches", () => {
		const raw = { lng: 107.5760234, lat: 16.4738819 };
		const outputs = hueReadoutFormats.map((fmt) => hueReadoutText(raw, fmt));
		expect(outputs[0]).toBe("16.47388, 107.57602");
		expect(outputs[1]).toContain("°");
		expect(outputs[2]).toContain("48N");
		expect(outputs[3]).toContain("16.4738819");
		expect(outputs[3]).toContain("107.5760234");
		// Switching back to DD keeps reading the untouched raw numbers.
		expect(hueReadoutText(raw, "dd")).toBe("16.47388, 107.57602");
	});

	test("distinguishes Selected point > Cursor > Map center and never fabricates a ward centroid", () => {
		const center = { lng: 107.58, lat: 16.46 };
		const cursor = { lng: 107.59, lat: 16.47 };
		const pinned = { lat: 16.47388, lon: 107.57602, label: "Cà phê Huế" };

		expect(
			resolveReadoutSource({ selectedPoint: pinned, cursor, center }),
		).toEqual({
			source: "selected",
			point: { lng: 107.57602, lat: 16.47388 },
		});
		expect(
			resolveReadoutSource({ selectedPoint: null, cursor, center }),
		).toEqual({
			source: "cursor",
			point: cursor,
		});
		expect(
			resolveReadoutSource({ selectedPoint: null, cursor: null, center }),
		).toEqual({
			source: "center",
			point: center,
		});

		expect(
			selectedPointFromSelection({ dataset: "wards", feature: phuXuanWard }),
		).toBeNull();
		expect(
			selectedPointFromSelection({ dataset: "pois", feature: samplePoi }),
		).toEqual({
			lat: 16.47388,
			lon: 107.57602,
			label: "Cà phê Huế",
		});
	});

	test("renders selected point source, unpin control, and GeoJSON copy button in VI and EN", () => {
		const viSelected = renderWithLocale(
			"vi",
			createElement(HueMapReadout, {
				map: null,
				locale: "vi",
				selectedPoint: { lat: 16.47388, lon: 107.57602, label: "Cà phê Huế" },
				onUnpin: () => undefined,
			}),
		);
		expect(viSelected).toContain('data-source="selected"');
		expect(viSelected).toContain("Điểm đã chọn");
		expect(viSelected).toContain("16.47388, 107.57602");
		expect(viSelected).toContain("hue-readout-copy-geojson");
		expect(viSelected).toContain("[107.57602, 16.47388]");
		expect(viSelected).toContain("Bỏ ghim điểm");

		const enSelected = renderWithLocale(
			"en",
			createElement(HueMapReadout, {
				map: null,
				locale: "en",
				selectedPoint: { lat: 16.47388, lon: 107.57602 },
			}),
		);
		expect(enSelected).toContain('data-source="selected"');
		expect(enSelected).toContain("Selected point");

		const enCenter = renderWithLocale(
			"en",
			createElement(HueMapReadout, { map: null, locale: "en" }),
		);
		expect(enCenter).toContain('data-source="center"');
		expect(enCenter).toContain("Map center");
	});
});

describe("§3.2 · detail panel deduplication and clear toggle labels", () => {
	test("renders Phú Xuân population & area ONCE and omits CHI TIẾT ĐỊA BÀN duplication", () => {
		const viHtml = renderDetailPanel(
			"vi",
			{ dataset: "wards", feature: phuXuanWard },
			"half",
		);
		expect(viHtml).toContain("Phường Phú Xuân");
		expect(viHtml).toContain("19753");
		expect(viHtml.match(/130\.247/g) ?? []).toHaveLength(1);
		expect(viHtml.match(/10,38\s*km²/g) ?? []).toHaveLength(1);
		expect(viHtml).not.toContain("Chi tiết địa bàn");
		expect(viHtml).not.toContain("CHI TIẾT ĐỊA BÀN");

		const enHtml = renderDetailPanel(
			"en",
			{ dataset: "wards", feature: phuXuanWard },
			"half",
		);
		expect(enHtml.match(/130,247/g) ?? []).toHaveLength(1);
		expect(enHtml.match(/10\.38\s*km²/g) ?? []).toHaveLength(1);
		expect(enHtml).not.toContain("Unit detail");
	});

	test("tucks OCHA code VNM.011.019 inside a collapsed <details> disclosure", () => {
		const viHtml = renderDetailPanel(
			"vi",
			{ dataset: "wards", feature: phuXuanWard },
			"half",
		);
		const detailsMatch = /<details\b[^>]*>([\s\S]*?)<\/details>/.exec(viHtml);
		expect(detailsMatch).not.toBeNull();
		expect(detailsMatch?.[0]).not.toMatch(/<details[^>]*\bopen\b/);
		expect(detailsMatch?.[1]).toContain("Nguồn &amp; mã hành chính");
		expect(detailsMatch?.[1]).toContain("VNM.011.019");

		const enHtml = renderDetailPanel(
			"en",
			{ dataset: "wards", feature: phuXuanWard },
			"half",
		);
		const enDetailsMatch = /<details\b[^>]*>([\s\S]*?)<\/details>/.exec(enHtml);
		expect(enDetailsMatch).not.toBeNull();
		expect(enDetailsMatch?.[1]).toContain("Source &amp; admin IDs");
		expect(enDetailsMatch?.[1]).toContain("VNM.011.019");
	});

	test('replaces "Một nửa" / "Half height" with clear Collapse / Expand labels', () => {
		const viExpanded = renderDetailPanel(
			"vi",
			{ dataset: "wards", feature: phuXuanWard },
			"half",
		);
		expect(viExpanded).not.toContain("Một nửa");
		expect(viExpanded).toContain('aria-expanded="true"');
		expect(viExpanded).toContain("Thu gọn");

		const viCollapsed = renderDetailPanel(
			"vi",
			{ dataset: "wards", feature: phuXuanWard },
			"collapsed",
		);
		expect(viCollapsed).not.toContain("Một nửa");
		expect(viCollapsed).toContain('aria-expanded="false"');
		expect(viCollapsed).toContain("Mở rộng");

		const enExpanded = renderDetailPanel(
			"en",
			{ dataset: "wards", feature: phuXuanWard },
			"half",
		);
		expect(enExpanded).not.toContain("Half height");
		expect(enExpanded).toContain('aria-expanded="true"');
		expect(enExpanded).toContain("Collapse");

		const enCollapsed = renderDetailPanel(
			"en",
			{ dataset: "wards", feature: phuXuanWard },
			"collapsed",
		);
		expect(enCollapsed).toContain('aria-expanded="false"');
		expect(enCollapsed).toContain("Expand");
	});
});
