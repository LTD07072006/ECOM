import { sightById, type Sight } from "../sights-data";
import { landmarkMesh } from "./heritage-meshes";

export const HERITAGE_LANDMARK_LAYER_ID = "hue-heritage-landmarks-3d";
export const HERITAGE_LANDMARK_BEFORE_LAYER_ID = "hue-roads-casing";
export const HERITAGE_LANDMARK_DETAIL_ZOOM = 16;
/** MapLibre bearing: the camera sits south-east of the model looking north-west. */
export const HERITAGE_LANDMARK_FOCUS_BEARING = 315;

export const HERITAGE_LANDMARK_IDS = [
	"ngo-mon",
	"ky-dai",
	"truong-tien",
	"quoc-hoc-hue",
	"thien-mu",
] as const;

export type HeritageLandmarkId = (typeof HERITAGE_LANDMARK_IDS)[number];

/** Model centres relative to their sight anchor, in metres east/north. */
export const HERITAGE_LANDMARK_OFFSETS: Record<
	HeritageLandmarkId,
	{ east: number; north: number }
> = {
	"ngo-mon": { east: 9, north: 2.6 },
	"ky-dai": { east: 1.7, north: -4 },
	"truong-tien": { east: 8, north: -6 },
	"quoc-hoc-hue": { east: 0, north: 0 },
	"thien-mu": { east: 0, north: 0 },
};

const EARTH_RADIUS_METRES = 6371008.8;
const EARTH_CIRCUMFERENCE_METRES = 2 * Math.PI * EARTH_RADIUS_METRES;

const FALLBACK_EXTENTS: Record<
	HeritageLandmarkId,
	{ width: number; depth: number; height: number }
> = {
	"ngo-mon": { width: 58, depth: 28, height: 19 },
	"ky-dai": { width: 24, depth: 24, height: 55 },
	"truong-tien": { width: 403, depth: 8, height: 6 },
	"quoc-hoc-hue": { width: 64, depth: 46, height: 14 },
	"thien-mu": { width: 30, depth: 26, height: 21 },
};

const FOCUS_MAX_ZOOM: Record<HeritageLandmarkId, number> = {
	"ngo-mon": 19.4,
	"ky-dai": 18.4,
	"truong-tien": 17.4,
	"quoc-hoc-hue": 18.8,
	"thien-mu": 19.4,
};

const FOCUS_FALLBACK_ZOOM: Record<HeritageLandmarkId, number> = {
	"ngo-mon": 17.4,
	"ky-dai": 17.4,
	"truong-tien": 16.4,
	"quoc-hoc-hue": 17.4,
	"thien-mu": 17.4,
};

export function isHeritageLandmarkId(
	id: string | null | undefined,
): id is HeritageLandmarkId {
	return (
		Boolean(id) &&
		(HERITAGE_LANDMARK_IDS as readonly string[]).includes(id as string)
	);
}

export function heritageLandmarkDetailForZoom(zoom: number): boolean {
	return Number.isFinite(zoom) && zoom >= HERITAGE_LANDMARK_DETAIL_ZOOM;
}

function mercatorX(lon: number): number {
	return (180 + lon) / 360;
}

function mercatorY(lat: number): number {
	return (
		(180 -
			(180 / Math.PI) *
				Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) /
		360
	);
}

function metresInMercator(lat: number): number {
	return 1 / (EARTH_CIRCUMFERENCE_METRES * Math.cos((lat * Math.PI) / 180));
}

/** Local metres (east, north, up) -> Web Mercator [0..1, 0..1, conformal z]. */
export function landmarkModelMatrix(lon: number, lat: number): Float64Array {
	const scale = metresInMercator(lat);
	const x = mercatorX(lon);
	const y = mercatorY(lat);
	return new Float64Array([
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
		x,
		y,
		0,
		1,
	]);
}

/** Column-major 4x4 multiply; kept in float64 until the WebGL upload. */
export function multiplyMat4(
	a: ArrayLike<number>,
	b: ArrayLike<number>,
): Float64Array {
	const out = new Float64Array(16);
	for (let col = 0; col < 4; col += 1) {
		for (let row = 0; row < 4; row += 1) {
			let sum = 0;
			for (let k = 0; k < 4; k += 1) {
				sum += a[k * 4 + row] * b[col * 4 + k];
			}
			out[col * 4 + row] = sum;
		}
	}
	return out;
}

