import type { NextRequest } from "next/server";
import {
	inviteInput,
	revokeInput,
} from "../../../../../features/projects/contract";
import {
	type ProjectContext,
	newProjectToken,
	projectBody,
	projectDigest,
	projectIdentity,
	projectResponse,
} from "../../../../../features/projects/http";
import {
	inviteToProject,
	revokeProjectAccess,
} from "../../../../../features/projects/investment-repository";
import { json } from "../../../../../lib/http";

export async function POST(request: NextRequest, context: ProjectContext) {
	return projectResponse(request, async () => {
		const { id, browserHash } = await projectIdentity(request, context);
		const input = await projectBody(request, inviteInput);
		const token = newProjectToken();
		const access = await inviteToProject(
			id,
			browserHash,
			input,
			projectDigest("invite", token),
		);
		return json(
			{ access, invitePath: `/projects/join#${token}` },
			{ status: 201 },
		);
	});
}

export async function DELETE(request: NextRequest, context: ProjectContext) {
	return projectResponse(request, async () => {
		const { id, browserHash } = await projectIdentity(request, context);
		const input = await projectBody(request, revokeInput);
		await revokeProjectAccess(id, browserHash, input.accessId);
		return new Response(null, { status: 204 });
	});
}
