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

// HUE-25 gate. Every case builds its own two-ward snapshot in a temporary
// directory, so the assertions do not depend on the 03/12/2026 counts.
const root = join(import.meta.dir, "../..");
const uv = Bun.which("uv");
const workdirs: string[] = [];

type Position = [number, number];
type Feature = {
	type: "Feature";
	properties: Record<string, unknown>;
	geometry: { type: string; coordinates: unknown };
};
type Fixture = {
	catalogue: { code: string; name: string; parent: string }[];
	city: Feature;
	wards: Feature[];
	roads: Feature[];
	pois: Feature[];
	companies: Feature[];
};

const box = (west: number, south: number): Position[] => [
	[west, south],
	[west + 0.01, south],
	[west + 0.01, south + 0.01],
	[west, south + 0.01],
	[west, south],
];
const point = (
	id: string,
	ward: string,
	[lon, lat]: Position,
	extra: Record<string, unknown> = {},
): Feature => ({
	type: "Feature",
	properties: { id, name: `Điểm ${id}`, kind: "cafe", ward, ...extra },
	geometry: { type: "Point", coordinates: [lon, lat] },
});
const line = (
	id: string,
	coordinates: Position[],
	extra: Record<string, unknown> = {},
): Feature => ({
	type: "Feature",
	properties: { id, name: "", kind: "residential", alley: false, ...extra },
	geometry: { type: "LineString", coordinates },
});
const ward = (
	code: string,
	name: string,
	polygon: Position[],
	extra: Record<string, unknown>,
) => ({
	type: "Feature" as const,
	properties: {
		code,
		id: code,
		name,
		pcode: `VNM.011.${code.slice(-3)}`,
		population: 100,
		areaKm2: 1.19,
		...extra,
	},
	geometry: { type: "Polygon", coordinates: [polygon] },
});

function fixture(): Fixture {
	return {
		catalogue: [
			{ code: "10001", name: "Phường Một", parent: "46" },
			{ code: "10002", name: "Xã Hai", parent: "46" },
		],
		city: {
			type: "Feature",
			properties: { id: "46", name: "Thành phố Huế" },
			geometry: {
				type: "Polygon",
				coordinates: [
					[
						[107, 16],
						[107.02, 16],
						[107.02, 16.01],
						[107, 16.01],
						[107, 16],
					],
				],
			},
		},
		wards: [
			ward("10001", "Phường Một", box(107, 16), {}),
			ward("10002", "Xã Hai", box(107.01, 16), { population: null }),
		],
		roads: [
			line("way/1", [
				[107.002, 16.005],
				[107.018, 16.005],
			]),
			line("way/2", [
				[107.002, 16.002],
				[107.004, 16.002],
			]),
		],
		pois: [
			point("node/1", "10001", [107.005, 16.005]),
			point("node/2", "10001", [107.01, 16.005]),
		],
		companies: [
			point("node/10", "10001", [107.005, 16.008], { sample: true }),
			point("node/11", "10002", [107.015, 16.008], { sample: false }),
		],
	};
}

function snapshot(data: Fixture): { dir: string; report: string } {
	const dir = mkdtempSync(join(tmpdir(), "hue-quality-"));
	workdirs.push(dir);
	const write = (name: string, body: unknown) =>
		writeFileSync(join(dir, name), JSON.stringify(body, null, 2));
	write("catalogue.json", data.catalogue);
	write("city.geojson", { type: "FeatureCollection", features: [data.city] });
	for (const layer of ["wards", "roads", "pois", "companies"] as const) {
		write(`${layer}.geojson`, {
			type: "FeatureCollection",
			features: data[layer],
		});
	}
	// Provenance document: same shape as public/hue/OSM.md, counts of this snapshot.
	writeFileSync(
		join(dir, "OSM.md"),
		[
			"# Fixture",
			"",
			`\`hue_roads.parquet\` \`${"0".repeat(64)}\``,
			"",
			"Ảnh chụp tệp 03/12/2026.",
			"",
			"| Lớp | Nguồn | Ngoài thành phố | Loại khác | Trong tệp |",
			"| --- | --- | --- | --- | --- |",
			`| Đường | ${data.roads.length} | 0 | 0 | ${data.roads.length} |`,
			`| Địa điểm | ${data.pois.length} | 0 | 0 | ${data.pois.length} |`,
			`| Công ty | ${data.companies.length} node | 0 | 0 | ${data.companies.length} |`,
		].join("\n"),
	);
	return { dir, report: join(dir, "hue-quality.json") };
}

