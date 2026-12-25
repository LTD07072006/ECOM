/**
 * Structured, verbatim-verified secondary evidence for the Huế café case study
 * (Phường Thuận Hóa, mã 19789).
 *
 * Every figure, OSM ID, listing code and URL is transcribed from:
 * - docs/research/hue-cafe-case-study.md
 * - docs/research/p1-competitors-verified.md
 * - docs/research/p1-premises-verified.md
 * - docs/research/p2-remote-ground-truth.md
 * - docs/research/p2-ranking-distortion-analysis.md
 *
 * Zero fabricated survey results, prices, rents, ratings, review counts or URLs.
 * Missing public values stay explicitly null / labelled as unpublished.
 */

import type { Coordinates } from "./points";

export type BilingualText = {
	readonly vi: string;
	readonly en: string;
};

export type EvidenceSourceLink = {
	readonly label: string;
	readonly url: string;
};

export type EvidenceLayer = "published" | "observed" | "assumed" | "computed";

export type CaseStudyCandidateScoreSnapshot = {
	readonly radiusKm: 0.5 | 1.0;
	readonly scoreV2: number;
	readonly demandPct: number;
	readonly competitionPct: number;
	readonly accessPct: number;
	readonly cafesOsm: number;
	readonly companies: number;
	readonly populationProxy: number;
	readonly mainRoads: number;
	readonly localRoads: number;
	readonly scoreP13Norm50: number;
};

export type CaseStudyCandidate = {
	readonly code: "A" | "B" | "C";
	readonly name: string;
	readonly osmId: string;
	readonly address: string;
	readonly formerWard: string;
	readonly coords: Coordinates;
	readonly role: BilingualText;
	readonly snapshots: readonly CaseStudyCandidateScoreSnapshot[];
};

export type CompetitorOsmStatus =
	| "matched"
	| "matched-missing-address"
	| "matched-hours-mismatch"
	| "missing";

export type VerifiedCafeCompetitor = {
	readonly index: number;
	readonly name: string;
	readonly address: string;
	readonly clusterDistance: BilingualText;
	readonly osmStatus: CompetitorOsmStatus;
	readonly osmId: string | null;
	readonly coords: Coordinates | null;
	readonly osmNote: BilingualText;
	readonly operatingStatus: BilingualText;
	readonly openingHours: string | null;
	readonly segmentKey:
		| "salted_traditional"
		| "study_local"
		| "specialty_bakery"
		| "domestic_chain"
		| "international_chain";
	readonly segmentLabel: BilingualText;
	readonly priceMinVnd: number | null;
	readonly priceMaxVnd: number | null;
	readonly pricePublicNote: BilingualText;
	readonly sources: readonly EvidenceSourceLink[];
};

export type PriceSegmentSummaryRow = {
	readonly key:
		| "salted_traditional"
		| "study_local"
		| "specialty_bakery"
		| "domestic_chain"
		| "international_chain"
		| "all_public";
	readonly label: BilingualText;
	readonly count: number;
	readonly examples: string;
	readonly rangeLabel: string;
	readonly medianLowVnd: number | null;
	readonly medianHighVnd: number | null;
	readonly medianMidVnd: number;
};

export type VerifiedRentalPremise = {
	readonly code: string;
	readonly street: string;
	readonly ward: string;
	readonly propertyType: BilingualText;
	readonly areaNote: BilingualText;
	readonly frontageM: number | null;
	readonly frontageNote: BilingualText;
	readonly floors: number | null;
	readonly floorsNote: BilingualText;
	readonly rentMillionVndPerMonth: number;
	readonly rentNote: BilingualText | null;
	readonly unitPriceThousandPerM2: BilingualText;
	readonly postedDate: string | null;
	readonly depositNote: BilingualText;
	readonly platform: string;
	readonly listingId: string;
	readonly url: string;
	readonly verificationNote: BilingualText;
};

export type RentSegmentBenchmark = {
	readonly key: "alley_edge" | "secondary_street" | "primary_arterial";
	readonly tierLabel: BilingualText;
	readonly streets: string;
	readonly areaRange: string;
	readonly rentRangeMillion: string;
	readonly unitPriceThousand: string;
	readonly evidenceBasis: string;
	readonly p11InputHint: BilingualText;
	readonly sources?: readonly EvidenceSourceLink[];
};

export type FloodEventNote = {
	readonly period: string;
	readonly station: string;
	readonly peakMeters: number;
	readonly detail: BilingualText;
	readonly sources: readonly EvidenceSourceLink[];
};

export type FloodStreetRisk = {
	readonly street: string;
	readonly observation: BilingualText;
	readonly riskLevel: BilingualText;
	readonly recommendation: BilingualText;
	readonly sources: readonly EvidenceSourceLink[];
};

export type GroundTruthVerdict = "Khớp" | "Mâu thuẫn" | "Cần xác minh thực địa";

export type RemoteGroundTruthSample = {
	readonly index: number;
	readonly group: "A" | "B";
	readonly name: string;
	readonly osmId: string;
	readonly area: string;
	readonly gisSummary: BilingualText;
	readonly digitalTraceSummary: BilingualText;
	readonly verdict: GroundTruthVerdict;
	readonly verdictNote: BilingualText;
	readonly sources: readonly EvidenceSourceLink[];
};

export type MissingOsmCafeSeed = {
	readonly id: string;
	readonly name: string;
	readonly address: string;
	readonly lon: number;
	readonly lat: number;
	readonly anchorNote: string;
};

export type PrimarySurveyGap = {
	readonly id:
		| "wtp"
		| "frequency"
		| "foot_traffic"
		| "choice_behavior"
		| "confirmed_rent";
	readonly item: BilingualText;
	readonly status: "not_collected";
	readonly currentEvidence: BilingualText;
	readonly recommendedMethod: BilingualText;
	readonly appFieldMapping: string;
};

export type PrimarySurveyQuestion = {
	readonly id: string;
	readonly number: number;
	readonly question: BilingualText;
	readonly answerType: BilingualText;
	readonly options: readonly BilingualText[];
	readonly fieldMapping: string;
	readonly note: BilingualText;
};

export const CASE_STUDY_META = {
	checkedDate: "24/12/2026",
	baselineCommit: "11c3a96",
	baselineReferenceVersion: "bbd65b10320ea05a",
	formulaVersion: "hue-site-score.v2",
	candidateRulesVersion: "hue-site-candidates.v2",
	demandNormFormulaVersion: "hue-site-score.v3-norm-preview",
	wardCode: "19789",
	wardName: "Phường Thuận Hóa",
	industry: "cafe" as const,
	defaultRadiusKm: 0.5,
	title: {
		vi: "Case study: Mở quán cà phê độc lập tại Phường Thuận Hóa, TP. Huế",
		en: "Case study: Opening an independent café in Thuận Hóa Ward, Huế",
	},
	subtitle: {
		vi: "Diện tích mục tiêu 50–90 m², định vị giá 30.000–40.000 đ/ly (mô hình học tập / làm việc độc lập) tại lõi bờ Nam sông Hương.",
		en: "Target footprint 50–90 m², price positioning 30,000–40,000 VND/cup (independent study/work café) south of the Perfume River.",
	},
	whyNotGlobalTop5: {
		vi: "Ở baseline v2 (hue-site-candidates.v2, 1.064 ứng viên), 10/10 điểm Top 5 toàn TP (0,5 km & 1,0 km) đều có matchedPoiCount = 0 (thinSample = true) do điểm mù OSM. Case study lọc trong Phường Thuận Hóa (139/318 quán cà phê OSM) và đối chứng 3 điểm có dữ liệu đầy đủ.",
		en: "In baseline v2 (hue-site-candidates.v2, 1,064 candidates), 10/10 citywide Top 5 points (0.5 km & 1.0 km) had matchedPoiCount = 0 (thinSample = true) due to OSM blind spots. This case study focuses on Thuận Hóa Ward (139/318 OSM cafés) with 3 data-backed benchmarks.",
	},
	sourcesDocPaths: [
		"docs/research/hue-cafe-case-study.md",
		"docs/research/p1-competitors-verified.md",
		"docs/research/p1-premises-verified.md",
		"docs/research/p2-remote-ground-truth.md",
		"docs/research/p2-ranking-distortion-analysis.md",
	] as const,
} as const;

export const SECONDARY_RESEARCH_DISCLOSURE = {
	badge: {
		vi: "P1-02 · Nghiên cứu thứ cấp & kế hoạch thực địa",
		en: "P1-02 · Secondary research & fieldwork plan",
	},
	headline: {
		vi: "Nghiên cứu thứ cấp kết hợp kế hoạch khảo sát thực địa — chưa có khảo sát sơ cấp thực tế, không dùng số liệu giả.",
		en: "Secondary research paired with a fieldwork plan — no primary field survey collected yet, zero fabricated data.",
	},
	detail: {
		vi: "Hồ sơ tách bạch 4 tầng bằng chứng: (1) Công bố (published), (2) Xác minh công khai từ xa (observed / remote-verified), (3) Giả định tài chính (assumed), và (4) Chỉ số tính toán (computed). Mọi lượt phỏng vấn khách hàng, đếm lưu lượng và báo giá thuê chốt chủ nhà đều đang ở trạng thái chờ khảo sát thực địa (chưa có mẫu sơ cấp nào).",
		en: "This dossier separates 4 evidence tiers: (1) Published, (2) Observed / remote-verified from public sources, (3) Assumed financial inputs, and (4) Computed indices. Primary customer interviews, footfall counts, and landlord-confirmed lease quotes remain pending fieldwork (no primary samples collected yet).",
	},
	layers: [
		{
			key: "published" as EvidenceLayer,
			label: { vi: "Công bố (published)", en: "Published" },
			description: {
				vi: "Ranh giới OCHA COD-AB, dân số hồ sơ sắp xếp 2025, OSM / Overture Places.",
				en: "OCHA COD-AB boundaries, 2025 reorganization ward population, OSM / Overture Places.",
			},
		},
		{
			key: "observed" as EvidenceLayer,
			label: {
				vi: "Xác minh từ xa (observed)",
				en: "Remote-verified (observed)",
			},
			description: {
				vi: "15 quán đối thủ, 6 tin rao mặt bằng có mã tin, lũ lịch sử 10/2025 & 10 điểm đối chiếu P2 (24/12/2026).",
				en: "15 competitors, 6 rental listings with listing IDs, Oct 2025 flood records & 10 P2 remote checks (24/12/2026).",
			},
		},
		{
			key: "assumed" as EvidenceLayer,
			label: { vi: "Giả định (assumed)", en: "Assumed" },
			description: {
				vi: "Đơn giá, định phí, fit-out và sản lượng ly/ngày do người phân tích nhập để chạy kịch bản hòa vốn.",
				en: "Unit price, fixed costs, fit-out and daily cups entered by the analyst for break-even scenarios.",
			},
		},
		{
			key: "computed" as EvidenceLayer,
			label: { vi: "Tính toán (computed)", en: "Computed" },
			description: {
				vi: "Bách phân vị GIS v2, chuẩn hóa P1.3, ma trận độ nhạy 4×5, ngưỡng hòa vốn và mô phỏng OSM S0–S3.",
				en: "GIS v2 percentiles, P1.3 normalization, 4×5 sensitivity matrix, break-even thresholds and OSM S0–S3 simulation.",
			},
		},
	],
} as const;

