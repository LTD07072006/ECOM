"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import { ECOM_OPEN_CHAT_EVENT } from "../decision/btl-demo-preset";
import styles from "./customer-research.module.css";
import {
	chunkSyncBatches,
	confirmedSurveyRecords,
	createUserRecordId,
	customerRecordsToCsv,
	customerRecordsToJson,
	distinctChannels,
	filterCustomerRecords,
	loadStoredCustomerRecords,
	MAX_SYNC_BATCH_SIZE,
	PROVINCE_OPTIONS,
	SECTOR_OPTIONS,
	SEED_CUSTOMER_RECORDS,
	saveStoredCustomerRecords,
	selectPendingSyncRecords,
	summarizeCustomerResearch,
	summarizeRecordSources,
	toCustomerResearchStudyCode,
} from "./data";
import type {
	CustomerResearchFilters,
	CustomerResearchRecord,
	CustomerType,
} from "./types";

const COPY = {
	vi: {
		title: "Nghiên cứu khách hàng & MIS",
		demoNotice: "Có dữ liệu mẫu",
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
		kpiUnmetAvg: "Mức chưa đáp ứng trung bình (%)",
		kpiTopChannel: "Kênh dẫn đầu",
		kpiCoverage: "Độ phủ địa bàn",
		kpiCoverageValue: "{provinces} tỉnh · {wards} phường/xã",
		barUnmetTitle: "Nhu cầu chưa đáp ứng theo tỉnh (%)",
		barChannelTitle: "Ưa thích kênh (% trung bình mỗi bản ghi)",
		channelNote: "Trung bình trên các bản ghi đang lọc.",
		barWtpTitle: "Dải sẵn sàng chi trả (số bản ghi)",
		barFreqTitle: "Tần suất mua (số bản ghi)",
		sourceLine: "Trong bộ lọc: {seed} mẫu · {local} tự nhập",
		publishedSource: "{published} trên PostGIS",
		checkingSource: "Đang kiểm tra PostGIS",
		unavailableSource: "Chưa xác nhận dữ liệu công bố; đang dùng bản đã tải",
		aiButton: "Hỏi trợ lý phân tích",
		surveyHeading: "Thêm bản ghi khảo sát mới",
		sFieldProvince: "Tỉnh / Thành phố *",
		sFieldWard: "Phường / Xã",
		sFieldSector: "Ngành nghề *",
		sFieldType: "Loại khách hàng *",
		sFieldSegment: "Tên phân khúc",
		sFieldDemographics: "Nhân khẩu học / Thông tin tổ chức",
		sFieldPainPoint: "Điểm đau chính",
		sFieldUnmet: "Mức nhu cầu chưa đáp ứng (%) *",
		sFieldChannels: "Tối đa ba kênh ưa thích (tổng 100%)",
		sFieldChannelName: "Kênh",
		sFieldChannelShare: "%",
		sFieldWtp: "Dải sẵn sàng chi trả (WTP)",
		sFieldFreq: "Tần suất mua",
		sFieldSample: "Cỡ mẫu n *",
		sSubmit: "Lưu bản ghi",
		savedLocal: "Đã lưu trên thiết bị. Chưa xác nhận đồng bộ với PostGIS.",
		notSaved:
			"Chưa xác nhận lưu trên thiết bị hoặc PostGIS. Hãy xuất JSON trước khi rời trang.",
		storageFailed:
			"Không thể cập nhật bộ nhớ trên thiết bị. Bản ghi có thể xuất hiện lại sau khi tải trang.",
		delLabel: "Xóa bản ghi",
		shareLabel: "Tỷ lệ kênh",
		duplicateChannels: "Mỗi kênh chỉ được nhập một lần.",

		channelsMustSum:
			"Nhập tên cho từng kênh có tỷ lệ dương. Tổng tỷ lệ phải bằng 100% (hiện là {sum}%).",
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
		restoreSeed: "Xóa bản ghi trên thiết bị",
		restoreConfirm:
			"Xóa các bản ghi lưu trên thiết bị này? Bản ghi đã công bố trên PostGIS vẫn được giữ lại.",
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
		aiTitle: "Hỏi trợ lý về dữ liệu đang lọc",
		emptyTitle: "Không có bản ghi khớp bộ lọc",
		emptyBody:
			"Nới bộ lọc tỉnh, phường, ngành hoặc từ khóa để xem lại số liệu nghiên cứu.",
		syncBtn: "Đồng bộ lên PostGIS",
		syncDemoBtn: "Nạp dữ liệu mẫu",
		pendingSyncCount: "{count} chờ đồng bộ",
		syncRunning: "Đang đồng bộ…",
		syncDone:
			"Đã đồng bộ {count} bản ghi lên PostGIS — sẵn sàng trên /decision.",
		syncPartialFail:
			"Đã đồng bộ {synced} bản ghi, còn {remaining} bản ghi chưa xác nhận — hãy thử lại hoặc xuất JSON.",
		syncFail:
			"Chưa xác nhận đồng bộ PostGIS. Hãy thử lại hoặc xuất JSON để giữ bản sao.",
		deleteFail:
			"Không xóa được bản ghi trên PostGIS. Bản ghi vẫn được giữ lại.",
		savedPostgis: "Đã lưu và đồng bộ lên PostGIS — xem trong /decision.",
		viewInDecision: "Xem bằng chứng trong /decision →",
	},
	en: {
		title: "Customer Research & MIS",
		demoNotice: "Includes sample data",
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
		kpiCoverage: "Geographic coverage",
		kpiCoverageValue: "{provinces} provinces · {wards} wards",
		barUnmetTitle: "Unmet-needs rate by province (%)",
		barChannelTitle: "Channel preference (mean of record shares)",
		channelNote: "Average across filtered records.",
		barWtpTitle: "Willingness-to-pay band (record count)",
		barFreqTitle: "Purchase frequency (record count)",
		sourceLine: "In view: {seed} sample · {local} user-created",
		publishedSource: "{published} on PostGIS",
		checkingSource: "Checking PostGIS",
		unavailableSource: "Publication could not be verified; showing loaded data",
		aiButton: "Analyze with assistant",
		surveyHeading: "Add a new survey record",
		sFieldProvince: "Province / City *",
		sFieldWard: "Ward / Commune",
		sFieldSector: "Sector *",
		sFieldType: "Customer type *",
		sFieldSegment: "Segment label",
		sFieldDemographics: "Demographics / Org info",
		sFieldPainPoint: "Main pain point",
		sFieldUnmet: "Unmet-needs rate (%) *",
		sFieldChannels: "Up to three preferred channels (100% total)",
		sFieldChannelName: "Channel",
		sFieldChannelShare: "%",
		sFieldWtp: "Willingness-to-pay band",
		sFieldFreq: "Purchase frequency",
		sFieldSample: "Sample size n *",
		sSubmit: "Save record",
		savedLocal: "Saved on this device. PostGIS sync is unconfirmed.",
		notSaved:
			"Saving on this device and PostGIS could not be confirmed. Export JSON before leaving this page.",
		storageFailed:
			"Device storage could not be updated. Records may reappear on reload.",
		delLabel: "Delete record",
		shareLabel: "Channel share",
		duplicateChannels: "Enter each channel only once.",
		channelsMustSum:
			"Name each channel with a positive share. Shares must total 100% (currently {sum}%).",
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
		restoreSeed: "Clear device records",
		restoreConfirm:
			"Clear records saved on this device? Published PostGIS records will remain.",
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
		aiTitle: "Ask about filtered data",
		emptyTitle: "No records match the filters",
		emptyBody:
			"Loosen the province, ward, sector or keyword filter to see research figures again.",
		syncBtn: "Sync to PostGIS",
		syncDemoBtn: "Sync demo data",
		pendingSyncCount: "{count} pending sync",
		syncRunning: "Syncing…",
		syncDone: "Synced {count} records to PostGIS — live on /decision.",
		syncPartialFail:
			"Synced {synced} records; {remaining} remain unconfirmed — retry or export JSON.",
		syncFail:
			"PostGIS sync is unconfirmed. Retry or export JSON to keep a copy.",
		deleteFail: "Could not retire this record on PostGIS. The record was kept.",
		savedPostgis: "Saved and synced to PostGIS — see it in /decision.",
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

	const [surveyVersion, setSurveyVersion] = useState(0);
	const [activeTab, setActiveTab] = useState<TabKey>("dashboard");
	const [filters, setFilters] =
		useState<CustomerResearchFilters>(EMPTY_FILTERS);
	const [userRecords, setUserRecords] = useState<CustomerResearchRecord[]>([]);
	const [dbRecords, setDbRecords] =
		useState<CustomerResearchRecord[]>(initialRecords);
	const [dbMode, setDbMode] = useState<"checking" | "database" | "unavailable">(
		initialMode,
	);
	const [hydrated, setHydrated] = useState(false);
	const [syncing, setSyncing] = useState(false);
	const syncInFlightRef = useRef(false);
	const [submitStatus, setSubmitStatus] = useState<string | null>(null);
	const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const userRecordsRef = useRef<CustomerResearchRecord[]>([]);
	userRecordsRef.current = userRecords;
	const readVersion = useRef(0);
	// Keep acknowledgments until a fresh GET includes them, even on lagging replicas.
	const awaitingRead = useRef(new Map<string, CustomerResearchRecord>());
	const acknowledge = useCallback((confirmed: CustomerResearchRecord[]) => {
		for (const item of confirmed) awaitingRead.current.set(item.id, item);
		setDbRecords((prev) => {
			const merged = new Map(prev.map((item) => [item.id, item]));
			for (const item of confirmed) merged.set(item.id, item);
			return [...merged.values()];
		});
		researchSnapshotDirty = true;
	}, []);

	const showFlashStatus = useCallback((msg: string, persistent = false) => {
		setSubmitStatus(msg);
		if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
		if (!persistent)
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
				const records = body.data.records ?? [];
				for (const item of records) awaitingRead.current.delete(item.id);
				setDbRecords([...records, ...awaitingRead.current.values()]);
			} else {
				setDbMode("unavailable");
			}
		} catch {
			if (version === readVersion.current) setDbMode("unavailable");
		}
	}, []);

	useEffect(() => {
		setUserRecords(loadStoredCustomerRecords());
		setHydrated(true);
		function refreshStaleSnapshot() {
			if (researchSnapshotDirty) void refreshFromPostgis();
		}
		function onPageShow(event: PageTransitionEvent) {
			if (event.persisted) refreshStaleSnapshot();
		}
		// A discarded Strict Mode mount must not issue a second snapshot GET.
		let mounted = true;
		queueMicrotask(() => {
			if (mounted) refreshStaleSnapshot();
		});
		window.addEventListener("pageshow", onPageShow);
		return () => {
			mounted = false;
			window.removeEventListener("pageshow", onPageShow);
		};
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

	const pendingUserRecords = useMemo(
		() => selectPendingSyncRecords(userRecords, syncedIdSet),
		[userRecords, syncedIdSet],
	);

	const pendingSeedRecords = useMemo(
		() => selectPendingSyncRecords(SEED_CUSTOMER_RECORDS, syncedIdSet),
		[syncedIdSet],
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

	const barsByProvince = useMemo(
		() =>
			summary.byProvince.map(({ provinceName, avgUnmetNeedsRate }) => ({
				label: provinceName,
				value: avgUnmetNeedsRate,
			})),
		[summary],
	);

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
		lines.push(
			`- Records matching filters: ${formatNumber(locale, summary.totalRecords, { maximumFractionDigits: 0 })}`,
		);
		lines.push(
			`- Total respondents (sample sizes summed): ${formatNumber(locale, summary.totalSampleSize, { maximumFractionDigits: 0 })}`,
		);
		lines.push(
			`- Average unmet-needs rate: ${formatNumber(locale, summary.avgUnmetNeedsRate, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`,
		);
		lines.push(`- Leading preferred channel: ${summary.topChannel ?? "—"}`);
		lines.push(
			`- Coverage: ${formatNumber(locale, summary.provinceCount, { maximumFractionDigits: 0 })} provinces, ${formatNumber(locale, summary.wardCount, { maximumFractionDigits: 0 })} wards`,
		);
		if (barsByProvince.length > 0) {
			lines.push(
				`- Highest unmet-needs provinces: ${barsByProvince
					.slice(0, 3)
					.map(
						(b) =>
							`${b.label} (${formatNumber(locale, b.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%)`,
					)
					.join(", ")}`,
			);
		}
		if (wtpRows.length > 0) {
			lines.push(
				`- Most common WTP bands: ${wtpRows
					.slice(0, 3)
					.map(
						(b) =>
							`${b.label} (n=${formatNumber(locale, b.value, { maximumFractionDigits: 0 })})`,
					)
					.join(", ")}`,
			);
		}
		if (frequencyRows.length > 0) {
			lines.push(
				`- Most common purchase frequencies: ${frequencyRows
					.slice(0, 3)
					.map(
						(b) =>
							`${b.label} (n=${formatNumber(locale, b.value, { maximumFractionDigits: 0 })})`,
					)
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

	const beginWrite = useCallback(() => {
		if (syncInFlightRef.current) return false;
		syncInFlightRef.current = true;
		setSyncing(true);
		return true;
	}, []);
	const endWrite = useCallback(() => {
		syncInFlightRef.current = false;
		setSyncing(false);
	}, []);
	const refreshAfterWrite = useCallback(async () => {
		researchSnapshotDirty = true;
		window.dispatchEvent(new Event("ecom-surveys-changed"));
		await refreshFromPostgis();
	}, [refreshFromPostgis]);

	const deleteRecord = useCallback(
		async (id: string) => {
			if (!beginWrite()) return;
			try {
				const response = await fetch(
					`/api/customer-research/surveys?code=${encodeURIComponent(toCustomerResearchStudyCode(id))}`,
					{ method: "DELETE", signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS) },
				);
				if (!response.ok) throw new Error("Could not retire record");
				const retired = (await response.json()).data?.retired === true;
				if (syncedIdSet.has(id) && !retired)
					throw new Error("Retirement was not confirmed");
				awaitingRead.current.delete(id);
				const next = userRecordsRef.current.filter((r) => r.id !== id);
				userRecordsRef.current = next;
				setUserRecords(next);
				if (!saveStoredCustomerRecords(next)) showFlashStatus(c.storageFailed);
				setDbRecords((prev) => prev.filter((r) => r.id !== id));
				if (retired) await refreshAfterWrite();
			} catch {
				showFlashStatus(c.deleteFail);
			} finally {
				endWrite();
			}
		},
		[
			c.deleteFail,
			c.storageFailed,
			beginWrite,
			endWrite,
			refreshAfterWrite,
			showFlashStatus,
			syncedIdSet,
		],
	);

	const syncRecordsInBatches = useCallback(
		async (recordsToSync: CustomerResearchRecord[]) => {
			if (recordsToSync.length === 0 || !beginWrite()) return;
			let syncedCount = 0;
			let failed = false;
			try {
				const batches = chunkSyncBatches(recordsToSync, MAX_SYNC_BATCH_SIZE);
				for (const batch of batches) {
					const response = await fetch("/api/customer-research/surveys", {
						method: "POST",
						signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ records: batch }),
					});
					if (!response.ok) {
						failed = true;
						break;
					}
					const payload = (await response.json().catch(() => null)) as {
						data?: {
							syncedCount?: number;
							results?: Array<{ code?: string }>;
						};
					} | null;
					const confirmed = confirmedSurveyRecords(
						batch,
						payload?.data?.results,
					);
					syncedCount += confirmed.length;
					if (confirmed.length) acknowledge(confirmed);
					if (confirmed.length < batch.length) {
						failed = true;
						break;
					}
				}
				if (syncedCount > 0) {
					await refreshAfterWrite();
				}
				if (failed) {
					if (syncedCount > 0) {
						const remaining = recordsToSync.length - syncedCount;
						showFlashStatus(
							c.syncPartialFail
								.replace(
									"{synced}",
									formatNumber(locale, syncedCount, {
										maximumFractionDigits: 0,
									}),
								)
								.replace(
									"{remaining}",
									formatNumber(locale, remaining, {
										maximumFractionDigits: 0,
									}),
								),
							true,
						);
					} else {
						showFlashStatus(c.syncFail, true);
					}
					return;
				}
				showFlashStatus(
					c.syncDone.replace(
						"{count}",
						formatNumber(locale, syncedCount, { maximumFractionDigits: 0 }),
					),
				);
			} catch {
				if (syncedCount > 0) {
					await refreshAfterWrite();
					const remaining = recordsToSync.length - syncedCount;
					showFlashStatus(
						c.syncPartialFail
							.replace(
								"{synced}",
								formatNumber(locale, syncedCount, {
									maximumFractionDigits: 0,
								}),
							)
							.replace(
								"{remaining}",
								formatNumber(locale, remaining, {
									maximumFractionDigits: 0,
								}),
							),
						true,
					);
				} else {
					showFlashStatus(c.syncFail, true);
				}
			} finally {
				endWrite();
			}
		},
		[
			acknowledge,
			locale,
			beginWrite,
			endWrite,
			refreshAfterWrite,
			showFlashStatus,
			c.syncDone,
			c.syncPartialFail,
			c.syncFail,
		],
	);

	const syncAllToPostgis = useCallback(
		() => syncRecordsInBatches(pendingUserRecords),
		[syncRecordsInBatches, pendingUserRecords],
	);

	const syncDemoToPostgis = useCallback(
		() => syncRecordsInBatches(pendingSeedRecords),
		[syncRecordsInBatches, pendingSeedRecords],
	);

	const restoreSeedData = useCallback(() => {
		if (!window.confirm(c.restoreConfirm)) return;
		if (!saveStoredCustomerRecords([])) {
			showFlashStatus(c.storageFailed);
			return;
		}
		userRecordsRef.current = [];
		setUserRecords([]);
	}, [c.restoreConfirm, c.storageFailed, showFlashStatus]);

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
								? c.syncConnected.replace(
										"{count}",
										formatNumber(locale, dbRecords.length, {
											maximumFractionDigits: 0,
										}),
									)
								: c.syncLocalOnly}
					</span>
					<span
						className={
							pendingUserRecords.length > 0 ? styles.pillWarning : styles.pillDb
						}
						data-testid="research-pending-count"
					>
						{c.pendingSyncCount.replace(
							"{count}",
							formatNumber(locale, pendingUserRecords.length, {
								maximumFractionDigits: 0,
							}),
						)}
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
						disabled={syncing || pendingUserRecords.length === 0}
						onClick={() => void syncAllToPostgis()}
						data-testid="research-sync-user"
					>
						{syncing
							? c.syncRunning
							: pendingUserRecords.length > 0
								? `${c.syncBtn} (${formatNumber(locale, pendingUserRecords.length, { maximumFractionDigits: 0 })})`
								: c.syncBtn}
					</button>
					{pendingSeedRecords.length > 0 && (
						<button
							type="button"
							className={`${styles.btnGhost} ${styles.btnSmall}`}
							disabled={syncing}
							onClick={() => void syncDemoToPostgis()}
							data-testid="research-sync-demo"
						>
							{`${c.syncDemoBtn} (${formatNumber(locale, pendingSeedRecords.length, { maximumFractionDigits: 0 })})`}
						</button>
					)}
					<Link href="/decision" className={styles.btnPrimary}>
						{c.viewInDecision}
					</Link>
				</div>
			</section>

			<div className={styles.tabRow} role="tablist" aria-label={c.title}>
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
						tabIndex={activeTab === key ? 0 : -1}
						onKeyDown={(event) => {
							const tabs = Array.from(
								event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
									'[role="tab"]',
								) ?? [],
							);
							const index = tabs.indexOf(event.currentTarget);
							let target: number;
							switch (event.key) {
								case "Home":
									target = 0;
									break;
								case "End":
									target = tabs.length - 1;
									break;
								case "ArrowRight":
									target = (index + 1) % tabs.length;
									break;
								case "ArrowLeft":
									target = (index + tabs.length - 1) % tabs.length;
									break;
								default:
									return;
							}
							event.preventDefault();
							tabs[target]?.focus();
							tabs[target]?.click();
						}}
						aria-controls={`cr-panel-${key}`}
						className={activeTab === key ? styles.tabActive : styles.tab}
						onClick={() => setActiveTab(key)}
					>
						{label}
					</button>
				))}
			</div>

			{submitStatus && (
				<p
					className={styles.statusMessage}
					role="status"
					data-testid="research-flash-status"
				>
					{submitStatus}
				</p>
			)}

			{activeTab !== "survey" && (
				<section
					className={styles.filterBar}
					aria-label={locale === "vi" ? "Bộ lọc" : "Filters"}
					aria-busy={!hydrated}
				>
					<label className={styles.field}>
						<span className={styles.fieldLabel}>{c.fProvince}</span>
						<select
							className={styles.control}
							disabled={!hydrated}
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
							disabled={!hydrated}
							value={filters.wardQuery ?? ""}
							placeholder="—"
							onChange={(e) =>
								handleFilterChange({ wardQuery: e.target.value })
							}
						/>
					</label>
					<label className={styles.field}>
						<span className={styles.fieldLabel}>{c.fType}</span>
						<select
							className={styles.control}
							disabled={!hydrated}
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
							disabled={!hydrated}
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
							disabled={!hydrated}
							value={filters.keyword}
							placeholder="…"
							onChange={(e) => handleFilterChange({ keyword: e.target.value })}
						/>
					</label>
					<button
						type="button"
						className={styles.btnGhost}
						disabled={!hydrated}
						onClick={resetFilters}
					>
						{c.reset}
					</button>
				</section>
			)}

			<section
				hidden={activeTab !== "dashboard"}
				role="tabpanel"
				id="cr-panel-dashboard"
				aria-labelledby="cr-tab-dashboard"
				className={styles.panel}
			>
				{records.length === 0 ? (
					<div className={styles.emptyState} data-testid="research-empty">
						<p className={styles.emptyTitle}>{c.emptyTitle}</p>
						<p className={styles.emptyBody}>{c.emptyBody}</p>
					</div>
				) : (
					<>
						<div className={styles.kpiGrid} data-testid="research-kpi-grid">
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
								<span
									className={styles.kpiValue}
									data-testid="research-avg-unmet"
								>
									{formatNumber(locale, summary.avgUnmetNeedsRate, {
										minimumFractionDigits: 1,
										maximumFractionDigits: 1,
									})}
									%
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
								<span
									className={styles.kpiValueSmall}
									data-testid="research-coverage"
								>
									{c.kpiCoverageValue
										.replace(
											"{provinces}",
											formatNumber(locale, summary.provinceCount, {
												maximumFractionDigits: 0,
											}),
										)
										.replace(
											"{wards}",
											formatNumber(locale, summary.wardCount, {
												maximumFractionDigits: 0,
											}),
										)}
								</span>
								<span className={styles.kpiLabel}>{c.kpiCoverage}</span>
							</article>
						</div>
						<p className={styles.sourceCell} data-testid="research-source-line">
							{c.sourceLine
								.replace(
									"{seed}",
									formatNumber(locale, sourceSummary.seed, {
										maximumFractionDigits: 0,
									}),
								)
								.replace(
									"{local}",
									formatNumber(locale, sourceSummary.local, {
										maximumFractionDigits: 0,
									}),
								)}
							{" · "}
							{dbMode === "database"
								? c.publishedSource.replace(
										"{published}",
										formatNumber(locale, sourceSummary.published, {
											maximumFractionDigits: 0,
										}),
									)
								: dbMode === "checking"
									? c.checkingSource
									: c.unavailableSource}
						</p>

						<BarChart
							title={c.barUnmetTitle}
							rows={barsByProvince}
							unit="%"
							locale={locale}
						/>
						<BarChart
							title={c.barChannelTitle}
							rows={channelRows}
							unit="%"
							note={c.channelNote}
							locale={locale}
						/>
						<BarChart
							title={c.barWtpTitle}
							rows={wtpRows}
							unit=""
							locale={locale}
						/>
						<BarChart
							title={c.barFreqTitle}
							rows={frequencyRows}
							unit=""
							locale={locale}
						/>
					</>
				)}

				{records.length > 0 && (
					<div className={styles.aiBlock}>
						<div className={styles.aiIntro}>
							<h2 className={styles.aiTitle}>{c.aiTitle}</h2>
						</div>
						<button
							type="button"
							className={styles.btnPrimary}
							onClick={openAiAnalysis}
							data-testid="research-ai"
						>
							{c.aiButton}
						</button>
					</div>
				)}
			</section>
			<section
				hidden={activeTab !== "survey"}
				role="tabpanel"
				id="cr-panel-survey"
				aria-labelledby="cr-tab-survey"
			>
				<SurveyForm
					key={surveyVersion}
					saving={syncing}
					copy={c}
					locale={locale}
					onSubmitted={(rec) => {
						if (!beginWrite()) return;
						const next = [...userRecordsRef.current, rec];
						userRecordsRef.current = next;
						setUserRecords(next);
						const saved = saveStoredCustomerRecords(next);
						const fallback = saved ? c.savedLocal : c.notSaved;
						setActiveTab("dashboard");
						setSurveyVersion((version) => version + 1);
						resetFilters();
						document.getElementById("cr-tab-dashboard")?.focus();
						void fetch("/api/customer-research/surveys", {
							method: "POST",
							signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ record: rec }),
						})
							.then(async (res) => {
								const payload = res.ok ? await res.json() : null;
								if (
									confirmedSurveyRecords([rec], payload?.data?.results)
										.length === 1
								) {
									acknowledge([rec]);
									await refreshAfterWrite();
									showFlashStatus(c.savedPostgis);
								} else {
									showFlashStatus(fallback, !saved);
								}
							})
							.catch(() => showFlashStatus(fallback, !saved))
							.finally(endWrite);
					}}
				/>
			</section>
			<section
				hidden={activeTab !== "mis"}
				role="tabpanel"
				id="cr-panel-mis"
				aria-labelledby="cr-tab-mis"
				className={styles.panel}
			>
				{activeTab === "mis" && (
					<>
						<div className={styles.misToolbar}>
							<div className={styles.toolbarButtons}>
								<button
									type="button"
									className={`${styles.btnGhost} ${styles.clearDevice}`}
									disabled={syncing}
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
											<td>
												{formatNumber(locale, r.unmetNeedsRate, {
													minimumFractionDigits: 1,
													maximumFractionDigits: 1,
												})}
												%
											</td>
											<td>
												{r.preferredChannels
													.map(
														(ch) =>
															`${ch.channel} ${formatNumber(locale, ch.sharePercent, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`,
													)
													.join(", ") || "—"}
											</td>
											<td>{r.wtpBand || "—"}</td>
											<td>{r.purchaseFrequency || "—"}</td>
											<td>
												{formatNumber(locale, r.sampleSize, {
													maximumFractionDigits: 0,
												})}
											</td>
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
														disabled={syncing}
														aria-label={`${c.delLabel} · ${r.provinceName} · ${r.segmentLabel || r.id}`}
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
					</>
				)}
			</section>
		</div>
	);
}

function BarChart({
	title,
	rows,
	unit,
	note,
	locale,
}: {
	title: string;
	rows: { label: string; value: number }[];
	unit: string;
	note?: string;
	locale: "vi" | "en";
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
							{formatNumber(
								locale,
								row.value,
								unit === "%"
									? { minimumFractionDigits: 1, maximumFractionDigits: 1 }
									: { maximumFractionDigits: 0 },
							)}
							{unit}
						</span>
					</li>
				))}
			</ul>
		</section>
	);
}

function SurveyForm({
	saving,
	copy,
	locale,
	onSubmitted,
}: {
	saving: boolean;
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
		if (!distinctChannels(cleanChannels)) {
			setError(copy.duplicateChannels);
			return;
		}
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
			setError(
				copy.channelsMustSum.replace(
					"{sum}",
					formatNumber(locale, cleanShareSum, {
						minimumFractionDigits: 1,
						maximumFractionDigits: 1,
					}),
				),
			);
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
						maxLength={120}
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
						maxLength={160}
						value={segmentLabel}
						onChange={(e) => setSegmentLabel(e.target.value)}
					/>
				</label>
				<label className={`${styles.field} ${styles.fieldWide}`}>
					<span className={styles.fieldLabel}>{copy.sFieldDemographics}</span>
					<textarea
						className={styles.control}
						rows={2}
						maxLength={240}
						value={demographicsOrOrg}
						onChange={(e) => setDemographicsOrOrg(e.target.value)}
					/>
				</label>
				<label className={`${styles.field} ${styles.fieldWide}`}>
					<span className={styles.fieldLabel}>{copy.sFieldPainPoint}</span>
					<textarea
						className={styles.control}
						rows={2}
						maxLength={400}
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
							aria-label={`${copy.sFieldChannelName} ${i + 1}`}
							placeholder={copy.sFieldChannelName}
							maxLength={80}
							value={ch.channel}
							onChange={(e) => updateChannel(i, { channel: e.target.value })}
						/>
						<input
							type="number"
							min={0}
							max={100}
							className={`${styles.control} ${styles.controlNum}`}
							aria-label={`${copy.shareLabel} ${i + 1} (%)`}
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
				<div className={styles.channelSummary}>
					Σ = {formatNumber(locale, shareSum, { maximumFractionDigits: 1 })}%
				</div>
			</fieldset>

			<div className={styles.formGrid}>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{copy.sFieldWtp}</span>
					<input
						type="text"
						className={styles.control}
						maxLength={160}
						value={wtpBand}
						onChange={(e) => setWtpBand(e.target.value)}
					/>
				</label>
				<label className={styles.field}>
					<span className={styles.fieldLabel}>{copy.sFieldFreq}</span>
					<input
						type="text"
						className={styles.control}
						maxLength={160}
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
						max={1_000_000}
						value={sampleSize}
						onChange={(e) =>
							setSampleSize(Math.max(1, Math.round(Number(e.target.value))))
						}
					/>
				</label>
			</div>

			{error && (
				<p role="alert" className={styles.errorText}>
					{error}
				</p>
			)}

			<button type="submit" disabled={saving} className={styles.btnPrimary}>
				{copy.sSubmit}
			</button>
		</form>
	);
}
