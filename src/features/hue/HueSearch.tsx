"use client";

import "../../app/styles/hue-coordinates.css";
import "../../app/styles/hue-search.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Locale } from "../../lib/i18n/locale";
import { useLocale } from "../../lib/i18n/provider";
import {
	formatDms,
	formatLatLng,
	formatUtm,
	formatWgs84,
	nudgeCoordinates,
} from "./coordinates";
import {
	coordinateJump,
	formatJumpDistance,
	type JumpNeighbour,
} from "./hue-coordinate-jump";
import { type HueIconKey, mapCategoryToIconKey } from "./hue-map-icons";
import {
	type QuickFilterId,
	quickFilterCounts,
	quickFilterEntries,
	quickFilters,
	searchResultSight,
} from "./hue-quick-filters";
import { placePhoto, placePhotoAlt, placePhotoSrc } from "./IndustryArt";
import type { Data, Layer, Selection } from "./model";
import {
	type Coordinates,
	coordinatesText,
	kindLabel,
	pointProperties,
	siteTypeLabel,
} from "./points";
import { roadKindLabel, wardNames } from "./roads";
import {
	buildHueIndex,
	type HueEntry,
	type HueMatch,
	type HueRow,
	searchHue,
	stepIndex,
} from "./workspace-search";

const vi = {
	title: "Tìm phường, xã, đường, điểm",
	label: "Tìm không phân biệt dấu và hoa thường",
	// Short enough to fit the pill at 1366 px in either language.
	placeholder: "Phú Xuân, 19753, cà phê",
	hint: "Tìm theo tên, mã hành chính, loại hình, địa chỉ hoặc tọa độ (DD, DMS, UTM 48N, WGS84).",
	chipsLabel: "Lọc nhanh trên bản đồ",
	resultsLabel: "Kết quả tìm kiếm",
	photoOnly: "Có ảnh",
	photoFilterLabel: "Lọc kết quả theo ảnh",
	photoIconLabel: (name: string) => `Biểu tượng: ${name}`,
	total: (shown: string, total: string, page: string, pages: string) =>
		`Tổng ${total} kết quả · Trang ${page}/${pages} · ${shown} dòng`,
	photoTotal: (
		shown: string,
		filtered: string,
		total: string,
		page: string,
		pages: string,
	) =>
		`${filtered} kết quả có ảnh trong ${total} kết quả` +
		(pages === "0" ? "" : ` · Trang ${page}/${pages} · ${shown} dòng`),
	roles: {
		wards: "Địa bàn",
		roads: "Tuyến đường",
		pois: "Địa điểm",
		companies: "Cơ sở kinh doanh",
		city: "Thành phố",
	},
	groupLabel: (name: string, count: string) => `${name} · ${count}`,
	match: {
		type: "Khớp loại",
		code: "Khớp mã",
		address: "Khớp địa chỉ",
		coordinates: "Khớp tọa độ",
	} satisfies Record<Exclude<HueMatch, "name">, string>,
	wardCode: (code: string) => `Mã ${code}`,
	segments: (count: string) => `${count} đoạn`,
	multiWard: (count: string) => `${count} địa bàn`,
	noWard: "Chưa rõ địa bàn",
	previous: "Trang trước",
	next: "Trang sau",
	clear: "Xóa tìm kiếm",
	noResults: "Không tìm thấy kết quả",
	noResultsIn: (group: string) =>
		`Không tìm thấy kết quả trong nhóm “${group}”. Bỏ chọn nhóm để tìm tất cả.`,
	suggestions: "Thử tên không dấu, mã 5 số, tên loại hoặc địa chỉ:",
	examples: ["Phú Xuân", "19753", "cà phê", "công ty"],
	unnamed: "Chưa đặt tên",
	idle: "Gõ để tìm, dùng phím mũi tên, Enter để chọn, PageUp/PageDown để sang trang.",
	segmentHint: "Tuyến gom các đoạn liên thông cùng tên.",
	coordsColumn: "Tọa độ (Lat, Lng)",
	copyCoords: (coords: string) => `Sao chép tọa độ ${coords}`,
	copied: "Đã sao chép tọa độ.",
	jumpTitle: "Nhảy tới tọa độ",
	jumpGo: "Bay tới điểm này",
	jumpWard: (name: string, code: string) =>
		code ? `${name} · mã ${code}` : name,
	jumpNoWard: "Không thuộc phường, xã nào trong dữ liệu.",
	jumpOutside: "Ngoài TP. Huế",
	jumpOutsideDetail:
		"Tọa độ nằm ngoài vùng 15,9–16,8°N và 107,0–108,3°E, nên bản đồ không bay tới.",
	jumpNearest: "5 địa điểm và 5 cơ sở gần nhất, cách bao nhiêu mét:",
	jumpReady:
		"Đã ghim tọa độ. Nhấn Enter để trở lại ghim hoặc chọn một điểm gần đó.",
	jumpCopyFormat: (label: string) => `Sao chép ${label}`,
	jumpFinetune: "Tinh chỉnh vị trí ghim",
	jumpStepGroup: "Bước dịch ghim (mét)",
	jumpStepLabel: (meters: number) => `Bước ${meters} mét`,
	jumpNudgeNorth: (meters: number) => `Dịch ghim lên Bắc ${meters} m`,
	jumpNudgeSouth: (meters: number) => `Dịch ghim xuống Nam ${meters} m`,
	jumpNudgeWest: (meters: number) => `Dịch ghim sang Tây ${meters} m`,
	jumpNudgeEast: (meters: number) => `Dịch ghim sang Đông ${meters} m`,
	invalidCoordinate:
		"Tọa độ không hợp lệ. Nhập DD (vĩ độ, kinh độ), DMS, UTM 48N hoặc WGS84.",
};

