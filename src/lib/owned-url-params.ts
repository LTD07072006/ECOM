/**
 * Replace only the query keys the current workspace owns and delete the ones it
 * no longer sets, so keys owned elsewhere (`lang`, `campaign`, ...) survive.
 */
export function applyOwnedParams(
	url: URL,
	keys: readonly string[],
	next: URLSearchParams,
): void {
	for (const key of keys) {
		const value = next.get(key);
		if (value === null) url.searchParams.delete(key);
		else url.searchParams.set(key, value);
	}
}
