"use client";
import { type RefObject, useCallback, useEffect, useRef } from "react";

export function usePrintDetails(
	rootRef: RefObject<HTMLElement | null>,
	selector = "details",
) {
	const printOpenedDetailsRef = useRef<HTMLDetailsElement[]>([]);

	const openDetailsForPrint = useCallback(() => {
		const root = rootRef.current;
		if (!root) return;
		const opened: HTMLDetailsElement[] = [];
		for (const el of root.querySelectorAll<HTMLDetailsElement>(selector)) {
			if (!el.open) {
				el.open = true;
				opened.push(el);
			}
		}
		printOpenedDetailsRef.current.push(...opened);
	}, [rootRef, selector]);

	const restoreDetailsAfterPrint = useCallback(() => {
		const toRestore = printOpenedDetailsRef.current;
		if (toRestore.length === 0) return;
		printOpenedDetailsRef.current = [];
		for (const el of toRestore) {
			el.open = false;
		}
	}, []);

	useEffect(() => {
		const mql =
			typeof window.matchMedia === "function"
				? window.matchMedia("print")
				: null;
		const onMediaChange = (event: MediaQueryListEvent) => {
			if (event.matches) openDetailsForPrint();
			else restoreDetailsAfterPrint();
		};
		window.addEventListener("beforeprint", openDetailsForPrint);
		window.addEventListener("afterprint", restoreDetailsAfterPrint);
		mql?.addEventListener("change", onMediaChange);
		return () => {
			window.removeEventListener("beforeprint", openDetailsForPrint);
			window.removeEventListener("afterprint", restoreDetailsAfterPrint);
			mql?.removeEventListener("change", onMediaChange);
			restoreDetailsAfterPrint();
		};
	}, [openDetailsForPrint, restoreDetailsAfterPrint]);

	return () => {
		openDetailsForPrint();
		window.print();
	};
}
