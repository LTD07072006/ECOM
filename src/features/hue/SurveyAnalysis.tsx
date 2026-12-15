"use client";

import { useId, useMemo, useState } from "react";
import "../../app/styles/hue-survey.css";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import type { Data, Selection } from "./model";
import { type Coordinates, coordinatesOf, poiGroupLabel } from "./points";
import {
	formatRoadKm,
	formatShapeArea,
	isCurrentResult,
	maxSurveyCenters,
	maxSurveyRadiusKm,
	minSurveyRadiusKm,
	type PolygonProblem,
	paginate,
	surveyAnalysis,
	surveyRadii,
} from "./survey";

const copy = {
	vi: {
		heading: "Bán kính và vùng khảo sát",
		lede: "Chọn tâm trên bản đồ hoặc dùng điểm đang chọn. Điểm, công ty và chiều dài đường chỉ tính trong vùng; dân số không được nội suy cho vùng.",
		radiusLegend: "Bán kính",
		customRadius: "Bán kính tùy chỉnh",
		km: "km",
		invalidRadius: `Bán kính phải trong khoảng ${formatNumber("vi", minSurveyRadiusKm)}–${formatNumber("vi", maxSurveyRadiusKm)} km.`,
		centersLegend: "Tâm bán kính",
		noCenters:
			"Chưa có tâm. Mở công cụ Bán kính trên bản đồ và bấm một điểm, hoặc dùng điểm đang chọn.",
		useSelection: "Dùng điểm đang chọn",
		replaceWith: "Thay bằng điểm đang chọn",
		removeCenter: "Bỏ tâm",
		clearCenters: "Xóa hai tâm",
		clearArea: "Xóa vùng",
		centerLabel: (index: number) =>
			index === 0 ? "Tâm A" : index === 1 ? "Tâm B" : "Tâm",
		centerFull: "Đã đủ hai tâm. Bỏ một tâm trước khi thêm.",
		noSelection: "Bản đồ chưa chọn điểm nào. Chọn một POI để dùng làm tâm.",
		resultsHeading: "Kết quả trong vùng",
		emptyResults: "Chưa có tâm hoặc vùng để phân tích.",
		area: "Diện tích",
		poiTotal: "Điểm POI",
		companyTotal: "Điểm công ty",
		roadLength: "Chiều dài đường đã cắt",
		roadSegments: "đoạn",
		groups: "POI theo nhóm",
		companyGroups: "Công ty theo nhóm",
		noPoints: "Không có điểm nào trong vùng này.",
		compareHeading: "So sánh vùng",
		tableShape: "Vùng",
		tablePoi: "POI",
		tableCompanies: "Công ty",
		tableRoad: "Đường đã cắt",
		tableArea: "Diện tích",
		listHeading: "Danh sách điểm trong vùng",
		listEmpty: "Không có điểm nào trong vùng.",
		listStatus: (from: number, to: number, total: number) =>
			`Đang xem ${from}–${to} trên ${total} điểm.`,
		prevPage: "Trang trước",
		nextPage: "Trang sau",
		pageOf: (page: number, pages: number) => `Trang ${page}/${pages}`,
		unnamed: "Chưa có tên trong nguồn",
		inShapes: (labels: string) => `Trong ${labels}`,
		areaLabelVi: "Vùng vẽ tay",
		polygonNone: "Chưa vẽ vùng khảo sát.",
		polygonValid: (area: string) => `Vùng hợp lệ, ${area}.`,
		problems: {
			"too-few-points": "Vùng cần ít nhất ba điểm khác nhau.",
			"too-many-points": `Vùng có quá nhiều điểm; giới hạn ${formatNumber("vi", 200)} điểm.`,
			"duplicate-points": "Vùng có điểm trùng nhau nên không đo được.",
			"zero-area": "Vùng có diện tích bằng 0; các điểm thẳng hàng.",
			"self-intersection": "Vùng tự cắt nhau. Vẽ lại để có một đa giác đơn.",
		} satisfies Record<PolygonProblem, string>,
		borderCrossing: (outside: number, samples: number) =>
			`Vùng vượt ranh giới thành phố: ${outside}/${samples} điểm viền nằm ngoài địa giới. Phần ngoài thành phố không có dữ liệu.`,
		borderOutside:
			"Vùng nằm hoàn toàn ngoài địa giới thành phố nên không có dữ liệu.",
		borderHole:
			"Vùng nằm trong phần lỗ của địa giới thành phố (sông, phá hoặc vùng không có dữ liệu).",
		borderHeading: "Cảnh báo ranh giới",
		truncated:
			"Phép tính đã dừng ở giới hạn đoạn đường cho phép; chiều dài bên dưới chỉ là một phần.",
		populationNote:
			"Dân số chỉ công bố theo phường, xã. Vùng bán kính không cộng dồn hay nội suy dân số.",
		methodNote:
			"Khoảng cách và chiều dài là km trên mặt cầu; điểm nằm đúng biên được tính một lần.",
		noBoundary:
			"Chưa tải đường bao thành phố nên chưa kiểm tra được ranh giới.",
	},
	en: {
		heading: "Radius and survey area",
		lede: "Pick a centre on the map or use the current selection. Points, companies and road length are counted inside the area only; population is never interpolated for it.",
		radiusLegend: "Radius",
		customRadius: "Custom radius",
		km: "km",
		invalidRadius: `Radius must be between ${formatNumber("en", minSurveyRadiusKm)} and ${formatNumber("en", maxSurveyRadiusKm)} km.`,
		centersLegend: "Radius centres",
		noCenters:
			"No centre yet. Open the Radius tool on the map and click a point, or use the current selection.",
		useSelection: "Use the current selection",
		replaceWith: "Replace with the current selection",
		removeCenter: "Remove centre",
		clearCenters: "Clear both centres",
		clearArea: "Clear area",
		centerLabel: (index: number) =>
			index === 0 ? "Centre A" : index === 1 ? "Centre B" : "Centre",
		centerFull: "Two centres is the limit. Remove one before adding another.",
		noSelection:
			"Nothing is selected on the map. Select a POI to use as a centre.",
		resultsHeading: "Results inside the area",
		emptyResults: "No centre or area to analyse yet.",
		area: "Area",
		poiTotal: "POI points",
		companyTotal: "Company points",
		roadLength: "Clipped road length",
		roadSegments: "segments",
		groups: "POI by group",
		companyGroups: "Companies by group",
		noPoints: "No points inside this area.",
		compareHeading: "Area comparison",
		tableShape: "Area",
		tablePoi: "POI",
		tableCompanies: "Companies",
		tableRoad: "Clipped road",
		tableArea: "Area",
		listHeading: "Points inside the area",
		listEmpty: "No points inside the area.",
		listStatus: (from: number, to: number, total: number) =>
			`Showing ${from}–${to} of ${total} points.`,
		prevPage: "Previous page",
		nextPage: "Next page",
		pageOf: (page: number, pages: number) => `Page ${page} of ${pages}`,
		unnamed: "Unnamed in the source",
		inShapes: (labels: string) => `In ${labels}`,
		areaLabelVi: "Drawn area",
		polygonNone: "No survey area drawn yet.",
		polygonValid: (area: string) => `Valid area, ${area}.`,
		problems: {
			"too-few-points": "An area needs at least three distinct points.",
			"too-many-points": `The area has too many points; the limit is ${formatNumber("en", 200)}.`,
			"duplicate-points": "The area repeats points, so it cannot be measured.",
			"zero-area": "The area has zero area; its points are in a straight line.",
			"self-intersection":
				"The area crosses itself. Draw a simple polygon again.",
		} satisfies Record<PolygonProblem, string>,
		borderCrossing: (outside: number, samples: number) =>
			`The area leaves the city outline: ${outside}/${samples} outline points are outside it. The part outside the city has no data.`,
		borderOutside:
			"The area lies entirely outside the city outline, so it has no data.",
		borderHole:
			"The area lies inside a hole of the city outline (a river, lagoon or area without data).",
		borderHeading: "Boundary warning",
		truncated:
			"The calculation stopped at the segment budget; the length below is partial.",
		populationNote:
			"Population is published per ward only. A radius area never sums or interpolates population.",
		methodNote:
			"Distances and lengths are kilometres on the sphere; a point exactly on the edge counts once.",
		noBoundary: "The city outline is not loaded, so the boundary is unchecked.",
	},
} as const;

