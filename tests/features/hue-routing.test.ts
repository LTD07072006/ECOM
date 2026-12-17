import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueDirections } from "../../src/features/hue/HueDirections";
import {
	createHueRouteClient,
	formatHueRouteDuration,
	formatHueRouteSummary,
	type HueRouteDestination,
	hueRouteBounds,
	hueRouteDistanceKm,
	hueRouteExternalUrl,
	hueRouteLineStyle,
	hueRoutePresets,
	hueRouteStraightLine,
	readHueRouteRequest,
	toHueRoute,
} from "../../src/features/hue/hue-routing";
import { sights } from "../../src/features/hue/sights-data";

const truongTien = sights.find((sight) => sight.id === "truong-tien");
const ngoMon = sights.find((sight) => sight.id === "ngo-mon");
if (!truongTien || !ngoMon) throw new Error("sight catalogue changed");

const centre: [number, number] = [truongTien.lon, truongTien.lat];

/**
 * The published-catalogue resolver the server injects. Here it stands in for
 * the real public files, so the validator can be checked without a filesystem.
 */
function published(id: string): HueRouteDestination | null {
	const sight = sights.find(
		(candidate) => candidate.id === id || candidate.anchor.osm === id,
	);
	return sight ? { id, coordinates: [sight.lon, sight.lat] } : null;
}

function request(body: Record<string, unknown>) {
	return readHueRouteRequest(body, published);
}

describe("hue route allowlist", () => {
	test("resolves a sight by its public id and never from client coordinates", () => {
		const parsed = request({
			destinationId: "ngo-mon",
			// A client-supplied point far from Ngọ Môn must not win.
			destination: [108.1, 16.1],
			originId: "truong-tien",
		});
		expect("error" in parsed).toBe(false);
		if ("error" in parsed) return;
		expect(parsed.destination.id).toBe("ngo-mon");
		expect(parsed.destination.coordinates[0]).toBeCloseTo(ngoMon.lon, 6);
		expect(parsed.destination.coordinates[1]).toBeCloseTo(ngoMon.lat, 6);
	});

	test("resolves a sight by the OSM anchor it publishes", () => {
		const anchor = sights.find((sight) => sight.anchor.osm.includes("/"));
		if (!anchor) throw new Error("no anchored sight");
		const parsed = request({
			destinationId: anchor.anchor.osm,
			originId: "truong-tien",
		});
		expect("error" in parsed).toBe(false);
		if ("error" in parsed) return;
		expect(parsed.destination.coordinates[0]).toBeCloseTo(anchor.lon, 6);
	});

	test("asks the resolver for the trimmed id and uses its point", () => {
		const asked: string[] = [];
		const parsed = readHueRouteRequest(
			{
				destinationId: "  ngo-mon  ",
				// Inside the city bounds on purpose: a point alone must never resolve.
				destination: [107.5787, 16.4545],
				originId: "truong-tien",
			},
			(id) => {
				asked.push(id);
				return { id, coordinates: [107.5787, 16.4545] };
			},
		);
		expect(asked).toEqual(["ngo-mon"]);
		expect("error" in parsed).toBe(false);
		if ("error" in parsed) return;
		expect(parsed.destination.coordinates).toEqual([107.5787, 16.4545]);
	});

	test("rejects an id the published catalogue does not know, coordinates or not", () => {
		// way/632173201 (Chùa Huyền Không Sơn Hạ) is a published POI but not a
		// sight, so the route allowlist must still refuse it.
		for (const destination of [undefined, [107.5787, 16.4545]]) {
			expect(
				request({
					destinationId: "way/632173201",
					destination,
					originId: "truong-tien",
				}),
			).toEqual({ error: "destination" });
		}
	});

	test("rejects a resolved destination outside the published city bounds", () => {
		for (const coordinates of [
			[105.85, 21.03], // Hà Nội
			[hueRouteBounds.east + 0.01, 16.46],
			[107.58, hueRouteBounds.south - 0.01],
		] as [number, number][]) {
			expect(
				readHueRouteRequest(
					{ destinationId: "ngo-mon", originId: "truong-tien" },
					(id) => ({ id, coordinates }),
				),
			).toEqual({ error: "destination" });
		}
	});

	test("rejects ids outside the allowlist and malformed ids", () => {
		for (const destinationId of [
			"secret-stop",
			"node/abc",
			"node/",
			"https://example.test/route",
			"node/1".repeat(60),
			"",
			"  ",
			42,
			null,
			undefined,
		]) {
			expect(request({ destinationId, originId: "truong-tien" })).toEqual({
				error: "destination",
			});
		}
	});

	test("rejects unknown body keys instead of ignoring them", () => {
		expect(
			request({
				destinationId: "ngo-mon",
				originId: "truong-tien",
				destination: [107.59, 16.47],
				profile: "truck",
				apiKey: "secret",
			}),
		).toEqual({ error: "shape" });
	});

	test("rejects a body that is not a plain object", () => {
		for (const body of [null, undefined, [], "ngo-mon", 7]) {
			expect(readHueRouteRequest(body, published)).toEqual({ error: "shape" });
		}
	});
});

