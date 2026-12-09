"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { InquiryDialog } from "../features/inquiries/InquiryDialog";
import { useI18n } from "../lib/i18n/provider";
import { LocaleSwitcher } from "../lib/i18n/switcher";

export function SiteHeader() {
	const { t } = useI18n();
	const pathname = usePathname() ?? "/";

	function focusMain() {
		const main = document.querySelector("main");
		if (main instanceof HTMLElement) {
			if (!main.hasAttribute("tabindex")) {
				main.setAttribute("tabindex", "-1");
			}
			main.focus();
		}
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
					<div className="site-header-left">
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
						<nav className="site-nav" aria-label={t("nav.mainAria")}>
							<Link
								href="/"
								className="site-nav-link"
								aria-current={pathname === "/" ? "page" : undefined}
							>
								{t("nav.map")}
							</Link>
							<Link
								href="/customer-research"
								className="site-nav-link"
								aria-current={
									pathname.startsWith("/customer-research") ? "page" : undefined
								}
							>
								{t("nav.customerResearch")}
							</Link>
							<Link
								href="/decision"
								className="site-nav-link"
								aria-current={
									pathname.startsWith("/decision") ? "page" : undefined
								}
							>
								{t("home.decisionLink")}
							</Link>
							<Link
								href="/site-visit"
								className="site-nav-link"
								aria-current={
									pathname.startsWith("/site-visit") ? "page" : undefined
								}
							>
								{t("nav.siteVisit")}
							</Link>
							<Link
								href="/investor-guide"
								className="site-nav-link"
								aria-current={
									pathname.startsWith("/investor-guide") ? "page" : undefined
								}
							>
								{t("nav.investorGuide")}
							</Link>
						</nav>
					</div>
					<div className="site-header-actions">
						<LocaleSwitcher />
						<InquiryDialog
							geographyIds={[]}
							trigger={t("nav.requestSupport")}
							triggerClassName="btn btn-cta"
						/>
					</div>
				</div>
			</header>
		</>
	);
}
