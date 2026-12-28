import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CustomerSurveySummaryBlock } from "../../src/features/hue/studies/CustomerSurveySummaryBlock";
import { describe, expect, test } from "bun:test";
import {
	buildEvidenceSummary,
	buildScopeKey,
	calendarDaysBetweenVn,
	type CustomerSurveyRecord,
	deleteObservation,
	type EvidenceScope,
	evaluateCandidate,
	getSiteEvidence,
	isFieldVerifiedPriceObservation,
	loadResearchFlowState,
	loadSurveysFromStorage,
	type PriceObservationRecord,
	type PrimaryObservation,
	primarySurveyStorageKey,
	researchFlowStateStorageKey,
	SURVEY_STORAGE_VERSION,
	saveResearchFlowState,
	saveSurveysToStorage,
	selectObservationMetrics,
	selectSiteEvaluationInput,
	selectSiteEvidenceInput,
	summarizeCheckedCompetitors,
	summarizePriceObservations,
	type TrafficCountRecord,
	todayVnIsoDate,
} from "../../src/features/hue/research-flow";

function createMemoryStorage(
	initial?: Record<string, string>,
	options?: { throwOnSet?: Error },
) {
	const store = new Map<string, string>(Object.entries(initial ?? {}));
	let setCalls = 0;
	return {
		getItem(key: string) {
			return store.get(key) ?? null;
		},
		setItem(key: string, value: string) {
			setCalls += 1;
			if (options?.throwOnSet) throw options.throwOnSet;
			store.set(key, value);
		},
		removeItem(key: string) {
			store.delete(key);
		},
		getSetCalls() {
			return setCalls;
		},
		peek(key: string) {
			return store.get(key) ?? null;
		},
	};
}

function makeCustomer(
	overrides: Partial<CustomerSurveyRecord> = {},
): CustomerSurveyRecord {
	return {
		kind: "customer",
		id: "c-1",
		researchId: "r-audit",
		siteId: "107.561601,16.453901",
		observedAt: "2026-12-22",
		sourceType: "field",
		consentSaved: true,
		purpose: "Học tập",
		weeklyFrequency: 2,
		recentSpendVnd: 35_000,
		willingnessToPayVnd: 40_000,
		channel: "in_store",
		tradeoffChoice: "near_35k",
		validCount: 1,
		askedCount: 1,
		samplingMethod: "thuận tiện",
		dayType: "weekday",
		timeSlot: "morning",
		...overrides,
	};
}

function makePrice(
	overrides: Partial<PriceObservationRecord> = {},
): PriceObservationRecord {
	return {
		kind: "price",
		id: "p-1",
		researchId: "r-audit",
		siteId: "107.561601,16.453901",
		observedAt: "2026-12-22",
		sourceType: "field",
		verificationMethod: "on_site_menu",
		consentSaved: true,
		shopName: "Quán Mẫu",
		itemName: "Cà phê muối",
		servingSize: "M",
		channel: "in_store",
		regularPriceVnd: 25_000,
		sourceNote: "Menu tại quầy",
		...overrides,
	};
}

function makeTraffic(
	overrides: Partial<TrafficCountRecord> = {},
): TrafficCountRecord {
	return {
		kind: "traffic",
		id: "t-1",
		researchId: "r-audit",
		siteId: "107.561601,16.453901",
		observedAt: "2026-12-22",
		sourceType: "field",
		consentSaved: true,
		timeWindow: "08:00-08:15",
		durationMinutes: 15,
		direction: "Bắc -> Nam",
		standPoint: "Trước cửa quán",
		weather: "Nắng nhẹ",
		peopleCount: 90,
		...overrides,
	};
}

