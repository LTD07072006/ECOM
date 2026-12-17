"use client";

import { useEffect, useRef } from "react";
import {
	type GoogleMapsApi,
	type GoogleMapsCamera,
	type GoogleMapType,
	browserGoogleMapsLoader,
	googleMapsDefaultCamera,
	googleMapsMapOptions,
	loadGoogleMaps,
} from "./google-maps";

/** The two calls this component makes on a Google Dynamic Map. */
type GoogleMapInstance = {
	setOptions(options: Record<string, unknown>): void;
};
type GoogleMapConstructor = new (
	element: HTMLElement,
	options: Record<string, unknown>,
) => GoogleMapInstance;

export type HueGoogleBasemapHandle = {
	/** Moves the Google canvas to the camera the data canvas is showing. */
	follow(camera: GoogleMapsCamera): void;
};

export type HueGoogleBasemapProps = {
	apiKey: string;
	mapType: GoogleMapType;
	/** The camera at the moment the reader turned the basemap on. */
	camera?: GoogleMapsCamera | null;
	onReady?: (handle: HueGoogleBasemapHandle | null) => void;
	onError?: () => void;
};

/**
 * The opt-in Google canvas. It draws the basemap only: every gesture, click,
 * keyboard shortcut and control is switched off, the data layers keep drawing on
 * the canvas above it, and Google's own logo and attribution stay uncovered.
 * Nothing here runs until the parent mounts it after consent, so a page with the
 * box unticked makes no Google request at all.
 */
export function HueGoogleBasemap({
	apiKey,
	mapType,
	camera = null,
	onReady,
	onError,
}: HueGoogleBasemapProps) {
	const host = useRef<HTMLDivElement>(null);
	const instance = useRef<GoogleMapInstance | null>(null);
	const latest = useRef({ mapType, camera, onReady, onError });
	latest.current = { mapType, camera, onReady, onError };

	useEffect(() => {
		const element = host.current;
		if (!element) return;
		const publish = (map: GoogleMapInstance) => {
			latest.current.onReady?.({
				follow: (next) =>
					map.setOptions(googleMapsMapOptions(latest.current.mapType, next)),
			});
		};
		// A dev remount keeps the canvas the API already put in this element.
		if (instance.current) {
			publish(instance.current);
			return;
		}
		let closed = false;
		// The namespace the API attaches to the window; absent until it loads.
		const page = window as unknown as { google?: { maps?: GoogleMapsApi } };
		void loadGoogleMaps(apiKey, browserGoogleMapsLoader(document, page))
			.then(async (maps: GoogleMapsApi) => {
				if (closed) return;
				// With `loading=async` the namespace arrives as the "maps" library.
				const library =
					typeof maps.importLibrary === "function"
						? await maps.importLibrary("maps")
						: maps;
				if (closed) return;
				const GoogleMap = library.Map as GoogleMapConstructor | undefined;
				if (typeof GoogleMap !== "function")
					throw new Error("google-maps-empty");
				const map = new GoogleMap(
					element,
					googleMapsMapOptions(
						latest.current.mapType,
						latest.current.camera ?? googleMapsDefaultCamera,
					),
				);
				instance.current = map;
				publish(map);
			})
			.catch(() => {
				if (!closed) latest.current.onError?.();
			});
		return () => {
			closed = true;
			latest.current.onReady?.(null);
		};
	}, [apiKey]);

	useEffect(() => {
		if (!instance.current) return;
		instance.current.setOptions({ mapTypeId: mapType });
	}, [mapType]);

	return (
		<div className="hue-google-basemap" ref={host} data-map-type={mapType} />
	);
}
