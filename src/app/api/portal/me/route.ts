import { projectIdentity } from "../../../../features/portal/identity";
import { observeApi } from "../../../../lib/api-operations";
import { error, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const identity = await projectIdentity(request);
			if (!identity) return error("Not signed in.", 401);
			return json({
				data:
					identity.kind === "operator"
						? { kind: "operator", actor: identity.actor, role: identity.role }
						: {
								kind: "external",
								role: identity.role,
								email: identity.email,
								orgKind: identity.orgKind,
								provinceCode: identity.provinceCode,
							},
			});
		},
		true,
	);
}
