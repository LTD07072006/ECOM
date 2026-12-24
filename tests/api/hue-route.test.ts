import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import * as routeModule from "../../src/app/api/hue/route/route";
import { hueDestinations } from "../../src/features/hue/hue-route-server";
import { hueRoutePresets } from "../../src/features/hue/hue-routing";
import { sights } from "../../src/features/hue/sights-data";

const { POST } = routeModule;

const ngoMon = sights.find((sight) => sight.id === "ngo-mon");
const truongTien = sights.find((sight) => sight.id === "truong-tien");
if (!ngoMon || !truongTien) throw new Error("sight catalogue changed");

type Collection = {
	features: {
		properties: Record<string, unknown>;
		geometry: { type: string; coordinates: [number, number] };
	}[];
};

const pois = (await Bun.file("public/hue/pois.geojson").json()) as Collection;
const companies = (await Bun.file(
	"public/hue/companies.geojson",
).json()) as Collection;

function props(feature: Collection["features"][number]) {
	return feature.properties as {
		id?: unknown;
		name?: unknown;
		sample?: unknown;
		siteType?: unknown;
	};
}

const namedPois = pois.features.filter((feature) => {
	const name = props(feature).name;
	return typeof name === "string" && name.trim() !== "";
});
const unnamedPois = pois.features.filter((feature) => {
	const name = props(feature).name;
	return typeof name !== "string" || name.trim() === "";
});
const publishedCompanies = companies.features.filter(
	(feature) => props(feature).sample === true,
);
const reviewCompanies = companies.features.filter(
	(feature) => props(feature).sample !== true,
);
const overtureCompanies = publishedCompanies.filter(
	(feature) => props(feature).siteType === "overture-place",
);

function featureById(features: Collection["features"], id: string) {
	const feature = features.find((candidate) => props(candidate).id === id);
	if (!feature) throw new Error(`published record missing: ${id}`);
	return feature;
}

const original = {
	token: process.env.WEMAP_SERVER_TOKEN,
	browser: process.env.NEXT_PUBLIC_WEMAP_TOKEN,
	vietmapServices: process.env.VIETMAP_SERVICES_KEY,
	vietmapRoutingEnabled: process.env.VIETMAP_ROUTING_ENABLED,
};

beforeEach(() => {
	// No routing credential: the endpoint must answer with a dashed estimate.
	delete process.env.WEMAP_SERVER_TOKEN;
	delete process.env.NEXT_PUBLIC_WEMAP_TOKEN;
	delete process.env.VIETMAP_SERVICES_KEY;
	delete process.env.VIETMAP_ROUTING_ENABLED;
});

afterEach(() => {
	if (original.token === undefined) delete process.env.WEMAP_SERVER_TOKEN;
	else process.env.WEMAP_SERVER_TOKEN = original.token;
	if (original.browser === undefined)
		delete process.env.NEXT_PUBLIC_WEMAP_TOKEN;
	else process.env.NEXT_PUBLIC_WEMAP_TOKEN = original.browser;
	if (original.vietmapServices === undefined)
		delete process.env.VIETMAP_SERVICES_KEY;
	else process.env.VIETMAP_SERVICES_KEY = original.vietmapServices;
	if (original.vietmapRoutingEnabled === undefined)
		delete process.env.VIETMAP_ROUTING_ENABLED;
	else process.env.VIETMAP_ROUTING_ENABLED = original.vietmapRoutingEnabled;
});

function post(
	body: unknown,
	headers: Record<string, string> = {},
	raw?: string,
) {
	return POST(
		new Request("http://localhost/api/hue/route", {
			method: "POST",
			headers: { "content-type": "application/json", ...headers },
			body: raw ?? JSON.stringify(body),
		}),
	);
}

type RouteBody = {
	data: {
		mode: string;
		estimate: boolean;
		durationSeconds: number | null;
		distanceMeters: number;
		geometry: { type: string; coordinates: unknown[] };
		destinationId: string;
		originId: string | null;
		origin: [number, number];
		destination: [number, number];
		externalUrl: string;
		provider: string;
	};
};

