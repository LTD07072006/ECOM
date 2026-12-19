import { describe, expect, test } from "bun:test";
import {
	type HueBasemapStyle,
	hueModeStyle,
	loadVietmapBasemap,
} from "../../src/features/hue/hue-basemap";
import {
	BASEMAP_SOURCES,
	createInitialVietmapModeState,
	exitVietmapOriginal,
	type HueDisplayPolicyInput,
	interpolateVietmapAutoPopulationOpacity,
	interpolateVietmapSelectionFillOpacity,
	LEGACY_SELECTION_FILL_OPACITY,
	LEGACY_SELECTION_OUTLINE_COLOR,
	LEGACY_SELECTION_OUTLINE_WIDTH,
	loadVietmapSessionPrefs,
	MAP_DISPLAY_STYLES,
	NEUTRAL_RASTER_PAINT,
	resetVietmapSessionPrefs,
	resolveHueDisplayPolicy,
	resolvePoiZoomTier,
	saveVietmapSessionPrefs,
	transitionVietmapPurpose,
	updateBasemapSessionPrefs,
	VIETMAP_ANALYSIS_DEFAULT_POPULATION_OPACITY,
	VIETMAP_PURPOSES,
	VIETMAP_SELECTION_OUTLINE_COLOR,
	VIETMAP_SELECTION_OUTLINE_WIDTH,
	VIETMAP_SESSION_STORAGE_KEY,
	type VietmapSessionStorageLike,
} from "../../src/features/hue/hue-display-policy";
import type { Layer } from "../../src/features/hue/model";
import {
	initialWards,
	isWardOpacityManual,
	type WardFilters,
} from "../../src/features/hue/wards";

const allLayersOn: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

function makeInput(
	overrides: Partial<HueDisplayPolicyInput> = {},
): HueDisplayPolicyInput {
	return {
		activeBasemap: "vietmap",
		requestedBasemap: "vietmap",
		renderer: "maplibre",
		style: "light",
		purpose: "explore",
		zoom: 15.2,
		userVisible: { ...allLayersOn },
		wardOpacity: 0.82,
		wardOpacityManual: false,
		extraLabelsEnabled: true,
		hasSelectedFeature: false,
		selectedDataset: null,
		hasActiveIndustryFilter: false,
		hasActiveSearchQuery: false,
		isStudyTab: false,
		fieldMode: "map",
		gapActive: false,
		...overrides,
	};
}

function makeMemoryStorage(): VietmapSessionStorageLike & {
	data: Map<string, string>;
} {
	const data = new Map<string, string>();
	return {
		data,
		getItem(key: string) {
			return data.get(key) ?? null;
		},
		setItem(key: string, value: string) {
			data.set(key, value);
		},
		removeItem(key: string) {
			data.delete(key);
		},
	};
}

/* ----------------------------------------------------- Zoom interpolation */

