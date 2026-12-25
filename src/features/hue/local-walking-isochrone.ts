/**
 * Local road-network walking isochrone engine for Huế.
 *
 * Pure TypeScript module: zero external dependencies, no React, no DOM.
 * Builds a bbox-clipped undirected graph from `public/hue/roads.geojson`,
 * runs binary-heap Dijkstra at 4.5 km/h (5 / 10 / 15 min), and extracts a
 * concave corridor polygon via a local raster distance field + Marching
 * Squares so walking catchments follow streets and bridges and never jump
 * across the Hương River.
 *
 * NOTE: Strict Valhalla-only contracts in `/api/hue/isochrone` and
 * `compare-isochrone.ts` remain untouched. This module is strictly labeled
 * `source: "local-road-graph"` and NEVER reuses 500 m radius benchmarks.
 */

import {
	estimatePolygonAreaKm2,
	WALKING_SCORING_NOTE,
	type WalkingIsochroneMinutes,
} from "./compare-isochrone";
import type { Data } from "./model";
import type { Coordinates } from "./points";

/* --------------------------------------------------------------- constants */

export const LOCAL_WALKING_SPEED_KMH = 4.5;

const EXCLUDED_ROAD_KINDS = new Set([
	"motorway",
	"motorway_link",
	"construction",
	"proposed",
	"corridor",
]);

const SNAP_SCALE = 1e6; // 1e-6 deg ≈ 0.11 m
const CLIP_PADDING_M = 250;
const MAX_ORIGIN_SNAP_M = 250;
const DEFAULT_BUFFER_M = 45;
const DEFAULT_CELL_SIZE_M = 18;
const MIN_RING_AREA_M2 = 1;

const BRIDGE_NAME_PATTERN = /(?:^|[\s(\-])cầu(?:$|[\s)\-])/i;
const BRIDGE_EN_PATTERN = /\bbridge\b/i;

/* ------------------------------------------------------------------- types */

export type LocalWalkingIsochroneOptions = {
	bufferM?: number;
	cellSizeM?: number;
};

export type LocalWalkingIsochroneFailureReason =
	| "roads_missing"
	| "no_nearby_road"
	| "empty_polygon";

export type LocalWalkingIsochroneSuccess = {
	ok: true;
	source: "local-road-graph";
	costing: "pedestrian";
	speedKmh: number;
	minutes: WalkingIsochroneMinutes;
	geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
	areaKm2: number;
	reachedRoadKm: number;
	reachedNodes: number;
	bridgesCrossed: string[];
	percentileScore: null;
	note: { vi: string; en: string };
};

export type LocalWalkingIsochroneFailure = {
	ok: false;
	source: "local-road-graph";
	reason: LocalWalkingIsochroneFailureReason;
};

export type LocalWalkingIsochroneResult =
	| LocalWalkingIsochroneSuccess
	| LocalWalkingIsochroneFailure;

/* ---------------------------------------------------------- projection/math */

function metresPerDegreeAt(latDeg: number): {
	mPerDegLon: number;
	mPerDegLat: number;
} {
	const rad = (latDeg * Math.PI) / 180;
	const mPerDegLat =
		111_132.92 - 559.82 * Math.cos(2 * rad) + 1.175 * Math.cos(4 * rad);
	const mPerDegLon = 111_412.84 * Math.cos(rad) - 93.5 * Math.cos(3 * rad);
	return {
		mPerDegLon: Math.max(1e-6, mPerDegLon),
		mPerDegLat: Math.max(1e-6, mPerDegLat),
	};
}

function roundCoord(value: number): number {
	return Math.round(value * SNAP_SCALE) / SNAP_SCALE;
}

function detectBridgeName(props: Record<string, unknown>): string | null {
	const name = typeof props.name === "string" ? props.name.trim() : "";
	if (!name) return null;
	if (
		props.bridge === true ||
		props.bridge === "yes" ||
		BRIDGE_NAME_PATTERN.test(name) ||
		BRIDGE_EN_PATTERN.test(name)
	) {
		return name;
	}
	return null;
}