test("the Huế directions endpoint is POST only", () => {
	expect(Object.keys(routeModule).filter((key) => key !== "dynamic")).toEqual([
		"POST",
	]);
});

test("the published catalogue resolves every named POI and company record", async () => {
	const catalog = await hueDestinations();

	for (const feature of namedPois) {
		const id = props(feature).id as string;
		const destination = catalog.get(id);
		expect(destination, id).toBeDefined();
		expect(destination?.coordinates).toEqual(feature.geometry.coordinates);
	}
	expect(namedPois.length).toBe(1_750);

	for (const feature of publishedCompanies) {
		const id = props(feature).id as string;
		const destination = catalog.get(id);
		expect(destination, id).toBeDefined();
		expect(destination?.coordinates).toEqual(feature.geometry.coordinates);
	}
	expect(publishedCompanies.length).toBe(879);
	// 862 of the published rows are Overture Places, the rest OSM company points.
	expect(overtureCompanies.length).toBe(862);
	expect(publishedCompanies.length - overtureCompanies.length).toBe(17);

	for (const sight of sights) {
		expect(catalog.get(sight.id)?.coordinates).toEqual([sight.lon, sight.lat]);
		expect(catalog.get(sight.anchor.osm)?.coordinates).toEqual([
			sight.lon,
			sight.lat,
		]);
	}

	// Nothing else is routable: an unnamed POI, an unpublished review row, or
	// any id the published files do not carry.
	for (const feature of unnamedPois) {
		expect(catalog.has(props(feature).id as string)).toBe(false);
	}
	expect(unnamedPois.length).toBe(1_185);
	for (const feature of reviewCompanies) {
		expect(catalog.has(props(feature).id as string)).toBe(false);
	}
	for (const unknown of ["node/1", "way/1", "overture/unknown", ""])
		expect(catalog.has(unknown)).toBe(false);

	const expected = new Set<string>([
		...namedPois.map((feature) => props(feature).id as string),
		...publishedCompanies.map((feature) => props(feature).id as string),
		...sights.map((sight) => sight.id),
		...sights.map((sight) => sight.anchor.osm),
	]);
	expect(catalog.size).toBe(expected.size);
});

test("the Cầu Trường Tiền preset is the published way/1431129413 point", async () => {
	const bridge = featureById(pois.features, "way/1431129413");
	expect(props(bridge).name).toBe("Cầu Trường Tiền");
	expect(hueRoutePresets[0]?.id).toBe("truong-tien");
	expect(hueRoutePresets[0]?.coordinates).toEqual(bridge.geometry.coordinates);
	expect(bridge.geometry.coordinates).toEqual([107.5887855, 16.4689507]);
});

test("rejects a body that is not declared as JSON", async () => {
	const response = await post(
		{ destinationId: "ngo-mon", originId: "truong-tien" },
		{ "content-type": "text/plain" },
	);
	expect(response.status).toBe(415);
	expect(await response.text()).not.toContain(ngoMon.name.vi);
});

test("rejects a destination outside the published records without echoing it", async () => {
	const response = await post({
		destinationId: "https://example.test/secret-route",
		originId: "truong-tien",
	});
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual({ error: "Invalid route request." });
});

test("rejects a destination the catalogue does not carry, even with bounded coordinates", async () => {
	const response = await post({
		destinationId: "node/1",
		destination: [107.5787, 16.4545],
		originId: "truong-tien",
	});
	expect(response.status).toBe(400);
	expect(await response.text()).not.toContain("107.5787");
});

test("rejects an unnamed POI and an unpublished review company", async () => {
	for (const destinationId of [
		props(unnamedPois[0] as Collection["features"][number]).id as string,
		props(reviewCompanies[0] as Collection["features"][number]).id as string,
	]) {
		const response = await post({ destinationId, originId: "truong-tien" });
		expect(response.status).toBe(400);
		expect(await response.text()).not.toContain(destinationId);
	}
});

test("rejects a cross-site mutation", async () => {
	const response = await post(
		{ destinationId: "ngo-mon", originId: "truong-tien" },
		{ "sec-fetch-site": "cross-site" },
	);
	expect(response.status).toBe(403);
});

