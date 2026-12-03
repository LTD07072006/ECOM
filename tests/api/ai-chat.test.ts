import { expect, test } from "bun:test";
import { POST } from "../../src/app/api/ai/chat/route";

test("POST /api/ai/chat rejects non-JSON requests with 415", async () => {
	const response = await POST(
		new Request("http://localhost/api/ai/chat", {
			method: "POST",
			headers: { "content-type": "text/plain" },
			body: "hello",
		}),
	);
	expect(response.status).toBe(415);
});

test("POST /api/ai/chat rejects unexpected query parameters, empty messages, >12 turns, and assistant final turn", async () => {
	const badQuery = await POST(
		new Request("http://localhost/api/ai/chat?debug=1", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				messages: [{ role: "user", content: "So sánh Hà Nội" }],
			}),
		}),
	);
	expect(badQuery.status).toBe(400);

	const emptyMsgs = await POST(
		new Request("http://localhost/api/ai/chat", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ messages: [] }),
		}),
	);
	expect(emptyMsgs.status).toBe(400);

	const assistantLast = await POST(
		new Request("http://localhost/api/ai/chat", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				messages: [
					{ role: "user", content: "Hà Nội" },
					{ role: "assistant", content: "Trả lời" },
				],
			}),
		}),
	);
	expect(assistantLast.status).toBe(400);

	const tooManyTurns = await POST(
		new Request("http://localhost/api/ai/chat", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				messages: Array.from({ length: 13 }, (_, idx) => ({
					role: idx % 2 === 0 ? "user" : "assistant",
					content: `Turn ${idx + 1}`,
				})),
			}),
		}),
	);
	expect(tooManyTurns.status).toBe(400);
});

test("POST /api/ai/chat rejects oversized payloads (>16 KB) with 413", async () => {
	const largeBody = JSON.stringify({
		messages: [{ role: "user", content: "a".repeat(900) }],
		padding: "x".repeat(17_000),
	});
	const response = await POST(
		new Request("http://localhost/api/ai/chat", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: largeBody,
		}),
	);
	expect(response.status).toBe(413);
});
