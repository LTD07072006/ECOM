import { expect, test } from "bun:test";
import { verifySameOriginMutation } from "../../src/lib/http";
import { estimateTco, type TcoInput } from "../../src/features/decision/tco";
import { parseSurveyAggregateImport } from "../../src/features/decision/survey-import";
import { buildFixedReferenceCohort } from "../../src/features/decision/model";
import { matchIncentivesForSectorAndProvinces } from "../../src/features/decision/investment-incentives";
import { snapshotMetricsCsv } from "../../src/features/inquiries/snapshots";
import { evaluateMonitors } from "../../src/features/monitoring/evaluate";
import { normalizeWemapRoute } from "../../src/features/site-visit/route-assessment";
import { applyReleaseAction } from "../../src/features/releases/operations";

test("verifySameOriginMutation uses the configured canonical origin", () => {
	const previousOrigin = process.env.ECOM_CANONICAL_ORIGIN;

	try {
		process.env.ECOM_CANONICAL_ORIGIN = "https://app.example.vn";

		const forged = new Request("https://app.example.vn/account", {
			method: "POST",
			headers: {
				host: "evil.example",
				origin: "https://evil.example",
				cookie: "ecom_operator_session=session",
			},
		});
		const legitimate = new Request("https://app.example.vn/account", {
			method: "POST",
			headers: {
				host: "evil.example",
				origin: "https://app.example.vn",
				cookie: "ecom_operator_session=session",
			},
		});

		expect(verifySameOriginMutation(forged)?.status).toBe(403);
		expect(verifySameOriginMutation(legitimate)).toBeNull();
	} finally {
		if (previousOrigin === undefined) delete process.env.ECOM_CANONICAL_ORIGIN;
		else process.env.ECOM_CANONICAL_ORIGIN = previousOrigin;
	}
});

const validTcoInput = (): TcoInput => ({
	horizonYears: 10,
	startYear: 2025,
	discountRate: 0.1,
	upfront: 1_000_000,
	depreciationYears: 5,
	areaM2: 100,
	rentPerM2Year: 1,
	rentEscalation: 0.02,
	workers: 1,
	monthlyWage: 1_000,
	wageGrowth: 0.03,
	annualMWh: 1,
	tariffPerKWh: 1,
	tariffGrowth: 0.02,
	revenueYear1: 2_000_000,
	revenueGrowth: 0.05,
	variableCostShare: 0.2,
	containersPerYear: 1,
	freightKmOneWay: 1,
	freightCostPerKm: 1,
	citRates: [0.2],
	landExemptYears: 0,
	pillarTwoInScope: false,
});

test("estimateTco accepts a minimal valid baseline", () => {
	expect(estimateTco(validTcoInput())).not.toBeNull();
});

test("estimateTco rejects non-finite growth and start-year values", () => {
	for (const field of ["revenueGrowth", "wageGrowth", "startYear"] as const) {
		for (const value of [Number.NaN, Number.POSITIVE_INFINITY]) {
			const input = { ...validTcoInput(), [field]: value };
			expect(estimateTco(input)).toBeNull();
		}
	}
});

test("estimateTco rejects fractional depreciation and growth at or below -100%", () => {
	expect(
		estimateTco({ ...validTcoInput(), depreciationYears: 2.5 }),
	).toBeNull();
	expect(estimateTco({ ...validTcoInput(), revenueGrowth: -1 })).toBeNull();
	expect(estimateTco({ ...validTcoInput(), revenueGrowth: -1.1 })).toBeNull();
});

test("parseSurveyAggregateImport accepts a zero percent survey result", () => {
	const result = parseSurveyAggregateImport(
		"geoId,sampleSize,optionLabel,valuePercent\nprovince-1,10,None,0",
	);

	expect(result).toEqual([
		{
			geoId: "province-1",
			sampleSize: 10,
			optionLabel: "None",
			valuePercent: 0,
		},
	]);
});

test("parseSurveyAggregateImport uses the exact required header names", () => {
	expect(() =>
		parseSurveyAggregateImport(
			"geoId,sampleSize,optionLabel,valuePercent\nprovince-1,10,None,0",
		),
	).not.toThrow();
});

test("buildFixedReferenceCohort rejects mixed verified and synthetic aggregates", () => {
	const base = {
		indicatorCode: "demand",
		studyId: "study-1",
		questionId: "question-1",
		sector: "manufacturing",
		segment: "large",
		periodStart: "2024-01-01",
		periodEnd: "2024-12-31",
		definition: "definition",
		method: "survey",
		studySampleSize: 100,
		aggregateSampleSize: 10,
		sourceUrl: "https://example.com/source",
		value: 50,
	};

	const result = buildFixedReferenceCohort(
		[
			{ ...base, geoId: "01", evidenceStatus: "verified" },
			{ ...base, geoId: "31", evidenceStatus: "synthetic" },
		] as never,
		{ simulation: true },
	);

	expect(result.status).toBe("insufficient_evidence");
});

