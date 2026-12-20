import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	formatGeoJson,
	nudgeCoordinates as nudgeWgs84,
} from "../../src/features/hue/coordinates";
import {
	buildFieldworkMarkerGroups,
	buildGoogleMapsDirectionsUrl,
	buildGoogleMapsPlaceUrl,
} from "../../src/features/hue/engines/LeafletFieldworkMap";
import type { Data } from "../../src/features/hue/model";
import { findExactSitePoi } from "../../src/features/hue/studies/Compare";
import {
	applyFieldworkImport,
	archiveFieldworkSession,
	buildFieldworkHandoffHref,
	customStopId,
	defaultSiteChecklist,
	detectLegacyDuplicateStops,
	exportFieldPlanCsv,
	exportFieldPlanGeoJson,
	type FieldStop,
	fieldPlanKey,
	fieldworkSessionsKey,
	findExactPoiMatch,
	mergeCompareHandoffStops,
	mergeLegacyDuplicateStops,
	missingFieldTasks,
	parseCompareUrlFallback,
	readArchivedFieldworkSessions,
	readFieldworkHandoff,
	resolveExactPoiAtCoord,
	resolveFieldPlan,
	resolveFieldworkImportPreview,
	saveFieldworkHandoff,
	urlFallbackToHandoff,
} from "../../src/features/hue/studies/fieldwork-plan";
import {
	formatPointDD,
	formatPointDMS,
} from "../../src/features/hue/studies/point-readout";

const root = join(import.meta.dir, "../..");

const realPois = JSON.parse(
	readFileSync(join(root, "public/hue/pois.geojson"), "utf8"),
) as GeoJSON.FeatureCollection;

const realWards = JSON.parse(
	readFileSync(join(root, "public/hue/wards.geojson"), "utf8"),
) as GeoJSON.FeatureCollection;

const realData: Data = {
	pois: realPois,
	wards: realWards,
};

const SITE_A = {
	poiId: "node/13764151602",
	name: "Cà phê Chân Cầu",
	ward: "19789",
	wardName: "Phường Thuận Hóa",
	coordinates: { lon: 107.5616013, lat: 16.4539007 },
};

const SITE_B = {
	poiId: "node/9852477504",
	name: "Mọt",
	ward: "19789",
	wardName: "Phường Thuận Hóa",
	coordinates: { lon: 107.5983449, lat: 16.4695754 },
};

const DUP_PAIR_COORD = { lon: 107.518412, lat: 16.481214 };
const DUP_POI_1 = "node/14305328595";
const DUP_POI_2 = "node/14305374229";

function makeMemoryStorage() {
	const map = new Map<string, string>();
	let setCalls = 0;
	let removeCalls = 0;
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => {
			setCalls += 1;
			map.set(key, value);
		},
		removeItem: (key: string) => {
			removeCalls += 1;
			map.delete(key);
		},
		get setCalls() {
			return setCalls;
		},
		get removeCalls() {
			return removeCalls;
		},
		dump: () => Object.fromEntries(map.entries()),
	};
}

function makeCustomStop(
	slot: "A" | "B" | "C",
	coords: { lon: number; lat: number },
	patch: Partial<FieldStop> = {},
	mapPatch: Partial<NonNullable<FieldStop["mapAttributes"]>> = {},
): FieldStop {
	return {
		dataset: "custom",
		id: customStopId(slot, coords),
		access: false,
		parking: false,
		delivery: "",
		rent: "",
		frontage: null,
		footfall: { morning: null, midday: null, evening: null },
		notes: "",
		...patch,
		mapAttributes: {
			source: "map",
			slot,
			poiId: null,
			name: `Điểm ${slot}`,
			coordinates: coords,
			ward: "19789",
			wardName: "Phường Thuận Hóa",
			industry: "cafe",
			radiusKm: 0.5,
			...mapPatch,
		},
	};
}

