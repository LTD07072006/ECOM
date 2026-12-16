/**
 * HUE-36–39 · craft villages, artisans, OCOP products and the value chain.
 *
 * Each claim carries its own evidence grade. A mapped place name is a landmark,
 * not a verified workshop; a programme document names a village, not a shop.
 * Nothing here is inferred from proximity or a similar name, so shops and
 * production-to-sale links arrive unverified until a field note backs them.
 * Pure module: no React, safe to unit test.
 */

import type { Data, Selection } from "./model";
import { featureProperties } from "./workspace-data";

export type Role = "making" | "experience" | "shop";
export type EvidenceGrade = "verified" | "fieldwork" | "context";

export type Source = { label: string; url: string; checked: string };

export type Craft = {
	id: string;
	name: { vi: string; en: string };
	/** Public source naming the craft, or null when only the map name exists. */
	source: Source | null;
};

export type Place = {
	id: string;
	craftId: string | null;
	/** Official Vietnamese place name; not translated. */
	name: string;
	/** OSM id in the published snapshot, or null when no public anchor exists. */
	featureId: string | null;
	wardCode: string | null;
	roles: Partial<Record<Role, EvidenceGrade>>;
	/** Receiving visitors: only what a source says, otherwise unknown. */
	status: "open" | "paused" | "unknown";
	publicLocation: boolean;
	evidence: readonly Source[];
};

export type OcRank = 3 | 4 | 5;

export type OcProtocol = {
	stars: OcRank;
	decision: string | null;
	validUntil: string | null;
	online: "yes" | "no" | "unknown";
	unit: string | null;
	source: Source;
};

export type Community = {
	consent: "published" | "pending" | "withdrawn";
	languageRecord: { available: boolean; consent: boolean };
	groupSizeMax: number | null;
	contact: string | null;
};

export type Product = {
	id: string;
	craftId: string | null;
	name: { vi: string; en: string };
	placeIds: readonly string[];
	/** Season window in months 1–12, or null when no source confirms one. */
	season: { months: readonly number[]; source: Source } | null;
	/** Stock in the day of the visit, kept apart from the season window. */
	stock: "unknown" | "in-season" | "out-of-season" | "paused";
	ocop: OcProtocol | null;
	booking: { reconfirmRequired: boolean; sensitiveLocation: boolean } | null;
	community: Community | null;
	source: Source | null;
};

export type Relation = {
	id: string;
	from: string;
	to: string;
	/** Source confirming the production-to-sale link, or null. */
	source: Source | null;
};

export const SOURCES = {
	thuyXuan: {
		label: "Sở Du lịch Huế · Làng hương Thủy Xuân",
		url: "https://sdl.hue.gov.vn/diem-du-lich-nong-thon/lang-huong-thuy-xuan.html",
		checked: "2026-12-15",
	},
	thanhTien: {
		label: "Cục Du lịch · Hoa giấy Thanh Tiên và tranh làng Sình",
		url: "https://vietnamtourism.gov.vn/post/28734",
		checked: "2026-12-15",
	},
	communityPlan: {
		label: "Kế hoạch 157/KH-UBND · phụ lục 1, định hướng du lịch cộng đồng",
		url: "https://hue.gov.vn/Portals/0/Uploads/VBPL/Nam2025/T4/00.00.H57-157-KH-UBND-2025-PL1_signed.pdf#page=4",
		checked: "2026-12-15",
	},
	ocop: {
		label: "Sở NN&MT Huế · sản phẩm OCOP",
		url: "https://snnmt.hue.gov.vn/phat-trien-nong-thon-quan-ly-chat-luong/phat-trien-san-pham-moi-xa-mot-san-pham-ocop.html",
		checked: "2026-12-15",
	},
	ocopPlan: {
		label: "Kế hoạch 351/KH-UBND · chương trình OCOP",
		url: "https://hue.gov.vn/Trang-chu/He-thong-van-ban-phap-luat/vb/60472",
		checked: "2026-12-15",
	},
	thuyBieu: {
		label: "Cục Du lịch · nhà vườn Thủy Biều",
		url: "https://vietnamtourism.gov.vn/post/49752",
		checked: "2026-12-15",
	},
	lagoon: {
		label: "Kế hoạch 188/KH-UBND · sinh kế đầm phá và vùng cao",
		url: "https://hue.gov.vn/Portals/0/Uploads/VBPL/Nam2026/Thang4/00.00.H57-188-KH-UBND-2026-PL1_signed.pdf",
		checked: "2026-12-15",
	},
	aNor: {
		label: "Cục Du lịch · du lịch cộng đồng A Nôr",
		url: "https://vietnamtourism.gov.vn/post/51623",
		checked: "2026-12-15",
	},
} as const;

