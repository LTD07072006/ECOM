"use client";

import { useEffect, useRef } from "react";
import {
	type HueDemoCase,
	type HueDemoPageId,
	type HueMasterDemoCase,
	type HueMasterPageStates,
	masterCaseToPageCase,
	parseMasterDemoCaseJson,
} from "./schema";

export const MASTER_DEMO_STORAGE_KEY = "hue.demo.master.v1";
export const MASTER_DEMO_EVENT = "hue:master-demo-change";

function emitMasterChange(): void {
	if (typeof window === "undefined") return;
	window.dispatchEvent(new CustomEvent(MASTER_DEMO_EVENT));
}

export function readActiveMasterDemoCase(): HueMasterDemoCase | null {
	if (typeof window === "undefined") return null;
	try {
		const raw = window.sessionStorage.getItem(MASTER_DEMO_STORAGE_KEY);
		if (!raw) return null;
		const parsed = parseMasterDemoCaseJson(raw);
		return parsed.ok ? parsed.master : null;
	} catch {
		return null;
	}
}

export function storeActiveMasterDemoCase(master: HueMasterDemoCase): void {
	if (typeof window === "undefined") return;
	try {
		window.sessionStorage.setItem(
			MASTER_DEMO_STORAGE_KEY,
			JSON.stringify(master),
		);
	} catch {
		// Session storage is optional; fall back to in-page application.
	}
	emitMasterChange();
}

export function clearActiveMasterDemoCase(): void {
	if (typeof window === "undefined") return;
	try {
		window.sessionStorage.removeItem(MASTER_DEMO_STORAGE_KEY);
	} catch {
		// Session storage is optional.
	}
	emitMasterChange();
}

/**
 * Automatically applies the active system-wide Master Demo Case once when a
 * tab mounts. No-op when sessionStorage has no active master case.
 */
export function useMasterDemoAutoApply<P extends HueDemoPageId>(
	page: P,
	onApply: (demoCase: HueDemoCase<HueMasterPageStates[P]>) => void,
): void {
	const appliedRef = useRef(false);
	const onApplyRef = useRef(onApply);
	onApplyRef.current = onApply;

	useEffect(() => {
		if (appliedRef.current) return;
		const active = readActiveMasterDemoCase();
		if (!active) return;
		appliedRef.current = true;
		onApplyRef.current(masterCaseToPageCase(active, page));
	}, [page]);
}
