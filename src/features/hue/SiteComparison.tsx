"use client";

import { memo, useMemo, useState } from "react";
import "../../app/styles/hue-site-comparison.css";
import { useLocale } from "../../lib/i18n/provider";
import { SiteRadarChart } from "./HueCharts";
import { fill } from "./hue-workspace-copy";
import type { Data, Selection } from "./model";
import { poiGroupLabel, pointProperties } from "./points";
import { gapShortlists } from "./site-comparison-gaps";
import {
	marketGaps,
	type Sector,
	type SitePin,
	type SiteResult,
	scoreSites,
	siteWeights,
} from "./site-score";
import { formatWardNumber, wardMissingColor, wardTint } from "./wards";
import { featureProperties } from "./workspace-data";
import { normalizeText } from "./workspace-search";

/** Exact wording for the Vietnamese demo. */
const disclosure =
	"Chỉ số sàng lọc; OSM 03/12/2026, Overture 18/11/2026; dân số theo hồ sơ sắp xếp đơn vị hành chính";

/** The three café survey marks, in the order the button adds them. */
const presets = [
	{ id: "node/9852477504", name: "Mọt" },
	{ id: "node/13408519702", name: "Highlands Coffee" },
	{ id: "node/6328612948", name: "Mr. Rado" },
] as const;

const radii = [0.5, 1, 2] as const;
const sectors: readonly Sector[] = ["food", "shopping", "lodging"];
const pinLimit = 3;