const osm = (featureId: string): Source => ({
	label: `Bản ghi OpenStreetMap ${featureId}`,
	url: `https://www.openstreetmap.org/${featureId}`,
	checked: "2026-12-03",
});

export const crafts: readonly Craft[] = [
	{
		id: "huong-thuy-xuan",
		name: { vi: "Hương Thủy Xuân", en: "Thủy Xuân incense" },
		source: SOURCES.thuyXuan,
	},
	{
		id: "hoa-giay-thanh-tien",
		name: { vi: "Hoa giấy Thanh Tiên", en: "Thanh Tiên paper flowers" },
		source: SOURCES.thanhTien,
	},
	{
		id: "tranh-lang-sinh",
		name: { vi: "Tranh làng Sình", en: "Làng Sình folk paintings" },
		source: SOURCES.thanhTien,
	},
	{
		id: "gom-phuoc-tich",
		name: { vi: "Gốm Phước Tích", en: "Phước Tích pottery" },
		source: SOURCES.communityPlan,
	},
	{
		id: "may-tre-bao-la",
		name: { vi: "Mây tre đan Bao La", en: "Bao La bamboo weaving" },
		source: null,
	},
	{
		id: "kim-hoan-ke-mon",
		name: { vi: "Kim hoàn Kế Môn", en: "Kế Môn goldsmithing" },
		source: null,
	},
	{
		id: "duc-dong",
		name: { vi: "Đúc đồng Phường Đúc", en: "Phường Đúc bronze casting" },
		source: null,
	},
];

export const places: readonly Place[] = [
	{
		id: "phuoc-tich",
		craftId: "gom-phuoc-tich",
		name: "Làng cổ Phước Tích",
		featureId: "node/9960123517",
		wardCode: "19831",
		roles: { making: "context", experience: "context" },
		status: "unknown",
		publicLocation: true,
		evidence: [osm("node/9960123517"), SOURCES.communityPlan],
	},
	{
		id: "bao-la",
		craftId: "may-tre-bao-la",
		name: "Làng mây tre đan Bao La",
		featureId: "node/9960049118",
		wardCode: "19885",
		roles: { making: "context" },
		status: "unknown",
		publicLocation: true,
		evidence: [osm("node/9960049118")],
	},
	{
		id: "lang-sinh",
		craftId: "tranh-lang-sinh",
		name: "Làng Sình",
		featureId: "node/9960092017",
		wardCode: "19909",
		roles: { making: "context", experience: "context" },
		status: "unknown",
		publicLocation: true,
		evidence: [osm("node/9960092017"), SOURCES.thanhTien],
	},
	{
		id: "ke-mon",
		craftId: "kim-hoan-ke-mon",
		name: "Làng kim hoàn Kế Môn",
		featureId: "node/9960093019",
		wardCode: "19828",
		roles: { making: "context" },
		status: "unknown",
		publicLocation: true,
		evidence: [osm("node/9960093019")],
	},
	{
		id: "duong-xuan",
		craftId: "duc-dong",
		name: "Đúc đồng Dương Xuân",
		featureId: "node/9960090217",
		wardCode: "19789",
		roles: { making: "context" },
		status: "unknown",
		publicLocation: true,
		evidence: [osm("node/9960090217")],
	},
	{
		id: "thuy-xuan",
		craftId: "huong-thuy-xuan",
		name: "Làng hương Thủy Xuân",
		featureId: null,
		wardCode: null,
		roles: { making: "verified" },
		status: "unknown",
		publicLocation: true,
		evidence: [SOURCES.thuyXuan],
	},
	{
		id: "thanh-tien",
		craftId: "hoa-giay-thanh-tien",
		name: "Làng hoa giấy Thanh Tiên",
		featureId: null,
		wardCode: null,
		roles: { making: "verified" },
		status: "unknown",
		publicLocation: true,
		evidence: [SOURCES.thanhTien, SOURCES.communityPlan],
	},
	{
		id: "tinh-hoa-shop",
		craftId: null,
		name: "Tinh Hoa Art Shop",
		featureId: "node/5267319122",
		wardCode: "19789",
		roles: { shop: "context" },
		status: "unknown",
		publicLocation: true,
		evidence: [osm("node/5267319122")],
	},
	{
		id: "lang-hue-shop",
		craftId: null,
		name: "Làng Huế",
		featureId: "node/13516110330",
		wardCode: "19813",
		roles: { shop: "context" },
		status: "unknown",
		publicLocation: true,
		evidence: [osm("node/13516110330")],
	},
	{
		id: "tre-thoi-dai",
		craftId: null,
		name: "Tre Thời Đại",
		featureId: "node/4347925792",
		wardCode: "20107",
		roles: { shop: "context" },
		status: "unknown",
		publicLocation: true,
		evidence: [osm("node/4347925792")],
	},
	{
		id: "cho-thuy-bieu",
		craftId: null,
		name: "Chợ Thủy Biều",
		featureId: "way/1166040896",
		wardCode: "19813",
		roles: { shop: "context" },
		status: "unknown",
		publicLocation: true,
		evidence: [osm("way/1166040896"), SOURCES.thuyBieu],
	},
	{
		id: "pha-tam-giang",
		craftId: null,
		name: "Phá Tam Giang",
		featureId: "node/5285085021",
		wardCode: "19873",
		roles: { experience: "context" },
		status: "unknown",
		publicLocation: true,
		evidence: [osm("node/5285085021"), SOURCES.lagoon],
	},
];

