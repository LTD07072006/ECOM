export type ImportRowInput = Record<string, string>;

export type ImportCandidate = { name: string; lat: number; lng: number };

export type ImportRowResult =
	| {
			line: number;
			ok: true;
			name: string;
			address: string | null;
			lat: number;
			lng: number;
			duplicateOf: "file" | "project" | null;
			duplicateLine?: number;
	  }
	| { line: number; ok: false; errors: string[] };

export const IMPORT_MAX_ROWS = 2000;

const NAME_ALIASES = new Set(["name", "ten", "ten_diem"]);
const ADDRESS_ALIASES = new Set(["address", "dia_chi"]);
const LAT_ALIASES = new Set(["lat", "latitude", "vi_do"]);
const LNG_ALIASES = new Set(["lng", "lon", "long", "longitude", "kinh_do"]);
const EARTH_RADIUS_METRES = 6_371_000;

export function parseCsv(text: string): {
	headers: string[];
	rows: ImportRowInput[];
} {
	const withoutBom = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
	const delimiter = detectDelimiter(withoutBom);
	const records = readRecords(withoutBom, delimiter).filter(
		(record) => !record.every((field) => field === ""),
	);

	if (records.length === 0) {
		return { headers: [], rows: [] };
	}

	const headers = records[0].map((header) => header.trim());
	const rows = records.slice(1).map((record) => {
		const row: ImportRowInput = {};
		for (let index = 0; index < headers.length; index += 1) {
			row[headers[index]] = record[index] ?? "";
		}
		return row;
	});

	return { headers, rows };
}

export function validateImportFile(rows: ImportRowInput[]): ImportRowResult[] {
	const results: ImportRowResult[] = [];
	const rowsToProcess = rows.slice(0, IMPORT_MAX_ROWS);
	const validRows: Extract<ImportRowResult, { ok: true }>[] = [];

	for (let index = 0; index < rowsToProcess.length; index += 1) {
		const row = rowsToProcess[index];
		const line = index + 2;
		const name = sanitizeFormulaValue(
			getColumn(row, NAME_ALIASES).trim(),
		).trim();
		const addressValue = sanitizeFormulaValue(
			getColumn(row, ADDRESS_ALIASES).trim(),
		).trim();
		const address = addressValue === "" ? null : addressValue;
		const latText = getColumn(row, LAT_ALIASES).trim();
		const lngText = getColumn(row, LNG_ALIASES).trim();
		const errors: string[] = [];

		if (name === "") {
			errors.push("Thiếu tên");
		} else if ([...name].length > 200) {
			errors.push("Tên quá dài (tối đa 200 ký tự)");
		}
		if (address !== null && [...address].length > 300) {
			errors.push("Địa chỉ quá dài (tối đa 300 ký tự)");
		}

		const hasLat = latText !== "";
		const hasLng = lngText !== "";
		const lat = parseCoordinate(latText);
		const lng = parseCoordinate(lngText);
		if (hasLat && lat === null) {
			errors.push("Vĩ độ không hợp lệ");
		}
		if (hasLng && lng === null) {
			errors.push("Kinh độ không hợp lệ");
		}
		if (!hasLat || !hasLng) {
			errors.push("Thiếu tọa độ (chưa hỗ trợ geocode địa chỉ)");
		}
		if (
			lat !== null &&
			lng !== null &&
			(lat < 8 || lat > 24 || lng < 102 || lng > 110)
		) {
			errors.push("Tọa độ nằm ngoài Việt Nam (vĩ độ 8–24, kinh độ 102–110)");
		}

		if (errors.length > 0) {
			results.push({ line, ok: false, errors });
			continue;
		}

		const candidate: Extract<ImportRowResult, { ok: true }> = {
			line,
			ok: true,
			name,
			address,
			lat: lat as number,
			lng: lng as number,
			duplicateOf: null,
		};
		const normalizedName = normalizeName(candidate.name);

		const fileDuplicate = validRows.find((previous) =>
			isDuplicate(
				normalizedName,
				candidate.lat,
				candidate.lng,
				normalizeName(previous.name),
				previous.lat,
				previous.lng,
			),
		);
		if (fileDuplicate) {
			candidate.duplicateOf = "file";
			candidate.duplicateLine = fileDuplicate.line;
		}

		results.push(candidate);
		validRows.push(candidate);
	}

	if (rows.length > IMPORT_MAX_ROWS) {
		results.push({
			line: 0,
			ok: false,
			errors: ["Tệp vượt quá 2000 dòng; chỉ xử lý 2000 dòng đầu"],
		});
	}
	return results;
}

