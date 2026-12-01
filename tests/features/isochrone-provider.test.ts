import { expect, test } from "bun:test";
import {
	fetchIsochrones,
	parseValhallaIsochrones,
} from "../../src/features/isochrone/provider";

const origin = { lat: 10.7769, lng: 106.7009 };

const fixture = {
	type: "FeatureCollection",
	features: [
		{
			type: "Feature",
			properties: { contour: 20 },
			geometry: {
				type: "Polygon",
				coordinates: [
					[
						[106.6, 10.7],
						[106.8, 10.7],
						[106.8, 10.85],
						[106.6, 10.85],
						[106.6, 10.7],
					],
				],
			},
		},
		{
			type: "Feature",
			properties: { contour: 10 },
			geometry: {
				type: "MultiPolygon",
				coordinates: [
					[
						[
							[106.65, 10.74],
							[106.75, 10.74],
							[106.75, 10.81],
							[106.65, 10.81],
							[106.65, 10.74],
						],
					],
				],
			},
		},
		{
			type: "Feature",
			properties: { contour: 30 },
			geometry: {
				type: "Polygon",
				coordinates: [
					[
						[106.5, 10.6],
						[106.9, 10.6],
						[106.9, 11],
						[106.5, 11],
						[106.5, 10.6],
					],
				],
			},
		},
	],
};

test("parses Valhalla contour features into network bands", () => {
	const result = parseValhallaIsochrones(fixture, origin);
	expect(result).not.toBeNull();
	expect(result?.mode).toBe("network");
	expect(result?.provider).toBe("valhalla");
	expect(result?.origin).toEqual(origin);
	expect(result?.bands.map((band) => band.minutes)).toEqual([10, 20, 30]);
	expect(result?.bands[0].polygon[0]).toEqual([106.65, 10.74]);
	expect(
		result?.bands.every((band) => band.polygon[0] === band.polygon.at(-1)),
	).toBe(true);
});

test("falls back to simulation when ISOCHRONE_URL is unset", async () => {
	const configured = process.env.ISOCHRONE_URL;
	delete process.env.ISOCHRONE_URL;
	try {
		const result = await fetchIsochrones(origin);
		expect(result.mode).toBe("simulated");
		expect(result.provider).toBe("simulated-speed-model");
	} finally {
		if (configured === undefined) delete process.env.ISOCHRONE_URL;
		else process.env.ISOCHRONE_URL = configured;
	}
});

test("falls back to simulation when the network provider rejects", async () => {
	const configured = process.env.ISOCHRONE_URL;
	const originalFetch = globalThis.fetch;
	process.env.ISOCHRONE_URL = "http://127.0.0.1:8123";
	globalThis.fetch = (async () => {
		throw new Error("provider unavailable");
	}) as unknown as typeof fetch;
	try {
		const result = await fetchIsochrones(origin);
		expect(result.mode).toBe("simulated");
	} finally {
		globalThis.fetch = originalFetch;
		if (configured === undefined) delete process.env.ISOCHRONE_URL;
		else process.env.ISOCHRONE_URL = configured;
	}
});
