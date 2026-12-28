// Both the upstream SSE and our NDJSON stream can split UTF-8 across chunks.
export async function* chatLines(body: ReadableStream<Uint8Array>) {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let pending = "";
	try {
		for (;;) {
			const { value, done } = await reader.read();
			pending += decoder.decode(value, { stream: !done });
			if (done) break;
			if (pending.length > 512_000) throw new Error("Oversized chat event");
			const lines = pending.split("\n");
			pending = lines.pop() ?? "";
			for (const line of lines) if (line.trim()) yield line.trim();
		}
		if (pending.trim()) yield pending.trim();
	} finally {
		await reader.cancel().catch(() => {});
		reader.releaseLock();
	}
}

// Only publish the first JSON field, never reasoning, citations or raw JSON.
export function answerPrefix(raw: string) {
	const part = /^\s*\{\s*"answer"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(raw)?.[1];
	if (!part) return "";
	try {
		const text: string = JSON.parse(`"${part}"`);
		return text.replace(/[\uD800-\uDBFF]$/, "");
	} catch {
		return "";
	}
}

export async function readModelStream(
	body: ReadableStream<Uint8Array>,
	onText: (text: string) => void,
) {
	let raw = "",
		last = "",
		model = "",
		finished = false;
	for await (const line of chatLines(body)) {
		if (!line.startsWith("data:")) continue;
		const data = line.slice(5).trim();
		if (data === "[DONE]") {
			finished = true;
			break;
		}
		const event = JSON.parse(data);
		if (event.error) throw new Error("Model stream failed");
		if (typeof event.model === "string") model = event.model;
		const choice = event.choices?.[0];
		if (choice?.finish_reason && choice.finish_reason !== "stop")
			throw new Error("Incomplete answer");
		if (choice?.finish_reason === "stop") finished = true;
		const delta = choice?.delta?.content;
		if (typeof delta !== "string") continue;
		raw += delta;
		if (raw.length > 48000) throw new Error("Oversized model reply");
		const prefix = answerPrefix(raw);
		if (
			prefix.length > last.length &&
			prefix.length <= 4000 &&
			!/https?:/i.test(prefix)
		) {
			last = prefix;
			onText(prefix);
		}
	}
	if (!finished) throw new Error("Interrupted model response");
	return { model, choices: [{ message: { content: raw } }] };
}

export async function readChatResponse(
	res: Response,
	onText: (text: string) => void,
) {
	if (!res.headers.get("content-type")?.includes("application/x-ndjson"))
		return res.json().catch(() => null);
	if (!res.body) return null;
	for await (const line of chatLines(res.body)) {
		const event = JSON.parse(line);
		if (event.data || event.error) return event;
		if (typeof event.text === "string") onText(event.text);
	}
	return null;
}
