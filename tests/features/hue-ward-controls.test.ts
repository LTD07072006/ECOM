import { describe, expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data, Selection } from "../../src/features/hue/model";
import {
	WardControls,
	WardDetailMetric,
} from "../../src/features/hue/WardControls";
import { initialWards, type WardFilters } from "../../src/features/hue/wards";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const square = (
	code: string,
	name: string,
	west: number,
	population: number | undefined,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: {
		type: "Polygon",
		coordinates: [
			[
				[west, 16.4],
				[west + 0.01, 16.4],
				[west + 0.01, 16.41],
				[west, 16.41],
				[west, 16.4],
			],
		],
	},
	properties: {
		id: code,
		name,
		code,
		areaKm2: 10.38,
		...(population === undefined ? {} : { population }),
	},
});

const poi = (id: string, wardCode: string): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [107.58, 16.47] },
	properties: { id, name: "", kind: "cafe", ward: wardCode },
});

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

// Two adjacent wards (w1|w2), one ward reading 0 POI and one with no population.
const wards = collection([
	square("90001", "Phường Phú Xuân", 107.5, 130_247),
	square("90002", "Xã Phong Điền", 107.51, 27_862),
	{
		type: "Feature",
		geometry: { type: "Polygon", coordinates: [] },
		properties: {
			id: "90003",
			name: "Phường Thuận Hóa",
			code: "90003",
			population: 98_923,
			areaKm2: 12,
		},
	},
	{
		type: "Feature",
		geometry: { type: "Polygon", coordinates: [] },
		properties: {
			id: "90004",
			name: "Xã A Lưới 1",
			code: "90004",
			areaKm2: 198.59,
		},
	},
]);

const data: Data = {
	wards,
	pois: collection([
		poi("node/1", "90001"),
		poi("node/2", "90001"),
		poi("node/3", "90002"),
	]),
	companies: collection([]),
};

// React 19 types put `children` in the provider props, but the linter requires
// the third createElement argument. Widening the element type once keeps both.
const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

const wardFeature = (code: string): GeoJSON.Feature => {
	const feature = wards.features.find(
		(entry) => entry.properties?.code === code,
	);
	if (!feature) throw new Error(`missing fixture ward ${code}`);
	return feature;
};

function renderControls(
	locale: Locale,
	filters: WardFilters = initialWards,
	selection: Selection | null = null,
): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(WardControls, {
				data,
				filters,
				onChange: () => undefined,
				selection,
				onSelect: () => undefined,
			}),
		),
	);
}

function renderDetail(
	locale: Locale,
	selection: Selection,
	filters: WardFilters = initialWards,
): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(WardDetailMetric, { data, filters, selection }),
		),
	);
}

