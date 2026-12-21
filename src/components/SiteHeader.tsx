"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { InquiryDialog } from "../features/inquiries/InquiryDialog";
import {
	prefetchNetwork,
	shouldIntentPrefetch,
} from "../features/navigation/intent-prefetch";
import { useI18n } from "../lib/i18n/provider";
import { LocaleSwitcher } from "../lib/i18n/switcher";

type NavItem = { href: string; label: string; current: boolean };

function NavPending() {
	const { pending } = useLinkStatus();
	const { t } = useI18n();
	return (
		<span
			className="site-nav-pending"
			role="status"
			data-pending={pending || undefined}
		>
			{pending && <span className="sr-only">{t("common.loading")}</span>}
		</span>
	);
}

function IntentNavLink({
	item,
	currentLabel,
	optimistic,
	onNavigateStart,
}: {
	item: NavItem;
	currentLabel?: string;
	optimistic: boolean;
	onNavigateStart: (href: string) => void;
}) {
	// Next prefetches on viewport entry by default. Keep every route cold until
	// the visitor points at or presses this link, then warm its RSC/loading shell
	// once so the actual click swaps immediately.
	const [prefetch, setPrefetch] = useState(false);

	function warm() {
		if (prefetch || item.current) return;
		if (!shouldIntentPrefetch(item.href, prefetchNetwork())) return;
		setPrefetch(true);
	}

	return (
		<Link
			href={item.href}
			className="site-nav-link"
			prefetch={prefetch ? null : false}
			aria-current={item.current ? "page" : undefined}
			data-optimistic={optimistic ? "true" : undefined}
			onPointerEnter={warm}
			onPointerDown={warm}
			onFocus={warm}
			onClick={(event) => {
				if (
					event.metaKey ||
					event.ctrlKey ||
					event.shiftKey ||
					event.altKey ||
					event.button !== 0
				) {
					return;
				}
				if (!item.current) onNavigateStart(item.href);
			}}
		>
			<span className="site-nav-link-label">{item.label}</span>
			<NavPending />
			{currentLabel && item.current && (
				<span className="site-nav-link-state">{currentLabel}</span>
			)}
		</Link>
	);
}

function NavLinks({
	items,
	currentLabel,
	pendingHref,
	onNavigateStart,
}: {
	items: NavItem[];
	/** Renders the current page's name beside the active link; sheet only. */
	currentLabel?: string;
	pendingHref: string | null;
	onNavigateStart: (href: string) => void;
}) {
	return (
		<>
			{items.map((item) => (
				<IntentNavLink
					key={item.href}
					item={item}
					currentLabel={currentLabel}
					optimistic={pendingHref === item.href}
					onNavigateStart={onNavigateStart}
				/>
			))}
		</>
	);
}

