export type ProjectSector =
	| "retail"
	| "manufacturing"
	| "logistics"
	| "enterprise"
	| "data_center"
	| "semiconductor"
	| "agritech_coldchain";
export type Project = {
	id: string;
	name: string;
	sector: ProjectSector;
	criteria: Record<string, unknown>;
	ownerActor: string;
	createdAt: string;
	updatedAt: string;
	role: "owner" | "editor" | "viewer";
};
export type ProjectCandidate = {
	id: string;
	projectId: string;
	name: string;
	address: string | null;
	lat: number;
	lng: number;
	source: "manual" | "csv" | "parcel";
	parcelId: string | null;
	note: string | null;
	createdAt: string;
};
export type ReferencePoint = {
	id: string;
	projectId: string;
	kind: "own_store" | "competitor" | "point_of_sale";
	name: string;
	lat: number;
	lng: number;
};
export type ProjectMember = {
	actor: string;
	role: "owner" | "editor" | "viewer";
	invitedBy: string;
	createdAt: string;
};
export type ProjectSnapshot = {
	id: string;
	label: string;
	createdBy: string;
	createdAt: string;
};
export type ProjectSurvey = {
	id: string;
	candidateId: string | null;
	candidateName: string | null;
	scheduledFor: string;
	note: string | null;
	status: "planned" | "done" | "cancelled";
	createdBy: string;
};
