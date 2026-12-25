/**
 * Verified city-level and ward-level context for Huế market interpretation.
 *
 * Strictly observational metadata: never feeds into `hue-site-score.v2`.
 */

export type Locale = "vi" | "en";

export const MACRO_CONTEXT_DISCLAIMER: Record<Locale, string> = {
	vi: "Bối cảnh vĩ mô cấp thành phố/cụm trường chỉ để tham khảo khi đọc kết quả — không thay đổi điểm site-score v2 và không suy ra doanh thu hay lưu lượng ở cấp phường hoặc từng điểm.",
	en: "City-level macro and campus context is for reference only — it does not alter site-score v2 and must not be extrapolated into ward-level or site-level revenue or footfall.",
};

export type HueCampusPoiRef = {
	osmId: string;
	name: string;
	coordinates: readonly [number, number];
};

export type HueUniversityCluster = {
	wardCode: string;
	wardName: string;
	summary: Record<Locale, string>;
	campuses: readonly HueCampusPoiRef[];
};

export type HueEnrollmentCitation = {
	unit: string;
	label: Record<Locale, string>;
	enrollmentText: string;
	yearLabel: string;
	sourceUrl: string;
};

/**
 * Verified Huế University campus clusters from `public/hue/pois.geojson`.
 */
export const HUE_UNIVERSITY_CLUSTERS: readonly HueUniversityCluster[] = [
	{
		wardCode: "19789",
		wardName: "Phường Thuận Hóa",
		summary: {
			vi: "Cụm lõi Đại học Huế gồm Y Dược, Khoa học, Sư phạm, Trung tâm Học liệu và trụ sở ĐH Huế.",
			en: "Core Hue University cluster covering Medicine & Pharmacy, Sciences, Education, Learning Resource Center, and Hue University HQ.",
		},
		campuses: [
			{
				osmId: "way/695775608",
				name: "Đại học Huế",
				coordinates: [107.5794853, 16.4585418],
			},
			{
				osmId: "way/436421074",
				name: "Trường Đại học Khoa học - Đại học Huế",
				coordinates: [107.5926169, 16.4597874],
			},
			{
				osmId: "way/1033709046",
				name: "Trường Đại học Y Dược, Đại học Huế",
				coordinates: [107.5877952, 16.4594057],
			},
			{
				osmId: "way/1033691531",
				name: "Trường Đại học Sư phạm - Đại học Huế",
				coordinates: [107.5920178, 16.4678549],
			},
			{
				osmId: "way/240252012",
				name: "Trung Tâm Học Liệu - Đại Học Huế",
				coordinates: [107.5877777, 16.4643711],
			},
			{
				osmId: "way/1222236727",
				name: "Nhà khách Đại học Huế",
				coordinates: [107.59515, 16.4611378],
			},
		],
	},
	{
		wardCode: "19815",
		wardName: "Phường An Cựu",
		summary: {
			vi: "Cụm phía nam gồm Kinh tế, Ngoại ngữ, Luật và Khoa Giáo dục thể chất.",
			en: "Southern campus cluster covering Economics, Foreign Languages, Law, and Physical Education.",
		},
		campuses: [
			{
				osmId: "way/1044441392",
				name: "Trường Đại học Kinh tế - Đại học Huế",
				coordinates: [107.6050462, 16.4438849],
			},
			{
				osmId: "way/1044441374",
				name: "Trường Đại học Ngoại ngữ - Đại học Huế",
				coordinates: [107.5997378, 16.4431412],
			},
			{
				osmId: "way/1044441403",
				name: "Trường Đại học Luật - Đại học Huế",
				coordinates: [107.6090555, 16.438738],
			},
			{
				osmId: "way/1222236732",
				name: "Khoa Giáo dục thể chất - Đại học Huế",
				coordinates: [107.6020872, 16.4455537],
			},
		],
	},
	{
		wardCode: "19753",
		wardName: "Phường Phú Xuân",
		summary: {
			vi: "Cụm bờ bắc sông Hương gồm Nông Lâm, Nghệ thuật và cơ sở Phùng Hưng của Kinh tế.",
			en: "North bank cluster covering Agriculture & Forestry, Arts, and Economics (Phung Hung campus).",
		},
		campuses: [
			{
				osmId: "way/1044435601",
				name: "Trường Đại học Nông Lâm - Đại học Huế",
				coordinates: [107.5727227, 16.477353],
			},
			{
				osmId: "way/1044435602",
				name: "Trường Đại học Kinh tế - Đại học Huế",
				coordinates: [107.5728538, 16.4762104],
			},
			{
				osmId: "way/1044435624",
				name: "Trường Đại học Nghệ thuật - Đại học Huế",
				coordinates: [107.5741565, 16.4781585],
			},
		],
	},
	{
		wardCode: "19777",
		wardName: "Phường Vỹ Dạ",
		summary: {
			vi: "Cụm Trường Du lịch — Đại học Huế ven sông Như Ý.",
			en: "Hue University School of Hospitality and Tourism campus cluster.",
		},
		campuses: [
			{
				osmId: "way/1044441371",
				name: "Trường Du lịch - Đại học Huế",
				coordinates: [107.6001145, 16.478103],
			},
		],
	},
];

