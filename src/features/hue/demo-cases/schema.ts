import type {
	CashFlowHorizon,
	CompareFinance,
	SalesChannel,
} from "../compare-finance";
import { type Industry, isIndustry } from "../competition";
import {
	type HueIsochroneCosting,
	isHueCoordinate,
} from "../engines/valhalla-hue";
import type { HueSectionFilter } from "../HueAnalyticsDeck";
import type { HueMapMode } from "../hue-basemap";
import type { QuickFilterId } from "../hue-quick-filters";
import type { Layer, PointMode } from "../model";
import type { Coordinates } from "../points";
import type { RoadFilters } from "../roads";
import type { PoiMode, ShareSelection } from "../share-state";
import type { Pillars, SitePin } from "../site-score";
import {
	type AtlasExclusions,
	type AtlasMetricKey,
	atlasMetrics,
	noExclusions,
	scopeLimit,
	shortlistMax,
} from "../studies/atlas-data";
import type { SourceToggles } from "../studies/customers-analysis";
import {
	type FieldStop,
	fieldStopLimit,
	readFieldPlan,
} from "../studies/fieldwork-plan";
import { type MarketGapGroup, marketGapGroups } from "../studies/market-gaps";
import type { FieldMode } from "../useFieldwork";
import type { WardAdminType, WardBinMode, WardMetricKey } from "../wards";

export type HueDemoPageId =
	| "atlas"
	| "hue"
	| "customers"
	| "compare"
	| "fieldwork";

export type LocalizedText = {
	vi: string;
	en: string;
};

export type HueDemoCase<TState = unknown> = {
	id: string;
	page: HueDemoPageId;
	title: LocalizedText;
	question: LocalizedText;
	expectedTakeaway: LocalizedText;
	featuresCovered?: string[];
	state: TState;
};

export type HueDemoCaseFile<TState = unknown> = {
	schemaVersion: 1;
	page: HueDemoPageId;
	cases: HueDemoCase<TState>[];
};

export type DemoCaseParseResult<TState> =
	| { ok: true; cases: HueDemoCase<TState>[] }
	| { ok: false; error: string };

export const atlasSectionAnchors = [
	"hue-atlas-scope",
	"hue-atlas-banks",
	"hue-atlas-wards",
	"hue-atlas-shortlist",
	"hue-atlas-groups",
	"hue-atlas-context",
] as const;

export type AtlasSectionAnchor = (typeof atlasSectionAnchors)[number];

export type AtlasDemoState = {
	metric: AtlasMetricKey;
	mode?: HueMapMode;
	pitch?: number;
	bearing?: number;
	rules?: AtlasExclusions;
	scope?: {
		wards?: string[];
		industry?: Industry;
		radiusKm?: number;
	};
	picked?: string | null;
	shortlist?: { code: string; reason: string }[];
	loadRoads?: boolean;
	scrollToSection?: AtlasSectionAnchor;
};

const VALID_ATLAS_METRICS = new Set<string>(atlasMetrics.map((m) => m.key));
const VALID_MAP_MODES = new Set<string>(["light", "dark", "3d", "minimal"]);
const VALID_ATLAS_SECTIONS = new Set<string>(atlasSectionAnchors);
const WARD_CODE_RE = /^\d{5}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLocalizedText(value: unknown): value is LocalizedText {
	return (
		isRecord(value) &&
		typeof value.vi === "string" &&
		value.vi.trim().length > 0 &&
		typeof value.en === "string" &&
		value.en.trim().length > 0
	);
}

function parseNullableNumber(
	value: unknown,
	field: string,
	min = 0,
): number | null {
	if (value === null || value === undefined) return null;
	if (typeof value !== "number" || !Number.isFinite(value) || value < min) {
		throw new Error(`${field} phải là số >= ${min} hoặc null.`);
	}
	return value;
}

export function validateAtlasDemoState(raw: unknown): AtlasDemoState {
	if (!isRecord(raw)) {
		throw new Error("state của case Atlas phải là đối tượng JSON.");
	}
	if (typeof raw.metric !== "string" || !VALID_ATLAS_METRICS.has(raw.metric)) {
		throw new Error(`metric không hợp lệ: ${String(raw.metric)}`);
	}
	const result: AtlasDemoState = {
		metric: raw.metric as AtlasMetricKey,
	};

	if (raw.mode !== undefined) {
		if (typeof raw.mode !== "string" || !VALID_MAP_MODES.has(raw.mode)) {
			throw new Error(`mode không hợp lệ: ${String(raw.mode)}`);
		}
		result.mode = raw.mode as HueMapMode;
	}

	if (raw.pitch !== undefined) {
		if (
			typeof raw.pitch !== "number" ||
			!Number.isFinite(raw.pitch) ||
			raw.pitch < 0 ||
			raw.pitch > 60
		) {
			throw new Error("pitch phải nằm trong khoảng 0–60.");
		}
		result.pitch = raw.pitch;
	}

	if (raw.bearing !== undefined) {
		if (
			typeof raw.bearing !== "number" ||
			!Number.isFinite(raw.bearing) ||
			raw.bearing < -180 ||
			raw.bearing > 180
		) {
			throw new Error("bearing phải nằm trong khoảng -180 đến 180.");
		}
		result.bearing = raw.bearing;
	}

	if (raw.rules !== undefined) {
		if (!isRecord(raw.rules)) {
			throw new Error("rules phải là đối tượng JSON.");
		}
		const requireData =
			raw.rules.requireData === undefined
				? noExclusions.requireData
				: raw.rules.requireData;
		if (typeof requireData !== "boolean") {
			throw new Error("rules.requireData phải là true hoặc false.");
		}
		result.rules = {
			population: parseNullableNumber(raw.rules.population, "rules.population"),
			density: parseNullableNumber(raw.rules.density, "rules.density"),
			poiDensity: parseNullableNumber(raw.rules.poiDensity, "rules.poiDensity"),
			coverage: parseNullableNumber(raw.rules.coverage, "rules.coverage"),
			requireData,
		};
	}

	if (raw.scope !== undefined) {
		if (!isRecord(raw.scope)) {
			throw new Error("scope phải là đối tượng JSON.");
		}
		const scope: NonNullable<AtlasDemoState["scope"]> = {};
		if (raw.scope.wards !== undefined) {
			if (!Array.isArray(raw.scope.wards)) {
				throw new Error("scope.wards phải là mảng mã phường 5 chữ số.");
			}
			const wards: string[] = [];
			for (const entry of raw.scope.wards) {
				if (typeof entry !== "string" || !WARD_CODE_RE.test(entry)) {
					throw new Error(`Mã địa bàn không hợp lệ: ${String(entry)}`);
				}
				if (!wards.includes(entry)) wards.push(entry);
			}
			if (wards.length > scopeLimit) {
				throw new Error(`scope.wards tối đa ${scopeLimit} địa bàn.`);
			}
			scope.wards = wards;
		}
		if (raw.scope.industry !== undefined) {
			if (
				typeof raw.scope.industry !== "string" ||
				!isIndustry(raw.scope.industry)
			) {
				throw new Error(
					`scope.industry không hợp lệ: ${String(raw.scope.industry)}`,
				);
			}
			scope.industry = raw.scope.industry;
		}
		if (raw.scope.radiusKm !== undefined) {
			if (
				typeof raw.scope.radiusKm !== "number" ||
				!Number.isFinite(raw.scope.radiusKm) ||
				raw.scope.radiusKm <= 0 ||
				raw.scope.radiusKm > 10
			) {
				throw new Error("scope.radiusKm phải là số > 0 và <= 10.");
			}
			scope.radiusKm = raw.scope.radiusKm;
		}
		result.scope = scope;
	}

	if (raw.picked !== undefined) {
		if (
			raw.picked !== null &&
			(typeof raw.picked !== "string" || !WARD_CODE_RE.test(raw.picked))
		) {
			throw new Error(`picked không hợp lệ: ${String(raw.picked)}`);
		}
		result.picked = raw.picked;
	}

	if (raw.shortlist !== undefined) {
		if (!Array.isArray(raw.shortlist)) {
			throw new Error("shortlist phải là mảng.");
		}
		if (raw.shortlist.length > shortlistMax) {
			throw new Error(`shortlist tối đa ${shortlistMax} địa bàn.`);
		}
		const seen = new Set<string>();
		result.shortlist = raw.shortlist.map((entry) => {
			if (!isRecord(entry)) {
				throw new Error("Mỗi mục shortlist phải là đối tượng JSON.");
			}
			if (typeof entry.code !== "string" || !WARD_CODE_RE.test(entry.code)) {
				throw new Error(`Mã shortlist không hợp lệ: ${String(entry.code)}`);
			}
			if (seen.has(entry.code)) {
				throw new Error(`Trùng mã địa bàn trong shortlist: ${entry.code}`);
			}
			seen.add(entry.code);
			if (typeof entry.reason !== "string") {
				throw new Error(`shortlist.reason cho ${entry.code} phải là chuỗi.`);
			}
			return { code: entry.code, reason: entry.reason };
		});
	}

	if (raw.loadRoads !== undefined) {
		if (typeof raw.loadRoads !== "boolean") {
			throw new Error("loadRoads phải là true hoặc false.");
		}
		result.loadRoads = raw.loadRoads;
	}

	if (raw.scrollToSection !== undefined) {
		if (
			typeof raw.scrollToSection !== "string" ||
			!VALID_ATLAS_SECTIONS.has(raw.scrollToSection)
		) {
			throw new Error(
				`scrollToSection không hợp lệ: ${String(raw.scrollToSection)}`,
			);
		}
		result.scrollToSection = raw.scrollToSection as AtlasSectionAnchor;
	}

	return result;
}