describe("hue route origins", () => {
	test("every preset origin resolves to its published coordinates", () => {
		expect(hueRoutePresets.length).toBeGreaterThan(0);
		for (const preset of hueRoutePresets) {
			const parsed = request({
				destinationId: "thien-mu",
				originId: preset.id,
			});
			expect("error" in parsed).toBe(false);
			if ("error" in parsed) return;
			expect(parsed.origin.id).toBe(preset.id);
			expect(parsed.origin.coordinates).toEqual(preset.coordinates);
		}
	});

	test("a preset origin wins over a client point, and no point is sent", () => {
		const parsed = request({
			destinationId: "ngo-mon",
			originId: "truong-tien",
			origin: [107.6, 16.5],
		});
		expect("error" in parsed).toBe(false);
		if ("error" in parsed) return;
		expect(parsed.origin.custom).toBe(false);
		expect(parsed.origin.coordinates[0]).toBeCloseTo(truongTien.lon, 6);
	});

	test("a custom origin is marked so the client can require consent", () => {
		const parsed = request({
			destinationId: "ngo-mon",
			origin: [107.59, 16.47],
		});
		expect("error" in parsed).toBe(false);
		if ("error" in parsed) return;
		expect(parsed.origin.custom).toBe(true);
		expect(parsed.origin.id).toBeNull();
	});

	test("rejects an unknown origin preset", () => {
		expect(request({ destinationId: "ngo-mon", originId: "ga-hue" })).toEqual({
			error: "origin",
		});
	});

	test("rejects a custom origin outside the city bounds", () => {
		expect(
			request({ destinationId: "ngo-mon", origin: [105.85, 21.03] }),
		).toEqual({ error: "origin" });
	});

	test("rejects a custom origin too far from the destination", () => {
		expect(
			request({
				destinationId: "cho-dong-ba",
				// Inside the city bounds corner, but far past the routing limit.
				origin: [hueRouteBounds.west, hueRouteBounds.south],
			}),
		).toEqual({ error: "origin" });
	});

	test("rejects a request with no origin at all", () => {
		expect(request({ destinationId: "ngo-mon" })).toEqual({
			error: "origin",
		});
	});

	test("rejects a malformed origin pair", () => {
		for (const origin of [
			[107.59],
			[107.59, 16.47, 0],
			["107.59", "x"],
			[0, 0],
		]) {
			expect(request({ destinationId: "ngo-mon", origin })).toEqual({
				error: "origin",
			});
		}
	});
});

describe("hue route estimate", () => {
	test("draws exactly two points between origin and destination", () => {
		const line = hueRouteStraightLine(centre, [ngoMon.lon, ngoMon.lat]);
		expect(line.type).toBe("LineString");
		expect(line.coordinates).toEqual([centre, [ngoMon.lon, ngoMon.lat]]);
	});

	test("measures the straight-line distance of a real pair", () => {
		const parsed = request({
			destinationId: "ngo-mon",
			originId: "truong-tien",
		});
		if ("error" in parsed) throw new Error(parsed.error);
		const line = hueRouteStraightLine(
			parsed.origin.coordinates,
			parsed.destination.coordinates,
		);
		expect(line.coordinates.length).toBe(2);
		// Cầu Trường Tiền and Ngọ Môn are roughly 1 km apart.
		const km = hueRouteDistanceKm(
			parsed.origin.coordinates,
			parsed.destination.coordinates,
		);
		expect(km).toBeGreaterThan(0.5);
		expect(km).toBeLessThan(3);
	});

	test("the estimate line is dashed and the live line is solid", () => {
		expect(hueRouteLineStyle.estimate.dashArray).not.toBeNull();
		expect(hueRouteLineStyle.live.dashArray).toBeNull();
		expect(hueRouteLineStyle.live.color).toBe("#1a73e8");
		expect(hueRouteLineStyle.live.width).toBeGreaterThan(
			hueRouteLineStyle.estimate.width,
		);
	});
});

