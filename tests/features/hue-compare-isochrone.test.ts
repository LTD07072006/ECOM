import { describe, expect, test } from "bun:test";
import { GET as getIsochrone } from "../../src/app/api/hue/isochrone/route";
import {
	checkWalkingIsochroneAvailability,
	computeIsochroneOverlap,
	countFeaturesInIsochrone,
	createWalkingIsochroneSession,
	estimatePolygonAreaKm2,
	fetchStrictWalkingIsochrone,
	pointInGeoJsonGeometry,
	pointInPolygonWithHoles,
	WALKING_SCORING_NOTE,
} from "../../src/features/hue/compare-isochrone";
import { distanceKm } from "../../src/features/hue/points";

const SOUTH_BANK_SITE = { lon: 107.585, lat: 16.462 } as const;

/**
 * River + bridge fixture:
 * - Hương River runs west-east around lat 16.4630.
 * - Site A sits on the South Bank (107.585, 16.462).
 * - Opposite-bank POI sits directly across the river on the North Bank
 *   (107.585, 16.4638) — only ~200 m straight line (inside a 500 m radius!).
 * - The only walkable bridge is far east at lon 107.593, so the real walking
 *   polygon covers the South Bank (lon 107.581..107.594, lat 16.459..16.4628)
 *   plus a narrow bridge corridor and small North Bank lobe around the eastern
 *   bridgehead (lon 107.592..107.594, lat 16.4628..16.4642), leaving the
 *   opposite-bank POI OUTSIDE the walking polygon.
 * - An inner hole on the South Bank represents a gated / unwalkable block
 *   (lon 107.5865..107.5880, lat 16.4605..16.4615).
 */
const riverBridgeWalkingPolygon: GeoJSON.Polygon = {
	type: "Polygon",
	coordinates: [
		// Outer ring: South Bank + eastern bridge corridor + small North Bank bridgehead
		[
			[107.581, 16.459],
			[107.594, 16.459],
			[107.594, 16.4642],
			[107.592, 16.4642],
			[107.592, 16.4628],
			[107.581, 16.4628],
			[107.581, 16.459],
		],
		// Inner hole (unwalkable gated courtyard / water basin inside South Bank)
		[
			[107.5865, 16.4605],
			[107.588, 16.4605],
			[107.588, 16.4615],
			[107.5865, 16.4615],
			[107.5865, 16.4605],
		],
	],
};

const poiFeature = (
	id: string,
	name: string,
	kind: string,
	lon: number,
	lat: number,
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, name, kind },
	geometry: { type: "Point", coordinates: [lon, lat] },
});

const companyFeature = (
	id: string,
	name: string,
	sample: boolean,
	lon: number,
	lat: number,
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, name, sample },
	geometry: { type: "Point", coordinates: [lon, lat] },
});

/* ------------------------------------------- river + bridge + hole geometry */

