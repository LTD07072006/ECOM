"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { InvestorChatWidget } from "../features/ai/InvestorChatWidget";
import { InquiryDialog } from "../features/inquiries/InquiryDialog";
import { useI18n } from "../lib/i18n/provider";
import { LocaleSwitcher } from "../lib/i18n/switcher";

type NavItem = { href: string; label: string; current: boolean };

function navItems(
	pathname: string,
	isInternal: boolean,
	isPortal: boolean,
	t: ReturnType<typeof useI18n>["t"],
): NavItem[] {
	if (isInternal) {
		return [
			{
				href: "/internal/inquiries",
				label: t("meta.adminInquiriesTitle"),
				current: pathname.startsWith("/internal/inquiries"),
			},
			{
				href: "/internal/releases",
				label: t("meta.releaseTitle"),
				current: pathname.startsWith("/internal/releases"),
			},
			{
				href: "/projects",
				label: t("nav.projects"),
				current: pathname.startsWith("/projects"),
			},
			{ href: "/", label: t("nav.map"), current: pathname === "/" },
		];
	}
	const items: NavItem[] = [
		{ href: "/", label: t("nav.map"), current: pathname === "/" },
		{
			href: "/decision",
			label: t("home.decisionLink"),
			current: pathname.startsWith("/decision"),
		},
		{
			href: "/investor-guide",
			label: t("nav.investorGuide"),
			current: pathname.startsWith("/investor-guide"),
		},
		{
			href: "/parcels",
			label: t("nav.parcels"),
			current: pathname.startsWith("/parcels"),
		},
	];
	if (isPortal) {
		items.push({
			href: "/projects",
			label: t("nav.projects"),
			current: pathname.startsWith("/projects"),
		});
	}
	items.push({
		href: "/inquiries/status",
		label: t("status.pageLink"),
		current: pathname.startsWith("/inquiries/status"),
	});
	return items;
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
				<Link
					key={item.href}
					href={item.href}
					className="site-nav-link"
					aria-current={item.current ? "page" : undefined}
				>
					<span className="site-nav-link-label">{item.label}</span>
					{currentLabel && item.current && (
						<span className="site-nav-link-state">{currentLabel}</span>
					)}
				</Link>
			))}
		</>
	);
}

export function SiteHeader() {
	const { t } = useI18n();
	const pathname = usePathname() ?? "/";
	const disclosureRef = useRef<HTMLDetailsElement>(null);

	if (pathname === "/embed" || pathname.startsWith("/embed/")) {
		return null;
	}
	const isInternal =
		pathname === "/internal" || pathname.startsWith("/internal/");
	const isPortal = /^\/(projects|partner|field|portal)(\/|$)/.test(pathname);
	const items = navItems(pathname, isInternal, isPortal, t);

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
			<header
				className={`site-header ${
					isInternal ? "site-header--internal" : "site-header--public"
				}`}
			>
				<div className="site-header-inner">
					<div className="site-header-top">
						{pathname === "/" ? (
							<h1 className="site-brand-heading">
								<Link href="/" className="site-brand">
									{t("home.title")}
								</Link>
							</h1>
						) : (
							<Link href="/" className="site-brand">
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
							{!isInternal && (
								<InquiryDialog
									geographyIds={[]}
									trigger={t("nav.requestSupport")}
									triggerClassName="btn btn-cta"
								/>
							)}
							{!isInternal && <InvestorChatWidget />}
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
