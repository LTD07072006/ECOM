"use client";

import { useMemo, useState } from "react";
import type { Profile } from "../geography/types";
import { useLocale } from "../../lib/i18n/provider";
import { ECOM_OPEN_CHAT_EVENT } from "./btl-demo-preset";

export type OpportunityQuadrant =
	| "priority_entry"
	| "premium_niche"
	| "growth_scale"
	| "explore_further";

export type MatrixPoint = {
	id: string;
	code: string;
	name: string;
	xValue: number;
	yValue: number;
	population: number;
	growthRate: number | null;
	quadrant: OpportunityQuadrant;
};

const QUADRANT_META: Record<
	OpportunityQuadrant,
	{ vi: string; en: string; color: string }
> = {
	priority_entry: {
		vi: "Ưu tiên thâm nhập",
		en: "Priority entry",
		color: "#3E7C67",
	},
	premium_niche: {
		vi: "Ngách sức mua cao",
		en: "High-income niche",
		color: "#26406B",
	},
	growth_scale: {
		vi: "Tiềm năng quy mô",
		en: "Scale market",
		color: "#E0AE3A",
	},
	explore_further: {
		vi: "Cần khảo sát thêm",
		en: "Explore further",
		color: "#7A7A74",
	},
};

export { QUADRANT_META };

const observationValue = (profile: Profile, code: string) => {
	const observation = profile.observations.find(
		(item) => item.indicator === code && typeof item.value === "number",
	);
	return observation?.value ?? null;
};

const median = (values: number[]) => {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2
		? sorted[middle]
		: (sorted[middle - 1] + sorted[middle]) / 2;
};

export function buildOpportunityMatrixPoints(
	provinces: readonly Profile[],
	xMetric: "retail" | "population",
): { points: MatrixPoint[]; medianX: number; medianY: number } {
	const valid = provinces.flatMap((profile) => {
		const xValue = observationValue(
			profile,
			xMetric === "retail" ? "RETAIL_TOTAL" : "POP_AVG",
		);
		const yValue = observationValue(profile, "GRDP_PC");
		if (xValue === null || yValue === null || xValue <= 0 || yValue <= 0)
			return [];
		return [{ profile, xValue, yValue }];
	});

	const medianX = valid.length ? median(valid.map((item) => item.xValue)) : 0;
	const medianY = valid.length ? median(valid.map((item) => item.yValue)) : 0;

	const points = valid.map(({ profile, xValue, yValue }) => {
		const population = observationValue(profile, "POP_AVG");
		const growthRate = observationValue(profile, "GRDP_GROWTH");
		const quadrant: OpportunityQuadrant =
			xValue >= medianX && yValue >= medianY
				? "priority_entry"
				: xValue < medianX && yValue >= medianY
					? "premium_niche"
					: xValue >= medianX && yValue < medianY
						? "growth_scale"
						: "explore_further";

		return {
			id: profile.id,
			code: profile.code,
			name: profile.displayName,
			xValue,
			yValue,
			population: population && population > 0 ? population : 1,
			growthRate,
			quadrant,
		};
	});

	return { points, medianX, medianY };
}

type Props = {
	provinces: Profile[];
	selectedIds: string[];
	sector: string;
	targetSegment: string;
	onToggleProvince: (id: string) => void;
};

