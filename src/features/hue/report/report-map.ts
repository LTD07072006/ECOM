/**
 * Huế report map (spec §3.3–§3.4) — the one geometry model both the printed
 * PDF map and the on-screen Top 5 map draw from.
 *
 * Pure module: no React, no DOM, no PDF library. Everything is flat metres in
 * EPSG:32648 (UTM 48N) taken from `toUtm48N`, the projection the rest of the
 * project already registers with proj4, so roads, boundaries, pins and radius
 * rings share one metric frame. A PDF page's origin is bottom-left with y up,
 * which is UTM northings' own direction, so nothing is flipped here: the page
 * box is the only place a top-left layout appears.
 *
 * One scale for both axes, fitted to the radius rings (not just the pins), with
 * a separate inset frame when a city-wide view shrinks the rings below a
 * readable size. Geometry is clipped to the frame and simplified at print
 * scale before it ever reaches a PDF operator list.
 */
import { toUtm48N } from "../coordinates";
import type { Data } from "../model";

export type ReportPoint = { lon: number; lat: number };

/** One survey pin: its centre, its radius ring and the label printed by it. */
export type ReportPin = ReportPoint & {
	label: string;
	/** Survey radius in km; the ring is drawn (and fitted) at this size. */
	radiusKm: number;
	/** A/B/C when the pin came from the comparison, absent for a Top 5 rank. */
	letter?: string;
};

/** A projected polyline in frame metres, ready to be stroked. */
export type ReportLine = [number, number][];
/** A projected area: outer ring first, then holes. */
export type ReportArea = [number, number][][];

export type ReportMapPin = {
	label: string;
	letter?: string;
	/** Projected centre in metres. */
	x: number;
	y: number;
	/** Projected radius ring in metres. */
	ring: [number, number][];
	radiusKm: number;
	/** WGS84 coordinates printed in the map's coordinate table. */
	lon: number;
	lat: number;
};

export type ReportMapFrame = {
	x: number;
	y: number;
	width: number;
	height: number;
	/** PDF points per projected metre; identical for both axes. */
	scale: number;
	/** Projected-metre window this frame shows. */
	bounds: { minX: number; minY: number; maxX: number; maxY: number };
};

export type ReportMapInset = ReportMapFrame & {
	/** Pins whose rings fall inside this frame, so it can label them. */
	pinLabels: string[];
};

export type ReportMapLegendEntry = { swatch: string; label: string };

export type ReportMap = {
	/** True when a projection or geometry step failed and only pins remain. */
	fallback: boolean;
	/** Heading the map prints: "Bản đồ vị trí" or the fallback "Sơ đồ vị trí". */
	title: Record<"vi" | "en", string>;
	main: ReportMapFrame;
	inset: ReportMapInset | null;
	pins: ReportMapPin[];
	wards: ReportLine[];
	roads: ReportLine[];
	water: ReportLine[];
	/** The map-unit scale bar: its length in metres and in PDF points. */
	scaleBar: { metres: number; points: number };
	legend: ReportMapLegendEntry[];
	credits: { vi: string; en: string };
	/** WGS84 table rows printed under the map. */
	coordinates: { label: string; text: string }[];
	/** Set when a layer was thinned, so the map can say how much it drew. */
	notes: { vi: string; en: string }[];
};

const MIN_SCALE = 1e-6;

type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

const emptyBounds = (): Bounds => ({
	minX: Number.POSITIVE_INFINITY,
	minY: Number.POSITIVE_INFINITY,
	maxX: Number.NEGATIVE_INFINITY,
	maxY: Number.NEGATIVE_INFINITY,
});

function addPoint(bounds: Bounds, x: number, y: number): void {
	if (x < bounds.minX) bounds.minX = x;
	if (x > bounds.maxX) bounds.maxX = x;
	if (y < bounds.minY) bounds.minY = y;
	if (y > bounds.maxY) bounds.maxY = y;
}

function hasArea(bounds: Bounds): boolean {
	return bounds.minX <= bounds.maxX && bounds.minY <= bounds.maxY;
}

