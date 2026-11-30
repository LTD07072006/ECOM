import { z } from "zod";
import { haversineKm } from "../../../../features/map/layers";
import {
	fetchTravelTimes,
	type TravelTarget,
} from "../../../../features/isochrone/provider";
import { loadInfrastructureNear } from "../../../../features/isochrone/repository";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

const querySchema = z.object({
	lat: z.coerce.number().finite().min(8).max(24),
	lng: z.coerce.number().finite().min(102).max(110),
	costing: z.enum(["truck", "auto"]).default("truck"),
});

// Nearest gateways per kind, by straight line, then timed on the road network.
const PER_KIND: Record<string, number> = { seaport: 3, icd: 3, airport: 2 };
const SEARCH_DEGREES = 4;

export function GET(request: Request) {
	return observeApi("search", request, async () => {
		const params = boundedQuery(request, "lat", "lng", "costing");
		if (!params) return error("Invalid freight query.", 400);
		const parsed = querySchema.safeParse({
			lat: params.get("lat") ?? undefined,
			lng: params.get("lng") ?? undefined,
			costing: params.get("costing") ?? undefined,
		});
		if (!parsed.success) return error("Invalid freight query.", 400);
		const { lat, lng, costing } = parsed.data;

		const pois = await loadInfrastructureNear([
			[lng - SEARCH_DEGREES, lat - SEARCH_DEGREES],
			[lng + SEARCH_DEGREES, lat + SEARCH_DEGREES],
		]);
		const targets: TravelTarget[] = Object.entries(PER_KIND).flatMap(
			([kind, limit]) =>
				pois
					.filter((p) => p.kind === kind)
					.map((p) => ({ ...p, d: haversineKm(lat, lng, p.lat, p.lng) }))
					.sort((a, b) => a.d - b.d)
					.slice(0, limit)
					.map(({ d: _d, ...p }) => p),
		);
		const result = await fetchTravelTimes({ lat, lng }, targets, costing);
		return json({
			data: {
				...result,
				notice:
					result.mode === "simulated"
						? "Thời gian mô phỏng theo khoảng cách đường chim bay × 1,3 và tốc độ trung bình; chưa theo mạng đường thực tế."
						: costing === "truck"
							? "Theo mạng đường (Valhalla), xe đầu kéo container 40 feet: cao 4,2 m, tổng tải 40 t."
							: "Theo mạng đường (Valhalla), xe con.",
			},
		});
	});
}
