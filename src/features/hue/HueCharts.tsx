/**
 * HUE §4.1 — the three charts under the map, drawn as plain SVG.
 *
 * No chart library: the shapes are a few polygons and rectangles, so the figures
 * stay dependency-free, printable and inside the CSP. Every chart reads values
 * the rest of the page already publishes and never invents a zero: a missing
 * percentile draws no polygon, an absent layer is "no data", and the two-bank
 * comparison is the four-ward research proxy from `river.ts`, not a boundary.
 */
"use client";

import { useId, useMemo } from "react";
import "../../app/styles/hue-charts.css";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import { formatDistance } from "./map-tools";
import {
	type MarketCategoryId,
	marketCategoryById,
	marketCategoryIds,
	marketCategoryLabel,
	marketCategoryOf,
} from "./market-categories";
import type { Data } from "./model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	pointProperties,
} from "./points";
import type { BankGroup } from "./river";
import type { Pillars, SiteResult } from "./site-score";

const copy = {
	vi: {
		radarTitle: "Biểu đồ radar ba trục",
		radarHint:
			"Bách phân vị trong bộ tham chiếu của cùng bán kính và cùng ngành; cạnh tranh đã đảo nên cao hơn là ít đối thủ hơn. Điểm thiếu dữ liệu không được vẽ thành 0.",
		radarEmpty: "Chưa điểm nào đủ dữ liệu tham chiếu để vẽ radar.",
		demand: "Nhu cầu",
		competition: "Cạnh tranh",
		access: "Tiếp cận",
		unknown: "Chưa đủ dữ liệu tham chiếu",
		rawCount: (count: string) => `${count} đối thủ cùng ngành`,
		noCentre: "Chưa có tâm khảo sát để đếm cơ cấu trong vòng.",
		noPois: "Chưa tải lớp POI nên chưa đếm được ngành nào.",
		breakdownHint:
			"Chỉ tính bốn nhóm POI hiển thị và cơ sở kinh doanh, không phải tất cả POI. Đếm trên toàn bộ vòng tròn, không lọc theo địa bàn; điểm kinh doanh cần duyệt bị loại khỏi cột cơ sở.",
		companyLabel: "Cơ sở kinh doanh",
		emptyCircle: "Chưa có điểm nào trong vòng bán kính này.",
		missing: "chưa có dữ liệu",
		riverTitle: "So sánh hai bờ sông Hương",
		north: "Bờ Bắc",
		south: "Bờ Nam",
		population: "Dân số hồ sơ",
		density: "Mật độ dân số (/km²)",
		pois: "POI đã ghi nhận",
		companies: "Cơ sở kinh doanh",
		riverNote:
			"So sánh bốn phường, mỗi bờ hai phường, không theo ranh giới sông chính thức. Chỉ so chiều dài cột trong cùng một hàng. Dân số, diện tích theo hồ sơ sắp xếp 2025; POI theo ảnh chụp OSM 03/12/2026 nên chỉ đọc cùng kỳ trong từng nhóm.",
		riverEmpty: "Chưa đủ dữ liệu cho cả hai bờ.",
	},
	en: {
		radarTitle: "Three-axis radar chart",
		radarHint:
			"Percentiles within the reference set at the same radius and sector; competition is already inverted, so higher means fewer competitors. A missing score is never drawn as zero.",
		radarEmpty: "No site has enough reference data to draw a radar yet.",
		demand: "Demand",
		competition: "Competition",
		access: "Access",
		unknown: "Not enough reference data",
		rawCount: (count: string) => `${count} same-sector competitors`,
		noCentre: "No survey centre yet, so there is no circle to break down.",
		noPois: "No POI layer is loaded, so no category can be counted.",
		breakdownHint:
			"Only the four POI categories shown and business sites are included, not all POIs. Counted over the whole circle, never by ward filter; business rows flagged for review are left out of the companies bar.",
		companyLabel: "Business sites",
		emptyCircle: "No point falls inside this radius.",
		missing: "no data",
		riverTitle: "Comparing the two banks of the Hương",
		north: "North bank",
		south: "South bank",
		population: "Record population",
		density: "Population density (/km²)",
		pois: "Recorded POIs",
		companies: "Business sites",
		riverNote:
			"Four wards in total, two per bank, not an official river boundary. Compare bar lengths only within a row. Population and area are the 2025 administrative record; POIs are the 03/12/2026 OSM snapshot, so read each block within its own period. A ward the layer misses reads as no data for its bank.",
		riverEmpty: "Not enough data for both banks.",
	},
} as const;

/** The A/B/C letters the comparison table already gives its columns. */
const letters = "ABC";

