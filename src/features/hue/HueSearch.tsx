"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import type { Data, Layer, Selection } from "./model";
import { coordinatesText, kindLabel, siteTypeLabel } from "./points";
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
	// Short enough to fit the rail's field at 1366 px in either language.
	placeholder: "Phú Xuân, 19753, cà phê",
	hint: "Tìm theo tên, mã hành chính, loại hình, địa chỉ hoặc tọa độ.",
	resultsLabel: "Kết quả tìm kiếm",
	total: (shown: string, total: string, page: string, pages: string) =>
		`Tổng ${total} kết quả · Trang ${page}/${pages} · ${shown} dòng`,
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
	suggestions: "Thử tên không dấu, mã 5 số, tên loại hoặc địa chỉ:",
	examples: ["Phú Xuân", "19753", "cà phê", "công ty"],
	unnamed: "Chưa đặt tên",
	idle: "Gõ để tìm, dùng phím mũi tên, Enter để chọn, PageUp/PageDown để sang trang.",
	segmentHint: "Tuyến gom các đoạn liên thông cùng tên.",
};

const en: typeof vi = {
	title: "Find a ward, street or place",
	label: "Search ignores accents and letter case",
	placeholder: "Phú Xuân, 19753, coffee",
	hint: "Search by name, administrative code, class, address or coordinate.",
	resultsLabel: "Search results",
	total: (shown: string, total: string, page: string, pages: string) =>
		`${total} results in total · Page ${page}/${pages} · ${shown} rows`,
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
	suggestions: "Try an unaccented name, a 5-digit code, a class or an address:",
	examples: ["Phú Xuân", "19753", "coffee", "company"],
	unnamed: "Unnamed",
	idle: "Type to search. Arrow keys move, Enter selects, PageUp/PageDown change page.",
	segmentHint: "A route joins connected segments that share a name.",
};

const copy: Record<"vi" | "en", typeof vi> = { vi, en };

export type HueSearchProps = {
	data: Data;
	visible: Record<Layer, boolean>;
	onSelect: (selection: Selection) => void;
	/** Seeds the box for a deep link, or for a test that renders one page. */
	initialQuery?: string;
};

/**
 * Grouped, paged search over the six published layers. Roads answer as
 * connected same-name routes, so three "Cầu Phú Xuân" segments are one row and
 * two same-name lanes in two wards stay two rows. The parent owns the selection
 * and enables the layer that owns it.
 */
export function HueSearch({
	data,
	visible,
	onSelect,
	initialQuery,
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

	const [scope, setScope] = useState<"pois" | "companies">();
	useEffect(() => {
		if (scope && !visible[scope]) {
			setScope(undefined);
			setActive(-1);
			setPage(1);
		}
	}, [visible, scope]);
	const searching = Boolean(query.trim() || scope);
	const index = useMemo(
		() =>
			searching
				? buildHueIndex(scope ? { [scope]: data[scope] } : data, visible)
				: [],
		[data, visible, searching, scope],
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
		() => searchHue(index, query, { page, scope }),
		[index, query, page, scope],
	);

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
				if (entry.role === "companies") {
					const coords = coordinatesText(entry.feature);
					if (coords)
						parts.push(
							locale === "vi"
								? `Vĩ độ, kinh độ: ${coords}`
								: `Latitude, longitude: ${coords}`,
						);
				}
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
			onSelect({ dataset: entry.dataset, feature: entry.feature });
			setScope(undefined);
			setQuery("");
			setPage(1);
			setActive(-1);
		},
		[onSelect],
	);

	const clear = useCallback(() => {
		setScope(undefined);
		setQuery("");
		setPage(1);
		setActive(-1);
	}, []);

	const goTo = useCallback((next: number) => {
		setPage(next);
		setActive(-1);
	}, []);

	const handleKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLInputElement>) => {
			const rows = result.rows;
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
				if (!picked) return;
				event.preventDefault();
				pick(picked.entry);
				return;
			}
			if (event.key === "Escape") clear();
		},
		[active, clear, goTo, pick, result.page, result.pages, result.rows],
	);

	return (
		<section className="hue-panel" aria-labelledby="hue-search-heading">
			<h2 id="hue-search-heading">{t.title}</h2>
			<label className="hue-field" htmlFor="hue-search">
				<span>{t.label}</span>
				<input
					id="hue-search"
					type="search"
					autoComplete="off"
					role="combobox"
					aria-expanded={result.rows.length > 0}
					aria-controls={result.rows.length ? "hue-search-results" : undefined}
					aria-autocomplete="list"
					aria-describedby="hue-search-status"
					aria-activedescendant={
						result.rows[active] ? `hue-result-${active}` : undefined
					}
					placeholder={t.placeholder}
					value={query}
					onChange={(event) => {
						setQuery(event.target.value);
						setPage(1);
						setActive(-1);
					}}
					onKeyDown={handleKeyDown}
				/>
			</label>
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
			<p className="hue-hint" id="hue-search-status" role="status">
				{result.total > 0
					? t.total(
							number.format(result.rows.length),
							number.format(result.total),
							number.format(result.page),
							number.format(result.pages),
						)
					: searching
						? t.noResults
						: t.idle}
			</p>
			{searching ? (
				<button type="button" className="hue-clear" onClick={clear}>
					{t.clear}
				</button>
			) : null}
			{result.rows.length > 0 ? (
				<div
					className="hue-results"
					id="hue-search-results"
					role="listbox"
					aria-label={t.resultsLabel}
				>
					{result.groups.map((group) => (
						<div
							key={group.rows[0].entry.key}
							role="group"
							aria-label={t.groupLabel(
								t.roles[group.role],
								number.format(group.rows.length),
							)}
						>
							<p className="hue-hint">
								{t.groupLabel(
									t.roles[group.role],
									number.format(group.rows.length),
								)}
							</p>
							{group.rows.map((row) => {
								const position = result.rows.indexOf(row);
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
										<span className="hue-result-name">{label(row.entry)}</span>
										<span className="hue-result-detail">{detail(row)}</span>
									</button>
								);
							})}
						</div>
					))}
				</div>
			) : null}
			{result.pages > 1 ? (
				<div>
					<button
						type="button"
						className="hue-clear"
						disabled={result.page <= 1}
						onClick={() => goTo(result.page - 1)}
					>
						{t.previous}
					</button>
					<button
						type="button"
						className="hue-clear"
						disabled={result.page >= result.pages}
						onClick={() => goTo(result.page + 1)}
					>
						{t.next}
					</button>
				</div>
			) : null}
			{query.trim() && result.total === 0 ? (
				<>
					<p className="hue-hint">{t.suggestions}</p>
					{t.examples.map((example) => (
						<button
							key={example}
							type="button"
							className="hue-clear"
							onClick={() => {
								setQuery(example);
								setPage(1);
								setActive(-1);
							}}
						>
							{example}
						</button>
					))}
				</>
			) : null}
			<details className="hue-hint">
				<summary>{t.hint}</summary>
				{t.segmentHint}{" "}
				{locale === "vi"
					? "Chấm màu: địa điểm · Vòng tím: công ty OSM · Vòng chàm: cơ sở Overture · Tên địa điểm từ mức 13, điểm kinh doanh từ 14. Chạm điểm chồng để chọn."
					: "Coloured dots: places · Purple rings: OSM companies · Indigo rings: Overture establishments · Place labels from zoom 13, business labels from 14. Tap overlapping points to choose."}
			</details>
		</section>
	);
}
