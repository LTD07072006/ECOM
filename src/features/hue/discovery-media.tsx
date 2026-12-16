"use client";

/**
 * The shared media surface of the discovery tabs.
 *
 * One shelf feeds every non-sight front: `public/hue/media/` with its record in
 * `credits.json`, read through `media.ts`. Nothing here invents a subject. The
 * file, author, licence, Commons page, subject, shooting place and archive year
 * always come from that record, so a card can never claim a photograph it does
 * not ship or a venue it was not shot at.
 *
 * Three rules the rendering enforces:
 *  - a slot with no credited file renders nothing at all, never a stand-in;
 *  - a dish photo carries `illustrationLabel` on the same block, because it is
 *    not a photo of the venue beside it;
 *  - the shooting place is always printed, including when it is not Huế or is
 *    unrecorded.
 *
 * `MediaCredit` is the single credit component the sights cards and these
 * fronts share; it accepts any credited photo record.
 */

import "../../app/styles/hue-discovery.css";
import { useLocale } from "../../lib/i18n/provider";
import { illustrationLabel, type MediaPhoto, mediaPhoto } from "./media";
import type { Sight } from "./sights-data";

/** A credited photograph: a destination card's, or one from the media shelf. */
export type CreditedPhoto = Sight["photo"] | MediaPhoto;

/**
 * Slots the five non-sight tabs read. Each value is a key in `media.ts`; the
 * slot keeps the caller independent of the file name and the shelf order.
 */
export const discoveryMediaSlots = {
	/** Trường Tiền bridge by day, for the two-bank header. */
	"river-bank": "cau-truong-tien-ngay",
	/** The river's signature dish, for the food tab. */
	"food-dish": "bun-bo-hue",
	/** A craft village photographed where the craft is sold. */
	"craft-village": "lang-huong-thuy-xuan",
	/** The 2007 festival archive frame. */
	"heritage-festival": "festival-hue",
	/** A stop the suggested itinerary actually carries. */
	"passport-place": "lang-phuoc-tich",
} as const satisfies Record<string, string | null>;

export type DiscoveryMediaSlot = keyof typeof discoveryMediaSlots;

/** The shipped, credited photograph for a slot; null while the slot is empty. */
export function discoveryPhoto(slot: DiscoveryMediaSlot): MediaPhoto | null {
	const key: string | null = discoveryMediaSlots[slot];
	return key ? (mediaPhoto(key) ?? null) : null;
}

const COPY = {
	vi: {
		credit: (author: string, license: string) => `Ảnh: ${author} · ${license}`,
		info: "Nguồn ảnh và giấy phép",
		place: "Nơi chụp",
	},
	en: {
		credit: (author: string, license: string) =>
			`Photo: ${author} · ${license}`,
		info: "Photo source and licence",
		place: "Photographed in",
	},
} as const;

/** The one-line credit every published photograph carries, plus its `ⓘ`. */
export function MediaCredit({ photo }: { photo: CreditedPhoto }) {
	const locale = useLocale();
	const copy = COPY[locale];
	// A shelf record states where it was shot; a sight record states its ward.
	const shelf = "group" in photo ? photo : null;
	return (
		<div className="hue-media-credit">
			<span className="hue-media-credit-line">
				{copy.credit(photo.author, photo.license)}
			</span>
			<details className="hue-media-info">
				<summary aria-label={copy.info}>ⓘ</summary>
				<div className="hue-media-info-body">
					{shelf ? (
						<p>
							<span className="hue-media-place">
								{copy.place}: {shelf.location[locale]}
							</span>
						</p>
					) : null}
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
 * A credited shelf photograph as an illustration: title, what it shows, where
 * it was shot, the illustration label for a dish, and the credit line.
 */
export function MediaIllustration({
	photo,
	title,
	note,
	className,
	children,
}: {
	photo: MediaPhoto;
	title?: string;
	note?: string;
	className?: string;
	/** Caller's own actions, so a map button lives in the front that owns it. */
	children?: React.ReactNode;
}) {
	const locale = useLocale();
	const copy = COPY[locale];
	return (
		<figure
			className={`hue-discovery-photo${className ? ` ${className}` : ""}`}
			data-group={photo.group}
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
				{title ? (
					<span className="hue-discovery-photo-title">{title}</span>
				) : null}
				<span className="hue-discovery-photo-subject">
					{photo.subject[locale]}
				</span>
				<span className="hue-discovery-photo-place">
					{copy.place}: {photo.location[locale]}
				</span>
				{photo.illustration ? (
					<span className="hue-discovery-photo-label">
						{illustrationLabel[locale]}
					</span>
				) : null}
				{note ? <span className="hue-discovery-photo-note">{note}</span> : null}
				<MediaCredit photo={photo} />
				{children}
			</figcaption>
		</figure>
	);
}

/** A slot-rendered photograph; renders nothing while the slot has no file. */
export function DiscoveryPhoto({
	slot,
	className,
}: {
	slot: DiscoveryMediaSlot;
	className?: string;
}) {
	const photo = discoveryPhoto(slot);
	if (!photo) return null;
	return <MediaIllustration photo={photo} className={className} />;
}
