"use client";

import { useI18n } from "../../lib/i18n/provider";
import { buildSurveyDistributionCharts } from "./decision-charts";
import type { PublishedSurveyStudy } from "./survey-evidence-repository";

export function SurveyDistributionChart({
	studies,
	selectedProvinces,
}: {
	studies: readonly PublishedSurveyStudy[];
	selectedProvinces: ReadonlyArray<{
		id: string;
		code: string;
		displayName: string;
	}>;
}) {
	const { locale, formatNumber } = useI18n();
	const isVi = locale === "vi";
	const selectedGeoIds = selectedProvinces.map((p) => p.id);
	const namesById = new Map(
		selectedProvinces.map((p) => [p.id, `${p.displayName} (${p.code})`]),
	);

	const charts = buildSurveyDistributionCharts(
		studies,
		selectedGeoIds,
		namesById,
	);

	if (charts.length === 0) {
		return (
			<div className="decision-chart-card">
				<div className="decision-chart-header">
					<div>
						<h3>
							{isVi
								? "Phân bố nhu cầu và hành vi mua sắm"
								: "Customer demand and purchase behavior"}
						</h3>
						<p className="muted">
							{isVi
								? "Phân bố nhu cầu khách hàng đã được xác minh và lựa chọn kênh mua sắm sẽ tự động xuất hiện tại đây sau khi các nghiên cứu thực địa được công bố cho những tỉnh đã chọn."
								: "Verified customer demand and channel preference distributions will appear here automatically once field studies are published for the selected provinces."}
						</p>
					</div>
				</div>
				<div className="decision-chart-legend">
					<span className="status-badge">
						{isVi ? "Kênh mua sắm ưa thích" : "Purchase channel preference"}
					</span>
					<span className="status-badge">
						{isVi ? "Mức sẵn sàng chi trả" : "Willingness to pay"}
					</span>
					<span className="status-badge">
						{isVi ? "Nhu cầu chưa được đáp ứng" : "Unmet customer needs"}
					</span>
					<span className="status-badge">
						{isVi ? "Tần suất mua sắm" : "Purchase frequency"}
					</span>
					<span className="status-badge">
						{isVi ? "Tiêu chí chọn nhà cung cấp B2B" : "B2B supplier criteria"}
					</span>
				</div>
			</div>
		);
	}

	return (
		<div className="decision-chart-card">
			<div className="decision-chart-header">
				<div>
					<h3>
						{isVi
							? "Biểu đồ phân bố kết quả khảo sát khách hàng (§2.5)"
							: "Customer Survey Distribution Charts (§2.5)"}
					</h3>
					<p className="muted">
						{isVi
							? "Trực quan hóa các câu hỏi nhu cầu, kênh mua sắm và mức sẵn sàng chi trả theo từng tỉnh."
							: "Visual breakdown of channel preference, willingness-to-pay bands, and unmet needs by province."}
					</p>
				</div>
			</div>
			<div className="decision-chart-grid">
				{charts.map((chart) => {
					const rowGap = 24;
					const rows = chart.options.flatMap((opt) =>
						opt.bars.map((bar) => ({
							optionLabel: opt.optionLabel,
							...bar,
						})),
					);
					const labelWidth = 175;
					const trackWidth = 215;
					const valueX = labelWidth + trackWidth + 8;
					const svgHeight = Math.max(84, 18 + rows.length * rowGap + 8);

					return (
						<div
							key={`${chart.studyId}-${chart.questionCode}`}
							className="decision-chart-subcard"
						>
							<div className="decision-chart-subhead">
								<strong>
									<code>{chart.questionCode}</code> —{" "}
									{isVi ? chart.prompt.vi : chart.prompt.en}
								</strong>
								<span className="muted">
									{chart.studyCode} · n={formatNumber(chart.sampleSize)} ·{" "}
									{chart.periodLabel}
									{chart.isDemo ? " · DEMO" : ""}
								</span>
							</div>
							{chart.provinces.length > 0 && (
								<div className="decision-chart-legend">
									{chart.provinces.map((p) => (
										<span key={p.geoId} className="decision-chart-legend-item">
											<span
												className="decision-chart-swatch"
												style={{ backgroundColor: p.color }}
												aria-hidden="true"
											/>
											<span>{p.name}</span>
										</span>
									))}
								</div>
							)}
							<svg
								className="decision-chart-svg"
								viewBox={`0 0 495 ${svgHeight}`}
								role="img"
								aria-label={`${chart.questionCode} distribution`}
							>
								<title>{`${chart.questionCode}: ${isVi ? chart.prompt.vi : chart.prompt.en}`}</title>
								{rows.map((row, idx) => {
									const y = 12 + idx * rowGap;
									const pct =
										row.valuePercent !== null
											? Math.min(100, Math.max(0, row.valuePercent))
											: 0;
									const width =
										row.valuePercent !== null
											? Math.max(4, (pct / 100) * trackWidth)
											: 0;
									const displayLabel =
										chart.provinces.length > 1
											? `${row.optionLabel.slice(0, 14)} · ${row.provinceName.slice(0, 8)}`
											: row.optionLabel.slice(0, 24);
									return (
										<g key={`${row.optionLabel}-${row.geoId}`}>
											<text
												x={labelWidth - 8}
												y={y + 12}
												textAnchor="end"
												fontSize="11"
												fill="currentColor"
											>
												{displayLabel}
											</text>
											<rect
												x={labelWidth}
												y={y + 1}
												width={trackWidth}
												height={14}
												rx="3"
												fill="var(--bg-muted)"
												fillOpacity="0.55"
											/>
											{row.valuePercent !== null ? (
												<>
													<rect
														x={labelWidth}
														y={y + 1}
														width={width}
														height={14}
														rx="3"
														fill={row.color}
													/>
													<text
														x={valueX}
														y={y + 12}
														fontSize="11"
														fontWeight="600"
														fill="currentColor"
														style={{ fontVariantNumeric: "tabular-nums" }}
													>
														{formatNumber(row.valuePercent)}% (n=
														{row.sampleSize})
													</text>
												</>
											) : (
												<text
													x={valueX}
													y={y + 12}
													fontSize="11"
													fill="var(--text-placeholder)"
													style={{ fontVariantNumeric: "tabular-nums" }}
												>
													{row.valueNumeric !== null
														? `${formatNumber(row.valueNumeric)} ${row.unit}`
														: "— (N/A)"}
												</text>
											)}
										</g>
									);
								})}
							</svg>
							<p className="muted">
								{isVi ? chart.caveat.vi : chart.caveat.en}
							</p>
						</div>
					);
				})}
			</div>
		</div>
	);
}