export const CASE_STUDY_CANDIDATES: readonly CaseStudyCandidate[] = [
	{
		code: "A",
		name: "Mọt",
		osmId: "node/9852477504",
		address: "13 Kiệt 64 Nguyễn Công Trứ",
		formerWard: "Phú Hội cũ",
		coords: { lon: 107.5983449, lat: 16.4695754 },
		role: {
			vi: "Kiệt cà phê yên tĩnh sát Phố Tây (Mốc B trong demoCenters · Mốc lịch sử OSM 03/12/2026; Google Maps ghi nhận đóng cửa vĩnh viễn từ thông báo 06/07/2026)",
			en: "Quiet café alley near the Western Quarter (anchor B in demoCenters · Historical OSM 2026-12-03 benchmark; Google Maps verified Permanently closed per 2026-07-06 owner notice)",
		},
		snapshots: [
			{
				radiusKm: 0.5,
				scoreV2: 59.87,
				demandPct: 94.74,
				competitionPct: 2.63,
				accessPct: 84.21,
				cafesOsm: 41,
				companies: 43,
				populationProxy: 7756,
				mainRoads: 7,
				localRoads: 51,
				scoreP13Norm50: 60.39,
			},
			{
				radiusKm: 1.0,
				scoreV2: 63.16,
				demandPct: 94.74,
				competitionPct: 2.63,
				accessPct: 97.37,
				cafesOsm: 81,
				companies: 132,
				populationProxy: 27598,
				mainRoads: 27,
				localRoads: 207,
				scoreP13Norm50: 63.68,
			},
		],
	},
	{
		code: "B",
		name: "Highlands Coffee",
		osmId: "node/7127627927",
		address: "38 Lê Lợi",
		formerWard: "Phú Hội cũ",
		coords: { lon: 107.5933372, lat: 16.4694958 },
		role: {
			vi: "Mặt tiền trục chính du lịch – thương mại ven sông Hương",
			en: "Primary riverfront commercial & tourism corridor frontage",
		},
		snapshots: [
			{
				radiusKm: 0.5,
				scoreV2: 53.29,
				demandPct: 94.74,
				competitionPct: 2.63,
				accessPct: 57.89,
				cafesOsm: 43,
				companies: 31,
				populationProxy: 9793,
				mainRoads: 9,
				localRoads: 17,
				scoreP13Norm50: 53.82,
			},
			{
				radiusKm: 1.0,
				scoreV2: 62.7,
				demandPct: 94.74,
				competitionPct: 1.32,
				accessPct: 97.37,
				cafesOsm: 100,
				companies: 135,
				populationProxy: 34470,
				mainRoads: 45,
				localRoads: 202,
				scoreP13Norm50: 63.22,
			},
		],
	},
	{
		code: "C",
		name: "Lam Cafè",
		osmId: "node/6448927585",
		address: "100 Nguyễn Huệ",
		formerWard: "Phú Nhuận cũ",
		coords: { lon: 107.5909898, lat: 16.4581855 },
		role: {
			vi: "Phố trung tâm loại 2 sát cụm ĐH Khoa Học (249 m) & ĐH Sư Phạm",
			en: "Secondary central street near University of Sciences (249 m) & Education",
		},
		snapshots: [
			{
				radiusKm: 0.5,
				scoreV2: 61.84,
				demandPct: 97.37,
				competitionPct: 5.26,
				accessPct: 84.21,
				cafesOsm: 14,
				companies: 38,
				populationProxy: 10169,
				mainRoads: 1,
				localRoads: 56,
				scoreP13Norm50: 61.84,
			},
			{
				radiusKm: 1.0,
				scoreV2: 62.5,
				demandPct: 94.74,
				competitionPct: 2.63,
				accessPct: 94.74,
				cafesOsm: 73,
				companies: 133,
				populationProxy: 37119,
				mainRoads: 25,
				localRoads: 196,
				scoreP13Norm50: 63.03,
			},
		],
	},
];

/** Exact 3 centers loaded by the one-click Case Study button on Compare. */
export const CASE_STUDY_CENTERS: Coordinates[] = CASE_STUDY_CANDIDATES.map(
	(candidate) => ({ ...candidate.coords }),
);

