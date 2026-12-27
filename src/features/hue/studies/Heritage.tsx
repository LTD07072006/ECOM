"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Locale } from "../../../lib/i18n/locale";
import { useLocale } from "../../../lib/i18n/provider";
import { datasetPaths, datasetUrl, subscribeDataset } from "../dataset-loading";
import type { Data } from "../model";
import { kindLabels, type Sight, sights } from "../sights-data";
import styles from "./Heritage.module.css";
import { HeritageMap } from "./HeritageMap";
import { HeritageTools } from "./HeritageTools";
import { openingSights, searchSights, sightGroups } from "./heritage-catalog";
import type { HeritageToolSectionId } from "./heritage-tools";
import { heritageToolSectionIds, sectionForHash } from "./heritage-tools";

const LEGACY_QUERY_KEYS = [
	"sel",
	"radius",
	"industry",
	"ward",
	"compare",
	"survey",
] as const;

const drawerLayers = ["pois", "wards", "companies"] as const;
type DrawerDataset = (typeof drawerLayers)[number];

const sightById = new Map<string, Sight>(
	sights.map((sight) => [sight.id, sight]),
);

export type HeritageRailMenu = "source" | "tools" | null;

/** One menu at a time: opening a rail menu closes the other. */
export function toggleRailMenu(
	current: HeritageRailMenu,
	requested: Exclude<HeritageRailMenu, null>,
): HeritageRailMenu {
	return current === requested ? null : requested;
}

function clearToolHash() {
	if (sectionForHash(location.hash))
		window.history.replaceState(
			window.history.state,
			"",
			location.pathname + location.search,
		);
}

type Frame = { sights: readonly Sight[]; all: boolean };

type SightGroup = (typeof sightGroups)[number];

type Copy = {
	pageTitle: string;
	mapLabel: string;
	searchLabel: string;
	searchPlaceholder: string;
	clearSearch: string;
	discover: string;
	allSights: string;
	tools: string;
	citadel: string;
	river: string;
	temples: string;
	tombs: string;
	noResults: string;
	centre: string;
	allHue: string;
	invalidSight: string;
	close: string;
	latitude: string;
	longitude: string;
	copy: string;
	copied: string;
	openInMap: string;
	representative: string;
	photoCredit: string;
	photoSource: string;
	photoFallback: string;
};

const COPY: Record<Locale, Copy> = {
	vi: {
		pageTitle: "Bản sắc Huế · Bản đồ địa danh",
		mapLabel: "Bản đồ địa danh Huế",
		searchLabel: "Tìm địa danh Huế",
		searchPlaceholder: "Tìm địa danh Huế",
		clearSearch: "Xóa tìm kiếm",
		discover: "Khám phá",
		allSights: `Khám phá (${sights.length} mốc)`,
		tools: "Công cụ",
		citadel: "Kinh thành",
		river: "Sông Hương",
		temples: "Đền chùa",
		tombs: "Lăng tẩm",
		noResults: "Không tìm thấy địa danh",
		centre: "Về trung tâm",
		allHue: "Toàn Huế",
		invalidSight: "Mã địa danh không hợp lệ. Đang mở khung sáu mốc trung tâm.",
		close: "Đóng",
		latitude: "Vĩ độ",
		longitude: "Kinh độ",
		copy: "Sao chép",
		copied: "Đã sao chép tọa độ.",
		openInMap: "Mở trên Bản đồ Huế",
		representative:
			"Điểm đại diện trên bản đồ, không phải lối vào đã xác minh.",
		photoCredit: "Ảnh:",
		photoSource: "Nguồn Wikimedia Commons",
		photoFallback: "Chưa tải được ảnh",
	},
	en: {
		pageTitle: "Huế heritage · Sight map",
		mapLabel: "Huế sight map",
		searchLabel: "Search Huế sights",
		searchPlaceholder: "Search Huế sights",
		clearSearch: "Clear search",
		discover: "Explore",
		allSights: `Explore (${sights.length} sights)`,
		tools: "Tools",
		citadel: "Citadel",
		river: "Perfume River",
		temples: "Temples",
		tombs: "Royal tombs",
		noResults: "No matching sight found",
		centre: "Back to centre",
		allHue: "All Huế",
		invalidSight: "Unknown sight id. Showing the six central sights.",
		close: "Close",
		latitude: "Latitude",
		longitude: "Longitude",
		copy: "Copy",
		copied: "Coordinates copied.",
		openInMap: "Open in Huế map",
		representative: "Representative point on the map, not a verified entrance.",
		photoCredit: "Photo:",
		photoSource: "Wikimedia Commons source",
		photoFallback: "Photo unavailable",
	},
};

