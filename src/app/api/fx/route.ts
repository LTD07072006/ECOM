import { z } from "zod";
import { periodBounds } from "../../../features/fx/convert";
import {
	DISPLAY_CURRENCIES,
	ratesForPeriod,
} from "../../../features/fx/repository";
import { boundedQuery, observeApi } from "../../../lib/api-operations";
import { error, json } from "../../../lib/http";

export const dynamic = "force-dynamic";

const currencySchema = z.enum(DISPLAY_CURRENCIES);

// GET /api/fx?period=2024 | 2024-Q3 | 2024-07 [&currency=USD,JPY]
export function GET(request: Request) {
	return observeApi("search", request, async () => {
		const params = boundedQuery(request, "period", "currency");
		if (!params) return error("Invalid FX query.", 400);
		const bounds = periodBounds(params.get("period") ?? "");
		if (!bounds) return error("Period must be YYYY, YYYY-Qn or YYYY-MM.", 400);
		const requested = (params.get("currency") ?? DISPLAY_CURRENCIES.join(","))
			.split(",")
			.filter(Boolean);
		const currencies = z
			.array(currencySchema)
			.min(1)
			.max(4)
			.safeParse(requested);
		if (!currencies.success) return error("Unsupported currency.", 400);
		const rates = await ratesForPeriod(
			bounds.start,
			bounds.end,
			currencies.data,
		);
		const response = json({
			data: {
				period: params.get("period"),
				...bounds,
				rates,
				source:
					"Ngân hàng Nhà nước Việt Nam: tỷ giá trung tâm (USD) và tỷ giá tính chéo tính thuế (ngoại tệ khác).",
			},
		});
		response.headers.set("Cache-Control", "public, max-age=3600");
		return response;
	});
}
