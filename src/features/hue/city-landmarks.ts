import {
	HERITAGE_LANDMARK_LAYER_ID,
	HeritageLandmarkLayer,
} from "./studies/heritage-landmark-layer";
import type { WemapMap } from "./wemap-map";

type Projection = Parameters<HeritageLandmarkLayer["render"]>[1];

export function attachCityLandmarks(map: WemapMap): () => void {
	const coarsePointer = globalThis.matchMedia?.("(pointer: coarse)");
	let renderer: HeritageLandmarkLayer | undefined;
	let context: WebGL2RenderingContext | undefined;
	let removed = false;
	function release() {
		removed = true;
		if (renderer && context) renderer.onRemove(map, context);
		renderer = undefined;
		context = undefined;
	}
	const layer = {
		id: HERITAGE_LANDMARK_LAYER_ID,
		type: "custom" as const,
		renderingMode: "3d" as const,
		onAdd(_map: WemapMap, gl: WebGL2RenderingContext) {
			if (typeof gl.createVertexArray === "function") context = gl;
		},
		onRemove: release,
		render(
			gl: WebGL2RenderingContext,
			input: ArrayLike<number> | Projection,
			projection?: { name: string },
		) {
			if (removed || !context || gl !== context || map.getZoom() < 13 || !input)
				return;
			// WeMap supplies the Mercator matrix directly; MapLibre wraps it.
			if (projection && projection.name !== "mercator") return;
			const mainMatrix =
				"length" in input ? input : input.defaultProjectionData?.mainMatrix;
			if (mainMatrix?.length !== 16) return;
			for (let i = 0; i < 16; i++) if (!Number.isFinite(mainMatrix[i])) return;
			if (!renderer) {
				renderer = new HeritageLandmarkLayer();
				renderer.onAdd(map, gl);
			}
			renderer.render(gl, {
				defaultProjectionData: { mainMatrix },
				mobile: coarsePointer?.matches || undefined,
			});
		},
	};
	function detach() {
		if (removed) return;
		try {
			if (map.getLayer(layer.id)) map.removeLayer(layer.id);
		} catch {
			// The SDK may already have destroyed its style.
		} finally {
			release();
		}
	}
	try {
		if (map.getLayer(layer.id)) return () => {};
		map.addLayer(
			layer,
			map.getLayer("hue-pois-pin") ? "hue-pois-pin" : undefined,
		);
	} catch {
		// Custom layers are optional on older renderers.
		detach();
	}
	return detach;
}