type HeritageProps = {
	version?: string;
	locale?: Locale;
	onlineBasemap?: boolean;
};

function oneSentence(text: string): string {
	const match = text.match(/^.*?[.!?](?=\s|$)/);
	return (match?.[0] ?? text).trim();
}

function coordText(value: number): string {
	return String(value);
}

function SightPopup({
	sight,
	locale,
	copy,
	onClose,
}: {
	sight: Sight;
	locale: Locale;
	copy: Copy;
	onClose: () => void;
}) {
	const [imageFailed, setImageFailed] = useState(false);
	const [copied, setCopied] = useState(false);
	const titleId = `heritage-sight-${sight.id}`;
	const lat = coordText(sight.lat);
	const lon = coordText(sight.lon);
	const photo = sight.photo;

	async function copyCoordinates() {
		try {
			await navigator.clipboard.writeText(`${lat}, ${lon}`);
			setCopied(true);
		} catch {
			setCopied(false);
		}
	}

	return (
		<section
			className={styles.popup}
			role="dialog"
			aria-modal="false"
			aria-labelledby={titleId}
		>
			<button
				type="button"
				className={styles.close}
				onClick={onClose}
				aria-label={copy.close}
			>
				<span aria-hidden="true">×</span>
			</button>
			<div className={styles.popupMedia}>
				{imageFailed ? (
					<div
						className={styles.photoFallback}
						role="img"
						aria-label={sight.name[locale]}
					>
						<span className={styles.photoGlyph} aria-hidden="true">
							◈
						</span>
						<span>{sight.name[locale]}</span>
						<span>{copy.photoFallback}</span>
					</div>
				) : (
					// biome-ignore lint/performance/noImgElement: verified local WebP from the sight catalogue
					<img
						src={photo.file}
						width={photo.width}
						height={photo.height}
						alt={photo.subject[locale]}
						decoding="async"
						onError={() => setImageFailed(true)}
					/>
				)}
			</div>
			<div className={styles.popupBody}>
				<h2 id={titleId}>{sight.name[locale]}</h2>
				<p className={styles.description}>
					{oneSentence(photo.subject[locale])}
				</p>
				<p className={styles.representative}>{copy.representative}</p>
				<dl className={styles.coords}>
					<div>
						<dt>{copy.latitude}</dt>
						<dd>{lat}</dd>
					</div>
					<div>
						<dt>{copy.longitude}</dt>
						<dd>{lon}</dd>
					</div>
				</dl>
				<div className={styles.popupActions}>
					<button type="button" onClick={() => void copyCoordinates()}>
						{copy.copy}
					</button>
					{sight.anchor.inPois ? (
						<Link
							prefetch={false}
							href={`/hue?sel=${encodeURIComponent(`pois:${sight.anchor.osm}`)}`}
						>
							{copy.openInMap}
						</Link>
					) : null}
				</div>
				<p className={styles.copyStatus} role="status" aria-live="polite">
					{copied ? copy.copied : ""}
				</p>
				<p className={styles.photoCredit}>
					{copy.photoCredit} {photo.author}
					{" · "}
					<a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer">
						{photo.license}
					</a>
					{" · "}
					<a href={photo.page} target="_blank" rel="noopener noreferrer">
						{copy.photoSource}
					</a>
				</p>
			</div>
		</section>
	);
}

