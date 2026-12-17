/**
 * Huế — the separate verified legal subset of the six published layers (#37).
 *
 * The five map files plus the population layer stay what they are: OSM places
 * and Overture Places points, which are locations, never legal entities. The one
 * source that carries an enterprise code and a legal form is GIS Huế layer 191,
 * and no redistribution right for it was found on 17/12/2026 (`copyrightText`
 * empty, no open-data listing, NĐ 194/2025 art. 26 needs an open publication).
 *
 * So this module defines the subset, not the data: a row enters only when an
 * import ran under the one validated workflow name, the licence grants
 * redistribution, the row says `verified`, and it carries a real verified date.
 * Without that licence the subset is explicitly empty — it is never approximated
 * from OSM or Overture, never scraped, and never labelled "doanh nghiệp".
 *
 * Pure module: no React, no DOM, no network.
 */
import type { Data } from "./model";
import { pointProperties } from "./points";
import { csvCell } from "./wards";
import { featureProperties } from "./workspace-data";

/**
 * The one import workflow allowed to write this subset. Strictly validated
 * below: a manifest, a script flag or a feature carrying any other name cannot
 * claim these rows, so a second importer cannot appear by accident.
 */
export const legalImportWorkflow = "hue-legal-entities-v1";

const workflowPattern = /^hue-legal-[a-z]{4,24}-v[1-9]$/;

/**
 * Why a name was refused, or null when it is the validated workflow. Input is
 * never trimmed: a name with a trailing space is a different name.
 */
export function legalWorkflowIssue(value: unknown): string | null {
	if (typeof value !== "string" || value.length === 0)
		return "workflow-missing";
	if (!workflowPattern.test(value)) return "workflow-invalid";
	if (value !== legalImportWorkflow) return "workflow-unregistered";
	return null;
}

/** The fields a licensed row publishes; `taxCode` only with written permission. */
export const legalEntityFields = [
	"id",
	"name",
	"taxCode",
	"industry",
	"address",
	"ward",
	"latitude",
	"longitude",
	"accuracyM",
	"source",
	"verifiedDate",
	"verification",
] as const;

export type LegalLicence = {
	/** The workflow that produced the rows; empty when nothing was imported. */
	workflow: string;
	/** Mirrors `source_registry.access_right`; layer 191 stays restricted today. */
	accessRight: "public" | "internal" | "restricted";
	/** Written redistribution right. The whole subset depends on this flag. */
	redistribution: boolean;
	/** Enterprise tax codes may be published only when the grant says so. */
	taxPermitted: boolean;
	sourceUrl: string | null;
	grantedOn: string | null;
};

/**
 * Today's licence: no open publication, no written grant, so nothing is
 * publishable. Kept as data rather than as a branch so the page can show the
 * exact state, and so a future grant is a value change, not a code change.
 */
export const noLicence: LegalLicence = {
	workflow: "",
	accessRight: "restricted",
	redistribution: false,
	taxPermitted: false,
	sourceUrl: null,
	grantedOn: null,
};

export type LegalVerification = "verified" | "review" | "unverified";

export type LegalRow = {
	id: string;
	name: string;
	/** Null unless the grant permits publishing it. */
	taxCode: string | null;
	industry: string;
	address: string;
	ward: string;
	lat: number;
	lon: number;
	/** Metres, from the source; null when the source did not say. */
	accuracyM: number | null;
	source: string;
	/** The date the source record was checked, as `YYYY-MM-DD`. */
	verifiedDate: string;
	verification: LegalVerification;
};

/** Every row left out, by the one reason that removed it. */
export type LegalExclusions = {
	licence: number;
	workflow: number;
	fields: number;
	unverified: number;
	undated: number;
	nogeometry: number;
};

export type LegalSubset = {
	rows: LegalRow[];
	excluded: LegalExclusions;
	licence: LegalLicence;
};

const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A date is kept only when it names a real day; a made-up day is not a date. */
function isoDateOf(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const match = isoDate.exec(value);
	if (!match) return null;
	const [, year, month, day] = match;
	const parsed = new Date(
		Date.UTC(Number(year), Number(month) - 1, Number(day)),
	);
	if (
		parsed.getUTCFullYear() !== Number(year) ||
		parsed.getUTCMonth() !== Number(month) - 1 ||
		parsed.getUTCDate() !== Number(day)
	)
		return null;
	return value;
}

