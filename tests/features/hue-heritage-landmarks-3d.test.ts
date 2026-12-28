import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	clearHeritageLandmarkCache,
	composeLandmarkMatrix,
	HERITAGE_LANDMARK_FOCUS_BEARING,
	HERITAGE_LANDMARK_IDS,
	HERITAGE_LANDMARK_LAYER_ID,
	HERITAGE_LANDMARK_OFFSETS,
	HeritageLandmarkLayer,
	heritageLandmarkDetailForZoom,
	heritageLandmarkFocus,
	heritageLandmarkMarkerLift,
	isHeritageLandmarkId,
	landmarkModelMatrix,
	multiplyMat4,
} from "../../src/features/hue/studies/heritage-landmark-layer";
import { sightById } from "../../src/features/hue/sights-data";

const STUDY_DIR = join(import.meta.dir, "../../src/features/hue/studies");
const legacySource = readFileSync(join(STUDY_DIR, "HeritageMap.tsx"), "utf8");
const layerSource = readFileSync(
	join(STUDY_DIR, "heritage-landmark-layer.ts"),
	"utf8",
);

function fakeGl() {
	const counts: Record<string, number> = {};
	const bump = (name: string) => {
		counts[name] = (counts[name] ?? 0) + 1;
	};
	const listeners = new Map<string, Set<(event: Event) => void>>();
	const canvas = {
		addEventListener(type: string, listener: (event: Event) => void) {
			const set = listeners.get(type) ?? new Set();
			set.add(listener);
			listeners.set(type, set);
		},
		removeEventListener(type: string, listener: (event: Event) => void) {
			listeners.get(type)?.delete(listener);
		},
	};
	const gl = {
		VERTEX_SHADER: 0x8b31,
		FRAGMENT_SHADER: 0x8b30,
		COMPILE_STATUS: 0x8b81,
		LINK_STATUS: 0x8b82,
		ARRAY_BUFFER: 0x8892,
		STATIC_DRAW: 0x88e4,
		FLOAT: 0x1406,
		TRIANGLES: 0x0004,
		CULL_FACE: 0x0b44,
		canvas,
		createShader: () => ({}) as WebGLShader,
		shaderSource: () => {},
		compileShader: () => {},
		getShaderParameter: () => true,
		deleteShader: () => bump("deleteShader"),
		createProgram: () => ({}) as WebGLProgram,
		attachShader: () => {},
		linkProgram: () => {},
		getProgramParameter: () => true,
		getUniformLocation: () => ({}) as WebGLUniformLocation,
		deleteProgram: () => bump("deleteProgram"),
		createBuffer: () => {
			bump("createBuffer");
			return {} as WebGLBuffer;
		},
		deleteBuffer: () => bump("deleteBuffer"),
		createVertexArray: () => {
			bump("createVertexArray");
			return {} as WebGLVertexArrayObject;
		},
		deleteVertexArray: () => bump("deleteVertexArray"),
		bindVertexArray: () => {},
		bindBuffer: () => {},
		bufferData: () => {},
		enableVertexAttribArray: () => {},
		vertexAttribPointer: () => {},
		getParameter: () => null,
		isEnabled: () => true,
		enable: () => bump("enable"),
		uniform1i: (_: unknown, value: number) => bump(value ? "shadow" : "solid"),
		useProgram: () => {},
		uniformMatrix4fv: () => bump("uniformMatrix4fv"),
		drawArrays: () => bump("drawArrays"),
		disable: () => bump("disable"),
	} as unknown as WebGL2RenderingContext;
	return { gl, counts, listeners, canvas };
}

const IDENTITY = new Float64Array([
	1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
]);