describe("VIETMAP zoom interpolation helpers", () => {
	test("interpolateVietmapAutoPopulationOpacity hits exact stops and interpolates smoothly at fractional zooms", () => {
		expect(interpolateVietmapAutoPopulationOpacity(8)).toBe(0.25);
		expect(interpolateVietmapAutoPopulationOpacity(10)).toBe(0.25);
		expect(interpolateVietmapAutoPopulationOpacity(10.5)).toBe(0.2);
		expect(interpolateVietmapAutoPopulationOpacity(11)).toBe(0.15);
		expect(interpolateVietmapAutoPopulationOpacity(11.5)).toBe(0.15);
		expect(interpolateVietmapAutoPopulationOpacity(12)).toBe(0.15);
		expect(interpolateVietmapAutoPopulationOpacity(12.5)).toBe(0.115);
		expect(interpolateVietmapAutoPopulationOpacity(13)).toBe(0.08);
		expect(interpolateVietmapAutoPopulationOpacity(14)).toBe(0.08);
		expect(interpolateVietmapAutoPopulationOpacity(14.5)).toBe(0.055);
		expect(interpolateVietmapAutoPopulationOpacity(15)).toBe(0.03);
		expect(interpolateVietmapAutoPopulationOpacity(15.2)).toBe(0.03);
		expect(interpolateVietmapAutoPopulationOpacity(16)).toBe(0.03);
		expect(interpolateVietmapAutoPopulationOpacity(16.5)).toBe(0.015);
		expect(interpolateVietmapAutoPopulationOpacity(17)).toBe(0);
		expect(interpolateVietmapAutoPopulationOpacity(19)).toBe(0);
		expect(interpolateVietmapAutoPopulationOpacity(Number.NaN)).toBe(0.08);
	});

	test("interpolateVietmapSelectionFillOpacity hits exact stops and stays <= 0.05 at z=15.2", () => {
		expect(interpolateVietmapSelectionFillOpacity(8)).toBe(0.08);
		expect(interpolateVietmapSelectionFillOpacity(10)).toBe(0.08);
		expect(interpolateVietmapSelectionFillOpacity(10.5)).toBe(0.075);
		expect(interpolateVietmapSelectionFillOpacity(11)).toBe(0.07);
		expect(interpolateVietmapSelectionFillOpacity(12)).toBe(0.07);
		expect(interpolateVietmapSelectionFillOpacity(12.5)).toBe(0.06);
		expect(interpolateVietmapSelectionFillOpacity(13)).toBe(0.05);
		expect(interpolateVietmapSelectionFillOpacity(14)).toBe(0.05);
		expect(interpolateVietmapSelectionFillOpacity(14.5)).toBe(0.04);
		expect(interpolateVietmapSelectionFillOpacity(15)).toBe(0.03);
		expect(interpolateVietmapSelectionFillOpacity(15.2)).toBe(0.03);
		expect(interpolateVietmapSelectionFillOpacity(15.2)).toBeLessThanOrEqual(
			0.05,
		);
		expect(interpolateVietmapSelectionFillOpacity(16)).toBe(0.03);
		expect(interpolateVietmapSelectionFillOpacity(16.5)).toBe(0.025);
		expect(interpolateVietmapSelectionFillOpacity(17)).toBe(0.02);
		expect(interpolateVietmapSelectionFillOpacity(18.5)).toBe(0.02);
		expect(interpolateVietmapSelectionFillOpacity(Number.NaN)).toBe(0.05);
	});

	test("resolvePoiZoomTier follows the 5 zoom tiers cleanly", () => {
		expect(resolvePoiZoomTier(10.9)).toBe("overview");
		expect(resolvePoiZoomTier(11)).toBe("clusters-landmarks");
		expect(resolvePoiZoomTier(12.9)).toBe("clusters-landmarks");
		expect(resolvePoiZoomTier(13)).toBe("filtered-clusters");
		expect(resolvePoiZoomTier(14.9)).toBe("filtered-clusters");
		expect(resolvePoiZoomTier(15)).toBe("street-selective");
		expect(resolvePoiZoomTier(15.2)).toBe("street-selective");
		expect(resolvePoiZoomTier(16.9)).toBe("street-selective");
		expect(resolvePoiZoomTier(17)).toBe("detail");
		expect(resolvePoiZoomTier(18)).toBe("detail");
	});
});

/* ------------------------------------------- Phú Xuân z15.2 Explore preset */