function validateCase<TState>(
	raw: unknown,
	expectedPage: HueDemoPageId,
	validateState: (state: unknown) => TState,
): HueDemoCase<TState> {
	if (!isRecord(raw)) {
		throw new Error("Case JSON phải là một đối tượng.");
	}
	if (typeof raw.id !== "string" || !raw.id.trim()) {
		throw new Error("Case thiếu trường id.");
	}
	if (raw.page !== expectedPage) {
		throw new Error(
			`Case "${raw.id}" thuộc trang "${String(raw.page)}", không khớp trang "${expectedPage}".`,
		);
	}
	if (!isLocalizedText(raw.title)) {
		throw new Error(`Case "${raw.id}" thiếu title (vi/en).`);
	}
	if (!isLocalizedText(raw.question)) {
		throw new Error(`Case "${raw.id}" thiếu question (vi/en).`);
	}
	if (!isLocalizedText(raw.expectedTakeaway)) {
		throw new Error(`Case "${raw.id}" thiếu expectedTakeaway (vi/en).`);
	}
	if (
		raw.featuresCovered !== undefined &&
		(!Array.isArray(raw.featuresCovered) ||
			!raw.featuresCovered.every((item) => typeof item === "string"))
	) {
		throw new Error(`Case "${raw.id}" có featuresCovered không hợp lệ.`);
	}
	return {
		id: raw.id.trim(),
		page: expectedPage,
		title: { vi: raw.title.vi.trim(), en: raw.title.en.trim() },
		question: { vi: raw.question.vi.trim(), en: raw.question.en.trim() },
		expectedTakeaway: {
			vi: raw.expectedTakeaway.vi.trim(),
			en: raw.expectedTakeaway.en.trim(),
		},
		featuresCovered: raw.featuresCovered as string[] | undefined,
		state: validateState(raw.state),
	};
}

export function parseDemoCaseJson<TState>(
	rawText: string,
	expectedPage: HueDemoPageId,
	validateState: (state: unknown) => TState,
): DemoCaseParseResult<TState> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawText);
	} catch {
		return {
			ok: false,
			error: "Tệp JSON không đúng cú pháp. Kiểm tra lại dấu ngoặc và dấu phẩy.",
		};
	}

	if (!isRecord(parsed)) {
		return {
			ok: false,
			error: "Nội dung JSON phải là một đối tượng case hoặc gói cases.",
		};
	}

	try {
		if ("cases" in parsed) {
			if (parsed.schemaVersion !== 1) {
				return {
					ok: false,
					error: "schemaVersion phải bằng 1.",
				};
			}
			if (parsed.page !== expectedPage) {
				return {
					ok: false,
					error: `Gói case thuộc trang "${String(parsed.page)}", không khớp trang "${expectedPage}".`,
				};
			}
			if (!Array.isArray(parsed.cases) || parsed.cases.length === 0) {
				return {
					ok: false,
					error: "Trường cases phải là mảng có ít nhất 1 kịch bản.",
				};
			}
			const cases = parsed.cases.map((entry) =>
				validateCase(entry, expectedPage, validateState),
			);
			return { ok: true, cases };
		}

		return {
			ok: true,
			cases: [validateCase(parsed, expectedPage, validateState)],
		};
	} catch (error) {
		return {
			ok: false,
			error:
				error instanceof Error
					? error.message
					: "Dữ liệu case JSON không hợp lệ.",
		};
	}
}

export type HueSiteSector = "food" | "shopping" | "lodging";

export type HueMapDemoState = {
	workMode?: FieldMode;
	mapMode?: HueMapMode;
	visible?: Partial<Record<Layer, boolean>>;
	namedAlleyOnly?: boolean;
	poiMode?: PoiMode;
	industryKind?: "" | Industry;
	quickFilter?: QuickFilterId | null;
	ward?: {
		codes?: string[];
		metric?: WardMetricKey;
		binCount?: number;
		binMode?: WardBinMode;
		admin?: WardAdminType;
		isolate?: boolean;
		opacity?: number;
	};
	compare?: string[];
	roads?: Partial<RoadFilters>;
	deckFilter?: {
		group?: string | null;
		kind?: string | null;
	};
	selection?: ShareSelection | null;
	surveyCenters?: { lon: number; lat: number }[];
	radiusKm?: number | null;
	sectionFilter?: HueSectionFilter;
	railFolded?: boolean;
	sites?: {
		pins?: SitePin[];
		sector?: HueSiteSector;
		radiusKm?: number;
		gap?: boolean;
	};
	scrollTo?: "map" | "analytics" | "fieldwork";
};

const VALID_WORK_MODES = new Set<string>(["map", "sites", "discover"]);
const VALID_LAYERS = new Set<string>([
	"city",
	"wards",
	"roads",
	"pois",
	"population",
	"companies",
]);
const VALID_POI_MODES = new Set<string>(["points", "clusters", "heat"]);
const VALID_QUICK_FILTERS = new Set<string>([
	"cafe",
	"restaurant",
	"hotel",
	"sights",
	"companies",
]);
const VALID_WARD_METRICS = new Set<string>([
	"population",
	"density",
	"areaKm2",
	"pois",
	"poiDensity",
	"poiPer10k",
	"companies",
	"roadsKm",
	"roadDensity",
]);
const VALID_BIN_MODES = new Set<string>(["equal", "quantile"]);
const VALID_ADMIN_TYPES = new Set<string>(["all", "ward", "commune"]);
const VALID_DATASETS = new Set<string>([
	"city",
	"wards",
	"roads",
	"pois",
	"companies",
]);
const VALID_SECTION_FILTERS = new Set<string>([
	"all",
	"overview",
	"screening",
	"river-radius",
	"market-survey",
	"ward-compare",
	"point-table",
	"coffee-legal",
]);
const VALID_SITE_SECTORS = new Set<string>(["food", "shopping", "lodging"]);
const VALID_SITE_RADII = new Set<number>([0.25, 0.5, 0.75, 1, 2]);
const VALID_SCROLL_TARGETS = new Set<string>(["map", "analytics", "fieldwork"]);

