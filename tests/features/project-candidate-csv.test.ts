import { expect, test } from "bun:test";
import {
	type AddressLookup,
	parseCandidateCsv,
	previewCandidateRows,
} from "../../src/features/projects/candidate-csv";

function parse(csv: string) {
	const parsed = parseCandidateCsv(csv);
	if (!("rows" in parsed)) throw new Error(parsed.error);
	return parsed.rows;
}

test("CSV preserves source line numbers through BOM, CRLF, Unicode and multiline quoted cells", () => {
	const rows = parse(
		'\uFEFFTên;Địa chỉ;Vĩ độ;Kinh độ\r\n"Kho ""Đông"" 🏬";"Đường 1\r\nHải Phòng";20,84;106,67\r\nB;ha;91;106\r\nC;Hà Nội;;\r\n',
	);
	expect(rows).toEqual([
		{
			line: 2,
			name: 'Kho "Đông" 🏬',
			address: "Đường 1 Hải Phòng",
			point: { latitude: 20.84, longitude: 106.67 },
		},
		{ line: 4, name: "B", address: "ha", error: "invalidCoordinates" },
		{ line: 5, name: "C", address: "Hà Nội" },
	]);
});

test("malformed rows and oversized batches are reported without discarding other valid rows", () => {
	const rows = parse(
		'name,address\n"bad" "quote",here\nGood,there\nBad,here,extra\n"unclosed\n',
	);
	expect(rows.map(({ line, error }) => [line, error])).toEqual([
		[2, "malformed"],
		[3, undefined],
		[4, "columns"],
		[5, "malformed"],
	]);
	expect(parseCandidateCsv("name,address,address\nA,B,C")).toEqual({
		error: "headers",
	});
	expect(parseCandidateCsv("name,lat\nA,20")).toEqual({ error: "headers" });
	expect(parseCandidateCsv("name,address\n")).toEqual({ error: "empty" });
	expect(
		parseCandidateCsv(
			`name,address\n${Array.from({ length: 101 }, (_, i) => `Site ${i},Vietnam`).join("\n")}`,
		),
	).toEqual({ error: "rowLimit" });
});

test("preview distinguishes address choices, same-file duplicates and previously saved candidates", () => {
	const rows = parse(
		"name,address,lat,lng\nExisting,Street A,8,105\nSite,Street B,9,106\nsite,Street B,10,108\nAddress only,Street C,,\nMissing,Street D,,",
	);
	const existing = [
		{ name: "existing", address: " street a ", latitude: 7, longitude: 105 },
	];
	const options = [
		{ label: "Street C, Hà Nội", latitude: 21, longitude: 105 },
		{ label: "Street C, Hải Phòng", latitude: 20, longitude: 106 },
	];
	const first = previewCandidateRows(
		rows,
		new Map<number, AddressLookup>([
			[5, { options, selected: null }],
			[6, { options: [], selected: null }],
		]),
		existing,
	);
	expect(first.map(({ status }) => status)).toEqual([
		"duplicate",
		"ready",
		"duplicate",
		"chooseMatch",
		"noMatch",
	]);
	const chosen = previewCandidateRows(
		rows,
		new Map<number, AddressLookup>([
			[5, { options, selected: 1 }],
			[6, { failed: true }],
		]),
		existing,
	);
	expect(chosen[3]).toMatchObject({
		status: "ready",
		candidate: { name: "Address only", latitude: 20, longitude: 106 },
	});
	expect(chosen[4]?.status).toBe("lookupFailed");
});
