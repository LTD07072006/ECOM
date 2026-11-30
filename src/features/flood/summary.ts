import type { FloodScreening } from "./repository";

export type FloodVerdict = {
	level: "no_data" | "partial_data" | "low" | "medium" | "high";
	messageVi: string;
	messageEn: string;
};

const classLabels = {
	none: { vi: "chưa xác định", en: "no hazard class" },
	low: { vi: "ngập thấp", en: "low flooding" },
	medium: { vi: "ngập trung bình", en: "medium flooding" },
	high: { vi: "ngập cao", en: "high flooding" },
	very_high: { vi: "ngập rất cao", en: "very high flooding" },
} as const;

export function floodVerdict(s: FloodScreening): FloodVerdict {
	if (!s.covered) {
		return {
			level: "no_data",
			messageVi: "Vùng này thiếu dữ liệu ngập.",
			messageEn: "Flood data is unavailable for this area.",
		};
	}

	const found = classLabels[s.maxDepthClass];
	const partial = s.coveredShare < 0.95;
	const severeShare = s.shareByClass.high + s.shareByClass.very_high;
	const mediumOrWorseShare =
		s.shareByClass.medium + s.shareByClass.high + s.shareByClass.very_high;
	const level = partial
		? "partial_data"
		: severeShare >= 0.1
			? "high"
			: mediumOrWorseShare >= 0.1 || s.shareByClass.high > 0
				? "medium"
				: "low";

	return {
		level,
		messageVi: partial
			? `Dữ liệu bao phủ một phần; lớp tìm thấy: ${found.vi}.`
			: `Mức rủi ro ngập: ${found.vi}.`,
		messageEn: partial
			? `Data covers only part of the area; class found: ${found.en}.`
			: `Flood risk level: ${found.en}.`,
	};
}