/**
 * Fold the landmark's local metre transform into MapLibre's 64-bit custom
 * layer projection matrix before converting once to float32 for WebGL. This
 * keeps the camera translation cancellation in double precision.
 */
export function composeLandmarkMatrix(
	projection: ArrayLike<number>,
	lon: number,
	lat: number,
): Float32Array {
	return new Float32Array(
		multiplyMat4(projection, landmarkModelMatrix(lon, lat)),
	);
}

function landmarkSight(id: HeritageLandmarkId): Sight {
	const sight = sightById(id);
	if (!sight) throw new Error(`Missing heritage sight for landmark ${id}`);
	return sight;
}

function offsetLngLat(
	lon: number,
	lat: number,
	east: number,
	north: number,
): [number, number] {
	const metresPerDegree = EARTH_CIRCUMFERENCE_METRES / 360;
	return [
		lon + east / (metresPerDegree * Math.cos((lat * Math.PI) / 180)),
		lat + north / metresPerDegree,
	];
}

export type HeritageLandmarkBounds = {
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
	minZ: number;
	maxZ: number;
	vertices: number;
};

function measureMesh(
	mesh: ArrayLike<number> | null | undefined,
): HeritageLandmarkBounds | null {
	if (!mesh || typeof mesh.length !== "number") return null;
	if (mesh.length < 6 || mesh.length % 6 !== 0) return null;
	let minX = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	let minZ = Number.POSITIVE_INFINITY;
	let maxZ = Number.NEGATIVE_INFINITY;
	for (let i = 0; i < mesh.length; i += 6) {
		const x = mesh[i];
		const y = mesh[i + 1];
		const z = mesh[i + 2];
		if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
			return null;
		}
		minX = Math.min(minX, x);
		maxX = Math.max(maxX, x);
		minY = Math.min(minY, y);
		maxY = Math.max(maxY, y);
		minZ = Math.min(minZ, z);
		maxZ = Math.max(maxZ, z);
	}
	return {
		minX,
		maxX,
		minY,
		maxY,
		minZ,
		maxZ,
		vertices: mesh.length / 6,
	};
}

const boundsCache = new Map<
	HeritageLandmarkId,
	HeritageLandmarkBounds | null
>();

export function clearHeritageLandmarkCache(): void {
	boundsCache.clear();
}

function landmarkBounds(id: HeritageLandmarkId): HeritageLandmarkBounds | null {
	if (boundsCache.has(id)) return boundsCache.get(id) ?? null;
	let bounds: HeritageLandmarkBounds | null = null;
	try {
		bounds = measureMesh(landmarkMesh(id, false));
	} catch {
		bounds = null;
	}
	boundsCache.set(id, bounds);
	return bounds;
}

function landmarkExtents(id: HeritageLandmarkId): {
	width: number;
	depth: number;
	height: number;
} {
	const bounds = landmarkBounds(id);
	if (
		bounds &&
		bounds.maxX > bounds.minX &&
		bounds.maxY > bounds.minY &&
		bounds.maxZ > 0
	) {
		return {
			width: Math.max(1, bounds.maxX - bounds.minX),
			depth: Math.max(1, bounds.maxY - bounds.minY),
			height: Math.max(1, bounds.maxZ),
		};
	}
	return FALLBACK_EXTENTS[id];
}

export type HeritageLandmarkFocus = {
	center: [number, number];
	zoom: number;
	bearing: number;
};

export function heritageLandmarkFocus(
	id: HeritageLandmarkId,
	width: number,
	height: number,
): HeritageLandmarkFocus {
	const sight = landmarkSight(id);
	const offset = HERITAGE_LANDMARK_OFFSETS[id];
	const center = offsetLngLat(sight.lon, sight.lat, offset.east, offset.north);
	const extents = landmarkExtents(id);
	const narrow = width < 640;
	const padding = narrow
		? { top: 138, bottom: 116, left: 34, right: 124 }
		: { top: 128, bottom: 96, left: 48, right: 140 };
	const availableWidth = Math.max(140, width - padding.left - padding.right);
	const availableHeight = Math.max(140, height - padding.top - padding.bottom);
	const metresPerPixelAtZoom0 =
		(EARTH_CIRCUMFERENCE_METRES * Math.cos((sight.lat * Math.PI) / 180)) / 512;
	const horizontalSpan =
		id === "truong-tien" ? 403 : Math.max(1, extents.width);
	const verticalSpan =
		id === "truong-tien"
			? 24
			: Math.max(extents.depth, extents.height * 1.15, 1);
	const zoom = (() => {
		if (!(width > 0 && height > 0)) return FOCUS_FALLBACK_ZOOM[id];
		const fitWidth = Math.log2(
			(availableWidth * metresPerPixelAtZoom0) / horizontalSpan,
		);
		const fitHeight = Math.log2(
			(availableHeight * metresPerPixelAtZoom0) / verticalSpan,
		);
		const fit =
			Math.min(fitWidth, fitHeight) - (id === "ky-dai" && narrow ? 0.5 : 0);
		if (!Number.isFinite(fit)) return FOCUS_FALLBACK_ZOOM[id];
		return Math.min(FOCUS_MAX_ZOOM[id], Math.max(14.5, fit));
	})();
	return {
		center,
		zoom,
		bearing: id === "truong-tien" ? 43.2 : HERITAGE_LANDMARK_FOCUS_BEARING,
	};
}

