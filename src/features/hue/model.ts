export type Dataset = "city" | "wards" | "roads" | "pois" | "companies";
export type Layer = Dataset | "population";
export type Data = Partial<Record<Dataset, GeoJSON.FeatureCollection>>;
export type Selection = { dataset: Dataset; feature: GeoJSON.Feature };
export type MapProps = {
	data: Data;
	visible: Record<Layer, boolean>;
	selection: Selection | null;
	onSelect: (selection: Selection | null) => void;
};

export const bands = [
	{ min: 0, color: "#e1f3e8" },
	{ min: 20000, color: "#95d5bd" },
	{ min: 35000, color: "#3aa994" },
	{ min: 50000, color: "#11615e" },
] as const;

export const colors = {
	city: "#142d43",
	wards: "#526478",
	roads: "#a36126",
	alley: "#c22e62",
	pois: "#175fc1",
	companies: "#862bab",
} as const;