export const VERIFIED_CAFE_COMPETITORS: readonly VerifiedCafeCompetitor[] = [
	{
		index: 1,
		name: "Mọt (Mọt Inspiration – Coffee & Book)",
		address: "13 Kiệt 64 Nguyễn Công Trứ (Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 0 m (tâm) · Cụm 2: 907 m (ĐH SP: 701 m)",
			en: "Cluster 1: 0 m (origin) · Cluster 2: 907 m (Pedagogy Univ.: 701 m)",
		},
		osmStatus: "matched",
		osmId: "node/9852477504",
		coords: { lon: 107.5983449, lat: 16.4695754 },
		osmNote: {
			vi: "Có OSM (thiếu openingHours); 318/318 quán trên OSM Live vẫn gắn amenity=cafe nên không tự phát hiện quán đóng cửa",
			en: "In OSM (missing openingHours); all 318 cafes on live OSM still keep amenity=cafe, so OSM diffs alone miss closures",
		},
		operatingStatus: {
			vi: "Đóng cửa vĩnh viễn trên Google Maps (kiểm tra 25/12/2026; thông báo chủ quán 06/07/2026; quán Cheo thay thế; giữ làm mốc lịch sử OSM 03/12/2026)",
			en: "Permanently closed on Google Maps (checked 2026-12-25; owner notice 2026-07-06; replaced by Cheo; kept as historical 2026-12-03 OSM benchmark)",
		},
		openingHours: "07:00–22:00",
		segmentKey: "study_local",
		segmentLabel: {
			vi: "Học tập / đọc sách, kiệt yên tĩnh",
			en: "Study / book café, quiet alley",
		},
		priceMinVnd: 24000,
		priceMaxVnd: 45000,
		pricePublicNote: { vi: "24.000–45.000 đ", en: "24,000–45,000 VND" },
		sources: [{ label: "Huenime", url: "https://hueni.me/details/mot" }],
	},
	{
		index: 2,
		name: "Hanok Cafe",
		address: "14A Kiệt 64 Nguyễn Công Trứ (Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 15 m · Cụm 2: 894 m (ĐH SP: 687 m)",
			en: "Cluster 1: 15 m · Cluster 2: 894 m (Pedagogy Univ.: 687 m)",
		},
		osmStatus: "matched",
		osmId: "node/12632081307",
		coords: { lon: 107.5982113, lat: 16.4695401 },
		osmNote: {
			vi: "Có OSM (thiếu openingHours); 318/318 quán trên OSM Live vẫn gắn amenity=cafe nên không tự phát hiện quán đóng cửa",
			en: "In OSM (missing openingHours); all 318 cafes on live OSM still keep amenity=cafe, so OSM diffs alone miss closures",
		},
		operatingStatus: {
			vi: "Đóng cửa vĩnh viễn trên Google Maps (kiểm tra 25/12/2026; thông báo chủ quán 06/07/2026; quán Cheo thay thế; giữ làm mốc lịch sử OSM 03/12/2026)",
			en: "Permanently closed on Google Maps (checked 2026-12-25; owner notice 2026-07-06; replaced by Cheo; kept as historical 2026-12-03 OSM benchmark)",
		},
		openingHours: "07:00–22:00",
		segmentKey: "study_local",
		segmentLabel: {
			vi: "Concept / check-in nhà cổ Hàn Quốc (kiệt)",
			en: "Korean traditional house concept (alley)",
		},
		priceMinVnd: 25000,
		priceMaxVnd: 45000,
		pricePublicNote: { vi: "25.000–45.000 đ", en: "25,000–45,000 VND" },
		sources: [
			{
				label: "Mia.vn",
				url: "https://mia.vn/cam-nang-du-lich/hanok-cafe-tiem-ca-phe-co-mang-dam-phong-cach-truyen-thong-han-quoc-2497",
			},
		],
	},
	{
		index: 3,
		name: "Machine Café",
		address: "7 Kiệt 64 Nguyễn Công Trứ (Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 44 m · Cụm 2: 942 m (ĐH SP: 719 m)",
			en: "Cluster 1: 44 m · Cluster 2: 942 m (Pedagogy Univ.: 719 m)",
		},
		osmStatus: "matched",
		osmId: "node/6163688791",
		coords: { lon: 107.5983961, lat: 16.4699654 },
		osmNote: {
			vi: "Có OSM (thiếu openingHours)",
			en: "In OSM (missing openingHours)",
		},
		operatingStatus: {
			vi: "Chưa xác nhận được giờ/trạng thái mới nhất",
			en: "Latest hours/status unconfirmed",
		},
		openingHours: null,
		segmentKey: "study_local",
		segmentLabel: {
			vi: "Cà phê kiệt nhỏ địa phương",
			en: "Small local alley café",
		},
		priceMinVnd: null,
		priceMaxVnd: null,
		pricePublicNote: {
			vi: "Chưa có giá công khai",
			en: "No public price found",
		},
		sources: [
			{
				label: "Queolua",
				url: "https://queolua.vn/dia-diem/machine-cafe-nguyen-cong-tru-to-16",
			},
		],
	},
	{
		index: 4,
		name: "Gạo Coffee (& Bakery)",
		address: "73 Nguyễn Công Trứ (Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 128 m · Cụm 2: 1.021 m (ĐH SP: 777 m)",
			en: "Cluster 1: 128 m · Cluster 2: 1,021 m (Pedagogy Univ.: 777 m)",
		},
		osmStatus: "matched",
		osmId: "node/12165787501",
		coords: { lon: 107.5986852, lat: 16.4706761 },
		osmNote: {
			vi: "Có OSM (có openingHours)",
			en: "In OSM (with openingHours)",
		},
		operatingStatus: { vi: "Đang mở", en: "Open" },
		openingHours: "07:00–22:00",
		segmentKey: "study_local",
		segmentLabel: {
			vi: "Quán trẻ / view sông, mặt phố",
			en: "Youth / river-view streetfront café",
		},
		priceMinVnd: 18000,
		priceMaxVnd: 38000,
		pricePublicNote: {
			vi: "18.000–38.000 đ (Grab; review gồm pha máy/bánh ghi 35.000–65.000 đ)",
			en: "18,000–38,000 VND (Grab; reviews incl. espresso/bakery note 35,000–65,000 VND)",
		},
		sources: [
			{
				label: "GrabFood",
				url: "https://food.grab.com/vn/vi/restaurant/g%E1%BA%A1o-coffee-food-delivery/5-C3A2DCCBRUMFDA",
			},
			{
				label: "Vietnam Craft Coffee",
				url: "https://www.vietnamcraftcoffee.com/vi/cafes/gao-coffee-nguyen-cong-tru",
			},
		],
	},
	{
		index: 5,
		name: "đa:mê (Đa:mê Café)",
		address: "34 Chu Văn An (Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 307 m · Cụm 2: 724 m (ĐH SP: 415 m)",
			en: "Cluster 1: 307 m · Cluster 2: 724 m (Pedagogy Univ.: 415 m)",
		},
		osmStatus: "matched",
		osmId: "node/10650977389",
		coords: { lon: 107.5954703, lat: 16.4695871 },
		osmNote: {
			vi: "Có OSM (06:30–21:30)",
			en: "In OSM (06:30–21:30)",
		},
		operatingStatus: { vi: "Đang mở", en: "Open" },
		openingHours: "06:30–21:30 / 22:00",
		segmentKey: "specialty_bakery",
		segmentLabel: {
			vi: "Specialty / brunch & làm việc (phố Tây)",
			en: "Specialty / brunch & coworking (Western Quarter)",
		},
		priceMinVnd: 30000,
		priceMaxVnd: 50000,
		pricePublicNote: {
			vi: "30.000–50.000 đ (riêng brunch & bánh ngọt 49.000–95.000 đ)",
			en: "30,000–50,000 VND (brunch & pastry 49,000–95,000 VND)",
		},
		sources: [{ label: "damecafe.vn", url: "https://www.damecafe.vn/" }],
	},
	{
		index: 6,
		name: "TA Café & Bakery (Ta Gallery)",
		address: "Tầng 2–3, 44 Phạm Ngũ Lão (Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 388 m · Cụm 2: 619 m (ĐH SP: 315 m)",
			en: "Cluster 1: 388 m · Cluster 2: 619 m (Pedagogy Univ.: 315 m)",
		},
		osmStatus: "matched",
		osmId: "node/6200116217",
		coords: { lon: 107.5947805, lat: 16.468863 },
		osmNote: {
			vi: "Có OSM (thiếu openingHours); 318/318 quán trên OSM Live vẫn gắn amenity=cafe nên không tự phát hiện quán đóng cửa",
			en: "In OSM (missing openingHours); all 318 cafes on live OSM still keep amenity=cafe, so OSM diffs alone miss closures",
		},
		operatingStatus: {
			vi: "Đóng cửa vĩnh viễn trên Google Maps (kiểm tra 25/12/2026; thông báo chủ quán 06/07/2026; quán Cheo thay thế; giữ làm mốc lịch sử OSM 03/12/2026)",
			en: "Permanently closed on Google Maps (checked 2026-12-25; owner notice 2026-07-06; replaced by Cheo; kept as historical 2026-12-03 OSM benchmark)",
		},
		openingHours: "06:30/07:00–22:00",
		segmentKey: "specialty_bakery",
		segmentLabel: {
			vi: "Bánh ngọt / học tập & gặp gỡ (phố Tây)",
			en: "Bakery / study & meetup (Western Quarter)",
		},
		priceMinVnd: 20000,
		priceMaxVnd: 60000,
		pricePublicNote: { vi: "20.000–60.000 đ", en: "20,000–60,000 VND" },
		sources: [
			{
				label: "ShopeeFood",
				url: "https://shopeefood.vn/hue/ta-cafe-bakery",
			},
			{
				label: "Địa chỉ Ẩm thực",
				url: "https://diachiamthuc.vn/cafe-hue/",
			},
		],
	},
	{
		index: 7,
		name: "Katinat (Lê Lợi Huế)",
		address: "112 Lê Lợi (cụm 106–114 Lê Lợi, Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 420 m · Cụm 2: 921 m (ĐH SP: 535 m)",
			en: "Cluster 1: 420 m · Cluster 2: 921 m (Pedagogy Univ.: 535 m)",
		},
		osmStatus: "matched",
		osmId: "node/12386701765",
		coords: { lon: 107.5950694, lat: 16.4716702 },
		osmNote: {
			vi: "Có OSM (thiếu openingHours); 318/318 quán trên OSM Live vẫn gắn amenity=cafe nên không tự phát hiện quán đóng cửa",
			en: "In OSM (missing openingHours); all 318 cafes on live OSM still keep amenity=cafe, so OSM diffs alone miss closures",
		},
		operatingStatus: {
			vi: "Đóng cửa vĩnh viễn trên Google Maps (kiểm tra 25/12/2026; thông báo chủ quán 06/07/2026; quán Cheo thay thế; giữ làm mốc lịch sử OSM 03/12/2026)",
			en: "Permanently closed on Google Maps (checked 2026-12-25; owner notice 2026-07-06; replaced by Cheo; kept as historical 2026-12-03 OSM benchmark)",
		},
		openingHours: "07:00–22:00 / 23:00",
		segmentKey: "domestic_chain",
		segmentLabel: {
			vi: "Chuỗi thương hiệu nội địa (ven sông)",
			en: "Domestic chain (riverfront)",
		},
		priceMinVnd: 35000,
		priceMaxVnd: 70000,
		pricePublicNote: { vi: "35.000–70.000 đ", en: "35,000–70,000 VND" },
		sources: [
			{
				label: "ShopeeFood",
				url: "https://shopeefood.vn/hue/katinat-le-loi-hue",
			},
		],
	},
	{
		index: 8,
		name: "Highlands Coffee (38 Lê Lợi)",
		address: "38 Lê Lợi (Khách sạn Mường Thanh, Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 534 m · Cụm 2: 640 m (ĐH SP: 230 m)",
			en: "Cluster 1: 534 m · Cluster 2: 640 m (Pedagogy Univ.: 230 m)",
		},
		osmStatus: "matched",
		osmId: "node/7127627927",
		coords: { lon: 107.5933372, lat: 16.4694958 },
		osmNote: {
			vi: "Có OSM (06:30–22:30)",
			en: "In OSM (06:30–22:30)",
		},
		operatingStatus: { vi: "Đang mở", en: "Open" },
		openingHours: "06:30–22:30",
		segmentKey: "domestic_chain",
		segmentLabel: {
			vi: "Chuỗi thương hiệu quốc gia",
			en: "National brand chain",
		},
		priceMinVnd: 29000,
		priceMaxVnd: 65000,
		pricePublicNote: {
			vi: "29.000–65.000 đ (theo review riêng tại 38 Lê Lợi)",
			en: "29,000–65,000 VND (per review at 38 Lê Lợi)",
		},
		sources: [
			{
				label: "Cố Trang",
				url: "https://www.cotrang.org/highlands-coffee-hue-38-le-loi-view-song-huong-cuc-chill-menu-review-n59.html",
			},
			{
				label: "Mia.vn",
				url: "https://mia.vn/cam-nang-du-lich/goi-y-top-9-quan-cafe-duong-le-loi-hue-de-nghi-ngoi-cho-chuyen-di-dai-2455",
			},
			{
				label: "ShopeeFood",
				url: "https://shopeefood.vn/thuong-hieu/highlands-coffee-hue",
			},
		],
	},
	{
		index: 9,
		name: "Highlands Coffee (Vincom Plaza Huế)",
		address: "Tầng 1, Vincom Plaza, 50A Hùng Vương (Phú Nhuận cũ)",
		clusterDistance: {
			vi: "Cụm 1: ~860 m · Cụm 2: ~235 m (từ way/749331141)",
			en: "Cluster 1: ~860 m · Cluster 2: ~235 m (from way/749331141)",
		},
		osmStatus: "missing",
		osmId: null,
		coords: null,
		osmNote: {
			vi: "THIẾU trên OSM (node/13408558602 cách 604 m là GO! Huế 174 Bà Triệu)",
			en: "MISSING in OSM (node/13408558602 604 m away is GO! Huế 174 Bà Triệu)",
		},
		operatingStatus: {
			vi: "Đang mở (theo khung TTTM)",
			en: "Open (mall schedule)",
		},
		openingHours: null,
		segmentKey: "domestic_chain",
		segmentLabel: {
			vi: "Chuỗi thương hiệu quốc gia (trong TTTM)",
			en: "National brand chain (in mall)",
		},
		priceMinVnd: 32000,
		priceMaxVnd: 80000,
		pricePublicNote: {
			vi: "32.000–80.000 đ (khung menu chuỗi 2025–2026 tùy size S/M/L)",
			en: "32,000–80,000 VND (2025–2026 chain menu range S/M/L)",
		},
		sources: [
			{
				label: "ShopeeFood",
				url: "https://shopeefood.vn/hue/highlands-coffee-tra-ca-phe-banh-vincom-hue?source_url=foody_ordernow_pc",
			},
		],
	},
	{
		index: 10,
		name: "Phê La (30 Lê Lợi)",
		address: "30 Lê Lợi (Phú Hội cũ, đối diện cầu Trường Tiền)",
		clusterDistance: {
			vi: "Cụm 1: 869 m · Cụm 2: 406 m (ĐH SP: 172 m)",
			en: "Cluster 1: 869 m · Cluster 2: 406 m (Pedagogy Univ.: 172 m)",
		},
		osmStatus: "matched-missing-address",
		osmId: "node/13427921565",
		coords: { lon: 107.5906155, lat: 16.4670921 },
		osmNote: {
			vi: "Có OSM nhưng thiếu address (tên 'Phê-La')",
			en: "In OSM, missing address (named 'Phê-La')",
		},
		operatingStatus: {
			vi: "Đang mở (khai trương cuối tháng 12/2025)",
			en: "Open (launched late Dec 2025)",
		},
		openingHours: null,
		segmentKey: "domestic_chain",
		segmentLabel: {
			vi: "Chuỗi trà ô long & cà phê đặc sản",
			en: "Oolong tea & specialty coffee chain",
		},
		priceMinVnd: 45000,
		priceMaxVnd: 75000,
		pricePublicNote: {
			vi: "45.000–75.000 đ (topping thêm 10.000–15.000 đ)",
			en: "45,000–75,000 VND (toppings +10,000–15,000 VND)",
		},
		sources: [
			{
				label: "phela.vn",
				url: "https://phela.vn/nt_Location/so-30-le-loi-phuong-thuan-hoa-hue/",
			},
		],
	},
	{
		index: 11,
		name: "Starbucks Sông Hương",
		address:
			"Công viên 3/2, tầng trệt Nhà hàng Nổi Sông Hương, Lê Lợi (Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 794 m · Cụm 2: 618 m (ĐH SP: 192 m)",
			en: "Cluster 1: 794 m · Cluster 2: 618 m (Pedagogy Univ.: 192 m)",
		},
		osmStatus: "matched-missing-address",
		osmId: "node/12622178801",
		coords: { lon: 107.5909041, lat: 16.4692099 },
		osmNote: {
			vi: "Có OSM nhưng thiếu address",
			en: "In OSM, missing address",
		},
		operatingStatus: { vi: "Đang mở", en: "Open" },
		openingHours: "07:00–22:00 / 23:00",
		segmentKey: "international_chain",
		segmentLabel: {
			vi: "Chuỗi quốc tế cao cấp",
			en: "Premium international chain",
		},
		priceMinVnd: 50000,
		priceMaxVnd: 120000,
		pricePublicNote: {
			vi: "50.000–120.000+ đ (tùy size Tall / Grande / Venti)",
			en: "50,000–120,000+ VND (Tall / Grande / Venti)",
		},
		sources: [
			{
				label: "ShopeeFood",
				url: "https://shopeefood.vn/hue/starbucks-coffee-song-huong",
			},
			{
				label: "Cố Trang",
				url: "https://www.cotrang.org/starbucks-hue-chiec-view-sieu-cuon-tai-nha-hang-noi-song-huong-menu-review-n955.html",
			},
		],
	},
	{
		index: 12,
		name: "Cộng Cà Phê (22 Bến Nghé)",
		address: "22 Bến Nghé (Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 568 m · Cụm 2: 339 m (ĐH SP: 337 m)",
			en: "Cluster 1: 568 m · Cluster 2: 339 m (Pedagogy Univ.: 337 m)",
		},
		osmStatus: "matched-missing-address",
		osmId: "node/5750474822",
		coords: { lon: 107.5945304, lat: 16.4660102 },
		osmNote: {
			vi: "Có OSM nhưng thiếu address (07:00–23:30)",
			en: "In OSM, missing address (07:00–23:30)",
		},
		operatingStatus: { vi: "Đang mở", en: "Open" },
		openingHours: "07:00–23:30",
		segmentKey: "domestic_chain",
		segmentLabel: {
			vi: "Chuỗi concept retro bao cấp",
			en: "Retro concept chain",
		},
		priceMinVnd: 35000,
		priceMaxVnd: 75000,
		pricePublicNote: { vi: "35.000–75.000 đ", en: "35,000–75,000 VND" },
		sources: [
			{
				label: "ShopeeFood",
				url: "https://shopeefood.vn/hue/cong-ca-phe?source_url=foody_ordernow_mobile",
			},
		],
	},
	{
		index: 13,
		name: "PhinHolic (2 cơ sở lõi)",
		address: "38 Nguyễn Tri Phương & 65 Bến Nghé (Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 661–782 m · Cụm 2: 137–281 m",
			en: "Cluster 1: 661–782 m · Cluster 2: 137–281 m",
		},
		osmStatus: "matched-hours-mismatch",
		osmId: "node/12631846150, node/10677707584",
		coords: { lon: 107.5928099, lat: 16.4649588 },
		osmNote: {
			vi: "Có OSM (2 node) nhưng sai giờ mở cửa (08:00–17:30)",
			en: "In OSM (2 nodes), hours mismatch (08:00–17:30)",
		},
		operatingStatus: { vi: "Đang mở", en: "Open" },
		openingHours: "06:30–22:00",
		segmentKey: "specialty_bakery",
		segmentLabel: {
			vi: "Specialty / cà phê phin đặc sản A Lưới",
			en: "Specialty / A Lưới phin coffee",
		},
		priceMinVnd: 29000,
		priceMaxVnd: 60000,
		pricePublicNote: {
			vi: "29.000–60.000 đ (phin 29k, phin muối 35k, latte 45k)",
			en: "29,000–60,000 VND (phin 29k, salted phin 35k, latte 45k)",
		},
		sources: [
			{
				label: "Cổng TTĐT Huế",
				url: "https://hue.gov.vn/Du-khach/Thong-tin-du-khach/Thong-tin-can-biet/tb/PhinHolic-Ca-phe-dac-san-va-van-hoa-Hue-699357",
			},
		],
	},
	{
		index: 14,
		name: "Cà phê muối (10 Nguyễn Lương Bằng)",
		address: "10 Nguyễn Lương Bằng (Phú Nhuận / Phú Hội cũ)",
		clusterDistance: {
			vi: "Cụm 1: 761 m · Cụm 2: 711 m (ĐH KH: 746 m)",
			en: "Cluster 1: 761 m · Cluster 2: 711 m (Sciences Univ.: 746 m)",
		},
		osmStatus: "matched",
		osmId: "node/6305298885",
		coords: { lon: 107.5988923, lat: 16.462752 },
		osmNote: {
			vi: "Có OSM (06:30–11:15, 14:00–22:00)",
			en: "In OSM (06:30–11:15, 14:00–22:00)",
		},
		operatingStatus: { vi: "Đang mở", en: "Open" },
		openingHours: "06:30–22:00",
		segmentKey: "salted_traditional",
		segmentLabel: {
			vi: "Cà phê muối truyền thống (đặc sản gốc Huế)",
			en: "Traditional salted coffee (Huế original)",
		},
		priceMinVnd: 20000,
		priceMaxVnd: 35000,
		pricePublicNote: { vi: "20.000–35.000 đ", en: "20,000–35,000 VND" },
		sources: [
			{
				label: "ShopeeFood",
				url: "https://shopeefood.vn/hue/cafe-muoi-gia-vi-cho-tinh-yeu",
			},
			{
				label: "TrustLoka",
				url: "http://trustloka.com/places/ca-phe-muoi-nguyen-luong-bang",
			},
		],
	},
	{
		index: 15,
		name: "July Coffee",
		address: "109 Nguyễn Huệ (Phú Nhuận cũ)",
		clusterDistance: {
			vi: "Cụm 1: ~1.500 m · Cụm 2: ~650 m (ĐH KH: ~250 m)",
			en: "Cluster 1: ~1,500 m · Cluster 2: ~650 m (Sciences Univ.: ~250 m)",
		},
		osmStatus: "missing",
		osmId: null,
		coords: null,
		osmNote: {
			vi: "THIẾU trên OSM (0 node cho July Coffee / 109 Nguyễn Huệ)",
			en: "MISSING in OSM (0 nodes for July Coffee / 109 Nguyễn Huệ)",
		},
		operatingStatus: {
			vi: "Đang mở (ghi nhận danh sách 2025–2026)",
			en: "Open (2025–2026 listings)",
		},
		openingHours: "06:00–22:00",
		segmentKey: "study_local",
		segmentLabel: {
			vi: "Học tập / đọc sách sinh viên bình dân",
			en: "Budget student study / book café",
		},
		priceMinVnd: 10000,
		priceMaxVnd: 35000,
		pricePublicNote: { vi: "10.000–35.000 đ", en: "10,000–35,000 VND" },
		sources: [
			{
				label: "Mia.vn",
				url: "https://mia.vn/cam-nang-du-lich/july-coffee-goc-nho-yen-tinh-giua-nhip-song-hien-dai-2500",
			},
			{
				label: "Mytour",
				url: "https://mytour.vn/vi/blog/bai-viet/july-coffee-manh-dat-yen-tinh-giua-thanh-pho-hien-dai.html",
			},
		],
	},
];

