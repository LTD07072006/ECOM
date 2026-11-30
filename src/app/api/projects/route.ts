import type { NextRequest } from "next/server";
import { newProjectInput } from "../../../features/projects/contract";
import {
	browserToken,
	newProjectToken,
	projectBody,
	projectDigest,
	projectResponse,
	withProjectSession,
} from "../../../features/projects/http";
import {
	createProject,
	listProjects,
} from "../../../features/projects/repository";
import { json } from "../../../lib/http";

export async function GET(request: NextRequest) {
	return projectResponse(request, async () => {
		const token = browserToken(request);
		return json({
			projects: token
				? await listProjects(projectDigest("browser", token))
				: [],
		});
	});
}

export async function POST(request: NextRequest) {
	return projectResponse(
		request,
		async () => {
			const input = await projectBody(request, newProjectInput);
			const token = browserToken(request) ?? newProjectToken();
			const project = await createProject(
				input,
				projectDigest("browser", token),
			);
			return withProjectSession({ project }, 201, token);
		},
		true,
	);
}
