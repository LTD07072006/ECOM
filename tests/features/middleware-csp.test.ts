import { expect, test } from "bun:test";
import { buildContentSecurityPolicy } from "../../src/middleware";

test("allows same-origin Next client chunks without strict-dynamic blocking them", () => {
	const policy = buildContentSecurityPolicy("test-nonce");

	expect(policy).toContain("script-src 'self'");
	expect(policy).not.toContain("'strict-dynamic'");
});
