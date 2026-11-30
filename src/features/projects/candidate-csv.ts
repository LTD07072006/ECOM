import {
	CANDIDATE_ADDRESS_LIMIT,
	CANDIDATE_BATCH_LIMIT,
	CANDIDATE_NAME_LIMIT,
	PROJECT_CANDIDATE_LIMIT,
	type CandidateDraft,
	type CandidateLocation,
	candidateIndex,
	cleanCandidateText,
	isDuplicateCandidate,
} from "./candidates";

type CsvCellRow = { line: number; cells: string[]; malformed: boolean };
type DraftRow = {
	line: number;
	name: string;
	address: string;
	point?: CandidateLocation;
	error?: RowState;
};
export type LookupOption = CandidateLocation & { label: string };
export type AddressLookup =
	| { options: LookupOption[]; selected: number | null }
	| { failed: true };
type RowState =
	| "ready"
	| "malformed"
	| "columns"
	| "invalidName"
	| "invalidAddress"
	| "invalidCoordinates"
	| "noLocation"
	| "needsLookup"
	| "chooseMatch"
	| "noMatch"
	| "lookupFailed"
	| "duplicate"
	| "capacity";
type PreviewRow = DraftRow & { status: RowState; candidate?: CandidateDraft };

function readRecords(text: string, delimiter: string): CsvCellRow[] {
	const records: CsvCellRow[] = [];
	let cells: string[] = [];
	let value = "";
	let line = 1;
	let firstLine = 1;
	let state: "field" | "quoted" | "closed" = "field";
	let malformed = false;
	for (let index = 0; index < text.length; index++) {
		const char = text[index];
		// A synthetic final newline commits the last record, including an unclosed quote.
		const end = index === text.length - 1;
		if (state === "quoted" && !end) {
			if (char === '"') state = "closed";
			else {
				value += char;
				if (char === "\n") line++;
			}
			continue;
		}
		if (state === "closed" && char === '"' && text[index - 1] === '"') {
			value += char;
			state = "quoted";
		} else if (char === delimiter || char === "\n") {
			malformed ||= state === "quoted";
			cells.push(value);
			state = "field";
			value = "";
			if (char === "\n") {
				if (malformed || cells.some((cell) => cell.trim())) {
					records.push({ line: firstLine, cells, malformed });
				}
				if (records.length > CANDIDATE_BATCH_LIMIT + 1) return records;
				cells = [];
				malformed = false;
				firstLine = ++line;
			}
		} else if (state === "closed") {
			if (char !== " " && char !== "\t") malformed = true;
		} else if (char === '"' && !value) {
			state = "quoted";
		} else {
			if (char === '"') malformed = true;
			value += char;
		}
	}
	return records;
}

const aliases = {
	name: ["name", "ten", "ten ung vien", "ten dia diem"],
	address: ["address", "dia chi"],
	latitude: ["latitude", "lat", "vi do"],
	longitude: ["longitude", "lng", "lon", "kinh do"],
} as const;

function headerValue(value: string) {
	return cleanCandidateText(value)
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/đ/g, "d")
		.replace(/_/g, " ");
}

function headers(row: CsvCellRow | undefined) {
	if (!row || row.malformed) return null;
	const columns = row.cells.map(headerValue);
	const entries = Object.entries(aliases).map(
		([column, names]) =>
			[
				column,
				columns.flatMap((value, index) =>
					names.some((name) => name === value) ? [index] : [],
				),
			] as const,
	);
	if (entries.some(([, matches]) => matches.length > 1)) return null;
	const indexes = Object.fromEntries(
		entries.map(([column, matches]) => [column, matches[0] ?? -1]),
	) as Record<keyof typeof aliases, number>;
	if (
		indexes.name < 0 ||
		(indexes.address < 0 && (indexes.latitude < 0 || indexes.longitude < 0))
	)
		return null;
	return indexes;
}

function coordinate(raw: string, limit: number) {
	if (!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(raw)) return null;
	const value = Number(raw.replace(",", "."));
	return Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

export function parseCandidateCsv(
	csv: string,
): { rows: DraftRow[] } | { error: "headers" | "empty" | "rowLimit" } {
	const text = `${csv.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")}\n`;
	let records = readRecords(text, ",");
	let indexes = headers(records[0]);
	if (!indexes) {
		records = readRecords(text, ";");
		indexes = headers(records[0]);
		if (!indexes) return { error: records.length ? "headers" : "empty" };
	}
	const [header, ...data] = records;
	if (data.length > CANDIDATE_BATCH_LIMIT) return { error: "rowLimit" };
	if (!data.length) return { error: "empty" };
	const positions = indexes;
	return {
		rows: data.map((row): DraftRow => {
			const get = (column: keyof typeof aliases) =>
				cleanCandidateText(row.cells[positions[column]] ?? "");
			const name = get("name");
			const address = get("address");
			const draft = { line: row.line, name, address };
			if (row.malformed) return { ...draft, error: "malformed" };
			if (row.cells.length !== header.cells.length)
				return { ...draft, error: "columns" };
			if (!name || name.length > CANDIDATE_NAME_LIMIT || /\p{Cc}/u.test(name))
				return { ...draft, error: "invalidName" };
			if (address.length > CANDIDATE_ADDRESS_LIMIT || /\p{Cc}/u.test(address))
				return { ...draft, error: "invalidAddress" };
			const lng = get("longitude");
			const lat = get("latitude");
			if (lng || lat) {
				const longitude = coordinate(lng, 180);
				const latitude = coordinate(lat, 90);
				return longitude === null || latitude === null
					? { ...draft, error: "invalidCoordinates" }
					: { ...draft, point: { longitude, latitude } };
			}
			return address ? draft : { ...draft, error: "noLocation" };
		}),
	};
}

export function previewCandidateRows(
	rows: readonly DraftRow[],
	lookups: ReadonlyMap<number, AddressLookup>,
	existing: readonly CandidateDraft[],
): PreviewRow[] {
	const index = candidateIndex(existing);
	let available = PROJECT_CANDIDATE_LIMIT - existing.length;
	return rows.map((row): PreviewRow => {
		if (row.error) return { ...row, status: row.error };
		const lookup = lookups.get(row.line);
		if (!row.point && lookup && "failed" in lookup)
			return { ...row, status: "lookupFailed" };
		const options = lookup && "options" in lookup ? lookup.options : [];
		const selected = lookup && "selected" in lookup ? lookup.selected : null;
		const point =
			row.point ?? (selected === null ? undefined : options[selected]);
		if (!point)
			return {
				...row,
				status: !lookup
					? "needsLookup"
					: options.length
						? "chooseMatch"
						: "noMatch",
			};
		const candidate = {
			name: row.name,
			address: row.address,
			longitude: point.longitude,
			latitude: point.latitude,
		};
		if (isDuplicateCandidate(index, candidate))
			return { ...row, status: "duplicate", candidate };
		if (available <= 0) return { ...row, status: "capacity", candidate };
		available--;
		return { ...row, status: "ready", candidate };
	});
}
