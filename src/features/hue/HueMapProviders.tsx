"use client";

import { useEffect, useId, useRef, useState } from "react";
import "../../app/styles/hue-map-providers.css";
import { useLocale } from "../../lib/i18n/provider";
import {
	type GoogleMapType,
	googleMapsAttribution,
	googleMapTypes,
} from "./google-maps";
import {
	type BasemapSource,
	VIETMAP_PURPOSES,
	type VietmapPurpose,
} from "./hue-display-policy";
import { workspaceCopy } from "./hue-workspace-copy";

export type GoogleMapsStatus = "idle" | "loading" | "ready" | "failed";

export type HueMapProvidersProps = {
	/** The reader's recorded choice: off until they tick the box themselves. */
	enabled: boolean;
	mapType: GoogleMapType;
	status?: GoogleMapsStatus;
	onEnabledChange: (enabled: boolean) => void;
	onMapTypeChange: (mapType: GoogleMapType) => void;
};

const COPY = {
	vi: {
		legend: "Nền Google Maps",
		enable: "Bật nền Google Maps",
		ready: "Đã bật nền Google",
		loading: "Đang tải nền Google…",
		failed:
			"Nền Google không tải được. Bản đồ giữ WeMap hoặc MapLibre; bỏ chọn rồi chọn lại để thử lại.",
		types: "Kiểu nền Google",
		typeLabels: {
			roadmap: "Bản đồ",
			satellite: "Vệ tinh",
			hybrid: "Kết hợp",
		},
		privacy:
			"Chỉ tải sau khi bạn chọn. Khi bật, Google nhận vùng bản đồ đang xem, kể cả vị trí A/B bạn đã chọn; vị trí thiết bị không được gửi. Bỏ chọn để xoá lựa chọn và quay lại WeMap/MapLibre.",
		attribution:
			"Logo Google và dòng “Map data ©…” do chính Google vẽ nên luôn hiện trên khung.",
		terms: "Điều khoản Google Maps Platform",
	},
	en: {
		legend: "Google Maps basemap",
		enable: "Turn on the Google Maps basemap",
		ready: "Google basemap on",
		loading: "Loading the Google basemap…",
		failed:
			"The Google basemap could not load. The map keeps WeMap or MapLibre; clear the box and tick it again to retry.",
		types: "Google basemap type",
		typeLabels: {
			roadmap: "Roadmap",
			satellite: "Satellite",
			hybrid: "Hybrid",
		},
		privacy:
			"Loads only after you choose. While it is on, Google receives the area you are viewing, including any A/B site you picked; your device location is not sent. Clear the box to forget the choice and return to WeMap/MapLibre.",
		attribution:
			"Google's own logo and “Map data ©…” line are drawn by the API and always show on the frame.",
		terms: "Google Maps Platform terms",
	},
} as const;

/**
 * The opt-in Google provider control. Off is the default everywhere: no box
 * ticked means no script, no tile and no request. `hueMapProviders` is a native
 * checkbox plus a radio group, so keyboard, touch and a screen reader all work
 * without a custom widget.
 */
export function HueMapProviders({
	enabled,
	mapType,
	status = "idle",
	onEnabledChange,
	onMapTypeChange,
}: HueMapProvidersProps) {
	const locale = useLocale();
	const copy = COPY[locale];
	const message =
		status === "loading"
			? copy.loading
			: status === "failed"
				? copy.failed
				: enabled
					? copy.ready
					: null;
	return (
		<div className="hue-map-providers" data-google={enabled ? "on" : "off"}>
			<label className="hue-map-provider-enable">
				<input
					type="checkbox"
					name="hue-google-basemap"
					checked={enabled}
					onChange={(event) => onEnabledChange(event.currentTarget.checked)}
				/>
				<span>{copy.enable}</span>
			</label>
			<fieldset className="hue-map-provider-types" disabled={!enabled}>
				<legend className="hue-map-providers-legend">{copy.types}</legend>
				{googleMapTypes.map((value) => (
					<label className="hue-map-provider-type" key={value}>
						<input
							type="radio"
							name="hue-google-map-type"
							value={value}
							checked={value === mapType}
							disabled={!enabled}
							onChange={() => onMapTypeChange(value)}
						/>
						<span>{copy.typeLabels[value]}</span>
					</label>
				))}
			</fieldset>
			{message ? (
				<p className="hue-map-providers-status" role="status">
					{message}
				</p>
			) : null}
			<p className="hue-map-providers-note">{copy.privacy}</p>
			<p className="hue-map-providers-note">
				{copy.attribution}{" "}
				<a
					href={googleMapsAttribution.href}
					target="_blank"
					rel="noreferrer noopener"
				>
					{copy.terms}
				</a>
			</p>
		</div>
	);
}