describe("heritage landmark geometry helpers", () => {
	beforeEach(() => clearHeritageLandmarkCache());

	test("local landmarks include Thiên Mụ and LOD switches at close zoom", () => {
		expect(isHeritageLandmarkId("thien-mu")).toBe(true);
		for (const id of HERITAGE_LANDMARK_IDS) {
			expect(isHeritageLandmarkId(id)).toBe(true);
		}
		expect(isHeritageLandmarkId("dien-thai-hoa")).toBe(false);
		expect(isHeritageLandmarkId(null)).toBe(false);
		expect(heritageLandmarkDetailForZoom(14.5)).toBe(false);
		expect(heritageLandmarkDetailForZoom(15.99)).toBe(false);
		expect(heritageLandmarkDetailForZoom(16)).toBe(true);
		expect(heritageLandmarkDetailForZoom(18)).toBe(true);
		expect(heritageLandmarkDetailForZoom(Number.NaN)).toBe(false);
	});

	test("model matrix maps east, north and up to conformal Mercator around the exact sight", () => {
		for (const id of HERITAGE_LANDMARK_IDS) {
			const sight = sightById(id);
			if (!sight) throw new Error(`missing ${id}`);
			const model = landmarkModelMatrix(sight.lon, sight.lat);
			expect(model[0]).toBeGreaterThan(0);
			expect(model[5]).toBeLessThan(0);
			expect(model[10]).toBeGreaterThan(0);
			expect(model[12]).toBeCloseTo((180 + sight.lon) / 360, 12);
			expect(model[13]).toBeGreaterThan(0);
			expect(model[15]).toBe(1);
		}
	});

	test("combined matrix keeps camera translation cancellation in float64 before upload", () => {
		const sight = sightById("ngo-mon");
		if (!sight) throw new Error("missing ngo-mon");
		const model = landmarkModelMatrix(sight.lon, sight.lat);
		const originX = model[12] ?? 0;
		const originY = model[13] ?? 0;
		const scale = 1e7;
		const projection = new Float64Array([
			scale,
			0,
			0,
			0,
			0,
			-scale,
			0,
			0,
			0,
			0,
			scale,
			0,
			-originX * scale,
			originY * scale,
			0,
			1,
		]);
		const mvp = composeLandmarkMatrix(projection, sight.lon, sight.lat);
		expect(mvp).toBeInstanceOf(Float32Array);
		expect(mvp).toHaveLength(16);
		expect(Math.abs(mvp[12] ?? Number.NaN)).toBeLessThan(1e-3);
		expect(Math.abs(mvp[13] ?? Number.NaN)).toBeLessThan(1e-3);
		// A naive float32 product of the projection and model translations
		// would lose metres here; the double product cancels to ~0 first.
		const doubleProduct = multiplyMat4(
			projection,
			landmarkModelMatrix(sight.lon, sight.lat),
		);
		expect(doubleProduct[12]).toBeLessThan(1e-6);
		expect(doubleProduct[13]).toBeLessThan(1e-6);
	});

	test("focus view centres each model offset and looks from the south-east", () => {
		const metresPerDegree = (2 * Math.PI * 6371008.8) / 360;
		for (const id of HERITAGE_LANDMARK_IDS) {
			const sight = sightById(id);
			if (!sight) throw new Error(`missing ${id}`);
			const focus = heritageLandmarkFocus(id, 1366, 768);
			const offset = HERITAGE_LANDMARK_OFFSETS[id];
			const east =
				(focus.center[0] - sight.lon) *
				metresPerDegree *
				Math.cos((sight.lat * Math.PI) / 180);
			const north = (focus.center[1] - sight.lat) * metresPerDegree;
			expect(east).toBeCloseTo(offset.east, 5);
			expect(north).toBeCloseTo(offset.north, 5);
			expect(focus.bearing).toBe(
				id === "truong-tien" ? 43.2 : HERITAGE_LANDMARK_FOCUS_BEARING,
			);
			expect(focus.zoom).toBeGreaterThanOrEqual(14.5);
			expect(focus.zoom).toBeLessThanOrEqual(19.4);
		}
		const bridgeDesktop = heritageLandmarkFocus("truong-tien", 1366, 768);
		const bridgePhone = heritageLandmarkFocus("truong-tien", 390, 844);
		expect(bridgePhone.zoom).toBeLessThanOrEqual(bridgeDesktop.zoom);
	});

	test("selected marker lift grows with zoom and stays finite", () => {
		for (const id of HERITAGE_LANDMARK_IDS) {
			const low = heritageLandmarkMarkerLift(id, 15);
			const high = heritageLandmarkMarkerLift(id, 18);
			expect(low).toBeGreaterThan(0);
			expect(high).toBeGreaterThanOrEqual(low);
			expect(Number.isFinite(high)).toBe(true);
		}
	});
});