function project(point: ReportPoint): [number, number] | null {
	const utm = toUtm48N(point.lon, point.lat);
	return utm ? [utm.easting, utm.northing] : null;
}

/**
 * One flat metre frame for the whole map: every ring (pins ± radius) sets the
 * window, then a margin keeps labels and pin dots off the frame edge.
 */
export function reportMapBounds(
	pins: readonly ReportPin[],
	marginM = 150,
): Bounds {
	const bounds = emptyBounds();
	for (const pin of pins) {
		const projected = project(pin);
		if (!projected) continue;
		const metres = Math.max(0, pin.radiusKm) * 1000;
		addPoint(bounds, projected[0] - metres, projected[1] - metres);
		addPoint(bounds, projected[0] + metres, projected[1] + metres);
	}
	if (!hasArea(bounds)) return { minX: 0, minY: 0, maxX: 1, maxY: 1 };
	const margin = Number.isFinite(marginM) && marginM > 0 ? marginM : 0;
	bounds.minX -= margin;
	bounds.minY -= margin;
	bounds.maxX += margin;
	bounds.maxY += margin;
	return bounds;
}

/**
 * Fit `bounds` into a PDF-point box with one scale for both axes and centre the
 * spare axis. A degenerate span (one pin, no radius) still gets a usable frame.
 */
export function reportMapFrame(
	bounds: Bounds,
	box: { x: number; y: number; width: number; height: number },
): ReportMapFrame {
	const spanX = Math.max(bounds.maxX - bounds.minX, MIN_SCALE);
	const spanY = Math.max(bounds.maxY - bounds.minY, MIN_SCALE);
	const scale = Math.min(box.width / spanX, box.height / spanY);
	const width = spanX * scale;
	const height = spanY * scale;
	return {
		x: box.x + (box.width - width) / 2,
		y: box.y + (box.height - height) / 2,
		width,
		height,
		scale,
		bounds,
	};
}

/** Metres → PDF point inside a frame (x left, y up from the page's bottom). */
export function projectToFrame(
	frame: ReportMapFrame,
	x: number,
	y: number,
): [number, number] {
	return [
		frame.x + (x - frame.bounds.minX) * frame.scale,
		frame.y + (y - frame.bounds.minY) * frame.scale,
	];
}

/** Liang–Barsky segment clip; null when nothing of the segment is visible. */
export function clipSegment(
	a: [number, number],
	b: [number, number],
	bounds: Bounds,
): [[number, number], [number, number]] | null {
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	let t0 = 0;
	let t1 = 1;
	const edges: [number, number][] = [
		[-dx, a[0] - bounds.minX],
		[dx, bounds.maxX - a[0]],
		[-dy, a[1] - bounds.minY],
		[dy, bounds.maxY - a[1]],
	];
	for (const [p, q] of edges) {
		if (p === 0) {
			if (q < 0) return null;
			continue;
		}
		const r = q / p;
		if (p < 0) {
			if (r > t1) return null;
			if (r > t0) t0 = r;
		} else {
			if (r < t0) return null;
			if (r < t1) t1 = r;
		}
	}
	return [
		[a[0] + t0 * dx, a[1] + t0 * dy],
		[a[0] + t1 * dx, a[1] + t1 * dy],
	];
}

/** Clip one polyline to the bounds, keeping every visible piece separate. */
export function clipLine(
	points: readonly [number, number][],
	bounds: Bounds,
): [number, number][][] {
	const pieces: [number, number][][] = [];
	let current: [number, number][] = [];
	for (let index = 1; index < points.length; index += 1) {
		const clipped = clipSegment(points[index - 1], points[index], bounds);
		if (!clipped) {
			if (current.length > 1) pieces.push(current);
			current = [];
			continue;
		}
		const [start, end] = clipped;
		if (!current.length) current.push(start);
		else {
			const last = current[current.length - 1];
			// A gap means the segment left and re-entered: start a new piece.
			if (Math.hypot(last[0] - start[0], last[1] - start[1]) > 1e-6) {
				if (current.length > 1) pieces.push(current);
				current = [start];
			}
		}
		current.push(end);
	}
	if (current.length > 1) pieces.push(current);
	return pieces;
}

