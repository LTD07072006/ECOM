"use client";

/**
 * Huế Top 5 sites map (spec §2.1) — the overview map beside the ranking list:
 * every survey pin fitted with its radius ring, a padded fit for the labels,
 * and one keyboard model shared by the pins on the map and the rows below it.
 *
 * The geometry comes from `report/report-map.ts`, the same model the PDF map
 * draws, so the screen and the printed report can never disagree about where a
 * pin is or how big its ring is. The basemap is the project's own vector data
 * (ward boundaries and roads), never a provider tile or an external image.
 */
import { useCallback, useId, useMemo, useRef, useState } from "react";
import type { Data } from "../model";
import { buildReportMap, projectToFrame } from "../report/report-map";
import { computeSiteConfidence, confidenceTierLabel } from "../site-confidence";
import type { TopSite } from "../site-ranking";

export type TopSitesMapProps = {
	data: Data;
	sites: TopSite[];
	radiusKm: number;
	activeId: string | null;
	onSelect: (id: string) => void;
	locale: "vi" | "en";
};

const width = 510;
const height = 300;

const copy = {
	vi: {
		title: "Bản đồ tổng quan các mốc đề xuất",
		hint: "Chọn ghim hoặc dòng bên dưới. Phím mũi tên di chuyển giữa các mốc, Enter để chọn.",
		showAll: "Xem tất cả",
		zoomTo: "Phóng tới mốc",
		empty: "Chưa có mốc nào để vẽ.",
		noRoads: "Chưa tải lớp đường: bản đồ chỉ vẽ ranh giới và vòng bán kính.",
		pin: "Ghim",
		row: "Dòng",
		list: "Danh sách mốc đồng bộ với bản đồ",
		ring: "Vòng bán kính",
		score: "điểm",
	},
	en: {
		title: "Overview map of proposed survey sites",
		hint: "Pick a pin or a row below. Arrow keys move between sites, Enter selects.",
		showAll: "Show all",
		zoomTo: "Zoom to site",
		empty: "No site to draw yet.",
		noRoads: "Road layer not loaded: the map draws boundaries and rings only.",
		pin: "Pin",
		row: "Row",
		list: "Site list synchronised with the map",
		ring: "Radius ring",
		score: "score",
	},
} as const;

/** SVG y grows downward; the report frame's y grows up from the page bottom. */
function toSvg(_frameY: number, pointY: number): number {
	return height - pointY;
}

