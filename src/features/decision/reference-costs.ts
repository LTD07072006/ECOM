// Statutory reference values used by the TCO model. Each carries its legal
// source and effective date so the UI and memo can cite it.

export type WageRegion = "I" | "II" | "III" | "IV";

export const REGIONAL_MIN_WAGE = {
	values: {
		I: 5_310_000,
		II: 4_730_000,
		III: 4_140_000,
		IV: 3_700_000,
	} as Record<WageRegion, number>,
	unit: "VND/tháng",
	effectiveFrom: "2026-01-01",
	sourceVi: "Nghị định 293/2025/NĐ-CP về mức lương tối thiểu vùng",
	sourceEn: "Decree 293/2025/ND-CP on regional minimum wages",
};

/** Employer statutory contributions on gross salary: BHXH 17.5% + BHYT 3% + BHTN 1%. */
export const EMPLOYER_CONTRIBUTION_RATE = 0.215;

export type Voltage = "220kV+" | "35-220kV" | "1-35kV" | "<=1kV";
export type TouShares = { normal: number; offPeak: number; peak: number };

export const EVN_PRODUCTION_TARIFF = {
	values: {
		"220kV+": { normal: 1771, offPeak: 1101, peak: 3110 },
		"35-220kV": { normal: 1792, offPeak: 1123, peak: 3218 },
		"1-35kV": { normal: 1814, offPeak: 1166, peak: 3348 },
		"<=1kV": { normal: 1966, offPeak: 1274, peak: 3586 },
	} as Record<Voltage, Record<keyof TouShares, number>>,
	unit: "VND/kWh, chưa VAT",
	effectiveFrom: "2026-11-01",
	sourceVi:
		"Quyết định 2892/QĐ-BCT ngày 31/10/2026 của Bộ Công Thương về giá bán điện",
	sourceEn: "MOIT Decision 2892/QD-BCT of 31 Oct 2026 on electricity prices",
};

/** Assumed time-of-use mix for a two-shift factory; editable in the UI. */
export const DEFAULT_TOU_SHARES: TouShares = {
	normal: 0.6,
	offPeak: 0.25,
	peak: 0.15,
};

export function blendedTariff(
	voltage: Voltage,
	shares: TouShares = DEFAULT_TOU_SHARES,
) {
	const total = shares.normal + shares.offPeak + shares.peak;
	if (!(total > 0)) return null;
	const t = EVN_PRODUCTION_TARIFF.values[voltage];
	return (
		(t.normal * shares.normal +
			t.offPeak * shares.offPeak +
			t.peak * shares.peak) /
		total
	);
}

/** Pillar Two (Resolution 107/2023/QH15, Decree 236/2025/ND-CP; OECD GloBE). */
export const PILLAR_TWO = {
	minimumRate: 0.15,
	groupRevenueThresholdEur: 750_000_000,
	sourceVi:
		"Nghị quyết 107/2023/QH15 và Nghị định 236/2025/NĐ-CP (thuế TNDN bổ sung QDMTT); quy tắc GloBE của OECD",
	sourceEn:
		"Resolution 107/2023/QH15 and Decree 236/2025/ND-CP (QDMTT); OECD GloBE Model Rules",
};

/** GloBE Art. 9.2 transitional substance-based income exclusion rates. */
const SBIE_TRANSITION: Record<number, { payroll: number; tangible: number }> = {
	2024: { payroll: 0.098, tangible: 0.078 },
	2025: { payroll: 0.096, tangible: 0.076 },
	2026: { payroll: 0.094, tangible: 0.074 },
	2027: { payroll: 0.092, tangible: 0.072 },
	2028: { payroll: 0.09, tangible: 0.07 },
	2029: { payroll: 0.082, tangible: 0.066 },
	2030: { payroll: 0.074, tangible: 0.062 },
	2031: { payroll: 0.066, tangible: 0.058 },
	2032: { payroll: 0.058, tangible: 0.054 },
};

export function sbieRates(year: number) {
	if (year < 2024) return SBIE_TRANSITION[2024];
	return SBIE_TRANSITION[year] ?? { payroll: 0.05, tangible: 0.05 };
}

/** Standard Vietnamese CIT rate (Law on CIT 2025). */
export const STANDARD_CIT = 0.2;
