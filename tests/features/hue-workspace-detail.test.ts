import { describe, expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	collapsedSheetHeight,
	detailGlance,
	focusLabel,
	HueDetailPanel,
	nearestSheetSize,
	sheetHeight,
	stepSheet,
} from "../../src/features/hue/hue-detail-panel";
import {
	failureCodes,
	failureText,
	fill,
	type SheetSize,
	type WorkspaceCopy,
	workspaceCopy,
} from "../../src/features/hue/hue-workspace-copy";
import type { Data, Layer, Selection } from "../../src/features/hue/model";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const ward = (
	code: string,
	name: string,
	population?: number,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Polygon", coordinates: [] },
	properties: {
		id: code,
		name,
		code,
		areaKm2: 10.38,
		pcode: `VNM.011.${code}`,
		...(population === undefined ? {} : { population }),
	},
});

const point = (
	kind: "pois" | "companies",
	id: string,
	name: string,
	wardCode: string,
	extra: Record<string, unknown> = {},
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [107.58, 16.47] },
	properties: {
		id,
		name,
		kind: kind === "pois" ? "cafe" : "company",
		ward: wardCode,
		...extra,
	},
});

const road = (id: string, name: string, kind: string): GeoJSON.Feature => ({
	type: "Feature",
	geometry: {
		type: "LineString",
		coordinates: [
			[107.57, 16.46],
			[107.58, 16.47],
		],
	},
	properties: { id, name, kind, alley: false },
});

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const collections = {
	wards: collection([ward("90001", "Phường Phú Xuân", 130_247)]),
	pois: collection([point("pois", "node/1", "", "90001")]),
	companies: collection([]),
	roads: collection([road("way/1", "Đường Nguyễn Huệ", "residential")]),
};

const visible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const shone = (): Selection => ({
	dataset: "wards",
	feature: collections.wards.features[0],
});

// React 19 types put `children` in the provider props, but the linter requires
// the third createElement argument; the same widening is used elsewhere.
const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function renderPanel(
	locale: Locale,
	selection: Selection | null,
	sheet: SheetSize = "half",
	data: Data = collections,
): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(HueDetailPanel, {
				selection,
				visible,
				collections: data,
				points: data,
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
		),
	);
}

