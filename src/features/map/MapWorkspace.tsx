"use client";

import type { FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MessageKey } from "../../lib/i18n";
import { indicatorLabel, unitLabel } from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import { markClientJourneyStage } from "../../lib/journey-client";
import { applyOwnedParams } from "../../lib/owned-url-params";
import {
	loadStoredCustomerRecords,
	SEED_CUSTOMER_RECORDS,
} from "../customer-research/data";
import type { CustomerResearchRecord } from "../customer-research/types";
import type { Geography, Profile } from "../geography/types";
import type { RegionIds } from "../regions/RegionPanel";
import { GeoSearch } from "../search/GeoSearch";
import { ShortlistButton } from "../shortlist/ShortlistButton";
import { ShortlistTray } from "../shortlist/ShortlistTray";
import { readShortlist } from "../shortlist/store";
import { AdminBreadcrumbBar } from "./AdminBreadcrumbBar";
import {
	buildCustomerNeedsOverlayGeoJson,
	type CustomerNeedsFeatureProperties,
} from "./customer-needs-overlay";
import { buildEcommerceAndWhitespaceLayers } from "./ecommerce-layers";
import { readFilterInputs, summarizeLayerValues } from "./filters";
import { scheduleWhenIdle } from "./idle-scheduler";
import { LayerControls, LayerLegend } from "./LayerControls";
import {
	familyLeadColors,
	familyOrder,
	filterInfrastructureByKinds,
	type IndicatorFamily,
	type InfrastructureKind,
	layerFamily,
	type MapLayers,
	type ProvinceInfrastructureItem,
} from "./layers";
import {
	evaluateResearchCriteria,
	locateRetailPilot,
	type ResearchCriterion,
	type RetailPoint,
	retailPointsGeoJson,
} from "./map-research";
import { type FocusedMicroLocation, ProvinceMap } from "./ProvinceMap";
import {
	getProvinceMicroLocations,
	type MicroLocationCategory,
	toProvinceMicroLocationGeoJson,
	toProvinceRoadNetworkGeoJson,
	toProvinceZoneFootprintsGeoJson,
} from "./province-detail-locations";
import type { ProvinceDistrictProfile } from "./province-districts";
import {
	type CatchmentCenter,
	catchmentRadii,
	type ProvinceProximityMatch,
	toCatchmentRingsGeoJson,
} from "./proximity";
import { resolveLayerForYear, type TimeSeriesYear } from "./time-series";
import { TimeSeriesSlider } from "./TimeSeriesSlider";
import {
	BOUNDARIES_LAYER,
	MAP_OWNED_PARAMS,
	mapStateQuery,
	readMapState,
	readRegionIds,
	regionQueryParams,
} from "./url-state";
import {
	buildWardChoroplethGeoJson,
	type WardChoroplethMetric,
} from "./ward-choropleth";

const RegionPanel = dynamic(() =>
	import("../regions/RegionPanel").then((mod) => mod.RegionPanel),
);
const RetailPilotPanel = dynamic(() =>
	import("./RetailPilotPanel").then((mod) => mod.RetailPilotPanel),
);
const ProvinceTrend = dynamic(() =>
	import("./ProvinceTrend").then((mod) => mod.ProvinceTrend),
);
const RoadConnectivity = dynamic(() =>
	import("./RoadConnectivity").then((mod) => mod.RoadConnectivity),
);
const GeoProfilePanel = dynamic(() =>
	import("../profile/GeoProfilePanel").then((mod) => mod.GeoProfilePanel),
);
const ResearchFilters = dynamic(() =>
	import("./ResearchFilters").then((mod) => mod.ResearchFilters),
);

type Coverage = {
	total: number;
	pointOnly: number;
	boundaryReady: number;
	publicBoundaryAvailable: boolean;
};

type Props = {
	coverage: Coverage;
	provinces: Geography[];
};