describe("hue route response mapping", () => {
	const base = {
		geometry: {
			type: "LineString" as const,
			coordinates: [centre, [ngoMon.lon, ngoMon.lat]] as [number, number][],
		},
		destinationId: "ngo-mon",
		originId: "truong-tien",
		origin: centre,
		destination: [ngoMon.lon, ngoMon.lat] as [number, number],
	};

	test("a live route keeps provider distance, duration and a solid line", () => {
		const route = toHueRoute({
			...base,
			assessment: {
				mode: "live",
				distanceMeters: 1_450,
				durationSeconds: 390,
				geometry: base.geometry,
				provider: "wemap",
			},
		});
		expect(route.mode).toBe("live");
		expect(route.estimate).toBe(false);
		expect(route.distanceMeters).toBe(1_450);
		expect(route.durationSeconds).toBe(390);
		expect(route.provider).toBe("wemap");
	});

	test("a baseline assessment becomes a dashed estimate with no invented duration", () => {
		const route = toHueRoute({
			...base,
			assessment: {
				mode: "baseline",
				distanceMeters: 1_200,
				durationSeconds: 96,
				geometry: base.geometry,
				provider: "dated-baseline",
			},
		});
		expect(route.mode).toBe("estimate");
		expect(route.estimate).toBe(true);
		expect(route.durationSeconds).toBeNull();
		expect(route.provider).toBe("straight-line");
		expect(route.geometry.coordinates).toEqual([
			centre,
			[ngoMon.lon, ngoMon.lat],
		]);
	});

	test("an unavailable assessment still returns a dashed estimate", () => {
		const route = toHueRoute({
			...base,
			assessment: {
				mode: "unavailable",
				distanceMeters: 0,
				durationSeconds: 0,
				geometry: base.geometry,
				provider: "none",
			},
		});
		expect(route.mode).toBe("estimate");
		expect(route.estimate).toBe(true);
		expect(route.durationSeconds).toBeNull();
		expect(route.distanceMeters).toBeGreaterThan(0);
	});

	test("every route carries an external map link built from the destination only", () => {
		const route = toHueRoute({
			...base,
			assessment: {
				mode: "live",
				distanceMeters: 10,
				durationSeconds: 10,
				geometry: base.geometry,
				provider: "wemap",
			},
		});
		const url = new URL(route.externalUrl);
		expect(url.protocol).toBe("https:");
		expect(url.searchParams.get("destination")).toBe(
			`${ngoMon.lat},${ngoMon.lon}`,
		);
		expect(route.externalUrl).not.toContain("token");
	});
});

