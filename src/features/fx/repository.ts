import { databasePool } from "../../db/pool";
import { SBV_RATES_URL, type SbvRate } from "./sbv-parser";

export const DISPLAY_CURRENCIES = ["USD", "JPY", "KRW", "EUR"] as const;
export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number];

export type PeriodRate = {
	currency: string;
	vndPerUnit: number;
	observations: number;
	firstDate: string;
	lastDate: string;
	rateType: "sbv_central" | "sbv_tax_cross";
	exactPeriod: boolean;
	sourceUrl: string;
};

export async function upsertRates(rates: SbvRate[], sourceUrl = SBV_RATES_URL) {
	if (rates.length === 0) return 0;
	const sql = databasePool();
	let written = 0;
	await sql.begin(async (tx) => {
		for (const r of rates) {
			const rows = await tx`
				insert into market_entry.fx_reference_rates
					(rate_type, currency, vnd_per_unit, valid_from, valid_to, document_no, source_url)
				values (${r.rateType}, ${r.currency}, ${r.vndPerUnit}, ${r.validFrom}, ${r.validTo}, ${r.documentNo}, ${sourceUrl})
				on conflict (rate_type, currency, valid_from) do update set
					vnd_per_unit = excluded.vnd_per_unit,
					valid_to = excluded.valid_to,
					document_no = excluded.document_no,
					retrieved_at = now()
				returning 1`;
			written += rows.length;
		}
	});
	return written;
}

/**
 * Average reference rate over an indicator's period. USD uses the SBV central
 * rate; other currencies use the SBV customs cross rate. When no rate falls in
 * the period, the nearest earlier/later rate is used and exactPeriod=false.
 */
export async function ratesForPeriod(
	periodStart: string,
	periodEnd: string,
	currencies: readonly string[] = DISPLAY_CURRENCIES,
): Promise<PeriodRate[]> {
	const sql = databasePool();
	const rows = await sql<
		{
			currency: string;
			vnd_per_unit: string;
			observations: number;
			first_date: string;
			last_date: string;
			rate_type: PeriodRate["rateType"];
			exact_period: boolean;
			source_url: string;
		}[]
	>`
		with wanted as (
			select c as currency, case when c = 'USD' then 'sbv_central' else 'sbv_tax_cross' end as rate_type
			from unnest(${currencies as string[]}::text[]) c
		), in_period as (
			select r.currency, avg(r.vnd_per_unit) as vnd_per_unit, count(*)::int as observations,
				min(r.valid_from)::text as first_date, max(r.valid_to)::text as last_date,
				r.rate_type, true as exact_period, max(r.source_url) as source_url
			from market_entry.fx_reference_rates r join wanted w using (currency, rate_type)
			where r.valid_from <= ${periodEnd}::date and r.valid_to >= ${periodStart}::date
			group by r.currency, r.rate_type
		), nearest as (
			select distinct on (r.currency) r.currency, r.vnd_per_unit, 1 as observations,
				r.valid_from::text as first_date, r.valid_to::text as last_date,
				r.rate_type, false as exact_period, r.source_url
			from market_entry.fx_reference_rates r join wanted w using (currency, rate_type)
			where r.currency not in (select currency from in_period)
			order by r.currency, abs(r.valid_from - ${periodStart}::date)
		)
		select * from in_period union all select * from nearest order by currency`;
	return rows.map((r) => ({
		currency: r.currency,
		vndPerUnit: Number(r.vnd_per_unit),
		observations: r.observations,
		firstDate: r.first_date,
		lastDate: r.last_date,
		rateType: r.rate_type,
		exactPeriod: r.exact_period,
		sourceUrl: r.source_url,
	}));
}
