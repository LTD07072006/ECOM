"use client";

/**
 * Top 5 survey sites panel for Mặt bằng.
 *
 * Reads the live industry, radius and weights from Compare, ranks published
 * named POIs through `rankTopSites`, and lets the reader map 2–3 rows onto
 * A/B/C in click order. It never touches the A/B centres by itself: applying is
 * one call to `onApply`, which the page performs as a single `centers` update.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Industry, industryLabel } from "../competition";
import type { Data } from "../model";
import { osmSnapshot } from "../points";
import type { SiteCandidateMode } from "../site-candidates";
import {
	computeSiteConfidence,
	confidenceReasonLabel,
	confidenceTierLabel,
} from "../site-confidence";
import {
	rankTopSites,
	TOP_SITE_LIMIT,
	type TopRun,
	type TopSite,
	topRunKey,
	topSiteCoverage,
} from "../site-ranking";
import {
	compareSiteRadii,
	type Pillars,
	validateSiteWeights,
} from "../site-score";
import { TopSitesMap } from "./TopSitesMap";

const copy = {
	vi: {
		open: "Tìm Top 5",
		close: "Thu gọn",
		title: "Top 5 vị trí khảo sát",
		config: "Cấu hình đang áp dụng",
		industry: "Ngành",
		radius: "Bán kính",
		weights: "Trọng số",
		scope: "Phạm vi lọc tâm",
		candidateMode: "Nguồn ứng viên",
		candidateModePoi: "POI thương mại (mặc định)",
		candidateModeHex: "Lưới lục giác (không thiên lệch POI)",
		candidateModeVerified: "Mặt bằng cho thuê xác minh",
		biasHex:
			"Ứng viên là tâm lưới lục giác đều gần mạng đường OSM (bỏ thiên lệch cụm POI), không phải mặt bằng đang cho thuê.",
		biasVerified:
			"Ứng viên là mặt bằng cho thuê đã xác minh neo trên tâm đoạn đường OSM (chưa có số nhà chính xác); cần khảo sát vị trí thực tế.",
		city: "Toàn TP Huế",
		ward: "Phường, xã",
		suggested: "Đề xuất theo địa bàn đang chọn: {names}",
		changingScope: "Đổi phạm vi chỉ áp dụng cho lần tìm này.",
		diverse: "Thứ tự đề xuất (giữ khoảng cách)",
		pure: "Thứ tự thuần điểm",
		minDistance: "Khoảng cách tối thiểu {metres} m giữa các tâm.",
		run: "Tìm vị trí",
		cancel: "Hủy",
		loading: "Đang tải lớp đường…",
		progress: "Đang chấm {done}/{total}",
		walking:
			"Đang ở chế độ vùng đi bộ. Chuyển sang bán kính trước khi tìm Top 5.",
		switchRadius: "Chuyển sang bán kính",
		empty:
			"Không có điểm nào đủ điểm. Thử mở rộng phạm vi, đổi bán kính hoặc tải lớp thiếu.",
		none: "0 mốc có điểm hợp lệ. Đã xét {valid} ứng viên, chấm {scored}.",
		few: "Chỉ tìm được {count} mốc (tối đa 5). Lý do bị loại: {reasons}",
		counts:
			"{valid} ứng viên hợp lệ · đã chấm {scored} · có điểm {eligible} · chọn {selected}",
		skipped: "Bỏ qua {count} mốc vì quá gần mốc đã chọn.",
		runMeta: "Phạm vi: {wardName}",
		select: "Chọn so sánh",
		locate: "Định vị",
		details: "Chi tiết",
		hideDetails: "Ẩn chi tiết",
		coords: "WGS84",
		copyCoords: "Sao chép tọa độ",
		copied: "Đã sao chép",
		axes: "Ba trục điểm",
		opponents: "Đối thủ đã tính",
		sample: "POI cùng ngành",
		access: "Tiếp cận đường",
		why: "Lý do",
		thin: "Mẫu mỏng: ít hơn 10 điểm cùng ngành được ghi nhận trong vòng (ngưỡng sàng lọc, không phải độ phủ thị trường).",
		zeroRecorded:
			"0 POI cùng ngành được ghi nhận không có nghĩa là ngoài thực địa không có đối thủ.",
		coverage:
			"Dữ liệu ghi nhận: {same} POI cùng ngành · {all} POI tham khảo trong vòng · chưa đối chiếu thực địa.",
		stability:
			"Độ ổn định thứ hạng: chưa đánh giá được; chưa chạy ma trận độ nhạy.",
		sourceDate: "Nguồn POI OSM chốt ngày {date}.",
		verify:
			"Kiểm tra tuyến tại chỗ hoặc đối chiếu danh sách POI độc lập trước khi kết luận.",
		notRental:
			"Đây là mốc POI để khảo sát, không xác nhận có mặt bằng đang cho thuê.",
		missing: "Thiếu điểm: {reason}",
		axisLead: "Trục đóng góp cao nhất: {axis} ({value}/100).",
		limit: "Hạn chế: {text}",
		selection: "Đã chọn theo thứ tự bấm",
		mapping: "{rank} → {letter}",
		apply: "Đưa vào so sánh",
		applyHint: "Cần 2–3 điểm.",
		replace:
			"A/B/C hiện tại và số liệu tài chính đã nhập sẽ bị thay bằng lựa chọn này.",
		confirm: "Thay thế A/B/C",
		discard: "Giữ nguyên",
		reorderUp: "Lên",
		reorderDown: "Xuống",
		remove: "Bỏ chọn",
		runFailed: "Lần tìm bị lỗi. Thử lại.",
		stale: "Đầu vào đã đổi; kết quả cũ không còn hiệu lực.",
		openPdf: "Tải PDF từ kết quả này",
		rawV2: "điểm thô",
		smoothedNote:
			"Điểm xếp hạng đã được điều chỉnh thận trọng để tránh ưu tiên sai các điểm thiếu dữ liệu tham khảo.",
		lowEvidenceTitle:
			"Vị trí bằng chứng mỏng: xếp riêng để tránh thiên lệch thiếu dữ liệu OSM ({count})",
		lowEvidenceNote:
			"Các điểm này có điểm hợp lệ nhưng ít hơn 5 POI cùng ngành hoặc ít hơn 10 POI tham chiếu trong vòng, nên được tách riêng khỏi Top 5 chính thay vì trộn lẫn.",
		noQualifiedButLow:
			"Không có điểm đạt mức tin cậy trung bình/cao trong phạm vi này; {count} vị trí bằng chứng mỏng được xếp riêng bên dưới.",
		bias: "Ứng viên là POI thương mại/dịch vụ có tên đã công bố (loại trừ cơ sở tôn giáo, giáo dục, công quyền và hạ tầng), không phải mặt bằng đang cho thuê; tập này nghiêng về nơi có nhiều POI.",
	},
	en: {
		open: "Find Top 5",
		close: "Collapse",
		title: "Top 5 survey sites",
		config: "Configuration in use",
		industry: "Industry",
		radius: "Radius",
		weights: "Weights",
		scope: "Candidate-centre scope",
		candidateMode: "Candidate source",
		candidateModePoi: "Commercial POIs (default)",
		candidateModeHex: "Hex grid (unbiased)",
		candidateModeVerified: "Verified rental premises",
		biasHex:
			"Candidates are regular hex-grid centres near the OSM road network (reducing POI clustering bias), not vacant rentals.",
		biasVerified:
			"Candidates are verified rental premises anchored to OSM road segment midpoints (no exact house number); inspect the street segment on site.",
		city: "All of Huế city",
		ward: "Ward or commune",
		suggested: "Suggested from the current area: {names}",
		changingScope: "Changing the scope only applies to this search.",
		diverse: "Proposed order (spacing kept)",
		pure: "Pure score order",
		minDistance: "At least {metres} m between centres.",
		run: "Find sites",
		cancel: "Cancel",
		loading: "Loading the road layer…",
		progress: "Scoring {done}/{total}",
		walking:
			"You are in walking catchment mode. Switch to a radius before finding Top 5.",
		switchRadius: "Switch to radius",
		empty:
			"No site had a valid score. Try a wider scope, another radius, or load the missing layer.",
		none: "0 sites scored. {valid} candidates examined, {scored} scored.",
		few: "Only {count} sites found (max 5). Rejections: {reasons}",
		counts:
			"{valid} valid candidates · {scored} scored · {eligible} with a score · {selected} selected",
		skipped: "{count} sites skipped for being too close to an accepted one.",
		runMeta: "Scope: {wardName}",
		select: "Select for comparison",
		locate: "Locate",
		details: "Details",
		hideDetails: "Hide details",
		coords: "WGS84",
		copyCoords: "Copy coordinates",
		copied: "Copied",
		axes: "Three axis scores",
		opponents: "Counted competitors",
		sample: "Same-industry POIs",
		access: "Road access",
		why: "Why",
		thin: "Thin sample: fewer than 10 recorded same-industry POIs in the circle (a screening threshold, not market coverage).",
		zeroRecorded:
			"Zero recorded same-industry POIs does not mean there are no competitors in the field.",
		coverage:
			"Recorded data: {same} same-industry POIs · {all} reference POIs in circle · no field verification yet.",
		stability:
			"Rank stability: not assessed; sensitivity matrix has not been run.",
		sourceDate: "OSM POI snapshot: {date}.",
		verify:
			"Check the area in person or compare an independent POI list before drawing a conclusion.",
		notRental:
			"This is a POI survey marker, not confirmation of a property for rent.",
		missing: "Missing score: {reason}",
		axisLead: "Highest contributing axis: {axis} ({value}/100).",
		limit: "Limitation: {text}",
		selection: "Selected in click order",
		mapping: "{rank} → {letter}",
		apply: "Send to comparison",
		applyHint: "Needs 2–3 sites.",
		replace:
			"The current A/B/C and the finance you entered will be replaced by this selection.",
		confirm: "Replace A/B/C",
		discard: "Keep as is",
		reorderUp: "Up",
		reorderDown: "Down",
		remove: "Remove",
		runFailed: "The search failed. Try again.",
		stale: "Inputs changed; the old result no longer applies.",
		openPdf: "Download PDF from these results",
		rawV2: "unadjusted",
		smoothedNote:
			"Ranking scores are adjusted conservatively to avoid over-ranking sites with sparse reference data.",
		lowEvidenceTitle:
			"Low-evidence sites: ranked separately to avoid OSM blind-spot bias ({count})",
		lowEvidenceNote:
			"These scored candidates have fewer than 5 recorded same-industry POIs or fewer than 10 reference POIs in the circle, so they are separated from the main Top 5.",
		noQualifiedButLow:
			"No medium/high-confidence candidate was found in this scope; {count} low-evidence sites are listed separately below.",
		bias: "Candidates are published named commercial/service POIs (excluding religious, educational, civic, and infrastructure landmarks), not vacant rentals; the set leans toward places with many POIs.",
	},
} as const;

type PanelCopy = (typeof copy)[keyof typeof copy];

type Phase =
	| { kind: "idle" }
	| { kind: "running"; done: number; total: number }
	| { kind: "ready"; run: TopRun }
	| { kind: "failed" };

export type TopSitesPanelProps = {
	data: Data;
	locale: "vi" | "en";
	industry: Industry;
	radiusKm: number;
	weights: Pillars;
	/** Wards already selected in the study scope. */
	scopeWards: string[];
	/** True when Compare is in walking catchment mode. */
	walking: boolean;
	onSwitchToRadius: () => void;
	loadRoads: () => void;
	/** One single update with the chosen centres in A/B/C order. */
	onApply: (centers: { lon: number; lat: number }[]) => void;
	/** Highlight a site in the A/B panes without moving anything. */
	onLocate?: (site: TopSite) => void;
	/** The page's current centres, to say what will be replaced. */
	currentCenters: { lon: number; lat: number }[];
	hasFinance: boolean;
	scopeWarning?: string;
	pdf?: (label: string) => React.ReactNode;
	excludedIds?: string[];
	/** Collapsed state is owned by the page so the maps do not move. */
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** The PDF tab receives only the completed, immutable ranking. */
	onRunResult?: (run: TopRun | null) => void;
	/** Optional precomputed run (used by tests/SSR). */
	initialRun?: TopRun | null;
};

