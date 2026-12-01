import "dotenv/config";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import {
	type Aggregation,
	fetchPxData,
	fetchPxMeta,
	PXWEB_API,
	parseJsonStat,
	toProvinceSeries,
} from "../features/pxweb/client";
import { env } from "../lib/env";
import { registerDataset } from "./dataset-store";
import type { DatasetInput } from "./release-data";
import { lockReleases, recordImport } from "./release-workflow";

// Scheduled NSO PX-Web pull → validated (staged) datasets for reviewer/steward
// approval in /internal/releases. This script never publishes.

type SeriesConfig = {
	database: string;
	table: string;
	regionDim: string;
	timeDim: string;
	measureDim: string;
	aggregation: Aggregation;
	indicator: {
		code: string;
		label: string;
		definition: string;
		unit: string;
		valueType: "integer" | "decimal" | "percent";
		scope: string;
	};
};

const POPULATION_DB = "Dân số và lao động";
const AREA = "Diện tích(Km2)(*)";
const POP = "Dân số trung bình (Nghìn người)";

export const SERIES: SeriesConfig[] = [
	{
		database: POPULATION_DB,
		table: "V02.01.px",
		regionDim: "Địa phương",
		timeDim: "Năm",
		measureDim: "Chỉ tiêu",
		aggregation: { kind: "sum", measure: AREA },
		indicator: {
			code: "AREA_KM2",
			label: "Land area",
			definition:
				"Natural land area of the province (NSO), summed to July 2025 provinces.",
			unit: "km2",
			valueType: "decimal",
			scope: "province_total",
		},
	},
	{
		database: POPULATION_DB,
		table: "V02.01.px",
		regionDim: "Địa phương",
		timeDim: "Năm",
		measureDim: "Chỉ tiêu",
		aggregation: {
			kind: "ratio",
			numerator: POP,
			denominator: AREA,
			scale: 1000,
		},
		indicator: {
			code: "POP_DENSITY",
			label: "Population density",
			definition:
				"Average population per km2, recomputed from summed population and area for July 2025 provinces.",
			unit: "people/km2",
			valueType: "decimal",
			scope: "province_average",
		},
	},
];

