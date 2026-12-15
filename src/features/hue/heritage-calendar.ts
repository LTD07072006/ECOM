/**
 * HUE-26–30, HUE-40 and BS-03–06 — Huế heritage timeline, festival calendar,
 * conservation reference and the áo dài day planner.
 *
 * Pure module: no React, no DOM, no network. Every row cites the source that was
 * read for it (docs/research/hue-site-scoring.md). Nothing is priced, scheduled
 * or dated from guesswork: an unknown value stays null and the caller prints it
 * as unknown instead of zero.
 */

import type { Data } from "./model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	type Locale,
	poiGroup,
	pointProperties,
} from "./points";
import { featureProperties } from "./workspace-data";

export type Localized = { vi: string; en: string };

export type SourceRef = { label: Localized; url: string };

/** The day every row below was last compared against its source. */
export const sourceCheckedOn = "15/12/2026";

/* -------------------------------------------------------------------------- */
/* HUE-26 · periods, with the map overlay limitation kept explicit             */
/* -------------------------------------------------------------------------- */

export type HeritagePeriodKey =
	| "pre-1802"
	| "gia-long"
	| "minh-mang"
	| "late-nguyen-early-20th"
	| "post-1975"
	| "modern"
	| "post-2025";

export type HeritagePeriod = {
	key: HeritagePeriodKey;
	label: Localized;
	/** Construction years inside the period, inclusive; null is open-ended. */
	from: number | null;
	to: number | null;
};

/**
 * The eight periods of HUE-26, with the two twentieth-century ones merged: the
 * late Nguyễn reign and the early twentieth century overlap between 1900 and
 * 1945, and no source read here separates them. An unlisted year is "outside
 * the recorded milestones" rather than silently falling into a bucket.
 */
export const heritagePeriods: readonly HeritagePeriod[] = [
	{
		key: "pre-1802",
		label: {
			vi: "Trước khi xây Kinh thành (trước 1802)",
			en: "Before the citadel (pre-1802)",
		},
		from: null,
		to: 1801,
	},
	{
		key: "gia-long",
		label: { vi: "Thời Gia Long (1802–1819)", en: "Gia Long (1802–1819)" },
		from: 1802,
		to: 1819,
	},
	{
		key: "minh-mang",
		label: { vi: "Thời Minh Mạng (1820–1840)", en: "Minh Mạng (1820–1840)" },
		from: 1820,
		to: 1840,
	},
	{
		key: "late-nguyen-early-20th",
		label: {
			vi: "Cuối triều Nguyễn và đầu thế kỷ XX (1841–1945)",
			en: "Late Nguyễn and early twentieth century (1841–1945)",
		},
		from: 1841,
		to: 1945,
	},
	{
		key: "post-1975",
		label: { vi: "Sau năm 1975 (1975–1994)", en: "After 1975 (1975–1994)" },
		from: 1975,
		to: 1994,
	},
	{
		key: "modern",
		label: { vi: "Huế hiện đại (1995–2024)", en: "Modern Huế (1995–2024)" },
		from: 1995,
		to: 2024,
	},
	{
		key: "post-2025",
		label: {
			vi: "Sau sắp xếp hành chính 2025 (từ 2025)",
			en: "After the 2025 reorganisation (2025 on)",
		},
		from: 2025,
		to: null,
	},
];

/**
 * HUE-26 asks for historic basemap overlays. None is in this repository and no
 * licence for one was read, so the timeline only filters dated monuments on the
 * present-day map. Say so instead of drawing an unlicensed layer.
 */
export const heritageBasemapNote: Localized = {
	vi: "Chưa có bản đồ cổ hay ảnh tư liệu được phép dùng trong kho dữ liệu này, nên thanh thời gian chỉ lọc các mốc công trình đã có nguồn trên nền bản đồ hiện tại. Không chồng lớp lịch sử khi chưa xác minh quyền sử dụng và độ chính xác căn chỉnh.",
	en: "No historic map or archival image with a usable licence is in this dataset, so the timeline only filters sourced monuments on the present-day basemap. No historic layer is overlaid while its licence and registration accuracy are unverified.",
};

