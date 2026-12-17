/**
 * HUE §3 — the wide analytics deck under the full-viewport map.
 *
 * Four charts on one plain-SVG/HTML surface: the top 12 wards per metric, the
 * published POI structure beside the business sample, the opportunity matrix of
 * all 40 wards, and the two-bank and radius readings at a width that no longer
 * squeezes their labels. Every figure is read from the layers the page already
 * published, and every mark is a real control: a button or a focusable mark
 * paired with the map, so a keyboard reaches exactly what a mouse does.
 */
"use client";
import {
	industries,
	industryLabel,
	isIndustry,
	type Industry,
} from "./competition";

import { useId, useMemo, useState } from "react";
import "../../app/styles/hue-analytics-deck.css";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import { RadiusBreakdownChart, RiverCompareChart } from "./HueCharts";
import {
	companyKindCounts,
	type DeckMetricKey,
	deckKindLabel,
	deckMetric,
	deckMetrics,
	deckPoiLabel,
	deckWardFigures,
	median,
	opportunityPoints,
	poiStructure,
	quadrantOf,
	topCompanyKinds,
	topWards,
} from "./hue-analytics";
import {
	type MatrixMetricId,
	matrixMetric,
	matrixMetrics,
	sharedDefinitions,
} from "./market-metrics";
import type { Data } from "./model";
import type { Coordinates } from "./points";
import { bankComparison } from "./river";

