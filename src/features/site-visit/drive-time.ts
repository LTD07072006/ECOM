import type {
	Feature,
	FeatureCollection,
	MultiPolygon,
	Polygon,
} from "geojson";

export const driveMinutes = [10, 20, 30] as const;
export type DriveMinutes = (typeof driveMinutes)[number];
export const driveColors: Record<DriveMinutes, string> = {
	10: "#174077",
	20: "#08776f",
	30: "#866116",
};

export type DriveContour = Feature<
	Polygon | MultiPolygon,
	{ minutes: DriveMinutes }
>;
export type DriveContours = FeatureCollection<
	Polygon | MultiPolygon,
	{ minutes: DriveMinutes }
>;

export type DriveTimeResult = {
	traffic?: "enabled" | "unavailable" | "model";
	data: DriveContours;
	retail: {
		id: string;
		name: string;
		url: string;
		firstMinutes: DriveMinutes;
	}[];
	infrastructure: Record<DriveMinutes, number>;
	retailReviewedOn: string;
	referenceInfrastructureKinds: string[];
};
