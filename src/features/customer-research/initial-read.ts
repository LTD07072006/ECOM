import { admitProfileRequest } from "../../lib/api-operations";
import { loadPersistedCustomerResearchRecords } from "./repository";

const TIMEOUT_MS = 5_000;
const UNAVAILABLE = { mode: "unavailable" as const, records: [] };
// Reserve capacity for the other users of the five-connection pool.
let activeReads = 0;

export async function readInitialCustomerResearch(requestHeaders: Headers) {
	if (activeReads >= 2) return UNAVAILABLE;
	activeReads += 1;
	const controller = new AbortController();
	const deadlineAt = Date.now() + TIMEOUT_MS;
	const work = (async () => {
		const admission = await admitProfileRequest(
			new Request("http://localhost/customer-research", {
				headers: requestHeaders,
			}),
			controller.signal,
		);
		if (admission.untrusted || admission.wait || controller.signal.aborted)
			return UNAVAILABLE;
		return loadPersistedCustomerResearchRecords(undefined, {
			signal: controller.signal,
			deadlineAt,
		});
	})()
		.catch(() => UNAVAILABLE)
		.finally(() => {
			activeReads -= 1;
		});
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			work,
			new Promise<typeof UNAVAILABLE>((resolve) => {
				timer = setTimeout(() => {
					controller.abort();
					resolve(UNAVAILABLE);
				}, TIMEOUT_MS);
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}
