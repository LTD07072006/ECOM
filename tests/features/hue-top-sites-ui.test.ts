import { describe, expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildCompareAnalysis } from "../../src/features/hue/compare-analysis";
import type { Data } from "../../src/features/hue/model";
import { ExportPdf } from "../../src/features/hue/report/ExportPdf";
import { demoCenters } from "../../src/features/hue/studies/study";
import { TopSitesPanel } from "../../src/features/hue/studies/TopSitesPanel";

const data: Data = { version: "ui-test" };
const weights = { demand: 40, competition: 35, access: 25 };
const analysis = buildCompareAnalysis({
	data,
	sites: [],
	industry: "cafe",
	radiusKm: 0.5,
	weights,
});

function markup(node: ReactElement): string {
	return renderToStaticMarkup(node);
}

describe("Top 5 UI and export entry points", () => {
	test("collapsed panel exposes top-open and does not render result/map controls", async () => {
		const html = markup(
			createElement(TopSitesPanel, {
				data,
				locale: "vi",
				industry: "cafe",
				radiusKm: 0.5,
				weights,
				scopeWards: ["19753"],
				walking: false,
				onSwitchToRadius: () => {},
				loadRoads: () => {},
				onApply: () => {},
				currentCenters: [],
				hasFinance: false,
				pdf: () => null,
				open: false,
				onOpenChange: () => {},
			}),
		);
		expect(html).toContain('hidden=""');
		expect(
			await Bun.file("src/features/hue/studies/Compare.tsx").text(),
		).toContain('data-testid="top-open"');
		expect(html).toContain("Tìm Top 5");
		expect(html).not.toContain('data-testid="top-run"');
		expect(html).not.toContain('data-testid="top-results"');
	});

	test("open panel uses the required native ward select and run/cancel controls", () => {
		const html = markup(
			createElement(TopSitesPanel, {
				data,
				locale: "en",
				industry: "cafe",
				radiusKm: 0.5,
				weights,
				scopeWards: [],
				walking: false,
				onSwitchToRadius: () => {},
				loadRoads: () => {},
				onApply: () => {},
				currentCenters: demoCenters,
				hasFinance: false,
				pdf: () => null,
				open: true,
				onOpenChange: () => {},
			}),
		);
		expect(html).toContain('data-testid="top-ward"');
		expect(html).toContain('data-testid="top-run"');
		expect(html).toContain("Find sites");
		expect(html).toContain("All of Huế city");
		expect(html).toContain("Proposed order (spacing kept)");
	});

	test("walking mode offers explicit radius switch and disables search", () => {
		const html = markup(
			createElement(TopSitesPanel, {
				data: { ...data, roads: { type: "FeatureCollection", features: [] } },
				locale: "vi",
				industry: "cafe",
				radiusKm: 0.5,
				weights,
				scopeWards: [],
				walking: true,
				onSwitchToRadius: () => {},
				loadRoads: () => {},
				onApply: () => {},
				currentCenters: [],
				hasFinance: false,
				pdf: () => null,
				open: true,
				onOpenChange: () => {},
			}),
		);
		expect(html).toContain("Chuyển sang bán kính");
		expect(html).toContain('data-testid="top-run"');
		expect(html).toContain('disabled=""');
	});

	test("fromTop explains the empty state without results", () => {
		const html = markup(
			createElement(ExportPdf, {
				data,
				analysis,
				top: null,
				locale: "vi",
				fromTop: true,
			}),
		);
		expect(html).toContain('data-testid="pdf-open"');
		expect(html).toContain('data-testid="pdf-download"');
		expect(html).toContain("Chưa có dữ liệu để xuất báo cáo.");
		expect(html).toContain("Tải PDF nâng cao");
	});

	test("the Compare source keeps the old print button and mounts ExportPdf in report and Top 5 entry", async () => {
		const source = await Bun.file(
			new URL("../../src/features/hue/studies/Compare.tsx", import.meta.url),
		).text();
		expect(source).toContain("window.print()");
		expect(source).toContain('data-testid="pdf-report-mount"');
		expect(source).toContain("fromTop");
		expect(source).toContain("<TopSitesPanel");
		expect(source).toContain("onRunResult={setTopRun}");
		expect(source).toContain("finance: undefined");
	});
});
