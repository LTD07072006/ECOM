"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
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
}: {
	item: NavItem;
	currentLabel?: string;
}) {
	// Next prefetches on viewport entry by default. Keep every route cold until
	// the visitor points at or focuses this link, then warm only once.
	const [prefetch, setPrefetch] = useState(false);

	function warm() {
		if (prefetch) return;
		if (!shouldIntentPrefetch(item.href, prefetchNetwork())) return;
		setPrefetch(true);
	}

	return (
		<Link
			href={item.href}
			className="site-nav-link"
			prefetch={prefetch ? null : false}
			aria-current={item.current ? "page" : undefined}
			onPointerEnter={warm}
			onPointerDown={warm}
			onFocus={warm}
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
}: {
	items: NavItem[];
	/** Renders the current page's name beside the active link; sheet only. */
	currentLabel?: string;
}) {
	return (
		<>
			{items.map((item) => (
				<IntentNavLink
					key={item.href}
					item={item}
					currentLabel={currentLabel}
				/>
			))}
		</>
	);
}

export function SiteHeader() {
	const { t } = useI18n();
	const pathname = usePathname() ?? "/";
	const disclosureRef = useRef<HTMLDetailsElement>(null);
	const items = navItems(pathname, t);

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
				href={pathname === "/" ? "#map-workspace" : "#main-content"}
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
							<Link href="/" className="site-brand" prefetch={false}>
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
								<NavLinks items={items} currentLabel={t("nav.current")} />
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
						<NavLinks items={items} />
					</nav>
				</div>
			</header>
		</>
	);
}