export function MapWorkspace({ coverage, provinces }: Props) {
	const { t, locale, formatNumber } = useI18n();
	const [profile, setProfile] = useState<Profile | null>(null);
	const [requestedPlace, setRequestedPlace] = useState("");
	const [hoveredId, setHoveredId] = useState<string | null>(null);
	const [shortlistIds, setShortlistIds] = useState<string[]>([]);
	const [profileError, setProfileError] = useState(false);
	const [layers, setLayers] = useState<MapLayers | null>(null);
	const [layerError, setLayerError] = useState(false);
	const [layerId, setLayerId] = useState("");
	const [showAirports, setShowAirports] = useState(false);
	const [extraKinds, setExtraKinds] = useState<InfrastructureKind[]>([]);
	const toggleExtraKind = useCallback((kind: InfrastructureKind) => {
		setExtraKinds((current) =>
			current.includes(kind)
				? current.filter((item) => item !== kind)
				: [...current, kind],
		);
	}, []);
	const [filterMin, setFilterMin] = useState("");
	const [filterMax, setFilterMax] = useState("");
	const [researchCriteria, setResearchCriteria] = useState<ResearchCriterion[]>(
		[],
	);
	const [showRetail, setShowRetail] = useState(false);
	const [focusedRetail, setFocusedRetail] = useState<RetailPoint | null>(null);
	const [proximityKind, setProximityKind] = useState<"" | InfrastructureKind>(
		"",
	);
	const [proximityKm, setProximityKm] = useState("100");
	const [proximityResult, setProximityResult] = useState<{
		matchedProvinceIds: string[];
		matchedCount: number;
		totalProvinces: number;
		provinces: ProvinceProximityMatch[];
	} | null>(null);
	const [microCategoryFilter, setMicroCategoryFilter] = useState<
		"all" | MicroLocationCategory
	>("all");
	const [focusedLocation, setFocusedLocation] =
		useState<FocusedMicroLocation | null>(null);
	const [detailExpanded, setDetailExpanded] = useState(false);
	const [district, setDistrict] = useState<ProvinceDistrictProfile | null>(
		null,
	);
	const [provinceDistricts, setProvinceDistricts] = useState<
		ProvinceDistrictProfile[]
	>([]);
	const [districtsLoading, setDistrictsLoading] = useState(false);
	const [selectedYear, setSelectedYear] = useState<TimeSeriesYear>(2025);
	const [isPlayingTimeline, setIsPlayingTimeline] = useState(false);
	const [showCustomerNeeds, setShowCustomerNeeds] = useState(false);
	const [advancedOpen, setAdvancedOpen] = useState(false);
	const [customerResearchRecords, setCustomerResearchRecords] = useState<
		CustomerResearchRecord[] | null
	>(null);
	const [wardMetric, setWardMetric] = useState<WardChoroplethMetric>("off");
	const [communeBoundaries, setCommuneBoundaries] = useState<{
		provinceId: string;
		data: Record<string, Polygon | MultiPolygon>;
	} | null>(null);
	const [regionMode, setRegionMode] = useState(false);
	const [pickedSite, setPickedSite] = useState<FocusedMicroLocation | null>(
		null,
	);
	const [radius, setRadius] = useState(0);
	const location = focusedLocation ?? pickedSite;
	const longitude =
		location?.longitude ??
		(district?.scope === "advisory" ? district.longitude : null);
	const latitude =
		location?.latitude ??
		(district?.scope === "advisory" ? district.latitude : null);
	const center = useMemo<CatchmentCenter | null>(
		() =>
			!regionMode && longitude !== null && latitude !== null
				? [longitude, latitude]
				: null,
		[regionMode, longitude, latitude],
	);
	useEffect(() => {
		if (!profile?.id) {
			setProvinceDistricts([]);
			setDistrictsLoading(false);
			return;
		}
		const controller = new AbortController();
		setDistrictsLoading(true);
		fetch(`/api/geographies/${profile.id}/districts`, {
			signal: controller.signal,
		})
			.then((res) => res.json())
			.then((body) => {
				if (!controller.signal.aborted) {
					setProvinceDistricts(Array.isArray(body?.data) ? body.data : []);
					setDistrictsLoading(false);
				}
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setDistrictsLoading(false);
				}
			});
		return () => controller.abort();
	}, [profile?.id]);

	useEffect(() => {
		if (!showCustomerNeeds) return;
		const controller = new AbortController();
		const loadNeeds = () => {
			const local = loadStoredCustomerRecords();
			void fetch("/api/customer-research/surveys", {
				signal: controller.signal,
			})
				.then(async (res) => {
					const body = res.ok
						? ((await res.json()) as {
								data?: { records?: CustomerResearchRecord[] };
							})
						: null;
					const db = body?.data?.records ?? [];
					const merged = new Map<string, CustomerResearchRecord>();
					for (const item of SEED_CUSTOMER_RECORDS) merged.set(item.id, item);
					for (const item of db) merged.set(item.id, item);
					for (const item of local) merged.set(item.id, item);
					if (!controller.signal.aborted) {
						setCustomerResearchRecords(Array.from(merged.values()));
					}
				})
				.catch(() => {
					if (!controller.signal.aborted) {
						setCustomerResearchRecords([...SEED_CUSTOMER_RECORDS, ...local]);
					}
				});
		};
		loadNeeds();
		window.addEventListener("focus", loadNeeds);
		window.addEventListener("storage", loadNeeds);
		return () => {
			controller.abort();
			window.removeEventListener("focus", loadNeeds);
			window.removeEventListener("storage", loadNeeds);
		};
	}, [showCustomerNeeds]);

	useEffect(() => {
		if (!profile?.id || wardMetric === "off") return;
		if (communeBoundaries?.provinceId === profile.id) return;
		const controller = new AbortController();
		const pid = profile.id;
		void fetch(
			`/api/geographies/${encodeURIComponent(pid)}/districts?boundaries=1`,
			{ signal: controller.signal },
		)
			.then(async (res) => {
				if (!res.ok) return;
				const body = (await res.json()) as {
					boundaries?: Record<string, Polygon | MultiPolygon>;
				};
				if (!controller.signal.aborted && body.boundaries) {
					setCommuneBoundaries({ provinceId: pid, data: body.boundaries });
				}
			})
			.catch(() => {});
		return () => controller.abort();
	}, [profile?.id, wardMetric, communeBoundaries?.provinceId]);

	useEffect(() => {
		if (!isPlayingTimeline) return;
		if (
			typeof window !== "undefined" &&
			window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
		) {
			setIsPlayingTimeline(false);
			return;
		}
		const timer = setInterval(() => {
			setSelectedYear((prev) =>
				prev === 2022
					? 2023
					: prev === 2023
						? 2024
						: prev === 2024
							? 2025
							: 2022,
			);
		}, 1100);
		return () => clearInterval(timer);
	}, [isPlayingTimeline]);
	const catchment = useMemo(
		() =>
			toCatchmentRingsGeoJson(
				center,
				catchmentRadii.filter((km) => km <= radius),
			),
		[center, radius],
	);
	const [activeRegion, setActiveRegion] = useState(0);
	const [regions, setRegions] = useState<RegionIds>([[], []]);
	const toggleRegion = useCallback(
		(id: string) => {
			setRegions((current) => {
				const next: RegionIds = [
					current[0].filter((item) => item !== id),
					current[1].filter((item) => item !== id),
				];
				if (!current[activeRegion].includes(id)) {
					if (next[activeRegion].length >= 10) return current;
					next[activeRegion].push(id);
				}
				return next;
			});
		},
		[activeRegion],
	);
	const pending = useRef<AbortController | null>(null);
	const profileSection = useRef<HTMLElement>(null);
	const profileTrigger = useRef<HTMLButtonElement | null>(null);
	useEffect(() => () => pending.current?.abort(), []);
	useEffect(() => {
		if (requestedPlace || !profileTrigger.current) return;
		if (document.activeElement === profileTrigger.current)
			profileSection.current?.focus();
		profileTrigger.current = null;
	}, [requestedPlace]);

	useEffect(() => {
		const syncShortlist = () => {
			try {
				setShortlistIds(
					readShortlist(localStorage.getItem("investor-shortlist")),
				);
			} catch {
				setShortlistIds([]);
			}
		};
		syncShortlist();
		window.addEventListener("investor-shortlist-change", syncShortlist);
		window.addEventListener("storage", syncShortlist);
		return () => {
			window.removeEventListener("investor-shortlist-change", syncShortlist);
			window.removeEventListener("storage", syncShortlist);
		};
	}, []);

	useEffect(() => {
		const request = new AbortController();
		const cancelIdle = scheduleWhenIdle(() => {
			void fetch("/api/map/layers", { signal: request.signal })
				.then(async (response) => {
					if (!response.ok) throw new Error("Layer request failed");
					const result: { data: MapLayers } = await response.json();
					if (!request.signal.aborted) {
						setLayers(result.data);
						markClientJourneyStage("map");
					}
				})
				.catch(() => {
					if (!request.signal.aborted) setLayerError(true);
				});
		});
		return () => {
			cancelIdle();
			request.abort();
		};
	}, []);

	const openProfile = useCallback((id: string) => {
		setDistrict(null);
		setFocusedLocation(null);
		setFocusedRetail(null);
		setPickedSite(null);
		pending.current?.abort();
		const request = new AbortController();
		pending.current = request;
		setRequestedPlace(id);
		setProfileError(false);
		void fetch(`/api/geographies/${encodeURIComponent(id)}`, {
			signal: request.signal,
		})
			.then(async (response) => {
				if (!response.ok) throw new Error("Profile request failed");
				const result: { data: Profile } = await response.json();
				if (!request.signal.aborted) setProfile(result.data);
			})
			.catch(() => {
				if (!request.signal.aborted) setProfileError(true);
			})
			.finally(() => {
				if (!request.signal.aborted) setRequestedPlace("");
			});
	}, []);

	const selectSearchResult = useCallback((result: Profile) => {
		pending.current?.abort();
		setFocusedRetail(null);
		setRequestedPlace("");
		setProfileError(false);
		setProfile(result);
	}, []);

	const [restored, setRestored] = useState(false);
	useEffect(() => {
		const restore = () => {
			const state = readMapState(window.location.search);
			const sharedRegions = readRegionIds(window.location.search);
			setLayerId(state.layer);
			setShowAirports(state.airports);
			setResearchCriteria(state.criteria ?? []);
			setShowRetail(state.retail ?? false);
			setFocusedRetail(null);
			setFilterMin(state.filter.min === null ? "" : String(state.filter.min));
			setFilterMax(state.filter.max === null ? "" : String(state.filter.max));
			if (sharedRegions[0].length > 0 || sharedRegions[1].length > 0) {
				setRegions(sharedRegions);
				setRegionMode(true);
			} else {
				setRegions([[], []]);
			}
			setProfile(null);
			setProfileError(false);
			if (state.province) openProfile(state.province);
			else {
				pending.current?.abort();
				setRequestedPlace("");
			}
			setRestored(true);
		};
		restore();
		window.addEventListener("popstate", restore);
		return () => window.removeEventListener("popstate", restore);
	}, [openProfile]);

	const mergedLayers = useMemo<MapLayers | null>(() => {
		if (!layers) return null;
		const derived = buildEcommerceAndWhitespaceLayers({
			baseLayers: layers.indicators,
			provinces,
			infrastructure: layers.infrastructure,
		});
		if (derived.length === 0) return layers;
		return {
			...layers,
			indicators: [...layers.indicators, ...derived],
		};
	}, [layers, provinces]);

	const selectedProvince =
		profile?.level === "province"
			? profile.id
			: profile?.level === "commune"
				? profile.parentId
				: null;
	const activeLayer =
		layerId && layerId !== BOUNDARIES_LAYER
			? (mergedLayers?.indicators.find((layer) => layer.id === layerId) ?? null)
			: null;
	const baseDisplayLayer = useMemo(() => {
		if (layerId === BOUNDARIES_LAYER) return null;
		if (activeLayer) return activeLayer;
		return (
			mergedLayers?.indicators.find((item) => item.indicator === "POP_AVG") ??
			mergedLayers?.indicators[0] ??
			null
		);
	}, [activeLayer, layerId, mergedLayers]);
	const timeSliced = useMemo(
		() =>
			baseDisplayLayer
				? resolveLayerForYear(
						mergedLayers?.indicators ?? [],
						baseDisplayLayer,
						selectedYear,
					)
				: null,
		[baseDisplayLayer, mergedLayers?.indicators, selectedYear],
	);
	const displayLayer = timeSliced?.layer ?? baseDisplayLayer;

	useEffect(() => {
		if (!baseDisplayLayer && isPlayingTimeline) {
			setIsPlayingTimeline(false);
		}
	}, [baseDisplayLayer, isPlayingTimeline]);

	const customerNeedsGeoJson = useMemo<FeatureCollection<
		Point,
		CustomerNeedsFeatureProperties
	> | null>(() => {
		if (!showCustomerNeeds || !customerResearchRecords) return null;
		return buildCustomerNeedsOverlayGeoJson(customerResearchRecords, provinces);
	}, [showCustomerNeeds, customerResearchRecords, provinces]);

	const wardChoroplethGeoJson = useMemo(() => {
		if (
			!profile ||
			regionMode ||
			wardMetric === "off" ||
			provinceDistricts.length === 0
		) {
			return null;
		}
		const boundaries =
			communeBoundaries?.provinceId === profile.id
				? communeBoundaries.data
				: undefined;
		const densityLayer = layers?.indicators.find(
			(item) => item.indicator === "POP_DENSITY",
		);
		const urbanLayer = layers?.indicators.find(
			(item) => item.indicator === "URBANIZATION_RATE",
		);
		const baseline = {
			density: densityLayer?.values[profile.id] ?? null,
			urbanization: urbanLayer?.values[profile.id] ?? null,
			centerLat: profile.latitude,
			centerLng: profile.longitude,
		};
		return buildWardChoroplethGeoJson(
			provinceDistricts,
			wardMetric,
			boundaries,
			baseline,
		);
	}, [
		profile,
		regionMode,
		wardMetric,
		provinceDistricts,
		communeBoundaries,
		layers?.indicators,
	]);

	const activeFamily: IndicatorFamily | null = displayLayer
		? layerFamily(displayLayer.indicator)
		: null;

	const province =
		selectedProvince && profile
			? {
					id: selectedProvince,
					name:
						profile.level === "province"
							? profile.displayName
							: (profile.parentName ?? t("common.vietnam")),
				}
			: null;
	useEffect(() => {
		const km = Number(proximityKm);
		if (!proximityKind || !Number.isFinite(km) || km < 1 || km > 1500) {
			setProximityResult(null);
			return;
		}
		const controller = new AbortController();
		const params = new URLSearchParams({
			kind: proximityKind,
			maxKm: String(Math.round(km)),
		});
		void fetch(`/api/map/proximity?${params}`, { signal: controller.signal })
			.then(async (response) => {
				if (!response.ok) throw new Error("Proximity query failed");
				const body: {
					data: {
						matchedProvinceIds: string[];
						provinces: ProvinceProximityMatch[];
					};
					meta: { matchedCount: number; totalProvinces: number };
				} = await response.json();
				if (!controller.signal.aborted) {
					setProximityResult({
						matchedProvinceIds: body.data.matchedProvinceIds,
						provinces: body.data.provinces,
						matchedCount: body.meta.matchedCount,
						totalProvinces: body.meta.totalProvinces,
					});
				}
			})
			.catch(() => {
				if (!controller.signal.aborted) setProximityResult(null);
			});
		return () => controller.abort();
	}, [proximityKind, proximityKm]);

	const filterInputs = readFilterInputs(filterMin, filterMax);
	const filterReady = !filterInputs.invalid && !filterInputs.inverted;
	const filterSummary = useMemo(
		() =>
			displayLayer
				? summarizeLayerValues(
						displayLayer.values,
						readFilterInputs(filterMin, filterMax).filter,
					)
				: null,
		[displayLayer, filterMin, filterMax],
	);
	const research = useMemo(() => {
		if (!mergedLayers) return null;
		const criteria =
			baseDisplayLayer && filterReady
				? [
						{ layerId: baseDisplayLayer.id, min: filterMin, max: filterMax },
						...researchCriteria,
					]
				: researchCriteria;
		return evaluateResearchCriteria(
			provinces.map((item) => item.id),
			mergedLayers.indicators,
			criteria,
		);
	}, [
		mergedLayers,
		provinces,
		baseDisplayLayer,
		filterReady,
		filterMin,
		filterMax,
		researchCriteria,
	]);
	const layerMatchIds = research?.matchedIds ?? null;
	const matchIds = useMemo(() => {
		const proxIds = proximityResult?.matchedProvinceIds ?? null;
		if (layerMatchIds && proxIds) {
			const proxSet = new Set(proxIds);
			return layerMatchIds.filter((id) => proxSet.has(id));
		}
		return layerMatchIds ?? proxIds;
	}, [layerMatchIds, proximityResult]);

	useEffect(() => {
		if (!restored) return;
		const inputs = readFilterInputs(filterMin, filterMax);
		const validFilter =
			inputs.invalid || inputs.inverted
				? { min: null, max: null }
				: inputs.filter;
		const hasFilterBound = validFilter.min !== null || validFilter.max !== null;
		const urlLayer =
			layerId || (hasFilterBound && displayLayer ? displayLayer.id : "");
		const query = mapStateQuery({
			layer: urlLayer,
			province: requestedPlace || selectedProvince || "",
			filter: validFilter,
			airports: showAirports,
			criteria: researchCriteria,
			retail: showRetail,
		});
		const url = new URL(window.location.href);
		const next = new URLSearchParams(query);
		const { regionA, regionB } = regionQueryParams(regions);
		if (regionA !== null) next.set("regionA", regionA);
		if (regionB !== null) next.set("regionB", regionB);
		applyOwnedParams(url, MAP_OWNED_PARAMS, next);
		if (url.href !== window.location.href)
			window.history.replaceState(window.history.state, "", url);
	}, [
		restored,
		layerId,
		displayLayer,
		requestedPlace,
		selectedProvince,
		filterMin,
		filterMax,
		showAirports,
		regions,
		researchCriteria,
		showRetail,
	]);

	const matches = useMemo(
		() => (matchIds === null ? null : new Set(matchIds)),
		[matchIds],
	);
	const shownProvinces = useMemo(
		() =>
			matches ? provinces.filter((item) => matches.has(item.id)) : provinces,
		[matches, provinces],
	);
	const retailPoints = useMemo(
		() =>
			showRetail
				? locateRetailPilot(provinces).filter(
						(point) => !matches || matches.has(point.geoId),
					)
				: [],
		[provinces, matches, showRetail],
	);
	const visibleRetail = useMemo(
		() => (showRetail ? retailPointsGeoJson(retailPoints) : null),
		[showRetail, retailPoints],
	);
	const retailFocus =
		focusedRetail && retailPoints.some((point) => point.id === focusedRetail.id)
			? focusedRetail
			: null;
	const selectRetailPoint = useCallback(
		(id: string) => {
			const point = retailPoints.find((item) => item.id === id);
			if (!point) return;
			setRegionMode(false);
			setDistrict(null);
			setFocusedLocation(null);
			setPickedSite(null);
			if (selectedProvince !== point.geoId) openProfile(point.geoId);
			else if (requestedPlace && requestedPlace !== point.geoId) {
				pending.current?.abort();
				setRequestedPlace("");
			}
			setFocusedRetail({ ...point });
		},
		[retailPoints, selectedProvince, requestedPlace, openProfile],
	);

	const selectLayer = useCallback((id: string) => {
		setLayerId(id);
		setFilterMin("");
		setFilterMax("");
	}, []);
	const selectFamily = useCallback(
		(family: IndicatorFamily) => {
			if (!mergedLayers) return;
			const match = mergedLayers.indicators.find(
				(item) => layerFamily(item.indicator) === family,
			);
			if (match) {
				setLayerId(match.id);
				setFilterMin("");
				setFilterMax("");
			}
		},
		[mergedLayers],
	);
	const changeFilter = useCallback((min: string, max: string) => {
		setFilterMin(min);
		setFilterMax(max);
	}, []);
	const clearFilter = useCallback(() => {
		setFilterMin("");
		setFilterMax("");
	}, []);

	const activeInfraKinds = useMemo<InfrastructureKind[]>(
		() => (showAirports ? ["airport", ...extraKinds] : extraKinds),
		[showAirports, extraKinds],
	);
	const visibleInfrastructure = useMemo(
		() =>
			filterInfrastructureByKinds(
				layers?.infrastructure ?? null,
				activeInfraKinds,
			),
		[layers, activeInfraKinds],
	);
	const provinceInfrastructure = useMemo<ProvinceInfrastructureItem[]>(
		() =>
			selectedProvince && layers?.infrastructure
				? layers.infrastructure.points.features
						.filter((feature) => feature.properties.geoId === selectedProvince)
						.map((feature) => ({
							...feature.properties,
							longitude: feature.geometry.coordinates[0],
							latitude: feature.geometry.coordinates[1],
						}))
				: [],
		[layers, selectedProvince],
	);
	const provinceMicroData = useMemo(() => {
		if (!profile || regionMode) return null;
		const allLocations = getProvinceMicroLocations(
			profile,
			provinceInfrastructure,
		);
		const filtered = district
			? allLocations.filter((item) =>
					district.linkedMicroLocationIds.includes(item.id),
				)
			: microCategoryFilter === "all"
				? allLocations
				: allLocations.filter((item) => item.category === microCategoryFilter);
		return {
			points: toProvinceMicroLocationGeoJson(filtered, locale),
			zones: toProvinceZoneFootprintsGeoJson(filtered, locale),
			roads: toProvinceRoadNetworkGeoJson(profile, filtered, locale),
		};
	}, [
		profile,
		regionMode,
		provinceInfrastructure,
		microCategoryFilter,
		district,
		locale,
	]);

	const resetProvinceSelection = useCallback(() => {
		pending.current?.abort();
		setProfile(null);
		setRequestedPlace("");
		setFocusedLocation(null);
		setFocusedRetail(null);
		setPickedSite(null);
		setDistrict(null);
		setDetailExpanded(false);
	}, []);

	const regionIds = useMemo(
		() => (regionMode ? regions.flat() : []),
		[regionMode, regions],
	);

	const maxLayerValue = useMemo(() => {
		if (!displayLayer) return 0;
		return Object.values(displayLayer.values).reduce<number>(
			(max, val) => (typeof val === "number" && val > max ? val : max),
			0,
		);
	}, [displayLayer]);

	const coveredCount = displayLayer
		? Object.values(displayLayer.values).filter((value) => value != null).length
		: 0;

	return (
		<section
			className={`workspace database-map-workspace${detailExpanded && profile ? " detail-expanded" : ""}`}
			aria-label={t("map.workspace")}
		>
			<div className="stage-head">
				<h2 className="stage-indicator-title overprint-transition">
					{displayLayer
						? `${indicatorLabel(locale, displayLayer.indicator, displayLayer.label)}, ${displayLayer.period}`
						: t("layers.boundaries")}
				</h2>
				<div className="stage-sub">
					{displayLayer && (
						<span>
							{unitLabel(locale, displayLayer.unit)} ·{" "}
							{t("layers.covered", { count: coveredCount })} ·{" "}
						</span>
					)}
					<aside
						className="stage-coverage-aside"
						aria-label={t("map.coverageAria")}
					>
						{coverage.publicBoundaryAvailable
							? t("map.coverage", {
									ready: coverage.boundaryReady,
									total: coverage.total,
								})
							: t("map.coverageNone")}
					</aside>
				</div>
			</div>

			{/* Search and the trail it answers to share one place column. */}
			<div className="workspace-search">
				<GeoSearch
					onSelect={selectSearchResult}
					action={
						<button
							type="button"
							className="btn btn-secondary btn-sm workspace-compare"
							onClick={() => setRegionMode((value) => !value)}
							aria-expanded={regionMode}
						>
							{t(regionMode ? "region.close" : "region.details")}
						</button>
					}
				/>
				<AdminBreadcrumbBar
					profile={profile}
					district={district}
					districts={provinceDistricts}
					districtsLoading={districtsLoading}
					totalProvinces={coverage.total}
					onResetCountry={resetProvinceSelection}
					onResetDistrict={() => setDistrict(null)}
					onSelectDistrict={(item) => {
						setFocusedRetail(null);
						setFocusedLocation(null);
						setPickedSite(null);
						setDistrict(item);
					}}
				/>
			</div>

			<div className="map-toolbar">
				<div className="map-toolbar-group map-toolbar-family">
					<div
						className="family-switch"
						role="group"
						aria-label={t("layers.familyAria")}
					>
						{familyOrder.map((family) => {
							const active = activeFamily === family;
							const available =
								mergedLayers?.indicators.some(
									(item) => layerFamily(item.indicator) === family,
								) ?? true;
							return (
								<button
									key={family}
									type="button"
									className="family-switch-btn"
									aria-pressed={active}
									disabled={!available}
									onClick={() => selectFamily(family)}
								>
									<span
										className="family-swatch"
										style={{ backgroundColor: familyLeadColors[family] }}
										aria-hidden="true"
									/>
									<span>{t(`layers.family.${family}` as MessageKey)}</span>
								</button>
							);
						})}
					</div>
					<button
						type="button"
						className="map-advanced-toggle"
						aria-expanded={advancedOpen}
						aria-controls="map-advanced-tools"
						title={locale === "vi" ? "Năm và lớp phụ" : "Year and extra layers"}
						onClick={() => setAdvancedOpen((value) => !value)}
					>
						{locale === "vi" ? "Năm và lớp" : "Year and layers"}
						<svg
							aria-hidden="true"
							width="12"
							height="12"
							viewBox="0 0 12 12"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.6"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<path
								d={
									advancedOpen ? "M2.5 7.5 6 4l3.5 3.5" : "M2.5 4.5 6 8l3.5-3.5"
								}
							/>
						</svg>
					</button>
				</div>
				<div
					id="map-advanced-tools"
					className="map-advanced"
					data-open={advancedOpen}
				>
					<div className="map-toolbar-group map-toolbar-layers">
						<button
							type="button"
							className={`overlay-toggle-btn${showCustomerNeeds ? " is-active" : ""}`}
							aria-pressed={showCustomerNeeds}
							title={
								locale === "vi"
									? "Lớp Nhu cầu khách hàng (Unmet Needs & WTP)"
									: "Customer Needs Overlay (Unmet Needs & WTP)"
							}
							aria-label={
								locale === "vi"
									? "Lớp Nhu cầu khách hàng (Unmet Needs & WTP)"
									: "Customer Needs Overlay (Unmet Needs & WTP)"
							}
							onClick={() => setShowCustomerNeeds((v) => !v)}
						>
							{locale === "vi" ? "Nhu cầu khách hàng" : "Customer needs"}
						</button>
						{profile && !regionMode && (
							<label className="ward-metric-control">
								<span>
									{locale === "vi" ? "Tô màu Phường/Xã" : "Ward colouring"}
								</span>
								<select
									value={wardMetric}
									onChange={(e) =>
										setWardMetric(e.target.value as WardChoroplethMetric)
									}
								>
									<option value="off">{locale === "vi" ? "Tắt" : "Off"}</option>
									<option value="density">
										{locale === "vi" ? "Mật độ dân số" : "Population density"}
									</option>
									<option value="urbanization">
										{locale === "vi" ? "Tỷ lệ đô thị hóa" : "Urbanization rate"}
									</option>
									<option value="purchasingPower">
										{locale === "vi" ? "Sức mua tiêu dùng" : "Purchasing power"}
									</option>
								</select>
							</label>
						)}
					</div>
					{displayLayer && (
						<div className="map-toolbar-group map-toolbar-timeline">
							<TimeSeriesSlider
								selectedYear={selectedYear}
								onChangeYear={(yr) => {
									setIsPlayingTimeline(false);
									setSelectedYear(yr);
								}}
								playing={isPlayingTimeline}
								onTogglePlay={() => setIsPlayingTimeline((v) => !v)}
								resolved={timeSliced}
								locale={locale}
								disabled={!displayLayer}
							/>
						</div>
					)}
				</div>
			</div>

			<div className="map-stage-body">
				<div className="map-stage database-map-stage">
					<ProvinceMap
						selectedId={regionMode ? null : selectedProvince}
						hoveredId={hoveredId}
						shortlistIds={shortlistIds}
						regionIds={regionIds}
						onSelect={regionMode ? toggleRegion : openProfile}
						layer={displayLayer}
						matchIds={matchIds}
						infrastructure={visibleInfrastructure}
						retailPoints={visibleRetail}
						focusedRetailPoint={retailFocus}
						onRetailSelect={selectRetailPoint}
						microLocations={provinceMicroData?.points ?? null}
						zoneFootprints={provinceMicroData?.zones ?? null}
						roadNetwork={provinceMicroData?.roads ?? null}
						focusedLocation={focusedLocation}
						catchment={catchment}
						onSiteSelect={(site) => {
							setFocusedRetail(null);
							setFocusedLocation(null);
							setPickedSite(site);
						}}
						district={regionMode ? null : district}
						onResetProvince={resetProvinceSelection}
						customerNeeds={customerNeedsGeoJson}
						wardChoropleth={wardChoroplethGeoJson}
						onSelectDistrictById={(districtId) => {
							const found = provinceDistricts.find((d) => d.id === districtId);
							if (found) {
								setFocusedRetail(null);
								setFocusedLocation(null);
								setPickedSite(null);
								setDistrict(found);
							}
						}}
					/>
				</div>
				<div className="stage-legend-column">
					{(displayLayer || layers) && (
						<LayerLegend
							layer={displayLayer}
							province={province}
							provinceCount={coverage.total}
						/>
					)}
				</div>
			</div>

			<div className="stage-controls-slot">
				{!regionMode && location?.id === "HP-IZ-DEEPC" && (
					<RoadConnectivity siteId={location.id} />
				)}
				{layerError && (
					<p className="banner banner--error" role="status">
						{t("map.layersUnavailable")}
					</p>
				)}
				{mergedLayers && (
					<LayerControls
						data={mergedLayers}
						catchmentCenter={center}
						catchmentRadius={radius}
						onCatchmentRadius={setRadius}
						selectValue={layerId || baseDisplayLayer?.id || BOUNDARIES_LAYER}
						layer={displayLayer}
						setLayer={selectLayer}
						airports={showAirports}
						setAirports={setShowAirports}
						enabledKinds={extraKinds}
						onToggleKind={toggleExtraKind}
						province={province}
						filterMin={filterMin}
						filterMax={filterMax}
						onFilterChange={changeFilter}
						onClearFilter={clearFilter}
						filterSummary={filterSummary}
						filterInvalid={filterInputs.invalid}
						filterInverted={filterInputs.inverted}
						researchControls={
							<ResearchFilters
								layers={mergedLayers.indicators}
								criteria={researchCriteria}
								onChange={setResearchCriteria}
								matched={
									researchCriteria.length > 0
										? (matchIds?.length ?? null)
										: null
								}
								missing={research?.missing ?? 0}
							/>
						}
						proximityKind={proximityKind}
						proximityKm={proximityKm}
						proximityResult={proximityResult}
						onProximityChange={(kind, maxKm) => {
							setProximityResult(null);
							setProximityKind(kind);
							setProximityKm(maxKm);
						}}
					/>
				)}
			</div>

			<aside className="workspace-panel" aria-label={t("map.railAria")}>
				<div className="workspace-panel-main">
					{regionMode && (
						<RegionPanel
							regions={regions}
							restore={setRegions}
							active={activeRegion}
							setActive={setActiveRegion}
							remove={(index, id) =>
								setRegions(
									(current) =>
										current.map((ids, i) =>
											i === index ? ids.filter((value) => value !== id) : ids,
										) as RegionIds,
								)
							}
							clear={() => setRegions([[], []])}
							addCurrent={() => {
								if (selectedProvince) toggleRegion(selectedProvince);
							}}
							canAddCurrent={
								!!selectedProvince &&
								regions[activeRegion].length < 10 &&
								!regions[activeRegion].includes(selectedProvince)
							}
						/>
					)}

					{!profile && (
						<div className="banner banner--info">
							<span>{t("map.emptyPrompt")}</span>
						</div>
					)}
					<RetailPilotPanel
						enabled={showRetail}
						points={retailPoints}
						selectedProvince={selectedProvince}
						activePoint={retailFocus?.id}
						onLocate={selectRetailPoint}
						onToggle={(enabled) => {
							setShowRetail(enabled);
							if (!enabled) setFocusedRetail(null);
						}}
					/>
					{profile && <ShortlistButton geo={profile} />}
					<ShortlistTray />
				</div>

				{provinces.length > 0 && (
					<section
						className="province-list-section"
						aria-label={t(
							matches
								? "mapResearch.filteredProvinces"
								: "map.provinceListAria",
						)}
					>
						<div className="province-list-header">
							<span>
								{t("map.provinceListHeader", { count: shownProvinces.length })}
							</span>
							<span>
								{displayLayer ? unitLabel(locale, displayLayer.unit) : ""}
							</span>
						</div>
						{shownProvinces.length === 0 && (
							<p role="status">{t("mapResearch.noMatches")}</p>
						)}
						<ul className="province-list">
							{shownProvinces.map((item) => {
								const rawValue = displayLayer?.values[item.id];
								const pct =
									typeof rawValue === "number" &&
									rawValue > 0 &&
									maxLayerValue > 0
										? Math.min(
												100,
												Math.round((rawValue / maxLayerValue) * 100),
											)
										: 0;
								const isCurrent = selectedProvince === item.id;
								const isSaved = shortlistIds.includes(item.id);
								return (
									<li key={item.id}>
										<button
											type="button"
											className="province-row"
											aria-current={isCurrent ? "true" : undefined}
											onMouseEnter={() => setHoveredId(item.id)}
											onMouseLeave={() => setHoveredId(null)}
											onFocus={() => setHoveredId(item.id)}
											onBlur={() => setHoveredId(null)}
											onClick={(event) => {
												profileTrigger.current =
													event.detail === 0 ? event.currentTarget : null;
												openProfile(item.id);
											}}
										>
											<span className="province-row-name">
												{isSaved && (
													<span
														className="province-saved-dot"
														aria-hidden="true"
														title={t("shortlist.saved")}
													/>
												)}
												<span>{item.displayName}</span>
											</span>
											<span className="province-row-value tabular-nums">
												{typeof rawValue === "number"
													? formatNumber(rawValue)
													: "—"}
											</span>
											{pct > 0 && (
												<span
													className="province-row-bar overprint-transition"
													style={{
														width: `${pct}%`,
														backgroundColor:
															familyLeadColors[activeFamily ?? "population"],
													}}
													aria-hidden="true"
												/>
											)}
										</button>
									</li>
								);
							})}
						</ul>
					</section>
				)}
			</aside>

			{/* The selected place reads as a report under the map, in page flow. */}
			{(profile || profileError) && (
				<section
					ref={profileSection}
					className="workspace-profile"
					tabIndex={-1}
					aria-label={t("map.profileAria")}
				>
					{profileError && (
						<p className="banner banner--error" role="status">
							{t("map.profileError")}
						</p>
					)}
					{profile && (
						<div className="form-stack workspace-profile-body">
							<GeoProfilePanel
								key={profile.id}
								profile={profile}
								infrastructure={provinceInfrastructure}
								activeCategoryFilter={microCategoryFilter}
								onCategoryFilterChange={setMicroCategoryFilter}
								onFocusMicroLocation={(item) => {
									setFocusedRetail(null);
									setFocusedLocation(item);
								}}
								onDetailModeChange={setDetailExpanded}
								onDistrictSelect={(item) => {
									setFocusedRetail(null);
									setFocusedLocation(null);
									setPickedSite(null);
									setDistrict(item);
								}}
							/>
						</div>
					)}
					{province && mergedLayers && (
						<ProvinceTrend
							layers={mergedLayers.indicators}
							activeLayer={displayLayer}
							province={province}
						/>
					)}
				</section>
			)}
		</section>
	);
}