test("rejects a cross-origin mutation", async () => {
	const response = await post(
		{ destinationId: "ngo-mon", originId: "truong-tien" },
		{ origin: "https://evil.test" },
	);
	expect(response.status).toBe(403);
});

test("rejects an oversized body", async () => {
	const response = await post(
		null,
		{},
		JSON.stringify({ destinationId: "ngo-mon", padding: "x".repeat(4_000) }),
	);
	expect(response.status).toBe(413);
});

test("rejects a request without an origin", async () => {
	const response = await post({ destinationId: "ngo-mon" });
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual({ error: "Invalid route request." });
});

test("a request cannot name a provider, profile or another destination point", async () => {
	const response = await post({
		destinationId: "ngo-mon",
		originId: "truong-tien",
		profile: "truck",
		apiKey: "secret",
	});
	expect(response.status).toBe(400);
	const text = await response.text();
	expect(text).not.toContain("truck");
	expect(text).not.toContain("secret");
});

test("answers with a dashed straight-line estimate when routing has no credential", async () => {
	const response = await post({
		destinationId: "ngo-mon",
		originId: "truong-tien",
	});
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("private, no-store");
	const body = (await response.json()) as RouteBody;
	expect(body.data.mode).toBe("estimate");
	expect(body.data.estimate).toBe(true);
	expect(body.data.durationSeconds).toBeNull();
	expect(body.data.distanceMeters).toBeGreaterThan(0);
	expect(body.data.geometry.type).toBe("LineString");
	expect(body.data.geometry.coordinates.length).toBe(2);
	expect(body.data.destinationId).toBe("ngo-mon");
	expect(body.data.destination).toEqual([ngoMon.lon, ngoMon.lat]);
	expect(body.data.originId).toBe("truong-tien");
	expect(body.data.origin).toEqual(
		hueRoutePresets[0]?.coordinates as [number, number],
	);
	expect(body.data.provider).toBe("straight-line");
	expect(new URL(body.data.externalUrl).protocol).toBe("https:");
	const text = JSON.stringify(body);
	expect(text).not.toContain("token");
	expect(text).not.toContain("WEMAP");
});

test("a named POI resolves from the published point, not the sent coordinates", async () => {
	const poi = featureById(pois.features, "node/5614454822");
	const response = await post({
		destinationId: "node/5614454822",
		// Inside the city bounds, but not Huyền Không Sơn Thượng.
		destination: [107.5787, 16.4545],
		originId: "truong-tien",
	});
	expect(response.status).toBe(200);
	const body = (await response.json()) as RouteBody;
	expect(body.data.destinationId).toBe("node/5614454822");
	expect(body.data.destination).toEqual(poi.geometry.coordinates);
});

test("an OSM company record and an Overture Place resolve by their published ids", async () => {
	const osmCompany = featureById(companies.features, "node/14305328583");
	const overture = overtureCompanies[0] as Collection["features"][number];
	for (const feature of [osmCompany, overture]) {
		const id = props(feature).id as string;
		const response = await post({ destinationId: id, originId: "truong-tien" });
		expect(response.status).toBe(200);
		const body = (await response.json()) as RouteBody;
		expect(body.data.destination).toEqual(feature.geometry.coordinates);
	}
});

test("accepts a custom origin inside the city and keeps it out of the logs", async () => {
	const spies = (["log", "info", "warn", "error", "debug"] as const).map(
		(level) => spyOn(console, level).mockImplementation(() => {}),
	);
	try {
		const response = await post({
			destinationId: "ngo-mon",
			origin: [107.5901, 16.4712],
		});
		expect(response.status).toBe(200);
		const body = (await response.json()) as RouteBody;
		expect(body.data.originId).toBeNull();
		expect(body.data.origin).toEqual([107.5901, 16.4712]);
		const logged = spies
			.flatMap((spy) => spy.mock.calls.map((call) => JSON.stringify(call)))
			.join("\n");
		expect(logged).not.toContain("107.5901");
		expect(logged).not.toContain("16.4712");
	} finally {
		for (const spy of spies) spy.mockRestore();
	}
});