describe("hue route copy", () => {
	const live = {
		mode: "live" as const,
		destinationId: "ngo-mon",
		originId: "truong-tien",
		origin: centre,
		destination: [ngoMon.lon, ngoMon.lat] as [number, number],
		distanceMeters: 10_400,
		durationSeconds: 1_320,
		geometry: {
			type: "LineString" as const,
			coordinates: [centre, [ngoMon.lon, ngoMon.lat]] as [number, number][],
		},
		estimate: false,
		provider: "wemap",
		externalUrl: "https://www.google.com/maps/dir/?api=1&destination=1,2",
	};

	test("names kilometres, minutes and the vehicle in both locales", () => {
		expect(formatHueRouteSummary(live, "vi")).toContain("10,4 km");
		expect(formatHueRouteSummary(live, "vi")).toContain("22 phút");
		expect(formatHueRouteSummary(live, "vi")).toContain("xe máy");
		expect(formatHueRouteSummary(live, "en")).toContain("10.4 km");
		expect(formatHueRouteSummary(live, "en")).toContain("22 min");
		expect(formatHueRouteSummary(live, "en")).toContain("motorbike");
	});

	test("an estimate says it is a straight line, not a route", () => {
		const estimate = {
			...live,
			mode: "estimate" as const,
			durationSeconds: null,
			estimate: true,
			provider: "straight-line",
		};
		const vi = formatHueRouteSummary(estimate, "vi");
		expect(vi).toContain("đường chim bay");
		expect(vi).toContain("10,4 km");
		expect(vi).not.toContain("phút");
		const en = formatHueRouteSummary(estimate, "en");
		expect(en).toContain("straight line");
		expect(en).not.toContain("min");
	});

	test("duration rounds to whole minutes and never prints zero", () => {
		expect(formatHueRouteDuration(5, "vi")).toBe("1 phút");
		expect(formatHueRouteDuration(90, "vi")).toBe("2 phút");
		expect(formatHueRouteDuration(3_600, "vi")).toBe("60 phút");
		expect(formatHueRouteDuration(90, "en")).toBe("2 min");
		expect(formatHueRouteDuration(Number.NaN, "en")).toBe("—");
	});
});

describe("hue route client", () => {
	const route = {
		mode: "estimate" as const,
		destinationId: "ngo-mon",
		originId: "truong-tien",
		origin: centre,
		destination: [ngoMon.lon, ngoMon.lat] as [number, number],
		distanceMeters: 980,
		durationSeconds: null,
		geometry: {
			type: "LineString" as const,
			coordinates: [centre, [ngoMon.lon, ngoMon.lat]] as [number, number][],
		},
		estimate: true,
		provider: "straight-line",
		externalUrl: hueRouteExternalUrl([ngoMon.lon, ngoMon.lat]),
	};
	const ok = (data: unknown) =>
		new Response(JSON.stringify({ data }), {
			status: 200,
			headers: { "content-type": "application/json" },
		});

	const body = {
		destinationId: "ngo-mon",
		originId: "truong-tien",
	} as const;

	test("accepts coincident endpoints only for an estimate", async () => {
		const same = {
			...route,
			distanceMeters: 0,
			origin: route.destination,
			geometry: hueRouteStraightLine(route.destination, route.destination),
		};
		for (const mode of ["live", "estimate"]) {
			const client = createHueRouteClient(async () => ok({ ...same, mode }));
			expect((await client.run(body)).status).toBe(
				mode === "estimate" ? "ready" : "error",
			);
		}
	});
	test("posts the request as JSON and returns the route", async () => {
		let seen: RequestInit | undefined;
		const client = createHueRouteClient(async (_url, init) => {
			seen = init;
			return ok(route);
		});
		const result = await client.run(body);
		expect(seen?.method).toBe("POST");
		expect(seen?.headers).toEqual({ "content-type": "application/json" });
		expect(seen?.body).toBe(JSON.stringify(body));
		expect(seen?.credentials).toBe("same-origin");
		expect(result).toEqual({ status: "ready", route });
	});

	test("a second request aborts the first and drops its late answer", async () => {
		const resolvers: ((response: Response) => void)[] = [];
		const signals: AbortSignal[] = [];
		const client = createHueRouteClient((_url, init) => {
			signals.push(init?.signal as AbortSignal);
			return new Promise<Response>((resolve) => resolvers.push(resolve));
		});
		const first = client.run(body);
		const second = client.run(body);
		expect(signals[0]?.aborted).toBe(true);
		resolvers[0]?.(ok({ ...route, mode: "live" }));
		resolvers[1]?.(ok(route));
		expect(await first).toEqual({ status: "aborted" });
		expect(await second).toEqual({ status: "ready", route });
	});

	test("clearing aborts the request and reports aborted", async () => {
		let signal: AbortSignal | undefined;
		const client = createHueRouteClient((_url, init) => {
			signal = init?.signal as AbortSignal;
			return new Promise<Response>(() => {});
		});
		const pending = client.run(body);
		client.clear();
		expect(await pending).toEqual({ status: "aborted" });
		expect(signal?.aborted).toBe(true);
	});

	test("an error response becomes a message without the response body", async () => {
		const client = createHueRouteClient(
			async () =>
				new Response(JSON.stringify({ error: "node/5614454822 secret" }), {
					status: 400,
					headers: { "content-type": "application/json" },
				}),
		);
		const result = await client.run(body);
		expect(result).toEqual({ status: "error", message: "route" });
	});

	test("a network failure is reported as a route error", async () => {
		const client = createHueRouteClient(async () => {
			throw new TypeError("network");
		});
		expect(await client.run(body)).toEqual({
			status: "error",
			message: "route",
		});
	});

	test("malformed success bodies are rejected", async () => {
		for (const payload of [
			{},
			null,
			[],
			{ mode: "bus" },
			{ ...route, distanceMeters: "far" },
			{ ...route, geometry: { type: "LineString", coordinates: [centre] } },
		]) {
			const client = createHueRouteClient(async () => ok(payload));
			expect(await client.run(body)).toEqual({
				status: "error",
				message: "route",
			});
		}
	});
});