/** Douglas–Peucker in the same metres, so `tolerance` is a real print size. */
export function simplifyLine(
	points: readonly [number, number][],
	tolerance: number,
): [number, number][] {
	if (points.length <= 2 || !(tolerance > 0)) return [...points];
	const squared = tolerance * tolerance;
	const keep = new Uint8Array(points.length);
	keep[0] = 1;
	keep[points.length - 1] = 1;
	const stack: [number, number][] = [[0, points.length - 1]];
	while (stack.length) {
		const [first, last] = stack.pop() as [number, number];
		const [ax, ay] = points[first];
		const [bx, by] = points[last];
		const dx = bx - ax;
		const dy = by - ay;
		const lengthSq = dx * dx + dy * dy;
		let farthest = -1;
		let farthestSq = squared;
		for (let index = first + 1; index < last; index += 1) {
			const [px, py] = points[index];
			const t =
				lengthSq === 0
					? 0
					: Math.max(
							0,
							Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq),
						);
			const ex = ax + t * dx - px;
			const ey = ay + t * dy - py;
			const distanceSq = ex * ex + ey * ey;
			if (distanceSq > farthestSq) {
				farthestSq = distanceSq;
				farthest = index;
			}
		}
		if (farthest < 0) continue;
		keep[farthest] = 1;
		stack.push([first, farthest], [farthest, last]);
	}
	return points.filter((_, index) => keep[index] === 1);
}

/** Closed ring at the pin's survey radius, projected once around the pin. */
export function pinRing(pin: ReportPin, segments = 48): [number, number][] {
	const projected = project(pin);
	if (!projected) return [];
	const radius = Math.max(0, pin.radiusKm) * 1000;
	const steps = Math.max(8, Math.round(segments));
	const ring: [number, number][] = [];
	for (let index = 0; index <= steps; index += 1) {
		const angle = (index / steps) * Math.PI * 2;
		ring.push([
			projected[0] + radius * Math.cos(angle),
			projected[1] + radius * Math.sin(angle),
		]);
	}
	return ring;
}

function geometryLines(
	geometry: GeoJSON.Geometry | null,
): [number, number][][] {
	if (!geometry) return [];
	if (geometry.type === "LineString")
		return [geometry.coordinates as [number, number][]];
	if (geometry.type === "MultiLineString")
		return geometry.coordinates as [number, number][][];
	return [];
}

function geometryAreas(
	geometry: GeoJSON.Geometry | null,
): [number, number][][] {
	if (!geometry) return [];
	if (geometry.type === "Polygon")
		return geometry.coordinates as [number, number][][];
	if (geometry.type === "MultiPolygon")
		return (geometry.coordinates as [number, number][][][]).flat();
	return [];
}

/** Project a WGS84 chain, dropping points the projection refuses. */
function projectChain(points: readonly number[][]): [number, number][] {
	const chain: [number, number][] = [];
	for (const point of points) {
		if (point.length < 2) continue;
		const projected = project({ lon: point[0], lat: point[1] });
		if (!projected) continue;
		chain.push(projected);
	}
	return chain;
}

/** True when any vertex of a chain lies inside the frame window. */
function chainTouches(
	points: readonly [number, number][],
	bounds: Bounds,
): boolean {
	for (const [x, y] of points) {
		if (
			x >= bounds.minX &&
			x <= bounds.maxX &&
			y >= bounds.minY &&
			y <= bounds.maxY
		)
			return true;
	}
	return false;
}

/**
 * How far a feature has to travel past the window before it counts as
 * invisible: a segment crossing the frame has both ends outside.
 */
function chainCrosses(
	points: readonly [number, number][],
	bounds: Bounds,
): boolean {
	for (let index = 1; index < points.length; index += 1) {
		if (clipSegment(points[index - 1], points[index], bounds)) return true;
	}
	return false;
}