function validateWardCodeArray(
	value: unknown,
	field: string,
	max?: number,
): string[] {
	if (!Array.isArray(value)) {
		throw new Error(`${field} phải là mảng mã phường 5 chữ số.`);
	}
	const out: string[] = [];
	for (const entry of value) {
		if (typeof entry !== "string" || !WARD_CODE_RE.test(entry)) {
			throw new Error(
				`Mã địa bàn không hợp lệ trong ${field}: ${String(entry)}`,
			);
		}
		if (!out.includes(entry)) out.push(entry);
	}
	if (max !== undefined && out.length > max) {
		throw new Error(`${field} tối đa ${max} địa bàn.`);
	}
	return out;
}

export function validateHueMapDemoState(raw: unknown): HueMapDemoState {
	if (!isRecord(raw)) {
		throw new Error("state của case Bản đồ Huế phải là đối tượng JSON.");
	}
	const result: HueMapDemoState = {};

	if (raw.workMode !== undefined) {
		if (
			typeof raw.workMode !== "string" ||
			!VALID_WORK_MODES.has(raw.workMode)
		) {
			throw new Error(`workMode không hợp lệ: ${String(raw.workMode)}`);
		}
		result.workMode = raw.workMode as FieldMode;
	}

	if (raw.mapMode !== undefined) {
		if (typeof raw.mapMode !== "string" || !VALID_MAP_MODES.has(raw.mapMode)) {
			throw new Error(`mapMode không hợp lệ: ${String(raw.mapMode)}`);
		}
		result.mapMode = raw.mapMode as HueMapMode;
	}

	if (raw.visible !== undefined) {
		if (!isRecord(raw.visible)) {
			throw new Error("visible phải là đối tượng JSON.");
		}
		const visible: Partial<Record<Layer, boolean>> = {};
		for (const [key, val] of Object.entries(raw.visible)) {
			if (!VALID_LAYERS.has(key)) {
				throw new Error(`Lớp bản đồ không hợp lệ: ${key}`);
			}
			if (typeof val !== "boolean") {
				throw new Error(`visible.${key} phải là true hoặc false.`);
			}
			visible[key as Layer] = val;
		}
		result.visible = visible;
	}

	if (raw.namedAlleyOnly !== undefined) {
		if (typeof raw.namedAlleyOnly !== "boolean") {
			throw new Error("namedAlleyOnly phải là true hoặc false.");
		}
		result.namedAlleyOnly = raw.namedAlleyOnly;
	}

	if (raw.poiMode !== undefined) {
		if (typeof raw.poiMode !== "string" || !VALID_POI_MODES.has(raw.poiMode)) {
			throw new Error(`poiMode không hợp lệ: ${String(raw.poiMode)}`);
		}
		result.poiMode = raw.poiMode as PoiMode;
	}

	if (raw.industryKind !== undefined) {
		if (
			typeof raw.industryKind !== "string" ||
			(raw.industryKind !== "" && !isIndustry(raw.industryKind))
		) {
			throw new Error(`industryKind không hợp lệ: ${String(raw.industryKind)}`);
		}
		result.industryKind = raw.industryKind as "" | Industry;
	}

	if (raw.quickFilter !== undefined) {
		if (
			raw.quickFilter !== null &&
			(typeof raw.quickFilter !== "string" ||
				!VALID_QUICK_FILTERS.has(raw.quickFilter))
		) {
			throw new Error(`quickFilter không hợp lệ: ${String(raw.quickFilter)}`);
		}
		result.quickFilter = raw.quickFilter as QuickFilterId | null;
	}

	if (raw.ward !== undefined) {
		if (!isRecord(raw.ward)) {
			throw new Error("ward phải là đối tượng JSON.");
		}
		const ward: NonNullable<HueMapDemoState["ward"]> = {};
		if (raw.ward.codes !== undefined) {
			ward.codes = validateWardCodeArray(raw.ward.codes, "ward.codes");
		}
		if (raw.ward.metric !== undefined) {
			if (
				typeof raw.ward.metric !== "string" ||
				!VALID_WARD_METRICS.has(raw.ward.metric)
			) {
				throw new Error(`ward.metric không hợp lệ: ${String(raw.ward.metric)}`);
			}
			ward.metric = raw.ward.metric as WardMetricKey;
		}
		if (raw.ward.binCount !== undefined) {
			if (
				typeof raw.ward.binCount !== "number" ||
				!Number.isInteger(raw.ward.binCount) ||
				raw.ward.binCount < 5 ||
				raw.ward.binCount > 7
			) {
				throw new Error("ward.binCount phải là số nguyên 5–7.");
			}
			ward.binCount = raw.ward.binCount;
		}
		if (raw.ward.binMode !== undefined) {
			if (
				typeof raw.ward.binMode !== "string" ||
				!VALID_BIN_MODES.has(raw.ward.binMode)
			) {
				throw new Error(
					`ward.binMode không hợp lệ: ${String(raw.ward.binMode)}`,
				);
			}
			ward.binMode = raw.ward.binMode as WardBinMode;
		}
		if (raw.ward.admin !== undefined) {
			if (
				typeof raw.ward.admin !== "string" ||
				!VALID_ADMIN_TYPES.has(raw.ward.admin)
			) {
				throw new Error(`ward.admin không hợp lệ: ${String(raw.ward.admin)}`);
			}
			ward.admin = raw.ward.admin as WardAdminType;
		}
		if (raw.ward.isolate !== undefined) {
			if (typeof raw.ward.isolate !== "boolean") {
				throw new Error("ward.isolate phải là true hoặc false.");
			}
			ward.isolate = raw.ward.isolate;
		}
		if (raw.ward.opacity !== undefined) {
			if (
				typeof raw.ward.opacity !== "number" ||
				!Number.isFinite(raw.ward.opacity) ||
				raw.ward.opacity < 0 ||
				raw.ward.opacity > 1
			) {
				throw new Error("ward.opacity phải nằm trong khoảng 0–1.");
			}
			ward.opacity = raw.ward.opacity;
		}
		result.ward = ward;
	}

	if (raw.compare !== undefined) {
		result.compare = validateWardCodeArray(raw.compare, "compare", 5);
	}

	if (raw.roads !== undefined) {
		if (!isRecord(raw.roads)) {
			throw new Error("roads phải là đối tượng JSON.");
		}
		const roads: Partial<RoadFilters> = {};
		if (raw.roads.kind !== undefined) {
			if (typeof raw.roads.kind !== "string") {
				throw new Error("roads.kind phải là chuỗi.");
			}
			roads.kind = raw.roads.kind;
		}
		if (raw.roads.query !== undefined) {
			if (typeof raw.roads.query !== "string") {
				throw new Error("roads.query phải là chuỗi.");
			}
			roads.query = raw.roads.query;
		}
		if (raw.roads.ward !== undefined) {
			if (typeof raw.roads.ward !== "string") {
				throw new Error("roads.ward phải là chuỗi.");
			}
			roads.ward = raw.roads.ward;
		}
		result.roads = roads;
	}

	if (raw.deckFilter !== undefined) {
		if (!isRecord(raw.deckFilter)) {
			throw new Error("deckFilter phải là đối tượng JSON.");
		}
		const group = raw.deckFilter.group ?? null;
		const kind = raw.deckFilter.kind ?? null;
		if (group !== null && typeof group !== "string") {
			throw new Error("deckFilter.group phải là chuỗi hoặc null.");
		}
		if (kind !== null && typeof kind !== "string") {
			throw new Error("deckFilter.kind phải là chuỗi hoặc null.");
		}
		result.deckFilter = { group, kind };
	}

	if (raw.selection !== undefined) {
		if (raw.selection === null) {
			result.selection = null;
		} else {
			if (!isRecord(raw.selection)) {
				throw new Error("selection phải là đối tượng JSON hoặc null.");
			}
			if (
				typeof raw.selection.dataset !== "string" ||
				!VALID_DATASETS.has(raw.selection.dataset)
			) {
				throw new Error(
					`selection.dataset không hợp lệ: ${String(raw.selection.dataset)}`,
				);
			}
			if (typeof raw.selection.id !== "string" || !raw.selection.id.trim()) {
				throw new Error("selection.id phải là chuỗi không rỗng.");
			}
			result.selection = {
				dataset: raw.selection.dataset as ShareSelection["dataset"],
				id: raw.selection.id.trim(),
			};
		}
	}

	if (raw.surveyCenters !== undefined) {
		if (!Array.isArray(raw.surveyCenters)) {
			throw new Error("surveyCenters phải là mảng tọa độ.");
		}
		if (raw.surveyCenters.length > 2) {
			throw new Error("surveyCenters tối đa 2 tâm khảo sát.");
		}
		result.surveyCenters = raw.surveyCenters.map((entry, idx) => {
			if (
				!isRecord(entry) ||
				typeof entry.lon !== "number" ||
				!Number.isFinite(entry.lon) ||
				typeof entry.lat !== "number" ||
				!Number.isFinite(entry.lat)
			) {
				throw new Error(`surveyCenters[${idx}] phải có lon và lat hợp lệ.`);
			}
			return { lon: entry.lon, lat: entry.lat };
		});
	}

	if (raw.radiusKm !== undefined) {
		if (raw.radiusKm === null) {
			result.radiusKm = null;
		} else if (
			typeof raw.radiusKm !== "number" ||
			!Number.isFinite(raw.radiusKm) ||
			raw.radiusKm < 0.05 ||
			raw.radiusKm > 50
		) {
			throw new Error("radiusKm phải là số trong khoảng 0.05–50 hoặc null.");
		} else {
			result.radiusKm = raw.radiusKm;
		}
	}

	if (raw.sectionFilter !== undefined) {
		if (
			typeof raw.sectionFilter !== "string" ||
			!VALID_SECTION_FILTERS.has(raw.sectionFilter)
		) {
			throw new Error(
				`sectionFilter không hợp lệ: ${String(raw.sectionFilter)}`,
			);
		}
		result.sectionFilter = raw.sectionFilter as HueSectionFilter;
	}

	if (raw.railFolded !== undefined) {
		if (typeof raw.railFolded !== "boolean") {
			throw new Error("railFolded phải là true hoặc false.");
		}
		result.railFolded = raw.railFolded;
	}

	if (raw.sites !== undefined) {
		if (!isRecord(raw.sites)) {
			throw new Error("sites phải là đối tượng JSON.");
		}
		const sites: NonNullable<HueMapDemoState["sites"]> = {};
		if (raw.sites.pins !== undefined) {
			if (!Array.isArray(raw.sites.pins)) {
				throw new Error("sites.pins phải là mảng.");
			}
			if (raw.sites.pins.length > 3) {
				throw new Error("sites.pins tối đa 3 ghim.");
			}
			sites.pins = raw.sites.pins.map((pin, idx) => {
				if (
					!isRecord(pin) ||
					typeof pin.lon !== "number" ||
					!Number.isFinite(pin.lon) ||
					typeof pin.lat !== "number" ||
					!Number.isFinite(pin.lat) ||
					typeof pin.name !== "string" ||
					!pin.name.trim()
				) {
					throw new Error(
						`sites.pins[${idx}] phải có name, lon và lat hợp lệ.`,
					);
				}
				return { name: pin.name.trim(), lon: pin.lon, lat: pin.lat };
			});
		}
		if (raw.sites.sector !== undefined) {
			if (
				typeof raw.sites.sector !== "string" ||
				!VALID_SITE_SECTORS.has(raw.sites.sector)
			) {
				throw new Error(
					`sites.sector không hợp lệ: ${String(raw.sites.sector)}`,
				);
			}
			sites.sector = raw.sites.sector as HueSiteSector;
		}
		if (raw.sites.radiusKm !== undefined) {
			if (
				typeof raw.sites.radiusKm !== "number" ||
				!VALID_SITE_RADII.has(raw.sites.radiusKm)
			) {
				throw new Error(
					"sites.radiusKm phải là một trong 0.25, 0.5, 0.75, 1, 2.",
				);
			}
			sites.radiusKm = raw.sites.radiusKm;
		}
		if (raw.sites.gap !== undefined) {
			if (typeof raw.sites.gap !== "boolean") {
				throw new Error("sites.gap phải là true hoặc false.");
			}
			sites.gap = raw.sites.gap;
		}
		result.sites = sites;
	}

	if (raw.scrollTo !== undefined) {
		if (
			typeof raw.scrollTo !== "string" ||
			!VALID_SCROLL_TARGETS.has(raw.scrollTo)
		) {
			throw new Error(`scrollTo không hợp lệ: ${String(raw.scrollTo)}`);
		}
		result.scrollTo = raw.scrollTo as "map" | "analytics" | "fieldwork";
	}

	return result;
}

