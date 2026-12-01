import { z } from "zod";
import {
	createOrganization,
	listOrganizations,
} from "../../../../../features/portal/identity";
import { verifyRequestOperatorSession } from "../../../../../features/releases/authorization";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const schema = z.object({
	name: z.string().trim().min(2).max(200),
	kind: z.enum(["investor", "advisor", "park_developer", "ipa"]),
	emailDomains: z
		.array(
			z
				.string()
				.trim()
				.toLowerCase()
				.regex(/^[a-z0-9.-]+\.[a-z]{2,}$/),
		)
		.max(10),
	provinceCode: z
		.string()
		.regex(/^\d{2}$/)
		.nullable()
		.default(null),
});

export function GET(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			if (!(await verifyRequestOperatorSession(request)))
				return error("Operator sign-in required.", 401);
			if (!boundedQuery(request)) return error("Invalid query.", 400);
			return json({ data: await listOrganizations() });
		},
		true,
	);
}

export function POST(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const op = await verifyRequestOperatorSession(request);
			if (!op || op.role !== "steward")
				return error("Steward access required.", 401);
			if (!boundedQuery(request)) return error("Invalid query.", 400);
			const body = await readBoundedJson(request, 4096);
			if (!body.ok) return error(body.message, body.status);
			const parsed = schema.safeParse(body.value);
			if (!parsed.success) return error("Invalid organization.", 400);
			if (parsed.data.kind === "ipa" && !parsed.data.provinceCode)
				return error("IPA needs a province code.", 400);
			const orgId = await createOrganization({
				...parsed.data,
				createdBy: op.actor,
			});
			return json({ data: { orgId } }, { status: 201 });
		},
		true,
	);
}