export const products: readonly Product[] = [
	{
		id: "huong-thuy-xuan",
		craftId: "huong-thuy-xuan",
		name: { vi: "Hương Thủy Xuân", en: "Thủy Xuân incense" },
		placeIds: ["thuy-xuan"],
		season: null,
		stock: "unknown",
		ocop: null,
		booking: null,
		community: null,
		source: SOURCES.thuyXuan,
	},
	{
		id: "hoa-giay-thanh-tien",
		craftId: "hoa-giay-thanh-tien",
		name: { vi: "Hoa giấy Thanh Tiên", en: "Thanh Tiên paper flowers" },
		placeIds: ["thanh-tien"],
		season: null,
		stock: "unknown",
		ocop: null,
		booking: null,
		community: null,
		source: SOURCES.thanhTien,
	},
	{
		id: "tranh-lang-sinh",
		craftId: "tranh-lang-sinh",
		name: { vi: "Tranh làng Sình", en: "Làng Sình paintings" },
		placeIds: ["lang-sinh"],
		season: null,
		stock: "unknown",
		ocop: null,
		booking: null,
		community: null,
		source: SOURCES.thanhTien,
	},
	{
		id: "gom-phuoc-tich",
		craftId: "gom-phuoc-tich",
		name: { vi: "Gốm Phước Tích", en: "Phước Tích pottery" },
		placeIds: ["phuoc-tich"],
		season: null,
		stock: "unknown",
		ocop: null,
		booking: null,
		community: null,
		source: SOURCES.communityPlan,
	},
	{
		id: "thanh-tra-thuy-bieu",
		craftId: null,
		name: { vi: "Thanh trà Thủy Biều", en: "Thủy Biều thanh trà pomelo" },
		placeIds: ["cho-thuy-bieu"],
		season: null,
		stock: "unknown",
		ocop: null,
		booking: null,
		community: null,
		source: SOURCES.thuyBieu,
	},
	{
		id: "san-vat-dam-pha",
		craftId: null,
		name: { vi: "Sản vật đầm phá Tam Giang", en: "Tam Giang lagoon produce" },
		placeIds: ["pha-tam-giang"],
		season: null,
		stock: "unknown",
		ocop: null,
		booking: { reconfirmRequired: true, sensitiveLocation: true },
		community: null,
		source: SOURCES.lagoon,
	},
	{
		id: "trai-nghiem-a-luoi",
		craftId: null,
		name: {
			vi: "Trải nghiệm cộng đồng A Lưới",
			en: "A Lưới community experience",
		},
		placeIds: [],
		season: null,
		stock: "unknown",
		ocop: null,
		booking: { reconfirmRequired: true, sensitiveLocation: true },
		community: {
			consent: "pending",
			languageRecord: { available: false, consent: false },
			groupSizeMax: null,
			contact: null,
		},
		source: SOURCES.aNor,
	},
	{
		id: "gia-vi-bun-bo",
		craftId: null,
		name: {
			vi: "Gia vị hoàn chỉnh Bún bò Huế",
			en: "Complete bún bò Huế seasoning",
		},
		placeIds: [],
		season: null,
		stock: "unknown",
		ocop: {
			stars: 5,
			decision: null,
			validUntil: null,
			online: "unknown",
			unit: null,
			source: SOURCES.ocop,
		},
		booking: null,
		community: null,
		source: SOURCES.ocopPlan,
	},
];

