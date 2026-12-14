import type { StatisticalLayer } from "./layers";
import data2026 from "./provincial-2026.json";

const { grdpGrowthH1, populationProjection } = data2026;

const sourceCodes = {
	POP_AVG: "NSO_POP_PROJECTION",
	GRDP_GROWTH: "NIEF_GRDP_H1",
} as const;
export function isProvincial2026Id(value: string) {
	return Object.values(sourceCodes).some((code) => value === `${code}-2026`);
}

// Join by administrative code, since database and local-demo UUIDs differ.
// NSO tables B.1–B.34, Chung / Tổng số, 2026. NIEF groups (1)–(3), H1 YoY.
export function timelineLayers(
	layers: readonly StatisticalLayer[],
	provinces: readonly { id: string; code: string }[],
	vi: boolean,
): readonly StatisticalLayer[] {
	const result = [...layers];
	for (const indicator of ["POP_AVG", "GRDP_GROWTH"] as const) {
		const base = layers.find(
			(l) => l.indicator === indicator && l.period.startsWith("2025"),
		);
		if (
			!base ||
			layers.some(
				(l) => l.indicator === indicator && l.period.startsWith("2026"),
			)
		)
			continue;
		const pop = indicator === "POP_AVG";
		const data: Record<string, number> = pop
			? populationProjection
			: grdpGrowthH1;
		const values = Object.fromEntries(
			provinces.map((p) => [p.id, data[p.code] ?? null]),
		);
		if (!Object.values(values).some((v) => v != null)) continue;
		const code = sourceCodes[indicator];
		const publisher = pop
			? "Cục Thống kê"
			: "Viện Chiến lược và Chính sách kinh tế – tài chính, Bộ Tài chính";
		const title = pop
			? "Dự báo dân số Việt Nam giai đoạn 2024–2074"
			: "Bức tranh tăng trưởng của các địa phương trong 6 tháng đầu năm 2026";
		const updatedAt = pop ? "2025-12-23" : "2026-08-07";
		const method = pop
			? vi
				? "Phương án mức sinh trung bình, biểu B.1–B.34."
				: "Medium fertility scenario, tables B.1–B.34."
			: vi
				? "So với 6 tháng đầu năm 2025."
				: "Year-on-year growth relative to H1 2025.";
		const limitations = pop
			? vi
				? "Dự báo tại ngày 01/07, không phải dân số trung bình năm."
				: "Mid-year projection, not an annual average."
			: vi
				? "Chỉ tính 6 tháng đầu năm."
				: "First six months only.";
		result.push({
			id: `${code}-2026`,
			indicator,
			geographyVersion: base.geographyVersion,
			periodKind: pop ? "projection" : "half-year",
			label: pop ? (vi ? "Dân số" : "Population") : "GRDP growth",
			definition: method,
			method,
			limitations,
			values,
			unit: pop ? "people" : "%",
			scope: pop ? "projected_population" : "real_grdp_year_over_year",
			period: pop
				? vi
					? "01/07/2026"
					: "1 July 2026"
				: vi
					? "6 tháng đầu năm 2026"
					: "H1 2026",
			periodStart: pop ? "2026-07-01" : "2026-01-01",
			periodEnd: pop ? "2026-07-01" : "2026-06-30",
			dataset: {
				code,
				version: pop ? "2026 · B.1–B.34" : "2026 H1",
				owner: publisher,
				dataAsOf: updatedAt,
				reviewedAt: "2026-12-13",
				reviewDueAt: "2027-01-01",
				freshness: "current",
				publicationStatus: "published",
				source: {
					id: code,
					publisher,
					title,
					updatedAt,
					access: "public",
					status: "active",
					citation: title,
					license: vi
						? "Xem điều khoản của nguồn công bố."
						: "See publisher terms.",
					url: pop
						? "https://www.nso.gov.vn/wp-content/uploads/2025/12/Bao-cao-du-bao-dan-so-vn_final-2.pdf#page=139"
						: "https://nief.mof.gov.vn/nghien-cuu-trao-doi/buc-tranh-tang-truong-cua-cac-dia-phuong-trong-6-thang-dau-nam-2026-12979.html",
				},
			},
		});
	}
	return result;
}
