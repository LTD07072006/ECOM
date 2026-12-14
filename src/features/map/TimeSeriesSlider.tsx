"use client";

import type { Locale } from "../../lib/i18n/locale";
import type { ResolvedTimeSeriesLayer, TimeSeriesYear } from "./time-series";

export function TimeSeriesSlider({
	years,
	onChangeYear,
	playing,
	onTogglePlay,
	resolved,
	locale,
	disabled = false,
}: {
	years: readonly TimeSeriesYear[];
	onChangeYear: (year: TimeSeriesYear) => void;
	playing: boolean;
	onTogglePlay: () => void;
	resolved: ResolvedTimeSeriesLayer;
	locale: Locale;
	disabled?: boolean;
}) {
	const isVi = locale === "vi";
	const selectedYear = resolved.year;
	if (years.length < 2)
		return (
			<div className="timeseries-bar">
				{isVi
					? `Chỉ có dữ liệu ${resolved.layer.period}`
					: `Data available only for ${resolved.layer.period}`}
			</div>
		);
	const originLabel =
		resolved.dataOrigin === "projection"
			? null
			: resolved.dataOrigin === "half-year"
				? isVi
					? "6 tháng đầu năm"
					: "First half"
				: resolved.dataOrigin === "backcast"
					? isVi
						? "Ước tính hồi tố"
						: "Backcast"
					: isVi
						? "Chính thức"
						: "Published";

	const delta = resolved?.deltaFrom2025Pct ?? null;
	const deltaBadge =
		delta !== null && selectedYear !== 2025
			? `${delta > 0 ? "+" : ""}${delta.toLocaleString(isVi ? "vi-VN" : "en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}% ${isVi ? "so với 2025" : "vs 2025"}`
			: null;

	return (
		<section
			className="timeseries-bar"
			aria-label={isVi ? "Dòng thời gian chỉ tiêu" : "Indicator time-series"}
		>
			<div className="timeseries-head">
				<div className="timeseries-title-group">
					<strong>
						{isVi ? "Biến động theo năm" : "Time-series"} · {selectedYear}
					</strong>
					{originLabel && (
						<span
							className={`timeseries-origin-badge ${resolved.dataOrigin === "backcast" ? "is-backcast" : "is-published"}`}
						>
							{originLabel}
						</span>
					)}
					{deltaBadge && (
						<span className="timeseries-delta-pill">{deltaBadge}</span>
					)}
				</div>
				<div className="timeseries-controls">
					<button
						type="button"
						className="timeseries-play-btn"
						aria-pressed={playing}
						disabled={disabled}
						onClick={onTogglePlay}
					>
						{playing
							? isVi
								? "Tạm dừng"
								: "Pause"
							: isVi
								? `Chạy ${years[0]}→${years.at(-1)}`
								: "Play"}
					</button>
					<div
						className="timeseries-ticks"
						role="group"
						aria-label={isVi ? "Chọn năm" : "Select year"}
					>
						{years.map((year) => (
							<button
								key={year}
								type="button"
								className={`timeseries-tick${selectedYear === year ? " is-active" : ""}`}
								aria-pressed={selectedYear === year}
								disabled={disabled}
								onClick={() => onChangeYear(year)}
							>
								{year}
							</button>
						))}
					</div>
				</div>
			</div>
			<span className="timeseries-note">
				{isVi ? resolved.noteVi : resolved.noteEn}
			</span>
		</section>
	);
}