describe("P1.4 · vùng đi bộ thực qua sông, cầu và polygon có lỗ", () => {
	test("POI bờ bên kia gần theo đường thẳng (<250 m) nhưng bị loại khỏi vùng đi bộ thực", () => {
		const oppositeBankPoi = { lon: 107.585, lat: 16.4638 };
		const straightKm = distanceKm(SOUTH_BANK_SITE, oppositeBankPoi);
		expect(straightKm).toBeLessThan(0.25);
		expect(
			pointInGeoJsonGeometry(SOUTH_BANK_SITE, riverBridgeWalkingPolygon),
		).toBe(true);
		expect(
			pointInGeoJsonGeometry(oppositeBankPoi, riverBridgeWalkingPolygon),
		).toBe(false);

		// Bridgehead POI on North Bank reached via the eastern bridge IS inside.
		const bridgeheadNorthPoi = { lon: 107.593, lat: 16.4636 };
		expect(
			pointInGeoJsonGeometry(bridgeheadNorthPoi, riverBridgeWalkingPolygon),
		).toBe(true);

		// POI inside the inner hole is strictly excluded.
		const insideHolePoi = { lon: 107.5872, lat: 16.461 };
		expect(
			pointInPolygonWithHoles(
				insideHolePoi,
				riverBridgeWalkingPolygon.coordinates,
			),
		).toBe(false);

		const pois: GeoJSON.FeatureCollection = {
			type: "FeatureCollection",
			features: [
				poiFeature("poi/south-cafe", "Cà phê Bờ Nam", "cafe", 107.584, 16.4618),
				poiFeature(
					"poi/opposite-bank",
					"Cà phê Bờ Bắc (bên kia sông)",
					"cafe",
					oppositeBankPoi.lon,
					oppositeBankPoi.lat,
				),
				poiFeature(
					"poi/bridgehead-cafe",
					"Cà phê Đầu Cầu Đông",
					"cafe",
					bridgeheadNorthPoi.lon,
					bridgeheadNorthPoi.lat,
				),
				poiFeature(
					"poi/hole-cafe",
					"Cà phê Trong Lỗ Rỗng",
					"cafe",
					insideHolePoi.lon,
					insideHolePoi.lat,
				),
				poiFeature(
					"poi/south-restaurant",
					"Quán Bún Bờ Nam",
					"restaurant",
					107.583,
					16.461,
				),
			],
		};

		const companies: GeoJSON.FeatureCollection = {
			type: "FeatureCollection",
			features: [
				companyFeature("cmp/1", "Công ty Mẫu Bờ Nam", true, 107.5845, 16.4615),
				companyFeature("cmp/2", "Hồ sơ rà soát", false, 107.5845, 16.4615),
				companyFeature(
					"cmp/3",
					"Công ty Bờ Bắc ngoài vùng",
					true,
					oppositeBankPoi.lon,
					oppositeBankPoi.lat,
				),
			],
		};

		const counted = countFeaturesInIsochrone(
			{ pois, companies, industry: "cafe" },
			riverBridgeWalkingPolygon,
		);
		expect(counted.pois).toBe(3); // south-cafe + bridgehead-cafe + south-restaurant
		expect(counted.namedPois).toBe(3);
		expect(counted.competitors).toBe(2); // ONLY south-cafe + bridgehead-cafe (opposite-bank & hole excluded)
		expect(counted.matchedPoiIds).toEqual([
			"poi/south-cafe",
			"poi/bridgehead-cafe",
		]);
		expect(counted.companies).toBe(1); // sample only, inside polygon
		expect(counted.matchedCompanyIds).toEqual(["cmp/1"]);
		// NEVER reuses 500 m radius percentile score.
		expect(counted.percentileScore).toBeNull();
		expect(counted.scoringNote.vi).toBe(WALKING_SCORING_NOTE.vi);
	});

	test("hỗ trợ MultiPolygon, trừ diện tích lỗ và tính phần giao theo từng bên", () => {
		const outerSquare: GeoJSON.Polygon = {
			type: "Polygon",
			coordinates: [
				[
					[107.58, 16.46],
					[107.59, 16.46],
					[107.59, 16.47],
					[107.58, 16.47],
					[107.58, 16.46],
				],
			],
		};
		const squareWithHole: GeoJSON.Polygon = {
			type: "Polygon",
			coordinates: [
				outerSquare.coordinates[0],
				// Quarter-area hole (half width × half height)
				[
					[107.5825, 16.4625],
					[107.5875, 16.4625],
					[107.5875, 16.4675],
					[107.5825, 16.4675],
					[107.5825, 16.4625],
				],
			],
		};

		const areaFull = estimatePolygonAreaKm2(outerSquare);
		const areaHoled = estimatePolygonAreaKm2(squareWithHole);
		expect(areaFull).toBeGreaterThan(1.0);
		expect(areaFull).toBeLessThan(1.3);
		expect(areaHoled / areaFull).toBeCloseTo(0.75, 3);

		// MultiPolygon containment & area
		const multi: GeoJSON.MultiPolygon = {
			type: "MultiPolygon",
			coordinates: [
				outerSquare.coordinates,
				[
					[
						[107.6, 16.46],
						[107.61, 16.46],
						[107.61, 16.47],
						[107.6, 16.47],
						[107.6, 16.46],
					],
				],
			],
		};
		expect(pointInGeoJsonGeometry({ lon: 107.605, lat: 16.465 }, multi)).toBe(
			true,
		);
		expect(estimatePolygonAreaKm2(multi)).toBeCloseTo(areaFull * 2, 3);

		// Asymmetric overlap: box B overlaps the eastern half of A and extends twice as wide.
		const boxB: GeoJSON.Polygon = {
			type: "Polygon",
			coordinates: [
				[
					[107.585, 16.46],
					[107.605, 16.46],
					[107.605, 16.47],
					[107.585, 16.47],
					[107.585, 16.46],
				],
			],
		};
		const overlap = computeIsochroneOverlap(outerSquare, boxB);
		expect(overlap.overlaps).toBe(true);
		expect(overlap.shareOfA).toBeCloseTo(0.5, 1);
		expect(overlap.shareOfB).toBeCloseTo(0.25, 1);
		expect(overlap.percentOfA).toBeCloseTo(50, 0);
		expect(overlap.percentOfB).toBeCloseTo(25, 0);

		// Disjoint polygons
		const farBox: GeoJSON.Polygon = {
			type: "Polygon",
			coordinates: [
				[
					[107.7, 16.5],
					[107.71, 16.5],
					[107.71, 16.51],
					[107.7, 16.51],
					[107.7, 16.5],
				],
			],
		};
		const disjoint = computeIsochroneOverlap(outerSquare, farBox);
		expect(disjoint.overlaps).toBe(false);
		expect(disjoint.overlapAreaKm2).toBe(0);
		expect(disjoint.shareOfA).toBe(0);
		expect(disjoint.shareOfB).toBe(0);
	});
});

