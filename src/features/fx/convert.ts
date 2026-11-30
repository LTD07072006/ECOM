export type FxRate = {
	currency: string;
	vndPerUnit: number;
	exactPeriod?: boolean;
};

const FRACTION_DIGITS: Record<string, number> = { JPY: 0, KRW: 0, VND: 0 };

/** Convert a VND amount into each available currency. */
export function convertFromVnd(amountVnd: number, rates: FxRate[]) {
	return rates
		.filter((r) => r.vndPerUnit > 0 && Number.isFinite(amountVnd))
		.map((r) => ({
			currency: r.currency,
			amount: amountVnd / r.vndPerUnit,
			exactPeriod: r.exactPeriod ?? true,
		}));
}

/** "1,2 tỷ VND ≈ 46.729 USD · 7,4 triệu JPY" style line for display/export. */
export function formatMultiCurrency(
	amountVnd: number,
	rates: FxRate[],
	locale: "vi" | "en" = "vi",
): string {
	const tag = locale === "vi" ? "vi-VN" : "en-US";
	const parts = [
		`${new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(amountVnd)} VND`,
		...convertFromVnd(amountVnd, rates).map(
			(c) =>
				`${c.exactPeriod ? "≈" : "~"} ${new Intl.NumberFormat(tag, {
					maximumFractionDigits: FRACTION_DIGITS[c.currency] ?? 2,
				}).format(c.amount)} ${c.currency}`,
		),
	];
	return parts.join(" · ");
}

/** Calendar bounds of an indicator period label: "2024", "2024-Q3", "2024-07". */
export function periodBounds(
	label: string,
): { start: string; end: string } | null {
	const year = label.match(/^(\d{4})$/);
	if (year) return { start: `${year[1]}-01-01`, end: `${year[1]}-12-31` };
	const quarter = label.match(/^(\d{4})-Q([1-4])$/);
	if (quarter) {
		const q = Number(quarter[2]);
		const startMonth = (q - 1) * 3 + 1;
		const end = new Date(Date.UTC(Number(quarter[1]), startMonth + 2, 0));
		return {
			start: `${quarter[1]}-${String(startMonth).padStart(2, "0")}-01`,
			end: end.toISOString().slice(0, 10),
		};
	}
	const month = label.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
	if (month) {
		const end = new Date(Date.UTC(Number(month[1]), Number(month[2]), 0));
		return {
			start: `${month[1]}-${month[2]}-01`,
			end: end.toISOString().slice(0, 10),
		};
	}
	return null;
}

/** VND scale and per-unit suffix of an indicator unit, or null if not a VND amount. */
export function vndUnit(
	unit: string,
): { multiplier: number; suffix: string } | null {
	const m = unit
		.trim()
		.match(
			/^(?:(thousand|million|billion|nghìn|triệu|tỷ)\s+)?(?:VND|đồng)(\/.+)?$/i,
		);
	if (!m) return null;
	const scale: Record<string, number> = {
		thousand: 1e3,
		nghìn: 1e3,
		million: 1e6,
		triệu: 1e6,
		billion: 1e9,
		tỷ: 1e9,
	};
	return {
		multiplier: m[1] ? scale[m[1].toLowerCase()] : 1,
		suffix: m[2] ?? "",
	};
}

/** FX period label for an observation: whole calendar year → "YYYY", else "YYYY-MM". */
export function fxPeriodLabel(periodStart: string, periodEnd: string): string {
	const y = periodStart.slice(0, 4);
	return periodStart.endsWith("-01-01") && periodEnd === `${y}-12-31`
		? y
		: periodStart.slice(0, 7);
}