describe("Phase 1 & Phase 2 audit: shared evidence selector & VN dates", () => {
	test("VN date helpers handle 00:30 ICT (= 17:30Z previous UTC day) correctly", () => {
		const midnightPlus30Ict = new Date("2026-12-21T17:30:00.000Z");
		expect(todayVnIsoDate(midnightPlus30Ict)).toBe("2026-12-22");
		expect(
			calendarDaysBetweenVn("2026-12-21", "2026-12-21T17:30:00.000Z"),
		).toBe(1);
		expect(
			calendarDaysBetweenVn("2026-12-22", "2026-12-21T17:30:00.000Z"),
		).toBe(0);
		expect(
			calendarDaysBetweenVn("2026-12-20T17:00:00.000Z", "2026-12-22"),
		).toBe(1);
		expect(calendarDaysBetweenVn("invalid-date", "2026-12-22")).toBeNull();
	});

	test("selectObservationMetrics tracks 2x3 slotCoverage, unknownSlotCount, traffic separation, group_summary isolation, and remote sourceQuality", () => {
		const obs: PrimaryObservation[] = [
			makeCustomer({
				id: "c-wk-am",
				dayType: "weekday",
				timeSlot: "morning",
				validCount: 2,
				askedCount: 2,
				sourceType: "remote_interview",
			}),
			makeCustomer({
				id: "c-wknd-pm",
				dayType: "weekend",
				timeSlot: "evening",
				validCount: 1,
				askedCount: 2,
				sourceType: "remote_interview",
			}),
			makeCustomer({
				id: "c-missing-slot",
				dayType: null,
				timeSlot: null,
				validCount: 1,
				askedCount: 1,
				sourceType: "remote_interview",
			}),
			makeCustomer({
				id: "c-group",
				dayType: "weekday",
				timeSlot: "midday",
				validCount: 40,
				askedCount: 50,
				sourceType: "group_summary",
			}),
			makeTraffic({
				id: "t-only",
				sourceType: "remote_interview",
				peopleCount: 90,
				durationMinutes: 15,
			}),
		];

		const metrics = selectObservationMetrics(obs, {
			minSample: 5,
			now: new Date("2026-12-22T02:00:00.000Z"),
		});

		expect(metrics.slotCoverage.matrix).toEqual({
			weekday: { morning: 2, midday: 0, evening: 0 },
			weekend: { morning: 0, midday: 0, evening: 1 },
		});
		expect(metrics.slotCoverage.coveredCellCount).toBe(2);
		expect(metrics.slotCoverage.totalCells).toBe(6);
		expect(metrics.slotCoverage.missingSlots).toHaveLength(4);
		expect(metrics.slotCoverage.unknownSlotCount).toBe(1);

		// Traffic count (90) never becomes customer sample size; group_summary (40) never double-counts.
		expect(metrics.individualValidCount).toBe(4);
		expect(metrics.groupSummaryValidCount).toBe(40);
		expect(metrics.mixedSummaryAndIndividual).toBe(true);
		expect(metrics.sampleStatus).toBe("insufficient_sample");
		expect(metrics.trafficSummary.latestPeopleCount).toBe(90);
		expect(metrics.trafficSummary.latestRatePerHour).toBe(360);

		// remote_interview must remain "remote", never upgraded to "field".
		expect(metrics.sourceQuality).toBe("remote");
	});
});

describe("D04: persistence, consent, quota errors, version preservation, targeted delete", () => {
	test("handles empty store, consent off, quota error, unknown version, and targeted delete", () => {
		const emptyStorage = createMemoryStorage();
		expect(loadSurveysFromStorage(emptyStorage)).toMatchObject({
			status: "empty",
			records: [],
		});

		const noConsent = saveSurveysToStorage(
			[makeCustomer({ id: "c-no-consent" })],
			false,
			emptyStorage,
		);
		expect(noConsent).toEqual({ saved: false, reason: "no_consent" });
		expect(emptyStorage.getSetCalls()).toBe(0);

		const quotaError = new Error("QuotaExceededError");
		quotaError.name = "QuotaExceededError";
		const fullStorage = createMemoryStorage({}, { throwOnSet: quotaError });
		const quotaResult = saveSurveysToStorage(
			[makeCustomer({ id: "c-quota" })],
			true,
			fullStorage,
		);
		expect(quotaResult).toEqual({ saved: false, reason: "storage_error" });

		const futureRaw = JSON.stringify({
			version: SURVEY_STORAGE_VERSION + 99,
			records: [{ id: "future-row" }],
		});
		const futureStorage = createMemoryStorage({
			[primarySurveyStorageKey]: futureRaw,
		});
		expect(loadSurveysFromStorage(futureStorage).status).toBe(
			"unknown_version",
		);
		expect(
			saveSurveysToStorage([makeCustomer()], true, futureStorage),
		).toMatchObject({
			saved: false,
			reason: "unknown_version_preserved",
		});
		expect(futureStorage.peek(primarySurveyStorageKey)).toBe(futureRaw);

		const twoRecords = [
			makeCustomer({ id: "keep-1" }),
			makeCustomer({ id: "drop-2" }),
		];
		const afterDelete = deleteObservation(twoRecords, "drop-2");
		expect(afterDelete.map((r) => r.id)).toEqual(["keep-1"]);
	});
});

