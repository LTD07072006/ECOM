"use client";

import "../../app/styles/hue-map-modes.css";
import { useLocale } from "../../lib/i18n/provider";
import {
	type HueMapMode,
	hueBasemapAttributionFor,
	hueMapModes,
	vietmapBasemapAttribution,
} from "./hue-basemap";
import type { BasemapSource } from "./hue-display-policy";
import { workspaceCopy } from "./hue-workspace-copy";

/** Parent lifecycle of the proxied basemap; every state stays usable. */
export type HueBasemapStatus = "idle" | "loading" | "failed" | "unsupported";

export type HueMapModesProps = {
	mode: HueMapMode;
	local?: boolean;
	basemap?: BasemapSource;
	temporaryLightOverride?: boolean;
	localBuildings?: boolean;
	footerCredit?: boolean;
	onModeChange: (mode: HueMapMode) => void;
	/**
	 * "failed" or "unsupported" means the proxied basemap never loaded: the panel
	 * then says so and the 3D mode explains that only the local ward blocks draw.
	 */
	basemapStatus?: HueBasemapStatus;
};

const COPY = {
	vi: {
		legend: "Chế độ bản đồ",
		modes: {
			light: "WeMap sáng",
			dark: "Tối (Heatmap)",
			"3d": "Bản đồ 3D",
			minimal: "Tối giản",
		},
		hint: "Chọn nền và góc nhìn. Lớp dữ liệu, vòng bán kính và bảng không đổi. Dùng phím mũi tên để đổi chế độ.",
		loading: "Đang tải nền WeMap…",
		failed:
			"Nền WeMap chưa tải được. Bản đồ vẫn vẽ dữ liệu nội bộ; nền tối và toà nhà 3D tạm ẩn.",
		unsupported:
			"Trình duyệt này chưa mở được bản đồ WeMap. Khối phường 3D và lớp dữ liệu vẫn chạy trên dữ liệu nội bộ.",
		threeD:
			"Khối phường cao theo mật độ dân số thật; từ mức phóng z15 là toà nhà lấy từ vector WeMap.",
		threeDOffline:
			"Toà nhà 3D cần vector WeMap; khi ngoại tuyến chỉ dựng khối phường từ dữ liệu nội bộ.",
		vietmap: {
			light: "VIETMAP sáng",
			loading: "Đang tải nền VIETMAP…",
			failed:
				"Nền VIETMAP chưa tải được. Bản đồ vẫn vẽ dữ liệu nội bộ; công trình 3D từ mạng tạm ẩn.",
			unsupported:
				"Trình duyệt này chưa mở được lớp bản đồ hiện tại. Khối phường 3D và lớp dữ liệu vẫn chạy trên dữ liệu nội bộ.",
			threeD:
				"Khối phường cao theo mật độ dân số thật; trên nền VIETMAP, công trình 3D lấy từ dữ liệu nội bộ.",
			threeDOffline:
				"Khi ngoại tuyến chỉ dựng khối phường và lớp dữ liệu từ nguồn nội bộ.",
		},
	},
	en: {
		legend: "Basemap mode",
		modes: {
			light: "WeMap light",
			dark: "Dark (Heatmap)",
			"3d": "3D map",
			minimal: "Minimal",
		},
		hint: "Choose the basemap and camera. Data layers, radius rings and tables do not change. Use the arrow keys to switch mode.",
		loading: "Loading the WeMap basemap…",
		failed:
			"The WeMap basemap could not load. The map keeps drawing local data; the dark basemap and 3D buildings stay hidden.",
		unsupported:
			"This browser cannot open the WeMap map. Ward blocks and data layers still run on the local data.",
		threeD:
			"Ward blocks rise with the real population density; from zoom z15 they become WeMap buildings.",
		threeDOffline:
			"3D buildings need the WeMap vector; offline shows the local ward blocks only.",
		vietmap: {
			light: "VIETMAP light",
			loading: "Loading the VIETMAP basemap…",
			failed:
				"The VIETMAP basemap could not load. The map keeps drawing local data; remote 3D buildings stay hidden.",
			unsupported:
				"This browser cannot open the map basemap. Ward blocks and data layers still run on local data.",
			threeD:
				"Ward blocks rise with real population density; on VIETMAP, 3D buildings use local data.",
			threeDOffline: "Offline shows local ward blocks and data layers only.",
		},
	},
} as const;

