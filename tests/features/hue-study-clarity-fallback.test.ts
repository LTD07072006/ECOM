import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueMapFallback } from "../../src/features/hue/HueMap";
import type { Data } from "../../src/features/hue/model";
import { Heritage } from "../../src/features/hue/studies/Heritage";
import type { StudyScope } from "../../src/features/hue/studies/study";
import { WardAnalysis } from "../../src/features/hue/WardAnalysis";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
	children?: ReactElement;
}) => ReactElement;

const wardSquare = (code: string, name: string, lon: number, lat: number) => ({
	type: "Feature" as const,
	properties: { code, id: code, name, population: 10000, areaKm2: 5 },
	geometry: {
		type: "Polygon" as const,
		coordinates: [
			[
				[lon, lat],
				[lon + 0.01, lat],
				[lon + 0.01, lat + 0.01],
				[lon, lat + 0.01],
				[lon, lat],
			],
		],
	},
});

const sampleData: Data = {
	wards: {
		type: "FeatureCollection",
		features: [
			wardSquare("19753", "Phường Phú Xuân", 107.56, 16.46),
			wardSquare("19789", "Phường Thuận Hóa", 107.58, 16.45),
		],
	},
	pois: { type: "FeatureCollection", features: [] },
	city: { type: "FeatureCollection", features: [] },
};

describe("HueMapFallback session-scoped copy, SVG preview, and jump link", () => {
	test("scopes WebGL failure copy to the current browser session and always renders jump link", () => {
		const viStudy = renderToStaticMarkup(
			createElement(HueMapFallback, {
				data: sampleData,
				locale: "vi",
				reason: "unsupported",
				study: true,
				fallbackHref: "#hue-customers-counts",
			}),
		);
		expect(viStudy).toContain(
			"Phiên trình duyệt này hiện không khởi tạo được bản đồ WebGL",
		);
		expect(viStudy).toContain('href="#hue-customers-counts"');
		expect(viStudy).toContain("hue-map-fallback-svg");
		expect(viStudy).toContain("<path");

		const enStudy = renderToStaticMarkup(
			createElement(HueMapFallback, {
				data: sampleData,
				locale: "en",
				reason: "error",
				study: true,
				fallbackHref: "#heritage-counts",
			}),
		);
		expect(enStudy).toContain("in this browser session");
		expect(enStudy).toContain('href="#heritage-counts"');
		expect(enStudy).toContain("hue-map-fallback-svg");
	});

	test("omits SVG preview when ward geometry is unavailable", () => {
		const html = renderToStaticMarkup(
			createElement(HueMapFallback, {
				data: { pois: { type: "FeatureCollection", features: [] } },
				locale: "vi",
				reason: "unsupported",
				study: false,
			}),
		);
		expect(html).not.toContain("hue-map-fallback-svg");
		expect(html).toContain('href="#hue-point-table-heading"');
	});
});

describe("StudyMap WebGL error propagation wiring", () => {
	test("hides floating engine badge and marks style unavailable on WebGL error", () => {
		const studyMap = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/StudyMap.tsx"),
			"utf8",
		);
		expect(studyMap).toContain(
			'handlers.current.onStyleStatusChange?.("unavailable")',
		);
		expect(studyMap).toContain('mapStatus !== "unsupported"');
		expect(studyMap).toContain('mapStatus !== "error"');
		expect(studyMap).toContain("onStatusChange={handleStatusChange}");
		expect(studyMap).toContain("fallbackHref={fallbackHref}");

		const customers = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/Customers.tsx"),
			"utf8",
		);
		expect(customers).toContain("unavailable:");
		expect(customers).toContain('fallbackHref="#hue-customers-counts"');
		expect(customers).toContain('id="hue-customers-counts"');

		const atlas = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/Atlas.tsx"),
			"utf8",
		);
		expect(atlas).toContain('fallbackHref="#hue-atlas-wards"');

		const heritage = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/Heritage.tsx"),
			"utf8",
		);
		expect(heritage).toContain('fallbackHref="#heritage-counts"');
	});
});

describe("WardAnalysis rank scope label", () => {
	test("shows city-wide rank when unfiltered and viewing count when filtered to one ward", () => {
		const unfiltered = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" },
				createElement(WardAnalysis, {
					data: sampleData,
					metric: "population",
					onMetric: () => {},
					codes: [],
					onCodes: () => {},
					onSelect: () => {},
				}),
			),
		);
		expect(unfiltered).toContain("Hạng toàn thành phố");
		expect(unfiltered).not.toContain("Đang xem 1 địa bàn");

		const singleWardData: Data = {
			...sampleData,
			wards: {
				type: "FeatureCollection",
				features: [wardSquare("19753", "Phường Phú Xuân", 107.56, 16.46)],
			},
		};
		const filtered = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" },
				createElement(WardAnalysis, {
					data: singleWardData,
					filterLabel: "Tìm kiếm",
					metric: "population",
					onMetric: () => {},
					codes: [],
					onCodes: () => {},
					onSelect: () => {},
				}),
			),
		);
		expect(filtered).toContain("Đang xem 1 địa bàn");
		expect(filtered).not.toContain("Hạng toàn thành phố");
	});
});

describe("Heritage counts section definitions and bridge summary", () => {
	test("renders facet definitions and per-bridge breakdown when roads are loaded", () => {
		const roads = JSON.parse(
			readFileSync(
				join(import.meta.dir, "../../public/hue/roads.geojson"),
				"utf8",
			),
		) as GeoJSON.FeatureCollection;
		const pois = JSON.parse(
			readFileSync(
				join(import.meta.dir, "../../public/hue/pois.geojson"),
				"utf8",
			),
		) as GeoJSON.FeatureCollection;
		const scope: StudyScope = {
			wards: [],
			centers: [],
			industry: "cafe",
			radiusKm: 2,
		};
		const html = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" },
				createElement(Heritage, {
					locale: "vi",
					onlineBasemap: false,
					data: { ...sampleData, roads, pois },
					scope,
					update: () => {},
					loadRoads: () => {},
				}),
			),
		);
		expect(html).toContain("Điểm quanh đầu cầu sông Hương (250 m)");
		expect(html).toContain("5 cầu có tên · 31 đoạn đường · 172 POI duy nhất");
		expect(html).toContain("Cầu Trường Tiền");
		expect(html).toContain("Cầu Phú Xuân");
		expect(html).toContain("Cầu Dã Viên");
		expect(html).toContain("Cầu Nguyễn Hoàng");
		expect(html).toContain("Cầu Chợ Dinh");
		expect(html).toContain("không gọi số POI là số cầu");
	});
});
