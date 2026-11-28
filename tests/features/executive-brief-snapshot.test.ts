import { expect, test } from "bun:test";
import { buildExecutiveBriefMarkdown } from "../../src/features/decision/executive-brief";

test("includes saved scenario and release identity in the printable brief", () => {
	const markdown = buildExecutiveBriefMarkdown({
		locale: "en",
		sector: "retail",
		sectorLabel: "Retail",
		criteria: [],
		weights: [],
		profiles: [],
		evidence: { status: "unavailable" },
		officialResult: { ok: false, reasons: [] },
		snapshot: {
			snapshotId: "scenario-1",
			formulaVersion: "market-entry-v1",
			datasetRelease: "release-2025",
			geographyRelease: "geo-2025",
			surveyRelease: "survey-2025",
		},
	});

	expect(markdown).toContain("scenario-1");
	expect(markdown).toContain("release-2025");
	expect(markdown).toContain("market-entry-v1");
});