export const PRICE_SEGMENT_SUMMARY: readonly PriceSegmentSummaryRow[] = [
	{
		key: "salted_traditional",
		label: {
			vi: "Cà phê muối / truyền thống",
			en: "Salted / traditional coffee",
		},
		count: 1,
		examples: "Cà phê muối (10 Nguyễn Lương Bằng)",
		rangeLabel: "20.000–35.000 đ",
		medianLowVnd: 20000,
		medianHighVnd: 35000,
		medianMidVnd: 27500,
	},
	{
		key: "study_local",
		label: {
			vi: "Học tập / đọc sách / địa phương",
			en: "Study / book / local cafés",
		},
		count: 4,
		examples: "Mọt, Hanok, Gạo, July Coffee",
		rangeLabel: "10.000–45.000 đ",
		medianLowVnd: 21000,
		medianHighVnd: 41500,
		medianMidVnd: 31250,
	},
	{
		key: "specialty_bakery",
		label: {
			vi: "Specialty / brunch & bakery",
			en: "Specialty / brunch & bakery",
		},
		count: 3,
		examples: "đa:mê, TA Café & Bakery, PhinHolic",
		rangeLabel: "20.000–60.000 đ",
		medianLowVnd: 29000,
		medianHighVnd: 60000,
		medianMidVnd: 40000,
	},
	{
		key: "domestic_chain",
		label: {
			vi: "Chuỗi nội địa & trà/cà phê đặc sản",
			en: "Domestic coffee & tea chains",
		},
		count: 5,
		examples: "Katinat, Highlands (×2), Phê La, Cộng",
		rangeLabel: "29.000–80.000 đ",
		medianLowVnd: 35000,
		medianHighVnd: 75000,
		medianMidVnd: 55000,
	},
	{
		key: "international_chain",
		label: {
			vi: "Chuỗi quốc tế cao cấp",
			en: "Premium international chain",
		},
		count: 1,
		examples: "Starbucks Sông Hương",
		rangeLabel: "50.000–120.000+ đ",
		medianLowVnd: 50000,
		medianHighVnd: 120000,
		medianMidVnd: 85000,
	},
	{
		key: "all_public",
		label: {
			vi: "Toàn mẫu có giá công khai (loại Machine Café)",
			en: "All public-priced cafés (excl. Machine Café)",
		},
		count: 14,
		examples: "14/15 quán bảng chính",
		rangeLabel: "10.000–120.000+ đ",
		medianLowVnd: null,
		medianHighVnd: null,
		medianMidVnd: 42250,
	},
];

export const VERIFIED_RENTAL_PREMISES: readonly VerifiedRentalPremise[] = [
	{
		code: "MB-01",
		street: "Lê Lợi",
		ward: "P. Thuận Hóa (P. Vĩnh Ninh cũ)",
		propertyType: {
			vi: "Mặt tiền trục chính (đường nhựa ~19 m)",
			en: "Primary arterial frontage (~19 m road)",
		},
		areaNote: {
			vi: "30 m² đất/trệt (tổng sàn 90 m²)",
			en: "30 m² ground (90 m² total floor)",
		},
		frontageM: 4.0,
		frontageNote: { vi: "4,0 m", en: "4.0 m" },
		floors: 3,
		floorsNote: { vi: "3 tầng", en: "3 floors" },
		rentMillionVndPerMonth: 18,
		rentNote: null,
		unitPriceThousandPerM2: {
			vi: "600k/m² trệt · 200k/m² sàn",
			en: "600k/m² ground · 200k/m² floor",
		},
		postedDate: null,
		depositNote: {
			vi: "Chưa công bố trên tin rao — cần gọi xác nhận chủ nhà",
			en: "Unpublished in listing — confirm with landlord",
		},
		platform: "Guland",
		listingId: "1241360",
		url: "https://guland.vn/post/cho-thue-mat-bang-kinh-doanh-dinh-mat-tien-le-loi-1241360",
		verificationNote: {
			vi: "Hợp take-away / specialty nhỏ gọn; cần kiểm tra cải tạo quầy pha chế, thoát nước & chỗ để xe máy.",
			en: "Suits compact take-away/specialty; verify bar plumbing, drainage and motorbike parking.",
		},
	},
	{
		code: "MB-02",
		street: "Bến Nghé",
		ward: "P. Thuận Hóa (P. Phú Hội cũ)",
		propertyType: {
			vi: "Mặt tiền phố dịch vụ trung tâm (gần Phố Tây & Ngã 6)",
			en: "Central service-street frontage (near Western Quarter & Ngã 6)",
		},
		areaNote: {
			vi: "51 m² (3,4 × 15 m)",
			en: "51 m² (3.4 × 15 m)",
		},
		frontageM: 3.4,
		frontageNote: { vi: "3,4 m", en: "3.4 m" },
		floors: null,
		floorsNote: {
			vi: "Chưa công bố trên tin rao (mô tả mặt bằng trệt)",
			en: "Unpublished (ground floor described)",
		},
		rentMillionVndPerMonth: 17,
		rentNote: { vi: "có thương lượng", en: "negotiable" },
		unitPriceThousandPerM2: {
			vi: "333k/m²",
			en: "333k/m²",
		},
		postedDate: "16/11/2026",
		depositNote: {
			vi: "Chưa công bố trên tin rao — cần gọi xác nhận chủ nhà",
			en: "Unpublished in listing — confirm with landlord",
		},
		platform: "Alonhadat",
		listingId: "19225395",
		url: "https://alonhadat.com.vn/cho-thue-mat-bang-mat-tien-ben-nghe-trung-tam-hue-19225395.html",
		verificationNote: {
			vi: "Đúng cỡ quán cà phê độc lập; hạn chế mặt tiền hẹp 3,4 m, cần kiểm tra chỗ đậu xe giờ cao điểm.",
			en: "Right size for an independent café; narrow 3.4 m frontage requires peak-hour parking checks.",
		},
	},
	{
		code: "MB-03",
		street: "Hai Bà Trưng",
		ward: "P. Thuận Hóa (P. Vĩnh Ninh cũ)",
		propertyType: {
			vi: "Nhà mặt tiền trục thương mại (đường 26 m, có đỗ ô tô)",
			en: "Commercial arterial house (26 m road, car parking)",
		},
		areaNote: {
			vi: "120 m² đất (10 × 12 m; một số tin ghi sàn ~200 m²)",
			en: "120 m² land (10 × 12 m; some linked ads note ~200 m² floor)",
		},
		frontageM: 10.0,
		frontageNote: { vi: "10,0 m", en: "10.0 m" },
		floors: 2,
		floorsNote: { vi: "2 tầng", en: "2 floors" },
		rentMillionVndPerMonth: 30,
		rentNote: null,
		unitPriceThousandPerM2: {
			vi: "250k/m² đất · ~150k/m² nếu sàn 200 m²",
			en: "250k/m² land · ~150k/m² if 200 m² floor",
		},
		postedDate: "13/11/2026",
		depositNote: {
			vi: "Chưa công bố trên tin rao — cần gọi xác nhận chủ nhà",
			en: "Unpublished in listing — confirm with landlord",
		},
		platform: "Alonhadat",
		listingId: "19218350",
		url: "https://alonhadat.com.vn/-cho-thue-nha-2-tang-mat-tien-hai-ba-trung-120m2-ngang-10m-chi-30-trieu-thang-19218350.html",
		verificationNote: {
			vi: "Nhận diện tốt (MT 10 m), hợp quán trung–lớn / học tập; cần xác nhận tổng sàn và tiền cọc.",
			en: "Strong visibility (10 m frontage), fits mid–large study café; confirm total floor area & deposit.",
		},
	},
	{
		code: "MB-04",
		street: "Gần Trường Chinh",
		ward: "P. Vỹ Dạ (P. Xuân Phú cũ, sát lõi Thuận Hóa)",
		propertyType: {
			vi: "Nhà nguyên căn mặt tiền đường rộng 24 m",
			en: "Whole house on 24 m road",
		},
		areaNote: {
			vi: "80 m² (chưa rõ đất hay tổng sàn)",
			en: "80 m² (land vs floor unconfirmed)",
		},
		frontageM: null,
		frontageNote: {
			vi: "Chưa công bố trên tin rao — cần gọi xác nhận chủ nhà",
			en: "Unpublished — confirm with landlord",
		},
		floors: 2,
		floorsNote: { vi: "2 tầng", en: "2 floors" },
		rentMillionVndPerMonth: 8,
		rentNote: null,
		unitPriceThousandPerM2: {
			vi: "100k/m²",
			en: "100k/m²",
		},
		postedDate: "05/12/2026",
		depositNote: {
			vi: "Chưa công bố trên tin rao — cần gọi xác nhận chủ nhà",
			en: "Unpublished in listing — confirm with landlord",
		},
		platform: "Alonhadat",
		listingId: "19194897",
		url: "https://alonhadat.com.vn/cho-thue-nha-nguyen-can-2-tang-mat-tien-gan-truong-chinh-tp-hue-19194897.html",
		verificationNote: {
			vi: "Mốc giá mềm đối chứng; mô tả gốc là ở kết hợp văn phòng, phải xác minh vị trí & chi phí cải tạo F&B.",
			en: "Low-rent benchmark; described as home+office, confirm exact location & F&B fit-out cost.",
		},
	},
	{
		code: "MB-05",
		street: "Bà Triệu",
		ward: "P. Thuận Hóa (P. Phú Hội cũ)",
		propertyType: {
			vi: "Nhà mặt tiền trục thương mại",
			en: "Commercial arterial house",
		},
		areaNote: {
			vi: "160 m² tổng sàn sử dụng",
			en: "160 m² usable floor",
		},
		frontageM: 8.0,
		frontageNote: { vi: "8,0 m", en: "8.0 m" },
		floors: 2,
		floorsNote: { vi: "2 tầng", en: "2 floors" },
		rentMillionVndPerMonth: 35,
		rentNote: { vi: "giá cũ 40 tr", en: "prev. 40M" },
		unitPriceThousandPerM2: {
			vi: "219k/m² tổng sàn",
			en: "219k/m² total floor",
		},
		postedDate: null,
		depositNote: {
			vi: "Chưa công bố trên tin rao (ghi HĐ lâu dài)",
			en: "Unpublished (long-term lease noted)",
		},
		platform: "Nhà Tốt",
		listingId: "135354131",
		url: "https://www.nhatot.com/thue-van-phong-mat-bang-kinh-doanh-thanh-pho-hue-thua-thien-hue/135354131.htm",
		verificationNote: {
			vi: "Mốc trần tham chiếu mặt tiền trục chính (>120 m²) cho mô hình cà phê thương hiệu.",
			en: "Upper-tier arterial benchmark (>120 m²) for flagship cafés.",
		},
	},
	{
		code: "MB-06",
		street: "Hùng Vương (gần Ngự Bình)",
		ward: "P. An Cựu (cận lõi Thuận Hóa)",
		propertyType: {
			vi: "Nhà mặt tiền trục chính / kinh doanh lớn",
			en: "Major arterial commercial house",
		},
		areaNote: {
			vi: "225 m² mô tả (9×25 m; lưu ý slug URL ghi 8x25 = 200 m²)",
			en: "225 m² in text (9×25 m; URL slug notes 8x25 = 200 m²)",
		},
		frontageM: 9.0,
		frontageNote: {
			vi: "9,0 m (hoặc 8,0 m theo URL)",
			en: "9.0 m (or 8.0 m per URL)",
		},
		floors: 2,
		floorsNote: { vi: "2 tầng", en: "2 floors" },
		rentMillionVndPerMonth: 42,
		rentNote: null,
		unitPriceThousandPerM2: {
			vi: "187k/m² (225 m²) · 210k/m² (200 m²)",
			en: "187k/m² (225 m²) · 210k/m² (200 m²)",
		},
		postedDate: "10/12/2026",
		depositNote: {
			vi: "Chưa công bố trên tin rao (ghi HĐ dài hạn, vd 5 năm)",
			en: "Unpublished (long-term lease e.g. 5 yrs noted)",
		},
		platform: "Alonhadat",
		listingId: "18680506",
		url: "https://alonhadat.com.vn/-cho-thue-8x25-d-42tr-18680506.html",
		verificationNote: {
			vi: "Mốc trần tham chiếu (>120 m²); cần đo lại kích thước do chênh giữa mô tả và slug URL.",
			en: "Upper-tier benchmark (>120 m²); re-measure due to 8×25 vs 9×25 discrepancy.",
		},
	},
];

