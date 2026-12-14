import airports from "../../../data/communes/airports.json";
import profiles from "../../../data/communes/profiles.json";
import type { ProvinceDistrictProfile } from "../map/province-districts";

import { publicIndicators } from "./public-indicators";

type Row = {
	differs?: boolean;
	population: number;
	areaKm2: number;
	longitude: number;
	latitude: number;
	airport: string;
	km: number;
	points?: string[];
	sourceCode?: string;
	airportInside?: string;
};
const rows: Record<string, Record<string, Row>> = profiles;
const air: Record<string, (string | number)[]> = airports;

// The published lookup and the administrative release have different IDs.
// Never join by the display name, row order, or a nearby province.
export function withCommuneReference(
	unit: ProvinceDistrictProfile,
): ProvinceDistrictProfile {
	const row = rows[unit.provinceCode]?.[unit.code];
	if (unit.scope !== "current" || !row) return unit;
	const {
		population,
		areaKm2,
		longitude,
		latitude,
		km,
		airport,
		airportInside,
	} = row;
	const name = air[airport]?.[2];
	const airportName = typeof name === "string" && name ? name : null;
	const insideName = airportInside ? air[airportInside]?.[2] : undefined;
	const isCauGiay = unit.code === "00166";
	const facts = publicIndicators(unit.provinceCode, unit.code);
	const baseRole = isCauGiay
		? {
				vi: "Giáo dục, nghiên cứu, công nghệ thông tin và thương mại dịch vụ.",
				en: "Education, research, IT, commerce and services.",
			}
		: insideName
			? {
					vi: `Hạ tầng hàng không · ${insideName}`,
					en: `Aviation infrastructure · ${insideName}`,
				}
			: null;
	const economicRole = facts.labels.length
		? {
				vi: [baseRole?.vi, ...facts.labels.map((x) => x[0])]
					.filter(Boolean)
					.join(" · "),
				en: [baseRole?.en, ...facts.labels.map((x) => x[1])]
					.filter(Boolean)
					.join(" · "),
			}
		: baseRole;
	const roadVi = isCauGiay
		? "Phạm Hùng, Tôn Thất Thuyết, Cầu Giấy, Xuân Thủy. "
		: "";
	const roadEn = isCauGiay
		? "Phạm Hùng, Tôn Thất Thuyết, Cầu Giấy and Xuân Thủy. "
		: "";
	return {
		...unit,
		latitude,
		longitude,
		economicRole,
		reference: {
			sources: facts.sources,
			demandNote: facts.demand,
			areaKm2,
			airport,
			airportName,
			distanceKm: km,
			differs: row.differs,
			sourceCode: row.sourceCode ?? unit.code,
			points: row.points ?? [],
			airportInside: insideName ? airportInside : undefined,
		},
		demographics: {
			...unit.demographics,
			urbanization: facts.share,
			population,
			density:
				areaKm2 > 0 && Number.isFinite(areaKm2)
					? Math.round(population / areaKm2)
					: null,
			dataQuality: "supported",
			sourceNote: {
				vi: "Hồ sơ sắp xếp 2025. Mật độ tính từ dân số chia cho diện tích tự nhiên, làm tròn đến người/km².",
				en: "2025 reorganisation records. Density is population divided by land area, rounded to people/km².",
			},
		},
		realEstateAndUtilities: {
			rent: facts.rent,
			connections:
				airportName && Number.isFinite(km)
					? {
							vi: `${roadVi}${airportName} · khoảng ${km.toLocaleString("vi-VN")} km đường thẳng`,
							en: `${roadEn}${airportName} · about ${km.toLocaleString("en-US")} km in a straight line`,
						}
					: isCauGiay
						? { vi: roadVi.trim(), en: roadEn.trim() }
						: null,
		},
	};
}