function series(index: number): string {
	return "abc"[index] ?? "a";
}

/* ------------------------------------------------------------------- radar */

const radarAxes = [
	{ key: "demand", angle: -Math.PI / 2 },
	{ key: "competition", angle: Math.PI / 6 },
	{ key: "access", angle: (5 * Math.PI) / 6 },
] as const;

export type RadarVertex = {
	key: keyof Pillars;
	/** The percentile the vertex sits at, 0–100, as published. */
	value: number;
	/** Offset from the chart centre, y pointing down as in SVG. */
	x: number;
	y: number;
};

/**
 * Vertex offsets for one site. Demand sits up, competition right, access left;
 * distance from the centre is the percentile itself, so the already-inverted
 * competition percentile is never flipped a second time.
 */
export function radarPercentiles(
	percentiles: Pillars,
	radius: number,
): RadarVertex[] {
	return radarAxes.map(({ key, angle }) => {
		const value = Math.min(100, Math.max(0, percentiles[key]));
		const scale = (value / 100) * radius;
		return {
			key,
			value,
			x: Math.cos(angle) * scale,
			y: Math.sin(angle) * scale,
		};
	});
}

/** A full-radius triangle: the axis ends, whatever a site scores. */
const unitPillars: Pillars = { demand: 100, competition: 100, access: 100 };

export type SiteRadarChartProps = {
	/** One result per compared site, in the table's column order. */
	results: readonly SiteResult[];
};

export function SiteRadarChart({ results }: SiteRadarChartProps) {
	const locale = useLocale();
	const text = copy[locale];
	const titleId = useId();
	const number = (value: number | null, digits = 0) =>
		value === null
			? "—"
			: formatNumber(locale, value, { maximumFractionDigits: digits });
	const width = 280;
	const height = 238;
	const cx = 140;
	const cy = 118;
	const radius = 84;

	const summary = results
		.map((result, index) => {
			const name = `${letters[index] ?? "?"} · ${result.pin.name}`;
			if (!result.percentiles) return `${name}: ${text.unknown}`;
			const { demand, competition, access } = result.percentiles;
			return `${name}: ${text.demand} ${number(demand)}, ${text.competition} ${number(competition)}, ${text.access} ${number(access)}`;
		})
		.join(". ");
	const scored = results.some((result) => result.percentiles !== null);

	return (
		<section className="hue-chart hue-chart-radar" aria-labelledby={titleId}>
			<h4 id={titleId} className="hue-chart-title">
				{text.radarTitle}
			</h4>
			{scored ? (
				<svg
					className="hue-chart-svg"
					viewBox={`0 0 ${width} ${height}`}
					role="img"
					aria-label={`${text.radarTitle}. ${summary}`}
				>
					<title>{`${text.radarTitle}. ${summary}`}</title>
					{[0.25, 0.5, 0.75, 1].map((step) => (
						<circle
							key={step}
							className="hue-chart-grid"
							cx={cx}
							cy={cy}
							r={radius * step}
						/>
					))}
					{radarPercentiles(unitPillars, radius).map((vertex) => (
						<line
							key={vertex.key}
							className="hue-chart-axis"
							x1={cx}
							y1={cy}
							x2={cx + vertex.x}
							y2={cy + vertex.y}
						/>
					))}
					{(
						[
							{ key: "demand", x: cx, y: cy - radius - 8, anchor: "middle" },
							{
								key: "competition",
								x: cx + Math.cos(Math.PI / 6) * radius + 4,
								y: cy + radius / 2 + 14,
								anchor: "start",
							},
							{
								key: "access",
								x: cx - Math.cos(Math.PI / 6) * radius - 4,
								y: cy + radius / 2 + 14,
								anchor: "end",
							},
						] as const
					).map((label) => (
						<text
							key={label.key}
							className="hue-chart-axis-label"
							x={label.x}
							y={label.y}
							textAnchor={label.anchor}
						>
							{text[label.key]}
						</text>
					))}
					{results.map((result, index) =>
						result.percentiles ? (
							<polygon
								key={`${result.pin.lon}-${result.pin.lat}`}
								className={`hue-chart-poly is-${series(index)}`}
								points={radarPercentiles(result.percentiles, radius)
									.map((vertex) => `${cx + vertex.x},${cy + vertex.y}`)
									.join(" ")}
							/>
						) : null,
					)}
				</svg>
			) : (
				<p className="hue-hint">{text.radarEmpty}</p>
			)}
			<ul className="hue-chart-keys">
				{results.map((result, index) => (
					<li key={`${result.pin.name}-${result.pin.lon}-${result.pin.lat}`}>
						<span
							className={`hue-chart-key is-${series(index)}`}
							aria-hidden="true"
						/>
						<span className="hue-chart-key-name">
							{`${letters[index] ?? "?"} · ${result.pin.name}`}
						</span>
						<span className="hue-chart-key-values">
							{result.percentiles
								? `${text.demand} ${number(result.percentiles.demand)} · ${text.competition} ${number(result.percentiles.competition)} · ${text.access} ${number(result.percentiles.access)}`
								: text.unknown}
						</span>
						<span className="hue-chart-key-raw">
							{text.rawCount(number(result.competitors))}
						</span>
					</li>
				))}
			</ul>
			<p className="hue-chart-note">{text.radarHint}</p>
		</section>
	);
}

