import { z } from "zod";
import { loadPublishedSurveyStudiesResult } from "../../../../features/decision/survey-evidence-repository";
import {
	CUSTOMER_TYPES,
	getStudyDisclosures,
} from "../../../../features/decision/survey-framework";
import { surveyEvidenceStatus } from "../../../../features/decision/survey-policy";
import {
	boundedQuery,
	observeApi,
	uuidPattern,
} from "../../../../lib/api-operations";
import { error, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

const sectorSchema = z.enum([
	"retail",
	"manufacturing",
	"logistics",
	"enterprise",
	"data_center",
	"semiconductor",
	"agritech_coldchain",
]);

const customerTypeSchema = z.enum(CUSTOMER_TYPES);

export function GET(request: Request) {
	return observeApi("profile", request, async () => {
		const params = boundedQuery(request, "sector", "geoIds", "customerType");
		if (!params) return error("Invalid evidence query parameters.", 400);

		const sectorRaw = params.get("sector")?.trim() || undefined;
		const parsedSector = sectorRaw ? sectorSchema.safeParse(sectorRaw) : null;
		if (parsedSector && !parsedSector.success) {
			return error("Invalid sector parameter.", 400);
		}

		const customerTypeRaw = params.get("customerType")?.trim() || undefined;
		const parsedCustomerType = customerTypeRaw
			? customerTypeSchema.safeParse(customerTypeRaw)
			: null;
		if (parsedCustomerType && !parsedCustomerType.success) {
			return error("Invalid customerType parameter.", 400);
		}

		const geoIdsRaw = params.get("geoIds")?.trim();
		const geoIds = geoIdsRaw
			? geoIdsRaw
					.split(",")
					.map((id) => id.trim().toLowerCase())
					.filter(Boolean)
			: undefined;
		if (
			geoIds &&
			(geoIds.length > 10 || geoIds.some((id) => !uuidPattern.test(id)))
		) {
			return error("Invalid geography IDs.", 400);
		}

		const customerType = parsedCustomerType?.success
			? parsedCustomerType.data
			: undefined;
		const read = await loadPublishedSurveyStudiesResult(
			parsedSector?.success ? parsedSector.data : undefined,
			geoIds,
			customerType,
		);
		if (read.status === "unavailable") {
			return error("Customer needs evidence is temporarily unavailable.", 503);
		}
		const studies = read.studies;
		const statuses = studies.map(surveyEvidenceStatus);
		return json({
			data: {
				status:
					studies.length === 0
						? "unavailable"
						: statuses.includes("verified")
							? "verified"
							: statuses.includes("self_reported")
								? "self_reported"
								: "synthetic",
				reason: studies.length > 0 ? null : "no_published_survey",
				studies: studies.map((study, index) => ({
					...study,
					evidenceStatus: statuses[index],
					disclosures: getStudyDisclosures(
						study.questions.map((question) => question.questionCode),
						study.segmentProfile,
					),
				})),
			},
			meta: {
				sector: parsedSector?.success ? parsedSector.data : null,
				geoIds: geoIds ?? [],
				...(customerType ? { customerType } : {}),
			},
		});
	});
}
