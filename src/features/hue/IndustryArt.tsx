"use client";

import { type CSSProperties, type ReactNode, useState } from "react";
import {
	type CompanyMedia,
	companyMediaById,
	companyMediaCredit,
	companyMediaSrc,
} from "./media";
import {
	type IndustrySector,
	industrySector,
	type Locale,
	pointProperties,
} from "./points";
import { SightPhoto } from "./Sights";
import { type Sight, sightById } from "./sights-data";

/**
 * One drawing per industry sector, drawn for this study and never traced from
 * a map or a photograph. The caption says so: a reader must not mistake the
 * sketch for the premises the point records.
 */
const artNote: Record<Locale, string> = {
	vi: "Minh họa nhóm ngành · chưa có ảnh mặt bằng công khai · không phải mặt bằng thực tế.",
	en: "Sector illustration · no public photo of the premises · not the actual premises.",
};

const artIconLabel: Record<Locale, string> = {
	vi: "Biểu tượng nhóm ngành",
	en: "Sector icon",
};

/** The theme name on the card's top-left pill, one per drawing bucket. */
const sectorLabels: Record<IndustrySector, Record<Locale, string>> = {
	technology: { vi: "Công nghệ & điện tử", en: "Technology & electronics" },
	professional: { vi: "Dịch vụ chuyên môn", en: "Professional services" },
	home: { vi: "Nhà cửa & xây dựng", en: "Home & building" },
	industry: { vi: "Sản xuất & công nghiệp", en: "Manufacturing" },
	travel: { vi: "Du lịch", en: "Travel" },
	logistics: { vi: "Vận tải & kho bãi", en: "Transport & storage" },
	property: { vi: "Bất động sản", en: "Real estate" },
	automotive: { vi: "Ô tô", en: "Automotive" },
	workshop: { vi: "Sửa chữa & kỹ thuật", en: "Repair & technical" },
	finance: { vi: "Tài chính & ngân hàng", en: "Finance & banking" },
	legal: { vi: "Pháp lý", en: "Legal" },
	studio: { vi: "In ấn & thiết kế", en: "Print & design" },
	agriculture: { vi: "Nông nghiệp", en: "Agriculture" },
	trade: { vi: "Thương mại", en: "Trade" },
	general: { vi: "Chưa rõ nhóm ngành", en: "Unclassified sector" },
};

/**
 * §5.5: two Overture sectors read cold grey next to the warm `OSM · Thương mại`
 * plate, so their own hue warms until the whole shelf has one saturation. Kept
 * here rather than in the stylesheet: the hue belongs to the drawing it tints.
 */
export const warmSectorHue: Partial<Record<IndustrySector, string>> = {
	technology: "#8a5a12",
	professional: "#8a4526",
};

const horizon = <path d="M14 59h92" opacity="0.4" />;

