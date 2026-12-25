import { selectObservationMetrics } from "../../src/features/hue/research-flow/evidence-selector";
import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PrimarySurveyPanel } from "../../src/features/hue/research-flow/PrimarySurveyPanel";
import {
	applySurveysImport,
	type CustomerSurveyRecord,
	computeSamplePlanProgress,
	computeTrafficRatePerHour,
	createDefaultSamplePlan,
	deleteObservation,
	exportSurveysJson,
	filterObservationsByScope,
	INTERVIEW_GUIDE_EN,
	INTERVIEW_GUIDE_VI,
	isFieldVerifiedPriceObservation,
	latestShopQuotes,
	loadSurveysFromStorage,
	type PriceObservationRecord,
	type PrimaryObservation,
	previewSurveysImport,
	primarySurveyStorageKey,
	SURVEY_STORAGE_VERSION,
	saveSurveysToStorage,
	summarizeCheckedCompetitors,
	summarizeCustomerSurvey,
	summarizePriceObservations,
	type TrafficCountRecord,
	upsertObservation,
	validateAndClassifyBatch,
	validateObservation,
} from "../../src/features/hue/research-flow/surveys";

function createMemoryStorage(initial?: Record<string, string>) {
	const store = new Map<string, string>(Object.entries(initial ?? {}));
	let setCalls = 0;
	return {
		getItem(key: string) {
			return store.get(key) ?? null;
		},
		setItem(key: string, value: string) {
			setCalls += 1;
			store.set(key, value);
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
		researchId: "r-1",
		siteId: "site-a",
		observedAt: "2026-12-22",
		sourceType: "field",
		consentSaved: true,
		purpose: "Đi làm",
		weeklyFrequency: 3,
		recentSpendVnd: 35_000,
		channel: "in_store",
		tradeoffChoice: "near_35k",
		validCount: 1,
		askedCount: 2,
		samplingMethod: "thuận tiện",
		...overrides,
	};
}

function makePrice(
	overrides: Partial<PriceObservationRecord> = {},
): PriceObservationRecord {
	return {
		kind: "price",
		id: "p-1",
		researchId: "r-1",
		siteId: "site-a",
		observedAt: "2026-12-22",
		sourceType: "public_menu",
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
		researchId: "r-1",
		siteId: "site-a",
		observedAt: "2026-12-22",
		sourceType: "field",
		consentSaved: true,
		timeWindow: "08:00-08:30",
		durationMinutes: 30,
		direction: "Bắc -> Nam",
		standPoint: "Ngã tư A",
		weather: "Nắng nhẹ",
		peopleCount: 120,
		...overrides,
	};
}

describe("Phase A3: primary observations (surveys, prices, traffic)", () => {
	test("legacy traffic record missing durationMinutes stays null (never 15)", () => {
		const legacyPayload = JSON.stringify({
			version: SURVEY_STORAGE_VERSION,
			records: [
				{
					kind: "traffic",
					id: "legacy-1",
					researchId: "r-1",
					siteId: "site-a",
					observedAt: "2026-11-01",
					sourceType: "field",
					consentSaved: true,
					timeWindow: "07:30-08:00",
					direction: "Đông -> Tây",
					standPoint: "Cổng trường",
					weather: "Râm",
					peopleCount: 90,
				},
			],
		});
		const storage = createMemoryStorage({
			[primarySurveyStorageKey]: legacyPayload,
		});

		const loaded = loadSurveysFromStorage(storage);
		expect(loaded.status).toBe("ok");
		expect(loaded.legacyNullDurationCount).toBe(1);
		expect(loaded.records).toHaveLength(1);
		expect(loaded.rejected).toHaveLength(0);
		const traffic = loaded.records[0] as TrafficCountRecord;
		expect(traffic.durationMinutes).toBeNull();
		expect(computeTrafficRatePerHour(traffic)).toBeNull();
	});

	test("B04: 90 people / 15 min = 360 passersby/hr; durationMinutes <= 0 rejected", () => {
		const zeroResult = upsertObservation(
			[],
			makeTraffic({ durationMinutes: 0 }),
		);
		expect(zeroResult.ok).toBe(false);
		expect(zeroResult.records).toHaveLength(0);

		const negResult = upsertObservation(
			[],
			makeTraffic({ durationMinutes: -10 }),
		);
		expect(negResult.ok).toBe(false);
		expect(negResult.records).toHaveLength(0);

		expect(
			computeTrafficRatePerHour({ peopleCount: 50, durationMinutes: 0 }),
		).toBeNull();
		expect(
			computeTrafficRatePerHour({ peopleCount: 50, durationMinutes: -5 }),
		).toBeNull();
		expect(
			computeTrafficRatePerHour({ peopleCount: 90, durationMinutes: 15 }),
		).toBe(360);
		expect(
			computeTrafficRatePerHour({ peopleCount: 50, durationMinutes: 30 }),
		).toBe(100);
	});

	test("consent=false never writes storage; unknown version is never overwritten", () => {
		const storage = createMemoryStorage();
		const denied = saveSurveysToStorage([makeCustomer()], false, storage);
		expect(denied).toEqual({ saved: false, reason: "no_consent" });
		expect(storage.getSetCalls()).toBe(0);

		const futurePayload = JSON.stringify({
			version: 99,
			records: [{ foo: "bar" }],
		});
		const futureStorage = createMemoryStorage({
			[primarySurveyStorageKey]: futurePayload,
		});

		const loaded = loadSurveysFromStorage(futureStorage);
		expect(loaded.status).toBe("unknown_version");
		expect(loaded.rawVersion).toBe(99);

		const saveAttempt = saveSurveysToStorage(
			[makeCustomer()],
			true,
			futureStorage,
		);
		expect(saveAttempt.saved).toBe(false);
		expect(saveAttempt).toMatchObject({
			reason: "unknown_version_preserved",
			rawVersion: 99,
		});
		expect(futureStorage.getSetCalls()).toBe(0);
		expect(futureStorage.peek(primarySurveyStorageKey)).toBe(futurePayload);
	});

	test("B02: loadSurveysFromStorage and validateAndClassifyBatch report rejection reasons", () => {
		const batch = validateAndClassifyBatch(
			[
				makeCustomer({ id: "ok-1", researchId: "r-1", siteId: "site-a" }),
				makeCustomer({ id: "ok-1", researchId: "r-1", siteId: "site-a" }),
				makeCustomer({ id: "wrong-1", researchId: "r-2", siteId: "site-a" }),
				makeTraffic({ id: "bad-dur", durationMinutes: 0 }),
				{ kind: "unknown", id: "bad-kind" },
			],
			{ researchId: "r-1", siteId: "site-a" },
		);

		expect(batch.valid).toHaveLength(1);
		expect(batch.valid[0]?.id).toBe("ok-1");
		expect(batch.rejected.map((r) => ({ id: r.id, reason: r.reason }))).toEqual(
			[
				{ id: "ok-1", reason: "duplicate_id" },
				{ id: "wrong-1", reason: "wrong_scope" },
				{ id: "bad-dur", reason: "zero_or_negative_duration" },
				{ id: "bad-kind", reason: "invalid_fields" },
			],
		);

		const storage = createMemoryStorage({
			[primarySurveyStorageKey]: JSON.stringify({
				version: SURVEY_STORAGE_VERSION,
				records: [
					makeCustomer({ id: "s-1" }),
					makeCustomer({ id: "s-1" }),
					makeTraffic({ id: "t-bad", durationMinutes: -5 }),
				],
			}),
		});
		const loaded = loadSurveysFromStorage(storage);
		expect(loaded.status).toBe("ok");
		expect(loaded.records).toHaveLength(1);
		expect(loaded.rejected).toHaveLength(2);
		expect(loaded.rejected.map((r) => r.reason)).toEqual([
			"duplicate_id",
			"zero_or_negative_duration",
		]);
	});

	test("B03: price observations keep Size M vs L & channel separate and dedupe uniqueShopCount", () => {
		const records: PrimaryObservation[] = [
			makePrice({
				id: "p-m1",
				sourceType: "field",
				verificationMethod: "on_site_menu",
				shopName: "Quán A",
				matchedPoiId: "poi-a",
				servingSize: "M",
				channel: "in_store",
				regularPriceVnd: 25_000,
			}),
			makePrice({
				id: "p-m2",
				sourceType: "field",
				verificationMethod: "receipt",
				shopName: "quán a ",
				matchedPoiId: "poi-a",
				servingSize: "m ",
				channel: "in_store",
				regularPriceVnd: 29_000,
			}),
			makePrice({
				id: "p-l1",
				sourceType: "field",
				verificationMethod: "photo_board",
				shopName: "Quán A",
				matchedPoiId: "poi-a",
				servingSize: "L",
				channel: "app",
				regularPriceVnd: 45_000,
			}),
			makePrice({
				id: "p-out",
				sourceType: "field",
				verificationMethod: "on_site_menu",
				shopName: "Quán Mới Ngoài Bản Đồ",
				servingSize: "M",
				channel: "in_store",
				regularPriceVnd: 30_000,
				outsideMapList: true,
			}),
		];

		const groups = summarizePriceObservations(records);
		expect(groups).toHaveLength(2);
		const sizeM = groups.find((g) => g.servingSize.toLowerCase() === "m");
		const sizeL = groups.find((g) => g.servingSize.toLowerCase() === "l");
		// Newest quote per shop: (29,000 + 30,000) / 2.
		expect(sizeM?.medianRegularPriceVnd).toBe(29_500);
		expect(sizeM?.observationCount).toBe(3);
		expect(sizeM?.uniqueShopCount).toBe(2);
		expect(sizeL?.medianRegularPriceVnd).toBe(45_000);
		expect(sizeL?.observationCount).toBe(1);
		expect(sizeL?.uniqueShopCount).toBe(1);

		const sameShopOnly = summarizePriceObservations([
			records[0] as PrimaryObservation,
			records[1] as PrimaryObservation,
		]);
		expect(sameShopOnly[0]?.observationCount).toBe(2);
		expect(sameShopOnly[0]?.uniqueShopCount).toBe(1);

		const checked = summarizeCheckedCompetitors(records, ["poi-a"]);
		expect(checked.checkedMapShopCount).toBe(1);
		expect(checked.discoveredOutsideMapCount).toBe(1);
		expect(checked.totalUniqueCheckedShops).toBe(2);
		expect(checked.shopNames).toHaveLength(2);

		const surveySummary = summarizeCustomerSurvey(records, 3);
		expect(surveySummary.status).toBe("empty");
		expect(surveySummary.individualValidCount).toBe(0);
	});

	test("R02: saveSurveysToStorage preserves corrupt JSON without calling setItem", () => {
		const badPayloads = [
			"{not valid json",
			"[]",
			JSON.stringify({ records: [] }),
			JSON.stringify({ version: 1, records: "not-an-array" }),
		];
		for (const payload of badPayloads) {
			const storage = createMemoryStorage({
				[primarySurveyStorageKey]: payload,
			});
			const result = saveSurveysToStorage([makeCustomer()], true, storage);
			expect(result).toMatchObject({
				saved: false,
				reason: "corrupt_storage_preserved",
			});
			expect(storage.getSetCalls()).toBe(0);
			expect(storage.peek(primarySurveyStorageKey)).toBe(payload);
		}
	});

	test("R04: public_menu without matchedPoiId never counts as checked; field-verified dedupes unique shop", () => {
		const unverified = makePrice({
			id: "pm-1",
			sourceType: "public_menu",
			verificationMethod: "public_menu",
			shopName: "Quán Menu Online",
			matchedPoiId: null,
			outsideMapList: false,
		});
		expect(isFieldVerifiedPriceObservation(unverified)).toBe(false);

		const onlyUnverified = summarizeCheckedCompetitors([unverified], ["poi-a"]);
		expect(onlyUnverified.checkedMapShopCount).toBe(0);
		expect(onlyUnverified.discoveredOutsideMapCount).toBe(0);
		expect(onlyUnverified.totalUniqueCheckedShops).toBe(0);
		expect(onlyUnverified.unverifiedPublicMenuShopCount).toBe(1);

		const fieldNullMethod = makePrice({
			id: "fn-1",
			sourceType: "field",
			verificationMethod: null,
			shopName: "Quán Thiếu Phương Pháp",
			matchedPoiId: "poi-a",
		});
		expect(isFieldVerifiedPriceObservation(fieldNullMethod)).toBe(false);

		const verified1 = makePrice({
			id: "fv-1",
			sourceType: "field",
			verificationMethod: "on_site_menu",
			shopName: "Quán Thực Địa",
			matchedPoiId: "poi-a",
			servingSize: "M",
		});
		const verified2 = makePrice({
			id: "fv-2",
			sourceType: "field",
			verificationMethod: "receipt",
			shopName: "Quán Thực Địa",
			matchedPoiId: "poi-a",
			servingSize: "L",
		});
		expect(isFieldVerifiedPriceObservation(verified1)).toBe(true);
		expect(isFieldVerifiedPriceObservation(verified2)).toBe(true);

		const combined = summarizeCheckedCompetitors(
			[unverified, verified1, verified2],
			["poi-a"],
		);
		expect(combined.checkedMapShopCount).toBe(1);
		expect(combined.discoveredOutsideMapCount).toBe(0);
		expect(combined.totalUniqueCheckedShops).toBe(1);
		expect(combined.unverifiedPublicMenuShopCount).toBe(1);
	});

	test("upsert deduplicates by id, delete removes exact id, and siteId isolates scope", () => {
		let list: PrimaryObservation[] = [];
		const first = upsertObservation(
			list,
			makeCustomer({ id: "dup-1", siteId: "site-a" }),
		);
		expect(first.ok).toBe(true);
		if (first.ok) {
			expect(first.updated).toBe(false);
		}
		list = first.records;

		const second = upsertObservation(
			list,
			makeCustomer({ id: "dup-1", siteId: "site-a", recentSpendVnd: 42_000 }),
		);
		expect(second.ok).toBe(true);
		if (second.ok) {
			expect(second.updated).toBe(true);
		}
		expect(second.records).toHaveLength(1);
		expect((second.records[0] as CustomerSurveyRecord).recentSpendVnd).toBe(
			42_000,
		);
		list = second.records;

		const siteB = upsertObservation(
			list,
			makeCustomer({ id: "b-1", siteId: "site-b", recentSpendVnd: 60_000 }),
		);
		expect(siteB.ok).toBe(true);
		list = siteB.records;

		expect(filterObservationsByScope(list, { siteId: "site-a" })).toHaveLength(
			1,
		);
		expect(filterObservationsByScope(list, { siteId: "site-b" })).toHaveLength(
			1,
		);

		list = deleteObservation(list, "dup-1");
		expect(list).toHaveLength(1);
		expect(list[0]?.id).toBe("b-1");
	});

	test("sample plan progress never turns plan targets into collected results", () => {
		const plan = createDefaultSamplePlan(["site-a", "site-b"], 5);
		expect(plan).toHaveLength(12);

		const observations: PrimaryObservation[] = [
			makeCustomer({
				id: "sp-1",
				siteId: "site-a",
				dayType: "weekday",
				timeSlot: "morning",
				validCount: 2,
				askedCount: 3,
			}),
			makeCustomer({
				id: "sp-group",
				siteId: "site-a",
				dayType: "weekday",
				timeSlot: "morning",
				sourceType: "group_summary",
				validCount: 50,
				askedCount: 50,
			}),
			makeCustomer({
				id: "sp-zero",
				siteId: "site-a",
				dayType: "weekend",
				timeSlot: "evening",
				validCount: 0,
				askedCount: 4,
			}),
			makePrice({ id: "sp-price", siteId: "site-a" }),
		];

		const progress = computeSamplePlanProgress(plan, observations);
		expect(progress.totalTarget).toBe(60);
		expect(progress.totalAchieved).toBe(2);
		expect(progress.missing).toHaveLength(12);
		expect(progress.uncollectedSlots).toHaveLength(11);
		expect(progress.isPlanOnlyNote.length).toBeGreaterThan(0);
	});

	test("customer summary blocks stats below minSample and never sums group_summary", () => {
		const records: PrimaryObservation[] = [
			makeCustomer({ id: "i-1", validCount: 1, recentSpendVnd: 30_000 }),
			makeCustomer({ id: "i-2", validCount: 1, recentSpendVnd: 40_000 }),
			makeCustomer({
				id: "g-1",
				sourceType: "group_summary",
				validCount: 20,
				askedCount: 25,
				summaryMedianSpendVnd: 99_000,
			}),
		];

		const blocked = summarizeCustomerSurvey(records, 5);
		expect(blocked.status).toBe("insufficient_sample");
		expect(blocked.individualValidCount).toBe(2);
		expect(blocked.groupSummaryValidCount).toBe(20);
		expect(blocked.mixedSummaryAndIndividual).toBe(true);
		expect(blocked.medianSpendVnd).toBeNull();
		expect(blocked.medianFrequency).toBeNull();
		expect(blocked.topPurpose).toBeNull();
		expect(blocked.segments).toBeNull();

		const ready = summarizeCustomerSurvey(records, 2);
		expect(ready.status).toBe("ready");
		expect(ready.medianSpendVnd).toBe(35_000);
		expect(ready.individualValidCount).toBe(2);
		expect(ready.groupSummaryValidCount).toBe(20);
	});

	test("validCount=0 refusal rows never pollute aggregates; segments track denominators & missing", () => {
		const records: PrimaryObservation[] = [
			makeCustomer({
				id: "r-valid-1",
				validCount: 1,
				askedCount: 1,
				purpose: "Đi làm",
				weeklyFrequency: 2,
				recentSpendVnd: 30_000,
				willingnessToPayVnd: 32_000,
				channel: "in_store",
				tradeoffChoice: "near_35k",
			}),
			makeCustomer({
				id: "r-valid-2",
				validCount: 2,
				askedCount: 2,
				purpose: "Đi làm",
				weeklyFrequency: 5,
				recentSpendVnd: 45_000,
				willingnessToPayVnd: null,
				channel: "in_store",
				tradeoffChoice: "near_35k",
			}),
			makeCustomer({
				id: "r-valid-3",
				validCount: 1,
				askedCount: 1,
				purpose: "",
				weeklyFrequency: null,
				recentSpendVnd: null,
				willingnessToPayVnd: 40_000,
				channel: "app",
				tradeoffChoice: "walk_25k",
			}),
			makeCustomer({
				id: "r-refusal-0",
				validCount: 0,
				askedCount: 5,
				purpose: "Không trả lời",
				weeklyFrequency: 99,
				recentSpendVnd: 999_000,
				willingnessToPayVnd: 999_000,
				channel: "app",
				tradeoffChoice: "walk_25k",
			}),
		];

		const summary = summarizeCustomerSurvey(records, 2);
		expect(summary.status).toBe("ready");
		expect(summary.individualValidCount).toBe(4);
		expect(summary.individualAskedCount).toBe(9);
		// Weighted spend: [30000, 45000, 45000] -> median 45000
		expect(summary.medianSpendVnd).toBe(45_000);
		// Weighted frequency: [2, 5, 5] -> median 5
		expect(summary.medianFrequency).toBe(5);
		// Weighted WTP: [32000, 40000] -> median 36000
		expect(summary.medianWillingnessToPayVnd).toBe(36_000);
		expect(summary.willingnessToPayCount).toBe(2);
		expect(summary.topPurpose).toBe("Đi làm");
		expect(summary.channelCounts).toEqual({ in_store: 3, app: 1 });
		expect(summary.tradeoffCounts).toEqual({
			near_35k: 3,
			walk_25k: 1,
			neither: 0,
		});

		expect(summary.segments).not.toBeNull();
		expect(summary.segments?.purpose).toEqual([
			{ label: "Đi làm", count: 3, denominator: 4, missingCount: 1 },
		]);
		expect(summary.segments?.frequencyBand).toEqual([
			{ label: "2-4 lần/tuần", count: 1, denominator: 4, missingCount: 1 },
			{ label: "5+ lần/tuần", count: 2, denominator: 4, missingCount: 1 },
		]);
		expect(summary.segments?.spendBand).toEqual([
			{ label: "25.000-40.000đ", count: 1, denominator: 4, missingCount: 1 },
			{ label: "> 40.000đ", count: 2, denominator: 4, missingCount: 1 },
		]);
	});

	test("versioned JSON export strips private notes by default; import preview preserves conflicts", () => {
		const existing: PrimaryObservation[] = [
			makeCustomer({
				id: "imp-1",
				recentSpendVnd: 30_000,
				interviewSummaryNote: "Ghi chú riêng tư",
			}),
			makeCustomer({ id: "imp-dup", recentSpendVnd: 25_000 }),
		];

		const exportedDefault = exportSurveysJson(existing);
		const parsedDefault = JSON.parse(exportedDefault) as {
			version: number;
			records: CustomerSurveyRecord[];
		};
		expect(parsedDefault.version).toBe(SURVEY_STORAGE_VERSION);
		expect(parsedDefault.records[0]?.interviewSummaryNote).toBeUndefined();

		const exportedWithNotes = exportSurveysJson(existing, {
			includePrivateNotes: true,
		});
		const parsedWithNotes = JSON.parse(exportedWithNotes) as {
			records: CustomerSurveyRecord[];
		};
		expect(parsedWithNotes.records[0]?.interviewSummaryNote).toBe(
			"Ghi chú riêng tư",
		);

		const incomingPayload = JSON.stringify({
			version: SURVEY_STORAGE_VERSION,
			records: [
				makeCustomer({
					id: "imp-1",
					recentSpendVnd: 55_000,
					interviewSummaryNote: "Ghi chú mới",
				}),
				makeCustomer({ id: "imp-dup", recentSpendVnd: 25_000 }),
				makeCustomer({ id: "imp-new", recentSpendVnd: 40_000 }),
				makeTraffic({ id: "imp-bad-dur", durationMinutes: 0 }),
			],
		});

		const preview = previewSurveysImport(incomingPayload, existing);
		expect(preview.ok).toBe(true);
		expect(preview.toAdd).toHaveLength(1);
		expect(preview.duplicates).toHaveLength(1);
		expect(preview.conflicts).toHaveLength(1);
		expect(preview.rejected).toHaveLength(1);
		expect(preview.rejected[0]?.reason).toBe("zero_or_negative_duration");

		const kept = applySurveysImport(existing, preview);
		expect(kept).toHaveLength(3);
		expect(
			(kept.find((r) => r.id === "imp-1") as CustomerSurveyRecord)
				.recentSpendVnd,
		).toBe(30_000);

		const replaced = applySurveysImport(existing, preview, "replace_conflicts");
		expect(replaced).toHaveLength(3);
		expect(
			(replaced.find((r) => r.id === "imp-1") as CustomerSurveyRecord)
				.recentSpendVnd,
		).toBe(55_000);
	});

	test("PrimarySurveyPanel renders VI & EN with 4-question guide, sample plan, presets, and JSON I/O", () => {
		expect(INTERVIEW_GUIDE_VI.questions).toHaveLength(4);
		expect(INTERVIEW_GUIDE_EN.questions).toHaveLength(4);

		const viHtml = renderToStaticMarkup(
			createElement(PrimarySurveyPanel, {
				locale: "vi",
				researchId: "r-1",
				siteId: "site-a",
				siteName: "Cà phê Chân Cầu",
				records: [],
				minSample: 10,
				consent: false,
				rejectedCount: 2,
				onChange: () => {},
			}),
		);
		expect(viHtml).toContain("Khảo sát khách");
		expect(viHtml).toContain("Giá đối thủ");
		expect(viHtml).toContain("Đếm lưu lượng");
		expect(viHtml).toContain(
			"Chưa có phản hồi — không tự gắn trạng thái đã kiểm chứng.",
		);
		expect(viHtml).toContain("Hướng dẫn khảo sát 4 câu hỏi chuẩn");
		expect(viHtml).toContain("Kế hoạch mẫu");
		expect(viHtml).toContain("Đã loại 2 bản ghi");
		expect(viHtml).toContain("Xuất / Nhập JSON có phiên bản");

		const enHtml = renderToStaticMarkup(
			createElement(PrimarySurveyPanel, {
				locale: "en",
				researchId: "r-1",
				siteId: "site-a",
				siteName: "Bridge Cafe",
				records: [],
				minSample: 10,
				consent: true,
				onChange: () => {},
			}),
		);
		expect(enHtml).toContain("Customer survey");
		expect(enHtml).toContain("Competitor prices");
		expect(enHtml).toContain("Traffic counts");
		expect(enHtml).toContain("Standard 4-question interview guide");
		expect(enHtml).toContain("Sample plan");
		expect(enHtml).toContain("Versioned JSON Export / Import with preview");
	});
});

test("D05 uses the latest quote per shop, without mixing channels, and stable traffic timestamps", () => {
	const old = makePrice({
		id: "z",
		observedAt: "2026-12-21T08:00:00+07:00",
		regularPriceVnd: 90000,
	});
	const latest = makePrice({
		id: "a",
		observedAt: "2026-12-21T09:00:00+07:00",
		regularPriceVnd: 30000,
	});
	const second = makePrice({
		id: "b",
		shopName: "Shop B",
		regularPriceVnd: 40000,
	});
	const earlier = makeTraffic({
		id: "t2",
		observedAt: old.observedAt,
		peopleCount: 90,
	});
	const later = makeTraffic({
		id: "t1",
		observedAt: latest.observedAt,
		peopleCount: 0,
	});
	const rows = [old, latest, second, earlier, later];
	for (const order of [rows, [...rows].reverse()]) {
		const m = selectObservationMetrics(order, { minSample: 5 });
		expect(m.priceGroups[0]).toMatchObject({
			uniqueShopCount: 2,
			observationCount: 3,
			medianRegularPriceVnd: 35000,
		});
		expect(m.observedPriceSummary.priceVnd).toBe(35000);
		expect(m.trafficSummary.latestPeopleCount).toBe(0);
	}
	expect(
		selectObservationMetrics([...rows, makePrice({ channel: "app" })], {
			minSample: 5,
		}).observedPriceSummary.priceVnd,
	).toBeNull();
});
test("D06 WTP segmentation keeps missing values and reported spending independent", () => {
	const rows = Array.from({ length: 5 }, (_, i) =>
		makeCustomer({
			id: String(i),
			willingnessToPayVnd: i === 4 ? null : 45000,
		}),
	);
	expect(summarizeCustomerSurvey(rows.slice(1), 5).segments).toBeNull();
	const s = summarizeCustomerSurvey(rows, 5);
	expect(s.medianSpendVnd).toBe(35000);
	expect(s.medianWillingnessToPayVnd).toBe(45000);
	expect(s.segments?.wtpBand[0]).toMatchObject({
		count: 4,
		denominator: 5,
		missingCount: 1,
	});
});

test("closedShop validates with zero price/empty item, persists in storage, excludes from medians, counts as checked on-map shop, and emits conflict reconciliation", () => {
	const closedShop = makePrice({
		id: "closed-1",
		sourceType: "field",
		verificationMethod: null,
		shopName: "Quán Đã Nghỉ",
		itemName: "",
		servingSize: "",
		regularPriceVnd: 0,
		matchedPoiId: "poi-closed",
		closedShop: true,
		sourceNote: "Cửa đóng kín",
	});
	const openShop = makePrice({
		id: "open-1",
		sourceType: "field",
		verificationMethod: "on_site_menu",
		shopName: "Quán Mở",
		itemName: "Cà phê muối",
		servingSize: "M",
		regularPriceVnd: 30_000,
		matchedPoiId: "poi-open",
	});
	const openShopInvalid = makePrice({
		id: "open-bad",
		itemName: "",
		servingSize: "",
		regularPriceVnd: 0,
	});

	expect(validateObservation(closedShop).valid).toBe(true);
	expect(validateObservation(openShopInvalid).valid).toBe(false);

	const storage = createMemoryStorage({
		[primarySurveyStorageKey]: JSON.stringify({
			version: SURVEY_STORAGE_VERSION,
			records: [closedShop, openShop],
		}),
	});
	const loaded = loadSurveysFromStorage(storage);
	expect(loaded.status).toBe("ok");
	expect(
		(loaded.records.find((r) => r.id === "closed-1") as PriceObservationRecord)
			.closedShop,
	).toBe(true);

	expect(latestShopQuotes([closedShop, openShop]).map((r) => r.id)).toEqual([
		"open-1",
	]);
	const groups = summarizePriceObservations([closedShop, openShop]);
	expect(groups).toHaveLength(1);
	expect(groups[0]?.medianRegularPriceVnd).toBe(30_000);

	const checked = summarizeCheckedCompetitors(
		[closedShop, openShop],
		["poi-closed", "poi-open"],
	);
	expect(checked.checkedMapShopCount).toBe(2);
	expect(checked.unverifiedPublicMenuShopCount).toBe(0);

	const metrics = selectObservationMetrics([closedShop, openShop], {
		minSample: 5,
		mapPoiIds: ["poi-closed", "poi-open"],
	});
	expect(metrics.observedPriceSummary.priceVnd).toBe(30_000);
	expect(metrics.observedPriceSummary.sampleSize).toBe(1);
	expect(metrics.matchingPriceRows.map((r) => r.id)).toEqual(["open-1"]);
	expect(
		metrics.reconciliationObservations.find(
			(row) => row.id === "recon-price-closed-1",
		),
	).toMatchObject({
		status: "conflict",
		closedShop: true,
	});
});

test("PrimarySurveyPanel renders enhanced JSON I/O controls, closed-shop badge, and nearbyPois prop", () => {
	const closedShop = makePrice({
		id: "p-closed-ui",
		sourceType: "field",
		shopName: "Quán Cũ",
		itemName: "",
		servingSize: "",
		regularPriceVnd: 0,
		matchedPoiId: "poi-1",
		closedShop: true,
	});
	const viHtml = renderToStaticMarkup(
		createElement(PrimarySurveyPanel, {
			locale: "vi",
			researchId: "r-1",
			siteId: "site-a",
			siteName: "Cà phê Chân Cầu",
			records: [closedShop],
			minSample: 10,
			consent: true,
			nearbyPois: [{ id: "poi-1", name: "Quán Cũ", distanceM: 120 }],
			onChange: () => {},
		}),
	);
	expect(viHtml).toContain("Xuất tất cả điểm trong phiên");
	expect(viHtml).toContain("Tải tệp .json");
	expect(viHtml).toContain("Sao chép JSON");
	expect(viHtml).toContain('type="file"');
	expect(viHtml).toContain('accept=".json,application/json"');

	const preview = previewSurveysImport(
		JSON.stringify({
			version: SURVEY_STORAGE_VERSION,
			records: [{ ...closedShop, sourceNote: "Xác nhận lại" }],
		}),
		[closedShop],
	);
	expect(preview.ok).toBe(true);
	expect(preview.conflicts).toHaveLength(1);
	expect(preview.conflicts[0]?.existing.id).toBe("p-closed-ui");
	expect(
		(preview.conflicts[0]?.incoming as PriceObservationRecord).sourceNote,
	).toBe("Xác nhận lại");
});