/** Offset selected landmark marker above its model; leader line anchors it. */
export function heritageLandmarkMarkerLift(
	id: HeritageLandmarkId,
	zoom: number,
): number {
	if (!Number.isFinite(zoom)) return 0;
	let sight: Sight;
	try {
		sight = landmarkSight(id);
	} catch {
		return 0;
	}
	const extents = landmarkExtents(id);
	const metresPerPixel =
		(EARTH_CIRCUMFERENCE_METRES * Math.cos((sight.lat * Math.PI) / 180)) /
		(512 * 2 ** zoom);
	if (!Number.isFinite(metresPerPixel) || metresPerPixel <= 0) return 0;
	const heightPixels = extents.height / metresPerPixel;
	if (!Number.isFinite(heightPixels)) return 0;
	// Clear the model top and the 52 px marker box, plus a small gap.
	return Math.round(Math.max(0, Math.min(420, heightPixels + 34)));
}

/* ------------------------------------------------------------- WebGL2 layer */

// Test the support point of the padded local box against each clip plane.
// A centre-only test drops the bridge while its far end is still on screen.
function visible(matrix: Float32Array, id: HeritageLandmarkId): boolean {
	const b = landmarkBounds(id);
	if (!b) return true;
	// Coarse-to-fine differences, edge guard and shadow cast opposite LIGHT.
	const pad = 5;
	const minX = b.minX - pad - b.maxZ * (0.45 / 0.82);
	const maxY = b.maxY + pad + b.maxZ * (0.35 / 0.82);
	for (let row = 0; row < 3; row++) {
		for (let sign = -1; sign <= 1; sign += 2) {
			const x = matrix[3] + sign * matrix[row];
			const y = matrix[7] + sign * matrix[row + 4];
			const z = matrix[11] + sign * matrix[row + 8];
			const w = matrix[15] + sign * matrix[row + 12];
			if (
				w +
					x * (x < 0 ? minX : b.maxX + pad) +
					y * (y < 0 ? b.minY - pad : maxY) +
					z * (z < 0 ? b.minZ - pad : b.maxZ + pad) <
				0
			)
				return false;
		}
	}
	return true;
}

