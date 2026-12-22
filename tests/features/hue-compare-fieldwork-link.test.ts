import { describe, expect, test } from "bun:test";
import {
	buildFieldworkHandoffHref,
	compareFieldworkAction,
	type FieldworkHandoffInput,
	parseCompareUrlFallback,
	readFieldworkHandoff,
	resolveFieldworkImportPreview,
	urlFallbackToHandoff,
} from "../../src/features/hue/studies/fieldwork-plan";
import {
	studyNextHref,
	studyScope,
} from "../../src/features/hue/studies/study";

function memoryStorage() {
	const map = new Map<string, string>();
	return {
		map,
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
		removeItem: (key: string) => void map.delete(key),
	};
}

/** The payload Compare builds from A/B at 500 m, before any road layer loads. */
const payload: FieldworkHandoffInput = {
	industry: "cafe",
	radiusKm: 0.5,
	wards: ["19789"],
	sites: [
		{
			slot: "A",
			poiId: "node/1",
			name: "Cà phê Chân Cầu",
			coordinates: { lon: 107.5616013, lat: 16.4539007 },
			ward: "19789",
			checklist: ["Đo mặt tiền thực tế (m)"],
		},
		{
			slot: "B",
			poiId: null,
			name: "Mọt",
			coordinates: { lon: 107.5983449, lat: 16.4695754 },
		},
	],
};

describe("Compare → Fieldwork: one handoff for the header and conclusion buttons", () => {
	test("header and conclusion share the exact same href, with or without a scored leader", () => {
		const unscored = compareFieldworkAction(payload);
		expect(unscored.href).toBe(buildFieldworkHandoffHref(payload));
		expect(unscored.href).toContain("from=compare");
		expect(unscored.href).toContain("industry=cafe");
		expect(unscored.href).toContain("radius=0.5");
		expect(unscored.href).toContain("ward=19789");
		expect(unscored.href).toContain("survey=");
		// Before the road layer loads there is no leader, so no preferred slot.
		expect(unscored.href).not.toContain("prefer=");

		const scored = compareFieldworkAction({ ...payload, preferredSlot: "A" });
		expect(scored.href).toContain("prefer=A");
	});

	test("sending only stores the pending handoff, never a stop or a field plan", () => {
		const session = memoryStorage();
		const action = compareFieldworkAction(payload, { session, local: null });
		expect(action.send()).toBe(true);
		// One key: the handoff. Nothing is added to the plan until the user
		// confirms the preview on /hue/fieldwork.
		expect([...session.map.keys()]).toHaveLength(1);
		const stored = readFieldworkHandoff(session);
		expect(stored?.sites.map((site) => site.slot)).toEqual(["A", "B"]);
		expect(stored?.sites[0]?.name).toBe("Cà phê Chân Cầu");
		expect(stored?.sites[0]?.checklist).toEqual(["Đo mặt tiền thực tế (m)"]);
	});

	test("Fieldwork previews the pending handoff without adding stops or plan records", () => {
		const session = memoryStorage();
		compareFieldworkAction(payload, { session, local: null }).send();
		const restored = readFieldworkHandoff(session);
		if (!restored) throw new Error("expected restored handoff");
		const stops: never[] = [];
		const preview = resolveFieldworkImportPreview(stops, restored);
		expect(preview.items.map((item) => item.slot)).toEqual(["A", "B"]);
		expect(preview.counts.total).toBe(2);
		expect(stops).toEqual([]);
		// The preview reads; only the confirmed import writes the field plan.
		expect(session.map.has("hue.fieldwork.plan.v1")).toBe(false);
		expect([...session.map.keys()]).toHaveLength(1);
	});

	test("A/B/C href keeps all three coordinates and preferred C into a clean-tab Fieldwork preview", () => {
		const payloadWithC = {
			...payload,
			preferredSlot: "C" as const,
			sites: [
				...payload.sites,
				{
					slot: "C" as const,
					poiId: null,
					name: "Ghim C",
					coordinates: { lon: 107.58005, lat: 16.47005 },
				},
			],
			...({
				rent: 12_000_000,
				orders: 80,
			} as Record<string, unknown>),
		};
		const href = compareFieldworkAction(payloadWithC).href;
		expect(href).toBe(buildFieldworkHandoffHref(payloadWithC));
		expect(href).not.toContain("%25");
		const query = href.slice(href.indexOf("?"));
		const survey = new URLSearchParams(query.slice(1)).get("survey");
		expect(survey).toBe(
			"107.5616013,16.4539007;107.5983449,16.4695754;107.58005,16.47005",
		);
		expect(new URLSearchParams(query.slice(1)).get("prefer")).toBe("C");
		for (const forbidden of ["rent", "orders", "12000000"]) {
			expect(href).not.toContain(forbidden);
		}

		// Fresh tab: no storage handoff, only the URL.
		const fallback = parseCompareUrlFallback(query);
		if (!fallback) throw new Error("expected URL fallback");
		expect(fallback.sites.map((site) => site.slot)).toEqual(["A", "B", "C"]);
		expect(fallback.sites.map((site) => site.coordinates)).toEqual([
			{ lon: 107.5616013, lat: 16.4539007 },
			{ lon: 107.5983449, lat: 16.4695754 },
			{ lon: 107.58005, lat: 16.47005 },
		]);
		expect(fallback.preferredSlot).toBe("C");
		const handoff = urlFallbackToHandoff(fallback);
		if (!handoff) throw new Error("expected handoff");
		const preview = resolveFieldworkImportPreview([], handoff);
		expect(preview.items.map((item) => item.slot)).toEqual(["A", "B", "C"]);
		expect(preview.counts.total).toBe(3);
		expect(preview.preferredSlot).toBe("C");

		// Main map keeps its two-pin contract while the preview holds A/B/C.
		expect(studyScope(query).centers).toEqual([
			{ lon: 107.5616013, lat: 16.4539007 },
			{ lon: 107.5983449, lat: 16.4695754 },
		]);
	});

	test("a skipped B never renames C or points the preference at the wrong site", () => {
		const [a, b] = payload.sites;
		const c = { ...b, slot: "C" as const };
		for (const lon of [
			a.coordinates.lon,
			a.coordinates.lon + 0.0000004,
			Number.NaN,
		]) {
			const sites = [a, { ...b, coordinates: { ...a.coordinates, lon } }, c];
			const href = buildFieldworkHandoffHref({
				...payload,
				sites,
				preferredSlot: "C",
			});
			const result = parseCompareUrlFallback(
				new URL(href, "http://localhost").search,
			);
			expect(result?.sites.map((site) => site.slot)).toEqual(["A", "C"]);
			expect(result?.preferredSlot).toBe("C");
			expect(result?.sites[1].coordinates).toEqual(c.coordinates);
		}
	});

	test("the header next button uses the reported handoff and falls back to the plain route", () => {
		const handoff = {
			href: "/hue/fieldwork?from=compare&industry=cafe",
			onClick: () => {},
		};
		expect(studyNextHref("compare", handoff)).toBe(handoff.href);
		expect(studyNextHref("compare", null)).toBe("/hue/fieldwork");
		expect(studyNextHref("compare")).toBe("/hue/fieldwork");
		expect(studyNextHref("atlas")).toBe("/hue/customers");
		expect(studyNextHref("heritage")).toBe("/hue/atlas");
	});
});