const SOURCE_BADGES: Record<BasemapSource, string> = {
	vietmap: "VM",
	wemap: "WM",
	local: "LB",
};

export type UnifiedBasemapMenuProps = {
	/** Whether the WeMap online basemap token is available. */
	online?: boolean;
	/** Whether the server-side VIETMAP tilemap proxy is available. */
	vietmapAvailable?: boolean;
	/** Whether the built-in local MapLibre basemap is usable (default true). */
	localAvailable?: boolean;
	/** Currently requested basemap source. */
	basemap: BasemapSource;
	/** Called when the reader picks a basemap source from the menu. */
	onChange: (basemap: BasemapSource) => void;
	/** Actual rendering basemap source (may differ from `basemap` during fallback). */
	activeSource?: BasemapSource;
	/** True while the active basemap is loading. */
	loading?: boolean;
	/** Optional fallback explanation shown in the menu and trigger status. */
	fallbackReason?: string | null;
	/** Active VIETMAP display purpose when `basemap === "vietmap"`. */
	vietmapPurpose?: VietmapPurpose;
	/** Called when the reader switches VIETMAP purpose (`original` | `explore` | `analysis`). */
	onVietmapPurposeChange?: (purpose: VietmapPurpose) => void;
	/** Resets mode/layer overrides back to the defaults. */
	onResetDefaults?: () => void;
	/** True when custom overlays are turned on while in Original mode. */
	customInOriginal?: boolean;
	/** True when Original mode temporarily forced Light over another style. */
	temporaryLightOverride?: boolean;
	/** Optional retry callback when a basemap fell back. */
	onRetry?: () => void;
	/** Disables the source menu while another exclusive canvas (e.g. Google) is active. */
	disabled?: boolean;
	/** True when the map renderer failed or lacks WebGL (never show green ready dot). */
	mapError?: boolean;
	/** Optional initial open state for deterministic rendering/testing. */
	defaultOpen?: boolean;
};

export type HueBasemapMenuProps = UnifiedBasemapMenuProps;

/**
 * Unified Basemap Source Menu (§4.3) + Three VIETMAP Modes segmented control (§2.2).
 * Replaces separate WeMap / VIETMAP toggle buttons with a single accessible
 * disclosure menu listing only currently usable sources, plus a compact
 * Original / Explore / Analysis pill when VIETMAP is active.
 */
