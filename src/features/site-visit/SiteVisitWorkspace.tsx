"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import { applyOwnedParams } from "../../lib/owned-url-params";
import { selectLogisticsDestinations } from "../map/logistics-network";
import type { LogisticsOverview } from "../map/logistics-overview";
import { canonicalInfrastructurePois } from "../map/proximity";
import { SaveToProject } from "../projects/SaveToProject";
import { CandidateSearch } from "./CandidateSearch";
import { compareCandidateRoutes, limitCandidates } from "./compare";
import { DriveTimePanel } from "./DriveTimePanel";
import { driveColors, driveMinutes } from "./drive-time";
import {
	adjacentLegs,
	type ItineraryLeg,
	itineraryLegKey,
	itinerarySummary,
	legRequest,
} from "./itinerary";
import { LogisticsNetworkPanel } from "./LogisticsNetworkPanel";
import type { RouteAssessment } from "./route-assessment";
import { SiteVisitMap } from "./SiteVisitMap";
import {
	countSiteVisitContextByKind,
	filterSiteVisitContext,
	SITE_CONTEXT_KINDS,
	SITE_CONTEXT_RADIUS_KM,
	type SiteContextKind,
	type SiteContextProperties,
	toSiteVisitContext,
} from "./site-context";
import {
	SITE_VISIT_OWNED_PARAMS,
	type SiteVisitCandidate,
	type SiteVisitState,
	serializeSiteVisitState,
} from "./site-visit-state";
import { useDriveTime } from "./useDriveTime";

function ItineraryLegDetail({ leg }: { leg: ItineraryLeg | null }) {
	const { t } = useI18n();
	if (!leg)
		return (
			<small data-leg-status="not-calculated">
				{t("siteVisit.routeStatus.notCalculated")}
			</small>
		);
	if (leg.status === "unavailable")
		return (
			<small data-leg-status="unavailable">
				{t("siteVisit.routeStatus.unavailable")}
			</small>
		);
	return (
		<small data-leg-status={leg.status}>
			{leg.status === "baseline"
				? `${t("siteVisit.fallback")}${leg.observedOn ? ` · ${leg.observedOn}` : ""}`
				: `${leg.provider ?? "none"} · ${leg.calculatedOn ? new Date(leg.calculatedOn).toLocaleString() : t("siteVisit.unavailable")}`}
			{leg.sourceUrl ? (
				<a href={leg.sourceUrl} target="_blank" rel="noreferrer">
					{t("siteVisit.source")}
				</a>
			) : null}
		</small>
	);
}