/**
 * Cited 2024–2025 enrollment context (not apportioned across wards).
 */
export const HUE_UNIVERSITY_ENROLLMENT_CITATIONS: readonly HueEnrollmentCitation[] =
	[
		{
			unit: "Hue University (system-wide)",
			label: {
				vi: "Đại học Huế (toàn hệ thống)",
				en: "Hue University (system-wide)",
			},
			enrollmentText: ">40,000 UG / ~5,000 PG",
			yearLabel: "2024–2025",
			sourceUrl: "https://hueuni.edu.vn/portal/en/",
		},
		{
			unit: "HUSC",
			label: {
				vi: "Trường Đại học Khoa học (HUSC)",
				en: "University of Sciences (HUSC)",
			},
			enrollmentText: "4,500–5,000+",
			yearLabel: "2024–2025",
			sourceUrl: "https://husc.edu.vn/",
		},
		{
			unit: "DHS",
			label: {
				vi: "Trường Đại học Sư phạm (DHS)",
				en: "University of Education (DHS)",
			},
			enrollmentText: "~5,760",
			yearLabel: "2024–2025",
			sourceUrl: "https://dhsphue.edu.vn/",
		},
		{
			unit: "Hue-UMP",
			label: {
				vi: "Trường Đại học Y Dược (Hue-UMP)",
				en: "University of Medicine & Pharmacy (Hue-UMP)",
			},
			enrollmentText: "5,400+",
			yearLabel: "2024–2025",
			sourceUrl: "https://huemed-univ.edu.vn/",
		},
	];

/**
 * NSO 2025 city-level macro purchasing power snapshot from `data/sprint3/*.json`
 * (province code `"46"` — Huế City).
 */
export const HUE_MACRO_NSO_2025 = {
	provinceCode: "46",
	grdpPerCapitaMillionVnd: 75.27,
	grdpPerCapitaPeriod: "2025 (estimated)",
	grdpGrowthPct: 8.5,
	grdpGrowthPeriod: "2025 (estimated)",
	retailSalesBillionVnd: 60382.49,
	retailSalesPeriod: "2025 (preliminary)",
	retailSales2024BillionVnd: 55364.81,
	laborForceThousands: 628.52,
	laborForcePeriod: "2025 (preliminary)",
	trainedLaborPct: 35.6,
	trainedLaborPeriod: "2025 (preliminary)",
	newEnterprises: 1042,
	newEnterprisesPeriod: "2025",
	sourceFiles: [
		"data/sprint3/grdp.json",
		"data/sprint3/growth.json",
		"data/sprint3/retail.json",
		"data/sprint3/retail-2024.json",
		"data/sprint3/workforce.json",
		"data/sprint3/talent.json",
		"data/sprint3/business.json",
	],
} as const;

/**
 * Verified 2024–2025 tourism seasonality & flood shock context for Huế.
 */
export const HUE_TOURISM_SEASONALITY = {
	visitors2024Millions: 3.9,
	visitors2025Millions: 6.3,
	visitors2025Qualifier: ">6.3M",
	peakWindow: {
		vi: "Tháng 4–6 (cao điểm Festival Huế)",
		en: "Apr–Jun (Hue Festival peak)",
	},
	dipWindow: {
		vi: "Tháng 10–11 (mùa mưa, ngập lụt)",
		en: "Oct–Nov (rain and flood dip)",
	},
	floodEvent2025: {
		window: "Oct–Nov 2025",
		floodedWards: 32,
		totalWards: 40,
		durationDays: "4–7",
		estimatedDamageBillionVnd: 3300,
	},
} as const;

/**
 * Enterprise dataset coverage denominators comparing published sample layers
 * against city-wide administrative figures.
 */
export const HUE_ENTERPRISE_DENOMINATORS = {
	samplePointsTotal: 934,
	sampleOverture: 917,
	sampleOsm: 17,
	reviewExcluded: 17,
	rawFeatureTotal: 951,
	activeEnterprisesApprox: 7300,
	taxManagedUnits: 53751,
	gisHueLayer191Rows: 3182,
	gisHueLayer191Status: {
		vi: "Hạn chế khai thác công khai theo Nghị định 194/2025/NĐ-CP (Điều 26).",
		en: "Restricted from public redistribution under Decree 194/2025/ND-CP (Article 26).",
	},
} as const;

/**
 * Returns verified Huế University campus clusters matching any of the supplied
 * ward codes, deduplicated and preserving canonical cluster order.
 */
export function campusesForWards(
	wardCodes: readonly string[],
): HueUniversityCluster[] {
	if (wardCodes.length === 0) return [];
	const wanted = new Set(wardCodes.map((code) => code.trim()).filter(Boolean));
	return HUE_UNIVERSITY_CLUSTERS.filter((cluster) =>
		wanted.has(cluster.wardCode),
	);
}
