import type { NextRequest } from "next/server";
import { joinInput } from "../../../../features/projects/contract";
import {
	browserToken,
	newProjectToken,
	projectBody,
	projectDigest,
	projectResponse,
	withProjectSession,
} from "../../../../features/projects/http";
import { joinProject } from "../../../../features/projects/investment-repository";

export async function POST(request: NextRequest) {
	return projectResponse(request, async () => {
		const input = await projectBody(request, joinInput);
		const token = browserToken(request) ?? newProjectToken();
		const id = await joinProject(
			projectDigest("invite", input.token),
			projectDigest("browser", token),
		);
		return withProjectSession({ id }, 200, token);
	});
}