export function periodOfYear(year: number | null): HeritagePeriodKey | null {
	if (year === null || !Number.isFinite(year)) return null;
	const match = heritagePeriods.find(
		(period) =>
			(period.from === null || year >= period.from) &&
			(period.to === null || year <= period.to),
	);
	return match?.key ?? null;
}

/* -------------------------------------------------------------------------- */
/* HUE-27–29 · monument catalogue                                            */
/* -------------------------------------------------------------------------- */

export type HeritageDynastyKey = "gia-long" | "minh-mang";

/** HUE-29 style buckets; a bucket with no sourced row stays visibly empty. */
export type HeritageStyleKey =
	| "court"
	| "garden-house"
	| "ruong-house"
	| "residence"
	| "french"
	| "religious"
	| "vernacular"
	| "modern";

export type HeritageStatusKey =
	| "intact"
	| "restored"
	| "restoring"
	| "traces"
	| "unverified";

export const heritageDynasties: readonly {
	key: HeritageDynastyKey;
	label: Localized;
}[] = [
	{ key: "gia-long", label: { vi: "Gia Long", en: "Gia Long" } },
	{ key: "minh-mang", label: { vi: "Minh Mạng", en: "Minh Mạng" } },
];

export const heritageStyles: readonly {
	key: HeritageStyleKey;
	label: Localized;
}[] = [
	{ key: "court", label: { vi: "Cung đình", en: "Court" } },
	{ key: "garden-house", label: { vi: "Nhà vườn", en: "Garden house" } },
	{ key: "ruong-house", label: { vi: "Nhà rường", en: "Rường house" } },
	{ key: "residence", label: { vi: "Phủ đệ", en: "Residence" } },
	{ key: "french", label: { vi: "Kiến trúc Pháp", en: "French" } },
	{ key: "religious", label: { vi: "Tôn giáo", en: "Religious" } },
	{ key: "vernacular", label: { vi: "Dân gian", en: "Vernacular" } },
	{ key: "modern", label: { vi: "Đô thị hiện đại", en: "Modern urban" } },
];

export const heritageStatuses: readonly {
	key: HeritageStatusKey;
	label: Localized;
}[] = [
	{ key: "intact", label: { vi: "Còn tồn tại", en: "Extant" } },
	{ key: "restored", label: { vi: "Đã phục dựng", en: "Rebuilt" } },
	{ key: "restoring", label: { vi: "Đang tu bổ", en: "Under restoration" } },
	{ key: "traces", label: { vi: "Chỉ còn dấu tích", en: "Traces only" } },
	{
		key: "unverified",
		label: { vi: "Chưa đủ thông tin", en: "Not enough information" },
	},
];

export type HeritageSite = {
	id: string;
	name: Localized;
	/** Construction year from the source; null when the source states none. */
	year: number | null;
	built: Localized;
	dynasties: readonly HeritageDynastyKey[];
	styles: readonly HeritageStyleKey[];
	status: HeritageStatusKey;
	/** Original POI id, so the map opens the published point, not a copy. */
	osmRef: string | null;
	sources: readonly SourceRef[];
	unesco: boolean;
	note: Localized;
};

