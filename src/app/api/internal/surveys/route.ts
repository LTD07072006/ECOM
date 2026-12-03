import { z } from "zod";
import {
	createSurveyStudyRecord,
	listAllSurveyStudies,
	loadSurveyQualityEvidence,
	updateSurveyStudyStatus,
} from "../../../../features/decision/survey-evidence-repository";
import {
	resolveNeedsWantsIndicator,
	segmentProfileSchema,
} from "../../../../features/decision/survey-framework";
import {
	isSurveyDate,
	surveySampleIssue,
} from "../../../../features/decision/survey-policy";
import { buildSurveyQualityReport } from "../../../../features/decision/survey-quality";
import { loadPublicCatalog } from "../../../../features/geography/catalog";
import { verifyRequestOperatorSession } from "../../../../features/releases/authorization";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";
import { safeSourceUrl } from "../../../../lib/source-url";

export const dynamic = "force-dynamic";

const createStudySchema = z.object({
	code: z
		.string()
		.trim()
		.regex(/^[A-Z0-9_-]{3,48}$/, "Invalid study code."),
	sector: z.enum([
		"retail",
		"manufacturing",
		"logistics",
		"enterprise",
		"data_center",
		"semiconductor",
		"agritech_coldchain",
	]),
	titleVi: z.string().trim().min(3).max(200),
	titleEn: z.string().trim().min(3).max(200),
	segment: z.string().trim().min(2).max(160),
	segmentProfile: segmentProfileSchema.optional(),
	method: z.string().trim().min(2).max(200),
	sampleSize: z.number().int().min(1).max(1_000_000),
	periodStart: z.string().refine(isSurveyDate),
	periodEnd: z.string().refine(isSurveyDate),
	periodLabel: z.string().trim().min(2).max(60),
	sourceName: z.string().trim().min(2).max(200),
	sourceUrl: z.string().trim().max(300).optional(),
	isDemo: z.boolean().default(true),
	publicationStatus: z.literal("draft").optional(),
	questionCode: z
		.string()
		.trim()
		.regex(/^[A-Z0-9_]{2,40}$/),
	promptVi: z.string().trim().min(3).max(300),
	promptEn: z.string().trim().min(3).max(300),
	aggregates: z
		.array(
			z.object({
				geoId: z.string().uuid(),
				sampleSize: z.number().int().min(1),
				optionLabel: z.string().trim().min(1).max(120),
				valuePercent: z.number().min(0).max(100),
			}),
		)
		.min(1)
		.max(340),
});

const patchStatusSchema = z.object({
	studyId: z.string().uuid(),
	publicationStatus: z.enum(["draft", "published", "retired"]),
	verificationReference: z.string().trim().min(3).max(240).optional(),
	expectedRevision: z
		.string()
		.regex(/^[a-f0-9]{64}$/)
		.optional(),
});

export function GET(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const identity = await verifyRequestOperatorSession(request);
			if (!identity) {
				return error("A valid operator access token is required.", 401);
			}
			const params = boundedQuery(request, "studyId");
			if (!params) {
				return error("Unexpected survey query parameters.", 400);
			}
			if (params.has("studyId")) {
				const id = z.uuid().safeParse(params.get("studyId"));
				if (!id.success) return error("Invalid survey study ID.", 400);
				const evidence = await loadSurveyQualityEvidence(id.data);
				if (!evidence) return error("Survey study not found.", 404);
				const catalog = await loadPublicCatalog(undefined, true, "province");
				return json({
					data: buildSurveyQualityReport(
						evidence.input,
						catalog,
						evidence.revision,
					),
				});
			}
			const studies = await listAllSurveyStudies();
			return json({
				data: studies,
				meta: { count: studies.length, role: identity.role },
			});
		},
		true,
	);
}

export function POST(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const identity = await verifyRequestOperatorSession(request);
			if (!identity || identity.role !== "steward") {
				return error("A valid steward access token is required.", 401);
			}
			if (!boundedQuery(request)) {
				return error("Unexpected survey query parameters.", 400);
			}
			const body = await readBoundedJson(request, 32_000);
			if (!body.ok) return error(body.message, body.status);
			const parsed = createStudySchema.safeParse(body.value);
			if (!parsed.success || parsed.data.periodEnd < parsed.data.periodStart) {
				return error("Invalid survey study payload.", 400);
			}
			if (parsed.data.sourceUrl && !safeSourceUrl(parsed.data.sourceUrl)) {
				return error("Survey sourceUrl must be a valid HTTPS URL.", 400);
			}
			const resolvedIndicator = resolveNeedsWantsIndicator(
				parsed.data.questionCode,
			);
			if (
				resolvedIndicator?.code === "B2B_SUPPLIER_CRITERIA" &&
				parsed.data.segmentProfile?.customerType === "b2c"
			) {
				return error(
					"B2B_SUPPLIER_CRITERIA requires a B2B customer segment.",
					400,
				);
			}
			const sampleIssue = surveySampleIssue(
				parsed.data.aggregates,
				parsed.data.sampleSize,
				parsed.data.questionCode,
			);
			if (sampleIssue) return error(sampleIssue, 400);
			const created = await createSurveyStudyRecord(parsed.data);
			if (!created.ok) return error(created.message, created.status);
			return json({ data: created.data }, { status: 201 });
		},
		true,
	);
}

export function PATCH(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const identity = await verifyRequestOperatorSession(request);
			if (!identity) {
				return error("A valid operator access token is required.", 401);
			}
			if (!boundedQuery(request)) {
				return error("Unexpected survey query parameters.", 400);
			}
			const body = await readBoundedJson(request, 4_096);
			if (!body.ok) return error(body.message, body.status);
			const parsed = patchStatusSchema.safeParse(body.value);
			if (!parsed.success) {
				return error("Invalid survey status update.", 400);
			}
			const {
				studyId,
				publicationStatus,
				verificationReference,
				expectedRevision,
			} = parsed.data;
			const requiredRole = verificationReference ? "reviewer" : "steward";
			if (identity.role !== requiredRole)
				return error(
					`This survey action requires the ${requiredRole} role.`,
					403,
				);
			if (verificationReference && publicationStatus !== "published") {
				return error("Verification requires a published study.", 400);
			}
			const verification = verificationReference
				? { actor: identity.actor, reference: verificationReference }
				: undefined;
			const updated = await updateSurveyStudyStatus(
				studyId,
				publicationStatus,
				verification,
				expectedRevision,
			);
			if (!updated.ok) return error(updated.message, updated.status);
			return json({ data: updated.data });
		},
		true,
	);
}