export const customersSectionAnchors = [
	"hue-customers-counts",
	"hue-customers-nearest",
	"hue-customers-market-gaps",
] as const;

export type CustomersSectionAnchor = (typeof customersSectionAnchors)[number];

export type CustomersDemoState = {
	scope: {
		centers: Coordinates[];
		industry: Industry;
		radiusKm: number;
		wards?: string[];
	};
	mode?: PointMode;
	sources?: Partial<SourceToggles>;
	activeIndex?: 0 | 1;
	isochroneEnabled?: boolean;
	costing?: HueIsochroneCosting;
	gapGroupFilter?: MarketGapGroup | "all";
	showAllGapWards?: boolean;
	scrollToSection?: CustomersSectionAnchor;
};

const VALID_POINT_MODES = new Set<string>(["heat", "clusters", "points"]);
const VALID_ISOCHRONE_COSTINGS = new Set<string>([
	"auto",
	"bicycle",
	"pedestrian",
]);
const VALID_GAP_GROUPS = new Set<string>(["all", ...marketGapGroups]);
const VALID_CUSTOMERS_SECTIONS = new Set<string>(customersSectionAnchors);
const VALID_SOURCE_KEYS = new Set<string>([
	"industry",
	"lodging",
	"education",
	"heritage",
]);