/* ------------------------------------------- /api/hue/isochrone strict mode */

describe("GET /api/hue/isochrone strict=1 & check=1", () => {
	test("check=1 báo trạng thái cấu hình và strict=1 trả 503 (KHÔNG vẽ vòng tròn) khi thiếu cấu hình", async () => {
		const prevValhalla = process.env.ECOM_VALHALLA_URL;
		const prevIso = process.env.ISOCHRONE_URL;
		delete process.env.ECOM_VALHALLA_URL;
		delete process.env.ISOCHRONE_URL;

		try {
			const checkRes = await getIsochrone(
				new Request("http://localhost:3000/api/hue/isochrone?check=1"),
			);
			expect(checkRes.status).toBe(200);
			const checkBody = await checkRes.json();
			expect(checkBody.configured).toBe(false);
			expect(checkBody.source).toBe("none");

			const strictRes = await getIsochrone(
				new Request(
					`http://localhost:3000/api/hue/isochrone?lon=${SOUTH_BANK_SITE.lon}&lat=${SOUTH_BANK_SITE.lat}&costing=pedestrian&contours=10&strict=1`,
				),
			);
			expect(strictRes.status).toBe(503);
			const strictBody = await strictRes.json();
			expect(strictBody).toEqual({
				configured: false,
				error: "routing_unconfigured",
				source: "none",
			});
			expect(strictBody.geojson).toBeUndefined();
		} finally {
			if (prevValhalla !== undefined)
				process.env.ECOM_VALHALLA_URL = prevValhalla;
			if (prevIso !== undefined) process.env.ISOCHRONE_URL = prevIso;
		}
	});

	test("strict=1 trả 503 khi Valhalla lỗi và trả polygon thực khi Valhalla phản hồi hợp lệ", async () => {
		const prevValhalla = process.env.ECOM_VALHALLA_URL;
		const prevIso = process.env.ISOCHRONE_URL;
		const prevFetch = globalThis.fetch;
		process.env.ECOM_VALHALLA_URL = "https://valhalla.example.test";
		delete process.env.ISOCHRONE_URL;

		try {
			// check=1 reports configured without leaking URL
			const checkRes = await getIsochrone(
				new Request("http://localhost:3000/api/hue/isochrone?check=1"),
			);
			expect(checkRes.status).toBe(200);
			const checkBody = await checkRes.json();
			expect(checkBody.configured).toBe(true);
			expect(JSON.stringify(checkBody)).not.toContain("valhalla.example.test");

			// Upstream error -> HTTP 503 routing_unavailable (NO fallback circle!)
			globalThis.fetch = (async () =>
				new Response("upstream down", {
					status: 502,
				})) as unknown as typeof fetch;

			const failRes = await getIsochrone(
				new Request(
					`http://localhost:3000/api/hue/isochrone?lon=${SOUTH_BANK_SITE.lon}&lat=${SOUTH_BANK_SITE.lat}&costing=pedestrian&contours=10&strict=1`,
				),
			);
			expect(failRes.status).toBe(503);
			expect(await failRes.json()).toEqual({
				configured: true,
				error: "routing_unavailable",
				source: "none",
			});

			// Valid Valhalla GeoJSON -> HTTP 200 with source: "valhalla"
			globalThis.fetch = (async () =>
				new Response(
					JSON.stringify({
						type: "FeatureCollection",
						features: [
							{
								type: "Feature",
								properties: { contour: 10 },
								geometry: riverBridgeWalkingPolygon,
							},
						],
					}),
					{ status: 200, headers: { "Content-Type": "application/json" } },
				)) as unknown as typeof fetch;

			const okRes = await getIsochrone(
				new Request(
					`http://localhost:3000/api/hue/isochrone?lon=${SOUTH_BANK_SITE.lon}&lat=${SOUTH_BANK_SITE.lat}&costing=pedestrian&contours=10&strict=1`,
				),
			);
			expect(okRes.status).toBe(200);
			const okBody = await okRes.json();
			expect(okBody.configured).toBe(true);
			expect(okBody.source).toBe("valhalla");
			expect(okBody.provider).toBe("valhalla");
			expect(okBody.geojson.features).toHaveLength(1);
			expect(okBody.geojson.features[0]?.geometry).toEqual(
				riverBridgeWalkingPolygon,
			);
		} finally {
			globalThis.fetch = prevFetch;
			if (prevValhalla !== undefined)
				process.env.ECOM_VALHALLA_URL = prevValhalla;
			else delete process.env.ECOM_VALHALLA_URL;
			if (prevIso !== undefined) process.env.ISOCHRONE_URL = prevIso;
		}
	});
});

