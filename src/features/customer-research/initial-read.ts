import { loadPersistedCustomerResearchRecords } from "./repository";
import type { CustomerResearchRecord } from "./types";

export interface InitialCustomerResearch {
	mode: "database" | "unavailable";
	records: CustomerResearchRecord[];
}

/**
 * Upper bound for the server-side initial read. The client keeps a manual retry,
 * so a slow PostGIS read must not hold the whole page render.
 */
export const INITIAL_RESEARCH_READ_TIMEOUT_MS = 5_000;

const UNAVAILABLE: InitialCustomerResearch = {
	mode: "unavailable",
	records: [],
};

/** Resolves to `fallback` when `work` misses the deadline, so SSR never stalls on PostGIS. */
export async function settleWithin<T>(
	work: Promise<T>,
	fallback: T,
	timeoutMs: number,
): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			work,
			new Promise<T>((resolve) => {
				timer = setTimeout(() => resolve(fallback), timeoutMs);
			}),
		]);
	} finally {
		if (timer) clearTimeout(timer);
	}
}

/** Bounded published-research read rendered with the page shell, before hydration. */
export function readInitialCustomerResearch(): Promise<InitialCustomerResearch> {
	return settleWithin(
		loadPersistedCustomerResearchRecords(),
		UNAVAILABLE,
		INITIAL_RESEARCH_READ_TIMEOUT_MS,
	);
}
