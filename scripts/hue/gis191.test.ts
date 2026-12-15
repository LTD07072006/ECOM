import { afterAll, describe, expect, test } from "bun:test";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// HUE-01/HUE-25 gate for scripts/hue/gis191.py. Every case stages its own
// ArcGIS pages and its own two-ward boundary in a temporary directory, so no
// assertion depends on a live service, a recorded snapshot or public/hue.
const root = join(import.meta.dir, "../..");
const python = Bun.which("python3");
const workdirs: string[] = [];

type Row = {
	attributes: Record<string, unknown>;
	geometry?: { x: number; y: number };
};
type Page = {
	spatialReference?: { wkid: number } | null;
	features: Row[];
	exceededTransferLimit?: boolean;
};
type Report = {
	source: {
		mode: string;
		date: string;
		rights: string;
		authorization: string | null;
	};
	pagination: {
		pageSize: number;
		pages: number;
		offsets: number[];
		records: number;
	};
	fields: Record<string, string | null>;
	counts: Record<string, number>;
	drops: { sourceId: string; reason: string; duplicateOf?: string }[];
	checks: { id: string; status: string; detail: string[] }[];
};

// lon 107.00–107.01 is 10001, lon 107.01–107.02 is 10002.
const box = (west: number): number[][] => [
	[west, 16],
	[west + 0.01, 16],
	[west + 0.01, 16.01],
	[west, 16.01],
	[west, 16],
];
function wards(dir: string): string {
	const path = join(dir, "wards.geojson");
	writeFileSync(
		path,
		JSON.stringify({
			type: "FeatureCollection",
			features: [
				{ code: "10001", name: "Phường Một", polygon: box(107) },
				{ code: "10002", name: "Xã Hai", polygon: box(107.01) },
			].map((ward) => ({
				type: "Feature",
				properties: { code: ward.code, name: ward.name },
				geometry: { type: "Polygon", coordinates: [ward.polygon] },
			})),
		}),
	);
	return path;
}

const row = (
	id: number,
	name: string,
	lon: number,
	lat: number,
	extra: Record<string, unknown> = {},
): Row => ({
	attributes: {
		OBJECTID: id,
		TEN: name,
		NGANH: "Thương mại",
		DIACHI: `${id} Lê Lợi`,
		MADN: `0312${id}`,
		...extra,
	},
	geometry: { x: lon, y: lat },
});

/** A unique company inside ward 10001. */
const inside = (id: number, extra: Record<string, unknown> = {}): Row =>
	row(id, `Doanh nghiệp ${id}`, 107.001 + (id % 80) * 0.0001, 16.002, extra);

const fullPage = (start: number): Row[] =>
	Array.from({ length: 200 }, (_, index) => inside(start + index));

type Staged = {
	pages: string;
	out: string;
	report?: Report;
	features?: {
		properties: Record<string, unknown>;
		geometry: { coordinates: number[] };
	}[];
};

function stage(pages: Record<number, Page>): Staged {
	const dir = mkdtempSync(join(tmpdir(), "hue-gis191-"));
	workdirs.push(dir);
	for (const [offset, page] of Object.entries(pages)) {
		writeFileSync(
			join(dir, `page-${offset}.json`),
			JSON.stringify({ spatialReference: { wkid: 4326 }, ...page }),
		);
	}
	return { pages: dir, out: join(dir, "out") };
}

function run(
	target: Staged,
	extra: string[] = [],
	args: { out?: string; pages?: string | null } = {},
) {
	if (!python) throw new Error("python3 not found");
	const cmd = [
		python,
		join(root, "scripts/hue/gis191.py"),
		"--source-date",
		"2026-12-15",
		"--authorization",
		"synthetic-fixtures",
		"--wards",
		wards(join(target.pages, "..")),
		...(args.pages === null ? [] : ["--pages", args.pages ?? target.pages]),
		...(args.out === null ? [] : ["--out", args.out ?? target.out]),
		...extra,
	];
	const result = Bun.spawnSync({
		cmd,
		cwd: root,
		stdout: "pipe",
		stderr: "pipe",
	});
	const read = (name: string) =>
		existsSync(join(target.out, name))
			? JSON.parse(readFileSync(join(target.out, name), "utf8"))
			: undefined;
	target.report = read("report.json");
	target.features = read("points.geojson")?.features;
	return {
		cmd,
		exitCode: result.exitCode,
		stdout: result.stdout.toString(),
		stderr: result.stderr.toString(),
		report: target.report as Report,
		features: target.features as Staged["features"],
	};
}

