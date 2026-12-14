import { normalizeSearch } from "../geography/domain";
import type {
	ChannelPreference,
	CustomerResearchFilters,
	CustomerResearchRecord,
	CustomerResearchSummary,
	RecordSourceSummary,
} from "./types";

export const PROVINCE_OPTIONS: { code: string; name: string }[] = [
	{ code: "01", name: "Hà Nội" },
	{ code: "79", name: "TP. Hồ Chí Minh" },
	{ code: "48", name: "Đà Nẵng" },
	{ code: "31", name: "Hải Phòng" },
	{ code: "92", name: "Cần Thơ" },
	{ code: "27", name: "Bắc Ninh" },
	{ code: "75", name: "Đồng Nai" },
];

export const SECTOR_OPTIONS: {
	value: string;
	labelVi: string;
	labelEn: string;
}[] = [
	{ value: "retail", labelVi: "Bán lẻ", labelEn: "Retail" },
	{ value: "fmcg", labelVi: "Hàng tiêu dùng nhanh", labelEn: "FMCG" },
	{ value: "logistics", labelVi: "Logistics", labelEn: "Logistics" },
	{ value: "technology", labelVi: "Công nghệ", labelEn: "Technology" },
];

const channels = (...items: [string, number][]): ChannelPreference[] =>
	items.map(([channel, sharePercent]) => ({ channel, sharePercent }));

