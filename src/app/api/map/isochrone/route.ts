import { z } from "zod";
import { requireProjectAccess } from "../../../../features/projects/access";
import { listReferencePoints } from "../../../../features/projects/repository";
import {
	bandBounds,
	countWithinBands,
	type IsochroneResult,
} from "../../../../features/isochrone/model";
import { fetchIsochrones } from "../../../../features/isochrone/provider";
import { loadInfrastructureNear } from "../../../../features/isochrone/repository";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const querySchema = z.object({
	lat: z.coerce.number().finite().min(8).max(24),
	lng: z.coerce.number().finite().min(102).max(110),
});

type CountRow = { minutes: number; count: number };
type InfrastructureCount = CountRow & { byKind: Record<string, number> };

function countByKind(
	result: IsochroneResult,
	points: { lat: number; lng: number; kind: string }[],
) {
	return countWithinBands(result.bands, points).map(
		(row): InfrastructureCount => {
			const byKind: Record<string, number> = {};
			for (const point of row.items)
				byKind[point.kind] = (byKind[point.kind] ?? 0) + 1;
			return { minutes: row.minutes, count: row.count, byKind };
		},
	);
}

function countReferences(
	result: IsochroneResult,
	points: { lat: number; lng: number }[],
): CountRow[] {
	return countWithinBands(result.bands, points).map(({ minutes, count }) => ({
		minutes,
		count,
	}));
}

export function GET(request: Request) {
	const hasProject =
		new URL(request.url).searchParams.get("projectId") !== null;
	return observeApi(
		hasProject ? "internal" : "search",
		request,
		async () => {
			const params = boundedQuery(request, "lat", "lng", "projectId");
			if (!params) return error("Invalid isochrone parameters.", 400);
			const parsed = querySchema.safeParse({
				lat: params.get("lat") ?? undefined,
				lng: params.get("lng") ?? undefined,
			});
			if (!parsed.success) return error("Invalid isochrone coordinates.", 400);

			const projectId = params.get("projectId");
			if (projectId !== null) {
				const validProjectId = uuidSchema.safeParse(projectId);
				if (!validProjectId.success) return error("Invalid project id.", 400);
				const access = await requireProjectAccess(
					request,
					validProjectId.data,
					"view",
				);
				if (!access.ok) return error(access.message, access.status);
			}

			const origin = parsed.data;
			const isochrone = await fetchIsochrones(origin);
			const infrastructure = await loadInfrastructureNear(
				bandBounds(isochrone.bands),
			);
			const counts: {
				infrastructure: InfrastructureCount[];
				competitors?: CountRow[];
				ownStores?: CountRow[];
				pointsOfSale?: CountRow[];
			} = {
				infrastructure: countByKind(isochrone, infrastructure),
			};

			if (projectId !== null) {
				const referencePoints = await listReferencePoints(projectId);
				counts.competitors = countReferences(
					isochrone,
					referencePoints.filter((point) => point.kind === "competitor"),
				);
				counts.ownStores = countReferences(
					isochrone,
					referencePoints.filter((point) => point.kind === "own_store"),
				);
				counts.pointsOfSale = countReferences(
					isochrone,
					referencePoints.filter((point) => point.kind === "point_of_sale"),
				);
			}

			return json({
				data: {
					...isochrone,
					counts,
					notice:
						isochrone.mode === "simulated"
							? "Vùng mô phỏng theo tốc độ trung bình, chưa theo mạng đường thực tế"
							: "Theo mạng đường (Valhalla)",
				},
			});
		},
		hasProject,
	);
}