export function UnifiedBasemapMenu({
	online = false,
	vietmapAvailable = false,
	localAvailable = true,
	basemap,
	onChange,
	activeSource,
	loading = false,
	fallbackReason = null,
	vietmapPurpose = "explore",
	onVietmapPurposeChange,
	onResetDefaults,
	customInOriginal = false,
	temporaryLightOverride = false,
	onRetry,
	disabled = false,
	mapError = false,
	defaultOpen = false,
}: UnifiedBasemapMenuProps) {
	const locale = useLocale();
	const copy = workspaceCopy[locale];
	const menuCopy = copy.basemapMenu;
	const purposeCopy = copy.vietmapModes;
	const [open, setOpen] = useState(defaultOpen);
	const containerRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const menuId = useId();

	const availableSources: Record<BasemapSource, boolean> = {
		vietmap: vietmapAvailable,
		wemap: online,
		local: localAvailable,
	};
	/**
	 * WeMap is offered everywhere as an explicit choice, so its item stays in
	 * the menu when the server has no token and says why it is disabled. VIETMAP
	 * is only listed where the route offers it; local is always the fallback.
	 */
	const menuSources: BasemapSource[] = [
		...(vietmapAvailable ? (["vietmap"] as const) : []),
		"wemap",
		...(localAvailable ? (["local"] as const) : []),
	];

	const effectiveSource: BasemapSource = activeSource ?? basemap;
	const isFallback =
		Boolean(fallbackReason) ||
		(activeSource !== undefined && activeSource !== basemap);
	const activeInfo = menuCopy.sources[effectiveSource];
	const statusState = mapError
		? "error"
		: loading
			? "loading"
			: isFallback
				? "fallback"
				: "ready";

	useEffect(() => {
		if (!open) return;
		const onPointerDown = (event: PointerEvent) => {
			if (!containerRef.current?.contains(event.target as Node)) {
				setOpen(false);
			}
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.stopPropagation();
				setOpen(false);
				triggerRef.current?.focus();
			}
		};
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);

	const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		if (event.key === "Escape") {
			event.stopPropagation();
			setOpen(false);
			triggerRef.current?.focus();
			return;
		}
		if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
		const items = Array.from(
			event.currentTarget.querySelectorAll<HTMLButtonElement>(
				'[role="menuitemradio"]:not(:disabled)',
			),
		);
		if (!items.length) return;
		event.preventDefault();
		const currentIndex = items.indexOf(
			document.activeElement as HTMLButtonElement,
		);
		const delta = event.key === "ArrowDown" ? 1 : -1;
		const nextIndex =
			currentIndex === -1
				? 0
				: (currentIndex + delta + items.length) % items.length;
		items[nextIndex]?.focus();
	};

	const showVietmapModes =
		basemap === "vietmap" && typeof onVietmapPurposeChange === "function";

	return (
		<div
			className="hue-basemap-control"
			ref={containerRef}
			data-basemap-source={effectiveSource}
			data-basemap-status={statusState}
		>
			<div className="hue-basemap-menu-wrap">
				<button
					ref={triggerRef}
					type="button"
					className="hue-basemap-menu-trigger"
					aria-haspopup="menu"
					aria-expanded={open}
					aria-controls={menuId}
					aria-label={`${menuCopy.label}: ${activeInfo.name}`}
					disabled={disabled}
					onClick={() => setOpen((prev) => !prev)}
					onKeyDown={(event) => {
						if (open && event.key === "Escape") {
							event.stopPropagation();
							setOpen(false);
						}
					}}
				>
					<span
						className="hue-basemap-status-dot"
						data-state={statusState}
						aria-hidden="true"
					/>
					<span className="hue-basemap-menu-label">{activeInfo.name}</span>
					<span className="hue-basemap-chevron" aria-hidden="true">
						{open ? "▴" : "▾"}
					</span>
				</button>

				<div
					id={menuId}
					role="menu"
					aria-label={menuCopy.label}
					className="hue-basemap-menu-popover"
					hidden={!open}
					onKeyDown={handleMenuKeyDown}
				>
					{menuSources.map((source) => {
						const info = menuCopy.sources[source];
						const available = availableSources[source];
						const isActive = available && source === effectiveSource;
						const showLoading =
							available &&
							loading &&
							(source === basemap || source === effectiveSource);
						const showItemFallback =
							available && isFallback && source === effectiveSource;
						return (
							<button
								key={source}
								type="button"
								role="menuitemradio"
								aria-checked={isActive}
								aria-disabled={available ? undefined : true}
								disabled={!available}
								data-source={source}
								data-unavailable={available ? undefined : "true"}
								className={
									available
										? "hue-basemap-menu-item"
										: "hue-basemap-menu-item is-unavailable"
								}
								onClick={() => {
									if (!available) return;
									onChange(source);
									setOpen(false);
								}}
							>
								<span className="hue-basemap-menu-check" aria-hidden="true">
									{isActive ? "✓" : ""}
								</span>
								<span
									className="hue-basemap-menu-badge"
									data-source={source}
									aria-hidden="true"
								>
									{SOURCE_BADGES[source]}
								</span>
								<span className="hue-basemap-menu-body">
									<span className="hue-basemap-menu-title">{info.name}</span>
									<span className="hue-basemap-menu-desc">
										{info.description}
									</span>
									{!available ? (
										<span className="hue-basemap-menu-status is-unavailable">
											{menuCopy.unavailable[source]}
										</span>
									) : null}
									{showLoading ? (
										<span className="hue-basemap-menu-status">
											{menuCopy.loading}
										</span>
									) : null}
									{showItemFallback ? (
										<span className="hue-basemap-menu-status is-fallback">
											{menuCopy.fallback}
											{fallbackReason ? ` · ${fallbackReason}` : ""}
										</span>
									) : null}
								</span>
							</button>
						);
					})}

					{isFallback ? (
						<div className="hue-basemap-menu-fallback" role="status">
							<span>
								{menuCopy.fallback}
								{fallbackReason ? `: ${fallbackReason}` : ""}
							</span>
							{onRetry ? (
								<button
									type="button"
									className="hue-basemap-menu-retry"
									onClick={() => {
										onRetry();
										setOpen(false);
									}}
								>
									{menuCopy.retry}
								</button>
							) : null}
						</div>
					) : null}

					{basemap === "vietmap" &&
					(customInOriginal || temporaryLightOverride || onResetDefaults) ? (
						<div className="hue-basemap-menu-footer">
							{customInOriginal ? (
								<span className="hue-basemap-menu-hint">
									{menuCopy.customInOriginal}
								</span>
							) : null}
							{temporaryLightOverride ? (
								<span className="hue-basemap-menu-hint">
									{menuCopy.temporaryLightOverride}
								</span>
							) : null}
							{onResetDefaults ? (
								<button
									type="button"
									className="hue-basemap-menu-reset"
									onClick={() => {
										onResetDefaults();
										setOpen(false);
									}}
								>
									{menuCopy.resetDefaults}
								</button>
							) : null}
						</div>
					) : null}
				</div>
			</div>

			{showVietmapModes ? (
				<div
					className="hue-vietmap-purpose-pill"
					role="radiogroup"
					aria-label={purposeCopy.groupLabel}
				>
					{VIETMAP_PURPOSES.map((purpose) => {
						const item = purposeCopy.items[purpose];
						const selected = vietmapPurpose === purpose;
						return (
							<button
								key={purpose}
								type="button"
								role="radio"
								aria-checked={selected}
								data-purpose={purpose}
								className="hue-vietmap-purpose-btn"
								title={item.description}
								onClick={() => onVietmapPurposeChange(purpose)}
							>
								{item.label}
							</button>
						);
					})}
					{customInOriginal ? (
						<span
							role="status"
							className="hue-vietmap-mode-indicator"
							title={menuCopy.customInOriginal}
							aria-label={menuCopy.customInOriginal}
						>
							•
						</span>
					) : null}
					{temporaryLightOverride ? (
						<span
							role="status"
							className="hue-vietmap-mode-indicator is-override"
							title={menuCopy.temporaryLightOverride}
							aria-label={menuCopy.temporaryLightOverride}
						>
							{locale === "vi" ? "Sáng" : "Light"}
						</span>
					) : null}
					{onResetDefaults && (customInOriginal || temporaryLightOverride) ? (
						<button
							type="button"
							className="hue-vietmap-purpose-reset"
							onClick={onResetDefaults}
							title={menuCopy.resetDefaults}
						>
							{menuCopy.resetDefaults}
						</button>
					) : null}
				</div>
			) : null}
		</div>
	);
}

export const HueBasemapMenu = UnifiedBasemapMenu;
