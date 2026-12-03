import {
	CANONICAL_NEEDS_WANTS_CODES,
	type CanonicalNeedsWantsCode,
	resolveNeedsWantsIndicator,
} from "./survey-framework";
import { parseSurveyAggregateImport } from "./survey-import";

export type PilotSurveyAggregateOptions = {
	indicatorCode: CanonicalNeedsWantsCode;
	validProvinceCodes: ReadonlySet<string>;
	minSamplePerProvince?: number;
	positiveValues?: readonly string[];
	positiveOptionLabel?: string;
};

export type PilotSurveyAggregateRow = {
	provinceCode: string;
	sampleSize: number;
	optionLabel: string;
	valuePercent: number;
};

export type PilotSurveyAggregateSummary = {
	indicatorCode: CanonicalNeedsWantsCode;
	totalMatchingRows: number;
	validRespondents: number;
	excludedRespondents: number;
	exclusionReasons: Record<string, number>;
	provinces: {
		provinceCode: string;
		sampleSize: number;
		optionCount: number;
	}[];
	warnings: string[];
};

const PII_HEADER_NAMES = new Set([
	"email",
	"e_mail",
	"phone",
	"mobile",
	"tel",
	"sdt",
	"so_dien_thoai",
	"cccd",
	"cmnd",
	"id_card",
	"national_id",
	"full_name",
	"ho_ten",
	"hovaten",
	"name",
	"ten_khach",
	"address",
	"dia_chi",
	"tax_code",
	"mst",
]);

const EMAIL_VALUE_REGEX = /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/i;
const VN_PHONE_VALUE_REGEX = /(?:\+84|0)(?:3|5|7|8|9)\d{8}\b/;
const FALSE_FLAG_VALUES = new Set(["false", "0", "no", "khong", "không"]);
const DEFAULT_POSITIVE_VALUES = ["yes", "true", "1", "co", "có"];
const REQUIRED_COLUMNS = [
	"respondent_id",
	"province_code",
	"customer_type",
	"indicator_code",
	"response_value",
] as const;

function normalizeHeader(value: string): string {
	return value
		.trim()
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/đ/g, "d")
		.replace(/[\s-]+/g, "_");
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
	const cells: string[] = [];
	let cell = "";
	let quoted = false;
	for (let index = 0; index < line.length; index += 1) {
		const character = line[index];
		if (character === '"') {
			if (quoted && line[index + 1] === '"') {
				cell += '"';
				index += 1;
			} else {
				quoted = !quoted;
			}
		} else if (character === delimiter && !quoted) {
			cells.push(cell.trim());
			cell = "";
		} else {
			cell += character;
		}
	}
	if (quoted) throw new Error("CSV contains an unterminated quoted field.");
	cells.push(cell.trim());
	return cells;
}

