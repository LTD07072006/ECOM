"use client";

import "../../../app/styles/hue-coordinates.css";
import { useId, useState } from "react";
import type { Locale } from "../../../lib/i18n/locale";
import {
	formatDms,
	formatGeoJson,
	formatLatLng,
	nudgeCoordinates,
	parseCoordinates,
} from "../coordinates";
import type { Data } from "../model";
import type { Coordinates } from "../points";
import {
	formatPointDD,
	formatPointDDCompact,
	formatPointDMS,
	formatPointGeoJson,
	formatPointLatLngDot,
	formatPointUTM,
	formatPointUTM48N,
	formatPointWGS84,
	pointGeography,
	pointGeographyText,
	wardText,
} from "./point-readout";

const defaultSteps = [5, 20, 50, 100] as const;

type ReadoutCopy = {
	copyGroup: string;
	copyMenuLabel: string;
	copyLatLngDot: string;
	copyLatLngDotShort: string;
	copyAction: string;
	ddDotLabel: string;
	utmZoneLabel: string;
	geoJsonLabel: string;
	copyFormat: (label: string) => string;
	copied: (label: string) => string;
	copyFailed: string;
	finetuneGroup: string;
	stepGroup: string;
	stepLabel: (meters: number) => string;
	nudgeNorth: (meters: number) => string;
	nudgeSouth: (meters: number) => string;
	nudgeWest: (meters: number) => string;
	nudgeEast: (meters: number) => string;
	inputLabel: string;
	inputPlaceholder: string;
	apply: string;
	invalidInput: string;
};

const readoutCopy: Record<Locale, ReadoutCopy> = {
	vi: {
		copyGroup: "Sao chép tọa độ điểm",
		copyMenuLabel: "Sao chép tọa độ",
		copyLatLngDot: "Sao chép cặp vĩ độ, kinh độ dùng dấu chấm thập phân",
		copyLatLngDotShort: "Sao chép lat, lon",
		copyAction: "Sao chép",
		ddDotLabel: "DD (chấm thập phân)",
		utmZoneLabel: "UTM 48N (WGS84)",
		geoJsonLabel: "GeoJSON [lon, lat]",
		copyFormat: (label) => `Sao chép ${label}`,
		copied: (label) => `Đã sao chép tọa độ (${label}).`,
		copyFailed: "Trình duyệt không cho sao chép. Chọn và sao chép tay.",
		finetuneGroup: "Tinh chỉnh tọa độ điểm",
		stepGroup: "Bước dịch chuyển (mét)",
		stepLabel: (meters) => `Bước ${meters} mét`,
		nudgeNorth: (meters) => `Dịch lên Bắc ${meters} m`,
		nudgeSouth: (meters) => `Dịch xuống Nam ${meters} m`,
		nudgeWest: (meters) => `Dịch sang Tây ${meters} m`,
		nudgeEast: (meters) => `Dịch sang Đông ${meters} m`,
		inputLabel: "Nhập tọa độ DD, DMS, UTM 48N hoặc WGS84",
		inputPlaceholder: "16.4637, 107.5909 hoặc 48N 776636 1822002",
		apply: "Áp dụng",
		invalidInput: "Tọa độ không hợp lệ. Nhập DD, DMS, UTM 48N hoặc WGS84.",
	},
	en: {
		copyGroup: "Copy point coordinates",
		copyMenuLabel: "Copy coordinates",
		copyLatLngDot: "Copy dot-decimal latitude, longitude pair",
		copyLatLngDotShort: "Copy lat, lon",
		copyAction: "Copy",
		ddDotLabel: "DD (dot-decimal)",
		utmZoneLabel: "UTM 48N (WGS84)",
		geoJsonLabel: "GeoJSON [lon, lat]",
		copyFormat: (label) => `Copy ${label}`,
		copied: (label) => `Coordinates copied (${label}).`,
		copyFailed: "The browser blocked copying. Select the values manually.",
		finetuneGroup: "Fine-tune point coordinates",
		stepGroup: "Nudge step (metres)",
		stepLabel: (meters) => `${meters} metre step`,
		nudgeNorth: (meters) => `Nudge north ${meters} m`,
		nudgeSouth: (meters) => `Nudge south ${meters} m`,
		nudgeWest: (meters) => `Nudge west ${meters} m`,
		nudgeEast: (meters) => `Nudge east ${meters} m`,
		inputLabel: "Enter DD, DMS, UTM 48N or WGS84 coordinates",
		inputPlaceholder: "16.4637, 107.5909 or 48N 776636 1822002",
		apply: "Apply",
		invalidInput: "Invalid coordinate. Enter DD, DMS, UTM 48N or WGS84.",
	},
};