const en: typeof vi = {
	title: "Find a ward, street or place",
	label: "Search ignores accents and letter case",
	placeholder: "Phú Xuân, 19753, coffee",
	hint: "Search by name, administrative code, class, address or coordinate (DD, DMS, UTM 48N, WGS84).",
	chipsLabel: "Quick filters on the map",
	resultsLabel: "Search results",
	photoOnly: "With photo",
	photoFilterLabel: "Filter results by photo",
	photoIconLabel: (name: string) => `Icon: ${name}`,
	total: (shown: string, total: string, page: string, pages: string) =>
		`${total} results in total · Page ${page}/${pages} · ${shown} rows`,
	photoTotal: (
		shown: string,
		filtered: string,
		total: string,
		page: string,
		pages: string,
	) =>
		`${filtered} of ${total} results with photos` +
		(pages === "0"
			? ""
			: ` · Page ${page}/${pages} · ${shown} ${shown === "1" ? "row" : "rows"}`),
	roles: {
		wards: "Wards",
		roads: "Routes",
		pois: "Places",
		companies: "Business sites",
		city: "City",
	},
	groupLabel: (name: string, count: string) => `${name} · ${count}`,
	match: {
		type: "Type match",
		code: "Code match",
		address: "Address match",
		coordinates: "Coordinate match",
	},
	wardCode: (code: string) => `Code ${code}`,
	segments: (count: string) => `${count} segments`,
	multiWard: (count: string) => `${count} wards`,
	noWard: "Ward unknown",
	previous: "Previous page",
	next: "Next page",
	clear: "Clear search",
	noResults: "No result found",
	noResultsIn: (group: string) =>
		`No result found in “${group}”. Clear that filter to search everything.`,
	suggestions: "Try an unaccented name, a 5-digit code, a class or an address:",
	examples: ["Phú Xuân", "19753", "coffee", "company"],
	unnamed: "Unnamed",
	idle: "Type to search. Arrow keys move, Enter selects, PageUp/PageDown change page.",
	segmentHint: "A route joins connected segments that share a name.",
	coordsColumn: "Coordinate (Lat, Lng)",
	copyCoords: (coords: string) => `Copy coordinate ${coords}`,
	copied: "Coordinate copied.",
	jumpTitle: "Jump to a coordinate",
	jumpGo: "Fly to this point",
	jumpWard: (name: string, code: string) =>
		code ? `${name} · code ${code}` : name,
	jumpNoWard: "No published ward holds this point.",
	jumpOutside: "Outside Huế city",
	jumpOutsideDetail:
		"The coordinate falls outside 15.9–16.8°N and 107.0–108.3°E, so the map stays where it is.",
	jumpNearest: "The five nearest places and business sites, in metres:",
	jumpReady:
		"Coordinate pinned. Press Enter to return to the pin or choose a nearby place.",
	jumpCopyFormat: (label: string) => `Copy ${label}`,
	jumpFinetune: "Fine-tune pinned coordinate",
	jumpStepGroup: "Pin nudge step (metres)",
	jumpStepLabel: (meters: number) => `${meters} metre step`,
	jumpNudgeNorth: (meters: number) => `Nudge pin north ${meters} m`,
	jumpNudgeSouth: (meters: number) => `Nudge pin south ${meters} m`,
	jumpNudgeWest: (meters: number) => `Nudge pin west ${meters} m`,
	jumpNudgeEast: (meters: number) => `Nudge pin east ${meters} m`,
	invalidCoordinate:
		"Invalid coordinates. Enter DD (lat, lng), DMS, UTM 48N or WGS84.",
};

const copy: Record<"vi" | "en", typeof vi> = { vi, en };

