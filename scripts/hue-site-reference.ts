/**
 * Regenerates the checked-in site-comparison reference data from the published
 * layers:
 * - Per-ward reference sets for all 5 exact industries (`cafe`, `restaurant`,
 *   `hotel`, `school`, `tourism`) PLUS the 3 legacy broad sectors (`food`,
 *   `shopping`, `lodging`) across all 5 radii (`0.25`, `0.5`, `0.75`, `1`, `2` km).
 *   Every radius is computed directly from the same filter & formula — NEVER
 *   interpolated.
 * - Coverage and exclusion report per `target × radius`.
 * - Compact road box index so circle queries avoid walking 13 MB of geometry.
 *
 * Run from the repository root after any change to `public/hue`:
 *
 *   bun run hue:sites:reference
 *
 * The file it writes is keyed to `layerVersion()` and `SITE_FORMULA_VERSION`,
 * so a stale reference file can never be used; the accompanying test
 * (`tests/features/hue-site-reference.test.ts`) fails until this is rerun.
 */

import { join } from "node:path";
import { industries } from "../src/features/hue/competition";
import { layerVersion } from "../src/features/hue/dataset-version";
import type { Data } from "../src/features/hue/model";
import {
	legacySectors,
	liveReferenceSamplesWithReport,
	type ScoreTarget,
	SITE_FORMULA_VERSION,
	SITE_REFERENCE_UNIT,
	SITE_REFERENCE_UNIT_DESCRIPTION,
	supportedSiteRadii,
} from "../src/features/hue/site-score";

const root = join(import.meta.dir, "..");
const dir = join(root, "public", "hue");
const targets: readonly ScoreTarget[] = [...industries, ...legacySectors];
const radii = supportedSiteRadii;
const layerKeys = ["city", "wards", "roads", "pois", "companies"] as const;

/** Degrees per stored unit on both axes: a thousandth is about 110 m. */
const units = 1000;
const limits = { min: -32768, max: 32767 };

async function readLayers(): Promise<Data> {
	const data: Data = {};
	for (const key of layerKeys) {
		const file = Bun.file(join(dir, `${key}.geojson`));
		data[key] = (await file.json()) as GeoJSON.FeatureCollection;
	}
	return data;
}

type Box = { west: number; south: number; east: number; north: number } | null;

/** The published bounding box of one road geometry, or null without one. */
function boxOf(feature: GeoJSON.Feature): Box {
	let west = Number.POSITIVE_INFINITY;
	let south = Number.POSITIVE_INFINITY;
	let east = Number.NEGATIVE_INFINITY;
	let north = Number.NEGATIVE_INFINITY;
	const walk = (value: unknown): void => {
		if (!Array.isArray(value)) return;
		const [first, second] = value;
		if (typeof first === "number" && typeof second === "number") {
			if (!Number.isFinite(first) || !Number.isFinite(second)) return;
			west = Math.min(west, first);
			east = Math.max(east, first);
			south = Math.min(south, second);
			north = Math.max(north, second);
			return;
		}
		for (const child of value) walk(child);
	};
	walk((feature.geometry as { coordinates?: unknown } | null)?.coordinates);
	if (!Number.isFinite(west)) return null;
	return { west, south, east, north };
}

function quantise(
	value: number,
	origin: number,
	round: "floor" | "ceil",
): number {
	const scaled = Math[round]((value - origin) * units);
	if (!Number.isFinite(scaled) || scaled < limits.min || scaled > limits.max) {
		throw new Error(
			`Road box value ${value} does not fit int16 at ${units} units/degree`,
		);
	}
	return scaled;
}