describe("WardControls", () => {
	test("renders the Vietnamese controls without a locale provider switch", () => {
		const html = renderControls("vi");
		expect(html).toContain("Phạm vi phường, xã");
		expect(html).toContain("Loại đơn vị hành chính");
		expect(html).toContain("Chỉ tiêu tô màu");
		expect(html).toContain("Chú giải: Dân số hồ sơ");
		expect(html).toContain("Xuất bảng CSV");
		expect(html).toContain("Chưa có dữ liệu · 1 địa bàn");
	});

	test("renders the English controls under the en locale", () => {
		const html = renderControls("en");
		expect(html).toContain("Ward and commune scope");
		expect(html).toContain("Fill metric");
		expect(html).toContain("Legend: Profile population");
		expect(html).toContain("Export CSV table");
		expect(html).toContain("No data · 1 unit");
		expect(html).toContain("administrative reorganisation profile");
		expect(html).not.toContain("Phạm vi phường, xã");
	});

	test("shows one scoped checkbox per ward plus isolate and every class", () => {
		const html = renderControls("en");
		// 4 ward rows + 1 isolate toggle + 5 legend classes.
		expect(html.match(/type="checkbox"/g) ?? []).toHaveLength(10);
		expect(html).toContain("Phường Phú Xuân");
		expect(html).toContain("Show only selected units");
	});

	test("exposes the metric list and the 5–7 class choice", () => {
		const html = renderControls("en");
		const metrics = html.match(/<option[^>]*value="/g) ?? [];
		// 9 metrics + 3 class counts.
		expect(metrics).toHaveLength(12);
		expect(html).toContain('value="7"');
		expect(html).toContain('value="poiPer10k"');
	});

	test("reflects the scope counters and the clamped opacity", () => {
		const html = renderControls(
			"en",
			{ ...initialWards, admin: "commune" },
			null,
		);
		expect(html).toContain(
			"2/4 wards · 0 selected · 1 POI · 0 business sites in scope",
		);
		expect(html).toContain('value="0.82"');
		expect(html).toContain("82%");
	});

	test("labels the legend with unit, period and class counts", () => {
		const html = renderControls("vi");
		expect(html).toContain("Hồ sơ sắp xếp đơn vị hành chính 2025");
		expect(html).toContain("người · ");
		expect(html).toContain("1 địa bàn");
	});

	test("keeps native form semantics: fieldsets, legends and button types", () => {
		const html = renderControls("en");
		expect(html.match(/<fieldset/g)?.length).toBeGreaterThanOrEqual(3);
		expect(html).toContain(
			'<legend class="hue-hint">Administrative unit type</legend>',
		);
		expect(html).toContain("Export boundaries");
		expect(html.match(/<button[^>]*type="button"/g)?.length).toBe(
			html.match(/<button/g)?.length,
		);
		expect(html).toContain('role="status"');
		expect(html).toContain('name="hue-ward-admin"');
		expect(html).toContain('name="hue-ward-mode"');
		// The list filter is bound to its input, not just placed next to it.
		expect(html).toContain('for="hue-ward-filter"');
		expect(html).toContain('id="hue-ward-filter"');
	});

	test("disables isolation while nothing is selected", () => {
		const html = renderControls("en");
		const isolate = html.slice(
			html.indexOf("Show only selected units") - 200,
			html.indexOf("Show only selected units"),
		);
		expect(isolate).toContain("disabled");
		const selected = renderControls("en", {
			...initialWards,
			codes: ["90001"],
		});
		expect(selected).toContain("4/4 wards · 1 selected");
	});

	test("names the ward currently in focus", () => {
		const html = renderControls("vi", initialWards, {
			dataset: "wards",
			feature: wardFeature("90001"),
		});
		expect(html).toContain("Đang xem: Phường Phú Xuân");
	});
});

describe("WardDetailMetric", () => {
	test("shows the selected ward's figure, class, rank and neighbours", () => {
		const html = renderDetail("vi", {
			dataset: "wards",
			feature: wardFeature("90001"),
		});
		expect(html).toContain("Chi tiết địa bàn");
		expect(html).toContain("130.247 người");
		expect(html).toContain("1/3");
		expect(html).toContain("1 đơn vị: Xã Phong Điền");
		expect(html).toContain("Hồ sơ sắp xếp đơn vị hành chính 2025");
		expect(html).toContain("Mã phường, xã");
		expect(html).toContain("90001");
	});

	test("marks a missing figure instead of printing zero", () => {
		const html = renderDetail("en", {
			dataset: "wards",
			feature: wardFeature("90004"),
		});
		expect(html).toContain("No figure for this metric — not a measured zero.");
		expect(html).toContain("Not enough data to rank");
		expect(html).not.toContain("NaN");
	});

	test("follows the selected metric", () => {
		const html = renderDetail(
			"en",
			{ dataset: "wards", feature: wardFeature("90001") },
			{ ...initialWards, metric: "poiPer10k" },
		);
		expect(html).toContain("POI per 10,000 people");
		expect(html).toContain("0.2 places");
		expect(html).toContain("2/3");
	});

	test("renders nothing for a non-ward selection", () => {
		const html = renderDetail("en", {
			dataset: "pois",
			feature: data.pois?.features[0] as GeoJSON.Feature,
		});
		expect(html).toBe("");
	});
});
