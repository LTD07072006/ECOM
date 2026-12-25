#!/usr/bin/env bun
/**
 * 5-source zero-cost (0 VND) Hue geospatial verification CLI:
 * 1. Overpass Live Named POIs
 * 2. Overpass Live Exact ID existence check
 * 3. Wikidata SPARQL & QID check
 * 4. Vietnamese Wikipedia (`vi.wikipedia.org`)
 * 5. VietQR Tax Business API (`https://api.vietqr.io/v2/business`, >= 6,500 ms throttle)
 *
 * Usage:
 *   bun run scripts/hue/verify-free-sources.ts [--live] [--vietqr-limit N] [--cache-dir PATH] [--out PATH]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const VIETQR_MIN_INTERVAL_MS = 6500;
const EARTH_RADIUS_M = 6371008.8;
const WIKIDATA_MAX_DISTANCE_M = 500;
const DUPLICATE_COMPANY_RADIUS_M = 300;

export type VerificationTier =
	| "tier-1a-vietqr"
	| "tier-1b-wiki"
	| "tier-2a-cross-source"
	| "tier-2b-osm-rich"
	| "tier-3-clean-single"
	| "tier-4-unnamed-low"
	| "tier-5-review";

export type VietqrApiBody = {
	code?: string;
	desc?: string;
	data?: {
		id?: string;
		name?: string;
		address?: string;
		status?: string;
	} | null;
};

export type WardEntry = {
	code: string;
	name: string;
	key: string;
};

export type GeoFeature = {
	type: "Feature";
	geometry: { type: string; coordinates: [number, number] };
	properties: Record<string, unknown>;
};

export type WikidataCandidate = {
	qid: string;
	label: string;
	lon?: number;
	lat?: number;
	adminLabel?: string;
	instanceLabels?: readonly string[];
};

const STOPWORD_TOKENS = new Set([
	"hotel",
	"homestay",
	"hostel",
	"villa",
	"resort",
	"motel",
	"inn",
	"nha",
	"nghi",
	"khach",
	"san",
	"hue",
	"tp",
	"thua",
	"viet",
	"nam",
	"cong",
	"ty",
	"tnhh",
	"cp",
	"co",
	"phan",
	"mtv",
	"tm",
	"dv",
	"chi",
	"nhanh",
	"cn",
	"chua",
	"cho",
	"truong",
]);

const BRAND_ORIGIN_WHITELIST = new Set([
	"saigonbank",
	"ngan hang sai gon cong thuong",
	"hieu ha noi",
	"bac a",
	"vietcombank",
	"vietinbank",
	"bidv",
	"agribank",
	"sacombank",
	"techcombank",
]);

const HISTORICAL_TO_CURRENT_WARD: Record<string, readonly string[]> = {
	"thuy duong": ["19969", "20089"],
	"thuy phuong": ["19969", "20089"],
	"thuy van": ["19777"],
	"thuy xuan": ["19837"],
	"phu hoi": ["19789"],
	"phu nhuan": ["19789"],
	"vinh ninh": ["19789"],
	"xuan phu": ["19789", "19777"],
	"phu thuong": ["19777", "19792"],
	"thuan an": ["19750"],
	"thuan thanh": ["19753"],
	"thuan loc": ["19753"],
	"thuan hoa": ["19753", "19789"],
	"tay loc": ["19753"],
	"phu hau": ["19753"],
	"phu binh": ["19753"],
	"dong ba": ["19753"],
	"gia hoi": ["19753"],
	"kim long": ["19744"],
	"huong so": ["19753", "19744"],
	"an hoa": ["19744", "19831"],
	"huong long": ["19744"],
	"an tay": ["19815"],
	"an dong": ["19815"],
	"an cuu": ["19815"],
	"phuoc vinh": ["19815"],
	"truong an": ["19815"],
	"thuy bieu": ["19813"],
	"duong no": ["19909"],
	"phu duong": ["19909"],
	"phu mau": ["19909"],
	"phu thanh": ["19909"],
	"huong phong": ["19741"],
	"loc bon": ["20131"],
	"phong an": ["20020"],
	"quang phu": ["19996"],
	"quang vinh": ["19996"],
};

export function normalizeText(value: unknown): string {
	if (typeof value !== "string") return "";
	return value
		.normalize("NFD")
		.replace(/\p{Mn}/gu, "")
		.replaceAll("đ", "d")
		.replaceAll("Đ", "D")
		.toLowerCase()
		.replace(/\s+/g, " ")
		.trim();
}

export function compactKey(value: unknown): string {
	return normalizeText(value).replace(/[^a-z0-9]/g, "");
}

/** Strips administrative prefixes (phường, xã, thị trấn, quận, huyện, thành phố). */
export function unitKey(value: unknown): string {
	return normalizeText(value).replace(
		/^(phuong|xa|dac khu|thi tran|tt|quan|huyen|thi xa|tx|thanh pho|tp)\s+/,
		"",
	);
}

