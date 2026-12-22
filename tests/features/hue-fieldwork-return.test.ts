import { expect, test } from "bun:test";
import {
	demoCenters,
	fieldworkReturnHref,
	type StudyScope,
	studyScope,
} from "../../src/features/hue/studies/study";

const scope: StudyScope = {
	industry: "cafe",
	radiusKm: 0.75,
	centers: demoCenters,
	wards: ["19753"],
};
const survey = demoCenters.map(({ lon, lat }) => `${lon},${lat}`).join(";");

test("Fieldwork returns only to the exact inbound A/B state, preserving its context", () => {
	const href = fieldworkReturnHref(
		scope,
		new URLSearchParams({ survey, note: "private" }).toString(),
	);
	expect(href).toContain("survey=");
	expect(href).not.toContain("private");
	expect(studyScope(href.split("?")[1])).toEqual(scope);
});

test("Fieldwork does not resurrect stale inbound state or silently truncate C", () => {
	const stale = fieldworkReturnHref(
		scope,
		new URLSearchParams({ survey: "107.5,16.4" }).toString(),
	);
	expect(stale).toBe("/hue/compare?returned=fieldwork");
	const threeSites = fieldworkReturnHref(
		{ ...scope, centers: [...demoCenters, { lon: 107.6, lat: 16.5 }] },
		new URLSearchParams({ survey }).toString(),
	);
	expect(threeSites).toBe("/hue/compare?returned=fieldwork");
});
