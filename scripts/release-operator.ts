import { z } from "zod";
import { closeDatabasePool } from "../src/db/pool";
import { verifyOperatorToken } from "../src/features/releases/authorization";
import {
	applyReleaseAction,
	releaseOverview,
} from "../src/features/releases/operations";

const [action, batchId, rawNote, ...extra] = process.argv.slice(2);
const note = rawNote?.trim();
const mutation =
	action === "approve" || action === "publish" || action === "retire";

async function run() {
	if (
		extra.length ||
		(action === "list"
			? batchId !== undefined
			: !mutation ||
				!z.uuid().safeParse(batchId).success ||
				!note ||
				note.length > 500)
	) {
		throw new Error(
			"Usage: bun run db:release list | <approve|publish|retire> <batch UUID> '<audit note>' (operator token on stdin)",
		);
	}
	if (process.stdin.isTTY)
		throw new Error(
			"Supply the operator token on stdin, not on the command line.",
		);
	const operator = verifyOperatorToken((await Bun.stdin.text()).trim());
	if (!operator) throw new Error("Invalid operator token.");
	try {
		if (action === "list")
			console.log(JSON.stringify(await releaseOverview(), null, 2));
		else if (mutation && batchId && note) {
			const result = await applyReleaseAction(
				batchId,
				action,
				operator.role,
				note,
				operator.actor,
			);
			if (result.status !== 200) throw new Error(result.message);
			console.log(JSON.stringify({ action, batchId, status: result.status }));
		}
	} finally {
		await closeDatabasePool();
	}
}

try {
	await run();
} catch (error) {
	console.error(
		error instanceof Error ? error.message : "Release operation failed.",
	);
	process.exitCode = 1;
}