describe("Phú Xuân z15.2 VIETMAP Explore clarity invariants", () => {
	test("hides population fill, OSM roads, internal road labels, and un-filtered companies while keeping ward hit testing alive", () => {
		const policy = resolveHueDisplayPolicy(
			makeInput({
				activeBasemap: "vietmap",
				purpose: "explore",
				style: "light",
				zoom: 15.2,
				hasSelectedFeature: true,
				selectedDataset: "wards",
				extraLabelsEnabled: true,
			}),
		);

		expect(policy.policyActive).toBe(true);
		expect(policy.effectiveStyle).toBe("light");
		expect(policy.temporaryLightOverride).toBe(false);
		expect(policy.effectiveVisible).toEqual({
			city: true,
			wards: true,
			roads: false,
			pois: true,
			population: false,
			companies: false,
		});
		expect(policy.wardFillOpacity).toBe(0);
		expect(policy.selectionFillOpacity).toBe(0);
		expect(policy.selectionOutlineColor).toBe(VIETMAP_SELECTION_OUTLINE_COLOR);
		expect(policy.selectionOutlineWidth).toBe(VIETMAP_SELECTION_OUTLINE_WIDTH);
		expect(policy.showOsmRoads).toBe(false);
		expect(policy.showInternalRoadLabels).toBe(false);
		expect(policy.showHouseNumbers).toBe(false);
		expect(policy.showPois).toBe(true);
		expect(policy.showCompanies).toBe(false);
		expect(policy.poiZoomTier).toBe("street-selective");
		expect(policy.effectiveLayersCount).toEqual({ on: 3, total: 6 });
		expect(policy.effectiveLayersCount.on).toBeLessThan(6);
		expect(policy.wardHitLayerInteractive).toBe(true);
		expect(policy.hiddenReasons).toEqual({
			population: "vietmap-explore-default",
			roads: "vietmap-explore-default",
			companies: "vietmap-explore-default",
		});
		expect(policy.rasterPaint).toEqual(NEUTRAL_RASTER_PAINT);
	});

	test("contextual triggers activate companies, sites gap population, single-road highlight, and z17+ house numbers", () => {
		// Industry filter reveals companies in Explore
		expect(
			resolveHueDisplayPolicy(makeInput({ hasActiveIndustryFilter: true }))
				.effectiveVisible.companies,
		).toBe(true);

		// Search query reveals companies in Explore
		expect(
			resolveHueDisplayPolicy(makeInput({ hasActiveSearchQuery: true }))
				.effectiveVisible.companies,
		).toBe(true);

		// Company selection reveals companies in Explore
		expect(
			resolveHueDisplayPolicy(makeInput({ selectedDataset: "companies" }))
				.effectiveVisible.companies,
		).toBe(true);

		// Explicit user override false beats contextual trigger
		const explicitCompaniesOff = resolveHueDisplayPolicy(
			makeInput({
				hasActiveIndustryFilter: true,
				userLayerOverrides: { companies: false },
			}),
		);
		expect(explicitCompaniesOff.effectiveVisible.companies).toBe(false);
		expect(explicitCompaniesOff.hiddenReasons.companies).toBe("user-off");

		// Sites mode + gapActive turns population on automatically
		const sitesGap = resolveHueDisplayPolicy(
			makeInput({ fieldMode: "sites", gapActive: true, zoom: 12 }),
		);
		expect(sitesGap.effectiveVisible.population).toBe(true);
		expect(sitesGap.wardFillOpacity).toBe(0.15);

		// Single-road selection highlight works even when OSM roads overlay is OFF
		const selectedRoad = resolveHueDisplayPolicy(
			makeInput({ selectedDataset: "roads", hasSelectedFeature: true }),
		);
		expect(selectedRoad.showOsmRoads).toBe(false);
		expect(selectedRoad.highlightSelectedRoad).toBe(true);

		// House numbers require explicit roads ON + extraLabelsEnabled + zoom >= 17
		const roadsOnZ16 = resolveHueDisplayPolicy(
			makeInput({
				zoom: 16.5,
				extraLabelsEnabled: true,
				userLayerOverrides: { roads: true },
			}),
		);
		expect(roadsOnZ16.showOsmRoads).toBe(true);
		expect(roadsOnZ16.showInternalRoadLabels).toBe(true);
		expect(roadsOnZ16.showHouseNumbers).toBe(false);

		const roadsOnZ17 = resolveHueDisplayPolicy(
			makeInput({
				zoom: 17,
				extraLabelsEnabled: true,
				userLayerOverrides: { roads: true },
			}),
		);
		expect(roadsOnZ17.showHouseNumbers).toBe(true);
	});
});

/* ------------------------- Real 0 opacity & manual persistence across zooms */