function formatCsvCell(value: string): string {
	if (/[",\n\r]/.test(value)) {
		return `"${value.replace(/"/g, '""')}"`;
	}
	return value;
}

function containsPiiValue(cell: string): string | null {
	if (EMAIL_VALUE_REGEX.test(cell)) return "email address";
	const compactDigits = cell.replace(/[\s.-]/g, "");
	if (VN_PHONE_VALUE_REGEX.test(compactDigits)) return "phone number";
	return null;
}

export function aggregatePilotSurveyCsv(
	rawCsv: string,
	options: PilotSurveyAggregateOptions,
): {
	csv: string;
	rows: PilotSurveyAggregateRow[];
	summary: PilotSurveyAggregateSummary;
} {
	if (!CANONICAL_NEEDS_WANTS_CODES.includes(options.indicatorCode)) {
		throw new Error(`Unsupported indicatorCode: '${options.indicatorCode}'.`);
	}
	const spec = resolveNeedsWantsIndicator(options.indicatorCode);
	if (!spec) {
		throw new Error(
			`Unknown indicator specification: ${options.indicatorCode}`,
		);
	}

	const minSamplePerProvince = options.minSamplePerProvince ?? 30;
	if (!Number.isInteger(minSamplePerProvince) || minSamplePerProvince < 1) {
		throw new Error("minSamplePerProvince must be a positive integer.");
	}

	const positiveOptionLabel = (
		options.positiveOptionLabel ?? "Unmet need reported"
	).trim();
	if (!positiveOptionLabel || positiveOptionLabel.length > 120) {
		throw new Error(
			"positiveOptionLabel must be between 1 and 120 characters.",
		);
	}

	const positiveSet = new Set(
		(options.positiveValues ?? DEFAULT_POSITIVE_VALUES).map((v) =>
			v.trim().toLowerCase(),
		),
	);

	const lines = rawCsv
		.replace(/^\uFEFF/, "")
		.split(/\r?\n/)
		.map((line, index) => ({ line, rowNumber: index + 1 }))
		.filter(({ line }) => line.trim().length > 0);
	if (lines.length < 2) {
		throw new Error(
			"Raw pilot CSV must include a header and at least one row.",
		);
	}

	const delimiter = lines[0].line.includes("\t") ? "\t" : ",";
	const rawHeaders = parseDelimitedLine(lines[0].line, delimiter);
	const headers = rawHeaders.map((cell) => normalizeHeader(cell));

	for (const header of headers) {
		if (PII_HEADER_NAMES.has(header)) {
			throw new Error(
				`Law 91/2025/QH15 PII guard rejected prohibited column header '${header}'. Remove personal identifiers before aggregating.`,
			);
		}
	}

	if (new Set(headers).size !== headers.length) {
		throw new Error("Raw pilot CSV contains duplicate column names.");
	}

	const missing = REQUIRED_COLUMNS.filter((col) => !headers.includes(col));
	if (missing.length > 0) {
		throw new Error(`Raw pilot CSV requires columns: ${missing.join(", ")}.`);
	}

	const indexByCol = new Map(headers.map((h, idx) => [h, idx]));
	const parsedRows = lines.slice(1).map(({ line, rowNumber }) => {
		const cells = parseDelimitedLine(line, delimiter);
		if (cells.length !== headers.length) {
			throw new Error(
				`Invalid raw survey row ${rowNumber}: unexpected column count.`,
			);
		}
		for (const cell of cells) {
			const piiKind = containsPiiValue(cell);
			if (piiKind) {
				throw new Error(
					`Law 91/2025/QH15 PII guard rejected ${piiKind} on row ${rowNumber}.`,
				);
			}
		}
		const get = (column: string) => {
			const idx = indexByCol.get(column);
			return idx === undefined ? "" : (cells[idx]?.trim() ?? "");
		};
		return {
			rowNumber,
			respondentId: get("respondent_id"),
			provinceCode: get("province_code").padStart(2, "0"),
			customerType: get("customer_type").toLowerCase(),
			indicatorCode: get("indicator_code"),
			responseValue: get("response_value"),
			isValid: get("is_valid").toLowerCase(),
			exclusionReason: get("exclusion_reason"),
		};
	});

	const matchingRows = parsedRows.filter((row) => {
		const resolved = resolveNeedsWantsIndicator(row.indicatorCode);
		return resolved?.code === options.indicatorCode;
	});
	if (matchingRows.length === 0) {
		throw new Error(
			`Raw pilot CSV contains 0 rows matching indicator '${options.indicatorCode}'.`,
		);
	}

	const seenRespondents = new Set<string>();
	const exclusionReasons: Record<string, number> = {};
	let excludedRespondents = 0;

	type ValidEntry = {
		provinceCode: string;
		responseValue: string;
	};
	const validByProvince = new Map<string, ValidEntry[]>();

	for (const row of matchingRows) {
		if (!row.respondentId) {
			throw new Error(
				`Invalid raw survey row ${row.rowNumber}: respondent_id is required.`,
			);
		}
		if (seenRespondents.has(row.respondentId)) {
			throw new Error(
				`Duplicate respondent_id '${row.respondentId}' for ${options.indicatorCode} on row ${row.rowNumber}.`,
			);
		}
		seenRespondents.add(row.respondentId);

		if (!options.validProvinceCodes.has(row.provinceCode)) {
			throw new Error(
				`Invalid raw survey row ${row.rowNumber}: unknown province_code '${row.provinceCode}'.`,
			);
		}

		const explicitInvalid =
			row.isValid.length > 0 && FALSE_FLAG_VALUES.has(row.isValid);
		const effectivelyBlank =
			row.responseValue.length === 0 ||
			(spec.allowMultipleOptionsPerProvince &&
				row.responseValue.split(";").every((part) => part.trim().length === 0));
		if (explicitInvalid || effectivelyBlank) {
			excludedRespondents += 1;
			const reason =
				row.exclusionReason ||
				(explicitInvalid ? "marked_invalid" : "blank_response");
			exclusionReasons[reason] = (exclusionReasons[reason] ?? 0) + 1;
			continue;
		}

		if (row.customerType !== "b2c" && row.customerType !== "b2b") {
			throw new Error(
				`Invalid raw survey row ${row.rowNumber}: customer_type must be 'b2c' or 'b2b'.`,
			);
		}
		if (
			options.indicatorCode === "B2B_SUPPLIER_CRITERIA" &&
			row.customerType === "b2c"
		) {
			throw new Error(
				`Invalid raw survey row ${row.rowNumber}: B2B_SUPPLIER_CRITERIA cannot include customer_type 'b2c'.`,
			);
		}

		const bucket = validByProvince.get(row.provinceCode) ?? [];
		bucket.push({
			provinceCode: row.provinceCode,
			responseValue: row.responseValue,
		});
		validByProvince.set(row.provinceCode, bucket);
	}

	const validRespondents = [...validByProvince.values()].reduce(
		(sum, entries) => sum + entries.length,
		0,
	);
	if (validRespondents === 0) {
		throw new Error(
			`No valid respondents remain for ${options.indicatorCode} after exclusions.`,
		);
	}

	const aggregateRows: PilotSurveyAggregateRow[] = [];
	const provinceStats: PilotSurveyAggregateSummary["provinces"] = [];
	const warnings: string[] = [];

	const sortedProvinceCodes = [...validByProvince.keys()].sort((a, b) =>
		a.localeCompare(b),
	);

	for (const provinceCode of sortedProvinceCodes) {
		const entries = validByProvince.get(provinceCode) ?? [];
		const sampleSize = entries.length;
		if (sampleSize < minSamplePerProvince) {
			warnings.push(
				`Province ${provinceCode} has sampleSize=${sampleSize}, below minSamplePerProvince=${minSamplePerProvince}.`,
			);
		}

		if (!spec.allowMultipleOptionsPerProvince) {
			const positiveCount = entries.filter((entry) =>
				positiveSet.has(entry.responseValue.trim().toLowerCase()),
			).length;
			const valuePercent = Number(
				((positiveCount / sampleSize) * 100).toFixed(2),
			);
			aggregateRows.push({
				provinceCode,
				sampleSize,
				optionLabel: positiveOptionLabel,
				valuePercent,
			});
			provinceStats.push({
				provinceCode,
				sampleSize,
				optionCount: 1,
			});
		} else {
			const optionCounts = new Map<string, number>();
			const displayLabelByKey = new Map<string, string>();
			for (const entry of entries) {
				const rawOptions = entry.responseValue
					.split(";")
					.map((part) => part.trim())
					.filter((part) => part.length > 0);
				if (rawOptions.length === 0) continue;
				const seenOptionsForRespondent = new Set<string>();
				for (const option of rawOptions) {
					if (option.length > 120) {
						throw new Error(
							`Option label exceeds 120 characters in province ${provinceCode}: '${option.slice(0, 40)}...'`,
						);
					}
					const normalizedOption = option.toLowerCase();
					if (seenOptionsForRespondent.has(normalizedOption)) continue;
					seenOptionsForRespondent.add(normalizedOption);
					if (!displayLabelByKey.has(normalizedOption)) {
						displayLabelByKey.set(normalizedOption, option);
					}
					optionCounts.set(
						normalizedOption,
						(optionCounts.get(normalizedOption) ?? 0) + 1,
					);
				}
			}

			const provinceRows: PilotSurveyAggregateRow[] = [
				...optionCounts.entries(),
			]
				.map(([normalizedKey, count]) => ({
					provinceCode,
					optionLabel: displayLabelByKey.get(normalizedKey) ?? normalizedKey,
					sampleSize,
					valuePercent: Number(((count / sampleSize) * 100).toFixed(2)),
				}))
				.sort(
					(a, b) =>
						b.valuePercent - a.valuePercent ||
						a.optionLabel.localeCompare(b.optionLabel),
				);

			aggregateRows.push(...provinceRows);
			provinceStats.push({
				provinceCode,
				sampleSize,
				optionCount: provinceRows.length,
			});
		}
	}

	const csvLines = [
		"provinceCode,sampleSize,optionLabel,valuePercent",
		...aggregateRows.map((row) =>
			[
				formatCsvCell(row.provinceCode),
				String(row.sampleSize),
				formatCsvCell(row.optionLabel),
				String(row.valuePercent),
			].join(","),
		),
	];
	const csv = `${csvLines.join("\n")}\n`;

	// Self-check compatibility with /internal/surveys import limits (<= 340 rows, <= 32 KB).
	parseSurveyAggregateImport(
		csv,
		[...options.validProvinceCodes].map((code) => ({ code, id: code })),
	);

	return {
		csv,
		rows: aggregateRows,
		summary: {
			indicatorCode: options.indicatorCode,
			totalMatchingRows: matchingRows.length,
			validRespondents,
			excludedRespondents,
			exclusionReasons,
			provinces: provinceStats,
			warnings,
		},
	};
}