function makePoiStop(
	id: string,
	slot: "A" | "B" | "C",
	coords: { lon: number; lat: number },
	patch: Partial<FieldStop> = {},
	mapPatch: Partial<NonNullable<FieldStop["mapAttributes"]>> = {},
): FieldStop {
	return {
		dataset: "pois",
		id,
		access: false,
		parking: false,
		delivery: "",
		rent: "",
		frontage: null,
		footfall: { morning: null, midday: null, evening: null },
		notes: "",
		...patch,
		mapAttributes: {
			source: "map",
			slot,
			poiId: id,
			name: `Điểm ${slot}`,
			coordinates: coords,
			ward: "19789",
			wardName: "Phường Thuận Hóa",
			industry: "cafe",
			radiusKm: 0.5,
			...mapPatch,
		},
	};
}

function makeCompareHandoff(overrides: {
	industry?: "cafe" | "restaurant";
	radiusKm?: number;
	wards?: string[];
	preferredSlot?: "A" | "B" | "C";
	preferredSiteId?: string;
	sites?: Array<{
		slot: "A" | "B" | "C";
		poiId?: string | null;
		name?: string;
		coordinates: { lon: number; lat: number };
		ward?: string;
		wardName?: string;
		checklist?: string[];
	}>;
}) {
	const storage = makeMemoryStorage();
	saveFieldworkHandoff(
		{
			industry: overrides.industry ?? "cafe",
			radiusKm: overrides.radiusKm ?? 0.5,
			wards: overrides.wards ?? ["19789"],
			preferredSlot: overrides.preferredSlot,
			preferredSiteId: overrides.preferredSiteId,
			sites: overrides.sites ?? [
				{
					slot: "A",
					poiId: SITE_A.poiId,
					name: SITE_A.name,
					coordinates: SITE_A.coordinates,
					ward: SITE_A.ward,
					wardName: SITE_A.wardName,
					checklist: defaultSiteChecklist("vi"),
				},
				{
					slot: "B",
					poiId: SITE_B.poiId,
					name: SITE_B.name,
					coordinates: SITE_B.coordinates,
					ward: SITE_B.ward,
					wardName: SITE_B.wardName,
					checklist: defaultSiteChecklist("vi"),
				},
			],
		},
		storage,
	);
	const handoff = readFieldworkHandoff(storage);
	if (!handoff) throw new Error("expected sanitized handoff");
	return handoff;
}

