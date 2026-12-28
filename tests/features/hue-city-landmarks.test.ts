import { expect, mock, test } from "bun:test";
import { attachCityLandmarks } from "../../src/features/hue/city-landmarks";
import type { WemapMap } from "../../src/features/hue/wemap-map";

function fixture(webgl2 = true) {
	const drawArrays = mock(() => {});
	const deleteBuffer = mock(() => {});
	const createBuffer = mock(() => ({}));
	const gl = new Proxy(
		{
			drawArrays,
			deleteBuffer,
			createBuffer,
			canvas: new EventTarget(),
			createVertexArray: webgl2 ? () => ({}) : undefined,
		},
		{
			get: (target, key) =>
				key in target ? Reflect.get(target, key) : () => ({}),
		},
	) as unknown as WebGL2RenderingContext;
	type Layer = {
		onAdd(map: WemapMap, gl: WebGL2RenderingContext): void;
		render(gl: WebGL2RenderingContext, input: unknown): void;
		onRemove(map: WemapMap, gl: WebGL2RenderingContext): void;
	};
	let layer: Layer | undefined;
	let zoom = 11;
	const removeLayer = mock(() => {
		layer?.onRemove(map, gl);
		layer = undefined;
	});
	const map = {
		getZoom: () => zoom,
		getLayer: (id: string) => (id === "hue-pois-pin" ? {} : layer),
		addLayer(next: Layer, before: string) {
			expect(before).toBe("hue-pois-pin");
			layer = next;
			next.onAdd(map, gl);
		},
		removeLayer,
	} as unknown as WemapMap;
	const dispose = attachCityLandmarks(map);
	return {
		dispose,
		removeLayer,
		drawArrays,
		createBuffer,
		deleteBuffer,
		render(input: unknown, level: number) {
			zoom = level;
			layer?.render(gl, input);
		},
	};
}

const matrix = new Float64Array([
	1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
]);

test("draws five real meshes for WeMap and MapLibre, sharing GPU resources", () => {
	const f = fixture();
	f.render(matrix, 11);
	f.render([1], 15);
	f.render(new Float32Array(16).fill(Number.NaN), 15);
	expect(f.createBuffer).not.toHaveBeenCalled();
	f.render(matrix, 15);
	expect(f.drawArrays).toHaveBeenCalledTimes(5);
	f.render({ defaultProjectionData: { mainMatrix: matrix } }, 15);
	expect(f.drawArrays).toHaveBeenCalledTimes(10);
	expect(f.createBuffer).toHaveBeenCalledTimes(5);
	f.dispose();
	f.dispose();
	expect(f.removeLayer).toHaveBeenCalledTimes(1);
	expect(f.deleteBuffer).toHaveBeenCalledTimes(5);
});

test("skips unsupported GL contexts", () => {
	const f = fixture(false);
	f.render(matrix, 17);
	expect(f.createBuffer).not.toHaveBeenCalled();
	f.dispose();
});