afterAll(() => {
	for (const dir of workdirs) rmSync(dir, { recursive: true, force: true });
});

describe("gis191 staged import", () => {
	test("refuses absent or non-WGS84 spatial references", () => {
		for (const spatialReference of [null, { wkid: 3857 }]) {
			const result = run(
				stage({ 0: { spatialReference, features: [inside(1)] } }),
			);
			expect(result.exitCode).not.toBe(0);
			expect(result.stdout).toContain("4326");
		}
	});
	test("matches published layer 191 aliases", () => {
		const target = stage({
			0: {
				features: [
					{
						attributes: {
							OBJECTID: 1,
							maDoanhNghiep: "001",
							ten: "A",
							tenLoaiHinh: "TNHH",
							diaDiem: "B",
						},
						geometry: { x: 107.001, y: 16.002 },
					},
				],
			},
		});
		expect(run(target).features?.[0].properties).toMatchObject({
			name: "A",
			kind: "TNHH",
			enterpriseCode: "001",
			address: "B",
		});
	});
	test("refuses missing permission, invalid dates, noncanonical provenance or an existing output", () => {
		for (const pair of [
			["--authorization", "  "],
			["--source-date", "2026-02-29"],
			["--source-url", "https://example.org/"],
		]) {
			const t = stage({ 0: { features: [inside(1)] } });
			expect(run(t, pair).exitCode).toBe(2);
			expect(existsSync(t.out)).toBe(false);
		}
		const t = stage({ 0: { features: [inside(1)] } });
		expect(run(t).exitCode).toBe(0);
		expect(run(t).exitCode).toBe(2);
	});
	test("uses the resolved object ID field across pages and rejects unordered rows", () => {
		const alias = (id: number) => ({
			...inside(id),
			attributes: { FID: id, ten: `C${id}` },
		});
		const t = stage({
			0: { features: fullPage(1).map((_, i) => alias(i + 1)) },
			200: { features: [alias(201)] },
		});
		expect(run(t).exitCode).toBe(0);
		expect(run(stage({ 0: { features: [alias(3), alias(1)] } })).exitCode).toBe(
			2,
		);
	});
	test("imports two full pages and a short page in OBJECTID order", () => {
		const target = stage({
			0: { features: fullPage(1) },
			200: { features: fullPage(201), exceededTransferLimit: true },
			400: { features: fullPage(401).slice(0, 20) },
		});
		const result = run(target);
		expect(result.exitCode, result.stdout + result.stderr).toBe(0);
		expect(result.report.pagination).toMatchObject({
			pageSize: 200,
			pages: 3,
			offsets: [0, 200, 400],
			records: 420,
		});
		expect(result.report.counts.records).toBe(420);
		expect(result.report.counts.kept).toBe(420);
		expect(result.report.counts.dropped).toBe(0);
		expect(result.report.checks.every((check) => check.status === "pass")).toBe(
			true,
		);
		expect(result.report.source).toMatchObject({
			mode: "staged-offline",
			date: "2026-12-15",
			rights: "not-found",
			authorization: "synthetic-fixtures",
		});
		const ids =
			result.features?.map((feature) => Number(feature.properties.sourceId)) ??
			[];
		expect(ids).toHaveLength(420);
		expect(ids).toEqual([...ids].sort((a, b) => a - b));
		expect(new Set(ids).size).toBe(420);
	});

	test("carries the documented point fields and nothing else", () => {
		const target = stage({ 0: { features: [inside(1)] } });
		const result = run(target);
		expect(result.exitCode).toBe(0);
		const properties = result.features?.[0].properties ?? {};
		expect(Object.keys(properties)).toEqual([
			"id",
			"name",
			"kind",
			"ward",
			"address",
			"enterpriseCode",
			"verification",
			"branch",
			"source",
			"sourceUrl",
			"sourceDate",
			"sourceId",
		]);
		expect(properties).toMatchObject({
			id: "gis191/1",
			name: "Doanh nghiệp 1",
			kind: "Thương mại",
			ward: "10001",
			address: "1 Lê Lợi",
			enterpriseCode: "03121",
			verification: "unverified",
			branch: false,
			source: "gis-hue-layer-191",
			sourceDate: "2026-12-15",
			sourceId: "1",
		});
		expect(String(properties.sourceUrl)).toContain("/MapServer/191/query");
		expect(result.features?.[0].geometry.coordinates).toEqual([
			107.0011, 16.002,
		]);
	});

	test("is byte identical when staged twice", () => {
		const pages = { 0: { features: [inside(1), inside(2)] } };
		const first = stage(pages);
		const second = stage(pages);
		expect(run(first).exitCode).toBe(0);
		expect(run(second).exitCode).toBe(0);
		expect(
			readFileSync(join(first.out, "points.geojson")).equals(
				readFileSync(join(second.out, "points.geojson")),
			),
		).toBe(true);
		expect(
			readFileSync(join(first.out, "report.json")).equals(
				readFileSync(join(second.out, "report.json")),
			),
		).toBe(true);
	});

	test("never queries the service: --live is refused", () => {
		const target = stage({ 0: { features: [inside(1)] } });
		const live = run(target, ["--live"]);
		expect(live.exitCode).toBe(2);
		expect(live.stdout).toContain("no permission exists for GIS Huế layer 191");
		expect(existsSync(join(target.out, "points.geojson"))).toBe(false);
		const missing = run(target, [], { pages: null });
		expect(missing.exitCode).toBe(2);
		expect(missing.stdout).toContain("offline mode");
	});

	test("prints the staged page URLs instead of fetching them", () => {
		const result = Bun.spawnSync({
			cmd: [
				python as string,
				join(root, "scripts/hue/gis191.py"),
				"--fetch-plan",
				"2",
			],
			cwd: root,
			stdout: "pipe",
		});
		expect(result.exitCode).toBe(0);
		const lines = result.stdout.toString().trim().split("\n");
		expect(lines).toHaveLength(2);
		expect(lines[0]).toContain("resultOffset=0");
		expect(lines[1]).toContain("resultOffset=200");
		for (const line of lines) {
			expect(line).toContain("resultRecordCount=200");
			expect(line).toContain("orderByFields=OBJECTID");
			expect(line.startsWith("https://gishue.hue.gov.vn/")).toBe(true);
		}
	});
});

