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
	formatPointDMS,
	formatPointUTM,
	formatPointWGS84,
	pointGeography,
	pointGeographyText,
} from "./point-readout";

const defaultSteps = [5, 20, 100] as const;

type ReadoutCopy = {
	copyGroup: string;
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
	const dmsText = formatPointDMS(point);
	const utmText = formatPointUTM(point);
	const wgs84Text = formatPointWGS84(point);
	const copyItems = [
		{ label: "DD", value: formatLatLng(point.lon, point.lat, 6) },
		{ label: "DMS", value: formatDms(point.lon, point.lat) },
		{ label: "UTM", value: utmText, disabled: utmText === "—" },
		{ label: "WGS84", value: wgs84Text },
		{ label: "GeoJSON", value: formatGeoJson(point.lon, point.lat, 6) },
	] as const;

	const steps = defaultSteps.includes(initialStep as 5 | 20 | 100)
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
		<div className="study-point">
			{pin ? (
				<span className="study-point-pin" aria-hidden="true">
					{pin}
				</span>
			) : null}
			<span className="study-point-geo">
				{place ? `${place} · ` : ""}
				{pointGeographyText(locale, geography)}
			</span>
			<span className="study-point-dd">{ddText}</span>
			<span className="study-point-dms">{dmsText}</span>
			<span className="study-point-utm">{utmText}</span>
			<span className="study-point-wgs84">{wgs84Text}</span>
			<div className="study-point-copies" role="group" aria-label={t.copyGroup}>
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
