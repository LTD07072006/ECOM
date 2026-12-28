import { expect, test } from "bun:test";
import { attachCityTerrain } from "../../src/features/hue/city-terrain";
import type { WemapMap } from "../../src/features/hue/wemap-map";

test("regional DEM is local, disabled in town and detached cleanly", async () => {
	let zoom = 13;
	let terrain: { source: string } | null = null;
	let source: { tiles: string[] } | undefined;
	const listeners = new Set<() => void>();
	const map = {
		getZoom: () => zoom,
		getTerrain: () => terrain,
		setTerrain: (value: typeof terrain) => {
			terrain = value;
		},
		getSource: () => source,
		addSource: (_: string, value: typeof source) => {
			source = value;
		},
		removeSource: () => {
			source = undefined;
		},
		addControl: () => {},
		removeControl: () => {},
		on: (_: string, fn: () => void) => listeners.add(fn),
		off: (_: string, fn: () => void) => listeners.delete(fn),
	};
	// SAFETY: the fake implements only the map methods used by the adapter.
	const detach = attachCityTerrain(map as unknown as WemapMap);
	expect(map.getTerrain()).toBeNull();
	zoom = 10;
	for (const fn of listeners) fn();
	expect(map.getTerrain()).toMatchObject({ exaggeration: 1 });
	expect(map.getSource()?.tiles).toEqual(["/hue-dem/{z}/{x}/{y}.png"]);
	for (const x of [408, 409, 410]) {
		for (const y of [231, 232, 233]) {
			const tile = Bun.file(`public/hue-dem/9/${x}/${y}.png`);
			expect(await tile.slice(1, 4).text()).toBe("PNG");
		}
	}
	zoom = 12;
	for (const fn of listeners) fn();
	expect(map.getTerrain()).toBeNull();
	detach();
	expect(map.getSource()).toBeUndefined();
	expect(listeners.size).toBe(0);
});
