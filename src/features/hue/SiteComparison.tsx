"use client";

import { memo, useMemo, useState } from "react";
import "../../app/styles/hue-site-comparison.css";
import { useLocale } from "../../lib/i18n/provider";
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

/** Printed verbatim in every locale: it cites the layers, not the interface. */
const disclosure =
	"Chỉ số sàng lọc; OSM ảnh chụp 03/12/2026; dân số theo hồ sơ sắp xếp 2025";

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
		lede: "Chấm tối đa ba điểm trên cùng bán kính và cùng ngành rồi so sánh song song. Chỉ số xếp hạng mức phù hợp tương đối từ dữ liệu đã công bố, không phải dự báo doanh thu hay đánh giá y khoa.",
		preset: "So sánh 3 quán mẫu",
		presetNote:
			"Ba mốc cà phê trong OSM: Mọt (Thuận Hóa), Highlands Coffee (An Cựu), Mr. Rado (Vỹ Dạ). Đây là tâm khảo sát, không phải mặt bằng cho thuê.",
		pinsLegend: "Điểm đang so sánh (1–3)",
		pinRemove: "Bỏ {name}",
		clear: "Xóa cả ba",
		addLegend: "Thêm điểm",
		addSelected: "Thêm điểm đang chọn",
		addHint:
			"Chọn một điểm POI hoặc công ty trên bản đồ, hoặc tìm theo tên dưới đây. Tối đa ba điểm.",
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
		metric: "Chỉ tiêu",
		ward: "Địa bàn",
		proxy: "Nhu cầu (proxy)",
		companies: "Công ty trong vòng",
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
			"Chênh lệch nhỏ không nên đọc thành khác biệt chắc chắn; đây là chỉ số sàng lọc từ dữ liệu OSM.",
		gapHeading: "Khoảng trống thị trường theo địa bàn",
		gapOn: "Hiện lớp khoảng trống",
		gapOff: "Tắt lớp khoảng trống",
		gapHint:
			"Tô màu địa bàn theo tương quan giữa số điểm ngành và dân số hồ sơ 2025, chia bốn mức bằng tứ phân vị của các địa bàn đã ghi nhận.",
		gapLegend: "Chú giải lớp khoảng trống",
		gapMissing: "Thiếu dữ liệu",
		gapZero: "Ghi nhận 0 điểm",
		gapKnown: "Tương quan điểm/người",
		gapRamp: ["Thấp nhất", "Thấp", "Cao", "Cao nhất"],
		gapZeroNote:
			"Ô vàng là địa bàn không có điểm nào thuộc ngành này trong OSM nhưng có điểm ngành khác; đó không phải bằng chứng ngành vắng mặt.",
		opportunityHeading: "Dân số cao, nguồn cung thấp",
		opportunityHint: (population: string, count: string) =>
			`Lọc địa bàn có dân số ≥ ${population} (trung vị) và số điểm ≤ ${count} (trung vị).`,
		saturationHeading: "Nguồn cung dày",
		saturationHint: (ratio: string, count: string) =>
			`Lọc địa bàn có tương quan điểm/người ≥ ${ratio} (tứ phân vị ba) và số điểm ≥ ${count} (trung vị).`,
		listEmpty: "Chưa địa bàn nào đạt ngưỡng này.",
		listPick: "Xem {name} trên bản đồ",
		listMeta: (count: string, population: string) =>
			`${count} điểm · ${population} người`,
		sources: "Nguồn và cách tính",
		method: [
			[
				"Nhu cầu",
				"Mật độ dân số địa bàn tâm × diện tích hình tròn, cộng số điểm công ty trong vòng (điểm đánh dấu mẫu bị loại). Cột proxy chỉ là phần mật độ × diện tích.",
			],
			[
				"Cạnh tranh",
				"Đảo của số điểm cùng ngành trong vòng, nhóm theo mã loại OSM. Một địa bàn thiếu dữ liệu không được tính là cạnh tranh thấp.",
			],
			[
				"Tiếp cận",
				"Đường chính cộng đường hẻm, nội bộ cắt qua hình tròn; mỗi đoạn chỉ tính một lần.",
			],
			[
				"Bộ tham chiếu",
				"Mỗi địa bàn có dữ liệu góp một mẫu: điểm ghi nhận gần tâm trung bình của địa bàn, cùng bán kính. Bách phân vị hoà nhau chia đôi thứ hạng.",
			],
		] as readonly (readonly [string, string])[],
		sourceLinks: [
			["OpenStreetMap · ODbL", "https://www.openstreetmap.org/copyright"],
			["Hồ sơ sắp xếp 2025", "https://sapnhap.bando.com.vn/"],
		] as readonly (readonly [string, string])[],
	},
	en: {
		heading: "Compare sites · screening index",
		lede: "Scores up to three points on the same radius and sector, side by side. The index ranks relative fit from published layers; it is not a revenue forecast or a medical assessment.",
		preset: "Compare 3 sample cafés",
		presetNote:
			"Three OSM café marks: Mọt (Thuận Hóa), Highlands Coffee (An Cựu), Mr. Rado (Vỹ Dạ). Survey centres, not premises for rent.",
		pinsLegend: "Points compared (1–3)",
		pinRemove: "Remove {name}",
		clear: "Clear all three",
		addLegend: "Add a point",
		addSelected: "Add the selected point",
		addHint:
			"Pick a POI or company on the map, or search a name below. Three points at most.",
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
		metric: "Measure",
		ward: "Ward",
		proxy: "Demand proxy",
		companies: "Companies in circle",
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
			"A small difference is not a settled difference; this is a screening index built from OSM layers.",
		gapHeading: "Market gaps by ward",
		gapOn: "Show the gap layer",
		gapOff: "Hide the gap layer",
		gapHint:
			"Fills wards by the relation between same-sector point counts and the 2025 population record, in four classes from the quartiles of the recorded wards.",
		gapLegend: "Gap layer legend",
		gapMissing: "Missing data",
		gapZero: "Zero points recorded",
		gapKnown: "Points per resident",
		gapRamp: ["Lowest", "Low", "High", "Highest"],
		gapZeroNote:
			"Amber means the ward has no point of this sector in OSM but does have points of other sectors; that is not evidence the sector is absent.",
		opportunityHeading: "High population, low supply",
		opportunityHint: (population: string, count: string) =>
			`Wards with population ≥ ${population} (median) and points ≤ ${count} (median).`,
		saturationHeading: "Dense supply",
		saturationHint: (ratio: string, count: string) =>
			`Wards with points per resident ≥ ${ratio} (upper quartile) and points ≥ ${count} (median).`,
		listEmpty: "No ward reaches this threshold.",
		listPick: "See {name} on the map",
		listMeta: (count: string, population: string) =>
			`${count} points · ${population} residents`,
		sources: "Sources and method",
		method: [
			[
				"Demand",
				"Centre-ward population density × circle area, plus company points in the circle (sample review marks excluded). The proxy column is the density × area part alone.",
			],
			[
				"Competition",
				"Inverse of the same-sector point count in the circle, grouped by OSM kind. A ward with missing data is never treated as weak competition.",
			],
			[
				"Access",
				"Main roads plus residential and alley ways crossing the circle; each feature counts once.",
			],
			[
				"Reference set",
				"One sample per ward with data: the recorded point nearest that ward's mean point position, same radius. Tied percentiles share a midrank.",
			],
		] as readonly (readonly [string, string])[],
		sourceLinks: [
			["OpenStreetMap · ODbL", "https://www.openstreetmap.org/copyright"],
			["2025 arrangement record", "https://sapnhap.bando.com.vn/"],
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
	return a.lon === b.lon && a.lat === b.lat && a.name === b.name;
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
	const decimals = (value: number | null, digits: number) =>
		formatWardNumber(value, digits, locale);

	const results = useMemo(
		() => scoreSites(data, pins, sector, radiusKm),
		[data, pins, sector, radiusKm],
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
		if (resolved.length) onPins(resolved);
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
	const best = scored.reduce<SiteResult | null>(
		(top, result) =>
			!top || (result.score ?? 0) > (top.score ?? 0) ? result : top,
		null,
	);
	const ranked = [...scored].sort((a, b) => b.score - a.score);
	const sampleSize = results.reduce(
		(size, result) => Math.max(size, result.sampleSize),
		0,
	);

	const rows = [
		{ key: "ward", label: text.ward, cell: (r: SiteResult) => r.ward || "—" },
		{
			key: "proxy",
			label: text.proxy,
			cell: (r: SiteResult) => decimals(r.proxy, 0),
		},
		{
			key: "companies",
			label: text.companies,
			cell: (r: SiteResult) => decimals(r.companies, 0),
		},
		{
			key: "competitors",
			label: text.competitors,
			cell: (r: SiteResult) => decimals(r.competitors, 0),
		},
		{
			key: "main",
			label: text.main,
			cell: (r: SiteResult) => decimals(r.main, 0),
		},
		{
			key: "local",
			label: text.local,
			cell: (r: SiteResult) => decimals(r.local, 0),
		},
		{
			key: "pctDemand",
			label: text.percentileDemand,
			cell: (r: SiteResult) => decimals(r.percentiles?.demand ?? null, 0),
		},
		{
			key: "pctCompetition",
			label: text.percentileCompetition,
			cell: (r: SiteResult) => decimals(r.percentiles?.competition ?? null, 0),
		},
		{
			key: "pctAccess",
			label: text.percentileAccess,
			cell: (r: SiteResult) => decimals(r.percentiles?.access ?? null, 0),
		},
		{
			key: "status",
			label: text.status,
			cell: (r: SiteResult) => (r.reason ? text.reason[r.reason] : text.ok),
		},
		{
			key: "sample",
			label: text.sample,
			cell: (r: SiteResult) => decimals(r.sampleSize, 0),
		},
	] as const;

	const conclusion =
		ranked.length >= 2
			? text.conclusionLead(
					ranked[0].pin.name,
					decimals(ranked[0].score, 1),
					ranked[1].pin.name,
					decimals(ranked[0].score - ranked[1].score, 1),
				)
			: ranked.length === 1
				? text.conclusionSingle(
						ranked[0].pin.name,
						decimals(ranked[0].score, 1),
					)
				: text.conclusionNone;

	const ratioDigits = (value: number) => (Math.abs(value) >= 1 ? 2 : 4);
	const missingColor =
		gaps.find((row) => row.status === "missing")?.color ?? wardMissingColor;
	const zeroColor =
		gaps.find((row) => row.status === "zero")?.color ?? "#e8b364";

	return (
		<section className="hue-site" aria-labelledby="hue-site-heading">
			<header className="hue-site-head">
				<h2 id="hue-site-heading">{text.heading}</h2>
				<p className="hue-hint">{text.lede}</p>
				<p className="hue-site-disclosure">{disclosure}</p>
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
					{pins.map((pin) => (
						<span
							className="hue-site-pin"
							key={`${pin.name}-${pin.lon}-${pin.lat}`}
						>
							<span className="hue-site-pin-name">{pin.name}</span>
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
								onClick={() => onSector(id)}
							>
								{poiGroupLabel(id, locale)}
							</button>
						))}
					</div>
					<p className="hue-hint">{text.weights(siteWeights[sector])}</p>
				</fieldset>
			</div>

			{pins.length ? (
				<section
					className="hue-site-board"
					aria-labelledby="hue-site-board-heading"
				>
					<h3 id="hue-site-board-heading">{text.tableHeading}</h3>
					<p className="hue-hint">{text.tableHint}</p>
					<div className="hue-site-tablewrap">
						<table className="hue-site-table">
							<caption className="sr-only">{text.tableHeading}</caption>
							<thead>
								<tr>
									<th scope="col">{text.metric}</th>
									{results.map((result) => (
										<th
											key={`${result.pin.name}-${result.pin.lon}`}
											scope="col"
										>
											{result.pin.name}
											{best && samePin(best.pin, result.pin) ? (
												<span className="hue-site-besttag">{text.best}</span>
											) : null}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{rows.map((row) => (
									<tr key={row.key}>
										<th scope="row">{row.label}</th>
										{results.map((result) => (
											<td
												key={`${row.key}-${result.pin.name}-${result.pin.lon}`}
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
											key={`score-${result.pin.name}-${result.pin.lon}`}
											className={
												best && samePin(best.pin, result.pin)
													? "hue-site-num is-best"
													: "hue-site-num"
											}
										>
											{decimals(result.score, 1)}
										</td>
									))}
								</tr>
							</tbody>
						</table>
					</div>
					<p className="hue-hint">{text.percentileHint}</p>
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
						<div className="hue-site-lists">
							<section aria-labelledby="hue-site-opportunity">
								<h4 id="hue-site-opportunity">{text.opportunityHeading}</h4>
								<p className="hue-hint">
									{lists.thresholds
										? text.opportunityHint(
												decimals(lists.thresholds.populationMedian, 0),
												decimals(lists.thresholds.countMedian, 0),
											)
										: text.listEmpty}
								</p>
								<ul className="hue-site-picks">
									{lists.opportunity.map((pick) => (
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
							<section aria-labelledby="hue-site-saturation">
								<h4 id="hue-site-saturation">{text.saturationHeading}</h4>
								<p className="hue-hint">
									{lists.thresholds
										? text.saturationHint(
												decimals(
													lists.thresholds.ratioThirdQuartile,
													ratioDigits(lists.thresholds.ratioThirdQuartile),
												),
												decimals(lists.thresholds.countMedian, 0),
											)
										: text.listEmpty}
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
