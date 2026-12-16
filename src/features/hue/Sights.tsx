"use client";

import { useState } from "react";
import "../../app/styles/hue-sights.css";
import { useLocale } from "../../lib/i18n/provider";
import type { Data, Selection } from "./model";
import {
	allSightSelections,
	directionsUrl,
	isSightSelected,
	kindLabels,
	type Sight,
	sightById,
	sightSelection,
	sights,
	sightWardName,
} from "./sights-data";

const COPY = {
	vi: {
		heading: "Điểm tham quan nổi bật",
		shortLede:
			"Mỗi thẻ là một ảnh thật từ Wikimedia Commons, kèm tên địa danh, phường và ba thao tác.",
		about: "Nguồn & phương pháp",
		lede: "Mỗi điểm có một ảnh thật từ Wikimedia Commons, ghi tác giả, giấy phép và trang tệp; toạ độ lấy từ lớp POI đã phát hành hoặc đối tượng OSM. Điểm đánh dấu là điểm đại diện cho khu vực, không phải cổng hay lối vào.",
		hint: "Ảnh chỉ cho biết cảnh đã chụp, không xác nhận giờ mở cửa, giá vé hay tình trạng hiện tại. Ảnh đã được thu nhỏ và chuyển định dạng, nên phần ghi công nêu rõ thay đổi.",
		showAll: "Hiện tất cả trên bản đồ",
		shown: (count: number) => `Đã gửi ${count} điểm sang bản đồ.`,
		none: "Chưa có điểm nào có toạ độ để hiện trên bản đồ.",
		onMap: "Xem trên bản đồ",
		save: "Lưu lộ trình",
		directions: "Chỉ đường",
		directionsOnMap: "Chỉ đường trên bản đồ",
		source: "Nguồn",
		localAnchor: "toạ độ OSM ngoài lớp POI",
		photoBy: (author: string, license: string) => `Ảnh: ${author} · ${license}`,
		photoInfo: "Nguồn ảnh, giấy phép và dữ kiện của điểm này",
		photoFile: "Tệp gốc trên Wikimedia Commons",
		photoChange: "Thay đổi",
		headingId: "hue-sights-title",
	},
	en: {
		heading: "Landmark sights",
		shortLede:
			"Every card is a real Wikimedia Commons photograph with the place name, its ward and three actions.",
		about: "Sources & method",
		lede: "Every sight carries a real Wikimedia Commons photograph with its author, licence and file page; coordinates come from the published POI layer or from OSM. The marker is a representative point for the area, not a gate or entrance.",
		hint: "A photograph shows only what was framed, never opening hours, ticket prices or current condition. Each file was downscaled and re-encoded, so its credit line states the change.",
		showAll: "Show all on the map",
		shown: (count: number) => `Sent ${count} points to the map.`,
		none: "No sight has coordinates to show on the map yet.",
		onMap: "Show on the map",
		save: "Save to itinerary",
		directions: "Directions",
		directionsOnMap: "Directions on the map",
		source: "Source",
		localAnchor: "OSM coordinates outside the POI layer",
		photoBy: (author: string, license: string) =>
			`Photo: ${author} · ${license}`,
		photoInfo: "Photo source, licence and the facts for this sight",
		photoFile: "Original file on Wikimedia Commons",
		photoChange: "Change",
		headingId: "hue-sights-title",
	},
} as const;

export type SightsProps = {
	data: Data;
	selection: Selection | null;
	onSelect: (s: Selection) => void;
	onShow: (list: Selection[]) => void;
	onSave: (s: Selection) => void;
	/**
	 * Draw directions to this sight on the map. Optional: without a parent seam
	 * the same action falls back to the external directions link, so a card is
	 * never left with a dead button.
	 */
	onDirections?: (s: Selection) => void;
};

/** How many card photographs the gallery's first screenful holds. */
const firstScreenful = 8;