export const heritageSites: readonly HeritageSite[] = [
	{
		id: "dien-thai-hoa",
		name: { vi: "Điện Thái Hòa", en: "Thái Hòa palace" },
		year: 1805,
		built: {
			vi: "1805, mốc 1833; khởi công tu bổ 2021",
			en: "1805 with a 1833 milestone; restoration broke ground in 2021",
		},
		dynasties: ["gia-long", "minh-mang"],
		styles: ["court"],
		status: "restoring",
		osmRef: "way/531031566",
		sources: [
			{
				label: {
					vi: "Cổng thông tin Du lịch Việt Nam · Điện Thái Hòa",
					en: "Vietnam Tourism · Thái Hòa palace",
				},
				url: "https://vietnamtourism.vn/index.php/tourism/items/448",
			},
			{
				label: {
					vi: "Bộ VHTTDL · khởi công tu bổ Điện Thái Hòa 2021",
					en: "Ministry of Culture · 2021 restoration groundbreaking",
				},
				url: "https://bvhttdl.gov.vn/khoi-cong-du-an-bao-ton-tu-bo-tong-the-di-tich-dien-thai-hoa-thuoc-dai-noi-hue-20211123200045195.htm",
			},
		],
		unesco: true,
		note: {
			vi: "Nguồn chỉ xác nhận khởi công tu bổ năm 2021, không nêu ngày hoàn thành hay mức mở cửa hiện tại. Điểm trên bản đồ là điểm đại diện của khu vực.",
			en: "The source confirms only the 2021 groundbreaking; it states no completion date or current access. The map point represents the area.",
		},
	},
	{
		id: "ngo-mon",
		name: { vi: "Ngọ Môn", en: "Ngọ Môn gate" },
		year: 1833,
		built: { vi: "1833, triều Minh Mạng", en: "1833, under Minh Mạng" },
		dynasties: ["minh-mang"],
		styles: ["court"],
		status: "intact",
		osmRef: "way/172657562",
		sources: [
			{
				label: {
					vi: "Cổng thông tin Du lịch Việt Nam · Ngọ Môn",
					en: "Vietnam Tourism · Ngọ Môn gate",
				},
				url: "https://vietnamtourism.vn/index.php/tourism/items/447/8",
			},
		],
		unesco: true,
		note: {
			vi: "Điểm trên bản đồ là điểm đại diện cho khu vực, không phải cổng hay lối vào. Giờ hoạt động lấy từ bản ghi OSM, chưa được đơn vị quản lý xác nhận.",
			en: "The map point represents the area, not a gate or entrance. Opening hours come from the OSM record and are not confirmed by the managing body.",
		},
	},
	{
		id: "dien-can-chanh",
		name: { vi: "Điện Cần Chánh", en: "Cần Chánh palace" },
		year: null,
		built: { vi: "cháy năm 1947", en: "burned in 1947" },
		dynasties: [],
		styles: ["court"],
		status: "traces",
		osmRef: null,
		sources: [
			{
				label: {
					vi: "UNESCO · hoạt động bảo tồn Huế",
					en: "UNESCO · Huế conservation activities",
				},
				url: "https://whc.unesco.org/en/activities/323/",
			},
		],
		unesco: true,
		note: {
			vi: "Nguồn chỉ ghi nhận điện Cần Chánh cháy năm 1947; không nêu niên đại khởi dựng nên công trình không được xếp vào một triều vua. Dữ liệu bản đồ không có điểm nào cho công trình này.",
			en: "The source records only that Cần Chánh burned in 1947; it states no construction date, so the monument is not assigned to a reign. The map data holds no point for it.",
		},
	},
];

/** HUE-30 · the complex-level inscription, kept beside the monuments. */
export const heritageListing = {
	inscribed: 1993,
	label: {
		vi: "Quần thể di tích Cố đô Huế · UNESCO 678",
		en: "Complex of Huế Monuments · UNESCO 678",
	},
	url: "https://whc.unesco.org/en/list/678/",
	agency: {
		vi: "Trung tâm Bảo tồn Di tích Cố đô Huế",
		en: "Huế Monuments Conservation Centre",
	},
	agencyUrl: "https://hueworldheritage.org.vn/",
	feesUrl: "https://hueworldheritage.org.vn/Thong-tin-tham-quan/Gia-ve",
	note: {
		vi: "Ghi danh năm 1993 cho quần thể, không phải cho mọi công trình trong thành phố. Bộ dữ liệu chưa có đa giác vùng bảo vệ hay vùng đệm được công bố, nên không có ranh giới nào để đo.",
		en: "Inscribed in 1993 for the complex, not for every monument in the city. The dataset holds no published protection or buffer polygon, so there is no boundary to measure against.",
	},
} as const;

export type HeritageFilters = {
	dynasties: readonly HeritageDynastyKey[];
	styles: readonly HeritageStyleKey[];
	statuses: readonly HeritageStatusKey[];
	period: HeritagePeriodKey | null;
};

export const emptyHeritageFilters: HeritageFilters = {
	dynasties: [],
	styles: [],
	statuses: [],
	period: null,
};