/** Re-check importable rows against the project shortlist; file duplicates keep their label. */
export function applyProjectDuplicates(
	rows: readonly ImportRowResult[],
	existing: readonly ImportCandidate[],
): ImportRowResult[] {
	return rows.map((row) => {
		if (!row.ok || row.duplicateOf !== null) return row;
		const normalizedName = normalizeName(row.name);
		const duplicate = existing.some((item) =>
			isDuplicate(
				normalizedName,
				row.lat,
				row.lng,
				normalizeName(item.name),
				item.lat,
				item.lng,
			),
		);
		return duplicate ? { ...row, duplicateOf: "project" } : row;
	});
}

/** Preview composition: parse, validate and classify against the read-only shortlist. */
export function validateImportRows(
	rows: ImportRowInput[],
	existing: ImportCandidate[],
): ImportRowResult[] {
	return applyProjectDuplicates(validateImportFile(rows), existing);
}

export function summarizeImport(results: ImportRowResult[]): {
	valid: number;
	invalid: number;
	duplicates: number;
} {
	return results.reduce(
		(summary, result) => {
			if (!result.ok) {
				summary.invalid += 1;
			} else if (result.duplicateOf === null) {
				summary.valid += 1;
			} else {
				summary.duplicates += 1;
			}
			return summary;
		},
		{ valid: 0, invalid: 0, duplicates: 0 },
	);
}

function detectDelimiter(text: string): "," | ";" {
	let inQuotes = false;
	let commas = 0;
	let semicolons = 0;
	for (let index = 0; index < text.length; index += 1) {
		const character = text[index];
		if (character === '"') {
			if (inQuotes && text[index + 1] === '"') {
				index += 1;
			} else {
				inQuotes = !inQuotes;
			}
		} else if (!inQuotes && (character === "\n" || character === "\r")) {
			break;
		} else if (!inQuotes && character === ",") {
			commas += 1;
		} else if (!inQuotes && character === ";") {
			semicolons += 1;
		}
	}
	return semicolons > commas ? ";" : ",";
}

function readRecords(text: string, delimiter: "," | ";"): string[][] {
	const records: string[][] = [];
	let record: string[] = [];
	let field = "";
	let inQuotes = false;
	const finishField = () => {
		record.push(field);
		field = "";
	};
	const finishRecord = () => {
		finishField();
		records.push(record);
		record = [];
	};

	for (let index = 0; index < text.length; index += 1) {
		const character = text[index];
		if (character === '"') {
			if (inQuotes && text[index + 1] === '"') {
				field += '"';
				index += 1;
			} else {
				inQuotes = !inQuotes;
			}
		} else if (inQuotes) {
			field += character;
		} else if (character === delimiter) {
			finishField();
		} else if (character === "\n") {
			finishRecord();
		} else if (character === "\r") {
			if (text[index + 1] === "\n") {
				index += 1;
			}
			finishRecord();
		} else {
			field += character;
		}
	}
	if (field !== "" || record.length > 0) {
		finishRecord();
	}
	return records;
}

function normalizeHeader(value: string): string {
	return value
		.replace(/[Đđ]/g, "d")
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[\s-]+/g, "_");
}

function getColumn(row: ImportRowInput, aliases: Set<string>): string {
	for (const [header, value] of Object.entries(row)) {
		if (aliases.has(normalizeHeader(header))) {
			return value;
		}
	}
	return "";
}

function sanitizeFormulaValue(value: string): string {
	if (value.length > 1 && "=+-@".includes(value[0]) && !/\d/.test(value[1])) {
		return value.slice(1);
	}
	return value;
}

function parseCoordinate(value: string): number | null {
	if (value === "") {
		return null;
	}
	let normalized = value;
	if (normalized.includes(",")) {
		if (
			normalized.includes(".") ||
			normalized.indexOf(",") !== normalized.lastIndexOf(",")
		) {
			return null;
		}
		normalized = normalized.replace(",", ".");
	}
	if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) {
		return null;
	}
	const number = Number(normalized);
	return Number.isFinite(number) ? number : null;
}

function normalizeName(name: string): string {
	return name
		.replace(/[Đđ]/g, "d")
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.trim()
		.replace(/\s+/g, " ");
}

function isDuplicate(
	name: string,
	lat: number,
	lng: number,
	otherName: string,
	otherLat: number,
	otherLng: number,
): boolean {
	const distance = distanceMetres(lat, lng, otherLat, otherLng);
	return (name === otherName && distance <= 50) || distance <= 10;
}

function distanceMetres(
	lat1: number,
	lng1: number,
	lat2: number,
	lng2: number,
): number {
	const lat1Radians = (lat1 * Math.PI) / 180;
	const lat2Radians = (lat2 * Math.PI) / 180;
	const deltaLat = ((lat2 - lat1) * Math.PI) / 180;
	const deltaLng = ((lng2 - lng1) * Math.PI) / 180;
	const haversine =
		Math.sin(deltaLat / 2) ** 2 +
		Math.cos(lat1Radians) * Math.cos(lat2Radians) * Math.sin(deltaLng / 2) ** 2;
	return 2 * EARTH_RADIUS_METRES * Math.asin(Math.sqrt(Math.min(1, haversine)));
}
