import { expect, test } from "bun:test";
import {
	IMPORT_MAX_ROWS,
	parseCsv,
	summarizeImport,
	validateImportRows,
} from "../../src/features/candidate-import/parse";

test("parses BOM CSV, quoted commas, escaped quotes, and quoted newlines", () => {
	const parsed = parseCsv(
		String.fromCharCode(0xfeff) +
			'Name,Address,Lat,Lng\r\n"A, One","12 ""Main"" Street\nWard 1",10.762,106.660\r\n\r\n',
	);

	expect(parsed.headers).toEqual(["Name", "Address", "Lat", "Lng"]);
	expect(parsed.rows).toEqual([
		{
			Name: "A, One",
			Address: '12 "Main" Street\nWard 1',
			Lat: "10.762",
			Lng: "106.660",
		},
	]);
});

test("auto-detects semicolon delimiters and Vietnamese headers", () => {
	const parsed = parseCsv(
		"Tên;Địa chỉ;Vĩ độ;Kinh độ\nCửa hàng A;Quận 1;10,762;106,660\n",
	);
	const results = validateImportRows(parsed.rows, []);

	expect(parsed.headers).toEqual(["Tên", "Địa chỉ", "Vĩ độ", "Kinh độ"]);
	expect(results).toEqual([
		{
			line: 2,
			ok: true,
			name: "Cửa hàng A",
			address: "Quận 1",
			lat: 10.762,
			lng: 106.66,
			duplicateOf: null,
		},
	]);
});

test("reports Vietnamese validation errors on their data lines", () => {
	const parsed = parseCsv(
		"name,address,lat,lng\n, ,10,106\n" +
			`${"N".repeat(201)},short,10,106\n` +
			"outside,,7,111\n" +
			"bad-lat,,x,106\n" +
			"missing,,10,\n" +
			`${"N".repeat(2)},${"A".repeat(301)},10,106\n`,
	);
	const results = validateImportRows(parsed.rows, []);

	expect(results[0]).toEqual({ line: 2, ok: false, errors: ["Thiếu tên"] });
	expect(results[1]).toEqual({
		line: 3,
		ok: false,
		errors: ["Tên quá dài (tối đa 200 ký tự)"],
	});
	expect(results[2]).toEqual({
		line: 4,
		ok: false,
		errors: ["Tọa độ nằm ngoài Việt Nam (vĩ độ 8–24, kinh độ 102–110)"],
	});
	expect(results[3]).toEqual({
		line: 5,
		ok: false,
		errors: ["Vĩ độ không hợp lệ"],
	});
	expect(results[4]).toEqual({
		line: 6,
		ok: false,
		errors: ["Thiếu tọa độ (chưa hỗ trợ geocode địa chỉ)"],
	});
	expect(results[5]).toEqual({
		line: 7,
		ok: false,
		errors: ["Địa chỉ quá dài (tối đa 300 ký tự)"],
	});
});

test("detects file and project duplicates while keeping duplicate rows valid", () => {
	const parsed = parseCsv(
		"name,address,lat,lng\n" +
			"Cửa hàng Đỏ,,10.762000,106.660000\n" +
			"cua hang do,,10.7622,106.6602\n" +
			"Different,,10.76201,106.66001\n" +
			"Project site,,10.8,106.7\n",
	);
	const results = validateImportRows(parsed.rows, [
		{ name: "Project Site", lat: 10.8, lng: 106.7 },
	]);

	expect(results[0]).toMatchObject({ ok: true, duplicateOf: null });
	expect(results[1]).toMatchObject({
		ok: true,
		duplicateOf: "file",
		duplicateLine: 2,
	});
	expect(results[2]).toMatchObject({
		ok: true,
		duplicateOf: "file",
		duplicateLine: 2,
	});
	expect(results[3]).toMatchObject({ ok: true, duplicateOf: "project" });
	expect(summarizeImport(results)).toEqual({
		valid: 1,
		invalid: 0,
		duplicates: 3,
	});
});

test("strips formula prefixes but keeps signed numeric values", () => {
	const parsed = parseCsv(
		"name,address,lat,lng\n=Safe,+Street,10,106\n-12 Lê Lợi,-12 Lê Lợi,10,106\n",
	);
	const results = validateImportRows(parsed.rows, []);

	expect(results[0]).toMatchObject({ name: "Safe", address: "Street" });
	expect(results[1]).toMatchObject({
		name: "-12 Lê Lợi",
		address: "-12 Lê Lợi",
	});
});

test("limits processing to the first 2000 data rows", () => {
	const rows = Array.from({ length: IMPORT_MAX_ROWS + 1 }, (_, index) => ({
		name: `Site ${index}`,
		lat: "10",
		lng: "106",
	}));
	const results = validateImportRows(rows, []);

	expect(results).toHaveLength(IMPORT_MAX_ROWS + 1);
	expect(results.at(-1)).toEqual({
		line: 0,
		ok: false,
		errors: ["Tệp vượt quá 2000 dòng; chỉ xử lý 2000 dòng đầu"],
	});
	expect(summarizeImport(results)).toEqual({
		valid: 1,
		invalid: 1,
		duplicates: IMPORT_MAX_ROWS - 1,
	});
});
