import type { Fragment } from "postgres";
import { z } from "zod";
import { databasePool } from "../../db/pool";

const depthClasses = ["low", "medium", "high", "very_high"] as const;
type DepthClass = (typeof depthClasses)[number];

type FloodSource = {
	code: string;
	name: string;
	provider: string;
	url: string;
	return_period: string;
	period_label: string;
	resolution_m: number;
	is_demo: boolean;
	provenance: {
		license: string;
		reviewedBy: string;
		reviewedOn: string;
		approvalRef: string;
	} | null;
};

type FloodRow = FloodSource & {
	covered_share: number;
	low_share: number;
	medium_share: number;
	high_share: number;
	very_high_share: number;
};

export type FloodScreening = {
	target: "parcel" | "candidate" | "access_road";
	covered: boolean;
	coveredShare: number;
	maxDepthClass: "none" | "low" | "medium" | "high" | "very_high";
	shareByClass: Record<DepthClass, number>;
	source: {
		code: string;
		name: string;
		provider: string;
		url: string;
		returnPeriod: string;
		periodLabel: string;
		resolutionM: number;
		isDemo: boolean;
		provenance?: { license: string; reviewedOn: string };
	} | null;
};

function invalidInput(condition: boolean): void {
	if (!condition) throw new Error("invalid_input");
}

function validPoint(point: { lat: number; lng: number }): boolean {
	return (
		point !== null &&
		typeof point === "object" &&
		Number.isFinite(point.lat) &&
		Number.isFinite(point.lng) &&
		point.lat >= 8 &&
		point.lat <= 24 &&
		point.lng >= 102 &&
		point.lng <= 110
	);
}

const parcelIdSchema = z.uuid();

function validBuffer(bufferM: number): boolean {
	return Number.isFinite(bufferM) && bufferM >= 1 && bufferM <= 2000;
}