function stableUuid(seed: string) {
	const h = createHash("sha1").update(seed).digest("hex");
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const GEOGRAPHY_VERSION = "VN_ADMIN_2025_07";
const outDir = join("data", "pxweb", new Date().toISOString().slice(0, 10));
const today = new Date().toISOString().slice(0, 10);

const staged: {
	series: SeriesConfig;
	dataset: DatasetInput;
	year: string;
	periodLabel: string;
	values: { code: string; value: number | null }[];
}[] = [];
const metaCache = new Map<string, Awaited<ReturnType<typeof fetchPxMeta>>>();

for (const series of SERIES) {
	const key = `${series.database}/${series.table}`;
	const meta =
		metaCache.get(key) ?? (await fetchPxMeta(series.database, series.table));
	metaCache.set(key, meta);
	const time = meta.variables.find((v) => v.code === series.timeDim);
	if (!time) throw new Error(`time dimension missing in ${key}`);
	const latest = time.values.length - 1;
	const year = time.valueTexts[latest];
	const raw = await fetchPxData(series.database, series.table, [
		{ code: series.timeDim, values: [time.values[latest]] },
	]);
	const result = toProvinceSeries(parseJsonStat(raw), series);
	if (result.values.length !== 34)
		throw new Error(
			`${series.indicator.code}: expected 34 provinces, got ${result.values.length}`,
		);
	const periodLabel = year;
	const body = JSON.stringify({ periodLabel, values: result.values }, null, 2);
	const file = `${series.indicator.code.toLowerCase()}-${year}.json`;
	await mkdir(outDir, { recursive: true });
	await writeFile(join(outDir, file), body);
	const sourceUrl = `${PXWEB_API}/${encodeURIComponent(series.database)}/${series.table}`;
	staged.push({
		series,
		year,
		periodLabel,
		values: result.values,
		dataset: {
			file,
			sha256: createHash("sha256").update(body).digest("hex"),
			sourceSha256: createHash("sha256")
				.update(JSON.stringify(raw))
				.digest("hex"),
			datasetCode: `VN_NSO_PX_${series.table.replace(/\W/g, "_").toUpperCase()}_${series.indicator.code}`,
			version: `${series.table}-${year}`,
			owner: "Market Intelligence Data Steward",
			dataAsOf: `${year}-12-31`,
			reviewedOn: today,
			reviewIntervalDays: 365,
			source: {
				id: stableUuid(sourceUrl),
				type: "official",
				publisher: "Cục Thống kê, Bộ Tài chính",
				title: `NSO PX-Web ${series.table}: ${meta.title}`,
				url: sourceUrl,
				license: "Public NSO statistics. Credit Cục Thống kê when reproducing.",
				citation: `Cục Thống kê, Bộ Tài chính, PX-Web table ${series.table}`,
			},
		} as DatasetInput,
	});
	console.log(
		JSON.stringify({
			event: "pxweb_series",
			code: series.indicator.code,
			year,
			provinces: result.values.length,
			ignoredRows: result.unmatched.length,
		}),
	);
}

const manifest = {
	kind: "pxweb",
	geographyVersion: GEOGRAPHY_VERSION,
	series: staged.map((s) => ({
		code: s.series.indicator.code,
		version: s.dataset.version,
		sha256: s.dataset.sha256,
	})),
};
await writeFile(
	join(outDir, "manifest.json"),
	JSON.stringify(manifest, null, 2),
);

const client = postgres(env.DATABASE_URL, { max: 1 });
try {
	await client.begin(async (tx) => {
		await lockReleases(tx);
		const provinces = await tx<{ geo_id: string; admin_code: string }[]>`
			select geo.geo_id, geo.admin_code
			from market_entry.geo_units geo
			join market_entry.geography_versions geography using (geography_version_id)
			where geography.code = ${GEOGRAPHY_VERSION} and geography.status = 'active' and geo.level = 'province'`;
		const provinceIds = new Map(provinces.map((p) => [p.admin_code, p.geo_id]));
		if (provinceIds.size !== 34)
			throw new Error("Publish the VN_ADMIN_2025_07 foundation first.");

		const registered = [];
		for (const s of staged)
			registered.push({ s, ...(await registerDataset(tx, s.dataset)) });
		if (registered.every((r) => r.published)) {
			console.log(
				JSON.stringify({ event: "pxweb_stage", status: "already_published" }),
			);
			return;
		}
		const batchId = await recordImport(
			tx,
			"wave2",
			GEOGRAPHY_VERSION,
			manifest,
			registered.map((r) => r.id),
		);

		for (const { s, id: versionId } of registered) {
			const { code, label, definition, unit, valueType, scope } =
				s.series.indicator;
			await tx`
				insert into market_entry.indicator_definitions
					(code, label, description, domain, value_type, unit, period_type, polarity, score_eligible, status)
				values (${code}, ${label}, ${definition}, 'market_context', ${valueType}, ${unit}, 'year', 'context_only', false, 'active')
				on conflict (code) do nothing`;
			const [indicator] = await tx<{ indicator_id: string }[]>`
				select indicator_id from market_entry.indicator_definitions
				where code = ${code} and unit = ${unit} and value_type = ${valueType} and description = ${definition}`;
			if (!indicator)
				throw new Error(`Incompatible indicator definition ${code}`);
			const records = s.values.map((row) => ({
				geo_id: provinceIds.get(row.code),
				indicator_id: indicator.indicator_id,
				period_start: `${s.year}-01-01`,
				period_end: `${s.year}-12-31`,
				period_label: s.periodLabel,
				value_numeric: row.value,
				value_type: valueType,
				unit,
				scope,
				source_id: s.dataset.source.id,
				dataset_version_id: versionId,
				quality_status: row.value === null ? "unavailable" : "supported",
				missing_reason: row.value === null ? "no_data" : null,
				method_note: `NSO PX-Web ${s.series.table}; old provinces mapped to July 2025 provinces (${s.series.aggregation.kind}).`,
				limitations:
					"Province figures follow NSO definitions; merged provinces are aggregated from pre-July-2025 rows.",
			}));
			await tx`insert into market_entry.observations ${tx(records)} on conflict on constraint observations_natural_key do nothing`;
		}
		console.log(
			JSON.stringify({
				event: "pxweb_stage",
				status: "validated",
				batchId,
				datasets: registered.length,
			}),
		);
	});
} finally {
	await client.end();
}
