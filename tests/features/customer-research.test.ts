import { describe, expect, test } from "bun:test";
import {
	SEED_CUSTOMER_RECORDS,
	customerRecordsToCsv,
	customerRecordsToJson,
	filterCustomerRecords,
	summarizeCustomerResearch,
} from "../../src/features/customer-research/data";
import type {
	CustomerResearchFilters,
	CustomerResearchRecord,
} from "../../src/features/customer-research/types";

describe("customer research data", () => {
	test("contains 12 seed records and channel shares sum to 100", () => {
		expect(SEED_CUSTOMER_RECORDS).toHaveLength(12);
		expect(
			SEED_CUSTOMER_RECORDS.every((record) => record.origin === "seed"),
		).toBe(true);

		for (const record of SEED_CUSTOMER_RECORDS) {
			expect(
				record.preferredChannels.reduce(
					(sum, item) => sum + item.sharePercent,
					0,
				),
			).toBe(100);
		}

		const summary = summarizeCustomerResearch(SEED_CUSTOMER_RECORDS);
		expect(summary.byChannel.length).toBeGreaterThan(0);
	});

	test("filters by province, accent-insensitive ward and keyword, type, and sector", () => {
		const first = SEED_CUSTOMER_RECORDS[0];
		if (!first) {
			throw new Error("Expected at least one seed customer record.");
		}

		const { provinceCode, wardOrCommune, customerType, sector } = first;

		const provinceResults = filterCustomerRecords(SEED_CUSTOMER_RECORDS, {
			provinceCode,
		} satisfies CustomerResearchFilters);
		expect(provinceResults.length).toBeGreaterThan(0);
		expect(
			provinceResults.every((record) => record.provinceCode === provinceCode),
		).toBe(true);

		const unaccentedWard = wardOrCommune
			.normalize("NFD")
			.replace(/[\u0300-\u036f]/g, "");
		const wardResults = filterCustomerRecords(SEED_CUSTOMER_RECORDS, {
			wardQuery: unaccentedWard,
		} satisfies CustomerResearchFilters);
		expect(wardResults.length).toBeGreaterThan(0);

		const keywordResults = filterCustomerRecords(SEED_CUSTOMER_RECORDS, {
			keyword: unaccentedWard,
		} satisfies CustomerResearchFilters);
		expect(keywordResults.length).toBeGreaterThan(0);

		const typeResults = filterCustomerRecords(SEED_CUSTOMER_RECORDS, {
			customerType,
		} satisfies CustomerResearchFilters);
		expect(typeResults.length).toBeGreaterThan(0);

		const sectorResults = filterCustomerRecords(SEED_CUSTOMER_RECORDS, {
			sector,
		} satisfies CustomerResearchFilters);
		expect(sectorResults.length).toBeGreaterThan(0);
	});

	test("calculates weighted unmet-needs rate and the leading channel", () => {
		const summary = summarizeCustomerResearch(SEED_CUSTOMER_RECORDS);
		const totalSampleSize = SEED_CUSTOMER_RECORDS.reduce(
			(total, record) => total + record.sampleSize,
			0,
		);
		const weightedUnmetNeeds = SEED_CUSTOMER_RECORDS.reduce(
			(total, record) => total + record.sampleSize * record.unmetNeedsRate,
			0,
		);

		expect(summary.totalRecords).toBe(12);
		expect(summary.totalSampleSize).toBe(totalSampleSize);
		expect(summary.avgUnmetNeedsRate).toBeCloseTo(
			weightedUnmetNeeds / totalSampleSize,
			8,
		);
		expect(summary.topChannel).toBeTruthy();
	});

	test("neutralizes formula cells in RFC-4180 CSV output", () => {
		const formulas = ["=SUM(1,1)", "+1", "-1", "@cmd"];
		const records: CustomerResearchRecord[] = formulas.map((value, index) => {
			const record = SEED_CUSTOMER_RECORDS[index];
			if (!record) {
				throw new Error(`Missing seed customer record at index ${index}.`);
			}

			return { ...record, wardOrCommune: value };
		});
		const csv = customerRecordsToCsv(records);

		for (const formula of formulas) {
			expect(csv).toContain(`'${formula}`);
		}
		expect(csv).toContain('"\'=SUM(1,1)"');
	});

	test("exports JSON with a disclaimer and records", () => {
		const parsed = JSON.parse(customerRecordsToJson(SEED_CUSTOMER_RECORDS)) as {
			disclaimer: string;
			records: CustomerResearchRecord[];
		};

		expect(typeof parsed.disclaimer).toBe("string");
		expect(parsed.disclaimer).not.toHaveLength(0);
		expect(parsed.records).toEqual(SEED_CUSTOMER_RECORDS);
	});
});
