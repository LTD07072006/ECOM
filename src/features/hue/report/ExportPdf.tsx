"use client";

import {
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import type { CompareAnalysis } from "../compare-analysis";
import { industryLabel } from "../competition";
import { readCollection } from "../dataset-loading";
import type { Data } from "../model";
import type { TopRun } from "../site-ranking";
import {
	buildCompareReportSnapshot,
	defaultReportTitle,
	topAnalysisCompatibility,
} from "./compare-snapshot";
import "./export-pdf.css";
import {
	buildResearchReportAddon,
	type ResearchReportAddon,
} from "../research-flow/report-addon";
import { REPORT_COPY } from "./pdf-copy";

const copy = {
	vi: {
		open: "Tải PDF nâng cao",
		dialogTitle: "Xuất báo cáo PDF",
		close: "Đóng",
		titleLabel: "Tiêu đề báo cáo",
		scopeLabel: "Phạm vi đang áp dụng",
		scopeAll: "Toàn TP Huế",
		scopeWard: "Phường/xã {ward}",
		scopeSites: "Điểm A/B/C: {sites}",
		scopeSitesNone: "Chưa có điểm A/B/C",
		scopeTop: "Top 5: {count} vị trí · {scored} đã chấm · {valid} hợp lệ",
		optionsLegend: "Nội dung đưa vào báo cáo",
		mapOption: "Bản đồ vị trí",
		comparisonOption: "Chi tiết so sánh A/B/C",
		methodOption: "Phụ lục phương pháp",
		financeOption: "Số liệu tài chính do bạn nhập",
		financeUnavailable: "Chưa có dữ liệu tài chính để đưa vào báo cáo.",
		mapUnavailable: "Không có ghim nào để vẽ bản đồ.",
		staleTitle:
			"Top 5 và so sánh đang khác phiên dữ liệu hoặc cấu hình chấm điểm.",
		staleBody:
			"Hãy tính lại Top 5, hoặc chọn xuất riêng phần còn hợp lệ. Bộ lọc không tự thay đổi.",
		staleReasonsLabel: "Khác: {reasons}",
		reasons: {
			"data-version": "phiên bản dữ liệu",
			"formula-version": "công thức chấm điểm",
			industry: "ngành",
			radius: "bán kính",
			weights: "trọng số",
		},
		staleTopChoice: "Chỉ xuất Top 5",
		staleComparisonChoice: "Chỉ xuất so sánh A/B/C",
		emptyTitle: "Chưa có dữ liệu để xuất báo cáo.",
		emptyBody:
			"Chọn ít nhất hai điểm A/B/C hoặc chạy Tìm Top 5 trước khi tải PDF.",
		noContent: "Hãy chọn ít nhất một phần dữ liệu để xuất.",
		missingRoads:
			"Lớp đường chưa nạp: điểm tiếp cận sẽ ghi rõ phần thiếu, không thay bằng 0.",
		missingPois:
			"Lớp POI chưa nạp: số đối thủ sẽ ghi rõ phần thiếu, không thay bằng 0.",
		topNoValid:
			"Top 5 chưa có vị trí nào đủ điểm hợp lệ; báo cáo sẽ nêu rõ nguyên nhân thiếu dữ liệu.",
		download: "Tải PDF",
		downloadOnePage: "Tải tóm tắt quyết định 1 trang A4",
		generating: "Đang tạo PDF…",
		done: "Đã tạo tệp PDF. Có thể tải lại nếu cần.",
		downloadAgain: "Tải lại PDF",
		errorPrefix:
			"Không tạo được PDF: {message}. Kết quả trên màn hình vẫn giữ nguyên; hãy thử lại hoặc dùng nút in.",
		printFallback: "In báo cáo",
		privacyNote:
			"Báo cáo không tự chèn ghi chú riêng, bản nháp thực địa, lịch sử AI hay vị trí GPS cá nhân.",
		fromTopHint: "Xuất kèm kết quả Top 5 đang xem.",
	},
	en: {
		open: "Download advanced PDF",
		dialogTitle: "Export PDF report",
		close: "Close",
		titleLabel: "Report title",
		scopeLabel: "Scope in use",
		scopeAll: "All of Huế",
		scopeWard: "Ward/commune {ward}",
		scopeSites: "A/B/C sites: {sites}",
		scopeSitesNone: "No A/B/C sites yet",
		scopeTop: "Top 5: {count} sites · {scored} scored · {valid} valid",
		optionsLegend: "Report contents",
		mapOption: "Location map",
		comparisonOption: "A/B/C comparison details",
		methodOption: "Method appendix",
		financeOption: "Financial inputs you entered",
		financeUnavailable: "No financial inputs to include yet.",
		mapUnavailable: "No pins to draw on the map.",
		staleTitle:
			"Top 5 and the comparison come from different data versions or scoring settings.",
		staleBody:
			"Recompute Top 5, or export only the part that is still valid. Filters are not changed automatically.",
		staleReasonsLabel: "Different: {reasons}",
		reasons: {
			"data-version": "data version",
			"formula-version": "scoring formula",
			industry: "industry",
			radius: "radius",
			weights: "weights",
		},
		staleTopChoice: "Export Top 5 only",
		staleComparisonChoice: "Export A/B/C comparison only",
		emptyTitle: "There is no result to export yet.",
		emptyBody:
			"Select at least two A/B/C sites or run Find Top 5 before downloading a PDF.",
		noContent: "Select at least one part of the report to export.",
		missingRoads:
			"The road layer is not loaded: accessibility will be reported as missing, not as zero.",
		missingPois:
			"The POI layer is not loaded: competitor counts will be reported as missing, not as zero.",
		topNoValid:
			"Top 5 has no valid scored site yet; the report will clearly explain what data is missing.",
		download: "Download PDF",
		downloadOnePage: "Download 1-page A4 decision brief",
		generating: "Generating PDF…",
		done: "The PDF was created. You can download it again if needed.",
		downloadAgain: "Download PDF again",
		errorPrefix:
			"Could not create the PDF: {message}. Results on screen are unchanged; try again or use the print button.",
		printFallback: "Print report",
		privacyNote:
			"The report never adds private notes, field drafts, AI history or personal GPS locations.",
		fromTopHint: "Exports the Top 5 result currently on screen.",
	},
} as const;

type Copy = {
	[K in keyof (typeof copy)["vi"]]: (typeof copy)["vi"][K];
};

function fill(template: string, values: Record<string, string>): string {
	return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

function formatRadius(radiusKm: number, locale: "vi" | "en"): string {
	const meters = Math.round(radiusKm * 1000);
	if (meters < 1000) return `${meters} m`;
	const km = Number.isInteger(radiusKm)
		? String(radiusKm)
		: String(radiusKm).replace(".", locale === "vi" ? "," : ".");
	return `${km} km`;
}

export type ExportPdfProps = {
	data: Data;
	analysis: CompareAnalysis;
	top: TopRun | null;
	locale: "vi" | "en";
	fromTop?: boolean;
	openLabel?: string;
	researchAddon?: ResearchReportAddon | null;
	topResearchAddon?: ResearchReportAddon | null;
};

export function ExportPdf({
	data,
	analysis,
	top,
	locale,
	fromTop = false,
	openLabel,
	researchAddon,
	topResearchAddon,
}: ExportPdfProps) {
	const t = copy[locale] as Copy;
	const trigger = useRef<HTMLButtonElement>(null);
	const dialogId = useId();
	const dialogTitleId = useId();
	const [open, setOpen] = useState(false);
	const [title, setTitle] = useState(() =>
		defaultReportTitle(analysis, locale),
	);
	const titleTouched = useRef(false);
	const [includeMap, setIncludeMap] = useState(true);
	const [includeComparison, setIncludeComparison] = useState(
		analysis.sites.length > 0,
	);
	const [includeMethod, setIncludeMethod] = useState(true);
	const [includeFinance, setIncludeFinance] = useState(false);
	const [includeResearchAddon, setIncludeResearchAddon] = useState(true);
	const [staleChoice, setStaleChoice] = useState<"top" | "comparison">(
		fromTop ? "top" : "comparison",
	);
	const [busy, setBusy] = useState(false);
	const busyRef = useRef(false);
	const [status, setStatus] = useState<"idle" | "working" | "done">("idle");
	const [error, setError] = useState<string | null>(null);

	const hasComparison = analysis.sites.length > 0;
	const hasTop = top !== null && top.sites.length > 0;
	const isEmpty = !hasComparison && !hasTop;
	const staleResult = useMemo(
		() =>
			top && hasComparison ? topAnalysisCompatibility(analysis, top) : null,
		[top, hasComparison, analysis],
	);
	const stale = Boolean(staleResult && !staleResult.compatible);
	const financeAvailable =
		hasComparison &&
		(analysis.verdict.financeConflict.status !== "missing" ||
			Boolean(researchAddon?.siteFinance?.length));

	useEffect(() => {
		if (!titleTouched.current)
			setTitle(
				defaultReportTitle(
					stale && staleChoice === "top" && top ? top : analysis,
					locale,
				),
			);
	}, [analysis, locale, stale, staleChoice, top]);

	useEffect(() => {
		setIncludeComparison(analysis.sites.length > 0);
		setIncludeFinance(false);
	}, [analysis.sites.length]);

	useEffect(() => {
		if (stale) setStaleChoice(fromTop ? "top" : "comparison");
	}, [stale, fromTop]);

	const closeDialog = useCallback(() => {
		if (busyRef.current) return;
		setOpen(false);
		trigger.current?.focus({ preventScroll: true });
	}, []);

	useEffect(() => {
		if (!open) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") closeDialog();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, closeDialog]);

	const effectiveComparison = stale
		? staleChoice === "comparison"
		: includeComparison && hasComparison;
	const effectiveTop = stale
		? staleChoice === "top" && top
			? top
			: null
		: hasTop
			? top
			: null;
	const availablePins =
		(effectiveComparison && analysis.sites.length > 0) ||
		Boolean(effectiveTop && effectiveTop.sites.length > 0);
	const effectiveMap = includeMap && availablePins;
	const effectiveFinance =
		includeFinance && effectiveComparison && financeAvailable;
	const willHaveContent =
		effectiveComparison ||
		(effectiveTop !== null && effectiveTop.sites.length > 0);
	const disabled = isEmpty || !willHaveContent || busy;

	const openDialog = () => {
		setIncludeFinance(false);
		setError(null);
		setStatus("idle");
		setOpen(true);
	};

	const buildFrozenSnapshot = async (withMapWater: boolean) => {
		// Capture this render’s inputs and export time before loading optional local geometry.
		const createdAt = new Date();
		const water =
			withMapWater && effectiveMap
				? await readCollection(
						"/hue/local/water.geojson",
						AbortSignal.timeout(4000),
					).catch(() => undefined)
				: undefined;
		const resolvedAddon = includeResearchAddon
			? researchAddon
				? effectiveFinance
					? researchAddon
					: {
							...researchAddon,
							financeIncluded: false,
							financeSummary: null,
						}
				: buildResearchReportAddon({ locale, includeFinance: false })
			: null;
		const resolvedTopAddon = includeResearchAddon
			? topResearchAddon
				? {
						...topResearchAddon,
						financeIncluded: false,
						financeSummary: null,
					}
				: undefined
			: null;
		return buildCompareReportSnapshot({
			createdAt,
			data: { ...data, water },
			analysis,
			top: stale && staleChoice === "comparison" ? null : effectiveTop,
			locale,
			title: title.trim(),
			includeComparison: effectiveComparison,
			includeMap: withMapWater && effectiveMap,
			includeMethod,
			includeFinance: effectiveFinance,
			researchAddon: resolvedAddon,
			topResearchAddon: resolvedTopAddon,
		});
	};

	const handleDownload = async () => {
		if (busyRef.current || disabled) return;
		busyRef.current = true;
		setBusy(true);
		setError(null);
		setStatus("working");
		try {
			const snapshot = await buildFrozenSnapshot(true);
			const { downloadPdf } = await import("./export-pdf");
			await downloadPdf(snapshot);
			setStatus("done");
		} catch (cause) {
			setStatus("idle");
			setError(
				cause instanceof Error && cause.message
					? cause.message
					: locale === "vi"
						? "Lỗi không xác định"
						: "Unknown error",
			);
		} finally {
			busyRef.current = false;
			setBusy(false);
		}
	};

	const handleDownloadOnePage = async () => {
		if (busyRef.current || (open ? disabled : !hasComparison || stale)) return;
		busyRef.current = true;
		setBusy(true);
		setError(null);
		setStatus("working");
		try {
			// Quick export never reuses private choices or a title from the dialog.
			const snapshot = open
				? await buildFrozenSnapshot(false)
				: buildCompareReportSnapshot({
						createdAt: new Date(),
						data,
						analysis,
						locale,
						top: null,
						title: defaultReportTitle(analysis, locale),
						includeComparison: true,
						includeMap: false,
						includeMethod: true,
						includeFinance: false,
					});
			const { downloadOnePageDecisionPdf } = await import("./export-pdf");
			await downloadOnePageDecisionPdf(snapshot);
			setStatus("done");
		} catch (cause) {
			setStatus("idle");
			setError(
				cause instanceof Error && cause.message
					? cause.message
					: locale === "vi"
						? "Lỗi không xác định"
						: "Unknown error",
			);
		} finally {
			busyRef.current = false;
			setBusy(false);
		}
	};

	const handlePrint = () => {
		if (typeof window !== "undefined") window.print();
	};

	const config = effectiveTop ?? analysis;
	const scopeText = effectiveTop?.wardCode
		? fill(t.scopeWard, {
				ward: effectiveTop.wardName || effectiveTop.wardCode,
			})
		: t.scopeAll;
	const sitesText = hasComparison
		? analysis.sites.map((site) => `${site.letter} · ${site.name}`).join(", ")
		: t.scopeSitesNone;
	const staleReasonText = staleResult
		? staleResult.reasons.map((reason) => t.reasons[reason]).join(", ")
		: "";

	return (
		<div className="hue-pdf-export">
			{!fromTop && hasComparison && !stale && !open && (
				<>
					<button
						type="button"
						className="hue-pdf-open hue-pdf-quick"
						data-testid="pdf-quick-a4"
						disabled={busy}
						onClick={handleDownloadOnePage}
					>
						{locale === "vi"
							? "Tải PDF A4 · 1 trang"
							: "Download A4 PDF · 1 page"}
					</button>
					<span role="status">
						{busy ? t.generating : status === "done" ? t.done : ""}
					</span>
					{error && (
						<span role="alert">{fill(t.errorPrefix, { message: error })}</span>
					)}
				</>
			)}
			<button
				type="button"
				ref={trigger}
				className="hue-pdf-open"
				data-testid="pdf-open"
				aria-expanded={open}
				aria-controls={dialogId}
				disabled={busy}
				onClick={openDialog}
			>
				{openLabel ?? t.open}
			</button>
			<div
				id={dialogId}
				className="hue-pdf-overlay"
				role="dialog"
				aria-modal="true"
				aria-labelledby={dialogTitleId}
				data-testid="pdf-dialog"
				hidden={!open}
			>
				<div className="hue-pdf-panel">
					<header className="hue-pdf-head">
						<h3 id={dialogTitleId}>{t.dialogTitle}</h3>
						<button
							type="button"
							className="hue-pdf-close"
							onClick={closeDialog}
							disabled={busy}
						>
							{t.close}
						</button>
					</header>
					{fromTop ? <p className="hue-hint">{t.fromTopHint}</p> : null}
					<label className="hue-pdf-field">
						<span>{t.titleLabel}</span>
						<input
							type="text"
							data-testid="pdf-title"
							value={title}
							maxLength={160}
							disabled={busy}
							onChange={(event) => {
								titleTouched.current = true;
								setTitle(event.target.value);
							}}
						/>
					</label>
					<div className="hue-pdf-scope" data-testid="pdf-scope">
						<p>
							<strong>{t.scopeLabel}:</strong>{" "}
							{industryLabel(config.industry, locale)} ·{" "}
							{formatRadius(config.radiusKm, locale)} · {scopeText}
						</p>
						<p>
							{hasComparison
								? fill(t.scopeSites, { sites: sitesText })
								: t.scopeSitesNone}
						</p>
						{top ? (
							<p>
								{fill(t.scopeTop, {
									count: String(top.sites.length),
									scored: String(top.scored),
									valid: String(top.valid),
								})}
							</p>
						) : null}
					</div>
					{isEmpty ? (
						<p className="hue-pdf-empty" data-testid="pdf-empty">
							<strong>{t.emptyTitle}</strong> {t.emptyBody}
						</p>
					) : null}
					{stale ? (
						<div className="hue-pdf-stale" data-testid="pdf-stale" role="alert">
							<p>
								<strong>{t.staleTitle}</strong>
							</p>
							<p>{t.staleBody}</p>
							<p>{fill(t.staleReasonsLabel, { reasons: staleReasonText })}</p>
							<fieldset className="hue-pdf-stale-choices">
								<legend>{t.optionsLegend}</legend>
								<label>
									<input
										type="radio"
										name="hue-pdf-stale-part"
										data-testid="pdf-stale-top"
										checked={staleChoice === "top"}
										disabled={busy}
										onChange={() => setStaleChoice("top")}
									/>{" "}
									{t.staleTopChoice}
								</label>
								<label>
									<input
										type="radio"
										name="hue-pdf-stale-part"
										data-testid="pdf-stale-comparison"
										checked={staleChoice === "comparison"}
										disabled={busy}
										onChange={() => setStaleChoice("comparison")}
									/>{" "}
									{t.staleComparisonChoice}
								</label>
							</fieldset>
						</div>
					) : null}
					{!isEmpty ? (
						<fieldset className="hue-pdf-options">
							<legend>{t.optionsLegend}</legend>
							<label>
								<input
									type="checkbox"
									data-testid="pdf-map"
									checked={effectiveMap}
									disabled={!availablePins || busy}
									onChange={(event) => setIncludeMap(event.target.checked)}
								/>{" "}
								{t.mapOption}
							</label>
							{!availablePins ? (
								<span className="hue-hint">{t.mapUnavailable}</span>
							) : null}
							<label>
								<input
									type="checkbox"
									data-testid="pdf-comparison"
									checked={effectiveComparison}
									disabled={!hasComparison || stale || busy}
									onChange={(event) =>
										setIncludeComparison(event.target.checked)
									}
								/>{" "}
								{t.comparisonOption}
							</label>
							<label>
								<input
									type="checkbox"
									data-testid="pdf-method"
									checked={includeMethod}
									disabled={busy}
									onChange={(event) => setIncludeMethod(event.target.checked)}
								/>{" "}
								{t.methodOption}
							</label>
							<label>
								<input
									type="checkbox"
									data-testid="pdf-finance"
									checked={effectiveFinance}
									disabled={!financeAvailable || !effectiveComparison || busy}
									onChange={(event) => setIncludeFinance(event.target.checked)}
								/>{" "}
								{t.financeOption}
							</label>
							<label>
								<input
									type="checkbox"
									data-testid="pdf-research-addon"
									checked={includeResearchAddon}
									disabled={busy}
									onChange={(event) =>
										setIncludeResearchAddon(event.target.checked)
									}
								/>{" "}
								{REPORT_COPY[locale].researchAddonOption}
							</label>
							{!financeAvailable ? (
								<span className="hue-hint">{t.financeUnavailable}</span>
							) : null}
						</fieldset>
					) : null}
					{!isEmpty && hasComparison && !analysis.roadsLoaded ? (
						<p className="hue-pdf-note">{t.missingRoads}</p>
					) : null}
					{!isEmpty && hasComparison && !analysis.poisLoaded ? (
						<p className="hue-pdf-note">{t.missingPois}</p>
					) : null}
					{!isEmpty && top && top.valid === 0 ? (
						<p className="hue-pdf-note">{t.topNoValid}</p>
					) : null}
					<p className="hue-pdf-privacy hue-hint">{t.privacyNote}</p>
					{!isEmpty && !willHaveContent ? (
						<p
							className="hue-pdf-note"
							role="status"
							data-testid="pdf-nocontent"
						>
							{t.noContent}
						</p>
					) : null}
					<div className="hue-pdf-actions">
						<button
							type="button"
							className="hue-pdf-download"
							data-testid="pdf-download"
							disabled={disabled}
							aria-busy={busy}
							onClick={handleDownload}
						>
							{busy
								? t.generating
								: status === "done"
									? t.downloadAgain
									: t.download}
						</button>
						<button
							type="button"
							className="hue-pdf-print"
							data-testid="pdf-download-one-page"
							disabled={disabled}
							aria-busy={busy}
							onClick={handleDownloadOnePage}
						>
							{busy ? t.generating : t.downloadOnePage}
						</button>
						<button
							type="button"
							className="hue-pdf-print"
							data-testid="pdf-print"
							disabled={busy}
							onClick={handlePrint}
						>
							{t.printFallback}
						</button>
					</div>
					<p
						className="hue-pdf-status"
						role="status"
						aria-live="polite"
						data-testid="pdf-status"
					>
						{busy ? t.generating : status === "done" ? t.done : ""}
					</p>
					{error ? (
						<p className="hue-pdf-error" role="alert" data-testid="pdf-error">
							{fill(t.errorPrefix, { message: error })}
						</p>
					) : null}
				</div>
			</div>
		</div>
	);
}