/** Exact-id photo for one result row, or null once it failed to load. */
export function photoForResult(
	entry: Pick<HueEntry, "key" | "feature">,
	locale: Locale,
	failed: ReadonlySet<string> = new Set(),
): { src: string; alt: string } | null {
	if (failed.has(entry.key)) return null;
	const photo = placePhoto(entry.feature);
	if (!photo) return null;
	return {
		src: placePhotoSrc(photo),
		alt: placePhotoAlt(
			photo,
			String(entry.feature.properties?.name ?? ""),
			locale,
		),
	};
}

// Inline paths stay legible even on devices without an emoji font.
const searchPaths: Record<HueIconKey, string> = {
	coffee:
		"M4 9h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h2a3 3 0 0 1 0 6h-2M7 3v3m4-3v3m4-3v3",
	utensils: "M4 3v6a3 3 0 0 0 6 0V3M7 3v18M19 21V3q-5 2-5 10h5",
	"bed-double": "M3 20V6h18v14M3 16h18M3 12h18M7 12V9h4v3m2 0V9h4v3",
	landmark: "M2 9l10-6 10 6zM5 12v6m5-6v6m4-6v6m5-6v6M2 21h20",
	"building-2": "M4 21V3h11v18m0-12h5v12M2 21h20M8 7h3m-3 4h3m-3 4h3",
	"graduation-cap": "M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7",
	hospital: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
	"map-pin":
		"M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
};

function entryIcon(entry: HueEntry): HueIconKey {
	if (entry.role === "companies") return "building-2";
	if (entry.role !== "pois") return "map-pin";
	return mapCategoryToIconKey(
		searchResultSight(entry) ? "landmark" : entry.kind,
	);
}

function SearchIcon({ icon, size = 20 }: { icon: HueIconKey; size?: number }) {
	return (
		<svg
			aria-hidden="true"
			data-icon={icon}
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.75"
			strokeLinejoin="round"
			strokeLinecap="round"
		>
			<path d={searchPaths[icon]} />
		</svg>
	);
}

export type HueSearchProps = {
	data: Data;
	visible: Record<Layer, boolean>;
	onSelect: (selection: Selection) => void;
	/** Seeds the box for a deep link, or for a test that renders one page. */
	initialQuery?: string;
	/** Seeds the display-only photo filter so one page can be rendered in tests. */
	initialPhotoOnly?: boolean;
	/**
	 * The chip the page is filtering the map by. Pass `onFilter` to let the box
	 * own the press; both are optional so a page without a map still searches.
	 */
	filter?: QuickFilterId | null;
	onFilter?: (filter: QuickFilterId | null) => void;
	/** Hide the chips where another view already owns wayfinding. */
	showChips?: boolean;
	/**
	 * A pasted coordinate the reader asked to jump to (spec §4.4). The box only
	 * parses and offers the point; the page owns the camera, the temporary pin
	 * and the ward it lands in.
	 */
	onJump?: (point: Coordinates | null) => void;
	/** Optional callback emitting `[lng, lat]` when the user nudges a jumped pin. */
	onJumpAdjust?: (next: [number, number]) => void;
	/** Optional externally updated jump point (e.g. from dragging the map marker). */
	externalJumpPoint?: Coordinates | null;
	jumpData?: Data;
};

/**
 * The floating search pill over the map (spec §2.4): a grouped, paged search
 * over the six published layers, five one-tap chips beside it, and a dropdown
 * of grouped suggestions with an icon — or a real photo thumbnail for a sight.
 *
 * Roads answer as connected same-name routes, so three "Cầu Phú Xuân" segments
 * are one row and two same-name lanes in two wards stay two rows. The parent
 * owns the selection and enables the layer that owns it; a chip only narrows
 * what this box browses, never an analysis denominator.
 */