export function SiteHeader() {
	const { t, locale } = useI18n();
	const router = useRouter();
	const pathname = usePathname() ?? "/";

	const [pendingNav, setPendingNav] = useState<{
		from: string;
		to: string;
	} | null>(null);
	const pendingHref =
		pendingNav && pendingNav.from === pathname ? pendingNav.to : null;
	useEffect(() => {
		// The shared header survives Back/Forward as well as link navigation.
		if (pendingNav && pendingNav.from !== pathname) setPendingNav(null);
	}, [pathname, pendingNav]);
	useEffect(() => {
		// A completed survey write also invalidates prefetched decision data.
		const refresh = () => router.refresh();
		window.addEventListener("ecom-surveys-changed", refresh);
		return () => window.removeEventListener("ecom-surveys-changed", refresh);
	}, [router]);
	const items = [
		["/hue/atlas", "Địa bàn", "Areas"],
		["/hue", "Bản đồ Huế", "Huế map"],
		["/hue/customers", "Khách hàng", "Customers"],
		["/hue/compare", "Mặt bằng", "Sites"],
		["/hue/fieldwork", "Thực địa", "Fieldwork"],
		["/hue/heritage", "Bản sắc Huế", "Huế heritage"],
	].map(([href, vi, en]) => ({
		href,
		label: locale === "vi" ? vi : en,
		current: pathname === href,
	}));
	const isHueRoute = pathname === "/hue" || pathname.startsWith("/hue/");
	const isHeritage = pathname === "/hue/heritage";
	const handleNavigateStart = (href: string) => {
		setPendingNav({ from: pathname, to: href });
	};

	function focusMain() {
		const main = document.querySelector("main");
		if (main instanceof HTMLElement) {
			if (!main.hasAttribute("tabindex")) {
				main.setAttribute("tabindex", "-1");
			}
			main.focus();
		}
	}

	function closeOnEscape(event: React.KeyboardEvent<HTMLDetailsElement>) {
		const disclosure = event.currentTarget;
		if (event.key !== "Escape" || !disclosure?.open) return;
		disclosure.open = false;
		disclosure.querySelector("summary")?.focus();
	}

	return (
		<>
			{/* A skip link stays an anchor, not a button: it is browser fragment
			    navigation that AT expects, and focusMain only adds the focus ring. */}
			{/* biome-ignore lint/a11y/useValidAnchor: skip link is fragment navigation */}
			<a href="#main-content" className="skip-link" onClick={focusMain}>
				{t("common.skipToMain")}
			</a>
			<header className="site-header site-header--public">
				<div className="site-header-inner">
					<Link
						href="/hue"
						className="site-brand"
						prefetch={false}
						onPointerDown={(event) => {
							if (
								event.button === 0 &&
								!event.metaKey &&
								!event.ctrlKey &&
								!event.shiftKey &&
								!event.altKey &&
								!prefetchNetwork()?.saveData
							) {
								router.prefetch("/hue");
							}
						}}
						onClick={() => handleNavigateStart("/hue")}
					>
						<svg
							className="site-brand-mark"
							viewBox="0 0 24 24"
							aria-hidden="true"
							focusable="false"
						>
							<rect
								x="1"
								y="1"
								width="22"
								height="22"
								rx="5"
								fill="currentColor"
							/>
							<path
								d="m5.5 16.5 3.2-6.3 3.1 3.6 3.7-6.3"
								fill="none"
								stroke="white"
								strokeWidth="1.7"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
							<circle
								cx="15.5"
								cy="7.5"
								r="1.7"
								fill="#086b60"
								stroke="white"
								strokeWidth="1"
							/>
						</svg>
						<span>{t("home.title")}</span>
					</Link>
					{isHueRoute && (
						<span
							className="site-source-indicator"
							title={
								locale === "vi"
									? "Nền bản đồ thay đổi theo trang và lựa chọn của bạn"
									: "Map source varies by page and your selection"
							}
						>
							<span aria-hidden="true" className="site-source-dot" />
							<span className="source-default">
								{locale === "vi" ? "Bản đồ" : "Map"}
							</span>
							<span className="source-maplibre">MapLibre GL</span>
							<span className="source-wemap">WeMap SDK</span>
							<span className="source-leaflet">Leaflet</span>
							<span className="source-openlayers">OpenLayers</span>
						</span>
					)}
					{/* Keyed by route so a navigation remounts the disclosure
					    closed instead of leaving the sheet over the new page. */}
					<details
						key={pathname}
						className="site-nav-disclosure"
						onKeyDown={closeOnEscape}
					>
						<summary className="site-nav-toggle">
							{t("nav.menu")}
							<svg
								className="site-nav-toggle-icon"
								viewBox="0 0 16 16"
								width="16"
								height="16"
								aria-hidden="true"
								focusable="false"
							>
								<path
									d="M3 6l5 5 5-5"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.5"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
							</svg>
						</summary>
						<nav
							className="site-nav site-nav--sheet"
							aria-label={t("nav.mainAria")}
						>
							<NavLinks
								items={items}
								currentLabel={t("nav.current")}
								pendingHref={pendingHref}
								onNavigateStart={handleNavigateStart}
							/>
						</nav>
					</details>
					<nav
						className="site-nav site-nav--bar"
						aria-label={t("nav.mainAria")}
					>
						<NavLinks
							items={items}
							pendingHref={pendingHref}
							onNavigateStart={handleNavigateStart}
						/>
					</nav>
					<div className="site-header-actions">
						<LocaleSwitcher variant={isHeritage ? "menu" : "select"} />
						{isHueRoute && !isHeritage && (
							<button
								type="button"
								className="btn btn-quiet site-ai-trigger"
								onClick={() =>
									window.dispatchEvent(new CustomEvent("hue:open-ai"))
								}
							>
								<svg
									className="site-ai-trigger-icon"
									viewBox="0 0 16 16"
									width="15"
									height="15"
									aria-hidden="true"
									focusable="false"
								>
									<path
										d="M8 2l1.6 4.4L14 8l-4.4 1.6L8 14l-1.6-4.4L2 8l4.4-1.6L8 2z"
										fill="none"
										stroke="currentColor"
										strokeWidth="1.4"
										strokeLinejoin="round"
									/>
								</svg>
								<span>{locale === "vi" ? "Trợ lý AI" : "AI Assistant"}</span>
							</button>
						)}
						{!isHeritage && (
							<InquiryDialog
								geographyIds={[]}
								trigger={t("nav.requestSupport")}
								triggerClassName="btn btn-cta"
							/>
						)}
					</div>
				</div>
				{pendingHref && (
					<div
						className="site-nav-loading-bar"
						role="progressbar"
						aria-label={t("common.loading")}
					/>
				)}
			</header>
			{isHueRoute && (
				<nav
					className="hue-mobile-nav"
					aria-label={locale === "vi" ? "Điều hướng Huế" : "Huế navigation"}
				>
					{(
						[
							[1, "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16"],
							[0, "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"],
							[3, "M4 20V9h6v11zm10 0V4h6v16z"],
							[2, "M3 20h18M6 20V5h12v15M10 9h4m-4 4h4"],
							[5, "M2 9l10-6 10 6H2zm3 3v6m7-6v6m7-6v6M3 21h18"],
						] as const
					).map(([index, path]) => {
						const item = items[index];
						return (
							<Link
								key={item.href}
								href={item.href}
								prefetch={false}
								aria-current={item.current ? "page" : undefined}
							>
								<svg
									aria-hidden="true"
									width="18"
									height="18"
									viewBox="0 0 24 24"
									stroke="currentColor"
									fill="none"
									strokeWidth="1.75"
									strokeLinejoin="round"
								>
									<path d={path} />
								</svg>
								<span>{item.label}</span>
							</Link>
						);
					})}
				</nav>
			)}
		</>
	);
}