/**
 * The first screenful of the gallery, as the cards ship it. A reader spends a
 * while on the comparison tab before this gallery mounts, so these eight
 * photographs are fetched there: the cards then draw finished images instead of
 * the empty frames a lazy `<img>` leaves behind.
 */
export const sightPreloads: readonly Sight["photo"][] = sights
	.slice(0, firstScreenful)
	.map((sight) => sight.photo);

/**
 * `as="image"` hints for `sightPreloads`; React hoists them into `<head>`.
 * `fetchpriority="low"` keeps them off the bandwidth the five GeoJSON layers and
 * the basemap need, because the gallery is one tab away, not on screen yet.
 */
export function SightPreload() {
	return (
		<>
			{sightPreloads.map((photo) => (
				<link
					key={photo.file}
					rel="preload"
					as="image"
					href={photo.file}
					fetchPriority="low"
				/>
			))}
		</>
	);
}

/** One credited photograph for the detail panel; null when the id is unknown. */
export function SightPhoto({
	id,
	eager = false,
	onError,
}: {
	id: string;
	/** The place card's own cover is on screen at once; the gallery defers. */
	eager?: boolean;
	/** A file that fails to decode lets the card swap in its sector sketch. */
	onError?: () => void;
}) {
	const locale = useLocale();
	const sight = sightById(id);
	if (!sight) return null;
	const { photo } = sight;
	const copy = COPY[locale];
	return (
		<figure className="hue-sight-photo">
			{/* biome-ignore lint/performance/noImgElement: static local WebP, no remote loader */}
			<img
				src={photo.file}
				width={photo.width}
				height={photo.height}
				alt={`${sight.name[locale]} — ${photo.subject[locale]}`}
				loading={eager ? "eager" : "lazy"}
				decoding="async"
				onError={onError}
			/>
			<figcaption>
				{/* The card title can be the source's romanised name; the sight record
				    always states the Vietnamese one. */}
				<strong>{sight.name[locale]}</strong>
				<a href={photo.page} target="_blank" rel="noopener noreferrer">
					{copy.photoFile}: {photo.commons}
				</a>
				<span>{copy.photoBy(photo.author, photo.license)}</span>
				<span>
					<a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer">
						{photo.license}
					</a>
				</span>
				<span>
					{copy.photoChange}: {photo.change[locale]}
				</span>
			</figcaption>
		</figure>
	);
}

/** The `ⓘ` body: provenance first, then the cited facts and their sources. */
function SightInfo({ sight, data }: { sight: Sight; data: Data }) {
	const locale = useLocale();
	const copy = COPY[locale];
	const { photo } = sight;
	return (
		<div className="hue-media-info-body">
			<p>{photo.subject[locale]}</p>
			<p className="hue-sight-sub">
				<code>{sight.anchor.osm}</code>
				{sight.anchor.inPois ? "" : ` · ${copy.localAnchor}`}
			</p>
			<p>
				<a href={photo.page} target="_blank" rel="noopener noreferrer">
					{copy.photoFile}: {photo.commons}
				</a>
			</p>
			<p>
				<a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer">
					{photo.license}
				</a>{" "}
				· {photo.author}
			</p>
			<p>
				{copy.photoChange}: {photo.change[locale]}
			</p>
			<ul className="hue-sight-facts">
				{sight.facts.map((fact) => {
					const source = sight.sources[fact.source];
					return (
						<li key={fact.vi}>
							{locale === "vi" ? fact.vi : fact.en}{" "}
							{source && (
								<a
									href={source.url}
									target="_blank"
									rel="noopener noreferrer"
									aria-label={`${copy.source}: ${source.label[locale]}`}
								>
									[{fact.source + 1}]
								</a>
							)}
						</li>
					);
				})}
			</ul>
			<p className="hue-sight-sub">{sightWardName(sight, data)}</p>
		</div>
	);
}

