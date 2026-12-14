import { MAX_SYNC_PAYLOAD_BYTES } from "../../../../features/customer-research/data";
import {
	CustomerResearchProvinceNotFoundError,
	customerResearchSyncPayloadSchema,
	isRetirableSurveyCode,
	loadPersistedCustomerResearchRecords,
	ProtectedSurveyError,
	persistCustomerResearchRecords,
	retireCustomerResearchRecord,
} from "../../../../features/customer-research/repository";
import { CUSTOMER_TYPES } from "../../../../features/decision/survey-framework";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
	return observeApi("profile", request, async () => {
		const params = boundedQuery(
			request,
			"provinceCode",
			"sector",
			"customerType",
		);
		if (!params) return error("Invalid query parameters.", 400);

		const provinceCode = params.get("provinceCode")?.trim() || undefined;
		if (provinceCode && !/^\d{2}$/.test(provinceCode)) {
			return error("Invalid provinceCode parameter.", 400);
		}
		const sector = params.get("sector")?.trim() || undefined;
		const customerTypeRaw = params.get("customerType")?.trim() || undefined;
		const customerType =
			customerTypeRaw &&
			(CUSTOMER_TYPES as readonly string[]).includes(customerTypeRaw)
				? (customerTypeRaw as (typeof CUSTOMER_TYPES)[number])
				: undefined;
		if (customerTypeRaw && !customerType) {
			return error("Invalid customerType parameter.", 400);
		}

		const result = await loadPersistedCustomerResearchRecords({
			provinceCode,
			sector,
			customerType,
		});
		return json({ data: result }, { headers: { "Cache-Control": "no-store" } });
	});
}

export function POST(request: Request) {
	return observeApi("survey_write", request, async () => {
		const body = await readBoundedJson(request, MAX_SYNC_PAYLOAD_BYTES);
		if (!body.ok) return error(body.message, body.status);

		const parsed = customerResearchSyncPayloadSchema.safeParse(body.value);
		if (!parsed.success) {
			return error("Invalid customer research survey payload.", 400);
		}

		const records =
			"record" in parsed.data ? [parsed.data.record] : parsed.data.records;
		try {
			const results = await persistCustomerResearchRecords(records);
			return json(
				{
					data: {
						syncedCount: results.length,
						results,
					},
				},
				{ status: 201 },
			);
		} catch (cause) {
			if (cause instanceof ProtectedSurveyError)
				return error("Protected survey record.", 403);
			if (cause instanceof CustomerResearchProvinceNotFoundError) {
				return error(cause.message, 404);
			}
			return error(
				"Customer research PostGIS storage is temporarily unavailable.",
				503,
			);
		}
	});
}

export function DELETE(request: Request) {
	return observeApi("survey_write", request, async () => {
		const params = boundedQuery(request, "code");
		const code = params?.get("code")?.trim();
		if (!params || !code || !isRetirableSurveyCode(code)) {
			return error("Invalid survey code parameter.", 400);
		}
		try {
			const retired = await retireCustomerResearchRecord(code);
			return json({ data: { retired } });
		} catch {
			return error(
				"Customer research PostGIS storage is temporarily unavailable.",
				503,
			);
		}
	});
}
