"use client";

import { type ReactNode, useRef } from "react";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import {
	fill,
	type SheetSize,
	sheetSizeOrder,
	type WorkspaceCopy,
	workspaceCopy,
} from "./hue-workspace-copy";
import type { Data, Layer, Selection } from "./model";
import { PointDetail } from "./PointControls";
import { kindLabel, pointProperties } from "./points";
import { RoadDetail } from "./RoadControls";
import { clippedLengthMeters, roadKindLabel } from "./roads";
import { WardDetailMetric } from "./WardControls";
import type { WardFilters } from "./wards";
import {
	type Collections,
	featureProperties,
	wardDetail,
} from "./workspace-data";
import { isSelectionVisible } from "./workspace-search";

/**
 * Nominal collapsed sheet height in pixels, used when snapping a drag. The
 * stylesheet lets the collapsed sheet size itself (`block-size: auto`) with a
 * 12rem ceiling, so a wrapped heading is never cut in half.
 */
export const collapsedSheetHeight = 184;

/** Pixel height of each sheet size for a given viewport height. */
export function sheetHeight(size: SheetSize, viewportHeight: number): number {
	if (size === "collapsed") return collapsedSheetHeight;
	if (size === "full")
		return Math.min(viewportHeight * 0.88, viewportHeight - 64);
	return viewportHeight * 0.55;
}

/** The sheet size whose height is closest to a dragged height. */
export function nearestSheetSize(
	height: number,
	viewportHeight: number,
): SheetSize {
	return sheetSizeOrder.reduce((best, size) =>
		Math.abs(sheetHeight(size, viewportHeight) - height) <
		Math.abs(sheetHeight(best, viewportHeight) - height)
			? size
			: best,
	);
}

/** Move one step in the size order, clamped at both ends. */
export function stepSheet(size: SheetSize, direction: 1 | -1): SheetSize {
	const index = sheetSizeOrder.indexOf(size) + direction;
	return sheetSizeOrder[
		Math.min(Math.max(index, 0), sheetSizeOrder.length - 1)
	];
}

/** The one visible focus heading: the feature's own name, never translated. */
export function focusLabel(
	selection: Selection,
	locale: "vi" | "en",
	copy: WorkspaceCopy,
): string {
	const props = featureProperties(selection.feature);
	if (props.name) return props.name;
	if (selection.dataset === "roads" && props.id)
		return `${roadKindLabel(props.kind ?? "", locale)} · ${props.id}`;
	if (selection.dataset === "pois" || selection.dataset === "companies") {
		const kind = kindLabel(props.kind ?? "", locale);
		return kind ? `${copy.detail.unnamed} · ${kind}` : copy.detail.unnamed;
	}
	return copy.detail.unnamed;
}

/**
 * The two or three figures the phone sheet keeps pinned, so a selection is
 * readable without scrolling the body.
 */
export function detailGlance(
	selection: Selection,
	collections: Collections,
	locale: "vi" | "en",
	copy: WorkspaceCopy,
): string[] {
	const text = copy.detail;
	const number = (value: number) => formatNumber(locale, value);
	if (selection.dataset === "wards") {
		const detail = wardDetail(selection.feature, collections);
		const figures = [
			detail.population === null
				? null
				: fill(text.numberUnit, { count: number(detail.population) }),
			detail.areaKm2 === null
				? null
				: fill(text.areaUnit, { value: number(detail.areaKm2) }),
		];
		return figures.filter((entry): entry is string => entry !== null);
	}
	if (selection.dataset === "roads") {
		const kind = featureProperties(selection.feature).kind ?? "";
		return [
			roadKindLabel(kind, locale),
			`${Math.round(clippedLengthMeters(selection.feature))} m`,
		];
	}
	if (selection.dataset === "pois" || selection.dataset === "companies") {
		const props = pointProperties(selection.feature);
		return [
			kindLabel(props.kind, locale),
			props.address || props.ward || null,
		].filter((entry): entry is string => Boolean(entry));
	}
	return [];
}

export type HueDetailPanelProps = {
	actions?: ReactNode;
	selection: Selection | null;
	visible: Record<Layer, boolean>;
	collections: Collections;
	/** Point dataset after the point filters, for the ward figure card. */
	points: Data;
	wardFilters: WardFilters;
	sheet: SheetSize;
	onSheet: (size: SheetSize) => void;
	onClear: () => void;
	onSelect?: (selection: Selection) => void;
};

/**
 * The selection panel: one pinned focus heading with the close button, then a
 * scrollable body. Below 60rem it is a bottom sheet with three sizes that can be
 * dragged, stepped with the keyboard, or left collapsed. The map keeps its own
 * camera; closing here never asks it to move.
 */