export function MarketOpportunityMatrix({
	provinces,
	selectedIds,
	sector,
	targetSegment,
	onToggleProvince,
}: Props) {
	const locale = useLocale();
	const isVi = locale === "vi";
	const [xMetric, setXMetric] = useState<"retail" | "population">("retail");
	const [focusedId, setFocusedId] = useState<string | null>(null);

	const { points, medianX, medianY } = useMemo(
		() => buildOpportunityMatrixPoints(provinces, xMetric),
		[provinces, xMetric],
	);

	if (points.length < 3) return null;

	const focused = points.find((point) => point.id === focusedId) ?? points[0];
	const numberFormat = new Intl.NumberFormat(isVi ? "vi-VN" : "en-US", {
		notation: "compact",
		maximumFractionDigits: 1,
	});
	const format = (value: number) => numberFormat.format(value);
	const minX = Math.min(...points.map((point) => point.xValue));
	const maxX = Math.max(...points.map((point) => point.xValue));
	const minY = Math.min(...points.map((point) => point.yValue));
	const maxY = Math.max(...points.map((point) => point.yValue));
	const width = 760;
	const height = 400;
	const margin = { top: 20, right: 24, bottom: 52, left: 64 };
	const plotWidth = width - margin.left - margin.right;
	const plotHeight = height - margin.top - margin.bottom;
	const scaleX = (value: number) =>
		margin.left + ((value - minX) / Math.max(maxX - minX, 1)) * plotWidth;
	const scaleY = (value: number) =>
		margin.top +
		plotHeight -
		((value - minY) / Math.max(maxY - minY, 1)) * plotHeight;
	const minPopulation = Math.min(...points.map((point) => point.population));
	const maxPopulation = Math.max(...points.map((point) => point.population));
	const radius = (population: number) =>
		6 +
		((Math.sqrt(population) - Math.sqrt(minPopulation)) /
			Math.max(Math.sqrt(maxPopulation) - Math.sqrt(minPopulation), 1)) *
			20;
	const ticks = (min: number, max: number) =>
		Array.from({ length: 5 }, (_, index) => min + ((max - min) * index) / 4);

	const prompt = isVi
		? `Phân tích Segmentation–Targeting–Positioning (STP) cho tỉnh ${focused.name} (${focused.code}) trong ngành ${sector}, hướng tới phân khúc ${targetSegment}. Dùng đúng các chỉ số: ${xMetric === "retail" ? "Tổng mức bán lẻ" : "Dân số"} ${focused.xValue}, GRDP bình quân đầu người ${focused.yValue}, dân số ${focused.population}, tăng trưởng GRDP ${focused.growthRate ?? "chưa có dữ liệu"}. Hãy trích dẫn dữ liệu đã công bố và nêu rõ các khoảng trống dữ liệu cần kiểm chứng.`
		: `Analyze Segmentation–Targeting–Positioning (STP) for ${focused.name} (${focused.code}) in the ${sector} sector for the ${targetSegment} segment. Use these exact metrics: ${xMetric === "retail" ? "retail total" : "population"} ${focused.xValue}, GRDP per capita ${focused.yValue}, population ${focused.population}, GRDP growth ${focused.growthRate ?? "not available"}. Cite published data and clearly flag data gaps.`;

	const openChat = () =>
		window.dispatchEvent(
			new CustomEvent(ECOM_OPEN_CHAT_EVENT, { detail: { prompt } }),
		);

	return (
		<section
			className="opportunity-matrix-panel"
			aria-labelledby="opportunity-matrix-title"
		>
			<div className="opportunity-matrix-head">
				<div>
					<h2 id="opportunity-matrix-title">
						{isVi ? "Ma trận cơ hội thị trường" : "Market opportunity matrix"}
					</h2>
					<p>
						{isVi
							? "So sánh quy mô cơ hội và sức mua tương đối giữa các tỉnh."
							: "Compare relative market scale and purchasing power across provinces."}
					</p>
				</div>
				<div
					className="opportunity-matrix-toggle"
					role="group"
					aria-label={isVi ? "Chỉ số trục hoành" : "X-axis metric"}
				>
					<button
						type="button"
						aria-pressed={xMetric === "retail"}
						onClick={() => setXMetric("retail")}
					>
						{isVi ? "Tổng mức bán lẻ" : "Retail total"}
					</button>
					<button
						type="button"
						aria-pressed={xMetric === "population"}
						onClick={() => setXMetric("population")}
					>
						{isVi ? "Dân số" : "Population"}
					</button>
				</div>
			</div>

			<svg
				className="opportunity-matrix-svg"
				viewBox="0 0 760 400"
				role="img"
				aria-label={
					isVi ? "Ma trận cơ hội thị trường" : "Market opportunity matrix"
				}
			>
				<title>
					{isVi ? "Ma trận cơ hội thị trường" : "Market opportunity matrix"}
				</title>
				<line
					x1={scaleX(medianX)}
					x2={scaleX(medianX)}
					y1={margin.top}
					y2={height - margin.bottom}
					stroke="currentColor"
					strokeDasharray="5 5"
				/>
				<line
					x1={margin.left}
					x2={width - margin.right}
					y1={scaleY(medianY)}
					y2={scaleY(medianY)}
					stroke="currentColor"
					strokeDasharray="5 5"
				/>
				{ticks(minX, maxX).map((tick) => (
					<text
						key={`x-${tick}`}
						x={scaleX(tick)}
						y={height - 26}
						textAnchor="middle"
					>
						{format(tick)}
					</text>
				))}
				{ticks(minY, maxY).map((tick) => (
					<text
						key={`y-${tick}`}
						x={margin.left - 10}
						y={scaleY(tick) + 4}
						textAnchor="end"
					>
						{format(tick)}
					</text>
				))}
				<text x={width / 2} y={height - 7} textAnchor="middle">
					{xMetric === "retail"
						? isVi
							? "Tổng mức bán lẻ"
							: "Retail total"
						: isVi
							? "Dân số"
							: "Population"}
				</text>
				<text
					transform={`translate(15 ${height / 2}) rotate(-90)`}
					textAnchor="middle"
				>
					{isVi ? "GRDP bình quân đầu người" : "GRDP per capita"}
				</text>
				{points.map((point) => (
					<g
						key={point.id}
						role="button"
						tabIndex={0}
						aria-label={point.name}
						onClick={() => setFocusedId(point.id)}
						onKeyDown={(event) => {
							if (event.key === "Enter" || event.key === " ") {
								event.preventDefault();
								setFocusedId(point.id);
							}
						}}
					>
						<circle
							cx={scaleX(point.xValue)}
							cy={scaleY(point.yValue)}
							r={radius(point.population)}
							fill={QUADRANT_META[point.quadrant].color}
							opacity=".78"
							stroke={selectedIds.includes(point.id) ? "#111" : "none"}
							strokeWidth="3"
						/>
						<title>{point.name}</title>
					</g>
				))}
			</svg>

			<div className="opportunity-matrix-legend">
				{(Object.keys(QUADRANT_META) as OpportunityQuadrant[]).map(
					(quadrant) => (
						<span key={quadrant}>
							<i style={{ backgroundColor: QUADRANT_META[quadrant].color }} />
							{isVi ? QUADRANT_META[quadrant].vi : QUADRANT_META[quadrant].en}
						</span>
					),
				)}
			</div>

			<div className="opportunity-matrix-detail">
				<strong>{focused.name}</strong>
				<span
					className="opportunity-matrix-badge"
					style={{ backgroundColor: QUADRANT_META[focused.quadrant].color }}
				>
					{isVi
						? QUADRANT_META[focused.quadrant].vi
						: QUADRANT_META[focused.quadrant].en}
				</span>
				<span>X: {format(focused.xValue)}</span>
				<span>GRDP/người: {format(focused.yValue)}</span>
				<span>
					{isVi ? "Dân số" : "Population"}: {format(focused.population)}
				</span>
				<span>
					{isVi ? "Tăng trưởng" : "Growth"}:{" "}
					{focused.growthRate === null ? "—" : `${focused.growthRate}%`}
				</span>
				<button
					type="button"
					className="btn btn-secondary"
					onClick={() => onToggleProvince(focused.id)}
				>
					{selectedIds.includes(focused.id)
						? isVi
							? "Bỏ chọn để so sánh"
							: "Remove from comparison"
						: isVi
							? "Chọn để so sánh"
							: "Select for comparison"}
				</button>
				<button type="button" className="btn btn-secondary" onClick={openChat}>
					{isVi
						? "Phân tích chiến lược STP bằng Trợ lý AI"
						: "Analyze STP strategy with AI"}
				</button>
			</div>
		</section>
	);
}
