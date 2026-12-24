import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseHueTimeWindow } from "../../src/features/hue/research-flow/date-time";
import { PrimarySurveyPanel } from "../../src/features/hue/research-flow/PrimarySurveyPanel";
import {
	type CustomerSurveyRecord,
	summarizeCustomerSurvey,
	type TrafficCountRecord,
	upsertObservation,
	validateObservation,
} from "../../src/features/hue/research-flow/surveys";

const PANEL_PATH = join(
	import.meta.dir,
	"../../src/features/hue/research-flow/PrimarySurveyPanel.tsx",
);

function renderPanel(locale: "vi" | "en"): string {
	return renderToStaticMarkup(
		createElement(PrimarySurveyPanel, {
			locale,
			researchId: "r-defaults",
			siteId: "site-a",
			siteName: locale === "vi" ? "Điểm thử nghiệm" : "Test site",
			records: [],
			minSample: 5,
			consent: false,
			onChange: () => {},
		}),
	);
}

function extractTradeoffSelect(html: string): string {
	const match = html.match(
		/<label>[^<]*(?:Đánh đổi giá \/ khoảng cách|Price\/distance trade-off)<select>([\s\S]*?)<\/select><\/label>/,
	);
	if (!match) {
		throw new Error("Could not locate Q4 tradeoff <select> in rendered HTML");
	}
	return match[1] ?? "";
}

describe("PrimarySurveyPanel default-value regression tests", () => {
	test("Q4 tradeoff defaults to empty unselected placeholder in both VI and EN (no near_35k bias)", () => {
		for (const locale of ["vi", "en"] as const) {
			const html = renderPanel(locale);
			const optionsHtml = extractTradeoffSelect(html);

			const placeholderText = locale === "vi" ? "Chưa hỏi" : "Not asked";
			expect(
				optionsHtml.startsWith(
					`<option value="" selected="">${placeholderText}</option>`,
				),
			).toBe(true);
			expect(optionsHtml).not.toContain('value="near_35k" selected');
			expect(optionsHtml).not.toContain('value="walk_25k" selected');
			expect(optionsHtml).not.toContain('value="neither" selected');
		}
	});

	test("default traffic slot 08:00-08:15 matches 15-minute duration and passes validation out of the box", () => {
		const parsed = parseHueTimeWindow("08:00-08:15", "2026-12-22");
		expect(parsed.kind).toBe("range");
		expect(parsed.validRange).toBe(true);
		expect(parsed.durationMinutes).toBe(15);

		const record: TrafficCountRecord = {
			kind: "traffic",
			id: "t-default-slot",
			researchId: "r-defaults",
			siteId: "site-a",
			observedAt: "2026-12-22",
			sourceType: "field",
			consentSaved: true,
			timeWindow: "08:00-08:15",
			durationMinutes: 15,
			direction: "",
			standPoint: "",
			weather: "",
			peopleCount: 40,
			anomalyNote: null,
		};
		expect(validateObservation(record).valid).toBe(true);
		const saved = upsertObservation([], record);
		expect(saved.ok).toBe(true);
	});

	test("empty Q4 (tradeoffChoice: null) saves cleanly and does not bias tradeoffCounts", () => {
		const rows: CustomerSurveyRecord[] = Array.from({ length: 5 }, (_, i) => ({
			kind: "customer",
			id: `c-empty-q4-${i}`,
			researchId: "r-defaults",
			siteId: "site-a",
			observedAt: "2026-12-22",
			sourceType: "field",
			consentSaved: true,
			purpose: "Đi làm",
			weeklyFrequency: 3,
			recentSpendVnd: 35_000,
			willingnessToPayVnd: null,
			channel: "in_store",
			tradeoffChoice: i === 0 ? "walk_25k" : null,
			tradeoffReason: null,
			validCount: 1,
			askedCount: 1,
			samplingMethod: "",
			dayType: "weekday",
			timeSlot: "morning",
			interviewSummaryNote: null,
		}));

		for (const row of rows) {
			expect(validateObservation(row).valid).toBe(true);
		}
		const summary = summarizeCustomerSurvey(rows, 5);
		expect(summary.status).toBe("ready");
		expect(summary.tradeoffCounts).toEqual({
			near_35k: 0,
			walk_25k: 1,
			neither: 0,
		});
	});

	test("PrimarySurveyPanel initializes and resets traffic slot/duration and Q4 tradeoff consistently", () => {
		const source = readFileSync(PANEL_PATH, "utf8");
		expect(source).toContain('const DEFAULT_TRAFFIC_WINDOW = "08:00-08:15";');
		expect(source).toContain('const DEFAULT_TRAFFIC_DURATION = "15";');
		expect(source).not.toContain('useState("08:00-09:00")');
		expect(source).not.toContain('placeholder="08:00-09:00"');
		expect(source).toContain(
			'useState<PriceTradeoffChoice | "">(\n\t\t"",\n\t);',
		);
		expect(source).not.toContain(
			'useState<PriceTradeoffChoice | "">(\n\t\t"near_35k",\n\t);',
		);

		const resetBlock = source.match(
			/function resetEditing\(\) \{[\s\S]*?\n\t\}/,
		);
		expect(resetBlock).not.toBeNull();
		expect(resetBlock?.[0]).toContain('setCustTradeoff("");');
		expect(resetBlock?.[0]).toContain(
			"setTrafficWindow(DEFAULT_TRAFFIC_WINDOW);",
		);
		expect(resetBlock?.[0]).toContain(
			"setTrafficDuration(DEFAULT_TRAFFIC_DURATION);",
		);
	});
});
