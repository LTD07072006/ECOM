import { expect, test } from "bun:test";
import {
	canonicalInvestmentIncentives,
	matchIncentivesForSectorAndProvinces,
} from "../../src/features/decision/investment-incentives";
import {
	canonicalInvestmentOpportunities,
	filterOpportunities,
} from "../../src/features/decision/investment-opportunities";
import { defaultLegalChecklistBySector } from "../../src/features/decision/legal-readiness";
import {
	SECTOR_IDS,
	type SectorId,
	sectorScenarios,
} from "../../src/features/decision/model";
import { parseScenarioParams } from "../../src/features/decision/scenario-url";
import {
	getVerticalPack,
	VERTICAL_PACK_SECTORS,
	verticalPackSpecs,
} from "../../src/features/decision/vertical-packs";
import { INQUIRY_NOTICE_VERSION } from "../../src/features/inquiries/privacy";
import { inquirySubmissionSchema } from "../../src/features/inquiries/validation";
import { safeSourceUrl } from "../../src/lib/source-url";

test("all 7 sectors have balanced weights, valid legal references, and vertical pack gates", () => {
	expect([...SECTOR_IDS]).toEqual([
		"retail",
		"manufacturing",
		"logistics",
		"enterprise",
		"data_center",
		"semiconductor",
		"agritech_coldchain",
	]);

	for (const sector of SECTOR_IDS) {
		const scenario = sectorScenarios[sector];
		expect(scenario).toBeDefined();
		const weightSum = scenario.defaultWeights.reduce(
			(sum, item) => sum + Number(item),
			0,
		);
		expect(weightSum).toBe(100);

		const checklist = defaultLegalChecklistBySector[sector];
		expect(checklist.length).toBeGreaterThanOrEqual(4);
		for (const item of checklist) {
			expect(item.sector).toBe(sector);
			expect(safeSourceUrl(item.reference.officialUrl)).not.toBeNull();
			expect(["to_verify", "needs_specialist_review"]).toContain(
				item.reviewStatus,
			);
		}
	}

	expect(getVerticalPack("retail")).toBeNull();
	for (const sector of VERTICAL_PACK_SECTORS) {
		const pack = getVerticalPack(sector);
		expect(pack).not.toBeNull();
		expect(pack?.criteria.length).toBeGreaterThanOrEqual(4);
		expect(pack?.mandatoryGates.length).toBeGreaterThanOrEqual(3);
		expect(pack?.parcelPreset.minAreaM2).toBeGreaterThan(0);
		expect(verticalPackSpecs[sector].legalHighlights.length).toBeGreaterThan(0);
	}
});

test("incentives, opportunities, URL state, and inquiry snapshots support the 3 new verticals", () => {
	const provinces = [
		{
			id: "00000000-0000-4000-8000-000000000048",
			code: "48",
			displayName: "Đà Nẵng",
		},
		{
			id: "00000000-0000-4000-8000-000000000079",
			code: "79",
			displayName: "TP. Hồ Chí Minh",
		},
		{
			id: "00000000-0000-4000-8000-000000000031",
			code: "31",
			displayName: "Hải Phòng",
		},
	];

	for (const sector of VERTICAL_PACK_SECTORS as readonly SectorId[]) {
		const incentives = matchIncentivesForSectorAndProvinces(
			canonicalInvestmentIncentives,
			sector,
			provinces,
		);
		expect(incentives.incentives.some((item) => item.sector === sector)).toBe(
			true,
		);

		const opportunities = filterOpportunities(
			canonicalInvestmentOpportunities,
			{ sector },
		);
		expect(opportunities.length).toBeGreaterThanOrEqual(1);

		const parsedParams = parseScenarioParams(new URLSearchParams({ sector }));
		expect(parsedParams.sector).toBe(sector);
	}

	const validInquiry = inquirySubmissionSchema.safeParse({
		name: "Nguyen Van A",
		email: "investor@example.com",
		organization: "Example Cloud Co",
		message: "Interested in 30 MVA hyperscale facility in Da Nang.",
		geographyIds: [
			"00000000-0000-4000-8000-000000000048",
			"00000000-0000-4000-8000-000000000079",
		],
		scenarioSnapshot: {
			advisoryOnly: true,
			provinceCodes: ["48", "79"],
			sector: "data_center",
		},
		consent: true,
		noticeVersion: INQUIRY_NOTICE_VERSION,
		honeypot: "",
	});
	expect(validInquiry.success).toBe(true);
});
