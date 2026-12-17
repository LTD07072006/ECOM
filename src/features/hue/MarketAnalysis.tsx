"use client";

import { useEffect, useMemo, useState } from "react";
import "../../app/styles/hue-market.css";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import {
	analyzeSurveyCenter,
	applyMarketHeat,
	type Competitor,
	clampHeatSettings,
	competitorSampleMinimum,
	type HeatSettings,
	heatDefaults,
	heatLimits,
	industryCounts,
	industryLabel,
	isIndustry,
	removeMarketHeat,
	setMarketHeatVisible,
} from "./competition";
import { RadiusBreakdownChart } from "./HueCharts";
import { fill } from "./hue-workspace-copy";
import { formatDistance } from "./map-tools";
import type { Data, PointMode, Selection } from "./model";
import { type Coordinates, kindLabel, poiGroupLabel } from "./points";
import type { WemapMap } from "./wemap-map";

const copy = {
	vi: {
		heading: "Phân tích thị trường",
		lede: "Đối thủ theo ngành, dịch vụ bổ trợ và đường chính quanh tâm khảo sát; bản đồ nhiệt theo ngành. Đối thủ theo bộ lọc điểm. Dịch vụ bổ trợ tính trên tất cả nhóm trong địa bàn.",
		industryLegend: "Ngành đối thủ · tổng địa bàn trước khi lọc điểm",
		industryHint:
			"Đối thủ nhận diện bằng mã loại OSM (cafe, restaurant, hotel, school) hoặc bằng phân loại thị trường du lịch — nhóm du lịch cộng bảo tàng và di tích; tên điểm không dùng để suy đoán.",
		modeLegend: "Cách hiển thị điểm",
		modes: { points: "Từng điểm", clusters: "Gom cụm", heat: "Bản đồ nhiệt" },
		heatRadius: "Bán kính ảnh hưởng",
		heatIntensity: "Cường độ",
		heatOpacity: "Độ trong suốt",
		legendHeading: "Chú giải bản đồ nhiệt",
		legendNote:
			"Mật độ điểm ghi nhận trong dữ liệu OSM, khác nhu cầu thị trường: vùng nhạt không có nghĩa là vùng ít nhu cầu.",
		legendLow: "Thưa",
		legendHigh: "Dày",
		coverage:
			"Chưa có điểm nào trong phạm vi đang chọn nên lớp nhiệt trống. Đổi địa bàn, bộ lọc hoặc ngành để xem vùng khác.",
		mapCount: "Đang vẽ {count} điểm",
		poisOff: "Lớp POI đang tắt nên bản đồ nhiệt không hiện.",
		breakdownHeading: "Cơ cấu trong vòng bán kính",
		centresHeading: "Tâm khảo sát",
		centresEmpty:
			"Chưa có tâm khảo sát. Đặt tâm bằng công cụ bản đồ, sau đó chọn ngành ở trên.",
		needsIndustry: "Chọn một ngành để đếm đối thủ.",
		countLabel: "Đối thủ trong vòng",
		densityLabel: "Mật độ",
		densityUnit: "điểm/km²",
		nearestLabel: "Gần nhất",
		away: "Gần nhất khác tọa độ tâm",
		atCenter: "Đã tính cả điểm trùng tâm trong tổng số.",
		restricted:
			"Chỉ tính điểm trong các địa bàn đang lọc. Mật độ vẫn chia cho toàn bộ diện tích vòng tròn.",
		noRoads: "Chưa ghi nhận đường chính trong vòng.",
		listHeading: "Danh sách theo khoảng cách",
		supportHeading: "Dịch vụ bổ trợ trong vòng",
		roadsHeading: "Đường chính lân cận",
		straightLine:
			"Khoảng cách đường chim bay tới điểm hoặc tim đường; quãng đường đi thực tế chưa có.",
		sparse:
			"Dữ liệu thưa: dưới {count} điểm trong vòng, chưa đủ để kết luận cạnh tranh thấp.",
		outside: "Tâm nằm ngoài địa giới thành phố Huế.",
		beyond:
			"Vòng tròn vượt địa giới. Tâm cách biên {km} km. Phần ngoài thiếu dữ liệu; mật độ tính trên cả hình tròn.",
		noCompetitors: "Không có điểm nào trong vòng bán kính.",
		more: "+{count} điểm nữa",
		radius: "Bán kính",
		noName: "chưa có tên",
		selectPoint: "Xem chi tiết điểm",
	},
	en: {
		heading: "Market analysis",
		lede: "Competitors by industry, supporting services and main roads around each survey centre, plus a heat view by industry. Competitors follow the point filters. Supporting services use all groups in the selected area.",
		industryLegend: "Competitor industry · area totals before point filters",
		industryHint:
			"Competitors are matched by OSM kind code (cafe, restaurant, hotel, school) or by the tourism market category — the tourism group plus museums and landmarks; point names are never used to guess.",
		modeLegend: "How points are drawn",
		modes: { points: "Points", clusters: "Clusters", heat: "Heat map" },
		heatRadius: "Influence radius",
		heatIntensity: "Intensity",
		heatOpacity: "Opacity",
		legendHeading: "Heat map legend",
		legendNote:
			"Recorded point density in OSM data, not market demand: a pale area is not a low-demand area.",
		legendLow: "Sparse",
		legendHigh: "Dense",
		coverage:
			"No points fall in the current scope, so the heat layer is empty. Change the ward, the filter or the industry.",
		mapCount: "Drawing {count} points",
		poisOff: "The POI layer is off, so no heat is drawn.",
		breakdownHeading: "Composition of the circle",
		centresHeading: "Survey centres",
		centresEmpty:
			"No survey centre yet. Place one with the map tools, then pick an industry above.",
		needsIndustry: "Pick an industry to count competitors.",
		countLabel: "Competitors in radius",
		densityLabel: "Density",
		densityUnit: "points/km²",
		nearestLabel: "Nearest",
		away: "Nearest away from the centre",
		atCenter: "The total includes points at the centre.",
		restricted:
			"Only points in the filtered wards are counted. Density still uses the entire circle.",
		noRoads: "No main road recorded in this radius.",
		listHeading: "By distance",
		supportHeading: "Supporting services in radius",
		roadsHeading: "Main roads nearby",
		straightLine:
			"Straight-line distance to the point or the road centre line; travel distance is not measured.",
		sparse:
			"Sparse data: fewer than {count} points in the radius, not enough to call this low competition.",
		outside: "The centre sits outside the Huế city boundary.",
		beyond:
			"The circle leaves the city boundary, {km} km from the centre. Density uses the full circle despite missing data outside.",
		noCompetitors: "No points inside this radius.",
		more: "+{count} more",
		radius: "Radius",
		noName: "unnamed",
		selectPoint: "Open point detail",
	},
} as const;