/** A filter list that is empty means "no restriction" for that facet. */
export function heritageFilter(
	sites: readonly HeritageSite[],
	filters: HeritageFilters,
): HeritageSite[] {
	return sites.filter((site) => {
		if (filters.dynasties.length) {
			if (!site.dynasties.some((key) => filters.dynasties.includes(key)))
				return false;
		}
		if (filters.styles.length) {
			if (!site.styles.some((key) => filters.styles.includes(key)))
				return false;
		}
		if (filters.statuses.length && !filters.statuses.includes(site.status))
			return false;
		if (filters.period !== null && periodOfYear(site.year) !== filters.period)
			return false;
		return true;
	});
}

export type HeritageCounts = {
	dynasties: Record<string, number>;
	styles: Record<string, number>;
	statuses: Record<string, number>;
	/** Monuments the source dates to no reign at all. */
	undated: number;
};

export function heritageCounts(sites: readonly HeritageSite[]): HeritageCounts {
	const dynasties: Record<string, number> = {};
	const styles: Record<string, number> = {};
	const statuses: Record<string, number> = {};
	let undated = 0;
	for (const site of sites) {
		if (!site.dynasties.length) undated += 1;
		for (const key of site.dynasties)
			dynasties[key] = (dynasties[key] ?? 0) + 1;
		for (const key of site.styles) styles[key] = (styles[key] ?? 0) + 1;
		statuses[site.status] = (statuses[site.status] ?? 0) + 1;
	}
	return { dynasties, styles, statuses, undated };
}

/* -------------------------------------------------------------------------- */
/* BS-03 · festival calendar                                                  */
/* -------------------------------------------------------------------------- */

export type FestivalEvent = {
	id: string;
	title: Localized;
	/** Vietnam calendar dates, YYYY-MM-DD; compared as calendar dates. */
	startsOn: string;
	endsOn: string;
	venue: Localized;
	/** Published POI id of the venue, when the snapshot carries one. */
	venueRef: string | null;
	organizer: Localized;
	/** Published clock time in Vietnam when the plan states one. */
	endsAt: string | null;
	sources: readonly SourceRef[];
	note: Localized | null;
};

const festivalPlan =
	"https://hue.gov.vn/Portals/0/Uploads/VBPL/Nam2026/Thang1/00.00.H57-500-KH-UBND-2025-PL2_signed.pdf";
const festivalAppendix =
	"https://hue.gov.vn/Portals/0/Uploads/VBPL/Nam2026/Thang1/00.00.H57-500-KH-UBND-2025-PL4.pdf";
const aoDaiWeekPage =
	"https://svhttdl.hue.gov.vn/tin-trong-tinh/tuan-le-ao-dai-hue-2026-lan-toa-gia-tri-di-san-ton-vinh-ban-sac-viet.html";

const organizer = {
	vi: "UBND thành phố Huế",
	en: "Huế City People's Committee",
};

