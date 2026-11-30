import type { MultiPolygon } from "geojson";

export type ParcelKind = "land" | "factory" | "warehouse";
export type LeaseStatus = "available" | "reserved" | "leased" | "unknown";

export type Parcel = {
	id: string;
	parkId: string;
	parkName: string;
	provinceCode: string;
	code: string;
	kind: ParcelKind;
	areaM2: number;
	leaseStatus: LeaseStatus;
	expectedHandover: string | null;
	confirmedAt: string;
	isDemo: boolean;
	centroid: { lat: number; lng: number };
	boundary:
		| MultiPolygon
		| { type: "MultiPolygon"; coordinates: number[][][][] };
};

export type ParcelSearchCriteria = {
	provinceCodes?: string[];
	kinds?: ParcelKind[];
	minAreaM2?: number;
	maxAreaM2?: number;
	leaseStatuses?: LeaseStatus[];
	handoverBefore?: string;
};