/**
 * The layers switcher of §2.3: four square basemap thumbnails in the lower-left
 * corner of the map frame. Native radio inputs give arrow-key navigation and a
 * visible focus ring for free, and the same strip fits a phone frame.
 */
export function HueMapModes({
	mode,
	onModeChange,
	basemapStatus = "idle",
	local = false,
	basemap,
	temporaryLightOverride = false,
	localBuildings = false,
	footerCredit = false,
}: HueMapModesProps) {
	const locale = useLocale();
	const copy = COPY[locale];
	const isVietmap = basemap === "vietmap";
	const isLocalOnly = !isVietmap && (local || basemap === "local");
	const credit = isVietmap
		? vietmapBasemapAttribution
		: hueBasemapAttributionFor(mode);
	const degraded =
		isLocalOnly ||
		basemapStatus === "failed" ||
		basemapStatus === "unsupported";
	const status =
		basemapStatus === "loading"
			? isVietmap
				? copy.vietmap.loading
				: copy.loading
			: basemapStatus === "failed"
				? isVietmap
					? copy.vietmap.failed
					: copy.failed
				: basemapStatus === "unsupported"
					? isVietmap
						? copy.vietmap.unsupported
						: copy.unsupported
					: null;
	const note =
		mode !== "3d"
			? null
			: localBuildings
				? locale === "vi"
					? "Khối phường theo mật độ dân số. Từ z15: nhà có số tầng OSM ở trung tâm Huế, ước tính 3,2 m/tầng."
					: "Ward blocks show population density. From z15: central Huế buildings with OSM levels, estimated at 3.2 m per floor."
				: degraded
					? isVietmap
						? copy.vietmap.threeDOffline
						: copy.threeDOffline
					: isVietmap
						? copy.vietmap.threeD
						: copy.threeD;
	const overrideNote = temporaryLightOverride
		? workspaceCopy[locale].basemapMenu.temporaryLightOverride
		: null;
	return (
		<div
			className="hue-map-modes"
			data-mode={mode}
			data-basemap={basemap}
			data-basemap-status={status ? basemapStatus : undefined}
		>
			<fieldset className="hue-map-modes-list">
				<legend className="hue-map-modes-legend">{copy.legend}</legend>
				{hueMapModes.map((value) => (
					<label className="hue-map-mode" data-mode={value} key={value}>
						<input
							type="radio"
							name="hue-map-mode"
							value={value}
							checked={value === mode}
							onChange={() => onModeChange(value)}
						/>
						<span className="hue-map-mode-thumb" aria-hidden="true" />
						<span className="hue-map-mode-name">
							{value === "light"
								? isVietmap
									? copy.vietmap.light
									: isLocalOnly
										? locale === "vi"
											? "Sáng"
											: "Light"
										: copy.modes.light
								: copy.modes[value]}
						</span>
					</label>
				))}
			</fieldset>
			<p className="hue-map-modes-hint">{copy.hint}</p>
			{overrideNote ? (
				<p className="hue-map-modes-note hue-map-modes-override" role="status">
					{overrideNote}
				</p>
			) : null}
			{status ? <p className="hue-map-modes-status">{status}</p> : null}
			{note ? <p className="hue-map-modes-note">{note}</p> : null}
			{!footerCredit && !degraded && basemapStatus === "idle" && (
				<a
					className="hue-map-modes-credit"
					href={credit.href}
					target="_blank"
					rel="noreferrer noopener"
				>
					{credit[locale]}
				</a>
			)}
		</div>
	);
}