/* --------------------------------------------------------------- breakdown */

export type BreakdownId = MarketCategoryId | "companies";
export type BreakdownRow = { id: BreakdownId; count: number | null };

/**
 * Where the points inside one survey circle fall, by market category.
 *
 * Counts use the whole circle, so the denominator is the radius the reader
 * picked rather than the filtered ward area; business rows flagged for review
 * (`sample === false`) are out of the analytical sample and are never counted.
 * A missing layer is a null count, never a measured zero.
 */
export function radiusBreakdown(
	data: Data,
	center: Coordinates,
	radiusKm: number,
): BreakdownRow[] {
	const radius = Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 0;
	const rows: BreakdownRow[] = marketCategoryIds.map((id) => ({
		id,
		count: data.pois ? 0 : null,
	}));
	const byId = new Map(rows.map((row) => [row.id, row]));
	for (const feature of data.pois?.features ?? []) {
		const category = marketCategoryOf(pointProperties(feature).kind);
		if (!category) continue;
		const at = coordinatesOf(feature);
		if (!at || !(distanceKm(center, at) <= radius)) continue;
		const row = byId.get(category);
		if (row && row.count !== null) row.count += 1;
	}
	let companies: number | null = data.companies ? 0 : null;
	if (companies !== null) {
		for (const feature of data.companies?.features ?? []) {
			if (feature.properties?.sample === false) continue;
			const at = coordinatesOf(feature);
			if (!at || !(distanceKm(center, at) <= radius)) continue;
			companies += 1;
		}
	}
	return [...rows, { id: "companies", count: companies }];
}

export type RadiusBreakdownChartProps = {
	/** The unfiltered territory layers: the circle is never cut by a ward filter. */
	data: Data;
	center: Coordinates | null;
	radiusKm: number;
};

export function RadiusBreakdownChart({
	data,
	center,
	radiusKm,
}: RadiusBreakdownChartProps) {
	const locale = useLocale();
	const text = copy[locale];
	const rows = useMemo(
		() => (center ? radiusBreakdown(data, center, radiusKm) : []),
		[data, center, radiusKm],
	);
	if (!center) return <p className="hue-hint">{text.noCentre}</p>;

	const number = (value: number) =>
		formatNumber(locale, value, { maximumFractionDigits: 0 });
	const label = (row: BreakdownRow) =>
		row.id === "companies"
			? text.companyLabel
			: marketCategoryLabel(row.id, locale);
	const known = rows.some((row) => row.count !== null);
	if (!known) return <p className="hue-hint">{text.noPois}</p>;

	const max = Math.max(1, ...rows.map((row) => row.count ?? 0));
	const trackX = 112;
	const trackWidth = 130;
	const rowHeight = 24;
	const top = 6;
	const width = 300;
	const height = top + rows.length * rowHeight + 2;
	const valueText = (value: number | null) =>
		value === null ? "—" : number(value);
	const summary = rows
		.map(
			(row) =>
				`${label(row)} ${row.count === null ? text.missing : number(row.count)}`,
		)
		.join(" · ");
	const allZero = rows.every((row) => row.count === 0);

	return (
		<div className="hue-chart hue-chart-breakdown">
			<svg
				className="hue-chart-svg hue-chart-svg-wide"
				viewBox={`0 0 ${width} ${height}`}
				role="img"
				aria-label={`${formatDistance(radiusKm, locale)}: ${summary}`}
			>
				<title>{summary}</title>
				{rows.map((row, index) => {
					const y = top + index * rowHeight;
					const bar = row.count === null ? 0 : (row.count / max) * trackWidth;
					return (
						<g key={row.id}>
							<text
								className="hue-chart-label"
								x={0}
								y={y + 15}
								textAnchor="start"
							>
								{label(row)}
							</text>
							<rect
								className="hue-chart-track"
								x={trackX}
								y={y + 6}
								width={trackWidth}
								height={11}
								rx={2}
							/>
							<rect
								className="hue-chart-bar"
								x={trackX}
								y={y + 6}
								width={bar}
								height={11}
								rx={2}
								fill={
									row.id === "companies"
										? "#3b3f8f"
										: (marketCategoryById(row.id)?.color ?? "#3b3f8f")
								}
							/>
							<text
								className="hue-chart-value"
								x={width}
								y={y + 15}
								textAnchor="end"
							>
								{valueText(row.count)}
							</text>
						</g>
					);
				})}
			</svg>
			<p className="hue-chart-note">{text.breakdownHint}</p>
			{allZero ? <p className="hue-hint">{text.emptyCircle}</p> : null}
		</div>
	);
}