/* ------------------------------------------------------------ binary heap */

class MinHeap {
	private readonly nodes: number[] = [];
	private readonly keys: number[] = [];

	get size(): number {
		return this.nodes.length;
	}

	push(node: number, key: number): void {
		const i = this.nodes.length;
		this.nodes.push(node);
		this.keys.push(key);
		this.siftUp(i);
	}

	pop(): { node: number; key: number } | null {
		const n = this.nodes.length;
		if (n === 0) return null;
		const topNode = this.nodes[0];
		const topKey = this.keys[0];
		const lastNode = this.nodes.pop() as number;
		const lastKey = this.keys.pop() as number;
		if (n > 1) {
			this.nodes[0] = lastNode;
			this.keys[0] = lastKey;
			this.siftDown(0);
		}
		return { node: topNode, key: topKey };
	}

	private siftUp(index: number): void {
		let i = index;
		while (i > 0) {
			const parent = (i - 1) >> 1;
			if (this.keys[i] >= this.keys[parent]) break;
			this.swap(i, parent);
			i = parent;
		}
	}

	private siftDown(index: number): void {
		let i = index;
		const n = this.nodes.length;
		while (true) {
			const left = (i << 1) + 1;
			const right = left + 1;
			let smallest = i;
			if (left < n && this.keys[left] < this.keys[smallest]) smallest = left;
			if (right < n && this.keys[right] < this.keys[smallest]) smallest = right;
			if (smallest === i) break;
			this.swap(i, smallest);
			i = smallest;
		}
	}

	private swap(a: number, b: number): void {
		const tn = this.nodes[a];
		const tk = this.keys[a];
		this.nodes[a] = this.nodes[b];
		this.keys[a] = this.keys[b];
		this.nodes[b] = tn;
		this.keys[b] = tk;
	}
}

/* ----------------------------------------------------------- graph builder */

type Edge = {
	to: number;
	len: number;
	bridgeName: string | null;
};

type RawSegment = {
	u: number;
	v: number;
	ax: number;
	ay: number;
	bx: number;
	by: number;
	len: number;
	bridgeName: string | null;
};

type ActiveSegment = {
	ax: number;
	ay: number;
	bx: number;
	by: number;
	remA: number;
	remB: number;
};

function lineStringsOf(
	geometry: GeoJSON.Geometry | null,
): GeoJSON.Position[][] {
	if (!geometry) return [];
	if (geometry.type === "LineString") {
		return geometry.coordinates.length >= 2 ? [geometry.coordinates] : [];
	}
	if (geometry.type === "MultiLineString") {
		return geometry.coordinates.filter((line) => line.length >= 2);
	}
	return [];
}

function pointToSegmentProjection(
	ax: number,
	ay: number,
	bx: number,
	by: number,
): { t: number; px: number; py: number; distSq: number } {
	const dx = bx - ax;
	const dy = by - ay;
	const lenSq = dx * dx + dy * dy;
	if (lenSq <= 1e-12) {
		return { t: 0, px: ax, py: ay, distSq: ax * ax + ay * ay };
	}
	const rawT = -(ax * dx + ay * dy) / lenSq;
	const t = rawT < 0 ? 0 : rawT > 1 ? 1 : rawT;
	const px = ax + t * dx;
	const py = ay + t * dy;
	return { t, px, py, distSq: px * px + py * py };
}

/* ----------------------------------------------- marching squares polygons */

type Point2D = [number, number];

function signedRingArea(ring: readonly Point2D[]): number {
	let twiceArea = 0;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
		twiceArea += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
	}
	return twiceArea / 2;
}

