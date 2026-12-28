import { describe, expect, spyOn, test } from "bun:test";
import { POST } from "../../src/app/api/hue/study-ai/route";
import * as poolModule from "../../src/db/pool";
import { observeApi } from "../../src/lib/api-operations";

function studyRequest(body: Record<string, unknown>, headers?: HeadersInit) {
	return new Request("http://localhost/api/hue/study-ai", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			...headers,
		},
		body: JSON.stringify(body),
	});
}

function withEnv(
	patch: Record<string, string | undefined>,
	fn: () => Promise<void>,
) {
	const env = process.env as Record<string, string | undefined>;
	const saved = new Map<string, string | undefined>();
	for (const [key, value] of Object.entries(patch)) {
		saved.set(key, env[key]);
		if (value === undefined) delete env[key];
		else env[key] = value;
	}
	return fn().finally(() => {
		for (const [key, value] of saved.entries()) {
			if (value === undefined) delete env[key];
			else env[key] = value;
		}
	});
}

const keylessEnv = {
	ANTHROPIC_API_KEY: undefined,
	ANTHROPIC_AUTH_TOKEN: undefined,
	ZAI_API_KEY: undefined,
	CLIPROXY_API_KEY: undefined,
	CLIPROXY_BASE_URL: undefined,
	ECOM_AI_SETTINGS_DIR: undefined,
	ECOM_AI_CHAT_PROVIDER: undefined,
	ECOM_PUBLIC_AI_CHAT: undefined,
};

