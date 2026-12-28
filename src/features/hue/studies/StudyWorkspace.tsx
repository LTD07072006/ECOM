"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/lib/i18n/provider";
import {
	datasetPaths,
	datasetUrl,
	hasPublishedDataset,
	subscribeDataset,
} from "../dataset-loading";
import { HueSkeleton } from "../HueSkeleton";
import type { Data, Dataset } from "../model";
import { StudyAI } from "./StudyAI";
import {
	readStoredStudy,
	retryStudyLayers,
	type StudyPage,
	type StudyProps,
	type StudyScope,
	storeStudyScope,
	studyHeadings,
	studyMapHref,
	studyNextHref,
	studyRoutes,
	studyScope,
	studyTitles,
} from "./study";
import "./study.css";
const ROADS_INTENT_KEY = "hue.study.roads.v1";
const screens = {
	atlas: dynamic(() => import("./Atlas").then((m) => m.Atlas)),
	customers: dynamic(() => import("./Customers").then((m) => m.Customers)),
	compare: dynamic(() => import("./Compare").then((m) => m.Compare)),
	fieldwork: dynamic(() => import("./Fieldwork").then((m) => m.Fieldwork)),
};
export function Study({
	page,
	version,
	onlineBasemap,
	onlineRouting,
	onlineWalking,
	googleMaps,
}: {
	page: Exclude<StudyPage, "heritage">;
	version: string;
	onlineBasemap: boolean;
	onlineRouting?: boolean;
	onlineWalking?: boolean;
	/** Only /hue/compare offers the opt-in Google basemap. */
	googleMaps?: StudyProps["googleMaps"];
}) {
	const locale = useLocale(),
		vi = locale === "vi";
	const [data, setData] = useState<Data>({ version });
	const [errors, setErrors] = useState<Dataset[]>([]);
	const [scope, setScope] = useState<StudyScope>();
	const scopeRef = useRef<StudyScope | undefined>(undefined);
	const [roadVersion, setRoadVersion] = useState<string | null>(null);
	const roads = roadVersion === version;
	const [attempts, retry] = useState<Partial<Record<Dataset, number>>>({});
	// Reset only layer state; keep the current study and in-memory drafts mounted.
	if (data.version !== version) {
		setData({ version });
		setRoadVersion(null);
		setErrors([]);
		retry({});
	}
	const [include, includeCenters] = useState(false);
	/** Set by a screen whose next route needs a handoff, not a bare link. */
	const [nextAction, setNextAction] = useState<{
		href: string;
		onClick?: () => void;
	} | null>(null);
	const loadRoads = useCallback(() => {
		if (errors.includes("roads")) {
			setErrors((prev) => prev.filter((key) => key !== "roads"));
			retry((current) => retryStudyLayers(current, ["roads"]));
		}
		setRoadVersion(version);
	}, [errors, version]);
	const update = useCallback((patch: Partial<StudyScope>) => {
		if (patch.centers) includeCenters(false);
		if (scopeRef.current) {
			const next = { ...scopeRef.current, ...patch };
			scopeRef.current = next;
			if (typeof window !== "undefined") {
				storeStudyScope(() => window.sessionStorage, next);
			}
		}
		setScope((prev) => (prev ? { ...prev, ...patch } : prev));
	}, []);
	useEffect(() => {
		let active = true;
		const keys: Dataset[] = ["city", "wards", "pois", "companies"];
		const files = keys.map((key) =>
			subscribeDataset(
				key,
				datasetUrl(datasetPaths[key], version, attempts[key] ?? 0),
			),
		);
		void Promise.allSettled(files.map((f) => f.result)).then((results) => {
			if (!active) return;
			const loaded: Data = { version };
			const missing: Dataset[] = [];
			results.forEach((r, i) => {
				if (r.status === "fulfilled") loaded[keys[i]] = r.value;
				else missing.push(keys[i]);
			});
			setData((prev) =>
				prev.version === version ? { ...prev, ...loaded } : prev,
			);
			setErrors((prev) => [...prev.filter((k) => k === "roads"), ...missing]);
			// `location.search` is read here, not at mount, so a deep link still
			// wins over the tab's stored scope once the layers it names are known.
			const stored = readStoredStudy(() => window.sessionStorage);
			const resolved =
				scopeRef.current ?? studyScope(location.search, stored, loaded);
			scopeRef.current = resolved;
			setScope((prev) => prev ?? resolved);
		});
		return () => {
			active = false;
			for (const file of files) file.release();
		};
	}, [version, attempts]);
	useEffect(() => {
		let shouldLoad = hasPublishedDataset(
			"roads",
			datasetUrl(datasetPaths.roads, version),
		);
		if (!shouldLoad) {
			try {
				shouldLoad =
					window.sessionStorage.getItem(ROADS_INTENT_KEY) === version;
			} catch {
				shouldLoad = false;
			}
		}
		setRoadVersion(shouldLoad ? version : null);
	}, [version]);
	useEffect(() => {
		if (!roads) return;
		// A cached layer from the map must survive full-page study handoffs too.
		try {
			window.sessionStorage.setItem(ROADS_INTENT_KEY, version);
		} catch {
			// Storage is optional in restricted browsing contexts.
		}
		let active = true;
		const file = subscribeDataset(
			"roads",
			datasetUrl(datasetPaths.roads, version, attempts.roads ?? 0),
		);
		void file.result.then(
			(collection) => {
				if (active) {
					setData((prev) =>
						prev.version === version ? { ...prev, roads: collection } : prev,
					);
					setErrors((prev) => prev.filter((k) => k !== "roads"));
				}
			},
			() => {
				if (active)
					setErrors((prev) => [...prev.filter((k) => k !== "roads"), "roads"]);
			},
		);
		return () => {
			active = false;
			file.release();
		};
	}, [roads, version, attempts.roads]);
	useEffect(() => {
		if (scope) storeStudyScope(() => window.sessionStorage, scope);
	}, [scope]);
	const Screen = screens[page],
		next = studyRoutes[(studyRoutes.indexOf(page) + 1) % studyRoutes.length],
		nextHref = studyNextHref(page, nextAction);
	const props = scope
		? {
				scope,
				data,
				locale,
				loadRoads,
				roadState: (errors.includes("roads")
					? "error"
					: roads
						? "loading"
						: "idle") as StudyProps["roadState"],
				onlineBasemap,
				onlineRouting: onlineRouting ?? onlineBasemap,
				onlineWalking,
				googleMaps,
				update,
				reportNextAction: setNextAction,
			}
		: null;
	const loading = (
		<>
			<p role="status" className="sr-only">
				{vi ? "Đang tải dữ liệu Huế…" : "Loading Huế layers…"}
			</p>
			<HueSkeleton page={page} />
		</>
	);
	return (
		<main className="hue-page hue-study" id="main-content" tabIndex={-1}>
			<header className="study-heading" data-page={page}>
				<h1>{studyHeadings[page][vi ? 0 : 1]}</h1>
				<div className="study-actions">
					<button
						type="button"
						onClick={() => {
							const openEvent = new CustomEvent("hue:open-ai", {
								cancelable: true,
							});
							window.dispatchEvent(openEvent);
							if (!openEvent.defaultPrevented) {
								document.getElementById("study-ai")?.scrollIntoView({
									behavior: window.matchMedia(
										"(prefers-reduced-motion: reduce)",
									).matches
										? "instant"
										: "smooth",
									block: "start",
								});
							}
						}}
					>
						{vi ? "Hỏi AI" : "Ask AI"}
					</button>
					<Link href="/credits" prefetch={false}>
						{vi ? "Nguồn" : "Sources"}
					</Link>
					{!(page === "fieldwork" && nextAction) && (
						<Link
							prefetch={false}
							href={nextHref}
							onClick={nextAction?.onClick}
						>
							{studyTitles[next][vi ? 0 : 1]} →
						</Link>
					)}
				</div>
			</header>
			{errors.length > 0 && (
				<p role="alert">
					{vi
						? "Thiếu lớp dữ liệu, không đọc số thiếu là 0"
						: "Missing layers; missing counts are not zeros"}
					:{" "}
					{errors
						.map((layer) => {
							const labels: Record<string, [string, string]> = {
								wards: ["ranh giới phường/xã", "ward boundaries"],
								pois: ["địa điểm (POI)", "POIs"],
								companies: ["cơ sở mẫu", "sample establishments"],
								roads: ["mạng lưới đường", "road network"],
							};
							return labels[layer]?.[vi ? 0 : 1] ?? layer;
						})
						.join(", ")}{" "}
					<button
						type="button"
						onClick={() =>
							retry((current) => retryStudyLayers(current, errors))
						}
					>
						{vi ? "Thử lại" : "Retry"}
					</button>
				</p>
			)}
			{props && scope ? (
				<>
					<Suspense fallback={loading}>
						<Screen {...props} />
					</Suspense>
					<section className="study-section" id="study-ai">
						<StudyAI page={page} {...props} />
					</section>
					<div className="study-section study-actions">
						{scope.centers.length > 2 && (
							<p>
								{vi
									? "URL chỉ hỗ trợ A/B. Điểm C được giữ trong thẻ này."
									: "URLs support A/B only. Site C stays in this tab."}
							</p>
						)}
						{scope.centers.length > 0 && (
							<label>
								<input
									type="checkbox"
									checked={include}
									onChange={(e) => includeCenters(e.target.checked)}
								/>
								{vi
									? "Đưa tối đa hai tâm vào URL bản đồ"
									: "Include up to two centers in the map URL"}
							</label>
						)}
						<Link prefetch={false} href={studyMapHref(scope, include)}>
							{vi ? "Mở trong Bản đồ Huế" : "Open in Huế map"}
						</Link>
						<button
							type="button"
							onClick={() => {
								if (
									page === "compare" &&
									!window.confirm(
										vi
											? "Đặt lại phạm vi? Giả định nghiên cứu và lịch sử đã lưu không chuyển sang phạm vi mới. Bản nháp tài chính sẽ bị xóa."
											: "Reset scope? Research assumptions and saved history do not carry over to the new scope. Financial drafts will be cleared.",
									)
								)
									return;
								update({ ...studyScope(""), finance: undefined });
							}}
						>
							{vi ? "Đặt lại phạm vi trong thẻ này" : "Reset scope in this tab"}
						</button>
					</div>
				</>
			) : (
				loading
			)}
		</main>
	);
}
