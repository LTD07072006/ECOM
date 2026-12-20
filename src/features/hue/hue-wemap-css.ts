/**
 * The WeMap SDK's own stylesheet: only the genuine SDK canvas needs its
 * `mapboxgl-*` positioning rules. Kept behind a dynamic import so the four
 * pages that offer WeMap as an opt-in download no package CSS before the
 * reader actually chooses WeMap.
 */
import "wemap-gl-js/wemap-gl.css";

export const WEMAP_CSS_READY_TIMEOUT_MS = 2_000;
const WEMAP_CSS_CANARY_COLOR = "rgb(250, 128, 114)";

/**
 * The SDK checks `.mapboxgl-canary` synchronously inside `new Map()` and warns
 * when its computed background-color is not the stylesheet's `salmon`. Probe
 * the same declaration instead of letting a late CSS chunk trip that warning.
 */
export function wemapCssApplied(): boolean {
	if (typeof window === "undefined" || typeof document === "undefined")
		return true;
	const host = document.body ?? document.documentElement;
	if (!host) return false;
	const canary = document.createElement("div");
	canary.className = "mapboxgl-canary";
	canary.style.visibility = "hidden";
	canary.style.position = "absolute";
	canary.style.pointerEvents = "none";
	host.append(canary);
	const applied =
		window
			.getComputedStyle(canary)
			.getPropertyValue("background-color")
			.trim() === WEMAP_CSS_CANARY_COLOR;
	canary.remove();
	return applied;
}

/** Resolves once the dynamically imported WeMap CSS is actually applied. */
export async function waitForWemapCss(
	timeoutMs = WEMAP_CSS_READY_TIMEOUT_MS,
): Promise<boolean> {
	if (wemapCssApplied()) return true;
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 16));
		if (wemapCssApplied()) return true;
	}
	return false;
}
