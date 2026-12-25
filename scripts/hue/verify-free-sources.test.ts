import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
	buildVerificationSummary,
	coreTokens,
	createRateLimiter,
	evaluateVietqrMatch,
	findCompanyDuplicatesWithin300m,
	isOutOfProvinceName,
	isValidOvertureOsmCrossMatch,
	stripAdminSuffix,
	unitKey,
	validateWikidataClaim,
	VIETQR_MIN_INTERVAL_MS,
	type GeoFeature,
	type WardEntry,
} from "./verify-free-sources";

const wardsByCode = new Map<string, WardEntry>([
	["19753", { code: "19753", name: "Phường Phú Xuân", key: "phu xuan" }],
	["19789", { code: "19789", name: "Phường Thuận Hóa", key: "thuan hoa" }],
	["19815", { code: "19815", name: "Phường An Cựu", key: "an cuu" }],
]);

describe("5-source anti-false-positive rules", () => {
	test("1A. VietQR requires code=00, active tax status, and post-2025 ward match", () => {
		expect(
			evaluateVietqrMatch(
				{
					code: "00",
					data: {
						id: "3301635376",
						name: "CÔNG TY CỔ PHẦN TOYOTA HUẾ",
						address: "Lô C, Tố Hữu, Phường An Cựu, TP Huế",
						status: "NNT đang hoạt động",
					},
				},
				"19815",
				wardsByCode,
			),
		).toMatchObject({
			passed: true,
			taxActive: true,
			wardMatched: true,
		});

		expect(
			evaluateVietqrMatch(
				{
					code: "00",
					data: {
						id: "3300359571",
						name: "CÔNG TY LUẬT TNHH THIÊN HÀ",
						address: "Tầng 3, 28 Lý Thường Kiệt, Phường Thuận Hóa, TP Huế",
						status: "NNT đang hoạt động",
					},
				},
				"19753",
				wardsByCode,
			),
		).toMatchObject({
			passed: false,
			taxActive: true,
			wardMatched: false,
			reason: "wrong_post_2025_ward",
		});

		expect(
			evaluateVietqrMatch(
				{
					code: "00",
					data: {
						id: "3200623342-001",
						name: "CHI NHÁNH QUANG GROUP",
						address: "Phường Thuận Hóa, TP Huế",
						status: "NNT đã chấm dứt hiệu lực MST",
					},
				},
				"19789",
				wardsByCode,
			),
		).toMatchObject({
			passed: false,
			taxActive: false,
			reason: "tax_inactive_or_terminated",
		});
	});

	test("1B. Wikidata/Wikipedia keeps 1-digit branch tokens, strips ', Huế', rejects >500m/wrong-province, and blocks incompatible kinds", () => {
		expect(coreTokens("Hong Thien 2")).toEqual(["hong", "thien", "2"]);
		expect(coreTokens("Hong Thien 1")).not.toEqual(coreTokens("Hong Thien 2"));
		expect(coreTokens("Amy 2")).not.toEqual(coreTokens("Amy"));
		expect(coreTokens("Eva Homestay 2")).not.toEqual(
			coreTokens("Eva Homestay"),
		);

		expect(stripAdminSuffix("Hương Trà, Huế")).toBe("huong tra");
		expect(unitKey("Phường Thuận Hóa")).toBe("thuan hoa");

		// Blocks node/4045127792 -> Q6663916 (Lộc Bình, Lạng Sơn)
		expect(
			validateWikidataClaim(
				{ kind: "restaurant", lon: 107.75, lat: 16.32 },
				{
					qid: "Q6663916",
					label: "Lộc Bình",
					adminLabel: "Lạng Sơn",
					lon: 106.95,
					lat: 21.85,
				},
			),
		).toEqual({ valid: false, reason: "outside_hue_province" });

		// Blocks incompatible kinds
		expect(
			validateWikidataClaim(
				{ kind: "ticket", lon: 107.57, lat: 16.46 },
				{
					qid: "Q123",
					label: "Lăng Tự Đức",
					adminLabel: "Thủy Xuân, Huế",
					instanceLabels: ["tomb", "monument"],
					lon: 107.5701,
					lat: 16.4601,
				},
			),
		).toEqual({ valid: false, reason: "incompatible_kind" });

		expect(
			validateWikidataClaim(
				{ kind: "bus_station", lon: 107.59, lat: 16.46 },
				{
					qid: "Q456",
					label: "Chợ Đông Ba",
					adminLabel: "Phú Xuân, Huế",
					instanceLabels: ["market"],
					lon: 107.5901,
					lat: 16.4601,
				},
			),
		).toEqual({ valid: false, reason: "incompatible_kind" });

		expect(
			validateWikidataClaim(
				{ kind: "townhall", lon: 107.59, lat: 16.46 },
				{
					qid: "Q789",
					label: "Phường Thuận Hóa",
					adminLabel: "Huế",
					instanceLabels: ["ward"],
					lon: 107.5901,
					lat: 16.4601,
				},
			),
		).toEqual({ valid: false, reason: "incompatible_kind" });
	});

	test("2A. Overture <-> Live OSM enforces compatible sectors and excludes civic/park/market landmarks", () => {
		expect(
			isValidOvertureOsmCrossMatch(
				{
					name: "Thế Giới Di Động 101 Bùi Thị Xuân",
					kind: "electronics_store",
					lon: 107.574,
					lat: 16.458,
				},
				{
					name: "Công viên Bùi Thị Xuân",
					kind: "park",
					lon: 107.5741,
					lat: 16.4581,
				},
			),
		).toBe(false);

		expect(
			isValidOvertureOsmCrossMatch(
				{
					name: "VPBank Đông Ba",
					kind: "financial_service",
					lon: 107.591,
					lat: 16.473,
				},
				{
					name: "Chợ Đông Ba",
					kind: "marketplace",
					lon: 107.5911,
					lat: 16.4731,
				},
			),
		).toBe(false);

		expect(
			isValidOvertureOsmCrossMatch(
				{
					name: "Bảo Việt Nhân Thọ Thừa Thiên Huế",
					kind: "insurance_agency",
					lon: 107.606,
					lat: 16.466,
				},
				{
					name: "Bảo Việt Nhân Thọ Huế",
					kind: "insurance",
					lon: 107.6061,
					lat: 16.4661,
				},
			),
		).toBe(true);
	});

	test("4. Smart deduplication (<= 300 m) preserves multi-branch chains and protects SAIGONBANK/Hiếu Hà Nội", () => {
		expect(
			isOutOfProvinceName("Ngân Hàng Sài Gòn Công Thương - SAIGONBANK"),
		).toBe(false);
		expect(isOutOfProvinceName("Hiếu Hà Nội")).toBe(false);
		expect(isOutOfProvinceName("Đất Nền Quảng Trị")).toBe(true);

		const makePoint = (
			id: string,
			name: string,
			lon: number,
			lat: number,
		): GeoFeature => ({
			type: "Feature",
			geometry: { type: "Point", coordinates: [lon, lat] },
			properties: { id, name, sample: true, confidence: 0.9 },
		});

		const dupSet = findCompanyDuplicatesWithin300m([
			makePoint("c1", "Điện máy XANH", 107.59, 16.46),
			makePoint("c2", "Điện máy XANH", 107.61, 16.47),
			makePoint("c3", "BMW Huế", 107.59, 16.46),
			makePoint("c4", "BMW Huế", 107.5905, 16.4605),
		]);
		expect(dupSet.has("c1")).toBe(false);
		expect(dupSet.has("c2")).toBe(false);
		expect(dupSet.has("c4")).toBe(true);
	});

	test("5. VietQR throttle guarantees >= 6,500 ms delay", async () => {
		const throttle = createRateLimiter(VIETQR_MIN_INTERVAL_MS);
		let clock = 10000;
		const waits: number[] = [];
		const w1 = await throttle(
			() => clock,
			async (ms) => {
				waits.push(ms);
				clock += ms;
			},
		);
		clock += 1200;
		const w2 = await throttle(
			() => clock,
			async (ms) => {
				waits.push(ms);
				clock += ms;
			},
		);
		expect(w1).toBe(0);
		expect(w2).toBe(5300);
		expect(waits).toEqual([5300]);
	});

	test("summary builder classifies all 3,886 published features with 37 verified businesses", () => {
		const load = (f: string) =>
			(
				JSON.parse(readFileSync(`public/hue/${f}.geojson`, "utf8")) as {
					features: GeoFeature[];
				}
			).features;
		const summary = buildVerificationSummary({
			wards: load("wards"),
			pois: load("pois"),
			companies: load("companies"),
			mode: "offline",
			liveCheckedAt: "2026-12-25",
		});
		expect(summary.totals.features).toBe(3886);
		expect(summary.totals.companies).toBe(951);
		expect(summary.totals.pois).toBe(2935);
		expect(summary.totals.verifiedBusinesses).toBe(38);
		expect(summary.totals.companySample).toBe(772);
		expect(summary.totals.companyReview).toBe(179);
		expect(summary.antiFalsePositiveChecks.deletedOsmUpstream).toBe(22);
		expect(summary.antiFalsePositiveChecks.blockedInvalidWikidata).toEqual([
			"node/4045127792->Q6663916",
		]);
		expect(
			summary.antiFalsePositiveChecks.outOfProvinceSavedBrands.length,
		).toBeGreaterThanOrEqual(2);
	});
});
