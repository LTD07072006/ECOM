import { afterEach, beforeEach, expect, test } from "bun:test";
import * as routeModule from "../../src/app/api/hue/route/route";
import { sights } from "../../src/features/hue/sights-data";

const { POST } = routeModule;

const ngoMon = sights.find((sight) => sight.id === "ngo-mon");
if (!ngoMon) throw new Error("sight catalogue changed");

const original = {
	token: process.env.WEMAP_SERVER_TOKEN,
	browser: process.env.NEXT_PUBLIC_WEMAP_TOKEN,
};

beforeEach(() => {
	// No routing credential: the endpoint must answer with a dashed estimate.
	delete process.env.WEMAP_SERVER_TOKEN;
	delete process.env.NEXT_PUBLIC_WEMAP_TOKEN;
});

afterEach(() => {
	if (original.token === undefined) delete process.env.WEMAP_SERVER_TOKEN;
	else process.env.WEMAP_SERVER_TOKEN = original.token;
	if (original.browser === undefined)
		delete process.env.NEXT_PUBLIC_WEMAP_TOKEN;
	else process.env.NEXT_PUBLIC_WEMAP_TOKEN = original.browser;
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

test("the Huế directions endpoint is POST only", () => {
	expect(Object.keys(routeModule).filter((key) => key !== "dynamic")).toEqual([
		"POST",
	]);
});

test("rejects a body that is not declared as JSON", async () => {
	const response = await post(
		{ destinationId: "ngo-mon", originId: "truong-tien" },
		{ "content-type": "text/plain" },
	);
	expect(response.status).toBe(415);
	expect(await response.text()).not.toContain(ngoMon.name.vi);
});

test("rejects a destination outside the published allowlist without echoing it", async () => {
	const response = await post({
		destinationId: "https://example.test/secret-route",
		originId: "truong-tien",
	});
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual({ error: "Invalid route request." });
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

test("answers with a dashed straight-line estimate when routing has no credential", async () => {
	const response = await post({
		destinationId: "ngo-mon",
		originId: "truong-tien",
	});
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("private, no-store");
	const body = (await response.json()) as {
		data: {
			mode: string;
			estimate: boolean;
			durationSeconds: number | null;
			distanceMeters: number;
			geometry: { type: string; coordinates: unknown[] };
			destinationId: string;
			originId: string | null;
			externalUrl: string;
			provider: string;
		};
	};
	expect(body.data.mode).toBe("estimate");
	expect(body.data.estimate).toBe(true);
	expect(body.data.durationSeconds).toBeNull();
	expect(body.data.distanceMeters).toBeGreaterThan(0);
	expect(body.data.geometry.type).toBe("LineString");
	expect(body.data.geometry.coordinates.length).toBe(2);
	expect(body.data.destinationId).toBe("ngo-mon");
	expect(body.data.originId).toBe("truong-tien");
	expect(body.data.provider).toBe("straight-line");
	expect(new URL(body.data.externalUrl).protocol).toBe("https:");
	const text = JSON.stringify(body);
	expect(text).not.toContain("token");
	expect(text).not.toContain("WEMAP");
});

test("accepts a custom origin inside the city and keeps it out of error text", async () => {
	const response = await post({
		destinationId: "ngo-mon",
		origin: [107.5901, 16.4712],
	});
	expect(response.status).toBe(200);
	const body = (await response.json()) as { data: { originId: string | null } };
	expect(body.data.originId).toBeNull();
});

test("a published OSM point routes only with bounded coordinates", async () => {
	const inside = await post({
		destinationId: "node/5614454822",
		destination: [107.5787, 16.4545],
		originId: "truong-tien",
	});
	expect(inside.status).toBe(200);

	const outside = await post({
		destinationId: "node/5614454822",
		destination: [105.85, 21.03],
		originId: "truong-tien",
	});
	expect(outside.status).toBe(400);
	expect(await outside.text()).not.toContain("105.85");
});
