export const SBV_RATES_URL = "https://www.sbv.gov.vn/vi/t%E1%BB%B7-gi%C3%A1";

export type SbvRate = {
	rateType: "sbv_central" | "sbv_tax_cross";
	currency: string;
	vndPerUnit: number;
	validFrom: string;
	validTo: string;
	documentNo: string | null;
};

const NAMED_ENTITIES: Record<string, string> = {
	amp: "&",
	nbsp: " ",
	lt: "<",
	gt: ">",
	quot: '"',
};

export function pageText(html: string): string {
	return html
		.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
		.replace(/&([a-z]+);/gi, (m, n) => NAMED_ENTITIES[n.toLowerCase()] ?? m)
		.replace(/\s+/g, " ")
		.normalize("NFC");
}

/** "25.682" or "28.103,10" (vi-VN) → number. */
export function viNumber(value: string): number {
	return Number(value.replace(/\./g, "").replace(",", "."));
}

function isoDate(dmy: string): string {
	const [d, m, y] = dmy.split("/");
	return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/**
 * Parse the SBV exchange-rate page: the USD central rate (one day) and the
 * weekly cross rates used for customs valuation (EUR, JPY, KRW, CNY, ...).
 */
export function parseSbvRatesPage(html: string): SbvRate[] {
	const text = pageText(html);
	const rates: SbvRate[] = [];

	const central = text.match(
		/áp dụng cho ngày (\d{1,2}\/\d{1,2}\/\d{4}) như sau: Tỷ giá trung tâm Tỷ giá 1 Đô la Mỹ = ([\d.]+) VND.*?Số văn bản ([^ ]+)/,
	);
	if (central) {
		const day = isoDate(central[1]);
		rates.push({
			rateType: "sbv_central",
			currency: "USD",
			vndPerUnit: viNumber(central[2]),
			validFrom: day,
			validTo: day,
			documentNo: central[3],
		});
	}

	const cross = text.match(
		/có hiệu lực kể từ ngày (\d{1,2}\/\d{1,2}\/\d{4}) ?đến ?(\d{1,2}\/\d{1,2}\/\d{4}) STT Ngoại tệ Tên ngoại tệ Tỷ giá (.*?)(?: Tỷ giá| Lãi suất|$)/,
	);
	if (cross) {
		const validFrom = isoDate(cross[1]);
		const validTo = isoDate(cross[2]);
		for (const m of cross[3].matchAll(
			/\d+ ([A-Z]{3}) [^\d]*?([\d.]+,\d+|[\d.]+)(?= |$)/g,
		)) {
			const value = viNumber(m[2]);
			if (Number.isFinite(value) && value > 0)
				rates.push({
					rateType: "sbv_tax_cross",
					currency: m[1],
					vndPerUnit: value,
					validFrom,
					validTo,
					documentNo: null,
				});
		}
	}
	return rates;
}
