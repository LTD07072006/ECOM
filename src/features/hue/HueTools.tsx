"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "../../app/styles/hue-tools.css";
import {
	type Coordinates,
	clearToolCollection,
	coordinateLabel,
	formatArea,
	formatDistance,
	geojsonOrderNote,
	type HueToolsProps,
	measureKm,
	parseCoordinate,
	polygonAreaKm2,
	type ScaleBar,
	scaleBar,
	screenCoordinates,
	setToolCollection,
	toolCollection,
} from "./map-tools";

const copy = {
	vi: {
		toolbar: "Công cụ bản đồ",
		fullscreen: "Toàn màn hình",
		exitFullscreen: "Thoát toàn màn hình",
		fullscreenFallback:
			"Trình duyệt không mở toàn màn hình; bản đồ được mở rộng trong trang.",
		measure: "Đo khoảng cách",
		polygon: "Vẽ vùng khảo sát",
		radius: "Bán kính",
		cancel: "Hủy công cụ",
		finish: "Hoàn tất vùng",
		hint: "Bấm lên bản đồ để thêm điểm, hoặc nhập tọa độ bên dưới. Trong bảng công cụ, phím M, D, R đổi chế độ, Esc để hủy; phím tắt không chạy khi đang gõ.",
		measureTotal: "Tổng chiều dài",
		points: "điểm",
		area: "Diện tích",
		radiusCenter: "Tâm",
		radiusValue: "Bán kính",
		cursor: "Con trỏ",
		copy: "Sao chép tọa độ",
		copied: "Đã sao chép tọa độ con trỏ.",
		copyFailed:
			"Trình duyệt chặn sao chép. Chọn dòng tọa độ bên cạnh để sao chép tay.",
		scale: "Thước tỷ lệ",
		noCursor: "Đưa con trỏ lên bản đồ để đọc tọa độ.",
		manual: "Nhập tọa độ",
		lon: "Kinh độ",
		lat: "Vĩ độ",
		add: "Thêm điểm",
		invalid: "Tọa độ không hợp lệ. Kinh độ −180…180, vĩ độ −90…90.",
		noMap: "Bản đồ chưa sẵn sàng. Bạn vẫn có thể nhập tọa độ bên dưới.",
	},
	en: {
		toolbar: "Map tools",
		fullscreen: "Fullscreen",
		exitFullscreen: "Exit fullscreen",
		fullscreenFallback:
			"This browser refused fullscreen; the map expands inside the page.",
		measure: "Measure distance",
		polygon: "Draw a survey area",
		radius: "Radius",
		cancel: "Cancel tool",
		finish: "Finish area",
		hint: "Click the map to add a point, or type coordinates below. When this panel has focus, M, D, R switch tools, Esc cancels; shortcuts never run while typing.",
		measureTotal: "Total length",
		points: "points",
		area: "Area",
		radiusCenter: "Centre",
		radiusValue: "Radius",
		cursor: "Cursor",
		copy: "Copy coordinates",
		copied: "Copied the cursor coordinates.",
		copyFailed:
			"This browser blocked copying. Select the coordinate line beside the button.",
		scale: "Scale bar",
		noCursor: "Move the pointer over the map to read coordinates.",
		manual: "Enter coordinates",
		lon: "Longitude",
		lat: "Latitude",
		add: "Add point",
		invalid: "Invalid coordinates. Longitude −180…180, latitude −90…90.",
		noMap: "The map is not ready yet. You can still enter coordinates below.",
	},
} as const;

type Mode = "idle" | "measure" | "polygon" | "radius";
type CopyState = "idle" | "copied" | "failed";
type ManualState = "idle" | "invalid";

const fallbackClass = "is-hue-tools-fullscreen";
const scaleBarMaxPx = 96;
const defaultRadiusKm = 1;

/**
 * HUE-14 map tools: fullscreen, scale bar, pointer coordinates and copy,
 * distance measurement, survey polygon and radius circles. The tools draw on a
 * real WeMap instance, take canvas clicks while drawing, and keep keyboard and
 * typed-coordinate alternatives for both.
 */
