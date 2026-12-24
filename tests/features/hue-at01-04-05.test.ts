import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import { Atlas } from "../../src/features/hue/studies/Atlas";
import {
	type AtlasMetricKey,
	atlasBucketRange,
	atlasMetric,
	atlasRows,
	classifyAtlas,
	visibleAtlasBuckets,
} from "../../src/features/hue/studies/atlas-data";
import {
	atlasCustomersHref,
	demoCenters,
	type StudyScope,
	studyNextHref,
	studyScope,
} from "../../src/features/hue/studies/study";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const root = join(import.meta.dir, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

function ward(
	code: string,
	name: string,
	population: number | null,
	areaKm2: number | null = 1,
): GeoJSON.Feature {
	const properties: Record<string, unknown> = { code, id: code, name };
	if (population !== null) properties.population = population;
	if (areaKm2 !== null) properties.areaKm2 = areaKm2;
	return {
		type: "Feature",
		properties,
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[107.57, 16.46],
					[107.58, 16.46],
					[107.58, 16.47],
					[107.57, 16.46],
				],
			],
		},
	};
}

function renderAtlas(options: {
	data: Data;
	scope?: StudyScope;
	locale?: "vi" | "en";
	initialMetric?: AtlasMetricKey;
}): string {
	const locale = options.locale ?? "vi";
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as never,
			createElement(Atlas, {
				locale,
				onlineBasemap: false,
				data: options.data,
				scope: options.scope ?? {
					wards: [],
					centers: [],
					industry: "cafe",
					radiusKm: 0.5,
				},
				update: () => {},
				loadRoads: () => {},
				initialMetric: options.initialMetric,
			}),
		),
	);
}

