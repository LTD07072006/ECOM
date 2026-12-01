import type { LeaseStatus, ParcelKind } from "./types";

export type ParcelQueryFilters = {
	province?: string | string[];
	provinceCode?: string;
	provinceCodes?: string[];
	kind?: "" | ParcelKind | ParcelKind[];
	kinds?: ParcelKind[];
	minArea?: string | number;
	minAreaM2?: string | number;
	maxArea?: string | number;
	maxAreaM2?: string | number;
	status?: "" | LeaseStatus | LeaseStatus[];
	leaseStatus?: LeaseStatus | LeaseStatus[];
	leaseStatuses?: LeaseStatus[];
	handoverBefore?: string;
};

function values(value: string | string[] | undefined): string[] {
	if (value === undefined) return [];
	return (Array.isArray(value) ? value : [value]).filter(
		(item) => item.trim() !== "",
	);
}

function setParam(
	params: URLSearchParams,
	key: string,
	value: string | number | undefined,
) {
	if (value !== undefined && String(value).trim() !== "") {
		params.set(key, String(value).trim());
	}
}

/** Build the public parcels endpoint query without a leading question mark. */
export function buildParcelQuery(filters: ParcelQueryFilters): string {
	const params = new URLSearchParams();
	const provinces = values(
		filters.province ?? filters.provinceCodes ?? filters.provinceCode,
	);
	const kinds = values(filters.kind ?? filters.kinds);
	const statuses = values(
		filters.status ?? filters.leaseStatuses ?? filters.leaseStatus,
	);
	if (provinces.length) params.set("province", provinces.join(","));
	if (kinds.length) params.set("kind", kinds.join(","));
	setParam(params, "minArea", filters.minArea ?? filters.minAreaM2);
	setParam(params, "maxArea", filters.maxArea ?? filters.maxAreaM2);
	if (statuses.length) params.set("status", statuses.join(","));
	setParam(params, "handoverBefore", filters.handoverBefore);
	return params.toString();
}

const statusLabels: Record<LeaseStatus, { vi: string; en: string }> = {
	available: { vi: "Còn trống", en: "Available" },
	reserved: { vi: "Đã giữ chỗ", en: "Reserved" },
	leased: { vi: "Đã cho thuê", en: "Leased" },
	unknown: { vi: "Chưa rõ", en: "Unknown" },
};

export function leaseStatusLabel(status: LeaseStatus, locale: "vi" | "en") {
	return statusLabels[status][locale];
}

export function formatArea(m2: number, locale: "vi" | "en"): string {
	return `${new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US").format(m2)} m²`;
}
