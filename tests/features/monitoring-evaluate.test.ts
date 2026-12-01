import { expect, test } from "bun:test";
import { evaluateMonitors } from "../../src/features/monitoring/evaluate";
import type { Parcel } from "../../src/features/parcels/types";

const parcel = (overrides: Partial<Parcel> = {}): Parcel => ({
	id: "p1",
	parkId: "park",
	parkName: "KCN Bắc Ninh",
	provinceCode: "BN",
	code: "A-01",
	kind: "land",
	areaM2: 1000,
	leaseStatus: "available",
	expectedHandover: "2027-01-01",
	confirmedAt: "2026-01-01",
	isDemo: true,
	centroid: { lat: 21, lng: 106 },
	boundary: { type: "MultiPolygon", coordinates: [] },
	...overrides,
});

const base = (
	overrides: Partial<Parameters<typeof evaluateMonitors>[0]> = {},
) => ({
	searches: [
		{
			searchId: "s1",
			label: "Đất trống",
			criteria: { leaseStatuses: ["available" as const] },
		},
	],
	savedParcelIds: [],
	parcelEvents: [],
	parcels: { p1: parcel() },
	releases: [],
	candidateProvinceCodes: [],
	...overrides,
});

test("emits a new matching parcel for created events", () => {
	const events = evaluateMonitors(
		base({
			parcelEvents: [
				{
					eventId: "e1",
					parcelId: "p1",
					field: "created",
					oldValue: null,
					newValue: null,
				},
			],
		}),
	);
	expect(events).toHaveLength(1);
	expect(events[0]).toMatchObject({
		kind: "new_matching_parcel",
		dedupeKey: "new:s1:p1",
		refId: "p1",
	});
	expect(events[0]?.title).toContain("Lô mới đạt điều kiện");
});

test("emits lease changes for saved parcels", () => {
	const events = evaluateMonitors(
		base({
			savedParcelIds: ["p1"],
			parcelEvents: [
				{
					eventId: "e2",
					parcelId: "p1",
					field: "lease_status",
					oldValue: "available",
					newValue: "reserved",
				},
			],
		}),
	);
	expect(events).toHaveLength(1);
	expect(events[0]).toMatchObject({
		kind: "lease_status_changed",
		dedupeKey: "lease:e2",
	});
	expect(events[0]?.title).toContain("Còn trống → Đã giữ chỗ");
});

test("emits a new match when a lease change makes a parcel match", () => {
	const events = evaluateMonitors(
		base({
			parcelEvents: [
				{
					eventId: "e3",
					parcelId: "p1",
					field: "lease_status",
					oldValue: "leased",
					newValue: "available",
				},
			],
		}),
	);
	expect(events.map((event) => event.dedupeKey)).toEqual(["new:s1:p1"]);
});

test("emits nationwide and intersecting releases, but not unrelated releases", () => {
	const events = evaluateMonitors(
		base({
			candidateProvinceCodes: ["BN"],
			releases: [
				{ releaseId: "r1", label: "Toàn quốc", affectedProvinceCodes: [] },
				{ releaseId: "r2", label: "Bắc Ninh", affectedProvinceCodes: ["BN"] },
				{ releaseId: "r3", label: "Hà Nội", affectedProvinceCodes: ["HN"] },
			],
		}),
	);
	expect(events.map((event) => event.dedupeKey)).toEqual([
		"release:r1",
		"release:r2",
	]);
});

test("deduplicates repeated event keys and returns no events for empty input", () => {
	const repeated = {
		eventId: "e1",
		parcelId: "p1",
		field: "created" as const,
		oldValue: null,
		newValue: null,
	};
	const events = evaluateMonitors(base({ parcelEvents: [repeated, repeated] }));
	expect(events).toHaveLength(1);
	expect(evaluateMonitors(base())).toEqual([]);
});

test("ignores stale lease transitions that did not make a parcel match", () => {
	const events = evaluateMonitors(
		base({
			parcelEvents: [
				{
					eventId: "e4",
					parcelId: "p1",
					field: "lease_status",
					oldValue: "reserved",
					newValue: "leased",
				},
			],
		}),
	);
	expect(events).toEqual([]);
});

test("does not advertise a historical match after a parcel stops matching", () => {
	const events = evaluateMonitors(
		base({
			parcels: { p1: parcel({ leaseStatus: "reserved" }) },
			parcelEvents: [
				{
					eventId: "e5",
					parcelId: "p1",
					field: "lease_status",
					oldValue: "leased",
					newValue: "available",
				},
			],
		}),
	);
	expect(events).toEqual([]);
});
