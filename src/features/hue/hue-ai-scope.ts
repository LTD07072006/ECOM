/**
 * Huế AI drawer — pure ward-scope resolution helper.
 *
 * Keeps the AI assistant honest about which ward(s) it answers for without
 * mutating the user's compare group or guessing a ward from free text.
 */
import type { Selection } from "./model";
import { studyAiMaxWards } from "./studies/study-ai";

export type HueAiWardScopeMode = "selected" | "compare";

export type HueAiWardOption = {
	code: string;
	name: string;
};

export type ResolvedHueAiWardScope = {
	mode: HueAiWardScopeMode;
	wards: string[];
	wardOptions: HueAiWardOption[];
	selectedWardCode: string | null;
	compareCodes: string[];
	canSwitch: boolean;
	compareTruncated: boolean;
};

const WARD_CODE_RE = /^\d{5}$/;

function rawWardCodeOf(feature: GeoJSON.Feature): string {
	const raw = (feature.properties ?? {}) as Record<string, unknown>;
	const code = typeof raw.code === "string" ? raw.code.trim() : "";
	if (code) return code;
	return typeof raw.id === "string" ? raw.id.trim() : "";
}

function buildWardLookup(
	wards?: GeoJSON.FeatureCollection,
): Map<string, string> | null {
	if (!wards) return null;
	const lookup = new Map<string, string>();
	for (const feature of wards.features) {
		const code = rawWardCodeOf(feature);
		if (!WARD_CODE_RE.test(code)) continue;
		const raw = (feature.properties ?? {}) as Record<string, unknown>;
		const name =
			typeof raw.name === "string" && raw.name.trim() !== ""
				? raw.name.trim()
				: code;
		lookup.set(code, name);
	}
	return lookup;
}

/**
 * Extracts a validated 5-digit ward code from a map selection.
 * Never infers a ward from its name and ignores `roads` and `city`.
 */
export function extractValidWardCode(
	selection: Selection | null | undefined,
	wards?: GeoJSON.FeatureCollection,
): string | null {
	if (!selection) return null;
	const raw = (selection.feature.properties ?? {}) as Record<string, unknown>;
	let candidate = "";
	if (selection.dataset === "wards") {
		candidate = rawWardCodeOf(selection.feature);
	} else if (
		selection.dataset === "pois" ||
		selection.dataset === "companies"
	) {
		candidate = typeof raw.ward === "string" ? raw.ward.trim() : "";
	} else {
		return null;
	}
	if (!WARD_CODE_RE.test(candidate)) return null;
	if (wards) {
		const lookup = buildWardLookup(wards);
		if (!lookup?.has(candidate)) return null;
	}
	return candidate;
}

/**
 * Resolves the effective ward scope sent to the AI assistant.
 * Never mutates `compare`.
 */
export function resolveHueAiWardScope(input: {
	selection: Selection | null | undefined;
	compare: readonly string[];
	preferredMode: HueAiWardScopeMode;
	wards?: GeoJSON.FeatureCollection;
}): ResolvedHueAiWardScope {
	const lookup = buildWardLookup(input.wards);
	const selectedWardCode = extractValidWardCode(input.selection, input.wards);

	const validCompare: string[] = [];
	const seen = new Set<string>();
	for (const entry of input.compare) {
		const code = typeof entry === "string" ? entry.trim() : "";
		if (!WARD_CODE_RE.test(code) || seen.has(code)) continue;
		if (lookup && !lookup.has(code)) continue;
		seen.add(code);
		validCompare.push(code);
	}

	const canSwitch = selectedWardCode !== null && validCompare.length > 0;
	const compareTruncated = validCompare.length > studyAiMaxWards;

	let mode: HueAiWardScopeMode;
	if (canSwitch) {
		mode = input.preferredMode === "compare" ? "compare" : "selected";
	} else if (selectedWardCode !== null) {
		mode = "selected";
	} else {
		mode = "compare";
	}

	const wards =
		mode === "selected" && selectedWardCode !== null
			? [selectedWardCode]
			: validCompare.slice(0, studyAiMaxWards);

	const wardOptions: HueAiWardOption[] = wards.map((code) => ({
		code,
		name: lookup?.get(code) ?? code,
	}));

	return {
		mode,
		wards,
		wardOptions,
		selectedWardCode,
		compareCodes: validCompare,
		canSwitch,
		compareTruncated,
	};
}
