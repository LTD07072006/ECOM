"use client";
import { useI18n } from "@/lib/i18n/provider";
import { type HuePage, HueSkeleton } from "./HueSkeleton";
import "../../app/styles/hue-workspace.css";
import "./studies/study.css";

export function HueRouteLoading({ page }: { page: HuePage }) {
	const { t } = useI18n();
	return (
		<main
			id="main-content"
			tabIndex={-1}
			className={
				page === "heritage"
					? "heritage-map-shell"
					: page === "map"
						? "hue-page hue-map-first"
						: "hue-page hue-study"
			}
		>
			<span role="status" className="sr-only">
				{t("common.loading")}
			</span>
			{page !== "heritage" && (
				<div
					aria-hidden="true"
					className={page === "map" ? "hue-hero" : "study-heading"}
				>
					<div className="skeleton skeleton-title" />
					<div className="skeleton skeleton-chip" />
				</div>
			)}
			<HueSkeleton page={page} />
		</main>
	);
}