/** Strips trailing ", <province/city>" before matching administrative sets. */
export function stripAdminSuffix(value: string): string {
	const head = value.split(",")[0] ?? value;
	return unitKey(head);
}

/**
 * Extracts identifying tokens for fuzzy name comparison while strictly retaining
 * 1-character numeric suffixes ("1", "2", "3") so branch numbers never collapse.
 */
export function coreTokens(name: string): string[] {
	const parts = normalizeText(name)
		.replace(/[^a-z0-9\s]/g, " ")
		.split(/\s+/)
		.filter(Boolean);
	return parts.filter((token) => {
		if (/^\d+$/.test(token)) return true;
		if (token.length <= 1) return false;
		return !STOPWORD_TOKENS.has(token);
	});
}

export function distanceM(
	lon1: number,
	lat1: number,
	lon2: number,
	lat2: number,
): number {
	const p1 = (lat1 * Math.PI) / 180;
	const p2 = (lat2 * Math.PI) / 180;
	const dp = ((lat2 - lat1) * Math.PI) / 180;
	const dl = ((lon2 - lon1) * Math.PI) / 180;
	const a =
		Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
	return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function addressMatchesWard(
	wardCode: string,
	address: string | null | undefined,
	wardsByCode: ReadonlyMap<string, WardEntry>,
	allowHistoricalAlias = false,
): boolean {
	if (!wardCode || !address) return false;
	const normAddr = normalizeText(address);
	const unit = wardsByCode.get(wardCode);
	if (unit?.key) {
		const escaped = unit.key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const pattern = new RegExp(`(?:^|[,\\.\\s])${escaped}(?:$|[,\\.\\s])`);
		if (pattern.test(normAddr)) return true;
	}
	if (allowHistoricalAlias) {
		for (const [alias, codes] of Object.entries(HISTORICAL_TO_CURRENT_WARD)) {
			if (!codes.includes(wardCode)) continue;
			const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			const pattern = new RegExp(`(?:^|[,\\.\\s])${escaped}(?:$|[,\\.\\s])`);
			if (pattern.test(normAddr)) return true;
		}
	}
	return false;
}

export type VietqrVerificationResult = {
	passed: boolean;
	taxActive: boolean;
	wardMatched: boolean;
	taxStatus: string;
	legalName: string;
	address: string;
	reason: string;
};

/** Tier 1A guard: requires VietQR code "00", active tax status, and post-2025 ward match. */
export function evaluateVietqrMatch(
	body: VietqrApiBody | null | undefined,
	featureWardCode: string,
	wardsByCode: ReadonlyMap<string, WardEntry>,
): VietqrVerificationResult {
	if (!body || body.code !== "00" || !body.data) {
		return {
			passed: false,
			taxActive: false,
			wardMatched: false,
			taxStatus: "",
			legalName: "",
			address: "",
			reason: "vietqr_error_or_not_found",
		};
	}
	const statusRaw = String(body.data.status ?? "").trim();
	const taxActive = normalizeText(statusRaw) === "nnt dang hoat dong";
	const address = String(body.data.address ?? "").trim();
	const legalName = String(body.data.name ?? "").trim();
	const wardMatched = addressMatchesWard(
		featureWardCode,
		address,
		wardsByCode,
		false,
	);
	if (!taxActive) {
		return {
			passed: false,
			taxActive: false,
			wardMatched,
			taxStatus: statusRaw,
			legalName,
			address,
			reason: "tax_inactive_or_terminated",
		};
	}
	if (!wardMatched) {
		return {
			passed: false,
			taxActive: true,
			wardMatched: false,
			taxStatus: statusRaw,
			legalName,
			address,
			reason: "wrong_post_2025_ward",
		};
	}
	return {
		passed: true,
		taxActive: true,
		wardMatched: true,
		taxStatus: statusRaw,
		legalName,
		address,
		reason: "verified_active_ward_match",
	};
}

/**
 * Blocks incompatible entity types between OSM POIs and Wikidata / Wikipedia results
 * (ticket booths != monuments/tombs, bus stations != markets, townhalls != admin divisions).
 */
export function areWikiKindsCompatible(
	osmKind: string,
	wikiTypes: readonly string[],
): boolean {
	const kind = normalizeText(osmKind);
	const combined = normalizeText(wikiTypes.join(" "));
	if (!combined) return true;
	if (kind === "ticket" || kind === "information") {
		if (
			/\b(monument|tomb|memorial|palace|temple|pagoda|heritage|citadel|lang|den|chua|dinh)\b/.test(
				combined,
			)
		) {
			return false;
		}
	}
	if (kind === "bus_station" && /\b(market|marketplace|cho)\b/.test(combined)) {
		return false;
	}
	if (
		kind === "townhall" &&
		/\b(commune|ward|district|province|administrative|municipality|xa|phuong|tinh|thanh pho)\b/.test(
			combined,
		) &&
		!/\b(building|hall|office|tru so)\b/.test(combined)
	) {
		return false;
	}
	return true;
}

/**
 * Never blindly trusts upstream `tags.wikidata`: verifies province/admin fit,
 * coordinate distance <= 500 m, and kind compatibility (e.g. blocks Q6663916 in Lạng Sơn).
 */
export function validateWikidataClaim(
	osmFeature: {
		kind: string;
		lon: number;
		lat: number;
	},
	candidate: WikidataCandidate,
): { valid: boolean; reason: string } {
	if (
		!areWikiKindsCompatible(osmFeature.kind, candidate.instanceLabels ?? [])
	) {
		return { valid: false, reason: "incompatible_kind" };
	}
	if (candidate.adminLabel) {
		const cleaned = stripAdminSuffix(candidate.adminLabel);
		const isHueAdmin =
			/\b(hue|thua thien hue|thuan hoa|phu xuan|an cuu|vy da|huong thuy|huong tra|phu vang|phu loc|a luoi|quang dien|phong dien|nam dong|duong no|kim long|thuy xuan|thuy bieu)\b/.test(
				normalizeText(candidate.adminLabel),
			) || cleaned.length === 0;
		if (!isHueAdmin) {
			return { valid: false, reason: "outside_hue_province" };
		}
	}
	if (
		typeof candidate.lon === "number" &&
		typeof candidate.lat === "number" &&
		Number.isFinite(candidate.lon) &&
		Number.isFinite(candidate.lat)
	) {
		const d = distanceM(
			osmFeature.lon,
			osmFeature.lat,
			candidate.lon,
			candidate.lat,
		);
		if (d > WIKIDATA_MAX_DISTANCE_M) {
			return { valid: false, reason: "distance_exceeds_500m" };
		}
	}
	return { valid: true, reason: "validated" };
}

function broadSector(kind: unknown): string {
	const k = normalizeText(kind);
	if (!k) return "other";
	if (/(bank|atm|financial|insurance|credit|accounting|pawn)/.test(k))
		return "finance";
	if (/(attorney|lawyer|legal|notary)/.test(k)) return "legal";
	if (/(auto|car|motorcycle|vehicle|tire|garage|fuel)/.test(k))
		return "automotive";
	if (/(electronics|computer|mobile|phone|it_|software|telecomm)/.test(k))
		return "tech";
	if (/(cafe|coffee|restaurant|food|bar|pub|tea|bakery)/.test(k)) return "food";
	if (/(hotel|guest_house|hostel|lodging|resort|travel|tour)/.test(k))
		return "hospitality";
	if (/(pharmacy|hospital|clinic|medical|dentist|doctor|health)/.test(k))
		return "health";
	if (
		/(hardware|construction|industrial|steel|manufacturer|builder|wood)/.test(k)
	)
		return "industrial";
	if (/(advertising|print|design|marketing|media|press)/.test(k))
		return "media";
	if (/(real_estate|property)/.test(k)) return "real_estate";
	if (
		/(shop|store|retail|supermarket|market|mall|beauty|clothing|jewelry|flower)/.test(
			k,
		)
	)
		return "retail";
	return k;
}

const CIVIC_EXCLUSION =
	/^(?:ubnd|uy ban|cong vien|cho\s+|truong\s+(?:thpt|thcs|tieu hoc|mam non|mau giao))/i;

export function sectorsCompatible(
	overtureKind: unknown,
	osmKind: unknown,
): boolean {
	const s1 = broadSector(overtureKind);
	const s2 = broadSector(osmKind);
	if (s1 === s2) return true;
	if (
		(s1 === "retail" && s2 === "tech") ||
		(s1 === "tech" && s2 === "retail")
	) {
		return true;
	}
	return false;
}

/** Cross-source Overture <-> Live OSM guard: compatible sector + excludes civic/park/market/school landmarks. */
export function isValidOvertureOsmCrossMatch(
	overture: { name: string; kind: string; lon: number; lat: number },
	osm: { name: string; kind: string; lon: number; lat: number },
	maxDistanceM = 120,
): boolean {
	const normOver = normalizeText(overture.name);
	const normOsm = normalizeText(osm.name);
	if (!normOver || !normOsm) return false;
	if (CIVIC_EXCLUSION.test(normOsm) || CIVIC_EXCLUSION.test(normOver)) {
		return false;
	}
	if (!sectorsCompatible(overture.kind, osm.kind)) return false;
	if (distanceM(overture.lon, overture.lat, osm.lon, osm.lat) > maxDistanceM) {
		return false;
	}
	const t1 = coreTokens(overture.name);
	const t2 = coreTokens(osm.name);
	if (t1.length === 0 || t2.length === 0) return false;
	const set2 = new Set(t2);
	const overlap = t1.filter((t) => set2.has(t));
	return overlap.length >= Math.min(2, t1.length, t2.length);
}

/**
 * Prevents false "out of province" flags for valid Hue brands (SAIGONBANK, Hiếu Hà Nội)
 * while catching genuine non-Hue listings (Đất Nền Quảng Trị, Phong Nha - Kẻ Bàng).
 */
export function isOutOfProvinceName(name: string): boolean {
	const n = normalizeText(name);
	for (const allowed of BRAND_ORIGIN_WHITELIST) {
		if (n.includes(allowed)) return false;
	}
	return /\b(quang tri|phong nha|ke bang|quang binh|ha tinh|nghe an|lang son|dac nong|dak nong)\b/.test(
		n,
	);
}

/** Counts real OSM contact/identity attributes (>= 2 qualifies for Tier 2B). */
export function countRichOsmAttributes(props: Record<string, unknown>): number {
	let count = 0;
	for (const key of [
		"address",
		"phone",
		"website",
		"openingHours",
		"brand",
		"operator",
		"wikidata",
		"legalName",
		"enterpriseCode",
	]) {
		const val = props[key];
		if (typeof val === "string" && val.trim() !== "") count += 1;
	}
	return count;
}

/** Smart proximity deduplication (<= 300 m same normalized name) preserving multi-branch chains. */
export function findCompanyDuplicatesWithin300m(
	features: readonly GeoFeature[],
): Set<string> {
	const byName = new Map<string, GeoFeature[]>();
	for (const f of features) {
		if (
			f.properties.sample === false ||
			f.properties.verification === "review"
		) {
			continue;
		}
		const n = normalizeText(f.properties.name);
		if (!n) continue;
		const list = byName.get(n) ?? [];
		list.push(f);
		byName.set(n, list);
	}
	const flagged = new Set<string>();
	for (const group of byName.values()) {
		if (group.length <= 1) continue;
		const ordered = [...group].sort((a, b) => {
			const av = a.properties.verifiedBusiness === true ? 0 : 1;
			const bv = b.properties.verifiedBusiness === true ? 0 : 1;
			if (av !== bv) return av - bv;
			const ac = Number(a.properties.confidence ?? 0);
			const bc = Number(b.properties.confidence ?? 0);
			if (ac !== bc) return bc - ac;
			return String(a.properties.id ?? "").localeCompare(
				String(b.properties.id ?? ""),
			);
		});
		const kept: [number, number][] = [];
		for (const item of ordered) {
			const coords = item.geometry.coordinates;
			const dup = kept.some(
				([px, py]) =>
					distanceM(coords[0], coords[1], px, py) <= DUPLICATE_COMPANY_RADIUS_M,
			);
			if (dup) {
				flagged.add(String(item.properties.id ?? ""));
			} else {
				kept.push([coords[0], coords[1]]);
			}
		}
	}
	return flagged;
}

/** Enforces >= 6,500 ms interval between VietQR API HTTP requests. */
export function createRateLimiter(minIntervalMs = VIETQR_MIN_INTERVAL_MS) {
	let lastCallAt = 0;
	return async function throttle(
		nowFn = Date.now,
		sleepFn = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
	): Promise<number> {
		const now = nowFn();
		const elapsed = lastCallAt === 0 ? minIntervalMs : now - lastCallAt;
		const waitMs = Math.max(0, minIntervalMs - elapsed);
		if (waitMs > 0) await sleepFn(waitMs);
		lastCallAt = nowFn();
		return waitMs;
	};
}

export async function fetchVietqrTaxCode(
	mst: string,
	throttle: () => Promise<number>,
): Promise<VietqrApiBody | null> {
	await throttle();
	const res = await fetch(
		`https://api.vietqr.io/v2/business/${encodeURIComponent(mst)}`,
		{
			headers: { Accept: "application/json" },
		},
	);
	if (!res.ok) return null;
	return (await res.json()) as VietqrApiBody;
}

export async function fetchLiveOverpassNamedAndExistingIds(
	nodeIds: readonly number[],
): Promise<{
	existingIds: Set<number>;
	namedOsmPois: Array<{
		id: string;
		name: string;
		kind: string;
		lon: number;
		lat: number;
	}>;
}> {
	const existingIds = new Set<number>();
	const chunkSize = 400;
	for (let i = 0; i < nodeIds.length; i += chunkSize) {
		const chunk = nodeIds.slice(i, i + chunkSize).join(",");
		const query = `[out:json][timeout:45];node(id:${chunk});out ids;`;
		const res = await fetch("https://overpass-api.de/api/interpreter", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: `data=${encodeURIComponent(query)}`,
		});
		if (!res.ok) continue;
		const payload = (await res.json()) as { elements?: Array<{ id?: number }> };
		for (const el of payload.elements ?? []) {
			if (typeof el.id === "number") existingIds.add(el.id);
		}
	}
	const namedQuery =
		'[out:json][timeout:60];nwr["name"](16.0,107.0,16.8,108.2);out center;';
	const namedRes = await fetch("https://overpass-api.de/api/interpreter", {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: `data=${encodeURIComponent(namedQuery)}`,
	});
	const namedOsmPois: Array<{
		id: string;
		name: string;
		kind: string;
		lon: number;
		lat: number;
	}> = [];
	if (namedRes.ok) {
		const payload = (await namedRes.json()) as {
			elements?: Array<{
				type?: string;
				id?: number;
				lon?: number;
				lat?: number;
				center?: { lon?: number; lat?: number };
				tags?: Record<string, string>;
			}>;
		};
		for (const el of payload.elements ?? []) {
			const tags = el.tags ?? {};
			const lon = el.lon ?? el.center?.lon;
			const lat = el.lat ?? el.center?.lat;
			if (
				!el.type ||
				!el.id ||
				typeof lon !== "number" ||
				typeof lat !== "number"
			) {
				continue;
			}
			const kind =
				tags.amenity ||
				tags.shop ||
				tags.tourism ||
				tags.historic ||
				tags.man_made ||
				"";
			if (tags.name) {
				namedOsmPois.push({
					id: `${el.type}/${el.id}`,
					name: tags.name,
					kind,
					lon,
					lat,
				});
			}
		}
	}
	return { existingIds, namedOsmPois };
}