const art: Record<IndustrySector, ReactNode> = {
	technology: (
		<>
			{horizon}
			<rect x="28" y="21" width="46" height="29" rx="3" />
			<path d="M22 56h50" />
			<path d="M38 45h18" />
			<rect x="80" y="29" width="14" height="27" rx="2.5" />
			<path d="M84 52h6" />
			<circle cx="87" cy="35" r="1.4" className="hue-art-accent" />
		</>
	),
	professional: (
		<>
			{horizon}
			<rect x="22" y="38" width="20" height="21" rx="1.5" />
			<path d="M27 44h10M27 49h10M27 54h6" />
			<rect x="50" y="34" width="30" height="25" rx="2.5" />
			<path d="M58 34v-4a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v4" />
			<path d="M50 45h30" className="hue-art-accent" />
			<circle cx="94" cy="30" r="8" />
			<path d="M94 30v-4M94 30l3 2" />
		</>
	),
	home: (
		<>
			{horizon}
			<path d="M26 59V37l22-16 22 16v22" />
			<path d="M40 59V46h14v13" />
			<path d="M90 59V41" />
			<path d="M90 46c0-5-4-8-8-8 0 5 3 8 8 8z" className="hue-art-accent" />
			<path d="M90 52c0-4 4-7 8-7 0 4-3 7-8 7z" />
		</>
	),
	industry: (
		<>
			{horizon}
			<path d="M22 59V37l14 6v-6l14 6v-6l14 6v22z" />
			<path d="M70 59V17h6v42" />
			<path d="M76 16c4 0 4-5 9-5" />
			<path d="M28 44h5M39 44h5M50 44h5" />
			<circle cx="73" cy="24" r="1.4" className="hue-art-accent" />
		</>
	),
	travel: (
		<>
			{horizon}
			<circle cx="48" cy="34" r="17" />
			<ellipse cx="48" cy="34" rx="7" ry="17" />
			<path d="M31 34h34M34 25h28M34 43h28" />
			<path d="M72 32l22-9-8 24-6-11z" className="hue-art-accent" />
		</>
	),
	logistics: (
		<>
			{horizon}
			<rect x="20" y="31" width="34" height="20" rx="2" />
			<path d="M54 39h10l8 8v4H54z" />
			<circle cx="32" cy="55" r="4" />
			<circle cx="64" cy="55" r="4" />
			<path d="M26 37h16M26 43h10" />
			<rect x="80" y="43" width="14" height="13" rx="1.5" />
			<path d="M87 43v13" className="hue-art-accent" />
		</>
	),
	property: (
		<>
			{horizon}
			<rect x="22" y="30" width="30" height="29" rx="1.5" />
			<rect x="56" y="21" width="24" height="38" rx="1.5" />
			<path d="M28 36h6M38 36h6M28 44h6M38 44h6M28 52h6" />
			<path d="M62 27h6M72 27h4M62 35h6M72 35h4M62 43h6M72 43h4M62 51h6" />
			<circle cx="94" cy="38" r="7" className="hue-art-accent" />
			<path d="M94 45v14M94 52h5M94 56h4" />
		</>
	),
	automotive: (
		<>
			{horizon}
			<path d="M24 47l7-13h26l10 13" />
			<path d="M20 47h66v8H20z" />
			<circle cx="36" cy="55" r="4" />
			<circle cx="70" cy="55" r="4" />
			<path d="M38 41h16" />
			<path d="M96 17v22M96 17h10l-3 4 3 4h-10" className="hue-art-accent" />
		</>
	),
	workshop: (
		<>
			{horizon}
			<circle cx="44" cy="33" r="11" />
			<circle cx="44" cy="33" r="4" className="hue-art-accent" />
			<path d="M44 22v-4M44 48v-4M33 33h-4M55 33h4M36 25l-3-3M52 44l-3-3M52 25l3-3M36 44l3-3" />
			<path d="M66 49l20-20" strokeWidth="2" />
			<path d="M84 27l7-7" strokeWidth="2.6" />
		</>
	),
	finance: (
		<>
			{horizon}
			<path d="M30 31l18-11 18 11" />
			<path d="M25 31h46v4H25z" />
			<path d="M32 35v18M42 35v18M52 35v18M62 35v18" />
			<path d="M22 58h52" />
			<circle cx="94" cy="33" r="9" />
			<path d="M94 28v10M90 31h8" className="hue-art-accent" />
		</>
	),
	legal: (
		<>
			{horizon}
			<path d="M58 25v33M48 58h20" />
			<circle cx="58" cy="21" r="3" className="hue-art-accent" />
			<path d="M31 29h54" />
			<path d="M31 29l-7 14M31 29l7 14M85 29l-7 14M85 29l7 14" />
			<path d="M24 43a7 5 0 0 0 14 0M78 43a7 5 0 0 0 14 0" />
		</>
	),
	studio: (
		<>
			{horizon}
			<rect x="26" y="33" width="40" height="18" rx="2" />
			<path d="M34 33V22h24v11" />
			<path d="M34 51h24v8H34z" />
			<circle cx="60" cy="40" r="1.5" className="hue-art-accent" />
			<path d="M80 58V30l11 7-11 7" />
			<path d="M80 58V30" />
		</>
	),
	agriculture: (
		<>
			{horizon}
			<path d="M26 59c0-16 12-28 28-28s28 12 28 28" />
			<path d="M54 59V33" />
			<path
				d="M54 40c-9 0-13-5-13-11 9 0 13 5 13 11z"
				className="hue-art-accent"
			/>
			<path d="M54 47c9 0 13-5 13-11-9 0-13 5-13 11z" />
			<circle cx="94" cy="23" r="6" />
			<path d="M94 14v-2M94 34v-2M85 23h-2M105 23h-2" />
		</>
	),
	trade: (
		<>
			{horizon}
			<path d="M30 28h48l6 11H24z" />
			<path d="M24 39c4 0 4 4 8 4s4-4 8-4 4 4 8 4 4-4 8-4 4 4 8 4 4-4 8-4 4 4 8 4" />
			<path d="M30 43v16h44V43" />
			<path d="M44 59V46h12v13" />
			<path d="M62 50h8" className="hue-art-accent" />
		</>
	),
	general: (
		<>
			{horizon}
			<path d="M60 15c-9 0-16 7-16 16 0 11 16 27 16 27s16-16 16-27c0-9-7-16-16-16z" />
			<circle cx="60" cy="31" r="5" className="hue-art-accent" />
			<path d="M44 59h32" opacity="0.55" />
		</>
	),
};

/**
 * The one exact-id photo for a published point, from the business shelf first
 * and then the sight catalogue. A nearby row's photo is never substituted.
 */
export type PlacePhoto =
	| { kind: "company"; media: CompanyMedia }
	| { kind: "sight"; sight: Sight };

export function placePhoto(
	feature: GeoJSON.Feature,
	shelf: ReadonlyMap<string, CompanyMedia> = companyMediaById,
): PlacePhoto | null {
	const { id } = pointProperties(feature);
	if (!id) return null;
	const media = shelf.get(id);
	if (media) return { kind: "company", media };
	const sight = sightById(id);
	return sight ? { kind: "sight", sight } : null;
}

export function placePhotoSrc(photo: PlacePhoto): string {
	return photo.kind === "company"
		? companyMediaSrc(photo.media)
		: photo.sight.photo.file;
}