export function validateCustomersDemoState(raw: unknown): CustomersDemoState {
	if (!isRecord(raw)) {
		throw new Error("state của case Khách hàng phải là đối tượng JSON.");
	}
	if (!isRecord(raw.scope)) {
		throw new Error("scope là bắt buộc cho case Khách hàng.");
	}
	if (!Array.isArray(raw.scope.centers) || raw.scope.centers.length > 2) {
		throw new Error("scope.centers phải là mảng tối đa 2 tâm khảo sát.");
	}
	const centers: Coordinates[] = raw.scope.centers.map((entry, idx) => {
		if (
			!isRecord(entry) ||
			typeof entry.lon !== "number" ||
			!Number.isFinite(entry.lon) ||
			typeof entry.lat !== "number" ||
			!Number.isFinite(entry.lat)
		) {
			throw new Error(`scope.centers[${idx}] phải có lon và lat hợp lệ.`);
		}
		if (!isHueCoordinate(entry.lon, entry.lat)) {
			throw new Error(
				`scope.centers[${idx}] nằm ngoài phạm vi TP. Huế (${entry.lon}, ${entry.lat}).`,
			);
		}
		return { lon: entry.lon, lat: entry.lat };
	});
	if (
		typeof raw.scope.industry !== "string" ||
		!isIndustry(raw.scope.industry)
	) {
		throw new Error(
			`scope.industry không hợp lệ: ${String(raw.scope.industry)}`,
		);
	}
	if (
		typeof raw.scope.radiusKm !== "number" ||
		!Number.isFinite(raw.scope.radiusKm) ||
		raw.scope.radiusKm <= 0 ||
		raw.scope.radiusKm > 10
	) {
		throw new Error("scope.radiusKm phải là số > 0 và <= 10.");
	}
	const scope: CustomersDemoState["scope"] = {
		centers,
		industry: raw.scope.industry,
		radiusKm: raw.scope.radiusKm,
	};
	if (raw.scope.wards !== undefined) {
		scope.wards = validateWardCodeArray(raw.scope.wards, "scope.wards", 3);
	}

	const result: CustomersDemoState = { scope };

	if (raw.mode !== undefined) {
		if (typeof raw.mode !== "string" || !VALID_POINT_MODES.has(raw.mode)) {
			throw new Error(`mode không hợp lệ: ${String(raw.mode)}`);
		}
		result.mode = raw.mode as PointMode;
	}

	if (raw.sources !== undefined) {
		if (!isRecord(raw.sources)) {
			throw new Error("sources phải là đối tượng JSON.");
		}
		const sources: Partial<SourceToggles> = {};
		for (const [key, val] of Object.entries(raw.sources)) {
			if (!VALID_SOURCE_KEYS.has(key)) {
				throw new Error(`sources.${key} không hợp lệ.`);
			}
			if (typeof val !== "boolean") {
				throw new Error(`sources.${key} phải là true hoặc false.`);
			}
			sources[key as keyof SourceToggles] = val;
		}
		result.sources = sources;
	}

	if (raw.activeIndex !== undefined) {
		if (raw.activeIndex !== 0 && raw.activeIndex !== 1) {
			throw new Error("activeIndex chỉ chấp nhận 0 hoặc 1.");
		}
		result.activeIndex = raw.activeIndex;
	}

	if (raw.isochroneEnabled !== undefined) {
		if (typeof raw.isochroneEnabled !== "boolean") {
			throw new Error("isochroneEnabled phải là true hoặc false.");
		}
		result.isochroneEnabled = raw.isochroneEnabled;
	}

	if (raw.costing !== undefined) {
		if (
			typeof raw.costing !== "string" ||
			!VALID_ISOCHRONE_COSTINGS.has(raw.costing)
		) {
			throw new Error(`costing không hợp lệ: ${String(raw.costing)}`);
		}
		result.costing = raw.costing as HueIsochroneCosting;
	}

	if (raw.gapGroupFilter !== undefined) {
		if (
			typeof raw.gapGroupFilter !== "string" ||
			!VALID_GAP_GROUPS.has(raw.gapGroupFilter)
		) {
			throw new Error(
				`gapGroupFilter không hợp lệ: ${String(raw.gapGroupFilter)}`,
			);
		}
		result.gapGroupFilter = raw.gapGroupFilter as MarketGapGroup | "all";
	}

	if (raw.showAllGapWards !== undefined) {
		if (typeof raw.showAllGapWards !== "boolean") {
			throw new Error("showAllGapWards phải là true hoặc false.");
		}
		result.showAllGapWards = raw.showAllGapWards;
	}

	if (raw.scrollToSection !== undefined) {
		if (
			typeof raw.scrollToSection !== "string" ||
			!VALID_CUSTOMERS_SECTIONS.has(raw.scrollToSection)
		) {
			throw new Error(
				`scrollToSection không hợp lệ: ${String(raw.scrollToSection)}`,
			);
		}
		result.scrollToSection = raw.scrollToSection as CustomersSectionAnchor;
	}

	return result;
}

export const compareSectionAnchors = [
	"compare-verdict-title",
	"compare-map-stage",
	"study-compare-table",
	"compare-why-score",
	"compare-matrix",
	"study-compare-radar",
	"study-compare-overlap",
	"compare-walking-heading",
	"study-compare-finance",
	"compare-cashflow-heading",
	"hue-compare-report",
] as const;

export type CompareSectionAnchor = (typeof compareSectionAnchors)[number];

export type CompareTabId =
	| "overview"
	| "market"
	| "access"
	| "finance"
	| "risks"
	| "report";

export type CompareChannelDemoState = {
	siteIndex?: 0 | 1 | 2;
	channel: SalesChannel;
	onlineSharePct?: number;
	platformFeePct?: number;
	packagingVnd?: number;
	maxOrdersPerDay?: number;
	profitTargetVnd?: number;
	floodDays?: number;
	floodOrderDeltaPct?: number;
};

export type CompareDemoState = {
	scope: {
		centers: Coordinates[];
		industry: Industry;
		radiusKm: number;
		wards?: string[];
	};
	weights?: Pillars;
	activeTab?: CompareTabId;
	desktopPair?: readonly [0, 1] | readonly [0, 2] | readonly [1, 2];
	whyExpanded?: boolean;
	dasymetricOpen?: boolean;
	accessV3Open?: boolean;
	topOpen?: boolean;
	catchmentMode?: "radius" | "walking";
	walkingMinutes?: 5 | 10 | 15;
	finance?: CompareFinance[];
	cashFlowHorizon?: CashFlowHorizon;
	rampUpEnabled?: boolean;
	seasonalityEnabled?: boolean;
	floodClosureDays?: number;
	channelScenario?: CompareChannelDemoState;
	loadRoads?: boolean;
	scrollToSection?: CompareSectionAnchor;
};

const VALID_COMPARE_TABS = new Set<string>([
	"overview",
	"market",
	"access",
	"finance",
	"risks",
	"report",
]);
const VALID_COMPARE_SECTIONS = new Set<string>(compareSectionAnchors);
const VALID_SALES_CHANNELS = new Set<string>(["dine_in", "delivery", "hybrid"]);
const VALID_WALKING_MINUTES = new Set<number>([5, 10, 15]);
const VALID_CASHFLOW_HORIZONS = new Set<number>([12, 24, 36]);

function parseFiniteInRange(
	value: unknown,
	field: string,
	min: number,
	max: number,
): number {
	if (
		typeof value !== "number" ||
		!Number.isFinite(value) ||
		value < min ||
		value > max
	) {
		throw new Error(`${field} phải nằm trong khoảng ${min}–${max}.`);
	}
	return value;
}

function parseFinanceObject(raw: unknown, idx: number): CompareFinance {
	if (!isRecord(raw)) {
		throw new Error(`finance[${idx}] phải là đối tượng JSON.`);
	}
	const nonNeg = (key: string) => {
		const v = raw[key];
		if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
			throw new Error(`finance[${idx}].${key} phải là số >= 0.`);
		}
		return v;
	};
	const price = nonNeg("price");
	if (price <= 0) {
		throw new Error(`finance[${idx}].price phải > 0.`);
	}
	const days = parseFiniteInRange(raw.days, `finance[${idx}].days`, 1, 31);
	return {
		rent: nonNeg("rent"),
		fitOut: nonNeg("fitOut"),
		payroll: nonNeg("payroll"),
		utilities: nonNeg("utilities"),
		operations: nonNeg("operations"),
		price,
		variableCost: nonNeg("variableCost"),
		days,
		orders: nonNeg("orders"),
	};
}