function clampShare(value: number): number {
	return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function emptyScreening(target: FloodScreening["target"]): FloodScreening {
	return {
		target,
		covered: false,
		coveredShare: 0,
		maxDepthClass: "none",
		shareByClass: { low: 0, medium: 0, high: 0, very_high: 0 },
		source: null,
	};
}

function screeningFromRow(
	target: FloodScreening["target"],
	row: FloodRow | undefined,
): FloodScreening {
	if (!row || !row.code) return emptyScreening(target);
	const coveredShare = clampShare(row.covered_share);
	if (coveredShare <= 0) return emptyScreening(target);

	const shareByClass = { low: 0, medium: 0, high: 0, very_high: 0 };
	let maxDepthClass: FloodScreening["maxDepthClass"] = "none";
	let remaining = coveredShare;
	for (const depthClass of depthClasses) {
		const share = clampShare(row[`${depthClass}_share`]);
		if (share > 0) maxDepthClass = depthClass;
		shareByClass[depthClass] = share;
	}
	// Geometry splits can introduce tiny differences in spheroidal area sums.
	// Cap against the coverage budget starting with the deepest class.
	for (const depthClass of [...depthClasses].reverse()) {
		shareByClass[depthClass] = Math.min(remaining, shareByClass[depthClass]);
		remaining -= shareByClass[depthClass];
	}
	maxDepthClass = "none";
	for (const depthClass of depthClasses) {
		if (shareByClass[depthClass] > 0) maxDepthClass = depthClass;
	}
	return {
		target,
		covered: true,
		coveredShare,
		maxDepthClass,
		shareByClass,
		source: {
			code: row.code,
			name: row.name,
			provider: row.provider,
			url: row.url,
			returnPeriod: row.return_period,
			periodLabel: row.period_label,
			resolutionM: Number(row.resolution_m),
			isDemo: row.is_demo,
			...(row.provenance && {
				provenance: {
					license: row.provenance.license,
					reviewedOn: row.provenance.reviewedOn,
				},
			}),
		},
	};
}

/** The target query yields one geometry, or no row for an unknown parcel. */
async function screenGeometry(
	sql: ReturnType<typeof databasePool>,
	target: FloodScreening["target"],
	targetQuery: Fragment,
): Promise<FloodScreening> {
	// Use planar topology to clip polygons, then measure every area on the
	// spheroid in m². Boundary-only touches do not provide area coverage.
	const rows = await sql<FloodRow[]>`
		WITH target AS (
			${targetQuery}
		), covered AS (
			SELECT chosen.*, ST_Area(t.geom::geography) AS target_area
			FROM target t
			LEFT JOIN LATERAL (
				SELECT fs.*, ST_CollectionExtract(ST_Intersection(t.geom, fs.coverage), 3) AS geom
				FROM market_entry.flood_sources fs
				WHERE fs.coverage && t.geom AND ST_Relate(fs.coverage, t.geom, '2********')
					and (fs.is_demo or fs.provenance is not null)
				ORDER BY fs.is_demo ASC,
					ST_Area(ST_CollectionExtract(ST_Intersection(t.geom, fs.coverage), 3)::geography) DESC,
					fs.resolution_m ASC, fs.code ASC
				LIMIT 1
			) chosen ON true
		), by_class AS (
			SELECT z.depth_class,
				CASE z.depth_class
					WHEN 'very_high' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1
				END AS priority,
				ST_Union(ST_CollectionExtract(ST_Intersection(z.geom, c.geom), 3)) AS geom
			FROM covered c
			JOIN market_entry.flood_hazard_zones z
				ON z.source_id = c.source_id AND ST_Intersects(z.geom, c.geom)
			GROUP BY z.depth_class
		), ranked AS (
			SELECT depth_class, geom, ST_Union(geom) OVER (
				ORDER BY priority DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
			) AS deeper_geom
			FROM by_class
		), class_areas AS (
			SELECT depth_class, ST_Area(ST_CollectionExtract(
				CASE WHEN deeper_geom IS NULL THEN geom ELSE ST_Difference(geom, deeper_geom) END,
				3
			)::geography) AS area
			FROM ranked
		), totals AS (
			SELECT
				COALESCE(MAX(area) FILTER (WHERE depth_class = 'low'), 0) AS low_area,
				COALESCE(MAX(area) FILTER (WHERE depth_class = 'medium'), 0) AS medium_area,
				COALESCE(MAX(area) FILTER (WHERE depth_class = 'high'), 0) AS high_area,
				COALESCE(MAX(area) FILTER (WHERE depth_class = 'very_high'), 0) AS very_high_area
			FROM class_areas
		)
		SELECT
			c.code, c.name, c.provider, c.url, c.return_period, c.period_label,
			c.resolution_m::float8, c.is_demo, c.provenance,
			COALESCE(ST_Area(c.geom::geography) / NULLIF(c.target_area, 0), 0) AS covered_share,
			low_area / NULLIF(c.target_area, 0) AS low_share,
			medium_area / NULLIF(c.target_area, 0) AS medium_share,
			high_area / NULLIF(c.target_area, 0) AS high_share,
			very_high_area / NULLIF(c.target_area, 0) AS very_high_share
		FROM covered c
		CROSS JOIN totals
	`;
	if (target === "parcel" && !rows[0]) throw new Error("not_found");
	return screeningFromRow(target, rows[0]);
}

export async function screenFloodForPoint(
	point: { lat: number; lng: number },
	bufferM = 100,
): Promise<FloodScreening> {
	invalidInput(validPoint(point) && validBuffer(bufferM));
	const sql = databasePool();
	return screenGeometry(
		sql,
		"candidate",
		sql`
		SELECT ST_Buffer(
			ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geography,
			${bufferM}::float8
		)::geometry AS geom
	`,
	);
}

export async function screenFloodForParcel(
	parcelId: string,
): Promise<FloodScreening> {
	invalidInput(parcelIdSchema.safeParse(parcelId).success);
	const sql = databasePool();
	return screenGeometry(
		sql,
		"parcel",
		sql`
		SELECT boundary AS geom
		FROM market_entry.industrial_parcels
		WHERE parcel_id = ${parcelId}
	`,
	);
}

export async function screenFloodForRoute(
	line: [number, number][],
	bufferM = 15,
): Promise<FloodScreening> {
	invalidInput(
		Array.isArray(line) &&
			line.length >= 2 &&
			line.length <= 200 &&
			validBuffer(bufferM),
	);
	for (const point of line) {
		invalidInput(
			Array.isArray(point) &&
				point.length === 2 &&
				validPoint({ lng: point[0], lat: point[1] }),
		);
	}
	const [startLng, startLat] = line[0];
	invalidInput(line.some(([lng, lat]) => lng !== startLng || lat !== startLat));
	const geoJson = JSON.stringify({ type: "LineString", coordinates: line });
	const sql = databasePool();
	return screenGeometry(
		sql,
		"access_road",
		sql`
		SELECT ST_Buffer(
			ST_SetSRID(ST_GeomFromGeoJSON(${geoJson}::text), 4326)::geography,
			${bufferM}::float8
		)::geometry AS geom
	`,
	);
}

export async function listFloodSources(): Promise<
	{
		code: string;
		name: string;
		provider: string;
		url: string;
		returnPeriod: string;
		periodLabel: string;
		resolutionM: number;
		isDemo: boolean;
		coverage: { type: "MultiPolygon"; coordinates: number[][][][] };
	}[]
> {
	const sql = databasePool();
	const rows = await sql<
		(FloodSource & {
			coverage: { type: "MultiPolygon"; coordinates: number[][][][] };
		})[]
	>`
		SELECT code, name, provider, url, return_period, period_label, resolution_m::float8,
			is_demo, ST_AsGeoJSON(coverage)::jsonb AS coverage
		FROM market_entry.flood_sources
		WHERE is_demo OR provenance IS NOT NULL
		ORDER BY is_demo ASC, resolution_m ASC, code ASC
	`;
	return rows.map((row) => ({
		code: row.code,
		name: row.name,
		provider: row.provider,
		url: row.url,
		returnPeriod: row.return_period,
		periodLabel: row.period_label,
		resolutionM: Number(row.resolution_m),
		isDemo: row.is_demo,
		coverage: row.coverage,
	}));
}
