import { describe, expect, test } from "bun:test";
import {
	buildFieldworkHandoffHref,
	compareFieldworkAction,
	type FieldworkHandoffInput,
	readFieldworkHandoff,
	resolveFieldworkImportPreview,
} from "../../src/features/hue/studies/fieldwork-plan";
import { studyNextHref } from "../../src/features/hue/studies/study";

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
