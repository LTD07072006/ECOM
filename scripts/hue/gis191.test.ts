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
// ArcGIS pages, its own two-ward boundary and — for the live path — its own
// mocked transport, so no assertion depends on a live service, a recorded
// snapshot or public/hue.
const root = join(import.meta.dir, "../..");
const script = join(root, "scripts/hue/gis191.py");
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
type Feature = {
	properties: Record<string, unknown>;
	geometry: { coordinates: number[] };
};
type Report = {
	source: {
		mode: string;
		date: string;
		rights: string;
		authorization: string | null;
		authorizationDate: string | null;
	};
	pagination: {
		pageSize: number;
		pages: number;
		offsets: number[];
		records: number;
		count: number | null;
		countMatches: boolean | null;
	};
	fields: Record<string, string | null>;
	counts: Record<string, number>;
	drops: { sourceId: string; reason: string; duplicateOf?: string }[];
	checks: { id: string; status: string; detail: string[] }[];
	preview: { file: string; points: number; bytes: number };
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

/** Layer 191's published minimal field set, exactly as live mode requests it. */
const liveRow = (id: number): Row => ({
	attributes: {
		OBJECTID: id,
		ten: `Doanh nghiệp ${id}`,
		maDoanhNghiep: `03121${id}`,
		tenLoaiHinh: "TNHH",
		diaDiem: `${id} Lê Lợi`,
	},
	geometry: { x: 107.001 + (id % 80) * 0.0001, y: 16.002 },
});
const livePage = (start: number): Row[] =>
	Array.from({ length: 200 }, (_, index) => liveRow(start + index));

type Staged = {
	pages: string;
	out: string;
	report?: Report;
	features?: Feature[];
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

function spawnScript(args: string[]) {
	if (!python) throw new Error("python3 not found");
	return Bun.spawnSync({
		cmd: [python, script, ...args],
		cwd: root,
		stdout: "pipe",
		stderr: "pipe",
	});
}

function readReport(out: string): Report | undefined {
	const path = join(out, "report.json");
	return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined;
}

function readFeatures(out: string): Feature[] | undefined {
	const path = join(out, "points.geojson");
	return existsSync(path)
		? JSON.parse(readFileSync(path, "utf8")).features
		: undefined;
}

function run(
	target: Staged,
	extra: string[] = [],
	args: { out?: string; pages?: string | null } = {},
) {
	const result = spawnScript([
		"--source-date",
		"2026-12-15",
		"--authorization",
		"synthetic-fixtures",
		"--wards",
		wards(join(target.pages, "..")),
		...(args.pages === null ? [] : ["--pages", args.pages ?? target.pages]),
		...(args.out === null ? [] : ["--out", args.out ?? target.out]),
		...extra,
	]);
	target.report = readReport(target.out);
	target.features = readFeatures(target.out);
	return {
		exitCode: result.exitCode,
		stdout: result.stdout.toString(),
		stderr: result.stderr.toString(),
		report: target.report as Report,
		features: target.features as Feature[],
	};
}

// --- live mode: mocked transport, no socket is ever opened ------------------

type LiveSpec = {
	count: unknown;
	pages: Record<string, Page>;
	errors?: Record<string, (number | "timeout")[]>;
};

type LiveTarget = {
	dir: string;
	out: string;
	fixture: string;
	harness: string;
	wardPath: string;
};

const LIVE_HARNESS = `import importlib.util
import json
import sys
import urllib.error
from pathlib import Path

repo, fixture_path, out, ward_path = sys.argv[1:5]
fixture = json.loads(Path(fixture_path).read_text(encoding="utf-8"))
sys.path.insert(0, str(Path(repo) / "scripts/hue"))
spec = importlib.util.spec_from_file_location(
    "gis191", Path(repo) / "scripts/hue/gis191.py"
)
module = importlib.util.module_from_spec(spec)
sys.modules["gis191"] = module
spec.loader.exec_module(module)
module.sleep = lambda seconds: None
keys, urls = [], []

def name_of(url):
    if "returnCountOnly" in url:
        return "count"
    return "offset:" + url.split("resultOffset=")[1].split("&")[0]

def fake_open(url, timeout):
    name = name_of(url)
    keys.append(name)
    urls.append(url)
    pending = fixture.get("errors", {}).get(name) or []
    if pending:
        code = pending.pop(0)
        if code == "timeout":
            raise TimeoutError("synthetic cold timeout")
        raise urllib.error.HTTPError(url, int(code), "synthetic", None, None)
    if name == "count":
        payload = fixture["count"]
    else:
        payload = fixture["pages"][name.split(":", 1)[1]]
    return json.dumps(payload).encode("utf-8")

module.open_url = fake_open
sys.argv = [
    "gis191.py",
    "--live",
    "--out", out,
    "--wards", ward_path,
    "--source-date", "2026-12-15",
    "--authorization", "test-ref",
    "--authorization-date", "2026-12-15",
]
code = module.main()
print("TRACE " + json.dumps({"keys": keys, "urls": urls}))
sys.exit(code)
`;

function liveTarget(spec: LiveSpec): LiveTarget {
	const dir = mkdtempSync(join(tmpdir(), "hue-gis191-live-"));
	workdirs.push(dir);
	const fixture = join(dir, "fixture.json");
	writeFileSync(fixture, JSON.stringify(spec));
	const harness = join(dir, "harness.py");
	writeFileSync(harness, LIVE_HARNESS);
	return {
		dir,
		out: join(dir, "out"),
		fixture,
		harness,
		wardPath: wards(dir),
	};
}

function runLive(target: LiveTarget) {
	if (!python) throw new Error("python3 not found");
	const result = Bun.spawnSync({
		cmd: [
			python,
			target.harness,
			root,
			target.fixture,
			target.out,
			target.wardPath,
		],
		cwd: root,
		stdout: "pipe",
		stderr: "pipe",
	});
	return {
		exitCode: result.exitCode,
		stdout: result.stdout.toString(),
		stderr: result.stderr.toString(),
		report: readReport(target.out) as Report,
	};
}

function traceOf(stdout: string): { keys: string[]; urls: string[] } {
	const line = stdout.split("\n").find((entry) => entry.startsWith("TRACE "));
	if (!line) throw new Error(`no TRACE line in ${stdout}`);
	return JSON.parse(line.slice(6));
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
	test("reads tenLoaiHinh as the legal form, never as the industry", () => {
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
		const properties = run(target).features?.[0].properties;
		expect(properties).toMatchObject({
			name: "A",
			kind: "",
			legalForm: "TNHH",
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
			count: null,
			countMatches: null,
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
			authorizationDate: null,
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
			"legalForm",
			"ward",
			"address",
			"enterpriseCode",
			"verification",
			"branch",
			"branchCandidate",
			"source",
			"sourceUrl",
			"sourceDate",
			"sourceId",
		]);
		expect(properties).toMatchObject({
			id: "gis191/1",
			name: "Doanh nghiệp 1",
			kind: "Thương mại",
			legalForm: "",
			ward: "10001",
			address: "1 Lê Lợi",
			enterpriseCode: "03121",
			verification: "unverified",
			branch: false,
			branchCandidate: false,
			source: "gis-hue-layer-191",
			sourceDate: "2026-12-15",
			sourceId: "1",
		});
		expect(String(properties.sourceUrl)).toContain("/MapServer/191/query");
		expect(result.features?.[0].geometry.coordinates).toEqual([
			107.0011, 16.002,
		]);
	});

	test("is byte identical when staged twice, preview included", () => {
		const pages = { 0: { features: [inside(1), inside(2)] } };
		const first = stage(pages);
		const second = stage(pages);
		expect(run(first).exitCode).toBe(0);
		expect(run(second).exitCode).toBe(0);
		for (const name of ["points.geojson", "report.json", "preview.html"]) {
			expect(
				readFileSync(join(first.out, name)).equals(
					readFileSync(join(second.out, name)),
				),
			).toBe(true);
		}
	});

	test("never fetches by default and needs a dated authorisation for --live", () => {
		const target = stage({ 0: { features: [inside(1)] } });
		const missing = run(target, [], { pages: null });
		expect(missing.exitCode).toBe(2);
		expect(missing.stdout).toContain("offline mode");

		const noDate = spawnScript([
			"--live",
			"--authorization",
			"permission-ref",
			"--source-date",
			"2026-12-15",
			"--out",
			join(target.pages, "live-out"),
		]);
		expect(noDate.exitCode).toBe(2);
		expect(noDate.stdout.toString()).toContain("--authorization-date");

		const noPermission = spawnScript([
			"--live",
			"--authorization",
			"   ",
			"--authorization-date",
			"2026-12-15",
			"--source-date",
			"2026-12-15",
			"--out",
			join(target.pages, "live-out"),
		]);
		expect(noPermission.exitCode).toBe(2);
		expect(noPermission.stdout.toString()).toContain("--authorization");

		const conflict = spawnScript([
			"--live",
			"--pages",
			target.pages,
			"--authorization",
			"permission-ref",
			"--authorization-date",
			"2026-12-15",
			"--source-date",
			"2026-12-15",
			"--out",
			join(target.pages, "live-out"),
		]);
		expect(conflict.exitCode).toBe(2);
		expect(conflict.stdout.toString()).toContain("--pages");
		expect(existsSync(join(target.pages, "live-out"))).toBe(false);
	});

	test("prints the staged page URLs with the minimal field set", () => {
		const result = spawnScript(["--fetch-plan", "2"]);
		expect(result.exitCode).toBe(0);
		const lines = result.stdout.toString().trim().split("\n");
		expect(lines).toHaveLength(2);
		expect(lines[0]).toContain("resultOffset=0");
		expect(lines[1]).toContain("resultOffset=200");
		for (const line of lines) {
			expect(line).toContain("resultRecordCount=200");
			expect(line).toContain("orderByFields=OBJECTID");
			expect(line).toContain("outSR=4326");
			expect(line).toContain(
				"outFields=OBJECTID%2Cten%2CmaDoanhNghiep%2CtenLoaiHinh%2CdiaDiem",
			);
			expect(line).not.toContain("outFields=%2A");
			expect(line.startsWith("https://gishue.hue.gov.vn/")).toBe(true);
		}
	});
});

describe("gis191 live fetch (mocked transport)", () => {
	test("requests only the fixed endpoint and minimal fields, then cross-checks the count", () => {
		const target = liveTarget({
			count: { count: 420 },
			pages: {
				"0": {
					spatialReference: { wkid: 4326 },
					features: livePage(1),
					exceededTransferLimit: true,
				},
				"200": {
					spatialReference: { wkid: 4326 },
					features: livePage(201),
					exceededTransferLimit: true,
				},
				"400": {
					spatialReference: { wkid: 4326 },
					features: livePage(401).slice(0, 20),
				},
			},
		});
		const result = runLive(target);
		expect(result.exitCode, result.stdout + result.stderr).toBe(0);
		const trace = traceOf(result.stdout);
		expect(
			trace.urls.every((url) =>
				url.startsWith("https://gishue.hue.gov.vn/server/rest/services/"),
			),
		).toBe(true);
		expect(trace.urls.some((url) => url.includes("returnCountOnly=true"))).toBe(
			true,
		);
		const pages = trace.urls.filter((url) => url.includes("resultOffset="));
		expect(pages).toHaveLength(3);
		for (const url of pages) {
			expect(url).toContain(
				"outFields=OBJECTID%2Cten%2CmaDoanhNghiep%2CtenLoaiHinh%2CdiaDiem",
			);
			expect(url).toContain("resultRecordCount=200");
			expect(url).toContain("orderByFields=OBJECTID");
			expect(url).toContain("outSR=4326");
			expect(url).not.toContain("outFields=%2A");
		}
		expect(result.report.source).toMatchObject({
			mode: "live-fetch",
			authorization: "test-ref",
			authorizationDate: "2026-12-15",
			rights: "operator-declared",
		});
		expect(result.report.pagination).toMatchObject({
			pages: 3,
			records: 420,
			count: 420,
			countMatches: true,
		});
		expect(
			result.report.checks.find((check) => check.id === "pagination-count")
				?.status,
		).toBe("pass");
		expect(result.report.checks.every((check) => check.status === "pass")).toBe(
			true,
		);
		expect(result.report.counts.kept).toBe(420);
		expect(existsSync(join(target.out, "preview.html"))).toBe(true);
		expect(
			readFeatures(target.out)?.every(
				(feature) => feature.properties.kind === "",
			),
		).toBe(true);
	});

	test("retries a cold timeout and a 504, then succeeds", () => {
		const target = liveTarget({
			count: { count: 3 },
			pages: {
				"0": {
					spatialReference: { wkid: 4326 },
					features: [liveRow(1), liveRow(2), liveRow(3)],
				},
			},
			errors: { "offset:0": ["timeout", 504] },
		});
		const result = runLive(target);
		expect(result.exitCode, result.stdout + result.stderr).toBe(0);
		const trace = traceOf(result.stdout);
		expect(trace.keys.filter((key) => key === "offset:0")).toHaveLength(3);
		expect(trace.keys.filter((key) => key === "count")).toHaveLength(1);
		expect(result.report.pagination.countMatches).toBe(true);
	});

	test("stops after the bounded attempts and writes nothing", () => {
		const target = liveTarget({
			count: { count: 3 },
			pages: {
				"0": {
					spatialReference: { wkid: 4326 },
					features: [liveRow(1)],
				},
			},
			errors: { "offset:0": [504, 504, 504] },
		});
		const result = runLive(target);
		expect(result.exitCode).toBe(2);
		expect(result.stdout).toContain("gave up after 3 attempts");
		const trace = traceOf(result.stdout);
		expect(trace.keys.filter((key) => key === "offset:0")).toHaveLength(3);
		expect(existsSync(target.out)).toBe(false);
		expect(existsSync(join(target.out, "preview.html"))).toBe(false);
	});

	test("refuses a count that the pages do not match", () => {
		const target = liveTarget({
			count: { count: 4 },
			pages: {
				"0": {
					spatialReference: { wkid: 4326 },
					features: [liveRow(1), liveRow(2), liveRow(3)],
				},
			},
		});
		const result = runLive(target);
		expect(result.exitCode).toBe(2);
		expect(result.stdout).toContain("pagination-count");
		expect(result.stdout).toContain("pages hold 3 records");
		expect(existsSync(target.out)).toBe(false);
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

	test("quantifies repeated enterprise codes instead of calling them branches", () => {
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
			enterpriseCodes: 2,
			coordinates: 2,
			repeatedCodes: 1,
			repeatedCodeRecords: 2,
			candidateBranchGroups: 1,
			candidateBranchRecords: 2,
			sharedCoordinates: 1,
			sharedCoordinateRecords: 2,
			declaredBranches: 0,
			declaredAndCandidate: 0,
		});
		expect(result.report.drops).toMatchObject([
			{ sourceId: "3", reason: "duplicate_record", duplicateOf: "1" },
		]);
		expect(
			result.features?.map((feature) => feature.properties.branch),
		).toEqual([false, false, false]);
		expect(
			result.features?.map((feature) => feature.properties.branchCandidate),
		).toEqual([true, true, false]);
	});

	test("reports a branch only when the source declares it", () => {
		const target = stage({
			0: {
				features: [
					inside(1, { LaChiNhanh: true }),
					inside(2, { LaChiNhanh: false }),
				],
			},
		});
		const result = run(target);
		expect(result.exitCode).toBe(0);
		expect(result.report.counts.declaredBranches).toBe(1);
		expect(
			result.features?.map((feature) => feature.properties.branch),
		).toEqual([true, false]);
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

describe("gis191 local preview", () => {
	test("builds a standalone bilingual page, escapes hostile names and never links out", () => {
		const hostile =
			'Công ty <script>alert(1)</script></script><img src=x onerror="alert(2)">';
		const target = stage({
			0: { features: [row(1, hostile, 107.002, 16.002), inside(2)] },
		});
		const result = run(target);
		expect(result.exitCode, result.stdout + result.stderr).toBe(0);
		const html = readFileSync(join(target.out, "preview.html"), "utf8");
		expect(result.report.preview).toEqual({
			file: "preview.html",
			points: 2,
			bytes: Buffer.byteLength(html, "utf8"),
		});
		expect(html).toContain("default-src 'none'");
		expect(html).toContain('id="search"');
		expect(html).toContain('id="total"');
		expect(html).toContain('"code":"10001"');
		expect(html).toContain("Phường Một");
		expect(html).toContain("Tìm theo tên");
		expect(html).toContain("Search name");
		expect(html).toContain('"points":[');
		expect(html).toContain('"bounds":[');
		expect(html.split("</script>").length - 1).toBe(1);
		expect(html).not.toContain("</script><img");
		expect(html).toContain("\\u003cscript\\u003ealert(1)\\u003c/script\\u003e");
		expect(html).not.toMatch(/<script[^>]+src=/i);
		expect(html).not.toMatch(/<link[^>]+href=/i);
		expect(html).not.toContain("@import");
		expect(html).not.toContain("fetch(");
		expect(html).not.toContain("XMLHttpRequest");
		expect(html).not.toContain("new Image");
	});
});

test("rejects private output anywhere in the project before loading any pages", () => {
	const target = stage({});
	const result = run(target, [], {
		out: join(root, "data", "hue191"),
		pages: null,
	});
	expect(result.exitCode).toBe(2);
	expect(result.stdout).toContain("outside the project");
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
