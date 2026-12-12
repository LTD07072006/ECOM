"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Covers the map stage until MapLibre reports `ready`, so the workspace never
 * shows an empty canvas while the basemap and boundaries stream in.
 */
export function MapStageSkeleton() {
	const [stage, setStage] = useState<HTMLElement | null>(null);
	const [ready, setReady] = useState(false);

	useEffect(() => {
		const element = document.querySelector<HTMLElement>(".map-stage");
		if (!element) return;
		setStage(element);
		const sync = () => {
			const map = element.querySelector<HTMLElement>("[data-map-status]");
			setReady(map?.dataset.mapStatus === "ready");
		};
		sync();
		const observer = new MutationObserver(sync);
		observer.observe(element, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["data-map-status"],
		});
		return () => observer.disconnect();
	}, []);

	if (!stage || ready) return null;
	return createPortal(
		<div className="map-stage-skeleton skeleton" aria-hidden="true">
			<div className="skeleton-credit" />
		</div>,
		stage,
	);
}
