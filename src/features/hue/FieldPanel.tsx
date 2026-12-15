import { useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import { CraftAtlas } from "./CraftAtlas";
import { FoodSurvey } from "./FoodSurvey";
import { HeritageCalendar } from "./HeritageCalendar";
import type { Data, Selection } from "./model";
import { Passport } from "./Passport";
import { RiverStudy } from "./RiverStudy";
import { Sights } from "./Sights";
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
}: {
	work: ReturnType<typeof useFieldwork>;
	data: Data;
	selection: Selection | null;
	onSelect: (s: Selection) => void;
	onMap: () => void;
}) {
	const locale = useLocale();
	const vi = locale === "vi";
	const [topic, setTopic] = useState<keyof typeof topics>("sights");
	const { saved, onSave, onShow, onChange, privateSession } = work.discovery;
	const common = { data, selection, onSelect, onSave, onShow };
	const sites = work.mode === "sites";
	return (
		<section
			className="hue-fieldwork"
			id="hue-fieldwork"
			aria-labelledby="hue-field-title"
			tabIndex={-1}
		>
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
					<div className="hue-field-nav">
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
					{topic === "sights" && (
						<Sights
							{...common}
							onShow={(targets) => {
								onShow(targets);
								onMap();
							}}
						/>
					)}
					{topic === "food" && <FoodSurvey {...common} />}
					{topic === "craft" && <CraftAtlas {...common} />}
					{topic === "festival" && <HeritageCalendar {...common} />}
					{topic === "river" && <RiverStudy {...common} />}
					{topic === "passport" && (
						<Passport {...common} saved={saved} onChange={onChange} />
					)}
				</>
			)}
		</section>
	);
}