test("incentive province matching only reports qualifying provinces", () => {
	const result = matchIncentivesForSectorAndProvinces(
		[
			{
				code: "INC_EZ_HIGHTECH_CIT",
				name: "Economic zone and high-tech CIT",
				description: "test",
				sector: null,
				geoId: null,
				zoneTier: "economic_zone_hightech",
			},
		] as never,
		"manufacturing",
		[
			{ id: "31", code: "31", displayName: "Hải Phòng" },
			{ id: "04", code: "04", displayName: "Cao Bằng" },
		],
	);

	const incentive = result.incentives.find(
		(item) => item.code === "INC_EZ_HIGHTECH_CIT",
	);
	expect(incentive?.matchedProvinceCodes).toEqual(["31"]);
});

test("snapshotMetricsCsv exports rates and nullable average-hour metrics", () => {
	const csv = snapshotMetricsCsv({
		snapshotId: "snapshot-1",
		periodStart: "2025-01-01",
		periodEnd: "2025-01-31",
		timeZone: "Asia/Ho_Chi_Minh",
		formulaVersion: "v1",
		metrics: {
			total: 10,
			contactedRate: 0.5,
			qualifiedRate: 0.2,
			averageHoursToContacted: null,
			averageHoursToQualified: null,
			byStatus: {},
			byCloseReason: {},
			weeklyTrend: {},
			byGeography: {},
			byCountry: {},
			bySector: {},
		},
	} as never);

	expect(csv).toContain("contactedRate,0.5");
	expect(csv).toContain("qualifiedRate,0.2");
	expect(csv).toContain("averageHoursToContacted,");
	expect(csv).toContain("averageHoursToQualified,");
});

test("evaluateMonitors detects only currently matching historical transitions", () => {
	const events = evaluateMonitors({
		searches: [
			{
				searchId: "search-1",
				label: "Available parcels",
				criteria: { leaseStatuses: ["available"] },
			},
		],
		savedParcelIds: [],
		parcelEvents: [
			{
				eventId: "event-1",
				parcelId: "parcel-1",
				field: "lease_status",
				oldValue: "reserved",
				newValue: "available",
			},
			{
				eventId: "event-2",
				parcelId: "parcel-2",
				field: "lease_status",
				oldValue: "reserved",
				newValue: "available",
			},
		],
		parcels: {
			"parcel-1": {
				id: "parcel-1",
				parkName: "Test Park",
				code: "P-1",
				isDemo: false,
				leaseStatus: "available",
				provinceCode: "31",
			},
			"parcel-2": {
				id: "parcel-2",
				parkName: "Test Park",
				code: "P-2",
				isDemo: false,
				leaseStatus: "leased",
				provinceCode: "31",
			},
		} as never,
		releases: [],
		candidateProvinceCodes: [],
	});

	expect(
		events.filter((event) => event.kind === "new_matching_parcel"),
	).toEqual([
		expect.objectContaining({
			refId: "parcel-1",
			dedupeKey: "new:search-1:parcel-1",
		}),
	]);
});

test("normalizeWemapRoute rejects NaN and out-of-range coordinates", () => {
	const destination = { code: "D1", name: "Destination" };
	const route = {
		distance: 100,
		duration: 10,
		geometry: {
			type: "LineString",
			coordinates: [
				[0, 0],
				[1, 1],
			],
		},
	};

	expect(() =>
		normalizeWemapRoute(
			{
				...route,
				geometry: {
					...route.geometry,
					coordinates: [
						[NaN, 0],
						[1, 1],
					],
				},
			} as never,
			destination,
		),
	).toThrow("Invalid route geometry");

	expect(() =>
		normalizeWemapRoute(
			{
				...route,
				geometry: {
					...route.geometry,
					coordinates: [
						[200, 10],
						[1, 1],
					],
				},
			} as never,
			destination,
		),
	).toThrow("Invalid route geometry");
});

test("applyReleaseAction rejects unauthorized roles before database access", async () => {
	await expect(
		applyReleaseAction("release-1", "approve", "steward", ""),
	).resolves.toMatchObject({ status: 403 });

	await expect(
		applyReleaseAction("release-1", "publish", "reviewer", ""),
	).resolves.toMatchObject({ status: 403 });

	await expect(
		applyReleaseAction("release-1", "retire", "reviewer", ""),
	).resolves.toMatchObject({ status: 403 });
});
