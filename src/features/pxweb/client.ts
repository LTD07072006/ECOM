import { newProvinceCode } from "../admin/province-crosswalk-2025";

export const PXWEB_API = "https://pxweb.nso.gov.vn/api/v1/vi";

export type PxMeta = {
	title: string;
	variables: {
		code: string;
		text: string;
		values: string[];
		valueTexts: string[];
	}[];
};
export type PxCell = { labels: Record<string, string>; value: number | null };

function tableUrl(database: string, table: string) {
	if (!/^[\w.-]+\.px$/.test(table)) throw new Error("invalid_px_table");
	return `${PXWEB_API}/${encodeURIComponent(database)}/${table}`;
}

const headers = {
	"user-agent": "Mozilla/5.0 (compatible; ecom-pxweb-connector)",
};

export async function fetchPxMeta(
	database: string,
	table: string,
): Promise<PxMeta> {
	const r = await fetch(tableUrl(database, table), {
		headers,
		signal: AbortSignal.timeout(30_000),
	});
	if (!r.ok) throw new Error(`pxweb_meta_http_${r.status}`);
	return (await r.json()) as PxMeta;
}

/** Fetch one table as JSON-stat v1 (the NSO server does not serve json-stat2). */
export async function fetchPxData(
	database: string,
	table: string,
	query: { code: string; values: string[] }[],
): Promise<unknown> {
	const r = await fetch(tableUrl(database, table), {
		method: "POST",
		headers: { ...headers, "content-type": "application/json" },
		body: JSON.stringify({
			query: query.map((q) => ({
				code: q.code,
				selection: { filter: "item", values: q.values },
			})),
			response: { format: "json-stat" },
		}),
		signal: AbortSignal.timeout(60_000),
	});
	if (!r.ok) throw new Error(`pxweb_data_http_${r.status}`);
	return JSON.parse((await r.text()).replace(/^﻿/, ""));
}

type JsonStatV1 = {
	dataset: {
		dimension: Record<string, unknown> & { id: string[]; size: number[] };
		value: (number | null)[];
	};
};

/** Flatten a JSON-stat v1 dataset into labelled cells (row-major order). */
export function parseJsonStat(json: unknown): PxCell[] {
	const ds = (json as JsonStatV1)?.dataset;
	if (!ds?.dimension?.id || !Array.isArray(ds.value))
		throw new Error("invalid_json_stat");
	const { id, size } = ds.dimension;
	const labels = id.map((dimId) => {
		const cat = (
			ds.dimension[dimId] as {
				category: {
					index: Record<string, number>;
					label: Record<string, string>;
				};
			}
		).category;
		const ordered: string[] = [];
		for (const [key, pos] of Object.entries(cat.index))
			ordered[pos] = cat.label[key] ?? key;
		return ordered;
	});
	return ds.value.map((value, flat) => {
		const cell: Record<string, string> = {};
		let rest = flat;
		for (let d = id.length - 1; d >= 0; d--) {
			cell[id[d]] = labels[d][rest % size[d]];
			rest = Math.floor(rest / size[d]);
		}
		return { labels: cell, value: typeof value === "number" ? value : null };
	});
}

export type Aggregation =
	| { kind: "sum"; measure: string }
	| { kind: "ratio"; numerator: string; denominator: string; scale: number };

/**
 * Turn PX cells (old 63- or new 34-province rows) into values keyed by the
 * July 2025 province code. Regions/national rows are ignored; ratios are
 * recomputed from summed components, never averaged.
 */
export function toProvinceSeries(
	cells: PxCell[],
	opts: { regionDim: string; measureDim: string; aggregation: Aggregation },
): {
	values: { code: string; value: number | null }[];
	unmatched: string[];
	sources: Record<string, string[]>;
} {
	const sums = new Map<string, Record<string, number | null>>();
	const sources: Record<string, string[]> = {};
	const unmatched = new Set<string>();
	const measures =
		opts.aggregation.kind === "sum"
			? [opts.aggregation.measure]
			: [opts.aggregation.numerator, opts.aggregation.denominator];
	for (const cell of cells) {
		const measure = cell.labels[opts.measureDim];
		if (!measures.includes(measure)) continue;
		const region = cell.labels[opts.regionDim];
		const code = newProvinceCode(region);
		if (!code) {
			unmatched.add(region);
			continue;
		}
		const entry = sums.get(code) ?? {};
		const prev = entry[measure];
		// A missing component makes the merged province value unknown, not smaller.
		entry[measure] =
			prev === null || cell.value === null ? null : (prev ?? 0) + cell.value;
		sums.set(code, entry);
		sources[code] = [...new Set([...(sources[code] ?? []), region])];
	}
	const values = [...sums.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([code, entry]) => {
			const agg = opts.aggregation;
			if (agg.kind === "sum")
				return { code, value: entry[agg.measure] ?? null };
			const n = entry[agg.numerator];
			const d = entry[agg.denominator];
			return {
				code,
				value: n == null || d == null || d === 0 ? null : (n / d) * agg.scale,
			};
		});
	return { values, unmatched: [...unmatched].sort(), sources };
}
