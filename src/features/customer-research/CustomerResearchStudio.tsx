"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import { ECOM_OPEN_CHAT_EVENT } from "../decision/btl-demo-preset";
import styles from "./customer-research.module.css";
import {
	createUserRecordId,
	customerRecordsToCsv,
	customerRecordsToJson,
	filterCustomerRecords,
	loadStoredCustomerRecords,
	PROVINCE_OPTIONS,
	SECTOR_OPTIONS,
	SEED_CUSTOMER_RECORDS,
	saveStoredCustomerRecords,
	summarizeCustomerResearch,
	summarizeRecordSources,
} from "./data";
import type {
	CustomerResearchFilters,
	CustomerResearchRecord,
	CustomerType,
} from "./types";

const COPY = {
	vi: {
		title: "Nghiên cứu khách hàng & MIS",
		subtitle:
			"Nhu cầu–mong muốn của khách hàng theo tỉnh/phường: phân khúc B2C/B2B, kênh ưa thích, dải WTP và tần suất mua.",
		demoNotice: "Dữ liệu mẫu cho trình diễn",
		tabDashboard: "Tổng quan",
		tabSurvey: "Nhập khảo sát",
		tabMis: "Dữ liệu MIS",
		fProvince: "Tỉnh / Thành phố",
		fWard: "Phường / Xã",
		fType: "Loại khách hàng",
		fSector: "Ngành nghề",
		fKeyword: "Từ khóa (điểm đau, phân khúc…)",
		all: "(Tất cả)",
		reset: "Đặt lại bộ lọc",
		kpiRespondents: "Tổng số người trả lời",
		kpiUnmetAvg: "TB nhu cầu chưa đáp ứng (%)",
		kpiTopChannel: "Kênh dẫn đầu",
		kpiCoverage: "Tỉnh / Phường phủ sóng",
		barUnmetTitle: "Nhu cầu chưa đáp ứng theo tỉnh (%)",
		barChannelTitle: "Ưa thích kênh (TB tỷ lệ mỗi bản ghi)",
		channelNote:
			"Trung bình tỷ lệ của từng bản ghi; bản ghi không nêu kênh tính 0; mẫu số là số bản ghi sau lọc.",
		barWtpTitle: "Dải sẵn sàng chi trả (số bản ghi)",
		barFreqTitle: "Tần suất mua (số bản ghi)",
		sourceLine:
			"Nguồn trong bộ lọc: {seed} bản ghi mẫu · {local} bản ghi người dùng tạo",
		publishedSource:
			"{published} bản ghi đã công bố trên PostGIS (trùng một phần hai nhóm trước)",
		checkingSource: "Đang kiểm tra dữ liệu công bố trên PostGIS",
		unavailableSource:
			"Không thể xác nhận dữ liệu công bố trên PostGIS; vẫn hiển thị dữ liệu đã tải",
		aiButton: "Phân tích insight bằng Trợ lý AI",
		surveyHeading: "Thêm bản ghi khảo sát mới",
		sFieldProvince: "Tỉnh / Thành phố *",
		sFieldWard: "Phường / Xã",
		sFieldSector: "Ngành nghề *",
		sFieldType: "Loại khách hàng *",
		sFieldSegment: "Tên phân khúc",
		sFieldDemographics: "Nhân khẩu học / Thông tin tổ chức",
		sFieldPainPoint: "Điểm đau chính",
		sFieldUnmet: "Mức nhu cầu chưa đáp ứng (%) *",
		sFieldChannels: "Ba kênh ưa thích (tổng % phải bằng 100)",
		sFieldChannelName: "Kênh",
		sFieldChannelShare: "%",
		sFieldWtp: "Dải sẵn sàng chi trả (WTP)",
		sFieldFreq: "Tần suất mua",
		sFieldSample: "Cỡ mẫu n *",
		sSubmit: "Lưu bản ghi",
		sSuccess: "Đã lưu. Chuyển sang tab Tổng quan.",
		channelsMustSum: "Ba giá trị % phải cộng đúng 100 (hiện là {sum}).",
		tableSearchHint: "Bộ lọc áp dụng cho Tổng quan và bảng MIS.",
		thProvince: "Tỉnh",
		thWard: "Phường/Xã",
		thSegment: "Phân khúc",
		thPain: "Điểm đau",
		thUnmet: "Chưa đáp ứng %",
		thChannels: "Kênh",
		thWtp: "WTP",
		thFreq: "Tần suất",
		thN: "n",
		thOrigin: "Nguồn",
		thActions: "",
		delConfirm: "Xóa bản ghi này?",
		restoreSeed: "Khôi phục dữ liệu mẫu",
		restoreConfirm:
			"Sẽ xóa toàn bộ bản ghi do người dùng tạo để trở về dữ liệu mẫu ban đầu. Tiếp tục?",
		exportCsv: "Xuất CSV",
		exportJson: "Xuất JSON",
		originSeed: "mẫu",
		originUser: "người dùng",
		originDb: "PostGIS",
		syncChecking: "Đang đọc lại PostGIS…",
		syncConnected: "PostGIS · {count} bản ghi đã công bố",
		syncLocalOnly: "Chưa đọc được PostGIS — có thể thử lại",
		retry: "Thử lại",
		refreshPostgis: "Đọc lại PostGIS",
		syncError:
			"Không đọc được nghiên cứu đã công bố từ PostGIS. Dữ liệu mẫu và bản ghi trên máy này vẫn dùng được.",
		aiTitle: "Trợ lý với số liệu đang lọc",
		aiNote:
			"Mở trợ lý và điền sẵn câu hỏi từ các chỉ số ở trên; câu trả lời dựa trên dữ liệu đã công bố.",
		aiNoteEmpty:
			"Bộ lọc hiện không còn bản ghi nào — đặt lại bộ lọc để phân tích.",
		emptyTitle: "Không có bản ghi khớp bộ lọc",
		emptyBody:
			"Nới bộ lọc tỉnh, phường, ngành hoặc từ khóa để xem lại số liệu nghiên cứu.",
		syncBtn: "Đồng bộ lên PostGIS & /decision",
		syncRunning: "Đang đồng bộ…",
		syncDone:
			"Đã đồng bộ {count} bản ghi lên PostGIS — sẵn sàng trên /decision.",
		syncFail: "Không thể đồng bộ PostGIS lúc này (dữ liệu vẫn lưu cục bộ).",
		deleteFail:
			"Không xóa được bản ghi trên PostGIS. Bản ghi vẫn được giữ lại.",
		savedPostgis: "Đã lưu & đồng bộ PostGIS — có thể xem ngay trong /decision.",
		viewInDecision: "Xem bằng chứng trong /decision →",
	},
	en: {
		title: "Customer Research & MIS",
		subtitle:
			"Customer needs and wants by province/ward: B2C/B2B segments, preferred channels, WTP bands and purchase frequency.",
		demoNotice: "Sample demo data",
		tabDashboard: "Dashboard",
		tabSurvey: "Survey input",
		tabMis: "MIS table",
		fProvince: "Province / City",
		fWard: "Ward / Commune",
		fType: "Customer type",
		fSector: "Sector",
		fKeyword: "Keyword (pain point, segment…)",
		all: "(All)",
		reset: "Reset filters",
		kpiRespondents: "Total respondents",
		kpiUnmetAvg: "Avg unmet-needs rate (%)",
		kpiTopChannel: "Leading channel",
		kpiCoverage: "Provinces / wards covered",
		barUnmetTitle: "Unmet-needs rate by province (%)",
		barChannelTitle: "Channel preference (mean of record shares)",
		channelNote:
			"Average of each record's own share; records without the channel count 0; denominator is the filtered record count.",
		barWtpTitle: "Willingness-to-pay band (record count)",
		barFreqTitle: "Purchase frequency (record count)",
		sourceLine:
			"Sources in the filtered set: {seed} demo records · {local} user-created records",
		publishedSource:
			"{published} published on PostGIS (partly overlapping the two counts before it)",
		checkingSource: "Checking PostGIS publication",
		unavailableSource:
			"PostGIS publication could not be verified; showing previously loaded data",
		aiButton: "Analyze insights with AI",
		surveyHeading: "Add a new survey record",
		sFieldProvince: "Province / City *",
		sFieldWard: "Ward / Commune",
		sFieldSector: "Sector *",
		sFieldType: "Customer type *",
		sFieldSegment: "Segment label",
		sFieldDemographics: "Demographics / Org info",
		sFieldPainPoint: "Main pain point",
		sFieldUnmet: "Unmet-needs rate (%) *",
		sFieldChannels: "Three preferred channels (shares must sum to 100)",
		sFieldChannelName: "Channel",
		sFieldChannelShare: "%",
		sFieldWtp: "Willingness-to-pay band",
		sFieldFreq: "Purchase frequency",
		sFieldSample: "Sample size n *",
		sSubmit: "Save record",
		sSuccess: "Saved. Switched to Dashboard.",
		channelsMustSum: "The three shares must sum to 100 (currently {sum}).",
		tableSearchHint: "Filters apply to the Dashboard and the MIS table.",
		thProvince: "Province",
		thWard: "Ward",
		thSegment: "Segment",
		thPain: "Pain point",
		thUnmet: "Unmet %",
		thChannels: "Channels",
		thWtp: "WTP",
		thFreq: "Frequency",
		thN: "n",
		thOrigin: "Origin",
		thActions: "",
		delConfirm: "Delete this record?",
		restoreSeed: "Restore sample data",
		restoreConfirm:
			"This clears all user-created records and returns to the original seed set. Continue?",
		exportCsv: "Export CSV",
		exportJson: "Export JSON",
		originSeed: "seed",
		originUser: "user",
		originDb: "PostGIS",
		syncChecking: "Re-reading PostGIS…",
		syncConnected: "PostGIS · {count} published records",
		syncLocalOnly: "PostGIS read failed — retry available",
		retry: "Retry",
		refreshPostgis: "Re-read PostGIS",
		syncError:
			"Could not read published studies from PostGIS. Sample data and records on this device still work.",
		aiTitle: "Assistant on the filtered figures",
		aiNote:
			"Opens the assistant with a question built from the figures above; answers stay grounded in published data.",
		aiNoteEmpty: "No records match these filters — reset them to analyze.",
		emptyTitle: "No records match the filters",
		emptyBody:
			"Loosen the province, ward, sector or keyword filter to see research figures again.",
		syncBtn: "Sync to PostGIS & /decision",
		syncRunning: "Syncing…",
		syncDone: "Synced {count} records to PostGIS — live on /decision.",
		syncFail: "PostGIS sync unavailable right now (saved locally).",
		deleteFail: "Could not retire this record on PostGIS. The record was kept.",
		savedPostgis: "Saved & synced to PostGIS — live on /decision.",
		viewInDecision: "Inspect evidence on /decision →",
	},
};

