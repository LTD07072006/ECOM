import { describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveChatSettings } from "../../src/features/ai/admin-settings";
import { runInvestorChat } from "../../src/features/ai/investor-chat";
import { searchParcels } from "../../src/features/parcels/repository";

const run = process.env.RUN_DB_TESTS === "1";

describe.skipIf(!run)(
	"grounded multi-turn investor chat on live PostgreSQL",
	() => {
		test("managed chat is opt-in, strict and uses the saved order instead of environment defaults", async () => {
			const dir = await mkdtemp(join(tmpdir(), "ecom-chat-"));
			const calls: { model: string; strict: boolean }[] = [];
			let adviceRequest = "";
			let replaceFallback = false;
			let replacement: Promise<void> | undefined;
			const server = Bun.serve({
				hostname: "127.0.0.1",
				port: 0,
				async fetch(request) {
					const body = (await request.json()) as {
						model: string;
						messages: { content: string }[];
					};
					if (body.model === "zai/glm-5.3") {
						adviceRequest = JSON.stringify(body);
						return Response.json({
							choices: [
								{
									message: {
										content: JSON.stringify({
											answer:
												"Với mặt bằng 25 m², hỏi chủ nhà về thời hạn thuê.",
											suggestInquiry: false,
										}),
									},
								},
							],
						});
					}
					calls.push({
						model: body.model,
						strict: body.messages[0].content.includes("Strict truthfulness"),
					});
					if (replaceFallback) {
						replaceFallback = false;
						replacement = (async () => {
							await saveChatSettings([]);
							await saveChatSettings(["zai/qa-first", "custom-team/qa-model"], {
								"custom-team": env.ECOM_AI_PROVIDER_URLS,
							});
						})();
						await replacement;
					}
					return new Response(null, { status: 503 });
				},
			});
			const base = `http://127.0.0.1:${server.port}/v1`;
			const env = {
				ECOM_AI_SETTINGS_DIR: dir,
				ECOM_AI_PROVIDER_URLS: "https://gateway.example/v1",
				ECOM_AI_CHAT_PROVIDER: "cliproxy",
				ECOM_AI_CHAT_MODE: "hybrid",
				CLIPROXY_BASE_URL: base,
				CLIPROXY_API_KEY: "qa",
				CLIPROXY_CHAT_MODELS: "codex/qa-next",
			};
			const old = new Map(Object.keys(env).map((k) => [k, process.env[k]]));
			const ask = (useAi: boolean, anonymous = false) =>
				runInvestorChat({
					useAi,
					anonymous,
					locale: "vi",
					messages: [
						{
							role: "user",
							content: "So sánh Hà Nội và Hải Phòng cho ngành bán lẻ (retail)",
						},
					],
				});
			try {
				Object.assign(process.env, env);
				expect((await ask(true)).model).toBe("grounded-rules");
				await writeFile(join(dir, "chat.json"), "{bad");
				expect((await ask(true)).model).toBe("grounded-rules");
				await saveChatSettings(["zai/glm-5.3"]);
				const advisory = await runInvestorChat({
					useAi: true,
					anonymous: true,
					locale: "vi",
					messages: [
						{
							role: "user",
							content:
								"Trước khi thuê mặt bằng 25 m² mở quán cà phê ở Hà Nội, tôi nên hỏi chủ nhà 3 câu gì?",
						},
					],
				});
				expect(advisory.model).toBe("zai/glm-5.3");
				expect(advisory.context.intents).toEqual(["general_help"]);
				expect(advisory.citations).toEqual([]);
				expect(advisory.suggestedFollowUps).toEqual([]);
				expect(adviceRequest).toContain("practical general guidance");
				expect(adviceRequest).toContain("json_object");
				const models = [
					"codex/qa-main",
					"zai/qa-first",
					"codex-team/qa-next",
					"zai/qa-last",
				];
				await saveChatSettings(models);
				expect((await ask(false)).model).toBe("grounded-rules");
				expect(calls).toEqual([]);
				expect((await ask(true)).model).toBe("grounded-rules");
				expect(calls).toEqual(models.map((model) => ({ model, strict: true })));
				calls.length = 0;
				await ask(true, true);
				expect(calls.map((c) => c.model)).toEqual([
					"zai/qa-first",
					"zai/qa-last",
				]);
				const custom = "custom-team/qa-model";
				await saveChatSettings([custom, "codex-team/qa-next"], {
					"custom-team": env.ECOM_AI_PROVIDER_URLS,
				});
				calls.length = 0;
				await ask(true);
				expect(calls.map((c) => c.model)).toEqual([
					custom,
					"codex-team/qa-next",
				]);
				calls.length = 0;
				expect((await ask(true, true)).model).toBe("grounded-rules");
				expect(calls).toEqual([]);
				await saveChatSettings(["zai/qa-first", custom], {
					"custom-team": env.ECOM_AI_PROVIDER_URLS,
				});
				replaceFallback = true;
				await ask(true);
				// The first save aborts the request before the gateway handler finishes.
				expect(replacement).toBeDefined();
				await replacement;
				expect(calls.map((c) => c.model)).toEqual(["zai/qa-first"]);
				delete process.env.ECOM_AI_SETTINGS_DIR;
				await ask(true);
				expect(calls.at(-1)).toEqual({ model: "codex/qa-next", strict: false });
				process.env.ECOM_AI_CHAT_PROVIDER = "cliproxy";
				calls.length = 0;
				expect((await ask(true, true)).model).toBe("grounded-rules");
				expect(calls).toEqual([]);
				process.env.CLIPROXY_CHAT_MODELS = "codex/qa-next,zai/qa-first";
				await ask(true, true);
				expect(calls).toEqual([{ model: "zai/qa-first", strict: false }]);
			} finally {
				server.stop(true);
				for (const [k, v] of old)
					if (v === undefined) delete process.env[k];
					else process.env[k] = v;
				await rm(dir, { recursive: true, force: true });
			}
		});
		test("default comparison provinces do not hide parcels elsewhere", async () => {
			const listed = await searchParcels(
				{ leaseStatuses: ["available", "reserved", "unknown"] },
				8,
			);
			expect(new Set(listed.map((p) => p.provinceCode)).size).toBeGreaterThan(
				1,
			);
			const reply = await runInvestorChat({
				messages: [
					{ role: "user", content: "So sánh các lô đất công nghiệp trên 5 ha" },
				],
				locale: "vi",
				useClaude: false,
			});
			expect(
				reply.citations
					.map((c) => c.id)
					.filter((id) => id.startsWith("parcel-"))
					.sort(),
			).toEqual(listed.map((p) => `parcel-${p.id}`).sort());
		});
		test("carries province and retail sector context across turns and cites published legal/survey gaps", async () => {
			const turn1 = await runInvestorChat({
				messages: [
					{
						role: "user",
						content:
							"So sánh Hà Nội và Hải Phòng cho ngành bán lẻ (retail), ẩn SĐT 0912345678",
					},
				],
				locale: "vi",
				useClaude: false,
			});

			expect(turn1.model).toBe("grounded-rules");
			expect(turn1.context.provinceCodes).toEqual(["01", "31"]);
			expect(turn1.context.sector).toBe("retail");
			expect(turn1.warnings.some((w) => w.includes("91/2025/QH15"))).toBe(true);
			expect(turn1.answer).toContain("Hà Nội");
			expect(turn1.answer).toContain("Hải Phòng");
			expect(turn1.citations.length).toBeGreaterThan(0);

			const turn2 = await runInvestorChat({
				messages: [
					{
						role: "user",
						content: "So sánh Hà Nội và Hải Phòng cho ngành bán lẻ (retail)",
					},
					{ role: "assistant", content: turn1.answer },
					{
						role: "user",
						content:
							"Cho biết điều kiện pháp lý và khảo sát nhu cầu khách hàng hiện có?",
					},
				],
				locale: "vi",
				useClaude: false,
			});

			expect(turn2.context.provinceCodes).toEqual(["01", "31"]);
			expect(turn2.context.sector).toBe("retail");
			expect(turn2.answer).toContain("342/2026/NĐ-CP");
			expect(turn2.answer).toContain("122/2025/QH15");
			expect(turn2.answer).toContain("chưa có nghiên cứu khảo sát thực tế");
			expect(turn2.suggestInquiry).toBe(true);
			expect(turn2.context.geographyIds).toHaveLength(2);
		});
	},
);