describe("heritage landmark WebGL2 custom layer", () => {
	beforeEach(() => clearHeritageLandmarkCache());

	test("adds once for 3D, rebuilds on LOD, draws double-sided and cleans every resource", () => {
		const { gl, counts, listeners } = fakeGl();
		const map = {
			getZoom: () => 14.5,
			triggerRepaint: () => {},
		};
		const layer = new HeritageLandmarkLayer();
		layer.onAdd(map, gl);
		expect(layer.id).toBe(HERITAGE_LANDMARK_LAYER_ID);
		expect(layer.type).toBe("custom");
		expect(layer.renderingMode).toBe("3d");
		expect(layer.isUsable()).toBe(true);
		expect(counts.createBuffer ?? 0).toBe(0);
		expect(listeners.get("webglcontextlost")?.size ?? 0).toBe(1);

		layer.render(gl, { defaultProjectionData: { mainMatrix: IDENTITY } });
		expect(counts.drawArrays ?? 0).toBeGreaterThan(0);
		expect(counts.disable ?? 0).toBeGreaterThan(0);
		expect(counts.uniformMatrix4fv ?? 0).toBeGreaterThan(0);

		const buffersAtOverview = counts.createBuffer ?? 0;
		layer.render(gl, { defaultProjectionData: { mainMatrix: IDENTITY } });
		expect(counts.createBuffer ?? 0).toBe(buffersAtOverview);

		map.getZoom = () => 17;
		layer.render(gl, { defaultProjectionData: { mainMatrix: IDENTITY } });
		expect(counts.createBuffer ?? 0).toBeGreaterThan(buffersAtOverview);
		expect(counts.deleteBuffer ?? 0).toBeGreaterThan(0);
		expect(counts.shadow).toBe(5);
		expect(counts.solid).toBe(5);
		expect(counts.enable).toBe(counts.disable);

		const drawsBeforeRemove = counts.drawArrays ?? 0;
		layer.onRemove(map, gl);
		expect(layer.isUsable()).toBe(false);
		expect(counts.deleteProgram ?? 0).toBeGreaterThanOrEqual(1);
		expect(counts.deleteShader ?? 0).toBeGreaterThanOrEqual(2);
		expect(counts.deleteBuffer ?? 0).toBe(counts.createBuffer ?? 0);
		expect(counts.deleteVertexArray ?? 0).toBe(counts.createVertexArray ?? 0);
		expect(listeners.get("webglcontextlost")?.size ?? 0).toBe(0);
		expect(listeners.get("webglcontextrestored")?.size ?? 0).toBe(0);
		layer.render(gl, { defaultProjectionData: { mainMatrix: IDENTITY } });
		expect(counts.drawArrays ?? 0).toBe(drawsBeforeRemove);
		// Removing twice is safe.
		layer.onRemove(map, gl);
	});

	test("keeps the end of the bridge when its anchor is outside the viewport", () => {
		const { gl, counts } = fakeGl();
		const layer = new HeritageLandmarkLayer();
		const map = { getZoom: () => 17 };
		layer.onAdd(map, gl);
		const bridge = sightById("truong-tien");
		if (!bridge) throw new Error("Missing bridge");
		const model = landmarkModelMatrix(bridge.lon, bridge.lat);
		const projection = IDENTITY.slice();
		projection[0] = projection[5] = 1 / (100 * model[0]);
		projection[12] = -model[12] * projection[0] + 2;
		projection[13] = -model[13] * projection[5];
		layer.render(gl, { defaultProjectionData: { mainMatrix: projection } });
		expect(counts.createBuffer).toBe(1);
		expect(counts.drawArrays).toBe(2);
		layer.onRemove(map, gl);
	});

	test("context loss detaches references and restore rebuilds without throwing", () => {
		const { gl, counts, listeners, canvas } = fakeGl();
		const map = { getZoom: () => 16, triggerRepaint: () => {} };
		const layer = new HeritageLandmarkLayer();
		layer.onAdd(map, gl);
		expect(layer.isUsable()).toBe(true);
		const lost = [...(listeners.get("webglcontextlost") ?? [])][0];
		lost?.call(canvas, {} as Event);
		expect(layer.isUsable()).toBe(false);
		const restored = [...(listeners.get("webglcontextrestored") ?? [])][0];
		restored?.call(canvas, {} as Event);
		expect(layer.isUsable()).toBe(true);
		layer.render(gl, { defaultProjectionData: { mainMatrix: IDENTITY } });
		expect(counts.drawArrays ?? 0).toBeGreaterThan(0);
		layer.onRemove(map, gl);
		expect(layer.isUsable()).toBe(false);
	});

	test("missing projection or broken meshes no-op instead of throwing", () => {
		const { gl } = fakeGl();
		const layer = new HeritageLandmarkLayer();
		layer.onAdd({ getZoom: () => 16 }, gl);
		let threw = false;
		try {
			layer.render(gl, {});
			layer.render(gl, {
				defaultProjectionData: { mainMatrix: new Float32Array(3) },
			});
		} catch {
			threw = true;
		}
		expect(threw).toBe(false);
	});
});

