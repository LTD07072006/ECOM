"use client";

import "./hue-attribution.css";
import { Fragment } from "react";
import type { Locale } from "../../lib/i18n/locale";
import {
	type HueAttributionProvider,
	type HueAttributionSegment,
	hueCompactBasemapAttribution,
} from "./hue-basemap-attribution";

export type HueBasemapAttributionProps = {
	provider: HueAttributionProvider;
	locale: Locale;
	googleActive?: boolean;
	extraCredits?: readonly HueAttributionSegment[];
	className?: string;
};

/**
 * Compact, single-line, always-visible legal attribution pill mounted directly
 * inside a map frame. Never hidden behind a toggle or disclosure.
 */
export function HueBasemapAttribution({
	provider,
	locale,
	googleActive = false,
	extraCredits,
	className,
}: HueBasemapAttributionProps) {
	const attribution = hueCompactBasemapAttribution({
		provider,
		locale,
		googleActive,
		extraCredits,
	});
	if (!attribution) return null;

	return (
		<aside
			className={
				className ? `hue-map-attribution ${className}` : "hue-map-attribution"
			}
			aria-label={attribution.ariaLabel}
			data-basemap={attribution.provider}
			data-testid="hue-map-attribution"
		>
			{attribution.segments.map((segment, index) => {
				const external = /^https?:\/\//.test(segment.href);
				return (
					<Fragment key={segment.href}>
						{index > 0 ? (
							<span className="hue-map-attribution-sep" aria-hidden="true">
								{" · "}
							</span>
						) : null}
						<a
							href={segment.href}
							target={external ? "_blank" : undefined}
							rel={external ? "noopener noreferrer" : undefined}
						>
							{segment.label}
						</a>
					</Fragment>
				);
			})}
		</aside>
	);
}