describe("P0.2 · unified stop identity, conflict handling & zero-write preview", () => {
	test("1. empty draft + Compare handoff (A/B) -> 2 stops, 12 missing tasks, prefer=B preserved without reordering", () => {
		const handoff = makeCompareHandoff({
			preferredSlot: "B",
			preferredSiteId: SITE_B.poiId,
			wards: ["19789"],
		});
		expect(handoff.wards).toEqual(["19789"]);

		const preview = resolveFieldworkImportPreview([], handoff, realData);
		expect(preview.items).toHaveLength(2);
		expect(preview.items.map((item) => item.status)).toEqual([
			"missing",
			"missing",
		]);
		expect(preview.items.map((item) => item.reason)).toEqual([
			"no-match",
			"no-match",
		]);
		expect(preview.preferredSlot).toBe("B");
		expect(preview.preferredSiteId).toBe(SITE_B.poiId);
		expect(preview.hasMissing).toBe(true);
		expect(preview.allExact).toBe(false);

		const applied = applyFieldworkImport([], preview, "merge-and-upgrade");
		expect(applied.stops).toHaveLength(2);
		expect(applied.stops.map((stop) => stop.id)).toEqual([
			SITE_A.poiId,
			SITE_B.poiId,
		]);
		expect(applied.preferredSlot).toBe("B");
		expect(applied.preferredSiteId).toBe(SITE_B.poiId);
		const missingTotal = applied.stops.reduce(
			(sum, stop) => sum + missingFieldTasks(stop).length,
			0,
		);
		expect(missingTotal).toBe(12);
	});

	test("2. partial draft (1/2) -> per-stop preview shows 1 exact + 1 missing; applying adds only missing stop (2 stops, 12 tasks)", () => {
		const existing = [
			makePoiStop(SITE_A.poiId, "A", SITE_A.coordinates, {
				notes: "Đã xem mặt tiền A",
			}),
		];
		const handoff = makeCompareHandoff({ preferredSlot: "B" });

		const preview = resolveFieldworkImportPreview(existing, handoff, realData);
		expect(preview.items.map((item) => item.status)).toEqual([
			"exact",
			"missing",
		]);
		expect(preview.items.map((item) => item.reason)).toEqual([
			"same-id",
			"no-match",
		]);
		expect(preview.counts).toEqual({
			total: 2,
			exact: 1,
			upgradeable: 0,
			missing: 1,
			conflict: 0,
		});

		const applied = applyFieldworkImport(existing, preview, "keep-existing", {
			addMissing: true,
		});
		expect(applied.stops).toHaveLength(2);
		expect(applied.addedCount).toBe(1);
		expect(applied.stops[0]?.id).toBe(SITE_A.poiId);
		expect(applied.stops[0]?.notes).toBe("Đã xem mặt tiền A");
		expect(applied.stops[1]?.id).toBe(SITE_B.poiId);
		const missingTotal = applied.stops.reduce(
			(sum, stop) => sum + missingFieldTasks(stop).length,
			0,
		);
		// 1 note filled out of 12 total -> 11 remaining; verify total tasks = 2 * 6 = 12
		expect(missingTotal).toBe(11);
	});

	test("3. full draft (2/2) reopened twice -> idempotent, 2 stops, 12 tasks", () => {
		const handoff = makeCompareHandoff({ wards: ["19789"] });
		const first = mergeCompareHandoffStops([], handoff, realData);
		const second = mergeCompareHandoffStops(first, handoff, realData);
		const third = mergeCompareHandoffStops(second, handoff, realData);

		expect(third).toHaveLength(2);
		expect(third.map((s) => s.id)).toEqual([SITE_A.poiId, SITE_B.poiId]);
		const preview = resolveFieldworkImportPreview(third, handoff, realData);
		expect(preview.allExact).toBe(true);
		expect(preview.counts.exact).toBe(2);
		const missingTotal = third.reduce(
			(sum, stop) => sum + missingFieldTasks(stop).length,
			0,
		);
		expect(missingTotal).toBe(12);
	});

	test("4. custom -> POI upgrade preserves all observations, order, nudged coords, remaps preferredSiteId, and renders A·1 / B·2 badges", () => {
		const nudgedA = {
			lon: SITE_A.coordinates.lon + 0.0000004,
			lat: SITE_A.coordinates.lat + 0.0000003,
		};
		const customA = makeCustomStop("A", nudgedA, {
			access: true,
			parking: true,
			delivery: "7–9h",
			rent: "14 triệu/tháng",
			frontage: 6.2,
			footfall: { morning: 20, midday: 35, evening: 50 },
			notes: "Ghi chú A quan trọng",
			approachDirection: "1 chiều từ Bùi Thị Xuân",
			surveyedAt: "2026-12-19 08:30",
			floodStatus: "none",
		});
		const customB = makeCustomStop("B", SITE_B.coordinates, {
			notes: "Ghi chú B",
		});
		const existing = [customA, customB];

		const handoff = makeCompareHandoff({
			preferredSlot: "B",
			preferredSiteId: customB.id,
		});

		const preview = resolveFieldworkImportPreview(existing, handoff, realData);
		expect(preview.items.map((item) => item.status)).toEqual([
			"upgradeable",
			"upgradeable",
		]);
		expect(preview.items.map((item) => item.reason)).toEqual([
			"custom-to-poi",
			"custom-to-poi",
		]);
		expect(preview.allExact).toBe(false);
		expect(preview.allMatched).toBe(true);

		const applied = applyFieldworkImport(
			existing,
			preview,
			"merge-and-upgrade",
		);
		expect(applied.stops).toHaveLength(2);
		expect(applied.upgradedCount).toBe(2);
		expect(applied.stops.map((s) => s.dataset)).toEqual(["pois", "pois"]);
		expect(applied.stops.map((s) => s.id)).toEqual([
			SITE_A.poiId,
			SITE_B.poiId,
		]);
		expect(applied.idMap).toEqual({
			[customA.id]: SITE_A.poiId,
			[customB.id]: SITE_B.poiId,
		});
		expect(applied.preferredSiteId).toBe(SITE_B.poiId);

		const upgradedA = applied.stops[0];
		expect(upgradedA?.access).toBe(true);
		expect(upgradedA?.parking).toBe(true);
		expect(upgradedA?.delivery).toBe("7–9h");
		expect(upgradedA?.rent).toBe("14 triệu/tháng");
		expect(upgradedA?.frontage).toBe(6.2);
		expect(upgradedA?.footfall).toEqual({
			morning: 20,
			midday: 35,
			evening: 50,
		});
		expect(upgradedA?.notes).toBe("Ghi chú A quan trọng");
		expect(upgradedA?.approachDirection).toBe("1 chiều từ Bùi Thị Xuân");
		expect(upgradedA?.surveyedAt).toBe("2026-12-19 08:30");
		expect(upgradedA?.floodStatus).toBe("none");
		expect(upgradedA?.mapAttributes?.coordinates).toEqual(nudgedA);

		// Resolved plan must keep the nudged coordinate on upgraded POI row
		const resolved = resolveFieldPlan(realData, applied.stops);
		expect(resolved.rows).toHaveLength(2);
		expect(resolved.rows[0]?.coordinates).toEqual(nudgedA);

		// Badges must be A·1 and B·2 (NOT A·1·3 / B·2·4)
		const groups = buildFieldworkMarkerGroups({
			centers: [SITE_A.coordinates, SITE_B.coordinates],
			stops: resolved.rows,
			locale: "vi",
		});
		expect(groups.map((g) => g.badge)).toEqual(["A·1", "B·2"]);

		// mergeCompareHandoffStops must share the same unified dedupe (2 stops, NOT 4!)
		const viaMerge = mergeCompareHandoffStops(existing, handoff, realData);
		expect(viaMerge).toHaveLength(2);
		expect(viaMerge.map((s) => s.id)).toEqual([SITE_A.poiId, SITE_B.poiId]);
	});

	test("5. reverse POI -> custom -> stays 2 POI stops, never downgrades POI ID or duplicates", () => {
		const existing = [
			makePoiStop(SITE_A.poiId, "A", SITE_A.coordinates, {
				notes: "Giữ POI A",
			}),
			makePoiStop(SITE_B.poiId, "B", SITE_B.coordinates, {
				notes: "Giữ POI B",
			}),
		];
		const customIncomingBId = customStopId("B", SITE_B.coordinates);
		const handoff = makeCompareHandoff({
			preferredSlot: "B",
			preferredSiteId: customIncomingBId,
			sites: [
				{
					slot: "A",
					poiId: null,
					name: "Custom A",
					coordinates: SITE_A.coordinates,
					ward: "19789",
				},
				{
					slot: "B",
					poiId: null,
					name: "Custom B",
					coordinates: SITE_B.coordinates,
					ward: "19789",
				},
			],
		});

		const preview = resolveFieldworkImportPreview(existing, handoff, realData);
		expect(preview.items.map((item) => item.status)).toEqual([
			"upgradeable",
			"upgradeable",
		]);
		expect(preview.items.map((item) => item.reason)).toEqual([
			"poi-to-custom",
			"poi-to-custom",
		]);
		expect(preview.items.every((item) => item.keepsExistingId)).toBe(true);

		const applied = applyFieldworkImport(
			existing,
			preview,
			"merge-and-upgrade",
		);
		expect(applied.stops).toHaveLength(2);
		expect(applied.stops.map((s) => s.dataset)).toEqual(["pois", "pois"]);
		expect(applied.stops.map((s) => s.id)).toEqual([
			SITE_A.poiId,
			SITE_B.poiId,
		]);
		expect(applied.stops[0]?.notes).toBe("Giữ POI A");
		expect(applied.stops[1]?.notes).toBe("Giữ POI B");
		expect(applied.preferredSiteId).toBe(SITE_B.poiId);
	});

	test("6. co-located distinct-ID POIs in public/hue/pois.geojson NEVER merge; findExactPoiMatch & findExactSitePoi return null", () => {
		// Real duplicate-coord pair: node/14305328595 & node/14305374229 at 107.518412, 16.481214
		const exactCheck = resolveExactPoiAtCoord(realData, DUP_PAIR_COORD);
		expect(exactCheck.ambiguous).toBe(true);
		expect(exactCheck.match).toBeNull();
		expect(exactCheck.candidateIds.sort()).toEqual(
			[DUP_POI_1, DUP_POI_2].sort(),
		);
		expect(findExactPoiMatch(realData, DUP_PAIR_COORD)).toBeNull();
		expect(findExactSitePoi(realData, DUP_PAIR_COORD)).toBeNull();

		// Unambiguous published POI still resolves cleanly
		expect(findExactPoiMatch(realData, SITE_A.coordinates)?.id).toBe(
			SITE_A.poiId,
		);
		expect(findExactSitePoi(realData, SITE_A.coordinates)?.id).toBe(
			SITE_A.poiId,
		);

		// Two distinct-ID POIs sharing exact coordinates NEVER merge
		const existingPoi1 = [makePoiStop(DUP_POI_1, "A", DUP_PAIR_COORD)];
		const incomingPoi2 = makeCompareHandoff({
			wards: ["20017"],
			sites: [
				{
					slot: "A",
					poiId: DUP_POI_2,
					name: "Hộ Kinh Doanh Hương Toàn",
					coordinates: DUP_PAIR_COORD,
					ward: "20017",
				},
			],
		});
		const poiPreview = resolveFieldworkImportPreview(
			existingPoi1,
			incomingPoi2,
			realData,
		);
		expect(poiPreview.items[0]?.status).toBe("missing");
		expect(poiPreview.items[0]?.reason).toBe("distinct-poi-same-coords");
		const poiApplied = applyFieldworkImport(
			existingPoi1,
			poiPreview,
			"merge-and-upgrade",
		);
		expect(poiApplied.stops.map((s) => s.id)).toEqual([DUP_POI_1, DUP_POI_2]);

		// Custom pin on ambiguous coord is NOT auto-upgraded to a POI ID
		const customOnDup = [makeCustomStop("A", DUP_PAIR_COORD)];
		const customPreview = resolveFieldworkImportPreview(
			customOnDup,
			incomingPoi2,
			realData,
		);
		expect(customPreview.items[0]?.status).toBe("conflict");
		expect(customPreview.items[0]?.reason).toBe("ambiguous-coords");
		expect(customPreview.items[0]?.ambiguousPoiIds?.sort()).toEqual(
			[DUP_POI_1, DUP_POI_2].sort(),
		);
		const customApplied = applyFieldworkImport(
			customOnDup,
			customPreview,
			"merge-and-upgrade",
		);
		expect(customApplied.stops).toHaveLength(1);
		expect(customApplied.stops[0]?.dataset).toBe("custom");
		expect(customApplied.stops[0]?.id).toBe(customOnDup[0]?.id);
	});

	test("7. context conflict (restaurant 1 km vs cafe 0.5 km ward=19909) flags industry, radiusKm, ward-mismatch and supports keep-existing, update-context, new-session archive", () => {
		const savedStops = [
			makePoiStop(
				SITE_A.poiId,
				"A",
				SITE_A.coordinates,
				{ notes: "Khảo sát nhà hàng 1km" },
				{ industry: "restaurant", radiusKm: 1 },
			),
			makePoiStop(
				SITE_B.poiId,
				"B",
				SITE_B.coordinates,
				{ access: true },
				{ industry: "restaurant", radiusKm: 1 },
			),
		];

		const fallback = parseCompareUrlFallback(
			`?from=compare&industry=cafe&radius=0.5&ward=19909&survey=${SITE_A.coordinates.lon},${SITE_A.coordinates.lat};${SITE_B.coordinates.lon},${SITE_B.coordinates.lat}&prefer=B`,
			realData,
		);
		if (!fallback) throw new Error("expected fallback");
		const handoff = urlFallbackToHandoff(fallback, defaultSiteChecklist("vi"));
		if (!handoff) throw new Error("expected handoff");
		// urlFallbackToHandoff MUST preserve top-level wards!
		expect(handoff.wards).toEqual(["19909"]);

		const preview = resolveFieldworkImportPreview(
			savedStops,
			handoff,
			realData,
		);
		expect(preview.hasContextConflict).toBe(true);
		expect(preview.items.map((item) => item.status)).toEqual([
			"conflict",
			"conflict",
		]);
		expect(preview.items.map((item) => item.reason)).toEqual([
			"same-id-context-conflict",
			"same-id-context-conflict",
		]);
		expect(preview.contextDiffs.some((d) => d.kind === "industry")).toBe(true);
		expect(preview.contextDiffs.some((d) => d.kind === "radiusKm")).toBe(true);
		const wardMismatch = preview.contextDiffs.find(
			(d) => d.kind === "ward-mismatch",
		);
		expect(wardMismatch).toBeDefined();
		if (wardMismatch?.kind === "ward-mismatch") {
			expect(wardMismatch.filterWards).toEqual(["19909"]);
			expect(wardMismatch.stopWard).toBe("19789");
			expect(wardMismatch.stopWardName).toContain("Thuận Hóa");
		}

		// mergeCompareHandoffStops must NOT silently overwrite mapAttributes on conflict
		const silentCheck = mergeCompareHandoffStops(savedStops, handoff, realData);
		expect(silentCheck[0]?.mapAttributes?.industry).toBe("restaurant");
		expect(silentCheck[0]?.mapAttributes?.radiusKm).toBe(1);

		// keep-existing leaves saved stops untouched
		const kept = applyFieldworkImport(savedStops, preview, "keep-existing");
		expect(kept.stops[0]?.mapAttributes?.industry).toBe("restaurant");
		expect(kept.stops[0]?.mapAttributes?.radiusKm).toBe(1);
		expect(kept.stops[0]?.notes).toBe("Khảo sát nhà hàng 1km");

		// update-context preserves observations and explicitly updates industry/radiusKm/checklist
		const updated = applyFieldworkImport(savedStops, preview, "update-context");
		expect(updated.stops[0]?.mapAttributes?.industry).toBe("cafe");
		expect(updated.stops[0]?.mapAttributes?.radiusKm).toBe(0.5);
		expect(updated.stops[0]?.notes).toBe("Khảo sát nhà hàng 1km");
		expect(updated.stops[1]?.access).toBe(true);
		expect(updated.stops[0]?.mapAttributes?.checklist?.length).toBeGreaterThan(
			0,
		);

		// new-session archives previous draft under separate key, never silently discarding it
		const storage = makeMemoryStorage();
		const fresh = applyFieldworkImport(savedStops, preview, "new-session");
		expect(fresh.archivedStops).toHaveLength(2);
		expect(fresh.archivedStops?.[0]?.notes).toBe("Khảo sát nhà hàng 1km");
		expect(fresh.stops).toHaveLength(2);
		expect(fresh.stops[0]?.notes).toBe("");
		expect(fresh.stops[0]?.mapAttributes?.industry).toBe("cafe");

		const archived = archiveFieldworkSession(
			fresh.archivedStops ?? [],
			handoff,
			storage,
		);
		expect(archived).toBe(true);
		const sessions = readArchivedFieldworkSessions(storage);
		expect(sessions).toHaveLength(1);
		expect(sessions[0]?.industry).toBe("restaurant");
		expect(sessions[0]?.radiusKm).toBe(1);
		expect(sessions[0]?.wards).toEqual(["19789"]);
		expect(sessions[0]?.stops[0]?.notes).toBe("Khảo sát nhà hàng 1km");
		expect(storage.getItem(fieldworkSessionsKey)).not.toBeNull();
		expect(storage.getItem(fieldPlanKey)).toBeNull();
	});

	test("8. legacy duplicate draft detects custom↔POI pairs (ignoring co-located distinct POIs) and safely merges all non-empty observations", () => {
		const customA = makeCustomStop("A", SITE_A.coordinates, {
			access: true,
			notes: "Ghi chú custom A",
			delivery: "6–8h",
			frontage: 5.5,
			approachDirection: "Từ đường Bùi Thị Xuân",
		});
		const customB = makeCustomStop("B", SITE_B.coordinates, {
			parking: true,
			surveyedAt: "2026-12-18 10:00",
			floodStatus: "localized",
		});
		const poiA = makePoiStop(SITE_A.poiId, "A", SITE_A.coordinates, {
			notes: "Ghi chú POI A",
			footfall: { morning: 15, midday: null, evening: 40 },
		});
		const poiB = makePoiStop(SITE_B.poiId, "B", SITE_B.coordinates, {
			notes: "Ghi chú POI B",
		});
		const dupPoi1 = makePoiStop(DUP_POI_1, "C", DUP_PAIR_COORD);
		const dupPoi2 = makePoiStop(DUP_POI_2, "C", DUP_PAIR_COORD);

		const legacyStops = [customA, customB, poiA, poiB, dupPoi1, dupPoi2];
		const groups = detectLegacyDuplicateStops(legacyStops, realData);
		expect(groups).toHaveLength(2);
		expect(groups.map((g) => g.poiStopId)).toEqual([
			SITE_A.poiId,
			SITE_B.poiId,
		]);
		expect(groups.map((g) => g.customStopIds)).toEqual([
			[customA.id],
			[customB.id],
		]);

		const merged = mergeLegacyDuplicateStops(legacyStops, groups);
		expect(merged.stops).toHaveLength(4);
		expect(merged.idMap).toEqual({
			[customA.id]: SITE_A.poiId,
			[customB.id]: SITE_B.poiId,
		});
		// Earliest position order preserved: A, B, dupPoi1, dupPoi2
		expect(merged.stops.map((s) => s.id)).toEqual([
			SITE_A.poiId,
			SITE_B.poiId,
			DUP_POI_1,
			DUP_POI_2,
		]);
		expect(merged.stops[0]?.access).toBe(true);
		expect(merged.stops[0]?.delivery).toBe("6–8h");
		expect(merged.stops[0]?.frontage).toBe(5.5);
		expect(merged.stops[0]?.approachDirection).toBe("Từ đường Bùi Thị Xuân");
		expect(merged.stops[0]?.footfall).toEqual({
			morning: 15,
			midday: null,
			evening: 40,
		});
		expect(merged.stops[0]?.notes).toContain("Ghi chú custom A");
		expect(merged.stops[0]?.notes).toContain("Ghi chú POI A");
		expect(merged.stops[1]?.parking).toBe(true);
		expect(merged.stops[1]?.surveyedAt).toBe("2026-12-18 10:00");
		expect(merged.stops[1]?.floodStatus).toBe("localized");
		expect(merged.stops[1]?.notes).toBe("Ghi chú POI B");
	});

	test("9. zero-write preview: Fieldwork.tsx guards localStorage writes behind explicit dirty flag and never auto-commits handoff on mount", () => {
		const fieldworkSource = readFileSync(
			join(root, "src/features/hue/studies/Fieldwork.tsx"),
			"utf8",
		);
		// Must guard persistence effect with planDirtyRef so mount/preview performs 0 writes
		expect(fieldworkSource).toContain("planDirtyRef");
		expect(fieldworkSource).toMatch(
			/if\s*\(\s*!loaded\s*\|\|\s*!planDirtyRef\.current\s*\)\s*return;/,
		);
		// Mount effect must NOT silently call mergeCompareHandoffStops or clearFieldworkHandoff
		const mountStart = fieldworkSource.indexOf("readFieldworkHandoff()");
		expect(mountStart).toBeGreaterThan(-1);
		const mountEffectEnd = fieldworkSource.indexOf("}, []);", mountStart);
		const mountBlock = fieldworkSource.slice(mountStart, mountEffectEnd);
		expect(mountBlock).not.toContain("mergeCompareHandoffStops");
		expect(mountBlock).not.toContain("clearFieldworkHandoff");
		// Must render explicit conflict actions and ward separation labels
		expect(fieldworkSource).toContain("Giữ phiếu cũ");
		expect(fieldworkSource).toContain("Cập nhật ngữ cảnh");
		expect(fieldworkSource).toContain("Tạo lượt khảo sát riêng");
		expect(fieldworkSource).toContain("Địa bàn lọc");
		expect(fieldworkSource).toContain("Vị trí điểm");

		// Resolving a Compare handoff must also clear any URL recovery preview so
		// the same Compare link never re-prompts right after apply/dismiss.
		const dismissStart = fieldworkSource.indexOf(
			"const dismissImport = () => {",
		);
		const dismissEnd = fieldworkSource.indexOf("\n\t};", dismissStart);
		expect(dismissStart).toBeGreaterThan(-1);
		const dismissBlock = fieldworkSource.slice(dismissStart, dismissEnd);
		expect(dismissBlock).toContain("setUrlRecoverySearch(null)");
		expect(dismissBlock).not.toMatch(
			/if\s*\(\s*activeImportSource\s*===\s*"url"\s*\)\s*\{\s*setUrlRecoverySearch\(null\)/,
		);
	});

	test("10. Point B nudge round-trip, DMS/GeoJSON/CSV/URL sync, and strict privacy check", () => {
		const base = { lat: 16.4695754, lon: 107.5983449 };
		const [eastLon, eastLat] = nudgeWgs84(base.lon, base.lat, 0, 10);
		expect(eastLat).toBe(16.4695754);
		expect(eastLon).toBe(107.5984385);
		const [backLon, backLat] = nudgeWgs84(eastLon, eastLat, 0, -10);
		expect(backLat).toBe(16.4695754);
		expect(backLon).toBe(107.5983449);

		const nudged = { lat: eastLat, lon: eastLon };
		const stopB = makePoiStop(SITE_B.poiId, "B", nudged, {
			rent: "18 triệu/tháng",
			notes: "Khảo sát dịch đông 10m",
		});
		const resolved = resolveFieldPlan(realData, [stopB]);
		expect(resolved.rows[0]?.coordinates).toEqual(nudged);

		const dms = formatPointDMS(nudged);
		const geoJsonPair = formatGeoJson(nudged.lon, nudged.lat, 6);
		const mapsUrl = buildGoogleMapsPlaceUrl(nudged.lat, nudged.lon, "Mọt");
		const dirUrl = buildGoogleMapsDirectionsUrl([nudged.lat, nudged.lon]);
		expect(formatPointDD(nudged)).toBe("16.4695754° N, 107.5984385° E");
		expect(new URL(mapsUrl).searchParams.get("query")).toBe(
			"16.4695754,107.5984385 (Mọt)",
		);
		expect(new URL(dirUrl).searchParams.get("destination")).toBe(
			"16.4695754,107.5984385",
		);
		expect(geoJsonPair).toBe("[107.5984385, 16.4695754]");

		const csv = exportFieldPlanCsv(resolved.rows);
		expect(csv).toContain("16.4695754");
		expect(csv).toContain("107.5984385");
		expect(csv).toContain(dms.replaceAll('"', '""'));
		expect(csv).toContain("16.4695754%2C107.5984385");
		expect(csv).toContain("Khảo sát dịch đông 10m");
		// Privacy: exports exclude finance fields (including rent) and photo bytes
		for (const forbidden of [
			"18 triệu/tháng",
			"fitOut",
			"payroll",
			"score",
			"blob:",
			"data:",
		]) {
			expect(csv).not.toContain(forbidden);
		}

		const geojsonText = exportFieldPlanGeoJson(resolved.rows);
		const fc = JSON.parse(geojsonText) as GeoJSON.FeatureCollection;
		expect(fc.type).toBe("FeatureCollection");
		expect(fc.features).toHaveLength(1);
		const geom = fc.features[0]?.geometry as GeoJSON.Point;
		expect(geom.coordinates).toEqual([107.5984385, 16.4695754]);
		for (const forbidden of [
			"18 triệu/tháng",
			"fitOut",
			"payroll",
			"score",
			"blob:",
			"data:",
		]) {
			expect(geojsonText).not.toContain(forbidden);
		}

		// URL handoff never carries finance/score/photo bytes
		const href = buildFieldworkHandoffHref({
			sites: [
				{
					slot: "B",
					poiId: SITE_B.poiId,
					name: SITE_B.name,
					coordinates: nudged,
				},
			],
			industry: "cafe",
			radiusKm: 0.5,
			wards: ["19789"],
			preferredSlot: "B",
			...({
				rent: 18_000_000,
				fitOut: 250_000_000,
				score: 91,
				photo: "data:image/png;base64,AAAA",
			} as Record<string, unknown>),
		});
		for (const forbidden of [
			"18000000",
			"250000000",
			"score",
			"rent",
			"fitOut",
			"data:image",
		]) {
			expect(href).not.toContain(forbidden);
		}
	});
});
