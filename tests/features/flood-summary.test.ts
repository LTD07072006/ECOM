import { expect, test } from "bun:test";
import demo from "../../data/pilot/flood-hazard.demo.json";
import { floodVerdict } from "../../src/features/flood/summary";
import type { FloodScreening } from "../../src/features/flood/repository";

type DemoPosition = [number, number];

test("returns no data when the target is outside flood coverage", () => {
	const screening = {
		covered: false,
		coveredShare: 0,
		maxDepthClass: "none",
		shareByClass: { low: 0, medium: 0, high: 0, very_high: 0 },
		target: "candidate",
		source: null,
	} satisfies FloodScreening;
	const verdict = floodVerdict(screening);
	expect(verdict.level).toBe("no_data");
	expect(verdict.messageVi).toContain("thiếu dữ liệu");
	expect(verdict.messageEn).toContain("unavailable");
});

test("returns partial data while naming the class found", () => {
	const screening = {
		covered: true,
		coveredShare: 0.7,
		maxDepthClass: "high",
		shareByClass: { low: 0, medium: 0, high: 0.02, very_high: 0 },
		target: "candidate",
		source: null,
	} satisfies FloodScreening;
	const verdict = floodVerdict(screening);
	expect(verdict.level).toBe("partial_data");
	expect(verdict.messageVi).toContain("ngập cao");
	expect(verdict.messageEn).toContain("high flooding");
});

test("distinguishes a covered site without mapped flood zones from low flooding", () => {
	expect(
		floodVerdict({
			covered: true,
			coveredShare: 1,
			maxDepthClass: "none",
			shareByClass: { low: 0, medium: 0, high: 0, very_high: 0 },
			target: "candidate",
			source: null,
		}).level,
	).toBe("no_hazard_found");
});

test("applies high, medium, and low thresholds", () => {
	const base = {
		covered: true,
		coveredShare: 1,
		target: "parcel" as const,
		source: null,
	};
	expect(
		floodVerdict({
			...base,
			maxDepthClass: "very_high",
			shareByClass: { low: 0, medium: 0, high: 0.05, very_high: 0.05 },
		}).level,
	).toBe("high");
	expect(
		floodVerdict({
			...base,
			maxDepthClass: "medium",
			shareByClass: { low: 0, medium: 0.1, high: 0, very_high: 0 },
		}).level,
	).toBe("medium");
	expect(
		floodVerdict({
			...base,
			maxDepthClass: "high",
			shareByClass: { low: 0, medium: 0, high: 0.001, very_high: 0 },
		}).level,
	).toBe("medium");
	expect(
		floodVerdict({
			...base,
			maxDepthClass: "very_high",
			shareByClass: { low: 0, medium: 0, high: 0, very_high: 0.05 },
		}).level,
	).toBe("medium");
	expect(
		floodVerdict({
			...base,
			maxDepthClass: "low",
			shareByClass: { low: 0.2, medium: 0, high: 0, very_high: 0 },
		}).level,
	).toBe("low");
});

test("demo flood zones are closed and within their source coverage", () => {
	const source = demo.sources[0];
	expect(source.code).toBe("PILOT_BD_DEMO");
	const coverage = source.coverage.coordinates.flat(2) as DemoPosition[];
	const minLng = Math.min(...coverage.map(([lng]) => lng));
	const maxLng = Math.max(...coverage.map(([lng]) => lng));
	const minLat = Math.min(...coverage.map(([, lat]) => lat));
	const maxLat = Math.max(...coverage.map(([, lat]) => lat));
	for (const zone of source.zones) {
		for (const polygon of zone.geom.coordinates) {
			for (const zoneRing of polygon) {
				expect(zoneRing[0]).toEqual(zoneRing[zoneRing.length - 1]);
				for (const [lng, lat] of zoneRing) {
					expect(lng).toBeGreaterThanOrEqual(minLng);
					expect(lng).toBeLessThanOrEqual(maxLng);
					expect(lat).toBeGreaterThanOrEqual(minLat);
					expect(lat).toBeLessThanOrEqual(maxLat);
				}
			}
		}
	}
});