export const SEED_CUSTOMER_RECORDS: CustomerResearchRecord[] = [
	{
		id: "seed-001",
		provinceCode: "01",
		provinceName: "Hà Nội",
		wardOrCommune: "Phường Ba Đình",
		sector: "retail",
		customerType: "b2c",
		segmentLabel: "Gia đình trẻ thành thị",
		demographicsOrOrg: "25–35 tuổi, thu nhập trung bình khá",
		painPoint: "Khó so sánh giá và chất lượng giữa nhiều cửa hàng.",
		unmetNeedsRate: 68,
		preferredChannels: channels(
			["Sàn TMĐT", 40],
			["Siêu thị/Cửa hàng tiện lợi", 35],
			["Livestream", 25],
		),
		wtpBand: "100–300 nghìn đồng/lần mua",
		purchaseFrequency: "2–3 lần/tuần",
		sampleSize: 86,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
	{
		id: "seed-002",
		provinceCode: "01",
		provinceName: "Hà Nội",
		wardOrCommune: "Cầu Giấy",
		sector: "technology",
		customerType: "b2b",
		segmentLabel: "Startup và doanh nghiệp nhỏ",
		demographicsOrOrg: "10–50 nhân sự, mua phần mềm theo nhóm",
		painPoint:
			"Thiếu tư vấn triển khai và hỗ trợ sau bán hàng bằng tiếng Việt.",
		unmetNeedsRate: 74,
		preferredChannels: channels(
			["B2B portal", 45],
			["Sàn TMĐT", 30],
			["Livestream", 25],
		),
		wtpBand: "5–20 triệu đồng/gói",
		purchaseFrequency: "1 lần/tháng",
		sampleSize: 42,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
	{
		id: "seed-003",
		provinceCode: "01",
		provinceName: "Hà Nội",
		wardOrCommune: "Hoàng Mai",
		sector: "fmcg",
		customerType: "b2c",
		segmentLabel: "Người mua hàng tiết kiệm",
		demographicsOrOrg: "Gia đình 3–5 người, ưu tiên khuyến mãi",
		painPoint:
			"Phí giao hàng cao khi mua đơn nhỏ và giao không đúng khung giờ.",
		unmetNeedsRate: 71,
		preferredChannels: channels(
			["Siêu thị/Cửa hàng tiện lợi", 40],
			["Chợ truyền thống", 35],
			["Sàn TMĐT", 25],
		),
		wtpBand: "100–300 nghìn đồng/lần mua",
		purchaseFrequency: "2–3 lần/tuần",
		sampleSize: 73,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
	{
		id: "seed-004",
		provinceCode: "79",
		provinceName: "TP. Hồ Chí Minh",
		wardOrCommune: "Bến Nghé",
		sector: "retail",
		customerType: "b2c",
		segmentLabel: "Nhân viên văn phòng trung tâm",
		demographicsOrOrg: "23–40 tuổi, mua nhanh trong giờ nghỉ",
		painPoint:
			"Thời gian giao hàng chưa ổn định, thiếu lựa chọn giao trong 2 giờ.",
		unmetNeedsRate: 63,
		preferredChannels: channels(
			["Sàn TMĐT", 45],
			["Livestream", 30],
			["Siêu thị/Cửa hàng tiện lợi", 25],
		),
		wtpBand: "300–700 nghìn đồng/lần mua",
		purchaseFrequency: "1–2 lần/tuần",
		sampleSize: 91,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
	{
		id: "seed-005",
		provinceCode: "79",
		provinceName: "TP. Hồ Chí Minh",
		wardOrCommune: "Thủ Đức",
		sector: "technology",
		customerType: "b2b",
		segmentLabel: "Cửa hàng kinh doanh online",
		demographicsOrOrg: "Doanh thu 100–500 triệu đồng/tháng",
		painPoint:
			"Khó tích hợp tồn kho, đơn hàng và vận chuyển trên một nền tảng.",
		unmetNeedsRate: 79,
		preferredChannels: channels(
			["B2B portal", 50],
			["Sàn TMĐT", 30],
			["Livestream", 20],
		),
		wtpBand: "2–5 triệu đồng/tháng",
		purchaseFrequency: "Hàng tuần",
		sampleSize: 58,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
	{
		id: "seed-006",
		provinceCode: "79",
		provinceName: "TP. Hồ Chí Minh",
		wardOrCommune: "Bình Thạnh",
		sector: "fmcg",
		customerType: "b2c",
		segmentLabel: "Người tiêu dùng trẻ",
		demographicsOrOrg: "18–28 tuổi, nhạy với đánh giá cộng đồng",
		painPoint: "Lo ngại hàng giả và thông tin sản phẩm chưa minh bạch.",
		unmetNeedsRate: 76,
		preferredChannels: channels(
			["Livestream", 40],
			["Sàn TMĐT", 40],
			["Siêu thị/Cửa hàng tiện lợi", 20],
		),
		wtpBand: "100–300 nghìn đồng/lần mua",
		purchaseFrequency: "Hàng tuần",
		sampleSize: 84,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
	{
		id: "seed-007",
		provinceCode: "48",
		provinceName: "Đà Nẵng",
		wardOrCommune: "Hải Châu",
		sector: "retail",
		customerType: "b2c",
		segmentLabel: "Hộ gia đình đô thị",
		demographicsOrOrg: "25–45 tuổi, mua kết hợp online và offline",
		painPoint: "Ít lựa chọn hàng địa phương chất lượng và giao nhanh.",
		unmetNeedsRate: 66,
		preferredChannels: channels(
			["Siêu thị/Cửa hàng tiện lợi", 40],
			["Sàn TMĐT", 35],
			["Chợ truyền thống", 25],
		),
		wtpBand: "100–300 nghìn đồng/lần mua",
		purchaseFrequency: "1–2 lần/tuần",
		sampleSize: 62,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
	{
		id: "seed-008",
		provinceCode: "48",
		provinceName: "Đà Nẵng",
		wardOrCommune: "Sơn Trà",
		sector: "logistics",
		customerType: "b2b",
		segmentLabel: "Cơ sở lưu trú và dịch vụ",
		demographicsOrOrg: "Khách sạn, homestay, nhà hàng quy mô nhỏ",
		painPoint: "Nguồn cung theo mùa biến động và khó theo dõi đơn giao.",
		unmetNeedsRate: 72,
		preferredChannels: channels(
			["B2B portal", 45],
			["Chợ truyền thống", 30],
			["Sàn TMĐT", 25],
		),
		wtpBand: "5–20 triệu đồng/lần mua",
		purchaseFrequency: "Hàng tuần",
		sampleSize: 37,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
	{
		id: "seed-009",
		provinceCode: "31",
		provinceName: "Hải Phòng",
		wardOrCommune: "Hồng Bàng",
		sector: "logistics",
		customerType: "b2b",
		segmentLabel: "Nhà phân phối địa phương",
		demographicsOrOrg: "Kho hàng vừa, phục vụ bán kính 30–50 km",
		painPoint: "Chi phí chặng cuối cao và thiếu dữ liệu dự báo nhu cầu.",
		unmetNeedsRate: 81,
		preferredChannels: channels(
			["B2B portal", 50],
			["Chợ truyền thống", 30],
			["Sàn TMĐT", 20],
		),
		wtpBand: "20–50 triệu đồng/tháng",
		purchaseFrequency: "Hàng ngày",
		sampleSize: 31,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
	{
		id: "seed-010",
		provinceCode: "92",
		provinceName: "Cần Thơ",
		wardOrCommune: "Ninh Kiều",
		sector: "fmcg",
		customerType: "b2c",
		segmentLabel: "Người mua tại đô thị miền Tây",
		demographicsOrOrg: "25–50 tuổi, ưu tiên hàng thiết yếu",
		painPoint:
			"Thời gian giao liên tỉnh lâu và phí vận chuyển thiếu minh bạch.",
		unmetNeedsRate: 78,
		preferredChannels: channels(
			["Chợ truyền thống", 40],
			["Sàn TMĐT", 35],
			["Siêu thị/Cửa hàng tiện lợi", 25],
		),
		wtpBand: "100–300 nghìn đồng/lần mua",
		purchaseFrequency: "1–2 lần/tuần",
		sampleSize: 55,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
	{
		id: "seed-011",
		provinceCode: "27",
		provinceName: "Bắc Ninh",
		wardOrCommune: "Phường Võ Cường",
		sector: "technology",
		customerType: "b2b",
		segmentLabel: "Nhà cung ứng khu công nghiệp",
		demographicsOrOrg: "Doanh nghiệp vừa, phục vụ khách hàng nhà máy",
		painPoint: "Thiếu kênh mua hàng chuyên nghiệp và báo giá theo hợp đồng.",
		unmetNeedsRate: 75,
		preferredChannels: channels(
			["B2B portal", 55],
			["Sàn TMĐT", 25],
			["Chợ truyền thống", 20],
		),
		wtpBand: "20–50 triệu đồng/đơn",
		purchaseFrequency: "1–2 lần/tháng",
		sampleSize: 29,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
	{
		id: "seed-012",
		provinceCode: "75",
		provinceName: "Đồng Nai",
		wardOrCommune: "Biên Hòa",
		sector: "retail",
		customerType: "b2c",
		segmentLabel: "Công nhân và gia đình trẻ",
		demographicsOrOrg: "22–40 tuổi, mua theo ngân sách tuần",
		painPoint: "Khó nhận hàng ngoài giờ làm và ít điểm nhận hàng thuận tiện.",
		unmetNeedsRate: 69,
		preferredChannels: channels(
			["Siêu thị/Cửa hàng tiện lợi", 40],
			["Sàn TMĐT", 35],
			["Chợ truyền thống", 25],
		),
		wtpBand: "100–300 nghìn đồng/lần mua",
		purchaseFrequency: "2–3 lần/tuần",
		sampleSize: 67,
		periodLabel: "H1 2026",
		sourceLabel: "Khảo sát mẫu thị trường ECOM (Demo)",
		origin: "seed",
		createdAt: "2026-06-30T00:00:00.000Z",
	},
];

export function filterCustomerRecords(
	records: CustomerResearchRecord[],
	filters: CustomerResearchFilters,
): CustomerResearchRecord[] {
	const wardQuery = filters.wardQuery ? normalizeSearch(filters.wardQuery) : "";
	const keyword = filters.keyword ? normalizeSearch(filters.keyword) : "";

	return records.filter((record) => {
		const matchesProvince =
			!filters.provinceCode || record.provinceCode === filters.provinceCode;
		const matchesWard =
			!wardQuery || normalizeSearch(record.wardOrCommune).includes(wardQuery);
		const matchesType =
			!filters.customerType ||
			filters.customerType === "all" ||
			record.customerType === filters.customerType;
		const matchesSector = !filters.sector || record.sector === filters.sector;
		const searchable = normalizeSearch(
			`${record.painPoint} ${record.segmentLabel} ${record.sector} ${record.wardOrCommune}`,
		);
		return (
			matchesProvince &&
			matchesWard &&
			matchesType &&
			matchesSector &&
			(!keyword || searchable.includes(keyword))
		);
	});
}

export function summarizeCustomerResearch(
	records: CustomerResearchRecord[],
): CustomerResearchSummary {
	const totalSampleSize = records.reduce(
		(sum, record) => sum + record.sampleSize,
		0,
	);
	const weightedRate = records.reduce(
		(sum, record) => sum + record.unmetNeedsRate * record.sampleSize,
		0,
	);
	const provinces = new Map<
		string,
		{ provinceName: string; rate: number; sampleSize: number }
	>();
	const wards = new Set<string>();
	// Denominator is every filtered record, not only records naming the channel:
	// a record without a channel contributes 0, so the mean is the channel's
	// summed share divided by records.length. Each record's own shares sum to
	// 100 (repository validation), so the mean stays on a 0–100 scale; the
	// former sum across records read as a total share and hit 385%.
	const channelMap = new Map<string, number>();
	const channelLabels = new Map<string, string>();
	const wtp = new Map<string, number>();
	const frequencyMap = new Map<string, number>();

	for (const record of records) {
		const province = provinces.get(record.provinceCode) ?? {
			provinceName: record.provinceName || record.provinceCode,
			rate: 0,
			sampleSize: 0,
		};
		province.rate += record.unmetNeedsRate * record.sampleSize;
		province.sampleSize += record.sampleSize;
		provinces.set(record.provinceCode, province);
		const ward = normalizeSearch(record.wardOrCommune);
		if (ward) wards.add(`${record.provinceCode}:${ward}`);
		const recordShares = new Map<string, number>();
		for (const preference of record.preferredChannels) {
			const channel = normalizeSearch(preference.channel);
			if (!channel) continue;
			if (!channelLabels.has(channel))
				channelLabels.set(channel, preference.channel.trim());
			recordShares.set(
				channel,
				(recordShares.get(channel) ?? 0) + preference.sharePercent,
			);
		}
		for (const [channel, share] of recordShares) {
			channelMap.set(channel, (channelMap.get(channel) ?? 0) + share);
		}
		const band = record.wtpBand.trim();
		if (band) wtp.set(band, (wtp.get(band) ?? 0) + 1);
		const frequency = record.purchaseFrequency.trim();
		if (frequency)
			frequencyMap.set(frequency, (frequencyMap.get(frequency) ?? 0) + 1);
	}

	const byChannel = [...channelMap.entries()]
		.map(([channel, share]) => ({
			channel: channelLabels.get(channel) ?? channel,
			avgSharePercent: records.length ? share / records.length : 0,
		}))
		.sort(
			(a, b) =>
				b.avgSharePercent - a.avgSharePercent ||
				a.channel.localeCompare(b.channel),
		);

	return {
		totalRecords: records.length,
		totalSampleSize,
		avgUnmetNeedsRate: totalSampleSize ? weightedRate / totalSampleSize : 0,
		provinceCount: provinces.size,
		wardCount: wards.size,
		topChannel: byChannel[0]?.channel ?? null,
		byProvince: [...provinces.values()]
			.map((value) => ({
				provinceName: value.provinceName,
				avgUnmetNeedsRate: value.sampleSize ? value.rate / value.sampleSize : 0,
				sampleSize: value.sampleSize,
			}))
			.sort((a, b) => b.avgUnmetNeedsRate - a.avgUnmetNeedsRate),
		byChannel,
		byWtpBand: [...wtp.entries()]
			.map(([band, count]) => ({ band, count }))
			.sort((a, b) => b.count - a.count),
		byFrequency: [...frequencyMap.entries()]
			.map(([frequency, count]) => ({ frequency, count }))
			.sort((a, b) => b.count - a.count),
	};
}

/**
 * Counts each filtered record once per source role. demo + this-device partition
 * the set; published overlaps both, so the three numbers never add up to total.
 */
export function summarizeRecordSources(
	records: CustomerResearchRecord[],
	publishedIds: readonly string[],
): RecordSourceSummary {
	const published = new Set(publishedIds);
	let seed = 0;
	let local = 0;
	let publishedInFilter = 0;
	for (const record of records) {
		if (record.origin === "user") local += 1;
		else seed += 1;
		if (published.has(record.id)) publishedInFilter += 1;
	}
	return {
		total: records.length,
		seed,
		local,
		published: publishedInFilter,
	};
}

const csvCell = (value: string | number): string => {
	let text = String(value);
	if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
	return `"${text.replace(/"/g, '""')}"`;
};

export function customerRecordsToCsv(
	records: CustomerResearchRecord[],
): string {
	const headers = [
		"id",
		"provinceCode",
		"provinceName",
		"wardOrCommune",
		"sector",
		"customerType",
		"segmentLabel",
		"demographicsOrOrg",
		"painPoint",
		"unmetNeedsRate",
		"preferredChannels",
		"wtpBand",
		"purchaseFrequency",
		"sampleSize",
		"periodLabel",
		"sourceLabel",
		"origin",
		"createdAt",
	];
	const rows = records.map((record) => [
		record.id,
		record.provinceCode,
		record.provinceName,
		record.wardOrCommune,
		record.sector,
		record.customerType,
		record.segmentLabel,
		record.demographicsOrOrg,
		record.painPoint,
		record.unmetNeedsRate,
		record.preferredChannels
			.map((item) => `${item.channel} ${item.sharePercent}%`)
			.join("; "),
		record.wtpBand,
		record.purchaseFrequency,
		record.sampleSize,
		record.periodLabel,
		record.sourceLabel,
		record.origin,
		record.createdAt,
	]);
	return [headers, ...rows]
		.map((row) => row.map(csvCell).join(","))
		.join("\r\n");
}

export function customerRecordsToJson(
	records: CustomerResearchRecord[],
): string {
	return JSON.stringify(
		{
			exportedAt: new Date().toISOString(),
			disclaimer:
				"Dữ liệu demo/illustrative data, không đại diện cho kết quả khảo sát thực tế.",
			records,
		},
		null,
		2,
	);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

const isStoredRecord = (value: unknown): value is CustomerResearchRecord =>
	isRecord(value) &&
	typeof value.id === "string" &&
	typeof value.provinceCode === "string" &&
	typeof value.provinceName === "string" &&
	typeof value.wardOrCommune === "string" &&
	typeof value.sector === "string" &&
	(value.customerType === "b2c" || value.customerType === "b2b") &&
	typeof value.segmentLabel === "string" &&
	typeof value.demographicsOrOrg === "string" &&
	typeof value.painPoint === "string" &&
	typeof value.unmetNeedsRate === "number" &&
	Array.isArray(value.preferredChannels) &&
	value.preferredChannels.every(
		(item: unknown) =>
			isRecord(item) &&
			typeof item.channel === "string" &&
			typeof item.sharePercent === "number",
	) &&
	typeof value.wtpBand === "string" &&
	typeof value.purchaseFrequency === "string" &&
	typeof value.sampleSize === "number" &&
	typeof value.periodLabel === "string" &&
	typeof value.sourceLabel === "string" &&
	typeof value.createdAt === "string";

const STORAGE_KEY = "ecom-customer-research-user-v1";

export function loadStoredCustomerRecords(): CustomerResearchRecord[] {
	if (typeof window === "undefined") return [];
	try {
		const parsed: unknown = JSON.parse(
			window.localStorage.getItem(STORAGE_KEY) ?? "null",
		);
		if (!Array.isArray(parsed)) return [];
		return parsed
			.filter(isStoredRecord)
			.map((record) => ({ ...record, origin: "user" }));
	} catch {
		return [];
	}
}

export function saveStoredCustomerRecords(
	userRecords: CustomerResearchRecord[],
): boolean {
	if (typeof window === "undefined") return false;
	try {
		window.localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify(
				userRecords.map((record) => ({ ...record, origin: "user" })),
			),
		);
		return true;
	} catch {
		return false;
	}
}

export const MAX_SYNC_BATCH_SIZE = 25;
export const MAX_SYNC_PAYLOAD_BYTES = 32 * 1024;
export const CUSTOMER_RESEARCH_STUDY_CODE_PREFIX = "CR-";

export function toCustomerResearchStudyCode(idOrCode: string): string {
	const clean = idOrCode
		.trim()
		.replace(/^CR-/i, "")
		.replace(/[^A-Za-z0-9._-]/g, "-")
		.slice(0, 60);
	return `${CUSTOMER_RESEARCH_STUDY_CODE_PREFIX}${clean || "RECORD"}`;
}

export function distinctChannels(channels: readonly ChannelPreference[]) {
	const keys = channels.map((item) => normalizeSearch(item.channel));
	return !keys.includes("") && new Set(keys).size === keys.length;
}

export function confirmedSurveyRecords(
	batch: readonly CustomerResearchRecord[],
	results: unknown,
) {
	if (!Array.isArray(results)) return [];
	const codes = new Set(
		results
			.map((item) => item?.code)
			.filter((code) => typeof code === "string"),
	);
	return batch.filter((item) =>
		codes.has(toCustomerResearchStudyCode(item.id)),
	);
}

export function isSyncEligibleRecord(record: CustomerResearchRecord): boolean {
	const channelSum = record.preferredChannels.reduce(
		(acc, ch) => acc + ch.sharePercent,
		0,
	);
	return record.preferredChannels.length > 0 && Math.round(channelSum) === 100;
}

export function selectPendingSyncRecords(
	records: readonly CustomerResearchRecord[],
	syncedIds: ReadonlySet<string>,
): CustomerResearchRecord[] {
	const seen = new Set<string>();
	const pending: CustomerResearchRecord[] = [];
	for (const record of records) {
		if (seen.has(record.id)) continue;
		seen.add(record.id);
		if (isSyncEligibleRecord(record) && !syncedIds.has(record.id)) {
			pending.push(record);
		}
	}
	return pending;
}

export function chunkSyncBatches(
	items: readonly CustomerResearchRecord[],
	batchSize = MAX_SYNC_BATCH_SIZE,
): CustomerResearchRecord[][] {
	const size = Math.min(
		MAX_SYNC_BATCH_SIZE,
		Math.max(1, Math.floor(batchSize)),
	);
	const batches: CustomerResearchRecord[][] = [];
	const encoder = new TextEncoder();
	const envelopeBytes = encoder.encode(JSON.stringify({ records: [] })).length;
	let bytes = envelopeBytes;
	let batch: CustomerResearchRecord[] = [];
	for (const item of items) {
		const itemBytes = encoder.encode(JSON.stringify(item)).length;
		if (itemBytes + envelopeBytes > MAX_SYNC_PAYLOAD_BYTES)
			throw new RangeError("Survey record exceeds the upload limit");
		// Every subsequent item adds its JSON bytes and one comma.
		if (
			batch.length &&
			(batch.length >= size || bytes + 1 + itemBytes > MAX_SYNC_PAYLOAD_BYTES)
		) {
			batches.push(batch);
			batch = [];
			bytes = envelopeBytes;
		}
		bytes += itemBytes + (batch.length ? 1 : 0);
		batch.push(item);
	}
	if (batch.length) batches.push(batch);
	return batches;
}

export function createUserRecordId(): string {
	const cryptoObject =
		typeof globalThis.crypto !== "undefined" ? globalThis.crypto : undefined;
	if (cryptoObject && typeof cryptoObject.randomUUID === "function") {
		return `user-${cryptoObject.randomUUID()}`;
	}
	return `user-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
