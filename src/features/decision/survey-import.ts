export type SurveyAggregateImport = {
	geoId: string;
	sampleSize: number;
	optionLabel: string;
	valuePercent: number;
};

export const surveyImportMaxBytes = 32_000;
export const surveyImportMaxRows = 340;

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
			} else quoted = !quoted;
		} else if (character === delimiter && !quoted) {
			cells.push(cell.trim());
			cell = "";
		} else cell += character;
	}
	if (quoted) throw new Error("CSV contains an unterminated quoted field.");
	cells.push(cell.trim());
	return cells;
}

export function parseSurveyAggregateImport(
	text: string,
	provinces?: readonly { code: string; id: string }[],
): SurveyAggregateImport[] {
	if (new TextEncoder().encode(text).length > surveyImportMaxBytes)
		throw new Error("CSV exceeds 32 KB.");
	const lines = text
		.replace(/^\uFEFF/, "")
		.split(/\r?\n/)
		.map((line, index) => ({ line, rowNumber: index + 1 }))
		.filter(({ line }) => line.trim());
	if (lines.length < 2)
		throw new Error("CSV must include a header and at least one row.");
	if (lines.length > surveyImportMaxRows + 1)
		throw new Error(`CSV supports up to ${surveyImportMaxRows} rows.`);
	const delimiter = lines[0].line.includes("\t") ? "\t" : ",";
	const header = parseDelimitedLine(lines[0].line, delimiter).map((cell) =>
		cell.toLowerCase(),
	);
	const placeColumn = header.includes("provincecode")
		? "provincecode"
		: "geoid";
	const required = [placeColumn, "samplesize", "optionlabel", "valuepercent"];
	const missing = required.filter((column) => !header.includes(column));
	if (missing.length > 0)
		throw new Error(`CSV requires columns: ${missing.join(", ")}`);
	if (new Set(header).size !== header.length)
		throw new Error("CSV has duplicate column names.");
	const byCode = new Map(provinces?.map(({ code, id }) => [code, id]));
	const byId = new Set(provinces?.map(({ id }) => id.toLowerCase()));
	return lines.slice(1).map(({ line, rowNumber }) => {
		const cells = parseDelimitedLine(line, delimiter);
		if (cells.length !== header.length)
			throw new Error(
				`Invalid aggregate row ${rowNumber}: unexpected column count.`,
			);
		const value = (column: string) =>
			cells[header.indexOf(column)]?.trim() ?? "";
		const place = value(placeColumn);
		const geoId =
			placeColumn === "provincecode"
				? (byCode.get(place) ?? byCode.get(place.padStart(2, "0")))
				: place;
		if (provinces && (!geoId || !byId.has(geoId.toLowerCase())))
			throw new Error(
				`Invalid aggregate row ${rowNumber}: unknown province '${place}'.`,
			);
		const optionLabel = value("optionlabel");
		const sampleSize = Number(value("samplesize"));
		const percent = value("valuepercent");
		const valuePercent = Number(percent);
		if (!geoId || !optionLabel || optionLabel.length > 120)
			throw new Error(
				`Invalid aggregate row ${rowNumber}: province and a response label of up to 120 characters are required.`,
			);
		if (!Number.isInteger(sampleSize) || sampleSize < 1)
			throw new Error(
				`Invalid aggregate row ${rowNumber}: sampleSize must be a positive integer.`,
			);
		if (
			percent.trim() === "" ||
			!Number.isFinite(valuePercent) ||
			valuePercent < 0 ||
			valuePercent > 100
		)
			throw new Error(
				`Invalid aggregate row ${rowNumber}: valuePercent must be between 0 and 100.`,
			);
		return { geoId, sampleSize, optionLabel, valuePercent };
	});
}
