"use client";

import { useId, useMemo } from "react";
import "../../app/styles/hue-river.css";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import { discoveryPhoto, MediaIllustration } from "./discovery-media";
import { RiverCompareChart } from "./HueCharts";
import { sightById, sightSelection } from "./sights-data";
import { formatArea, formatDistance } from "./map-tools";
import type { Data, Selection } from "./model";
import { type Coordinates, coordinatesOf, poiGroupLabel } from "./points";
import {
	type Bank,
	bankComparison,
	bankPeriods,
	bankPois,
	bankWardCodes,
	bridgeCandidateNames,
	bridgeheadPois,
	bridgeheads,
	bridgeScanRadiusKm,
	bridgeSpans,
	crossBankReach,
	missingBridges,
} from "./river";

const copy = {
	vi: {
		heading: "Kinh tế hai bờ sông Hương",
		lede: "So sánh bờ Bắc và bờ Nam theo cùng bộ chỉ tiêu, đọc khoảng cách thẳng giữa hai đầu mỗi cây cầu và mức tập trung điểm quanh đầu cầu. Không có thời gian đi bộ hay lộ trình vì dự án chưa có mạng định tuyến.",
		banksLegend: "Địa bàn gộp vào mỗi bờ",
		banksHeading: "Địa bàn gộp vào mỗi bờ",
		highlightRow: "Làm nổi bật",
		banksNote:
			"Đây là cách gộp theo phường, không phải ranh giới sông do cơ quan công bố: một phường có thể nằm vắt qua sông hoặc kênh nên không gán bờ cho từng điểm.",
		bank: { north: "Bờ Bắc", south: "Bờ Nam" } satisfies Record<Bank, string>,
		wards: "Địa bàn",
		population: "Dân số hồ sơ",
		area: "Diện tích",
		density: "Mật độ dân số",
		densityUnit: "/km²",
		pois: "Tổng POI đã ghi nhận",
		companies: "Cơ sở kinh doanh mẫu",
		groups: "Cơ cấu POI",
		missingWard: (codes: string) => `Thiếu dữ liệu cho mã ${codes}.`,
		noFigure: "Chưa có dữ liệu",
		periods: (wards: string, pois: string) =>
			`Dân số, diện tích: ${wards}. POI: ${pois}. Hai kỳ dữ liệu khác nhau nên chỉ đọc dân số và diện tích như cùng kỳ.`,
		showBank: (bank: string) => `Làm nổi bật điểm ${bank.toLowerCase()}`,
		showOnMap: "Xem trên bản đồ",
		noBankPoints: "Chưa ghi nhận điểm ở bờ này.",
		wardsHeading: "Phường trong nhóm bờ",
		bridgesHeading: "Đầu cầu và khoảng cách thẳng",
		bridgeNote:
			"Khoảng cách đo giữa hai đỉnh xa nhau nhất của các đoạn đường cùng tên, gồm cả đường dẫn lên cầu, nên không phải chiều dài công bố của công trình.",
		bridge: "Cầu",
		span: "Khoảng cách thẳng",
		northHead: "Điểm đầu bắc",
		southHead: "Điểm đầu nam",
		headRadius: (radius: string) => `Bán kính ${radius} quanh mỗi đầu cầu`,
		showHeads: "Làm nổi bật điểm hai đầu cầu",
		noHeads: "Không có điểm nào trong bán kính này.",
		missingBridges: (names: string) =>
			`Chưa có hình học cho ${names} trong lớp đường nên không đo.`,
		reachHeading: "Điểm đang chọn so với các cầu",
		reachEmpty:
			"Chọn một điểm trên bản đồ để xem nó gần đầu cầu nào và cách bao xa theo đường thẳng.",
		reachNear: (side: string) => `Gần đầu ${side.toLowerCase()} hơn`,
		reachFar: "Đầu bên kia",
		reachNote:
			"Chỉ là khoảng cách thẳng. Muốn biết quãng đường thực tế phải có mạng định tuyến qua cầu; ở đây không ước lượng thời gian đi bộ.",
		noPoints: "Chưa tải lớp POI nên chưa đếm được điểm.",
		noRoads: "Chưa tải lớp đường nên chưa đo được cầu.",
		methodHeading: "Nguồn & phương pháp",
		method:
			"Điểm nằm đúng bán kính vẫn được tính. Mỗi đầu cầu đếm riêng nên một điểm gần cả hai đầu xuất hiện ở cả hai cột.",
		source:
			"Chỉ hiển thị bến thuyền hoặc dịch vụ đường thủy khi có thông tin vận hành công khai; hiện chưa có nguồn nào như vậy nên không đưa lên bản đồ.",
	},
	en: {
		heading: "Economy on the two banks of the Hương",
		lede: "Both banks on the same indicators, the straight reading between the two ends of each bridge, and how points gather around them. No walking time and no route, because the project ships no routing network.",
		banksLegend: "Wards grouped into each bank",
		banksHeading: "Wards grouped into each bank",
		highlightRow: "Highlight",
		banksNote:
			"This is a ward grouping, not a published river boundary: one ward can straddle the river or a canal, so no point is given a bank of its own.",
		bank: { north: "North bank", south: "South bank" } satisfies Record<
			Bank,
			string
		>,
		wards: "Wards",
		population: "Record population",
		area: "Area",
		density: "Population density",
		densityUnit: "/km²",
		pois: "All recorded POIs",
		companies: "Sample business sites",
		groups: "POI mix",
		missingWard: (codes: string) => `No data for code(s) ${codes}.`,
		noFigure: "No data",
		periods: (wards: string, pois: string) =>
			`Population and area: ${wards}. POI: ${pois}. The two periods differ, so only population and area read as the same period.`,
		showBank: (bank: string) => `Highlight ${bank.toLowerCase()} points`,
		showOnMap: "View on the map",
		noBankPoints: "No recorded points on this bank.",
		wardsHeading: "Wards inside each bank group",
		bridgesHeading: "Bridgeheads and straight distance",
		bridgeNote:
			"Measured between the two farthest vertices of the road segments sharing the name, approaches included, so it is not a published structure length.",
		bridge: "Bridge",
		span: "Straight distance",
		northHead: "North end points",
		southHead: "South end points",
		headRadius: (radius: string) => `Radius ${radius} around each bridge end`,
		showHeads: "Highlight points at both bridge ends",
		noHeads: "No point inside this radius.",
		missingBridges: (names: string) =>
			`No geometry for ${names} in the road layer, so it is not measured.`,
		reachHeading: "Selected point against the bridges",
		reachEmpty:
			"Select a point on the map to see which bridge end it is nearer and how far that is in a straight line.",
		reachNear: (side: string) => `Nearer the ${side.toLowerCase()} end`,
		reachFar: "Other end",
		reachNote:
			"Straight distance only. A real crossing needs a routing network over a bridge; no walking time is estimated here.",
		noPoints: "The POI layer is not loaded, so nothing is counted.",
		noRoads: "The road layer is not loaded, so no bridge is measured.",
		methodHeading: "Sources & method",
		method:
			"A point exactly on the radius still counts. Each bridge end counts on its own, so a point near both appears in both columns.",
		source:
			"Boat landings and water services are shown only with public operating information; no such source exists yet, so none is mapped.",
	},
} as const;

