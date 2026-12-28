import { describe, expect, test } from "bun:test";
import { landmarkMesh } from "../../src/features/hue/studies/heritage-meshes";

type MeshStats = {
	xMin: number;
	xMax: number;
	yMin: number;
	yMax: number;
	zMin: number;
	zMax: number;
	vertices: number;
	triangles: number;
	brightnessMin: number;
	brightnessMax: number;
	saturatedRed: number;
	goldLike: number;
};

function stats(mesh: Float32Array): MeshStats {
	expect(mesh).toBeInstanceOf(Float32Array);
	expect(mesh.length % 6).toBe(0);
	expect(mesh.length).toBeGreaterThan(0);
	const vertices = mesh.length / 6;
	expect(vertices % 3).toBe(0);
	const out: MeshStats = {
		xMin: Infinity,
		xMax: -Infinity,
		yMin: Infinity,
		yMax: -Infinity,
		zMin: Infinity,
		zMax: -Infinity,
		vertices,
		triangles: vertices / 3,
		brightnessMin: Infinity,
		brightnessMax: -Infinity,
		saturatedRed: 0,
		goldLike: 0,
	};
	for (let i = 0; i < mesh.length; i += 6) {
		const x = mesh[i];
		const y = mesh[i + 1];
		const z = mesh[i + 2];
		const r = mesh[i + 3];
		const g = mesh[i + 4];
		const b = mesh[i + 5];
		for (const value of [x, y, z, r, g, b]) {
			expect(Number.isFinite(value)).toBe(true);
		}
		for (const channel of [r, g, b]) {
			expect(channel).toBeGreaterThanOrEqual(0);
			expect(channel).toBeLessThanOrEqual(1);
		}
		out.xMin = Math.min(out.xMin, x);
		out.xMax = Math.max(out.xMax, x);
		out.yMin = Math.min(out.yMin, y);
		out.yMax = Math.max(out.yMax, y);
		out.zMin = Math.min(out.zMin, z);
		out.zMax = Math.max(out.zMax, z);
		const brightness = 0.2126 * r + 0.7152 * g + 0.0722 * b;
		out.brightnessMin = Math.min(out.brightnessMin, brightness);
		out.brightnessMax = Math.max(out.brightnessMax, brightness);
		if (r > 0.32 && g < r * 0.55 && b < r * 0.55) out.saturatedRed += 1;
		if (r > 0.3 && g / r > 0.68 && b / r < 0.45) out.goldLike += 1;
	}
	return out;
}

function expectGrounded(s: MeshStats) {
	expect(s.zMin).toBeGreaterThanOrEqual(-0.01);
	expect(s.zMin).toBeLessThanOrEqual(0.4);
}

function expectBakedShading(s: MeshStats) {
	expect(s.brightnessMax - s.brightnessMin).toBeGreaterThan(0.08);
}

function expectDetailPair(id: string) {
	const coarse = stats(landmarkMesh(id, false));
	const detailed = stats(landmarkMesh(id, true));
	expect(detailed.triangles).toBeGreaterThan(coarse.triangles);
	expect(detailed.triangles / coarse.triangles).toBeGreaterThan(1.3);
	expectGrounded(coarse);
	expectGrounded(detailed);
	expectBakedShading(coarse);
	expectBakedShading(detailed);
	expect(Math.abs(detailed.zMax - coarse.zMax)).toBeLessThan(2);
	expect(Math.abs(detailed.xMin - coarse.xMin)).toBeLessThan(1.5);
	expect(Math.abs(detailed.xMax - coarse.xMax)).toBeLessThan(1.5);
	expect(Math.abs(detailed.yMin - coarse.yMin)).toBeLessThan(1.5);
	expect(Math.abs(detailed.yMax - coarse.yMax)).toBeLessThan(1.5);
	return { coarse, detailed };
}