const copy = {
	vi: {
		heading: "So sánh vị trí · chỉ số sàng lọc",
		lede: "Chấm tối đa ba điểm trên cùng bán kính và cùng ngành rồi so sánh song song. Chỉ số xếp hạng mức phù hợp tương đối từ dữ liệu đã công bố, không phải dự báo doanh thu.",
		preset: "So sánh 3 quán mẫu",
		presetNote:
			"Ba mốc cà phê trong OSM: Mọt (Thuận Hóa), Highlands Coffee (An Cựu), Mr. Rado (Vỹ Dạ). Đây là tâm khảo sát, không phải mặt bằng cho thuê.",
		pinsLegend: "Điểm đang so sánh (1–3)",
		pinRemove: "Bỏ {name}",
		clear: "Xóa cả ba",
		addLegend: "Thêm điểm",
		addSelected: "Thêm điểm đang chọn",
		addHint:
			"Chọn một điểm POI hoặc cơ sở kinh doanh trên bản đồ, hoặc tìm theo tên dưới đây. Tối đa ba điểm.",
		searchLabel: "Tìm theo tên điểm",
		searchPlaceholder: "Ví dụ: Mọt, Highlands",
		searchEmpty: "Không có tên điểm nào khớp.",
		noPois: "Lớp POI chưa tải nên chưa tra được điểm mẫu.",
		full: "Đã đủ ba điểm. Bỏ một điểm để thêm điểm khác.",
		fit: "Đưa các điểm vào khung nhìn",
		radiusLegend: "Bán kính vòng khảo sát",
		sectorLegend: "Ngành so sánh",
		weightsLegend: "Trọng số chỉ số",
		weights: (weights: {
			demand: number;
			competition: number;
			access: number;
		}) =>
			`Nhu cầu ${weights.demand}% · cạnh tranh ${weights.competition}% · tiếp cận ${weights.access}%`,
		empty:
			"Chưa có điểm nào để so sánh. Dùng ba quán mẫu hoặc thêm điểm ở trên.",
		tableHeading: "Bảng so sánh song song",
		tableHint:
			"Mỗi cột là một điểm, cùng bán kính, cùng ngành và cùng bộ địa bàn tham chiếu. Dấu — là thiếu dữ liệu, khác với số 0.",
		pinsNote:
			"Ghim chỉ giữ đến khi tải lại trang; không có trong liên kết bản đồ.",
		boundaryNote:
			"Gần biên, diện tích vẫn tính cả vòng nhưng không có điểm và đường ngoài Huế.",
		metric: "Chỉ tiêu",
		ward: "Địa bàn",
		proxy: "Nhu cầu (proxy)",
		companies: "Cơ sở kinh doanh trong vòng",
		competitors: "Đối thủ cùng ngành",
		main: "Đường chính cắt vòng",
		local: "Đường hẻm, nội bộ",
		percentileDemand: "Bách phân vị nhu cầu",
		percentileCompetition: "Bách phân vị cạnh tranh",
		percentileAccess: "Bách phân vị tiếp cận",
		score: "Điểm sàng lọc",
		sample: "Mẫu tham chiếu",
		status: "Trạng thái",
		reason: {
			missing: "Thiếu dữ liệu",
			outside: "Ngoài địa giới",
			radius: "Bán kính không hỗ trợ",
			weights: "Trọng số không hợp lệ",
			sparse: "Dữ liệu thưa",
		},
		ok: "Đủ dữ liệu",
		best: "Điểm cao nhất",
		percentileHint:
			"Bách phân vị 0–100 trong bộ tham chiếu; cao hơn là thuận hơn. Điểm thiếu không bị tính là cạnh tranh thấp.",
		sampleNote: (count: number) =>
			`Bộ tham chiếu: ${count} địa bàn đủ dữ liệu (một mẫu mỗi địa bàn).`,
		conclusionHeading: "Kết luận",
		conclusionLead: (
			name: string,
			score: string,
			second: string,
			gap: string,
		) =>
			`${name} dẫn đầu với ${score} điểm sàng lọc, cao hơn ${second} ${gap} điểm.`,
		conclusionSingle: (name: string, score: string) =>
			`Chỉ ${name} có điểm (${score}); thêm một điểm nữa để so sánh.`,
		conclusionNone:
			"Không điểm nào chấm được trong vòng này. Tăng bán kính hoặc chọn điểm khác.",
		conclusionTail:
			"Chênh lệch nhỏ không nên đọc thành khác biệt chắc chắn; đây là chỉ số sàng lọc từ dữ liệu OSM và Overture.",
		gapHeading: "Khoảng trống thị trường theo địa bàn",
		gapOn: "Hiện lớp khoảng trống",
		gapOff: "Tắt lớp khoảng trống",
		gapHint:
			"Tô màu địa bàn theo tương quan giữa số điểm ngành và dân số hồ sơ hành chính, chia bốn mức bằng tứ phân vị của các địa bàn đã ghi nhận.",
		gapLegend: "Chú giải lớp khoảng trống",
		gapMissing: "Thiếu dữ liệu",
		gapZero: "Ghi nhận 0 điểm",
		gapKnown: "Dân số / POI cùng ngành",
		gapRamp: ["Thấp nhất", "Thấp", "Cao", "Cao nhất"],
		gapZeroNote:
			"Ô vàng là địa bàn không có điểm nào thuộc ngành này trong OSM nhưng có điểm ngành khác; đó không phải bằng chứng ngành vắng mặt.",
		opportunityHeading: "Đông dân, ít điểm bán",
		opportunityHint: (population: string) =>
			"5 tỷ lệ người/điểm cao nhất trong nhóm dân số từ trung vị (" +
			population +
			") trở lên.",
		saturationHeading: "Dấu hiệu bão hòa",
		saturationHint:
			"5 tỷ lệ người/điểm thấp nhất. Không phải kết luận về sức mua.",
		listEmpty: "Chưa địa bàn nào đạt ngưỡng này.",
		listPick: "Xem {name} trên bản đồ",
		listMeta: (count: string, population: string) =>
			`${count} điểm · ${population} người`,
		sources: "Nguồn và cách tính",
		method: [
			[
				"Nhu cầu",
				"Mật độ dân số địa bàn tâm × diện tích hình tròn, cộng điểm kinh doanh trong vòng. Mẫu nay gồm 762 cơ sở Overture bên cạnh 10 điểm công ty OSM (trong đó 38 DN đã xác minh VietQR/GDT); loại 179 điểm cần duyệt (9 OSM, 170 Overture). Đã lọc điểm trùng trong 300 m, bản ghi đóng/tạm ngừng và nhiễu phi doanh nghiệp, vẫn có thể sót ngoài phạm vi rà soát. Cột proxy chỉ là phần mật độ × diện tích.",
			],
			[
				"Cạnh tranh",
				"Đảo của số điểm cùng ngành trong vòng, nhóm theo mã loại OSM. Ăn uống tính cả nhóm, không chỉ cà phê. Thiếu dữ liệu không đồng nghĩa ít cạnh tranh.",
			],
			[
				"Tiếp cận",
				"Mỗi đoạn đường chính, dân cư hoặc kiệt cắt vòng tính một lần, trọng số ngang nhau. Nơi OSM chia đường thành nhiều đoạn có thể được điểm cao hơn.",
			],
			[
				"Bộ tham chiếu",
				"Mỗi địa bàn có dữ liệu góp một mẫu: điểm ghi nhận gần tâm trung bình của địa bàn, cùng bán kính. Bách phân vị hoà nhau chia đôi thứ hạng.",
			],
		] as readonly (readonly [string, string])[],
		sourceLinks: [
			["OpenStreetMap · ODbL", "https://www.openstreetmap.org/copyright"],
			["Overture Places · CDLA 2.0", "/hue/CDLA-Permissive-2.0.txt"],
			["Hồ sơ sắp xếp đơn vị hành chính", "https://sapnhap.bando.com.vn/"],
		] as readonly (readonly [string, string])[],
	},
	en: {
		heading: "Compare sites · screening index",
		lede: "Scores up to three points on the same radius and sector, side by side. The index ranks relative fit from published layers; it is not a revenue forecast.",
		preset: "Compare 3 sample cafés",
		presetNote:
			"Three OSM café marks: Mọt (Thuận Hóa), Highlands Coffee (An Cựu), Mr. Rado (Vỹ Dạ). Survey centres, not premises for rent.",
		pinsLegend: "Points compared (1–3)",
		pinRemove: "Remove {name}",
		clear: "Clear all three",
		addLegend: "Add a point",
		addSelected: "Add the selected point",
		addHint:
			"Pick a POI or business site on the map, or search a name below. Three points at most.",
		searchLabel: "Search a point name",
		searchPlaceholder: "For example: Mọt, Highlands",
		searchEmpty: "No point name matches.",
		noPois:
			"The POI layer has not loaded, so the sample marks cannot be resolved.",
		full: "Three points already. Remove one to add another.",
		fit: "Fit the points in view",
		radiusLegend: "Survey radius",
		sectorLegend: "Sector compared",
		weightsLegend: "Index weights",
		weights: (weights: {
			demand: number;
			competition: number;
			access: number;
		}) =>
			`Demand ${weights.demand}% · competition ${weights.competition}% · access ${weights.access}%`,
		empty:
			"No point to compare yet. Use the three sample cafés or add a point above.",
		tableHeading: "Side-by-side comparison",
		tableHint:
			"One column per point, with the same radius, sector and reference set. An em dash is missing data, which is not a zero.",
		pinsNote: "Pins last until reload and are not included in map links.",
		boundaryNote:
			"Near the boundary, area covers the whole circle but points and roads outside Huế are unavailable.",
		metric: "Measure",
		ward: "Ward",
		proxy: "Demand proxy",
		companies: "Business sites in circle",
		competitors: "Same-sector competitors",
		main: "Main roads crossing",
		local: "Alley, local roads",
		percentileDemand: "Demand percentile",
		percentileCompetition: "Competition percentile",
		percentileAccess: "Access percentile",
		score: "Screening score",
		sample: "Reference sample",
		status: "Status",
		reason: {
			missing: "Missing data",
			outside: "Outside the boundary",
			radius: "Unsupported radius",
			weights: "Invalid weights",
			sparse: "Sparse data",
		},
		ok: "Complete",
		best: "Highest score",
		percentileHint:
			"Percentile 0–100 within the reference set; higher is better. A missing score never counts as weak competition.",
		sampleNote: (count: number) =>
			`Reference set: ${count} wards with data (one sample per ward).`,
		conclusionHeading: "Conclusion",
		conclusionLead: (
			name: string,
			score: string,
			second: string,
			gap: string,
		) =>
			`${name} leads with a screening score of ${score}, ahead of ${second} by ${gap}.`,
		conclusionSingle: (name: string, score: string) =>
			`Only ${name} has a score (${score}); add a second point to compare.`,
		conclusionNone:
			"No point could be scored inside this circle. Raise the radius or pick another point.",
		conclusionTail:
			"A small difference is not a settled difference; this is a screening index built from OSM and Overture.",
		gapHeading: "Market gaps by ward",
		gapOn: "Show the gap layer",
		gapOff: "Hide the gap layer",
		gapHint:
			"Fills wards by the relation between same-sector point counts and the administrative population record, in four classes from the quartiles of the recorded wards.",
		gapLegend: "Gap layer legend",
		gapMissing: "Missing data",
		gapZero: "Zero points recorded",
		gapKnown: "Residents / sector POI",
		gapRamp: ["Lowest", "Low", "High", "Highest"],
		gapZeroNote:
			"Amber means the ward has no point of this sector in OSM but does have points of other sectors; that is not evidence the sector is absent.",
		opportunityHeading: "High population, low supply",
		opportunityHint: (population: string) =>
			"Top 5 residents per POI among wards at or above median population (" +
			population +
			").",
		saturationHeading: "Possible saturation",
		saturationHint:
			"5 lowest resident-to-POI ratios. Not a measure of spending.",
		listEmpty: "No ward reaches this threshold.",
		listPick: "See {name} on the map",
		listMeta: (count: string, population: string) =>
			`${count} points · ${population} residents`,
		sources: "Sources and method",
		method: [
			[
				"Demand",
				"Centre-ward population density × circle area, plus business sites in the circle. The 10 OSM company points are supplemented by 762 Overture establishments (including 38 VietQR/GDT-verified active businesses); 179 review sites (9 OSM, 170 Overture) are excluded. Duplicates within 300 m, inactive/suspended tax entities, and clear non-business noise are filtered to review, though misses remain possible. The proxy column is the density × area part alone.",
			],
			[
				"Competition",
				"Inverse of the same-sector point count in the circle, grouped by OSM kind. Food & drink includes the whole group, not just cafés. Missing coverage is never evidence of weak competition.",
			],
			[
				"Access",
				"Main, residential and alley segments count equally once per feature. More finely split OSM roads can inflate this score.",
			],
			[
				"Reference set",
				"One sample per ward with data: the recorded point nearest that ward's mean point position, same radius. Tied percentiles share a midrank.",
			],
		] as readonly (readonly [string, string])[],
		sourceLinks: [
			["OpenStreetMap · ODbL", "https://www.openstreetmap.org/copyright"],
			["Overture Places · CDLA 2.0", "/hue/CDLA-Permissive-2.0.txt"],
			["Administrative arrangement record", "https://sapnhap.bando.com.vn/"],
		] as readonly (readonly [string, string])[],
	},
} as const;