type Props = {
	/** Filtered map layers: only what the filters keep is counted. */
	data: Data;
	/** Radius centres in GeoJSON order; the map draws them. */
	centers: Coordinates[];
	/** Drawn survey area; empty when none. */
	polygon: Coordinates[];
	radiusKm: number;
	onCenters: (centers: Coordinates[]) => void;
	onPolygon: (polygon: Coordinates[]) => void;
	onRadius: (radiusKm: number) => void;
	selection: Selection | null;
	onSelect: (selection: Selection) => void;
};

const coordinateText = (point: Coordinates): string =>
	`${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`;

/**
 * HUE-18 radius and survey-area analysis. The map and the toolbar own the
 * drawing; this panel owns the numbers, so it recomputes from the current
 * centres, radius and drawn area and never shows a result for older inputs.
 */
export function SurveyAnalysis({
	data,
	centers,
	polygon,
	radiusKm,
	onCenters,
	onPolygon,
	onRadius,
	selection,
	onSelect,
}: Props) {
	const locale = useLocale();
	const text = copy[locale];
	const uid = useId();
	const number = (value: number, digits = 0) =>
		formatNumber(locale, value, {
			maximumFractionDigits: digits,
			minimumFractionDigits: digits,
		});

	const input = useMemo(
		() => ({ centers, polygon, radiusKm }),
		[centers, polygon, radiusKm],
	);
	const result = useMemo(() => surveyAnalysis(data, input), [data, input]);
	const current = isCurrentResult(result, input);

	// The page belongs to one result: a new centre or radius starts at page 1
	// instead of leaving a reader on a page that no longer exists.
	const [pager, setPager] = useState({ key: "", page: 1 });
	const page = pager.key === result.key ? pager.page : 1;
	const paged = paginate(result.rows, page);
	const turnTo = (next: number) => setPager({ key: result.key, page: next });

	const selectedPoint = useMemo(() => {
		if (!selection) return null;
		return coordinatesOf(selection.feature);
	}, [selection]);

	const full = centers.length >= maxSurveyCenters;
	const shapeLabel = (index: number, kind: string): string =>
		kind === "polygon" ? text.areaLabelVi : text.centerLabel(index);
	const shapes = current ? result.shapes : [];
	const centerShapes = shapes.filter((entry) => entry.shape.kind === "circle");
	const areaShape = shapes.find((entry) => entry.shape.kind === "polygon");
	const radiusInvalid =
		!Number.isFinite(radiusKm) ||
		radiusKm < minSurveyRadiusKm ||
		radiusKm > maxSurveyRadiusKm;

	const addCenter = (point: Coordinates) => {
		if (full) return;
		const duplicate = centers.some(
			(center) =>
				Math.abs(center.lon - point.lon) < 1e-9 &&
				Math.abs(center.lat - point.lat) < 1e-9,
		);
		if (duplicate) return;
		onCenters([...centers, point].slice(0, maxSurveyCenters));
	};

	const groupList = (
		groups: readonly { id: string; count: number }[],
		label: string,
	) =>
		groups.length ? (
			<div className="hue-survey-groups">
				<h5>{label}</h5>
				<ul>
					{groups.map((group) => (
						<li key={group.id}>
							<span>{poiGroupLabel(group.id, locale)}</span>
							<span>{number(group.count)}</span>
						</li>
					))}
				</ul>
			</div>
		) : null;

	return (
		<section className="hue-survey" aria-labelledby={`${uid}-heading`}>
			<header className="hue-survey-head">
				<h3 id={`${uid}-heading`}>{text.heading}</h3>
				<p>{text.lede}</p>
			</header>

			<fieldset className="hue-survey-radius">
				<legend>{text.radiusLegend}</legend>
				<div className="hue-survey-chips">
					{surveyRadii.map((preset) => (
						<button
							type="button"
							key={preset}
							aria-pressed={!radiusInvalid && radiusKm === preset}
							onClick={() => onRadius(preset)}
						>
							{preset < 1
								? `${number(preset * 1000)} m`
								: `${number(preset, preset % 1 === 0 ? 0 : 1)} km`}
						</button>
					))}
				</div>
				<label className="hue-survey-custom">
					{text.customRadius}
					<input
						type="number"
						inputMode="decimal"
						min={minSurveyRadiusKm}
						max={maxSurveyRadiusKm}
						step="0.05"
						value={Number.isFinite(radiusKm) ? radiusKm : ""}
						onChange={(event) => {
							const next = Number(event.target.value.replace(",", "."));
							if (next >= minSurveyRadiusKm && next <= maxSurveyRadiusKm)
								onRadius(next);
						}}
					/>
					<span>{text.km}</span>
				</label>
				{radiusInvalid ? (
					<p className="hue-survey-error" role="alert">
						{text.invalidRadius}
					</p>
				) : null}
			</fieldset>

			<section aria-labelledby={`${uid}-centers`}>
				<h4 id={`${uid}-centers`}>{text.centersLegend}</h4>
				{centers.length ? (
					<ul className="hue-survey-centers">
						{centers.map((center, index) => (
							<li key={`${center.lon},${center.lat}`}>
								<span className="hue-survey-center-name">
									{text.centerLabel(index)}
								</span>
								<span className="hue-survey-coordinates">
									{coordinateText(center)}
								</span>
								<span className="hue-survey-actions">
									<button
										type="button"
										disabled={
											!selectedPoint ||
											centers.some(
												(c, i) =>
													i !== index &&
													c.lon === selectedPoint.lon &&
													c.lat === selectedPoint.lat,
											)
										}
										onClick={() =>
											selectedPoint &&
											onCenters(
												centers.map((entry, position) =>
													position === index ? selectedPoint : entry,
												),
											)
										}
									>
										{text.replaceWith}
									</button>
									<button
										type="button"
										onClick={() =>
											onCenters(centers.filter((_, pos) => pos !== index))
										}
									>
										{text.removeCenter}
									</button>
								</span>
							</li>
						))}
					</ul>
				) : (
					<p className="hue-survey-hint">{text.noCenters}</p>
				)}
				<div className="hue-survey-actions">
					<button
						type="button"
						disabled={!selectedPoint || full}
						onClick={() => selectedPoint && addCenter(selectedPoint)}
					>
						{text.useSelection}
					</button>
					<button
						type="button"
						disabled={!centers.length}
						onClick={() => onCenters([])}
					>
						{text.clearCenters}
					</button>
					<button
						type="button"
						disabled={!polygon.length}
						onClick={() => onPolygon([])}
					>
						{text.clearArea}
					</button>
				</div>
				<p className="hue-survey-hint" aria-live="polite">
					{full ? text.centerFull : selectedPoint ? "" : text.noSelection}
				</p>
			</section>

			<section aria-labelledby={`${uid}-results`}>
				<h4 id={`${uid}-results`}>{text.resultsHeading}</h4>
				{!current ? (
					<p className="hue-survey-hint">{text.emptyResults}</p>
				) : null}
				{current && !shapes.length ? (
					<p className="hue-survey-hint">{text.emptyResults}</p>
				) : null}

				{current && result.polygon.valid === false ? (
					<p className="hue-survey-error" role="alert">
						{text.problems[result.polygon.problem]}
					</p>
				) : null}
				{current && !polygon.length ? (
					<p className="hue-survey-hint">{text.polygonNone}</p>
				) : null}
				{current && areaShape ? (
					<p className="hue-survey-hint">
						{text.polygonValid(
							formatShapeArea(areaShape.shape.areaKm2, locale),
						)}
					</p>
				) : null}

				<div className="hue-survey-cards">
					{centerShapes.map((entry) => (
						<article key={`circle-${entry.shape.index}`}>
							<h5>
								{shapeLabel(entry.shape.index, entry.shape.kind)} ·{" "}
								{entry.shape.kind === "circle"
									? formatRoadKm(entry.shape.radiusKm, locale)
									: ""}
							</h5>
							{entry.shape.kind === "circle" ? (
								<p className="hue-survey-coordinates">
									{coordinateText(entry.shape.center)}
								</p>
							) : null}
							<dl className="hue-survey-facts">
								<div>
									<dt>{text.poiTotal}</dt>
									<dd>{number(entry.poiTotal)}</dd>
								</div>
								<div>
									<dt>{text.companyTotal}</dt>
									<dd>{number(entry.companyTotal)}</dd>
								</div>
								<div>
									<dt>{text.roadLength}</dt>
									<dd>
										{formatRoadKm(entry.roadKm, locale)}{" "}
										<span className="hue-survey-unit">
											({number(entry.roadSegments)} {text.roadSegments})
										</span>
									</dd>
								</div>
							</dl>
							{entry.poiTotal ? null : (
								<p className="hue-survey-hint">{text.noPoints}</p>
							)}
							{groupList(entry.poiGroups, text.groups)}
							{groupList(entry.companyGroups, text.companyGroups)}
						</article>
					))}

					{areaShape ? (
						<article key="polygon">
							<h5>{text.areaLabelVi}</h5>
							<dl className="hue-survey-facts">
								<div>
									<dt>{text.area}</dt>
									<dd>{formatShapeArea(areaShape.shape.areaKm2, locale)}</dd>
								</div>
								<div>
									<dt>{text.poiTotal}</dt>
									<dd>{number(areaShape.poiTotal)}</dd>
								</div>
								<div>
									<dt>{text.companyTotal}</dt>
									<dd>{number(areaShape.companyTotal)}</dd>
								</div>
								<div>
									<dt>{text.roadLength}</dt>
									<dd>
										{formatRoadKm(areaShape.roadKm, locale)}{" "}
										<span className="hue-survey-unit">
											({number(areaShape.roadSegments)} {text.roadSegments})
										</span>
									</dd>
								</div>
							</dl>
							{areaShape.poiTotal ? null : (
								<p className="hue-survey-hint">{text.noPoints}</p>
							)}
							{groupList(areaShape.poiGroups, text.groups)}
							{groupList(areaShape.companyGroups, text.companyGroups)}
						</article>
					) : null}
				</div>

				{current && shapes.length > 1 ? (
					<div className="hue-survey-tablewrap">
						<table className="hue-survey-table">
							<caption>{text.compareHeading}</caption>
							<thead>
								<tr>
									<th scope="col">{text.tableShape}</th>
									<th scope="col">{text.tablePoi}</th>
									<th scope="col">{text.tableCompanies}</th>
									<th scope="col">{text.tableRoad}</th>
									<th scope="col">{text.tableArea}</th>
								</tr>
							</thead>
							<tbody>
								{shapes.map((entry) => (
									<tr key={`${entry.shape.kind}-${entry.shape.index}`}>
										<th scope="row">
											{shapeLabel(entry.shape.index, entry.shape.kind)}
										</th>
										<td>{number(entry.poiTotal)}</td>
										<td>{number(entry.companyTotal)}</td>
										<td>{formatRoadKm(entry.roadKm, locale)}</td>
										<td>{formatShapeArea(entry.shape.areaKm2, locale)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : null}

				{current && result.borders.length ? (
					<div className="hue-survey-border" role="alert">
						<h5>{text.borderHeading}</h5>
						<ul>
							{result.borders.map((border) => (
								<li key={`border-${border.shape}`}>
									{border.level === "crossing"
										? text.borderCrossing(border.outside, border.samples)
										: border.level === "in-city-hole"
											? text.borderHole
											: text.borderOutside}
								</li>
							))}
						</ul>
					</div>
				) : null}
				{current && result.truncated ? (
					<p className="hue-survey-error" role="alert">
						{text.truncated}
					</p>
				) : null}
				{current && !data.city ? (
					<p className="hue-survey-hint">{text.noBoundary}</p>
				) : null}
			</section>

			{current && shapes.length ? (
				<section aria-labelledby={`${uid}-list`}>
					<h4 id={`${uid}-list`}>{text.listHeading}</h4>
					{paged.items.length ? (
						<>
							<ul className="hue-survey-list">
								{paged.items.map((row) => (
									<li key={`${row.dataset}-${row.id}`}>
										<button
											type="button"
											onClick={() =>
												onSelect({ dataset: row.dataset, feature: row.feature })
											}
										>
											<span className="hue-survey-list-name">
												{row.name || text.unnamed}
											</span>
											<span className="hue-survey-list-meta">
												{row.kind
													? poiGroupLabel(row.group, locale)
													: row.group}
												{" · "}
												{row.coordinates.lat.toFixed(5)},{" "}
												{row.coordinates.lon.toFixed(5)}
												{" · "}
												{text.inShapes(
													row.shapes
														.map((index) => {
															const shape = shapes.find(
																(entry) => entry.shape.index === index,
															);
															return shape
																? shapeLabel(index, shape.shape.kind)
																: String(index + 1);
														})
														.join(", "),
												)}
											</span>
										</button>
									</li>
								))}
							</ul>
							<div className="hue-survey-pages">
								<button
									type="button"
									disabled={paged.page <= 1}
									onClick={() => turnTo(paged.page - 1)}
								>
									{text.prevPage}
								</button>
								<span aria-live="polite">
									{text.pageOf(paged.page, paged.pages)} ·{" "}
									{text.listStatus(paged.from, paged.to, paged.total)}
								</span>
								<button
									type="button"
									disabled={paged.page >= paged.pages}
									onClick={() => turnTo(paged.page + 1)}
								>
									{text.nextPage}
								</button>
							</div>
						</>
					) : (
						<p className="hue-survey-hint">{text.listEmpty}</p>
					)}
				</section>
			) : null}

			<footer className="hue-survey-notes">
				<p>{text.populationNote}</p>
				<p>{text.methodNote}</p>
			</footer>
		</section>
	);
}