function quality(dir: string, report: string, extra: string[] = []) {
	if (!uv) throw new Error("uv not found");
	const result = Bun.spawnSync({
		cmd: [
			uv,
			"run",
			"--quiet",
			"--with",
			"shapely==2.2.0",
			"--with",
			"pyproj==3.8.0",
			"--with",
			"numpy",
			"python",
			join(root, "scripts/hue/quality.py"),
			"--data",
			dir,
			"--catalogue",
			join(dir, "catalogue.json"),
			"--report",
			report,
			...extra,
		],
		cwd: root,
		stdout: "pipe",
		stderr: "pipe",
	});
	const stdout = result.stdout.toString();
	return {
		exitCode: result.exitCode,
		stdout,
		stderr: result.stderr.toString(),
		report: existsSync(report)
			? safeRead(report)
			: (undefined as unknown as Report),
	};
}

type Report = {
	status: string;
	counts: Record<string, number>;
	invariants: {
		id: string;
		status: string;
		detail?: string[];
		observed?: Record<string, unknown>;
	}[];
	coverage: {
		code: string;
		poiState: string;
		populationState: string;
		roadKm: number;
	}[];
	changes: {
		datasets: Record<string, { delta: number | null }>;
		invariants: { newlyFailing: string[] };
	};
};

function safeRead(path: string): Report {
	return JSON.parse(readFileSync(path, "utf8")) as Report;
}

const invariant = (report: Report, id: string) => {
	const found = report.invariants.find((item) => item.id === id);
	if (!found) throw new Error(`missing invariant ${id}`);
	return found;
};

afterAll(() => {
	for (const dir of workdirs) rmSync(dir, { recursive: true, force: true });
});