export type StudyPointReadoutProps = {
	locale: Locale;
	point: Coordinates;
	data: Data;
	/** The pin letter the map draws, when the frame has more than one. */
	pin?: string;
	/** A name the page already knows, e.g. the corridor or the site. */
	place?: string;
	/** Optional callback to nudge or type-adjust the point locally on the page. */
	onChange?: (next: Coordinates) => void;
	/** Initial meter step for the fine-tune nudges (defaults to 20 m). */
	stepMeters?: number;
	/** Optional display-only decimal precision for DD readout (copy stays full precision). */
	displayPrecision?: number;
	/**
	 * Compact layout for dense map headers (e.g. `/hue/compare`):
	 * shows site name, ward, one clean DD N/E line, a direct dot-decimal
	 * `lat, lon` copy button, and a collapsible copy menu for DMS, UTM 48N,
	 * GeoJSON `[lon, lat]`, and DD dot-decimal.
	 */
	compact?: boolean;
};

/**
 * The selected point of a study screen, printed under the map it belongs to:
 * the pin letter, the published ward and its figures, then the coordinate in
 * DD, DMS, UTM 48N, and WGS84 with one-click copy controls and an optional
 * local fine-tune bar. No link, no request and no stored value leave the page.
 */
export function StudyPointReadout({
	locale,
	point,
	data,
	pin,
	place,
	onChange,
	stepMeters,
	displayPrecision,
	compact = false,
}: StudyPointReadoutProps) {
	const t = readoutCopy[locale];
	const uid = useId();
	const initialStep =
		typeof stepMeters === "number" &&
		Number.isFinite(stepMeters) &&
		stepMeters > 0
			? stepMeters
			: 20;
	const [step, setStep] = useState<number>(initialStep);
	const [draft, setDraft] = useState("");
	const [inputError, setInputError] = useState(false);
	const [copyStatus, setCopyStatus] = useState<{
		kind: "copied" | "failed";
		label?: string;
	} | null>(null);

	const geography = pointGeography(data, point);
	const ddText = formatPointDD(point);
	const ddCompactText = formatPointDDCompact(point, displayPrecision ?? 5);
	const ddDisplayText =
		typeof displayPrecision === "number" ? ddCompactText : ddText;
	const dotLatLngText = formatPointLatLngDot(point);
	const dmsText = formatPointDMS(point);
	const dmsCopyText = formatDms(point.lon, point.lat);
	const utmText = formatPointUTM(point);
	const utm48NText = formatPointUTM48N(point);
	const wgs84Text = formatPointWGS84(point);
	const geoJsonText = formatPointGeoJson(point);
	const copyItems = [
		{ label: "DD", value: formatLatLng(point.lon, point.lat, 6) },
		{ label: "DMS", value: dmsCopyText },
		{ label: "UTM", value: utmText, disabled: utmText === "—" },
		{ label: "WGS84", value: wgs84Text },
		{ label: "GeoJSON", value: formatGeoJson(point.lon, point.lat, 6) },
	] as const;

	const compactCopyItems = [
		{
			id: "dd-dot",
			label: t.ddDotLabel,
			value: dotLatLngText,
			disabled: dotLatLngText === "—",
		},
		{
			id: "dms",
			label: "DMS",
			value: dmsCopyText,
			disabled: dmsCopyText.includes("—"),
		},
		{
			id: "utm48n",
			label: t.utmZoneLabel,
			value: utm48NText,
			disabled: utm48NText === "—",
		},
		{
			id: "geojson",
			label: t.geoJsonLabel,
			value: geoJsonText,
			disabled: geoJsonText.includes("—"),
		},
	] as const;

	const steps = defaultSteps.includes(initialStep as 5 | 20 | 50 | 100)
		? [...defaultSteps]
		: [...defaultSteps, initialStep].sort((a, b) => a - b);

	async function copyValue(value: string, label: string) {
		const clipboard = navigator.clipboard;
		if (!clipboard?.writeText) {
			setCopyStatus({ kind: "failed" });
			return;
		}
		try {
			await clipboard.writeText(value);
			setCopyStatus({ kind: "copied", label });
		} catch {
			setCopyStatus({ kind: "failed" });
		}
	}

	function nudge(northMeters: number, eastMeters: number) {
		if (!onChange) return;
		const [nextLon, nextLat] = nudgeCoordinates(
			point.lon,
			point.lat,
			northMeters,
			eastMeters,
		);
		setInputError(false);
		onChange({ lon: nextLon, lat: nextLat });
	}

	function applyDraft() {
		if (!onChange) return;
		const parsed = parseCoordinates(draft);
		if (!parsed) {
			setInputError(true);
			return;
		}
		const [lon, lat] = parsed;
		setInputError(false);
		setDraft("");
		onChange({ lon, lat });
	}

	return (
		<div
			className={compact ? "study-point study-point--compact" : "study-point"}
			data-compact={compact ? "true" : undefined}
		>
			{pin ? (
				<span className="study-point-pin" aria-hidden="true">
					{pin}
				</span>
			) : null}
			<span className="study-point-geo">
				{place ? `${place} · ` : ""}
				{compact
					? wardText(locale, geography)
					: pointGeographyText(locale, geography)}
			</span>
			{compact ? (
				<>
					<span className="study-point-dd" title={dotLatLngText}>
						{ddCompactText}
					</span>
					<div
						className="study-point-compact-actions"
						style={{
							display: "flex",
							flexWrap: "wrap",
							alignItems: "center",
							gap: "0.35rem",
							minInlineSize: 0,
						}}
					>
						<button
							type="button"
							className="study-point-copy study-point-copy-direct"
							disabled={dotLatLngText === "—"}
							aria-label={t.copyLatLngDot}
							data-copy-format="dd-dot"
							onClick={() => void copyValue(dotLatLngText, t.ddDotLabel)}
						>
							{t.copyLatLngDotShort}
						</button>
						<details
							className="study-point-copy-menu"
							style={{ position: "relative", minInlineSize: 0 }}
						>
							<summary
								className="study-point-copy study-point-copy-trigger"
								style={{
									listStyle: "none",
									display: "inline-flex",
									alignItems: "center",
								}}
							>
								{t.copyMenuLabel}
							</summary>
							<div
								className="study-point-copy-popover"
								role="group"
								aria-label={t.copyGroup}
								style={{
									marginBlockStart: "0.35rem",
									padding: "0.45rem 0.55rem",
									border: "1px solid var(--lane-rule-strong, #cbd5e1)",
									borderRadius: "8px",
									background: "var(--lane-card, #ffffff)",
									display: "grid",
									gap: "0.3rem",
									minInlineSize: 0,
									maxInlineSize: "100%",
								}}
							>
								{compactCopyItems.map((item) => (
									<div
										key={item.id}
										className="study-point-copy-row"
										style={{
											display: "flex",
											flexWrap: "wrap",
											alignItems: "center",
											justifyContent: "space-between",
											gap: "0.25rem 0.5rem",
											minInlineSize: 0,
										}}
									>
										<span
											className="study-point-copy-label"
											style={{
												fontSize: "0.6875rem",
												fontWeight: 600,
												color: "var(--lane-ink-3, #475569)",
											}}
										>
											{item.label}
										</span>
										<code
											className="study-point-copy-value"
											style={{
												fontFamily:
													"var(--font-mono, ui-monospace, SFMono-Regular, monospace)",
												fontSize: "0.6875rem",
												overflowWrap: "anywhere",
												userSelect: "all",
											}}
										>
											{item.value}
										</code>
										<button
											type="button"
											className="study-point-copy"
											disabled={item.disabled}
											data-copy-format={item.id}
											aria-label={t.copyFormat(item.label)}
											onClick={() => void copyValue(item.value, item.label)}
										>
											{t.copyAction}
										</button>
									</div>
								))}
							</div>
						</details>
					</div>
				</>
			) : (
				<>
					<span className="study-point-dd" title={dotLatLngText}>
						{ddDisplayText}
					</span>
					<span className="study-point-dms">{dmsText}</span>
					<span className="study-point-utm">{utmText}</span>
					<span className="study-point-wgs84">{wgs84Text}</span>
					<div
						className="study-point-copies"
						role="group"
						aria-label={t.copyGroup}
					>
						{copyItems.map((item) => (
							<button
								key={item.label}
								type="button"
								className="study-point-copy"
								disabled={"disabled" in item ? item.disabled : false}
								aria-label={t.copyFormat(item.label)}
								onClick={() => void copyValue(item.value, item.label)}
							>
								{item.label}
							</button>
						))}
					</div>
				</>
			)}
			{onChange ? (
				<div
					className="study-point-finetune"
					role="group"
					aria-label={t.finetuneGroup}
				>
					<div
						className="study-point-steps"
						role="group"
						aria-label={t.stepGroup}
					>
						{steps.map((meters) => (
							<button
								key={meters}
								type="button"
								className="study-point-step"
								aria-pressed={step === meters}
								aria-label={t.stepLabel(meters)}
								onClick={() => setStep(meters)}
							>
								{meters}m
							</button>
						))}
					</div>
					<div className="study-point-nudges">
						<button
							type="button"
							className="study-point-nudge"
							aria-label={t.nudgeNorth(step)}
							onClick={() => nudge(step, 0)}
						>
							N
						</button>
						<button
							type="button"
							className="study-point-nudge"
							aria-label={t.nudgeSouth(step)}
							onClick={() => nudge(-step, 0)}
						>
							S
						</button>
						<button
							type="button"
							className="study-point-nudge"
							aria-label={t.nudgeWest(step)}
							onClick={() => nudge(0, -step)}
						>
							W
						</button>
						<button
							type="button"
							className="study-point-nudge"
							aria-label={t.nudgeEast(step)}
							onClick={() => nudge(0, step)}
						>
							E
						</button>
					</div>
					<form
						className="study-point-input-form"
						onSubmit={(event) => {
							event.preventDefault();
							applyDraft();
						}}
					>
						<label className="hue-search-sr" htmlFor={`${uid}-coord-input`}>
							{t.inputLabel}
						</label>
						<input
							id={`${uid}-coord-input`}
							type="text"
							className="study-point-input"
							value={draft}
							placeholder={t.inputPlaceholder}
							aria-invalid={inputError || undefined}
							onChange={(event) => {
								setDraft(event.target.value);
								if (inputError) setInputError(false);
							}}
						/>
						<button type="submit" className="study-point-apply">
							{t.apply}
						</button>
					</form>
					{inputError ? (
						<span className="study-point-error" role="alert">
							{t.invalidInput}
						</span>
					) : null}
				</div>
			) : null}
			<span className="study-point-status" role="status">
				{copyStatus?.kind === "copied" && copyStatus.label
					? t.copied(copyStatus.label)
					: copyStatus?.kind === "failed"
						? t.copyFailed
						: ""}
			</span>
		</div>
	);
}
