import { expect, test } from "bun:test";
import { demoCatalog } from "../../src/db/seed-data";
import { defaultLegalChecklistBySector } from "../../src/features/decision/legal-readiness";
import type { PublicMarketActor } from "../../src/features/decision/market-actors";
import {
	buildUnifiedMarketEntryDossier,
	formatMarketEntryDossierMarkdown,
} from "../../src/features/decision/market-entry-dossier";
import { criteria } from "../../src/features/decision/model";
import type { PublishedSurveyStudy } from "../../src/features/decision/survey-evidence-repository";
import { getProfile } from "../../src/features/geography/domain";

test("buildUnifiedMarketEntryDossier captures all 4 layers, 2025-2026 statutes, and M03 gaps", () => {
	const profiles = demoCatalog.geographies
		.slice(1, 3)
		.map((geo) => getProfile(demoCatalog, geo.id))
		.filter((item): item is NonNullable<typeof item> => item !== null);

	const dossier = buildUnifiedMarketEntryDossier({
		sector: "retail",
		sectorLabel: "Retail & Consumer Services",
		targetSegment: "Urban omni-channel FMCG buyers",
		hypotheses:
			"High retail turnover correlates with unmet cold-chain delivery",
		criteria,
		weights: [60, 40],
		profiles,
		evidence: { status: "unavailable" },
		officialResult: { ok: false, reasons: [{ code: "retail.reasonEvidence" }] },
		legalChecklist: defaultLegalChecklistBySector.retail,
		surveyStudies: [],
		marketActors: [],
		generatedAt: new Date("2026-12-01T10:00:00.000Z"),
	});

	expect(dossier.schemaVersion).toBe("market-entry-dossier-v1");
	expect(dossier.layer1_secondaryIndicators.provinces.length).toBe(2);
	expect(dossier.layer2_needsWantsAndSegments.status).toBe("unavailable");
	expect(
		dossier.layer2_needsWantsAndSegments.missingFiveIndicators.length,
	).toBe(5);
	expect(dossier.layer3_competitiveLandscape.summary.status).toBe(
		"unavailable",
	);
	expect(dossier.layer4_legalAndIncentives.statuteCoverage2025_2026).toEqual({
		law91_2025_qh15: false,
		law122_2025_qh15: true,
		decree342_2026_nd_cp: true,
	});
	const enterpriseDossier = buildUnifiedMarketEntryDossier({
		sector: "enterprise",
		sectorLabel: "Enterprise",
		criteria,
		weights: [25, 25, 25, 25],
		profiles,
		evidence: { status: "unavailable" },
		officialResult: { ok: false, reasons: [] },
		legalChecklist: defaultLegalChecklistBySector.enterprise,
	});
	expect(
		enterpriseDossier.layer4_legalAndIncentives.statuteCoverage2025_2026
			.law91_2025_qh15,
	).toBe(true);
	expect(dossier.layer4_legalAndIncentives.legalStatusLabel.vi).not.toContain(
		"Đủ điều kiện gia nhập thị trường",
	);
	expect(
		dossier.remainingDataGaps.some((gap) => gap.code === "GAP_SURVEY_MISSING"),
	).toBe(true);
	expect(
		dossier.remainingDataGaps.some(
			(gap) => gap.code === "GAP_MARKET_ACTORS_UNVERIFIED",
		),
	).toBe(true);

	const mdVi = formatMarketEntryDossierMarkdown(dossier, "vi");
	expect(mdVi).toContain("HỒ SƠ MARKET ENTRY HỢP NHẤT");
	expect(mdVi).toContain("UNMET_NEEDS_RATE");
	expect(mdVi).toContain("342/2026/NĐ-CP");
	expect(mdVi).toContain("GAP_MARKET_ACTORS_UNVERIFIED");

	const mdEn = formatMarketEntryDossierMarkdown(dossier, "en");
	expect(mdEn).toContain("UNIFIED MARKET ENTRY DOSSIER");
	expect(mdEn).toContain("Remaining Data Gaps & Recommended Fieldwork");
	for (const text of [mdVi, mdEn])
		expect(text).not.toMatch(/\b(?:M03|R4|T0[1-6])\b/);
	expect(mdVi).toContain(
		dossier.layer3_competitiveLandscape.summary.disclosure.vi,
	);
	expect(mdEn).toContain(
		dossier.layer3_competitiveLandscape.summary.disclosure.en,
	);
});