export const RENT_SEGMENT_BENCHMARKS: readonly RentSegmentBenchmark[] = [
	{
		key: "alley_edge",
		tierLabel: {
			vi: "1. Kiệt ô tô / tuyến phụ / cận lõi",
			en: "1. Car alley / side street / edge",
		},
		streets: "Kiệt Nguyễn Công Trứ, cận Trường Chinh – Xuân Phú",
		areaRange: "50–120 m² (hoặc nhà 80–210 m² sàn)",
		rentRangeMillion: "8–17 tr/tháng",
		unitPriceThousand: "80–140k/m² sàn",
		evidenceBasis: "MB-04 (8 tr/80 m²), TC-02 (17 tr/210 m²)",
		p11InputHint: {
			vi: "8–12 tr/tháng (tiết kiệm định phí)",
			en: "8–12M VND/month (lean fixed cost)",
		},
		sources: [
			{
				label: "TC-02 · Alonhadat (#dp8680) / TimBDS (#1073557)",
				url: "https://timbdsvn.com/properties/1073557",
			},
			{
				label: "Alonhadat (Nguyễn Công Trứ #dp8680)",
				url: "https://alonhadat.com.vn/nha-dat/cho-thue/nha-dat/duong-nguyen-cong-tru-thanh-pho-hue-dp8680.html",
			},
		],
	},
	{
		key: "secondary_street",
		tierLabel: {
			vi: "2. Phố nhánh / phố dịch vụ loại 2",
			en: "2. Secondary / service street",
		},
		streets: "Bến Nghé, mặt tiền vừa Nguyễn Công Trứ",
		areaRange: "45–120 m²",
		rentRangeMillion: "15–30 tr/tháng",
		unitPriceThousand: "150–333k/m²",
		evidenceBasis:
			"TC-01 (15 tr/45 m²), MB-02 (17 tr/51 m²), MB-03 (30 tr/120 m² đất)",
		p11InputHint: {
			vi: "15–22 tr/tháng (cân bằng lưu lượng & chi phí)",
			en: "15–22M VND/month (balanced traffic & cost)",
		},
		sources: [
			{
				label: "TC-01 · Alonhadat (Mặt bằng Nguyễn Công Trứ #dp8680)",
				url: "https://alonhadat.com.vn/nha-dat/cho-thue/mat-bang/duong-nguyen-cong-tru-thanh-pho-hue-dp8680.html",
			},
		],
	},
	{
		key: "primary_arterial",
		tierLabel: {
			vi: "3. Mặt tiền trục chính thương mại / du lịch",
			en: "3. Primary commercial / tourism arterial",
		},
		streets: "Lê Lợi, Hai Bà Trưng, Bà Triệu, Hùng Vương",
		areaRange: "30 m² trệt (90 m² sàn) → 225 m²",
		rentRangeMillion: "18–42 tr/tháng (>250 m²: 65–100 tr)",
		unitPriceThousand: "187–250k/m² sàn (333–600k trệt nhỏ)",
		evidenceBasis: "MB-01 (18 tr), MB-05 (35 tr), MB-06 (42 tr)",
		p11InputHint: {
			vi: "25–35 tr/tháng (nhận diện cao, đòi hỏi sản lượng lớn)",
			en: "25–35M VND/month (high visibility, high break-even)",
		},
	},
];

export const FLOOD_RISK_NOTES = {
	reserveRecommendation: {
		vi: "Dự phòng 5–10 ngày gián đoạn doanh thu/năm vào mùa mưa bão (tháng 10–11); ưu tiên nhà có cốt nền cao / tầng 2 sơ tán thiết bị và đàm phán điều khoản miễn/giảm thuê khi thiên tai bất khả kháng.",
		en: "Reserve 5–10 operating disruption days/year for storm season (Oct–Nov); prefer elevated plinth / 2-floor units to move equipment and negotiate force-majeure rent relief.",
	},
	events: [
		{
			period: "10/2025",
			station: "Kim Long (sông Hương)",
			peakMeters: 5.05,
			detail: {
				vi: "Lũ lịch sử cuối 10/2025: đỉnh 1 đạt 5,05 m (20h ngày 27/10, vượt BĐ3 1,55 m; cao thứ 2 lịch sử sau 1999: 5,81 m), đỉnh 2 đạt 4,93 m (14h ngày 29/10); mưa cục bộ >1.300 mm làm 32 phường/xã ngập.",
				en: "Historic late-Oct 2025 flood: peak 1 reached 5.05 m (27 Oct, 1.55 m above Alarm 3; 2nd highest after 1999's 5.81 m), peak 2 reached 4.93 m (29 Oct); >1,300 mm rainfall flooded 32 wards/communes.",
			},
			sources: [
				{
					label: "Báo CAND",
					url: "https://cand.vn/tp-hue-ly-giai-lu-tren-song-huong-dang-cao-2-lan-dat-dinh-post786383.html",
				},
				{
					label: "VietnamPlus",
					url: "https://www.vietnamplus.vn/hue-lu-song-huong-len-lai-canh-bao-ngap-lut-keo-dai-o-ha-luu-cac-song-post1073568.vnp",
				},
				{
					label: "Tuổi Trẻ",
					url: "https://tuoitre.vn/hue-mua-to-kinh-khung-co-noi-hon-1-300mm-nhieu-duong-trung-tam-ngap-nang-20251027122850971.htm",
				},
				{
					label: "Báo Văn Hóa",
					url: "https://baovanhoa.vn/mua-lu-lich-su-o-hue-32-phuong-xa-chim-trong-nuoc-177444.html",
				},
			],
		},
		{
			period: "11/2023",
			station: "Kim Long (sông Hương)",
			peakMeters: 4.34,
			detail: {
				vi: "Lũ lớn 15/11/2023 đạt 4,34 m lúc 19h30 (vượt BĐ3), gây ngập sâu và chia cắt cục bộ nhiều tuyến phố trung tâm bờ Nam.",
				en: "Major flood on 15 Nov 2023 hit 4.34 m at 19:30 (above Alarm 3), causing deep localized inundation across central south-bank streets.",
			},
			sources: [
				{
					label: "VnExpress",
					url: "https://vnexpress.net/lu-thua-thien-hue-lon-nhat-trong-10-nam-qua-4678067.html",
				},
			],
		},
	] as readonly FloodEventNote[],
	streets: [
		{
			street: "Hùng Vương & Ngã 6 – Bến Nghé",
			observation: {
				vi: "Ngập 0,5–0,6 m trong mưa lớn; giao thông tê liệt trong đỉnh lũ.",
				en: "0.5–0.6 m flooding during heavy rain; traffic cut off at flood peak.",
			},
			riskLevel: { vi: "Cao", en: "High" },
			recommendation: {
				vi: "Kiểm tra cốt nền tầng trệt ≥ +0,5–0,7 m, ổ điện cao, có tầng 2 chứa đồ.",
				en: "Check ground floor plinth ≥ +0.5–0.7 m, raised outlets, 2nd-floor storage.",
			},
			sources: [
				{
					label: "VietnamPlus",
					url: "https://www.vietnamplus.vn/nhieu-tuyen-duong-chinh-cua-hue-bi-ngap-sau-do-mua-lon-post1073025.vnp",
				},
			],
		},
		{
			street: "Bà Triệu & Trường Chinh",
			observation: {
				vi: "Điểm trũng thường xuyên khi mưa lớn (đoạn số 05–38 Bà Triệu & nút giao) theo Hue-S và lũ 2023/2025.",
				en: "Recurring drainage bottleneck (No. 05–38 Bà Triệu & intersection) per Hue-S & 2023/2025 floods.",
			},
			riskLevel: { vi: "Cao", en: "High" },
			recommendation: {
				vi: "Hỏi hàng xóm tần suất ngập do mưa cường suất lớn (không cần lũ sông).",
				en: "Ask neighbors about flash-flood frequency during heavy rain (even without river flood).",
			},
			sources: [
				{
					label: "Hue-S",
					url: "https://tuongtac.hue.gov.vn/phan-anh/kien-nghi-nang-cap-doan-duong-ba-trieu-a86880.html",
				},
			],
		},
		{
			street: "Lê Lợi & Hai Bà Trưng",
			observation: {
				vi: "Ảnh hưởng trực tiếp khi lũ sông Hương vượt BĐ3 (10/2025, 11/2023), bùn non sau rút nước.",
				en: "Directly impacted when river exceeds Alarm 3 (Oct 2025, Nov 2023); silt cleanup after retreat.",
			},
			riskLevel: { vi: "Trung bình – Cao", en: "Medium–High" },
			recommendation: {
				vi: "Ưu tiên nhà nhiều tầng như MB-01, MB-03 để sơ tán thiết bị lên tầng 2.",
				en: "Favor multi-story units (e.g., MB-01, MB-03) to evacuate gear upstairs.",
			},
			sources: [
				{
					label: "Tuổi Trẻ",
					url: "https://tuoitre.vn/hue-mua-to-kinh-khung-co-noi-hon-1-300mm-nhieu-duong-trung-tam-ngap-nang-20251027122850971.htm",
				},
			],
		},
		{
			street: "Nguyễn Công Trứ (& kiệt nhánh)",
			observation: {
				vi: "Gần sông Hương, chịu rủi ro khi lũ vượt BĐ3 và đọng nước cục bộ ở một số đoạn kiệt.",
				en: "Near river; flood risk above Alarm 3 plus localized ponding in lower alleys.",
			},
			riskLevel: { vi: "Trung bình – Cao", en: "Medium–High" },
			recommendation: {
				vi: "Đo cao độ từng kiệt cụ thể (vd Kiệt 64 quanh Mọt) và miệng cống thoát nước.",
				en: "Inspect exact alley elevation (e.g., Alley 64 near Mọt) and storm drains.",
			},
			sources: [
				{
					label: "Tuổi Trẻ (lũ TP. Huế 10/2025)",
					url: "https://tuoitre.vn/hue-mua-to-kinh-khung-co-noi-hon-1-300mm-nhieu-duong-trung-tam-ngap-nang-20251027122850971.htm",
				},
				{
					label: "Báo Văn Hóa (32/40 phường, xã ngập)",
					url: "https://baovanhoa.vn/mua-lu-lich-su-o-hue-32-phuong-xa-chim-trong-nuoc-177444.html",
				},
				{
					label: "VietnamPlus (lũ lịch sử 10–11/2025)",
					url: "https://www.vietnamplus.vn/hue-lu-song-huong-len-lai-canh-bao-ngap-lut-keo-dai-o-ha-luu-cac-song-post1073568.vnp",
				},
			],
		},
		{
			street: "Nguyễn Huệ",
			observation: {
				vi: "Xuất hiện trong danh sách tuyến trung tâm ngập sâu khi lũ lớn 10/2025.",
				en: "Listed among deeply flooded central streets during the Oct 2025 flood.",
			},
			riskLevel: { vi: "Trung bình – Cao", en: "Medium–High" },
			recommendation: {
				vi: "Hỏi người dân đoạn giao cắt cụ thể (Điện Biên Phủ / Phan Bội Châu / Hai Bà Trưng).",
				en: "Check specific block/intersection with residents before signing.",
			},
			sources: [
				{
					label: "Tuổi Trẻ",
					url: "https://tuoitre.vn/hue-mua-to-kinh-khung-co-noi-hon-1-300mm-nhieu-duong-trung-tam-ngap-nang-20251027122850971.htm",
				},
			],
		},
	] as readonly FloodStreetRisk[],
} as const;

