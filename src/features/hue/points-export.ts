/**
 * Huế — the coordinate table and its CSV (spec §4.3). Pure module: a row keeps
 * the digits the source file published, and the file defends itself against a
 * spreadsheet reading a name as a formula.
 */
import type { Data } from "./model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	osmSnapshot,
	pointProperties,
} from "./points";
import { wardNames } from "./roads";
import { csvCell } from "./wards";

/** The exported fields, in the order the file writes them. */
export const pointCsvFields = [
	"id",
	"name",
	"dataset",
	"category",
	"ward_code",
	"ward_name",
	"address",
	"latitude",
	"longitude",
	"source",
	"source_date",
	"confidence",
	"site_type",
	"sample",
	"verification",
] as const;

export type PointDataset = "pois" | "companies";

/** What the reader is looking at: one dataset, and a radius when one is drawn. */
export type PointScope = {
	centers?: readonly Coordinates[];
	radiusKm?: number | null;
	dataset?: PointDataset | "all";
};

export type PointRow = {
	/** The feature the row came from, so a click can select that exact point. */
	feature: GeoJSON.Feature;
	id: string;
	name: string;
	dataset: PointDataset;
	/** The source's own industry label; the label shown is `kindLabel`. */
	category: string;
	wardCode: string;
	wardName: string;
	address: string;
	lat: number;
	lon: number;
	/** `lat, lon` as the source published it — never a rounded copy. */
	coordinates: string;
	source: string;
	sourceDate: string;
	confidence: number | null;
	siteType: string;
	sample: boolean | null;
	verification: string;
	/** Metres-free kilometres from the scan centre; null when nothing is drawn. */
	distanceKm: number | null;
};

/** The displayed name is a fallback for the file's own id, never a new fact. */
export function pointRowLabel(row: PointRow): string {
	return row.name || row.id;
}

function nearestFirst(a: PointRow, b: PointRow): number {
	return (
		(a.distanceKm ?? Number.POSITIVE_INFINITY) -
		(b.distanceKm ?? Number.POSITIVE_INFINITY)
	);
}

function byName(a: PointRow, b: PointRow): number {
	return (
		pointRowLabel(a).localeCompare(pointRowLabel(b), "vi") ||
		a.id.localeCompare(b.id)
	);
}

/**
 * Points on screen in table order. A drawn radius keeps only what it holds and
 * sorts by distance; otherwise the list reads by name. A feature without a
 * point geometry has no coordinates to publish, so it is not a row.
 */
export function pointRows(data: Data, scope: PointScope = {}): PointRow[] {
	const datasets: PointDataset[] =
		scope.dataset && scope.dataset !== "all"
			? [scope.dataset]
			: ["pois", "companies"];
	const scan =
		scope.centers?.length && scope.radiusKm
			? { centers: scope.centers, radiusKm: scope.radiusKm }
			: null;
	const names = wardNames(data);
	const rows: PointRow[] = [];
	for (const dataset of datasets) {
		for (const feature of data[dataset]?.features ?? []) {
			const coordinates = coordinatesOf(feature);
			if (!coordinates) continue;
			const distanceKmFromScan = scan
				? Math.min(
						...scan.centers.map((center) => distanceKm(center, coordinates)),
					)
				: null;
			if (
				scan &&
				distanceKmFromScan !== null &&
				distanceKmFromScan > scan.radiusKm
			)
				continue;
			const props = pointProperties(feature);
			const overture =
				props.source === "overture" || props.id.startsWith("overture/");
			rows.push({
				feature,
				id: props.id,
				name: props.name,
				dataset,
				category: props.kind,
				wardCode: props.ward,
				wardName: names.get(props.ward) ?? "",
				address: props.address ?? "",
				lat: coordinates.lat,
				lon: coordinates.lon,
				coordinates: `${coordinates.lat}, ${coordinates.lon}`,
				source: props.source ?? "osm",
				// OSM rows share the HOT snapshot date; Overture rows publish their own.
				sourceDate: props.sourceDate ?? (overture ? "" : osmSnapshot),
				confidence: props.confidence,
				siteType: dataset === "companies" ? (props.siteType ?? "") : "",
				sample: dataset === "companies" ? props.sample : null,
				verification: dataset === "companies" ? props.verification : "",
				distanceKm: scan ? distanceKmFromScan : null,
			});
		}
	}
	return rows.sort(
		scan ? (a, b) => nearestFirst(a, b) || byName(a, b) : byName,
	);
}

/** A coordinate or confidence keeps its digits; a gap stays an empty cell. */
function csvNumber(value: number | null): string {
	return value === null || !Number.isFinite(value) ? "" : String(value);
}

/**
 * The CSV of the rows on screen. Numbers stay unquoted so a spreadsheet reads
 * them as numbers; every text cell goes through `csvCell`, which quotes it and
 * defuses a leading `=`, `+`, `-`, `@`, tab or line break.
 */
export function pointCoordinatesCsv(rows: readonly PointRow[]): string {
	const lines = rows.map((row) =>
		[
			csvCell(row.id),
			csvCell(row.name),
			csvCell(row.dataset),
			csvCell(row.category),
			csvCell(row.wardCode),
			csvCell(row.wardName),
			csvCell(row.address),
			csvNumber(row.lat),
			csvNumber(row.lon),
			csvCell(row.source),
			csvCell(row.sourceDate),
			csvNumber(row.confidence),
			csvCell(row.siteType),
			csvCell(row.sample === null ? "" : row.sample ? "true" : "false"),
			csvCell(row.verification),
		].join(","),
	);
	return [pointCsvFields.join(","), ...lines].join("\r\n");
}