const copy = {
	vi: {
		title: "Khu biểu đồ & số liệu",
		lede: "Bốn biểu đồ đọc đúng các lớp đã công bố. Bấm một thanh hay một bóng để chọn phường đó trên bản đồ; bấm một nhóm để lọc điểm đang vẽ. Bộ lọc của biểu đồ không đổi mẫu số của phân tích.",
		toMap: "↑ Lên bản đồ",
		clear: "Bỏ lọc biểu đồ",
		metricGroup: "Chỉ tiêu xếp hạng",
		topTitle: "Top 12 phường, xã theo chỉ tiêu",
		topNote: (unit: string, period: string) =>
			`Xếp hạng trên toàn bộ địa bàn đang chọn · đơn vị: ${unit} · ${period}. Phường thiếu số liệu không được xếp như một số 0.`,
		noMetric: "Chưa tải lớp dữ liệu của chỉ tiêu này, nên chưa xếp hạng được.",
		pickWard: "chọn phường này trên bản đồ",
		poiTitle: "Cơ cấu POI đã công bố",
		poiTotal: (total: string, named: string, groups: string) =>
			`${total} điểm · ${named} điểm có tên · ${groups} nhóm`,
		poiNote:
			"Đếm trong địa bàn đang chọn, không lọc theo bán kính. Nhóm khác gồm tài chính, giao thông, hành chính, văn hóa, giải trí, công nghiệp và các loại còn lại.",
		poiFilter: "lọc bản đồ theo nhóm này",
		placesUnit: "điểm",
		sitesUnit: "cơ sở",
		companyTitle: "Top 10 nhóm ngành cơ sở kinh doanh",
		companyTotal: (total: string, groups: string) =>
			`${total} cơ sở trong mẫu · ${groups} nhóm ngành`,
		companyNote:
			"Mẫu phân tích đã bỏ các dòng cần duyệt. Hai chi nhánh cùng tên vẫn là hai điểm; không đọc mã doanh nghiệp.",
		companyFilter: "lọc bản đồ theo nhóm ngành này",
		scatterTitle: "Ma trận sàng lọc phường, xã",
		scatterNote:
			"Hai đường trung vị so sánh mật độ dân số và số điểm trên 10.000 dân. Bờ Bắc, Bờ Nam là bốn phường của nghiên cứu hai bờ, không phải ranh giới sông.",
		matrixGroup: "Chỉ tiêu trục dọc",
		axisDensity: "Mật độ dân số (người/km²)",
		bubbleSize: "Dân số phường",
		regionNorth: "Bờ Bắc",
		regionSouth: "Bờ Nam",
		regionOutside: "Ngoài bốn phường nghiên cứu",
		quadrantOpportunity: "Mật độ cao – ít điểm",
		quadrantSaturated: "Mật độ cao – nhiều điểm",
		quadrantOversupplied: "Mật độ thấp – nhiều điểm",
		quadrantSparse: "Mật độ thấp – ít điểm",
		noGrid: "Chưa tải lớp phường, xã nên chưa dựng được ma trận.",
		splitTitle: "Hai bờ Sông Hương & phân bố theo bán kính",
		splitNote: (radius: string) =>
			`Biểu đồ bán kính đọc các lớp gốc, không bị cắt bởi bộ lọc địa bàn, và cập nhật ngay khi quét bán kính mới. Bán kính đang dùng: ${radius}.`,
	},
	en: {
		title: "Charts & figures",
		lede: "Four charts read the same published layers. Press a bar or a bubble to pick that ward on the map; press a group to filter what the canvas draws. A chart filter never changes an analysis denominator.",
		toMap: "↑ Back to the map",
		clear: "Clear chart filter",
		metricGroup: "Ranking metric",
		topTitle: "Top 12 wards and communes by metric",
		topNote: (unit: string, period: string) =>
			`Ranked over every unit in scope · unit: ${unit} · ${period}. A ward without a figure is never ranked as a zero.`,
		noMetric:
			"The layer behind this metric is not loaded, so nothing can be ranked.",
		pickWard: "pick this ward on the map",
		poiTitle: "Published POI structure",
		poiTotal: (total: string, named: string, groups: string) =>
			`${total} places · ${named} named · ${groups} groups`,
		poiNote:
			"Counts use the selected area, not the radius. Other includes finance, transport, civic, culture, leisure, industry and remaining types.",
		poiFilter: "filter the map to this group",
		placesUnit: "places",
		sitesUnit: "sites",
		companyTitle: "Top 10 business-sector groups",
		companyTotal: (total: string, groups: string) =>
			`${total} sample sites · ${groups} sector groups`,
		companyNote:
			"The sample leaves out rows flagged for review. Two branches sharing a name stay two points; no enterprise code is read.",
		companyFilter: "filter the map to this sector",
		scatterTitle: "Ward and commune screening matrix",
		scatterNote:
			"Medians compare population density and points per 10,000 residents. North and South bank are the four wards of the two-bank study, not a river boundary.",
		matrixGroup: "Vertical axis metric",
		axisDensity: "Population density (people/km²)",
		bubbleSize: "Ward population",
		regionNorth: "North bank",
		regionSouth: "South bank",
		regionOutside: "Outside the four study wards",
		quadrantOpportunity: "High density – few places",
		quadrantSaturated: "High density – many places",
		quadrantOversupplied: "Low density – many places",
		quadrantSparse: "Low density – few places",
		noGrid: "The ward layer is not loaded, so no matrix can be drawn.",
		splitTitle: "Two banks of the Hương & the radius breakdown",
		splitNote: (radius: string) =>
			`The radius chart reads the source layers, never cut by a ward filter, and updates as soon as a new radius is scanned. Radius in force: ${radius}.`,
	},
} as const;

const regionColors = {
	north: "#174b68",
	south: "#b0511b",
	outside: "#6b7280",
} as const;

export type HueAnalyticsDeckProps = {
	/** The territory the figures read: published layers, ward scope applied. */
	raw: Data;
	selectedWard?: string;
	/** Unfiltered layers: the survey circle is never cut by a ward filter. */
	circle: Data;
	/** The survey centre the radius chart counts from, if the reader set one. */
	center: Coordinates | null;
	radiusKm: number;
	/** The POI group the map is narrowed to, or null. */
	poiGroup: string | null;
	onPoiGroup: (group: string | null) => void;
	/** The business kind the map is narrowed to, or null. */
	companyKind: string | null;
	onCompanyKind: (kind: string | null) => void;
	/** Picks a ward on the map: select, frame, and scroll up to it. */
	onWard: (code: string) => void;
	/** Scrolls back to the map without moving the camera. */
	onMap: () => void;
};