export const LANDLORD_CHECKLIST: readonly BilingualText[] = [
	{
		vi: "Tình trạng mặt bằng còn trống hay đã có người thuê / sang nhượng.",
		en: "Current vacancy status — available directly or via takeover/sublease.",
	},
	{
		vi: "Tiền đặt cọc (số tháng), chu kỳ thanh toán (3 hay 6 tháng/lần) và mức trượt giá hàng năm.",
		en: "Security deposit (months), payment cycle (3 vs 6 months), and annual rent escalation.",
	},
	{
		vi: "Chiều rộng mặt tiền thực tế, tổng diện tích sử dụng từng tầng và chênh lệch (nếu có) như MB-06 (8×25 vs 9×25).",
		en: "Actual frontage width, usable floor area per level, and any listing discrepancies (e.g., MB-06 8×25 vs 9×25).",
	},
	{
		vi: "Cho phép cải tạo điện/nước công suất cao cho máy pha cà phê, lắp biển hiệu và thời gian miễn thuê thi công (grace period).",
		en: "Permission for high-load electrical/plumbing F&B fit-out, signage, and rent-free grace period.",
	},
	{
		vi: "Lịch sử ngập nước vào trận lũ 10/2025 và 11/2023 ngay tại số nhà (nước có vào tầng trệt không, cao bao nhiêu cm).",
		en: "Exact inundation history during Oct 2025 and Nov 2023 floods at that house number (entered ground floor? how many cm?).",
	},
];

export const REMOTE_GROUND_TRUTH_SAMPLES: readonly RemoteGroundTruthSample[] = [
	{
		index: 1,
		group: "A",
		name: "P.K Home",
		osmId: "node/6831990515",
		area: "P. Phú Xuân (19753)",
		gisSummary: {
			vi: "Top 1 toàn TP (0,5 km: 85,92), 0 quán cà phê OSM",
			en: "Citywide #1 (0.5 km: 85.92), 0 OSM cafés",
		},
		digitalTraceSummary: {
			vi: "Tiệm bánh online (2 Trần Nhật Duật); quanh Phùng Hưng – Trần Nhật Duật có ≥ 6 quán cà phê thật (Gạo, Café Des Amis, AZ Coffee, Gun Dam, Lá Cọ, Hoàng Anh).",
			en: "Online bakery (2 Trần Nhật Duật); Phùng Hưng–Trần Nhật Duật actually has ≥ 6 active cafés.",
		},
		verdict: "Mâu thuẫn",
		verdictNote: {
			vi: "OSM blind-spot rõ rệt gần ĐH Nông Lâm.",
			en: "Clear OSM blind spot near Univ. of Agriculture & Forestry.",
		},
		sources: [
			{
				label: "ShopeeFood P.K",
				url: "https://shopeefood.vn/hue/tiem-banh-p-k-shop-online?source_url=foody_ordernow_mobile",
			},
			{
				label: "ShopeeFood Gạo Phùng Hưng",
				url: "https://shopeefood.vn/hue/gao-cafe-phung-hung",
			},
			{
				label: "Foody Trần Nhật Duật",
				url: "https://www.foody.vn/hue/khu-vuc-tp-hue/tren-duong-tran-nhat-duat",
			},
		],
	},
	{
		index: 2,
		group: "A",
		name: "Kim chi",
		osmId: "node/14284517411",
		area: "P. Phú Xuân (19753)",
		gisSummary: {
			vi: "Top 2 toàn TP (0,5 km: 85,26), 0 quán cà phê OSM",
			en: "Citywide #2 (0.5 km: 85.26), 0 OSM cafés",
		},
		digitalTraceSummary: {
			vi: "Không rõ VPP lớn; quanh Đào Duy Anh có 36 Cafe (48 Đào Duy Anh) và tiệm nước chợ Phú Bình.",
			en: "No major stationery brand found; Đào Duy Anh has 36 Cafe & Phú Bình market drink stalls.",
		},
		verdict: "Mâu thuẫn",
		verdictNote: {
			vi: "Thiếu dữ liệu OSM + khu dân cư truyền thống.",
			en: "Missing OSM coverage + traditional residential zone.",
		},
		sources: [
			{
				label: "MaSoThue",
				url: "https://masothue.com/033065010986-ho-kinh-doanh-dao-duy-anh",
			},
			{
				label: "Foody 36 Cafe",
				url: "https://www.foody.vn/hue/36-cafe-dao-duy-anh",
			},
		],
	},
	{
		index: 3,
		group: "A",
		name: "Minh Bia Lạnh",
		osmId: "node/13243337501",
		area: "P. An Cựu (19815)",
		gisSummary: {
			vi: "Top 3 toàn TP (0,5 km: 84,87), 0 quán cà phê OSM",
			en: "Citywide #3 (0.5 km: 84.87), 0 OSM cafés",
		},
		digitalTraceSummary: {
			vi: "Quán bia lạnh/nhậu khu Đặng Văn Ngữ – Hoàng Quốc Việt; trên trục có Hue Cuisine & Cafe nhưng thiên về ăn nhậu.",
			en: "Beer/dining pub area; Hue Cuisine & Cafe exists nearby, corridor leans toward dining/pubs.",
		},
		verdict: "Cần xác minh thực địa",
		verdictNote: {
			vi: "Cần kiểm tra thực địa mật độ cà phê chuyên biệt.",
			en: "Needs on-site verification for dedicated café density.",
		},
		sources: [
			{
				label: "GeoView",
				url: "https://vn.geoview.info/uong_ang_van_ngu,11102511392w",
			},
			{
				label: "Foody HQV",
				url: "https://www.foody.vn/hue/quan-nhau-minh-tam-hoang-quoc-viet",
			},
		],
	},
	{
		index: 4,
		group: "A",
		name: "nhà Na",
		osmId: "node/4646235189",
		area: "P. Dương Nỗ (19909)",
		gisSummary: {
			vi: "Top 1 toàn TP (1,0 km: 81,12), 0 quán cà phê OSM",
			en: "Citywide #1 (1.0 km: 81.12), 0 OSM cafés",
		},
		digitalTraceSummary: {
			vi: "Không xác minh được cơ sở lưu trú nhà Na; vùng ven Dương Nỗ – Mậu Tài vẫn có LeO, Coffee Uyên, Loan Đắc, Hải Hoàng (0 POI trong 500 m OSM).",
			en: "No online trace of 'nhà Na'; peri-urban area still has small local cafés (0 OSM POIs in 500 m).",
		},
		verdict: "Mâu thuẫn",
		verdictNote: {
			vi: "OSM mù hoàn toàn ở vùng ven.",
			en: "Complete OSM blind spot in peri-urban ward.",
		},
		sources: [
			{
				label: "Queolua LeO",
				url: "https://queolua.vn/dia-diem/tiem-ca-phe-leo",
			},
		],
	},
	{
		index: 5,
		group: "A",
		name: "TTTM Quảng Điền (chợ Sịa)",
		osmId: "node/5811636624",
		area: "Xã Quảng Điền (19867)",
		gisSummary: {
			vi: "Top 5 toàn TP (1,0 km: 74,28), 0 quán cà phê OSM",
			en: "Citywide #5 (1.0 km: 74.28), 0 OSM cafés",
		},
		digitalTraceSummary: {
			vi: "Cạnh CĐ Huế (152 m); thực tế có ≥ 5 quán quanh chợ Sịa (BeGin Coffee, Cafe White, Sịa Xưa Và Nay, King Cafe, Cà phê tình quê).",
			en: "152 m from Huế College; ≥ 5 real cafés operate around Sịa market.",
		},
		verdict: "Mâu thuẫn",
		verdictNote: {
			vi: "OSM blind-spot thuần túy tại trung tâm thị trấn.",
			en: "Pure OSM blind spot at town center.",
		},
		sources: [
			{
				label: "Foody BeGin Cafe",
				url: "https://www.foody.vn/hue/begin-cafe-nguyen-kim-thanh",
			},
			{
				label: "Queolua Quảng Điền",
				url: "https://queolua.vn/dia-diem/ca-phe-tinh-que-quang-dien",
			},
		],
	},
	{
		index: 6,
		group: "B",
		name: "A — Mọt",
		osmId: "node/9852477504",
		area: "P. Thuận Hóa (13 Kiệt 64 NCT)",
		gisSummary: {
			vi: "Bộ 3: 0,5 km #2 (59,87) · 1,0 km #1 (63,16)",
			en: "Trio: 0.5 km #2 (59.87) · 1.0 km #1 (63.16)",
		},
		digitalTraceSummary: {
			vi: "Google Maps đóng cửa vĩnh viễn (kiểm tra 25/12/2026; thông báo chủ quán 06/07/2026, quán Cheo thay thế; giữ làm mốc lịch sử OSM 03/12/2026 với 07:00–22:00 & 4,5/5 cũ); kiệt sâu yên tĩnh, ô tô không vào được.",
			en: "Google Maps Permanently closed (verified 2026-12-25; owner notice 2026-07-06, replaced by Cheo; kept as historical 2026-12-03 OSM benchmark with prior 07:00–22:00 & 4.5/5 trace); quiet deep alley, no car access.",
		},
		verdict: "Khớp",
		verdictNote: {
			vi: "Khớp tọa độ & OSM snapshot 03/12/2026, nhưng thực địa đã đổi chủ/đóng cửa vĩnh viễn (chỉ dùng làm mốc lịch sử) và thiếu chỗ đỗ ô tô.",
			en: "Matches OSM 2026-12-03 snapshot geometry, but ground truth shows permanent closure / replacement (historical benchmark only) plus no car parking.",
		},
		sources: [
			{ label: "Huenime", url: "https://hueni.me/details/mot" },
			{
				label: "Wanderlog",
				url: "https://wanderlog.com/place/details/1507094/mot-caf%C3%A9-book--audio",
			},
			{
				label: "LaQue",
				url: "https://laque.vn/top-10-quan-cafe-dep-o-hue-ban-nen-biet/",
			},
		],
	},
	{
		index: 7,
		group: "B",
		name: "B — Highlands Coffee (38 Lê Lợi)",
		osmId: "node/7127627927",
		area: "P. Thuận Hóa (38 Lê Lợi)",
		gisSummary: {
			vi: "Bộ 3: 0,5 km #3 (53,29) · 1,0 km #2 (62,70)",
			en: "Trio: 0.5 km #3 (53.29) · 1.0 km #2 (62.70)",
		},
		digitalTraceSummary: {
			vi: "Chuỗi lớn đang mở (06:30–22:30) tại khối KS Mường Thanh; lưu lượng mạnh, áp lực cạnh tranh cao.",
			en: "Major chain open (06:30–22:30) at Mường Thanh Hotel; high traffic, heavy competition.",
		},
		verdict: "Khớp",
		verdictNote: {
			vi: "Phản ánh đúng đánh đổi cạnh tranh trục chính.",
			en: "Matches arterial competition trade-off.",
		},
		sources: [
			{
				label: "ShopeeFood",
				url: "https://shopeefood.vn/thuong-hieu/highlands-coffee-hue",
			},
			{
				label: "Cố Trang",
				url: "https://www.cotrang.org/highlands-coffee-hue-38-le-loi-view-song-huong-cuc-chill-menu-review-n59.html",
			},
		],
	},
	{
		index: 8,
		group: "B",
		name: "C — Lam Cafè",
		osmId: "node/6448927585",
		area: "P. Thuận Hóa (100 Nguyễn Huệ)",
		gisSummary: {
			vi: "Bộ 3: 0,5 km #1 (61,84) · 1,0 km #3 (62,50)",
			en: "Trio: 0.5 km #1 (61.84) · 1.0 km #3 (62.50)",
		},
		digitalTraceSummary: {
			vi: "Đang mở, giá 12.000–35.000 đ, hợp trục sinh viên ĐH Khoa Học; vỉa hè hẹp hạn chế ô tô.",
			en: "Open, 12,000–35,000 VND, fits student corridor; narrow curb limits cars.",
		},
		verdict: "Khớp",
		verdictNote: {
			vi: "Kết quả 0,5 km hợp lý.",
			en: "0.5 km ranking aligns well.",
		},
		sources: [
			{
				label: "Mia.vn",
				url: "https://mia.vn/cam-nang-du-lich/de-lam-cafe-thoi-vao-co-do-than-yeu-lan-gio-gian-di-2452",
			},
			{
				label: "Reviewngon",
				url: "https://reviewngon.vn/top-6-quan-cafe-o-duong-nguyen-hue-hue-ma-ban-nen-toi/",
			},
		],
	},
	{
		index: 9,
		group: "B",
		name: "43 House Coffee",
		osmId: "node/13245044001",
		area: "P. Thuận Hóa (43 Đặng Huy Trứ)",
		gisSummary: {
			vi: "Thuận Hóa 0,5 km #2 (67,17)",
			en: "Thuận Hóa 0.5 km #2 (67.17)",
		},
		digitalTraceSummary: {
			vi: "Dấu vết số rất mỏng (chỉ thấy Mapcarta/Maptons); thiếu trên ShopeeFood/Grab/Foody; phản ánh nhạc đôi khi to.",
			en: "Very thin digital footprint (Mapcarta/Maptons only); absent from major delivery apps.",
		},
		verdict: "Cần xác minh thực địa",
		verdictNote: {
			vi: "Dữ liệu số quá mỏng để kết luận.",
			en: "Digital evidence too thin to conclude.",
		},
		sources: [
			{ label: "Mapcarta", url: "https://mapcarta.com/vi/N13245044001" },
			{ label: "Maptons", url: "https://wf.maptons.com/p/15163747968" },
		],
	},
	{
		index: 10,
		group: "B",
		name: "Hoàng Hạc Cafe",
		osmId: "node/11402784077",
		area: "P. Thuận Hóa (18A Nguyễn Huệ)",
		gisSummary: {
			vi: "Thuận Hóa 1,0 km #3 (66,45)",
			en: "Thuận Hóa 1.0 km #3 (66.45)",
		},
		digitalTraceSummary: {
			vi: "Đang mở, Google Rating 4,8/5 (Queolua & Restaurant Guru), mặt tiền rộng có chỗ giữ xe/ô tô.",
			en: "Open, Google 4.8/5 (Queolua & Restaurant Guru), wide frontage with parking attendants.",
		},
		verdict: "Khớp",
		verdictNote: {
			vi: "Điểm sáng thực tế trục Nguyễn Huệ.",
			en: "Strong real-world benchmark on Nguyễn Huệ.",
		},
		sources: [
			{
				label: "Restaurant Guru",
				url: "https://restaurantguru.com/Hoang-Hac-tp-Hue",
			},
			{
				label: "Foody",
				url: "https://www.foody.vn/hue/hoang-hac-cafe/binh-luan-541901",
			},
			{
				label: "Queolua",
				url: "https://queolua.vn/dia-diem/hoang-hac-cafe",
			},
			{
				label: "VisitHue",
				url: "https://visithue.vn/Tranh-trong-khong-gian-ca-phe.html/?pid=MTkyODJ8Y3NkbGRs0",
			},
		],
	},
];