/** Packed int16 quads, west/south/east/north, cumulative sums applied later. */
function roadQuads(roads: GeoJSON.FeatureCollection): {
	quads: Int16Array;
	origin: { lon: number; lat: number };
} {
	const boxes = roads.features.map(boxOf);
	let west = Number.POSITIVE_INFINITY;
	let south = Number.POSITIVE_INFINITY;
	for (const box of boxes) {
		if (!box) continue;
		west = Math.min(west, box.west);
		south = Math.min(south, box.south);
	}
	// Two decimal places keep the origin stable across regenerations.
	const origin = {
		lon: Math.floor(west * 100) / 100,
		lat: Math.floor(south * 100) / 100,
	};
	const flat = new Int16Array(roads.features.length * 4);
	boxes.forEach((box, index) => {
		const base = index * 4;
		if (!box) {
			// max below min: a row the circle query never accepts.
			flat[base] = 1;
			flat[base + 1] = 0;
			flat[base + 2] = 0;
			flat[base + 3] = 0;
			return;
		}
		flat[base] = quantise(box.west, origin.lon, "floor");
		flat[base + 1] = quantise(box.south, origin.lat, "floor");
		flat[base + 2] = quantise(box.east, origin.lon, "ceil");
		flat[base + 3] = quantise(box.north, origin.lat, "ceil");
	});
	return { quads: flat, origin };
}

/** Delta coding along the feature order, which is what gzip compresses well. */
function deltaCode(quads: Int16Array): Int16Array {
	const coded = new Int16Array(quads.length);
	for (let index = 0; index < quads.length; index += 1)
		coded[index] = quads[index] - (index >= 4 ? quads[index - 4] : 0);
	// Round-trip before writing: a wrapped delta would silently move a box.
	for (let index = 4; index < coded.length; index += 1)
		coded[index] += coded[index - 4];
	if (!coded.every((value, index) => value === quads[index]))
		throw new Error("Delta coding does not round-trip on this layer");
	for (let index = coded.length - 1; index >= 4; index -= 1)
		coded[index] -= coded[index - 4];
	return coded;
}

async function format(paths: string[]): Promise<void> {
	const result = Bun.spawnSync(
		[
			join(root, "node_modules", ".bin", "biome"),
			"format",
			"--write",
			...paths,
		],
		{ stdout: "pipe", stderr: "pipe" },
	);
	if (result.exitCode !== 0)
		throw new Error(`biome format failed: ${result.stderr.toString()}`);
}