export function TopSitesMap({
	data,
	sites,
	radiusKm,
	activeId,
	onSelect,
	locale,
}: TopSitesMapProps) {
	const text = copy[locale];
	const id = useId();
	const listRef = useRef<HTMLOListElement>(null);
	const [zoomedId, setZoomedId] = useState<string | null>(null);

	const selected = useMemo(
		() => sites.find((site) => site.id === activeId) ?? null,
		[sites, activeId],
	);

	const map = useMemo(() => {
		const focus =
			zoomedId === null
				? sites
				: sites.filter((site) => site.id === zoomedId).length
					? sites.filter((site) => site.id === zoomedId)
					: sites;
		return buildReportMap(
			data,
			focus.map((site, index) => ({
				lon: site.lon,
				lat: site.lat,
				label: `${index + 1}. ${site.name}`,
			})),
			radiusKm,
		);
	}, [data, sites, radiusKm, zoomedId]);

	const frame = map.main;
	const byLabel = useMemo(() => {
		const entries = new Map<string, TopSite>();
		const focus =
			zoomedId === null
				? sites
				: sites.filter((site) => site.id === zoomedId).length
					? sites.filter((site) => site.id === zoomedId)
					: sites;
		focus.forEach((site, index) => {
			entries.set(`${index + 1}. ${site.name}`, site);
		});
		return entries;
	}, [sites, zoomedId]);

	const move = useCallback(
		(step: number) => {
			if (!sites.length) return;
			const index = Math.max(
				0,
				sites.findIndex((site) => site.id === activeId),
			);
			const next = (index + step + sites.length) % sites.length;
			onSelect(sites[next].id);
		},
		[sites, activeId, onSelect],
	);

	const onKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLElement>) => {
			const keys: Record<string, number> = {
				ArrowDown: 1,
				ArrowRight: 1,
				ArrowUp: -1,
				ArrowLeft: -1,
				Home: Number.NEGATIVE_INFINITY,
				End: Number.POSITIVE_INFINITY,
			};
			if (!(event.key in keys)) return;
			event.preventDefault();
			const step = keys[event.key];
			if (Number.isFinite(step)) {
				move(step);
				return;
			}
			if (!sites.length) return;
			onSelect(step < 0 ? sites[0].id : sites[sites.length - 1].id);
		},
		[move, onSelect, sites],
	);

	const titleId = `${id}-title`;

	return (
		<figure className="study-top-map" data-testid="top-map">
			<figcaption id={titleId} className="study-top-map-title">
				{text.title}
			</figcaption>
			<p className="hue-hint">{text.hint}</p>
			{sites.length ? (
				<>
					<div className="study-top-map-toolbar">
						<button
							type="button"
							onClick={() => setZoomedId(null)}
							aria-pressed={zoomedId === null}
						>
							{text.showAll}
						</button>
						{selected ? (
							<span className="study-top-map-active">
								{sites.indexOf(selected) + 1}. {selected.name} ·{" "}
								{selected.wardName || selected.wardCode}
							</span>
						) : null}
					</div>
					<svg
						className="study-top-map-canvas"
						viewBox={`${frame.x - 10} ${height - frame.y - frame.height - 10} ${frame.width + 20} ${frame.height + 20}`}
						role="img"
						aria-labelledby={titleId}
						preserveAspectRatio="xMidYMid meet"
					>
						<title>{text.title}</title>
						<rect
							x={0}
							y={0}
							width={width}
							height={height}
							className="study-top-map-water"
						/>
						<g className="study-top-map-wards">
							{map.wards.map((line, index) => (
								<polyline
									key={`ward-${index}-${line[0]?.[0]}-${line[0]?.[1]}`}
									points={line
										.map(([x, y]) => {
											const [px, py] = projectToFrame(frame, x, y);
											return `${px},${toSvg(0, py)}`;
										})
										.join(" ")}
									vectorEffect="non-scaling-stroke"
								/>
							))}
						</g>
						<g className="study-top-map-roads">
							{map.roads.map((line, index) => (
								<polyline
									key={`road-${index}-${line[0]?.[0]}-${line[0]?.[1]}`}
									points={line
										.map(([x, y]) => {
											const [px, py] = projectToFrame(frame, x, y);
											return `${px},${toSvg(0, py)}`;
										})
										.join(" ")}
									vectorEffect="non-scaling-stroke"
								/>
							))}
						</g>
						{map.pins.map((pin) => {
							const site = byLabel.get(pin.label);
							if (!site) return null;
							const [px, py] = projectToFrame(frame, pin.x, pin.y);
							const active = site.id === activeId;
							const ringRadius = pin.radiusKm * 1000 * frame.scale;
							return (
								<g
									key={site.id}
									className={`study-top-map-pin ${active ? "is-active" : ""}`}
									data-site-id={site.id}
									role="button"
									aria-label={`${text.pin} ${sites.indexOf(site) + 1}: ${site.name}`}
									aria-pressed={active}
									tabIndex={active || (!activeId && site === sites[0]) ? 0 : -1}
									onClick={() => onSelect(site.id)}
									onKeyDown={(event) => {
										if (event.key === "Enter" || event.key === " ") {
											event.preventDefault();
											onSelect(site.id);
										}
									}}
								>
									<circle
										cx={px}
										cy={toSvg(0, py)}
										r={Math.max(2, ringRadius)}
										className="study-top-map-ring"
									/>
									<circle
										cx={px}
										cy={toSvg(0, py)}
										r={active ? 7 : 5}
										className="study-top-map-dot"
									/>
									<text
										x={px + 8}
										y={toSvg(0, py) - 6}
										className="study-top-map-label"
									>
										{sites.indexOf(site) + 1}
									</text>
								</g>
							);
						})}
					</svg>
					<ol
						ref={listRef}
						className="study-top-map-list"
						aria-label={text.list}
						onKeyDown={onKeyDown}
					>
						{sites.map((site) => {
							const active = site.id === activeId;
							const confidence =
								site.confidence ?? computeSiteConfidence(site.result);
							const primaryScore = site.smoothedScore ?? site.result.score;
							const rawScore =
								site.rawScore ?? site.result.scoreRaw ?? site.result.score;
							return (
								<li
									key={site.id}
									data-testid={`top-map-row-${site.id}`}
									data-active={active}
									data-confidence-tier={confidence.tier}
								>
									<button
										type="button"
										className="study-top-map-row"
										aria-pressed={active}
										aria-label={`${text.pin} ${sites.indexOf(site) + 1}: ${site.name}`}
										tabIndex={
											active || (!activeId && site === sites[0]) ? 0 : -1
										}
										onClick={() => onSelect(site.id)}
										onDoubleClick={() => setZoomedId(site.id)}
									>
										<span className="study-top-map-rank">
											{sites.indexOf(site) + 1}
										</span>
										<span className="study-top-map-name">{site.name}</span>
										<span className="study-top-map-ward">
											{site.wardName || site.wardCode}
										</span>
										<span className="study-top-map-confidence">
											{confidenceTierLabel(confidence.tier, locale)}
										</span>
										<span className="study-top-map-score">
											{primaryScore === null
												? "—"
												: `${primaryScore.toFixed(1)} / 100 ${text.score}`}
											{site.smoothedScore !== undefined && rawScore !== null ? (
												<small className="study-top-map-score-raw">
													{" "}
													({locale === "vi" ? "điểm thô" : "unadjusted"}:{" "}
													{rawScore.toFixed(1)})
												</small>
											) : null}
										</span>
									</button>
									<button
										type="button"
										data-testid={`top-map-zoom-${site.id}`}
										className="study-top-map-zoom"
										aria-pressed={zoomedId === site.id}
										onClick={() => {
											onSelect(site.id);
											setZoomedId((current) =>
												current === site.id ? null : site.id,
											);
										}}
									>
										{text.zoomTo}
									</button>
								</li>
							);
						})}
					</ol>
				</>
			) : (
				<p className="hue-hint">{text.empty}</p>
			)}
			{map.notes.length ? (
				<p className="hue-hint">{map.notes[0][locale]}</p>
			) : null}
			<footer className="study-top-map-credit">{map.credits[locale]}</footer>
		</figure>
	);
}
