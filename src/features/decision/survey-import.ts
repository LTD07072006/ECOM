export type SurveyAggregateImport = {
	geoId: string;
	sampleSize: number;
	optionLabel: string;
	valuePercent: number;
};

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
): SurveyAggregateImport[] {
	const lines = text
		.replace(/^\uFEFF/, "")
		.split(/\r?\n/)
		.filter((line) => line.trim());
	if (lines.length < 2)
		throw new Error("CSV must include a header and at least one row.");
	const delimiter = lines[0].includes("\t") ? "\t" : ",";
	const header = parseDelimitedLine(lines[0], delimiter).map((cell) =>
		cell.toLowerCase(),
	);
	const required = ["geoid", "samplesize", "optionlabel", "valuepercent"];
	const missing = required.filter((column) => !header.includes(column));
	if (missing.length > 0)
		throw new Error(`CSV requires columns: ${missing.join(", ")}`);
	return lines.slice(1).map((line, index) => {
		const rowNumber = index + 2;
		const cells = parseDelimitedLine(line, delimiter);
		const value = (column: string) =>
			cells[header.indexOf(column)]?.trim() ?? "";
		const geoId = value("geoid");
		const optionLabel = value("optionlabel");
		const sampleSize = Number(value("samplesize"));
		const percent = value("valuepercent");
		const valuePercent = Number(percent);
		if (!geoId || !optionLabel)
			throw new Error(
				`Invalid aggregate row ${rowNumber}: geoId and optionLabel are required.`,
			);
		if (!Number.isInteger(sampleSize) || sampleSize < 1)
			throw new Error(
				`Invalid aggregate row ${rowNumber}: sampleSize must be a positive integer.`,
			);
		if (
			!percent ||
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
