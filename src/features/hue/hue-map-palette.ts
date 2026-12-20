/**
 * One source for the three approved Huế map directions.
 *
 * - Hương Giang (light): the Perfume River's jade water with a quiet Huế violet.
 * - Huế Atlas ink (dark): an ink ground whose hierarchy reads by lightness.
 * - Cố đô (Heritage): giấy dó paper, son and royal gold around a jade river,
 *   used in both the 2D and 3D Heritage views.
 *
 * Nothing here names a provider's own colours: basemap roles the light mode
 * leaves null keep the provider's paint, and the analytical colour model stays
 * in `model.ts`.
 */
export const hueHuongGiangPalette = {
	paper: "#fbfcf6",
	ink: "#225352",
	accent: "#734c91",
	river: "#155654",
	water: "#78b7b1",
	waterway: "#4f9a93",
	park: "#dcebe2",
	road: "#ffffff",
	roadCasing: "#c7d8d3",
	street: "#225352",
	streetHalo: "#fbfcf6",
	alley: "#734c91",
	alleyHalo: "#fbfcf6",
	waterLabel: "#123e40",
	waterLabelHalo: "#fbfcf6",
	wardLabel: "#225352",
	wardLabelHalo: "#fbfcf6",
} as const;

export const hueAtlasInkPalette = {
	paper: "#102632",
	ink: "#e0f4ef",
	accent: "#ffbf61",
	river: "#b4eef3",
	water: "#17414b",
	waterway: "#b4eef3",
	park: "#153a38",
	road: "#6c8c94",
	roadCasing: "#0a1820",
	street: "#4a707b",
	alley: "#d9a45c",
	alleyLabel: "#d9a45c",
	land: "#0e202a",
	boundary: "#4c6b74",
	building: "#1d3a45",
	buildingOutline: "#31535f",
	fallbackFill: "#16323c",
	fallbackLine: "#27444f",
	wardFallback: "#1e3d47",
	overviewWardLine: "#8fb0b4",
	overviewCityLine: "#ffd79a",
	overviewThoroughfare: "#7d9aa2",
	cityLine: "#ffbf61",
	wardLabel: "#e0f4ef",
	wardLabelHalo: "#102632",
} as const;

export const hueCoDoPalette = {
	paper: "#f6ecd6",
	paperDeep: "#ebdcba",
	riverJade: "#5ea49e",
	riverJadeDeep: "#3d7f79",
	son: "#9e2a2b",
	gold: "#b58938",
	goldSoft: "#d8b467",
	ink: "#3a251c",
	wardLine: "#9c7c4c",
	cityLine: "#7a2324",
	roadMain: "#8d5830",
	roadCasing: "#f4e6c8",
	roadAlley: "#9e2a2b",
	buildingFill: "#e4d2ad",
	buildingEdge: "#b8965d",
	buildingExtrusionBase: "#d8be8a",
	waterLabel: "#265955",
} as const;