function pointInPlanarRing(
	px: number,
	py: number,
	ring: readonly Point2D[],
): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
		const xi = ring[i][0];
		const yi = ring[i][1];
		const xj = ring[j][0];
		const yj = ring[j][1];
		const intersects =
			yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
		if (intersects) inside = !inside;
	}
	return inside;
}

/**
 * Extracts closed contour rings from a padded scalar field where values > 0
 * are interior. Outer rings are emitted CCW (positive signed area) and inner
 * holes are emitted CW (negative signed area).
 *
 * Edge indexing:
 * - Bottom horizontal edge of cell (c, r): `2 * (r * cols + c)`
 * - Top horizontal edge of cell (c, r):    `2 * ((r + 1) * cols + c)`
 * - Left vertical edge of cell (c, r):     `2 * (r * cols + c) + 1`
 * - Right vertical edge of cell (c, r):    `2 * (r * cols + (c + 1)) + 1`
 *
 * Corner bitmask (row increases upward / north):
 *   bit 0 (1): bottom-left  (c, r)
 *   bit 1 (2): bottom-right (c + 1, r)
 *   bit 2 (4): top-right    (c + 1, r + 1)
 *   bit 3 (8): top-left     (c, r + 1)
 */
function extractContourRings(
	sdf: Float32Array,
	cols: number,
	rows: number,
	minX: number,
	minY: number,
	cellSizeM: number,
): Point2D[][] {
	// For each directed segment we record startEdge -> list of endEdges.
	// Almost every edge has out-degree 1; saddle cases can visit an edge twice
	// only from separate cells with opposite directions.
	const outgoing = new Map<number, number[]>();
	const edgePoints = new Map<number, Point2D>();

	const interp = (a: number, b: number): number => {
		const denom = a - b;
		if (Math.abs(denom) < 1e-9) return 0.5;
		const t = a / denom;
		return t < 0 ? 0 : t > 1 ? 1 : t;
	};

	const hEdge = (c: number, r: number): number => {
		const key = 2 * (r * cols + c);
		if (!edgePoints.has(key)) {
			const v0 = sdf[r * cols + c];
			const v1 = sdf[r * cols + c + 1];
			const t = interp(v0, v1);
			edgePoints.set(key, [minX + (c + t) * cellSizeM, minY + r * cellSizeM]);
		}
		return key;
	};

	const vEdge = (c: number, r: number): number => {
		const key = 2 * (r * cols + c) + 1;
		if (!edgePoints.has(key)) {
			const v0 = sdf[r * cols + c];
			const v1 = sdf[(r + 1) * cols + c];
			const t = interp(v0, v1);
			edgePoints.set(key, [minX + c * cellSizeM, minY + (r + t) * cellSizeM]);
		}
		return key;
	};

	const addSeg = (from: number, to: number): void => {
		let list = outgoing.get(from);
		if (!list) {
			list = [];
			outgoing.set(from, list);
		}
		list.push(to);
	};

	for (let r = 0; r < rows - 1; r += 1) {
		for (let c = 0; c < cols - 1; c += 1) {
			const bl = sdf[r * cols + c];
			const br = sdf[r * cols + c + 1];
			const tr = sdf[(r + 1) * cols + c + 1];
			const tl = sdf[(r + 1) * cols + c];

			let mask = 0;
			if (bl > 0) mask |= 1;
			if (br > 0) mask |= 2;
			if (tr > 0) mask |= 4;
			if (tl > 0) mask |= 8;
			if (mask === 0 || mask === 15) continue;

			// Segments oriented so interior (value > 0) lies to the LEFT.
			// Bottom = B, Right = R, Top = T, Left = L.
			const B = () => hEdge(c, r);
			const T = () => hEdge(c, r + 1);
			const L = () => vEdge(c, r);
			const R = () => vEdge(c + 1, r);

			switch (mask) {
				case 1:
					addSeg(B(), L());
					break;
				case 2:
					addSeg(R(), B());
					break;
				case 3:
					addSeg(R(), L());
					break;
				case 4:
					addSeg(T(), R());
					break;
				case 5: {
					const center = (bl + br + tr + tl) * 0.25;
					if (center > 0) {
						addSeg(B(), R());
						addSeg(T(), L());
					} else {
						addSeg(B(), L());
						addSeg(T(), R());
					}
					break;
				}
				case 6:
					addSeg(T(), B());
					break;
				case 7:
					addSeg(T(), L());
					break;
				case 8:
					addSeg(L(), T());
					break;
				case 9:
					addSeg(B(), T());
					break;
				case 10: {
					const center = (bl + br + tr + tl) * 0.25;
					if (center > 0) {
						addSeg(L(), B());
						addSeg(R(), T());
					} else {
						addSeg(L(), T());
						addSeg(R(), B());
					}
					break;
				}
				case 11:
					addSeg(R(), T());
					break;
				case 12:
					addSeg(L(), R());
					break;
				case 13:
					addSeg(B(), R());
					break;
				case 14:
					addSeg(L(), B());
					break;
			}
		}
	}

	const rings: Point2D[][] = [];
	for (const [startEdge, initialTargets] of outgoing.entries()) {
		while (initialTargets.length > 0) {
			const ring: Point2D[] = [];
			let curr = startEdge;
			let guard = 0;
			const maxSteps = edgePoints.size + 4;

			while (guard < maxSteps) {
				guard += 1;
				const pt = edgePoints.get(curr);
				if (!pt) break;
				ring.push(pt);
				const nextList = outgoing.get(curr);
				if (!nextList || nextList.length === 0) break;
				const next = nextList.pop() as number;
				if (next === startEdge) {
					ring.push(edgePoints.get(startEdge) as Point2D);
					break;
				}
				curr = next;
			}

			if (
				ring.length >= 4 &&
				ring[0][0] === ring[ring.length - 1][0] &&
				ring[0][1] === ring[ring.length - 1][1]
			) {
				rings.push(ring);
			}
		}
	}

	return rings;
}