export function validateCompareDemoState(raw: unknown): CompareDemoState {
	if (!isRecord(raw)) {
		throw new Error("state của case Mặt bằng phải là đối tượng JSON.");
	}
	if (!isRecord(raw.scope)) {
		throw new Error("scope là bắt buộc cho case Mặt bằng.");
	}
	if (!Array.isArray(raw.scope.centers) || raw.scope.centers.length > 3) {
		throw new Error("scope.centers phải là mảng tối đa 3 mặt bằng.");
	}
	const centers: Coordinates[] = raw.scope.centers.map((entry, idx) => {
		if (
			!isRecord(entry) ||
			typeof entry.lon !== "number" ||
			!Number.isFinite(entry.lon) ||
			typeof entry.lat !== "number" ||
			!Number.isFinite(entry.lat)
		) {
			throw new Error(`scope.centers[${idx}] phải có lon và lat hợp lệ.`);
		}
		if (!isHueCoordinate(entry.lon, entry.lat)) {
			throw new Error(
				`scope.centers[${idx}] nằm ngoài phạm vi TP. Huế (${entry.lon}, ${entry.lat}).`,
			);
		}
		return { lon: entry.lon, lat: entry.lat };
	});
	if (
		typeof raw.scope.industry !== "string" ||
		!isIndustry(raw.scope.industry)
	) {
		throw new Error(
			`scope.industry không hợp lệ: ${String(raw.scope.industry)}`,
		);
	}
	if (
		typeof raw.scope.radiusKm !== "number" ||
		!Number.isFinite(raw.scope.radiusKm) ||
		raw.scope.radiusKm <= 0 ||
		raw.scope.radiusKm > 10
	) {
		throw new Error("scope.radiusKm phải là số > 0 và <= 10.");
	}
	const scope: CompareDemoState["scope"] = {
		centers,
		industry: raw.scope.industry,
		radiusKm: raw.scope.radiusKm,
	};
	if (raw.scope.wards !== undefined) {
		scope.wards = validateWardCodeArray(raw.scope.wards, "scope.wards", 3);
	}

	const result: CompareDemoState = { scope };

	if (raw.weights !== undefined) {
		if (!isRecord(raw.weights)) {
			throw new Error("weights phải là đối tượng JSON.");
		}
		const demand = parseFiniteInRange(
			raw.weights.demand,
			"weights.demand",
			0,
			100,
		);
		const competition = parseFiniteInRange(
			raw.weights.competition,
			"weights.competition",
			0,
			100,
		);
		const access = parseFiniteInRange(
			raw.weights.access,
			"weights.access",
			0,
			100,
		);
		if (Math.abs(demand + competition + access - 100) > 1e-6) {
			throw new Error(
				"Tổng weights (demand + competition + access) phải bằng 100.",
			);
		}
		result.weights = { demand, competition, access };
	}

	if (raw.activeTab !== undefined) {
		if (
			typeof raw.activeTab !== "string" ||
			!VALID_COMPARE_TABS.has(raw.activeTab)
		) {
			throw new Error(`activeTab không hợp lệ: ${String(raw.activeTab)}`);
		}
		result.activeTab = raw.activeTab as CompareTabId;
	}

	if (raw.desktopPair !== undefined) {
		if (
			!Array.isArray(raw.desktopPair) ||
			raw.desktopPair.length !== 2 ||
			!["0,1", "0,2", "1,2"].includes(raw.desktopPair.join(","))
		) {
			throw new Error("desktopPair phải là [0,1], [0,2], hoặc [1,2].");
		}
		result.desktopPair = [raw.desktopPair[0], raw.desktopPair[1]] as
			| readonly [0, 1]
			| readonly [0, 2]
			| readonly [1, 2];
	}

	for (const key of [
		"whyExpanded",
		"dasymetricOpen",
		"accessV3Open",
		"topOpen",
		"rampUpEnabled",
		"seasonalityEnabled",
		"loadRoads",
	] as const) {
		if (raw[key] !== undefined) {
			if (typeof raw[key] !== "boolean") {
				throw new Error(`${key} phải là true hoặc false.`);
			}
			result[key] = raw[key];
		}
	}

	if (raw.catchmentMode !== undefined) {
		if (raw.catchmentMode !== "radius" && raw.catchmentMode !== "walking") {
			throw new Error("catchmentMode chỉ nhận 'radius' hoặc 'walking'.");
		}
		result.catchmentMode = raw.catchmentMode;
	}

	if (raw.walkingMinutes !== undefined) {
		if (
			typeof raw.walkingMinutes !== "number" ||
			!VALID_WALKING_MINUTES.has(raw.walkingMinutes)
		) {
			throw new Error("walkingMinutes chỉ nhận 5, 10, hoặc 15.");
		}
		result.walkingMinutes = raw.walkingMinutes as 5 | 10 | 15;
	}

	if (raw.finance !== undefined) {
		if (!Array.isArray(raw.finance)) {
			throw new Error("finance phải là mảng.");
		}
		if (raw.finance.length > centers.length) {
			throw new Error(
				"finance không được nhiều hơn số mặt bằng trong scope.centers.",
			);
		}
		result.finance = raw.finance.map((entry, idx) =>
			parseFinanceObject(entry, idx),
		);
	}

	if (raw.cashFlowHorizon !== undefined) {
		if (
			typeof raw.cashFlowHorizon !== "number" ||
			!VALID_CASHFLOW_HORIZONS.has(raw.cashFlowHorizon)
		) {
			throw new Error("cashFlowHorizon chỉ nhận 12, 24, hoặc 36.");
		}
		result.cashFlowHorizon = raw.cashFlowHorizon as CashFlowHorizon;
	}

	if (raw.floodClosureDays !== undefined) {
		result.floodClosureDays = parseFiniteInRange(
			raw.floodClosureDays,
			"floodClosureDays",
			0,
			15,
		);
	}

	if (raw.channelScenario !== undefined) {
		if (!isRecord(raw.channelScenario)) {
			throw new Error("channelScenario phải là đối tượng JSON.");
		}
		const sc = raw.channelScenario;
		if (
			typeof sc.channel !== "string" ||
			!VALID_SALES_CHANNELS.has(sc.channel)
		) {
			throw new Error(
				`channelScenario.channel không hợp lệ: ${String(sc.channel)}`,
			);
		}
		const channelScenario: CompareChannelDemoState = {
			channel: sc.channel as SalesChannel,
		};
		if (sc.siteIndex !== undefined) {
			if (sc.siteIndex !== 0 && sc.siteIndex !== 1 && sc.siteIndex !== 2) {
				throw new Error("channelScenario.siteIndex chỉ nhận 0, 1, hoặc 2.");
			}
			channelScenario.siteIndex = sc.siteIndex;
		}
		if (sc.onlineSharePct !== undefined) {
			channelScenario.onlineSharePct = parseFiniteInRange(
				sc.onlineSharePct,
				"channelScenario.onlineSharePct",
				0,
				100,
			);
		}
		if (sc.platformFeePct !== undefined) {
			channelScenario.platformFeePct = parseFiniteInRange(
				sc.platformFeePct,
				"channelScenario.platformFeePct",
				0,
				100,
			);
		}
		if (sc.packagingVnd !== undefined) {
			if (
				typeof sc.packagingVnd !== "number" ||
				!Number.isFinite(sc.packagingVnd) ||
				sc.packagingVnd < 0
			) {
				throw new Error("channelScenario.packagingVnd phải >= 0.");
			}
			channelScenario.packagingVnd = sc.packagingVnd;
		}
		if (sc.maxOrdersPerDay !== undefined) {
			if (
				typeof sc.maxOrdersPerDay !== "number" ||
				!Number.isFinite(sc.maxOrdersPerDay) ||
				sc.maxOrdersPerDay < 0
			) {
				throw new Error("channelScenario.maxOrdersPerDay phải >= 0.");
			}
			channelScenario.maxOrdersPerDay = sc.maxOrdersPerDay;
		}
		if (sc.profitTargetVnd !== undefined) {
			if (
				typeof sc.profitTargetVnd !== "number" ||
				!Number.isFinite(sc.profitTargetVnd) ||
				sc.profitTargetVnd < 0
			) {
				throw new Error("channelScenario.profitTargetVnd phải >= 0.");
			}
			channelScenario.profitTargetVnd = sc.profitTargetVnd;
		}
		if (sc.floodDays !== undefined) {
			channelScenario.floodDays = parseFiniteInRange(
				sc.floodDays,
				"channelScenario.floodDays",
				0,
				15,
			);
		}
		if (sc.floodOrderDeltaPct !== undefined) {
			channelScenario.floodOrderDeltaPct = parseFiniteInRange(
				sc.floodOrderDeltaPct,
				"channelScenario.floodOrderDeltaPct",
				-50,
				20,
			);
		}
		result.channelScenario = channelScenario;
	}

	if (raw.scrollToSection !== undefined) {
		if (
			typeof raw.scrollToSection !== "string" ||
			!VALID_COMPARE_SECTIONS.has(raw.scrollToSection)
		) {
			throw new Error(
				`scrollToSection không hợp lệ: ${String(raw.scrollToSection)}`,
			);
		}
		result.scrollToSection = raw.scrollToSection as CompareSectionAnchor;
	}

	return result;
}

export const fieldworkSectionAnchors = [
	"hue-fieldwork-pin",
	"hue-fieldwork-catchment",
	"hue-fieldwork-corridor",
	"hue-fieldwork-plan",
	"hue-fieldwork-checklist",
	"hue-fieldwork-route",
	"hue-fieldwork-summary",
] as const;

export type FieldworkSectionAnchor = (typeof fieldworkSectionAnchors)[number];