function fill(template: string, values: Record<string, string>): string {
	return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

function formatTopReason(reason: string, locale: "vi" | "en"): string {
	const vi = locale === "vi";
	if (reason === "axis:access:unloaded")
		return vi
			? "chưa tải lớp đường để tính Tiếp cận"
			: "road layer not loaded for Access";
	if (reason === "axis:demand:unloaded" || reason === "missing:wards")
		return vi
			? "chưa tải lớp phường/xã để tính Nhu cầu"
			: "ward layer not loaded for Demand";
	if (reason === "axis:competition:unloaded" || reason === "missing:pois")
		return vi
			? "chưa tải lớp địa điểm để tính Cạnh tranh"
			: "place layer not loaded for Competition";
	if (reason === "missing:roads")
		return vi ? "chưa tải lớp đường" : "road layer not loaded";
	if (reason === "missing:companies")
		return vi ? "chưa tải lớp cơ sở mẫu" : "sample business layer not loaded";
	if (reason.startsWith("missing:")) {
		const rest = reason.slice("missing:".length);
		return vi ? `thiếu dữ liệu (${rest})` : `missing data (${rest})`;
	}
	if (reason.startsWith("reason:")) {
		return reason.slice("reason:".length).replaceAll("_", " ");
	}
	return reason;
}

function reasonList(run: TopRun, locale: "vi" | "en"): string {
	return (
		Object.entries(run.rejected)
			.filter(([, count]) => count > 0)
			.map(([reason, count]) => `${formatTopReason(reason, locale)} (${count})`)
			.join(", ") || "—"
	);
}

function axisLead(
	site: TopSite,
	weights: Pillars,
	text: PanelCopy,
	locale: "vi" | "en",
): string | null {
	const percentiles = site.result.percentiles;
	if (!percentiles) return null;
	const axes = ["demand", "competition", "access"] as const;
	let best: (typeof axes)[number] = "demand";
	for (const axis of axes) {
		if (percentiles[axis] * weights[axis] > percentiles[best] * weights[best])
			best = axis;
	}
	const axisLabels: Record<(typeof axes)[number], string> =
		locale === "vi"
			? {
					demand: "Nhu cầu",
					competition: "Cạnh tranh",
					access: "Tiếp cận đường",
				}
			: {
					demand: "Demand",
					competition: "Competition",
					access: "Road access",
				};
	return fill(text.axisLead, {
		axis: axisLabels[best],
		value: percentiles[best].toFixed(1),
	});
}

export function TopSitesPanel({
	data,
	locale,
	industry,
	radiusKm,
	weights,
	scopeWards,
	walking,
	onSwitchToRadius,
	loadRoads,
	onApply,
	onLocate,
	currentCenters,
	hasFinance,
	scopeWarning,
	pdf,
	excludedIds,
	open,
	onOpenChange,
	onRunResult,
	initialRun,
}: TopSitesPanelProps) {
	const text = copy[locale];
	const valid =
		validateSiteWeights(weights).valid &&
		compareSiteRadii.some((r) => r === radiusKm);
	const [scopeCode, setScopeCode] = useState("");
	const [candidateMode, setCandidateMode] = useState<SiteCandidateMode>(
		() => initialRun?.candidateMode ?? "poi",
	);
	const [diverse, setDiverse] = useState(true);
	const [phase, setPhase] = useState<Phase>(() =>
		initialRun ? { kind: "ready", run: initialRun } : { kind: "idle" },
	);
	const [selected, setSelected] = useState<string[]>([]);
	const [expanded, setExpanded] = useState<string | null>(null);
	const [confirming, setConfirming] = useState(false);
	const [copied, setCopied] = useState<string | null>(null);
	const controllerRef = useRef<AbortController | null>(null);
	const requestedKeyRef = useRef<string | null>(null);
	const [waiting, setWaiting] = useState<string | null>(null);
	const request = JSON.stringify([
		industry,
		radiusKm,
		weights,
		scopeCode,
		candidateMode,
		diverse,
		walking,
		excludedIds,
		data.version,
	]);

	const wardOptions = useMemo(
		() =>
			(data.wards?.features ?? [])
				.map((feature) => {
					const props = (feature.properties ?? {}) as Record<string, unknown>;
					const code = String(props.code ?? props.id ?? "").trim();
					return { code, name: String(props.name ?? code).trim() };
				})
				.filter((ward) => ward.code)
				.sort((a, b) => a.name.localeCompare(b.name, "vi")),
		[data.wards],
	);

	// Default the scope to the first selected ward, without overriding a choice.
	useEffect(() => {
		setScopeCode((current) => (current ? current : (scopeWards[0] ?? "")));
	}, [scopeWards]);

	const options = useMemo(
		() => ({
			data,
			industry,
			radiusKm,
			weights,
			wardCode: scopeCode,
			poiSourceDate: osmSnapshot,
			diverse,
			excludedIds: excludedIds ?? [],
			candidateMode,
		}),
		[
			data,
			industry,
			radiusKm,
			weights,
			scopeCode,
			diverse,
			excludedIds,
			candidateMode,
		],
	);
	const key = useMemo(() => topRunKey(options), [options]);
	const stale = phase.kind === "ready" && phase.run.key !== key;

	const cancel = useCallback(() => {
		controllerRef.current?.abort();
		setWaiting(null);
		controllerRef.current = null;
		setPhase({ kind: "idle" });
	}, []);

	// Any input change aborts an in-flight run and drops the old result instead
	// of showing it as current or allowing it to publish after the new render.
	useEffect(() => {
		if (controllerRef.current && (walking || requestedKeyRef.current !== key)) {
			controllerRef.current.abort();
			controllerRef.current = null;
			setPhase({ kind: "idle" });
		}
		if (phase.kind !== "ready" || (phase.run.key === key && !walking)) return;
		setPhase({ kind: "idle" });
		onRunResult?.(null);
	}, [key, onRunResult, phase, walking]);

	useEffect(() => () => controllerRef.current?.abort(), []);

	const run = useCallback(async () => {
		if (walking || !valid) return;
		if (!data.roads) {
			setWaiting(request);
			loadRoads();
			return;
		}
		controllerRef.current?.abort();
		const controller = new AbortController();
		controllerRef.current = controller;
		requestedKeyRef.current = key;
		onRunResult?.(null);
		setExpanded(null);
		setSelected([]);
		setConfirming(false);
		setPhase({ kind: "running", done: 0, total: 0 });
		try {
			const result = await rankTopSites(
				options,
				controller.signal,
				(done, total) => {
					setPhase({ kind: "running", done, total });
				},
			);
			if (controller.signal.aborted || requestedKeyRef.current !== key) return;
			setPhase({ kind: "ready", run: result });
			onRunResult?.(result);
		} catch (error) {
			if (controller.signal.aborted) return;
			if (error instanceof Error && error.name === "AbortError") return;
			setPhase({ kind: "failed" });
		} finally {
			if (controllerRef.current === controller) controllerRef.current = null;
		}
	}, [
		valid,
		walking,
		data.roads,
		loadRoads,
		options,
		key,
		onRunResult,
		request,
	]);

	// A click while roads are absent continues the same request after StudyWorkspace loads them.
	useEffect(() => {
		if (!waiting) return;
		if (waiting !== request || walking) {
			setWaiting(null);
			return;
		}
		if (!data.roads) return;
		setWaiting(null);
		void run();
	}, [data.roads, run, walking, waiting, request]);

	const run_ = phase.kind === "ready" && !stale && !walking ? phase.run : null;

	const byId = useMemo(() => {
		const map = new Map<string, TopSite>();
		for (const site of run_?.sites ?? []) map.set(site.id, site);
		return map;
	}, [run_]);

	const toggleSelect = useCallback((id: string) => {
		setConfirming(false);
		setSelected((current) => {
			if (current.includes(id)) return current.filter((entry) => entry !== id);
			if (current.length >= 3) return current;
			return [...current, id];
		});
	}, []);

	const move = useCallback((index: number, delta: -1 | 1) => {
		setSelected((current) => {
			const target = index + delta;
			if (target < 0 || target >= current.length) return current;
			const next = [...current];
			const [item] = next.splice(index, 1);
			next.splice(target, 0, item);
			return next;
		});
	}, []);

	const mapping = selected
		.map((id, index) => ({ id, letter: "ABC"[index] }))
		.map((entry) => ({
			...entry,
			site: byId.get(entry.id),
		}))
		.filter(
			(entry): entry is typeof entry & { site: TopSite } =>
				entry.site !== undefined,
		);
	const canApply = mapping.length >= 2 && mapping.length <= 3;

	const apply = useCallback(() => {
		if (!canApply) return;
		onApply(
			mapping.map((entry) => ({
				lon: entry.site.lon,
				lat: entry.site.lat,
			})),
		);
		setConfirming(false);
		setSelected([]);
	}, [canApply, mapping, onApply]);

	const nothingToReplace =
		currentCenters.length === 0 && !hasFinance && !scopeWarning;

	return (
		<section
			id="top-sites-panel"
			hidden={!open}
			className="study-panel study-compare-top study-compare-noprint"
			aria-labelledby="compare-top-title"
			data-testid="top-panel"
		>
			<div className="study-compare-top-head">
				<h2 id="compare-top-title">{text.title}</h2>
				<button
					type="button"
					data-testid="top-close"
					aria-expanded={open}
					onClick={() => onOpenChange(!open)}
				>
					{open ? text.close : text.open}
				</button>
			</div>
			{open && (
				<>
					<fieldset className="study-compare-top-config">
						<legend>{text.config}</legend>
						<p className="hue-hint">
							{text.industry}: {industryLabel(industry, locale)} · {text.radius}
							: {Math.round(radiusKm * 1000)} m · {text.weights}:{" "}
							{weights.demand}/{weights.competition}/{weights.access}
						</p>
						<div className="study-compare-top-row">
							<label className="study-compare-inline-field">
								<span>{text.scope}</span>
								<select
									data-testid="top-ward"
									value={scopeCode}
									onChange={(event) => setScopeCode(event.target.value)}
								>
									<option value="">{text.city}</option>
									{wardOptions.map((ward) => (
										<option key={ward.code} value={ward.code}>
											{ward.name} ({ward.code})
										</option>
									))}
								</select>
							</label>
							<label className="study-compare-inline-field">
								<span>{text.candidateMode}</span>
								<select
									data-testid="top-candidate-mode"
									value={candidateMode}
									onChange={(event) =>
										setCandidateMode(event.target.value as SiteCandidateMode)
									}
								>
									<option value="poi">{text.candidateModePoi}</option>
									<option value="hex_grid">{text.candidateModeHex}</option>
									<option value="verified_premises">
										{text.candidateModeVerified}
									</option>
								</select>
							</label>
							<label>
								<input
									type="checkbox"
									checked={diverse}
									onChange={(event) => setDiverse(event.target.checked)}
								/>
								{diverse ? text.diverse : text.pure}
							</label>
						</div>
						<p className="hue-hint">
							{scopeWards.length
								? fill(text.suggested, {
										names: scopeWards
											.map(
												(code) =>
													wardOptions.find((ward) => ward.code === code)
														?.name ?? code,
											)
											.join(", "),
									})
								: text.changingScope}{" "}
							{diverse &&
								text.minDistance.replace(
									"{metres}",
									String(Math.min(250, radiusKm * 500)),
								)}{" "}
							{candidateMode === "hex_grid"
								? text.biasHex
								: candidateMode === "verified_premises"
									? text.biasVerified
									: text.bias}
						</p>
					</fieldset>
					{walking ? (
						<div className="study-actions" role="status">
							<span>{text.walking}</span>
							<button type="button" onClick={onSwitchToRadius}>
								{text.switchRadius}
							</button>
						</div>
					) : waiting ? (
						<p role="status">{text.loading}</p>
					) : null}
					<div className="study-actions">
						<button
							type="button"
							data-testid="top-run"
							disabled={!valid || walking || phase.kind === "running"}
							aria-busy={phase.kind === "running"}
							onClick={() => void run()}
						>
							{phase.kind === "running"
								? fill(text.progress, {
										done: String(phase.done),
										total: String(phase.total),
									})
								: text.run}
						</button>
						{waiting || phase.kind === "running" ? (
							<button type="button" data-testid="top-cancel" onClick={cancel}>
								{text.cancel}
							</button>
						) : null}
					</div>
					{!valid && (
						<p role="alert">
							{locale === "vi"
								? "Chọn bán kính 250, 500, 750 hoặc 1.000 m và nhập trọng số không âm có tổng 100%."
								: "Choose 250, 500, 750 or 1,000 m and non-negative weights adding up to 100%."}
						</p>
					)}{" "}
					{phase.kind === "failed" ? (
						<p className="hue-hint" role="alert">
							{text.runFailed}{" "}
							<button type="button" onClick={() => void run()}>
								{text.run}
							</button>
						</p>
					) : null}
					{stale ? (
						<p className="hue-hint" role="status">
							{text.stale}
						</p>
					) : null}
					{run_ ? (
						<div data-testid="top-results" className="top-results">
							{run_.sites.some((site) => site.stability?.best != null) && (
								<p>
									{locale === "vi"
										? `Độ ổn định trong nhóm ${run_.sites.length} mốc đã chọn. Không xếp hạng lại toàn thành phố.`
										: `Stability among the ${run_.sites.length} selected sites. Not a citywide reranking.`}
								</p>
							)}
							<p className="hue-hint">
								{locale === "vi"
									? `Đã quét ${run_.examined} ${
											run_.candidateMode === "hex_grid"
												? "tâm lục giác"
												: run_.candidateMode === "verified_premises"
													? "mặt bằng tham chiếu"
													: "POI"
										} · `
									: `Scanned ${run_.examined} ${
											run_.candidateMode === "hex_grid"
												? "hex centers"
												: run_.candidateMode === "verified_premises"
													? "reference premises"
													: "POIs"
										} · `}
								{fill(text.counts, {
									valid: String(run_.valid),
									scored: String(run_.scored),
									eligible: String(run_.eligible),
									selected: String(run_.sites.length),
								})}
							</p>
							<p className="hue-hint">
								{fill(text.runMeta, {
									wardName: run_.wardName || text.city,
								})}
							</p>
							{run_.rankingFormulaVersion ? (
								<p className="hue-hint">{text.smoothedNote}</p>
							) : null}
							{run_.sites.length === 0 ? (
								<p className="hue-hint" role="status">
									{(run_.lowEvidenceCount ?? 0) > 0
										? fill(text.noQualifiedButLow, {
												count: String(run_.lowEvidenceCount ?? 0),
											})
										: `${fill(text.none, {
												valid: String(run_.valid),
												scored: String(run_.scored),
											})} ${text.empty} ${reasonList(run_, locale)}`}
								</p>
							) : run_.sites.length < TOP_SITE_LIMIT ? (
								<p className="hue-hint">
									{fill(text.few, {
										count: String(run_.sites.length),
										reasons: reasonList(run_, locale),
									})}
								</p>
							) : null}
							<p className="hue-hint">
								{locale === "vi"
									? `${run_.valid - run_.eligible}/${run_.valid} mốc thiếu điểm. Các lý do có thể chồng lấn.`
									: `${run_.valid - run_.eligible}/${run_.valid} markers unscored. Reasons may overlap.`}
							</p>
							{run_.skipped > 0 ? (
								<p className="hue-hint">
									{fill(text.skipped, { count: String(run_.skipped) })}
								</p>
							) : null}

							<TopSitesMap
								data={data}
								sites={run_.sites}
								radiusKm={radiusKm}
								activeId={expanded}
								onSelect={(id) =>
									setExpanded((old) => (old === id ? null : id))
								}
								locale={locale}
							/>

							<ol className="top-list">
								{run_.sites.map((site, index) => {
									const position = index + 1;
									const sensitivity = site.stability;
									const result = site.result;
									const confidence =
										site.confidence ?? computeSiteConfidence(result);
									const primaryScore = site.smoothedScore ?? result.score;
									const rawScore =
										site.rawScore ?? result.scoreRaw ?? result.score;
									const chosenAt = selected.indexOf(site.id);
									const isOpen = expanded === site.id;
									const coordinates = `${site.lat.toFixed(6)}, ${site.lon.toFixed(6)}`;
									return (
										<li
											key={site.id}
											className="top-row"
											data-testid={`top-row-${position}`}
											data-rank={site.rank}
											data-confidence-tier={confidence.tier}
											data-selected={chosenAt >= 0 || undefined}
										>
											<div className="top-row-head">
												<span className="top-rank">#{position}</span>
												{run_.sites.some(
													(other) =>
														other.id !== site.id && other.rank === site.rank,
												) ? (
													<small>
														{locale === "vi" ? "Đồng hạng" : "Tie"} {site.rank}
													</small>
												) : null}
												<strong>{site.name}</strong>
												<span className="hue-hint">
													{site.wardName || site.wardCode || "—"}
												</span>
												<span
													className="top-confidence-badge"
													data-tier={confidence.tier}
													data-testid={`top-confidence-${position}`}
													title={confidence.reasons
														.map((reason) =>
															confidenceReasonLabel(reason, locale),
														)
														.join("; ")}
												>
													{confidenceTierLabel(confidence.tier, locale)} ·{" "}
													{confidence.score}/100
												</span>
												<span className="top-score">
													{primaryScore === null
														? "—"
														: `${primaryScore.toFixed(1)}/100`}
													{site.smoothedScore !== undefined &&
													rawScore !== null ? (
														<small className="top-score-raw">
															{" "}
															({text.rawV2}: {rawScore.toFixed(1)})
														</small>
													) : null}
												</span>
											</div>
											{(() => {
												const coverage = topSiteCoverage(site);
												return (
													<div
														className="top-warning"
														data-testid={`top-coverage-${position}`}
													>
														<p>
															{fill(text.coverage, {
																same:
																	coverage.recordedSameIndustry === null
																		? "—"
																		: String(coverage.recordedSameIndustry),
																all: String(coverage.referencePoiCount),
															})}
														</p>
														{coverage.recordedSameIndustry === 0 ? (
															<p>{text.zeroRecorded}</p>
														) : null}
														{coverage.thinSample ? <p>{text.thin}</p> : null}
														<p>
															{text.sourceDate.replace(
																"{date}",
																run_.poiSourceDate ?? "—",
															)}{" "}
															{run_.sites.length > 1 &&
															sensitivity &&
															sensitivity.best !== null ? (
																<>
																	{locale === "vi"
																		? "Hạng trong nhóm cố định"
																		: "Fixed shortlist rank"}
																	: {sensitivity.best}–{sensitivity.worst} ·{" "}
																	{4 - sensitivity.missing}/4{" "}
																	{locale === "vi"
																		? "cấu hình có điểm"
																		: "configurations scored"}{" "}
																	· 500/750 m × 40/35/25, 60/20/20:{" "}
																	{sensitivity.ranks
																		.map((rank) => rank ?? "—")
																		.join(" → ")}
																</>
															) : (
																text.stability
															)}
														</p>
														<p>
															{text.notRental} {text.verify}
														</p>
													</div>
												);
											})()}
											{result.reason ? (
												<span className="top-warning">
													{fill(text.missing, {
														reason: formatTopReason(result.reason, locale),
													})}
												</span>
											) : null}
											<div className="study-actions">
												<button
													type="button"
													data-testid={`top-select-${position}`}
													aria-pressed={chosenAt >= 0}
													disabled={chosenAt < 0 && selected.length >= 3}
													onClick={() => toggleSelect(site.id)}
												>
													{text.select}
												</button>
												{onLocate ? (
													<button
														type="button"
														onClick={() => {
															onLocate(site);
															setExpanded(site.id);
														}}
													>
														{text.locate}
													</button>
												) : null}
												<button
													type="button"
													aria-expanded={isOpen}
													onClick={() =>
														setExpanded((old) =>
															old === site.id ? null : site.id,
														)
													}
												>
													{isOpen ? text.hideDetails : text.details}
												</button>
											</div>
											{isOpen ? (
												<div className="top-details">
													<p>
														{text.coords}: <code>{coordinates}</code>{" "}
														<button
															type="button"
															onClick={() => {
																void navigator.clipboard
																	?.writeText(coordinates)
																	.then(() => setCopied(site.id))
																	.catch(() => setCopied(null));
															}}
														>
															{copied === site.id
																? text.copied
																: text.copyCoords}
														</button>
													</p>
													<p>
														{text.axes}:{" "}
														{result.percentiles
															? locale === "vi"
																? `Nhu cầu ${result.percentiles.demand.toFixed(1)} · Cạnh tranh ${result.percentiles.competition.toFixed(1)} · Tiếp cận ${result.percentiles.access.toFixed(1)}`
																: `Demand ${result.percentiles.demand.toFixed(1)} · Competition ${result.percentiles.competition.toFixed(1)} · Access ${result.percentiles.access.toFixed(1)}`
															: "—"}
													</p>
													<p>
														{text.opponents}:{" "}
														{result.countedCompetitorCount ?? "—"} ·{" "}
														{text.sample}: {result.matchedPoiCount ?? "—"} ·{" "}
														{text.access}:{" "}
														{result.nearestMajorRoad
															? `${Math.round(result.nearestMajorRoad.meters)} m`
															: "—"}
													</p>
													<p>
														{text.why}:{" "}
														{axisLead(site, weights, text, locale) ?? "—"}
													</p>
													<p>
														{confidenceTierLabel(confidence.tier, locale)} (
														{confidence.score}/100):{" "}
														{confidence.reasons
															.map((reason) =>
																confidenceReasonLabel(reason, locale),
															)
															.join("; ")}
													</p>
												</div>
											) : null}
										</li>
									);
								})}
							</ol>

							{(run_.lowEvidenceSites?.length ?? 0) > 0 ||
							(run_.lowEvidenceCount ?? 0) > 0 ? (
								<details
									className="top-low-evidence"
									data-testid="top-low-evidence"
								>
									<summary>
										{fill(text.lowEvidenceTitle, {
											count: String(
												run_.lowEvidenceCount ??
													run_.lowEvidenceSites?.length ??
													0,
											),
										})}
									</summary>
									<p className="hue-hint">{text.lowEvidenceNote}</p>
									<ol className="top-list top-low-evidence-list">
										{(run_.lowEvidenceSites ?? []).map((site, index) => {
											const confidence =
												site.confidence ?? computeSiteConfidence(site.result);
											const primaryScore =
												site.smoothedScore ?? site.result.score;
											const rawScore =
												site.rawScore ??
												site.result.scoreRaw ??
												site.result.score;
											return (
												<li
													key={site.id}
													className="top-row top-row-low-evidence"
													data-confidence-tier={confidence.tier}
												>
													<div className="top-row-head">
														<span className="top-rank">#{index + 1}</span>
														<strong>{site.name}</strong>
														<span className="hue-hint">
															{site.wardName || site.wardCode || "—"}
														</span>
														<span
															className="top-confidence-badge"
															data-tier="low"
														>
															{confidenceTierLabel("low", locale)} ·{" "}
															{confidence.score}/100
														</span>
														<span className="top-score">
															{primaryScore === null
																? "—"
																: `${primaryScore.toFixed(1)}/100`}
															{rawScore !== null ? (
																<small className="top-score-raw">
																	{" "}
																	({text.rawV2}: {rawScore.toFixed(1)})
																</small>
															) : null}
														</span>
													</div>
													<p className="hue-hint">
														{fill(text.coverage, {
															same: String(confidence.recordedSameIndustry),
															all: String(confidence.referencePoiCount),
														})}
													</p>
													{onLocate ? (
														<div className="study-actions">
															<button
																type="button"
																onClick={() => onLocate(site)}
															>
																{text.locate}
															</button>
														</div>
													) : null}
												</li>
											);
										})}
									</ol>
								</details>
							) : null}

							<div className="study-compare-top-selection">
								<h3>{text.selection}</h3>
								{mapping.length ? (
									<ul>
										{mapping.map((entry, index) => (
											<li key={entry.id}>
												<span>
													{fill(text.mapping, {
														rank: `#${run_.sites.indexOf(entry.site) + 1}`,
														letter: entry.letter,
													})}
												</span>
												<span>{entry.site.name}</span>
												<button
													type="button"
													disabled={index === 0}
													onClick={() => move(index, -1)}
												>
													{text.reorderUp}
												</button>
												<button
													type="button"
													disabled={index === mapping.length - 1}
													onClick={() => move(index, 1)}
												>
													{text.reorderDown}
												</button>
												<button
													type="button"
													onClick={() => toggleSelect(entry.id)}
												>
													{text.remove}
												</button>
											</li>
										))}
									</ul>
								) : (
									<p className="hue-hint">{text.applyHint}</p>
								)}
								<div className="study-actions">
									<button
										type="button"
										data-testid="top-apply"
										disabled={!canApply}
										onClick={() => {
											if (nothingToReplace) apply();
											else setConfirming(true);
										}}
									>
										{text.apply}
									</button>
									{pdf?.(text.openPdf)}
								</div>
								{confirming ? (
									<div className="study-compare-top-confirm" role="alertdialog">
										{scopeWarning && <p>{scopeWarning}</p>}
										<p>
											{locale === "vi" ? "Thay ghim" : "Replace pins"}{" "}
											{currentCenters.map((_, i) => "ABC"[i]).join("/")}{" "}
											{hasFinance
												? locale === "vi"
													? "và xóa số liệu tài chính"
													: "and clear financial inputs"
												: ""}
											?
										</p>
										<div className="study-actions">
											<button type="button" onClick={apply}>
												{text.confirm}
											</button>
											<button
												type="button"
												onClick={() => setConfirming(false)}
											>
												{text.discard}
											</button>
										</div>
									</div>
								) : null}
							</div>
						</div>
					) : null}
				</>
			)}
		</section>
	);
}
