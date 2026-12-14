import { describe, expect, test } from "bun:test";
import {
	loadDriveTimeWithTraffic,
	parseValhallaContours,
	ValhallaError,
	valhallaHasLiveTraffic,
} from "../../src/features/site-visit/valhalla";

const ring = [
	[105.8, 21.05],
	[105.84, 21.05],
	[105.84, 21.09],
	[105.8, 21.09],
	[105.8, 21.05],
];

function polygon(contour: number, coordinates = [ring]) {
	return {
		type: "Feature",
		geometry: { type: "Polygon", coordinates },
		properties: { metric: "time", contour },
	};
}

function collection(...features: unknown[]) {
	return { type: "FeatureCollection", features };
}

describe("Valhalla drive-time contours", () => {
	test("retries modeled speed when an available traffic service rejects the traffic request", async () => {
		const config = {
			url: new URL("https://routing.example.test/isochrone"),
			statusUrl: new URL("https://routing.example.test/status?verbose=true"),
			token: undefined,
			demo: false,
			trafficRequested: true,
		};
		const requests: Record<string, unknown>[] = [];
		const mock = Object.assign(
			async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
				if (String(input) === config.statusUrl.href)
					return Response.json({ has_live_traffic: true });
				const body = JSON.parse(String(init?.body));
				requests.push(body);
				return body.date_time
					? new Response(null, { status: 400 })
					: Response.json(collection(polygon(30), polygon(20), polygon(10)));
			},
			{ preconnect: fetch.preconnect },
		);
		const result = await loadDriveTimeWithTraffic(
			config,
			{ longitude: 105.82, latitude: 21.07 },
			new AbortController().signal,
			mock,
		);
		expect(requests).toHaveLength(2);
		expect(requests[0].date_time).toEqual({ type: 0 });
		expect(requests[1].date_time).toBeUndefined();
		expect(result.traffic).toBe("unavailable");
		expect(result.contours).toHaveLength(3);
	});

	test("requires both opt-in and a positive traffic feed status", async () => {
		const config = {
			url: new URL("https://routing.example.test/isochrone"),
			statusUrl: new URL("https://routing.example.test/status?verbose=true"),
			token: undefined,
			demo: false,
			trafficRequested: true,
		};
		const status = (body: object): typeof fetch =>
			Object.assign(
				async (input: Parameters<typeof fetch>[0]) => {
					expect(String(input)).toBe(config.statusUrl.href);
					return Response.json(body);
				},
				{ preconnect: fetch.preconnect },
			);
		const signal = new AbortController().signal;
		expect(
			await valhallaHasLiveTraffic(
				config,
				signal,
				status({ has_live_traffic: true }),
			),
		).toBe(true);
		expect(
			await valhallaHasLiveTraffic(
				config,
				signal,
				status({ has_live_traffic: false }),
			),
		).toBe(false);
		expect(
			await valhallaHasLiveTraffic(
				{ ...config, trafficRequested: false },
				signal,
				status({ has_live_traffic: true }),
			),
		).toBe(false);
	});

	test("keeps polygon parts and sorts from the outer contour inward", () => {
		const zones = parseValhallaContours(
			collection(
				polygon(10),
				{
					...polygon(30),
					geometry: { type: "MultiPolygon", coordinates: [[ring], [ring]] },
				},
				polygon(20),
			),
		);
		expect(zones.map(({ properties }) => properties.minutes)).toEqual([
			30, 20, 10,
		]);
		expect(zones[0].geometry.type).toBe("MultiPolygon");
	});

	test("rejects missing or repeated thresholds, open rings and empty rings", () => {
		const outer = polygon(30);
		const middle = polygon(20);
		expect(() => parseValhallaContours(collection(outer, middle))).toThrow(
			ValhallaError,
		);
		expect(() =>
			parseValhallaContours(collection(outer, middle, middle)),
		).toThrow(ValhallaError);
		expect(() =>
			parseValhallaContours(
				collection(outer, middle, polygon(10, [ring.slice(0, -1)])),
			),
		).toThrow(ValhallaError);
		expect(() =>
			parseValhallaContours(collection(outer, middle, polygon(10, [[]]))),
		).toThrow(ValhallaError);
	});
});

test("caller cancellation never retries the traffic request or becomes a 502", async () => {
	const c = new AbortController();
	const reason = new DOMException("Cancelled", "AbortError");
	const config = {
		url: new URL("https://example.test/isochrone"),
		statusUrl: new URL("https://example.test/status"),
		token: undefined,
		demo: false,
		trafficRequested: true,
	};
	let calls = 0;
	const mock = Object.assign(
		async () => {
			calls++;
			if (calls === 1) return Response.json({ has_live_traffic: true });
			c.abort(reason);
			throw c.signal.reason;
		},
		{ preconnect: fetch.preconnect },
	);
	await expect(
		loadDriveTimeWithTraffic(
			config,
			{ longitude: 105, latitude: 21 },
			c.signal,
			mock,
		),
	).rejects.toBe(reason);
	expect(calls).toBe(2);
});