describe("Huế data quality gate (HUE-25)", () => {
	test("clipping rounds only sub-decimetre pieces and assigns a shared edge once", () => {
		const data = fixture();
		data.roads = [
			line(
				"way/1",
				[
					[107.009, 16.005],
					[107.0100002, 16.005],
				],
				{ wardMeters: { "10001": 106.9 } },
			),
			line(
				"way/2",
				[
					[107.01, 16.002],
					[107.01, 16.004],
				],
				{ wardMeters: { "10001": 222 } },
			),
		];
		const { dir, report } = snapshot(data);
		expect(quality(dir, report).exitCode).toBe(0);
	});
	test("commercial sites require a name and address, not just a category", () => {
		const data = fixture();
		data.pois[0].properties.establishment = true;
		const { dir, report } = snapshot(data);
		expect(quality(dir, report).exitCode).toBe(2);
	});
	test("a clean snapshot passes and labels zero, missing and measured data apart", () => {
		const { dir, report } = snapshot(fixture());
		const run = quality(dir, report);
		expect(run.stderr).toBe("");
		expect(run.exitCode).toBe(0);
		expect(run.report.status).toBe("pass");
		expect(run.report.counts).toMatchObject({
			wards: 2,
			roads: 2,
			pois: 2,
			companies: 2,
		});
		expect(run.report.counts.companiesSample).toBe(1);
		expect(run.report.counts.companiesReview).toBe(1);
		expect(invariant(run.report, "ward-meters").observed?.label).toBe(
			"not measured",
		);
		const second = run.report.coverage.find((row) => row.code === "10002");
		expect(second?.poiState).toBe("confirmed-zero");
		expect(second?.populationState).toBe("not-collected");
		expect(run.report.coverage[0].roadKm).toBeGreaterThan(0);
	});

	test("a point shared by two wards is reported, not failed, and keeps its declared code", () => {
		const { dir, report } = snapshot(fixture());
		const run = quality(dir, report);
		const containment = invariant(run.report, "containment");
		expect(containment.status).toBe("pass");
		expect(containment.observed?.boundaryDuplicates).toBe(1);
		expect(containment.observed?.blankWard).toBe(0);
	});

	test("a swapped coordinate axis fails instead of silently plotting", () => {
		const data = fixture();
		data.pois[0].geometry.coordinates = [16.005, 107.005];
		const { dir, report } = snapshot(data);
		const run = quality(dir, report);
		expect(run.exitCode).toBe(2);
		expect(run.report.status).toBe("fail");
		expect(invariant(run.report, "coordinate-order").status).toBe("fail");
	});

	test("a duplicated ward code fails the catalogue and the uniqueness check", () => {
		const data = fixture();
		data.wards[1].properties.code = "10001";
		data.wards[1].properties.id = "10001";
		const { dir, report } = snapshot(data);
		const run = quality(dir, report);
		expect(run.exitCode).toBe(2);
		expect(invariant(run.report, "codes-unique").status).toBe("fail");
		expect(invariant(run.report, "catalogue").status).toBe("fail");
	});

	test("a self-intersecting polygon fails the geometry check", () => {
		const data = fixture();
		data.wards[1].geometry = {
			type: "Polygon",
			coordinates: [
				[
					[107.01, 16],
					[107.02, 16.01],
					[107.02, 16],
					[107.01, 16.01],
					[107.01, 16],
				],
			],
		};
		const { dir, report } = snapshot(data);
		const run = quality(dir, report);
		expect(run.exitCode).toBe(2);
		expect(invariant(run.report, "geometry-valid").status).toBe("fail");
	});

	test("a POI outside every ward fails containment and is never moved inside", () => {
		const data = fixture();
		data.pois.push(point("node/3", "10001", [107.5, 16.5]));
		const { dir, report } = snapshot(data);
		const run = quality(dir, report);
		expect(run.exitCode).toBe(2);
		expect(invariant(run.report, "containment").status).toBe("fail");
		expect(invariant(run.report, "containment").observed?.pois).toMatchObject({
			outside: 1,
		});
	});

	test("wardMeters that count a crossing road twice fail while the plain snapshot passes", () => {
		const data = fixture();
		const clean = snapshot(data);
		expect(quality(clean.dir, clean.report).report.status).toBe("pass");

		const doubled = fixture();
		doubled.roads[0].properties.wardMeters = {
			"10001": 1710.0,
			"10002": 1710.0,
		};
		const dirty = snapshot(doubled);
		const run = quality(dirty.dir, dirty.report);
		expect(run.exitCode).toBe(2);
		expect(invariant(run.report, "ward-meters").status).toBe("fail");
		expect(invariant(run.report, "ward-meters").detail?.join(" ")).toContain(
			"exceeds",
		);
	});

	test("wardMeters that match the clipped length pass", () => {
		const data = fixture();
		data.roads = [
			line("way/1", [
				[107.002, 16.005],
				[107.004, 16.005],
			]),
		];
		const { dir, report } = snapshot(data);
		const first = quality(dir, report);
		expect(first.exitCode).toBe(0);
		const metres = first.report.coverage[0].roadKm * 1000;
		expect(metres).toBeGreaterThan(0);

		data.roads[0].properties.wardMeters = { "10001": metres };
		const exact = snapshot(data);
		const run = quality(exact.dir, exact.report);
		expect(run.exitCode).toBe(0);
		expect(
			invariant(run.report, "ward-meters").observed?.roadsWithWardMeters,
		).toBe(1);
	});

	test("wardMeters that omit a ward the road crosses fail", () => {
		const data = fixture();
		data.roads = [
			line("way/1", [
				[107.002, 16.005],
				[107.018, 16.005],
			]),
		];
		data.roads[0].properties.wardMeters = { "10001": 856 };
		const { dir, report } = snapshot(data);
		const run = quality(dir, report);
		expect(run.exitCode).toBe(2);
		expect(invariant(run.report, "ward-meters").detail?.join(" ")).toContain(
			"missing 10002",
		);
	});

	test("a changed feature count is reported against the previous version, not failed", () => {
		const data = fixture();
		const { dir, report } = snapshot(data);
		const first = quality(dir, report);
		expect(first.report.changes).toMatchObject({ previous: null });
		expect(first.report).toHaveProperty("auditSha");

		data.pois.push(point("node/4", "10001", [107.006, 16.006]));
		const { dir: again } = snapshot(data);
		const second = quality(again, report);
		expect(second.exitCode).toBe(0);
		expect(second.report.status).toBe("pass");
		expect(second.report.changes.datasets.pois.delta).toBe(1);
		expect(second.report.changes.invariants.newlyFailing).toEqual([]);
	});

	test("--check passes on a current report and fails on a stale one", () => {
		const data = fixture();
		const { dir, report } = snapshot(data);
		expect(quality(dir, report).exitCode).toBe(0);
		const current = quality(dir, report, ["--check"]);
		expect(current.exitCode).toBe(0);

		data.roads.push(
			line("way/3", [
				[107.002, 16.004],
				[107.004, 16.004],
			]),
		);
		const { dir: changed } = snapshot(data);
		const stale = quality(changed, report, ["--check"]);
		expect(stale.exitCode).toBe(3);
		expect(stale.stdout).toContain("changed since the report was written");
	});
});
