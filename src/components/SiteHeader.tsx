"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { InvestorChatWidget } from "../features/ai/InvestorChatWidget";
import { InquiryDialog } from "../features/inquiries/InquiryDialog";
import {
	prefetchNetwork,
	shouldIntentPrefetch,
} from "../features/navigation/intent-prefetch";
import { useI18n } from "../lib/i18n/provider";
import { LocaleSwitcher } from "../lib/i18n/switcher";

type NavItem = { href: string; label: string; current: boolean };

function navItems(
	pathname: string,
	t: ReturnType<typeof useI18n>["t"],
): NavItem[] {
	return [
		{ href: "/", label: t("nav.map"), current: pathname === "/" },
		{
			href: "/customer-research",
			label: t("nav.customerResearch"),
			current: pathname.startsWith("/customer-research"),
		},
		{
			href: "/decision",
			label: t("home.decisionLink"),
			current: pathname.startsWith("/decision"),
		},
		{
			href: "/site-visit",
			label: t("nav.siteVisit"),
			current: pathname.startsWith("/site-visit"),
		},
		{
			href: "/investor-guide",
			label: t("nav.investorGuide"),
			current: pathname.startsWith("/investor-guide"),
		},
	];
}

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
	const router = useRouter();
	const [prefetch, setPrefetch] = useState(false);
	const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(() => {
		return () => {
			if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
		};
	}, []);

	function warmNow(forceRoute = false) {
		if (prefetch || item.current) return;
		const network = prefetchNetwork();
		if (network?.saveData) return;
		if (!forceRoute && !shouldIntentPrefetch(item.href, network)) return;
		setPrefetch(true);
		router.prefetch(item.href);
	}

	function warmHover() {
		if (prefetch || item.current) return;
		if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
		hoverTimerRef.current = setTimeout(() => {
			hoverTimerRef.current = null;
			warmNow(false);
		}, 60);
	}

	function cancelHoverWarm() {
		if (hoverTimerRef.current) {
			clearTimeout(hoverTimerRef.current);
			hoverTimerRef.current = null;
		}
	}

	function warmPress(event: React.PointerEvent<HTMLAnchorElement>) {
		cancelHoverWarm();
		if (
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey ||
			event.button !== 0
		) {
			return;
		}
		warmNow(true);
	}

	return (
		<Link
			href={item.href}
			className="site-nav-link"
			prefetch={prefetch ? null : false}
			aria-current={item.current ? "page" : undefined}
			data-optimistic={optimistic ? "true" : undefined}
			onPointerEnter={warmHover}
			onPointerLeave={cancelHoverWarm}
			onPointerDown={warmPress}
			onFocus={() => warmNow(false)}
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
	const { t } = useI18n();
	const router = useRouter();
	const pathname = usePathname() ?? "/";
	const disclosureRef = useRef<HTMLDetailsElement>(null);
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
	const items = navItems(pathname, t);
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
		const disclosure = disclosureRef.current;
		if (event.key !== "Escape" || !disclosure?.open) return;
		disclosure.open = false;
		disclosure.querySelector("summary")?.focus();
	}

	return (
		<>
			<a
				href={
					pathname === "/"
						? "#map-workspace"
						: pathname === "/site-visit"
							? "#site-visit-main"
							: "#main-content"
				}
				className="skip-link"
				onClick={focusMain}
			>
				{t("common.skipToMain")}
			</a>
			<header className="site-header site-header--public">
				<div className="site-header-inner">
					<div className="site-header-top">
						{pathname === "/" ? (
							<h1 className="site-brand-heading">
								<Link href="/" className="site-brand" prefetch={false}>
									{t("home.title")}
								</Link>
							</h1>
						) : (
							<Link
								href="/"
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
										router.prefetch("/");
									}
								}}
								onClick={() => handleNavigateStart("/")}
							>
								{t("home.title")}
							</Link>
						)}
						{/* Keyed by route so a navigation remounts the disclosure
						    closed instead of leaving the sheet over the new page. */}
						<details
							key={pathname}
							className="site-nav-disclosure"
							ref={disclosureRef}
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
						<div className="site-header-actions">
							<LocaleSwitcher />
							<InquiryDialog
								geographyIds={[]}
								trigger={t("nav.requestSupport")}
								triggerClassName="btn btn-cta"
							/>
							<InvestorChatWidget />
						</div>
					</div>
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
				</div>
				{pendingHref && (
					<div
						className="site-nav-loading-bar"
						role="progressbar"
						aria-label={t("common.loading")}
					/>
				)}
			</header>
		</>
	);
}