describe("heritage landmark meshes", () => {
	test("unknown ids return an empty mesh", () => {
		expect(landmarkMesh("dien-thai-hoa", true).length).toBe(0);
		expect(landmarkMesh("", false).length).toBe(0);
		expect(landmarkMesh("__proto__", true).length).toBe(0);
	});

	test("Thiên Mụ: compact tower and planted grounds at both detail levels", () => {
		const { coarse, detailed } = expectDetailPair("thien-mu");
		expect(coarse.triangles).toBeLessThan(1000);
		expect(detailed.triangles).toBeLessThan(3000);
		for (const s of [coarse, detailed]) {
			expect(s.zMax).toBeGreaterThan(19);
			expect(s.zMax).toBeLessThan(23);
			expect(s.xMax - s.xMin).toBeGreaterThan(20);
			expect(s.xMax - s.xMin).toBeLessThan(40);
		}
	});

	test("Quốc Học: school walls and trees start above ground", () => {
		expectDetailPair("quoc-hoc-hue");
	});

	test("outputs are deterministic", () => {
		for (const id of [
			"ngo-mon",
			"ky-dai",
			"truong-tien",
			"quoc-hoc-hue",
			"thien-mu",
		]) {
			expect(Array.from(landmarkMesh(id, true))).toEqual(
				Array.from(landmarkMesh(id, true)),
			);
		}
	});

	test("Ngọ Môn: footprint, height, shading and detail levels follow the surveyed base", () => {
		const { coarse, detailed } = expectDetailPair("ngo-mon");
		for (const s of [coarse, detailed]) {
			// 57.77 m x 27.06 m base rotated 36.3° at +9 m east, +2.6 m north.
			expect(s.xMin).toBeGreaterThan(-25);
			expect(s.xMin).toBeLessThan(-19);
			expect(s.xMax).toBeGreaterThan(37);
			expect(s.xMax).toBeLessThan(44);
			expect(s.yMin).toBeGreaterThan(-29);
			expect(s.yMin).toBeLessThan(-23);
			expect(s.yMax).toBeGreaterThan(28);
			expect(s.yMax).toBeLessThan(33);
			// 4.76 m base + 1.14 m platform + two roof tiers.
			expect(s.zMax).toBeGreaterThan(13);
			expect(s.zMax).toBeLessThan(16);
			expect(s.goldLike).toBeGreaterThan(40);
			expect(s.saturatedRed).toBeGreaterThan(20);
		}
		expect(detailed.triangles).toBeGreaterThan(10000);
	});

	test("Kỳ Đài: stepped tiers, 37 m pole, red flag and yellow star", () => {
		const { coarse, detailed } = expectDetailPair("ky-dai");
		for (const s of [coarse, detailed]) {
			expect(s.xMin).toBeGreaterThan(-21);
			expect(s.xMin).toBeLessThan(-15);
			expect(s.xMax).toBeGreaterThan(19);
			expect(s.xMax).toBeLessThan(24);
			expect(s.yMin).toBeGreaterThan(-25);
			expect(s.yMin).toBeLessThan(-19);
			expect(s.yMax).toBeGreaterThan(11);
			expect(s.yMax).toBeLessThan(17);
			// 17.5 m tiers + 37 m pole = 54.5 m.
			expect(s.zMax).toBeGreaterThan(53.5);
			expect(s.zMax).toBeLessThan(55.5);
			expect(s.saturatedRed).toBeGreaterThan(30);
			expect(s.goldLike).toBeGreaterThan(5);
		}
		expect(detailed.triangles).toBeGreaterThan(2500);
	});

	test("Trường Tiền: six spans aligned to the OSM axis and sight-point offset", () => {
		const { coarse, detailed } = expectDetailPair("truong-tien");
		// Sight point [107.5887855, 16.4689507]; centre is +8 m east, −6 m north.
		const centerEast = 8;
		const centerNorth = -6;
		const bearing = (133.2 * Math.PI) / 180;
		const axisEast = Math.sin(bearing);
		const axisNorth = Math.cos(bearing);
		const sideEast = -axisNorth;
		const sideNorth = axisEast;
		for (const s of [coarse, detailed]) {
			const mesh = landmarkMesh("truong-tien", s === detailed);
			// No transverse beam should cut through the traffic lane.
			for (let i = 0; i < mesh.length; i += 18) {
				const sides = [i, i + 6, i + 12].map(
					(j) =>
						(mesh[j] - centerEast) * sideEast +
						(mesh[j + 1] - centerNorth) * sideNorth,
				);
				if (Math.min(...sides) < -3 && Math.max(...sides) > 3) {
					const z = [mesh[i + 2], mesh[i + 8], mesh[i + 14]];
					expect(Math.max(...z) < 5.8 || Math.min(...z) > 9.4).toBe(true);
				}
			}
			let alongMin = Infinity;
			let alongMax = -Infinity;
			let sideMin = Infinity;
			let sideMax = -Infinity;
			for (let i = 0; i < mesh.length; i += 6) {
				const dx = mesh[i] - centerEast;
				const dy = mesh[i + 1] - centerNorth;
				const along = dx * axisEast + dy * axisNorth;
				const side = dx * sideEast + dy * sideNorth;
				alongMin = Math.min(alongMin, along);
				alongMax = Math.max(alongMax, along);
				sideMin = Math.min(sideMin, side);
				sideMax = Math.max(sideMax, side);
			}
			expect(alongMin).toBeGreaterThan(-203);
			expect(alongMin).toBeLessThan(-199);
			expect(alongMax).toBeGreaterThan(199);
			expect(alongMax).toBeLessThan(203);
			expect(Math.abs((alongMin + alongMax) / 2)).toBeLessThan(0.6);
			expect(alongMax - alongMin).toBeGreaterThan(400.5);
			expect(alongMax - alongMin).toBeLessThan(404.5);
			expect(sideMax - sideMin).toBeGreaterThan(8);
			expect(sideMax - sideMin).toBeLessThan(13);
			expect(Math.abs((sideMin + sideMax) / 2)).toBeLessThan(0.5);
			expect(s.zMax).toBeGreaterThan(9);
			expect(s.zMax).toBeLessThan(13);
		}
		expect(detailed.triangles).toBeGreaterThan(6000);

		// Geometry endpoints stay within 5 m of the surveyed OSM endpoints.
		const metersPerDegLon = 106740;
		const metersPerDegLat = 110574;
		const originLon = 107.5887855;
		const originLat = 16.4689507;
		const endpoints = [
			{ lon: 107.587461, lat: 16.4701535 },
			{ lon: 107.5902548, lat: 16.4676379 },
		];
		for (const endpoint of endpoints) {
			const east = (endpoint.lon - originLon) * metersPerDegLon;
			const north = (endpoint.lat - originLat) * metersPerDegLat;
			const mesh = landmarkMesh("truong-tien", true);
			let best = Infinity;
			for (let i = 0; i < mesh.length; i += 6) {
				best = Math.min(best, Math.hypot(mesh[i] - east, mesh[i + 1] - north));
			}
			expect(best).toBeLessThan(5);
		}
	});
});