const VERTEX_SHADER_SOURCE = `#version 300 es
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_color;
uniform mat4 u_matrix;
uniform bool u_shadow;
out vec3 v_color;
void main() {
 vec3 position = a_position;
 if (u_shadow) {
 position.xy -= position.z * vec2(0.45, -0.35) / 0.82;
 position.z = 0.025;
 }
 gl_Position = u_matrix * vec4(position, 1.0);
	v_color = a_color;
}`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;
in vec3 v_color;
uniform bool u_shadow;
out vec4 out_color;
void main() {
 // Screen-door coverage keeps overlapping triangles from accumulating opacity.
 if (u_shadow) {
 if (mod(floor(gl_FragCoord.x) + 2.0 * floor(gl_FragCoord.y), 4.0) != 0.0) discard;
 out_color = vec4(0.15, 0.17, 0.18, 1.0);
 return;
 }
	out_color = vec4(v_color, 1.0);
}`;

type LayerMap = {
	getZoom?: () => number;
	triggerRepaint?: () => void;
};

type LayerRenderOptions = {
	mobile?: boolean;
	defaultProjectionData?: {
		mainMatrix?: ArrayLike<number>;
	};
};

type GpuMesh = {
	detailed: boolean;
	buffer: WebGLBuffer;
	vao: WebGLVertexArrayObject;
	count: number;
};

export class HeritageLandmarkLayer {
	readonly id = HERITAGE_LANDMARK_LAYER_ID;
	readonly type = "custom" as const;
	readonly renderingMode = "3d" as const;

	private map: LayerMap | null = null;
	private gl: WebGL2RenderingContext | null = null;
	private program: WebGLProgram | null = null;
	private vertexShader: WebGLShader | null = null;
	private fragmentShader: WebGLShader | null = null;
	private matrixLocation: WebGLUniformLocation | null = null;
	private meshes = new Map<HeritageLandmarkId, GpuMesh>();
	private shadowLocation: WebGLUniformLocation | null = null;
	private failed = false;
	private removed = false;
	private contextLost = false;
	private readonly onError?: (error: unknown) => void;

	constructor(options: { onError?: (error: unknown) => void } = {}) {
		this.onError = options.onError;
	}

	isUsable(): boolean {
		return (
			!this.failed &&
			!this.removed &&
			!this.contextLost &&
			this.program !== null
		);
	}

	private readonly handleContextLost = () => {
		this.contextLost = true;
		this.detachResourceRefs();
	};

	private readonly handleContextRestored = () => {
		this.contextLost = false;
		this.failed = false;
		this.removed = false;
		if (!this.gl || !this.init(this.gl)) return;
		try {
			this.map?.triggerRepaint?.();
		} catch {
			// A map tearing down can reject repaint.
		}
	};

	onAdd(map: LayerMap, gl: WebGL2RenderingContext): void {
		this.map = map;
		this.gl = gl;
		this.removed = false;
		this.contextLost = false;
		this.failed = false;
		const canvas = gl.canvas;
		if (canvas && typeof canvas.addEventListener === "function") {
			canvas.addEventListener(
				"webglcontextlost",
				this.handleContextLost as EventListener,
			);
			canvas.addEventListener(
				"webglcontextrestored",
				this.handleContextRestored as EventListener,
			);
		}
		this.init(gl);
	}

	onRemove(_map: LayerMap, gl: WebGL2RenderingContext): void {
		if (this.removed) return;
		this.removed = true;
		const canvas = gl.canvas ?? this.gl?.canvas;
		if (canvas && typeof canvas.removeEventListener === "function") {
			canvas.removeEventListener(
				"webglcontextlost",
				this.handleContextLost as EventListener,
			);
			canvas.removeEventListener(
				"webglcontextrestored",
				this.handleContextRestored as EventListener,
			);
		}
		if (this.contextLost) this.detachResourceRefs();
		else this.disposeResources(gl);
		this.map = null;
		this.gl = null;
	}

	render(gl: WebGL2RenderingContext, options: LayerRenderOptions): void {
		if (
			this.removed ||
			this.failed ||
			this.contextLost ||
			!this.program ||
			!this.map
		)
			return;
		try {
			const zoom = this.map.getZoom?.() ?? 0;
			const projection = options?.defaultProjectionData?.mainMatrix;
			if (!projection || projection.length !== 16) return;
			const mobile =
				options.mobile ??
				("clientWidth" in gl.canvas &&
					gl.canvas.clientWidth > 0 &&
					gl.canvas.clientWidth < 640);
			const visibleMeshes = [];
			for (const id of HERITAGE_LANDMARK_IDS) {
				const sight = sightById(id);
				if (!sight) continue;
				const matrix = composeLandmarkMatrix(projection, sight.lon, sight.lat);
				if (visible(matrix, id)) visibleMeshes.push({ id, matrix });
			}
			if (!visibleMeshes.length) return;
			const program = gl.getParameter(gl.CURRENT_PROGRAM);
			const vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
			const buffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
			const cull = gl.isEnabled(gl.CULL_FACE);
			try {
				// biome-ignore lint/correctness/useHookAtTopLevel: WebGL method
				gl.useProgram(this.program);
				if (cull) gl.disable(gl.CULL_FACE);
				for (const { id, matrix } of visibleMeshes) {
					const detailed = mobile
						? id === "ngo-mon" && zoom >= 17.8
						: heritageLandmarkDetailForZoom(zoom);
					const mesh = this.ensureMesh(gl, id, detailed);
					if (!mesh) continue;
					gl.uniformMatrix4fv(this.matrixLocation, false, matrix);
					gl.bindVertexArray(mesh.vao);
					if (zoom >= 16) {
						gl.uniform1i(this.shadowLocation, 1);
						gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
						gl.uniform1i(this.shadowLocation, 0);
					}
					gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
				}
			} finally {
				gl.bindVertexArray(vao);
				gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
				if (cull) gl.enable(gl.CULL_FACE);
				// biome-ignore lint/correctness/useHookAtTopLevel: WebGL method
				gl.useProgram(program);
			}
		} catch (error) {
			this.failed = true;
			try {
				this.onError?.(error);
			} catch {
				// A reporting callback must never take the map down.
			}
		}
	}

	private init(gl: WebGL2RenderingContext): boolean {
		this.disposeResources(gl);
		this.failed = false;
		try {
			const vertexShader = this.compileShader(
				gl,
				gl.VERTEX_SHADER,
				VERTEX_SHADER_SOURCE,
			);
			if (!vertexShader) throw new Error("Landmark vertex shader failed");
			this.vertexShader = vertexShader;
			const fragmentShader = this.compileShader(
				gl,
				gl.FRAGMENT_SHADER,
				FRAGMENT_SHADER_SOURCE,
			);
			if (!fragmentShader) throw new Error("Landmark fragment shader failed");
			this.fragmentShader = fragmentShader;
			const program = gl.createProgram();
			if (!program) throw new Error("Landmark program failed");
			this.program = program;
			gl.attachShader(program, vertexShader);
			gl.attachShader(program, fragmentShader);
			gl.linkProgram(program);
			if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
				throw new Error("Landmark program link failed");
			}
			this.matrixLocation = gl.getUniformLocation(program, "u_matrix");
			this.shadowLocation = gl.getUniformLocation(program, "u_shadow");
			return true;
		} catch (error) {
			this.disposeResources(gl);
			this.failed = true;
			try {
				this.onError?.(error);
			} catch {
				// ignore
			}
			return false;
		}
	}

	private compileShader(
		gl: WebGL2RenderingContext,
		type: number,
		source: string,
	): WebGLShader | null {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
			gl.deleteShader(shader);
			return null;
		}
		return shader;
	}

	private ensureMesh(
		gl: WebGL2RenderingContext,
		id: HeritageLandmarkId,
		detailed: boolean,
	): GpuMesh | undefined {
		const previous = this.meshes.get(id);
		if (previous?.detailed === detailed) return previous;
		let buffer: WebGLBuffer | null = null;
		let vao: WebGLVertexArrayObject | null = null;
		try {
			const data = landmarkMesh(id, detailed);
			if (!data.length || data.length % 6) return previous;
			buffer = gl.createBuffer();
			vao = gl.createVertexArray();
			if (!buffer || !vao) throw new Error("Landmark allocation failed");
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
			gl.enableVertexAttribArray(1);
			gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);

			const mesh = { detailed, buffer, vao, count: data.length / 6 };
			this.meshes.set(id, mesh);
			if (previous) this.disposeMeshResources(gl, [previous]);
			return mesh;
		} catch {
			if (vao) gl.deleteVertexArray(vao);
			if (buffer) gl.deleteBuffer(buffer);
			return previous;
		}
	}

	private disposeMeshResources(
		gl: WebGL2RenderingContext,
		meshes: Iterable<GpuMesh>,
	): void {
		for (const mesh of meshes) {
			try {
				gl.deleteVertexArray(mesh.vao);
				gl.deleteBuffer(mesh.buffer);
			} catch {
				// A lost context may reject deletes.
			}
		}
	}

	private disposeResources(gl: WebGL2RenderingContext): void {
		this.disposeMeshResources(gl, this.meshes.values());
		this.meshes.clear();
		this.shadowLocation = null;
		try {
			if (this.program) gl.deleteProgram(this.program);
		} catch {
			// ignore
		}
		this.program = null;
		try {
			if (this.vertexShader) gl.deleteShader(this.vertexShader);
		} catch {
			// ignore
		}
		this.vertexShader = null;
		try {
			if (this.fragmentShader) gl.deleteShader(this.fragmentShader);
		} catch {
			// ignore
		}
		this.fragmentShader = null;
		this.matrixLocation = null;
	}

	private detachResourceRefs(): void {
		this.meshes.clear();
		this.shadowLocation = null;
		this.program = null;
		this.vertexShader = null;
		this.fragmentShader = null;
		this.matrixLocation = null;
	}
}