describe("HeritageMap local-only integration", () => {
	test("layer module imports the worker meshes and uses no runtime map dependency", () => {
		expect(layerSource).toContain(
			'import { landmarkMesh } from "./heritage-meshes"',
		);
		expect(layerSource).not.toMatch(
			/^\s*import\s+[^;]*from\s+["']maplibre-gl["']/m,
		);
		expect(layerSource).not.toMatch(
			/^\s*import\s+[^;]*from\s+["']wemap-gl-js/m,
		);
	});

	test("custom layer is added only on the local Cố đô 3D path and removed on 2D/teardown", () => {
		expect(legacySource).toContain("heritage-landmark-layer");
		expect(legacySource).toContain("HERITAGE_LANDMARK_LAYER_ID");
		expect(legacySource).toMatch(
			/if \(source !== "wemap"\)[\s\S]{0,500}syncHeritageLandmarkLayer\(live, modeRef\.current, landmarkLayerRef\)/,
		);
		expect(legacySource).toMatch(
			/function syncHeritageLandmarkLayer[\s\S]{0,2500}if \(mode !== "3d"\)[\s\S]{0,300}remove\(\)/,
		);
		expect(legacySource).toMatch(
			/function syncHeritageLandmarkLayer[\s\S]{0,3000}map\.addLayer\(layer, HERITAGE_LANDMARK_BEFORE_LAYER_ID\)/,
		);
		expect(legacySource).toMatch(
			/function syncHeritageLandmarkLayer[\s\S]{0,3500}setBuildingExtrusion\(map, mode, true\)/,
		);
		expect(legacySource).toMatch(
			/function syncHeritageLandmarkLayer[\s\S]{0,3500}catch \{[\s\S]{0,500}setBuildingExtrusion\(map, mode, false\)/,
		);
		expect(legacySource).toMatch(
			/const clearLocal = \(\) => \{[\s\S]{0,900}removeLayer\(HERITAGE_LANDMARK_LAYER_ID\)/,
		);
		expect(legacySource).toContain("setBuildingExtrusion(live, next);");
		expect(legacySource).toContain("setMode(next)");
	});

	test("selection focuses a close-up from the south-east and lifts the selected marker with a leader", () => {
		expect(legacySource).toContain("heritageLandmarkFocus");
		expect(legacySource).toContain("heritageLandmarkMarkerLift");
		expect(legacySource).toContain("markerLeader");
		expect(legacySource).toMatch(/translateY\(-\$\{lift\}px\)/);
		expect(legacySource).toContain('data-testid="heritage-marker-leader"');
	});

	test("discloses the approximation concisely in both languages, with rotation controls", () => {
		expect(legacySource).toContain(
			"Mô hình địa danh minh họa từ kích thước công bố, không phải bản sao 3D đo đạc.",
		);
		expect(legacySource).toContain(
			"Landmark models are illustrative, built from published dimensions, not measured 3D scans.",
		);
		expect(legacySource).toContain('rotateLeft: "Xoay trái"');
		expect(legacySource).toContain('rotateRight: "Xoay phải"');
		expect(legacySource).toContain('rotateLeft: "Rotate left"');
		expect(legacySource).toContain('rotateRight: "Rotate right"');
	});
});