describe("D05: POI denominator separation, dedupe, outside-map exclusion, zero vs null", () => {
	test("separates 4/152 vs 8/377, dedupes by matchedPoiId, counts 2 sizes as 2 rows / 1 shop, excludes outside-map from map denominator, and separates 0 vs null", () => {
		const scope: EvidenceScope = {
			industry: "cafe",
			radiusKm: 0.5,
			wardCodes: ["19789"],
			datasetVersion: "hue-2026-audit",
			formulaVersion: "hue-site-score.v2",
		};
		const summary = buildEvidenceSummary({
			locale: "vi",
			scope,
			sites: [
				{
					siteId: "site-a",
					slotLabel: "A",
					name: "Site A",
					competitorPrice: {
						customersFourGroupPoiCount: 4,
						compareAllGroupPoiCount: 8,
						sameIndustryCount: 1,
						verifiedLegalCount: 0,
						checkedCompetitorsCount: 1,
						competitorListTotal: 1,
						discoveredOutsideMapCount: 1,
					},
					territory: {
						layersLoaded: {
							wards: true,
							roads: false,
							pois: true,
							companies: true,
						},
					},
				},
				{
					siteId: "site-b",
					slotLabel: "B",
					name: "Site B",
					competitorPrice: {
						customersFourGroupPoiCount: 152,
						compareAllGroupPoiCount: 377,
						sameIndustryCount: 41,
						verifiedLegalCount: null,
					},
				},
			],
		});

		const siteA = getSiteEvidence(summary, "site-a");
		const siteB = getSiteEvidence(summary, "site-b");
		const row = (site: typeof siteA, code: string) =>
			site?.rows.find((r) => r.code === code);

		expect(row(siteA, "poi_customers_4group")?.value).toBe(4);
		expect(row(siteA, "poi_compare_all")?.value).toBe(8);
		expect(row(siteB, "poi_customers_4group")?.value).toBe(152);
		expect(row(siteB, "poi_compare_all")?.value).toBe(377);

		// 0 (zero_recorded) vs null (omitted/missing, never zero_recorded)
		expect(row(siteA, "businesses_verified_legal")?.value).toBe(0);
		expect(row(siteA, "businesses_verified_legal")?.status).toBe(
			"zero_recorded",
		);
		expect(row(siteB, "businesses_verified_legal")).toBeUndefined();

		const quotes: PrimaryObservation[] = [
			makePrice({
				id: "q-m",
				shopName: "Quán Đối Thủ",
				matchedPoiId: "poi-1",
				servingSize: "M",
				channel: "in_store",
				regularPriceVnd: 25_000,
			}),
			makePrice({
				id: "q-l",
				shopName: "quán đối thủ ",
				matchedPoiId: "poi-1",
				servingSize: "L",
				channel: "app",
				regularPriceVnd: 40_000,
			}),
			makePrice({
				id: "q-out",
				shopName: "Quán Ngoài Bản Đồ",
				matchedPoiId: null,
				outsideMapList: true,
				servingSize: "M",
				channel: "in_store",
				regularPriceVnd: 30_000,
			}),
		];

		const groups = summarizePriceObservations(quotes);
		expect(groups).toHaveLength(2);
		const sizeM = groups.find((g) => g.servingSize === "M");
		expect(sizeM?.observationCount).toBe(2);

		const q0 = quotes[0];
		const q1 = quotes[1];
		if (!q0 || !q1) throw new Error("expected two quotes");
		const sameShopGroups = summarizePriceObservations([q0, q1]);
		expect(sameShopGroups.reduce((acc, g) => acc + g.observationCount, 0)).toBe(
			2,
		);

		const checked = summarizeCheckedCompetitors(quotes, ["poi-1"]);
		expect(checked.checkedMapShopCount).toBe(1);
		expect(checked.checkedMapShopKeys).toEqual(["poi::poi-1"]);
		expect(checked.discoveredOutsideMapCount).toBe(1);
		expect(checked.totalUniqueCheckedShops).toBe(2);
		// Outside-map shop never inflates map denominator beyond 100%.
		expect(checked.checkedMapShopCount / 1).toBeLessThanOrEqual(1);
	});
});