async function main() {
	const data = await readLayers();
	const version = await layerVersion(dir);

	const samples: Record<string, readonly unknown[]> = {};
	const coverage: Record<
		string,
		{
			key: string;
			target: string;
			radiusKm: number;
			demandMode: string;
			totalWards: number;
			validSamples: number;
			excludedSamples: number;
			excludedReasons: Record<string, number>;
			nonZeroIndustrySamples: number;
		}
	> = {};
	let totalValidSamples = 0;
	let totalExcludedSamples = 0;

	for (const target of targets) {
		for (const radiusKm of radii) {
			const report = liveReferenceSamplesWithReport(data, target, radiusKm);
			samples[report.key] = report.samples;
			coverage[report.key] = {
				key: report.key,
				target: report.target,
				radiusKm: report.radiusKm,
				demandMode: report.demandMode,
				totalWards: report.totalWards,
				validSamples: report.validSamples,
				excludedSamples: report.excludedSamples,
				excludedReasons: report.excludedReasons,
				nonZeroIndustrySamples: report.nonZeroIndustrySamples,
			};
			totalValidSamples += report.validSamples;
			totalExcludedSamples += report.excludedSamples;
		}
	}

	const summary = {
		targets: [...targets],
		radii: [...radii],
		totalTables: Object.keys(samples).length,
		totalWardsPerTable: data.wards?.features.length ?? 0,
		validSamples: totalValidSamples,
		excludedSamples: totalExcludedSamples,
	};

	const roads = data.roads;
	if (!roads) throw new Error("no road layer");
	const { quads, origin } = roadQuads(roads);
	const coded = deltaCode(quads);
	const base64 = Buffer.from(coded.buffer).toString("base64");

	const referencePath = join(
		root,
		"src",
		"features",
		"hue",
		"site-reference.generated.ts",
	);
	const boxPath = join(
		root,
		"src",
		"features",
		"hue",
		"site-road-box.generated.ts",
	);

	await Bun.write(
		referencePath,
		`/**
 * Generated by \`bun run hue:sites:reference\` — do not edit by hand.
 *
 * One row per ward that carries a valid sample for this industry/sector and
 * radius: the recorded POI nearest that ward's mean point position, evaluated
 * directly at the exact same circle radius (\`distance <= radiusKm\`) and filter
 * (never interpolated). A row is only present when the ward has POI coverage,
 * a valid resident density profile, and at least one road segment in the circle.
 *
 * \`SITE_REFERENCE_VERSION\` is the content digest of the five published layers,
 * and \`SITE_FORMULA_VERSION\` pins the scoring formula, so stale samples are
 * never served.
 */
export const SITE_REFERENCE_FORMAT = 2;

export const SITE_REFERENCE_VERSION = ${JSON.stringify(version)};

export const SITE_FORMULA_VERSION = ${JSON.stringify(SITE_FORMULA_VERSION)};

export const SITE_REFERENCE_UNIT = ${JSON.stringify(SITE_REFERENCE_UNIT)};

export const SITE_REFERENCE_UNIT_INFO = ${JSON.stringify(
			SITE_REFERENCE_UNIT_DESCRIPTION,
			null,
			"\t",
		)};

/** Published feature counts; a layer of another size takes the direct path. */
export const SITE_REFERENCE_COUNTS = ${JSON.stringify(
			Object.fromEntries(
				layerKeys.map((key) => [key, data[key]?.features.length ?? 0]),
			),
			null,
			"\t",
		)};

export type GeneratedReferenceSample = {
\tward: string;
\tdemand: number;
\tcompetition: number;
\taccess: number;
};

export type GeneratedReferenceCoverage = {
\tkey: string;
\ttarget: string;
\tradiusKm: number;
\tdemandMode: string;
\ttotalWards: number;
\tvalidSamples: number;
\texcludedSamples: number;
\texcludedReasons: Record<string, number>;
\tnonZeroIndustrySamples: number;
};

export const SITE_REFERENCE_SUMMARY = ${JSON.stringify(summary, null, "\t")};

export const SITE_REFERENCE_COVERAGE: Record<
\tstring,
\tGeneratedReferenceCoverage
> = ${JSON.stringify(coverage, null, "\t")};

export const SITE_REFERENCE_SAMPLES: Record<
\tstring,
\treadonly GeneratedReferenceSample[]
> = ${JSON.stringify(samples, null, "\t")};
`,
	);

	await Bun.write(
		boxPath,
		`/**
 * Generated by \`bun run hue:sites:reference\` — do not edit by hand.
 *
 * One int16 quad per road feature, in the published order: west/south/east/north
 * in units of 1/1000°, rounded outwards so a stored box always contains the road.
 * The quads are delta coded along that order (\`d[i] = q[i] - q[i - 4]\`) and then
 * base64 encoded, which is about half the size of the plain quads.
 */
export const ROAD_BOX_FORMAT = 1;

/** Published road feature count; the index covers exactly these features. */
export const ROAD_BOX_FEATURES = ${roads.features.length};

/** Stored units per degree on both axes. */
export const ROAD_BOX_UNITS = ${units};

export const ROAD_BOX_ORIGIN = ${JSON.stringify(origin, null, "\t")};

export const ROAD_BOX_DATA =
\t${JSON.stringify(base64)};
`,
	);

	await format([referencePath, boxPath]);

	console.log(`version ${version} (${SITE_FORMULA_VERSION})`);
	console.log(`unit ${SITE_REFERENCE_UNIT}`);
	console.log(
		`tables ${summary.totalTables} | valid ${summary.validSamples} | excluded ${summary.excludedSamples}`,
	);
	console.log(
		"coverage report (target | radiusKm -> valid/total, nonZeroIndustry):",
	);
	for (const entry of Object.values(coverage)) {
		console.log(
			`  ${entry.target.padEnd(10)} ${String(entry.radiusKm).padEnd(4)} km -> ${entry.validSamples}/${entry.totalWards} valid (excluded ${entry.excludedSamples}), nonZero=${entry.nonZeroIndustrySamples}`,
		);
	}
	console.log(
		`road boxes ${roads.features.length} features, ${base64.length} base64 chars`,
	);
}

if (import.meta.main) {
	await main();
}
