import type { MessageKey } from "../../lib/i18n/index";
import type { ProjectChange } from "./contract";

const errorKeys: Record<string, MessageKey> = {
	invalid_request: "projects.invalid_request",
	not_found: "projects.not_found",
	forbidden: "projects.forbidden",
	stale: "projects.stale",
	invalid_places: "projects.invalid_places",
	invalid_snapshot: "projects.invalid_snapshot",
	invalid_invite: "projects.invalid_invite",
	already_member: "projects.already_member",
	access_limit: "projects.access_limit",
	candidate_limit: "projects.candidate_limit",
	invalid_inventory: "inventory.invalidListing",
	inventory_limit: "inventory.projectLimit",
};

export class ProjectRequestError extends Error {
	constructor(readonly key: MessageKey) {
		super(key);
	}
}

export function projectErrorKey(error: unknown): MessageKey {
	return error instanceof ProjectRequestError ? error.key : "projects.errors";
}

export async function projectRequest<T>(
	path = "",
	{
		method = "GET",
		body,
		signal,
	}: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
	const response = await fetch(`/api/projects${path}`, {
		method,
		signal,
		cache: "no-store",
		...(body !== undefined && {
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
	});
	if (!response.ok) {
		const payload = await response.json().catch(() => null);
		throw new ProjectRequestError(
			typeof payload?.error === "string" &&
				Object.hasOwn(errorKeys, payload.error)
				? errorKeys[payload.error]
				: "projects.errors",
		);
	}
	return response.status === 204 ? (undefined as T) : await response.json();
}

export function patchProject(
	id: string,
	revision: number,
	change: ProjectChange,
) {
	return projectRequest<{
		revision: number;
		importResult?: { added: number; skipped: number };
	}>(`/${id}`, {
		method: "PATCH",
		body: { revision, change },
	});
}
