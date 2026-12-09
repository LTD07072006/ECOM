"use client";

import { useMemo, useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import { ECOM_OPEN_CHAT_EVENT } from "./btl-demo-preset";
import {
	type ProvinceWhitespaceRow,
	summarizeMarketWhitespace,
	WHITESPACE_TIER_META,
} from "./market-whitespace";

type FilterMode = "all" | "blue_ocean" | "selected";
type SortField = "whitespaceScore" | "demandScore" | "deliverySlaHours";

export function MarketWhitespacePanel({
	rows,
	selectedIds,
	sector,
	targetSegment,
	onToggleProvince,
}: {
	rows: readonly ProvinceWhitespaceRow[];
	selectedIds: readonly string[];
	sector: string;
	targetSegment: string;
	onToggleProvince: (id: string) => void;
}) {
	const { locale, formatNumber } = useI18n();
	const isVi = locale === "vi";
	const [filterMode, setFilterMode] = useState<FilterMode>("all");
	const [sortBy, setSortBy] = useState<SortField>("whitespaceScore");
	const [expanded, setExpanded] = useState(false);

	const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
	const summary = useMemo(() => summarizeMarketWhitespace(rows), [rows]);

	const filteredRows = useMemo(() => {
		const filtered = rows.filter((row) => {
			if (filterMode === "blue_ocean") return row.tier === "blue_ocean";
			if (filterMode === "selected") return selectedSet.has(row.id);
			return true;
		});
		return [...filtered].sort((a, b) => {
			if (sortBy === "deliverySlaHours") {
				return a.deliverySlaHours - b.deliverySlaHours;
			}
			return b[sortBy] - a[sortBy];
		});
	}, [rows, filterMode, selectedSet, sortBy]);

	if (rows.length === 0) return null;

	const visibleRows = expanded ? filteredRows : filteredRows.slice(0, 10);

	const askAiWhitespace = () => {
		const topFive = (filteredRows.length > 0 ? filteredRows : rows).slice(0, 5);
		const summaryLines = topFive
			.map(
				(row) =>
					`- ${row.name} (${row.code}): White-space ${row.whitespaceScore}/100 (${isVi ? WHITESPACE_TIER_META[row.tier].vi : WHITESPACE_TIER_META[row.tier].en}), ${isVi ? "Cầu" : "Demand"} ${row.demandScore}/100, ${isVi ? "Cạnh tranh" : "Rivalry"} ${row.competitionDensity}/100, ${isVi ? "TMĐT" : "Online"} ~${row.onlinePenetrationPct}%, Fulfillment ${row.fulfillmentDensity} ${isVi ? "điểm/100k dân" : "pts/100k"}, SLA ~${row.deliverySlaHours}h.`,
			)
			.join("\n");
		const prompt = isVi
			? `Hãy phân tích Market White-space & Logistics TMĐT cho ngành ${sector || "retail"}, phân khúc ${targetSegment || "B2C"} dựa trên các chỉ số dẫn xuất sau:\n${summaryLines}\nHãy đề xuất tỉnh ưu tiên mở rộng để tận dụng sức mua cao – cạnh tranh thấp và tối ưu SLA giao hàng.`
			: `Analyze Market White-space and E-commerce Logistics for ${sector || "retail"} (${targetSegment || "B2C"}) based on:\n${summaryLines}\nRecommend priority expansion provinces capturing high purchasing power with lower competition and optimal delivery SLA.`;
		window.dispatchEvent(
			new CustomEvent(ECOM_OPEN_CHAT_EVENT, { detail: { prompt } }),
		);
	};

	return (
		<section
			className="whitespace-panel"
			aria-labelledby="whitespace-panel-title"
		>
			<div className="whitespace-head">
				<div>
					<h2 id="whitespace-panel-title">
						{isVi
							? "Chỉ số Khoảng trống Thị trường (Market White-space) & Logistics TMĐT"
							: "Market White-space Index & E-commerce Logistics SLA"}
					</h2>
					<p className="muted">
						{isVi
							? "Kết hợp Sức mua/Mật độ dân số với Mật độ điểm bán lẻ, độ phủ Fulfillment và SLA giao hàng 24h–48h để khoanh vùng địa bàn sức mua cao – cạnh tranh thấp."
							: "Combines purchasing power & density with retail/fulfillment saturation and 24h–48h SLA to pinpoint high-demand, lower-rivalry expansion zones."}
					</p>
				</div>
				<button
					type="button"
					className="btn btn-secondary btn-sm whitespace-ai-btn"
					onClick={askAiWhitespace}
				>
					{isVi
						? "Phân tích White-space bằng AI"
						: "Analyze White-space with AI"}
				</button>
			</div>

			<div className="whitespace-kpis">
				<article className="whitespace-kpi-card">
					<strong>{summary.blueOceanCount}</strong>
					<span>
						{isVi
							? "Địa bàn Sức mua cao – Cạnh tranh thấp"
							: "High-demand · Lower-rivalry provinces"}
					</span>
				</article>
				<article className="whitespace-kpi-card">
					<strong>{summary.sla24hCount}</strong>
					<span>
						{isVi
							? "Tỉnh đạt SLA giao hàng ≤ 24h"
							: "Provinces within ≤ 24h SLA"}
					</span>
				</article>
				<article className="whitespace-kpi-card">
					<strong>
						{summary.topOpportunity
							? `${summary.topOpportunity.name} (${summary.topOpportunity.whitespaceScore}/100)`
							: "—"}
					</strong>
					<span>
						{isVi ? "Tỉnh dẫn đầu White-space" : "Top White-space opportunity"}
					</span>
				</article>
			</div>

			<div className="whitespace-toolbar">
				<div
					className="whitespace-filter-group"
					role="group"
					aria-label={isVi ? "Lọc nhóm địa bàn" : "Filter white-space tier"}
				>
					<button
						type="button"
						className="whitespace-chip-btn"
						aria-pressed={filterMode === "all"}
						onClick={() => setFilterMode("all")}
					>
						{isVi ? `Tất cả (${rows.length})` : `All (${rows.length})`}
					</button>
					<button
						type="button"
						className="whitespace-chip-btn"
						aria-pressed={filterMode === "blue_ocean"}
						onClick={() => setFilterMode("blue_ocean")}
					>
						{isVi
							? `Khoảng trống vàng (${summary.blueOceanCount})`
							: `Blue Ocean (${summary.blueOceanCount})`}
					</button>
					<button
						type="button"
						className="whitespace-chip-btn"
						aria-pressed={filterMode === "selected"}
						onClick={() => setFilterMode("selected")}
					>
						{isVi
							? `Đang chọn (${selectedIds.length})`
							: `Selected (${selectedIds.length})`}
					</button>
				</div>
				<label className="whitespace-sort-label">
					<span>{isVi ? "Sắp xếp:" : "Sort:"}</span>
					<select
						className="control-select whitespace-sort-select"
						value={sortBy}
						onChange={(e) => setSortBy(e.target.value as SortField)}
					>
						<option value="whitespaceScore">
							{isVi ? "Điểm White-space cao nhất" : "Highest White-space score"}
						</option>
						<option value="demandScore">
							{isVi ? "Sức mua cao nhất" : "Highest Demand score"}
						</option>
						<option value="deliverySlaHours">
							{isVi ? "SLA giao hàng nhanh nhất" : "Fastest Delivery SLA"}
						</option>
					</select>
				</label>
			</div>

			<div className="data-table-wrap">
				<table className="data-table whitespace-table">
					<thead>
						<tr>
							<th scope="col">{isVi ? "Địa bàn" : "Province"}</th>
							<th scope="col">{isVi ? "Nhóm chiến lược" : "Tier"}</th>
							<th scope="col">
								{isVi ? "Cầu vs Cạnh tranh" : "Demand vs Rivalry"}
							</th>
							<th scope="col" className="num">
								{isVi ? "White-space" : "White-space"}
							</th>
							<th scope="col">{isVi ? "TMĐT & Fulfillment" : "E-com & Hub"}</th>
							<th scope="col">{isVi ? "SLA giao" : "SLA"}</th>
							<th scope="col">{isVi ? "Chọn" : "Select"}</th>
						</tr>
					</thead>
					<tbody>
						{visibleRows.length === 0 ? (
							<tr>
								<td colSpan={7} className="muted">
									{isVi
										? "Không có địa bàn nào khớp bộ lọc hiện tại."
										: "No provinces match the current filter."}
								</td>
							</tr>
						) : (
							visibleRows.map((row) => {
								const meta = WHITESPACE_TIER_META[row.tier];
								const isSelected = selectedSet.has(row.id);
								return (
									<tr
										key={row.id}
										className={isSelected ? "is-selected-row" : undefined}
									>
										<th scope="row">
											<strong>{row.name}</strong>
											<small className="muted">
												{" "}
												({row.code})
												{row.retailPerCapita !== null
													? ` · ${formatNumber(row.retailPerCapita)}${isVi ? "M/ng" : "M/cap"}`
													: ""}
											</small>
										</th>
										<td>
											<span
												className="whitespace-tier-badge"
												style={{ color: meta.color, backgroundColor: meta.bg }}
											>
												{isVi ? meta.vi : meta.en}
											</span>
										</td>
										<td>
											<div className="whitespace-dual-bars">
												<span className="whitespace-bar-row">
													<small>
														{isVi ? "Cầu" : "Demand"} {row.demandScore}
													</small>
													<span className="whitespace-track">
														<span
															className="whitespace-fill-demand"
															style={{ width: `${row.demandScore}%` }}
														/>
													</span>
												</span>
												<span className="whitespace-bar-row">
													<small>
														{isVi ? "C.tranh" : "Rivalry"}{" "}
														{row.competitionDensity}
													</small>
													<span className="whitespace-track">
														<span
															className="whitespace-fill-comp"
															style={{ width: `${row.competitionDensity}%` }}
														/>
													</span>
												</span>
											</div>
										</td>
										<td className="num">
											<strong>{row.whitespaceScore}</strong>/100
										</td>
										<td>
											<span>
												{row.onlinePenetrationPct}% {isVi ? "TMĐT" : "Online"}
											</span>
											<br />
											<small className="muted">
												{row.fulfillmentDensity}{" "}
												{isVi ? "điểm/100k" : "pts/100k"}
											</small>
										</td>
										<td>
											<span
												className={`whitespace-sla-badge is-${row.slaTier}`}
											>
												≤ {row.deliverySlaHours}h ({row.slaTier})
											</span>
										</td>
										<td>
											<button
												type="button"
												className={`btn btn-sm ${isSelected ? "btn-primary" : "btn-quiet"}`}
												onClick={() => onToggleProvince(row.id)}
											>
												{isSelected
													? isVi
														? "Đang chọn"
														: "Selected"
													: isVi
														? "So sánh"
														: "Compare"}
											</button>
										</td>
									</tr>
								);
							})
						)}
					</tbody>
				</table>
			</div>

			{filteredRows.length > 10 && (
				<div className="whitespace-footer">
					<button
						type="button"
						className="btn btn-quiet btn-sm"
						onClick={() => setExpanded((v) => !v)}
					>
						{expanded
							? isVi
								? "Thu gọn danh sách"
								: "Show top 10"
							: isVi
								? `Xem toàn bộ ${filteredRows.length} tỉnh`
								: `Show all ${filteredRows.length} provinces`}
					</button>
				</div>
			)}
		</section>
	);
}
