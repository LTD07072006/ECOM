import { z } from "zod";
import { grantParkAccess } from "../../../../../../../features/portal/partner";
import { verifyRequestOperatorSession } from "../../../../../../../features/releases/authorization";
import {
	boundedQuery,
	observeApi,
} from "../../../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../../../lib/http";

export const dynamic = "force-dynamic";

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ orgId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const op = await verifyRequestOperatorSession(request);
			if (!op || op.role !== "steward")
				return error("Steward access required.", 401);
			if (!boundedQuery(request)) return error("Invalid query.", 400);
			const orgId = z
				.string()
				.uuid()
				.safeParse((await params).orgId);
			if (!orgId.success) return error("Invalid organization id.", 400);
			const body = await readBoundedJson(request, 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = z
				.object({ parkCode: z.string().regex(/^[A-Z0-9_-]{2,40}$/) })
				.safeParse(body.value);
			if (!parsed.success) return error("Invalid park code.", 400);
			const granted = await grantParkAccess(
				orgId.data,
				parsed.data.parkCode,
				op.actor,
			);
			return json({ data: { granted } }, { status: granted ? 201 : 200 });
		},
		true,
	);
}
