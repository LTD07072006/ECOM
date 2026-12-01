"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import { convertFromVnd, type FxRate, fxPeriodLabel, vndUnit } from "./convert";

const cache = new Map<string, Promise<FxRate[]>>();

function loadRates(period: string) {
	let pending = cache.get(period);
	if (!pending) {
		pending = fetch(`/api/fx?period=${encodeURIComponent(period)}`)
			.then((r) => (r.ok ? r.json() : { data: { rates: [] } }))
			.then((b) => (b.data?.rates ?? []) as FxRate[])
			.catch(() => []);
		cache.set(period, pending);
	}
	return pending;
}

/** "≈ 4.150 USD · 637.000 JPY …" under a VND figure, using SBV rates for its period. */
export function FxEquivalent({
	value,
	unit,
	periodStart,
	periodEnd,
}: {
	value: number;
	unit: string;
	periodStart: string;
	periodEnd: string;
}) {
	const locale = useLocale();
	const parsed = vndUnit(unit);
	const period = fxPeriodLabel(periodStart, periodEnd);
	const [rates, setRates] = useState<FxRate[]>([]);

	useEffect(() => {
		if (!parsed) return;
		let live = true;
		void loadRates(period).then((r) => live && setRates(r));
		return () => {
			live = false;
		};
	}, [parsed, period]);

	if (!parsed || rates.length === 0) return null;
	const tag = locale === "vi" ? "vi-VN" : "en-US";
	const order = ["USD", "JPY", "KRW", "EUR"];
	const converted = convertFromVnd(value * parsed.multiplier, rates).sort(
		(a, b) => order.indexOf(a.currency) - order.indexOf(b.currency),
	);
	const approximate = converted.some((c) => !c.exactPeriod);
	return (
		<p className="fx-equivalent">
			{converted
				.map(
					(c) =>
						`≈ ${new Intl.NumberFormat(tag, {
							maximumFractionDigits: c.amount >= 100 ? 0 : 2,
						}).format(c.amount)} ${c.currency}${parsed.suffix}`,
				)
				.join(" · ")}
			<small>
				{" "}
				{locale === "vi"
					? approximate
						? "(tỷ giá NHNN gần nhất, chưa đúng kỳ số liệu)"
						: "(tỷ giá NHNN bình quân cùng kỳ)"
					: approximate
						? "(nearest SBV rate, not the data period)"
						: "(SBV average rate for the same period)"}
			</small>
		</p>
	);
}