describe("D06: verification integrity, rent confirmation, non-mutating conflicts", () => {
	test("tracks metadata on A while B stays empty, never falsely verifies presence/price/rent, and keeps raw data intact on conflicts", () => {
		const siteAObs: PrimaryObservation[] = [
			makeCustomer({
				id: "c-a",
				siteId: "site-a",
				observedAt: "2026-12-22",
				dayType: "weekday",
				timeSlot: "morning",
			}),
			makePrice({
				id: "p-public",
				siteId: "site-a",
				sourceType: "public_menu",
				verificationMethod: "public_menu",
			}),
			makePrice({
				id: "p-field-null",
				siteId: "site-a",
				sourceType: "field",
				verificationMethod: null,
			}),
		];

		for (const p of siteAObs) {
			if (p.kind === "price") {
				expect(isFieldVerifiedPriceObservation(p)).toBe(false);
			}
		}

		const evalInputA = selectSiteEvaluationInput({
			siteId: "site-a",
			slotLabel: "A",
			name: "Site A",
			observations: siteAObs,
			minSample: 5,
			gisScoreRaw: 72,
			priceVnd: 35_000,
			variableCostPerOrderVnd: 15_000,
			fixedCostVndPerMonth: 30_000_000,
			fixedCostIncludesRent: true,
			openDaysPerMonth: 30,
			maxOrdersPerDay: 60,
			rentConfirmedByUser: false,
			now: new Date("2026-12-22T02:00:00.000Z"),
			userConflicts: [
				{
					id: "conflict-1",
					claim: "Giờ mở cửa Quán Mẫu",
					mapBasis: "OSM ghi 07:00-22:00",
					fieldObservation: "Thực tế đóng cửa sửa chữa",
					observedAt: "2026-12-22",
					status: "conflict",
					closedShop: true,
				},
			],
		});

		const evalA = evaluateCandidate(evalInputA);
		// Customer survey does NOT verify presence.
		expect(evalA.verificationChecks.presence).toBe("not_checked");
		// public_menu and field+null do NOT verify price.
		expect(evalA.verificationChecks.price).toBe("not_checked");
		// Unconfirmed trial rent does NOT verify rent and flags rent_unconfirmed.
		expect(evalA.verificationChecks.rent).toBe("not_checked");
		expect(evalA.axes.feasibility.limitingReasons).toContain(
			"rent_unconfirmed",
		);
		// Date & slot metadata present on A.
		expect(
			evalA.evidenceQuality.criteria.find((c) => c.key === "recency")?.detail,
		).not.toBe("Chưa ghi ngày quan sát");
		expect(
			evalA.evidenceQuality.criteria.find((c) => c.key === "slotCoverage")
				?.detail,
		).not.toBe("Chưa ghi khung giờ");
		// Conflict is recorded without mutating the source array.
		expect(evalA.reconciliationRows.some((r) => r.status === "conflict")).toBe(
			true,
		);
		expect(siteAObs).toHaveLength(3);

		// B has no observations -> remains uncollected / missing metadata.
		const evalB = evaluateCandidate(
			selectSiteEvaluationInput({
				siteId: "site-b",
				slotLabel: "B",
				name: "Site B",
				observations: [],
				minSample: 5,
				gisScoreRaw: 60,
				now: new Date("2026-12-22T02:00:00.000Z"),
			}),
		);
		expect(
			evalB.evidenceQuality.criteria.find((c) => c.key === "recency")?.detail,
		).toBe("Chưa ghi ngày quan sát");
		expect(
			evalB.evidenceQuality.criteria.find((c) => c.key === "slotCoverage")
				?.status,
		).toBe("missing");
		expect(
			evalB.evidenceQuality.criteria.find((c) => c.key === "slotCoverage")
				?.detail,
		).toBe("0 khung giờ");
	});
});