export const relations: readonly Relation[] = [
	{
		id: "phuoc-tich-shop",
		from: "phuoc-tich",
		to: "tinh-hoa-shop",
		source: null,
	},
	{
		id: "thanh-tien-shop",
		from: "thanh-tien",
		to: "lang-hue-shop",
		source: null,
	},
	{ id: "bao-la-shop", from: "bao-la", to: "tre-thoi-dai", source: null },
];

/* --------------------------------------------------------------- fieldwork */

export type NoteKind = "role" | "relation" | "season";

export type NoteDraft = {
	kind: NoteKind;
	placeId: string;
	role: Role | null;
	toPlaceId: string | null;
	productId: string | null;
	months: readonly number[];
	source: string;
	url: string;
	checked: string;
	summary: string;
	consent: boolean;
};

export type FieldNote = Omit<NoteDraft, "consent"> & { id: string };

export type NoteResult =
	| { ok: true; note: FieldNote }
	| { ok: false; reason: "source" | "checked" | "target" | "consent" };

/** Month list from "1, 2, 12"; anything outside 1–12 is dropped. */
export function parseMonths(text: string): number[] {
	const months = new Set<number>();
	for (const part of text.split(/[^0-9]+/)) {
		if (!part) continue;
		const value = Number(part);
		if (Number.isInteger(value) && value >= 1 && value <= 12) months.add(value);
	}
	return [...months].sort((a, b) => a - b);
}

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A field note is accepted only with a named source and a check date. Notes on
 * a community record need the provider's consent; nothing is published without
 * it, and a note never claims more than the fieldwork status.
 */
export function validateNote(
	draft: NoteDraft,
	place: Place | null,
	product: Product | null,
	known: readonly Place[] = places,
): NoteResult {
	if (!draft.source.trim()) return { ok: false, reason: "source" };
	if (!isoDate.test(draft.checked)) return { ok: false, reason: "checked" };
	if (!place) return { ok: false, reason: "target" };
	if (draft.kind === "role" && !draft.role)
		return { ok: false, reason: "target" };
	if (draft.kind === "relation") {
		if (!draft.toPlaceId || draft.toPlaceId === draft.placeId)
			return { ok: false, reason: "target" };
		if (!known.some((entry) => entry.id === draft.toPlaceId))
			return { ok: false, reason: "target" };
	}
	if (draft.kind === "season") {
		if (!draft.productId) return { ok: false, reason: "target" };
		if (!draft.months.length) return { ok: false, reason: "target" };
		if (draft.months.some((month) => month < 1 || month > 12))
			return { ok: false, reason: "target" };
	}
	if (!place.publicLocation && !draft.consent)
		return { ok: false, reason: "consent" };
	if (
		product?.community &&
		product.community.consent !== "published" &&
		!draft.consent
	)
		return { ok: false, reason: "consent" };
	const { consent: _consent, ...rest } = draft;
	return {
		ok: true,
		note: {
			...rest,
			id: JSON.stringify(rest),
		},
	};
}

