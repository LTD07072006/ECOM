import { expect, test } from "bun:test";
import { hueWardExtrusionFeatures } from "../../src/features/hue/hue-map-modes";
test("preserve thematic heights instead of overwriting with density", () => {
	expect(
		hueWardExtrusionFeatures({
			wards: {
				type: "FeatureCollection",
				features: [
					{
						type: "Feature",
						properties: { code: "19789", hueHeight: 123 },
						geometry: { type: "Polygon", coordinates: [] },
					},
				],
			},
		})?.features[0].properties?.hueHeight,
	).toBe(123);
});
import {
	demoCenters,
	studyScope,
	studyMapHref,
} from "../../src/features/hue/studies/study";
import { decodeShareState } from "../../src/features/hue/share-state";
test("ward radius is not a center, even after investigating other sites", () => {
	const previous = { ...studyScope(""), centers: demoCenters };
	expect(studyScope("?sel=wards:19789&radius=5", previous)).toEqual({
		wards: ["19789"],
		centers: [],
		industry: "cafe",
		radiusKm: 5,
	});
	expect(studyScope("", previous)).toEqual(previous);
	expect(studyScope("?radius=20").radiusKm).toBe(20);
	expect(studyScope("?radius=0.05").radiusKm).toBe(0.05);
});
test("private points stay out of map links until requested", () => {
	const scope = { ...studyScope(""), centers: demoCenters, wards: ["19789"] };
	expect(studyMapHref(scope, false)).not.toContain("survey");
	const { state } = decodeShareState(studyMapHref(scope, true).slice(4));
	expect(state.surveyCenters).toEqual(demoCenters);
	expect(state.selection?.id).toBe("19789");
});
test("reject invalid stored coordinates, filters and finance", () => {
	expect(
		studyScope("", {
			centers: [null, { lon: 500, lat: 0 }],
			radiusKm: -1,
			industry: "evil",
			wards: ["xxx"],
			finance: [{}],
		}),
	).toEqual(studyScope(""));
});