export type FieldworkActiveAnchorState = {
	kind: "center" | "stop" | "pin" | "corridor";
	id: string;
	slot?: "A" | "B" | "C";
	label: string;
	coordinates: Coordinates;
};

export type FieldworkDemoState = {
	scope: {
		centers: Coordinates[];
		industry: Industry;
		radiusKm: number;
		wards?: string[];
	};
	bridgeName?: string | null;
	showCatchment?: boolean;
	activeAnchor?: FieldworkActiveAnchorState;
	workingPoint?: Coordinates;
	nudgeStep?: 5 | 10 | 25;
	stops?: FieldStop[];
	originKey?: string;
	targetStopId?: string | null;
	triggerRoutePreview?: boolean;
	loadRoads?: boolean;
	scrollToSection?: FieldworkSectionAnchor;
};

const VALID_FIELDWORK_ANCHOR_KINDS = new Set<string>([
	"center",
	"stop",
	"pin",
	"corridor",
]);
const VALID_FIELDWORK_SLOTS = new Set<string>(["A", "B", "C"]);
const VALID_NUDGE_STEPS = new Set<number>([5, 10, 25]);
const VALID_FIELDWORK_ORIGINS = new Set<string>([
	"preset:truong-tien",
	"preset:dien-thai-hoa",
	"preset:cho-dong-ba",
	"pin:field",
	"center:0",
	"center:1",
	"center:2",
]);
const VALID_FIELDWORK_SECTIONS = new Set<string>(fieldworkSectionAnchors);

export function validateFieldworkDemoState(raw: unknown): FieldworkDemoState {
	if (!isRecord(raw)) {
		throw new Error("state của case Thực địa phải là đối tượng JSON.");
	}
	if (!isRecord(raw.scope)) {
		throw new Error("scope là bắt buộc cho case Thực địa.");
	}
	if (!Array.isArray(raw.scope.centers) || raw.scope.centers.length > 3) {
		throw new Error("scope.centers phải là mảng tối đa 3 điểm.");
	}
	const centers: Coordinates[] = raw.scope.centers.map((entry, idx) => {
		if (
			!isRecord(entry) ||
			typeof entry.lon !== "number" ||
			!Number.isFinite(entry.lon) ||
			typeof entry.lat !== "number" ||
			!Number.isFinite(entry.lat)
		) {
			throw new Error(`scope.centers[${idx}] phải có lon và lat hợp lệ.`);
		}
		if (!isHueCoordinate(entry.lon, entry.lat)) {
			throw new Error(
				`scope.centers[${idx}] nằm ngoài phạm vi TP. Huế (${entry.lon}, ${entry.lat}).`,
			);
		}
		return { lon: entry.lon, lat: entry.lat };
	});
	if (
		typeof raw.scope.industry !== "string" ||
		!isIndustry(raw.scope.industry)
	) {
		throw new Error(
			`scope.industry không hợp lệ: ${String(raw.scope.industry)}`,
		);
	}
	if (
		typeof raw.scope.radiusKm !== "number" ||
		!Number.isFinite(raw.scope.radiusKm) ||
		raw.scope.radiusKm <= 0 ||
		raw.scope.radiusKm > 10
	) {
		throw new Error("scope.radiusKm phải là số > 0 và <= 10.");
	}
	const scope: FieldworkDemoState["scope"] = {
		centers,
		industry: raw.scope.industry,
		radiusKm: raw.scope.radiusKm,
	};
	if (raw.scope.wards !== undefined) {
		scope.wards = validateWardCodeArray(raw.scope.wards, "scope.wards", 3);
	}

	const result: FieldworkDemoState = { scope };

	if (raw.bridgeName !== undefined) {
		if (raw.bridgeName !== null && typeof raw.bridgeName !== "string") {
			throw new Error("bridgeName phải là chuỗi hoặc null.");
		}
		result.bridgeName = raw.bridgeName;
	}

	for (const key of [
		"showCatchment",
		"triggerRoutePreview",
		"loadRoads",
	] as const) {
		if (raw[key] !== undefined) {
			if (typeof raw[key] !== "boolean") {
				throw new Error(`${key} phải là true hoặc false.`);
			}
			result[key] = raw[key];
		}
	}

	if (raw.activeAnchor !== undefined) {
		if (!isRecord(raw.activeAnchor)) {
			throw new Error("activeAnchor phải là đối tượng JSON.");
		}
		const anchor = raw.activeAnchor;
		if (
			typeof anchor.kind !== "string" ||
			!VALID_FIELDWORK_ANCHOR_KINDS.has(anchor.kind)
		) {
			throw new Error(`activeAnchor.kind không hợp lệ: ${String(anchor.kind)}`);
		}
		if (typeof anchor.id !== "string" || !anchor.id.trim()) {
			throw new Error("activeAnchor.id phải là chuỗi không rỗng.");
		}
		if (typeof anchor.label !== "string" || !anchor.label.trim()) {
			throw new Error("activeAnchor.label phải là chuỗi không rỗng.");
		}
		if (
			!isRecord(anchor.coordinates) ||
			typeof anchor.coordinates.lon !== "number" ||
			!Number.isFinite(anchor.coordinates.lon) ||
			typeof anchor.coordinates.lat !== "number" ||
			!Number.isFinite(anchor.coordinates.lat) ||
			!isHueCoordinate(anchor.coordinates.lon, anchor.coordinates.lat)
		) {
			throw new Error(
				"activeAnchor.coordinates phải là tọa độ hợp lệ trong TP. Huế.",
			);
		}
		if (
			anchor.slot !== undefined &&
			(typeof anchor.slot !== "string" ||
				!VALID_FIELDWORK_SLOTS.has(anchor.slot))
		) {
			throw new Error(`activeAnchor.slot không hợp lệ: ${String(anchor.slot)}`);
		}
		result.activeAnchor = {
			kind: anchor.kind as FieldworkActiveAnchorState["kind"],
			id: anchor.id.trim(),
			label: anchor.label.trim(),
			coordinates: {
				lon: anchor.coordinates.lon,
				lat: anchor.coordinates.lat,
			},
			...(anchor.slot !== undefined
				? { slot: anchor.slot as "A" | "B" | "C" }
				: {}),
		};
	}

	if (raw.workingPoint !== undefined) {
		if (
			!isRecord(raw.workingPoint) ||
			typeof raw.workingPoint.lon !== "number" ||
			!Number.isFinite(raw.workingPoint.lon) ||
			typeof raw.workingPoint.lat !== "number" ||
			!Number.isFinite(raw.workingPoint.lat) ||
			!isHueCoordinate(raw.workingPoint.lon, raw.workingPoint.lat)
		) {
			throw new Error("workingPoint phải là tọa độ hợp lệ trong TP. Huế.");
		}
		result.workingPoint = {
			lon: raw.workingPoint.lon,
			lat: raw.workingPoint.lat,
		};
	}

	if (raw.nudgeStep !== undefined) {
		if (
			typeof raw.nudgeStep !== "number" ||
			!VALID_NUDGE_STEPS.has(raw.nudgeStep)
		) {
			throw new Error("nudgeStep chỉ nhận 5, 10, hoặc 25.");
		}
		result.nudgeStep = raw.nudgeStep as 5 | 10 | 25;
	}

	if (raw.stops !== undefined) {
		if (!Array.isArray(raw.stops)) {
			throw new Error("stops phải là mảng.");
		}
		if (raw.stops.length > fieldStopLimit) {
			throw new Error(`stops tối đa ${fieldStopLimit} điểm dừng.`);
		}
		const normalized = readFieldPlan(JSON.stringify(raw.stops));
		if (normalized.length !== raw.stops.length) {
			throw new Error("Một hoặc nhiều điểm dừng trong stops không hợp lệ.");
		}
		result.stops = normalized;
	}

	if (raw.originKey !== undefined) {
		if (
			typeof raw.originKey !== "string" ||
			!VALID_FIELDWORK_ORIGINS.has(raw.originKey)
		) {
			throw new Error(`originKey không hợp lệ: ${String(raw.originKey)}`);
		}
		result.originKey = raw.originKey;
	}

	if (raw.targetStopId !== undefined) {
		if (
			raw.targetStopId !== null &&
			(typeof raw.targetStopId !== "string" || !raw.targetStopId.trim())
		) {
			throw new Error("targetStopId phải là chuỗi không rỗng hoặc null.");
		}
		result.targetStopId = raw.targetStopId;
	}

	if (raw.scrollToSection !== undefined) {
		if (
			typeof raw.scrollToSection !== "string" ||
			!VALID_FIELDWORK_SECTIONS.has(raw.scrollToSection)
		) {
			throw new Error(
				`scrollToSection không hợp lệ: ${String(raw.scrollToSection)}`,
			);
		}
		result.scrollToSection = raw.scrollToSection as FieldworkSectionAnchor;
	}

	return result;
}