describe("Real 0 opacity vs untouched default and manual persistence across zooms", () => {
	const zooms = [
		8, 10, 10.5, 11, 12, 12.5, 13, 14, 14.5, 15, 15.2, 16.5, 17, 18,
	];

	test("wardOpacityManual: true with wardOpacity: 0 stays exactly 0 at every zoom in Explore and Analysis", () => {
		for (const purpose of ["explore", "analysis"] as const) {
			for (const zoom of zooms) {
				const policy = resolveHueDisplayPolicy(
					makeInput({
						purpose,
						zoom,
						userLayerOverrides: { population: true },
						wardOpacity: 0,
						wardOpacityManual: true,
					}),
				);
				expect(policy.effectiveVisible.population).toBe(true);
				expect(policy.wardFillOpacity).toBe(0);
				expect(policy.wardHitLayerInteractive).toBe(true);
				// Manual 0 is user intent, never misclassified as zoom-threshold
				expect(policy.hiddenReasons.population).toBeUndefined();
			}
		}
	});

	test("manual non-zero opacity (e.g. 0.72 thematic choropleth) persists unchanged across every zoom", () => {
		for (const purpose of ["explore", "analysis"] as const) {
			for (const zoom of zooms) {
				const policy = resolveHueDisplayPolicy(
					makeInput({
						purpose,
						zoom,
						userLayerOverrides: { population: true },
						wardOpacity: 0.72,
						wardOpacityManual: true,
					}),
				);
				expect(policy.wardFillOpacity).toBe(0.72);
			}
		}
	});

	test("untouched default (wardOpacityManual: false) auto-interpolates in Explore and defaults to 0.30 in Analysis", () => {
		const exploreZ10 = resolveHueDisplayPolicy(
			makeInput({
				purpose: "explore",
				zoom: 10,
				userLayerOverrides: { population: true },
				wardOpacity: 0.82,
				wardOpacityManual: false,
			}),
		);
		expect(exploreZ10.wardFillOpacity).toBe(0.25);

		const exploreZ152 = resolveHueDisplayPolicy(
			makeInput({
				purpose: "explore",
				zoom: 15.2,
				userLayerOverrides: { population: true },
				wardOpacity: 0.82,
				wardOpacityManual: false,
			}),
		);
		expect(exploreZ152.wardFillOpacity).toBe(0.03);

		const exploreZ17 = resolveHueDisplayPolicy(
			makeInput({
				purpose: "explore",
				zoom: 17,
				userLayerOverrides: { population: true },
				wardOpacity: 0.82,
				wardOpacityManual: false,
			}),
		);
		expect(exploreZ17.wardFillOpacity).toBe(0);
		expect(exploreZ17.hiddenReasons.population).toBe("zoom-threshold");

		for (const zoom of zooms) {
			const analysis = resolveHueDisplayPolicy(
				makeInput({
					purpose: "analysis",
					zoom,
					wardOpacity: 0.82,
					wardOpacityManual: false,
				}),
			);
			expect(analysis.effectiveVisible.population).toBe(false);
			expect(analysis.wardFillOpacity).toBe(0);
			expect(analysis.selectionFillOpacity).toBe(0);
			expect(analysis.effectiveVisible.roads).toBe(false);
			expect(analysis.effectiveVisible.companies).toBe(true);
			expect(analysis.effectiveLayersCount).toEqual({ on: 4, total: 6 });

			const analysisWithPopulation = resolveHueDisplayPolicy(
				makeInput({
					purpose: "analysis",
					zoom,
					userLayerOverrides: { population: true },
					wardOpacity: 0.82,
					wardOpacityManual: false,
				}),
			);
			expect(analysisWithPopulation.effectiveVisible.population).toBe(true);
			expect(analysisWithPopulation.wardFillOpacity).toBe(
				VIETMAP_ANALYSIS_DEFAULT_POPULATION_OPACITY,
			);
			expect(analysisWithPopulation.selectionFillOpacity).toBe(0);
			expect(analysisWithPopulation.effectiveLayersCount).toEqual({
				on: 5,
				total: 6,
			});
		}

		// Sites gap analysis enables population in Analysis mode even without override
		const analysisSitesGap = resolveHueDisplayPolicy(
			makeInput({
				purpose: "analysis",
				fieldMode: "sites",
				gapActive: true,
				zoom: 12,
				wardOpacity: 0.82,
				wardOpacityManual: false,
			}),
		);
		expect(analysisSitesGap.effectiveVisible.population).toBe(true);
		expect(analysisSitesGap.wardFillOpacity).toBe(
			VIETMAP_ANALYSIS_DEFAULT_POPULATION_OPACITY,
		);
		expect(analysisSitesGap.selectionFillOpacity).toBe(0);
	});

	test("WardFilters opacityManual defaults to false via isWardOpacityManual without breaking initialWards", () => {
		expect(isWardOpacityManual(initialWards)).toBe(false);
		const manualZero: WardFilters = {
			...initialWards,
			opacity: 0,
			opacityManual: true,
		};
		expect(isWardOpacityManual(manualZero)).toBe(true);
		expect(manualZero.opacity).toBe(0);
	});
});

/* ------------------------------ Basemap × Purpose × Style × Zoom matrix */