export type NoteIndex = {
	roles: Set<string>;
	relations: Set<string>;
	seasons: Map<string, Set<number>>;
};

export function noteIndex(notes: readonly FieldNote[]): NoteIndex {
	const roles = new Set<string>();
	const linked = new Set<string>();
	const seasons = new Map<string, Set<number>>();
	for (const note of notes) {
		if (note.kind === "role" && note.role)
			roles.add(`${note.placeId}:${note.role}`);
		if (note.kind === "relation" && note.toPlaceId)
			linked.add(`${note.placeId}>${note.toPlaceId}`);
		if (note.kind === "season" && note.productId)
			seasons.set(
				note.productId,
				new Set([...(seasons.get(note.productId) ?? []), ...note.months]),
			);
	}
	return { roles, relations: linked, seasons };
}

/** Verified evidence outranks a field note, which outranks a named landmark. */
export function gradeFor(
	place: Place,
	role: Role,
	index: NoteIndex,
): EvidenceGrade | null {
	if (place.roles[role] === "verified") return "verified";
	if (index.roles.has(`${place.id}:${role}`)) return "fieldwork";
	return place.roles[role] ?? null;
}

/* ------------------------------------------------------------------ lookup */

export type FeatureIndex = {
	pois: Map<string, GeoJSON.Feature>;
	wards: Map<string, GeoJSON.Feature>;
};

export function featureIndex(data: Data): FeatureIndex {
	const index: FeatureIndex = { pois: new Map(), wards: new Map() };
	for (const feature of data.pois?.features ?? []) {
		const id = featureProperties(feature).id;
		if (id) index.pois.set(id, feature);
	}
	for (const feature of data.wards?.features ?? []) {
		const props = featureProperties(feature);
		const code = props.code || props.id;
		if (code) index.wards.set(code, feature);
	}
	return index;
}

/** The published snapshot feature behind a stored id, never a rebuilt marker. */
export function placeFeature(
	place: Place,
	index: FeatureIndex,
): GeoJSON.Feature | null {
	if (!place.featureId) return null;
	return index.pois.get(place.featureId) ?? null;
}

export function placeSelection(
	place: Place,
	index: FeatureIndex,
): Selection | null {
	const feature = placeFeature(place, index);
	return feature ? { dataset: "pois", feature } : null;
}

/** Every point and ward behind the filtered rows, for onShow on the same map. */
export function showTargets(
	rows: readonly Place[],
	index: FeatureIndex,
): Selection[] {
	const seen = new Set<string>();
	const targets: Selection[] = [];
	for (const place of rows) {
		const feature = placeFeature(place, index);
		if (feature && place.featureId && !seen.has(`pois:${place.featureId}`)) {
			seen.add(`pois:${place.featureId}`);
			targets.push({ dataset: "pois", feature });
		}
		const ward = place.wardCode ? index.wards.get(place.wardCode) : undefined;
		if (ward && place.wardCode && !seen.has(`wards:${place.wardCode}`)) {
			seen.add(`wards:${place.wardCode}`);
			targets.push({ dataset: "wards", feature: ward });
		}
	}
	return targets;
}

/* ----------------------------------------------------------------- filters */

export type AtlasFilters = {
	role: Role | "all";
	craftId: string | "all";
	wardCode: string | "all";
	/** Hide every row that is not backed by a source-confirmed role. */
	verifiedOnly: boolean;
};

export const defaultAtlasFilters: AtlasFilters = {
	role: "all",
	craftId: "all",
	wardCode: "all",
	verifiedOnly: false,
};

const roleKeys: readonly Role[] = ["making", "experience", "shop"];

function rolesOf(place: Place, index: NoteIndex): Role[] {
	return roleKeys.filter((role) => gradeFor(place, role, index) !== null);
}

export function filterPlaces(
	rows: readonly Place[],
	index: NoteIndex,
	filters: AtlasFilters,
): Place[] {
	return rows.filter((place) => {
		const roles = rolesOf(place, index);
		if (!roles.length) return false;
		if (filters.role !== "all") {
			if (!roles.includes(filters.role)) return false;
		}
		if (filters.craftId !== "all" && place.craftId !== filters.craftId)
			return false;
		if (filters.wardCode !== "all" && place.wardCode !== filters.wardCode)
			return false;
		if (filters.verifiedOnly) {
			const scope = filters.role === "all" ? roles : [filters.role];
			if (!scope.some((role) => gradeFor(place, role, index) === "verified"))
				return false;
		}
		return true;
	});
}

