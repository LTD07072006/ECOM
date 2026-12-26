/**
 * Huế market metrics — the one place the published figures are defined.
 *
 * The matrix under the map, the Customers tables, the Atlas labels and the AI
 * grounding all read a figure from here, so a hospital counted as a "service
 * point" in one block cannot become a "competitor" in another:
 *
 * - `poi` is every row of the POI file, named or not, not a business count;
 * - `sample` is the analytical sample (762 Overture rows + 10 OSM rows of
 *   18/11/2026 and 03/12/2026, including 38 VietQR/GDT-verified active businesses;
 *   179 rows under review are left out: 9 OSM, 170 Overture);
 * - `sector` is a competitor of the four market categories in
 *   `market-categories.ts` — cafés, restaurants, hotels and tourism, where
 *   tourism carries museums and landmarks too;
 * - `support` is a complement, the education, lodging and tourism POI groups.
 *
 * Two rules hold everywhere: a missing layer is `null`, never a measured zero,
 * and no point is a registered business or a legal entity.
 *
 * Pure module: no React, no DOM, no network, safe to unit test.
 */
import { populationProvenance } from "./legal-subset";
import type { Locale } from "../../lib/i18n/locale";
import { type Industry, matchesIndustry } from "./competition";
import { marketCategoryOf } from "./market-categories";
import type { Data } from "./model";
import { poiGroup, pointProperties } from "./points";

export type MatrixMetricId = "poi" | "sample" | "sector" | "support";

/** The switch order on the deck, POI first as the widest count. */
export const matrixMetricIds: readonly MatrixMetricId[] = [
	"poi",
	"sample",
	"sector",
	"support",
];

export type MatrixMetric = {
	id: MatrixMetricId;
	label: Record<Locale, string>;
	/** The vertical axis title, so the switch always renames its own axis. */
	axis: Record<Locale, string>;
	/** What one recorded row is; the same sentence the AI receives. */
	definition: Record<Locale, string>;
};

export const matrixMetrics: readonly MatrixMetric[] = [
	{
		id: "poi",
		label: { vi: "POI", en: "POI" },
		axis: { vi: "POI trên 10.000 dân", en: "POI per 10,000 residents" },
		definition: {
			vi: "Mọi dòng trong tệp POI, kể cả điểm không tên; đây là vị trí nguồn ghi nhận, không phải cơ sở đang mở.",
			en: "Every row of the POI file, unnamed points included; a position the source records, not a business open today.",
		},
	},
	{
		id: "sample",
		label: { vi: "Cơ sở mẫu", en: "Sample sites" },
		axis: {
			vi: "Cơ sở mẫu trên 10.000 dân",
			en: "Sample sites per 10,000 residents",
		},
		definition: {
			vi: "Cơ sở thuộc mẫu gồm 762 dòng Overture và 10 dòng OSM (trong đó 38 DN đã xác minh MST qua VietQR/GDT); 179 dòng chờ rà soát (9 OSM, 170 Overture) không tính và các điểm chưa xác minh không đại diện pháp nhân.",
			en: "Sample establishments covering 762 Overture rows and 10 OSM rows (including 38 VietQR/GDT-verified active businesses); 179 rows under review (9 OSM, 170 Overture) are excluded and unverified rows are not legal entities.",
		},
	},
	{
		id: "sector",
		label: { vi: "Điểm cùng ngành", en: "Sector competitors" },
		axis: {
			vi: "Điểm cùng ngành trên 10.000 dân",
			en: "Sector competitors per 10,000 residents",
		},
		definition: {
			vi: "POI cùng ngành đã chọn, gồm cả điểm không tên.",
			en: "All POIs in the selected sector, including unnamed points.",
		},
	},
	{
		id: "support",
		label: { vi: "Dịch vụ hỗ trợ", en: "Support services" },
		axis: {
			vi: "Điểm dịch vụ hỗ trợ trên 10.000 dân",
			en: "Support services per 10,000 residents",
		},
		definition: {
			vi: "Giáo dục, lưu trú và du lịch (kể cả bảo tàng), loại điểm cùng ngành.",
			en: "Education, lodging and tourism (including museums), excluding sector competitors.",
		},
	},
];

export function matrixMetric(id: string): MatrixMetric {
	return matrixMetrics.find((metric) => metric.id === id) ?? matrixMetrics[0];
}

/** Which published collection a metric counts. */
export function matrixLayerOf(id: MatrixMetricId): "pois" | "companies" {
	return id === "sample" ? "companies" : "pois";
}

