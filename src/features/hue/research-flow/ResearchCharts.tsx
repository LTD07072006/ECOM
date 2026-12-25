/**
 * Hue Market Research — Phase 1 (P1): Dependency-free, CSP-safe SVG charts.
 *
 * Exports:
 * - WtpDemandCurveChart
 * - VanWestendorpChart
 * - CompetitorPositioningChart
 */

import type { PositioningScatterData } from "./competitor-matrix";
import type {
	VanWestendorpResult,
	WtpDemandCurveResult,
} from "./customer-analytics";
import type { CompetitorPriceTier } from "./surveys";
import type { Locale } from "./types";

/* ----------------------------------------------------------------- helpers */

function formatVndCompact(value: number, locale: Locale): string {
	if (!Number.isFinite(value)) return "—";
	if (Math.abs(value) >= 1_000_000) {
		const m = value / 1_000_000;
		const text = Number.isInteger(m) ? String(m) : m.toFixed(1);
		return locale === "en" ? `${text}M` : `${text}tr`;
	}
	if (Math.abs(value) >= 1_000) {
		return `${Math.round(value / 1_000)}k`;
	}
	return String(Math.round(value));
}

function formatVndFull(value: number, locale: Locale): string {
	if (!Number.isFinite(value)) return "—";
	return `${new Intl.NumberFormat(locale === "en" ? "en-US" : "vi-VN").format(Math.round(value))} ${locale === "en" ? "VND" : "đ"}`;
}

