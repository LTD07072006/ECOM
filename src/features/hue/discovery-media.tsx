"use client";

/**
 * Attachment slots for the next wave of real media on the discovery tabs.
 *
 * A slot holds the id of a released sight whose credited WebP already ships in
 * `public/hue/sights/`; `null` means no licensed photograph exists yet, so the
 * caller renders nothing rather than a stand-in image. Nothing here invents a
 * subject: the file, author, licence and Commons page always come from the
 * record the slot points at.
 *
 * To attach the next wave (Wikimedia Commons, CC BY / CC BY-SA / CC0):
 * 1. download and downscale to 800 px wide WebP (q72) under
 *    `public/hue/media/`, and add the credit row to
 *    `public/hue/media/credits.json`; the check script
 *    `scripts/hue/check-media-credits.ts` must pass;
 * 2. register the photo in a record module with the same fields as
 *    `SightPhoto` (file, commons, page, author, license, licenseUrl, width,
 *    height, bytes, sha256, subject, change);
 * 3. replace the slot's `null` below with that record's id.
 *
 * A slot with no media keeps rendering nothing, so the page never claims a
 * photograph it does not ship.
 */

import "../../app/styles/hue-discovery.css";
import { useLocale } from "../../lib/i18n/provider";
import { type Sight, sightById } from "./sights-data";

export const discoveryMediaSlots = {
	/** Trường Tiền bridge, for the two-bank comparison header. */
	"river-bank": "truong-tien",
	/** A dish of the food tab; no licensed photograph is in the repository yet. */
	"food-dish": null,
	/** A craft village or workshop; no licensed photograph is in the repository. */
	"craft-village": null,
	/** A festival scene; no licensed photograph is in the repository. */
	"heritage-festival": null,
} as const satisfies Record<string, string | null>;

export type DiscoveryMediaSlot = keyof typeof discoveryMediaSlots;

/** The shipped, credited photograph for a slot; null while the slot is empty. */
export function discoveryPhoto(
	slot: DiscoveryMediaSlot,
): Sight["photo"] | null {
	const id = discoveryMediaSlots[slot];
	return id ? (sightById(id)?.photo ?? null) : null;
}

const COPY = {
	vi: {
		credit: (author: string, license: string) => `Ảnh: ${author} · ${license}`,
		info: "Nguồn ảnh và giấy phép",
	},
	en: {
		credit: (author: string, license: string) =>
			`Photo: ${author} · ${license}`,
		info: "Photo source and licence",
	},
} as const;

/** The one-line credit every published photograph carries, plus its `ⓘ`. */
export function MediaCredit({ photo }: { photo: Sight["photo"] }) {
	const locale = useLocale();
	const copy = COPY[locale];
	return (
		<div className="hue-media-credit">
			<span className="hue-media-credit-line">
				{copy.credit(photo.author, photo.license)}
			</span>
			<details className="hue-media-info">
				<summary aria-label={copy.info}>ⓘ</summary>
				<div className="hue-media-info-body">
					<p>
						<a href={photo.page} target="_blank" rel="noopener noreferrer">
							{photo.commons}
						</a>
					</p>
					<p>
						<a
							href={photo.licenseUrl}
							target="_blank"
							rel="noopener noreferrer"
						>
							{photo.license}
						</a>{" "}
						· {photo.author}
					</p>
					<p>{photo.change[locale]}</p>
				</div>
			</details>
		</div>
	);
}

/**
 * A slot-rendered photograph. Renders nothing at all while the slot has no
 * credited file, so an empty slot can never read as a floor plan or a stock
 * picture of the place.
 */
export function DiscoveryPhoto({
	slot,
	className,
}: {
	slot: DiscoveryMediaSlot;
	className?: string;
}) {
	const locale = useLocale();
	const photo = discoveryPhoto(slot);
	if (!photo) return null;
	return (
		<figure
			className={`hue-discovery-photo${className ? ` ${className}` : ""}`}
		>
			{/* biome-ignore lint/performance/noImgElement: static local WebP, no remote loader */}
			<img
				src={photo.file}
				width={photo.width}
				height={photo.height}
				alt={photo.subject[locale]}
				loading="lazy"
				decoding="async"
			/>
			<figcaption>
				<MediaCredit photo={photo} />
			</figcaption>
		</figure>
	);
}
