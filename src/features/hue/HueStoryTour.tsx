"use client";

/**
 * HUE §4.2 — the "Tour Huế 30s" control strip. It owns the script clock, the
 * next/back/pause/stop buttons and the camera flights; it does not own the map
 * state.
 *
 * The parent applies each frame (basemap mode, route, the three café presets and
 * the selection) when `onStop(index)` arrives, and may restore its pre-tour view
 * in `onExit` before the visitor navigates somewhere else. The camera flight is
 * scheduled one frame later, after the state that call caused has been committed
 * and painted, so the tour never fights the page for the camera.
 *
 * A flight this panel starts is the only one it stops: `map.stop()` runs on the
 * next frame change and on unmount, never on someone else's animation. Point
 * layers, the selection and the fieldwork pins are read-only here — the tour
 * never adds, hides or rewrites a pin.
 */

import {
	type KeyboardEvent,
	useCallback,
	useEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";
import "../../app/styles/hue-story-tour.css";
import type { Locale } from "../../lib/i18n/locale";
import type { Data } from "./model";
import {
	hueStoryTourPlan,
	type StoryCamera,
	type StoryStopId,
	type StoryTourAction,
	storyTourInitial,
	storyTourProgress,
	storyTourReducer,
	storyTourStepMs,
	storyTourTitles,
} from "./hue-story-tour";
import type { WemapMap } from "./wemap-map";

export type HueStoryTourProps = {
	data: Data;
	/** The live SDK map, or null before it draws and after it is torn down. */
	map: WemapMap | null;
	locale: Locale;
	/**
	 * Called with the frame index as soon as it becomes current. The parent reads
	 * `hueStoryTourPlan(data).stops[index].state` and applies the mode, the
	 * route, the café presets and the selection.
	 */
	onStop: (index: number) => void;
	/** Optional: restore the pre-tour view when the visitor ends the tour. */
	onExit?: () => void;
};

const copy = {
	vi: {
		label: "Tour dẫn chuyện TP. Huế",
		start: "Tour Huế 30s",
		step: (index: number, count: number) => `Điểm ${index}/${count}`,
		back: "Khung trước",
		next: "Khung sau",
		pause: "Tạm dừng",
		resume: "Tiếp tục",
		stop: "Dừng tour",
		note: "30 giây · bốn khung hình. Trang áp dụng chế độ, tuyến và preset; tour chỉ bay camera nên dữ liệu và ghim khảo sát không đổi.",
		reduced:
			"Đã bật giảm chuyển động: camera chuyển ngay sang từng khung, không bay.",
		unavailable: "Chưa tải đủ dữ liệu cho tour.",
		incomplete: (count: number, names: string) =>
			`Thiếu dữ liệu nên tour bỏ ${count} khung hình: ${names}.`,
	},
	en: {
		label: "Huế story tour",
		start: "Huế tour, 30 s",
		step: (index: number, count: number) => `Frame ${index}/${count}`,
		back: "Previous frame",
		next: "Next frame",
		pause: "Pause",
		resume: "Resume",
		stop: "End tour",
		note: "30 s across four frames. The page applies the mode, the route and the presets; the tour only flies the camera, so data and fieldwork pins stay as they are.",
		reduced:
			"Reduced motion is on: the camera jumps to each frame instead of flying.",
		unavailable: "Not enough data has loaded for the tour.",
		incomplete: (count: number, names: string) =>
			`Missing data drops ${count} frame${count === 1 ? "" : "s"}: ${names}.`,
	},
} as const;

/** Step names for the frames the loaded layers cannot support. */
function missingNames(missing: readonly StoryStopId[], locale: Locale): string {
	return missing.map((id) => storyTourTitles[id][locale]).join("; ");
}

function applyCamera(
	map: WemapMap,
	camera: StoryCamera,
	reduced: boolean,
): void {
	const duration = reduced ? 0 : 1_400;
	if (camera.kind === "bounds") {
		map.fitBounds(
			camera.bounds as never,
			{
				padding: camera.padding,
				maxZoom: camera.maxZoom,
				duration,
				essential: !reduced,
			} as never,
		);
		return;
	}
	map.flyTo({
		center: camera.center,
		zoom: camera.zoom,
		pitch: camera.pitch,
		bearing: camera.bearing,
		duration,
		essential: !reduced,
	} as never);
}

function useReducedMotion(): boolean {
	const [reduced, setReduced] = useState(false);
	useEffect(() => {
		if (typeof window === "undefined" || !window.matchMedia) return;
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		const update = () => setReduced(query.matches);
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	}, []);
	return reduced;
}

export function HueStoryTour({
	data,
	map,
	locale,
	onStop,
	onExit,
}: HueStoryTourProps) {
	const text = copy[locale];
	const plan = useMemo(() => hueStoryTourPlan(data), [data]);
	const reduced = useReducedMotion();
	const [state, dispatch] = useReducer(
		(previous: typeof storyTourInitial, action: StoryTourAction) =>
			storyTourReducer(previous, action, plan.stops.length),
		storyTourInitial,
	);
	const active = state.status !== "idle";
	const frame = plan.stops[state.index] ?? null;

	// Parents re-create these freely; only the latest value is called.
	const onStopRef = useRef(onStop);
	onStopRef.current = onStop;
	const onExitRef = useRef(onExit);
	onExitRef.current = onExit;

	const mapRef = useRef(map);
	mapRef.current = map;
	/** True while a flight this panel started may still be running. */
	const flewRef = useRef(false);

	// The parent applies the frame here, before this component flies.
	useEffect(() => {
		if (!active) return;
		onStopRef.current(state.index);
	}, [active, state.index]);

	// A data change can shorten the script under the current frame.
	useEffect(() => {
		if (active && state.index >= plan.stops.length) dispatch({ type: "stop" });
	}, [active, plan.stops.length, state.index]);

	// One dwell per frame; the timer is cleared on pause, on the next frame and
	// on unmount, so a stopped tour leaves nothing scheduled. The index is a
	// dependency on purpose: a manual frame change starts that frame's full dwell.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the timer restarts per frame
	useEffect(() => {
		if (state.status !== "playing") return;
		const timer = setTimeout(() => dispatch({ type: "tick" }), storyTourStepMs);
		return () => clearTimeout(timer);
	}, [state.status, state.index]);

	// Never let someone else's animation be cut: this runs on unmount only, and
	// only when a flight this panel started may still be running.
	useEffect(
		() => () => {
			if (!flewRef.current) return;
			flewRef.current = false;
			mapRef.current?.stop();
		},
		[],
	);

	// Fly after the parent's commit for this frame has been painted, and stop our
	// own previous flight first so two camera moves never compete.
	useEffect(() => {
		if (!active || !map || !frame) return;
		if (flewRef.current) {
			flewRef.current = false;
			map.stop();
		}
		const handle = requestAnimationFrame(() => {
			flewRef.current = true;
			applyCamera(map, frame.camera, reduced);
		});
		return () => cancelAnimationFrame(handle);
	}, [active, frame, map, reduced]);

	const end = useCallback(() => {
		// Ending mid-flight stops our camera before the parent restores its view.
		if (flewRef.current) {
			flewRef.current = false;
			mapRef.current?.stop();
		}
		dispatch({ type: "stop" });
		onExitRef.current?.();
	}, []);

	const go = useCallback((action: StoryTourAction["type"]) => {
		dispatch({ type: action });
	}, []);

	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		if (event.key === "ArrowRight") {
			event.preventDefault();
			go("next");
			return;
		}
		if (event.key === "ArrowLeft") {
			event.preventDefault();
			go("back");
			return;
		}
		if (event.key === "Escape" && active) {
			event.preventDefault();
			end();
			return;
		}
		if (event.key !== " " && event.key !== "Spacebar") return;
		// A focused button already handles Space itself.
		const tag = (event.target as HTMLElement | null)?.tagName;
		if (tag === "BUTTON" || tag === "INPUT") return;
		event.preventDefault();
		if (!active) go("start");
		else go(state.status === "playing" ? "pause" : "resume");
	};

	const percent = storyTourProgress(state.index, plan.stops.length) * 100;

	return (
		<section
			className="hue-story-tour"
			data-tour-status={state.status}
			aria-label={text.label}
			onKeyDown={onKeyDown}
		>
			{active ? (
				<div className="hue-story-tour-actions">
					<button
						type="button"
						className="hue-story-tour-back"
						disabled={state.index === 0}
						onClick={() => go("back")}
					>
						‹ {text.back}
					</button>
					<button
						type="button"
						className="hue-story-tour-pause"
						onClick={() => go(state.status === "playing" ? "pause" : "resume")}
					>
						{state.status === "playing"
							? `⏸ ${text.pause}`
							: `▶ ${text.resume}`}
					</button>
					<button
						type="button"
						className="hue-story-tour-next"
						disabled={state.index >= plan.stops.length - 1}
						onClick={() => go("next")}
					>
						{text.next} ›
					</button>
					<button type="button" className="hue-story-tour-stop" onClick={end}>
						■ {text.stop}
					</button>
				</div>
			) : (
				<button
					type="button"
					className="hue-story-tour-start"
					disabled={plan.stops.length === 0}
					onClick={() => go("start")}
				>
					▶ {text.start}
				</button>
			)}

			{plan.stops.length > 0 ? (
				<>
					<p className="hue-story-tour-step" aria-live="polite">
						{text.step(state.index + 1, plan.stops.length)}
						{frame ? ` · ${frame.title[locale]}` : ""}
					</p>
					<div className="hue-story-tour-progress" aria-hidden="true">
						<span style={{ inlineSize: `${percent}%` }} />
					</div>
				</>
			) : null}

			<p className="hue-story-tour-note">
				{reduced ? text.reduced : text.note}
			</p>

			{plan.complete ? null : (
				<p className="hue-story-tour-gap" role="status">
					{plan.stops.length === 0
						? text.unavailable
						: text.incomplete(
								plan.missing.length,
								missingNames(plan.missing, locale),
							)}
				</p>
			)}
		</section>
	);
}