export function Heritage({
	locale: localeProp,
	version = "",
	onlineBasemap = false,
}: HeritageProps) {
	const hookLocale = useLocale();
	const locale = localeProp ?? hookLocale;
	const copy = COPY[locale];
	const [active, setActive] = useState(-1);
	const [query, setQuery] = useState("");
	const [searchOpen, setSearchOpen] = useState(false);
	const [menuOpen, setMenuOpen] = useState(false);
	const [railMenu, setRailMenu] = useState<HeritageRailMenu>(null);
	const [toolSection, setToolSection] = useState<HeritageToolSectionId | null>(
		null,
	);
	const [drawerAttempt, setDrawerAttempt] = useState(0);
	const [drawerData, setDrawerData] = useState<Data>({});
	const [drawerMissing, setDrawerMissing] = useState<DrawerDataset[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [frame, setFrame] = useState<Frame>(() => ({
		sights: openingSights,
		all: false,
	}));
	const discoverRef = useRef<HTMLButtonElement>(null);
	const sightTrigger = useRef<HTMLElement | null>(null);
	const searchRef = useRef<HTMLInputElement>(null);
	const toolsTriggerRef = useRef<HTMLButtonElement>(null);
	const [zoomSlot, setZoomSlot] = useState<HTMLElement | null>(null);
	const selected = selectedId ? (sightById.get(selectedId) ?? null) : null;

	const results: readonly Sight[] = useMemo(() => {
		const trimmed = query.trim();
		return trimmed ? searchSights(trimmed) : [];
	}, [query]);

	const showResults = searchOpen && query.trim().length > 0;
	const activeOption =
		showResults && results[active]
			? `sight-option-${results[active].id}`
			: undefined;
	useEffect(() => {
		if (activeOption)
			document
				.getElementById(activeOption)
				?.scrollIntoView({ block: "nearest" });
	}, [activeOption]);

	const writeUrl = useCallback((sightId: string | null) => {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		for (const key of LEGACY_QUERY_KEYS) url.searchParams.delete(key);
		if (sightId) url.searchParams.set("sight", sightId);
		else url.searchParams.delete("sight");
		window.history.replaceState(window.history.state, "", url.toString());
	}, []);

	useEffect(() => {
		const syncFromLocation = () => {
			sightTrigger.current = null;
			const raw = new URLSearchParams(window.location.search).get("sight");
			if (!raw) {
				setSelectedId(null);
				setNotice(null);
				return;
			}
			const sight = sightById.get(raw);
			if (sight) {
				setSelectedId(sight.id);
				setNotice(null);
			} else {
				setSelectedId(null);
				setNotice(COPY[locale].invalidSight);
			}
		};
		syncFromLocation();
		const url = new URL(window.location.href);
		let changed = false;
		for (const key of LEGACY_QUERY_KEYS) {
			if (url.searchParams.has(key)) {
				url.searchParams.delete(key);
				changed = true;
			}
		}
		if (changed)
			window.history.replaceState(window.history.state, "", url.toString());
		window.addEventListener("popstate", syncFromLocation);
		return () => window.removeEventListener("popstate", syncFromLocation);
	}, [locale]);

	const selectSight = useCallback(
		(sight: Sight, trigger: HTMLElement | null = searchRef.current) => {
			sightTrigger.current = trigger;
			setMenuOpen(false);
			setSelectedId(sight.id);
			setNotice(null);
			setSearchOpen(false);
			writeUrl(sight.id);
		},
		[writeUrl],
	);

	const closeSight = useCallback(() => {
		if (sightTrigger.current?.isConnected)
			sightTrigger.current.focus({ preventScroll: true });
		else searchRef.current?.focus({ preventScroll: true });
		setSearchOpen(false);
		setSelectedId(null);
		setNotice(null);
		writeUrl(null);
	}, [writeUrl]);

	const clearSelectionForFrame = useCallback(() => {
		setSelectedId(null);
		setNotice(null);
		writeUrl(null);
		setSearchOpen(false);
	}, [writeUrl]);

	const handleMapSelect = useCallback(
		(sight: Sight | null) => {
			if (sight) {
				const active = document.activeElement;
				selectSight(
					sight,
					active instanceof HTMLCanvasElement ||
						active instanceof HTMLButtonElement
						? active
						: searchRef.current,
				);
			} else clearSelectionForFrame();
		},
		[clearSelectionForFrame, selectSight],
	);

	function frameGroup(group: SightGroup) {
		setMenuOpen(false);
		clearSelectionForFrame();
		setFrame({
			sights: group.id === "citadel" ? openingSights : group.sights,
			all: false,
		});
	}

	function frameDiscover() {
		clearSelectionForFrame();
		setFrame({ sights, all: true });
		setMenuOpen(!menuOpen);
	}

	function frameCentre() {
		clearSelectionForFrame();
		setFrame({ sights: openingSights, all: false });
	}

	function frameAllHue() {
		clearSelectionForFrame();
		setFrame({ sights: openingSights, all: true });
	}

	const filterLabels: Record<string, string> = {
		citadel: copy.citadel,
		river: copy.river,
		temples: copy.temples,
		tombs: copy.tombs,
	};

	useEffect(() => {
		if (railMenu !== "tools") return;
		let live = true;
		const files = drawerLayers.map((key) =>
			subscribeDataset(
				key,
				datasetUrl(datasetPaths[key], version, drawerAttempt),
			),
		);
		void Promise.allSettled(files.map((file) => file.result)).then(
			(results) => {
				if (!live) return;
				const loaded: Data = { version };
				const missing: DrawerDataset[] = [];
				results.forEach((result, index) => {
					const key = drawerLayers[index];
					if (result.status === "fulfilled") loaded[key] = result.value;
					else missing.push(key);
				});
				setDrawerData(loaded);
				setDrawerMissing(missing);
			},
		);
		return () => {
			live = false;
			for (const file of files) file.release();
		};
	}, [railMenu, version, drawerAttempt]);

	const closeTools = useCallback(() => {
		setRailMenu(null);
		clearToolHash();
		toolsTriggerRef.current?.focus({ preventScroll: true });
	}, []);

	const openToolSection = useCallback((section: HeritageToolSectionId) => {
		setRailMenu("tools");
		setToolSection(section);
		// The map keeps its camera: only the sight frame ever re-fits it.
		setMenuOpen(false);
		setSearchOpen(false);
	}, []);

	/* Hash deep links and the header's AI event both open inside the drawer. */
	useEffect(() => {
		const fromHash = () => {
			const section = sectionForHash(window.location.hash);
			if (section) openToolSection(section);
		};
		const fromAi = (event: Event) => {
			event.preventDefault();
			openToolSection("heritage-ai");
		};
		fromHash();
		window.addEventListener("hashchange", fromHash);
		window.addEventListener("hue:open-ai", fromAi);
		return () => {
			window.removeEventListener("hashchange", fromHash);
			window.removeEventListener("hue:open-ai", fromAi);
		};
	}, [openToolSection]);

	function clearSearch() {
		setQuery("");
		setSearchOpen(false);
		searchRef.current?.focus();
	}

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			if (railMenu === "tools") {
				closeTools();
			} else if (selectedId) {
				event.preventDefault();
				closeSight();
			} else if (menuOpen) {
				setMenuOpen(false);
			} else if (railMenu) {
				setRailMenu(null);
			} else if (searchOpen) {
				setSearchOpen(false);
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [closeSight, closeTools, searchOpen, selectedId, railMenu, menuOpen]);

	return (
		<main
			className={`heritage-map-shell ${styles.shell}`}
			id="main-content"
			tabIndex={-1}
		>
			<div className={styles.stage} data-popup={selected ? "true" : undefined}>
				<h1 className="sr-only">{copy.pageTitle}</h1>
				<HeritageMap
					locale={locale}
					selected={selected}
					onSelect={handleMapSelect}
					frame={frame}
					onlineBasemap={onlineBasemap}
					sourceMenuOpen={railMenu === "source"}
					onSourceMenuOpenChange={(open) => {
						if (open && railMenu === "tools") clearToolHash();
						setRailMenu(open ? "source" : null);
					}}
					zoomSlot={zoomSlot}
				/>

				<div className={styles.topLeft}>
					<div className={styles.searchRow} role="search">
						<div className={styles.searchField}>
							<input
								ref={searchRef}
								type="search"
								role="combobox"
								aria-label={copy.searchLabel}
								aria-autocomplete="list"
								aria-expanded={showResults}
								aria-activedescendant={activeOption}
								aria-controls="heritage-search-results"
								placeholder={copy.searchPlaceholder}
								value={query}
								autoComplete="off"
								onChange={(event) => {
									const next = event.target.value;
									setQuery(next);
									setActive(-1);
									setMenuOpen(false);
									setSearchOpen(next.trim().length > 0);
								}}
								onFocus={() => {
									if (query.trim().length > 0) {
										setSearchOpen(true);
									}
								}}
								onKeyDown={(event) => {
									if (!results.length) return;
									if (event.key === "ArrowDown" || event.key === "ArrowUp") {
										event.preventDefault();
										setSearchOpen(true);
										setActive(
											event.key === "ArrowDown"
												? (active + 1) % results.length
												: active <= 0
													? results.length - 1
													: active - 1,
										);
									} else if (event.key === "Enter" && showResults) {
										event.preventDefault();
										selectSight(results[active] ?? results[0]);
									}
								}}
							/>
							{query ? (
								<button
									type="button"
									className={styles.clear}
									aria-label={copy.clearSearch}
									onClick={clearSearch}
								>
									<span aria-hidden="true">×</span>
								</button>
							) : null}
						</div>
					</div>
					<nav className={styles.filters} aria-label={copy.discover}>
						<button
							type="button"
							ref={discoverRef}
							aria-expanded={menuOpen}
							aria-controls="heritage-discover-menu"
							aria-pressed={frame.all}
							onClick={frameDiscover}
						>
							{copy.allSights}
						</button>
						{sightGroups.slice(0, 4).map((group) => (
							<button
								key={group.id}
								type="button"
								aria-pressed={
									!frame.all &&
									frame.sights ===
										(group.id === "citadel" ? openingSights : group.sights)
								}
								onClick={() => frameGroup(group)}
							>
								{filterLabels[group.id] ?? group.name[locale]}
								{group.id === "citadel" ? ` (${openingSights.length})` : ""}
							</button>
						))}
					</nav>

					{menuOpen ? (
						<nav
							id="heritage-discover-menu"
							className={styles.discoverMenu}
							aria-label={copy.discover}
						>
							{sightGroups.map((group) => (
								<section key={group.id} className={styles.discoverGroup}>
									<button
										type="button"
										className={styles.groupButton}
										onClick={() => frameGroup(group)}
									>
										{group.name[locale]}
									</button>
									<ul className={styles.groupList}>
										{group.sights.map((sight) => (
											<li key={sight.id}>
												<button
													type="button"
													className={styles.sightButton}
													aria-current={
														selectedId === sight.id ? "true" : undefined
													}
													onClick={() =>
														selectSight(sight, discoverRef.current)
													}
												>
													{sight.name[locale]}
												</button>
											</li>
										))}
									</ul>
								</section>
							))}
						</nav>
					) : null}
					{showResults ? (
						<div id="heritage-search-results" className={styles.resultsPanel}>
							{results.length > 0 ? (
								<div
									className={styles.results}
									role="listbox"
									aria-label={copy.searchLabel}
								>
									{results.map((sight, index) => (
										<button
											key={sight.id}
											type="button"
											role="option"
											id={`sight-option-${sight.id}`}
											aria-selected={active === index}
											className={styles.option}
											onClick={() => selectSight(sight)}
										>
											<span className={styles.optionName}>
												{sight.name[locale]}
											</span>
											<span className={styles.optionKind}>
												{kindLabels[sight.kind][locale]}
											</span>
										</button>
									))}
								</div>
							) : (
								<div className={styles.emptyResults} role="status">
									<p>{copy.noResults}</p>
									<button type="button" onClick={clearSearch}>
										{copy.clearSearch}
									</button>
								</div>
							)}
						</div>
					) : null}
				</div>

				{notice ? (
					<p className={styles.notice} role="status">
						{notice}
					</p>
				) : null}

				{selected ? (
					<SightPopup
						key={selected.id}
						sight={selected}
						locale={locale}
						copy={copy}
						onClose={closeSight}
					/>
				) : null}

				<div className={styles.rightRail}>
					<div className={styles.controls}>
						<button
							type="button"
							className={styles.controlButton}
							onClick={frameCentre}
						>
							{copy.centre}
						</button>
						<button
							type="button"
							className={styles.controlButton}
							onClick={frameAllHue}
						>
							{copy.allHue}
						</button>
					</div>
					{/* The map portals its zoom column here: one flow, no overlap. */}
					<div ref={setZoomSlot} className={styles.zoomSlot} />
					<div className={styles.toolsAnchor}>
						<button
							ref={toolsTriggerRef}
							type="button"
							className={styles.toolsToggle}
							aria-expanded={railMenu === "tools"}
							aria-controls="heritage-tools"
							onClick={() =>
								railMenu === "tools"
									? closeTools()
									: setRailMenu((current) => toggleRailMenu(current, "tools"))
							}
						>
							{copy.tools}
							<span aria-hidden="true">{heritageToolSectionIds.length}</span>
						</button>
						{railMenu === "tools" ? (
							<div className={styles.toolsMenu} id="heritage-tools">
								<HeritageTools
									locale={locale}
									section={toolSection}
									onSection={setToolSection}
									onClose={closeTools}
									onDiscover={() => {
										closeTools();
										frameDiscover();
									}}
									selected={selected}
									data={drawerData}
									missing={drawerMissing}
									retry={() => setDrawerAttempt((value) => value + 1)}
									onlineBasemap={onlineBasemap}
								/>
							</div>
						) : null}
					</div>
				</div>
			</div>
		</main>
	);
}