export function HueAnalyticsDeck({
	raw,
	selectedWard,
	circle,
	center,
	radiusKm,
	poiGroup,
	onPoiGroup,
	companyKind,
	onCompanyKind,
	onWard,
	onMap,
}: HueAnalyticsDeckProps) {
	const locale = useLocale();
	const text = copy[locale];
	const titleId = useId();
	const [metric, setMetric] = useState<DeckMetricKey>("population");
	/** The vertical axis of the matrix: one recorded metric at a time. */
	const [sector, setSector] = useState<Industry>("cafe");
	const [matrixMode, setMatrixMode] = useState<MatrixMetricId>("poi");
	/** The ward the reader is pointing at, so both ward charts agree. */
	const [hovered, setHovered] = useState<string | null>(null);

	const number = (value: number, digits = 0) =>
		formatNumber(locale, value, { maximumFractionDigits: digits });

	const figures = useMemo(
		() => topWards(deckWardFigures(raw, metric), 12),
		[raw, metric],
	);
	const structure = useMemo(() => poiStructure(raw), [raw]);
	const sectors = useMemo(() => companyKindCounts(raw), [raw]);
	const topSectors = useMemo(() => topCompanyKinds(raw, 10), [raw]);
	const grid = useMemo(
		() => opportunityPoints(raw, matrixMode, sector),
		[raw, matrixMode, sector],
	);
	const matrixActive = matrixMetric(matrixMode);
	const banks = useMemo(() => bankComparison(raw), [raw]);
	const activeMetric = deckMetric(metric);

	/* --------------------------------------------------------------- top 12 */

	// One scale per chart: a ward's 130,000 residents and a group's 700 places
	// never share a track, or every short bar would read as nothing at all.
	const share =
		(peak: number) =>
		(value: number): number =>
			(value / Math.max(1, peak)) * 100;
	const wardShare = share(Math.max(...figures.map((row) => row.value ?? 0)));
	const groupShare = share(Math.max(...structure.rows.map((row) => row.count)));
	const kindShare = share(Math.max(...topSectors.map((row) => row.count)));

	/* ---------------------------------------------------------- opportunity */

	const measured = grid.filter(
		(point) => point.density !== null && point.per10k !== null,
	);
	const maxDensity = Math.max(
		1,
		...measured.map((point) => point.density ?? 0),
	);
	const maxPer10k = Math.max(1, ...measured.map((point) => point.per10k ?? 0));
	const maxPopulation = Math.max(
		1,
		...measured.map((point) => point.population ?? 0),
	);
	const medianDensity = median(measured.map((point) => point.density ?? 0));
	const medianPer10k = median(measured.map((point) => point.per10k ?? 0));
	const regionCounts = {
		north: measured.filter((point) => point.region === "north").length,
		south: measured.filter((point) => point.region === "south").length,
		outside: measured.filter((point) => point.region === "outside").length,
	};
	const regionLabel = {
		north: text.regionNorth,
		south: text.regionSouth,
		outside: text.regionOutside,
	};
	const quadrantLabel = {
		opportunity: text.quadrantOpportunity,
		saturated: text.quadrantSaturated,
		oversupplied: text.quadrantOversupplied,
		sparse: text.quadrantSparse,
	};

	const width = 760;
	const height = 400;
	const padLeft = 62;
	const padRight = 18;
	const padTop = 26;
	const padBottom = 46;
	const plotWidth = width - padLeft - padRight;
	const plotHeight = height - padTop - padBottom;
	const spotX = (value: number) => padLeft + (value / maxDensity) * plotWidth;
	const spotY = (value: number) =>
		padTop + plotHeight - (value / maxPer10k) * plotHeight;
	const radiusOf = (population: number | null) =>
		3 + 9 * Math.sqrt((population ?? 0) / maxPopulation);

	const activeFilter = poiGroup !== null || companyKind !== null;
	const clearFilters = () => {
		onPoiGroup(null);
		onCompanyKind(null);
	};

	/** One key press on a focusable mark; Space must not scroll the page. */
	const activate =
		(action: () => void) => (event: React.KeyboardEvent<SVGGElement>) => {
			if (event.key !== "Enter" && event.key !== " ") return;
			event.preventDefault();
			action();
		};

	const hoverProps = (code: string) => ({
		onMouseEnter: () => setHovered(code),
		onMouseLeave: () => setHovered(null),
		onFocus: () => setHovered(code),
		onBlur: () => setHovered(null),
	});

	return (
		<section className="hue-deck" id="hue-analytics" aria-labelledby={titleId}>
			<header className="hue-deck-head">
				<div>
					<h2 id={titleId}>{text.title}</h2>
					<p className="hue-deck-lede">{text.lede}</p>
				</div>
				<div className="hue-deck-actions">
					{activeFilter ? (
						<button type="button" className="hue-clear" onClick={clearFilters}>
							{text.clear}
						</button>
					) : null}
					<button type="button" className="hue-clear" onClick={onMap}>
						{text.toMap}
					</button>
				</div>
			</header>

			<div className="hue-deck-grid">
				<section className="hue-deck-card hue-deck-top">
					<h3>{text.topTitle}</h3>
					<div
						className="hue-deck-metrics"
						role="group"
						aria-label={text.metricGroup}
					>
						{deckMetrics.map((entry) => (
							<button
								key={entry.key}
								type="button"
								aria-pressed={entry.key === metric}
								onClick={() => setMetric(entry.key)}
							>
								{entry.label[locale]}
							</button>
						))}
					</div>
					{figures.length ? (
						<ol className="hue-deck-bars">
							{figures.map((row, index) => (
								<li key={row.code}>
									<button
										type="button"
										className="hue-deck-bar"
										data-active={row.code === (hovered ?? selectedWard)}
										aria-label={`${index + 1}. ${row.name}: ${number(row.value ?? 0, activeMetric.decimals)} ${activeMetric.unit[locale]} — ${text.pickWard}`}
										onClick={() => onWard(row.code)}
										{...hoverProps(row.code)}
									>
										<span className="hue-deck-bar-rank">{index + 1}</span>
										<span className="hue-deck-bar-name">{row.name}</span>
										<svg
											aria-hidden="true"
											className="hue-deck-bar-track"
											width="100%"
											height="10"
										>
											<rect
												className="hue-deck-bar-fill"
												width={`${wardShare(row.value ?? 0)}%`}
												height="100%"
												fill={"var(--lane-teal, #1f7a75)"}
											/>
										</svg>
										<span className="hue-deck-bar-value">
											{number(row.value ?? 0, activeMetric.decimals)}
										</span>
									</button>
								</li>
							))}
						</ol>
					) : (
						<p className="hue-hint">{text.noMetric}</p>
					)}
					<p className="hue-deck-note">
						{text.topNote(
							activeMetric.unit[locale],
							activeMetric.period[locale],
						)}
					</p>
				</section>

				<section className="hue-deck-card hue-deck-dual">
					<div className="hue-deck-column">
						<h3>{text.poiTitle}</h3>
						<p className="hue-deck-total">
							{structure.loaded
								? text.poiTotal(
										number(structure.total),
										number(structure.named),
										number(structure.rows.length),
									)
								: text.noMetric}
						</p>
						<ul className="hue-deck-bars">
							{structure.loaded &&
								structure.rows.map((row) => (
									<li key={row.id}>
										<button
											type="button"
											className="hue-deck-row"
											aria-pressed={poiGroup === row.id}
											aria-label={`${deckPoiLabel(row.id, locale)}: ${number(row.count)} ${text.placesUnit} — ${text.poiFilter}`}
											onClick={() =>
												onPoiGroup(poiGroup === row.id ? null : row.id)
											}
										>
											<span className="hue-deck-row-label">
												<span
													className="hue-deck-swatch"
													aria-hidden="true"
													style={{ background: row.color }}
												/>
												{deckPoiLabel(row.id, locale)}
											</span>
											<svg
												aria-hidden="true"
												className="hue-deck-row-track"
												width="100%"
												height="10"
											>
												<rect
													className="hue-deck-row-fill"
													width={`${groupShare(row.count)}%`}
													height="100%"
													fill={row.color}
												/>
											</svg>
											<span className="hue-deck-row-value">
												{number(row.count)}
											</span>
										</button>
									</li>
								))}
						</ul>
						<p className="hue-deck-note">{text.poiNote}</p>
					</div>
					<div className="hue-deck-column">
						<h3>{text.companyTitle}</h3>
						<p className="hue-deck-total">
							{sectors.loaded
								? text.companyTotal(
										number(sectors.total),
										number(sectors.rows.length),
									)
								: text.noMetric}
						</p>
						<ul className="hue-deck-bars">
							{topSectors.map((row) => (
								<li key={row.kind}>
									<button
										type="button"
										className="hue-deck-row"
										aria-pressed={companyKind === row.kind}
										aria-label={`${deckKindLabel(row.kind, locale)}: ${number(row.count)} ${text.sitesUnit} — ${text.companyFilter}`}
										onClick={() =>
											onCompanyKind(companyKind === row.kind ? null : row.kind)
										}
									>
										<span className="hue-deck-row-label">
											{deckKindLabel(row.kind, locale)}
										</span>
										<svg
											aria-hidden="true"
											className="hue-deck-row-track"
											width="100%"
											height="10"
										>
											<rect
												className="hue-deck-row-fill"
												width={`${kindShare(row.count)}%`}
												height="100%"
												fill={regionColors.north}
											/>
										</svg>
										<span className="hue-deck-row-value">
											{number(row.count)}
										</span>
									</button>
								</li>
							))}
						</ul>
						<p className="hue-deck-note">{text.companyNote}</p>
					</div>
				</section>

				<section className="hue-deck-card hue-deck-scatter">
					<h3>{text.scatterTitle}</h3>
					<div
						className="hue-deck-metrics"
						role="group"
						aria-label={text.matrixGroup}
					>
						{matrixMetrics.map((entry) => (
							<button
								key={entry.id}
								type="button"
								aria-pressed={entry.id === matrixMode}
								title={entry.definition[locale]}
								onClick={() => setMatrixMode(entry.id)}
							>
								{entry.label[locale]}
							</button>
						))}
					</div>
					{(matrixMode === "sector" || matrixMode === "support") && (
						<label>
							{locale === "vi" ? "Ngành so sánh" : "Comparison sector"}{" "}
							<select
								value={sector}
								onChange={(e) => {
									if (isIndustry(e.target.value)) setSector(e.target.value);
								}}
							>
								{industries.map((key) => (
									<option key={key} value={key}>
										{industryLabel(key, locale)}
									</option>
								))}
							</select>
						</label>
					)}
					{measured.length &&
					medianDensity !== null &&
					medianPer10k !== null ? (
						<>
							<ul className="hue-deck-legend">
								{(["north", "south", "outside"] as const).map((region) => (
									<li key={region}>
										<span
											className="hue-deck-swatch"
											aria-hidden="true"
											style={{ background: regionColors[region] }}
										/>
										{`${regionLabel[region]} · ${number(regionCounts[region])}`}
									</li>
								))}
							</ul>
							<svg
								className="hue-deck-svg"
								viewBox={`0 0 ${width} ${height}`}
								role="group"
								aria-label={`${text.scatterTitle}: ${measured.length}. ${text.scatterNote}`}
							>
								<title>{`${text.scatterTitle}: ${measured.length}`}</title>
								{/* Axes and their two medians. */}
								<line
									className="hue-chart-axis"
									x1={padLeft}
									y1={padTop + plotHeight}
									x2={width - padRight}
									y2={padTop + plotHeight}
								/>
								<line
									className="hue-chart-axis"
									x1={padLeft}
									y1={padTop}
									x2={padLeft}
									y2={padTop + plotHeight}
								/>
								<line
									className="hue-deck-median"
									x1={spotX(medianDensity)}
									y1={padTop}
									x2={spotX(medianDensity)}
									y2={padTop + plotHeight}
								/>
								<line
									className="hue-deck-median"
									x1={padLeft}
									y1={spotY(medianPer10k)}
									x2={width - padRight}
									y2={spotY(medianPer10k)}
								/>
								{[0, 0.5, 1].map((step) => (
									<g key={`tick-${step}`}>
										<text
											className="hue-chart-axis-label"
											x={spotX(maxDensity * step)}
											y={padTop + plotHeight + 14}
											textAnchor="middle"
										>
											{number(maxDensity * step)}
										</text>
										<text
											className="hue-chart-axis-label"
											x={padLeft - 6}
											y={spotY(maxPer10k * step) + 3}
											textAnchor="end"
										>
											{number(maxPer10k * step, 1)}
										</text>
									</g>
								))}
								<text
									className="hue-chart-axis-label"
									x={padLeft + plotWidth / 2}
									y={height - 8}
									textAnchor="middle"
								>
									{text.axisDensity}
								</text>
								<text
									className="hue-chart-axis-label"
									x={padLeft}
									y={12}
									textAnchor="start"
								>
									{matrixActive.axis[locale]}
								</text>
								<text
									className="hue-deck-quadrant"
									x={padLeft + 6}
									y={padTop + 12}
									textAnchor="start"
								>
									{quadrantLabel.oversupplied}
								</text>
								<text
									className="hue-deck-quadrant"
									x={width - padRight - 6}
									y={padTop + 12}
									textAnchor="end"
								>
									{quadrantLabel.saturated}
								</text>
								<text
									className="hue-deck-quadrant"
									x={width - padRight - 6}
									y={padTop + plotHeight - 6}
									textAnchor="end"
								>
									{quadrantLabel.opportunity}
								</text>
								<text
									className="hue-deck-quadrant"
									x={padLeft + 6}
									y={padTop + plotHeight - 6}
									textAnchor="start"
								>
									{quadrantLabel.sparse}
								</text>
								{measured.map((point) => {
									const density = point.density ?? 0;
									const per10k = point.per10k ?? 0;
									const quadrant = quadrantOf(
										density,
										per10k,
										medianDensity,
										medianPer10k,
									);
									const label = `${point.name}: ${number(density)} /km², ${number(per10k, 1)} ${matrixActive.axis[locale]}, ${quadrantLabel[quadrant]} — ${text.pickWard}`;
									return (
										<g
											key={point.code}
											className={`hue-deck-bubble${(hovered ?? selectedWard) === point.code ? " is-active" : ""}`}
											role="button"
											tabIndex={0}
											aria-label={label}
											onClick={() => onWard(point.code)}
											onKeyDown={activate(() => onWard(point.code))}
											{...hoverProps(point.code)}
										>
											<title>{label}</title>
											<circle
												cx={spotX(density)}
												cy={spotY(per10k)}
												r={radiusOf(point.population)}
												fill={regionColors[point.region]}
											/>
										</g>
									);
								})}
							</svg>
							<p className="hue-deck-note">
								{`${text.bubbleSize} · ${matrixActive.definition[locale]} ${sharedDefinitions[locale].screening} ${sharedDefinitions[locale].coverage}`}
							</p>
						</>
					) : (
						<p className="hue-hint">{text.noGrid}</p>
					)}
				</section>

				<section className="hue-deck-card hue-deck-split-card">
					<h3>{text.splitTitle}</h3>
					<div className="hue-deck-split">
						<RiverCompareChart banks={banks} />
						<RadiusBreakdownChart
							data={circle}
							center={center}
							radiusKm={radiusKm}
						/>
					</div>
					<p className="hue-deck-note">
						{text.splitNote(`${number(radiusKm, 1)} km`)}
					</p>
				</section>
			</div>
		</section>
	);
}
