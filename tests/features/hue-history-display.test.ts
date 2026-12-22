import { expect, test } from "bun:test";
import {
	formatHistoryNumber,
	historyLabel,
} from "../../src/features/hue/research-flow/history-display";

test("history localizes decisions and rounds only the displayed score", () => {
	expect(historyLabel("undetermined", "vi")).toBe("Chưa đánh giá được");
	expect(historyLabel("deferred_capacity", "vi")).toContain("công suất");
	expect(historyLabel("defer", "vi")).toBe("Hoãn");
	expect(historyLabel("not_opened", "vi")).toBe("Chưa mở cửa");
	expect(historyLabel("defer", "en")).toBe("Defer");
	expect(historyLabel(null, "vi")).toBe("—");
	expect(formatHistoryNumber(76.129999, "vi")).toBe("76,13");
	expect(formatHistoryNumber(76.129999, "en")).toBe("76.13");
	expect(formatHistoryNumber(0, "vi")).toBe("0");
	expect(formatHistoryNumber(null, "vi")).toBe("—");
});