/**
 * Verified OSM labeling defects from docs/research/p1-competitors-verified.md
 * and docs/research/p2-ranking-distortion-analysis.md. Used by
 * scripts/hue/reproduce-case-study.ts for S0–S3 sensitivity simulation.
 */
export const VERIFIED_OSM_MISLABELED_CAFE_IDS: readonly string[] = [
	"node/9921286565", // Cơm Tấm Thúng
	"node/12662571223", // Bưu Điện
	"node/7575035488", // Quần cháy
	"node/9878274422", // Binancians
	"node/13691386901", // Không gian sáng tạo tuổi thơ
	"node/4658714790", // Ding tea (Vỹ Dạ)
];

export const VERIFIED_OSM_MISSING_CAFES: readonly MissingOsmCafeSeed[] = [
	{
		id: "sim/highlands-vincom-50a-hung-vuong",
		name: "Highlands Coffee (Vincom Plaza Huế)",
		address: "50A Hùng Vương",
		lon: 107.5942459,
		lat: 16.4628089,
		anchorNote:
			"Tọa độ neo ước lượng theo công trình OSM way/749331141 (Vincom Plaza Huế)",
	},
	{
		id: "sim/highlands-vtv-02-ly-thuong-kiet",
		name: "Highlands Coffee VTV Huế",
		address: "02 Lý Thường Kiệt",
		lon: 107.5908844,
		lat: 16.4635796,
		anchorNote: "Tọa độ neo ước lượng tại đầu bắc đoạn đường OSM way/39421529",
	},
	{
		id: "sim/july-coffee-109-nguyen-hue",
		name: "July Coffee",
		address: "109 Nguyễn Huệ",
		lon: 107.5909898,
		lat: 16.4581855,
		anchorNote:
			"Tọa độ neo ước lượng kế cận điểm OSM node/6448927585 (100 Nguyễn Huệ)",
	},
];

export const OSM_COVERAGE_STATS = {
	mainSampleCount: 15,
	matchedOsmCount: 13,
	matchedOsmPercent: 86.7,
	missingOsmCount: 2,
	withAddressCount: 9,
	withAddressPercent: 60.0,
	pricedCount: 14,
	thuanHoaCafeCount: 139,
	citywideCafeCount: 318,
	thuanHoaUnnamedCount: 23,
	thuanHoaMissingAddressCount: 62,
	thuanHoaMissingHoursCount: 84,
} as const;

/**
 * Explicit inventory of the 5 primary-evidence categories that have NOT been
 * collected yet (sampleCount = 0). No placeholder or synthetic records exist.
 */
export const PRIMARY_SURVEY_GAPS: readonly PrimarySurveyGap[] = [
	{
		id: "wtp",
		item: {
			vi: "WTP — mức sẵn lòng chi trả",
			en: "WTP — willingness to pay",
		},
		status: "not_collected",
		currentEvidence: {
			vi: "Chưa thu thập (mới chỉ có giá niêm yết thứ cấp của 14 quán đối thủ, không phải WTP người tiêu dùng).",
			en: "Not collected (only 14 competitors' published menu prices exist; no consumer WTP responses).",
		},
		recommendedMethod: {
			vi: "Google Form lọc cư dân TP. Huế hoặc phỏng vấn nhanh 60 giây tại khu vực mục tiêu (tối thiểu 30 phiếu hợp lệ/khu).",
			en: "Google Form screened for Huế residents or 60-second intercept interviews (minimum 30 valid responses/site).",
		},
		appFieldMapping: "willingnessToPayVnd / recentSpendVnd",
	},
	{
		id: "frequency",
		item: {
			vi: "Tần suất sử dụng quán cà phê",
			en: "Café visit frequency",
		},
		status: "not_collected",
		currentEvidence: {
			vi: "Chưa thu thập (0 phiếu khảo sát khách hàng về số lần đi quán/7 ngày).",
			en: "Not collected (0 customer responses on visits in the past 7 days).",
		},
		recommendedMethod: {
			vi: "Google Form lọc cư dân TP. Huế (câu hỏi số nguyên ≥ 0 lần/7 ngày, tách ngày thường vs cuối tuần).",
			en: "Google Form screened for Huế residents (integer ≥ 0 visits in past 7 days, separated by weekday/weekend).",
		},
		appFieldMapping: "weeklyFrequency / dayType / timeSlot",
	},
	{
		id: "foot_traffic",
		item: {
			vi: "Lưu lượng khách qua lại thực tế",
			en: "Observed foot traffic",
		},
		status: "not_collected",
		currentEvidence: {
			vi: "Chưa thu thập (GIS chỉ dùng proxy dân số & số cơ sở kinh doanh, không phải lượt người đếm thực địa).",
			en: "Not collected (GIS uses population & business proxies only, not counted passers-by).",
		},
		recommendedMethod: {
			vi: "Đếm 15 phút tại chỗ cho từng khung giờ sáng/trưa/tối (ngày thường & cuối tuần), ghi rõ vị trí đứng, hướng đếm và thời tiết.",
			en: "On-site 15-minute manual counts per morning/midday/evening slot (weekday & weekend), logging standpoint, direction & weather.",
		},
		appFieldMapping: "traffic: peopleCount / durationMinutes / timeWindow",
	},
	{
		id: "choice_behavior",
		item: {
			vi: "Hành vi lựa chọn địa điểm",
			en: "Site & venue choice behavior",
		},
		status: "not_collected",
		currentEvidence: {
			vi: "Chưa thu thập (chưa có dữ liệu thực về lý do chọn quán và đánh đổi vị trí vs giá).",
			en: "Not collected (no primary data on café selection drivers or price-vs-distance trade-offs).",
		},
		recommendedMethod: {
			vi: "Google Form lọc cư dân TP. Huế hoặc phỏng vấn nhanh với câu hỏi đánh đổi chuẩn Q4 (3 phút 35.000đ vs 10 phút 25.000đ).",
			en: "Google Form screened for Huế residents or intercept interviews using the standard Q4 trade-off (3 min 35,000 VND vs 10 min 25,000 VND).",
		},
		appFieldMapping: "purpose / channel / tradeoffChoice / tradeoffReason",
	},
	{
		id: "confirmed_rent",
		item: {
			vi: "Giá thuê được chủ mặt bằng xác nhận",
			en: "Landlord-confirmed lease rent",
		},
		status: "not_collected",
		currentEvidence: {
			vi: "Chưa thu thập (6 tin MB-01 đến MB-06 mới là giá rao công khai trên sàn, chưa chốt điều khoản thực tế).",
			en: "Not collected (MB-01 to MB-06 are public asking listings only, not landlord-confirmed terms).",
		},
		recommendedMethod: {
			vi: "Gọi trực tiếp chủ nhà/môi giới theo checklist 5 câu hỏi (tình trạng trống, cọc, chu kỳ thanh toán, diện tích thực, lịch sử ngập 10/2025).",
			en: "Call landlords/brokers directly using the 5-question checklist (vacancy, deposit, payment cycle, actual area, Oct 2025 flood history).",
		},
		appFieldMapping: "fieldwork notes / P1.1 rent input",
	},
];