function loadCachedVietqrMap(
	cacheDir: string | null,
): Map<string, VietqrApiBody> {
	const map = new Map<string, VietqrApiBody>();
	if (!cacheDir || !existsSync(cacheDir)) return map;
	for (const file of ["vietqr_results.json", "vietqr_results_batch2.json"]) {
		const p = join(cacheDir, file);
		if (!existsSync(p)) continue;
		const rows = JSON.parse(readFileSync(p, "utf8")) as Array<{
			mst?: string;
			body?: VietqrApiBody;
		}>;
		for (const row of rows) {
			if (row.mst && row.body) map.set(row.mst, row.body);
		}
	}
	return map;
}

export function buildVerificationSummary(options: {
	wards: readonly GeoFeature[];
	pois: readonly GeoFeature[];
	companies: readonly GeoFeature[];
	vietqrCache?: ReadonlyMap<string, VietqrApiBody>;
	liveOverpassExistingIds?: ReadonlySet<number>;
	liveNamedOsmPois?: readonly {
		id: string;
		name: string;
		kind: string;
		lon: number;
		lat: number;
	}[];
	liveCheckedAt?: string;
	mode: "offline" | "live";
}) {
	const wardsByCode = new Map<string, WardEntry>();
	for (const w of options.wards) {
		const code = String(w.properties.code ?? "");
		const name = String(w.properties.name ?? "");
		if (code) wardsByCode.set(code, { code, name, key: unitKey(name) });
	}
	const vietqrCache = options.vietqrCache ?? new Map<string, VietqrApiBody>();
	const dupWithin300 = findCompanyDuplicatesWithin300m(options.companies);

	const companyTiers: Record<VerificationTier, number> = {
		"tier-1a-vietqr": 0,
		"tier-1b-wiki": 0,
		"tier-2a-cross-source": 0,
		"tier-2b-osm-rich": 0,
		"tier-3-clean-single": 0,
		"tier-4-unnamed-low": 0,
		"tier-5-review": 0,
	};
	const poiTiers: Record<VerificationTier, number> = {
		"tier-1a-vietqr": 0,
		"tier-1b-wiki": 0,
		"tier-2a-cross-source": 0,
		"tier-2b-osm-rich": 0,
		"tier-3-clean-single": 0,
		"tier-4-unnamed-low": 0,
		"tier-5-review": 0,
	};

	const verifiedBusinesses: Array<{
		id: string;
		name: string;
		enterpriseCode: string;
		legalName: string;
		ward: string;
		address: string;
	}> = [];
	const blockedFalsePositives = {
		outOfProvinceSavedBrands: [] as string[],
		blockedInvalidWikidata: [] as string[],
		deletedOsmUpstream: 0,
		nearDuplicates30mPois: 0,
		vietqrWardMismatches: 0,
		vietqrInactiveTaxCodes: 0,
	};

	const osmPoisForCross =
		options.liveNamedOsmPois && options.liveNamedOsmPois.length > 0
			? options.liveNamedOsmPois
			: options.pois
					.filter(
						(p) =>
							typeof p.properties.name === "string" &&
							p.properties.name.trim() !== "",
					)
					.map((p) => ({
						id: String(p.properties.id ?? ""),
						name: String(p.properties.name ?? ""),
						kind: String(p.properties.kind ?? ""),
						lon: p.geometry.coordinates[0],
						lat: p.geometry.coordinates[1],
					}));

	for (const c of options.companies) {
		const id = String(c.properties.id ?? "");
		const name = String(c.properties.name ?? "");
		const ward = String(c.properties.ward ?? "");
		if (
			normalizeText(name).includes("saigonbank") ||
			normalizeText(name).includes("sai gon cong thuong") ||
			normalizeText(name).includes("hieu ha noi")
		) {
			if (!isOutOfProvinceName(name) && c.properties.sample !== false) {
				blockedFalsePositives.outOfProvinceSavedBrands.push(`${id}:${name}`);
			}
		}

		const mst =
			typeof c.properties.enterpriseCode === "string"
				? c.properties.enterpriseCode
				: "";
		if (mst && vietqrCache.has(mst)) {
			const vCheck = evaluateVietqrMatch(
				vietqrCache.get(mst),
				ward,
				wardsByCode,
			);
			if (!vCheck.taxActive) blockedFalsePositives.vietqrInactiveTaxCodes += 1;
			else if (!vCheck.wardMatched)
				blockedFalsePositives.vietqrWardMismatches += 1;
		}

		if (
			c.properties.sample === false ||
			c.properties.verification === "review" ||
			dupWithin300.has(id)
		) {
			companyTiers["tier-5-review"] += 1;
			continue;
		}

		if (
			c.properties.verifiedBusiness === true &&
			mst !== "" &&
			typeof c.properties.evidence === "string" &&
			c.properties.evidence.trim() !== "" &&
			addressMatchesWard(
				ward,
				String(c.properties.address ?? ""),
				wardsByCode,
				false,
			)
		) {
			companyTiers["tier-1a-vietqr"] += 1;
			verifiedBusinesses.push({
				id,
				name,
				enterpriseCode: mst,
				legalName: String(c.properties.legalName ?? ""),
				ward,
				address: String(c.properties.address ?? ""),
			});
			continue;
		}

		const hasCrossMatch = osmPoisForCross.some((osmPoi) =>
			isValidOvertureOsmCrossMatch(
				{
					name,
					kind: String(c.properties.kind ?? ""),
					lon: c.geometry.coordinates[0],
					lat: c.geometry.coordinates[1],
				},
				osmPoi,
			),
		);
		if (hasCrossMatch) {
			companyTiers["tier-2a-cross-source"] += 1;
			continue;
		}
		if (
			countRichOsmAttributes(c.properties) >= 2 &&
			c.properties.siteType === "osm-company"
		) {
			companyTiers["tier-2b-osm-rich"] += 1;
			continue;
		}
		if (name.trim() === "") {
			companyTiers["tier-4-unnamed-low"] += 1;
			continue;
		}
		companyTiers["tier-3-clean-single"] += 1;
	}

	for (const p of options.pois) {
		const id = String(p.properties.id ?? "");
		const name = String(p.properties.name ?? "");
		const blockedWiki =
			typeof p.properties.wikidataBlocked === "string"
				? p.properties.wikidataBlocked
				: typeof p.properties.blockedWikidata === "string"
					? p.properties.blockedWikidata
					: "";
		if (blockedWiki) {
			blockedFalsePositives.blockedInvalidWikidata.push(
				`${id}->${blockedWiki}`,
			);
		}
		const isDeleted =
			p.properties.osmStatus === "deleted_upstream" ||
			p.properties.reviewReason === "deleted_on_osm_live" ||
			(options.liveOverpassExistingIds !== undefined &&
				id.startsWith("node/") &&
				!options.liveOverpassExistingIds.has(Number(id.slice(5))));
		if (isDeleted) blockedFalsePositives.deletedOsmUpstream += 1;
		if (p.properties.reviewReason === "near_duplicate_within_30m") {
			blockedFalsePositives.nearDuplicates30mPois += 1;
		}
		if (
			p.properties.sample === false ||
			p.properties.verification === "review" ||
			isDeleted
		) {
			poiTiers["tier-5-review"] += 1;
			continue;
		}
		if (
			typeof p.properties.wikidata === "string" &&
			p.properties.wikidata.trim() !== "" &&
			!blockedWiki
		) {
			poiTiers["tier-1b-wiki"] += 1;
			continue;
		}
		if (countRichOsmAttributes(p.properties) >= 2) {
			poiTiers["tier-2b-osm-rich"] += 1;
			continue;
		}
		if (name.trim() === "") {
			poiTiers["tier-4-unnamed-low"] += 1;
			continue;
		}
		poiTiers["tier-3-clean-single"] += 1;
	}

	const combinedTiers = Object.fromEntries(
		(Object.keys(companyTiers) as VerificationTier[]).map((tier) => [
			tier,
			companyTiers[tier] + poiTiers[tier],
		]),
	) as Record<VerificationTier, number>;

	return {
		schemaVersion: 1,
		generatedAt: options.liveCheckedAt ?? new Date().toISOString().slice(0, 10),
		mode: options.mode,
		costVnd: 0,
		vietqrMinIntervalMs: VIETQR_MIN_INTERVAL_MS,
		sources: [
			"Overpass Live API (Named Hue nwr)",
			"Overpass Live API (Exact node/ ID batch check)",
			"Wikidata SPARQL / QID cross-check (<= 500 m, compatible kind)",
			"Vietnamese Wikipedia (vi.wikipedia.org)",
			"VietQR Tax Business API (GDT, >= 6,500 ms/req)",
		],
		totals: {
			features: options.companies.length + options.pois.length,
			companies: options.companies.length,
			pois: options.pois.length,
			verifiedBusinesses: verifiedBusinesses.length,
			companySample: options.companies.filter(
				(c) => c.properties.sample === true,
			).length,
			companyReview: options.companies.filter(
				(c) =>
					c.properties.sample === false ||
					c.properties.verification === "review",
			).length,
		},
		tiers: {
			combined: combinedTiers,
			companies: companyTiers,
			pois: poiTiers,
		},
		antiFalsePositiveChecks: blockedFalsePositives,
		verifiedBusinesses,
	};
}

