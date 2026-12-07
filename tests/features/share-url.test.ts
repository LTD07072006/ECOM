import { expect, test } from "bun:test";
import {
	parseScenarioParams,
	SCENARIO_OWNED_PARAMS,
	scenarioShareUrl,
} from "../../src/features/decision/scenario-url";
import { MAP_OWNED_PARAMS } from "../../src/features/map/url-state";
import { projectChange } from "../../src/features/projects/contract";
import {
	parseSiteVisitState,
	SITE_VISIT_OWNED_PARAMS,
	type SiteVisitState,
	serializeSiteVisitState,
} from "../../src/features/site-visit/site-visit-state";
import { applyOwnedParams } from "../../src/lib/owned-url-params";

test("owned replacement deletes stale values but retains unrelated multivalues", () => {
	const url = new URL(
		"https://ecom.test/decision?lang=vi&campaign=first&campaign=second&rent=99&sector=logistics&compare=A%7C106%7C22&stops=X#cost-title",
	);
	applyOwnedParams(
		url,
		SCENARIO_OWNED_PARAMS,
		new URLSearchParams("sector=retail&campaign=leak&label=leak"),
	);

	expect(url.searchParams.getAll("lang")).toEqual(["vi"]);
	expect(url.searchParams.getAll("campaign")).toEqual(["first", "second"]);
	expect(url.searchParams.get("compare")).toBe("A|106|22");
	expect(url.searchParams.get("stops")).toBe("X");
	expect(url.hash).toBe("#cost-title");
	expect(url.searchParams.get("rent")).toBeNull();
	expect(url.searchParams.get("sector")).toBe("retail");
	// Keys this writer does not own stay out of the URL even when offered.
	expect(url.searchParams.has("label")).toBe(false);
});

test("an empty owned state removes only that workspace's keys", () => {
	const url = new URL(
		"https://ecom.test/site-visit?label=Site&lng=105.8&lat=21&destination=DAD&compare=A%7C106%7C22&stops=X&lang=vi#main",
	);
	applyOwnedParams(url, SITE_VISIT_OWNED_PARAMS, new URLSearchParams());

	expect(url.search).toBe("?lang=vi");
	expect(url.hash).toBe("#main");
});

test("the map writer leaves comparison to its own caller", () => {
	const url = new URL(
		"https://ecom.test/?layer=boundaries&min=1&compare=0a604040-a3e0-4706-b42d-7e9cc8a32101%2C0a604040-a3e0-4706-b42d-7e9cc8a32102&campaign=pilot",
	);
	applyOwnedParams(
		url,
		MAP_OWNED_PARAMS,
		new URLSearchParams("layer=boundaries"),
	);

	expect(url.searchParams.get("min")).toBeNull();
	expect(url.searchParams.get("compare")).toBe(
		"0a604040-a3e0-4706-b42d-7e9cc8a32101,0a604040-a3e0-4706-b42d-7e9cc8a32102",
	);
	expect(url.searchParams.get("campaign")).toBe("pilot");
});

test("scenario share links keep unrelated keys and the current scenario", () => {
	const href = scenarioShareUrl(
		"https://ecom.test/decision?campaign=pilot&lang=vi&snapshotId=6f1c1e1a-1111-4a2b-8c3d-000000000001&rent=5",
		{
			geos: ["24", "31"],
			sector: "logistics",
			region: "II",
			rent: 1_500_000,
			elec: 2300,
			area: 500,
			rentShock: -10,
			elecShock: 15,
		},
	);
	const url = new URL(href);

	expect(url.searchParams.get("campaign")).toBe("pilot");
	expect(url.searchParams.get("lang")).toBe("vi");
	// An unselected snapshot is omitted by this writer and stays omitted.
	expect(url.searchParams.get("snapshotId")).toBeNull();
	expect(parseScenarioParams(url.searchParams)).toEqual({
		geos: ["24", "31"],
		sector: "logistics",
		region: "II",
		rent: 1_500_000,
		elec: 2300,
		area: 500,
		rentShock: -10,
		elecShock: 15,
	});
});

test("a saved project visit persists exactly the shared site-visit fields", () => {
	const state: SiteVisitState = {
		candidate: { label: "Saved site", longitude: 105.8, latitude: 21 },
		destination: "DAD",
		compareCandidates: [
			{ label: "Saved comparison", longitude: 106, latitude: 22 },
		],
		itineraryStops: [
			{ label: "HAN", longitude: 105.806999, latitude: 21.221201 },
			{ label: "HPH", longitude: 106.724315, latitude: 20.817428 },
		],
	};
	const parsed = projectChange.parse({ kind: "visit", route: state });
	const stored = parsed.kind === "visit" ? parsed.route : null;

	// Stored visits keep the same candidate, destination, comparison and stops a link carries.
	expect(stored).toEqual(parseSiteVisitState(serializeSiteVisitState(state)));
	expect(stored).toEqual(state);
	// An empty visit is still rejected, so an empty save cannot erase a stored plan.
	expect(
		projectChange.safeParse({
			kind: "visit",
			route: { candidate: null, destination: "DAD" },
		}).success,
	).toBe(false);
});