/* ------------------------------------------------------------------- banks */

export type RiverCompareChartProps = {
	/** `bankComparison(data)`: the four published wards on each bank. */
	banks: readonly BankGroup[];
};

export function RiverCompareChart({ banks }: RiverCompareChartProps) {
	const locale = useLocale();
	const text = copy[locale];
	const north = banks.find((bank) => bank.bank === "north");
	const south = banks.find((bank) => bank.bank === "south");
	if (!north || !south) return <p className="hue-hint">{text.riverEmpty}</p>;

	const number = (value: number | null, digits = 0) =>
		value === null
			? "—"
			: formatNumber(locale, value, { maximumFractionDigits: digits });
	const metrics = [
		{
			key: "population",
			label: text.population,
			value: (bank: BankGroup) => bank.population,
		},
		{
			key: "density",
			label: text.density,
			value: (bank: BankGroup) => bank.density,
			digits: 1,
		},
		{ key: "pois", label: text.pois, value: (bank: BankGroup) => bank.pois },
		{
			key: "companies",
			label: text.companies,
			value: (bank: BankGroup) => bank.companies,
		},
	] as const;

	const width = 320;
	const cx = 160;
	const half = 62;
	const rowHeight = 40;
	const top = 30;
	const height = top + metrics.length * rowHeight;
	const summary = metrics
		.map(
			(metric) =>
				`${metric.label}: ${text.north} ${number(metric.value(north), "digits" in metric ? metric.digits : 0)} / ${text.south} ${number(metric.value(south), "digits" in metric ? metric.digits : 0)}`,
		)
		.join(". ");

	return (
		<div className="hue-chart hue-chart-river">
			<svg
				className="hue-chart-svg hue-chart-svg-wide"
				viewBox={`0 0 ${width} ${height}`}
				role="img"
				aria-label={`${text.riverTitle}. ${summary}`}
			>
				<title>{`${text.riverTitle}. ${summary}`}</title>
				<text
					className="hue-chart-bank is-north"
					x={cx - 8}
					y={14}
					textAnchor="end"
				>
					{text.north}
				</text>
				<text
					className="hue-chart-bank is-south"
					x={cx + 8}
					y={14}
					textAnchor="start"
				>
					{text.south}
				</text>
				<line
					className="hue-chart-axis"
					x1={cx}
					y1={18}
					x2={cx}
					y2={height - 4}
				/>
				{metrics.map((metric, index) => {
					const y = top + index * rowHeight;
					const digits = "digits" in metric ? metric.digits : 0;
					const left = metric.value(north);
					const right = metric.value(south);
					const peak = Math.max(left ?? 0, right ?? 0, 1);
					const leftWidth = left === null ? 0 : (left / peak) * half;
					const rightWidth = right === null ? 0 : (right / peak) * half;
					return (
						<g key={metric.key}>
							<text
								className="hue-chart-label"
								x={cx}
								y={y}
								textAnchor="middle"
							>
								{metric.label}
							</text>
							<rect
								className="hue-chart-bar is-north"
								x={cx - leftWidth}
								y={y + 7}
								width={leftWidth}
								height={11}
								rx={2}
								fill="#174b68"
							/>
							<rect
								className="hue-chart-bar is-south"
								x={cx}
								y={y + 7}
								width={rightWidth}
								height={11}
								rx={2}
								fill="#b0511b"
							/>
							<text
								className="hue-chart-value"
								x={cx - leftWidth - 4}
								y={y + 16}
								textAnchor="end"
							>
								{number(left, digits)}
							</text>
							<text
								className="hue-chart-value"
								x={cx + rightWidth + 4}
								y={y + 16}
								textAnchor="start"
							>
								{number(right, digits)}
							</text>
						</g>
					);
				})}
			</svg>
			<p className="hue-chart-note">{text.riverNote}</p>
		</div>
	);
}
