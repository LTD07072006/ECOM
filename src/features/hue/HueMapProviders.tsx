"use client";

import "../../app/styles/hue-map-providers.css";
import { useLocale } from "../../lib/i18n/provider";
import {
	type GoogleMapType,
	googleMapsAttribution,
	googleMapTypes,
} from "./google-maps";

export type GoogleMapsStatus = "idle" | "loading" | "ready" | "failed";

export type HueMapProvidersProps = {
	/** The reader's recorded choice: off until they tick the box themselves. */
	enabled: boolean;
	mapType: GoogleMapType;
	status?: GoogleMapsStatus;
	onEnabledChange: (enabled: boolean) => void;
	onMapTypeChange: (mapType: GoogleMapType) => void;
};

const COPY = {
	vi: {
		legend: "Nền Google Maps",
		enable: "Bật nền Google Maps",
		ready: "Đã bật nền Google",
		loading: "Đang tải nền Google…",
		failed:
			"Nền Google không tải được. Bản đồ giữ WeMap hoặc MapLibre; bỏ chọn rồi chọn lại để thử lại.",
		types: "Kiểu nền Google",
		typeLabels: {
			roadmap: "Bản đồ",
			satellite: "Vệ tinh",
			hybrid: "Kết hợp",
		},
		privacy:
			"Chỉ tải sau khi bạn chọn. Khi bật, Google nhận vùng bản đồ đang xem, kể cả vị trí A/B bạn đã chọn; vị trí thiết bị không được gửi. Bỏ chọn để xoá lựa chọn và quay lại WeMap/MapLibre.",
		attribution:
			"Logo Google và dòng “Map data ©…” do chính Google vẽ nên luôn hiện trên khung.",
		terms: "Điều khoản Google Maps Platform",
	},
	en: {
		legend: "Google Maps basemap",
		enable: "Turn on the Google Maps basemap",
		ready: "Google basemap on",
		loading: "Loading the Google basemap…",
		failed:
			"The Google basemap could not load. The map keeps WeMap or MapLibre; clear the box and tick it again to retry.",
		types: "Google basemap type",
		typeLabels: {
			roadmap: "Roadmap",
			satellite: "Satellite",
			hybrid: "Hybrid",
		},
		privacy:
			"Loads only after you choose. While it is on, Google receives the area you are viewing, including any A/B site you picked; your device location is not sent. Clear the box to forget the choice and return to WeMap/MapLibre.",
		attribution:
			"Google's own logo and “Map data ©…” line are drawn by the API and always show on the frame.",
		terms: "Google Maps Platform terms",
	},
} as const;

/**
 * The opt-in Google provider control. Off is the default everywhere: no box
 * ticked means no script, no tile and no request. `hueMapProviders` is a native
 * checkbox plus a radio group, so keyboard, touch and a screen reader all work
 * without a custom widget.
 */
export function HueMapProviders({
	enabled,
	mapType,
	status = "idle",
	onEnabledChange,
	onMapTypeChange,
}: HueMapProvidersProps) {
	const locale = useLocale();
	const copy = COPY[locale];
	const message =
		status === "loading"
			? copy.loading
			: status === "failed"
				? copy.failed
				: enabled
					? copy.ready
					: null;
	return (
		<div className="hue-map-providers" data-google={enabled ? "on" : "off"}>
			<label className="hue-map-provider-enable">
				<input
					type="checkbox"
					name="hue-google-basemap"
					checked={enabled}
					onChange={(event) => onEnabledChange(event.currentTarget.checked)}
				/>
				<span>{copy.enable}</span>
			</label>
			<fieldset className="hue-map-provider-types" disabled={!enabled}>
				<legend className="hue-map-providers-legend">{copy.types}</legend>
				{googleMapTypes.map((value) => (
					<label className="hue-map-provider-type" key={value}>
						<input
							type="radio"
							name="hue-google-map-type"
							value={value}
							checked={value === mapType}
							disabled={!enabled}
							onChange={() => onMapTypeChange(value)}
						/>
						<span>{copy.typeLabels[value]}</span>
					</label>
				))}
			</fieldset>
			{message ? (
				<p className="hue-map-providers-status" role="status">
					{message}
				</p>
			) : null}
			<p className="hue-map-providers-note">{copy.privacy}</p>
			<p className="hue-map-providers-note">
				{copy.attribution}{" "}
				<a
					href={googleMapsAttribution.href}
					target="_blank"
					rel="noreferrer noopener"
				>
					{copy.terms}
				</a>
			</p>
		</div>
	);
}