describe("Basemap × Purpose × Style × Zoom matrix and legacy/study preservation", () => {
	test("non-VIETMAP basemaps (wemap, local) preserve exact legacy defaults across all purposes, styles, and zooms", () => {
		for (const activeBasemap of ["wemap", "local"] as const) {
			for (const purpose of VIETMAP_PURPOSES) {
				for (const style of MAP_DISPLAY_STYLES) {
					for (const zoom of [10, 12.5, 15.2, 17.5]) {
						const policy = resolveHueDisplayPolicy(
							makeInput({
								activeBasemap,
								purpose,
								style,
								zoom,
								wardOpacity: 0.82,
								wardOpacityManual: false,
							}),
						);
						expect(policy.policyActive).toBe(false);
						expect(policy.effectiveStyle).toBe(style);
						expect(policy.temporaryLightOverride).toBe(false);
						expect(policy.customInOriginal).toBe(false);
						expect(policy.effectiveVisible).toEqual(allLayersOn);
						expect(policy.effectiveLayersCount).toEqual({ on: 6, total: 6 });
						expect(policy.wardFillOpacity).toBe(0.82);
						expect(policy.selectionFillOpacity).toBe(0);
						expect(policy.selectionOutlineColor).toBe(
							LEGACY_SELECTION_OUTLINE_COLOR,
						);
						expect(policy.selectionOutlineWidth).toBe(
							LEGACY_SELECTION_OUTLINE_WIDTH,
						);
						expect(policy.showOsmRoads).toBe(true);
						expect(policy.showInternalRoadLabels).toBe(true);
						expect(policy.showHouseNumbers).toBe(true);
						expect(policy.showPois).toBe(true);
						expect(policy.showCompanies).toBe(true);
						expect(policy.wardHitLayerInteractive).toBe(true);
					}
				}
			}
		}
	});

	test("isStudyTab: true NEVER applies VIETMAP /hue overrides and preserves legacy 0.16 selection fill", () => {
		for (const activeBasemap of BASEMAP_SOURCES) {
			for (const purpose of VIETMAP_PURPOSES) {
				const policy = resolveHueDisplayPolicy(
					makeInput({
						activeBasemap,
						purpose,
						style: "dark",
						zoom: 15.2,
						isStudyTab: true,
					}),
				);
				expect(policy.policyActive).toBe(false);
				expect(policy.effectiveStyle).toBe("dark");
				expect(policy.temporaryLightOverride).toBe(false);
				expect(policy.effectiveVisible).toEqual(allLayersOn);
				expect(policy.wardFillOpacity).toBe(0.82);
				expect(policy.selectionFillOpacity).toBe(LEGACY_SELECTION_FILL_OPACITY);
				expect(policy.selectionOutlineColor).toBe(
					LEGACY_SELECTION_OUTLINE_COLOR,
				);
				expect(policy.selectionOutlineWidth).toBe(
					LEGACY_SELECTION_OUTLINE_WIDTH,
				);
			}
		}
	});

	test("requestedBasemap='vietmap' with activeBasemap='local' (fallback) does NOT apply VIETMAP policy", () => {
		const fallback = resolveHueDisplayPolicy(
			makeInput({
				activeBasemap: "local",
				requestedBasemap: "vietmap",
				purpose: "explore",
				zoom: 15.2,
			}),
		);
		expect(fallback.policyActive).toBe(false);
		expect(fallback.requestedBasemap).toBe("vietmap");
		expect(fallback.activeBasemap).toBe("local");
		expect(fallback.effectiveVisible).toEqual(allLayersOn);
	});

	test("VIETMAP Original mode turns all 6 layers OFF, forces light style, zeroes selection fill, and flags custom toggles", () => {
		for (const style of MAP_DISPLAY_STYLES) {
			const policy = resolveHueDisplayPolicy(
				makeInput({
					activeBasemap: "vietmap",
					purpose: "original",
					style,
					zoom: 15.2,
					hasSelectedFeature: true,
					selectedDataset: "wards",
				}),
			);
			expect(policy.policyActive).toBe(true);
			expect(policy.effectiveStyle).toBe("light");
			expect(policy.temporaryLightOverride).toBe(style !== "light");
			expect(policy.customInOriginal).toBe(false);
			expect(policy.effectiveLayersCount).toEqual({ on: 0, total: 6 });
			expect(policy.wardFillOpacity).toBe(0);
			expect(policy.selectionFillOpacity).toBe(0);
			expect(policy.showOsmRoads).toBe(false);
			expect(policy.showInternalRoadLabels).toBe(false);
			expect(policy.showHouseNumbers).toBe(false);
			expect(policy.showPois).toBe(false);
			expect(policy.showCompanies).toBe(false);
			expect(policy.rasterPaint).toEqual(NEUTRAL_RASTER_PAINT);
			expect(policy.wardHitLayerInteractive).toBe(true);
			expect(policy.hiddenReasons).toEqual({
				city: "mode-original",
				wards: "mode-original",
				roads: "mode-original",
				pois: "mode-original",
				population: "mode-original",
				companies: "mode-original",
			});
		}

		// User explicitly toggles POIs ON while in original mode
		const customized = resolveHueDisplayPolicy(
			makeInput({
				activeBasemap: "vietmap",
				purpose: "original",
				style: "dark",
				userLayerOverrides: { pois: true },
			}),
		);
		expect(customized.customInOriginal).toBe(true);
		expect(customized.effectiveVisible.pois).toBe(true);
		expect(customized.showPois).toBe(true);
		expect(customized.effectiveLayersCount).toEqual({ on: 1, total: 6 });
	});

	test("dataReady marks unloaded layers as data-loading and disables wardHitLayerInteractive only when wards data is absent", () => {
		const loading = resolveHueDisplayPolicy(
			makeInput({
				activeBasemap: "vietmap",
				purpose: "analysis",
				dataReady: { wards: false, companies: false },
			}),
		);
		expect(loading.wardHitLayerInteractive).toBe(false);
		expect(loading.hiddenReasons.wards).toBe("data-loading");
		expect(loading.hiddenReasons.companies).toBe("data-loading");
	});

	test("full Basemap × Purpose × Style matrix always returns consistent layer counts", () => {
		for (const activeBasemap of BASEMAP_SOURCES) {
			for (const purpose of VIETMAP_PURPOSES) {
				for (const style of MAP_DISPLAY_STYLES) {
					const policy = resolveHueDisplayPolicy(
						makeInput({ activeBasemap, purpose, style, zoom: 14 }),
					);
					const actualOn = Object.values(policy.effectiveVisible).filter(
						Boolean,
					).length;
					expect(policy.effectiveLayersCount.on).toBe(actualOn);
					expect(policy.effectiveLayersCount.total).toBe(6);
					expect(policy.wardFillOpacity).toBeGreaterThanOrEqual(0);
					expect(policy.wardFillOpacity).toBeLessThanOrEqual(1);
					expect(policy.selectionFillOpacity).toBeGreaterThanOrEqual(0);
					expect(policy.selectionFillOpacity).toBeLessThanOrEqual(1);
				}
			}
		}
	});
});