/** How many rows of the distance list are rendered before the "+N" line. */
const listLimit = 8;

const modes: readonly PointMode[] = ["points", "clusters", "heat"];

export type MarketAnalysisProps = {
	/** The live SDK map; the heat layer lives on it and is dropped with it. */
	map: WemapMap | null;
	/** Territory scope before the industry filter: the counting base. */
	raw: Data;
	drawn: number;
	/** Filtered survey data, including unnamed competitors. */
	data: Data;
	/** "" is every POI; otherwise an industry key from `competition.ts`. */
	industry: string;
	onIndustry: (industry: string) => void;
	mode: PointMode;
	onMode: (mode: PointMode) => void;
	centers: Coordinates[];
	radiusKm: number;
	/** The POI layer switch; heat is only meaningful while it is on. */
	visible: boolean;
	restricted?: boolean;
	onSelect: (selection: Selection) => void;
};

/**
 * Market block under the map: competitor readouts for each survey centre and the
 * SDK heat layer. The page keeps the centres, the radius and the ward scope, so
 * this component owns no shared state beyond the heat paint settings.
 */
export function MarketAnalysis({
	map,
	raw,
	data,
	industry,
	onIndustry,
	mode,
	onMode,
	centers,
	radiusKm,
	visible,
	drawn,
	restricted = false,
	onSelect,
}: MarketAnalysisProps) {
	const locale = useLocale();
	const text = copy[locale];
	const number = (value: number, digits?: number) =>
		formatNumber(locale, value, {
			maximumFractionDigits: digits ?? (Number.isInteger(value) ? 0 : 2),
		});

	const [heat, setHeat] = useState<HeatSettings>(heatDefaults);
	const [heatReady, setHeatReady] = useState(false);
	useEffect(() => () => removeMarketHeat(map), [map]);
	useEffect(() => {
		const ready = applyMarketHeat(map, heat);
		setHeatReady(ready);
		if (ready) setMarketHeatVisible(map, visible && mode === "heat");
	}, [map, mode, visible, heat]);
	const missing =
		locale === "vi" ? "Chưa có dữ liệu POI" : "POI data unavailable";
	const counts = useMemo(() => industryCounts(raw), [raw]);
	const analyses = useMemo(
		() =>
			isIndustry(industry)
				? centers.map((center) =>
						analyzeSurveyCenter(raw, industry, center, radiusKm, data),
					)
				: [],
		[centers, industry, radiusKm, raw, data],
	);

	const heatShown = mode === "heat";
	const radius = Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 0;

	const renderCompetitor = (competitor: Competitor) => (
		<li key={competitor.id}>
			<button
				type="button"
				className="hue-market-row"
				disabled={!competitor.name?.trim()}
				title={text.selectPoint}
				onClick={() =>
					onSelect({ dataset: "pois", feature: competitor.feature })
				}
			>
				<span className="hue-market-row-name">
					{competitor.name ||
						`${kindLabel(competitor.kind, locale)} · ${text.noName}`}
				</span>
				<span className="hue-market-row-value">
					{formatDistance(competitor.distanceKm, locale)}
				</span>
			</button>
		</li>
	);

	return (
		<section className="hue-market" aria-labelledby="hue-market-heading">
			<header className="hue-market-head">
				<h2 id="hue-market-heading">{text.heading}</h2>
				<p className="hue-hint">{text.lede}</p>
			</header>

			<div className="hue-market-controls">
				<fieldset className="hue-market-group">
					<legend>{text.industryLegend}</legend>
					<div className="hue-market-chips">
						{counts.map(({ key, count }) => (
							<button
								key={key || "all"}
								type="button"
								className="hue-market-chip"
								aria-pressed={industry === key}
								onClick={() => onIndustry(key)}
							>
								<span>{industryLabel(key, locale)}</span>
								<span className="hue-market-count">
									{raw.pois ? number(count) : "—"}
								</span>
							</button>
						))}
					</div>
					<p className="hue-hint">{text.industryHint}</p>
				</fieldset>

				<fieldset className="hue-market-group">
					<legend>{text.modeLegend}</legend>
					<div className="hue-market-chips" role="group">
						{modes.map((value) => (
							<button
								key={value}
								type="button"
								className="hue-market-chip"
								aria-pressed={mode === value}
								onClick={() => onMode(value)}
							>
								{text.modes[value]}
							</button>
						))}
					</div>
					{heatShown ? (
						<div className="hue-market-ranges">
							{(
								[
									["radius", text.heatRadius, "px"],
									["intensity", text.heatIntensity, "×"],
									["opacity", text.heatOpacity, "×"],
								] as const
							).map(([key, label, unit]) => (
								<label key={key} className="hue-market-range">
									<span>{label}</span>
									<input
										type="range"
										min={heatLimits[key].min}
										max={heatLimits[key].max}
										step={heatLimits[key].step}
										value={heat[key]}
										onChange={(event) =>
											setHeat((current) =>
												clampHeatSettings({
													...current,
													[key]: Number(event.target.value),
												}),
											)
										}
									/>
									<output>
										{number(heat[key], key === "radius" ? 0 : 1)}
										{unit}
									</output>
								</label>
							))}
						</div>
					) : null}
				</fieldset>
			</div>

			<div className="hue-market-grid">
				{heatShown ? (
					<div className="hue-panel hue-market-panel">
						<h3>{text.legendHeading}</h3>
						<div className="hue-market-ramp" aria-hidden="true" />
						<div className="hue-market-ramp-scale">
							<span>{text.legendLow}</span>
							<span>{text.legendHigh}</span>
						</div>
						<p className="hue-hint">{text.legendNote}</p>
						<p className="hue-hint" role="status">
							{!data.pois
								? missing
								: visible
									? drawn > 0
										? !heatReady
											? locale === "vi"
												? "Chưa vẽ được lớp nhiệt"
												: "Heat layer unavailable"
											: fill(text.mapCount, { count: number(drawn) })
										: text.coverage
									: text.poisOff}
						</p>
					</div>
				) : null}

				<div className="hue-panel hue-market-panel">
					<h3>{text.centresHeading}</h3>
					{restricted && centers.length > 0 && (
						<p className="hue-market-warn">{text.restricted}</p>
					)}
					{!raw.pois ? (
						<p className="hue-hint">{missing}</p>
					) : centers.length === 0 ? (
						<p className="hue-hint">{text.centresEmpty}</p>
					) : !isIndustry(industry) ? (
						<p className="hue-hint">{text.needsIndustry}</p>
					) : (
						<div className="hue-market-centres">
							{analyses.map((analysis, index) => {
								const atCenter = analysis.nearest?.distanceKm === 0;
								const nearest = analysis.competitors.find(
									(c) => c.distanceKm > 0,
								);
								const shownList = analysis.competitors.slice(0, listLimit);
								const hidden = analysis.competitors.length - shownList.length;
								return (
									<article
										key={`${analysis.center.lon},${analysis.center.lat}`}
										className="hue-market-center"
										aria-labelledby={`hue-market-center-${index}`}
									>
										<h4 id={`hue-market-center-${index}`}>
											{`${text.radius} ${formatDistance(radius, locale)} · `}
											<span className="hue-market-coordinates">
												{`${analysis.center.lat.toFixed(5)}, ${analysis.center.lon.toFixed(5)}`}
											</span>
										</h4>
										<dl className="hue-facts">
											<div>
												<dt>{text.countLabel}</dt>
												<dd>{number(analysis.competitors.length)}</dd>
											</div>
											<div>
												<dt>{text.densityLabel}</dt>
												<dd>
													{`${number(analysis.densityPerKm2, 1)} ${text.densityUnit}`}
												</dd>
											</div>
											<div>
												<dt>{atCenter ? text.away : text.nearestLabel}</dt>
												<dd>
													{nearest
														? `${nearest.name || kindLabel(nearest.kind, locale)} · ${formatDistance(nearest.distanceKm, locale)}`
														: text.noCompetitors}
												</dd>
											</div>
										</dl>
										{atCenter && <p className="hue-hint">{text.atCenter}</p>}
										{analysis.sparse ? (
											<p className="hue-market-warn">
												{fill(text.sparse, {
													count: number(competitorSampleMinimum),
												})}
											</p>
										) : null}
										{analysis.insideTerritory === false ? (
											<p className="hue-market-warn">{text.outside}</p>
										) : null}
										{analysis.extendsBeyondTerritory &&
										analysis.clearanceKm !== null ? (
											<p className="hue-market-warn">
												{fill(text.beyond, {
													km: number(analysis.clearanceKm, 2),
												})}
											</p>
										) : null}
										<h5>{text.breakdownHeading}</h5>
										<div className="hue-market-breakdown">
											<RadiusBreakdownChart
												data={raw}
												center={analysis.center}
												radiusKm={analysis.radiusKm}
											/>
										</div>
										{shownList.length ? (
											<>
												<h5>{text.listHeading}</h5>
												<ul className="hue-market-rows">
													{shownList.map(renderCompetitor)}
												</ul>
												{hidden > 0 ? (
													<p className="hue-hint">
														{fill(text.more, { count: number(hidden) })}
													</p>
												) : null}
											</>
										) : null}
										<h5>{text.supportHeading}</h5>
										<dl className="hue-facts">
											{(
												Object.entries(analysis.support) as [
													keyof typeof analysis.support,
													number,
												][]
											).map(([group, count]) => (
												<div key={group}>
													<dt>{poiGroupLabel(group, locale)}</dt>
													<dd>{number(count)}</dd>
												</div>
											))}
										</dl>
										<h5>{text.roadsHeading}</h5>
										{!raw.roads ? (
											<p>
												{locale === "vi"
													? "Chưa có dữ liệu đường"
													: "Road data unavailable"}
											</p>
										) : analysis.roads.length ? (
											<ul className="hue-market-rows">
												{analysis.roads.map((road) => (
													<li key={`${road.kind}-${road.id}`}>
														<span className="hue-market-row is-static">
															<span className="hue-market-row-name">
																{road.name ||
																	`${kindLabel(road.kind, locale)} · ${text.noName}`}
															</span>
															<span className="hue-market-row-value">
																{formatDistance(road.meters / 1000, locale)}
															</span>
														</span>
													</li>
												))}
											</ul>
										) : (
											<p className="hue-hint">{text.noRoads}</p>
										)}
										<p className="hue-hint">{text.straightLine}</p>
									</article>
								);
							})}
						</div>
					)}
				</div>
			</div>
		</section>
	);
}