/**
 * Ready-to-copy 8-question bilingual survey template aligned 1:1 with
 * `PrimarySurveyPanel` / `CustomerSurveyRecord` in
 * `src/features/hue/research-flow/surveys.ts`.
 * Template only — zero collected or fabricated responses.
 */
export const PRIMARY_SURVEY_QUESTIONNAIRE: readonly PrimarySurveyQuestion[] = [
	{
		id: "q1",
		number: 1,
		question: {
			vi: "Bạn hiện đang sinh sống, học tập hoặc làm việc tại TP. Huế (đặc biệt khu vực Phường Thuận Hóa)?",
			en: "Do you currently live, study, or work in Huế City (especially Thuận Hóa Ward)?",
		},
		answerType: {
			vi: "Chọn 1 (câu hỏi lọc địa bàn)",
			en: "Single choice (geographic screener)",
		},
		options: [
			{ vi: "Có — Phường Thuận Hóa", en: "Yes — Thuận Hóa Ward" },
			{
				vi: "Có — Phường/xã khác tại TP. Huế",
				en: "Yes — Other ward in Huế City",
			},
			{ vi: "Khách du lịch / ngoài TP. Huế", en: "Tourist / outside Huế City" },
		],
		fieldMapping: "siteId / samplingMethod",
		note: {
			vi: "Giúp lọc đúng cư dân Huế khi phát Google Form; nếu chọn khách du lịch cần ghi tách nhóm trong samplingMethod.",
			en: "Screens Huế residents on Google Forms; tag tourists separately in samplingMethod.",
		},
	},
	{
		id: "q2",
		number: 2,
		question: {
			vi: "Nhóm tuổi và nghề nghiệp hiện tại của bạn?",
			en: "What is your age group and current occupation?",
		},
		answerType: {
			vi: "Chọn 1 (ẩn danh, không PII)",
			en: "Single choice (anonymous, no PII)",
		},
		options: [
			{ vi: "18–22 · Sinh viên / học sinh", en: "18–22 · Student" },
			{
				vi: "23–30 · Nhân viên văn phòng / freelancer",
				en: "23–30 · Office worker / freelancer",
			},
			{
				vi: "31–45 · Đi làm / kinh doanh",
				en: "31–45 · Employed / business owner",
			},
			{ vi: "Trên 45 / khác", en: "Over 45 / other" },
		],
		fieldMapping: "interviewSummaryNote",
		note: {
			vi: "Ghi ngắn gọn theo nhóm ẩn danh; tuyệt đối không thu tên, số điện thoại, email hay tọa độ cá nhân.",
			en: "Store as an anonymous segment tag only; never collect name, phone, email, or personal GPS.",
		},
	},
	{
		id: "q3",
		number: 3,
		question: {
			vi: "Trong 7 ngày qua, bạn đã mua/uống cà phê quán mấy lần?",
			en: "In the past 7 days, how many times did you visit or buy from a café?",
		},
		answerType: {
			vi: "Số nguyên ≥ 0",
			en: "Integer ≥ 0",
		},
		options: [
			{ vi: "0–1 lần/tuần", en: "0–1 times/week" },
			{ vi: "2–4 lần/tuần", en: "2–4 times/week" },
			{
				vi: "5+ lần/tuần (nhập số cụ thể)",
				en: "5+ times/week (enter exact number)",
			},
		],
		fieldMapping: "weeklyFrequency",
		note: {
			vi: "Nhập số nguyên ≥ 0; bỏ trống nếu người trả lời không nhớ rõ.",
			en: "Record an integer ≥ 0; leave blank if the respondent cannot recall.",
		},
	},
	{
		id: "q4",
		number: 4,
		question: {
			vi: "Bạn thường đi quán cà phê vào loại ngày và khung giờ nào nhất?",
			en: "Which day type and time slot do you usually visit cafés?",
		},
		answerType: {
			vi: "Chọn loại ngày + khung giờ",
			en: "Day type + time slot",
		},
		options: [
			{
				vi: "Ngày thường (weekday) / Cuối tuần (weekend)",
				en: "Weekday / Weekend",
			},
			{ vi: "Sáng (morning: 06:30–10:30)", en: "Morning (06:30–10:30)" },
			{ vi: "Trưa (midday: 10:30–16:30)", en: "Midday (10:30–16:30)" },
			{ vi: "Tối (evening: 16:30–22:00)", en: "Evening (16:30–22:00)" },
		],
		fieldMapping: "dayType / timeSlot",
		note: {
			vi: "Khớp trực tiếp kế hoạch mẫu 6 ô (2 loại ngày × 3 khung giờ) trong PrimarySurveyPanel.",
			en: "Maps directly to the 6-cell sample plan (2 day types × 3 time slots) in PrimarySurveyPanel.",
		},
	},
	{
		id: "q5",
		number: 5,
		question: {
			vi: "Mục đích chính của lần đi quán gần nhất và kênh mua bạn đã dùng là gì?",
			en: "What was the main purpose of your most recent café visit, and which channel did you use?",
		},
		answerType: {
			vi: "Chọn 1 mục đích + 1 kênh",
			en: "Single purpose + single channel",
		},
		options: [
			{
				vi: "Đi làm / Học tập / Gặp gỡ / Du lịch / Mang đi",
				en: "Work / Study / Meetup / Tourism / Takeaway",
			},
			{ vi: "Tại quán (in_store)", en: "In store (in_store)" },
			{ vi: "Đặt qua ứng dụng giao hàng (app)", en: "Delivery app (app)" },
		],
		fieldMapping: "purpose / channel",
		note: {
			vi: "Tách rõ mua tại quán và đặt qua app để không gộp lệch hành vi chi tiêu.",
			en: "Keep in-store visits separate from delivery-app orders.",
		},
	},
	{
		id: "q6",
		number: 6,
		question: {
			vi: "Lần mua gần nhất bạn trả bao nhiêu tiền/ly, và mức giá tối đa bạn sẵn lòng chi trả (WTP) cho 1 ly tại quán học tập yên tĩnh là bao nhiêu?",
			en: "How much did you spend per cup last time, and what is the maximum price you are willing to pay (WTP) at a quiet study café?",
		},
		answerType: {
			vi: "2 số tiền (VND)",
			en: "Two numeric amounts (VND)",
		},
		options: [
			{ vi: "Dưới 25.000đ", en: "Under 25,000 VND" },
			{ vi: "25.000–35.000đ", en: "25,000–35,000 VND" },
			{ vi: "35.000–45.000đ", en: "35,000–45,000 VND" },
			{
				vi: "Trên 45.000đ (ghi rõ số tiền)",
				en: "Over 45,000 VND (enter exact amount)",
			},
		],
		fieldMapping: "recentSpendVnd / willingnessToPayVnd",
		note: {
			vi: "Tách biệt rõ giữa chi tiêu thực tế gần nhất (recentSpendVnd) và mức sẵn lòng trả WTP (willingnessToPayVnd).",
			en: "Keep actual recent spend separate from stated willingness to pay (WTP).",
		},
	},
	{
		id: "q7",
		number: 7,
		question: {
			vi: "[Q4 chuẩn] Nếu chọn giữa quán cách 3 phút đi bộ giá 35.000đ và quán cách 10 phút đi bộ giá 25.000đ, bạn chọn bên nào?",
			en: "[Standard Q4] Between a 3-minute walk at 35,000 VND and a 10-minute walk at 25,000 VND, which would you choose?",
		},
		answerType: {
			vi: "Chọn 1",
			en: "Single choice",
		},
		options: [
			{
				vi: "Quán cách 3 phút · 35.000đ (near_35k)",
				en: "3-min walk · 35,000 VND (near_35k)",
			},
			{
				vi: "Quán cách 10 phút · 25.000đ (walk_25k)",
				en: "10-min walk · 25,000 VND (walk_25k)",
			},
			{ vi: "Không chọn bên nào (neither)", en: "Neither (neither)" },
		],
		fieldMapping: "tradeoffChoice",
		note: {
			vi: "Khớp 1:1 với 3 mã chuẩn của PriceTradeoffChoice trong ứng dụng.",
			en: "Matches the 3 exact PriceTradeoffChoice enum values in the app.",
		},
	},
	{
		id: "q8",
		number: 8,
		question: {
			vi: "Lý do chính khiến bạn chọn quán quen (hoặc lựa chọn ở câu 7) là gì?",
			en: "What is the main reason you choose your usual café (or your answer to question 7)?",
		},
		answerType: {
			vi: "Trả lời ngắn / chọn yếu tố chính",
			en: "Short answer / primary factor",
		},
		options: [
			{
				vi: "Yên tĩnh, dễ học/làm việc, đủ ổ cắm & Wi-Fi",
				en: "Quiet, study/work-friendly, outlets & Wi-Fi",
			},
			{
				vi: "Vị trí gần / tiện đường / dễ gửi xe",
				en: "Close / on the way / easy parking",
			},
			{
				vi: "Giá hợp lý / chất lượng đồ uống",
				en: "Fair price / drink quality",
			},
			{
				vi: "Không gian đẹp / đi cùng bạn bè",
				en: "Atmosphere / meetup with friends",
			},
		],
		fieldMapping: "tradeoffReason",
		note: {
			vi: "Không ghi tên riêng người trả lời; ghi súc tích để mã hóa định tính.",
			en: "No respondent names; keep concise for qualitative coding.",
		},
	},
];

/**
 * Formats the 8-question bilingual survey template as plain text ready to
 * paste directly into Google Forms.
 */
export function buildPrimarySurveyQuestionnaireText(
	locale: "vi" | "en",
): string {
	const vi = locale === "vi";
	const header = vi
		? [
				"BỘ 8 CÂU HỎI KHẢO SÁT SƠ CẤP MẪU — QUÁN CÀ PHÊ PHƯỜNG THUẬN HÓA, TP. HUẾ",
				"Lưu ý: Bộ câu hỏi mẫu dùng để thu thập dữ liệu thật (0 phiếu giả). Không ghi tên, SĐT, email hoặc GPS cá nhân.",
				"",
			]
		: [
				"SAMPLE 8-QUESTION PRIMARY SURVEY — THUẬN HÓA WARD CAFÉ, HUẾ CITY",
				"Note: Template for collecting real primary data (0 fabricated responses). Do not collect name, phone, email, or personal GPS.",
				"",
			];

	const body = PRIMARY_SURVEY_QUESTIONNAIRE.flatMap((q) => [
		`${q.number}. ${q.question[locale]}`,
		`   ${vi ? "Dạng trả lời" : "Type"}: ${q.answerType[locale]} | ${vi ? "Trường app" : "App field"}: ${q.fieldMapping}`,
		...q.options.map((opt) => `   - ${opt[locale]}`),
		`   ${vi ? "Ghi chú" : "Note"}: ${q.note[locale]}`,
		"",
	]);

	return [...header, ...body].join("\n").trimEnd();
}