describe("gis191 pagination findings", () => {
	test("refuses two pages with the same records", () => {
		const duplicated = fullPage(1);
		const target = stage({
			0: { features: duplicated },
			200: { features: duplicated },
		});
		const result = run(target);
		expect(result.exitCode).toBe(2);
		expect(result.stdout).toContain("pagination-repeated");
		expect(result.stdout).toContain("repeats");
		expect(existsSync(join(target.out, "points.geojson"))).toBe(false);
	});

	test("refuses a short page that is not the last one", () => {
		const target = stage({
			0: { features: fullPage(1).slice(0, 150) },
			200: { features: fullPage(151).slice(0, 10) },
			400: { features: fullPage(161).slice(0, 5) },
		});
		const result = run(target);
		expect(result.exitCode).toBe(2);
		expect(result.stdout).toContain("pagination-page-size");
		expect(result.stdout).toContain("150 of 200 records before the last page");
	});

	test("refuses a last page that still reports more rows", () => {
		const target = stage({
			0: { features: fullPage(1), exceededTransferLimit: true },
		});
		const result = run(target);
		expect(result.exitCode).toBe(2);
		expect(result.stdout).toContain("pagination-truncated");
		expect(result.stdout).toContain("exceededTransferLimit");
	});

	test("refuses a page sequence with a missing offset", () => {
		const target = stage({
			0: { features: fullPage(1) },
			400: { features: fullPage(401).slice(0, 5) },
		});
		const result = run(target);
		expect(result.exitCode).toBe(2);
		expect(result.stdout).toContain("page sequence");
	});

	test("refuses an unmapped required field and lists the real attributes", () => {
		const target = stage({
			0: { features: [{ attributes: { OBJECTID: 1, KHONG_TEN: "x" } }] },
		});
		const result = run(target);
		expect(result.exitCode).toBe(2);
		expect(result.stdout).toContain("unmapped required field(s) name");
		expect(result.stdout).toContain("KHONG_TEN");
	});
});