/** Whether one row belongs to the metric; a review row is never a sample site. */
export function matrixMetricCountOf(
	id: MatrixMetricId,
	feature: GeoJSON.Feature,
	industry: Industry = "cafe",
): boolean {
	const props = pointProperties(feature);
	switch (id) {
		case "sample":
			return props.sample !== false;
		case "sector":
			return matchesIndustry(feature, industry);
		case "support":
			return (
				!matchesIndustry(feature, industry) &&
				(marketCategoryOf(props.kind) === "tourism" ||
					["education", "lodging"].includes(poiGroup(props.kind)))
			);
		case "poi":
			return true;
	}
}

/**
 * The rows of one metric, or `null` when its layer never loaded — the difference
 * between "no such point here" and "nothing was published".
 */
export function matrixRows(
	data: Data,
	id: MatrixMetricId,
	industry: Industry = "cafe",
): GeoJSON.Feature[] | null {
	const collection =
		matrixLayerOf(id) === "companies" ? data.companies : data.pois;
	if (!collection) return null;
	return collection.features.filter((feature) =>
		matrixMetricCountOf(id, feature, industry),
	);
}

export type SharedDefinitions = {
	poi: string;
	sample: string;
	legalEntity: string;
	tourism: string;
	coverage: string;
	population: string;
	screening: string;
};

/**
 * The fixed honesty statements the labels and the AI grounding quote verbatim.
 * They carry no figure of their own: every number still comes from the files.
 */
export const sharedDefinitions: Record<Locale, SharedDefinitions> = {
	vi: {
		poi: "POI là vị trí nguồn ghi nhận, không phải cơ sở đang kinh doanh: không suy ra quy mô, doanh thu hay lưu lượng.",
		sample:
			"Cơ sở kinh doanh là mẫu phân tích gồm cơ sở thuộc mẫu (chưa xác minh) từ Overture và OSM; hai dòng OSM chờ rà soát bị loại.",
		legalEntity:
			"Không điểm nào là pháp nhân: tệp không có mã số thuế, loại hình pháp lý hay ngày thành lập, nên không cộng thành số doanh nghiệp đăng ký.",
		tourism:
			"Du lịch đếm theo phân loại thị trường — nhóm POI du lịch cộng bảo tàng và di tích — nên số lớn hơn nhóm POI du lịch thuần; đối thủ dùng phân loại này, biểu đồ cơ cấu dùng nhóm thuần.",
		coverage:
			"Độ phủ dữ liệu không phải độ tin cậy: một nhóm không có điểm là lỗ hổng của ảnh chụp, không phải bằng chứng nơi đó không có dịch vụ.",
		population: `Dân số niên giám 2025 (${populationProvenance.yearbook.people.toLocaleString("vi-VN")} người) và quy mô dân số hồ sơ sắp xếp 2025 (${populationProvenance.arrangement.people.toLocaleString("vi-VN")} người) khác khái niệm; không quy đổi, không trộn hai số trong cùng một phép chia.`,
		screening:
			"Ma trận là sàng lọc trung tính theo số điểm ghi nhận trên 10.000 dân, không phải dự báo nhu cầu hay lợi nhuận; đơn vị thiếu lớp dữ liệu không được vẽ thay cho số 0.",
	},
	en: {
		poi: "A POI is a position the source records, not a business trading today: it implies no scale, revenue or footfall.",
		sample:
			"Business sites are sample establishments (unverified) from Overture and OSM; the two OSM rows under review are excluded.",
		legalEntity:
			"No point is a legal entity: the file carries no tax code, legal form or founding date, so the points are never added up into registered businesses.",
		tourism:
			"Tourism counts through the market category — the tourism POI group plus museums and landmarks — so it is larger than the plain tourism group; competitors use this category, the structure chart uses the group.",
		coverage:
			"Data coverage is not confidence: a group with no point is a gap in the snapshot, not proof the place has no such service.",
		population: `Yearbook population 2025 (${populationProvenance.yearbook.people.toLocaleString("en-US")} people) and the 2025 reorganisation population size (${populationProvenance.arrangement.people.toLocaleString("en-US")} people) are different concepts; never convert one into the other or mix them in one division.`,
		screening:
			"The matrix is a neutral screen on recorded points per 10,000 residents, not a demand or profit forecast; a unit whose layer is missing is not drawn as a zero.",
	},
};

export function sharedDefinition(key: keyof SharedDefinitions, locale: Locale) {
	return sharedDefinitions[locale][key];
}
