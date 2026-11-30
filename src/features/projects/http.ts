import { createHash, randomBytes } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import type { ZodType } from "zod";
import { boundedQuery, observeApi } from "../../lib/api-operations";
import { json, readBoundedJson } from "../../lib/http";
import { projectId, projectToken } from "./contract";
import { ProjectError } from "./repository";

const browserCookie = "ecom_project_browser";

export function newProjectToken() {
	return randomBytes(32).toString("base64url");
}

export function projectDigest(scope: "browser" | "invite", token: string) {
	return createHash("sha256")
		.update(`ecom:projects:${scope}:${token}`)
		.digest("hex");
}

export function browserToken(request: NextRequest) {
	const parsed = projectToken.safeParse(
		request.cookies.get(browserCookie)?.value,
	);
	return parsed.success ? parsed.data : null;
}

export function withProjectSession(
	data: unknown,
	status: number,
	token: string,
) {
	const response = NextResponse.json(data, { status });
	response.cookies.set(browserCookie, token, {
		path: "/api/projects",
		httpOnly: true,
		sameSite: "strict",
		secure: process.env.NODE_ENV === "production",
		maxAge: 60 * 60 * 24 * 365,
	});
	return response;
}

export type ProjectContext = { params: Promise<{ projectId: string }> };

export async function projectIdentity(
	request: NextRequest,
	context: ProjectContext,
) {
	const id = projectId.safeParse((await context.params).projectId);
	const token = browserToken(request);
	if (!id.success || !token) throw new ProjectError(404, "not_found");
	return { id: id.data, browserHash: projectDigest("browser", token) };
}

export async function projectBody<T>(
	request: NextRequest,
	schema: ZodType<T>,
	maxBytes = 32_000,
) {
	const site = request.headers.get("sec-fetch-site");
	if (site && site !== "same-origin" && site !== "none") {
		throw new ProjectError(403, "forbidden");
	}
	const body = await readBoundedJson(request, maxBytes);
	if (!body.ok) throw new ProjectError(body.status, "invalid_request");
	const parsed = schema.safeParse(body.value);
	if (!parsed.success) throw new ProjectError(400, "invalid_request");
	return parsed.data;
}

export function projectResponse(
	request: NextRequest,
	handler: () => Promise<Response>,
	creation = false,
) {
	return observeApi(
		creation ? "project_create" : "projects",
		request,
		async () => {
			try {
				if (!boundedQuery(request))
					throw new ProjectError(400, "invalid_request");
				return await handler();
			} catch (cause) {
				if (cause instanceof ProjectError) {
					return json({ error: cause.code }, { status: cause.status });
				}
				throw cause;
			}
		},
		true,
	);
}
