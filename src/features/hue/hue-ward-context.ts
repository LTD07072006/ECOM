/**
 * Verified city-level and ward-level context for Huế market interpretation.
 *
 * Strictly observational metadata: never feeds into `hue-site-score.v2`.
 */

export type Locale = "vi" | "en";

export const MACRO_CONTEXT_DISCLAIMER: Record<Locale, string> = {
	vi: "Bối cảnh vĩ mô cấp thành phố và cụm trường chỉ dùng để tham khảo khi đọc kết quả, không thay đổi điểm sàng lọc mặt bằng và không suy ra doanh thu hay lưu lượng ở cấp phường hoặc từng điểm.",
	en: "City-level macro and campus context is for reference only; it does not alter the site screening score and must not be extrapolated into ward-level or site-level revenue or footfall.",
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
	enrollmentText: Record<Locale, string>;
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

/** Cited enrollment context (not apportioned across wards). */
export const HUE_UNIVERSITY_ENROLLMENT_CITATIONS: readonly HueEnrollmentCitation[] =
	[
		{
			unit: "Hue University (system-wide)",
			label: {
				vi: "Đại học Huế (toàn hệ thống)",
				en: "Hue University (system-wide)",
			},
			enrollmentText: {
				vi: "53.745 sinh viên chính quy",
				en: "53,745 full-time undergraduates",
			},
			sourceUrl:
				"https://afamily.vn/viet-nam-co-1-dai-hoc-vung-so-huu-doi-ngu-258-giao-su-pho-giao-su-861-tien-si-huong-toi-muc-tieu-vao-top-300-truong-hang-dau-chau-a-236260623190411322.chn",
		},
		{
			unit: "Hue University (2026–2027 intake)",
			label: {
				vi: "Đại học Huế, tân sinh viên 2026–2027",
				en: "Hue University, 2026–2027 intake",
			},
			enrollmentText: { vi: "Gần 16.500", en: "Nearly 16,500" },
			sourceUrl:
				"https://hueuni.edu.vn/portal/vi/index.php/News/dai-hoc-hue-khai-giang-nam-hoc-2026-2027.html",
		},
		{
			unit: "HUSC",
			label: {
				vi: "Trường Đại học Khoa học (HUSC)",
				en: "University of Sciences (HUSC)",
			},
			enrollmentText: { vi: "4.500–5.000+", en: "4,500–5,000+" },
			sourceUrl: "https://husc.edu.vn/",
		},
		{
			unit: "DHS",
			label: {
				vi: "Trường Đại học Sư phạm (DHS)",
				en: "University of Education (DHS)",
			},
			enrollmentText: { vi: "~5.760", en: "~5,760" },
			sourceUrl: "https://dhsphue.edu.vn/",
		},
		{
			unit: "Hue-UMP",
			label: {
				vi: "Trường Đại học Y Dược (Hue-UMP)",
				en: "University of Medicine & Pharmacy (Hue-UMP)",
			},
			enrollmentText: { vi: "5.400+", en: "5,400+" },
			sourceUrl: "https://huemed-univ.edu.vn/",
		},
	];

/**
 * City-level purchasing power. The 2026 figures are full-year estimates from the
 * People's Committee and the Huế statistics office, enterprises cover nine
 * months. They are not the NSO tables in `data/sprint3`: the 2026 retail total
 * grows from a revised 2025 base, so never derive a change between the two.
 */
export const HUE_CITY_MACRO = {
	grdpGrowthPct: 10.02,
	grdpGrowthQ4Pct: 13.39,
	grdpBillionVnd: 101052,
	grdpPerCapitaUsd: 3500,
	grdpPerCapitaGrowthPct: 14,
	retailSalesBillionVnd: 78702,
	retailSalesGrowthPct: 20.9,
	newEnterprises: 800,
	newEnterpriseCapitalBillionVnd: 11252,
	laborForceThousands: 628.52,
	trainedLaborPct: 35.6,
	sources: [
		{
			label: "Thống kê thành phố Huế — GRDP năm 2026",
			url: "https://thongkehue.nso.gov.vn/tin-tuc/91",
		},
		{
			label:
				"Nông nghiệp và Môi trường — quy mô GRDP, bình quân đầu người 2026",
			url: "https://nongnghiepmoitruong.vn/hue-tang-truong-kinh-te-tren-10-tao-da-phat-trien-moi-d846193.html",
		},
		{
			label:
				"Gia đình và Xã hội — bán lẻ, du lịch 2026 (UBND TP. Huế, 26/12/2026)",
			url: "https://giadinh.suckhoedoisong.vn/du-lich-hue-thu-uoc-dat-20000-ty-dong-tang-hon-51-172261226101934915.htm",
		},
		{
			label: "Báo Đầu tư — doanh nghiệp thành lập mới 9 tháng 2026",
			url: "https://baodautu.vn/hue-hon-800-doanh-nghiep-thanh-lap-moi-9-thang-nam-2026-d722389.html",
		},
		{
			label: "Cục Thống kê — lực lượng lao động, lao động qua đào tạo",
			url: "https://www.nso.gov.vn/px-web-2?pxid=PLV0224",
		},
	],
} as const;

/** Tourism seasonality and flood shock context for Huế; 2026 is an estimate. */
export const HUE_TOURISM_SEASONALITY = {
	visitors2026Millions: 7.66,
	revenue2026BillionVnd: 20000,
	peakWindow: {
		vi: "Tháng 4–6 (cao điểm Festival Huế)",
		en: "Apr–Jun (Hue Festival peak)",
	},
	dipWindow: {
		vi: "Tháng 10–11 (mùa mưa, ngập lụt)",
		en: "Oct–Nov (rain and flood dip)",
	},
	floodEvent2025: {
		window: { vi: "Tháng 10–11/2025", en: "Oct–Nov 2025" },
		floodedWards: 32,
		totalWards: 40,
		durationDays: "4–7",
		estimatedDamageBillionVnd: 3300,
	},
	sources: [
		{
			label:
				"Gia đình và Xã hội — 7,66 triệu lượt khách, thu 20.000 tỷ đồng (UBND TP. Huế, 26/12/2026)",
			url: "https://giadinh.suckhoedoisong.vn/du-lich-hue-thu-uoc-dat-20000-ty-dong-tang-hon-51-172261226101934915.htm",
		},
		{
			label: "Báo Văn Hóa — Mưa lũ lịch sử 10–11/2025 ngập 32/40 phường, xã",
			url: "https://baovanhoa.vn/mua-lu-lich-su-o-hue-32-phuong-xa-chim-trong-nuoc-177444.html",
		},
		{
			label: "VietnamPlus — Lũ sông Hương lên lại, cảnh báo ngập lụt kéo dài",
			url: "https://www.vietnamplus.vn/hue-lu-song-huong-len-lai-canh-bao-ngap-lut-keo-dai-o-ha-luu-cac-song-post1073568.vnp",
		},
	],
} as const;

/**
 * Enterprise dataset coverage denominators comparing published sample layers
 * against city-wide administrative figures and documented boundary caveats.
 */
export const HUE_ENTERPRISE_DENOMINATORS = {
	samplePointsTotal: 772,
	sampleOverture: 762,
	sampleOsm: 10,
	reviewExcluded: 179,
	rawFeatureTotal: 951,
	verifiedBusinessCount: 38,
	activeEnterprisesApprox: 7300,
	activeEnterprisesYear: 2026,
	individualEstablishments2021: 53751,
	taxManagedHouseholdsMin: 20300,
	gisHueLayer191Rows: 3182,
	gisHueLayer191Status: {
		vi: "Hạn chế khai thác công khai theo Nghị định 194/2025/NĐ-CP (Điều 26).",
		en: "Restricted from public redistribution under Decree 194/2025/ND-CP (Article 26).",
	},
	boundaryAreaDriftCaveat: {
		wardCode: "20101",
		wardName: "Xã A Lưới 4",
		driftPct: 67.36,
		declaredAreaKm2: 233.65,
		computedPolygonKm2: 139.6124,
		note: {
			vi: "Ranh giới đa giác OCHA của Xã A Lưới 4 (20101: 139,61 km²) lệch +67,36% so với diện tích hồ sơ 233,65 km²; không thay mẫu số hồ sơ bằng diện tích đa giác.",
			en: "OCHA polygon boundary for Xã A Lưới 4 (20101: 139.61 km²) drifts +67.36% from the declared 233.65 km² profile area; density keeps the official profile denominator.",
		},
	},
	sources: [
		{
			label:
				"Cổng TTĐT HĐND TP. Huế (~7.300 doanh nghiệp đang hoạt động, 2026)",
			url: "https://hdnd.hue.gov.vn/Tin-tuc-Su-kien/Tin-noi-bat/tid/Doanh-nghiep-gop-phan-quan-trong-thuc-day-phat-trien-kinh-te-xa-hoi-thanh-pho-Hue.html/pid/4724817/cid/467",
		},
		{
			label:
				"Cục Thống kê / NSO — Tổng điều tra Kinh tế 2021 (53.751 cơ sở cá thể phi NLTS)",
			url: "https://khokinhte2021.nso.gov.vn/StaticFiles/TDTKT2021_CT.pdf",
		},
		{
			label: "Báo Nhân Dân (>20.300 hộ kinh doanh do cơ quan thuế quản lý)",
			url: "https://nhandan.vn/thanh-pho-hue-thuc-day-kinh-te-tu-nhan-post927291.html",
		},
		{
			label: "GIS Huế — Lớp 191 Trụ sở doanh nghiệp (3.182 dòng)",
			url: "https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191?f=json",
		},
	],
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