export type SiteComparisonProps = {
	data: Data;
	selection: Selection | null;
	pins: SitePin[];
	onPins: (pins: SitePin[]) => void;
	sector: Sector;
	onSector: (sector: Sector) => void;
	radiusKm: number;
	onRadius: (radiusKm: number) => void;
	gap: boolean;
	onGap: (enabled: boolean) => void;
	onSelect: (selection: Selection) => void;
	onFit: () => void;
};

type PointHit = { key: string; name: string; pin: SitePin };

function pointPin(feature: GeoJSON.Feature): SitePin | null {
	const geometry = feature.geometry;
	if (!geometry || geometry.type !== "Point") return null;
	const [lon, lat] = geometry.coordinates;
	if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
	const props = pointProperties(feature);
	return { lon, lat, name: props.name || props.id };
}

function samePin(a: SitePin, b: SitePin): boolean {
	return a.lon === b.lon && a.lat === b.lat;
}

export const SiteComparison = memo(function SiteComparison({
	data,
	selection,
	pins,
	onPins,
	sector,
	onSector,
	radiusKm,
	onRadius,
	gap,
	onGap,
	onSelect,
	onFit,
}: SiteComparisonProps) {
	const locale = useLocale();
	const text = copy[locale];
	const [query, setQuery] = useState("");
	const labelFor = (id: Sector) =>
		id === "shopping"
			? locale === "vi"
				? "Bán lẻ"
				: "Retail"
			: poiGroupLabel(id, locale);
	const sectorLabel = labelFor(sector);
	const decimals = (value: number | null, digits: number) =>
		formatWardNumber(value, digits, locale);

	const [custom, setCustom] = useState<typeof siteWeights.food | null>(null);
	// FIX-06: the weights are one of the sector's own module objects unless the
	// reader moved a slider, so this key never changes identity by accident.
	const weights = custom ?? siteWeights[sector];
	// FIX-06: scoring is memoised on (data, pins, sector, radiusKm, weights). The
	// three sample cafés press it exactly once; typing in the search box, opening
	// the method fold or toggling the gap layer re-renders without rescoring.
	const results = useMemo(
		() => scoreSites(data, pins, sector, radiusKm, weights),
		[data, pins, sector, radiusKm, weights],
	);
	const gaps = useMemo(() => marketGaps(data, sector), [data, sector]);
	const lists = useMemo(() => gapShortlists(gaps), [gaps]);

	const selectedPin =
		selection &&
		(selection.dataset === "pois" || selection.dataset === "companies")
			? pointPin(selection.feature)
			: null;
	const full = pins.length >= pinLimit;

	const hits = useMemo((): PointHit[] => {
		const needle = normalizeText(query);
		if (!needle) return [];
		const found: PointHit[] = [];
		for (const feature of data.pois?.features ?? []) {
			const props = pointProperties(feature);
			if (!props.name || !normalizeText(props.name).includes(needle)) continue;
			const pin = pointPin(feature);
			if (!pin || pins.some((entry) => samePin(entry, pin))) continue;
			found.push({
				key: `${props.id || pin.name}-${pin.lon}-${pin.lat}`,
				name: props.name,
				pin,
			});
			if (found.length === 5) break;
		}
		return found;
	}, [data.pois, pins, query]);

	const add = (pin: SitePin) => {
		if (full || pins.some((entry) => samePin(entry, pin))) return;
		onPins([...pins, pin]);
	};

	const applyPreset = () => {
		const resolved: SitePin[] = [];
		for (const preset of presets) {
			const feature = data.pois?.features.find(
				(entry) => featureProperties(entry).id === preset.id,
			);
			const pin = feature ? pointPin(feature) : null;
			if (pin) resolved.push({ ...pin, name: pin.name || preset.name });
		}
		if (resolved.length === 3) {
			setCustom(null);
			onSector("food");
			onRadius(1);
			onPins(resolved);
		}
		setQuery("");
	};

	const pickWard = (code: string) => {
		const feature = data.wards?.features.find((entry) => {
			const props = featureProperties(entry);
			return (props.code || props.id) === code;
		});
		if (feature) onSelect({ dataset: "wards", feature });
	};

	const scored = results.filter(
		(result): result is SiteResult & { score: number } => result.score !== null,
	);
	const ranked = [...scored].sort((a, b) => b.score - a.score);
	const leaders = ranked.filter((r) => r.score === ranked[0].score);
	const sampleSize = Math.max(0, ...results.map((r) => r.referenceSize));
	const metric = (
		label: string,
		get: (r: SiteResult) => number | null,
		digits = 0,
		inverse = false,
	) => {
		const values = scored.map(get).filter((v): v is number => v !== null);
		const top = inverse ? Math.min(...values) : Math.max(...values);
		return {
			label,
			cell: (r: SiteResult) => {
				const value = get(r);
				const str = decimals(value, digits);
				return scored.length > 1 && r.score !== null && value === top ? (
					<strong className="hue-site-num is-best">{str}</strong>
				) : (
					str
				);
			},
		};
	};
	const rows = [
		{
			label: text.ward,
			cell: (r: SiteResult) => gaps.find((g) => g.code === r.ward)?.name || "—",
		},
		metric(text.proxy, (r) => r.proxy),
		metric(text.companies, (r) => r.companies),
		metric(
			`${text.competitors} · ${sectorLabel}`,
			(r) => r.competitors,
			0,
			true,
		),
		{
			label:
				locale === "vi"
					? "Trong đó: điểm công ty OSM"
					: "Of which: OSM company points",
			cell: (r: SiteResult) => decimals(r.companyPoints, 0),
		},
		{
			label:
				locale === "vi"
					? "Trong đó: cơ sở Overture"
					: "Of which: Overture establishments",
			cell: (r: SiteResult) => decimals(r.establishments, 0),
		},
		metric(text.main, (r) => r.main),
		metric(text.local, (r) => r.local),
		metric(text.percentileDemand, (r) => r.percentiles?.demand ?? null, 2),
		metric(
			text.percentileCompetition,
			(r) => r.percentiles?.competition ?? null,
			2,
		),
		metric(text.percentileAccess, (r) => r.percentiles?.access ?? null, 2),
		{
			label:
				locale === "vi"
					? "Đóng góp: nhu cầu + cạnh tranh + tiếp cận"
					: "Contributions: demand + competition + access",
			cell: (r: SiteResult) => {
				const p = r.percentiles;
				return p
					? (["demand", "competition", "access"] as const)
							.map((key) => decimals((p[key] * weights[key]) / 100, 2))
							.join(" + ")
					: "—";
			},
		},
		{
			label: text.status,
			cell: (r: SiteResult) => (r.reason ? text.reason[r.reason] : text.ok),
		},
		{
			label:
				locale === "vi" ? "Tất cả POI trong vòng" : "All POIs within radius",
			cell: (r: SiteResult) =>
				decimals(r.ward && data.pois ? r.sampleSize : null, 0),
		},
		{
			label: text.sample,
			cell: (r: SiteResult) => decimals(r.referenceSize || null, 0),
		},
	];
	const conclusion =
		leaders.length > 1
			? (locale === "vi" ? "Đồng hạng cao nhất: " : "Tied for first: ") +
				leaders.map((r) => r.pin.name).join(", ") +
				" · " +
				decimals(leaders[0].score, 2)
			: ranked.length >= 2
				? text.conclusionLead(
						ranked[0].pin.name,
						decimals(ranked[0].score, 2),
						ranked[1].pin.name,
						decimals(ranked[0].score - ranked[1].score, 2),
					)
				: ranked.length === 1
					? text.conclusionSingle(
							ranked[0].pin.name,
							decimals(ranked[0].score, 2),
						)
					: text.conclusionNone;

	const missingColor =
		gaps.find((row) => row.status === "missing")?.color ?? wardMissingColor;
	const zeroColor =
		gaps.find((row) => row.status === "zero")?.color ?? "#e8b364";

	return (
		<section className="hue-site" aria-labelledby="hue-site-heading">
			<header className="hue-site-head">
				<h2 id="hue-site-heading">{text.heading}</h2>
				<p className="hue-hint">{text.lede}</p>
			</header>

			<fieldset className="hue-site-group">
				<legend>{text.pinsLegend}</legend>
				<div className="hue-site-chiprow">
					<button
						type="button"
						className="hue-site-chip is-primary"
						onClick={applyPreset}
					>
						{text.preset}
					</button>
					{pins.map((pin, index) => (
						<span
							className="hue-site-pin"
							key={`${pin.name}-${pin.lon}-${pin.lat}`}
						>
							<span className="hue-site-pin-name">
								{"ABC"[index]} · {pin.name}
							</span>
							<output className="hue-site-num" aria-label={pin.name}>
								{decimals(results[index]?.score ?? null, 2)}
							</output>
							<button
								type="button"
								className="hue-site-pin-remove"
								aria-label={fill(text.pinRemove, { name: pin.name })}
								onClick={() =>
									onPins(pins.filter((entry) => !samePin(entry, pin)))
								}
							>
								×
							</button>
						</span>
					))}
					{pins.length > 0 ? (
						<button type="button" onClick={() => onPins([])}>
							{text.clear}
						</button>
					) : null}
				</div>
				<p className="hue-hint">{text.presetNote}</p>
				{data.pois ? null : <p className="hue-hint">{text.noPois}</p>}
			</fieldset>

			<div className="hue-site-controls">
				<fieldset className="hue-site-group">
					<legend>{text.addLegend}</legend>
					<div className="hue-site-chiprow">
						<button
							type="button"
							disabled={full || !selectedPin}
							onClick={() => selectedPin && add(selectedPin)}
						>
							{text.addSelected}
						</button>
						<button type="button" disabled={!pins.length} onClick={onFit}>
							{text.fit}
						</button>
					</div>
					<label className="hue-site-search">
						<span>{text.searchLabel}</span>
						<input
							type="search"
							value={query}
							placeholder={text.searchPlaceholder}
							onChange={(event) => setQuery(event.target.value)}
						/>
					</label>
					{full ? <p className="hue-hint">{text.full}</p> : null}
					{query.trim() ? (
						hits.length ? (
							<ul className="hue-site-hits">
								{hits.map((hit) => (
									<li key={hit.key}>
										<button type="button" onClick={() => add(hit.pin)}>
											{hit.name}
										</button>
									</li>
								))}
							</ul>
						) : (
							<p className="hue-hint">{text.searchEmpty}</p>
						)
					) : (
						<p className="hue-hint">{text.addHint}</p>
					)}
				</fieldset>

				<fieldset className="hue-site-group">
					<legend>{text.radiusLegend}</legend>
					<div className="hue-site-chiprow">
						{radii.map((km) => (
							<button
								key={km}
								type="button"
								aria-pressed={radiusKm === km}
								onClick={() => onRadius(km)}
							>
								{km < 1 ? `${km * 1000} m` : `${km} km`}
							</button>
						))}
					</div>
				</fieldset>

				<fieldset className="hue-site-group">
					<legend>{text.sectorLegend}</legend>
					<div className="hue-site-chiprow">
						{sectors.map((id) => (
							<button
								key={id}
								type="button"
								aria-pressed={sector === id}
								onClick={() => {
									setCustom(null);
									onSector(id);
								}}
							>
								{labelFor(id)}
							</button>
						))}
					</div>
					<p className="hue-hint">{text.weights(weights)}</p>
					<details>
						<summary>
							{locale === "vi" ? "Điều chỉnh trọng số" : "Adjust weights"}
						</summary>
						{(["demand", "competition"] as const).map((key) => {
							const other = key === "demand" ? "competition" : "demand";
							return (
								<label key={key}>
									{key === "demand"
										? locale === "vi"
											? "Nhu cầu"
											: "Demand"
										: locale === "vi"
											? "Cạnh tranh"
											: "Competition"}{" "}
									{weights[key]}%
									<input
										type="range"
										min={0}
										max={100 - weights[other]}
										value={weights[key]}
										onChange={(event) => {
											const value = event.target.valueAsNumber;
											setCustom({
												...weights,
												[key]: value,
												access: 100 - value - weights[other],
											});
										}}
									/>
								</label>
							);
						})}
						<p>
							{locale === "vi"
								? "Tiếp cận nhận phần còn lại"
								: "Remaining access weight"}
							: {weights.access}%
						</p>
						<button type="button" onClick={() => setCustom(null)}>
							{locale === "vi" ? "Khôi phục trọng số" : "Reset weights"}
						</button>
					</details>
				</fieldset>
			</div>

			{pins.length ? (
				<section
					className="hue-site-board"
					aria-labelledby="hue-site-board-heading"
				>
					<h3 id="hue-site-board-heading">{text.tableHeading}</h3>
					<p className="hue-hint">{text.tableHint}</p>
					<div className="hue-site-board-split">
						<div className="hue-site-tablewrap">
							<table className="hue-site-table">
								<caption className="sr-only">{text.tableHeading}</caption>
								<thead>
									<tr>
										<th scope="col">{text.metric}</th>
										{results.map((result, index) => (
											<th
												key={`${result.pin.lat}-${result.pin.lon}`}
												scope="col"
											>
												{"ABC"[index]} · {result.pin.name}
												{leaders.some((r) => r === result) ? (
													<span className="hue-site-besttag">{text.best}</span>
												) : null}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{rows.map((row) => (
										<tr key={row.label}>
											<th scope="row">{row.label}</th>
											{results.map((result) => (
												<td
													key={`${result.pin.lon}:${result.pin.lat}`}
													className="hue-site-num"
												>
													{row.cell(result)}
												</td>
											))}
										</tr>
									))}
									<tr className="hue-site-total">
										<th scope="row">{text.score}</th>
										{results.map((result) => (
											<td
												key={`score-${result.pin.lat}-${result.pin.lon}`}
												className={
													leaders.some((r) => r === result)
														? "hue-site-num is-best"
														: "hue-site-num"
												}
											>
												{decimals(result.score, 2)}
											</td>
										))}
									</tr>
								</tbody>
							</table>
						</div>
						<SiteRadarChart results={results} />
					</div>
					{sampleSize ? (
						<p className="hue-hint">{text.sampleNote(sampleSize)}</p>
					) : null}
					<div className="hue-site-conclusion" role="status">
						<h4>{text.conclusionHeading}</h4>
						<p>{conclusion}</p>
						<p className="hue-hint">{text.conclusionTail}</p>
					</div>
				</section>
			) : (
				<p className="hue-hint">{text.empty}</p>
			)}

			<section className="hue-site-gap" aria-labelledby="hue-site-gap-heading">
				<div className="hue-site-gap-head">
					<h3 id="hue-site-gap-heading">{text.gapHeading}</h3>
					<button type="button" aria-pressed={gap} onClick={() => onGap(!gap)}>
						{gap ? text.gapOff : text.gapOn}
					</button>
				</div>
				<p className="hue-hint">{text.gapHint}</p>
				{gap ? (
					<>
						<div
							className="hue-site-legend"
							role="group"
							aria-label={text.gapLegend}
						>
							<span className="hue-site-swatch">
								<i style={{ background: missingColor }} aria-hidden="true" />
								{text.gapMissing}
							</span>
							<span className="hue-site-swatch">
								<i style={{ background: zeroColor }} aria-hidden="true" />
								{text.gapZero}
							</span>
							{text.gapRamp.map((label, index) => (
								<span className="hue-site-swatch" key={label}>
									<i
										style={{ background: wardTint(index, 4) }}
										aria-hidden="true"
									/>
									{text.gapKnown} · {label}
								</span>
							))}
						</div>
						<p className="hue-hint">{text.gapZeroNote}</p>
						<p className="hue-hint">
							{locale === "vi"
								? "Đây là danh sách cần khảo sát, không phải kết luận về sức cạnh tranh. Dưới 5 điểm cùng ngành: mẫu rất thưa."
								: "Survey leads, not conclusions about competition. Fewer than 5 sector points: very sparse coverage."}
						</p>
						<div className="hue-site-lists">
							<section aria-labelledby="hue-site-opportunity">
								<h4 id="hue-site-opportunity">{text.opportunityHeading}</h4>
								<p className="hue-hint">
									{lists.thresholds
										? text.opportunityHint(
												decimals(lists.thresholds.populationMedian, 1),
											)
										: text.listEmpty}
								</p>
								<ul className="hue-site-picks">
									{lists.opportunity.map((pick) => (
										<li key={pick.code}>
											{pick.count < 5 && (
												<strong>
													{locale === "vi" ? "Mẫu thưa" : "Sparse"}
												</strong>
											)}
											<button
												type="button"
												aria-label={fill(text.listPick, { name: pick.name })}
												onClick={() => pickWard(pick.code)}
											>
												{pick.name}
											</button>
											<span>
												{text.listMeta(
													decimals(pick.count, 0),
													decimals(pick.population, 0),
												)}
											</span>
										</li>
									))}
								</ul>
							</section>
							<section aria-labelledby="hue-site-saturation">
								<h4 id="hue-site-saturation">{text.saturationHeading}</h4>
								<p className="hue-hint">
									{lists.thresholds ? text.saturationHint : text.listEmpty}
								</p>
								<ul className="hue-site-picks">
									{lists.saturation.map((pick) => (
										<li key={pick.code}>
											<button
												type="button"
												aria-label={fill(text.listPick, { name: pick.name })}
												onClick={() => pickWard(pick.code)}
											>
												{pick.name}
											</button>
											<span>
												{text.listMeta(
													decimals(pick.count, 0),
													decimals(pick.population, 0),
												)}
											</span>
										</li>
									))}
								</ul>
							</section>
						</div>
					</>
				) : null}
			</section>

			<details className="hue-site-method">
				<summary>{text.sources}</summary>
				<p className="hue-site-disclosure">
					{locale === "vi"
						? disclosure
						: "Screening index; OSM 3 Dec 2026, Overture 18 Nov 2026; population from the administrative reorganisation profiles"}
				</p>
				<p className="hue-hint">{text.tableHint}</p>
				<p className="hue-hint">{text.pinsNote}</p>
				<p className="hue-hint">
					{text.percentileHint} {text.boundaryNote}
				</p>
				<dl>
					{text.method.map(([term, body]) => (
						<div key={term}>
							<dt>{term}</dt>
							<dd>{body}</dd>
						</div>
					))}
				</dl>
				<ul className="hue-site-source-links">
					{text.sourceLinks.map(([label, href]) => (
						<li key={href}>
							<a href={href} rel="noreferrer noopener" target="_blank">
								{label}
							</a>
						</li>
					))}
				</ul>
			</details>
		</section>
	);
});
