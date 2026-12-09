"use client";

import type { Locale } from "../../lib/i18n/locale";
import {
	type ResolvedTimeSeriesLayer,
	TIME_SERIES_YEARS,
	type TimeSeriesYear,
} from "./time-series";

export function TimeSeriesSlider({
	selectedYear,
	onChangeYear,
	playing,
	onTogglePlay,
	resolved,
	locale,
	disabled = false,
}: {
	selectedYear: TimeSeriesYear;
	onChangeYear: (year: TimeSeriesYear) => void;
	playing: boolean;
	onTogglePlay: () => void;
	resolved: ResolvedTimeSeriesLayer | null;
	locale: Locale;
	disabled?: boolean;
}) {
	const isVi = locale === "vi";
	const originLabel =
		resolved?.dataOrigin === "backcast"
			? isVi
				? "Ước tính hồi tố"
				: "Backcast"
			: isVi
				? "Chính thức"
				: "Published";

	const delta = resolved?.deltaFrom2025Pct ?? null;
	const deltaBadge =
		delta !== null && selectedYear !== 2025
			? `${delta > 0 ? "+" : ""}${delta.toFixed(1)}% ${isVi ? "so với 2025" : "vs 2025"}`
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
					<span
						className={`timeseries-origin-badge ${resolved?.dataOrigin === "backcast" ? "is-backcast" : "is-published"}`}
					>
						{originLabel}
					</span>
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
								? "Chạy 2022→2025"
								: "Play"}
					</button>
					<div
						className="timeseries-ticks"
						role="group"
						aria-label={isVi ? "Chọn năm" : "Select year"}
					>
						{TIME_SERIES_YEARS.map((year) => (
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
			<div className="timeseries-slider-row">
				<input
					type="range"
					min={2022}
					max={2025}
					step={1}
					disabled={disabled}
					value={selectedYear}
					aria-label={
						isVi ? "Thanh trượt năm 2022 đến 2025" : "Year slider 2022 to 2025"
					}
					onChange={(event) => {
						const parsed = Number(event.target.value) as TimeSeriesYear;
						if ((TIME_SERIES_YEARS as readonly number[]).includes(parsed)) {
							onChangeYear(parsed);
						}
					}}
				/>
				{resolved && (
					<span className="timeseries-note">
						{isVi ? resolved.noteVi : resolved.noteEn}
					</span>
				)}
			</div>
		</section>
	);
}
