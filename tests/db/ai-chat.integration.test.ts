import { describe, expect, test } from "bun:test";
import { runInvestorChat } from "../../src/features/ai/investor-chat";

const run = process.env.RUN_DB_TESTS === "1";

describe.skipIf(!run)(
	"grounded multi-turn investor chat on live PostgreSQL",
	() => {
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
