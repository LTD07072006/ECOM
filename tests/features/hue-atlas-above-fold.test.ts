/**
 * Huế V5 demo · P2 #4 `/hue/atlas` above the fold.
 *
 * At 1366 × 768 the study panel is a 544 px scroll box: the first ranking row
 * ended at 773 px and the legend at 1265 px, so only rank 1 was fully visible
 * and the legend was never on screen at page open. This slice keeps the
 * ranking and the legend first in the panel, folds the long guidance, the
 * secondary metric line and the coordinate readout into closed disclosures,
 * makes the road KPI load the road layer, and keeps Top 6 openable without
 * shrinking the type.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import { Atlas } from "../../src/features/hue/studies/Atlas";
import type { StudyScope } from "../../src/features/hue/studies/study";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const read = (path: string) =>
	readFileSync(
		join(import.meta.dir, "../../src/features/hue/studies", path),
		"utf8",
	);

function ward(code: string, name: string, population: number): GeoJSON.Feature {
	return {
		type: "Feature",
		properties: { code, id: code, name, population, areaKm2: 5 },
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

function fixture(codes: number): Data {
	const features = Array.from({ length: codes }, (_, index) =>
		ward(
			`20${String(index).padStart(3, "0")}`,
			`Phường Đơn vị ${index}`,
			1000 + index,
		),
	);
	return {
		wards: { type: "FeatureCollection", features },
		pois: {
			type: "FeatureCollection",
			features: features.map((feature) => ({
				type: "Feature",
				geometry: { type: "Point", coordinates: [107.575, 16.465] },
				properties: {
					ward: String(feature.properties?.code),
					kind: "cafe",
					name: "Quán",
				},
			})),
		},
	};
}

const scope: StudyScope = {
	wards: ["20000"],
	centers: [],
	industry: "cafe",
	radiusKm: 0.5,
};

function renderAtlas(
	options: {
		data?: Data;
		scope?: StudyScope;
		roads?: boolean;
		locale?: "vi" | "en";
	} = {},
): string {
	const locale = options.locale ?? "vi";
	const data = options.data ?? fixture(12);
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as never,
			createElement(Atlas, {
				locale,
				onlineBasemap: false,
				data: options.roads
					? { ...data, roads: { type: "FeatureCollection", features: [] } }
					: data,
				scope: options.scope ?? scope,
				update: () => {},
				loadRoads: () => {},
			}),
		),
	);
}

const flat = (html: string) => html.replace(/\s+/g, " ");

/** Index of the first occurrence of each needle, so order is asserted not assumed. */
function order(html: string, needles: readonly string[]): number[] {
	return needles.map((needle) => {
		const index = html.indexOf(needle);
		if (index < 0) throw new Error(`missing ${needle}`);
		return index;
	});
}

test("Atlas puts shortlist and ward actions before supporting evidence", () => {
	for (const locale of ["vi", "en"] as const) {
		const html = renderAtlas({ locale });
		const positions = order(
			html,
			["shortlist", "wards", "scope", "banks", "groups", "context"].map(
				(id) => `aria-labelledby="hue-atlas-${id}"`,
			),
		);
		expect(positions).toEqual([...positions].sort((a, b) => a - b));
		for (const id of ["banks", "groups", "context"]) {
			expect(html).toContain(
				`<details class="study-section hue-atlas-fold" aria-labelledby="hue-atlas-${id}"><summary`,
			);
		}
	}
});

describe("P2 #4 · ranking and legend come first in the panel", () => {
	test("the ranking sits before the 2D/3D controls and the legend before the exclusions", () => {
		const html = flat(renderAtlas());
		const [ranking, view3d, legend, rules] = order(html, [
			'hue-atlas-ranking"',
			'hue-atlas-3d"',
			"Chú giải",
			"Điều kiện loại trừ",
		]);
		expect(ranking).toBeLessThan(view3d);
		expect(legend).toBeLessThan(rules);
	});

	test("the legend sits directly after the ranking, before the view controls", () => {
		const html = flat(renderAtlas());
		const [ranking, legend, view3d] = order(html, [
			'hue-atlas-ranking"',
			"Chú giải",
			'hue-atlas-3d"',
		]);
		expect(ranking).toBeLessThan(legend);
		expect(legend).toBeLessThan(view3d);
	});

	test("Top 6 renders every leader and stays openable through a disclosure", () => {
		const html = flat(renderAtlas());
		const section =
			/<section class="hue-atlas-ranking"(.*?)<\/section>/.exec(html)?.[1] ??
			"";
		expect((section.match(/<li/g) ?? []).length).toBe(6);
		expect(html).toContain('<details class="hue-atlas-more">');
		expect(html).not.toContain('<details class="hue-atlas-more" open');
		expect(html).toContain("Chỉ tiêu tô màu · Mật độ dân số");
	});

	test("with fewer than four leaders there is no extra disclosure", () => {
		const html = flat(renderAtlas({ data: fixture(3) }));
		expect(html).not.toContain("hue-atlas-more");
	});
});

describe("P2 #4 · secondary guidance is folded, not deleted", () => {
	test("the lede, metric line and coordinate readout sit in closed disclosures", () => {
		const html = flat(renderAtlas());
		expect(html).toContain('<details class="hue-atlas-fold"');
		expect(html).not.toContain('<details class="hue-atlas-fold" open');
		// Folded copy is still in the markup, so a reader can open it.
		expect(html).toContain("So sánh 40 phường, xã theo từng chỉ tiêu");
		expect(html).toContain("Năm lớp chia theo phân vị");
		expect(html).toContain("Tâm khung bao");
		// And the coordinate is still the compact readout, unchanged.
		expect(html).toContain("study-point-dd");
	});

	test("the English page folds the same blocks", () => {
		const html = flat(renderAtlas({ locale: "en" }));
		expect(html).toContain("Compare 40 wards and communes");
		expect(html).toContain("Bounding-box centre");
	});
});

describe("P2 #4 · the road KPI loads the road layer", () => {
	test("with no road layer the KPI is a button that loads it", () => {
		const html = flat(renderAtlas());
		expect(html).toContain("hue-atlas-kpi-action");
		expect(html).toContain("Tải lớp đường");
		expect(html).toContain("Chưa tải");
		expect(html).toContain("12.066");
	});

	test("once the road layer is loaded the KPI is a plain figure again", () => {
		const html = flat(renderAtlas({ roads: true }));
		expect(html).toContain("Đã nạp lớp đường");
		expect(html).not.toContain("hue-atlas-kpi-action");
	});
});

describe("P2 #4 · the panel stays a readable scroll box", () => {
	test("the panel CSS keeps the type size and only trims the fixed rows", () => {
		const css = read("atlas.css");
		// Compact rows, but no shrunken font on the ranking or the legend.
		const ranking = /\.hue-atlas-rank-list li \{([^}]*)\}/.exec(css)?.[1] ?? "";
		expect(ranking).toContain("padding:");
		expect(ranking).not.toContain("font-size");
		expect(css).toContain(".hue-atlas-more > summary");
		// No !important layout escape hatch.
		expect(css).not.toContain("!important");
		// The mobile breakpoint still releases the panel's inner scroll.
		const study = read("study.css");
		expect(study).toContain("max-block-size: none");
	});
});