function buildPolygonGeometry(
	rings: Point2D[][],
	originLon: number,
	originLat: number,
	mPerDegLon: number,
	mPerDegLat: number,
): GeoJSON.Polygon | GeoJSON.MultiPolygon | null {
	type RingInfo = {
		ring: Point2D[];
		area: number;
		absArea: number;
		minX: number;
		minY: number;
		maxX: number;
		maxY: number;
	};

	const outers: RingInfo[] = [];
	const holes: RingInfo[] = [];

	for (const ring of rings) {
		const area = signedRingArea(ring);
		const absArea = Math.abs(area);
		if (absArea < MIN_RING_AREA_M2) continue;

		let minX = Number.POSITIVE_INFINITY;
		let minY = Number.POSITIVE_INFINITY;
		let maxX = Number.NEGATIVE_INFINITY;
		let maxY = Number.NEGATIVE_INFINITY;
		for (const [x, y] of ring) {
			if (x < minX) minX = x;
			if (x > maxX) maxX = x;
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
		}
		const info: RingInfo = { ring, area, absArea, minX, minY, maxX, maxY };
		if (area > 0) outers.push(info);
		else holes.push(info);
	}

	if (outers.length === 0) return null;

	// Sort largest outer first for deterministic MultiPolygon ordering.
	outers.sort((a, b) => b.absArea - a.absArea);

	const assignedHoles: Point2D[][][] = outers.map(() => []);
	for (const hole of holes) {
		const sample = hole.ring[0];
		let bestIdx = -1;
		let bestArea = Number.POSITIVE_INFINITY;
		for (let i = 0; i < outers.length; i += 1) {
			const o = outers[i];
			if (
				hole.minX < o.minX ||
				hole.maxX > o.maxX ||
				hole.minY < o.minY ||
				hole.maxY > o.maxY
			) {
				continue;
			}
			if (
				o.absArea < bestArea &&
				pointInPlanarRing(sample[0], sample[1], o.ring)
			) {
				bestArea = o.absArea;
				bestIdx = i;
			}
		}
		if (bestIdx >= 0) {
			assignedHoles[bestIdx].push(hole.ring);
		}
	}

	const toGeoRing = (ring: Point2D[]): GeoJSON.Position[] => {
		const out: GeoJSON.Position[] = ring.map(([x, y]) => [
			roundCoord(originLon + x / mPerDegLon),
			roundCoord(originLat + y / mPerDegLat),
		]);
		// Ensure exact closure after rounding.
		out[out.length - 1] = [out[0][0], out[0][1]];
		return out;
	};

	const polygons: GeoJSON.Position[][][] = outers.map((outer, idx) => [
		toGeoRing(outer.ring),
		...assignedHoles[idx].map(toGeoRing),
	]);

	if (polygons.length === 1) {
		return { type: "Polygon", coordinates: polygons[0] };
	}
	return { type: "MultiPolygon", coordinates: polygons };
}

