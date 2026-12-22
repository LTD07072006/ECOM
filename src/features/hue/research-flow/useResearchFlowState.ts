"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
	DecisionSnapshot,
	OutcomeRecord,
	WeightVersionRecord,
} from "./decision-log";
import type { PrimaryObservation } from "./surveys";
import type { ResearchBrief } from "./types";

export const researchFlowConsentStorageKey = "hue.research.consent.v1";
export const researchFlowStateStorageKey = "hue.research.flow.state";
const researchFlowStateVersion = 1;

export type ResearchFlowState = {
	researchId?: string;
	scopeKey: string;
	brief: ResearchBrief | null;
	observations: readonly PrimaryObservation[];
	snapshots?: readonly DecisionSnapshot[];
	outcomes?: readonly OutcomeRecord[];
	weightVersions?: readonly WeightVersionRecord[];
	samplePlan?: Record<string, unknown> | null;
};

type StateStorage = Pick<Storage, "getItem" | "setItem"> &
	Partial<Pick<Storage, "removeItem">>;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isState(value: unknown): value is ResearchFlowState {
	return (
		isRecord(value) &&
		typeof value.scopeKey === "string" &&
		Array.isArray(value.observations)
	);
}

function hasUnknownVersion(
	storage: StateStorage | null | undefined,
	key: string,
): boolean {
	if (!storage) return false;
	try {
		const existing = storage.getItem(key);
		if (!existing) return false;
		const parsed: unknown = JSON.parse(existing);
		return isRecord(parsed) && parsed.version !== researchFlowStateVersion;
	} catch {
		return false;
	}
}

export function loadResearchConsent(
	storage: StateStorage | null | undefined,
): boolean {
	if (!storage) return false;
	try {
		const raw = storage.getItem(researchFlowConsentStorageKey);
		return raw === "true" || raw === "1";
	} catch {
		return false;
	}
}

export function saveResearchConsent(
	storage: StateStorage | null | undefined,
	consent: boolean,
): boolean {
	if (!storage) return false;
	try {
		if (consent) {
			storage.setItem(researchFlowConsentStorageKey, "true");
			return true;
		}
		storage.removeItem?.(researchFlowConsentStorageKey);
		return true;
	} catch {
		return false;
	}
}

export function clearResearchFlowState(
	storage: StateStorage | null | undefined,
): boolean {
	if (!storage) return false;
	try {
		storage.removeItem?.(researchFlowStateStorageKey);
		storage.removeItem?.(researchFlowConsentStorageKey);
		return true;
	} catch {
		return false;
	}
}

export function loadResearchFlowState(
	storage: StateStorage | null | undefined,
	consent: boolean,
): ResearchFlowState | null {
	if (!consent || !storage) return null;
	try {
		const raw = storage.getItem(researchFlowStateStorageKey);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		if (
			!isRecord(parsed) ||
			parsed.version !== researchFlowStateVersion ||
			!isState(parsed.state)
		)
			return null;
		return parsed.state;
	} catch {
		return null;
	}
}

export function saveResearchFlowState(
	storage: StateStorage | null | undefined,
	state: ResearchFlowState,
	consent: boolean,
): boolean {
	if (!consent || !storage || !isState(state)) return false;
	try {
		if (hasUnknownVersion(storage, researchFlowStateStorageKey)) return false;
		storage.setItem(
			researchFlowStateStorageKey,
			JSON.stringify({ version: researchFlowStateVersion, state }),
		);
		return true;
	} catch {
		return false;
	}
}

export type UseResearchFlowStateInput = {
	researchId?: string;
	scopeKey: string;
	brief: ResearchBrief | null;
	observations?: readonly PrimaryObservation[];
	snapshots?: readonly DecisionSnapshot[];
	outcomes?: readonly OutcomeRecord[];
	weightVersions?: readonly WeightVersionRecord[];
	samplePlan?: Record<string, unknown> | null;
	consent: boolean;
	storage?: StateStorage | null;
};

function defaultResearchId(input: UseResearchFlowStateInput): string {
	return input.researchId ?? input.brief?.researchId ?? `hue-${input.scopeKey}`;
}

function buildDefaultState(
	input: UseResearchFlowStateInput,
): ResearchFlowState {
	return {
		researchId: defaultResearchId(input),
		scopeKey: input.scopeKey,
		brief: input.brief,
		observations: input.observations ?? [],
		snapshots: input.snapshots ?? [],
		outcomes: input.outcomes ?? [],
		weightVersions: input.weightVersions ?? [],
		samplePlan: input.samplePlan ?? null,
	};
}

export function useResearchFlowState(input: UseResearchFlowStateInput) {
	const hydratedRef = useRef(false);
	const unknownVersionRef = useRef(false);
	const prevConsentRef = useRef(input.consent);
	const prevStorageRef = useRef(input.storage);

	const [state, setState] = useState<ResearchFlowState>(() => {
		if (input.consent) {
			if (hasUnknownVersion(input.storage, researchFlowStateStorageKey)) {
				unknownVersionRef.current = true;
				return buildDefaultState(input);
			}
			const loaded = loadResearchFlowState(input.storage, true);
			if (loaded) {
				hydratedRef.current = true;
				return {
					...buildDefaultState(input),
					...loaded,
					researchId: loaded.researchId ?? defaultResearchId(input),
				};
			}
			hydratedRef.current = true;
		}
		return buildDefaultState(input);
	});

	const resolvedResearchId = defaultResearchId(input);

	// Hydrate BEFORE any save runs whenever consent transitions false -> true or storage changes.
	useEffect(() => {
		const consentTurnedOn = !prevConsentRef.current && input.consent;
		const storageChanged = prevStorageRef.current !== input.storage;
		prevConsentRef.current = input.consent;
		prevStorageRef.current = input.storage;

		if (!input.consent) {
			hydratedRef.current = false;
			return;
		}

		if (consentTurnedOn || storageChanged || !hydratedRef.current) {
			unknownVersionRef.current = hasUnknownVersion(
				input.storage,
				researchFlowStateStorageKey,
			);
			if (unknownVersionRef.current) {
				hydratedRef.current = true;
				return;
			}
			const loaded = loadResearchFlowState(input.storage, true);
			hydratedRef.current = true;
			if (loaded) {
				setState((current) => ({
					...current,
					...loaded,
					researchId:
						loaded.researchId ?? current.researchId ?? resolvedResearchId,
				}));
			}
		}
	}, [input.consent, input.storage, resolvedResearchId]);

	// Keep scopeKey synchronized when user switches scope.
	useEffect(() => {
		if (state.scopeKey === input.scopeKey) return;
		setState((current) => ({
			...current,
			researchId: resolvedResearchId,
			scopeKey: input.scopeKey,
			brief: input.brief,
			observations: [],
			snapshots: [],
			outcomes: [],
			weightVersions: [],
		}));
	}, [input.brief, input.scopeKey, resolvedResearchId, state.scopeKey]);

	// Persist ONLY after hydration, ONLY when consent === true, NEVER overwriting unknown versions.
	useEffect(() => {
		if (!input.consent) return;
		if (!hydratedRef.current) return;
		if (unknownVersionRef.current) return;
		saveResearchFlowState(input.storage, state, true);
	}, [input.consent, input.storage, state]);

	const update = useCallback(
		(patch: Partial<ResearchFlowState>) =>
			setState((current) => ({ ...current, ...patch })),
		[],
	);

	return {
		state,
		update,
		consent: input.consent,
		researchId: state.researchId ?? defaultResearchId(input),
		scopeKey: state.scopeKey,
	};
}
