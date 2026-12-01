import { z } from "zod";
import { requireProjectAccess } from "../../../../../features/projects/access";
import {
	listReferencePoints,
	getCandidate,
} from "../../../../../features/projects/repository";
import { haversineKm } from "../../../../../features/map/layers";
import { fetchIsochrones } from "../../../../../features/isochrone/provider";
import {
	overlapMode,
	summarizeOverlap,
	OVERLAP_NOTICE_VI,
} from "../../../../../features/overlap/model";
import { computeOverlapExact } from "../../../../../features/overlap/repository";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const MAX_REFERENCE_POINTS = 60;
const MAX_DISTANCE_KM = 60;
const ISOCHRONE_CONCURRENCY = 5;

type PointWithDistance = Awaited<
	ReturnType<typeof listReferencePoints>
>[number] & {
	distanceKm: number;
};

async function fetchWithConcurrency<T>(
	items: T[],
	worker: (item: T) => Promise<void>,
	limit: number,
) {
	let next = 0;
	const workers = Array.from(
		{ length: Math.min(limit, items.length) },
		async () => {
			for (;;) {
				const index = next++;
				if (index >= items.length) return;
				await worker(items[index]);
			}
		},
	);
	await Promise.all(workers);
}

async function projectIdFrom(
	params: Promise<{ projectId: string }>,
): Promise<string | null> {
	const value = (await params).projectId;
	const parsed = uuidSchema.safeParse(value);
	return parsed.success ? parsed.data : null;
}

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = await projectIdFrom(params);
			if (!id) return error("Invalid project id.", 400);

			const query = boundedQuery(request, "candidateId");
			if (!query) return error("Invalid overlap query.", 400);
			const candidateId = query.get("candidateId");
			if (!candidateId || !uuidSchema.safeParse(candidateId).success)
				return error("Invalid candidate id.", 400);

			const access = await requireProjectAccess(request, id, "view");
			if (!access.ok) return error(access.message, access.status);

			const candidate = await getCandidate(id, candidateId);
			if (!candidate) return error("Candidate not found.", 404);

			const allPoints = await listReferencePoints(id);
			const nearby: PointWithDistance[] = [];
			let skippedFar = 0;
			for (const point of allPoints) {
				const distanceKm = haversineKm(
					candidate.lat,
					candidate.lng,
					point.lat,
					point.lng,
				);
				if (distanceKm > MAX_DISTANCE_KM) {
					skippedFar += 1;
					continue;
				}
				nearby.push({ ...point, distanceKm });
			}
			nearby.sort(
				(left, right) =>
					left.distanceKm - right.distanceKm || left.id.localeCompare(right.id),
			);
			const points = nearby.slice(0, MAX_REFERENCE_POINTS);

			const candidateIso = await fetchIsochrones(candidate);
			const pointIsos = new Map<
				string,
				Awaited<ReturnType<typeof fetchIsochrones>>
			>();
			await fetchWithConcurrency(
				points,
				async (point) => {
					pointIsos.set(point.id, await fetchIsochrones(point));
				},
				ISOCHRONE_CONCURRENCY,
			);

			const others = points.flatMap((point) => {
				const iso = pointIsos.get(point.id);
				return iso ? [{ point, iso }] : [];
			});
			const { rows, method } = await computeOverlapExact(candidateIso, others);
			const mode = overlapMode(candidateIso, others);
			const notices = [
				...(mode === "simulated" ? [OVERLAP_NOTICE_VI.simulated] : []),
				OVERLAP_NOTICE_VI.customer,
			];

			return json({
				data: {
					mode,
					method,
					candidate: { id: candidate.id, name: candidate.name },
					rows,
					summary: summarizeOverlap(rows),
					candidateIso,
					notices,
					skippedFar,
					referencePointCount: allPoints.length,
				},
			});
		},
		true,
	);
}
