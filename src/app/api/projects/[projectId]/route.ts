import type { NextRequest } from "next/server";
import { CANDIDATE_CSV_BYTES } from "../../../../features/projects/candidates";
import { updateProjectInput } from "../../../../features/projects/contract";
import {
	type ProjectContext,
	projectBody,
	projectIdentity,
	projectResponse,
} from "../../../../features/projects/http";
import {
	getProject,
	ProjectError,
	updateProject,
} from "../../../../features/projects/repository";
import { json } from "../../../../lib/http";

export async function GET(request: NextRequest, context: ProjectContext) {
	return projectResponse(request, async () => {
		const { id, browserHash } = await projectIdentity(request, context);
		const project = await getProject(id, browserHash);
		if (!project) throw new ProjectError(404, "not_found");
		return json({ project });
	});
}

export async function PATCH(request: NextRequest, context: ProjectContext) {
	return projectResponse(request, async () => {
		const { id, browserHash } = await projectIdentity(request, context);
		const input = await projectBody(
			request,
			updateProjectInput,
			CANDIDATE_CSV_BYTES,
		);
		return json(
			await updateProject(id, browserHash, input.revision, input.change),
		);
	});
}
