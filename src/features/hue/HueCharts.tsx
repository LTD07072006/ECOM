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
import type { MultiRadiusSeries } from "./compare-analysis";
import {
	type CashFlowHorizon,
	type CumulativeCashFlowSchedule,
	SURPLUS_BASIS_NOTE,
} from "./compare-finance";
import {
	type Industry,
	industryLabel,
	isIndustry,
	type Locale,
} from "./competition";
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
	poiGroupLabel,
	pointProperties,
} from "./points";
import type { BankGroup } from "./river";
import type { Pillars, ScoreTarget, SiteResult } from "./site-score";

const copy = {
	vi: {
		radarTitle: "Biểu đồ radar ba trục",
		radarHint:
			"Bách phân vị trong bộ tham chiếu cùng bán kính và đúng ngành đang chọn; cạnh tranh đã đảo nên cao hơn là ít điểm cùng ngành hơn. Điểm thiếu dữ liệu không được vẽ thành 0.",
		radarEmpty: "Chưa điểm nào đủ dữ liệu tham chiếu để vẽ radar.",
		demand: "Nhu cầu",
		competition: "Cạnh tranh",
		access: "Tiếp cận",
		unknown: "Chưa đủ dữ liệu tham chiếu",
		legacyFoodCount: (count: string) => `${count} điểm Ăn uống`,
		sameCategoryCount: (count: string, industry: string) =>
			`${count} điểm cùng loại (${industry})`,
		broadGroupRef: (group: string, count: string) =>
			`nhóm rộng ${group}: ${count}`,
		anchorExcludedRef: (matched: string, excluded: string) =>
			`ghi nhận ${matched}, loại ${excluded} mốc`,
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
		multiRadiusTitle: "Diễn biến điểm sàng lọc theo bốn bán kính",
		multiRadiusEmpty:
			"Chưa có điểm tổng hợp ở các bán kính (cần tải lớp đường và chọn điểm hợp lệ). Bảng số thô bên dưới vẫn hiển thị đầy đủ.",
		multiRadiusRadius: "Bán kính",
		multiRadiusRefWards: "Phường tham chiếu",
		multiRadiusScore: "Điểm",
		multiRadiusRawCount: "Điểm cùng ngành",
		multiRadiusTotalPois: "Tổng POI",
		multiRadiusDemand: "Proxy nhu cầu",
		multiRadiusRoad: "Đường chính gần nhất",
		multiRadiusTableCaption:
			"Bảng số liệu theo bán kính (điểm bách phân vị và số thô)",
		cashFlowTitle: (months: number) =>
			`Dòng tiền tích lũy ${months} tháng (theo chi phí đã nhập)`,
		cashFlowEmpty:
			"Nhập đầy đủ đầu vào tài chính hợp lệ cho ít nhất một điểm để xem biểu đồ dòng tiền tích lũy.",
		cashFlowMonthAxis: "Tháng",
		cashFlowMillion: "tr ₫",
		cashFlowZeroLine: "Mốc 0 ₫ (hòa vốn tích lũy)",
		cashFlowFitOut: "Thiết lập (Tháng 0)",
		cashFlowDeposit: "Tiền cọc giữ riêng",
		cashFlowDepositRefund: (month: number | null) =>
			month === null ? "chưa hoàn trong kỳ" : `hoàn tháng ${month}`,
		cashFlowSurplus: "Thặng dư/tháng",
		cashFlowPayback: "Tháng hoàn vốn",
		cashFlowNoPayback: "Chưa hoàn vốn",
		cashFlowEndOperating: (months: number) => `Tích lũy vận hành T${months}`,
		cashFlowEndNet: (months: number) => `Vị thế tiền ròng T${months}`,
		cashFlowTableCaption: "Bảng tổng hợp dòng tiền tích lũy",
		cashFlowSite: "Điểm",
		cashFlowWorkingCapital: "Đệm vốn lưu động tối thiểu",
		cashFlowTroughMonth: (month: number) => `đáy tháng ${month}`,
		tornadoTitle: "Biểu đồ tornado độ nhạy",
		tornadoEmpty: "Chưa đủ dữ liệu để vẽ phân tích độ nhạy.",
		tornadoNegative: "Tác động giảm thặng dư",
		tornadoPositive: "Tác động tăng thặng dư",
		tornadoFieldLabels: {
			orders: "Số đơn/ngày",
			price: "Giá bán",
			variableCost: "Biến phí/đơn",
			cost: "Biến phí/đơn",
			rent: "Tiền thuê",
			otherFixed: "Chi phí cố định khác",
			share: "Thị phần mục tiêu",
			days: "Ngày mở cửa/tháng",
		} as Record<string, string>,
		money: "₫",
		monthsUnit: "tháng",
	},
	en: {
		radarTitle: "Three-axis radar chart",
		radarHint:
			"Percentiles within the reference set at the same radius and selected industry; competition is already inverted, so higher means fewer recorded places. A missing score is never drawn as zero.",
		radarEmpty: "No site has enough reference data to draw a radar yet.",
		demand: "Demand",
		competition: "Competition",
		access: "Access",
		unknown: "Not enough reference data",
		legacyFoodCount: (count: string) => `${count} food and drink points`,
		sameCategoryCount: (count: string, industry: string) =>
			`${count} same-category places (${industry})`,
		broadGroupRef: (group: string, count: string) =>
			`broad group ${group}: ${count}`,
		anchorExcludedRef: (matched: string, excluded: string) =>
			`${matched} matched, ${excluded} anchor excluded`,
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
		multiRadiusTitle: "Screening score across four radii",
		multiRadiusEmpty:
			"No composite scores yet across radii (load the road layer and select valid sites). Raw counts remain available below.",
		multiRadiusRadius: "Radius",
		multiRadiusRefWards: "Ref. wards",
		multiRadiusScore: "Score",
		multiRadiusRawCount: "Same-industry POIs",
		multiRadiusTotalPois: "Total POIs",
		multiRadiusDemand: "Demand proxy",
		multiRadiusRoad: "Nearest main road",
		multiRadiusTableCaption:
			"Multi-radius data table (percentile scores and raw counts)",
		cashFlowTitle: (months: number) =>
			`${months}-month cumulative cash flow (entered-cost basis)`,
		cashFlowEmpty:
			"Enter complete valid financial inputs for at least one site to plot cumulative cash flow.",
		cashFlowMonthAxis: "Month",
		cashFlowMillion: "M ₫",
		cashFlowZeroLine: "0 ₫ break-even line",
		cashFlowFitOut: "Fit-out (Month 0)",
		cashFlowDeposit: "Refundable deposit (held)",
		cashFlowDepositRefund: (month: number | null) =>
			month === null ? "held through horizon" : `refunded M${month}`,
		cashFlowSurplus: "Monthly surplus",
		cashFlowPayback: "Payback month",
		cashFlowNoPayback: "No payback",
		cashFlowEndOperating: (months: number) => `Operating cum. M${months}`,
		cashFlowEndNet: (months: number) => `Net cash position M${months}`,
		cashFlowTableCaption: "Cumulative cash flow summary table",
		cashFlowSite: "Site",
		cashFlowWorkingCapital: "Min working-capital buffer",
		cashFlowTroughMonth: (month: number) => `trough M${month}`,
		tornadoTitle: "Sensitivity tornado chart",
		tornadoEmpty: "Not enough data to draw sensitivity analysis.",
		tornadoNegative: "Lower surplus impact",
		tornadoPositive: "Higher surplus impact",
		tornadoFieldLabels: {
			orders: "Orders/day",
			price: "Unit price",
			variableCost: "Variable cost",
			cost: "Variable cost",
			rent: "Rent",
			otherFixed: "Other fixed costs",
			share: "Target share",
			days: "Open days/month",
		} as Record<string, string>,
		money: "₫",
		monthsUnit: "mo",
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
	/** Optional industry override when not attached to `result.target`. */
	industry?: Industry;
};

/**
 * Formats the raw POI count label beside each site in the radar legend.
 * - Uses the exact selected industry (`cafe`, `restaurant`, `hotel`, `school`,
 *   `tourism`) whenever `result.target` or `fallbackIndustry` is an Industry.
 * - Uses "điểm cùng loại" / "same-category places" for `school` and `tourism`.
 * - Appends an explicit labeled broad-group reference note when available.
 * - Preserves legacy `food` sector wording only for legacy callers whose mock
 *   `SiteResult` omits `target` or explicitly passes `target: "food"`.
 */
function formatRadarRawCount(
	result: SiteResult,
	locale: Locale,
	number: (value: number | null, digits?: number) => string,
	fallbackIndustry?: Industry,
): string {
	const text = copy[locale];
	const target: ScoreTarget | undefined = result.target ?? fallbackIndustry;
	const counted = result.countedCompetitorCount ?? result.competitors;
	const countText = number(counted);

	let primary: string;
	if (target && isIndustry(target)) {
		const label = industryLabel(target, locale);
		if (target === "school" || target === "tourism") {
			primary = text.sameCategoryCount(countText, label);
		} else {
			primary = `${countText} ${label}`;
		}
	} else if (target === "shopping" || target === "lodging") {
		const sectorLabel = poiGroupLabel(target, locale);
		primary =
			locale === "vi"
				? `${countText} điểm ${sectorLabel}`
				: `${countText} ${sectorLabel.toLowerCase()} points`;
	} else {
		primary = text.legacyFoodCount(countText);
	}

	const extras: string[] = [];
	if (
		result.excludedAnchorIds &&
		result.excludedAnchorIds.length > 0 &&
		typeof result.matchedPoiCount === "number"
	) {
		extras.push(
			text.anchorExcludedRef(
				number(result.matchedPoiCount),
				number(result.excludedAnchorIds.length),
			),
		);
	}
	if (
		result.broadGroupLabel &&
		typeof result.broadGroupCount === "number" &&
		result.broadGroupId &&
		result.broadGroupId !== target
	) {
		extras.push(
			text.broadGroupRef(
				result.broadGroupLabel[locale],
				number(result.broadGroupCount),
			),
		);
	}

	return extras.length ? `${primary} · ${extras.join(" · ")}` : primary;
}

export function SiteRadarChart({ results, industry }: SiteRadarChartProps) {
	const locale = useLocale();
	const text = copy[locale];
	const titleId = useId();
	const number = (value: number | null, digits = 0) =>
		value === null
			? "—"
			: formatNumber(locale, value, { maximumFractionDigits: digits });
	const width = 336;
	const height = 248;
	const cx = 168;
	const cy = 122;
	const radius = 80;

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
							{ key: "demand", x: cx, y: cy - radius - 10, anchor: "middle" },
							{
								key: "competition",
								x: cx + Math.cos(Math.PI / 6) * radius + 6,
								y: cy + radius / 2 + 16,
								anchor: "start",
							},
							{
								key: "access",
								x: cx - Math.cos(Math.PI / 6) * radius - 6,
								y: cy + radius / 2 + 16,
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
							{formatRadarRawCount(result, locale, number, industry)}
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

/* ----------------------------------------------------- multi-radius chart */

const SERIES_COLORS = ["#174b68", "#b0511b", "#2d7a3f"] as const;
const SERIES_DASHES = [undefined, "5 3", "2 2"] as const;

export type SiteMultiRadiusChartProps = {
	series: MultiRadiusSeries;
	activeRadiusKm?: number;
	competitorLabel?: string;
};

function formatRadiusTick(radiusKm: number, locale: Locale): string {
	const meters = Math.round(radiusKm * 1000);
	if (meters < 1000) return `${meters} m`;
	const text = formatNumber(locale, radiusKm, { maximumFractionDigits: 2 });
	return `${text} km`;
}

/** Splits plotted points into contiguous non-null runs so missing scores leave gaps. */
function contiguousRuns<T extends { y: number | null }>(
	points: readonly T[],
): T[][] {
	const runs: T[][] = [];
	let current: T[] = [];
	for (const pt of points) {
		if (pt.y === null) {
			if (current.length) {
				runs.push(current);
				current = [];
			}
		} else {
			current.push(pt);
		}
	}
	if (current.length) runs.push(current);
	return runs;
}

export function SiteMultiRadiusChart({
	series: dataSeries,
	activeRadiusKm,
	competitorLabel,
}: SiteMultiRadiusChartProps) {
	const locale = useLocale();
	const text = copy[locale];
	const titleId = useId();
	const number = (value: number | null, digits = 0) =>
		value === null || !Number.isFinite(value)
			? "—"
			: formatNumber(locale, value, { maximumFractionDigits: digits });

	const radii = dataSeries.radii;
	const hasAnyScore = dataSeries.sites.some((site) =>
		site.points.some((pt) => pt.score !== null),
	);

	const width = 420;
	const height = 200;
	const padLeft = 36;
	const padRight = 18;
	const padTop = 18;
	const padBottom = 30;
	const plotW = width - padLeft - padRight;
	const plotH = height - padTop - padBottom;

	const xAt = (index: number) =>
		radii.length <= 1
			? padLeft + plotW / 2
			: padLeft + (index / (radii.length - 1)) * plotW;
	const yAt = (score: number) =>
		padTop + ((100 - Math.min(100, Math.max(0, score))) / 100) * plotH;

	const summary = dataSeries.sites
		.map((site) => {
			const values = site.points
				.map(
					(pt) =>
						`${formatRadiusTick(pt.radiusKm, locale)}: ${pt.score === null ? text.missing : number(pt.score, 1)}`,
				)
				.join(", ");
			return `${site.letter} (${values})`;
		})
		.join("; ");

	return (
		<section
			className="hue-chart hue-chart-multiradius"
			aria-labelledby={titleId}
		>
			<h4 id={titleId} className="hue-chart-title">
				{text.multiRadiusTitle}
			</h4>
			{hasAnyScore ? (
				<svg
					className="hue-chart-svg hue-chart-svg-wide hue-chart-svg-multiradius"
					viewBox={`0 0 ${width} ${height}`}
					role="img"
					aria-label={`${text.multiRadiusTitle}. ${summary}`}
				>
					<title>{`${text.multiRadiusTitle}. ${summary}`}</title>
					{[0, 25, 50, 75, 100].map((tick) => {
						const y = yAt(tick);
						return (
							<g key={tick}>
								<line
									className="hue-chart-grid"
									x1={padLeft}
									y1={y}
									x2={width - padRight}
									y2={y}
								/>
								<text
									className="hue-chart-axis-label"
									x={padLeft - 6}
									y={y + 3}
									textAnchor="end"
								>
									{tick}
								</text>
							</g>
						);
					})}
					{radii.map((radiusKm, index) => {
						const x = xAt(index);
						const isActive =
							activeRadiusKm !== undefined &&
							Math.abs(radiusKm - activeRadiusKm) < 1e-9;
						return (
							<g key={radiusKm}>
								<line
									className={isActive ? "hue-chart-axis" : "hue-chart-grid"}
									strokeDasharray={isActive ? "3 2" : undefined}
									x1={x}
									y1={padTop}
									x2={x}
									y2={height - padBottom}
								/>
								<text
									className="hue-chart-axis-label"
									x={x}
									y={height - 10}
									textAnchor="middle"
									fontWeight={isActive ? 700 : 600}
								>
									{formatRadiusTick(radiusKm, locale)}
								</text>
							</g>
						);
					})}
					{dataSeries.sites.map((site, siteIndex) => {
						const color = SERIES_COLORS[siteIndex] ?? SERIES_COLORS[0];
						const dash = SERIES_DASHES[siteIndex];
						const mapped = site.points.map((pt, idx) => ({
							x: xAt(idx),
							y: pt.score === null ? null : yAt(pt.score),
							score: pt.score,
							radiusKm: pt.radiusKm,
						}));
						const runs = contiguousRuns(mapped);
						return (
							<g
								key={site.letter}
								className={`hue-chart-series is-${series(siteIndex)}`}
							>
								{runs.map((run) =>
									run.length >= 2 ? (
										<polyline
											key={`${site.letter}-${run[0].radiusKm}`}
											fill="none"
											stroke={color}
											strokeWidth={2.2}
											strokeDasharray={dash}
											points={run.map((pt) => `${pt.x},${pt.y ?? 0}`).join(" ")}
										/>
									) : null,
								)}
								{mapped.map((pt) =>
									pt.y !== null ? (
										<circle
											key={`${site.letter}-dot-${pt.radiusKm}`}
											cx={pt.x}
											cy={pt.y}
											r={3.5}
											fill={color}
											stroke="#fff"
											strokeWidth={1}
										/>
									) : null,
								)}
							</g>
						);
					})}
				</svg>
			) : (
				<p className="hue-hint">{text.multiRadiusEmpty}</p>
			)}

			<ul className="hue-chart-keys">
				{dataSeries.sites.map((site, siteIndex) => (
					<li key={`mr-key-${site.letter}`}>
						<span
							className={`hue-chart-key is-${series(siteIndex)}`}
							aria-hidden="true"
						/>
						<span className="hue-chart-key-name">
							{site.letter} · {site.name}
						</span>
					</li>
				))}
			</ul>

			<p className="hue-chart-note">{dataSeries.referenceNote[locale]}</p>

			{dataSeries.sites.length > 0 && radii.length > 0 ? (
				<div className="study-table">
					<table>
						<caption className="sr-only">
							{text.multiRadiusTableCaption}
						</caption>
						<thead>
							<tr>
								<th scope="col">{text.multiRadiusRadius}</th>
								<th scope="col">{text.multiRadiusRefWards}</th>
								<th scope="col">{text.cashFlowSite}</th>
								<th scope="col">{text.multiRadiusScore}</th>
								<th scope="col">
									{competitorLabel || text.multiRadiusRawCount}
								</th>
								<th scope="col">{text.multiRadiusTotalPois}</th>
								<th scope="col">{text.multiRadiusDemand}</th>
								<th scope="col">{text.multiRadiusRoad}</th>
							</tr>
						</thead>
						<tbody>
							{radii.flatMap((radiusKm, radiusIndex) =>
								dataSeries.sites.map((site) => {
									const pt = site.points[radiusIndex];
									const roadLabel =
										pt?.majorRoadDistanceMeters !== null &&
										pt?.majorRoadDistanceMeters !== undefined
											? `${pt.majorRoadName ? `${pt.majorRoadName} · ` : ""}${number(pt.majorRoadDistanceMeters)} m`
											: "—";
									return (
										<tr key={`mr-${radiusKm}-${site.letter}`}>
											<td>{formatRadiusTick(radiusKm, locale)}</td>
											<td>{number(pt?.referenceSize ?? 0)}</td>
											<th scope="row">{site.letter}</th>
											<td>{number(pt?.score ?? null, 1)}</td>
											<td>{number(pt?.countedCompetitorCount ?? null)}</td>
											<td>{number(pt?.totalPoiCount ?? null)}</td>
											<td>{number(pt?.demandProxy ?? null, 0)}</td>
											<td>{roadLabel}</td>
										</tr>
									);
								}),
							)}
						</tbody>
					</table>
				</div>
			) : null}
		</section>
	);
}

/* ------------------------------------------------ cumulative cash-flow */

export type CumulativeCashFlowSiteSeries = {
	letter: "A" | "B" | "C";
	name: string;
	schedule: CumulativeCashFlowSchedule;
};

export type CumulativeCashFlowChartProps = {
	sites: readonly CumulativeCashFlowSiteSeries[];
	horizon: CashFlowHorizon;
};

export function CumulativeCashFlowChart({
	sites,
	horizon,
}: CumulativeCashFlowChartProps) {
	const locale = useLocale();
	const text = copy[locale];
	const titleId = useId();
	const number = (value: number | null, digits = 0) =>
		value === null || !Number.isFinite(value)
			? "—"
			: formatNumber(locale, value, { maximumFractionDigits: digits });
	const money = (value: number | null) =>
		value === null || !Number.isFinite(value)
			? "—"
			: `${number(value)} ${text.money}`;

	const usableSites = sites.filter(
		(entry) => entry.schedule.usable && entry.schedule.points.length > 0,
	);
	const hasDeposit = usableSites.some((entry) => entry.schedule.deposit > 0);
	const hasWorkingCapitalInfo = usableSites.some((entry) => {
		const s = entry.schedule;
		return (
			s.seasonalityApplied ||
			s.rampUpApplied ||
			(s.minCumulativeCashFlow !== null &&
				s.fitOut !== null &&
				s.minCumulativeCashFlow < -s.fitOut)
		);
	});

	const width = 460;
	const height = 220;
	const padLeft = 72;
	const padRight = 18;
	const padTop = 18;
	const padBottom = 32;
	const plotW = width - padLeft - padRight;
	const plotH = height - padTop - padBottom;

	let minVal = 0;
	let maxVal = 0;
	for (const entry of usableSites) {
		for (const pt of entry.schedule.points) {
			minVal = Math.min(minVal, pt.cumulativeCashFlow, pt.cumulativeNetCash);
			maxVal = Math.max(maxVal, pt.cumulativeCashFlow, pt.cumulativeNetCash);
		}
	}
	if (minVal === maxVal) {
		minVal = -1_000_000;
		maxVal = 1_000_000;
	}
	const span = maxVal - minVal;
	const yMin = minVal - span * 0.08;
	const yMax = maxVal + span * 0.08;

	const xAt = (month: number) => padLeft + (month / horizon) * plotW;
	const yAt = (val: number) => padTop + ((yMax - val) / (yMax - yMin)) * plotH;

	const xTicks =
		horizon === 12
			? [0, 3, 6, 9, 12]
			: horizon === 24
				? [0, 6, 12, 18, 24]
				: [0, 6, 12, 18, 24, 30, 36];

	const yTicks = [yMin, 0, yMax];
	const formatAxisMoney = (value: number): string => {
		if (Math.abs(value) < 1) return "0";
		const millions = value / 1_000_000;
		return `${formatNumber(locale, millions, { maximumFractionDigits: 1 })} ${text.cashFlowMillion}`;
	};

	const summary = usableSites
		.map(
			(entry) =>
				`${entry.letter}: ${text.cashFlowEndOperating(horizon)} ${money(entry.schedule.endCumulativeCashFlow)}, ${text.cashFlowPayback} ${entry.schedule.paybackMonth !== null ? `${entry.schedule.paybackMonth} ${text.monthsUnit}` : text.cashFlowNoPayback}`,
		)
		.join(". ");

	return (
		<section className="hue-chart hue-chart-cashflow" aria-labelledby={titleId}>
			<h4 id={titleId} className="hue-chart-title">
				{text.cashFlowTitle(horizon)}
			</h4>
			{usableSites.length > 0 ? (
				<svg
					className="hue-chart-svg hue-chart-svg-wide hue-chart-svg-cashflow"
					viewBox={`0 0 ${width} ${height}`}
					role="img"
					aria-label={`${text.cashFlowTitle(horizon)}. ${summary}`}
				>
					<title>{`${text.cashFlowTitle(horizon)}. ${summary}`}</title>
					{yTicks.map((val, idx) => {
						const y = yAt(val);
						const isZero = val === 0;
						return (
							<g key={`y-${idx}-${val}`}>
								<line
									className={isZero ? "hue-chart-zero-line" : "hue-chart-grid"}
									strokeDasharray={isZero ? "4 3" : undefined}
									x1={padLeft}
									y1={y}
									x2={width - padRight}
									y2={y}
								/>
								<text
									className="hue-chart-axis-label"
									x={padLeft - 6}
									y={y + 3}
									textAnchor="end"
								>
									{formatAxisMoney(val)}
								</text>
							</g>
						);
					})}
					{xTicks.map((month) => {
						const x = xAt(month);
						return (
							<g key={`m-${month}`}>
								<line
									className="hue-chart-grid"
									x1={x}
									y1={padTop}
									x2={x}
									y2={height - padBottom}
								/>
								<text
									className="hue-chart-axis-label"
									x={x}
									y={height - 10}
									textAnchor="middle"
								>
									{`${text.cashFlowMonthAxis} ${month}`}
								</text>
							</g>
						);
					})}
					{usableSites.map((entry, idx) => {
						const color = SERIES_COLORS[idx] ?? SERIES_COLORS[0];
						const pointsStr = entry.schedule.points
							.map((pt) => `${xAt(pt.month)},${yAt(pt.cumulativeCashFlow)}`)
							.join(" ");
						const payback = entry.schedule.paybackMonth;
						const paybackPt =
							payback !== null
								? entry.schedule.points.find((pt) => pt.month === payback)
								: null;
						return (
							<g
								key={`cf-${entry.letter}`}
								className={`hue-chart-series is-${series(idx)}`}
							>
								<polyline
									fill="none"
									stroke={color}
									strokeWidth={2.2}
									points={pointsStr}
								/>
								{entry.schedule.deposit > 0 ? (
									<polyline
										fill="none"
										stroke={color}
										strokeWidth={1.3}
										strokeDasharray="4 3"
										opacity={0.65}
										points={entry.schedule.points
											.map(
												(pt) => `${xAt(pt.month)},${yAt(pt.cumulativeNetCash)}`,
											)
											.join(" ")}
									/>
								) : null}
								{paybackPt ? (
									<circle
										cx={xAt(paybackPt.month)}
										cy={yAt(paybackPt.cumulativeCashFlow)}
										r={4}
										fill={color}
										stroke="#fff"
										strokeWidth={1.2}
									/>
								) : null}
							</g>
						);
					})}
				</svg>
			) : (
				<p className="hue-hint">{text.cashFlowEmpty}</p>
			)}

			{usableSites.length > 0 ? (
				<div className="study-table">
					<table>
						<caption className="sr-only">{text.cashFlowTableCaption}</caption>
						<thead>
							<tr>
								<th scope="col">{text.cashFlowSite}</th>
								<th scope="col">{text.cashFlowFitOut}</th>
								{hasDeposit ? (
									<th scope="col">{text.cashFlowDeposit}</th>
								) : null}
								<th scope="col">{text.cashFlowSurplus}</th>
								<th scope="col">{text.cashFlowPayback}</th>
								<th scope="col">{text.cashFlowEndOperating(horizon)}</th>
								{hasDeposit ? (
									<th scope="col">{text.cashFlowEndNet(horizon)}</th>
								) : null}
								{hasWorkingCapitalInfo ? (
									<th scope="col">{text.cashFlowWorkingCapital}</th>
								) : null}
							</tr>
						</thead>
						<tbody>
							{usableSites.map((entry) => (
								<tr key={`cf-row-${entry.letter}`}>
									<th scope="row">
										{entry.letter} · {entry.name}
									</th>
									<td>{money(entry.schedule.fitOut)}</td>
									{hasDeposit ? (
										<td>
											{entry.schedule.deposit > 0
												? `${money(entry.schedule.deposit)} (${text.cashFlowDepositRefund(entry.schedule.depositRefundMonth)})`
												: "—"}
										</td>
									) : null}
									<td>{money(entry.schedule.surplusMonth)}</td>
									<td>
										{entry.schedule.paybackMonth !== null
											? `${number(entry.schedule.paybackMonth)} ${text.monthsUnit}`
											: text.cashFlowNoPayback}
									</td>
									<td>{money(entry.schedule.endCumulativeCashFlow)}</td>
									{hasDeposit ? (
										<td>{money(entry.schedule.endCumulativeNetCash)}</td>
									) : null}
									{hasWorkingCapitalInfo ? (
										<td>
											{entry.schedule.minWorkingCapitalBufferVnd !== null
												? `${money(entry.schedule.minWorkingCapitalBufferVnd)}${
														entry.schedule.cashTroughMonth !== null
															? ` (${text.cashFlowTroughMonth(entry.schedule.cashTroughMonth)})`
															: ""
													}`
												: "—"}
										</td>
									) : null}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : null}

			<p className="hue-chart-note">{SURPLUS_BASIS_NOTE[locale]}</p>
		</section>
	);
}

/* ------------------------------------------------- tornado sensitivity */

export type TornadoSensitivityRow = {
	field: string;
	label?: string;
	lowerDeltaVnd: number | null;
	upperDeltaVnd: number | null;
	impact: number;
};

export type TornadoSensitivityChartProps = {
	rows: readonly TornadoSensitivityRow[];
	shockPercent: number;
	locale?: Locale;
	title?: string;
};

/**
 * Center-axis diverging horizontal bar SVG for one-at-a-time sensitivity rows.
 * Negative deltas render terracotta (`#b0511b`) to the left; positive deltas
 * render teal-navy (`#174b68`) to the right. Missing (`null`) values render `—`.
 */
export function TornadoSensitivityChart({
	rows,
	shockPercent,
	locale: localeProp,
	title,
}: TornadoSensitivityChartProps) {
	const contextLocale = useLocale();
	const locale = localeProp ?? contextLocale;
	const text = copy[locale];
	const titleId = useId();

	const heading = title ?? text.tornadoTitle;
	const shockText = formatNumber(locale, Math.abs(shockPercent), {
		maximumFractionDigits: 1,
	});
	const formatDelta = (value: number | null): string => {
		if (value === null || !Number.isFinite(value)) return "—";
		const sign = value > 0 ? "+" : value < 0 ? "−" : "";
		return `${sign}${formatNumber(locale, Math.abs(value), { maximumFractionDigits: 0 })} ${text.money}`;
	};

	const labelOf = (row: TornadoSensitivityRow): string =>
		row.label ?? text.tornadoFieldLabels[row.field] ?? row.field;

	const maxAbs = Math.max(
		1,
		...rows.flatMap((row) => [
			row.lowerDeltaVnd !== null && Number.isFinite(row.lowerDeltaVnd)
				? Math.abs(row.lowerDeltaVnd)
				: 0,
			row.upperDeltaVnd !== null && Number.isFinite(row.upperDeltaVnd)
				? Math.abs(row.upperDeltaVnd)
				: 0,
		]),
	);

	const width = 460;
	const labelCol = 112;
	const valueCol = 62;
	const plotLeft = labelCol + valueCol;
	const plotRight = width - valueCol;
	const cx = (plotLeft + plotRight) / 2;
	const half = (plotRight - plotLeft) / 2;
	const rowHeight = 36;
	const top = 26;
	const height = Math.max(top + 24, top + rows.length * rowHeight + 8);

	const barWidth = (value: number | null): number =>
		value === null || !Number.isFinite(value)
			? 0
			: (Math.abs(value) / maxAbs) * half;

	const summary = rows
		.map(
			(row) =>
				`${labelOf(row)}: −${shockText}% ${formatDelta(row.lowerDeltaVnd)}, +${shockText}% ${formatDelta(row.upperDeltaVnd)}`,
		)
		.join(". ");

	return (
		<section className="hue-chart hue-chart-tornado" aria-labelledby={titleId}>
			<h4 id={titleId} className="hue-chart-title">
				{heading}
			</h4>
			{rows.length > 0 ? (
				<>
					<svg
						className="hue-chart-svg hue-chart-svg-wide hue-chart-svg-tornado"
						viewBox={`0 0 ${width} ${height}`}
						role="img"
						aria-label={`${heading}. ${summary}`}
					>
						<title>{`${heading}. ${summary}`}</title>
						<text
							className="hue-chart-axis-label"
							x={cx - 8}
							y={14}
							textAnchor="end"
						>
							{`−${shockText}%`}
						</text>
						<text
							className="hue-chart-axis-label"
							x={cx + 8}
							y={14}
							textAnchor="start"
						>
							{`+${shockText}%`}
						</text>
						<line
							className="hue-chart-axis"
							x1={cx}
							y1={18}
							x2={cx}
							y2={height - 6}
						/>
						{rows.map((row, index) => {
							const y = top + index * rowHeight;
							const lower = row.lowerDeltaVnd;
							const upper = row.upperDeltaVnd;
							const lowerW = barWidth(lower);
							const upperW = barWidth(upper);
							const drawBar = (
								val: number | null,
								barW: number,
								barY: number,
								keySuffix: string,
							) => {
								if (val === null || !Number.isFinite(val) || barW <= 0)
									return null;
								const isNeg = val < 0;
								return (
									<rect
										key={`${row.field}-${keySuffix}`}
										className={`hue-chart-bar ${isNeg ? "is-negative" : "is-positive"}`}
										x={isNeg ? cx - barW : cx}
										y={barY}
										width={barW}
										height={10}
										rx={2}
										fill={isNeg ? "#b0511b" : "#174b68"}
									/>
								);
							};

							return (
								<g key={row.field}>
									<text
										className="hue-chart-label"
										x={0}
										y={y + 18}
										textAnchor="start"
									>
										{labelOf(row)}
									</text>
									{drawBar(lower, lowerW, y + 4, "lower")}
									{drawBar(upper, upperW, y + 17, "upper")}
									<text
										className="hue-chart-value"
										x={plotLeft - 4}
										y={y + 13}
										textAnchor="end"
									>
										{formatDelta(lower)}
									</text>
									<text
										className="hue-chart-value"
										x={plotRight + 4}
										y={y + 26}
										textAnchor="start"
									>
										{formatDelta(upper)}
									</text>
								</g>
							);
						})}
					</svg>
					<div className="hue-chart-tornado-legend" aria-hidden="true">
						<span>
							<span
								className="hue-chart-key"
								style={{ background: "#b0511b" }}
							/>{" "}
							{text.tornadoNegative}
						</span>
						<span>
							<span
								className="hue-chart-key"
								style={{ background: "#174b68" }}
							/>{" "}
							{text.tornadoPositive}
						</span>
					</div>
				</>
			) : (
				<p className="hue-hint">{text.tornadoEmpty}</p>
			)}
			<p className="hue-chart-note">{SURPLUS_BASIS_NOTE[locale]}</p>
		</section>
	);
}
