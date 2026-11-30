import { expect, test } from "bun:test";
import fixture from "../../data/pilot/industrial-parcels.demo.json";
import {
	criteriaFromSearchParams,
	matchesCriteria,
	parseCriteria,
} from "../../src/features/parcels/criteria";

type DemoPoint = [number, number];
type DemoBoundary = { type: "MultiPolygon"; coordinates: number[][][][] };
type DemoParcel = {
	code: string;
	kind: string;
	areaM2: number;
	leaseStatus: string;
	expectedHandover: string | null;
	confirmedAt: string;
	boundary: DemoBoundary;
};
type DemoPark = {
	code: string;
	name: string;
	provinceCode: string;
	partnerName: string;
	partnerUrl: string;
	boundary: DemoBoundary;
	parcels: DemoParcel[];
};

const parcel = {
	provinceCode: "79",
	kind: "land" as const,
	areaM2: 25_000,
	leaseStatus: "available" as const,
	expectedHandover: "2027-03-01",
};

function bbox(boundary: DemoBoundary): [number, number, number, number] {
	const points: DemoPoint[] = boundary.coordinates.flat(2) as DemoPoint[];
	const lngs = points.map(([lng]) => lng);
	const lats = points.map(([, lat]) => lat);
	return [
		Math.min(...lngs),
		Math.min(...lats),
		Math.max(...lngs),
		Math.max(...lats),
	];
}

test("matches criteria treats missing and empty filters as unconstrained", () => {
	expect(matchesCriteria(parcel, {})).toBe(true);
	expect(matchesCriteria(parcel, { provinceCodes: [] })).toBe(true);
	expect(matchesCriteria(parcel, { kinds: [] })).toBe(true);
	expect(matchesCriteria(parcel, { leaseStatuses: [] })).toBe(true);
	expect(
		matchesCriteria(parcel, { minAreaM2: 25_000, maxAreaM2: 25_000 }),
	).toBe(true);
	expect(matchesCriteria(parcel, { provinceCodes: ["24"] })).toBe(false);
	expect(matchesCriteria(parcel, { minAreaM2: 25_001 })).toBe(false);
	expect(matchesCriteria(parcel, { maxAreaM2: 24_999 })).toBe(false);
});

test("matches handover dates and the available/null exception", () => {
	expect(matchesCriteria(parcel, { handoverBefore: "2027-03-01" })).toBe(true);
	expect(matchesCriteria(parcel, { handoverBefore: "2027-02-28" })).toBe(false);
	expect(
		matchesCriteria(
			{ ...parcel, expectedHandover: null, leaseStatus: "available" },
			{ handoverBefore: "2026-01-01" },
		),
	).toBe(true);
	expect(
		matchesCriteria(
			{ ...parcel, expectedHandover: null, leaseStatus: "reserved" },
			{ handoverBefore: "2026-01-01" },
		),
	).toBe(false);
});

test("parseCriteria accepts valid criteria and rejects invalid input", () => {
	const criteria = parseCriteria({
		provinceCodes: ["79", "24"],
		kinds: ["factory"],
		leaseStatuses: ["available", "reserved"],
		minAreaM2: 5_000,
		maxAreaM2: 100_000,
		handoverBefore: "2027-12-31",
	});
	expect(criteria).toEqual({
		provinceCodes: ["79", "24"],
		kinds: ["factory"],
		leaseStatuses: ["available", "reserved"],
		minAreaM2: 5_000,
		maxAreaM2: 100_000,
		handoverBefore: "2027-12-31",
	});
	expect(parseCriteria({ provinceCodes: ["7"] })).toBeNull();
	expect(
		parseCriteria({ provinceCodes: Array.from({ length: 21 }, () => "79") }),
	).toBeNull();
	expect(parseCriteria({ kinds: ["office"] })).toBeNull();
	expect(parseCriteria({ leaseStatuses: ["open"] })).toBeNull();
	expect(parseCriteria({ minAreaM2: -1 })).toBeNull();
	expect(parseCriteria({ maxAreaM2: 10_000_001 })).toBeNull();
	expect(parseCriteria({ minAreaM2: 20, maxAreaM2: 10 })).toBeNull();
	expect(parseCriteria({ handoverBefore: "2027-02-30" })).toBeNull();
	expect(parseCriteria({ unexpected: true })).toBeNull();
});

test("criteriaFromSearchParams maps catalog query parameters", () => {
	const params = new URLSearchParams({
		province: "79, 24",
		kind: "land,warehouse",
		status: "available,reserved",
		minArea: "5000",
		maxArea: "120000",
		handoverBefore: "2027-06-30",
	});
	expect(criteriaFromSearchParams(params)).toEqual({
		provinceCodes: ["79", "24"],
		kinds: ["land", "warehouse"],
		leaseStatuses: ["available", "reserved"],
		minAreaM2: 5_000,
		maxAreaM2: 120_000,
		handoverBefore: "2027-06-30",
	});
	expect(criteriaFromSearchParams(new URLSearchParams())).toEqual({});
	expect(
		criteriaFromSearchParams(new URLSearchParams("province=79&minArea=nope")),
	).toBeNull();
});

test("fictional pilot fixture has valid shape and nested parcel bounds", () => {
	const parks = fixture.parks as DemoPark[];
	expect(parks).toHaveLength(2);
	expect(parks.map((park) => park.code)).toEqual(["PILOT_A", "PILOT_B"]);
	expect(parks.every((park) => /^\d{2}$/.test(park.provinceCode))).toBe(true);
	expect(
		parks.every((park) => park.partnerName === "Đối tác dữ liệu thí điểm"),
	).toBe(true);
	expect(
		parks.every((park) => park.partnerUrl === "https://example.com/pilot"),
	).toBe(true);

	for (const park of parks) {
		expect(park.parcels).toHaveLength(6);
		const [parkMinLng, parkMinLat, parkMaxLng, parkMaxLat] = bbox(
			park.boundary,
		);
		for (const item of park.parcels) {
			expect(item.boundary.type).toBe("MultiPolygon");
			for (const polygon of item.boundary.coordinates) {
				for (const ring of polygon) {
					expect(ring[0]).toEqual(ring[ring.length - 1]);
				}
			}
			const [minLng, minLat, maxLng, maxLat] = bbox(item.boundary);
			expect(minLng).toBeGreaterThanOrEqual(parkMinLng);
			expect(minLat).toBeGreaterThanOrEqual(parkMinLat);
			expect(maxLng).toBeLessThanOrEqual(parkMaxLng);
			expect(maxLat).toBeLessThanOrEqual(parkMaxLat);
			expect(item.areaM2).toBeGreaterThanOrEqual(5_000);
			expect(item.areaM2).toBeLessThanOrEqual(120_000);
		}
	}
});
