import { z } from "zod";
import {
	CANDIDATE_ADDRESS_LIMIT,
	CANDIDATE_BATCH_LIMIT,
	CANDIDATE_NAME_LIMIT,
	type ProjectCandidate,
	cleanCandidateText,
} from "./candidates";
import { SHORTLIST_LIMIT } from "../shortlist/store";
import {
	parseSiteVisitState,
	serializeSiteVisitState,
} from "../site-visit/site-visit-state";

export const projectSector = z.enum([
	"retail",
	"manufacturing",
	"logistics",
	"enterprise",
]);
export const projectId = z.uuid().transform((id) => id.toLowerCase());
export const projectToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const projectName = z.string().trim().min(1).max(120);
const projectCriteria = z.string().trim().max(2000);
const projectLabel = z.string().trim().min(1).max(80);
const visitCandidate = z.strictObject({
	label: z.string().trim().min(1).max(220),
	longitude: z.number().min(-180).max(180),
	latitude: z.number().min(-90).max(90),
});
const visitRoute = z
	.strictObject({
		candidate: visitCandidate.nullable(),
		destination: z.string().max(50).nullable(),
		itineraryStops: z.array(visitCandidate).max(5).optional(),
		compareCandidates: z.array(visitCandidate).max(3).optional(),
	})
	.refine((value) =>
		Boolean(
			value.candidate ||
				value.itineraryStops?.length ||
				value.compareCandidates?.length,
		),
	)
	.transform((value) => parseSiteVisitState(serializeSiteVisitState(value)));

export const newProjectInput = z.strictObject({
	name: projectName,
	sector: projectSector,
	criteria: projectCriteria,
});

export const projectChange = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("details"), ...newProjectInput.shape }),
	z.strictObject({
		kind: z.literal("shortlist"),
		ids: z
			.array(projectId)
			.max(SHORTLIST_LIMIT)
			.transform((ids) => [...new Set(ids)]),
	}),
	z.strictObject({
		kind: z.literal("snapshot"),
		snapshotId: projectId.nullable(),
	}),
	z.strictObject({ kind: z.literal("visit"), route: visitRoute.nullable() }),
	z.strictObject({ kind: z.literal("date"), date: z.iso.date().nullable() }),
	z.strictObject({
		kind: z.literal("inventory"),
		action: z.enum(["add", "remove"]),
		listingId: z
			.string()
			.min(1)
			.max(80)
			.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
	}),
	z.strictObject({
		kind: z.literal("candidates"),
		sites: z
			.array(
				z.strictObject({
					name: z
						.string()
						.max(CANDIDATE_NAME_LIMIT)
						.transform(cleanCandidateText)
						.pipe(
							z
								.string()
								.min(1)
								.regex(/^\P{Cc}+$/u),
						),
					address: z
						.string()
						.max(CANDIDATE_ADDRESS_LIMIT)
						.transform(cleanCandidateText)
						.pipe(z.string().regex(/^\P{Cc}*$/u)),
					latitude: visitCandidate.shape.latitude,
					longitude: visitCandidate.shape.longitude,
				}),
			)
			.min(1)
			.max(CANDIDATE_BATCH_LIMIT),
	}),
]);

export const updateProjectInput = z.strictObject({
	revision: z.number().int().min(1).max(2147483647),
	change: projectChange,
});

export const inviteInput = z.strictObject({
	label: projectLabel,
	role: z.enum(["viewer", "editor"]),
});
export const joinInput = z.strictObject({ token: projectToken });
export const revokeInput = z.strictObject({ accessId: projectId });

export type ProjectRole = "owner" | "editor" | "viewer";
export type ProjectChange = z.input<typeof projectChange>;
export type ProjectSummary = {
	id: string;
	name: string;
	sector: z.infer<typeof projectSector>;
	role: ProjectRole;
	revision: number;
	updatedAt: string;
};
export type ProjectAccess = {
	id: string;
	label: string;
	role: Exclude<ProjectRole, "owner">;
	expiresAt: string | null;
};
export type ProjectDetails = ProjectSummary & {
	criteria: string;
	shortlist: { id: string; name: string | null }[];
	candidates: ProjectCandidate[];
	inventoryIds: string[];
	snapshot: {
		id: string;
		sector: ProjectSummary["sector"];
		createdAt: string;
	} | null;
	visitDate: string | null;
	visitRoute: z.infer<typeof visitRoute> | null;
	access: ProjectAccess[];
};
