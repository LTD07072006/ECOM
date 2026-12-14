"use client";

import { useState } from "react";
import { unitLabel } from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import type { Profile } from "../geography/types";
import {
	buildProvinceComparisonChartData,
	buildRadarChartData,
	buildTwoAxisScatterData,
} from "./decision-charts";
import type { CriterionDefinition } from "./model";

export function ProvinceComparisonCharts({
	profiles,
	criteria,
	weights,
	sectorLabel,
}: {
	profiles: readonly Profile[];
	criteria: readonly CriterionDefinition[];
	weights: readonly number[];
	sectorLabel: string;
}) {
	const { t, locale, formatNumber } = useI18n();
	const isVi = locale === "vi";
	const [mode, setMode] = useState<"bars" | "shape">("bars");

	if (profiles.length < 2 || criteria.length === 0) return null;

	const labelFormatters = {
		label: (criterion: CriterionDefinition) => t(criterion.labelKey),
		unit: (unit: string) => unitLabel(locale, unit),
	};
	const barData = buildProvinceComparisonChartData(
		profiles,
		criteria,
		weights,
		labelFormatters,
	);
	const radarData = buildRadarChartData(profiles, criteria, {
		cx: 280,
		cy: 165,
		radius: 102,
		...labelFormatters,
	});
	const scatterData =
		radarData === null
			? buildTwoAxisScatterData(profiles, criteria, labelFormatters)
			: null;

	const shapeLabel = radarData
		? isVi
			? "Biểu đồ Radar đa tiêu chí"
			: "Multi-Criteria Radar"
		: isVi
			? "Định vị 2 trục"
			: "2-Axis Positioning";

	return (
		<div className="decision-chart-card">
			<div className="decision-chart-header">
				<div>
					<h3>
						{isVi
							? `Biểu đồ so sánh — ${sectorLabel}`
							: `Comparison charts — ${sectorLabel}`}
					</h3>
				</div>
				<div
					className="decision-chart-tabs"
					role="group"
					aria-label={isVi ? "Chế độ biểu đồ" : "Chart view"}
				>
					<button
						type="button"
						className={
							mode === "bars"
								? "btn btn-primary btn-sm"
								: "btn btn-quiet btn-sm"
						}
						aria-pressed={mode === "bars"}
						onClick={() => setMode("bars")}
					>
						{isVi ? "Cột nhóm theo tiêu chí" : "Grouped Bars"}
					</button>
					{(radarData !== null || scatterData !== null) && (
						<button
							type="button"
							className={
								mode === "shape"
									? "btn btn-primary btn-sm"
									: "btn btn-quiet btn-sm"
							}
							aria-pressed={mode === "shape"}
							onClick={() => setMode("shape")}
						>
							{shapeLabel}
						</button>
					)}
				</div>
			</div>

			<div className="decision-chart-legend">
				{barData.series.map((serie) => (
					<span key={serie.geoId} className="decision-chart-legend-item">
						<span
							className="decision-chart-swatch"
							style={{ backgroundColor: serie.color }}
							aria-hidden="true"
						/>
						<span>
							{serie.name} ({serie.code})
						</span>
					</span>
				))}
			</div>

			{mode === "bars" && (
				<div className="decision-chart-grid">
					{barData.groups.map((group) => {
						const rowHeight = 28;
						const topPad = 14;
						const labelWidth = 148;
						const barTrackWidth = 214;
						const valueColX = labelWidth + barTrackWidth + 10;
						const svgWidth = 495;
						const svgHeight = topPad + group.bars.length * rowHeight + 10;

						return (
							<div key={group.code} className="decision-chart-subcard">
								<div className="decision-chart-subhead">
									<strong>{group.label}</strong>
									<span className="muted">
										{group.unit} · {isVi ? "Trọng số" : "Weight"}{" "}
										{group.weightPercent}%
									</span>
								</div>
								<svg
									className="decision-chart-svg"
									viewBox={`0 0 ${svgWidth} ${svgHeight}`}
									role="img"
									aria-label={`${group.label} (${group.unit})`}
								>
									<title>{`${group.label} (${group.unit})`}</title>
									{group.bars.map((bar, idx) => {
										const y = topPad + idx * rowHeight;
										const barW =
											bar.normalizedPercent !== null
												? Math.max(
														4,
														(bar.normalizedPercent / 100) * barTrackWidth,
													)
												: 0;
										return (
											<g key={bar.geoId}>
												<text
													x={labelWidth - 8}
													y={y + 13}
													textAnchor="end"
													fontSize="11"
													fill="currentColor"
												>
													{bar.name.slice(0, 22)}
												</text>
												<rect
													x={labelWidth}
													y={y + 2}
													width={barTrackWidth}
													height={14}
													rx="3"
													fill="var(--bg-muted)"
													fillOpacity="0.55"
												/>
												{bar.value !== null ? (
													<>
														<rect
															x={labelWidth}
															y={y + 2}
															width={barW}
															height={14}
															rx="3"
															fill={bar.color}
														/>
														<text
															x={valueColX}
															y={y + 13}
															fontSize="11"
															fontWeight="600"
															fill="currentColor"
															style={{ fontVariantNumeric: "tabular-nums" }}
														>
															{formatNumber(bar.value)}
														</text>
													</>
												) : (
													<text
														x={valueColX}
														y={y + 13}
														fontSize="11"
														fill="var(--text-placeholder)"
														style={{ fontVariantNumeric: "tabular-nums" }}
													>
														— (N/A)
													</text>
												)}
											</g>
										);
									})}
								</svg>
							</div>
						);
					})}
				</div>
			)}

			{mode === "shape" && radarData !== null && (
				<div className="decision-chart-subcard">
					<svg
						className="decision-chart-svg decision-chart-svg--radar"
						viewBox="0 0 560 340"
						role="img"
						aria-label={shapeLabel}
					>
						<title>{shapeLabel}</title>
						{[0.25, 0.5, 0.75, 1].map((ring) => {
							const ringPoints = radarData.axes
								.map((axis) => {
									const x =
										radarData.cx +
										radarData.radius * ring * Math.cos(axis.angleRad);
									const y =
										radarData.cy +
										radarData.radius * ring * Math.sin(axis.angleRad);
									return `${x.toFixed(1)},${y.toFixed(1)}`;
								})
								.join(" ");
							return (
								<polygon
									key={ring}
									points={ringPoints}
									fill="none"
									stroke="#cbd5e1"
									strokeDasharray={ring < 1 ? "3 3" : undefined}
									strokeWidth="1"
								/>
							);
						})}
						{radarData.axes.map((axis) => {
							const cos = Math.cos(axis.angleRad);
							const anchor =
								cos > 0.35 ? "start" : cos < -0.35 ? "end" : "middle";
							const shortLabel =
								axis.label.length > 26
									? `${axis.label.slice(0, 24)}…`
									: axis.label;
							return (
								<g key={axis.code}>
									<title>{`${axis.label} (${axis.unit})`}</title>
									<line
										x1={radarData.cx}
										y1={radarData.cy}
										x2={axis.endX}
										y2={axis.endY}
										stroke="#94a3b8"
										strokeWidth="1"
									/>
									<text
										x={axis.labelX}
										y={axis.labelY}
										fontSize="11"
										fontWeight="600"
										textAnchor={anchor}
										fill="currentColor"
									>
										{shortLabel}
									</text>
								</g>
							);
						})}
						{radarData.polygons.map((poly) =>
							poly.points ? (
								<g key={poly.geoId}>
									<polygon
										points={poly.points}
										fill={poly.color}
										fillOpacity="0.16"
										stroke={poly.color}
										strokeWidth="2.2"
									/>
									{poly.vertices.map((vertex) => (
										<circle
											key={`${poly.geoId}-${vertex.code}`}
											cx={vertex.x}
											cy={vertex.y}
											r="3.5"
											fill={poly.color}
										/>
									))}
								</g>
							) : null,
						)}
					</svg>
					{radarData.polygons.some((p) => p.hasMissingValues) && (
						<p className="muted">
							{isVi
								? "Tỉnh thiếu chỉ tiêu sẽ không vẽ đa giác khép kín để tránh gán giá trị 0 giả."
								: "Provinces missing a criterion are left unclosed rather than imputed as zero."}
						</p>
					)}
				</div>
			)}

			{mode === "shape" && scatterData !== null && (
				<div className="decision-chart-subcard">
					<svg
						className="decision-chart-svg decision-chart-svg--scatter"
						viewBox="0 0 480 280"
						role="img"
						aria-label={shapeLabel}
					>
						<title>{shapeLabel}</title>
						<line
							x1="64"
							y1="224"
							x2="444"
							y2="224"
							stroke="#64748b"
							strokeWidth="1.5"
						/>
						<line
							x1="64"
							y1="24"
							x2="64"
							y2="224"
							stroke="#64748b"
							strokeWidth="1.5"
						/>
						<line
							x1="64"
							y1="124"
							x2="444"
							y2="124"
							stroke="#cbd5e1"
							strokeDasharray="4 4"
						/>
						<line
							x1="254"
							y1="24"
							x2="254"
							y2="224"
							stroke="#cbd5e1"
							strokeDasharray="4 4"
						/>
						<text
							x="254"
							y="258"
							textAnchor="middle"
							fontSize="11"
							fontWeight="600"
							fill="currentColor"
						>
							{scatterData.xAxis.label} ({scatterData.xAxis.unit})
						</text>
						<text
							x="18"
							y="124"
							textAnchor="middle"
							fontSize="11"
							fontWeight="600"
							fill="currentColor"
							transform="rotate(-90 18 124)"
						>
							{scatterData.yAxis.label} ({scatterData.yAxis.unit})
						</text>
						{scatterData.points.map((pt) => {
							const cx = 64 + (pt.xPercent / 100) * 350;
							const cy = 224 - (pt.yPercent / 100) * 180;
							return (
								<g key={pt.geoId}>
									<circle
										cx={cx}
										cy={cy}
										r="7"
										fill={pt.color}
										fillOpacity="0.88"
									/>
									<text
										x={cx}
										y={cy - 11}
										textAnchor="middle"
										fontSize="11"
										fontWeight="600"
										fill="currentColor"
									>
										{pt.name}
									</text>
								</g>
							);
						})}
					</svg>
					{scatterData.incompleteProvinces.length > 0 && (
						<p className="muted">
							{isVi
								? "Chưa đủ 2 chỉ tiêu để định vị:"
								: "Excluded (missing metric):"}{" "}
							{scatterData.incompleteProvinces.map((p) => p.name).join(", ")}
						</p>
					)}
				</div>
			)}
		</div>
	);
}