function wardRings(data: Data): ReportArea[] {
	const areas: ReportArea[] = [];
	for (const feature of data.wards?.features ?? []) {
		const rings = geometryAreas(feature.geometry).map(projectChain);
		if (rings.length) areas.push(rings);
	}
	return areas;
}

/** The city outline as line work, when the page carries one. */
function cityRings(data: Data): ReportArea[] {
	const areas: ReportArea[] = [];
	for (const feature of data.city?.features ?? []) {
		const rings = geometryAreas(feature.geometry).map(projectChain);
		if (rings.length) areas.push(rings);
	}
	return areas;
}

function clipArea(rings: ReportArea, bounds: Bounds): ReportLine[] {
	const lines: ReportLine[] = [];
	for (const ring of rings) {
		for (const piece of clipLine(ring, bounds)) lines.push(piece);
	}
	return lines;
}

const CREDIT_VI =
	"Bản đồ: dựng từ lớp dữ liệu của dự án · © OpenStreetMap contributors (ODbL 1.0) · Ranh giới: OCHA COD-AB · CC BY 3.0 IGO · Nền chiếu: Proj4js (EPSG:32648)";
const CREDIT_EN =
	"Map: built from the project's own layers · © OpenStreetMap contributors (ODbL 1.0) · Boundaries: OCHA COD-AB · CC BY 3.0 IGO · Projection: Proj4js (EPSG:32648)";

/**
 * The whole map model for one report: pins (with rings), clipped ward and road
 * geometry, the main frame, the zoom inset when the city fit shrinks the rings,
 * the scale bar, legend, credits and the WGS84 coordinate table.
 *
 * The returned frames are local to a 510 × 300 box; the PDF drawer places
 * that box at its requested page origin and the screen map uses the same frame.
 */
