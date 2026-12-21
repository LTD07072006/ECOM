import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import { CraftAtlas } from "./CraftAtlas";
import { FoodSurvey } from "./FoodSurvey";
import { HeritageCalendar } from "./HeritageCalendar";
import type { Data, Selection } from "./model";
import { Passport } from "./Passport";
import { RiverStudy } from "./RiverStudy";
import { SightPreload, Sights } from "./Sights";
import { SiteComparison } from "./SiteComparison";
import type { useFieldwork } from "./useFieldwork";

const topics = {
	sights: ["Di tích và danh thắng", "Landmarks and sights"],
	food: ["Ẩm thực và giá", "Food and prices"],
	craft: ["Làng nghề và OCOP", "Crafts and OCOP"],
	festival: ["Lễ hội và di sản", "Festivals and heritage"],
	river: ["Hai bờ sông Hương", "Perfume River banks"],
	passport: ["Hộ chiếu trải nghiệm", "Experience passport"],
} as const;

export function FieldPanel({
	work,
	data,
	selection,
	onSelect,
	onMap,
	onDirections,
}: {
	work: ReturnType<typeof useFieldwork>;
	data: Data;
	selection: Selection | null;
	onSelect: (s: Selection) => void;
	onMap: () => void;
	/** Optional map-directions seam; the sights panel falls back to an external link. */
	onDirections?: (s: Selection) => void;
}) {
	const locale = useLocale();
	const vi = locale === "vi";
	const [topic, setTopic] = useState<keyof typeof topics>("sights");
	const { saved, onSave, onShow, onChange, privateSession } = work.discovery;
	const common = { data, selection, onSelect, onSave, onShow };
	const sites = work.mode === "sites";
	useEffect(() => {
		function openTopic() {
			const hash = window.location.hash;
			if (hash !== "#discover-food" && hash !== "#discover-craft") return;
			setTopic(hash === "#discover-food" ? "food" : "craft");
			const panel = document.getElementById("hue-fieldwork");
			panel?.focus({ preventScroll: true });
			panel?.scrollIntoView({ block: "start" });
		}
		openTopic();
		window.addEventListener("hashchange", openTopic);
		return () => window.removeEventListener("hashchange", openTopic);
	}, []);
	return (
		<section
			className="hue-fieldwork"
			id="hue-fieldwork"
			aria-labelledby="hue-field-title"
			tabIndex={-1}
		>
			{/* QA-04: the gallery is one tab away, so its first screenful is fetched
			    while this tab is open (low priority, never ahead of the map layers). */}
			<SightPreload />
			<div className="hue-field-heading">
				<h2 id="hue-field-title">
					{sites
						? vi
							? "Chấm vị trí"
							: "Site screening"
						: vi
							? "Khám phá Huế"
							: "Discover Huế"}
				</h2>
				<button className="hue-clear" type="button" onClick={onMap}>
					{vi ? "Trở lại bản đồ" : "Back to map"} ↑
				</button>
			</div>
			{sites ? (
				<SiteComparison
					{...work.sites}
					data={data}
					selection={selection}
					onSelect={onSelect}
					onFit={() => {
						work.sites.onFit();
						onMap();
					}}
				/>
			) : (
				<>
					<div
						className="hue-field-nav"
						role="group"
						aria-label={vi ? "Chủ đề khám phá" : "Discovery topics"}
					>
						{(Object.keys(topics) as (keyof typeof topics)[]).map((key) => (
							<button
								type="button"
								key={key}
								aria-pressed={topic === key}
								onClick={() => {
									if (topic === key) return;
									onShow([]);
									setTopic(key);
								}}
							>
								{topics[key][vi ? 0 : 1]}
								{key === "passport" ? ` (${saved.length})` : ""}
							</button>
						))}
					</div>
					<p className="hue-hint" role="status">
						{vi
							? `Đã lưu ${saved.length} điểm trên thiết bị.`
							: `${saved.length} stops saved on this device.`}{" "}
						{saved.length
							? vi
								? "Điểm nổi bật trên bản đồ có viền trắng hoặc đường bao hồng. "
								: "Look for white rings or pink outlines on the map. "
							: null}
						{privateSession &&
							(vi
								? "Không thể cập nhật bộ nhớ thiết bị. Thay đổi chỉ có trong phiên này."
								: "Device storage unavailable. Changes are session-only.")}
					</p>
					{/*
					 * Every panel stays mounted and is hidden with CSS instead, so a tab
					 * switch keeps scroll position, saved stops and decoded photographs
					 * and never flashes an empty frame.
					 */}
					<div className="hue-field-panel" hidden={topic !== "sights"}>
						<Sights
							{...common}
							onDirections={onDirections}
							onShow={(targets) => {
								onShow(targets);
								onMap();
							}}
						/>
					</div>
					<div
						id="discover-food"
						className="hue-field-panel"
						hidden={topic !== "food"}
					>
						<FoodSurvey {...common} />
					</div>
					<div
						id="discover-craft"
						className="hue-field-panel"
						hidden={topic !== "craft"}
					>
						<CraftAtlas {...common} />
					</div>
					<div className="hue-field-panel" hidden={topic !== "festival"}>
						<HeritageCalendar {...common} />
					</div>
					<div className="hue-field-panel" hidden={topic !== "river"}>
						<RiverStudy {...common} />
					</div>
					<div className="hue-field-panel" hidden={topic !== "passport"}>
						<Passport {...common} saved={saved} onChange={onChange} />
					</div>
				</>
			)}
		</section>
	);
}