test("buildUnifiedMarketEntryDossier includes verified actors and 5 needs/wants indicators when verified", () => {
	const profiles = demoCatalog.geographies
		.slice(1, 3)
		.map((geo) => getProfile(demoCatalog, geo.id))
		.filter((item): item is NonNullable<typeof item> => item !== null);
	const firstGeo = profiles[0];
	expect(firstGeo).toBeDefined();

	const verifiedStudy: PublishedSurveyStudy = {
		studyId: "00000000-0000-4000-8000-000000000201",
		code: "SURV-2026-REAL",
		sector: "retail",
		title: {
			vi: "Khảo sát thí điểm B2C/B2B 2026",
			en: "2026 Verified Pilot Survey",
		},
		segment: "B2C — Urban shoppers",
		method: "CATI + CAPI",
		sampleSize: 120,
		periodStart: "2026-10-01",
		periodEnd: "2026-11-15",
		periodLabel: "Q4 2026",
		sourceName: "Fieldwork Pilot",
		sourceUrl: "https://example.org/pilot-report",
		isDemo: false,
		publicationStatus: "published",
		verifiedAt: "2026-11-20T00:00:00.000Z",
		coveredGeoIds: [firstGeo.id],
		questions: [
			{
				questionId: "q1",
				questionCode: "UNMET_NEEDS_RATE",
				prompt: { vi: "U", en: "U" },
				responseType: "single_choice",
			},
			{
				questionId: "q2",
				questionCode: "PURCHASE_CHANNEL_PREFERENCE",
				prompt: { vi: "C", en: "C" },
				responseType: "multi_choice",
			},
		],
		aggregates: [],
	};

	const verifiedActor: PublicMarketActor = {
		actorId: "00000000-0000-4000-8000-000000000301",
		geoId: firstGeo.id,
		provinceCode: firstGeo.code,
		provinceName: firstGeo.displayName,
		sector: "retail",
		actorKind: "retail_chain",
		name: "Verified Chain Co.",
		address: "District 1",
		latitude: null,
		longitude: null,
		channelPresence: "omnichannel",
		sourceName: "National Business Registry",
		sourceUrl: "https://dangkykinhdoanh.gov.vn/verified-chain",
		sourceLicense: "Public Official Registry",
		licenseVerified: true,
		isDemo: false,
		verificationStatus: "verified",
		verifiedAt: "2026-11-25T00:00:00.000Z",
	};

	const dossier = buildUnifiedMarketEntryDossier({
		sector: "retail",
		sectorLabel: "Retail",
		criteria,
		weights: [60, 40],
		profiles,
		evidence: { status: "verified", segment: "B2C", sampleSize: 120 },
		officialResult: {
			ok: true,
			results: [{ id: firstGeo.id, name: firstGeo.displayName, score: 78.4 }],
		},
		surveyStudies: [verifiedStudy],
		marketActors: [verifiedActor],
		legalChecklist: defaultLegalChecklistBySector.retail,
	});

	expect(dossier.layer2_needsWantsAndSegments.status).toBe("verified");
	expect(dossier.layer2_needsWantsAndSegments.coveredFiveIndicators).toEqual([
		"UNMET_NEEDS_RATE",
		"PURCHASE_CHANNEL_PREFERENCE",
	]);
	expect(dossier.layer3_competitiveLandscape.actors.length).toBe(1);
	expect(dossier.governanceStatus.verified.length).toBe(2);

	const md = formatMarketEntryDossierMarkdown(dossier, "en");
	expect(md).toContain("Verified Chain Co.");
	expect(md).toContain("SURV-2026-REAL");
});
