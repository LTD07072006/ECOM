import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { HueSkeleton } from "../../src/features/hue/HueSkeleton";

for (const page of [
	"map",
	"atlas",
	"customers",
	"compare",
	"fieldwork",
	"heritage",
] as const) {
	test(`${page} reserves its workspace without interactive placeholders`, () => {
		const html = renderToStaticMarkup(<HueSkeleton page={page} />);
		expect(html).toContain(`data-hue-loading="${page}"`);
		expect(html).toContain('aria-hidden="true"');
		expect(html.match(/hue-loading-canvas/g)?.length).toBe(
			page === "compare" ? 2 : 1,
		);
		expect(html.includes("study-grid")).toBe(
			["atlas", "customers", "fieldwork"].includes(page),
		);
		expect(html).not.toMatch(/<(button|input|a)\b/);
	});
}