function numberOrNull(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function text(value: unknown): string {
	return typeof value === "string" ? value : "";
}

/** Lexicographic order: ISO dates and source names sort the same either way. */
function byText(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

function verificationOf(value: unknown): LegalVerification {
	return value === "verified" || value === "review" ? value : "unverified";
}

function coordinatesOf(
	feature: GeoJSON.Feature,
): { lat: number; lon: number } | null {
	if (feature.geometry?.type !== "Point") return null;
	const [lon, lat] = feature.geometry.coordinates;
	if (typeof lon !== "number" || typeof lat !== "number") return null;
	if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
	if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
	return { lat, lon };
}

function emptyExclusions(): LegalExclusions {
	return {
		licence: 0,
		workflow: 0,
		fields: 0,
		unverified: 0,
		undated: 0,
		nogeometry: 0,
	};
}

/**
 * The verified legal rows a licence permits, and the count of rows each reason
 * removed. A missing licence removes everything, which is the point: the page
 * then shows an explicit empty subset instead of a lookalike built from OSM.
 */
export function legalSubset(
	data: Data,
	licence: LegalLicence = noLicence,
): LegalSubset {
	const rows: LegalRow[] = [];
	const excluded = emptyExclusions();
	for (const feature of data.companies?.features ?? []) {
		if (
			!licence.redistribution ||
			licence.accessRight !== "public" ||
			licence.workflow !== legalImportWorkflow ||
			!isoDateOf(licence.grantedOn) ||
			!licence.sourceUrl?.startsWith("https://")
		) {
			excluded.licence += 1;
			continue;
		}
		const raw = (feature.properties ?? {}) as Record<string, unknown>;
		if (legalWorkflowIssue(raw.importWorkflow) !== null) {
			excluded.workflow += 1;
			continue;
		}
		if (verificationOf(raw.verification) !== "verified") {
			excluded.unverified += 1;
			continue;
		}
		const verifiedDate = isoDateOf(raw.verifiedDate);
		if (verifiedDate === null) {
			excluded.undated += 1;
			continue;
		}
		const point = coordinatesOf(feature);
		if (!point) {
			excluded.nogeometry += 1;
			continue;
		}
		const props = pointProperties(feature);
		const accuracyM = numberOrNull(raw.accuracyM) ?? numberOrNull(raw.accuracy);
		if (
			!text(raw.id) ||
			!text(raw.name) ||
			!text(raw.industry) ||
			!text(raw.source) ||
			!/^\d{5}$/.test(props.ward) ||
			(data.wards &&
				!data.wards.features.some((w) => w.properties?.code === props.ward)) ||
			accuracyM === null ||
			accuracyM < 0
		) {
			excluded.fields++;
			continue;
		}
		rows.push({
			id: props.id,
			name: props.name,
			taxCode: licence.taxPermitted ? text(raw.taxCode) || null : null,
			industry: text(raw.industry) || props.kind,
			address: props.address ?? "",
			ward: props.ward,
			lat: point.lat,
			lon: point.lon,
			accuracyM,
			source: props.source ?? "",
			verifiedDate,
			verification: "verified",
		});
	}
	return { rows, excluded, licence };
}

export type LegalWardCoverage = {
	code: string;
	name: string;
	rows: number;
};

export type LegalAudit = {
	rows: number;
	/** Ward polygons the published layer holds; the denominator of coverage. */
	wardsTotal: number;
	wardsCovered: number;
	/** Rows whose source published no address; never filled in by hand. */
	missingAddress: number;
	/** Coordinate groups shared by more than one row, kept and reported. */
	duplicateGroups: number;
	duplicateRows: number;
	/** Rows the importer flagged for review. Must stay 0: only verified rows enter. */
	reviewRows: number;
	/** Source rows flagged `review` that the subset therefore excludes. */
	reviewCandidates: number;
	verifiedFrom: string | null;
	verifiedTo: string | null;
	sources: string[];
	wards: LegalWardCoverage[];
};

/** Five decimals is ~1.1 m; below that two rows are the same pin, not two sites. */
function coordinateKey(row: { lat: number; lon: number }): string {
	return `${row.lat.toFixed(5)},${row.lon.toFixed(5)}`;
}

/**
 * The quality figures the dashboard shows. Each one is counted from the subset
 * the licence actually permits, so an empty subset reports zero rows covered
 * rather than a plausible-looking conversion from another layer.
 */
export function legalAudit(subset: LegalSubset, data: Data): LegalAudit {
	const wards: LegalWardCoverage[] = [];
	const seenWards = new Set<string>();
	for (const feature of data.wards?.features ?? []) {
		const props = featureProperties(feature);
		if (!props.code || seenWards.has(props.code)) continue;
		seenWards.add(props.code);
		wards.push({ code: props.code, name: props.name || props.code, rows: 0 });
	}
	const byCode = new Map(wards.map((ward) => [ward.code, ward]));
	const groups = new Map<string, number>();
	let missingAddress = 0;
	let reviewRows = 0;
	for (const row of subset.rows) {
		const ward = byCode.get(row.ward);
		if (ward) ward.rows += 1;
		if (!row.address.trim()) missingAddress += 1;
		if (row.verification !== "verified") reviewRows += 1;
		const key = coordinateKey(row);
		groups.set(key, (groups.get(key) ?? 0) + 1);
	}
	const dates = subset.rows.map((row) => row.verifiedDate).sort(byText);
	const reviewCandidates = (data.companies?.features ?? []).filter(
		(feature) => feature.properties?.verification === "review",
	).length;
	return {
		rows: subset.rows.length,
		wardsTotal: wards.length,
		wardsCovered: wards.filter((ward) => ward.rows > 0).length,
		missingAddress,
		duplicateGroups: [...groups.values()].filter((count) => count > 1).length,
		duplicateRows: [...groups.values()]
			.filter((count) => count > 1)
			.reduce((total, count) => total + count, 0),
		reviewRows,
		reviewCandidates,
		verifiedFrom: dates[0] ?? null,
		verifiedTo: dates[dates.length - 1] ?? null,
		sources: [...new Set(subset.rows.map((row) => row.source))].sort(byText),
		wards,
	};
}

/** The fields the CSV writes, in order; a gated field is simply absent. */
export function publishedQuality(data: Data) {
	if (!data.wards || !data.pois || !data.companies) return null;
	const rows = data.wards.features.map((w) => {
		const { code, name } = featureProperties(w);
		return {
			code: code ?? "",
			name: name ?? "",
			values: [0, 0, 0, 0, 0, 0, 0],
		};
	});
	const byCode = new Map(rows.map((row) => [row.code, row.values]));
	for (const [layer, collection] of [data.pois, data.companies].entries()) {
		const seen = new Set<string>();
		for (const feature of collection.features) {
			const p = pointProperties(feature),
				counts = byCode.get(p.ward);
			if (!counts) continue;
			if (!p.sample) {
				counts[6]++;
				continue;
			}
			counts[layer]++;
			if (!p.address?.trim()) counts[layer + 2]++;
			const point = coordinatesOf(feature);
			if (!point) continue;
			const key = coordinateKey(point);
			if (seen.has(key)) counts[layer + 4]++;
			seen.add(key);
		}
	}
	const total = Array.from({ length: 7 }, (_, i) =>
		rows.reduce((sum, r) => sum + r.values[i], 0),
	);
	const csv = [
		"code,ward,poi,sites,poi_missing_address,sites_missing_address,poi_repeat_5dp,sites_repeat_5dp,review",
		...rows.map((r) =>
			[csvCell(r.code), csvCell(r.name), ...r.values].join(","),
		),
	].join("\r\n");
	return { rows, total, csv };
}

export function legalCsvFields(taxPermitted: boolean): string[] {
	const fields: string[] = ["id", "name"];
	if (taxPermitted) fields.push("tax_code");
	fields.push(
		"industry",
		"address",
		"ward",
		"latitude",
		"longitude",
		"accuracy_m",
		"source",
		"verified_date",
		"verification",
	);
	return fields;
}

/**
 * The CSV of the subset. Numbers stay unquoted so a spreadsheet reads them as
 * numbers; every text cell goes through `csvCell`, which quotes it and defuses a
 * leading `=`, `+`, `-`, `@`, tab or line break. An empty subset writes the
 * header alone — no placeholder row is ever invented.
 */
export function legalSubsetCsv(
	subset: LegalSubset,
	{ taxPermitted }: { taxPermitted: boolean },
): string {
	taxPermitted = taxPermitted && subset.licence.taxPermitted;
	const lines = subset.rows.map((row) => {
		const cells: string[] = [csvCell(row.id), csvCell(row.name)];
		if (taxPermitted) cells.push(csvCell(row.taxCode ?? ""));
		cells.push(
			csvCell(row.industry),
			csvCell(row.address),
			csvCell(row.ward),
			String(row.lat),
			String(row.lon),
			row.accuracyM === null ? "" : String(row.accuracyM),
			csvCell(row.source),
			csvCell(row.verifiedDate),
			csvCell(row.verification),
		);
		return cells.join(",");
	});
	return [legalCsvFields(taxPermitted).join(","), ...lines].join("\r\n");
}

/**
 * The two population figures that must never be divided into each other: the
 * yearbook's city total and the arrangement dossier's design-population scale.
 * `convertible: false` is a fact about the sources, not a UI toggle.
 */
export const populationProvenance = {
	yearbook: {
		people: 1190336,
		areaKm2: 4947.11,
		density: 240.6,
		year: 2025,
		source: "Niên giám thống kê thành phố Huế 2025, dẫn trên Cổng TTĐT Huế",
	},
	arrangement: {
		people: 1432986,
		areaKm2: 4947.14,
		year: 2025,
		source:
			"Hồ sơ sắp xếp đơn vị hành chính 2025 (data/communes/profiles.json)",
	},
	convertible: false,
} as const;