/* ------------------------------------------- Mode round-trip restoration */

describe("transitionVietmapPurpose round-trip restoration", () => {
	test("dark -> original (temporary light) -> restore exact dark style, overrides, and opacity", () => {
		const initial = createInitialVietmapModeState({
			purpose: "explore",
			style: "dark",
			userLayerOverrides: { population: true, companies: true },
			wardOpacity: 0.42,
			wardOpacityManual: true,
			extraLabelsEnabled: true,
		});

		const inOriginal = transitionVietmapPurpose(initial, "original");
		expect(inOriginal.purpose).toBe("original");
		expect(inOriginal.style).toBe("light");
		expect(inOriginal.userLayerOverrides).toEqual({});
		expect(inOriginal.returnFromOriginal?.purpose).toBe("explore");
		expect(inOriginal.returnFromOriginal?.snapshot.style).toBe("dark");

		const restored = exitVietmapOriginal(inOriginal);
		expect(restored.purpose).toBe("explore");
		expect(restored.style).toBe("dark");
		expect(restored.userLayerOverrides).toEqual({
			population: true,
			companies: true,
		});
		expect(restored.wardOpacity).toBe(0.42);
		expect(restored.wardOpacityManual).toBe(true);
		expect(restored.extraLabelsEnabled).toBe(true);
		expect(restored.returnFromOriginal).toBeNull();
	});

	test("minimal and 3d also survive original round-trip and direct jump to analysis without getting stuck in light", () => {
		for (const priorStyle of ["minimal", "3d"] as const) {
			const start = createInitialVietmapModeState({
				purpose: "explore",
				style: priorStyle,
			});
			const inOriginal = transitionVietmapPurpose(start, "original");
			expect(inOriginal.style).toBe("light");

			const back = transitionVietmapPurpose(inOriginal, "explore");
			expect(back.style).toBe(priorStyle);

			// Jumping from original directly to analysis restores priorStyle, not temporary light
			const toAnalysis = transitionVietmapPurpose(inOriginal, "analysis");
			expect(toAnalysis.purpose).toBe("analysis");
			expect(toAnalysis.style).toBe(priorStyle);
		}
	});

	test("explore -> analysis -> explore restores exact prior explore overrides, opacity (including real 0), and style", () => {
		const exploreStart = createInitialVietmapModeState({
			purpose: "explore",
			style: "light",
			userLayerOverrides: { population: true },
			wardOpacity: 0,
			wardOpacityManual: true,
			extraLabelsEnabled: false,
		});

		const inAnalysis = transitionVietmapPurpose(exploreStart, "analysis");
		expect(inAnalysis.purpose).toBe("analysis");
		expect(inAnalysis.style).toBe("light");
		expect(inAnalysis.userLayerOverrides).toEqual({});
		expect(inAnalysis.wardOpacity).toBe(
			VIETMAP_ANALYSIS_DEFAULT_POPULATION_OPACITY,
		);
		expect(inAnalysis.wardOpacityManual).toBe(false);

		// Customize analysis with 75% choropleth & dark style
		const editedAnalysis = {
			...inAnalysis,
			style: "dark" as const,
			userLayerOverrides: { roads: true },
			wardOpacity: 0.75,
			wardOpacityManual: true,
		};

		// Return to explore: exact explore state restored (real 0 manual opacity!)
		const backToExplore = transitionVietmapPurpose(editedAnalysis, "explore");
		expect(backToExplore.purpose).toBe("explore");
		expect(backToExplore.style).toBe("light");
		expect(backToExplore.userLayerOverrides).toEqual({ population: true });
		expect(backToExplore.wardOpacity).toBe(0);
		expect(backToExplore.wardOpacityManual).toBe(true);

		// Return to analysis again: exact analysis customizations restored!
		const backToAnalysis = transitionVietmapPurpose(backToExplore, "analysis");
		expect(backToAnalysis.purpose).toBe("analysis");
		expect(backToAnalysis.style).toBe("dark");
		expect(backToAnalysis.userLayerOverrides).toEqual({ roads: true });
		expect(backToAnalysis.wardOpacity).toBe(0.75);
		expect(backToAnalysis.wardOpacityManual).toBe(true);
	});
});