export function SiteVisitWorkspace({
	initialState,
	wemapToken,
	wemapEnabled,
	driveTimeEnabled,
	projectAccess,
}: {
	initialState: SiteVisitState;
	wemapToken?: string;
	wemapEnabled: boolean;
	driveTimeEnabled: boolean;
	projectAccess?: "owner" | "editor" | "viewer";
}) {
	const { t, formatNumber } = useI18n();
	const [candidate, setCandidate] = useState(initialState.candidate);
	const driveTime = useDriveTime();
	const clearDriveTime = driveTime.clear;
	const [destination, setDestination] = useState(
		initialState.destination ?? "VNHPH-LH",
	);
	const [route, setRoute] = useState<RouteAssessment | null>(null);
	const routeRequest = useRef<AbortController | null>(null);
	const [routePending, setRoutePending] = useState(false);
	const [selectedContext, setSelectedContext] =
		useState<SiteContextProperties | null>(null);
	const [enabledContextKinds, setEnabledContextKinds] = useState<
		SiteContextKind[]
	>(() => [...SITE_CONTEXT_KINDS]);
	const [pending, setPending] = useState(false);
	const [routeError, setRouteError] = useState<string | null>(null);
	const [networkOverview, setNetworkOverview] =
		useState<LogisticsOverview | null>(null);
	const [selectedDestinationCode, setSelectedDestinationCode] = useState<
		string | null
	>(null);
	const [compareCandidates, setCompareCandidates] = useState<
		SiteVisitCandidate[]
	>(initialState.compareCandidates ?? []);
	const [compareResults, setCompareResults] = useState<
		Array<{
			candidateId: string;
			destinationCode: string;
			distanceMeters: number;
			durationSeconds: number;
		}>
	>([]);
	const [itineraryStops, setItineraryStops] = useState<SiteVisitCandidate[]>(
		initialState.itineraryStops ?? [],
	);
	const [itineraryLegs, setItineraryLegs] = useState<
		ReadonlyMap<string, ItineraryLeg>
	>(() => new Map());
	const nearbyContext = useMemo(
		() =>
			toSiteVisitContext(
				candidate ?? { longitude: 105.8542, latitude: 21.0285 },
			),
		[candidate],
	);
	const context = useMemo(
		() => filterSiteVisitContext(nearbyContext, enabledContextKinds),
		[enabledContextKinds, nearbyContext],
	);
	const contextCounts = useMemo(
		() =>
			candidate
				? countSiteVisitContextByKind(nearbyContext)
				: Object.fromEntries(SITE_CONTEXT_KINDS.map((kind) => [kind, 0])),
		[candidate, nearbyContext],
	);
	const toggleContextKind = useCallback((kind: SiteContextKind) => {
		setEnabledContextKinds((current) =>
			current.includes(kind)
				? current.filter((item) => item !== kind)
				: [...current, kind],
		);
	}, []);
	const setAllContextKinds = useCallback((enabled: boolean) => {
		setEnabledContextKinds(enabled ? [...SITE_CONTEXT_KINDS] : []);
	}, []);
	const destinations = useMemo(
		() =>
			canonicalInfrastructurePois.filter((poi) =>
				["airport", "seaport", "icd", "expressway_node"].includes(poi.kind),
			),
		[],
	);
	const logisticsDestinations = useMemo(
		() =>
			selectLogisticsDestinations(
				canonicalInfrastructurePois.filter((poi) =>
					["airport", "seaport", "icd", "expressway_node"].includes(poi.kind),
				),
				canonicalInfrastructurePois
					.filter((poi) =>
						["airport", "seaport", "icd", "expressway_node"].includes(poi.kind),
					)
					.map((poi) => poi.code),
			),
		[],
	);
	const clearRoute = useCallback(() => {
		routeRequest.current?.abort();
		setRoutePending(false);
		setRoute(null);
		setRouteError(null);
	}, []);
	const selectCandidate = useCallback(
		(nextCandidate: SiteVisitCandidate) => {
			clearRoute();
			clearDriveTime();
			setNetworkOverview(null);
			setSelectedDestinationCode(null);
			setCandidate(nextCandidate);
		},
		[clearRoute, clearDriveTime],
	);
	useEffect(() => () => routeRequest.current?.abort(), []);
	const updateShareUrl = useCallback(() => {
		if (projectAccess) return;
		const url = new URL(window.location.href);
		const shared = new URLSearchParams(
			serializeSiteVisitState({
				candidate,
				destination,
				compareCandidates,
				itineraryStops,
			}),
		);
		applyOwnedParams(url, SITE_VISIT_OWNED_PARAMS, shared);
		if (url.href !== window.location.href)
			window.history.replaceState(window.history.state, "", url);
	}, [
		candidate,
		compareCandidates,
		destination,
		itineraryStops,
		projectAccess,
	]);
	useEffect(() => updateShareUrl(), [updateShareUrl]);
	const calculateRoute = useCallback(async () => {
		if (!candidate) return;
		const target = destinations.find((item) => item.code === destination);
		if (!target) return;
		routeRequest.current?.abort();
		const request = new AbortController();
		routeRequest.current = request;
		setRoutePending(true);
		setRoute(null);
		setRouteError(null);
		try {
			const response = await fetch(
				`/api/site-visit/route?lng=${candidate.longitude}&lat=${candidate.latitude}&destination=${encodeURIComponent(target.code)}`,
				{ signal: request.signal },
			);
			if (!response.ok)
				throw new Error(response.status === 429 ? "quota" : "route");
			const payload = (await response.json()) as { data?: RouteAssessment };
			if (!payload.data || payload.data.mode === "unavailable")
				throw new Error("route");
			if (!request.signal.aborted) setRoute(payload.data);
		} catch (error) {
			if (request.signal.aborted) return;
			setRouteError(
				error instanceof Error && error.message === "quota"
					? t("siteVisit.quota")
					: t("siteVisit.unavailable"),
			);
			setRoute(null);
		} finally {
			if (!request.signal.aborted) setRoutePending(false);
		}
	}, [candidate, destination, destinations, t]);
	const addCompare = useCallback(() => {
		if (!candidate) return;
		setCompareCandidates((current) =>
			limitCandidates([
				...current.filter((item) => item.label !== candidate.label),
				candidate,
			]),
		);
	}, [candidate]);
	const addItinerary = useCallback(() => {
		if (!candidate) return;
		const target = destinations.find((item) => item.code === destination);
		if (!target) return;
		setItineraryStops((current) => {
			const stop = {
				label: target.code,
				longitude: target.longitude,
				latitude: target.latitude,
			};
			if (current.some((item) => item.label === stop.label)) return current;
			return [...current, stop].slice(0, 5);
		});
	}, [candidate, destination, destinations]);
	const calculateCompare = useCallback(async () => {
		setPending(true);
		try {
			const results = await Promise.all(
				compareCandidates.flatMap((item) =>
					destinations.map(async (target) => {
						try {
							const response = await fetch(
								`/api/site-visit/route?lng=${item.longitude}&lat=${item.latitude}&destination=${encodeURIComponent(target.code)}`,
							);
							if (!response.ok) return null;
							const { data } = (await response.json()) as {
								data?: RouteAssessment;
							};
							if (!data || data.mode === "unavailable") return null;
							return {
								candidateId: item.label,
								destinationCode: target.code,
								distanceMeters: data.distanceMeters,
								durationSeconds: data.durationSeconds,
								provider: data.provider,
								calculatedOn: data.calculatedOn,
								observedOn: data.observedOn,
								sourceUrl: data.sourceUrl,
							};
						} catch {
							return null;
						}
					}),
				),
			);
			setCompareResults(
				results.filter(
					(item): item is NonNullable<typeof item> => item !== null,
				),
			);
		} finally {
			setPending(false);
		}
	}, [compareCandidates, destinations]);
	const moveStop = (index: number, direction: -1 | 1) => {
		setItineraryStops((current) => {
			const next = [...current];
			const targetIndex = index + direction;
			if (targetIndex < 0 || targetIndex >= next.length) return current;
			[next[index], next[targetIndex]] = [next[targetIndex], next[index]];
			return next;
		});
	};
	const calculateItinerary = useCallback(async () => {
		if (itineraryStops.length < 2) return;
		const unresolved = itineraryStops.slice(1).flatMap((stop, index) => {
			const from = itineraryStops[index];
			if (!from) return [];
			const request = legRequest(from, stop);
			const key = itineraryLegKey(request);
			return itineraryLegs.has(key) ? [] : [{ from, key, request, stop }];
		});
		if (unresolved.length === 0) return;
		setPending(true);
		try {
			const measured = await Promise.all(
				unresolved.map(async ({ from, key, request, stop }) => {
					try {
						const response = await fetch("/api/site-visit/route", {
							method: "POST",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({
								origin: request.origin,
								destination: request.destination,
								destinationId: request.destinationId,
								destinationName: stop.label,
							}),
						});
						if (!response.ok) throw new Error("unavailable");
						const payload = (await response.json()) as {
							data?: RouteAssessment;
						};
						if (!payload.data || payload.data.mode === "unavailable")
							throw new Error("unavailable");
						return [
							key,
							{
								fromId: from.label,
								toId: stop.label,
								distanceMeters: payload.data.distanceMeters,
								durationSeconds: payload.data.durationSeconds,
								status: payload.data.mode === "baseline" ? "baseline" : "live",
								provider: payload.data.provider,
								calculatedOn: payload.data.calculatedOn,
								observedOn: payload.data.observedOn,
								sourceUrl: payload.data.sourceUrl,
							},
						] as const;
					} catch {
						return [
							key,
							{
								fromId: from.label,
								toId: stop.label,
								distanceMeters: 0,
								durationSeconds: 0,
								status: "unavailable",
							},
						] as const;
					}
				}),
			);
			setItineraryLegs((current) => {
				const next = new Map(current);
				// Completions carry the key captured at send, so a reorder while pending
				// cannot reassign them, and a stored exact match is never replaced.
				for (const [key, leg] of measured)
					if (!next.has(key)) next.set(key, leg);
				return next;
			});
		} finally {
			setPending(false);
		}
	}, [itineraryLegs, itineraryStops]);
	const compareRows = compareCandidateRoutes(compareResults);
	const currentLegs = adjacentLegs(itineraryStops, itineraryLegs);
	const summary = itinerarySummary(
		currentLegs.filter((leg): leg is ItineraryLeg => leg !== null),
	);
	return (
		<main className="site-visit-page" id="site-visit-main" tabIndex={-1}>
			<header className="site-visit-hero">
				<div>
					<h1>{t("siteVisit.title")}</h1>
					<p>{t("siteVisit.lede")}</p>
				</div>
				<div className="site-visit-status">
					{candidate ? (
						<>
							<strong>{candidate.label}</strong>
							<span>{t("siteVisit.candidateSelected")}</span>
						</>
					) : (
						<span>{t("siteVisit.noCandidate")}</span>
					)}
				</div>
			</header>
			<section className="site-visit-layout">
				{/* Map first in DOM: on narrow screens the map is reachable above the
				    options pane and tab order follows what is seen. */}
				<div id="site-visit-map" className="site-visit-map-wrap" tabIndex={-1}>
					<SiteVisitMap
						wemapEnabled={wemapEnabled}
						candidate={candidate}
						context={context}
						driveContours={
							driveTime.status.kind === "ready"
								? driveTime.status.result.data
								: null
						}
						route={route}
						network={networkOverview}
						selectedDestinationCode={selectedDestinationCode}
						onCandidateChange={selectCandidate}
						onDestinationSelect={setSelectedDestinationCode}
						onContextSelect={setSelectedContext}
					/>
					<div className="site-visit-legend">
						<span>
							<i className="site-visit-legend-dot site-visit-legend-dot--candidate" />
							{t("siteVisit.candidate")}
						</span>
						<span>
							<i className="site-visit-legend-dot" />
							{t("siteVisit.infrastructure")}
						</span>
						{driveTime.status.kind === "ready" &&
							driveMinutes.map((minutes) => (
								<span key={minutes}>
									<i
										className="site-visit-legend-dot"
										style={{ background: driveColors[minutes] }}
										aria-hidden="true"
									/>
									{t("driveTime.minutes", { minutes })}
								</span>
							))}
					</div>
				</div>
				<aside className="site-visit-panel">
					<fieldset className="site-visit-filter-group">
						<div className="site-visit-filter-heading">
							<legend>{t("siteVisit.infrastructureFilter")}</legend>
							<div className="site-visit-filter-actions">
								<button
									type="button"
									className="site-visit-inline-action"
									onClick={() => setAllContextKinds(true)}
								>
									{t("siteVisit.selectInfrastructureFilters")}
								</button>
								<button
									type="button"
									className="site-visit-inline-action"
									onClick={() => setAllContextKinds(false)}
								>
									{t("siteVisit.clearInfrastructureFilters")}
								</button>
							</div>
						</div>
						{SITE_CONTEXT_KINDS.map((kind) => (
							<label key={kind}>
								<input
									type="checkbox"
									checked={enabledContextKinds.includes(kind)}
									onChange={() => toggleContextKind(kind)}
								/>
								<span>
									{t(`siteVisit.infrastructureKind.${kind}`)} (
									{contextCounts[kind]})
								</span>
							</label>
						))}
						<p className="site-visit-filter-note">
							{candidate
								? t("siteVisit.infrastructureFilterNote", {
										radius: SITE_CONTEXT_RADIUS_KM,
									})
								: t("siteVisit.infrastructureChooseCandidate")}
						</p>
					</fieldset>
					{candidate && context.features.length === 0 && (
						<p className="site-visit-empty-state" role="status">
							{t("siteVisit.noNearbyInfrastructure")}
						</p>
					)}
					<CandidateSearch token={wemapToken} onSelect={selectCandidate} />
					<DriveTimePanel
						key={
							candidate
								? `${candidate.longitude},${candidate.latitude}`
								: "none"
						}
						candidate={candidate}
						enabled={driveTimeEnabled}
						analysis={driveTime}
					/>
					<div className="site-visit-field">
						<label htmlFor="site-visit-destination">
							{t("siteVisit.destination")}
						</label>
						<select
							id="site-visit-destination"
							value={destination}
							onChange={(event) => {
								clearRoute();
								setDestination(event.target.value);
							}}
						>
							{destinations.map((item) => (
								<option key={item.code} value={item.code}>
									{item.name}
								</option>
							))}
						</select>
					</div>
					<button
						type="button"
						className="btn btn-cta"
						disabled={!candidate || routePending}
						onClick={() => void calculateRoute()}
					>
						{routePending
							? t("siteVisit.routeLoading")
							: t("siteVisit.calculateRoute")}
					</button>
					{route && (
						<div className="site-visit-route-result" role="status">
							<strong>
								{formatNumber(Math.round(route.distanceMeters / 100) / 10)} km
							</strong>
							<span>
								{formatNumber(Math.round(route.durationSeconds / 60))} min ·{" "}
								{route.provider}
							</span>
							<span>
								{route.mode === "baseline"
									? `${t("siteVisit.fallback")} · ${route.observedOn}`
									: `${t("siteVisit.calculated")} · ${new Date(route.calculatedOn).toLocaleString()}`}
							</span>
							{route.sourceUrl && (
								<a href={route.sourceUrl} target="_blank" rel="noreferrer">
									{t("siteVisit.source")}
								</a>
							)}
							<small>{t("siteVisit.advisory")}</small>
						</div>
					)}
					{routeError && (
						<p className="site-visit-error" role="alert">
							{routeError}
						</p>
					)}
					<div className="site-visit-actions">
						<button
							type="button"
							className="btn"
							disabled={!candidate || compareCandidates.length >= 3}
							onClick={addCompare}
						>
							{t("siteVisit.addCompare")}
						</button>
						<button
							type="button"
							className="btn"
							disabled={!candidate || itineraryStops.length >= 5}
							onClick={addItinerary}
						>
							{t("siteVisit.addStop")}
						</button>
					</div>
					{projectAccess !== "viewer" &&
						(candidate ||
							itineraryStops.length > 0 ||
							compareCandidates.length > 0) && (
							<SaveToProject
								label="projects.saveVisit"
								makeChange={() => ({
									kind: "visit",
									route: {
										candidate,
										destination,
										compareCandidates,
										itineraryStops,
									},
								})}
							/>
						)}
					{selectedContext && (
						<div className="site-visit-context-detail">
							<strong>{selectedContext.name}</strong>
							<span>
								{selectedContext.kind} · {selectedContext.province}
							</span>
							<a href={selectedContext.url} target="_blank" rel="noreferrer">
								{t("siteVisit.source")}
							</a>
						</div>
					)}
				</aside>
			</section>
			{candidate && (
				<LogisticsNetworkPanel
					candidate={candidate}
					destinations={logisticsDestinations}
					onOverviewChange={setNetworkOverview}
					onDestinationSelect={setSelectedDestinationCode}
				/>
			)}
			{compareCandidates.length > 0 && (
				<section
					className="site-visit-secondary"
					aria-labelledby="site-visit-compare-title"
				>
					<h2 id="site-visit-compare-title">{t("siteVisit.compare")}</h2>
					<p>{t("siteVisit.compareNote")}</p>
					<div className="site-visit-candidate-list">
						{compareCandidates.map((item, index) => (
							<span key={`${item.label}-${index}`}>
								{item.label}
								<button
									type="button"
									aria-label={`${t("siteVisit.remove")} ${item.label}`}
									onClick={() =>
										setCompareCandidates((current) =>
											current.filter((_, position) => position !== index),
										)
									}
								>
									×
								</button>
							</span>
						))}
					</div>
					<button
						type="button"
						className="btn"
						disabled={pending}
						onClick={() => void calculateCompare()}
					>
						{t("siteVisit.calculateCompare")}
					</button>
					<div className="site-visit-compare-table">
						{compareRows.map((row) => (
							<div key={row.destinationCode}>
								<strong>
									{destinations.find(
										(item) => item.code === row.destinationCode,
									)?.name ?? row.destinationCode}
								</strong>
								<div>
									{row.routes.map((route) => (
										<span key={route.candidateId}>
											{route.candidateId}:{" "}
											{formatNumber(
												Math.round(route.distanceMeters / 100) / 10,
											)}{" "}
											km ·{" "}
											{formatNumber(Math.round(route.durationSeconds / 60))} min
											{route.provider ? ` · ${route.provider}` : ""}
											{route.calculatedOn
												? ` · ${new Date(route.calculatedOn).toLocaleString()}`
												: ""}
											{route.observedOn
												? ` · observed ${route.observedOn}`
												: ""}
											{route.sourceUrl ? (
												<a
													href={route.sourceUrl}
													target="_blank"
													rel="noreferrer"
												>
													{t("siteVisit.source")}
												</a>
											) : null}
										</span>
									))}
								</div>
							</div>
						))}
					</div>
				</section>
			)}
			{itineraryStops.length > 0 && (
				<section
					className="site-visit-secondary"
					aria-labelledby="site-visit-itinerary-title"
				>
					<h2 id="site-visit-itinerary-title">{t("siteVisit.itinerary")}</h2>
					<p>{t("siteVisit.itineraryNote")}</p>
					<ol className="site-visit-stops">
						{itineraryStops.map((stop, index) => (
							<li key={`${stop.label}-${index}`}>
								<span>{stop.label}</span>
								<button
									type="button"
									disabled={index === 0}
									onClick={() => moveStop(index, -1)}
									aria-label={t("siteVisit.moveUp")}
								>
									↑
								</button>
								{currentLegs[index - 1] !== undefined ? (
									<ItineraryLegDetail leg={currentLegs[index - 1] ?? null} />
								) : null}
								<button
									type="button"
									disabled={index === itineraryStops.length - 1}
									onClick={() => moveStop(index, 1)}
									aria-label={t("siteVisit.moveDown")}
								>
									↓
								</button>
							</li>
						))}
					</ol>
					<div className="site-visit-itinerary-summary">
						{formatNumber(Math.round(summary.distanceMeters / 100) / 10)} km ·{" "}
						{formatNumber(Math.round(summary.durationSeconds / 60))} min ·{" "}
						{summary.unavailableLegs} {t("siteVisit.unavailableLegs")}
					</div>
					<button
						type="button"
						className="btn"
						disabled={pending || itineraryStops.length < 2}
						onClick={() => void calculateItinerary()}
					>
						{t("siteVisit.calculateItinerary")}
					</button>{" "}
					<button type="button" className="btn" onClick={updateShareUrl}>
						{t("siteVisit.share")}
					</button>
				</section>
			)}
			<div className="site-visit-attribution">
				{t("siteVisit.mapData")}{" "}
				<a href="https://wemap.asia/" target="_blank" rel="noreferrer">
					WeMap
				</a>{" "}
				·{" "}
				<a
					href="https://www.openstreetmap.org/copyright"
					target="_blank"
					rel="noreferrer"
				>
					OpenStreetMap
				</a>
			</div>
		</main>
	);
}
