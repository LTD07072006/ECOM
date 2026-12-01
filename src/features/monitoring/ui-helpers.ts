import type { Locale } from "../../lib/i18n/locale";
import type { ParcelSearchCriteria } from "../parcels/types";

const kindLabels: Record<Locale, Record<string, string>> = {
	vi: { land: "Đất", factory: "Nhà xưởng", warehouse: "Kho" },
	en: { land: "Land", factory: "Factory", warehouse: "Warehouse" },
};
const statusLabels: Record<Locale, Record<string, string>> = {
	vi: {
		available: "Còn trống",
		reserved: "Đã giữ chỗ",
		leased: "Đã cho thuê",
		unknown: "Chưa rõ",
	},
	en: {
		available: "Available",
		reserved: "Reserved",
		leased: "Leased",
		unknown: "Unknown",
	},
};

export function describeCriteria(
	criteria: ParcelSearchCriteria,
	locale: Locale,
): string {
	const parts: string[] = [];
	if (criteria.provinceCodes?.length)
		parts.push(
			`${locale === "vi" ? "Tỉnh" : "Provinces"}: ${criteria.provinceCodes.join(", ")}`,
		);
	if (criteria.kinds?.length)
		parts.push(
			`${locale === "vi" ? "Loại" : "Type"}: ${criteria.kinds.map((kind) => kindLabels[locale][kind] ?? kind).join(", ")}`,
		);
	if (criteria.minAreaM2 !== undefined || criteria.maxAreaM2 !== undefined) {
		const numberLocale = locale === "vi" ? "vi-VN" : "en-US";
		const min = criteria.minAreaM2?.toLocaleString(numberLocale);
		const max = criteria.maxAreaM2?.toLocaleString(numberLocale);
		const area = min && max ? `${min}–${max}` : min ? `≥ ${min}` : `≤ ${max}`;
		parts.push(`${locale === "vi" ? "Diện tích" : "Area"}: ${area} m²`);
	}
	if (criteria.leaseStatuses?.length)
		parts.push(
			`${locale === "vi" ? "Tình trạng" : "Status"}: ${criteria.leaseStatuses.map((status) => statusLabels[locale][status] ?? status).join(", ")}`,
		);
	if (criteria.handoverBefore)
		parts.push(
			`${locale === "vi" ? "Bàn giao trước" : "Handover before"}: ${criteria.handoverBefore}`,
		);
	return parts.length
		? parts.join(" · ")
		: locale === "vi"
			? "Tất cả lô đất"
			: "All parcels";
}