describe("AT-01 · unify Atlas → Customers scope across navigation paths", () => {
	test("atlasCustomersHref returns null with 0 wards and encodes 1–3 wards without coordinates", () => {
		expect(
			atlasCustomersHref({ wards: [], industry: "cafe", radiusKm: 0.5 }),
		).toBeNull();
		expect(studyNextHref("atlas", null)).toBe("/hue/customers");

		const one = atlasCustomersHref({
			wards: ["19789"],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(one).toBe(
			"/hue/customers?from=atlas&ward=19789&radius=0.5&industry=cafe",
		);

		const two = atlasCustomersHref({
			wards: ["19789", "19753"],
			industry: "restaurant",
			radiusKm: 1,
		});
		expect(two).not.toBeNull();
		const params2 = new URLSearchParams((two ?? "").split("?")[1] ?? "");
		expect(params2.get("from")).toBe("atlas");
		expect(params2.get("ward")).toBe("19789,19753");
		expect(params2.get("radius")).toBe("1");
		expect(params2.get("industry")).toBe("restaurant");
		expect(two).not.toContain("survey");

		const capped = atlasCustomersHref({
			wards: ["19789", "19753", "19777", "19774", "19753"],
			industry: "cafe",
			radiusKm: 0.75,
		});
		const params3 = new URLSearchParams((capped ?? "").split("?")[1] ?? "");
		expect(params3.get("ward")).toBe("19789,19753,19777");
	});

	test("Atlas CTA and SiteHeader resolve to the exact same StudyScope with or without saved centers", () => {
		const savedWithCenters: StudyScope = {
			wards: ["19789", "19753", "19777"],
			centers: demoCenters,
			industry: "restaurant",
			radiusKm: 0.75,
		};
		const href = atlasCustomersHref(savedWithCenters);
		expect(href).not.toBeNull();
		const query = (href ?? "").slice((href ?? "").indexOf("?"));

		const viaHeader = studyScope("", savedWithCenters);
		const viaAtlasCta = studyScope(query, savedWithCenters);
		expect(viaAtlasCta).toEqual(viaHeader);
		expect(viaAtlasCta.wards).toEqual(["19789", "19753", "19777"]);
		expect(viaAtlasCta.centers).toEqual(demoCenters);

		// Fresh tab (no sessionStorage): still carries all wards, industry and radius,
		// and never synthesizes a centre.
		const freshTab = studyScope(query, null);
		expect(freshTab).toEqual({
			wards: ["19789", "19753", "19777"],
			centers: [],
			industry: "restaurant",
			radiusKm: 0.75,
		});
	});

	test("external ?sel=wards: links still clear saved centers and never synthesize one", () => {
		const previous: StudyScope = {
			...studyScope(""),
			centers: demoCenters,
		};
		expect(studyScope("?sel=wards:19789&radius=5", previous)).toEqual({
			wards: ["19789"],
			centers: [],
			industry: "cafe",
			radiusKm: 5,
		});
		expect(
			studyScope("?from=atlas&sel=wards:19789&radius=5", previous),
		).toEqual({
			wards: ["19789"],
			centers: [],
			industry: "cafe",
			radiusKm: 5,
		});
	});

	test("Atlas drives reportNextAction from scope.wards, clears stale picked, and StudyWorkspace persists synchronously", () => {
		const atlasSource = read("src/features/hue/studies/Atlas.tsx");
		expect(atlasSource).toContain("atlasCustomersHref({");
		expect(atlasSource).toContain("wards: scope.wards");
		expect(atlasSource).toContain(
			"if (picked && !scope.wards.includes(picked))",
		);
		expect(atlasSource).toContain(
			"if (picked === code) setPicked(remaining.at(-1) ?? null);",
		);
		expect(atlasSource).toContain("update({ wards: [] });");
		expect(atlasSource).toContain("setPicked(null);");

		const workspaceSource = read("src/features/hue/studies/StudyWorkspace.tsx");
		expect(workspaceSource).toContain(
			"storeStudyScope(() => window.sessionStorage, next);",
		);
	});
});

describe("AT-04 · hide empty legend intervals when filtering leaves one unit", () => {
	test("classifyAtlas keeps 5 buckets while visibleAtlasBuckets and atlasBucketRange drop empties and X–X", () => {
		const oneWardData: Data = {
			wards: {
				type: "FeatureCollection",
				features: [ward("19789", "Phường Thuận Hóa", 13068, 1)],
			},
			pois: { type: "FeatureCollection", features: [] },
		};
		const classification = classifyAtlas(atlasRows(oneWardData), "density");
		expect(classification.buckets).toHaveLength(5);

		const visible = visibleAtlasBuckets(classification.buckets);
		expect(visible).toHaveLength(1);
		expect(visible[0]?.count).toBe(1);

		const density = atlasMetric("density");
		expect(atlasBucketRange(visible[0], density, "vi")).toBe("13.068");
		expect(atlasBucketRange(visible[0], density, "en")).toBe("13,068");

		// Distinct floats that round to the same formatted display avoid X–X too.
		expect(
			atlasBucketRange(
				{
					index: 0,
					color: "#000",
					from: 12548.1,
					to: 12548.4,
					count: 2,
				},
				density,
				"vi",
			),
		).toBe("12.548");
		expect(
			atlasBucketRange(
				{
					index: 0,
					color: "#000",
					from: 100,
					to: 250,
					count: 2,
				},
				density,
				"en",
			),
		).toBe("100–250");
		expect(
			atlasBucketRange(
				{
					index: 4,
					color: "#000",
					from: null,
					to: null,
					count: 0,
				},
				density,
				"vi",
			),
		).toBe("—");
	});

	test("single-ward Atlas renders exactly one legend row, no em-dash buckets, and no zero-count placeholder", () => {
		const oneWardData: Data = {
			wards: {
				type: "FeatureCollection",
				features: [ward("19789", "Phường Thuận Hóa", 13068, 1)],
			},
			pois: { type: "FeatureCollection", features: [] },
		};

		for (const locale of ["vi", "en"] as const) {
			const html = renderAtlas({ data: oneWardData, locale });
			const legendMatches = [
				...html.matchAll(/<ul class="hue-atlas-legend">(.*?)<\/ul>/g),
			];
			expect(legendMatches).toHaveLength(1);
			const listHtml = legendMatches[0]?.[1] ?? "";
			expect(listHtml.match(/<li/g) ?? []).toHaveLength(1);
			const formatted = locale === "vi" ? "13.068" : "13,068";
			expect(listHtml).toContain(`<span>${formatted}</span>`);
			expect(listHtml).not.toContain(`${formatted}–${formatted}`);
			expect(listHtml).not.toContain("—");
			expect(listHtml).not.toContain(
				locale === "vi" ? "Chưa có số liệu" : "No figure yet",
			);
		}
	});

	test("all-missing Atlas shows an honest empty-metric status line instead of 5 empty buckets", () => {
		const missingOnlyData: Data = {
			wards: {
				type: "FeatureCollection",
				features: [ward("90001", "Xã Thiếu Số", null, 10)],
			},
			pois: { type: "FeatureCollection", features: [] },
		};

		const htmlVi = renderAtlas({ data: missingOnlyData, locale: "vi" });
		expect(htmlVi).toContain(
			"Không có đơn vị đang giữ nào có số liệu cho chỉ tiêu này.",
		);
		expect(htmlVi).toContain("Chưa có số liệu");
		expect(htmlVi).toContain("Năm lớp chia theo phân vị");

		const htmlEn = renderAtlas({ data: missingOnlyData, locale: "en" });
		expect(htmlEn).toContain("No kept unit has a figure for this metric.");
		expect(htmlEn).toContain("No figure yet");
	});
});

describe("AT-05 · disambiguate Map Scope vs Shortlist in Atlas", () => {
	const twoWardsData: Data = {
		wards: {
			type: "FeatureCollection",
			features: [
				ward("19789", "Phường Thuận Hóa", 98923, 7.57),
				ward("19753", "Phường Phú Xuân", 50000, 5),
			],
		},
		pois: { type: "FeatureCollection", features: [] },
	};

	test("Units table renames column 8 to Shortlist and clearly flags in-scope rows without altering button names", () => {
		for (const locale of ["vi", "en"] as const) {
			const html = renderAtlas({
				data: twoWardsData,
				scope: {
					wards: ["19789"],
					centers: [],
					industry: "cafe",
					radiusKm: 0.5,
				},
				locale,
			});

			expect(html).toContain(
				`<th scope="col">${locale === "vi" ? "Rút gọn" : "Shortlist"}</th>`,
			);
			expect(html).toContain(
				locale === "vi" ? "+ Rút gọn</button>" : "+ Shortlist</button>",
			);
			expect(html).toContain(
				locale === "vi"
					? "Danh sách rút gọn 2–3 nơi"
					: "Shortlist of 2–3 places",
			);

			// In-scope row gets data-in-scope="true" and a visual pill OUTSIDE the ward button.
			expect(html).toContain('<tr data-in-scope="true">');
			expect(html).toContain(
				`<button type="button" data-ward="19789" aria-pressed="true">Phường Thuận Hóa</button><span class="hue-atlas-scope-pill">${locale === "vi" ? "Phạm vi" : "Scope"}</span>`,
			);
			expect(html).toContain(
				'<button type="button" data-ward="19753" aria-pressed="false">Phường Phú Xuân</button></th>',
			);
		}
	});

	test("Atlas shortlist jump link targets #hue-atlas-shortlist (not /hue/compare) and offers a scope bridge", () => {
		const atlasSource = read("src/features/hue/studies/Atlas.tsx");
		expect(atlasSource).not.toContain('href="/hue/compare"');
		expect(atlasSource).toContain(
			'<a className="hue-atlas-compare-link" href="#hue-atlas-shortlist">',
		);
		expect(atlasSource).toContain("So sánh danh sách rút gọn");
		expect(atlasSource).toContain("Ghi lý do danh sách rút gọn");
		expect(atlasSource).toContain("Compare shortlist");
		expect(atlasSource).toContain("Write shortlist reasons");
		expect(atlasSource).toContain("Đưa danh sách rút gọn vào phạm vi bản đồ");
		expect(atlasSource).toContain("Apply shortlist to map scope");
		expect(atlasSource).toContain(
			"disabled={shortlistCodes.length === 0 || shortlistMatchesScope}",
		);
		expect(atlasSource).toContain(".filter((code) => byCode.has(code))");

		const css = read("src/features/hue/studies/atlas.css");
		expect(css).not.toContain("!important");
		expect(css).toContain('tr[data-in-scope="true"]');
		expect(css).toContain(".hue-atlas-scope-pill");
		expect(css).toContain("#hue-atlas-shortlist");

		const guide = read("src/features/hue/guide/guide-content.ts");
		expect(guide).toContain("+ Rút gọn");
		expect(guide).toContain("+ Shortlist");
		expect(guide).toContain("hue.atlas.shortlist.v1");
	});

	test("AT-04 categorical sector metric renders empty-legend hint (not an empty <ul>) when no POI data exists", () => {
		const html = renderAtlas({
			data: {
				wards: twoWardsData.wards,
			},
			initialMetric: "sector",
			locale: "vi",
		});
		expect(html).not.toContain('<ul class="hue-atlas-legend"></ul>');
		expect(html).toContain(
			"Không có đơn vị đang giữ nào có số liệu cho chỉ tiêu này.",
		);
	});
});