export type ProductFilters = {
	stars: OcRank | "all";
	validity: "valid" | "expired" | "unknown" | "all";
	online: "yes" | "no" | "unknown" | "all";
};

export const defaultProductFilters: ProductFilters = {
	stars: "all",
	validity: "all",
	online: "all",
};

/** Unknown expiry or channel stays unknown; it never counts as still valid. */
export function ocopState(
	ocop: OcProtocol,
	today: string,
): "valid" | "expired" | "unknown" {
	if (!ocop.validUntil) return "unknown";
	const until = Date.parse(`${ocop.validUntil}T00:00:00Z`);
	const now = Date.parse(`${today}T00:00:00Z`);
	if (!Number.isFinite(until) || !Number.isFinite(now)) return "unknown";
	return until >= now ? "valid" : "expired";
}

/**
 * True only when the protocol has a sourced field beyond the star count. A row
 * of four unknowns is not a product record, so the atlas does not render it.
 */
export function ocopSourced(ocop: OcProtocol | null): boolean {
	if (!ocop) return false;
	return Boolean(
		ocop.decision || ocop.validUntil || ocop.unit || ocop.online !== "unknown",
	);
}

export function filterProducts(
	rows: readonly Product[],
	today: string,
	filters: ProductFilters,
): Product[] {
	if (
		filters.stars === "all" &&
		filters.validity === "all" &&
		filters.online === "all"
	)
		return [...rows];
	return rows.filter((product) => {
		if (!product.ocop) return false;
		if (filters.stars !== "all" && product.ocop.stars !== filters.stars)
			return false;
		if (
			filters.validity !== "all" &&
			ocopState(product.ocop, today) !== filters.validity
		)
			return false;
		if (filters.online !== "all" && product.ocop.online !== filters.online)
			return false;
		return true;
	});
}

/* --------------------------------------------------------------- season/chain */

export function seasonState(
	product: Product,
	month: number,
	index: NoteIndex,
): "in-season" | "out-of-season" | "unknown" {
	const noted = index.seasons.get(product.id);
	if (noted) return noted.has(month) ? "in-season" : "out-of-season";
	if (!product.season) return "unknown";
	return product.season.months.includes(month) ? "in-season" : "out-of-season";
}

export function relationState(
	relation: Relation,
	index: NoteIndex,
): "verified" | "fieldwork" | "unverified" {
	if (relation.source) return "verified";
	return index.relations.has(`${relation.from}>${relation.to}`)
		? "fieldwork"
		: "unverified";
}

export function relationsFor(
	craftId: string,
	index: NoteIndex,
	rows: readonly Place[] = places,
	links: readonly Relation[] = relations,
): { relation: Relation; state: "verified" | "fieldwork" | "unverified" }[] {
	const ids = new Set(
		rows.filter((place) => place.craftId === craftId).map((place) => place.id),
	);
	return links
		.filter((relation) => ids.has(relation.from))
		.map((relation) => ({ relation, state: relationState(relation, index) }));
}

/* ------------------------------------------------------------------ counts */

export type AtlasCounts = {
	places: number;
	linked: number;
	missingAnchor: number;
	roles: Record<EvidenceGrade, number>;
};

export function atlasCounts(
	rows: readonly Place[],
	index: NoteIndex,
	features: FeatureIndex,
): AtlasCounts {
	const counts: AtlasCounts = {
		places: rows.length,
		linked: 0,
		missingAnchor: 0,
		roles: { verified: 0, fieldwork: 0, context: 0 },
	};
	for (const place of rows) {
		if (placeFeature(place, features)) counts.linked += 1;
		else counts.missingAnchor += 1;
		for (const role of rolesOf(place, index)) {
			const grade = gradeFor(place, role, index);
			if (grade) counts.roles[grade] += 1;
		}
	}
	return counts;
}
