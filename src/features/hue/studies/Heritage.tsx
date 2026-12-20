"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Locale } from "../../../lib/i18n/locale";
import { useLocale } from "../../../lib/i18n/provider";
import type { CreditedPhoto } from "../discovery-media";
import { mediaCredits } from "../media";
import type { Coordinates } from "../points";
import { type Sight, kindLabels, sights } from "../sights-data";
import { openingSights, searchSights, sightGroups } from "./heritage-catalog";
import { HeritageMap } from "./HeritageMap";
import styles from "./Heritage.module.css";

/**
 * Bản sắc Huế is a sight map, not the old study workspace. Every figure it
 * shows comes from the sight catalogue or the selected sight's own record;
 * it never starts a survey, loads a dataset, or writes a StudyScope.
 */

const LEGACY_QUERY_KEYS = [
	"sel",
	"radius",
	"industry",
	"ward",
	"compare",
	"survey",
] as const;

const sightById = new Map<string, Sight>(
	sights.map((sight) => [sight.id, sight]),
);

type HeritageShowcaseItem = {
	id: string;
	category: "sights" | "archive";
	title: Record<Locale, string>;
	photo: CreditedPhoto;
	point?: Coordinates;
	sightId?: string;
};

/** Verified heritage & cultural archive items from `sights-data.ts` and `media/credits.json`. */
const archiveMediaGroups = new Set(["festival", "craft", "river"]);

export const heritageShowcaseItems: readonly HeritageShowcaseItem[] = [
	...sights.map(
		(sight): HeritageShowcaseItem => ({
			id: `sight-${sight.id}`,
			category: "sights",
			title: sight.name,
			photo: sight.photo,
			point: { lon: sight.lon, lat: sight.lat },
			sightId: sight.id,
		}),
	),
	...mediaCredits
		.filter((item) => archiveMediaGroups.has(item.group))
		.map(
			(item): HeritageShowcaseItem => ({
				id: `media-${item.file}`,
				category: "archive",
				title: item.location,
				photo: item,
			}),
		),
];

type Frame = { sights: readonly Sight[]; all: boolean };

type SightGroup = {
	id: string;
	name: Record<Locale, string>;
	sights: readonly Sight[];
};

type Copy = {
	pageTitle: string;
	mapLabel: string;
	searchLabel: string;
	searchPlaceholder: string;
	clearSearch: string;
	discover: string;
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
	locale?: Locale;
	onlineBasemap?: boolean;
	/** Accepted from legacy study call sites; the sight map never reads them. */
	data?: unknown;
	scope?: unknown;
	update?: unknown;
	loadRoads?: unknown;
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
		<>
			<div
				className={styles.backdrop}
				onClick={onClose}
				role="presentation"
				aria-hidden="true"
			/>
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
						<a
							href={photo.licenseUrl}
							target="_blank"
							rel="noopener noreferrer"
						>
							{photo.license}
						</a>
						{" · "}
						<a href={photo.page} target="_blank" rel="noopener noreferrer">
							{copy.photoSource}
						</a>
					</p>
				</div>
			</section>
		</>
	);
}

export function Heritage({
	locale: localeProp,
	onlineBasemap = false,
}: HeritageProps) {
	const hookLocale = useLocale();
	const locale = localeProp ?? hookLocale;
	const copy = COPY[locale];
	const [query, setQuery] = useState("");
	const [searchOpen, setSearchOpen] = useState(false);
	const [menuOpen, setMenuOpen] = useState(false);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [frame, setFrame] = useState<Frame>(() => ({
		sights: openingSights,
		all: false,
	}));
	const searchRef = useRef<HTMLInputElement>(null);
	const selected = selectedId ? (sightById.get(selectedId) ?? null) : null;

	const results: readonly Sight[] = useMemo(() => {
		const trimmed = query.trim();
		return trimmed ? (searchSights(trimmed) as readonly Sight[]) : [];
	}, [query]);
	const groups: readonly SightGroup[] = sightGroups;
	const showResults = searchOpen && query.trim().length > 0;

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
		(sight: Sight) => {
			setSelectedId(sight.id);
			setNotice(null);
			setSearchOpen(false);
			setMenuOpen(false);
			writeUrl(sight.id);
		},
		[writeUrl],
	);

	const closeSight = useCallback(() => {
		setSelectedId(null);
		setNotice(null);
		writeUrl(null);
	}, [writeUrl]);

	const handleMapSelect = useCallback(
		(sight: Sight | null) => {
			if (sight) selectSight(sight);
			else closeSight();
		},
		[closeSight, selectSight],
	);

	const clearSelectionForFrame = useCallback(() => {
		setSelectedId(null);
		setNotice(null);
		writeUrl(null);
		setSearchOpen(false);
	}, [writeUrl]);

	function frameGroup(group: SightGroup) {
		clearSelectionForFrame();
		setFrame({ sights: group.sights, all: false });
		setMenuOpen(false);
	}

	function frameCentre() {
		clearSelectionForFrame();
		setFrame({ sights: openingSights, all: false });
		setMenuOpen(false);
	}

	function frameAllHue() {
		clearSelectionForFrame();
		setFrame({ sights: openingSights, all: true });
		setMenuOpen(false);
	}

	function clearSearch() {
		setQuery("");
		setSearchOpen(false);
		setMenuOpen(false);
		searchRef.current?.focus();
	}

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			if (selectedId) {
				event.preventDefault();
				closeSight();
			} else if (menuOpen) {
				setMenuOpen(false);
			} else if (searchOpen) {
				setSearchOpen(false);
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [closeSight, menuOpen, searchOpen, selectedId]);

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
								aria-controls="heritage-search-results"
								placeholder={copy.searchPlaceholder}
								value={query}
								autoComplete="off"
								onChange={(event) => {
									const next = event.target.value;
									setQuery(next);
									setSearchOpen(next.trim().length > 0);
									if (next.trim().length > 0) setMenuOpen(false);
								}}
								onFocus={() => {
									if (query.trim().length > 0) {
										setSearchOpen(true);
										setMenuOpen(false);
									}
								}}
								onKeyDown={(event) => {
									if (event.key === "Enter" && results[0]) {
										event.preventDefault();
										selectSight(results[0]);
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
						<button
							type="button"
							className={styles.discover}
							aria-expanded={menuOpen}
							aria-controls="heritage-discover-menu"
							onClick={() => {
								setMenuOpen((open) => !open);
								setSearchOpen(false);
							}}
						>
							{copy.discover}
						</button>
					</div>

					{showResults ? (
						<div id="heritage-search-results" className={styles.resultsPanel}>
							{results.length > 0 ? (
								<div
									className={styles.results}
									role="listbox"
									aria-label={copy.searchLabel}
								>
									{results.map((sight) => (
										<button
											key={sight.id}
											type="button"
											role="option"
											aria-selected={selectedId === sight.id}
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

					{menuOpen ? (
						<nav
							id="heritage-discover-menu"
							className={styles.discoverMenu}
							aria-label={copy.discover}
						>
							{groups.map((group) => (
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
													onClick={() => selectSight(sight)}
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
				</div>

				{notice ? (
					<p className={styles.notice} role="status">
						{notice}
					</p>
				) : null}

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

				{selected ? (
					<SightPopup
						key={selected.id}
						sight={selected}
						locale={locale}
						copy={copy}
						onClose={closeSight}
					/>
				) : null}
			</div>
		</main>
	);
}