describe("POST /api/hue/study-ai", () => {
	test("off-topic streams contain one local reply and no facts", async () => {
		const res = await POST(
			studyRequest(
				{
					page: "map",
					locale: "vi",
					question: "Giải thích cây nhị phân",
					consent: true,
					scope: {
						wards: ["19789"],
						centers: [],
						industry: "cafe",
						radiusKm: 0.5,
					},
				},
				{ Accept: "application/x-ndjson" },
			),
		);
		const frame = JSON.parse(await res.text());
		expect(frame.data).toMatchObject({
			model: "off-topic",
			aiUsed: false,
			actions: [],
			citations: [],
		});
		expect(frame.data.answer).not.toContain("POI");
	});
	test("negotiates private unbuffered evidence and a final answer", async () => {
		const res = await POST(
			studyRequest(
				{
					page: "map",
					locale: "vi",
					question: "Có bao nhiêu POI?",
					consent: false,
					scope: {
						wards: ["19789"],
						centers: [],
						industry: "cafe",
						radiusKm: 0.5,
					},
				},
				{ Accept: "application/x-ndjson" },
			),
		);
		expect(res.headers.get("Content-Type")).toContain("application/x-ndjson");
		expect(res.headers.get("X-Accel-Buffering")).toBe("no");
		expect(res.headers.get("Cache-Control")).toContain("no-transform");
		expect(res.headers.get("Vary")).toContain("Accept");
		const frames = (await res.text())
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		expect(frames[0].facts).toContain("Thuận Hóa");
		expect(frames.at(-1).data.reason).toBe("no-consent");
	});
	test("answers grounded map queries without consent (200 OK, aiUsed: false)", async () => {
		await withEnv(keylessEnv, async () => {
			const response = await POST(
				studyRequest({
					page: "map",
					locale: "vi",
					question: "Phạm vi đang chọn có bao nhiêu POI?",
					consent: false,
					scope: {
						wards: ["19789"],
						centers: ["node/13764151602", "node/9852477504"],
						industry: "cafe",
						radiusKm: 0.5,
					},
				}),
			);
			expect(response.status).toBe(200);
			expect(response.headers.get("Cache-Control")).toBe("private, no-store");
			const body = (await response.json()) as {
				data: {
					aiUsed: boolean;
					model: string;
					reason: string;
					answer: string;
					evidence: {
						page: string;
						totals: { wards: number; pois: number };
						wards: { code: string; name: string }[];
						centers: { label: string; industry: number }[];
					};
					actions: { id: string }[];
				};
			};
			expect(body.data.aiUsed).toBe(false);
			expect(body.data.model).toBe("grounded-rules");
			expect(body.data.reason).toBe("no-consent");
			expect(body.data.evidence.page).toBe("map");
			expect(body.data.evidence.totals.wards).toBe(40);
			expect(body.data.evidence.totals.pois).toBe(2935);
			expect(body.data.evidence.wards[0]?.name).toContain("Thuận Hóa");
			expect(body.data.evidence.centers[1]?.industry).toBe(41);
			expect(body.data.actions.map((action) => action.id)).not.toContain("map");
		});
	});

	test("answers atlas queries without consent using grounded ward evidence", async () => {
		await withEnv(keylessEnv, async () => {
			const response = await POST(
				studyRequest({
					page: "atlas",
					locale: "en",
					question: "Why survey the selected ward first?",
					consent: false,
					scope: {
						wards: ["19789"],
						centers: [],
						industry: "cafe",
						radiusKm: 0.5,
					},
				}),
			);
			expect(response.status).toBe(200);
			const body = (await response.json()) as {
				data: {
					aiUsed: boolean;
					model: string;
					reason: string;
					evidence: { page: string; wards: { code: string }[] };
					actions: { id: string }[];
				};
			};
			expect(body.data.aiUsed).toBe(false);
			expect(body.data.model).toBe("grounded-rules");
			expect(body.data.reason).toBe("no-consent");
			expect(body.data.evidence.page).toBe("atlas");
			expect(body.data.evidence.wards.map((ward) => ward.code)).toEqual([
				"19789",
			]);
			expect(body.data.actions.map((action) => action.id)).toContain("map");
		});
	});

	test("falls back to grounded-rules (200 OK, reason: unavailable) when consented without keys", async () => {
		await withEnv(keylessEnv, async () => {
			const response = await POST(
				studyRequest({
					page: "map",
					locale: "en",
					question: "Summarize this scope",
					consent: true,
					scope: {
						wards: ["19789"],
						centers: [],
						industry: "cafe",
						radiusKm: 0.5,
					},
				}),
			);
			expect(response.status).toBe(200);
			const body = (await response.json()) as {
				data: {
					aiUsed: boolean;
					model: string;
					reason: string;
				};
			};
			expect(body.data.aiUsed).toBe(false);
			expect(body.data.model).toBe("grounded-rules");
			expect(body.data.reason).toBe("unavailable");
		});
	});

	test("returns 200 OK in production without Postgres or trusted proxy token while keeping other routes fail-closed", async () => {
		const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
		const infoSpy = spyOn(console, "info").mockImplementation(() => {});
		const poolSpy = spyOn(poolModule, "databasePool").mockImplementation(() => {
			throw new Error("DATABASE_URL is not set");
		});
		try {
			await withEnv(
				{
					...keylessEnv,
					NODE_ENV: "production",
					ECOM_TRUSTED_PROXY_TOKEN: undefined,
					ECOM_ALLOW_DIRECT_INGRESS: undefined,
				},
				async () => {
					const studyResponse = await POST(
						studyRequest({
							page: "map",
							locale: "vi",
							question: "Tóm tắt phường đang chọn",
							consent: true,
							scope: {
								wards: ["19789"],
								centers: [],
								industry: "cafe",
								radiusKm: 0.5,
							},
						}),
					);
					expect(studyResponse.status).toBe(200);
					const studyBody = (await studyResponse.json()) as {
						data: {
							aiUsed: boolean;
							model: string;
							reason: string;
						};
					};
					expect(studyBody.data.aiUsed).toBe(false);
					expect(studyBody.data.model).toBe("grounded-rules");
					expect(studyBody.data.reason).toBe("unavailable");

					const blocked = await observeApi(
						"search",
						new Request("http://localhost/api/geographies?q=hue"),
						async () => Response.json({ ok: true }),
					);
					expect(blocked.status).toBe(503);
				},
			);
		} finally {
			poolSpy.mockRestore();
			warnSpy.mockRestore();
			infoSpy.mockRestore();
		}
	});

	test("falls back to local quota in production when trusted proxy is set and Postgres throws", async () => {
		const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
		const infoSpy = spyOn(console, "info").mockImplementation(() => {});
		const poolSpy = spyOn(poolModule, "databasePool").mockImplementation(() => {
			throw new Error("connection refused");
		});
		try {
			await withEnv(
				{
					...keylessEnv,
					NODE_ENV: "production",
					ECOM_TRUSTED_PROXY_TOKEN: undefined,
					ECOM_ALLOW_DIRECT_INGRESS: "1",
				},
				async () => {
					const response = await POST(
						studyRequest({
							page: "atlas",
							locale: "vi",
							question: "Tóm tắt địa bàn",
							consent: false,
							scope: {
								wards: ["19789"],
								centers: [],
								industry: "cafe",
								radiusKm: 0.5,
							},
						}),
					);
					expect(response.status).toBe(200);
					const body = (await response.json()) as {
						data: { aiUsed: boolean; reason: string };
					};
					expect(body.data.aiUsed).toBe(false);
					expect(body.data.reason).toBe("no-consent");
				},
			);
		} finally {
			poolSpy.mockRestore();
			warnSpy.mockRestore();
			infoSpy.mockRestore();
		}
	});

	test("preserves masked-PII warning when client redactedKinds is forwarded and masks raw coordinates", async () => {
		await withEnv(keylessEnv, async () => {
			const response = await POST(
				studyRequest({
					page: "map",
					locale: "vi",
					question: "Gọi [số điện thoại đã ẩn] tại 16.4695, 107.5983",
					consent: false,
					redactedKinds: ["phone"],
					scope: {
						wards: ["19789"],
						centers: [],
						industry: "cafe",
						radiusKm: 0.5,
					},
				}),
			);
			expect(response.status).toBe(200);
			const body = (await response.json()) as {
				data: { warnings: string[] };
			};
			expect(body.data.warnings.join(" ")).toContain("ẩn thông tin cá nhân");
			expect(body.data.warnings.join(" ")).toContain("tọa độ");
		});
	});

	test("rejects invalid payloads with 400", async () => {
		const response = await POST(
			studyRequest({
				page: "unknown",
				locale: "vi",
				question: "",
				consent: false,
				scope: {
					wards: ["19789"],
					centers: [],
					industry: "cafe",
					radiusKm: 0.5,
				},
			}),
		);
		expect(response.status).toBe(400);
	});
});