export function buildReportMap(
	data: Data & { water?: GeoJSON.FeatureCollection },
	pins: { lon: number; lat: number; label: string }[],
	radiusKm: number,
): ReportMap {
	const box = { x: 0, y: 0, width: 510, height: 300 };
	const safeRadius = Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 0;
	const radiusM = safeRadius * 1000;
	/** Share of the box the map fields take; the rest holds legend, inset, credits. */
	const legendWidth = Math.min(120, box.width * 0.26);
	const insetWidth = box.width >= 360 ? Math.min(150, box.width * 0.32) : 0;
	const mainBox = {
		x: box.x,
		y: box.y + 32,
		width: box.width - legendWidth - 36,
		height: box.height - 62,
	};
	const bounds = reportMapBounds(
		pins.map((pin) => ({ ...pin, radiusKm: safeRadius })),
		Math.max(radiusM * 0.35, 150),
	);
	const main = reportMapFrame(bounds, mainBox);

	const projectedPins = pins.map((pin) => {
		const projected = project(pin);
		const ring = pinRing({ ...pin, radiusKm: safeRadius });
		return {
			label: pin.label,
			x: projected?.[0] ?? Number.NaN,
			y: projected?.[1] ?? Number.NaN,
			ring,
			radiusKm: safeRadius,
			lon: pin.lon,
			lat: pin.lat,
		};
	});
	const usable = projectedPins.filter(
		(pin) => Number.isFinite(pin.x) && Number.isFinite(pin.y),
	);
	const fallback = usable.length !== projectedPins.length;

	const simplification = 0.5 / main.scale;
	/** Print scale decides detail: a sub-pixel segment adds ink, not shape. */
	const minSegmentM = Math.max(2 / main.scale, 5);
	const wardAreas = wardRings(data);
	const cityAreas = cityRings(data);
	const wardLines: ReportLine[] = [];
	for (const area of [...cityAreas, ...wardAreas]) {
		for (const line of clipArea(area, bounds)) {
			const simplified = simplifyLine(line, simplification);
			if (simplified.length > 1) wardLines.push(simplified);
		}
	}

	const water: ReportLine[] = [];
	for (const { geometry } of data.water?.features ?? []) {
		for (const chain of [
			...geometryLines(geometry),
			...geometryAreas(geometry),
		]) {
			for (const piece of clipLine(projectChain(chain), bounds)) {
				const line = simplifyLine(piece, simplification);
				if (line.length > 1) water.push(line);
			}
		}
	}
	const roadLines: ReportLine[] = [];
	const notes: ReportMap["notes"] = [];
	for (const feature of data.roads?.features ?? []) {
		for (const part of geometryLines(feature.geometry)) {
			const chain = projectChain(part);
			if (chain.length < 2) continue;
			if (!chainTouches(chain, bounds) && !chainCrosses(chain, bounds))
				continue;
			let longEnough = false;
			for (let index = 1; index < chain.length; index += 1) {
				const [ax, ay] = chain[index - 1];
				const [bx, by] = chain[index];
				if (Math.hypot(bx - ax, by - ay) >= minSegmentM) {
					longEnough = true;
					break;
				}
			}
			if (!longEnough) continue;
			for (const piece of clipLine(chain, bounds)) {
				const simplified = simplifyLine(piece, simplification);
				if (simplified.length > 1) roadLines.push(simplified);
			}
		}
	}
	const drawnRoads = roadLines.length;
	if (!data.roads) {
		notes.push({
			vi: "Chưa có lớp đường: bản đồ chỉ vẽ ranh giới và vòng bán kính.",
			en: "No road layer: the map draws boundaries and radius rings only.",
		});
	}

	// An inset is only worth its space when the city fit makes a ring tiny.
	const ringPoints = radiusM * main.scale;
	const insetRequested = insetWidth > 0 && ringPoints < 18 && usable.length > 0;
	let inset: ReportMapInset | null = null;
	if (insetRequested) {
		const insetBox = {
			x: box.x + box.width - insetWidth,
			y: mainBox.y + 4,
			width: insetWidth,
			height: insetWidth * 0.8,
		};
		// Keep the inset genuinely zoomed even when city-wide pins are far apart.
		// The first (highest-ranked) pin is the primary recommendation.
		const primary = usable[0];
		const insetRadius = Math.max(radiusM * 1.5, 300);
		const insetBounds = {
			minX: primary.x - insetRadius,
			minY: primary.y - insetRadius,
			maxX: primary.x + insetRadius,
			maxY: primary.y + insetRadius,
		};
		const frame = reportMapFrame(insetBounds, insetBox);
		inset = {
			...frame,
			pinLabels: usable
				.filter(
					(pin) =>
						pin.x >= insetBounds.minX &&
						pin.x <= insetBounds.maxX &&
						pin.y >= insetBounds.minY &&
						pin.y <= insetBounds.maxY,
				)
				.map((pin) => pin.label),
		};
	}

	const spanM = main.width / main.scale;
	const candidates = [
		10, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10_000, 20_000,
	];
	const target = Math.min(main.width * 0.28, 110);
	let barMetres = candidates[0];
	for (const candidate of candidates) {
		if (candidate * main.scale <= target) barMetres = candidate;
	}
	if (spanM < candidates[0]) barMetres = candidates[0];

	const legend: ReportMapLegendEntry[] = [
		{ swatch: "pin", label: `Mốc khảo sát (${usable.length})` },
		{
			swatch: "ring",
			label: `Vòng bán kính ${Math.round(safeRadius * 1000)} m`,
		},
		{ swatch: "ward", label: "Ranh giới phường, xã" },
	];
	if (water.length)
		legend.push({ swatch: "water", label: "Sông, kênh và bờ nước" });
	if (drawnRoads) legend.push({ swatch: "road", label: "Đường, kiệt, ngõ" });

	return {
		fallback,
		title: fallback
			? { vi: "Sơ đồ vị trí", en: "Location diagram" }
			: { vi: "Bản đồ vị trí", en: "Location map" },
		main,
		inset,
		pins: usable,
		wards: wardLines,
		roads: roadLines,
		water,
		scaleBar: { metres: barMetres, points: barMetres * main.scale },
		legend,
		credits: { vi: CREDIT_VI, en: CREDIT_EN },
		coordinates: usable.map((pin) => ({
			label: pin.label,
			text: `${pin.lat.toFixed(5)}, ${pin.lon.toFixed(5)}`,
		})),
		notes,
	};
}