export function Sights({
	data,
	selection,
	onSelect,
	onShow,
	onSave,
	onDirections,
}: SightsProps) {
	const locale = useLocale();
	const copy = COPY[locale];
	const [shown, setShown] = useState<number | null>(null);
	const targets = allSightSelections(data);

	return (
		<section className="hue-sights" aria-labelledby={copy.headingId}>
			<div className="hue-sights-head">
				<h2 id={copy.headingId}>{copy.heading}</h2>
				<p className="hue-sights-lede">{copy.shortLede}</p>
				<details className="hue-sight-about">
					<summary>{`ⓘ ${copy.about}`}</summary>
					<p className="hue-hint">{copy.lede}</p>
					<p className="hue-hint">{copy.hint}</p>
				</details>
			</div>
			<div className="hue-sights-bar">
				<button
					type="button"
					onClick={() => {
						onShow(targets);
						setShown(targets.length);
					}}
					disabled={targets.length === 0}
				>
					{copy.showAll}
				</button>
				<p className="hue-hint" role="status">
					{targets.length === 0
						? copy.none
						: shown === null
							? ""
							: copy.shown(shown)}
				</p>
			</div>
			<ul className="hue-sights-list">
				{sights.map((sight, index) => {
					const target = sightSelection(sight, data);
					const selected = isSightSelected(sight, selection);
					const { photo } = sight;
					return (
						<li key={sight.id}>
							<article
								className="hue-sight"
								data-sight={sight.id}
								data-selected={selected ? "true" : "false"}
								aria-labelledby={`hue-sight-${sight.id}`}
							>
								<figure className="hue-sight-media">
									<span className="hue-media-badge">
										{kindLabels[sight.kind][locale]}
									</span>
									{/* biome-ignore lint/performance/noImgElement: static local WebP, no remote loader */}
									<img
										src={photo.file}
										width={photo.width}
										height={photo.height}
										alt={`${sight.name[locale]} — ${photo.subject[locale]}`}
										// FIX-06: the first screenful is fetched at once, so a card
										// never flashes an empty frame while the reader scrolls.
										loading={index < firstScreenful ? "eager" : "lazy"}
										decoding="async"
									/>
								</figure>
								<div className="hue-sight-body">
									<h3 id={`hue-sight-${sight.id}`}>{sight.name[locale]}</h3>
									<p className="hue-sight-sub">
										{sightWardName(sight, data)} ·{" "}
										{kindLabels[sight.kind][locale]}
									</p>
									<div className="hue-sight-actions">
										<button
											type="button"
											disabled={!target}
											aria-pressed={selected}
											onClick={() => {
												if (target) onSelect(target);
											}}
										>
											{copy.onMap}
										</button>
										{onDirections ? (
											<button
												type="button"
												disabled={!target}
												onClick={() => {
													if (target) onDirections(target);
												}}
											>
												{copy.directionsOnMap}
											</button>
										) : (
											<a
												href={directionsUrl(sight)}
												target="_blank"
												rel="noopener noreferrer"
											>
												{copy.directions} ↗
											</a>
										)}
										<button
											type="button"
											disabled={!target}
											onClick={() => {
												if (target) onSave(target);
											}}
										>
											{copy.save}
										</button>
									</div>
									<div className="hue-sight-credit">
										<span className="hue-sight-credit-line">
											{copy.photoBy(photo.author, photo.license)}
										</span>
										<details className="hue-media-info">
											<summary aria-label={copy.photoInfo}>ⓘ</summary>
											<SightInfo sight={sight} data={data} />
										</details>
									</div>
								</div>
							</article>
						</li>
					);
				})}
			</ul>
			<p className="hue-sights-foot">
				{locale === "vi"
					? "Toạ độ: © OpenStreetMap contributors, ODbL 1.0. Ảnh: Wikimedia Commons theo giấy phép ghi trên từng tệp."
					: "Coordinates: © OpenStreetMap contributors, ODbL 1.0. Photographs: Wikimedia Commons under the licence stated on each file."}
			</p>
		</section>
	);
}