export function HueSearch({
	data,
	visible,
	onSelect,
	initialQuery,
	initialPhotoOnly = false,
	filter,
	onFilter,
	showChips = true,
	onJump,
	onJumpAdjust,
	externalJumpPoint,
	jumpData = data,
}: HueSearchProps) {
	const locale = useLocale();
	const t = copy[locale];
	const number = useMemo(
		() => new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US"),
		[locale],
	);

	const [query, setQuery] = useState(initialQuery ?? "");
	const [page, setPage] = useState(1);
	const [active, setActive] = useState(-1);
	const [photoOnly, setPhotoOnly] = useState(initialPhotoOnly);
	const [failedPhotos, setFailedPhotos] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const markPhotoFailed = useCallback((key: string) => {
		setFailedPhotos((current) => {
			if (current.has(key)) return current;
			const next = new Set(current);
			next.add(key);
			return next;
		});
	}, []);
	/** Uncontrolled fallback, so a page that does not own the map still filters. */
	const [ownChip, setOwnChip] = useState<QuickFilterId | null>(null);
	const chip = onFilter ? (filter ?? null) : ownChip;
	const chipLabel = quickFilters.find(({ id }) => id === chip)?.label[locale];

	const [scope, setScope] = useState<"pois" | "companies">();
	useEffect(() => {
		if (scope && !visible[scope]) {
			setScope(undefined);
			setActive(-1);
			setPage(1);
		}
	}, [visible, scope]);

	const counts = useMemo(() => quickFilterCounts(data), [data]);
	const opened = Boolean(query.trim() || scope || chip);
	const [expanded, setExpanded] = useState(Boolean(initialQuery));
	/** A pasted coordinate, and the ward the published boundary puts it in. */
	const jump = useMemo(
		() => (opened ? coordinateJump(jumpData, query) : null),
		[jumpData, opened, query],
	);

	const jumpLon = jump?.inside ? jump.point.lon : null;
	const jumpLat = jump?.inside ? jump.point.lat : null;
	useEffect(() => {
		if (!externalJumpPoint) return;
		const nextText = formatLatLng(
			externalJumpPoint.lon,
			externalJumpPoint.lat,
			6,
		);
		setQuery((current) => {
			const parsed = coordinateJump(jumpData, current);
			if (
				parsed?.inside &&
				Math.abs(parsed.point.lon - externalJumpPoint.lon) < 1e-7 &&
				Math.abs(parsed.point.lat - externalJumpPoint.lat) < 1e-7
			)
				return current;
			return nextText;
		});
	}, [externalJumpPoint, jumpData]);
	useEffect(() => {
		onJump?.(
			jumpLon !== null && jumpLat !== null
				? { lon: jumpLon, lat: jumpLat }
				: null,
		);
	}, [onJump, jumpLon, jumpLat]);
	const [copied, setCopied] = useState<string | null>(null);
	const [jumpStep, setJumpStep] = useState<5 | 20 | 100>(20);
	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(null), 1600);
		return () => clearTimeout(timer);
	}, [copied]);
	// A missing or refused clipboard leaves the pair selectable, never emptied.
	const copyCoords = useCallback((coords: string) => {
		const clipboard = navigator.clipboard;
		if (!clipboard) return;
		void clipboard.writeText(coords).then(
			() => setCopied(coords),
			() => undefined,
		);
	}, []);

	const nudgeJump = useCallback(
		(northMeters: number, eastMeters: number) => {
			if (!jump) return;
			const [nextLon, nextLat] = nudgeCoordinates(
				jump.point.lon,
				jump.point.lat,
				northMeters,
				eastMeters,
			);
			const nextQuery = formatLatLng(nextLon, nextLat, 6);
			setQuery(nextQuery);
			setPage(1);
			setActive(-1);
			onJumpAdjust?.([nextLon, nextLat]);
		},
		[jump, onJumpAdjust],
	);

	// A chip only ever searches points, so the 30 444-road index stays unbuilt
	// while one is pressed.
	const indexVisible = useMemo<Record<Layer, boolean>>(
		() =>
			chip
				? {
						...visible,
						city: false,
						wards: false,
						population: false,
						roads: false,
						pois: chip !== "companies" && visible.pois,
						companies: chip === "companies" && visible.companies,
					}
				: visible,
		[visible, chip],
	);
	const index = useMemo(
		() =>
			opened ? quickFilterEntries(buildHueIndex(data, indexVisible), chip) : [],
		[data, indexVisible, opened, chip],
	);
	const names = useMemo(() => wardNames(data), [data]);
	const duplicateRoads = useMemo(() => {
		const seen = new Set<string>();
		const repeated = new Set<string>();
		for (const entry of index) {
			if (entry.role !== "roads") continue;
			if (seen.has(entry.name)) repeated.add(entry.name);
			seen.add(entry.name);
		}
		return repeated;
	}, [index]);
	const result = useMemo(
		() =>
			searchHue(index, query, {
				page,
				scope: chip ? (chip === "companies" ? "companies" : "pois") : scope,
				include: photoOnly
					? (entry) => photoForResult(entry, locale, failedPhotos) !== null
					: undefined,
			}),
		[index, query, page, scope, chip, photoOnly, locale, failedPhotos],
	);
	const { rows: visibleRows, groups: displayGroups } = result;
	useEffect(() => {
		if (active >= 0)
			document
				.getElementById(`hue-result-${active}`)
				?.scrollIntoView({ block: "nearest" });
	}, [active]);

	const place = useCallback(
		(entry: HueEntry): string => {
			if (entry.wardCodes.length === 1)
				return names.get(entry.wardCodes[0]) ?? entry.wardCodes[0];
			if (entry.wardCodes.length > 1)
				return t.multiWard(number.format(entry.wardCodes.length));
			return "";
		},
		[names, number, t],
	);

	const label = useCallback(
		(entry: HueEntry): string => {
			// A catalogued sight keeps its own localised name; the published POI row
			// carries the OSM name, which a reader usually reads in Vietnamese.
			const sight = searchResultSight(entry);
			if (sight) return sight.name[locale];
			if (entry.name) return entry.name;
			if (!entry.kind) return t.unnamed;
			const kind = kindLabel(entry.kind, locale);
			const where = place(entry);
			return where ? `${kind} · ${where}` : kind;
		},
		[locale, place, t.unnamed],
	);

	const detail = useCallback(
		(row: HueRow): string => {
			const entry = row.entry;
			const parts: string[] = [];
			const where = place(entry);
			if (entry.role === "wards") {
				if (entry.wardCodes[0]) parts.push(t.wardCode(entry.wardCodes[0]));
			} else if (entry.role === "roads") {
				if (entry.kind) parts.push(roadKindLabel(entry.kind, locale));
				if (duplicateRoads.has(entry.name) && entry.feature.properties?.id)
					parts.push(entry.feature.properties.id);
				parts.push(t.segments(number.format(entry.segments)));
				if (where) parts.push(where);
			} else if (entry.role === "pois" || entry.role === "companies") {
				// The source pair has its own monospace column and copy button.
				if (entry.kind) parts.push(kindLabel(entry.kind, locale));
				const props = entry.feature.properties;
				if (entry.role === "companies" && props?.siteType)
					parts.push(siteTypeLabel(props.siteType, locale));
				if (props?.address) parts.push(props.address);
				if (
					props?.id &&
					(entry.role === "companies" || !props.address || !props.name)
				)
					parts.push(props.id);
				if (where) parts.push(where);
			}
			if (row.match !== "name") parts.unshift(t.match[row.match]);
			return parts.join(" · ");
		},
		[locale, number, place, t, duplicateRoads],
	);

	const pick = useCallback(
		(entry: HueEntry) => {
			setExpanded(false);
			onSelect({ dataset: entry.dataset, feature: entry.feature });
			setScope(undefined);
			setQuery("");
			setPage(1);
			setActive(-1);
		},
		[onSelect],
	);

	/** A nearest point keeps the pasted coordinate in the box, so the list stays. */
	const chooseNeighbour = useCallback(
		(neighbour: JumpNeighbour) => {
			setExpanded(false);
			onSelect({ dataset: neighbour.dataset, feature: neighbour.feature });
			setScope(undefined);
			setPage(1);
			setActive(-1);
		},
		[onSelect],
	);

	/** The source pair a point row can be checked and copied against. */
	const rowCoordinates = useCallback(
		(entry: HueEntry): string | null =>
			entry.role === "pois" || entry.role === "companies"
				? coordinatesText(entry.feature)
				: null,
		[],
	);

	const clear = useCallback(() => {
		setScope(undefined);
		setQuery("");
		setPage(1);
		setActive(-1);
	}, []);

	const pressChip = useCallback(
		(id: QuickFilterId) => {
			const next = chip === id ? null : id;
			setExpanded(false);
			if (onFilter) onFilter(next);
			else setOwnChip(next);
			setScope(undefined);
			setPage(1);
			setActive(-1);
		},
		[chip, onFilter],
	);

	const goTo = useCallback((next: number) => {
		setPage(next);
		setActive(-1);
	}, []);

	const handleKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLInputElement>) => {
			const rows = visibleRows;
			if (
				(event.ctrlKey || event.metaKey) &&
				event.key.toLowerCase() === "c" &&
				rows[active] &&
				event.currentTarget.selectionStart === event.currentTarget.selectionEnd
			) {
				const coords = rowCoordinates(rows[active].entry);
				if (coords) {
					event.preventDefault();
					copyCoords(coords);
					return;
				}
			}
			if (event.key === "ArrowDown" || event.key === "ArrowUp") {
				if (!rows.length) return;
				event.preventDefault();
				setActive((current) =>
					stepIndex(current, event.key === "ArrowDown" ? 1 : -1, rows.length),
				);
				return;
			}
			if (event.key === "PageDown" || event.key === "PageUp") {
				if (result.pages <= 1) return;
				event.preventDefault();
				const delta = event.key === "PageDown" ? 1 : -1;
				goTo(Math.min(Math.max(1, result.page + delta), result.pages));
				return;
			}
			if (event.key === "Enter") {
				const picked = rows[active];
				if (picked) {
					event.preventDefault();
					pick(picked.entry);
					return;
				}
				// A pasted coordinate with no name rows under it is the jump itself.
				if (jump?.inside && onJump) {
					event.preventDefault();
					onJump(jump.point);
				}
				return;
			}
			if (event.key === "Escape") {
				setExpanded(false);
				// Escape unwinds one step: the query first, then the pressed chip.
				if (query.trim() || scope) clear();
				else if (chip) pressChip(chip);
			}
		},
		[
			active,
			copyCoords,
			rowCoordinates,
			chip,
			clear,
			goTo,
			jump,
			onJump,
			pick,
			pressChip,
			query,
			result,
			scope,
			visibleRows,
		],
	);

	return (
		<section
			className="hue-search"
			aria-labelledby="hue-search-heading"
			data-chip={chip ?? "none"}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget))
					setExpanded(false);
			}}
			// The map group zooms on +, − and 0 and clears on Escape; a keystroke in
			// the search box belongs to the box, never to the camera.
			onKeyDown={(event) => event.stopPropagation()}
		>
			<h2 className="hue-search-sr" id="hue-search-heading">
				{t.title}
			</h2>
			<div className="hue-search-pill">
				<span className="hue-search-glyph" aria-hidden="true">
					<svg
						aria-hidden="true"
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
						strokeLinecap="round"
					>
						<path d="M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0M15.5 15.5 21 21" />
					</svg>
				</span>
				<label className="hue-search-field" htmlFor="hue-search">
					<span className="hue-search-sr">{t.label}</span>
					<input
						id="hue-search"
						type="search"
						autoComplete="off"
						role="combobox"
						aria-expanded={expanded && Boolean(visibleRows.length || jump)}
						onFocus={(event) =>
							setExpanded(!event.currentTarget.dataset.returningFocus)
						}
						onClick={() => setExpanded(true)}
						aria-controls={
							visibleRows.length ? "hue-search-results" : undefined
						}
						aria-autocomplete="list"
						aria-describedby="hue-search-status"
						aria-activedescendant={
							visibleRows[active] ? `hue-result-${active}` : undefined
						}
						placeholder={t.placeholder}
						value={query}
						onChange={(event) => {
							setExpanded(true);
							setQuery(event.target.value);
							setPage(1);
							setActive(-1);
						}}
						onKeyDown={handleKeyDown}
					/>
				</label>
				{query || scope ? (
					<button
						type="button"
						className="hue-search-clear"
						onClick={() => {
							clear();
							document
								.getElementById("hue-search")
								?.focus({ preventScroll: true });
						}}
					>
						<span aria-hidden="true">×</span>
						<span className="hue-search-sr">{t.clear}</span>
					</button>
				) : null}
			</div>
			{showChips ? (
				<div
					className="hue-search-chips"
					role="group"
					aria-label={t.chipsLabel}
				>
					{quickFilters.map((option) => {
						const count = counts[option.id];
						const pressed = chip === option.id;
						const loaded =
							option.id === "companies" ? visible.companies : visible.pois;
						return (
							<button
								key={option.id}
								type="button"
								data-chip={option.id}
								aria-pressed={pressed}
								disabled={!pressed && (count === 0 || !loaded)}
								onClick={() => pressChip(option.id)}
							>
								<SearchIcon icon={option.icon} size={14} />
								<span>{option.label[locale]}</span>
								<span className="hue-search-chip-count">
									({number.format(count)})
								</span>
							</button>
						);
					})}
				</div>
			) : null}
			{chip === "sights" && (
				<span className="hue-hint">
					{locale === "vi"
						? "Danh mục gồm cả điểm chỉ có trong Khám phá, không có ghim POI."
						: "The catalogue includes discovery-only sights without POI pins."}
				</span>
			)}
			<div className="hue-search-sheet" data-open={expanded ? "true" : "false"}>
				{jump ? (
					<div
						className="hue-jump"
						data-inside={jump.inside ? "true" : "false"}
					>
						<p className="hue-jump-head">
							<span className="hue-jump-title">{t.jumpTitle}</span>
							<span className="hue-jump-point">
								{formatLatLng(jump.point.lon, jump.point.lat)}
							</span>
						</p>
						<dl className="hue-jump-formats">
							{(
								[
									{
										label: "DD",
										value: formatLatLng(jump.point.lon, jump.point.lat, 6),
									},
									{
										label: "DMS",
										value: formatDms(jump.point.lon, jump.point.lat),
									},
									{
										label: "UTM 48N",
										value: formatUtm(jump.point.lon, jump.point.lat),
									},
									{
										label: "WGS84",
										value: formatWgs84(jump.point.lon, jump.point.lat, 6),
									},
								] as const
							).map((item) => (
								<div className="hue-jump-format-row" key={item.label}>
									<dt className="hue-jump-format-label">{item.label}</dt>
									<dd className="hue-jump-format-dd">
										<code className="hue-jump-format-value">{item.value}</code>
										<button
											type="button"
											className="hue-jump-copy"
											disabled={item.value === "—"}
											data-copied={copied === item.value ? "true" : undefined}
											aria-label={t.jumpCopyFormat(item.label)}
											onClick={() => copyCoords(item.value)}
										>
											{item.label}
										</button>
									</dd>
								</div>
							))}
						</dl>
						{jump.inside ? (
							<>
								<p className="hue-jump-ward">
									{jump.wardName
										? t.jumpWard(jump.wardName, jump.wardCode)
										: t.jumpNoWard}
								</p>
								<div className="hue-jump-actions">
									<button
										type="button"
										className="hue-jump-go"
										disabled={!onJump}
										onClick={() => onJump?.(jump.point)}
									>
										{t.jumpGo}
									</button>
								</div>
								{onJumpAdjust || onJump ? (
									<div
										className="hue-jump-finetune"
										role="group"
										aria-label={t.jumpFinetune}
									>
										<div
											className="hue-jump-steps"
											role="group"
											aria-label={t.jumpStepGroup}
										>
											{([5, 20, 100] as const).map((meters) => (
												<button
													key={meters}
													type="button"
													className="hue-jump-step"
													aria-pressed={jumpStep === meters}
													aria-label={t.jumpStepLabel(meters)}
													onClick={() => setJumpStep(meters)}
												>
													{meters}m
												</button>
											))}
										</div>
										<div className="hue-jump-nudges">
											<button
												type="button"
												className="hue-jump-nudge"
												aria-label={t.jumpNudgeNorth(jumpStep)}
												onClick={() => nudgeJump(jumpStep, 0)}
											>
												N
											</button>
											<button
												type="button"
												className="hue-jump-nudge"
												aria-label={t.jumpNudgeSouth(jumpStep)}
												onClick={() => nudgeJump(-jumpStep, 0)}
											>
												S
											</button>
											<button
												type="button"
												className="hue-jump-nudge"
												aria-label={t.jumpNudgeWest(jumpStep)}
												onClick={() => nudgeJump(0, -jumpStep)}
											>
												W
											</button>
											<button
												type="button"
												className="hue-jump-nudge"
												aria-label={t.jumpNudgeEast(jumpStep)}
												onClick={() => nudgeJump(0, jumpStep)}
											>
												E
											</button>
										</div>
									</div>
								) : null}
								{jump.neighbours.length ? (
									<>
										<p className="hue-jump-lead">{t.jumpNearest}</p>
										<div className="hue-jump-list">
											{jump.neighbours.map((neighbour) => {
												const props = pointProperties(neighbour.feature);
												const name =
													props.name ||
													(props.kind
														? kindLabel(props.kind, locale)
														: t.unnamed);
												return (
													<button
														key={`${neighbour.dataset}:${props.id}`}
														type="button"
														className="hue-jump-place"
														data-dataset={neighbour.dataset}
														onClick={() => chooseNeighbour(neighbour)}
													>
														<span className="hue-jump-name">{name}</span>
														<span className="hue-jump-distance">
															{formatJumpDistance(neighbour.distanceKm, locale)}
														</span>
													</button>
												);
											})}
										</div>
									</>
								) : null}
							</>
						) : (
							<p className="hue-jump-outside">{t.jumpOutsideDetail}</p>
						)}
						<span className="hue-search-sr" role="status">
							{copied ? t.copied : ""}
						</span>
					</div>
				) : null}
				<p className="hue-search-status" id="hue-search-status" role="status">
					{visibleRows.length > 0 || (photoOnly && result.total > 0)
						? photoOnly
							? t.photoTotal(
									number.format(result.rows.length),
									number.format(result.filteredTotal),
									number.format(result.total),
									number.format(result.page),
									number.format(result.pages),
								)
							: t.total(
									number.format(result.rows.length),
									number.format(result.total),
									number.format(result.page),
									number.format(result.pages),
								)
						: jump
							? jump.inside
								? t.jumpReady
								: t.jumpOutside
							: /^\s*(?:[+-]?\d+[.°].*[,°]|(?:utm\s+|48\s*[npq]\b|wgs\s*-?\s*84\b|epsg\s*:))/i.test(
										query,
									)
								? t.invalidCoordinate
								: opened
									? chipLabel
										? t.noResultsIn(chipLabel)
										: t.noResults
									: t.idle}
				</p>
				{result.total > 0 ? (
					<div
						className="hue-search-scope hue-search-photo-filter"
						role="group"
						data-photo-filter="true"
						aria-label={t.photoFilterLabel}
					>
						<button
							type="button"
							aria-pressed={photoOnly}
							onClick={() => {
								setPhotoOnly((value) => !value);
								setPage(1);
								setActive(-1);
							}}
						>
							{t.photoOnly}
						</button>
					</div>
				) : null}
				{chip ? null : (
					<div
						className="hue-search-scope"
						role="group"
						aria-label={locale === "vi" ? "Phạm vi tìm kiếm" : "Search scope"}
					>
						{([undefined, "pois", "companies"] as const).map((layer) => (
							<button
								type="button"
								key={layer ?? "all"}
								data-layer={layer}
								aria-pressed={scope === layer}
								disabled={!!layer && !visible[layer]}
								onClick={() => {
									setScope(layer);
									goTo(1);
									document
										.getElementById("hue-search")
										?.focus({ preventScroll: true });
								}}
							>
								{layer === "companies"
									? locale === "vi"
										? "Kinh doanh"
										: "Businesses"
									: layer === "pois"
										? t.roles.pois
										: locale === "vi"
											? "Tất cả"
											: "All"}
							</button>
						))}
					</div>
				)}
				{result.rows.length > 0 ? (
					<div
						className="hue-search-results"
						id="hue-search-results"
						role="listbox"
						aria-label={t.resultsLabel}
					>
						{displayGroups.map((group) => (
							<div
								key={group.rows[0].entry.key}
								role="group"
								aria-label={t.groupLabel(
									t.roles[group.role],
									number.format(group.rows.length),
								)}
							>
								<p className="hue-search-group">
									{t.groupLabel(
										t.roles[group.role],
										number.format(group.rows.length),
									)}
								</p>
								{group.rows.map((row) => {
									const position = visibleRows.indexOf(row);
									const photo = photoForResult(row.entry, locale, failedPhotos);
									const coords = rowCoordinates(row.entry);
									return (
										<button
											key={row.entry.key}
											type="button"
											id={`hue-result-${position}`}
											role="option"
											tabIndex={-1}
											aria-selected={position === active}
											className={position === active ? "is-active" : undefined}
											onClick={() => pick(row.entry)}
										>
											<span
												className="hue-search-icon"
												role="img"
												aria-label={t.photoIconLabel(label(row.entry))}
												aria-hidden={photo ? "true" : undefined}
											>
												<SearchIcon icon={entryIcon(row.entry)} />
											</span>
											{photo ? (
												/* biome-ignore lint/performance/noImgElement: static local WebP thumbnail, no remote loader */
												<img
													className="hue-search-thumb"
													src={photo.src}
													alt={photo.alt}
													width={36}
													height={36}
													loading="lazy"
													decoding="async"
													onError={() => markPhotoFailed(row.entry.key)}
												/>
											) : null}
											<span className="hue-result-name">
												{label(row.entry)}
											</span>
											<span className="hue-result-meta">
												<span className="hue-result-detail">{detail(row)}</span>
												{coords ? (
													<span
														className="hue-result-coords"
														title={t.coordsColumn}
													>
														{coords}
														{/* One row is one option: a nested <button> would be invalid inside this
														    button, so the copy hit-area is a labelled span. Keyboard readers
														    select the row and copy the same pair from the place card. */}
														<span
															className="hue-search-copy"
															role="button"
															tabIndex={-1}
															aria-label={t.copyCoords(coords)}
															data-copied={
																copied === coords ? "true" : undefined
															}
															onClick={(event) => {
																event.preventDefault();
																event.stopPropagation();
																copyCoords(coords);
															}}
															onKeyDown={(event) => {
																if (event.key !== "Enter" && event.key !== " ")
																	return;
																event.preventDefault();
																event.stopPropagation();
																copyCoords(coords);
															}}
														>
															<span aria-hidden="true">⧉</span>
														</span>
													</span>
												) : null}
											</span>
										</button>
									);
								})}
							</div>
						))}
					</div>
				) : null}
				{result.pages > 1 ? (
					<div className="hue-search-pager">
						<button
							type="button"
							disabled={result.page <= 1}
							onClick={() => goTo(result.page - 1)}
						>
							{t.previous}
						</button>
						<button
							type="button"
							disabled={result.page >= result.pages}
							onClick={() => goTo(result.page + 1)}
						>
							{t.next}
						</button>
					</div>
				) : null}
				{opened && result.total === 0 ? (
					<>
						<p className="hue-search-status">{t.suggestions}</p>
						<div className="hue-search-pager">
							{t.examples.map((example) => (
								<button
									key={example}
									type="button"
									onClick={() => {
										setQuery(example);
										setPage(1);
										setActive(-1);
									}}
								>
									{example}
								</button>
							))}
						</div>
					</>
				) : null}
				<details className="hue-search-more">
					<summary>{t.hint}</summary>
					{t.segmentHint}{" "}
					{locale === "vi"
						? "Chấm màu: địa điểm · Vòng tím: công ty OSM · Vòng chàm: cơ sở Overture · Tên địa điểm từ mức 13, điểm kinh doanh từ 14. Chạm điểm chồng để chọn."
						: "Coloured dots: places · Purple rings: OSM companies · Indigo rings: Overture establishments · Place labels from zoom 13, business labels from 14. Tap overlapping points to choose."}
				</details>
			</div>
		</section>
	);
}