async function main() {
	const args = process.argv.slice(2);
	const isLive = args.includes("--live");
	const limitIdx = args.indexOf("--vietqr-limit");
	const vietqrLimit =
		limitIdx >= 0 && args[limitIdx + 1] ? Number(args[limitIdx + 1]) : 50;
	const cacheIdx = args.indexOf("--cache-dir");
	const cacheDir =
		cacheIdx >= 0 && args[cacheIdx + 1] ? resolve(args[cacheIdx + 1]) : null;
	const outIdx = args.indexOf("--out");
	const outPath =
		outIdx >= 0 && args[outIdx + 1]
			? resolve(args[outIdx + 1])
			: resolve("docs/qa/hue-verification-summary.json");

	const wards = (
		JSON.parse(readFileSync("public/hue/wards.geojson", "utf8")) as {
			features: GeoFeature[];
		}
	).features;
	const pois = (
		JSON.parse(readFileSync("public/hue/pois.geojson", "utf8")) as {
			features: GeoFeature[];
		}
	).features;
	const companies = (
		JSON.parse(readFileSync("public/hue/companies.geojson", "utf8")) as {
			features: GeoFeature[];
		}
	).features;

	const vietqrCache = loadCachedVietqrMap(cacheDir);
	let liveOverpassExistingIds: Set<number> | undefined;
	let liveNamedOsmPois:
		| Array<{
				id: string;
				name: string;
				kind: string;
				lon: number;
				lat: number;
		  }>
		| undefined;

	if (isLive) {
		const nodeIds = pois
			.map((p) => String(p.properties.id ?? ""))
			.filter((id) => id.startsWith("node/"))
			.map((id) => Number(id.slice(5)))
			.filter((n) => Number.isFinite(n));
		const ovp = await fetchLiveOverpassNamedAndExistingIds(nodeIds);
		liveOverpassExistingIds = ovp.existingIds;
		liveNamedOsmPois = ovp.namedOsmPois;

		const throttle = createRateLimiter(VIETQR_MIN_INTERVAL_MS);
		const msts = [
			...new Set(
				companies
					.map((c) => String(c.properties.enterpriseCode ?? "").trim())
					.filter(Boolean),
			),
		].slice(0, Math.max(0, vietqrLimit));
		for (const mst of msts) {
			if (vietqrCache.has(mst)) continue;
			const body = await fetchVietqrTaxCode(mst, throttle);
			if (body) vietqrCache.set(mst, body);
		}
	}

	const summary = buildVerificationSummary({
		wards,
		pois,
		companies,
		vietqrCache,
		liveOverpassExistingIds,
		liveNamedOsmPois,
		liveCheckedAt: "2026-12-25",
		mode: isLive ? "live" : "offline",
	});

	mkdirSync(dirname(outPath), { recursive: true });
	writeFileSync(outPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
	console.log(
		`[verify-free-sources] mode=${summary.mode} features=${summary.totals.features} verified=${summary.totals.verifiedBusinesses} tiers=${JSON.stringify(summary.tiers.combined)}`,
	);
}

if (import.meta.main) {
	main().catch((err) => {
		console.error(err);
		process.exit(1);
	});
}