describe("workspace copy", () => {
	test("keeps Vietnamese and English structurally identical", () => {
		const shape = (value: unknown): unknown => {
			if (typeof value === "string")
				return [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
			if (Array.isArray(value)) return value.map(shape);
			if (value && typeof value === "object")
				return Object.fromEntries(
					Object.entries(value).map(([key, entry]) => [key, shape(entry)]),
				);
			return typeof value;
		};
		expect(shape(workspaceCopy.vi)).toEqual(shape(workspaceCopy.en));
	});

	test("keeps the Vietnamese labels the page is checked against", () => {
		const vi = workspaceCopy.vi;
		expect(vi.detail.clear).toBe("Bỏ lựa chọn");
		expect(vi.alleyLabel).toBe("Chỉ giữ kiệt, ngõ, ngách có tên");
		expect(vi.detail.noCompanies).toBe("Chưa ghi nhận công ty hay cơ sở");
		expect(vi.detail.numberUnit).toContain("người");
		expect(vi.panels.layers).toBe("Lớp dữ liệu");
		expect(vi.detail.heading).toBe("Chi tiết lựa chọn");
	});

	test("switches every shell label to English", () => {
		const en = workspaceCopy.en;
		expect(en.detail.clear).toBe("Clear selection");
		expect(en.alleyLabel).toBe("Keep only named alleys and lanes");
		expect(en.detail.unnamed).toBe("Unnamed feature");
		expect(en.sources.heading).toBe("Sources, licences and limits");
		expect(en.layerLabels.companies).toBe("Businesses and sites");
		// No Vietnamese left in the labels the shell renders itself.
		for (const label of Object.values(en.layerLabels))
			expect(label).not.toMatch(/[àáảãạăâđêôơư]/i);
	});

	test("names the Overture source, its licence and the counting limits", () => {
		const text = (copy: WorkspaceCopy) =>
			copy.sources.items
				.flat()
				.map((part) => (typeof part === "string" ? part : part.label))
				.join(" ");
		const en = text(workspaceCopy.en);
		expect(en).toContain("Overture Maps Places");
		expect(en).toContain("CDLA-Permissive-2.0");
		expect(en).toContain("18/11/2026");
		expect(en).not.toContain("steel-roofing");
		const vi = text(workspaceCopy.vi);
		expect(vi).toContain("Overture Maps Places");
		expect(vi).toContain("CDLA-Permissive-2.0");
		expect(vi).toContain("18/11/2026");
		expect(vi).toContain("762");
		expect(vi).not.toContain("tôn thép");
	});

	test("fills placeholders and leaves unknown names alone", () => {
		expect(
			fill("{shown} / {total} đoạn đường", { shown: "1.234", total: 9 }),
		).toBe("1.234 / 9 đoạn đường");
		expect(fill("{count} người", {})).toBe("{count} người");
	});

	test("localises a load failure without hiding the HTTP status", () => {
		expect(failureText(workspaceCopy.vi, failureCodes.shape)).toBe(
			"Định dạng tệp dữ liệu bản đồ không hợp lệ",
		);
		expect(failureText(workspaceCopy.en, failureCodes.shape)).toBe(
			"The map data file format is invalid",
		);
		expect(failureText(workspaceCopy.en, failureCodes.network)).toBe(
			"The file could not be loaded",
		);
		expect(failureText(workspaceCopy.vi, "HTTP 404")).toBe("Lỗi: HTTP 404");
		expect(failureText(workspaceCopy.en, "HTTP 404")).toBe("Error: HTTP 404");
	});
});

describe("detail sheet sizes", () => {
	test("keeps the collapsed height in step with the stylesheet", () => {
		expect(collapsedSheetHeight).toBe(184);
		expect(sheetHeight("collapsed", 844)).toBe(184);
		expect(sheetHeight("half", 844)).toBeCloseTo(362.92, 1);
		expect(sheetHeight("full", 844)).toBeCloseTo(742.72, 1);
	});

	test("never leaves the short viewport for a full sheet", () => {
		expect(sheetHeight("full", 400)).toBe(336);
		expect(sheetHeight("full", 768)).toBeCloseTo(675.84, 1);
	});

	test("snaps a dragged height to the nearest size", () => {
		expect(nearestSheetSize(150, 844)).toBe("collapsed");
		expect(nearestSheetSize(460, 844)).toBe("half");
		expect(nearestSheetSize(800, 844)).toBe("full");
	});

	test("steps through the three sizes without leaving them", () => {
		expect(stepSheet("collapsed", 1)).toBe("half");
		expect(stepSheet("half", 1)).toBe("full");
		expect(stepSheet("full", 1)).toBe("full");
		expect(stepSheet("full", -1)).toBe("half");
		expect(stepSheet("collapsed", -1)).toBe("collapsed");
	});
});

describe("focus heading and glance", () => {
	test("keeps a geographic name identical in both locales", () => {
		const selection = shone();
		expect(focusLabel(selection, "vi", workspaceCopy.vi)).toBe(
			"Phường Phú Xuân",
		);
		expect(focusLabel(selection, "en", workspaceCopy.en)).toBe(
			"Phường Phú Xuân",
		);
	});

	test("shows the OSM reference and street type for an unnamed road", () => {
		const selection: Selection = {
			dataset: "roads",
			feature: road("way/4848", "", "residential"),
		};
		for (const locale of ["vi", "en"] as const) {
			const html = renderPanel(locale, selection);
			expect(html).toContain("way/4848");
			expect(html).toContain(
				locale === "vi" ? "Đường khu dân cư" : "Residential street",
			);
		}
	});
	test("names an unnamed point by its kind", () => {
		const selection: Selection = {
			dataset: "pois",
			feature: collections.pois.features[0],
		};
		expect(focusLabel(selection, "vi", workspaceCopy.vi)).toBe(
			"Đối tượng chưa có tên · Quán cà phê",
		);
		expect(focusLabel(selection, "en", workspaceCopy.en)).toBe(
			"Unnamed feature · Café",
		);
	});

	test("gives the ward its population and area in locale numbers", () => {
		expect(detailGlance(shone(), collections, "vi", workspaceCopy.vi)).toEqual([
			"130.247 người",
			"10,38 km²",
		]);
		expect(detailGlance(shone(), collections, "en", workspaceCopy.en)).toEqual([
			"130,247 people",
			"10.38 km²",
		]);
	});

	test("drops a missing population instead of printing a dash", () => {
		const data = {
			...collections,
			wards: collection([ward("90002", "Xã A Lưới")]),
		};
		const selection: Selection = {
			dataset: "wards",
			feature: data.wards.features[0],
		};
		expect(detailGlance(selection, data, "vi", workspaceCopy.vi)).toEqual([
			"10,38 km²",
		]);
	});
});

describe("HueDetailPanel", () => {
	test("keeps the Vietnamese detail card and its pinned close button", () => {
		const html = renderPanel("vi", shone());
		expect(html).toContain('id="hue-detail-heading">Chi tiết lựa chọn');
		expect(html).toContain(">Bỏ lựa chọn<");
		expect(html).toContain("người");
		expect(html).toContain("Chưa ghi nhận công ty hay cơ sở");
		expect(html).toContain("10,38 km²");
		expect(html).toContain("Phường Phú Xuân");
		// The close button sits in the pinned head, before the scrolling body.
		expect(html.indexOf('class="hue-clear"')).toBeLessThan(
			html.indexOf('id="hue-detail-body"'),
		);
	});

	test("renders the English card under the en locale", () => {
		const html = renderPanel("en", shone());
		expect(html).toContain('id="hue-detail-heading">Selection details');
		expect(html).toContain(">Clear selection<");
		expect(html).toContain("130,247 people");
		expect(html).toContain("No businesses or sites recorded");
		expect(html).not.toContain("Bỏ lựa chọn");
		expect(html).not.toContain("người");
	});

	test("shows exactly one visible focus heading", () => {
		for (const selection of [
			shone(),
			{ dataset: "roads", feature: collections.roads.features[0] } as Selection,
		]) {
			const html = renderPanel("en", selection as Selection);
			expect(html.match(/class="hue-focus"/g) ?? []).toHaveLength(1);
		}
	});

	test("keeps the glance inside the head for the collapsed sheet", () => {
		const html = renderPanel("vi", shone(), "collapsed");
		expect(html).toContain('data-sheet="collapsed"');
		expect(html).toContain("hue-detail-glance");
		expect(html.indexOf("hue-detail-glance")).toBeLessThan(
			html.indexOf('id="hue-detail-body"'),
		);
		expect(html).toContain("130.247 người");
	});

	test("offers one labelled handle with three sizes", () => {
		const html = renderPanel("vi", shone(), "full");
		expect(html).toContain("hue-sheet-handle");
		expect(html).toContain('aria-controls="hue-detail-body"');
		expect(html).toContain('aria-expanded="true"');
		expect(html).toContain("Thu gọn");
		const collapsed = renderPanel("vi", shone(), "collapsed");
		expect(collapsed).toContain('aria-expanded="false"');
	});

	test("explains an empty selection and a hidden layer", () => {
		const empty = renderPanel("en", null);
		expect(empty).toContain('id="hue-detail-heading">Pick a feature');
		expect(empty).toContain("hue-detail-body");
		expect(empty).not.toContain("hue-clear");
		expect(empty).not.toContain("hue-focus");

		const hidden = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "en" },
				createElement(HueDetailPanel, {
					selection: shone(),
					visible: { ...visible, wards: false, population: false },
					collections,
					points: collections,
					wardFilters: {
						admin: "all",
						codes: [],
						bins: [],
						metric: "population",
						binMode: "equal",
						binCount: 4,
						opacity: 0.35,
					} as never,
					sheet: "half",
					onSheet: () => undefined,
					onClear: () => undefined,
				}),
			),
		);
		expect(hidden).toContain("Selection cleared because this layer is off");
		expect(hidden).not.toContain("hue-focus");
	});
});
