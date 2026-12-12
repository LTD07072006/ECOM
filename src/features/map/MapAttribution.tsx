"use client";

import Link from "next/link";
import { useI18n } from "../../lib/i18n/provider";
import styles from "./MapAttribution.module.css";
import {
	attributionLinks,
	creditsLink,
	type MapBasemapProvider,
} from "./map-attribution";

/**
 * The compact credit in the map's corner. It names the basemap that is actually
 * drawing and links to the licence page; full provenance lives there.
 */
export function MapAttribution({
	provider,
	boundarySource,
}: {
	provider: MapBasemapProvider | null;
	/** The published boundary release drawn on this map, when it has one. */
	boundarySource?: { label: string; href: string | null } | null;
}) {
	const { uiLocale } = useI18n();
	const credits = creditsLink(uiLocale);
	return (
		<p className={styles.attribution} data-map-attribution={provider ?? "none"}>
			{attributionLinks(provider).map((link) => (
				<a
					key={`${link.href} ${link.label}`}
					href={link.href}
					target="_blank"
					rel="noreferrer"
				>
					{link.label}
				</a>
			))}
			{boundarySource &&
				(boundarySource.href ? (
					<a href={boundarySource.href} target="_blank" rel="noreferrer">
						{boundarySource.label}
					</a>
				) : (
					<span>{boundarySource.label}</span>
				))}
			<Link href={credits.href} prefetch={false}>
				{credits.label}
			</Link>
		</p>
	);
}