describe("gis191 coordinates, duplicates and branches", () => {
	test("drops swapped axes and points outside every ward", () => {
		const target = stage({
			0: {
				features: [
					inside(1),
					{
						attributes: { OBJECTID: 2, TEN: "Trục hoán đổi" },
						geometry: { x: 16.002, y: 107.001 },
					},
					row(3, "Ngoài địa giới", 107.05, 16.05),
					{ attributes: { OBJECTID: 4, TEN: "Không có tọa độ" } },
				],
			},
		});
		const result = run(target);
		expect(result.exitCode, `${result.stdout}${result.stderr}`).toBe(0);
		expect(result.report.counts).toMatchObject({
			records: 4,
			kept: 1,
			dropped: 3,
			badCoordinates: 2,
			outsideCity: 1,
		});
		expect(result.report.drops.map((drop) => drop.reason).sort()).toEqual([
			"coordinate_missing",
			"coordinate_out_of_range",
			"outside_city",
		]);
	});

	test("keeps two branches and collapses an exact duplicate", () => {
		const first = row(1, "Công ty Một", 107.002, 16.002, {
			MADN: "0312000001",
		});
		const duplicate = {
			...first,
			attributes: { ...first.attributes, OBJECTID: 3 },
		};
		const target = stage({
			0: {
				features: [
					first,
					row(2, "Công ty Một", 107.003, 16.003, { MADN: "0312000001" }),
					duplicate,
					{
						...first,
						attributes: {
							...first.attributes,
							OBJECTID: 4,
							MADN: "0312000002",
						},
					},
				],
			},
		});
		const result = run(target);
		expect(result.exitCode).toBe(0);
		expect(result.report.counts).toMatchObject({
			kept: 3,
			duplicates: 1,
			branches: 2,
		});
		expect(result.report.drops).toMatchObject([
			{ sourceId: "3", reason: "duplicate_record", duplicateOf: "1" },
		]);
		const flags = result.features?.map((feature) => feature.properties.branch);
		expect(flags).toEqual([true, true, false]);
	});

	test("leaves personal-looking attributes out of the output", () => {
		const target = stage({
			0: {
				features: [
					inside(1, {
						SO_DIEN_THOAI: "0900 000 000",
						CHU_SO_HUU: "Nguyễn Văn A",
						GHI_CHU: "liên hệ riêng",
					}),
				],
			},
		});
		const result = run(target);
		expect(result.exitCode).toBe(0);
		const written = JSON.stringify(result.features);
		for (const secret of ["0900 000 000", "Nguyễn Văn A", "liên hệ riêng"]) {
			expect(written).not.toContain(secret);
		}
	});
});

test("refuses to write inside public/ and leaves published files alone", () => {
	const target = stage({ 0: { features: [inside(1)] } });
	const published = join(root, "public/hue/companies.geojson");
	const before = readFileSync(published);
	const result = run(target, [], { out: join(root, "public/hue") });
	expect(result.exitCode).toBe(2);
	expect(result.stdout).toContain("inside public/");
	expect(readFileSync(published).equals(before)).toBe(true);
	expect(existsSync(join(root, "public/hue/report.json"))).toBe(false);
});