export function HueTools({
	map,
	onCenter,
	onClearCenters,
	onPolygon,
	radiusKm,
	onRadius,
	locale,
}: HueToolsProps) {
	const text = copy[locale];
	const rootRef = useRef<HTMLDivElement>(null);
	const [mode, setMode] = useState<Mode>("idle");
	const [measurePoints, setMeasurePoints] = useState<Coordinates[]>([]);
	const [polygonPoints, setPolygonPoints] = useState<Coordinates[]>([]);
	const [committedPolygon, setCommittedPolygon] = useState<
		Coordinates[] | null
	>(null);
	const [radiusCenter, setRadiusCenter] = useState<Coordinates | null>(null);
	const [cursor, setCursor] = useState<Coordinates | null>(null);
	const [scale, setScale] = useState<ScaleBar | null>(null);
	const [fullscreen, setFullscreen] = useState(false);
	const [fallback, setFallback] = useState(false);
	const [copyState, setCopyState] = useState<CopyState>("idle");
	const [manualState, setManualState] = useState<ManualState>("idle");
	const [lonText, setLonText] = useState("");
	const [latText, setLatText] = useState("");

	const radius =
		Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : defaultRadiusKm;

	const addPoint = useCallback(
		(coordinates: Coordinates) => {
			if (mode === "measure")
				setMeasurePoints((points) => [...points, coordinates]);
			else if (mode === "polygon")
				setPolygonPoints((points) => [...points, coordinates]);
			else if (mode === "radius") {
				setRadiusCenter(coordinates);
				onCenter(coordinates);
			}
		},
		[mode, onCenter],
	);

	// The canvas click draws; capture stops it reaching the layer picker so a
	// measurement click never also selects the ward underneath.
	useEffect(() => {
		if (!map || mode === "idle") return;
		let canvas: HTMLCanvasElement;
		try {
			canvas = map.getCanvas();
		} catch {
			return;
		}
		if (!canvas) return;
		const previousCursor = canvas.style.cursor;
		canvas.style.cursor = "crosshair";
		const capture = (event: MouseEvent) => {
			if (event.button !== 0) return;
			event.preventDefault();
			event.stopPropagation();
			const coordinates = screenCoordinates(map, event.offsetX, event.offsetY);
			if (coordinates) addPoint(coordinates);
		};
		canvas.addEventListener("click", capture, true);
		return () => {
			canvas.removeEventListener("click", capture, true);
			canvas.style.cursor = previousCursor;
		};
	}, [addPoint, map, mode]);

	// Pointer readout and the scale bar come from the live projection.
	useEffect(() => {
		if (!map) return;
		const move = (event: { lngLat: { lng: number; lat: number } }) => {
			const coordinates = { lon: event.lngLat.lng, lat: event.lngLat.lat };
			setCursor(coordinates);
		};
		// Keep the last fix when moving from the map to the copy button.
		const refreshScale = () => setScale(scaleBar(map, scaleBarMaxPx, locale));
		map.on("mousemove", move);
		map.on("zoom", refreshScale);
		map.on("resize", refreshScale);
		refreshScale();
		return () => {
			map.off("mousemove", move);
			map.off("zoom", refreshScale);
			map.off("resize", refreshScale);
		};
	}, [map, locale]);

	const draft = useMemo(
		() => ({
			measure: measurePoints,
			polygon: polygonPoints,
			committedPolygon: null,
			radiusCenter: null,
			radiusKm: radius,
		}),
		[measurePoints, polygonPoints, radius],
	);

	useEffect(() => {
		setToolCollection(map, toolCollection(draft));
	}, [draft, map]);

	useEffect(() => {
		if (!map) return;
		return () => clearToolCollection(map);
	}, [map]);

	useEffect(() => {
		const element = rootRef.current?.closest(".hue-map");
		return () => element?.classList.remove(fallbackClass);
	}, []);

	useEffect(() => {
		const refresh = () => setFullscreen(Boolean(document.fullscreenElement));
		document.addEventListener("fullscreenchange", refresh);
		return () => document.removeEventListener("fullscreenchange", refresh);
	}, []);

	const measureTotal = measureKm(measurePoints);
	const areaKm2 = polygonAreaKm2(committedPolygon ?? polygonPoints);

	const cancel = useCallback(() => {
		if (committedPolygon) onPolygon([]);
		setMeasurePoints([]);
		setPolygonPoints([]);
		setCommittedPolygon(null);
		setRadiusCenter(null);
		onClearCenters?.();
		setManualState("idle");
		setMode("idle");
	}, [committedPolygon, onPolygon, onClearCenters]);

	const finishPolygon = useCallback(() => {
		if (polygonPoints.length < 3) return;
		setCommittedPolygon(polygonPoints);
		setMode("idle");
		onPolygon(polygonPoints);
		setPolygonPoints([]);
	}, [onPolygon, polygonPoints]);

	const toggleFullscreen = useCallback(async () => {
		const element =
			rootRef.current?.closest<HTMLElement>(".hue-map") ?? rootRef.current;
		if (!element) return;
		if (document.fullscreenElement) {
			await document.exitFullscreen?.().catch(() => undefined);
			return;
		}
		try {
			if (typeof element.requestFullscreen !== "function")
				throw new Error("unsupported");
			await element.requestFullscreen();
		} catch {
			const next = !element.classList.contains(fallbackClass);
			element.classList.toggle(fallbackClass, next);
			setFallback(next);
		}
	}, []);

	const copyCoordinates = useCallback(async () => {
		if (!cursor) return;
		try {
			await navigator.clipboard.writeText(coordinateLabel(cursor, locale));
			setCopyState("copied");
		} catch {
			setCopyState("failed");
		}
	}, [cursor, locale]);

	const addManual = () => {
		const coordinates = parseCoordinate(lonText, latText);
		if (!coordinates) {
			setManualState("invalid");
			return;
		}
		setManualState("idle");
		const active: Mode = mode === "idle" ? "measure" : mode;
		if (active !== mode) setMode(active);
		if (active === "measure")
			setMeasurePoints((points) => [...points, coordinates]);
		else if (active === "polygon")
			setPolygonPoints((points) => [...points, coordinates]);
		else {
			setRadiusCenter(coordinates);
			onCenter(coordinates);
		}
	};

	const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		const target = event.target as HTMLElement | null;
		const typing =
			target?.isContentEditable === true ||
			target?.tagName === "INPUT" ||
			target?.tagName === "TEXTAREA" ||
			target?.tagName === "SELECT";
		if (event.key === "Escape") {
			if (mode === "idle" && !fallback) return;
			event.preventDefault();
			cancel();
			if (fallback) {
				const element = rootRef.current?.closest<HTMLElement>(".hue-map");
				element?.classList.remove(fallbackClass);
				setFallback(false);
			}
			return;
		}
		if (typing) return;
		if (event.key === "Enter" && mode === "polygon") {
			event.preventDefault();
			finishPolygon();
			return;
		}
		const key = event.key.toLowerCase();
		if (key === "m") setMode("measure");
		else if (key === "d") setMode("polygon");
		else if (key === "r") setMode("radius");
		else if (key === "f") void toggleFullscreen();
	};

	const modeButton = (target: Exclude<Mode, "idle">, label: string) => (
		<button
			type="button"
			aria-pressed={mode === target}
			onClick={() => setMode(mode === target ? "idle" : target)}
		>
			{label}
		</button>
	);

	const readout =
		mode === "measure" || measurePoints.length
			? `${text.measureTotal}: ${formatDistance(measureTotal, locale)} · ${measurePoints.length} ${text.points}`
			: mode === "radius" || radiusCenter
				? `${text.radiusValue}: ${formatDistance(radius, locale)}${radiusCenter ? ` · ${text.radiusCenter}: ${coordinateLabel(radiusCenter, locale)}` : ""}`
				: null;

	return (
		<div
			ref={rootRef}
			className="hue-tools-panel"
			role="group"
			aria-label={text.toolbar}
			onKeyDown={onKeyDown}
		>
			<div
				className="hue-tools-row"
				role="toolbar"
				aria-label={text.toolbar}
				aria-orientation="horizontal"
			>
				<button
					type="button"
					aria-pressed={fullscreen || fallback}
					aria-label={fullscreen ? text.exitFullscreen : text.fullscreen}
					onClick={() => void toggleFullscreen()}
				>
					{fullscreen ? text.exitFullscreen : text.fullscreen}
				</button>
				{modeButton("measure", text.measure)}
				{modeButton("polygon", text.polygon)}
				{modeButton("radius", text.radius)}
				<button
					type="button"
					className="hue-tools-cancel"
					aria-label={text.cancel}
					disabled={
						mode === "idle" &&
						!measurePoints.length &&
						!radiusCenter &&
						!polygonPoints.length &&
						!committedPolygon
					}
					onClick={cancel}
				>
					{text.cancel}
				</button>
				{mode === "polygon" ? (
					<button
						type="button"
						onClick={finishPolygon}
						disabled={polygonPoints.length < 3}
					>
						{text.finish}
					</button>
				) : null}
			</div>

			<div className="hue-tools-readout">
				{scale ? (
					<span className="hue-tools-scale" role="img" aria-label={text.scale}>
						<span
							className="hue-tools-scale-bar"
							style={{ inlineSize: `${Math.round(scale.widthPx)}px` }}
						/>
						<span>{scale.label}</span>
					</span>
				) : null}
				<span data-tools-cursor>
					{cursor
						? `${text.cursor}: ${coordinateLabel(cursor, locale)}`
						: text.noCursor}
				</span>
				<button
					type="button"
					onClick={() => void copyCoordinates()}
					disabled={!cursor}
					aria-label={text.copy}
				>
					{text.copy}
				</button>
			</div>

			{readout ? <p className="hue-tools-note">{readout}</p> : null}
			{committedPolygon || polygonPoints.length >= 3 ? (
				<p className="hue-tools-note">
					{text.area}: {formatArea(areaKm2, locale)} ·{" "}
					{(committedPolygon ?? polygonPoints).length} {text.points}
				</p>
			) : null}

			<div className="hue-tools-row hue-tools-inputs">
				<span className="hue-tools-label">{text.manual}</span>
				<label>
					{text.lon}
					<input
						inputMode="decimal"
						value={lonText}
						onChange={(event) => setLonText(event.target.value)}
						placeholder="107.5909"
					/>
				</label>
				<label>
					{text.lat}
					<input
						inputMode="decimal"
						value={latText}
						onChange={(event) => setLatText(event.target.value)}
						placeholder="16.4637"
					/>
				</label>
				<label className="hue-tools-radius">
					{text.radiusValue}
					<input
						type="number"
						min="0.05"
						max="50"
						step="0.05"
						value={Number.isFinite(radiusKm) ? radiusKm : defaultRadiusKm}
						onChange={(event) => {
							const next = Number(event.target.value.replace(",", "."));
							if (Number.isFinite(next) && next >= 0.05 && next <= 50)
								onRadius(next);
						}}
					/>
					km
				</label>
				<button type="button" onClick={addManual}>
					{text.add}
				</button>
			</div>

			{manualState === "invalid" ? (
				<p className="hue-tools-note is-error" role="alert">
					{text.invalid}
				</p>
			) : null}

			<p className="hue-tools-hint">{text.hint}</p>
			{!map ? <p className="hue-tools-note">{text.noMap}</p> : null}
			<p className="hue-tools-hint" aria-live="polite">
				{copyState === "copied"
					? text.copied
					: copyState === "failed"
						? text.copyFailed
						: fallback
							? text.fullscreenFallback
							: ""}
			</p>
			<p className="hue-tools-hint">{geojsonOrderNote[locale]}</p>
		</div>
	);
}