describe("hue route external link", () => {
	test("keeps every published destination digit, at least six places", () => {
		// Seven published digits are the record's own precision, not noise to round.
		expect(hueRouteExternalUrl([107.5790797, 16.4676837])).toBe(
			"https://www.google.com/maps/dir/?api=1&destination=16.4676837%2C107.5790797",
		);
		expect(hueRouteExternalUrl([107.59, 16.47])).toBe(
			"https://www.google.com/maps/dir/?api=1&destination=16.470000%2C107.590000",
		);
	});
});

describe("hue directions panel", () => {
	const markup = (props: Partial<Parameters<typeof HueDirections>[0]> = {}) =>
		renderToStaticMarkup(
			createElement(HueDirections, {
				destination: {
					id: "ngo-mon",
					name: "Ngọ Môn",
					coordinates: [ngoMon.lon, ngoMon.lat] as [number, number],
				},
				locale: "vi" as const,
				onRoute: () => {},
				...props,
			}),
		);

	test("starts on the published Cầu Trường Tiền origin, with no line yet", () => {
		const html = markup();
		expect(html).toContain("Chỉ đường");
		expect(html).toContain("Cầu Trường Tiền");
		expect(html).toContain('type="submit"');
		expect(html).not.toContain("hue-directions-result");
		// No position is ever requested from the browser.
		expect(html).not.toContain("geolocation");
	});

	test("offers the pick-a-point button only when the parent can take one", () => {
		expect(markup()).not.toContain("Chấm một điểm trên bản đồ");
		expect(markup({ onPickOrigin: () => {} })).toContain(
			"Chấm một điểm trên bản đồ",
		);
	});

	test("a picked point stays disabled until the visitor consents", () => {
		const html = markup({ pickedOrigin: [107.59, 16.47] });
		expect(html).toContain("Điểm bạn đã chọn trên bản đồ");
		expect(html).toContain('type="checkbox"');
		expect(html).toContain('value="picked"');
		// The custom origin is an option, not a default.
		expect(html).toMatch(/<input type="radio" disabled=""[^>]*value="picked"/);
		expect(html).toContain("không đọc vị trí hiện tại");
	});

	test("labels the estimate as a dashed straight line in English too", () => {
		const html = renderToStaticMarkup(
			createElement(HueDirections, {
				destination: {
					id: "ngo-mon",
					coordinates: [ngoMon.lon, ngoMon.lat] as [number, number],
				},
				locale: "en" as const,
				onRoute: () => {},
				onClose: () => {},
			}),
		);
		expect(html).toContain("Directions");
		expect(html).toContain("Starting point");
		expect(html).toContain('aria-label="Close the directions panel"');
		const estimate = toHueRoute({
			assessment: {
				mode: "baseline",
				distanceMeters: 1_000,
				durationSeconds: 80,
				geometry: hueRouteStraightLine(centre, [ngoMon.lon, ngoMon.lat]),
				provider: "dated-baseline",
			},
			destinationId: "ngo-mon",
			originId: "truong-tien",
			origin: centre,
			destination: [ngoMon.lon, ngoMon.lat],
		});
		expect(formatHueRouteSummary(estimate, "en")).toContain("straight line");
	});
});
