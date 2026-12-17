/**
 * Mặt bằng — số dân cư, hình học và bản in bằng chứng.
 *
 * Two seams: the measured figures the printable report may state (profile
 * totals, drawn-boundary area, the gap against the yearbook) and the report
 * itself, which must carry scope, sources, formulas and limits and no basemap.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	geometryDeficit,
	profileTotals,
	publishedGeometryKm2,
	yearbookFigures,
} from "../../src/features/hue/market-report";
import type { Data } from "../../src/features/hue/model";
import { Compare } from "../../src/features/hue/studies/Compare";
import type { StudyScope } from "../../src/features/hue/studies/study";
import { LocaleProvider } from "../../src/lib/i18n/provider";

function square(
	id: string,
	name: string,
	west: number,
	south: number,
	side: number,
	population: number,
	areaKm2: number,
): GeoJSON.Feature {
	const ring = [
		[west, south],
		[west + side, south],
		[west + side, south + side],
		[west, south + side],
		[west, south],
	];
	return {
		type: "Feature",
		geometry: { type: "Polygon", coordinates: [ring] },
		properties: { id, code: id, name, population, areaKm2 },
	};
}

const wardFeatures = [
	square("19789", "Phường Một", 107.55, 16.45, 0.05, 716_493, 2_473.57),
	square("19790", "Phường Hai", 107.6, 16.45, 0.05, 716_493, 2_473.57),
];

const empty: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

const data: Data = {
	version: "test-version",
	wards: { type: "FeatureCollection", features: wardFeatures },
	city: empty,
	pois: empty,
	companies: empty,
};

const scope: StudyScope = {
	wards: [],
	centers: [
		{ lon: 107.5616, lat: 16.4539 },
		{ lon: 107.5983, lat: 16.4696 },
	],
	industry: "cafe",
	radiusKm: 0.5,
};

function render(locale: "vi" | "en"): string {
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as never,
			createElement(Compare, {
				locale,
				onlineBasemap: false,
				data,
				scope,
				update: () => {},
				loadRoads: () => {},
			}),
		),
	);
}

/** The markup of the printable report only, from its heading onward. */
function reportMarkup(html: string): string {
	const start = html.indexOf('id="hue-compare-report"');
	if (start < 0) throw new Error("report section missing");
	return html.slice(start);
}

describe("số dân cư và hình học của bản in", () => {
	test("hồ sơ sắp xếp: cộng 40 đơn vị đã công bố", () => {
		const published = JSON.parse(
			readFileSync(
				join(import.meta.dir, "../../public/hue/wards.geojson"),
				"utf8",
			),
		) as GeoJSON.FeatureCollection;
		const totals = profileTotals({ wards: published });
		expect(totals?.wards).toBe(40);
		expect(totals?.population).toBe(1_432_986);
		expect(totals?.areaKm2).toBeCloseTo(4_947.14, 1);
	});

	test("diện tích vẽ trên ranh giới OCHA hụt so với niên giám", () => {
		const published = JSON.parse(
			readFileSync(
				join(import.meta.dir, "../../public/hue/wards.geojson"),
				"utf8",
			),
		) as GeoJSON.FeatureCollection;
		const geometry = publishedGeometryKm2({ wards: published });
		expect(geometry).not.toBeNull();
		expect(geometry ?? 0).toBeCloseTo(4_838.3, 0);
		const deficit = geometryDeficit(geometry ?? 0);
		expect(deficit.km2).toBeCloseTo(108.8, 0);
		expect(deficit.percent).toBeCloseTo(2.2, 1);
		expect(yearbookFigures.population).toBe(1_190_336);
	});

	test("một độ vuông ở xích đạo đúng cỡ cầu", () => {
		const measured = publishedGeometryKm2({
			wards: {
				type: "FeatureCollection",
				features: [square("1", "Ô", 0, 0, 1, 0, 1)],
			},
		});
		// R² × 1° × 1° in radians, on the same sphere the note measured with.
		expect(measured ?? 0).toBeCloseTo(12_364.2, 0);
	});

	test("thiếu lớp ranh giới thì không đoán số", () => {
		expect(publishedGeometryKm2({})).toBeNull();
		expect(profileTotals({})).toBeNull();
	});

	test("địa bàn thiếu dân số hoặc diện tích bị bỏ khỏi tổng", () => {
		const totals = profileTotals({
			wards: {
				type: "FeatureCollection",
				features: [
					square("1", "Đủ", 107.5, 16.4, 0.01, 1000, 10),
					{
						...square("2", "Thiếu", 107.6, 16.4, 0.01, 0, 0),
						properties: { id: "2", code: "2", name: "Thiếu", population: null },
					},
				],
			},
		});
		expect(totals).toEqual({ wards: 1, population: 1000, areaKm2: 10 });
	});
});

