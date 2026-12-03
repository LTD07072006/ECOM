export function json<T>(data: T, init?: ResponseInit) {
	return Response.json(data, init);
}

export function error(message: string, status: number) {
	return json({ error: message }, { status });
}

export function csvDownload(csv: string, filename: string) {
	const safeFilename =
		filename.replace(/[^A-Za-z0-9._-]/g, "_") || "export.csv";
	// Excel detects UTF-8 on direct open when the download includes a BOM.
	return new Response(`\uFEFF${csv}`, {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="${safeFilename}"`,
		},
	});
}

export async function readBoundedJson(request: Request, maxBytes: number) {
	const contentType = request.headers
		.get("content-type")
		?.split(";")[0]
		.trim()
		.toLowerCase();
	if (contentType !== "application/json") {
		return {
			ok: false as const,
			status: 415,
			message: "A JSON request is required.",
		};
	}

	const declaredSize = request.headers.get("content-length");
	if (declaredSize !== null && !/^\d+$/.test(declaredSize)) {
		return {
			ok: false as const,
			status: 400,
			message: "Invalid request length.",
		};
	}
	const tooLarge = {
		ok: false as const,
		status: 413,
		message: "The request body is too large.",
	};
	if (declaredSize !== null && Number(declaredSize) > maxBytes) return tooLarge;

	const reader = request.body?.getReader();
	const invalid = {
		ok: false as const,
		status: 400,
		message: "Invalid JSON request.",
	};
	if (!reader) return invalid;
	const decoder = new TextDecoder("utf-8", { fatal: true });
	let size = 0;
	let text = "";
	try {
		for (;;) {
			const { value, done } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > maxBytes) {
				void reader.cancel().catch(() => {});
				return tooLarge;
			}
			text += decoder.decode(value, { stream: true });
		}
		if (declaredSize !== null && Number(declaredSize) !== size) return invalid;
		return {
			ok: true as const,
			value: JSON.parse(text + decoder.decode()) as unknown,
		};
	} catch {
		void reader.cancel().catch(() => {});
		return invalid;
	} finally {
		reader.releaseLock();
	}
}

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const SESSION_COOKIE_PATTERN =
	/(?:^|;\s*)(?:ecom_operator_session|ecom_portal_session)=/;

export function verifySameOriginMutation(request: Request): Response | null {
	if (!MUTATION_METHODS.has(request.method.toUpperCase())) return null;

	const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
	if (fetchSite === "cross-site") {
		return error("Cross-site state-changing request rejected.", 403);
	}

	let requestUrl: URL;
	try {
		requestUrl = new URL(request.url);
	} catch {
		return error("Invalid request origin.", 400);
	}
	const hostHeader = request.headers.get("host")?.trim();
	const forwardedProto = request.headers
		.get("x-forwarded-proto")
		?.split(",", 1)[0]
		?.trim()
		.toLowerCase();
	const protocol =
		forwardedProto === "http" || forwardedProto === "https"
			? `${forwardedProto}:`
			: requestUrl.protocol;
	let expectedOrigin = requestUrl.origin;
	const configuredOrigin =
		process.env.ECOM_CANONICAL_ORIGIN ?? process.env.ECOM_PROJECT_EMAIL_ORIGIN;
	if (configuredOrigin) {
		try {
			expectedOrigin = new URL(configuredOrigin).origin;
		} catch {
			// Ignore invalid optional configuration and preserve local request logic.
			if (hostHeader) {
				try {
					expectedOrigin = new URL(`${protocol}//${hostHeader}`).origin;
				} catch {
					return error("Invalid request origin.", 400);
				}
			}
		}
	} else if (hostHeader) {
		try {
			expectedOrigin = new URL(`${protocol}//${hostHeader}`).origin;
		} catch {
			return error("Invalid request origin.", 400);
		}
	}

	const originHeader = request.headers.get("origin");
	if (originHeader !== null) {
		try {
			const origin = new URL(originHeader).origin;
			if (!origin || origin === "null" || origin !== expectedOrigin) {
				return error("Cross-origin mutation rejected.", 403);
			}
			return null;
		} catch {
			return error("Cross-origin mutation rejected.", 403);
		}
	}

	const refererHeader = request.headers.get("referer");
	if (refererHeader !== null) {
		try {
			const refererOrigin = new URL(refererHeader).origin;
			if (
				!refererOrigin ||
				refererOrigin === "null" ||
				refererOrigin !== expectedOrigin
			) {
				return error("Cross-origin mutation rejected.", 403);
			}
			return null;
		} catch {
			return error("Cross-origin mutation rejected.", 403);
		}
	}

	const cookieHeader = request.headers.get("cookie") ?? "";
	if (
		request.headers.get("authorization") === null &&
		SESSION_COOKIE_PATTERN.test(cookieHeader)
	) {
		return error("Same-origin header required for session mutations.", 403);
	}

	return null;
}
