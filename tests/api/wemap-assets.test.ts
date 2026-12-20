import { expect, test } from "bun:test";
import { GET } from "../../src/app/api/site-visit/wemap/[...asset]/route";

function getAsset(...asset: string[]) {
	return GET(new Request("http://localhost/api/site-visit/wemap/asset"), {
		params: Promise.resolve({ asset }),
	});
}

test("WeMap style and tile metadata use same-origin URLs and keep the key server-side", async () => {
	const oldToken = process.env.WEMAP_MAP_TOKEN;
	const oldFetch = globalThis.fetch;
	process.env.WEMAP_MAP_TOKEN = "fixture-map-key";
	try {
		globalThis.fetch = Object.assign(
			async (input: Parameters<typeof fetch>[0]) => {
				const url = new URL(String(input));
				expect(url.origin).toBe("https://apis.wemap.asia");
				expect(url.searchParams.get("key")).toBe("fixture-map-key");
				expect(url.searchParams.has("access_token")).toBe(false);
				if (url.pathname.endsWith("style.json")) {
					return Response.json({
						version: 8,
						sprite: "https://apis.wemap.asia/v2/styles/osm-bright/sprite",
						layers: [{ id: "land", type: "background" }],
						sources: {
							openmaptiles: {
								url: "https://apis.wemap.asia/v2/data/vietnam.json?key=fixture-map-key",
							},
						},
					});
				}
				if (url.pathname.includes("/sprite")) {
					return Response.json({
						wave: { width: 16, height: 8, x: 0, y: 0 },
						historic_11: { width: 12, height: 12, x: 0, y: 0 },
						tourism_11: { width: 12, height: 12, x: 0, y: 0 },
					});
				}
				return Response.json({
					tiles: ["https://apis.wemap.asia/tile?key=fixture-map-key"],
					maxzoom: 14,
				});
			},
			{ preconnect: oldFetch.preconnect },
		);
		const style = await getAsset("style.json");
		expect(style.status).toBe(200);
		const body = await style.text();
		expect(body).not.toContain("fixture-map-key");
		const rewritten = JSON.parse(body);
		expect(rewritten.sources.openmaptiles.url).toBe(
			"/api/site-visit/wemap/data/vietnam.json",
		);
		expect(rewritten.sprite).toMatch(
			/^\/api\/site-visit\/wemap\/sprite\/[\w-]+$/,
		);
		const spriteToken = rewritten.sprite.split("/").pop();
		const sprite = await getAsset("sprite", `${spriteToken}.json`);
		expect(sprite.status).toBe(200);
		expect(await sprite.json()).toMatchObject({
			wave: expect.anything(),
			historic_11: expect.anything(),
			tourism_11: expect.anything(),
		});
		const tilejson = await getAsset("data", "vietnam.json");
		expect(await tilejson.json()).toMatchObject({
			tiles: ["/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf"],
		});
	} finally {
		globalThis.fetch = oldFetch;
		if (oldToken === undefined) delete process.env.WEMAP_MAP_TOKEN;
		else process.env.WEMAP_MAP_TOKEN = oldToken;
	}
});

test("unconfigured WeMap style is a no-content response with no network error", async () => {
	const { WEMAP_MAP_TOKEN, NEXT_PUBLIC_WEMAP_TOKEN } = process.env;
	delete process.env.WEMAP_MAP_TOKEN;
	delete process.env.NEXT_PUBLIC_WEMAP_TOKEN;
	try {
		const response = await getAsset("style.json");
		expect(response.status).toBe(204);
		expect(await response.text()).toBe("");
	} finally {
		if (WEMAP_MAP_TOKEN !== undefined)
			process.env.WEMAP_MAP_TOKEN = WEMAP_MAP_TOKEN;
		if (NEXT_PUBLIC_WEMAP_TOKEN !== undefined)
			process.env.NEXT_PUBLIC_WEMAP_TOKEN = NEXT_PUBLIC_WEMAP_TOKEN;
	}
});

test("WeMap proxy preserves 204 empty tiles and applies long-lived cache headers to fonts/sprites", async () => {
	const oldToken = process.env.WEMAP_MAP_TOKEN;
	const oldFetch = globalThis.fetch;
	process.env.WEMAP_MAP_TOKEN = "fixture-map-key";
	try {
		globalThis.fetch = Object.assign(
			async (input: Parameters<typeof fetch>[0]) => {
				const url = new URL(String(input));
				if (url.pathname.endsWith("/6/0/0.pbf")) {
					return new Response(null, { status: 204 });
				}
				return new Response(new Uint8Array([1, 2, 3]), {
					status: 200,
					headers: { "Content-Type": "application/x-protobuf" },
				});
			},
			{ preconnect: oldFetch.preconnect },
		);

		const emptyTile = await getAsset("data", "vietnam", "6", "0", "0.pbf");
		expect(emptyTile.status).toBe(204);
		expect((await emptyTile.arrayBuffer()).byteLength).toBe(0);
		expect(emptyTile.headers.get("Cache-Control")).toContain("max-age=1800");

		const font = await getAsset("fonts", "Noto Sans Regular", "0-255.pbf");
		expect(font.status).toBe(200);
		expect(font.headers.get("Cache-Control")).toContain("max-age=86400");
		expect(font.headers.get("Content-Type")).toBe("application/x-protobuf");
	} finally {
		globalThis.fetch = oldFetch;
		if (oldToken === undefined) delete process.env.WEMAP_MAP_TOKEN;
		else process.env.WEMAP_MAP_TOKEN = oldToken;
	}
});

test("WeMap proxy rejects paths outside the map asset list", async () => {
	for (const asset of [
		["https://other.example/style.json"],
		["data", "vietnam", "2", "999", "1.pbf"],
		["v2", "route-api", "route"],
	]) {
		expect((await getAsset(...asset)).status).toBe(404);
	}
});
