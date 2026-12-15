"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import { convertFromVnd, type FxRate, fxPeriodLabel, vndUnit } from "./convert";

const cache = new Map<
	string,
	{ pending: Promise<FxRate[]>; expires: number }
>();
const retryDelay = 2000;

function loadRates(period: string) {
	const cached = cache.get(period);
	if (cached && cached.expires > Date.now()) return cached.pending;
	const pending = fetch(`/api/fx?period=${encodeURIComponent(period)}`, {
		signal: AbortSignal.timeout(8000),
	})
		.then(async (response) => {
			if (!response.ok) return [];
			const data = (await response.json()).data;
			if (
				!Array.isArray(data?.rates) ||
				(data.period && data.period !== period)
			)
				return [];
			return data.rates.filter(
				(rate: FxRate) =>
					typeof rate?.currency === "string" &&
					rate.currency.length === 3 &&
					Number.isFinite(rate.vndPerUnit) &&
					rate.vndPerUnit > 0,
			) as FxRate[];
		})
		.catch(() => [])
		.then((rates) => {
			if (rates.length)
				cache.set(period, { pending, expires: Date.now() + 3600000 });
			else cache.delete(period);
			return rates;
		});
	cache.set(period, { pending, expires: Infinity });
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
	const enabled = parsed !== null;
	const [result, setResult] = useState<{ period: string; rates: FxRate[] }>();
	const rates = result?.period === period ? result.rates : [];
	useEffect(() => {
		if (!enabled) return;
		let live = true;
		let timer: number | undefined;
		let failures = 0;
		async function refresh() {
			const rates = await loadRates(period);
			if (!live) return;
			setResult({ period, rates });
			if (!rates.length) {
				const delay = Math.min(60000, retryDelay * 2 ** failures++);
				timer = window.setTimeout(refresh, delay);
			}
		}
		void refresh();
		return () => {
			live = false;
			window.clearTimeout(timer);
		};
	}, [enabled, period]);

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
