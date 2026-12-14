import type { Map as MapLibreMap } from "maplibre-gl";

/** Allow the next page to paint before releasing a detached WebGL context. */
export function disposeMap(
	map: Pick<MapLibreMap, "getContainer" | "remove" | "stop"> | null,
) {
	if (!map) return;
	// React can re-run an effect on the same live container in Strict Mode.
	if (map.getContainer().isConnected || document.hidden) {
		map.remove();
		return;
	}
	map.stop();
	let frame = requestAnimationFrame(() => {
		frame = requestAnimationFrame(release);
	});
	// A background tab can suspend animation frames after cleanup starts.
	const deadline = window.setTimeout(release, 250);
	function release() {
		cancelAnimationFrame(frame);
		window.clearTimeout(deadline);
		map?.remove();
	}
}