describe("bản in bằng chứng", () => {
	test("bản in nêu phạm vi, hình học, dân số, cạnh tranh và tài chính", () => {
		const report = reportMarkup(render("vi"));
		expect(report).toContain("Phạm vi đã dùng");
		expect(report).toContain("Hình học được phép công bố");
		expect(report).toContain("Dân số — hai nguồn, không quy đổi");
		expect(report).toContain("Cạnh tranh đã ghi nhận");
		expect(report).toContain("Tài chính");
	});

	test("hai con số dân số cùng hiện và không bị quy đổi", () => {
		const report = reportMarkup(render("vi"));
		expect(report).toContain("1.190.336");
		expect(report).toContain("1.432.986");
	});

	test("độ nhạy in đủ năm bộ trọng số và các cột ổn định", () => {
		const report = reportMarkup(render("vi"));
		expect(report).toContain("Độ nhạy thứ hạng theo trọng số");
		for (const weights of [
			"40/35/25",
			"60/20/20",
			"25/55/20",
			"25/25/50",
			"34/33/33",
		])
			expect(report).toContain(weights);
		expect(report).toContain("Số bộ dẫn đầu");
		expect(report).toContain("Khoảng hạng");
		expect(report).toContain("Ổn định");
		expect(report).toContain("Bộ đồng hạng");
		expect(report).toContain("Bộ thiếu điểm");
	});

	test("bản in phân biệt điểm sáu tiêu chí với ba trục", () => {
		const report = reportMarkup(render("vi"));
		expect(report).toContain("Hai thang điểm khác nhau, không so trực tiếp");
		expect(report).toContain("sáu tiêu chí");
		expect(report).toContain("ba trục bách phân vị");
	});

	test("công thức, việc thực địa và nguồn giấy phép đều in", () => {
		const report = reportMarkup(render("vi"));
		expect(report).toContain("Công thức đã dùng");
		expect(report).toContain("Việc phải kiểm tại thực địa");
		expect(report).toContain("Nguồn và giấy phép");
		expect(report).toContain("https://data.humdata.org/dataset/cod-ab-vnm");
		expect(report).toContain("CC BY 3.0 IGO");
		expect(report).toContain("no redistribution licence found");
	});

	test("bản in không kèm bản đồ nền", () => {
		const report = reportMarkup(render("vi"));
		expect(report).toContain("Bản in không chứa bản đồ nền");
		expect(report).not.toContain("<canvas");
		expect(report).not.toContain("study-compare-maps");
	});

	test("giả định được ghi là giả định, không phải bằng chứng", () => {
		const report = reportMarkup(render("vi"));
		expect(report).toContain("không phải bằng chứng thị trường");
	});

	test("bản tiếng Anh in cùng cấu trúc", () => {
		const report = reportMarkup(render("en"));
		expect(report).toContain("Geometry that may be published");
		expect(report).toContain("Population — two sources, no conversion");
		expect(report).toContain("Rank sensitivity to the weights");
		expect(report).toContain("Two different scales, never compared directly");
		expect(report).toContain("The printout carries no basemap");
	});
});