export const festivalEvents: readonly FestivalEvent[] = [
	{
		id: "festival-opening",
		title: {
			vi: "Khai mạc Festival Huế 2026",
			en: "Festival Huế 2026 opening",
		},
		startsOn: "2026-04-25",
		endsOn: "2026-04-25",
		venue: { vi: "Ngọ Môn, Hoàng Cung", en: "Ngọ Môn, Imperial City" },
		venueRef: "way/172657562",
		organizer,
		endsAt: null,
		sources: [
			{
				label: {
					vi: "Kế hoạch 500/KH-UBND · Festival Huế 2026",
					en: "Plan 500/KH-UBND · Festival Huế 2026",
				},
				url: festivalPlan,
			},
		],
		note: {
			vi: "Kế hoạch nêu ngày khai mạc tại Ngọ Môn; giờ bắt đầu và kết thúc chưa được công bố trong văn bản đã đọc.",
			en: "The plan states the opening date at Ngọ Môn; the start and end clock times are not published in the document read.",
		},
	},
	{
		id: "hoang-cung-huyen-da",
		title: { vi: "Hoàng Cung Huyễn Dạ", en: "Hoàng Cung Huyễn Dạ" },
		startsOn: "2026-04-25",
		endsOn: "2026-04-28",
		venue: { vi: "Ngọ Môn, Hoàng Cung", en: "Ngọ Môn, Imperial City" },
		venueRef: "way/172657562",
		organizer,
		endsAt: null,
		sources: [
			{
				label: {
					vi: "Phụ lục chương trình 500/KH-UBND, mục 15–16",
					en: "Programme appendix 500/KH-UBND, items 15–16",
				},
				url: festivalAppendix,
			},
			{
				label: {
					vi: "Kế hoạch 500/KH-UBND · Festival Huế 2026",
					en: "Plan 500/KH-UBND · Festival Huế 2026",
				},
				url: festivalPlan,
			},
		],
		note: {
			vi: "Sự kiện nhiều ngày 25–28/4/2026. Văn bản nêu khoảng ngày, không nêu giờ mở và giờ kết thúc từng đêm.",
			en: "A multi-day event, 25–28/4/2026. The document gives the date range and no nightly opening or closing time.",
		},
	},
	{
		id: "tuan-nghe-thuat",
		title: {
			vi: "Tuần lễ nghệ thuật Festival Huế 2026",
			en: "Festival Huế 2026 arts week",
		},
		startsOn: "2026-06-13",
		endsOn: "2026-06-18",
		venue: {
			vi: "Sân khấu cộng đồng thành phố Huế",
			en: "Huế community stage",
		},
		venueRef: null,
		organizer,
		endsAt: null,
		sources: [
			{
				label: {
					vi: "Phụ lục chương trình 500/KH-UBND, mục 39",
					en: "Programme appendix 500/KH-UBND, item 39",
				},
				url: festivalAppendix,
			},
		],
		note: {
			vi: "Tuần nghệ thuật 13–18/6/2026; sân khấu cộng đồng diễn ra 13–16/6. Văn bản đã đọc không nêu địa chỉ cụ thể của sân khấu.",
			en: "The arts week runs 13–18/6/2026 with the community stage on 13–16/6. The document read gives no street address for the stage.",
		},
	},
	{
		id: "ao-dai-quoc-hoc",
		title: {
			vi: "Tuần lễ Áo dài Huế 2026 · hoạt động trước Quốc Học",
			en: "Huế Áo dài Week 2026 · activity opposite Quốc Học",
		},
		startsOn: "2026-07-03",
		endsOn: "2026-07-03",
		venue: {
			vi: "Trường Quốc Học Huế",
			en: "Quốc Học Huế school",
		},
		venueRef: "way/695775622",
		organizer: {
			vi: "Sở Văn hóa và Thể thao Huế",
			en: "Huế Department of Culture and Sports",
		},
		endsAt: null,
		sources: [
			{
				label: {
					vi: "Sở VHTTDL Huế · Tuần lễ Áo dài Huế 2026",
					en: "Huế culture department · Áo dài Week 2026",
				},
				url: aoDaiWeekPage,
			},
		],
		note: {
			vi: "Bài của sở nêu hoạt động ngày 3/7/2026 trước Quốc Học; giờ bắt đầu không được nêu.",
			en: "The department's article gives an activity on 3/7/2026 opposite Quốc Học; no start time is stated.",
		},
	},
	{
		id: "ao-dai-phuoc-tich",
		title: {
			vi: "Tuần lễ Áo dài Huế 2026 · hoạt động tại Phước Tích",
			en: "Huế Áo dài Week 2026 · activity at Phước Tích",
		},
		startsOn: "2026-07-11",
		endsOn: "2026-07-11",
		venue: { vi: "Làng cổ Phước Tích", en: "Phước Tích ancient village" },
		venueRef: "node/9960123517",
		organizer: {
			vi: "Sở Văn hóa và Thể thao Huế",
			en: "Huế Department of Culture and Sports",
		},
		endsAt: null,
		sources: [
			{
				label: {
					vi: "Sở VHTTDL Huế · Tuần lễ Áo dài Huế 2026",
					en: "Huế culture department · Áo dài Week 2026",
				},
				url: aoDaiWeekPage,
			},
		],
		note: {
			vi: "Bài của sở nêu hoạt động ngày 11/7/2026 tại Phước Tích; giờ bắt đầu không được nêu.",
			en: "The department's article gives an activity on 11/7/2026 at Phước Tích; no start time is stated.",
		},
	},
];

