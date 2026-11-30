import "dotenv/config";
import { databasePool } from "./pool";
import { upsertRates } from "../features/fx/repository";
import { parseSbvRatesPage, SBV_RATES_URL } from "../features/fx/sbv-parser";

// Daily job: fetch the SBV rate page and store the central USD rate and the weekly
// customs cross rates. History accumulates one run at a time.
try {
	const response = await fetch(SBV_RATES_URL, {
		headers: { "user-agent": "Mozilla/5.0 (compatible; ecom-fx-importer)" },
		signal: AbortSignal.timeout(30_000),
	});
	if (!response.ok) throw new Error(`sbv_http_${response.status}`);
	const rates = parseSbvRatesPage(await response.text());
	if (!rates.some((r) => r.rateType === "sbv_central"))
		throw new Error("sbv_central_rate_not_found");
	const written = await upsertRates(rates);
	console.log(
		JSON.stringify({ event: "fx_import", parsed: rates.length, written }),
	);
} finally {
	await databasePool().end();
}
