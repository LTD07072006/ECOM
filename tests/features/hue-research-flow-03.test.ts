import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PrimarySurveyPanel } from "../../src/features/hue/research-flow/PrimarySurveyPanel";
import {
	type CustomerSurveyRecord,
	computeTrafficRatePerHour,
	deleteObservation,
	filterObservationsByScope,
	INTERVIEW_GUIDE_EN,
	INTERVIEW_GUIDE_VI,
	loadSurveysFromStorage,
	type PriceObservationRecord,
	type PrimaryObservation,
	primarySurveyStorageKey,
	SURVEY_STORAGE_VERSION,
	saveSurveysToStorage,
	summarizeCustomerSurvey,
	summarizePriceObservations,
	type TrafficCountRecord,
	upsertObservation,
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
		const traffic = loaded.records[0] as TrafficCountRecord;
		expect(traffic.durationMinutes).toBeNull();
		expect(computeTrafficRatePerHour(traffic)).toBeNull();
	});

	test("durationMinutes <= 0 is rejected on upsert and yields null rate", () => {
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

	test("price observations keep Size M vs Size L separate and never count as respondents", () => {
		const records: PrimaryObservation[] = [
			makePrice({ id: "p-m1", servingSize: "M", regularPriceVnd: 25_000 }),
			makePrice({ id: "p-m2", servingSize: "m ", regularPriceVnd: 29_000 }),
			makePrice({ id: "p-l1", servingSize: "L", regularPriceVnd: 45_000 }),
		];

		const groups = summarizePriceObservations(records);
		expect(groups).toHaveLength(2);
		const sizeM = groups.find((g) => g.servingSize.toLowerCase() === "m");
		const sizeL = groups.find((g) => g.servingSize.toLowerCase() === "l");
		expect(sizeM?.medianRegularPriceVnd).toBe(27_000);
		expect(sizeM?.observationCount).toBe(2);
		expect(sizeL?.medianRegularPriceVnd).toBe(45_000);
		expect(sizeL?.observationCount).toBe(1);

		const surveySummary = summarizeCustomerSurvey(records, 3);
		expect(surveySummary.status).toBe("empty");
		expect(surveySummary.individualValidCount).toBe(0);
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

		const ready = summarizeCustomerSurvey(records, 2);
		expect(ready.status).toBe("ready");
		expect(ready.medianSpendVnd).toBe(35_000);
		expect(ready.individualValidCount).toBe(2);
		expect(ready.groupSummaryValidCount).toBe(20);
	});

	test("validCount=0 refusal rows never pollute customer survey aggregates", () => {
		const records: PrimaryObservation[] = [
			makeCustomer({
				id: "r-valid-1",
				validCount: 1,
				askedCount: 1,
				purpose: "Đi làm",
				weeklyFrequency: 2,
				recentSpendVnd: 30_000,
				channel: "in_store",
				tradeoffChoice: "near_35k",
			}),
			makeCustomer({
				id: "r-valid-2",
				validCount: 1,
				askedCount: 1,
				purpose: "Đi làm",
				weeklyFrequency: 4,
				recentSpendVnd: 40_000,
				channel: "in_store",
				tradeoffChoice: "near_35k",
			}),
			makeCustomer({
				id: "r-refusal-0",
				validCount: 0,
				askedCount: 5,
				purpose: "Không trả lời",
				weeklyFrequency: 99,
				recentSpendVnd: 999_000,
				channel: "app",
				tradeoffChoice: "walk_25k",
			}),
		];

		const summary = summarizeCustomerSurvey(records, 2);
		expect(summary.status).toBe("ready");
		expect(summary.individualValidCount).toBe(2);
		expect(summary.individualAskedCount).toBe(7);
		expect(summary.medianSpendVnd).toBe(35_000);
		expect(summary.medianFrequency).toBe(3);
		expect(summary.topPurpose).toBe("Đi làm");
		expect(summary.channelCounts).toEqual({ in_store: 2, app: 0 });
		expect(summary.tradeoffCounts).toEqual({
			near_35k: 2,
			walk_25k: 0,
			neither: 0,
		});
	});

	test("PrimarySurveyPanel renders VI & EN with 4-question guide and empty warning", () => {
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
	});
});