export type HueMasterPageStates = {
	hue: HueMapDemoState;
	atlas: AtlasDemoState;
	customers: CustomersDemoState;
	compare: CompareDemoState;
	fieldwork: FieldworkDemoState;
};

export type HueMasterPageBrief = {
	title?: LocalizedText;
	question: LocalizedText;
	expectedTakeaway: LocalizedText;
	featuresCovered?: string[];
};

export type HueMasterDemoCase = {
	schemaVersion: 1;
	id: string;
	page: "all";
	title: LocalizedText;
	question: LocalizedText;
	expectedTakeaway: LocalizedText;
	featuresCovered?: string[];
	pageBriefs?: Partial<Record<HueDemoPageId, HueMasterPageBrief>>;
	pages: HueMasterPageStates;
};

export type MasterDemoCaseParseResult =
	| { ok: true; master: HueMasterDemoCase }
	| { ok: false; error: string };

const ALL_PAGE_IDS: readonly HueDemoPageId[] = [
	"hue",
	"atlas",
	"customers",
	"compare",
	"fieldwork",
];

export function validateMasterDemoCase(raw: unknown): HueMasterDemoCase {
	if (!isRecord(raw)) {
		throw new Error("Master case JSON phải là một đối tượng.");
	}
	if (raw.schemaVersion !== 1) {
		throw new Error("schemaVersion phải bằng 1.");
	}
	if (raw.page !== "all") {
		throw new Error(
			`Master case phải có page: "all", nhận "${String(raw.page)}".`,
		);
	}
	if (typeof raw.id !== "string" || !raw.id.trim()) {
		throw new Error("Master case thiếu trường id.");
	}
	if (!isLocalizedText(raw.title)) {
		throw new Error("Master case thiếu title (vi/en).");
	}
	if (!isLocalizedText(raw.question)) {
		throw new Error("Master case thiếu question (vi/en).");
	}
	if (!isLocalizedText(raw.expectedTakeaway)) {
		throw new Error("Master case thiếu expectedTakeaway (vi/en).");
	}
	if (
		raw.featuresCovered !== undefined &&
		(!Array.isArray(raw.featuresCovered) ||
			!raw.featuresCovered.every((item) => typeof item === "string"))
	) {
		throw new Error("Master case có featuresCovered không hợp lệ.");
	}
	if (!isRecord(raw.pages)) {
		throw new Error("Master case thiếu đối tượng pages chứa 5 trang.");
	}
	for (const pageId of ALL_PAGE_IDS) {
		if (!isRecord(raw.pages[pageId])) {
			throw new Error(`Master case thiếu cấu hình cho trang "${pageId}".`);
		}
	}

	const pageBriefs: Partial<Record<HueDemoPageId, HueMasterPageBrief>> = {};
	if (raw.pageBriefs !== undefined) {
		if (!isRecord(raw.pageBriefs)) {
			throw new Error("pageBriefs phải là đối tượng JSON.");
		}
		for (const pageId of ALL_PAGE_IDS) {
			const brief = raw.pageBriefs[pageId];
			if (brief === undefined) continue;
			if (!isRecord(brief)) {
				throw new Error(`pageBriefs.${pageId} phải là đối tượng JSON.`);
			}
			if (brief.title !== undefined && !isLocalizedText(brief.title)) {
				throw new Error(`pageBriefs.${pageId}.title không hợp lệ.`);
			}
			if (!isLocalizedText(brief.question)) {
				throw new Error(`pageBriefs.${pageId} thiếu question (vi/en).`);
			}
			if (!isLocalizedText(brief.expectedTakeaway)) {
				throw new Error(`pageBriefs.${pageId} thiếu expectedTakeaway (vi/en).`);
			}
			if (
				brief.featuresCovered !== undefined &&
				(!Array.isArray(brief.featuresCovered) ||
					!brief.featuresCovered.every((item) => typeof item === "string"))
			) {
				throw new Error(`pageBriefs.${pageId}.featuresCovered không hợp lệ.`);
			}
			pageBriefs[pageId] = {
				...(brief.title !== undefined
					? {
							title: {
								vi: brief.title.vi.trim(),
								en: brief.title.en.trim(),
							},
						}
					: {}),
				question: {
					vi: brief.question.vi.trim(),
					en: brief.question.en.trim(),
				},
				expectedTakeaway: {
					vi: brief.expectedTakeaway.vi.trim(),
					en: brief.expectedTakeaway.en.trim(),
				},
				...(brief.featuresCovered !== undefined
					? { featuresCovered: brief.featuresCovered as string[] }
					: {}),
			};
		}
	}

	return {
		schemaVersion: 1,
		id: raw.id.trim(),
		page: "all",
		title: { vi: raw.title.vi.trim(), en: raw.title.en.trim() },
		question: { vi: raw.question.vi.trim(), en: raw.question.en.trim() },
		expectedTakeaway: {
			vi: raw.expectedTakeaway.vi.trim(),
			en: raw.expectedTakeaway.en.trim(),
		},
		...(raw.featuresCovered !== undefined
			? { featuresCovered: raw.featuresCovered as string[] }
			: {}),
		...(Object.keys(pageBriefs).length > 0 ? { pageBriefs } : {}),
		pages: {
			hue: validateHueMapDemoState(raw.pages.hue),
			atlas: validateAtlasDemoState(raw.pages.atlas),
			customers: validateCustomersDemoState(raw.pages.customers),
			compare: validateCompareDemoState(raw.pages.compare),
			fieldwork: validateFieldworkDemoState(raw.pages.fieldwork),
		},
	};
}

export function parseMasterDemoCaseJson(
	rawText: string,
): MasterDemoCaseParseResult {
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawText);
	} catch {
		return {
			ok: false,
			error: "Tệp JSON không đúng cú pháp. Kiểm tra lại dấu ngoặc và dấu phẩy.",
		};
	}
	try {
		return { ok: true, master: validateMasterDemoCase(parsed) };
	} catch (error) {
		return {
			ok: false,
			error:
				error instanceof Error
					? error.message
					: "Dữ liệu Master case JSON không hợp lệ.",
		};
	}
}

export function masterCaseToPageCase<P extends HueDemoPageId>(
	master: HueMasterDemoCase,
	page: P,
): HueDemoCase<HueMasterPageStates[P]> {
	const brief = master.pageBriefs?.[page];
	return {
		id: master.id,
		page,
		title: brief?.title ?? master.title,
		question: brief?.question ?? master.question,
		expectedTakeaway: brief?.expectedTakeaway ?? master.expectedTakeaway,
		featuresCovered: brief?.featuresCovered ?? master.featuresCovered,
		state: master.pages[page],
	};
}

export function validateGenericDemoState(
	raw: unknown,
): Record<string, unknown> {
	if (!isRecord(raw)) {
		throw new Error("state của case JSON phải là đối tượng.");
	}
	return raw;
}

export function downloadDemoCaseJson(filename: string, payload: unknown): void {
	if (typeof document === "undefined" || typeof URL === "undefined") return;
	const blob = new Blob([JSON.stringify(payload, null, 2)], {
		type: "application/json;charset=utf-8",
	});
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	anchor.rel = "noopener";
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	URL.revokeObjectURL(url);
}
