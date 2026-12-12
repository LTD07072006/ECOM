import { describe, expect, test } from "bun:test";
import {
	SEED_CUSTOMER_RECORDS,
	summarizeCustomerResearch,
	summarizeRecordSources,
} from "../../src/features/customer-research/data";
import type { CustomerResearchRecord } from "../../src/features/customer-research/types";

const record = (
	patch: Partial<CustomerResearchRecord> & { id: string },
): CustomerResearchRecord => ({
	provinceCode: "01",
	provinceName: "Hà Nội",
	wardOrCommune: "Ba Đình",
	sector: "retail",
	customerType: "b2c",
	segmentLabel: "Segment",
	demographicsOrOrg: "Org",
	painPoint: "Pain",
	unmetNeedsRate: 50,
	preferredChannels: [],
	wtpBand: "100–300 nghìn đồng/lần mua",
	purchaseFrequency: "Hàng tuần",
	sampleSize: 10,
	periodLabel: "H1 2026",
	sourceLabel: "Test",
	origin: "seed",
	createdAt: "2026-06-30T00:00:00.000Z",
	...patch,
});

describe("summarizeCustomerResearch channel shares", () => {
	test("averages each record's shares and counts an absent channel as zero", () => {
		const records = [
			record({
				id: "a",
				preferredChannels: [
					{ channel: "A", sharePercent: 60 },
					{ channel: "B", sharePercent: 40 },
				],
			}),
			record({
				id: "b",
				preferredChannels: [{ channel: "B", sharePercent: 100 }],
			}),
		];

		const summary = summarizeCustomerResearch(records);
		expect(summary.byChannel).toEqual([
			{ channel: "B", avgSharePercent: 70 },
			{ channel: "A", avgSharePercent: 30 },
		]);
		expect(summary.topChannel).toBe("B");
	});

	test("never exceeds 100 per channel, unlike summing record shares", () => {
		const summed = new Map<string, number>();
		for (const item of SEED_CUSTOMER_RECORDS) {
			for (const channel of item.preferredChannels) {
				summed.set(
					channel.channel,
					(summed.get(channel.channel) ?? 0) + channel.sharePercent,
				);
			}
		}
		// The audit saw 385%: raw sums per record are not a valid share.
		expect(Math.max(...summed.values())).toBeGreaterThan(100);

		const summary = summarizeCustomerResearch(SEED_CUSTOMER_RECORDS);
		const byChannel = new Map(
			summary.byChannel.map((item) => [item.channel, item.avgSharePercent]),
		);
		for (const [channel, total] of summed) {
			expect(byChannel.get(channel)).toBeCloseTo(
				total / SEED_CUSTOMER_RECORDS.length,
				8,
			);
		}
		const totalMean = summary.byChannel.reduce(
			(sum, item) => sum + item.avgSharePercent,
			0,
		);
		expect(totalMean).toBeLessThanOrEqual(100 + 1e-9);
		expect(byChannel.get(summary.topChannel ?? "")).toBe(
			Math.max(...summary.byChannel.map((item) => item.avgSharePercent)),
		);
	});

	test("divides by the filtered record count, not by records naming the channel", () => {
		const records = [
			record({
				id: "a",
				preferredChannels: [{ channel: "A", sharePercent: 100 }],
			}),
			record({ id: "b" }),
			record({ id: "c" }),
			record({ id: "d" }),
		];

		expect(summarizeCustomerResearch(records).byChannel).toEqual([
			{ channel: "A", avgSharePercent: 25 },
		]);
		expect(
			summarizeCustomerResearch([records[0] as CustomerResearchRecord])
				.byChannel,
		).toEqual([{ channel: "A", avgSharePercent: 100 }]);
	});
});

describe("summarizeCustomerResearch WTP and frequency", () => {
	test("keeps WTP bands and purchase frequencies as separate dimensions", () => {
		const records = [
			record({ id: "a", wtpBand: "Low", purchaseFrequency: "Weekly" }),
			record({ id: "b", wtpBand: "Low", purchaseFrequency: "Daily" }),
			record({ id: "c", wtpBand: "High", purchaseFrequency: "Weekly" }),
			record({ id: "d", wtpBand: "Low", purchaseFrequency: "Weekly" }),
		];

		const summary = summarizeCustomerResearch(records);
		expect(summary.byWtpBand).toEqual([
			{ band: "Low", count: 3 },
			{ band: "High", count: 1 },
		]);
		expect(summary.byFrequency).toEqual([
			{ frequency: "Weekly", count: 3 },
			{ frequency: "Daily", count: 1 },
		]);
		for (const row of [...summary.byWtpBand, ...summary.byFrequency]) {
			expect(JSON.stringify(row)).not.toContain("·");
		}
	});
});

describe("summarizeRecordSources", () => {
	test("counts seed, local draft and published records without double counting", () => {
		const records = [
			record({ id: "seed-1", origin: "seed" }),
			record({ id: "seed-2", origin: "seed" }),
			record({ id: "user-1", origin: "user" }),
			record({ id: "user-2", origin: "user" }),
		];

		expect(summarizeRecordSources(records, ["seed-1", "user-2"])).toEqual({
			total: 4,
			seed: 2,
			local: 2,
			published: 2,
		});
		expect(summarizeRecordSources([], [])).toEqual({
			total: 0,
			seed: 0,
			local: 0,
			published: 0,
		});
	});

	test("ignores published ids that the filter excluded", () => {
		const records = [record({ id: "seed-1", origin: "seed" })];

		expect(summarizeRecordSources(records, ["seed-1", "filtered-out"])).toEqual(
			{ total: 1, seed: 1, local: 0, published: 1 },
		);
	});
});