export function placePhotoAlt(
	photo: PlacePhoto,
	name: string,
	locale: Locale,
): string {
	return photo.kind === "company"
		? name
		: `${photo.sight.name[locale]} — ${photo.sight.photo.subject[locale]}`;
}

/**
 * The media header of one place: its credited Wikimedia photograph when the id
 * is a published sight, the public photograph of these exact premises when the
 * business shelf credits one, otherwise the labelled sector card. A business
 * point never borrows a photograph of different premises, and a sight never
 * falls back to a sketch while its own file exists.
 *
 * FIX-05: a point with no local WebP draws the sketch straight away — no empty
 * cover is ever reserved for a photograph that will not come — and a file that
 * fails to decode falls back to the sketch instead of a blank frame.
 */
export function PointMedia({
	photoOnly = false,
	feature,
	locale,
}: {
	feature: GeoJSON.Feature;
	locale: Locale;
	photoOnly?: boolean;
}) {
	const { id, kind, name, source, confidence } = pointProperties(feature);
	const [failed, setFailed] = useState<string>();
	const photo = failed === id ? null : placePhoto(feature);
	if (!photo && photoOnly) return null;
	const content =
		photo?.kind === "company" ? (
			<CompanyPhoto
				media={photo.media}
				name={name}
				locale={locale}
				onError={() => setFailed(id)}
			/>
		) : photo?.kind === "sight" ? (
			<SightPhoto id={photo.sight.id} eager onError={() => setFailed(id)} />
		) : (
			<IndustryIllustration
				kind={kind}
				locale={locale}
				origin={originBadge(source, confidence)}
			/>
		);
	return photoOnly ? <div className="hue-place-cover">{content}</div> : content;
}

/**
 * The credited photograph for this exact point, from whichever published layer
 * it came from: a POI (`pois.geojson`) and a company (`companies.geojson`) are
 * looked up the same way — by the row's own id — so a hotel's photograph can
 * never land on a tour company. `shelf` is the credits map; only the tests
 * replace it, so the exact-id rule is proven before any asset ships.
 */
export function creditedPhoto(
	feature: GeoJSON.Feature,
	shelf: ReadonlyMap<string, CompanyMedia> = companyMediaById,
): CompanyMedia | undefined {
	const { id } = pointProperties(feature);
	return id ? shelf.get(id) : undefined;
}

/**
 * `Overture · 76%` or `OSM`: where the point itself comes from, so a reader can
 * weigh the card before reading the facts. Null when the record names neither.
 */
function originBadge(source: string | null, confidence: number | null) {
	if (source === "overture")
		return confidence === null
			? "Overture"
			: `Overture · ${Math.round(confidence * 100)}%`;
	return source === null ? "OSM" : source;
}

/**
 * A public photograph of these exact premises, with the one credit line the
 * licence asks for underneath it. It is the same shelf record the card links to,
 * so the picture and its attribution can never disagree.
 */
export function CompanyPhoto({
	media,
	name,
	locale,
	onError,
}: {
	media: CompanyMedia;
	name: string;
	locale: Locale;
	onError?: () => void;
}) {
	return (
		<figure className="hue-company-photo">
			{/* biome-ignore lint/performance/noImgElement: static local WebP, no remote loader */}
			<img
				src={companyMediaSrc(media)}
				alt={name}
				loading="eager"
				decoding="async"
				onError={onError}
			/>
			<figcaption>
				<a href={media.source} target="_blank" rel="noopener noreferrer">
					{locale === "vi" ? "Xem ảnh gốc" : "View original"} ↗ ·{" "}
					{companyMediaCredit(media, locale)}
				</a>{" "}
				·{" "}
				<a href={media.licenseUrl} target="_blank" rel="noopener noreferrer">
					{locale === "vi" ? "Giấy phép" : "Licence"}
				</a>{" "}
				· WebP
			</figcaption>
		</figure>
	);
}

export function IndustryIllustration({
	kind,
	locale,
	origin,
}: {
	kind: string;
	locale: Locale;
	/** `Overture · 76%` / `OSM`, when the record names a source. */
	origin?: string | null;
}) {
	const sector = industrySector(kind);
	const warm = warmSectorHue[sector];
	return (
		<figure
			className="hue-art"
			data-sector={sector}
			style={warm ? ({ "--hue-art-hue": warm } as CSSProperties) : undefined}
		>
			<span className="hue-art-pill hue-art-sector">
				{sectorLabels[sector][locale]}
			</span>
			{origin ? (
				<span className="hue-art-pill hue-art-origin">{origin}</span>
			) : null}
			<span
				className="hue-art-icon"
				role="img"
				aria-label={`${artIconLabel[locale]}: ${sectorLabels[sector][locale]}`}
			>
				<svg
					aria-hidden="true"
					focusable="false"
					role="presentation"
					stroke="currentColor"
					fill="none"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth={1.6}
					viewBox="0 0 120 72"
				>
					{art[sector]}
				</svg>
			</span>
			<figcaption>{artNote[locale]}</figcaption>
		</figure>
	);
}
