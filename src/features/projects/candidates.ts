export const CANDIDATE_BATCH_LIMIT = 100;
export const PROJECT_CANDIDATE_LIMIT = 500;
export const CANDIDATE_CSV_BYTES = 256_000;
export const CANDIDATE_NAME_LIMIT = 120;
export const CANDIDATE_ADDRESS_LIMIT = 300;

export type CandidateLocation = { longitude: number; latitude: number };
export type CandidateDraft = CandidateLocation & {
	name: string;
	address: string;
};
export type ProjectCandidate = CandidateDraft & { id: string };

export function cleanCandidateText(value: string) {
	return value.trim().replace(/\s+/g, " ");
}

function comparable(value: string) {
	return cleanCandidateText(value).normalize("NFC").toLowerCase();
}

export function candidateKeys(candidate: CandidateDraft) {
	const name = comparable(candidate.name);
	const address = comparable(candidate.address);
	const point = [candidate.longitude, candidate.latitude].map((coordinate) =>
		Math.round(coordinate * 100_000),
	);
	return [
		JSON.stringify([name, ...point]),
		...(address ? [JSON.stringify([name, address])] : []),
	];
}

export function candidateIndex(existing: readonly CandidateDraft[]) {
	return new Set(existing.flatMap(candidateKeys));
}

export function isDuplicateCandidate(
	index: Set<string>,
	candidate: CandidateDraft,
) {
	const keys = candidateKeys(candidate);
	if (keys.some((key) => index.has(key))) return true;
	for (const key of keys) index.add(key);
	return false;
}