/* ------------------------------------------- client fetch & session guards */

describe("fetchStrictWalkingIsochrone & quay lại chế độ bán kính", () => {
	test("từ chối phản hồi fallback circle, xử lý thiếu key, mất mạng, 429, timeout và polygon rỗng", async () => {
		// 1. Missing key / unconfigured (503)
		const unconfigured = await fetchStrictWalkingIsochrone(
			SOUTH_BANK_SITE,
			10,
			{
				fetchImpl: (async () =>
					new Response(
						JSON.stringify({
							configured: false,
							error: "routing_unconfigured",
							source: "none",
						}),
						{ status: 503 },
					)) as unknown as typeof fetch,
			},
		);
		expect(unconfigured.ok).toBe(false);
		if (!unconfigured.ok) {
			expect(unconfigured.code).toBe("routing_unconfigured");
			expect(unconfigured.configured).toBe(false);
			expect(unconfigured.percentileScore).toBeNull();
		}

		// 2. Strictly reject fallback circle payload even if HTTP 200
		const rejectedFallback = await fetchStrictWalkingIsochrone(
			SOUTH_BANK_SITE,
			10,
			{
				fetchImpl: (async () =>
					new Response(
						JSON.stringify({
							provider: "fallback",
							source: "fallback",
							geojson: {
								type: "FeatureCollection",
								features: [
									{
										type: "Feature",
										properties: { minutes: 10, provider: "fallback" },
										geometry: riverBridgeWalkingPolygon,
									},
								],
							},
						}),
						{ status: 200 },
					)) as unknown as typeof fetch,
			},
		);
		expect(rejectedFallback.ok).toBe(false);
		if (!rejectedFallback.ok) {
			expect(rejectedFallback.code).toBe("fallback_rejected");
		}

		// 3. Network error
		const netErr = await fetchStrictWalkingIsochrone(SOUTH_BANK_SITE, 5, {
			fetchImpl: (async () => {
				throw new TypeError("Failed to fetch");
			}) as unknown as typeof fetch,
		});
		expect(netErr.ok).toBe(false);
		if (!netErr.ok) expect(netErr.code).toBe("network_error");

		// 4. Rate limit (429)
		const limited = await fetchStrictWalkingIsochrone(SOUTH_BANK_SITE, 15, {
			fetchImpl: (async () =>
				new Response(JSON.stringify({ error: "Too many requests" }), {
					status: 429,
					headers: { "Retry-After": "12" },
				})) as unknown as typeof fetch,
		});
		expect(limited.ok).toBe(false);
		if (!limited.ok) {
			expect(limited.code).toBe("rate_limited");
			expect(limited.retryAfterSeconds).toBe(12);
		}

		// 5. Empty polygon
		const emptyPoly = await fetchStrictWalkingIsochrone(SOUTH_BANK_SITE, 10, {
			fetchImpl: (async () =>
				new Response(
					JSON.stringify({
						provider: "valhalla",
						source: "valhalla",
						geojson: { type: "FeatureCollection", features: [] },
					}),
					{ status: 200 },
				)) as unknown as typeof fetch,
		});
		expect(emptyPoly.ok).toBe(false);
		if (!emptyPoly.ok) expect(emptyPoly.code).toBe("empty_polygon");

		// 6. Timeout
		const timedOut = await fetchStrictWalkingIsochrone(SOUTH_BANK_SITE, 10, {
			timeoutMs: 25,
			fetchImpl: ((_url: unknown, init?: RequestInit) =>
				new Promise((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () => {
						reject(new DOMException("Aborted", "AbortError"));
					});
				})) as unknown as typeof fetch,
		});
		expect(timedOut.ok).toBe(false);
		if (!timedOut.ok) expect(timedOut.code).toBe("timeout");
	});

	test("checkWalkingIsochroneAvailability phát hiện trạng thái cấu hình", async () => {
		const avail = await checkWalkingIsochroneAvailability({
			fetchImpl: (async () =>
				new Response(JSON.stringify({ configured: false, source: "none" }), {
					status: 200,
				})) as unknown as typeof fetch,
		});
		expect(avail).toEqual({
			configured: false,
			provider: "none",
			source: "none",
			reachable: true,
		});
	});

	test("quay lại chế độ bán kính hủy yêu cầu đang chạy và loại bỏ kết quả trả về muộn", async () => {
		let abortedBySwitch = false;
		const deferred: { resolve?: (res: Response) => void } = {};

		const delayedFetch = ((_url: unknown, init?: RequestInit) =>
			new Promise<Response>((resolve) => {
				deferred.resolve = resolve;
				init?.signal?.addEventListener("abort", () => {
					abortedBySwitch = true;
					resolve(
						new Response(
							JSON.stringify({
								provider: "valhalla",
								source: "valhalla",
								geojson: {
									type: "FeatureCollection",
									features: [
										{
											type: "Feature",
											properties: { minutes: 10, provider: "valhalla" },
											geometry: riverBridgeWalkingPolygon,
										},
									],
								},
							}),
							{ status: 200 },
						),
					);
				});
			})) as unknown as typeof fetch;

		const session = createWalkingIsochroneSession({ fetchImpl: delayedFetch });
		const pending = session.fetchWalking(SOUTH_BANK_SITE, 10);
		expect(session.getMode()).toEqual({ kind: "walking", minutes: 10 });

		// User switches back to 500 m radius mode while walking request is still in-flight.
		const radiusMode = session.switchToRadiusMode(0.5);
		expect(radiusMode).toEqual({ kind: "radius", radiusKm: 0.5 });
		expect(session.getMode()).toEqual({ kind: "radius", radiusKm: 0.5 });
		expect(abortedBySwitch).toBe(true);

		// Even if the delayed response resolves late, the session drops it as stale.
		deferred.resolve?.(new Response("{}", { status: 200 }));
		const outcome = await pending;
		expect(outcome).toEqual({ stale: true, result: null });
	});
});