type TabKey = "dashboard" | "survey" | "mis";

interface ChannelInput {
	id: string;
	channel: string;
	sharePercent: number;
}

const EMPTY_FILTERS: CustomerResearchFilters = {
	provinceCode: "",
	wardQuery: "",
	customerType: "all",
	sector: "",
	keyword: "",
};

/** Client-side read budget; the server render already carries the initial data. */
const REFRESH_TIMEOUT_MS = 8_000;
// Next can restore the same pre-mutation snapshot more than once. A full
// document load resets this flag and already reads the current data on the server.
let researchSnapshotDirty = false;

interface CustomerResearchStudioProps {
	initialMode: "database" | "unavailable";
	initialRecords: CustomerResearchRecord[];
}

function clampInt(value: unknown, min: number, max: number): number {
	const n = Math.round(Number(value));
	if (!Number.isFinite(n)) return min;
	return Math.min(max, Math.max(min, n));
}

function stampDate(): string {
	const d = new Date();
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}${m}${day}`;
}

export function CustomerResearchStudio({
	initialMode,
	initialRecords,
}: CustomerResearchStudioProps) {
	const locale = useLocale();
	const c = COPY[locale];

	const [activeTab, setActiveTab] = useState<TabKey>("dashboard");
	const [filters, setFilters] =
		useState<CustomerResearchFilters>(EMPTY_FILTERS);
	const [userRecords, setUserRecords] = useState<CustomerResearchRecord[]>([]);
	const [dbRecords, setDbRecords] =
		useState<CustomerResearchRecord[]>(initialRecords);
	const [dbMode, setDbMode] = useState<"checking" | "database" | "unavailable">(
		initialMode,
	);
	const [syncing, setSyncing] = useState(false);
	const [submitStatus, setSubmitStatus] = useState<string | null>(null);
	const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const userRecordsRef = useRef<CustomerResearchRecord[]>([]);
	userRecordsRef.current = userRecords;
	const readVersion = useRef(0);

	const showFlashStatus = useCallback((msg: string) => {
		setSubmitStatus(msg);
		if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
		statusTimerRef.current = setTimeout(() => setSubmitStatus(null), 5000);
	}, []);

	const refreshFromPostgis = useCallback(async () => {
		const version = ++readVersion.current;
		setDbMode("checking");
		try {
			const response = await fetch("/api/customer-research/surveys", {
				signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
			});
			if (version !== readVersion.current) return;
			if (!response.ok) {
				setDbMode("unavailable");
				return;
			}
			const body = (await response.json()) as {
				data?: {
					mode?: "database" | "unavailable";
					records?: CustomerResearchRecord[];
				};
			};
			if (version !== readVersion.current) return;
			if (body.data?.mode === "database") {
				setDbMode("database");
				setDbRecords(body.data.records ?? []);
			} else {
				setDbMode("unavailable");
			}
		} catch {
			if (version === readVersion.current) setDbMode("unavailable");
		}
	}, []);

	useEffect(() => {
		setUserRecords(loadStoredCustomerRecords());
		function refreshStaleSnapshot() {
			if (researchSnapshotDirty) void refreshFromPostgis();
		}
		function onPageShow(event: PageTransitionEvent) {
			if (event.persisted) refreshStaleSnapshot();
		}
		refreshStaleSnapshot();
		window.addEventListener("pageshow", onPageShow);
		return () => window.removeEventListener("pageshow", onPageShow);
	}, [refreshFromPostgis]);

	useEffect(
		() => () => {
			if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
		},
		[],
	);

	const syncedIdSet = useMemo(
		() => new Set(dbRecords.map((item) => item.id)),
		[dbRecords],
	);

	const allMergedRecords = useMemo<CustomerResearchRecord[]>(() => {
		const byId = new Map<string, CustomerResearchRecord>();
		for (const item of SEED_CUSTOMER_RECORDS) byId.set(item.id, item);
		for (const item of dbRecords) byId.set(item.id, item);
		for (const item of userRecords) byId.set(item.id, item);
		return Array.from(byId.values());
	}, [dbRecords, userRecords]);

	const records = useMemo<CustomerResearchRecord[]>(() => {
		return filterCustomerRecords(allMergedRecords, filters);
	}, [allMergedRecords, filters]);

	const summary = useMemo(() => summarizeCustomerResearch(records), [records]);

	const barsByProvince = useMemo(() => {
		const map = new Map<
			string,
			{ name: string; total: number; count: number }
		>();
		for (const r of records) {
			const entry = map.get(r.provinceCode) ?? {
				name: r.provinceName || r.provinceCode,
				total: 0,
				count: 0,
			};
			entry.total += r.unmetNeedsRate;
			entry.count += 1;
			map.set(r.provinceCode, entry);
		}
		return Array.from(map.values())
			.map((v) => ({ label: v.name, value: v.count ? v.total / v.count : 0 }))
			.sort((a, b) => b.value - a.value);
	}, [records]);

	// The mean per channel already carries the honest denominator (data.ts),
	// so charts read straight off the summary instead of summing shares.
	const channelRows = useMemo(
		() =>
			summary.byChannel.slice(0, 8).map(({ channel, avgSharePercent }) => ({
				label: channel,
				value: avgSharePercent,
			})),
		[summary],
	);

	const wtpRows = useMemo(
		() =>
			summary.byWtpBand.map(({ band, count }) => ({
				label: band,
				value: count,
			})),
		[summary],
	);

	const frequencyRows = useMemo(
		() =>
			summary.byFrequency.map(({ frequency, count }) => ({
				label: frequency,
				value: count,
			})),
		[summary],
	);

	const sourceSummary = useMemo(
		() =>
			summarizeRecordSources(
				records,
				dbRecords.map((r) => r.id),
			),
		[records, dbRecords],
	);

	const handleFilterChange = useCallback(
		(patch: Partial<CustomerResearchFilters>) => {
			setFilters((prev) => ({ ...prev, ...patch }));
		},
		[],
	);

	const resetFilters = useCallback(() => {
		setFilters({ ...EMPTY_FILTERS });
	}, []);

	const buildAiPrompt = useCallback((): string => {
		const lines: string[] = [];
		lines.push(
			locale === "vi"
				? "Hãy phân tích insight từ dữ liệu nghiên cứu khách hàng đang được lọc trong giao diện:"
				: "Analyze the customer-research insights currently filtered in the UI:",
		);
		lines.push(`- Records matching filters: ${summary.totalRecords}`);
		lines.push(
			`- Total respondents (sample sizes summed): ${summary.totalSampleSize}`,
		);
		lines.push(
			`- Average unmet-needs rate: ${summary.avgUnmetNeedsRate.toFixed(1)}%`,
		);
		lines.push(`- Leading preferred channel: ${summary.topChannel ?? "—"}`);
		lines.push(
			`- Coverage: ${summary.provinceCount} provinces, ${summary.wardCount} wards`,
		);
		if (barsByProvince.length > 0) {
			lines.push(
				`- Highest unmet-needs provinces: ${barsByProvince
					.slice(0, 3)
					.map((b) => `${b.label} (${b.value.toFixed(1)}%)`)
					.join(", ")}`,
			);
		}
		if (wtpRows.length > 0) {
			lines.push(
				`- Most common WTP bands: ${wtpRows
					.slice(0, 3)
					.map((b) => `${b.label} (n=${b.value})`)
					.join(", ")}`,
			);
		}
		if (frequencyRows.length > 0) {
			lines.push(
				`- Most common purchase frequencies: ${frequencyRows
					.slice(0, 3)
					.map((b) => `${b.label} (n=${b.value})`)
					.join(", ")}`,
			);
		}
		lines.push(
			locale === "vi"
				? "- Đề xuất hành động marketing ưu tiên dựa trên các con số trên."
				: "- Recommend priority marketing actions grounded in the numbers above.",
		);
		return lines.join("\n");
	}, [locale, summary, barsByProvince, wtpRows, frequencyRows]);

	const openAiAnalysis = useCallback(() => {
		window.dispatchEvent(
			new CustomEvent(ECOM_OPEN_CHAT_EVENT, {
				detail: { prompt: buildAiPrompt() },
			}),
		);
	}, [buildAiPrompt]);

	const deleteRecord = useCallback(
		async (id: string) => {
			try {
				const response = await fetch(
					`/api/customer-research/surveys?code=${encodeURIComponent(id)}`,
					{ method: "DELETE", signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS) },
				);
				if (!response.ok) throw new Error("Could not retire record");
				const next = userRecordsRef.current.filter((r) => r.id !== id);
				userRecordsRef.current = next;
				setUserRecords(next);
				saveStoredCustomerRecords(next);
				setDbRecords((prev) => prev.filter((r) => r.id !== id));
				researchSnapshotDirty = true;
				await refreshFromPostgis();
			} catch {
				showFlashStatus(c.deleteFail);
			}
		},
		[c.deleteFail, refreshFromPostgis, showFlashStatus],
	);

	const syncAllToPostgis = useCallback(async () => {
		const candidates = [...userRecords, ...SEED_CUSTOMER_RECORDS].filter(
			(item) => {
				const channelSum = item.preferredChannels.reduce(
					(acc, ch) => acc + ch.sharePercent,
					0,
				);
				return (
					item.preferredChannels.length > 0 && Math.round(channelSum) === 100
				);
			},
		);
		const unsynced = candidates.filter((item) => !syncedIdSet.has(item.id));
		const batch = (unsynced.length > 0 ? unsynced : candidates).slice(0, 25);
		if (batch.length === 0) return;
		setSyncing(true);
		try {
			const response = await fetch("/api/customer-research/surveys", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ records: batch }),
			});
			if (!response.ok) {
				showFlashStatus(c.syncFail);
				return;
			}
			researchSnapshotDirty = true;
			await refreshFromPostgis();
			showFlashStatus(c.syncDone.replace("{count}", String(batch.length)));
		} catch {
			showFlashStatus(c.syncFail);
		} finally {
			setSyncing(false);
		}
	}, [
		userRecords,
		syncedIdSet,
		refreshFromPostgis,
		showFlashStatus,
		c.syncDone,
		c.syncFail,
	]);

	const restoreSeedData = useCallback(() => {
		if (!window.confirm(c.restoreConfirm)) return;
		setUserRecords([]);
		saveStoredCustomerRecords([]);
	}, [c.restoreConfirm]);

	const downloadBlob = useCallback(
		(content: string, filename: string, mime: string) => {
			const blob = new Blob([content], { type: mime });
			const url = URL.createObjectURL(blob);
			const anchor = document.createElement("a");
			anchor.href = url;
			anchor.download = filename;
			document.body.appendChild(anchor);
			anchor.click();
			document.body.removeChild(anchor);
			URL.revokeObjectURL(url);
		},
		[],
	);

	const exportCsv = useCallback(() => {
		downloadBlob(
			customerRecordsToCsv(records),
			`customer-research-${stampDate()}.csv`,
			"text/csv;charset=utf-8",
		);
	}, [records, downloadBlob]);

	const exportJson = useCallback(() => {
		downloadBlob(
			customerRecordsToJson(records),
			`customer-research-${stampDate()}.json`,
			"application/json;charset=utf-8",
		);
	}, [records, downloadBlob]);

	return (
		<div className={styles.studio}>
			<header className={styles.header}>
				<div className={styles.headerIntro}>
					<h1 className={styles.title}>{c.title}</h1>
					<p className={styles.lede}>{c.subtitle}</p>
				</div>
				<span className={styles.demoChip}>{c.demoNotice}</span>
			</header>

			<section
				className={styles.statusBar}
				aria-label="PostGIS status"
				data-testid="research-status"
			>
				<div className={styles.statusMeta}>
					<span
						className={
							dbMode === "database"
								? styles.pillDb
								: dbMode === "checking"
									? styles.pillChecking
									: styles.pillWarning
						}
					>
						{dbMode === "checking"
							? c.syncChecking
							: dbMode === "database"
								? c.syncConnected.replace("{count}", String(dbRecords.length))
								: c.syncLocalOnly}
					</span>
					{dbMode === "unavailable" && (
						<span className={styles.statusNote}>{c.syncError}</span>
					)}
				</div>
				<div className={styles.statusActions}>
					<button
						type="button"
						className={`${styles.btnGhost} ${styles.btnSmall}`}
						disabled={dbMode === "checking"}
						onClick={() => void refreshFromPostgis()}
						data-testid="research-retry"
					>
						{dbMode === "checking" ? c.syncChecking : c.refreshPostgis}
					</button>
					<button
						type="button"
						className={`${styles.btnGhost} ${styles.btnSmall}`}
						disabled={syncing}
						onClick={() => void syncAllToPostgis()}
					>
						{syncing ? c.syncRunning : c.syncBtn}
					</button>
					<Link href="/decision" className={styles.btnPrimary}>
						{c.viewInDecision}
					</Link>
				</div>
			</section>

			<div className={styles.tabRow} role="tablist" aria-label="tabs">
				{(
					[
						["dashboard", c.tabDashboard],
						["survey", c.tabSurvey],
						["mis", c.tabMis],
					] as [TabKey, string][]
				).map(([key, label]) => (
					<button
						key={key}
						type="button"
						role="tab"
						id={`cr-tab-${key}`}
						aria-selected={activeTab === key}
						aria-controls={`cr-panel-${key}`}
						className={activeTab === key ? styles.tabActive : styles.tab}
						onClick={() => setActiveTab(key)}
					>
						{label}
					</button>
				))}
			</div>

			{submitStatus && (
				<p className={styles.statusMessage} role="status">
					{submitStatus}
				</p>
			)}

			{activeTab === "dashboard" && (
				<section
					role="tabpanel"
					id="cr-panel-dashboard"
					aria-labelledby="cr-tab-dashboard"
					className={styles.panel}
				>
					{records.length === 0 ? (
						<div className={styles.emptyState} data-testid="research-empty">
							<p className={styles.emptyTitle}>{c.emptyTitle}</p>
							<p className={styles.emptyBody}>{c.emptyBody}</p>
							<button
								type="button"
								className={styles.btnGhost}
								onClick={resetFilters}
							>
								{c.reset}
							</button>
						</div>
					) : (
						<>
							<div className={styles.kpiGrid}>
								<article className={styles.kpiCell}>
									<span
										className={styles.kpiValue}
										data-testid="research-total-respondents"
									>
										{formatNumber(locale, summary.totalSampleSize, {
											maximumFractionDigits: 0,
										})}
									</span>
									<span className={styles.kpiLabel}>{c.kpiRespondents}</span>
								</article>
								<article className={styles.kpiCell}>
									<span className={styles.kpiValue}>
										{summary.avgUnmetNeedsRate.toFixed(1)}%
									</span>
									<span className={styles.kpiLabel}>{c.kpiUnmetAvg}</span>
								</article>
								<article className={styles.kpiCell}>
									<span className={styles.kpiValueSmall}>
										{summary.topChannel ?? "—"}
									</span>
									<span className={styles.kpiLabel}>{c.kpiTopChannel}</span>
								</article>
								<article className={styles.kpiCell}>
									<span className={styles.kpiValue}>
										{summary.provinceCount}/{summary.wardCount}
									</span>
									<span className={styles.kpiLabel}>{c.kpiCoverage}</span>
								</article>
								<p
									className={styles.sourceCell}
									data-testid="research-source-line"
								>
									{c.sourceLine
										.replace("{seed}", String(sourceSummary.seed))
										.replace("{local}", String(sourceSummary.local))}
									{" · "}
									{dbMode === "database"
										? c.publishedSource.replace(
												"{published}",
												String(sourceSummary.published),
											)
										: dbMode === "checking"
											? c.checkingSource
											: c.unavailableSource}
								</p>
							</div>

							<BarChart
								title={c.barUnmetTitle}
								rows={barsByProvince}
								unit="%"
							/>
							<BarChart
								title={c.barChannelTitle}
								rows={channelRows}
								unit="%"
								note={c.channelNote}
							/>
							<BarChart title={c.barWtpTitle} rows={wtpRows} unit="" />
							<BarChart title={c.barFreqTitle} rows={frequencyRows} unit="" />
						</>
					)}

					<div className={styles.aiBlock}>
						<div className={styles.aiIntro}>
							<h2 className={styles.aiTitle}>{c.aiTitle}</h2>
							<p className={styles.aiNote}>
								{records.length === 0 ? c.aiNoteEmpty : c.aiNote}
							</p>
						</div>
						<button
							type="button"
							className={styles.btnPrimary}
							onClick={openAiAnalysis}
							disabled={records.length === 0}
							data-testid="research-ai"
						>
							{c.aiButton}
						</button>
					</div>
				</section>
			)}

			{activeTab === "survey" && (
				<SurveyForm
					copy={c}
					locale={locale}
					onSubmitted={(rec) => {
						const next = [...userRecordsRef.current, rec];
						userRecordsRef.current = next;
						setUserRecords(next);
						saveStoredCustomerRecords(next);
						setActiveTab("dashboard");
						void fetch("/api/customer-research/surveys", {
							method: "POST",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ record: rec }),
						})
							.then(async (res) => {
								if (res.ok) {
									researchSnapshotDirty = true;
									await refreshFromPostgis();
									showFlashStatus(c.savedPostgis);
								} else {
									showFlashStatus(c.sSuccess);
								}
							})
							.catch(() => showFlashStatus(c.sSuccess));
					}}
				/>
			)}

			{activeTab === "mis" && (
				<section
					role="tabpanel"
					id="cr-panel-mis"
					aria-labelledby="cr-tab-mis"
					className={styles.panel}
				>
					<div className={styles.misToolbar}>
						<span className={styles.hint}>{c.tableSearchHint}</span>
						<div className={styles.toolbarButtons}>
							<button
								type="button"
								className={styles.btnGhost}
								onClick={restoreSeedData}
							>
								{c.restoreSeed}
							</button>
							<button
								type="button"
								className={styles.btnGhost}
								onClick={exportCsv}
							>
								{c.exportCsv}
							</button>
							<button
								type="button"
								className={styles.btnGhost}
								onClick={exportJson}
							>
								{c.exportJson}
							</button>
						</div>
					</div>
					<div className={styles.tableScroll}>
						<table className={styles.misTable}>
							<thead>
								<tr>
									<th>{c.thProvince}</th>
									<th>{c.thWard}</th>
									<th>{c.thSegment}</th>
									<th>{c.thPain}</th>
									<th>{c.thUnmet}</th>
									<th>{c.thChannels}</th>
									<th>{c.thWtp}</th>
									<th>{c.thFreq}</th>
									<th>{c.thN}</th>
									<th>{c.thOrigin}</th>
									<th>{c.thActions}</th>
								</tr>
							</thead>
							<tbody>
								{records.length === 0 && (
									<tr>
										<td colSpan={11} className={styles.emptyRow}>
											{c.emptyTitle}
										</td>
									</tr>
								)}
								{records.map((r) => (
									<tr key={r.id}>
										<td>{r.provinceName || r.provinceCode}</td>
										<td>{r.wardOrCommune || "—"}</td>
										<td>{r.segmentLabel || "—"}</td>
										<td>{r.painPoint || "—"}</td>
										<td>{r.unmetNeedsRate}%</td>
										<td>
											{r.preferredChannels
												.map((ch) => `${ch.channel} ${ch.sharePercent}%`)
												.join(", ") || "—"}
										</td>
										<td>{r.wtpBand || "—"}</td>
										<td>{r.purchaseFrequency || "—"}</td>
										<td>{r.sampleSize}</td>
										<td>
											<span
												className={
													r.origin === "user"
														? styles.badgeUser
														: styles.badgeSeed
												}
											>
												{r.origin === "user" ? c.originUser : c.originSeed}
											</span>
											{syncedIdSet.has(r.id) && (
												<span className={styles.badgeDb}>{c.originDb}</span>
											)}
										</td>
										<td>
											{r.origin === "user" && (
												<button
													type="button"
													className={styles.btnDelete}
													onClick={() => {
														if (window.confirm(c.delConfirm))
															void deleteRecord(r.id);
													}}
												>
													✕
												</button>
											)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</section>
			)}

			<section className={styles.filterBar} aria-label="filters">
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{c.fProvince}</span>
					<select
						className={styles.control}
						value={filters.provinceCode}
						onChange={(e) =>
							handleFilterChange({ provinceCode: e.target.value })
						}
					>
						<option value="">{c.all}</option>
						{PROVINCE_OPTIONS.map((p) => (
							<option key={p.code} value={p.code}>
								{p.name}
							</option>
						))}
					</select>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{c.fWard}</span>
					<input
						type="text"
						className={styles.control}
						value={filters.wardQuery ?? ""}
						placeholder="—"
						onChange={(e) => handleFilterChange({ wardQuery: e.target.value })}
					/>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{c.fType}</span>
					<select
						className={styles.control}
						value={filters.customerType ?? "all"}
						onChange={(e) =>
							handleFilterChange({
								customerType: e.target.value as "all" | CustomerType,
							})
						}
					>
						<option value="all">{c.all}</option>
						<option value="b2c">B2C</option>
						<option value="b2b">B2B</option>
					</select>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{c.fSector}</span>
					<select
						className={styles.control}
						value={filters.sector}
						onChange={(e) => handleFilterChange({ sector: e.target.value })}
					>
						<option value="">{c.all}</option>
						{SECTOR_OPTIONS.map((s) => (
							<option key={s.value} value={s.value}>
								{locale === "vi" ? s.labelVi : s.labelEn}
							</option>
						))}
					</select>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{c.fKeyword}</span>
					<input
						type="text"
						className={styles.control}
						value={filters.keyword}
						placeholder="…"
						onChange={(e) => handleFilterChange({ keyword: e.target.value })}
					/>
				</label>
				<button
					type="button"
					className={styles.btnGhost}
					onClick={resetFilters}
				>
					{c.reset}
				</button>
			</section>
		</div>
	);
}

function BarChart({
	title,
	rows,
	unit,
	note,
}: {
	title: string;
	rows: { label: string; value: number }[];
	unit: string;
	note?: string;
}) {
	const max = rows.reduce((acc, r) => Math.max(acc, r.value), 0) || 1;
	return (
		<section className={styles.chartBlock}>
			<h2 className={styles.chartTitle}>{title}</h2>
			{note && <p className={styles.chartNote}>{note}</p>}
			<ul className={styles.barList}>
				{rows.map((row) => (
					<li key={row.label} className={styles.barItem}>
						<span className={styles.barLabel}>{row.label}</span>
						<span className={styles.barTrack}>
							<span
								className={styles.barFill}
								style={{ width: `${Math.round((row.value / max) * 100)}%` }}
							/>
						</span>
						<span className={styles.barValue}>
							{row.value.toFixed(unit === "%" ? 1 : 0)}
							{unit}
						</span>
					</li>
				))}
			</ul>
		</section>
	);
}

function SurveyForm({
	copy,
	locale,
	onSubmitted,
}: {
	copy: typeof COPY.vi;
	locale: "vi" | "en";
	onSubmitted: (record: CustomerResearchRecord) => void;
}) {
	const [provinceCode, setProvinceCode] = useState("");
	const [wardOrCommune, setWardOrCommune] = useState("");
	const [sector, setSector] = useState("");
	const [customerType, setCustomerType] = useState<"" | CustomerType>("");
	const [segmentLabel, setSegmentLabel] = useState("");
	const [demographicsOrOrg, setDemographicsOrOrg] = useState("");
	const [painPoint, setPainPoint] = useState("");
	const [unmetNeedsRate, setUnmetNeedsRate] = useState(50);
	const [channels, setChannels] = useState<ChannelInput[]>([
		{ id: "ch-1", channel: "", sharePercent: 0 },
		{ id: "ch-2", channel: "", sharePercent: 0 },
		{ id: "ch-3", channel: "", sharePercent: 0 },
	]);
	const [wtpBand, setWtpBand] = useState("");
	const [purchaseFrequency, setPurchaseFrequency] = useState("");
	const [sampleSize, setSampleSize] = useState(1);
	const [error, setError] = useState<string | null>(null);

	const provinceName =
		PROVINCE_OPTIONS.find((p) => p.code === provinceCode)?.name ?? "";
	const shareSum = channels.reduce(
		(acc, ch) => acc + (Number(ch.sharePercent) || 0),
		0,
	);

	const updateChannel = (index: number, patch: Partial<ChannelInput>) => {
		setChannels((prev) =>
			prev.map((ch, i) => (i === index ? { ...ch, ...patch } : ch)),
		);
	};

	const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setError(null);

		if (!provinceCode || !sector || !customerType) return;
		const cleanChannels = channels
			.map((ch) => ({
				channel: ch.channel.trim(),
				sharePercent: Number(ch.sharePercent) || 0,
			}))
			.filter((ch) => ch.channel.length > 0 && ch.sharePercent > 0);
		const cleanShareSum = cleanChannels.reduce(
			(acc, ch) => acc + ch.sharePercent,
			0,
		);
		const hasUnnamedShare = channels.some(
			(ch) =>
				(Number(ch.sharePercent) || 0) > 0 && ch.channel.trim().length === 0,
		);
		if (
			hasUnnamedShare ||
			cleanChannels.length === 0 ||
			cleanShareSum !== 100
		) {
			setError(copy.channelsMustSum.replace("{sum}", String(cleanShareSum)));
			return;
		}

		const record: CustomerResearchRecord = {
			id: createUserRecordId(),
			provinceCode,
			provinceName,
			wardOrCommune: wardOrCommune.trim(),
			sector,
			customerType,
			segmentLabel: segmentLabel.trim(),
			demographicsOrOrg: demographicsOrOrg.trim(),
			painPoint: painPoint.trim(),
			unmetNeedsRate: clampInt(unmetNeedsRate, 0, 100),
			preferredChannels: cleanChannels,
			wtpBand: wtpBand.trim(),
			purchaseFrequency: purchaseFrequency.trim(),
			sampleSize: Math.max(1, Math.round(sampleSize)),
			periodLabel: new Date().toISOString().slice(0, 7),
			sourceLabel: locale === "vi" ? "Khảo sát trực tiếp" : "Direct survey",
			origin: "user",
			createdAt: new Date().toISOString(),
		};

		onSubmitted(record);
	};

	return (
		<form className={styles.surveyForm} onSubmit={handleSubmit}>
			<h2 className={styles.sectionTitle}>{copy.surveyHeading}</h2>

			<div className={styles.formGrid}>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{copy.sFieldProvince}</span>
					<select
						required
						className={styles.control}
						value={provinceCode}
						onChange={(e) => setProvinceCode(e.target.value)}
					>
						<option value="">—</option>
						{PROVINCE_OPTIONS.map((p) => (
							<option key={p.code} value={p.code}>
								{p.name}
							</option>
						))}
					</select>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{copy.sFieldWard}</span>
					<input
						type="text"
						className={styles.control}
						value={wardOrCommune}
						onChange={(e) => setWardOrCommune(e.target.value)}
					/>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{copy.sFieldSector}</span>
					<select
						required
						className={styles.control}
						value={sector}
						onChange={(e) => setSector(e.target.value)}
					>
						<option value="">—</option>
						{SECTOR_OPTIONS.map((s) => (
							<option key={s.value} value={s.value}>
								{s.labelVi} / {s.labelEn}
							</option>
						))}
					</select>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{copy.sFieldType}</span>
					<select
						required
						className={styles.control}
						value={customerType}
						onChange={(e) =>
							setCustomerType(e.target.value as "" | CustomerType)
						}
					>
						<option value="">—</option>
						<option value="b2c">B2C</option>
						<option value="b2b">B2B</option>
					</select>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{copy.sFieldSegment}</span>
					<input
						type="text"
						className={styles.control}
						value={segmentLabel}
						onChange={(e) => setSegmentLabel(e.target.value)}
					/>
				</label>
				<label className={`${styles.field} ${styles.fieldWide}`}>
					<span className={styles.fieldLabel}>{copy.sFieldDemographics}</span>
					<textarea
						className={styles.control}
						rows={2}
						value={demographicsOrOrg}
						onChange={(e) => setDemographicsOrOrg(e.target.value)}
					/>
				</label>
				<label className={`${styles.field} ${styles.fieldWide}`}>
					<span className={styles.fieldLabel}>{copy.sFieldPainPoint}</span>
					<textarea
						className={styles.control}
						rows={2}
						value={painPoint}
						onChange={(e) => setPainPoint(e.target.value)}
					/>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{copy.sFieldUnmet}</span>
					<input
						type="number"
						min={0}
						max={100}
						required
						className={styles.control}
						value={unmetNeedsRate}
						onChange={(e) =>
							setUnmetNeedsRate(clampInt(e.target.value, 0, 100))
						}
					/>
				</label>
			</div>

			<fieldset className={styles.channelSet}>
				<legend className={styles.fieldLabel}>{copy.sFieldChannels}</legend>
				{channels.map((ch, i) => (
					<div key={ch.id} className={styles.channelRow}>
						<input
							type="text"
							className={styles.control}
							placeholder={copy.sFieldChannelName}
							value={ch.channel}
							onChange={(e) => updateChannel(i, { channel: e.target.value })}
						/>
						<input
							type="number"
							min={0}
							max={100}
							className={`${styles.control} ${styles.controlNum}`}
							placeholder={copy.sFieldChannelShare}
							value={ch.sharePercent}
							onChange={(e) =>
								updateChannel(i, {
									sharePercent: clampInt(e.target.value, 0, 100),
								})
							}
						/>
					</div>
				))}
				<div className={styles.channelSummary}>Σ = {shareSum}%</div>
			</fieldset>

			<div className={styles.formGrid}>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{copy.sFieldWtp}</span>
					<input
						type="text"
						className={styles.control}
						value={wtpBand}
						onChange={(e) => setWtpBand(e.target.value)}
					/>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{copy.sFieldFreq}</span>
					<input
						type="text"
						className={styles.control}
						value={purchaseFrequency}
						onChange={(e) => setPurchaseFrequency(e.target.value)}
					/>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{copy.sFieldSample}</span>
					<input
						type="number"
						min={1}
						required
						className={styles.control}
						value={sampleSize}
						onChange={(e) =>
							setSampleSize(Math.max(1, Math.round(Number(e.target.value))))
						}
					/>
				</label>
			</div>

			{error && <p className={styles.errorText}>{error}</p>}

			<button type="submit" className={styles.btnPrimary}>
				{copy.sSubmit}
			</button>
		</form>
	);
}
