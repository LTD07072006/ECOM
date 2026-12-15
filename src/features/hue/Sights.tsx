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
	sightById,
	sightSelection,
	sightWardName,
	sights,
} from "./sights-data";

const COPY = {
	vi: {
		heading: "Điểm tham quan nổi bật",
		lede: "Mỗi điểm có một ảnh thật từ Wikimedia Commons, ghi tác giả, giấy phép và trang tệp; toạ độ lấy từ lớp POI đã phát hành hoặc đối tượng OSM. Điểm đánh dấu là điểm đại diện cho khu vực, không phải cổng hay lối vào.",
		hint: "Ảnh chỉ cho biết cảnh đã chụp, không xác nhận giờ mở cửa, giá vé hay tình trạng hiện tại. Ảnh đã được thu nhỏ và chuyển định dạng, nên phần ghi công nêu rõ thay đổi.",
		showAll: "Hiện tất cả trên bản đồ",
		shown: (count: number) => `Đã gửi ${count} điểm sang bản đồ.`,
		none: "Chưa có điểm nào có toạ độ để hiện trên bản đồ.",
		onMap: "Xem trên bản đồ",
		save: "Lưu vào lộ trình",
		directions: "Chỉ đường",
		source: "Nguồn",
		localAnchor: "toạ độ OSM ngoài lớp POI",
		photoBy: (author: string, license: string) =>
			`Ảnh: ${author} · ${license} · Wikimedia Commons`,
		headingId: "hue-sights-title",
	},
	en: {
		heading: "Landmark sights",
		lede: "Every sight carries a real Wikimedia Commons photograph with its author, licence and file page; coordinates come from the published POI layer or from OSM. The marker is a representative point for the area, not a gate or entrance.",
		hint: "A photograph shows only what was framed, never opening hours, ticket prices or current condition. Each file was downscaled and re-encoded, so its credit line states the change.",
		showAll: "Show all on the map",
		shown: (count: number) => `Sent ${count} points to the map.`,
		none: "No sight has coordinates to show on the map yet.",
		onMap: "Show on the map",
		save: "Save to itinerary",
		directions: "Directions",
		source: "Source",
		localAnchor: "OSM coordinates outside the POI layer",
		photoBy: (author: string, license: string) =>
			`Photo: ${author} · ${license} · Wikimedia Commons`,
		headingId: "hue-sights-title",
	},
} as const;

function Credit({ id }: { id: string }) {
	const locale = useLocale();
	const sight = sightById(id);
	if (!sight) return null;
	const copy = COPY[locale];
	const { photo } = sight;
	return (
		<figcaption>
			<a href={photo.page} target="_blank" rel="noopener noreferrer">
				{photo.commons}
			</a>
			<span>{copy.photoBy(photo.author, photo.license)}</span>
			<span>
				<a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer">
					{photo.license}
				</a>
			</span>
			<span>{photo.change[locale]}</span>
		</figcaption>
	);
}

/** One credited photograph for the detail panel; null when the id is unknown. */
export function SightPhoto({ id }: { id: string }) {
	const locale = useLocale();
	const sight = sightById(id);
	if (!sight) return null;
	const { photo } = sight;
	return (
		<figure className="hue-sight-photo">
			{/* biome-ignore lint/performance/noImgElement: static local WebP, no remote loader */}
			<img
				src={photo.file}
				width={photo.width}
				height={photo.height}
				alt={`${sight.name[locale]} — ${photo.subject[locale]}`}
				loading="lazy"
				decoding="async"
			/>
			<Credit id={id} />
		</figure>
	);
}

export function Sights({
	data,
	selection,
	onSelect,
	onShow,
	onSave,
}: {
	data: Data;
	selection: Selection | null;
	onSelect: (s: Selection) => void;
	onShow: (list: Selection[]) => void;
	onSave: (s: Selection) => void;
}) {
	const locale = useLocale();
	const copy = COPY[locale];
	const [shown, setShown] = useState<number | null>(null);
	const targets = allSightSelections(data);

	return (
		<section className="hue-sights" aria-labelledby={copy.headingId}>
			<div className="hue-sights-head">
				<h2 id={copy.headingId}>{copy.heading}</h2>
				<p className="hue-sights-lede">{copy.lede}</p>
				<p className="hue-hint">{copy.hint}</p>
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
				{sights.map((sight) => {
					const target = sightSelection(sight, data);
					const selected = isSightSelected(sight, selection);
					return (
						<li key={sight.id}>
							<article
								className="hue-sight"
								data-sight={sight.id}
								data-selected={selected ? "true" : "false"}
								aria-labelledby={`hue-sight-${sight.id}`}
							>
								<figure>
									{/* biome-ignore lint/performance/noImgElement: static local WebP, no remote loader */}
									<img
										src={sight.photo.file}
										width={sight.photo.width}
										height={sight.photo.height}
										alt={`${sight.name[locale]} — ${sight.photo.subject[locale]}`}
										loading="lazy"
										decoding="async"
									/>
									<Credit id={sight.id} />
								</figure>
								<div className="hue-sight-body">
									<h3 id={`hue-sight-${sight.id}`}>{sight.name[locale]}</h3>
									<p className="hue-sight-meta">
										{kindLabels[sight.kind][locale]} ·{" "}
										{sightWardName(sight, data)} ·{" "}
										<code>{sight.anchor.osm}</code>
										{sight.anchor.inPois ? "" : ` · ${copy.localAnchor}`}
									</p>
									<p className="hue-sight-subject">
										{sight.photo.subject[locale]}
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
										<button
											type="button"
											disabled={!target}
											onClick={() => {
												if (target) onSave(target);
											}}
										>
											{copy.save}
										</button>
										<a
											href={directionsUrl(sight)}
											target="_blank"
											rel="noopener noreferrer"
										>
											{copy.directions} ↗
										</a>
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