/* ---------------------------- Neutral raster paint reset in hueModeStyle */

describe("hueModeStyle neutral raster paint reset", () => {
	const rasterBase: HueBasemapStyle = {
		sources: {
			"vietmap-raster": {
				type: "raster",
				tiles: ["/api/hue/vietmap/raster/{z}/{x}/{y}.png"],
				tileSize: 256,
			},
		},
		layers: [
			{
				id: "vietmap-raster",
				type: "raster",
				source: "vietmap-raster",
				paint: { "raster-opacity": 1 },
			},
		],
	};

	const paintOf = (style: HueBasemapStyle) =>
		(style.layers[0] as { paint?: Record<string, unknown> }).paint;

	test("switching dark -> light and minimal -> light explicitly clears every raster paint override to NEUTRAL_RASTER_PAINT", () => {
		const dark = hueModeStyle(rasterBase, "dark");
		const backFromDark = hueModeStyle(dark, "light");
		expect(paintOf(backFromDark)).toEqual(NEUTRAL_RASTER_PAINT);

		const minimal = hueModeStyle(rasterBase, "minimal");
		const backFromMinimal = hueModeStyle(minimal, "light");
		expect(paintOf(backFromMinimal)).toEqual(NEUTRAL_RASTER_PAINT);

		// dark -> minimal never leaks dark's brightness-max; minimal -> dark never leaks minimal's brightness-min
		const darkToMinimal = hueModeStyle(dark, "minimal");
		expect(paintOf(darkToMinimal)?.["raster-brightness-max"]).toBe(1);
		expect(paintOf(darkToMinimal)?.["raster-brightness-min"]).toBe(0.12);

		const minimalToDark = hueModeStyle(minimal, "dark");
		expect(paintOf(minimalToDark)?.["raster-brightness-min"]).toBe(0);
		expect(paintOf(minimalToDark)?.["raster-brightness-max"]).toBe(0.45);
	});

	test("original mode and explicitNeutralRaster always apply NEUTRAL_RASTER_PAINT", () => {
		expect(paintOf(hueModeStyle(rasterBase, "original"))).toEqual(
			NEUTRAL_RASTER_PAINT,
		);
		expect(
			paintOf(
				hueModeStyle(rasterBase, "light", { explicitNeutralRaster: true }),
			),
		).toEqual(NEUTRAL_RASTER_PAINT);
	});

	test("loadVietmapBasemap initializes VIETMAP raster layers with NEUTRAL_RASTER_PAINT", async () => {
		const prevFetch = globalThis.fetch;
		globalThis.fetch = (async () =>
			Response.json({
				version: 8,
				sources: {
					"vietmap-raster": {
						type: "raster",
						tiles: ["/api/hue/vietmap/raster/{z}/{x}/{y}.png"],
						tileSize: 256,
						maxzoom: 18,
					},
				},
				layers: [
					{
						id: "vietmap-raster",
						type: "raster",
						source: "vietmap-raster",
						paint: { "raster-opacity": 1 },
					},
				],
			})) as unknown as typeof fetch;
		try {
			const loaded = await loadVietmapBasemap();
			expect(paintOf(loaded)).toEqual(NEUTRAL_RASTER_PAINT);
			expect(paintOf(hueModeStyle(loaded, "light"))).toEqual(
				NEUTRAL_RASTER_PAINT,
			);
		} finally {
			globalThis.fetch = prevFetch;
		}
	});
});