export type RiverStudyProps = {
	data: Data;
	selection: Selection | null;
	onSelect: (selection: Selection) => void;
	onShow: (places: Selection[]) => void;
	onSave: (selection: Selection) => void;
};

/**
 * HUE-41 / BS-07 block under the map: the ward-level bank proxy, the named
 * bridges and their bridgeheads. The component owns no map and no shared state —
 * highlighting goes through `onShow`, selection through `onSelect`.
 */
export function RiverStudy({
	data,
	selection,
	onSelect,
	onShow,
}: RiverStudyProps) {
	const locale = useLocale();
	const text = copy[locale];
	const headingId = useId();
	const number = (value: number, digits = 0) =>
		formatNumber(locale, value, { maximumFractionDigits: digits });

	const banks = useMemo(() => bankComparison(data), [data]);
	const spans = useMemo(() => bridgeSpans(data), [data]);
	const heads = useMemo(() => bridgeheads(data, spans), [data, spans]);
	const missing = useMemo(() => missingBridges(data), [data]);
	const reach = useMemo(() => {
		const point: Coordinates | null = selection
			? coordinatesOf(selection.feature)
			: null;
		return point ? crossBankReach(spans, point) : null;
	}, [selection, spans]);

	const bridgeSight = sightById("truong-tien");
	const bridgePhoto = discoveryPhoto("river-bank");
	// The bridge photo decorates the bridge's own published POI, nothing else.
	const bridgeTarget = useMemo(
		() => (bridgeSight ? sightSelection(bridgeSight, data) : null),
		[bridgeSight, data],
	);

	const wardFeature = (code: string): Selection | null => {
		for (const feature of data.wards?.features ?? []) {
			const props = (feature.properties ?? {}) as Record<string, unknown>;
			if (String(props.code ?? props.id ?? "") === code)
				return { dataset: "wards", feature };
		}
		return null;
	};

	const poiSelections = (features: readonly GeoJSON.Feature[]): Selection[] =>
		features.map((feature) => ({ dataset: "pois", feature }));

	return (
		<section className="hue-river" aria-labelledby={headingId}>
			<header className="hue-river-head">
				<h2 id={headingId}>{text.heading}</h2>
				<RiverCompareChart banks={banks} />
				<p className="hue-hint">{text.lede}</p>
			</header>

			<section
				className="hue-river-banks"
				aria-labelledby={`${headingId}-banks`}
			>
				<header>
					<h3 id={`${headingId}-banks`}>{text.banksHeading}</h3>
					{bridgePhoto ? (
						<MediaIllustration photo={bridgePhoto}>
							{bridgeTarget && bridgeSight ? (
								<button
									type="button"
									className="hue-media-anchor"
									onClick={() => onSelect(bridgeTarget)}
								>
									{text.showOnMap} · {bridgeSight.name[locale]}
								</button>
							) : null}
						</MediaIllustration>
					) : null}
					<p className="hue-river-note">{text.banksNote}</p>
				</header>
				<table className="hue-river-table">
					<caption className="hue-river-caption">
						{text.periods(bankPeriods.wards[locale], bankPeriods.pois[locale])}
					</caption>
					<thead>
						<tr>
							<th scope="col">{text.banksLegend}</th>
							{banks.map((bank) => (
								<th key={bank.bank} scope="col">
									{text.bank[bank.bank]}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						<tr>
							<th scope="row">{text.wards}</th>
							{banks.map((bank) => (
								<td key={bank.bank}>
									<ul className="hue-river-wards">
										{bank.wards.map((ward) => {
											const target = wardFeature(ward.code);
											const label = `${ward.name} (${ward.code})`;
											return (
												<li key={ward.code}>
													{target ? (
														<button
															type="button"
															onClick={() => onSelect(target)}
														>
															{label}
														</button>
													) : (
														label
													)}
												</li>
											);
										})}
									</ul>
									{bank.missing.length ? (
										<span className="hue-river-warn">
											{text.missingWard(bank.missing.join(", "))}
										</span>
									) : null}
									<span className="hue-river-codes">
										{bankWardCodes[bank.bank].join(" · ")}
									</span>
								</td>
							))}
						</tr>
						<tr>
							<th scope="row">{text.population}</th>
							{banks.map((bank) => (
								<td key={bank.bank}>
									{bank.population === null
										? text.noFigure
										: number(bank.population)}
								</td>
							))}
						</tr>
						<tr>
							<th scope="row">{text.area}</th>
							{banks.map((bank) => (
								<td key={bank.bank}>
									{bank.areaKm2 === null
										? text.noFigure
										: formatArea(bank.areaKm2, locale)}
								</td>
							))}
						</tr>
						<tr>
							<th scope="row">{text.density}</th>
							{banks.map((bank) => (
								<td key={bank.bank}>
									{bank.density === null
										? text.noFigure
										: `${number(bank.density, 2)}${text.densityUnit}`}
								</td>
							))}
						</tr>
						<tr>
							<th scope="row">{text.pois}</th>
							{banks.map((bank) => (
								<td key={bank.bank}>
									{bank.pois === null ? text.noFigure : number(bank.pois)}
								</td>
							))}
						</tr>
						<tr>
							<th scope="row">{text.companies}</th>
							{banks.map((bank) => (
								<td key={bank.bank}>
									{bank.companies === null
										? text.noFigure
										: number(bank.companies)}
								</td>
							))}
						</tr>
						<tr>
							<th scope="row">{text.groups}</th>
							{banks.map((bank) => (
								<td key={bank.bank}>
									{bank.poiGroups.length ? (
										<ul className="hue-river-groups">
											{bank.poiGroups.map((group) => (
												<li key={group.id}>
													{poiGroupLabel(group.id, locale)} ·{" "}
													{number(group.count)}
												</li>
											))}
										</ul>
									) : (
										<span>{text.noPoints}</span>
									)}
								</td>
							))}
						</tr>
						<tr>
							<th scope="row">{text.highlightRow}</th>
							{banks.map((bank) => {
								const features = bankPois(data, bank.bank).map(
									(entry) => entry.feature,
								);
								return (
									<td key={bank.bank}>
										<button
											type="button"
											disabled={!features.length}
											onClick={() => onShow(poiSelections(features))}
										>
											{text.showBank(text.bank[bank.bank])}
										</button>
										{features.length ? null : (
											<span className="hue-river-warn">
												{text.noBankPoints}
											</span>
										)}
									</td>
								);
							})}
						</tr>
					</tbody>
				</table>
			</section>

			<section
				className="hue-river-bridges"
				aria-labelledby={`${headingId}-bridges`}
			>
				<header>
					<h3 id={`${headingId}-bridges`}>{text.bridgesHeading}</h3>
					<p className="hue-river-note">{text.bridgeNote}</p>
				</header>
				{spans.length ? (
					<>
						<p className="hue-hint">
							{text.headRadius(formatDistance(bridgeScanRadiusKm, locale))}
						</p>
						<table className="hue-river-table">
							<thead>
								<tr>
									<th scope="col">{text.bridge}</th>
									<th scope="col">{text.span}</th>
									<th scope="col">{text.northHead}</th>
									<th scope="col">{text.southHead}</th>
									<th scope="col">{text.showHeads}</th>
								</tr>
							</thead>
							<tbody>
								{heads.map((head) => {
									const span = spans.find((entry) => entry.name === head.name);
									const ends = span ? bridgeheadPois(data, span) : null;
									const places = ends
										? poiSelections([...ends.north, ...ends.south])
										: [];
									return (
										<tr key={head.name}>
											<th scope="row">{head.name}</th>
											<td>{formatDistance(head.spanKm, locale)}</td>
											<td>{number(head.north)}</td>
											<td>{number(head.south)}</td>
											<td>
												<button
													type="button"
													disabled={!places.length}
													onClick={() => onShow(places)}
												>
													{text.showHeads}
												</button>
												{places.length ? null : (
													<span className="hue-river-warn">{text.noHeads}</span>
												)}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</>
				) : (
					<p className="hue-river-warn">
						{data.roads
							? text.missingBridges(bridgeCandidateNames.join(", "))
							: text.noRoads}
					</p>
				)}
				{missing.length && spans.length ? (
					<p className="hue-river-note">
						{text.missingBridges(missing.join(", "))}
					</p>
				) : null}
			</section>

			<section
				className="hue-river-reach"
				aria-labelledby={`${headingId}-reach`}
			>
				<h3 id={`${headingId}-reach`}>{text.reachHeading}</h3>
				{reach ? (
					<>
						<ul className="hue-river-reach-list">
							{reach.map((entry) => (
								<li key={entry.name}>
									<span>{entry.name}</span>
									<span>
										{text.reachNear(text.bank[entry.nearSide])} ·{" "}
										{formatDistance(entry.nearKm, locale)}
									</span>
									<span>
										{text.reachFar} · {formatDistance(entry.farKm, locale)}
									</span>
								</li>
							))}
						</ul>
						<p className="hue-river-note">{text.reachNote}</p>
					</>
				) : (
					<p className="hue-hint">{text.reachEmpty}</p>
				)}
			</section>

			<footer className="hue-river-notes">
				<details className="hue-media-info hue-river-method">
					<summary>{`ⓘ ${text.methodHeading}`}</summary>
					<p>{text.method}</p>
					<p>{text.source}</p>
				</details>
			</footer>
		</section>
	);
}