export function HueDetailPanel({
	actions,
	selection,
	visible,
	collections,
	points,
	wardFilters,
	sheet,
	onSheet,
	onClear,
	onSelect,
}: HueDetailPanelProps) {
	const locale = useLocale();
	const copy = workspaceCopy[locale];
	const text = copy.detail;
	const section = useRef<HTMLElement>(null);
	const drag = useRef<{ startY: number; startHeight: number } | null>(null);
	const moved = useRef(false);
	const shown =
		selection && isSelectionVisible(selection, visible) ? selection : null;
	const glance = shown ? detailGlance(shown, collections, locale, copy) : [];
	const viewport = () => window.innerHeight;

	const resize = (height: number) => {
		const element = section.current;
		if (element) element.style.blockSize = `${Math.max(height, 0)}px`;
	};

	const endDrag = () => {
		if (!drag.current) return;
		drag.current = null;
		const element = section.current;
		if (!element) return;
		const height = element.getBoundingClientRect().height;
		element.style.blockSize = "";
		onSheet(nearestSheetSize(height, viewport()));
	};

	return (
		<section
			ref={section}
			className="hue-detail"
			aria-labelledby="hue-detail-heading"
			aria-live="polite"
			data-filled={selection ? "true" : "false"}
			data-sheet={sheet}
			onKeyDown={(event) => {
				if (event.key !== "Escape" || !selection) return;
				event.stopPropagation();
				onClear();
			}}
		>
			<header className="hue-detail-head">
				<button
					type="button"
					className="hue-sheet-handle"
					aria-controls="hue-detail-body"
					aria-expanded={sheet !== "collapsed"}
					aria-label={`${copy.sheet.handle} · ${copy.sheet.sizes[sheet]}`}
					onClick={() => {
						if (moved.current) {
							moved.current = false;
							return;
						}
						onSheet(stepSheet(sheet, 1));
					}}
					onPointerDown={(event) => {
						const element = section.current;
						if (!element) return;
						moved.current = false;
						drag.current = {
							startY: event.clientY,
							startHeight: element.getBoundingClientRect().height,
						};
						event.currentTarget.setPointerCapture(event.pointerId);
					}}
					onPointerMove={(event) => {
						const state = drag.current;
						if (!state) return;
						const next = state.startHeight + (state.startY - event.clientY);
						if (Math.abs(next - state.startHeight) > 8) moved.current = true;
						resize(
							Math.min(
								Math.max(next, sheetHeight("collapsed", viewport()) * 0.7),
								sheetHeight("full", viewport()),
							),
						);
					}}
					onPointerUp={endDrag}
					onPointerCancel={endDrag}
					onKeyDown={(event) => {
						const key = event.key;
						const next =
							key === "ArrowUp"
								? stepSheet(sheet, 1)
								: key === "ArrowDown"
									? stepSheet(sheet, -1)
									: key === "Home"
										? "collapsed"
										: key === "End"
											? "full"
											: null;
						if (!next) return;
						event.preventDefault();
						onSheet(next);
					}}
				>
					<span className="hue-sheet-grip" aria-hidden="true" />
					<span className="hue-sheet-size">{copy.sheet.sizes[sheet]}</span>
				</button>
				<div className="hue-detail-bar">
					<h2 id="hue-detail-heading">
						{selection ? text.heading : text.emptyHeading}
					</h2>
					{selection ? (
						<button type="button" className="hue-clear" onClick={onClear}>
							{text.clear}
						</button>
					) : null}
				</div>
				{shown ? (
					<p className="hue-focus">{focusLabel(shown, locale, copy)}</p>
				) : null}
				{shown && glance.length ? (
					<p className="hue-detail-glance" aria-hidden="true">
						{glance.map((figure) => (
							<span key={figure}>{figure}</span>
						))}
					</p>
				) : null}
			</header>
			<div className="hue-detail-body" id="hue-detail-body">
				{!selection ? (
					<p className="hue-hint">{text.emptyHint}</p>
				) : !shown ? (
					<p className="hue-hint">{text.hiddenLayer}</p>
				) : (
					<>
						{actions}
						<SelectionDetail
							onSelect={onSelect}
							selection={shown}
							collections={collections}
							copy={copy}
							locale={locale}
						/>
						{shown.dataset === "wards" ? (
							<WardDetailMetric
								data={points}
								filters={wardFilters}
								selection={shown}
							/>
						) : null}
					</>
				)}
			</div>
		</section>
	);
}

function SelectionDetail({
	selection,
	onSelect,
	collections,
	copy,
	locale,
}: {
	selection: Selection;
	onSelect?: (selection: Selection) => void;
	collections: Collections;
	copy: WorkspaceCopy;
	locale: "vi" | "en";
}) {
	const text = copy.detail;
	const number = (value: number) => formatNumber(locale, value);

	if (selection.dataset === "wards") {
		const detail = wardDetail(selection.feature, collections);
		return (
			<dl className="hue-facts">
				<div>
					<dt>{text.wardCode}</dt>
					<dd>{detail.code || text.missing}</dd>
				</div>
				<div>
					<dt>{text.population}</dt>
					<dd>
						{detail.population === null
							? text.missing
							: fill(text.numberUnit, { count: number(detail.population) })}
					</dd>
				</div>
				<div>
					<dt>{text.area}</dt>
					<dd>
						{detail.areaKm2 === null
							? text.missing
							: fill(text.areaUnit, { value: number(detail.areaKm2) })}
					</dd>
				</div>
				<div>
					<dt>{text.pois}</dt>
					<dd>
						{!collections.pois
							? text.notLoaded
							: detail.pois
								? number(detail.pois)
								: text.noPois}
					</dd>
				</div>
				<div>
					<dt>{text.companies}</dt>
					<dd>
						{!collections.companies
							? text.notLoaded
							: detail.companies
								? number(detail.companies)
								: text.noCompanies}
					</dd>
				</div>
				<div>
					<dt>{text.pcode}</dt>
					<dd>{detail.pcode ?? text.missing}</dd>
				</div>
			</dl>
		);
	}

	if (selection.dataset === "companies" || selection.dataset === "pois")
		return <PointDetail selection={selection} data={collections} />;
	if (selection.dataset === "roads")
		return (
			<RoadDetail
				onSelect={onSelect}
				selection={selection}
				data={collections}
			/>
		);

	return (
		<dl className="hue-facts">
			<div>
				<dt>{text.cityScope}</dt>
				<dd>{text.cityScopeValue}</dd>
			</div>
		</dl>
	);
}