/* ------------------------------------------------------------------- engine */

/**
 * Computes a local road-network walking isochrone polygon around `origin`
 * using Huế's published `roads.geojson` graph.
 */
export function computeLocalRoadWalkingIsochrone(
	data: Pick<Data, "roads"> | Data | null | undefined,
	origin: Coordinates,
	minutes: WalkingIsochroneMinutes,
	options?: LocalWalkingIsochroneOptions,
): LocalWalkingIsochroneResult {
	const features = data?.roads?.features;
	if (!Array.isArray(features) || features.length === 0) {
		return {
			ok: false,
			source: "local-road-graph",
			reason: "roads_missing",
		};
	}

	if (
		!origin ||
		!Number.isFinite(origin.lon) ||
		!Number.isFinite(origin.lat) ||
		!Number.isFinite(minutes) ||
		minutes <= 0
	) {
		return {
			ok: false,
			source: "local-road-graph",
			reason: "no_nearby_road",
		};
	}

	const maxMeters = minutes * ((LOCAL_WALKING_SPEED_KMH * 1000) / 60);
	const bufferM = Math.max(
		10,
		Math.min(options?.bufferM ?? DEFAULT_BUFFER_M, 120),
	);
	const cellSizeM = Math.max(
		6,
		Math.min(options?.cellSizeM ?? DEFAULT_CELL_SIZE_M, 50),
	);

	const { mPerDegLon, mPerDegLat } = metresPerDegreeAt(origin.lat);
	const clipM = maxMeters + CLIP_PADDING_M;
	const minLon = origin.lon - clipM / mPerDegLon;
	const maxLon = origin.lon + clipM / mPerDegLon;
	const minLat = origin.lat - clipM / mPerDegLat;
	const maxLat = origin.lat + clipM / mPerDegLat;

	// Build undirected graph with vertices quantized to 1e-6 deg (~0.11 m).
	const nodeKeyToId = new Map<string, number>();
	const nodeX: number[] = [];
	const nodeY: number[] = [];
	const adj: Edge[][] = [];
	const rawSegments: RawSegment[] = [];
	const seenUndirected = new Set<string>();

	const getOrCreateNode = (lon: number, lat: number): number => {
		const qlon = Math.round(lon * SNAP_SCALE);
		const qlat = Math.round(lat * SNAP_SCALE);
		const key = `${qlon},${qlat}`;
		const existing = nodeKeyToId.get(key);
		if (existing !== undefined) return existing;
		const id = nodeX.length;
		nodeKeyToId.set(key, id);
		nodeX.push((qlon / SNAP_SCALE - origin.lon) * mPerDegLon);
		nodeY.push((qlat / SNAP_SCALE - origin.lat) * mPerDegLat);
		adj.push([]);
		return id;
	};

	const addEdge = (
		u: number,
		v: number,
		len: number,
		bridgeName: string | null,
	): void => {
		if (u === v || len <= 0) return;
		const a = u < v ? u : v;
		const b = u < v ? v : u;
		const edgeKey = `${a}:${b}`;
		if (seenUndirected.has(edgeKey)) return;
		seenUndirected.add(edgeKey);
		adj[u].push({ to: v, len, bridgeName });
		adj[v].push({ to: u, len, bridgeName });
		rawSegments.push({
			u,
			v,
			ax: nodeX[u],
			ay: nodeY[u],
			bx: nodeX[v],
			by: nodeY[v],
			len,
			bridgeName,
		});
	};

	for (const feature of features) {
		const props = (feature.properties ?? {}) as Record<string, unknown>;
		const kind = typeof props.kind === "string" ? props.kind.trim() : "";
		if (EXCLUDED_ROAD_KINDS.has(kind)) continue;

		const bridgeName = detectBridgeName(props);
		const lines = lineStringsOf(feature.geometry);
		for (const coords of lines) {
			for (let i = 0; i < coords.length - 1; i += 1) {
				const c0 = coords[i];
				const c1 = coords[i + 1];
				const lon0 = c0[0];
				const lat0 = c0[1];
				const lon1 = c1[0];
				const lat1 = c1[1];
				if (
					!Number.isFinite(lon0) ||
					!Number.isFinite(lat0) ||
					!Number.isFinite(lon1) ||
					!Number.isFinite(lat1)
				) {
					continue;
				}
				// Segment bbox clip.
				if (Math.max(lon0, lon1) < minLon || Math.min(lon0, lon1) > maxLon) {
					continue;
				}
				if (Math.max(lat0, lat1) < minLat || Math.min(lat0, lat1) > maxLat) {
					continue;
				}

				const u = getOrCreateNode(lon0, lat0);
				const v = getOrCreateNode(lon1, lat1);
				if (u === v) continue;
				const len = Math.hypot(nodeX[v] - nodeX[u], nodeY[v] - nodeY[u]);
				addEdge(u, v, len, bridgeName);
			}
		}
	}

	if (rawSegments.length === 0) {
		return {
			ok: false,
			source: "local-road-graph",
			reason: "no_nearby_road",
		};
	}

	// Snap origin to nearest road segment projection.
	let bestSegIdx = -1;
	let bestDistSq = Number.POSITIVE_INFINITY;
	let bestT = 0;
	let bestPx = 0;
	let bestPy = 0;

	for (let i = 0; i < rawSegments.length; i += 1) {
		const seg = rawSegments[i];
		const proj = pointToSegmentProjection(seg.ax, seg.ay, seg.bx, seg.by);
		if (proj.distSq < bestDistSq) {
			bestDistSq = proj.distSq;
			bestSegIdx = i;
			bestT = proj.t;
			bestPx = proj.px;
			bestPy = proj.py;
		}
	}

	if (bestSegIdx < 0 || Math.sqrt(bestDistSq) > MAX_ORIGIN_SNAP_M) {
		return {
			ok: false,
			source: "local-road-graph",
			reason: "no_nearby_road",
		};
	}

	const snapSeg = rawSegments[bestSegIdx];
	let startNode: number;
	if (bestT <= 1e-6) {
		startNode = snapSeg.u;
	} else if (bestT >= 1 - 1e-6) {
		startNode = snapSeg.v;
	} else {
		// Split the snapped segment at the projected point so origin starts
		// directly on the network.
		startNode = nodeX.length;
		nodeX.push(bestPx);
		nodeY.push(bestPy);
		adj.push([]);
		const lenU = Math.hypot(bestPx - snapSeg.ax, bestPy - snapSeg.ay);
		const lenV = Math.hypot(snapSeg.bx - bestPx, snapSeg.by - bestPy);
		adj[startNode].push({
			to: snapSeg.u,
			len: lenU,
			bridgeName: snapSeg.bridgeName,
		});
		adj[snapSeg.u].push({
			to: startNode,
			len: lenU,
			bridgeName: snapSeg.bridgeName,
		});
		adj[startNode].push({
			to: snapSeg.v,
			len: lenV,
			bridgeName: snapSeg.bridgeName,
		});
		adj[snapSeg.v].push({
			to: startNode,
			len: lenV,
			bridgeName: snapSeg.bridgeName,
		});
	}

	// Binary-heap Dijkstra up to `maxMeters`.
	const nodeCount = nodeX.length;
	const dist = new Float64Array(nodeCount);
	dist.fill(Number.POSITIVE_INFINITY);
	dist[startNode] = 0;

	const heap = new MinHeap();
	heap.push(startNode, 0);

	let reachedNodes = 0;
	while (heap.size > 0) {
		const top = heap.pop() as { node: number; key: number };
		if (top.key > dist[top.node]) continue;
		if (top.key > maxMeters) break;
		reachedNodes += 1;

		const neighbors = adj[top.node];
		for (let i = 0; i < neighbors.length; i += 1) {
			const edge = neighbors[i];
			const nd = top.key + edge.len;
			if (nd < dist[edge.to] && nd <= maxMeters) {
				dist[edge.to] = nd;
				heap.push(edge.to, nd);
			}
		}
	}

	// Collect reached and partially reached undirected segments.
	const activeSegments: ActiveSegment[] = [];
	const bridgesSet = new Set<string>();
	let reachedRoadM = 0;

	for (const seg of rawSegments) {
		const du = dist[seg.u];
		const dv = dist[seg.v];
		const uReached = du <= maxMeters;
		const vReached = dv <= maxMeters;

		if (uReached && vReached) {
			reachedRoadM += seg.len;
			if (seg.bridgeName) bridgesSet.add(seg.bridgeName);
			activeSegments.push({
				ax: seg.ax,
				ay: seg.ay,
				bx: seg.bx,
				by: seg.by,
				remA: maxMeters - du,
				remB: maxMeters - dv,
			});
		} else if (uReached && du < maxMeters) {
			const frac = Math.min(1, (maxMeters - du) / seg.len);
			reachedRoadM += seg.len * frac;
			if (seg.bridgeName && frac > 0.25) bridgesSet.add(seg.bridgeName);
			activeSegments.push({
				ax: seg.ax,
				ay: seg.ay,
				bx: seg.ax + frac * (seg.bx - seg.ax),
				by: seg.ay + frac * (seg.by - seg.ay),
				remA: maxMeters - du,
				remB: 0,
			});
		} else if (vReached && dv < maxMeters) {
			const frac = Math.min(1, (maxMeters - dv) / seg.len);
			reachedRoadM += seg.len * frac;
			if (seg.bridgeName && frac > 0.25) bridgesSet.add(seg.bridgeName);
			activeSegments.push({
				ax: seg.bx,
				ay: seg.by,
				bx: seg.bx + frac * (seg.ax - seg.bx),
				by: seg.by + frac * (seg.ay - seg.by),
				remA: maxMeters - dv,
				remB: 0,
			});
		}
	}

	if (activeSegments.length === 0) {
		// Edge case: isolated very short snapped edge near origin.
		activeSegments.push({
			ax: bestPx,
			ay: bestPy,
			bx: bestPx,
			by: bestPy,
			remA: maxMeters,
			remB: maxMeters,
		});
	}

	// Build padded local raster signed-distance field around active segments.
	let extMinX = Number.POSITIVE_INFINITY;
	let extMinY = Number.POSITIVE_INFINITY;
	let extMaxX = Number.NEGATIVE_INFINITY;
	let extMaxY = Number.NEGATIVE_INFINITY;
	for (const seg of activeSegments) {
		if (seg.ax < extMinX) extMinX = seg.ax;
		if (seg.bx < extMinX) extMinX = seg.bx;
		if (seg.ax > extMaxX) extMaxX = seg.ax;
		if (seg.bx > extMaxX) extMaxX = seg.bx;
		if (seg.ay < extMinY) extMinY = seg.ay;
		if (seg.by < extMinY) extMinY = seg.by;
		if (seg.ay > extMaxY) extMaxY = seg.ay;
		if (seg.by > extMaxY) extMaxY = seg.by;
	}

	const padM = bufferM + cellSizeM * 2;
	const gridMinX = extMinX - padM;
	const gridMinY = extMinY - padM;
	const cols = Math.ceil((extMaxX + padM - gridMinX) / cellSizeM) + 1;
	const rows = Math.ceil((extMaxY + padM - gridMinY) / cellSizeM) + 1;

	const sdf = new Float32Array(cols * rows);
	sdf.fill(-1e6);

	for (const seg of activeSegments) {
		const dx = seg.bx - seg.ax;
		const dy = seg.by - seg.ay;
		const lenSq = dx * dx + dy * dy;
		const segMaxR = Math.min(bufferM, Math.max(seg.remA, seg.remB));
		if (segMaxR <= 0) continue;

		const c0 = Math.max(
			1,
			Math.floor((Math.min(seg.ax, seg.bx) - segMaxR - gridMinX) / cellSizeM),
		);
		const c1 = Math.min(
			cols - 2,
			Math.ceil((Math.max(seg.ax, seg.bx) + segMaxR - gridMinX) / cellSizeM),
		);
		const r0 = Math.max(
			1,
			Math.floor((Math.min(seg.ay, seg.by) - segMaxR - gridMinY) / cellSizeM),
		);
		const r1 = Math.min(
			rows - 2,
			Math.ceil((Math.max(seg.ay, seg.by) + segMaxR - gridMinY) / cellSizeM),
		);

		for (let r = r0; r <= r1; r += 1) {
			const gy = gridMinY + r * cellSizeM;
			const rowOffset = r * cols;
			for (let c = c0; c <= c1; c += 1) {
				const gx = gridMinX + c * cellSizeM;
				let t = 0;
				let distToSeg: number;
				if (lenSq <= 1e-12) {
					distToSeg = Math.hypot(gx - seg.ax, gy - seg.ay);
				} else {
					const rawT = ((gx - seg.ax) * dx + (gy - seg.ay) * dy) / lenSq;
					t = rawT < 0 ? 0 : rawT > 1 ? 1 : rawT;
					const px = seg.ax + t * dx;
					const py = seg.ay + t * dy;
					distToSeg = Math.hypot(gx - px, gy - py);
				}
				const remAtT = seg.remA + t * (seg.remB - seg.remA);
				const localRadius = Math.min(bufferM, Math.max(0, remAtT));
				const val = localRadius - distToSeg;
				const idx = rowOffset + c;
				if (val > sdf[idx]) {
					sdf[idx] = val;
				}
			}
		}
	}

	const rings = extractContourRings(
		sdf,
		cols,
		rows,
		gridMinX,
		gridMinY,
		cellSizeM,
	);
	const geometry = buildPolygonGeometry(
		rings,
		origin.lon,
		origin.lat,
		mPerDegLon,
		mPerDegLat,
	);
	if (!geometry) {
		return {
			ok: false,
			source: "local-road-graph",
			reason: "empty_polygon",
		};
	}

	return {
		ok: true,
		source: "local-road-graph",
		costing: "pedestrian",
		speedKmh: LOCAL_WALKING_SPEED_KMH,
		minutes,
		geometry,
		areaKm2: estimatePolygonAreaKm2(geometry),
		reachedRoadKm: reachedRoadM / 1000,
		reachedNodes,
		bridgesCrossed: [...bridgesSet].sort((a, b) => a.localeCompare(b, "vi")),
		percentileScore: null,
		note: WALKING_SCORING_NOTE,
	};
}