function buildPolylinePath(
	coords: readonly { x: number; y: number }[],
): string {
	if (coords.length === 0) return "";
	return coords
		.map(
			(pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`,
		)
		.join(" ");
}

const TIER_COLORS: Record<CompetitorPriceTier, string> = {
	budget: "#0f766e",
	mid: "#2563eb",
	specialty: "#9333ea",
	premium: "#b45309",
};

const TIER_LABELS: Record<CompetitorPriceTier, { vi: string; en: string }> = {
	budget: { vi: "Bình dân", en: "Budget" },
	mid: { vi: "Trung cấp", en: "Mid-range" },
	specialty: { vi: "Đặc sản / Specialty", en: "Specialty" },
	premium: { vi: "Cao cấp", en: "Premium" },
};

/* ----------------------------------------------------- WTP Demand Curve */

export type WtpDemandCurveChartProps = {
	data: WtpDemandCurveResult;
	locale?: Locale;
	className?: string;
};

export function WtpDemandCurveChart({
	data,
	locale = "vi",
	className = "",
}: WtpDemandCurveChartProps) {
	const isEn = locale === "en";
	const title = isEn ? "WTP Demand Curve" : "Đường cầu mức sẵn sàng chi trả";

	if (data.status === "empty") {
		return (
			<div
				className={`rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-4 text-sm text-slate-600 ${className}`}
			>
				<p className="font-medium text-slate-800">{title}</p>
				<p className="mt-1">
					{isEn
						? "No willingness-to-pay responses recorded yet."
						: "Chưa có dữ liệu mức sẵn sàng chi trả (WTP)."}
				</p>
			</div>
		);
	}

	if (data.status === "insufficient_sample" || data.points.length === 0) {
		return (
			<div
				className={`rounded-lg border border-dashed border-amber-300 bg-amber-50/60 p-4 text-sm text-amber-900 ${className}`}
			>
				<p className="font-medium">{title}</p>
				<p className="mt-1" style={{ fontVariantNumeric: "tabular-nums" }}>
					{isEn
						? `Insufficient sample (${data.responderCount}/${data.minSample}). Collect more WTP answers before plotting.`
						: `Chưa đủ mẫu (${data.responderCount}/${data.minSample}). Thu thập thêm câu trả lời WTP để hiển thị biểu đồ.`}
				</p>
			</div>
		);
	}

	const width = 560;
	const height = 240;
	const pad = { top: 20, right: 24, bottom: 40, left: 48 };
	const innerW = width - pad.left - pad.right;
	const innerH = height - pad.top - pad.bottom;

	const prices = data.points.map((p) => p.priceVnd);
	const minX = Math.min(...prices);
	const maxX = Math.max(...prices);
	const spanX = maxX > minX ? maxX - minX : 1;

	const xOf = (price: number) =>
		maxX > minX
			? pad.left + ((price - minX) / spanX) * innerW
			: pad.left + innerW / 2;
	const yOf = (pct: number) => pad.top + ((100 - pct) / 100) * innerH;

	const coords = data.points.map((p) => ({
		x: xOf(p.priceVnd),
		y: yOf(p.sharePct),
		point: p,
	}));
	const pathD = buildPolylinePath(coords);
	const peak = data.peakRevenuePoint;

	const ariaLabel = isEn
		? `${title} based on ${data.responderCount} respondents. Median WTP ${data.medianWtpVnd !== null ? formatVndFull(data.medianWtpVnd, locale) : "N/A"}.`
		: `${title} từ ${data.responderCount} phiếu. Trung vị WTP ${data.medianWtpVnd !== null ? formatVndFull(data.medianWtpVnd, locale) : "chưa có"}.`;

	return (
		<div
			className={`rounded-lg border border-slate-200 bg-white p-3 ${className}`}
		>
			<div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
				<h4 className="text-sm font-semibold text-slate-900">{title}</h4>
				<span
					className="text-xs text-slate-600"
					style={{ fontVariantNumeric: "tabular-nums" }}
				>
					{isEn
						? `n = ${data.responderCount}`
						: `n = ${data.responderCount} phiếu`}
					{data.medianWtpVnd !== null
						? ` · ${isEn ? "Median" : "Trung vị"}: ${formatVndFull(data.medianWtpVnd, locale)}`
						: ""}
				</span>
			</div>

			<svg
				role="img"
				aria-label={ariaLabel}
				viewBox={`0 0 ${width} ${height}`}
				className="h-auto w-full"
				style={{ fontVariantNumeric: "tabular-nums" }}
			>
				{[0, 25, 50, 75, 100].map((tick) => {
					const y = yOf(tick);
					return (
						<g key={tick}>
							<line
								x1={pad.left}
								y1={y}
								x2={width - pad.right}
								y2={y}
								stroke="#e2e8f0"
								strokeWidth={1}
							/>
							<text
								x={pad.left - 8}
								y={y + 4}
								textAnchor="end"
								fontSize={10}
								fill="#64748b"
							>
								{tick}%
							</text>
						</g>
					);
				})}

				<path
					d={pathD}
					fill="none"
					stroke="#0f766e"
					strokeWidth={2.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>

				{coords.map(({ x, y, point }) => {
					const isPeak = peak !== null && point.priceVnd === peak.priceVnd;
					return (
						<g key={point.priceVnd}>
							<circle
								cx={x}
								cy={y}
								r={isPeak ? 5 : 3.5}
								fill={isPeak ? "#b45309" : "#0f766e"}
								stroke="#ffffff"
								strokeWidth={1.5}
							/>
							<title>
								{`${formatVndFull(point.priceVnd, locale)}: ${point.sharePct.toFixed(0)}% (${point.willingCount}/${data.responderCount})`}
							</title>
						</g>
					);
				})}

				{peak ? (
					<g>
						<line
							x1={xOf(peak.priceVnd)}
							y1={pad.top}
							x2={xOf(peak.priceVnd)}
							y2={height - pad.bottom}
							stroke="#b45309"
							strokeDasharray="4 3"
							strokeWidth={1}
						/>
						<text
							x={xOf(peak.priceVnd)}
							y={pad.top - 6}
							textAnchor="middle"
							fontSize={10}
							fontWeight={600}
							fill="#92400e"
						>
							{isEn
								? `Peak rev: ${formatVndCompact(peak.priceVnd, locale)}`
								: `Đỉnh doanh thu: ${formatVndCompact(peak.priceVnd, locale)}`}
						</text>
					</g>
				) : null}

				<text
					x={pad.left}
					y={height - 16}
					textAnchor="start"
					fontSize={10}
					fill="#64748b"
				>
					{formatVndCompact(minX, locale)}
				</text>
				{maxX > minX ? (
					<text
						x={width - pad.right}
						y={height - 16}
						textAnchor="end"
						fontSize={10}
						fill="#64748b"
					>
						{formatVndCompact(maxX, locale)}
					</text>
				) : null}
				<text
					x={pad.left + innerW / 2}
					y={height - 4}
					textAnchor="middle"
					fontSize={10}
					fill="#475569"
				>
					{isEn ? "Price (VND)" : "Mức giá (VND)"}
				</text>
			</svg>
		</div>
	);
}

/* ----------------------------------------------------- Van Westendorp PSM */

export type VanWestendorpChartProps = {
	data: VanWestendorpResult;
	locale?: Locale;
	className?: string;
};

export function VanWestendorpChart({
	data,
	locale = "vi",
	className = "",
}: VanWestendorpChartProps) {
	const isEn = locale === "en";
	const title = isEn
		? "Van Westendorp Price Sensitivity (PSM)"
		: "Biểu đồ độ nhạy giá Van Westendorp (PSM)";

	if (data.status === "empty") {
		return (
			<div
				className={`rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-4 text-sm text-slate-600 ${className}`}
			>
				<p className="font-medium text-slate-800">{title}</p>
				<p className="mt-1">
					{isEn
						? "No complete 4-price PSM responses recorded yet."
						: "Chưa có phiếu điền đủ 4 mức giá PSM."}
				</p>
			</div>
		);
	}

	if (data.status === "insufficient_sample" || data.points.length === 0) {
		return (
			<div
				className={`rounded-lg border border-dashed border-amber-300 bg-amber-50/60 p-4 text-sm text-amber-900 ${className}`}
			>
				<p className="font-medium">{title}</p>
				<p className="mt-1" style={{ fontVariantNumeric: "tabular-nums" }}>
					{isEn
						? `Insufficient PSM sample (${data.responderCount}/${data.minSample}).`
						: `Chưa đủ mẫu PSM (${data.responderCount}/${data.minSample}).`}
				</p>
			</div>
		);
	}

	const width = 560;
	const height = 250;
	const pad = { top: 22, right: 24, bottom: 42, left: 48 };
	const innerW = width - pad.left - pad.right;
	const innerH = height - pad.top - pad.bottom;

	const prices = data.points.map((p) => p.priceVnd);
	const minX = Math.min(...prices);
	const maxX = Math.max(...prices);
	const spanX = maxX > minX ? maxX - minX : 1;

	const xOf = (price: number) =>
		maxX > minX
			? pad.left + ((price - minX) / spanX) * innerW
			: pad.left + innerW / 2;
	const yOf = (pct: number) => pad.top + ((100 - pct) / 100) * innerH;

	const series = [
		{
			key: "tooCheap",
			label: isEn ? "Too cheap" : "Quá rẻ",
			color: "#2563eb",
			path: buildPolylinePath(
				data.points.map((p) => ({ x: xOf(p.priceVnd), y: yOf(p.tooCheapPct) })),
			),
		},
		{
			key: "bargain",
			label: isEn ? "Bargain / cheap" : "Hợp lý / hời",
			color: "#059669",
			path: buildPolylinePath(
				data.points.map((p) => ({ x: xOf(p.priceVnd), y: yOf(p.bargainPct) })),
			),
		},
		{
			key: "expensive",
			label: isEn ? "Expensive" : "Bắt đầu đắt",
			color: "#d97706",
			path: buildPolylinePath(
				data.points.map((p) => ({
					x: xOf(p.priceVnd),
					y: yOf(p.expensivePct),
				})),
			),
		},
		{
			key: "tooExpensive",
			label: isEn ? "Too expensive" : "Quá đắt",
			color: "#dc2626",
			path: buildPolylinePath(
				data.points.map((p) => ({
					x: xOf(p.priceVnd),
					y: yOf(p.tooExpensivePct),
				})),
			),
		},
	];

	const ariaLabel = isEn
		? `${title} based on ${data.responderCount} respondents. Acceptable range ${
				data.acceptableRangeVnd
					? `${formatVndFull(data.acceptableRangeVnd[0], locale)} to ${formatVndFull(data.acceptableRangeVnd[1], locale)}`
					: "not established"
			}.`
		: `${title} từ ${data.responderCount} phiếu. Khoảng giá chấp nhận được ${
				data.acceptableRangeVnd
					? `${formatVndFull(data.acceptableRangeVnd[0], locale)} đến ${formatVndFull(data.acceptableRangeVnd[1], locale)}`
					: "chưa xác định"
			}.`;

	return (
		<div
			className={`rounded-lg border border-slate-200 bg-white p-3 ${className}`}
		>
			<div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
				<h4 className="text-sm font-semibold text-slate-900">{title}</h4>
				<span
					className="text-xs text-slate-600"
					style={{ fontVariantNumeric: "tabular-nums" }}
				>
					{isEn
						? `n = ${data.responderCount}`
						: `n = ${data.responderCount} phiếu`}
					{data.exploratoryWarning
						? isEn
							? " · Exploratory (<100)"
							: " · Thăm dò (<100)"
						: ""}
				</span>
			</div>

			<svg
				role="img"
				aria-label={ariaLabel}
				viewBox={`0 0 ${width} ${height}`}
				className="h-auto w-full"
				style={{ fontVariantNumeric: "tabular-nums" }}
			>
				{data.acceptableRangeVnd ? (
					<rect
						x={xOf(data.acceptableRangeVnd[0])}
						y={pad.top}
						width={Math.max(
							2,
							xOf(data.acceptableRangeVnd[1]) - xOf(data.acceptableRangeVnd[0]),
						)}
						height={innerH}
						fill="#ecfdf5"
					/>
				) : null}

				{[0, 25, 50, 75, 100].map((tick) => {
					const y = yOf(tick);
					return (
						<g key={tick}>
							<line
								x1={pad.left}
								y1={y}
								x2={width - pad.right}
								y2={y}
								stroke="#e2e8f0"
								strokeWidth={1}
							/>
							<text
								x={pad.left - 8}
								y={y + 4}
								textAnchor="end"
								fontSize={10}
								fill="#64748b"
							>
								{tick}%
							</text>
						</g>
					);
				})}

				{series.map((s) => (
					<path
						key={s.key}
						d={s.path}
						fill="none"
						stroke={s.color}
						strokeWidth={2}
						strokeLinejoin="round"
					/>
				))}

				{data.oppVnd !== null ? (
					<g>
						<line
							x1={xOf(data.oppVnd)}
							y1={pad.top}
							x2={xOf(data.oppVnd)}
							y2={height - pad.bottom}
							stroke="#334155"
							strokeDasharray="3 3"
							strokeWidth={1}
						/>
						<text
							x={xOf(data.oppVnd)}
							y={pad.top - 6}
							textAnchor="middle"
							fontSize={10}
							fontWeight={600}
							fill="#334155"
						>
							OPP {formatVndCompact(data.oppVnd, locale)}
						</text>
					</g>
				) : null}

				<text
					x={pad.left}
					y={height - 16}
					textAnchor="start"
					fontSize={10}
					fill="#64748b"
				>
					{formatVndCompact(minX, locale)}
				</text>
				{maxX > minX ? (
					<text
						x={width - pad.right}
						y={height - 16}
						textAnchor="end"
						fontSize={10}
						fill="#64748b"
					>
						{formatVndCompact(maxX, locale)}
					</text>
				) : null}
				<text
					x={pad.left + innerW / 2}
					y={height - 4}
					textAnchor="middle"
					fontSize={10}
					fill="#475569"
				>
					{isEn ? "Price (VND)" : "Mức giá (VND)"}
				</text>
			</svg>

			<div
				className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700"
				style={{ fontVariantNumeric: "tabular-nums" }}
			>
				{series.map((s) => (
					<span key={s.key} className="inline-flex items-center gap-1.5">
						<span
							className="inline-block h-2 w-2 rounded-full"
							style={{ backgroundColor: s.color }}
						/>
						{s.label}
					</span>
				))}
			</div>

			{data.acceptableRangeVnd ? (
				<p
					className="mt-1.5 text-xs text-slate-600"
					style={{ fontVariantNumeric: "tabular-nums" }}
				>
					{isEn ? "Acceptable range (PMC–PME):" : "Khoảng chấp nhận (PMC–PME):"}{" "}
					<strong>
						{formatVndFull(data.acceptableRangeVnd[0], locale)} –{" "}
						{formatVndFull(data.acceptableRangeVnd[1], locale)}
					</strong>
				</p>
			) : null}
		</div>
	);
}

/* ------------------------------------------- Competitor Positioning Chart */

export type CompetitorPositioningChartProps = {
	data: PositioningScatterData;
	locale?: Locale;
	className?: string;
};

export function CompetitorPositioningChart({
	data,
	locale = "vi",
	className = "",
}: CompetitorPositioningChartProps) {
	const isEn = locale === "en";
	const title = isEn ? "Competitor Positioning Map" : "Biểu đồ định vị đối thủ";

	if (data.points.length === 0) {
		return (
			<div
				className={`rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-4 text-sm text-slate-600 ${className}`}
			>
				<p className="font-medium text-slate-800">{title}</p>
				<p className="mt-1">
					{isEn
						? `No competitors have both price and ${data.xAxis === "distanceM" ? "distance" : "rating"} data yet.`
						: `Chưa có đối thủ đủ cả giá và ${data.xAxis === "distanceM" ? "khoảng cách" : "điểm đánh giá"}.`}
				</p>
			</div>
		);
	}

	const width = 560;
	const height = 260;
	const pad = { top: 24, right: 28, bottom: 42, left: 56 };
	const innerW = width - pad.left - pad.right;
	const innerH = height - pad.top - pad.bottom;

	const rawXMin = data.xMin ?? 0;
	const rawXMax = data.xMax ?? 1;
	const xMin = data.xAxis === "ratingScore" ? Math.max(0, rawXMin - 0.3) : 0;
	const xMax =
		rawXMax > xMin
			? data.xAxis === "ratingScore"
				? rawXMax + 0.3
				: rawXMax * 1.1
			: xMin + 1;

	const ys = data.points.map((p) => p.y);
	if (data.targetPriceVnd !== null) ys.push(data.targetPriceVnd);
	const rawYMin = Math.min(...ys);
	const rawYMax = Math.max(...ys);
	const yPad = Math.max(1_000, (rawYMax - rawYMin) * 0.15);
	const yMin = Math.max(0, rawYMin - yPad);
	const yMax = rawYMax + yPad;

	const xOf = (x: number) => pad.left + ((x - xMin) / (xMax - xMin)) * innerW;
	const yOf = (y: number) =>
		pad.top + ((yMax - y) / Math.max(1, yMax - yMin)) * innerH;

	const ariaLabel = isEn
		? `${title} plotting ${data.points.length} competitors by ${data.xAxis === "distanceM" ? "distance in meters" : "rating score"} versus typical price.`
		: `${title} thể hiện ${data.points.length} đối thủ theo ${data.xAxis === "distanceM" ? "khoảng cách (m)" : "điểm đánh giá"} và mức giá điển hình.`;

	return (
		<div
			className={`rounded-lg border border-slate-200 bg-white p-3 ${className}`}
		>
			<div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
				<h4 className="text-sm font-semibold text-slate-900">{title}</h4>
				<span
					className="text-xs text-slate-600"
					style={{ fontVariantNumeric: "tabular-nums" }}
				>
					{isEn
						? `${data.points.length} shown`
						: `${data.points.length} đối thủ`}
					{data.excludedCount > 0
						? isEn
							? ` · ${data.excludedCount} omitted`
							: ` · ${data.excludedCount} thiếu dữ liệu / đã đóng`
						: ""}
				</span>
			</div>

			<svg
				role="img"
				aria-label={ariaLabel}
				viewBox={`0 0 ${width} ${height}`}
				className="h-auto w-full"
				style={{ fontVariantNumeric: "tabular-nums" }}
			>
				{[0, 0.25, 0.5, 0.75, 1].map((t) => {
					const yVal = yMin + (yMax - yMin) * t;
					const y = yOf(yVal);
					return (
						<g key={t}>
							<line
								x1={pad.left}
								y1={y}
								x2={width - pad.right}
								y2={y}
								stroke="#e2e8f0"
								strokeWidth={1}
							/>
							<text
								x={pad.left - 8}
								y={y + 4}
								textAnchor="end"
								fontSize={10}
								fill="#64748b"
							>
								{formatVndCompact(yVal, locale)}
							</text>
						</g>
					);
				})}

				{data.targetPriceVnd !== null ? (
					<g>
						<line
							x1={pad.left}
							y1={yOf(data.targetPriceVnd)}
							x2={width - pad.right}
							y2={yOf(data.targetPriceVnd)}
							stroke="#b45309"
							strokeDasharray="5 3"
							strokeWidth={1.5}
						/>
						<text
							x={width - pad.right}
							y={yOf(data.targetPriceVnd) - 5}
							textAnchor="end"
							fontSize={10}
							fontWeight={600}
							fill="#92400e"
						>
							{isEn
								? `Target: ${formatVndCompact(data.targetPriceVnd, locale)}`
								: `Mục tiêu: ${formatVndCompact(data.targetPriceVnd, locale)}`}
						</text>
					</g>
				) : null}

				{data.points.map((pt) => {
					const cx = xOf(pt.x);
					const cy = yOf(pt.y);
					const color = TIER_COLORS[pt.priceTier];
					const r =
						pt.reviewCount !== null && pt.reviewCount > 0
							? Math.min(10, 4 + Math.log10(pt.reviewCount + 1) * 2)
							: 5;
					return (
						<g key={pt.id}>
							<circle
								cx={cx}
								cy={cy}
								r={r}
								fill={color}
								fillOpacity={0.82}
								stroke="#ffffff"
								strokeWidth={1.5}
							/>
							<title>
								{`${pt.shopName}: ${formatVndFull(pt.y, locale)} · ${
									data.xAxis === "distanceM"
										? `${Math.round(pt.x)}m`
										: pt.x.toFixed(1)
								}`}
							</title>
						</g>
					);
				})}

				<text
					x={pad.left}
					y={height - 16}
					textAnchor="start"
					fontSize={10}
					fill="#64748b"
				>
					{data.xAxis === "distanceM"
						? `${Math.round(xMin)}m`
						: xMin.toFixed(1)}
				</text>
				<text
					x={width - pad.right}
					y={height - 16}
					textAnchor="end"
					fontSize={10}
					fill="#64748b"
				>
					{data.xAxis === "distanceM"
						? `${Math.round(xMax)}m`
						: xMax.toFixed(1)}
				</text>
				<text
					x={pad.left + innerW / 2}
					y={height - 4}
					textAnchor="middle"
					fontSize={10}
					fill="#475569"
				>
					{data.xAxis === "distanceM"
						? isEn
							? "Distance from site (m)"
							: "Khoảng cách từ điểm xét (m)"
						: isEn
							? "Rating score"
							: "Điểm đánh giá"}
				</text>
			</svg>

			<div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
				{(Object.keys(TIER_COLORS) as CompetitorPriceTier[]).map((tier) => (
					<span key={tier} className="inline-flex items-center gap-1.5">
						<span
							className="inline-block h-2 w-2 rounded-full"
							style={{ backgroundColor: TIER_COLORS[tier] }}
						/>
						{TIER_LABELS[tier][locale]}
					</span>
				))}
			</div>
		</div>
	);
}