/** Today as a Vietnam calendar date, so the phase never follows the host zone. */
export function vnToday(now: Date): string {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "Asia/Ho_Chi_Minh",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(now);
	const pick = (type: string) =>
		parts.find((part) => part.type === type)?.value;
	return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export type EventPhase = "upcoming" | "running" | "ended";

export function eventPhase(event: FestivalEvent, today: string): EventPhase {
	if (today < event.startsOn) return "upcoming";
	if (today > event.endsOn) return "ended";
	return "running";
}

/**
 * Splits a range into what has not finished and what has. A dead programme is
 * kept apart instead of listed as if it were ahead; with no calendar day yet,
 * nothing is dropped so a server render still carries every sourced row.
 */
export function splitEndedEvents(
	events: readonly FestivalEvent[],
	today: string | null,
): { live: FestivalEvent[]; ended: FestivalEvent[] } {
	if (!today) return { live: [...events], ended: [] };
	const live: FestivalEvent[] = [];
	const ended: FestivalEvent[] = [];
	for (const event of events) {
		if (eventPhase(event, today) === "ended") ended.push(event);
		else live.push(event);
	}
	return { live, ended };
}

export type FestivalRange = {
	events: FestivalEvent[];
	/** True when the range end is before its start; nothing is listed then. */
	invalid: boolean;
};

/**
 * Events overlapping the range, in start order. Empty bounds mean no limit on
 * that side. A range whose end precedes its start is rejected, not swapped.
 */
export function eventsBetween(
	events: readonly FestivalEvent[],
	from: string | null,
	to: string | null,
): FestivalRange {
	if (from && to && from > to) return { events: [], invalid: true };
	const kept = events.filter(
		(event) => (!to || event.startsOn <= to) && (!from || event.endsOn >= from),
	);
	return {
		events: [...kept].sort(
			(a, b) =>
				a.startsOn.localeCompare(b.startsOn) || a.id.localeCompare(b.id),
		),
		invalid: false,
	};
}

/* -------------------------------------------------------------------------- */
/* Map links, distances and the missing legal boundary                       */
/* -------------------------------------------------------------------------- */

function findFeature(data: Data, id: string): GeoJSON.Feature | null {
	for (const key of ["pois", "companies"] as const) {
		const feature = data[key]?.features.find(
			(entry) => featureProperties(entry).id === id,
		);
		if (feature) return feature;
	}
	return null;
}

/** The published point for a venue or monument, or null when absent. */
export function pointById(
	data: Data,
	id: string | null,
): GeoJSON.Feature | null {
	return id ? findFeature(data, id) : null;
}

export type HeritageDistance = { site: HeritageSite; meters: number };

/** Nearest monument that actually carries a published point. */
export function nearestHeritage(
	data: Data,
	point: Coordinates,
): HeritageDistance | null {
	let best: HeritageDistance | null = null;
	for (const site of heritageSites) {
		const feature = pointById(data, site.osmRef);
		const coordinates = feature ? coordinatesOf(feature) : null;
		if (!coordinates) continue;
		const meters = Math.round(distanceKm(point, coordinates) * 1000);
		if (!best || meters < best.meters) best = { site, meters };
	}
	return best;
}

/**
 * HUE-30 answer for one location. `polygon` stays "no-polygon" because no
 * protection or buffer ring has been published into this dataset, so the only
 * measurable figure is a straight-line reference to the nearest monument point.
 */
export type ConservationLookup = {
	polygon: "no-polygon";
	nearest: HeritageDistance | null;
	/** Monuments with no point in the snapshot, so they cannot be measured. */
	unmapped: HeritageSite[];
};

export function conservationLookup(
	data: Data,
	point: Coordinates | null,
): ConservationLookup {
	return {
		polygon: "no-polygon",
		nearest: point ? nearestHeritage(data, point) : null,
		unmapped: heritageSites.filter((site) => !pointById(data, site.osmRef)),
	};
}

export type NearbyPlace = {
	id: string;
	name: string;
	kind: string;
	ward: string;
	openingHours: string | null;
	meters: number;
	feature: GeoJSON.Feature;
};

export type AfterShowLookup = {
	status: "ok" | "no-venue" | "no-layer";
	venue: GeoJSON.Feature | null;
	places: NearbyPlace[];
	/** Food and shopping POIs inside the radius, and how many state hours. */
	total: number;
	withHours: number;
};

/**
 * BS-03 "sau giờ diễn": food and shopping places inside a walking radius of the
 * venue, with the published opening hours beside them. No event in the calendar
 * publishes an end clock time, so the caller must not claim these are open
 * after the show — it can only show the hours to compare by hand.
 */
export function afterShowPlaces(
	data: Data,
	event: FestivalEvent,
	radiusKm: number,
	limit = 6,
): AfterShowLookup {
	const venue = pointById(data, event.venueRef);
	const centre = venue ? coordinatesOf(venue) : null;
	if (!venue || !centre) {
		return {
			status: data.pois ? "no-venue" : "no-layer",
			venue,
			places: [],
			total: 0,
			withHours: 0,
		};
	}
	const nearby: NearbyPlace[] = [];
	for (const feature of data.pois?.features ?? []) {
		const coordinates = coordinatesOf(feature);
		if (!coordinates) continue;
		const props = pointProperties(feature);
		const group = poiGroup(props.kind);
		if (group !== "food" && group !== "shopping") continue;
		const km = distanceKm(centre, coordinates);
		if (km > radiusKm) continue;
		nearby.push({
			id: props.id,
			name: props.name,
			kind: props.kind,
			ward: props.ward,
			openingHours: props.openingHours,
			meters: Math.round(km * 1000),
			feature,
		});
	}
	nearby.sort(
		(a, b) =>
			(a.openingHours ? 0 : 1) - (b.openingHours ? 0 : 1) ||
			a.meters - b.meters ||
			a.id.localeCompare(b.id),
	);
	return {
		status: "ok",
		venue,
		places: nearby.slice(0, limit),
		total: nearby.length,
		withHours: nearby.filter((place) => place.openingHours).length,
	};
}

/* -------------------------------------------------------------------------- */
/* HUE-40 / BS-04 · áo dài day planner                                       */
/* -------------------------------------------------------------------------- */

export type AoDaiStopKey = "preparing" | "travel" | "fitting" | "photos";

export type AoDaiPlan = {
	startAt: string;
	returnBy: string;
	depositRefundable: boolean;
	durations: Record<AoDaiStopKey, number | null>;
	/** Every amount is typed in by the reader; none is a published price. */
	money: {
		budget: number | null;
		service: number | null;
		ticket: number | null;
		deposit: number | null;
	};
};

export type AoDaiAmountKey = "budget" | "service" | "ticket" | "deposit";

/**
 * Sample durations and the BS-04 illustration budget. They are defaults to edit,
 * not figures any source published: no price list or hire time was read.
 */
export const defaultAoDaiPlan: AoDaiPlan = {
	startAt: "08:00",
	returnBy: "17:00",
	depositRefundable: true,
	durations: { preparing: 30, travel: 30, fitting: 30, photos: 120 },
	money: { budget: 500000, service: null, ticket: null, deposit: null },
};

export type AoDaiStop = {
	key: AoDaiStopKey;
	startMinute: number;
	endMinute: number;
};

export type AoDaiResult = {
	timeStatus: "ok" | "conflict" | "unknown";
	budgetStatus: "within" | "over" | "unknown";
	timeline: AoDaiStop[];
	finishesAt: number | null;
	spareMinutes: number | null;
	overBy: number | null;
	service: number | null;
	ticket: number | null;
	deposit: number | null;
	/** Cash that must be on hand: service + ticket + deposit. */
	cashNeeded: number | null;
	/** Service and ticket only, with a returned deposit left out. */
	spendWithRefund: number | null;
	/** The whole day's cost when the deposit is not returned. */
	spendWithoutRefund: number | null;
	unknown: AoDaiAmountKey[];
};

export function minutesOfDay(text: string): number | null {
	const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
	if (!match) return null;
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	if (!Number.isInteger(hours) || hours > 23 || minutes > 59) return null;
	return hours * 60 + minutes;
}

/** 24-hour clock; a plan running past midnight carries the day count. */
export function clockText(minutes: number): string {
	const days = Math.floor(minutes / 1440);
	const rest = ((minutes % 1440) + 1440) % 1440;
	const hh = String(Math.floor(rest / 60)).padStart(2, "0");
	const mm = String(rest % 60).padStart(2, "0");
	return days > 0 ? `+${days} ${hh}:${mm}` : `${hh}:${mm}`;
}

function minutes(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.max(0, Math.round(value));
}

function amount(value: number | null): number | null {
	if (value === null || !Number.isFinite(value)) return null;
	return Math.max(0, value);
}

/**
 * Builds the day's clock and the money split. The deposit is reported apart
 * from the service cost in every case, and a missing amount makes the totals
 * unknown instead of letting a zero stand in for it.
 */
export function aoDaiPlan(plan: AoDaiPlan): AoDaiResult {
	const start = minutesOfDay(plan.startAt);
	const deadline = minutesOfDay(plan.returnBy);
	const order: readonly AoDaiStopKey[] = [
		"preparing",
		"travel",
		"fitting",
		"photos",
	];
	const timeline: AoDaiStop[] = [];
	let cursor = start;
	if (cursor !== null) {
		for (const key of order) {
			const duration = plan.durations[key];
			if (duration === null) {
				cursor = null;
				break;
			}
			const span = minutes(duration);
			timeline.push({ key, startMinute: cursor, endMinute: cursor + span });
			cursor += span;
		}
	}
	const finishesAt = start === null ? null : cursor;
	const spareMinutes =
		finishesAt === null || deadline === null ? null : deadline - finishesAt;
	const timeStatus =
		spareMinutes === null ? "unknown" : spareMinutes < 0 ? "conflict" : "ok";

	const service = amount(plan.money.service);
	const ticket = amount(plan.money.ticket);
	const deposit = amount(plan.money.deposit);
	const budget = amount(plan.money.budget);
	const known = (values: (number | null)[]) =>
		values.every((value) => value !== null);
	const total = (values: (number | null)[]) =>
		known(values)
			? (values as number[]).reduce((sum, value) => sum + value, 0)
			: null;

	const cashNeeded = total([service, ticket, deposit]);
	const spendWithRefund = total([service, ticket]);
	const spendWithoutRefund = plan.depositRefundable ? null : cashNeeded;
	const spendable = plan.depositRefundable ? spendWithRefund : cashNeeded;
	const overBy =
		budget !== null && spendable !== null && spendable > budget
			? spendable - budget
			: null;
	const budgetStatus =
		budget === null || spendable === null
			? "unknown"
			: overBy !== null
				? "over"
				: "within";

	const unknown: AoDaiAmountKey[] = [];
	if (budget === null) unknown.push("budget");
	if (service === null) unknown.push("service");
	if (ticket === null) unknown.push("ticket");
	if (deposit === null) unknown.push("deposit");

	return {
		timeStatus,
		budgetStatus,
		timeline,
		finishesAt,
		spareMinutes,
		overBy,
		service,
		ticket,
		deposit,
		cashNeeded,
		spendWithRefund,
		spendWithoutRefund,
		unknown,
	};
}

/** Distance for the reader: metres under a kilometre, one decimal above. */
export function distanceText(meters: number, locale: Locale): string {
	const format = (value: number, decimals: number) =>
		new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
			minimumFractionDigits: decimals,
			maximumFractionDigits: decimals,
		}).format(value);
	if (meters < 1000) return `${format(Math.round(meters), 0)} m`;
	return `${format(meters / 1000, 1)} km`;
}

/** VND for the planner, which never claims these amounts came from a source. */
export function moneyText(value: number | null, locale: Locale): string {
	if (value === null || !Number.isFinite(value)) return "—";
	const number = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
		maximumFractionDigits: 0,
	}).format(value);
	return locale === "vi" ? `${number} đ` : `${number} VND`;
}
