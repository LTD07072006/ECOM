import { databasePool } from "../../db/pool";
import { type ProjectIdentity, projectIdentity } from "../portal/identity";

export type ProjectRole = "owner" | "editor" | "viewer";
export type ProjectNeed = "view" | "edit" | "own";

const rank: Record<ProjectRole, number> = { viewer: 1, editor: 2, owner: 3 };
const needRank: Record<ProjectNeed, number> = { view: 1, edit: 2, own: 3 };

export function roleSatisfies(role: ProjectRole, need: ProjectNeed) {
	return rank[role] >= needRank[need];
}

export type ProjectAccess =
	| { ok: true; identity: ProjectIdentity; role: ProjectRole }
	| { ok: false; status: 401 | 403 | 404; message: string };

// Project access = signed-in operator or portal user + membership row. Non-members get 404 so ids are not probeable.
export async function requireProjectAccess(
	request: Request,
	projectId: string,
	need: ProjectNeed,
): Promise<ProjectAccess> {
	const identity = await projectIdentity(request);
	if (!identity)
		return { ok: false, status: 401, message: "Sign in to continue." };
	const rows = await databasePool()<{ role: ProjectRole }[]>`
		select role from market_entry.site_project_members
		where project_id = ${projectId} and actor = ${identity.actor}`;
	const role = rows[0]?.role;
	if (!role) return { ok: false, status: 404, message: "Project not found." };
	if (!roleSatisfies(role, need))
		return { ok: false, status: 403, message: "Insufficient project role." };
	return { ok: true, identity, role };
}

/** Who may create projects: operators and investor/advisor portal users (not park/IPA partners). */
export function canCreateProjects(identity: ProjectIdentity) {
	return identity.kind === "operator" || identity.role === "investor";
}

/** RFIs: stewards internally, or the investor team that owns the project in the portal. */
export function canSendRfi(identity: ProjectIdentity) {
	return identity.kind === "operator"
		? identity.role === "steward"
		: identity.role === "investor";
}