describe("D10: scopeKey isolation across industry/filter changes, A/B swap, add C, reload", () => {
	test("isolates studies by scopeKey and keeps observation ownership bound to coordinate siteId", () => {
		const storage = createMemoryStorage();
		const cafeKey = buildScopeKey({
			industry: "cafe",
			radiusKm: 0.5,
			wardCodes: ["19789"],
			centerIds: ["107.561601,16.453901", "107.598345,16.469575"],
			datasetVersion: "hue-2026-test",
		});
		const bakeryKey = buildScopeKey({
			industry: "bakery",
			radiusKm: 0.5,
			wardCodes: ["19789"],
			centerIds: ["107.561601,16.453901", "107.598345,16.469575"],
			datasetVersion: "hue-2026-test",
		});
		const cafe750Key = buildScopeKey({
			industry: "cafe",
			radiusKm: 0.75,
			wardCodes: ["19789"],
			centerIds: ["107.561601,16.453901", "107.598345,16.469575"],
			datasetVersion: "hue-2026-test",
		});

		expect(cafeKey).not.toBe(bakeryKey);
		expect(cafeKey).not.toBe(cafe750Key);

		const siteAId = "107.561601,16.453901";
		const siteBId = "107.598345,16.469575";
		const siteCId = "107.580000,16.460000";

		const cafeObs: PrimaryObservation[] = [
			makeCustomer({ id: "cafe-a-1", siteId: siteAId }),
		];
		const bakeryObs: PrimaryObservation[] = [
			makeCustomer({ id: "bakery-b-1", siteId: siteBId }),
		];

		expect(
			saveResearchFlowState(
				storage,
				{
					scopeKey: cafeKey,
					brief: null,
					observations: cafeObs,
				},
				true,
			),
		).toBe(true);
		expect(
			saveResearchFlowState(
				storage,
				{
					scopeKey: bakeryKey,
					brief: null,
					observations: bakeryObs,
				},
				true,
			),
		).toBe(true);

		// Reload verifies studies never mix.
		expect(
			loadResearchFlowState(storage, true, cafeKey)?.observations.map(
				(o) => o.id,
			),
		).toEqual(["cafe-a-1"]);
		expect(
			loadResearchFlowState(storage, true, bakeryKey)?.observations.map(
				(o) => o.id,
			),
		).toEqual(["bakery-b-1"]);
		expect(loadResearchFlowState(storage, true, cafe750Key)).toBeNull();

		// Swap A/B and add C: evidence follows coordinate siteId, never slot label.
		const loadedCafeObs =
			loadResearchFlowState(storage, true, cafeKey)?.observations ?? [];
		const swappedA = selectSiteEvidenceInput({
			siteId: siteBId,
			slotLabel: "A",
			name: "Swapped A (formerly B)",
			observations: loadedCafeObs.filter((o) => o.siteId === siteBId),
			minSample: 5,
		});
		const swappedB = selectSiteEvidenceInput({
			siteId: siteAId,
			slotLabel: "B",
			name: "Swapped B (formerly A)",
			observations: loadedCafeObs.filter((o) => o.siteId === siteAId),
			minSample: 5,
		});
		const addedC = selectSiteEvidenceInput({
			siteId: siteCId,
			slotLabel: "C",
			name: "Added C",
			observations: loadedCafeObs.filter((o) => o.siteId === siteCId),
			minSample: 5,
		});

		expect(swappedA.customer?.observed).toBe(false);
		expect(swappedB.customer?.observed).toBe(true);
		expect(swappedB.customer?.validResponses).toBe(1);
		expect(addedC.customer?.observed).toBe(false);

		// Confirm persisted archive still holds both scopes cleanly.
		const raw = storage.peek(researchFlowStateStorageKey);
		expect(raw).not.toBeNull();
	});
});

test("customer summary follows consent, separates samples and keeps zero traffic", () => {
	const observations = [
		makeCustomer({ validCount: 1, askedCount: 1 }),
		makePrice({ matchedPoiId: "poi-1" }),
		makeTraffic({ peopleCount: 0, durationMinutes: 15 }),
	];
	const render = (consent: boolean, locale: "vi" | "en") =>
		renderToStaticMarkup(
			createElement(CustomerSurveySummaryBlock, {
				locale,
				consent,
				observations,
				mapPoiIds: ["poi-1", "poi-2"],
			}),
		);
	expect(render(false, "vi")).toContain("Đồng ý lưu");
	expect(render(false, "vi")).not.toContain("<table");
	const vi = render(true, "vi");
	expect(vi).toContain("1/5 phiếu hợp lệ");
	expect(vi).toContain("1 phiếu giá");
	expect(vi).toContain("0 lượt/giờ");
	expect(vi).not.toContain("Trung vị mức chi");
	expect(render(true, "en")).toContain("Foot traffic");
});
test("customer summary distinguishes an empty case from enough individual responses", () => {
	const render = (observations: CustomerSurveyRecord[]) =>
		renderToStaticMarkup(
			createElement(CustomerSurveySummaryBlock, {
				locale: "vi",
				consent: true,
				observations,
			}),
		);
	expect(render([])).toContain("Chưa có phiếu");
	const vi = render(
		Array.from({ length: 5 }, (_, i) =>
			makeCustomer({
				id: String(i),
				validCount: 1,
				askedCount: 1,
				recentSpendVnd: 35000,
				willingnessToPayVnd: 40000,
			}),
		),
	);
	expect(vi).toContain("Trung vị mức chi");
	expect(vi).toContain("35.000");
	expect(vi).toContain("40.000");
});