/* --------------------------------------------------- Session persistence */

describe("VIETMAP per-basemap × per-purpose session persistence", () => {
	test("saves, loads, updates, and selectively resets per-basemap × per-purpose preferences", () => {
		const storage = makeMemoryStorage();
		expect(loadVietmapSessionPrefs(storage)).toEqual({
			version: 1,
			byBasemap: {},
		});

		const exploreState = createInitialVietmapModeState({
			purpose: "explore",
			style: "light",
			userLayerOverrides: { population: true },
			wardOpacity: 0,
			wardOpacityManual: true,
		});
		const analysisState = transitionVietmapPurpose(exploreState, "analysis");
		const updated = updateBasemapSessionPrefs(
			loadVietmapSessionPrefs(storage),
			"vietmap",
			{
				...analysisState,
				wardOpacity: 0.68,
				wardOpacityManual: true,
			},
		);
		const withWemap = updateBasemapSessionPrefs(
			updated,
			"wemap",
			createInitialVietmapModeState({
				purpose: "explore",
				style: "dark",
				wardOpacity: 0.82,
				wardOpacityManual: false,
			}),
		);

		expect(saveVietmapSessionPrefs(withWemap, storage)).toBe(true);
		const loaded = loadVietmapSessionPrefs(storage);
		expect(loaded.byBasemap.vietmap?.purpose).toBe("analysis");
		expect(loaded.byBasemap.vietmap?.byPurpose?.explore?.wardOpacity).toBe(0);
		expect(
			loaded.byBasemap.vietmap?.byPurpose?.explore?.wardOpacityManual,
		).toBe(true);
		expect(loaded.byBasemap.vietmap?.byPurpose?.analysis?.wardOpacity).toBe(
			0.68,
		);
		expect(loaded.byBasemap.wemap?.style).toBe("dark");

		// Reset only vietmap/explore while keeping vietmap/analysis & wemap
		const afterPurposeReset = resetVietmapSessionPrefs({
			basemap: "vietmap",
			purpose: "explore",
			storage,
		});
		expect(
			afterPurposeReset.byBasemap.vietmap?.byPurpose?.explore,
		).toBeUndefined();
		expect(
			afterPurposeReset.byBasemap.vietmap?.byPurpose?.analysis?.wardOpacity,
		).toBe(0.68);
		expect(afterPurposeReset.byBasemap.wemap?.style).toBe("dark");

		// Reset entire vietmap entry while keeping wemap
		const afterBasemapReset = resetVietmapSessionPrefs({
			basemap: "vietmap",
			storage,
		});
		expect(afterBasemapReset.byBasemap.vietmap).toBeUndefined();
		expect(afterBasemapReset.byBasemap.wemap?.style).toBe("dark");

		// Global reset clears storage key completely
		const afterGlobalReset = resetVietmapSessionPrefs({ storage });
		expect(afterGlobalReset).toEqual({ version: 1, byBasemap: {} });
		expect(storage.data.has(VIETMAP_SESSION_STORAGE_KEY)).toBe(false);
	});

	test("gracefully handles SSR (null storage), corrupted JSON, and throwing storage", () => {
		expect(loadVietmapSessionPrefs(null)).toEqual({
			version: 1,
			byBasemap: {},
		});
		expect(saveVietmapSessionPrefs({ version: 1, byBasemap: {} }, null)).toBe(
			false,
		);
		expect(resetVietmapSessionPrefs({ storage: null })).toEqual({
			version: 1,
			byBasemap: {},
		});

		const corrupt = makeMemoryStorage();
		corrupt.setItem(VIETMAP_SESSION_STORAGE_KEY, "{not-valid-json");
		expect(loadVietmapSessionPrefs(corrupt)).toEqual({
			version: 1,
			byBasemap: {},
		});

		const throwing: VietmapSessionStorageLike = {
			getItem() {
				throw new Error("SecurityError");
			},
			setItem() {
				throw new Error("QuotaExceededError");
			},
			removeItem() {
				throw new Error("SecurityError");
			},
		};
		expect(loadVietmapSessionPrefs(throwing)).toEqual({
			version: 1,
			byBasemap: {},
		});
		expect(
			saveVietmapSessionPrefs({ version: 1, byBasemap: {} }, throwing),
		).toBe(false);
		expect(resetVietmapSessionPrefs({ storage: throwing })).toEqual({
			version: 1,
			byBasemap: {},
		});
	});
});
