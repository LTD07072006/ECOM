import { coordinatesOf, poiGroup, pointProperties } from "../points";

// Local tangent-plane approximation: WGS84 metres per degree at 16.46° N.
const origin = { lon: 107.59, lat: 16.46 };
const step = { lon: 400 / 106790, lat: 400 / 110664 };
type Cell = {
	id: string;
	center: typeof origin;
	lodging: number;
	cafe: number;
	food: number;
	pharmacy: number;
	place: string;
};
export function tourismGrid(features: readonly GeoJSON.Feature[]) {
	const grid = new Map<string, Cell>();
	const coverage = {
		lodging: false,
		cafe: false,
		food: false,
		pharmacy: false,
	};
	const ids = new Set<string>(),
		places = new Set<string>();
	for (const feature of features) {
		const coords = coordinatesOf(feature);
		if (!coords) continue;
		const { lon, lat } = coords;
		if (Math.abs(lon) > 180 || Math.abs(lat) > 90) continue;
		const { kind, name, ward, address } = pointProperties(feature);
		const group =
			kind === "restaurant" || kind === "fast_food"
				? "food"
				: poiGroup(kind) === "lodging"
					? "lodging"
					: null;
		const category = kind === "pharmacy" || kind === "cafe" ? kind : group;
		if (
			category !== "lodging" &&
			category !== "food" &&
			category !== "cafe" &&
			category !== "pharmacy"
		)
			continue;
		const id =
			String(feature.properties?.id ?? "").trim() ||
			String(feature.id ?? "").trim();
		const label = name
			.normalize("NFC")
			.trim()
			.replace(/\s+/g, " ")
			.toLowerCase();
		const key = `${category}:${lon.toFixed(5)}:${lat.toFixed(5)}:${label}`;
		if (id && ids.has(id)) continue;
		if (id) ids.add(id);
		if ((label || !id) && places.has(key)) continue;
		if (label || !id) places.add(key);
		coverage[category] = true;
		const x = Math.floor((lon - origin.lon) / step.lon + 0.5),
			y = Math.floor((lat - origin.lat) / step.lat + 0.5);
		const cellId = `${x},${y}`;
		let cell = grid.get(cellId);
		if (!cell) {
			cell = {
				id: cellId,
				center: {
					lon: origin.lon + x * step.lon,
					lat: origin.lat + y * step.lat,
				},
				lodging: 0,
				cafe: 0,
				food: 0,
				pharmacy: 0,
				place: "",
			};
			grid.set(cellId, cell);
		}
		cell[category]++;
		if (category === "lodging" && !cell.place)
			cell.place = [name, address || ward].filter(Boolean).join(" · ");
	}
	const cells = [...grid.values()]
		.filter((c) => c.lodging)
		.sort((a, b) => b.lodging - a.lodging || a.id.localeCompare(b.id, "en"));
	return { cells, coverage };
}
export type TourismService = "food" | "cafe" | "pharmacy";
export function sparseServiceCells(
	{ cells, coverage }: ReturnType<typeof tourismGrid>,
	service: TourismService,
) {
	return coverage[service]
		? cells.filter(
				(cell) => cell.lodging >= 3 && cell[service] * 3 <= cell.lodging,
			)
		: [];
}
