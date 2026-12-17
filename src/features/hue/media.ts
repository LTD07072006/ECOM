/**
 * `/hue/media` — the second photo shelf for the /hue visual upgrade.
 *
 * Eleven photographs already ship in `/hue/sights` for the destination cards.
 * This shelf adds the sixteen files the remaining tabs needed: five bonus
 * landmarks, five dishes, four craft villages, the bridge by day and one
 * Festival frame. Every file is a local WebP at 800 px wide and q72, re-encoded
 * from the verified Wikimedia Commons original; Đồi Vọng Cảnh stays at its
 * source's 500 px because upscaling would invent detail. `credits.json` is the
 * record of authorship, licence, provenance and change, and
 * `scripts/hue/check-media-credits.ts` proves the shipped bytes match it.
 *
 * Three rules the data enforces, because the alternative is a lie on screen:
 *  - `illustration: true` means a dish or product photo, never a photo of the
 *    venue it accompanies. It must carry `illustrationLabel` in the UI.
 *  - `location` says where the photo was taken, including when that is not Huế
 *    (chè in Quảng Trị, cà phê muối in Brighton) or is unrecorded (bánh bèo).
 *  - `anchorId` is the one catalogue record the photo may decorate, and each
 *    group uses its own namespace: `landmark` → OSM feature id from
 *    `pois.geojson` (null when the snapshot has no such POI, as with Ga Huế and
 *    Đồi Vọng Cảnh), `food` → dish id in `food-survey.ts`, `craft` → craft or
 *    place id in `craft-atlas.ts`, `river` → sight id in `sights-data.ts`,
 *    `festival` → none. A photo is never attached to a different POI.
 *
 * Pure module: no React, no DOM, no filesystem, safe to unit test.
 */
import businessCredits from "../../../public/hue/business-media/credits.json";
import credits from "../../../public/hue/media/credits.json";
import type { Locale } from "../../lib/i18n/locale";

/** Where a photo belongs on the page. One group per tab section. */
export const mediaGroups = [
	"landmark",
	"food",
	"craft",
	"river",
	"festival",
] as const;

export type MediaGroup = (typeof mediaGroups)[number];

export type MediaPhoto = {
	/** Path under public/, served as a static file; never a remote URL. */
	file: string;
	commons: string;
	page: string;
	author: string;
	license: string;
	licenseUrl: string;
	/** Encoded pixels; also the intrinsic size of the <img>. */
	width: number;
	height: number;
	/** Pixels of the Commons original, so a downscale can be checked. */
	sourceWidth: number;
	sourceHeight: number;
	bytes: number;
	sha256: string;
	group: MediaGroup;
	/** `YYYY-MM-DD` as stated on the file page; null when it states none. */
	capturedAt: string | null;
	/** Where the photograph was taken, as the file page supports it. */
	location: Record<Locale, string>;
	/** A dish or product photo, not the venue it sits beside. */
	illustration: boolean;
	/** Catalogue record for this group's namespace, or null when none exists. */
	anchorId: string | null;
	subject: Record<Locale, string>;
	change: Record<Locale, string>;
};

const PREFIX = "/hue/media/";

export const mediaCredits: readonly MediaPhoto[] =
	credits as readonly MediaPhoto[];

/** Stable key per asset: the file name without `/hue/media/` and `.webp`. */
export const mediaKeys: readonly string[] = mediaCredits.map((photo) =>
	photo.file.replace(PREFIX, "").replace(/\.webp$/, ""),
);

export function mediaKey(photo: MediaPhoto): string {
	return photo.file.replace(PREFIX, "").replace(/\.webp$/, "");
}

const byKey = new Map(
	mediaCredits.map((photo) => [mediaKey(photo), photo] as const),
);

export function mediaPhoto(key: string): MediaPhoto | undefined {
	return byKey.get(key);
}

export function mediaOfGroup(group: MediaGroup): readonly MediaPhoto[] {
	return mediaCredits.filter((photo) => photo.group === group);
}

/**
 * The mandatory caption for an `illustration: true` file. A dish photo is not
 * the restaurant; the card has to say so on the same line as the image.
 */
export const illustrationLabel: Record<Locale, string> = {
	vi: "Ảnh minh họa món ăn đặc trưng · không phải ảnh mặt bằng quán",
	en: "Illustrative dish photo · not a photo of the venue",
};

/** One-line credit, matching the destination cards. */
export function mediaCreditLine(photo: MediaPhoto, locale: Locale): string {
	return locale === "vi"
		? `Ảnh: ${photo.author} · ${photo.license} · Wikimedia Commons`
		: `Photo: ${photo.author} · ${photo.license} · Wikimedia Commons`;
}

/** `hiện vật chụp 2024` / `photographed 2024`, or null when the page states no date. */
export function mediaYear(photo: MediaPhoto): string | null {
	return photo.capturedAt ? photo.capturedAt.slice(0, 4) : null;
}

/**
 * `/hue/business-media` — the third shelf: a real photograph of one business
 * point, when a public photograph of that exact place exists.
 *
 * The row is the whole attribution, and it is short on purpose: `id` is the one
 * point id the photograph may decorate (a business never borrows another
 * premises' photo), `file` is a basename inside the shelf, and `source` is the
 * Commons file page it came from. `credits.json` is the record; the shelf path
 * and the credit line are built here so the card cannot drift from the file.
 */
export type CompanyMedia = {
	/** Point id (`companies`/`pois` feature id) this photograph belongs to. */
	id: string;
	/** File name inside `/hue/business-media`, never a path or a URL. */
	file: string;
	author: string;
	license: string;
	/** Commons file page the photograph was published on. */
	source: string;
	licenseUrl: string;
};

const businessPrefix = "/hue/business-media/";

export const companyMedia: readonly CompanyMedia[] =
	businessCredits as readonly CompanyMedia[];

export const companyMediaById: ReadonlyMap<string, CompanyMedia> = new Map(
	companyMedia.map((photo) => [photo.id, photo] as const),
);

/** The credited photograph for a point id, or undefined when it carries none. */
export function companyMediaFor(id: string): CompanyMedia | undefined {
	return companyMediaById.get(id);
}

/** The static URL of a credited photograph; never a remote image. */
export function companyMediaSrc(media: CompanyMedia): string {
	return `${businessPrefix}${media.file}`;
}

/** The one line under the photograph: public, author, licence, Wikimedia Commons. */
export function companyMediaCredit(
	media: CompanyMedia,
	locale: Locale,
): string {
	return locale === "vi"
		? `Ảnh địa điểm công khai · ${media.author} · ${media.license} · Wikimedia Commons`
		: `Public photo of the place · ${media.author} · ${media.license} · Wikimedia Commons`;
}

/**
 * The explicit way out for a place with no credited photograph: a Commons
 * image search for its own name. This is a lookup page the visitor opens, not
 * an image this app embeds — a thumbnail or a `File:` page would claim one
 * particular photograph of premises nobody has verified. Null for a blank name,
 * where any query would be invented.
 */
export function companyPhotoSearch(name: string): string | null {
	const query = name.trim();
	if (!query) return null;
	const url = new URL("https://commons.wikimedia.org/w/index.php");
	url.searchParams.set("search", query);
	url.searchParams.set("title", "Special:MediaSearch");
	url.searchParams.set("type", "image");
	return url.toString();
}
