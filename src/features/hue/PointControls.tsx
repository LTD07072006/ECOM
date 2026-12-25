"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import { CoordinateBadge } from "./CoordinateBadge";
import { PointMedia } from "./IndustryArt";
import type { Data, Selection } from "./model";
import {
	businessCounts,
	type CompanyEvidenceTier,
	companyEvidenceCounts,
	coordinatesOf,
	coordinatesText,
	dropSurveyPoint,
	filterPoints,
	groupCounts,
	type IndustrialFilter,
	industrialCounts,
	isSaved,
	kindCounts,
	kindLabel,
	type Locale,
	mapHref,
	mergeSurveyPoint,
	nearestPoint,
	osmSnapshot,
	type PointFilters,
	parseSurveyPoints,
	poiGroup,
	poiGroupById,
	poiGroups,
	pointProperties,
	radiusCount,
	radiusOptions,
	type SurveyPoint,
	siteTypeCounts,
	siteTypeLabel,
	surveyPointFrom,
	surveyStorageKey,
	type Verification,
	verificationCounts,
} from "./points";
import { formatMeters, roadKindLabel, roadProperties } from "./roads";
import {
	type NearestRoad,
	nearestRoadMaxMeters,
	nearestRoadWithin,
} from "./site-score";
import { osmHref } from "./workspace-data";

const verificationLabels: Record<Verification, Record<Locale, string>> = {
	unverified: { vi: "Chưa xác minh", en: "Unverified" },
	representative: { vi: "Điểm đại diện", en: "Representative" },
	review: { vi: "Cần duyệt", en: "Needs review" },
};

const evidenceTierLabels: Record<
	CompanyEvidenceTier,
	Record<Locale, string>
> = {
	"verified-business": {
		vi: "Có bằng chứng doanh nghiệp",
		en: "With business evidence",
	},
	reference: {
		vi: "Cơ sở kinh doanh tham khảo",
		en: "Reference establishments",
	},
	review: {
		vi: "Cần duyệt (ngoài mẫu)",
		en: "Needs review (out of sample)",
	},
};

const industrialLabels: Record<IndustrialFilter, Record<Locale, string>> = {
	any: { vi: "Tất cả", en: "All" },
	inside: { vi: "Trong khu công nghiệp", en: "Inside industrial park" },
	outside: { vi: "Ngoài khu công nghiệp", en: "Outside industrial park" },
	unknown: { vi: "Chưa có thông tin", en: "No information" },
};

const controlsCopy = {
	vi: {
		heading: "Lọc điểm dịch vụ, công ty và cơ sở",
		about: "Nguồn & phương pháp",
		hint: "Địa bàn do bộ lọc phía trên quyết định. Nhóm và loại con áp dụng cho điểm dịch vụ; ngành, mức xác minh và loại cơ sở áp dụng cho công ty và cơ sở.",
		groups: "Nhóm địa điểm",
		groupsHint: "Biểu tượng, màu và số lượng tính trên tệp đã tải.",
		selectAll: "Chọn tất cả nhóm",
		clearAll: "Bỏ chọn",
		kinds: "Loại hình",
		kindsHint:
			"Chọn loại con trong nhóm đang chọn. Bộ lọc này cũng áp dụng cho ngành của công ty.",
		kindsTruncated:
			"Chỉ hiện các loại nhiều điểm nhất; chọn một nhóm để xem đủ.",
		companies: "Công ty và cơ sở trong tệp",
		evidence: "Phân loại bằng chứng doanh nghiệp",
		evidenceEmpty:
			"Không có cơ sở nào có bằng chứng doanh nghiệp đạt bộ lọc hiện tại (toàn thành phố hiện có 37/772 cơ sở mẫu đã xác minh MST qua VietQR/GDT; 735 điểm mẫu còn lại chưa xác minh pháp nhân).",
		verification: "Mức xác minh",
		siteTypes: "Loại cơ sở",
		industrial: "Khu công nghiệp",
		radius: "Bán kính quanh điểm đang chọn",
		radiusNeedsCenter: "Chọn một điểm trên bản đồ để làm tâm bán kính.",
		radiusUseSelection: "Lấy điểm đang chọn làm tâm",
		radiusClear: "Xóa vùng",
		radiusInside: (count: string, km: string) =>
			`${count} điểm trong ${km} km quanh tâm`,
		nearest: "Điểm gần nhất",
		nearestNone: "Chưa có tâm nên chưa tính được điểm gần nhất.",
		nearestPick: "Xem điểm gần nhất",
		counts: "Số lượng trong tệp đã tải",
		points: "Điểm có tọa độ",
		samplePoints: "Điểm trong mẫu",
		reviewCandidates: "Điểm cần duyệt",
		withoutCoordinates: "Điểm thiếu tọa độ",
		countsNote:
			"Mỗi điểm là một vị trí nguồn ghi nhận, không phải một doanh nghiệp đăng ký: không cộng thành số pháp nhân và không suy ra quy mô.",
		filtered: (count: string, total: string) =>
			`Hiển thị ${count}/${total} điểm sau lọc`,
		emptySample: "Chưa có điểm trong mẫu",
		emptyFilter: "Không điểm nào khớp bộ lọc đang chọn.",
		emptySampleNote:
			"Không kết luận là không có doanh nghiệp: mẫu chưa bao phủ toàn địa bàn.",
	},
	en: {
		heading: "Filter service points, businesses and sites",
		about: "Sources & method",
		hint: "The ward filter above decides the area. Groups and kinds apply to service points; industry, verification and site type apply to businesses and sites.",
		groups: "Point groups",
		groupsHint: "Icon, colour and counts come from the loaded file.",
		selectAll: "Select all groups",
		clearAll: "Clear",
		kinds: "Kinds",
		kindsHint:
			"Pick a sub-type inside the selected groups. This filter also applies to company industries.",
		kindsTruncated:
			"Showing the largest kinds only; pick a group to see every kind.",
		companies: "Businesses and sites in the file",
		evidence: "Business evidence classification",
		evidenceEmpty:
			"No establishments have verified business evidence under the active filters (citywide, 37 of 772 sample sites are VietQR/GDT-verified active businesses; the remaining 735 sample rows are unverified).",
		verification: "Verification",
		siteTypes: "Site type",
		industrial: "Industrial park",
		radius: "Radius around the selected point",
		radiusNeedsCenter: "Pick a point on the map to place the radius centre.",
		radiusUseSelection: "Use the selected point as centre",
		radiusClear: "Clear area",
		radiusInside: (count: string, km: string) =>
			`${count} points within ${km} km of the centre`,
		nearest: "Nearest point",
		nearestNone: "No centre yet, so no nearest point.",
		nearestPick: "Show the nearest point",
		counts: "Counts in the loaded file",
		points: "Points with coordinates",
		samplePoints: "Points in the sample",
		reviewCandidates: "Points needing review",
		withoutCoordinates: "Points without coordinates",
		countsNote:
			"Each point is one position the source records, not a registered business: the points are not added up into legal entities and do not imply scale.",
		filtered: (count: string, total: string) =>
			`Showing ${count}/${total} points after filtering`,
		emptySample: "No point in the sample",
		emptyFilter: "No point matches the current filter.",
		emptySampleNote: "The sample does not cover every business in the area.",
	},
} as const;

export function PointControls({
	data,
	filters,
	onChange,
	selection,
	onSelect,
}: {
	data: Data;
	filters: PointFilters;
	onChange: (next: PointFilters) => void;
	selection: Selection | null;
	onSelect: (next: Selection) => void;
}) {
	const locale = useLocale();
	const copy = controlsCopy[locale];
	const uid = useId();
	const number = (value: number) => formatNumber(locale, value);

	const groups = useMemo(() => groupCounts(data), [data]);
	const kinds = useMemo(
		() => kindCounts(data, filters.groups),
		[data, filters.groups],
	);
	const industries = useMemo(
		() => kindCounts({ pois: data.companies }, []),
		[data.companies],
	);
	const verifications = useMemo(() => verificationCounts(data), [data]);
	const evidenceCounts = useMemo(() => companyEvidenceCounts(data), [data]);
	const siteTypes = useMemo(
		() => siteTypeCounts(data, filters.includeReview),
		[data, filters.includeReview],
	);
	const industrial = useMemo(() => industrialCounts(data), [data]);
	const counts = useMemo(() => businessCounts(data), [data]);
	const filtered = useMemo(() => filterPoints(data, filters), [data, filters]);

	const total =
		(data.pois?.features.length ?? 0) + (data.companies?.features.length ?? 0);
	const shown =
		(filtered.pois?.features.length ?? 0) +
		(filtered.companies?.features.length ?? 0);

	const selectedCenter = selection ? coordinatesOf(selection.feature) : null;
	const nearest = filters.center
		? nearestPoint(filtered, filters.center)
		: null;
	const insideRadius = radiusCount(filtered, filters);
	const visibleKinds = filters.groups.length
		? kinds
		: kinds.filter((entry, i) => i < 12 || filters.kinds.includes(entry.kind));

	function toggleGroup(id: string) {
		const next = filters.groups.includes(id)
			? filters.groups.filter((entry) => entry !== id)
			: [...filters.groups, id];
		onChange({ ...filters, groups: next });
	}

	function toggleKind(kind: string) {
		const next = filters.kinds.includes(kind)
			? filters.kinds.filter((entry) => entry !== kind)
			: [...filters.kinds, kind];
		onChange({ ...filters, kinds: next });
	}

	function toggleVerification(verification: Verification) {
		const next = filters.verification.includes(verification)
			? filters.verification.filter((entry) => entry !== verification)
			: [...filters.verification, verification];
		onChange({
			...filters,
			verification: next,
			includeReview: filters.includeReview || next.includes("review"),
		});
	}

	function toggleEvidenceTier(tier: CompanyEvidenceTier) {
		const current = filters.evidenceTiers ?? [];
		const next = current.includes(tier)
			? current.filter((entry) => entry !== tier)
			: [...current, tier];
		onChange({
			...filters,
			evidenceTiers: next,
			includeReview: filters.includeReview || next.includes("review"),
		});
	}

	function toggleSiteType(siteType: string) {
		const next = filters.siteTypes.includes(siteType)
			? filters.siteTypes.filter((entry) => entry !== siteType)
			: [...filters.siteTypes, siteType];
		onChange({ ...filters, siteTypes: next });
	}

	function pickRadius(radiusKm: number) {
		const center = filters.center ?? selectedCenter;
		if (!center) return;
		onChange({
			...filters,
			center,
			radiusKm: filters.radiusKm === radiusKm ? null : radiusKm,
		});
	}

	return (
		<section className="hue-panel" aria-labelledby={`${uid}-heading`}>
			<h2 id={`${uid}-heading`}>{copy.heading}</h2>
			<details className="hue-about">
				<summary>{`ⓘ ${copy.about}`}</summary>
				<p className="hue-hint">{copy.hint}</p>
				<p className="hue-hint">{copy.groupsHint}</p>
				<p className="hue-hint">{copy.kindsHint}</p>
				<p className="hue-hint">{copy.countsNote}</p>
			</details>

			<fieldset className="hue-toggles" id={`${uid}-groups`}>
				<legend>{copy.groups}</legend>
				<label className="hue-toggle">
					<input
						type="checkbox"
						checked={filters.establishmentsOnly}
						onChange={(e) =>
							onChange({ ...filters, establishmentsOnly: e.target.checked })
						}
					/>
					{locale === "vi"
						? "Chỉ cơ sở thương mại có tên và đường"
						: "Named commercial sites with a street"}{" "}
					(
					{number(
						data.pois?.features.filter((f) => f.properties?.establishment)
							.length ?? 0,
					)}
					)
				</label>
				{groups.map((group) => {
					const definition = poiGroupById(group.id);
					if (!definition) return null;
					return (
						<label key={group.id} className="hue-toggle">
							<input
								type="checkbox"
								checked={filters.groups.includes(group.id)}
								onChange={() => toggleGroup(group.id)}
							/>
							<span
								aria-hidden="true"
								className="hue-swatch"
								style={{ background: definition.color }}
							/>
							<span aria-hidden="true">{definition.icon}</span>
							<span>
								{definition.label[locale]} ({number(group.count)})
							</span>
						</label>
					);
				})}
				<div className="hue-tools">
					<button
						type="button"
						onClick={() =>
							onChange({
								...filters,
								groups: poiGroups.map((group) => group.id),
							})
						}
					>
						{copy.selectAll}
					</button>
					<button
						type="button"
						onClick={() => onChange({ ...filters, groups: [] })}
					>
						{copy.clearAll}
					</button>
				</div>
			</fieldset>

			<fieldset className="hue-toggles" id={`${uid}-kinds`}>
				<legend>{copy.kinds}</legend>
				{visibleKinds.map((entry) => (
					<label key={entry.kind} className="hue-toggle">
						<input
							type="checkbox"
							checked={filters.kinds.includes(entry.kind)}
							onChange={() => toggleKind(entry.kind)}
						/>
						<span>
							{kindLabel(entry.kind, locale)} ({number(entry.count)})
						</span>
					</label>
				))}
				{filters.groups.length ? null : (
					<p className="hue-hint">{copy.kindsTruncated}</p>
				)}
			</fieldset>

			<fieldset className="hue-toggles" id={`${uid}-companies`}>
				<legend>{copy.companies}</legend>
				{industries.map((entry) => (
					<label key={entry.kind} className="hue-toggle">
						<input
							type="checkbox"
							checked={filters.kinds.includes(entry.kind)}
							onChange={() => toggleKind(entry.kind)}
						/>
						<span>
							{kindLabel(entry.kind, locale)} ({number(entry.count)})
						</span>
					</label>
				))}
				<label className="hue-toggle">
					<input
						type="checkbox"
						checked={filters.includeReview}
						onChange={(e) =>
							onChange({
								...filters,
								includeReview: e.target.checked,
								verification: filters.verification.filter(
									(v) => v !== "review",
								),
							})
						}
					/>
					{locale === "vi"
						? "Thêm vị trí ngoài mẫu cần duyệt"
						: "Include additional locations for review"}
				</label>
				<p className="hue-hint">{copy.evidence}</p>
				{evidenceCounts.map((entry) => (
					<label key={entry.tier} className="hue-toggle">
						<input
							type="checkbox"
							checked={(filters.evidenceTiers ?? []).includes(entry.tier)}
							onChange={() => toggleEvidenceTier(entry.tier)}
						/>
						<span>
							{evidenceTierLabels[entry.tier][locale]} ({number(entry.count)})
						</span>
					</label>
				))}
				{(filters.evidenceTiers?.length ?? 0) > 0 &&
				(filtered.companies?.features.length ?? 0) === 0 ? (
					<p className="hue-hint" role="status">
						{copy.evidenceEmpty}
					</p>
				) : null}
				<p className="hue-hint">{copy.verification}</p>
				{verifications.map((entry) => (
					<label key={entry.verification} className="hue-toggle">
						<input
							type="checkbox"
							checked={filters.verification.includes(entry.verification)}
							onChange={() => toggleVerification(entry.verification)}
						/>
						<span>
							{verificationLabels[entry.verification][locale]} (
							{number(entry.count)})
						</span>
					</label>
				))}
				{siteTypes.length ? (
					<>
						<p className="hue-hint">{copy.siteTypes}</p>
						{siteTypes.map((entry) => (
							<label key={entry.kind} className="hue-toggle">
								<input
									type="checkbox"
									checked={filters.siteTypes.includes(entry.kind)}
									onChange={() => toggleSiteType(entry.kind)}
								/>
								<span>
									{siteTypeLabel(entry.kind, locale)} ({number(entry.count)})
								</span>
							</label>
						))}
					</>
				) : null}
				<p className="hue-hint">{copy.industrial}</p>
				{(Object.keys(industrialLabels) as IndustrialFilter[]).map((bucket) => {
					const bucketCount =
						bucket === "any"
							? industrial.inside + industrial.outside + industrial.unknown
							: industrial[bucket];
					return (
						<label key={bucket} className="hue-toggle">
							<input
								type="radio"
								name={`${uid}-industrial`}
								checked={filters.industrial === bucket}
								onChange={() => onChange({ ...filters, industrial: bucket })}
							/>
							<span>
								{industrialLabels[bucket][locale]} ({number(bucketCount)})
							</span>
						</label>
					);
				})}
			</fieldset>

			<fieldset className="hue-toggles" id={`${uid}-radius`}>
				<legend>{copy.radius}</legend>
				<p className="hue-hint">
					{filters.center
						? `${copy.radiusInside(number(insideRadius), number(filters.radiusKm ?? 0))}`
						: copy.radiusNeedsCenter}
				</p>
				<div className="hue-tools">
					{radiusOptions.map((option) => (
						<button
							key={option}
							type="button"
							aria-pressed={filters.radiusKm === option}
							disabled={!filters.center && !selectedCenter}
							onClick={() => pickRadius(option)}
						>
							{option < 1
								? `${number(option * 1000)} m`
								: `${number(option)} km`}
						</button>
					))}
					<button
						type="button"
						disabled={!selectedCenter}
						onClick={() =>
							selectedCenter && onChange({ ...filters, center: selectedCenter })
						}
					>
						{copy.radiusUseSelection}
					</button>
					<button
						type="button"
						disabled={!filters.center && !filters.radiusKm}
						onClick={() =>
							onChange({ ...filters, center: null, radiusKm: null })
						}
					>
						{copy.radiusClear}
					</button>
				</div>
				<p className="hue-hint" role="status">
					{nearest
						? `${copy.nearest}: ${nearestPointLabel(nearest, locale)}`
						: copy.nearestNone}
				</p>
				{nearest ? (
					<button
						type="button"
						onClick={() =>
							onSelect({ dataset: nearest.dataset, feature: nearest.feature })
						}
					>
						{copy.nearestPick}
					</button>
				) : null}
			</fieldset>

			<section aria-labelledby={`${uid}-counts`}>
				<h2 id={`${uid}-counts`}>{copy.counts}</h2>
				<dl className="hue-facts">
					<div>
						<dt>{copy.points}</dt>
						<dd>{number(counts.points)}</dd>
					</div>
					<div>
						<dt>{copy.samplePoints}</dt>
						<dd>{number(counts.samplePoints)}</dd>
					</div>
					<div>
						<dt>{copy.reviewCandidates}</dt>
						<dd>{number(counts.reviewCandidates)}</dd>
					</div>
					{counts.withoutCoordinates ? (
						<div>
							<dt>{copy.withoutCoordinates}</dt>
							<dd>{number(counts.withoutCoordinates)}</dd>
						</div>
					) : null}
				</dl>
				<p className="hue-hint" role="status">
					{shown === 0
						? copy.emptySample
						: copy.filtered(number(shown), number(total))}
				</p>
				{shown === 0 ? (
					<>
						<p className="hue-hint">{copy.emptyFilter}</p>
						<p className="hue-hint">{copy.emptySampleNote}</p>
					</>
				) : null}
			</section>
		</section>
	);
}

function nearestPointLabel(
	point: ReturnType<typeof nearestPoint>,
	locale: Locale,
): string {
	if (!point) return "";
	const props = pointProperties(point.feature);
	const name = props.name || kindLabel(props.kind, locale);
	return `${name} · ${formatNumber(locale, point.distanceKm, {
		maximumFractionDigits: 2,
		minimumFractionDigits: 2,
	})} km`;
}

function nearestRoadText(
	street: NearestRoad,
	locale: Locale,
	copy: (typeof detailCopy)[Locale],
): string {
	const props = roadProperties(street.feature);
	const name = props.name || copy.nearestRoadUnnamed;
	// `formatMeters` prints a dash for zero; a centre line underfoot is real.
	const distance =
		street.meters < 1
			? locale === "vi"
				? "dưới 1 m"
				: "under 1 m"
			: formatMeters(street.meters, locale);
	return `${name} · ${roadKindLabel(props.kind, locale)} · ${distance}`;
}

const detailCopy = {
	vi: {
		heading: "Chi tiết điểm",
		about: "Nguồn & phương pháp",
		unnamed: "Điểm chưa có tên trong nguồn",
		kind: "Loại hình, ngành",
		group: "Nhóm",
		ward: "Mã phường, xã",
		wardName: (name: string, code: string) => `${name} (${code})`,
		address: "Địa chỉ",
		openingHours: "Giờ mở cửa",
		representative: "Điểm đại diện vùng, không phải cổng vào",
		verification: "Mức xác minh",
		enterpriseCode: "Mã doanh nghiệp",
		legalName: "Tên pháp lý",
		siteType: "Loại cơ sở",
		industrial: "Khu công nghiệp",
		industrialInside: "Trong khu công nghiệp",
		industrialOutside: "Ngoài khu công nghiệp",
		industrialUnknown: "Chưa có thông tin",
		nearestRoad: "Đường công bố gần nhất",
		nearestRoadUnnamed: "Đường không tên",
		nearestRoadWaiting: "Chưa tải lớp đường",
		nearestRoadNone: (distance: string) =>
			`Không có đường công bố nào trong ${distance}`,
		nearestRoadNote:
			"Khoảng cách đo tới tim đường đã công bố, không phải số nhà, cổng hay lối vào.",
		map: "Mở bằng ứng dụng bản đồ",
		source: "Nguồn và ngày",
		sourceOsm: "OpenStreetMap",
		sourceOverture: "Overture Maps Places",
		gers: "Mã GERS (Overture)",
		confidence: "Độ tin cậy của nguồn",
		save: "Lưu điểm cần khảo sát",
		saved: "Đã lưu. Bỏ khỏi danh sách khảo sát",
		savedStatus: "Đã lưu điểm cần khảo sát.",
		removedStatus: "Đã bỏ điểm khỏi danh sách khảo sát.",
		sample: "Thuộc mẫu điểm kinh doanh đã công bố",
		candidate: "Ngoài mẫu, cần duyệt trước khi dùng",
		disclosure:
			"Điểm từ OpenStreetMap, không phải hồ sơ đăng ký kinh doanh. Tọa độ chưa xác định không hiển thị trên bản đồ.",
		businessDisclosure:
			"Công ty và cơ sở do OpenStreetMap hoặc Overture Places ghi nhận, không phải hồ sơ đăng ký kinh doanh: không xác nhận mặt bằng, quy mô hay tình trạng hoạt động và không tính thành pháp nhân. Ngành do nguồn gán và có thể sai.",
		notAPoint: "Bộ lọc điểm chỉ áp dụng cho điểm dịch vụ và điểm công ty.",
		empty: "Chọn một điểm trên bản đồ hoặc trong kết quả tìm kiếm.",
		missing: "Chưa có trong nguồn",
	},
	en: {
		heading: "Point detail",
		about: "Sources & method",
		unnamed: "Unnamed in the source",
		kind: "Industry or kind",
		group: "Group",
		ward: "Ward code",
		wardName: (name: string, code: string) => `${name} (${code})`,
		address: "Address",
		openingHours: "Opening hours",
		representative: "Regional stand-in marker, not an entrance",
		verification: "Verification",
		enterpriseCode: "Enterprise code",
		legalName: "Legal name",
		siteType: "Site type",
		industrial: "Industrial park",
		industrialInside: "Inside an industrial park",
		industrialOutside: "Outside an industrial park",
		industrialUnknown: "No information",
		nearestRoad: "Nearest published street",
		nearestRoadUnnamed: "Unnamed street",
		nearestRoadWaiting: "The road layer is not loaded",
		nearestRoadNone: (distance: string) =>
			`No published road within ${distance}`,
		nearestRoadNote:
			"Measured to the published road centre line, not a house number, gate or entrance.",
		map: "Open in a map application",
		source: "Source and date",
		sourceOsm: "OpenStreetMap",
		sourceOverture: "Overture Maps Places",
		gers: "GERS ID (Overture)",
		confidence: "Source confidence",
		save: "Save as a survey point",
		saved: "Saved. Remove from the survey list",
		savedStatus: "Saved as a survey point.",
		removedStatus: "Removed from the survey list.",
		sample: "Part of the published business site sample",
		candidate: "Outside the sample; review before use",
		disclosure:
			"A point from OpenStreetMap, not a business-registry record. Points without coordinates are not drawn on the map.",
		businessDisclosure:
			"Businesses and sites come from OpenStreetMap or Overture Places, not a business-registry record: neither premises, scale nor trading status is confirmed, and the points are not counted as legal entities. The source-assigned industry can be wrong.",
		notAPoint: "The point filter only covers service and company points.",
		empty: "Pick a point on the map or in the search results.",
		missing: "Not in the source",
	},
} as const;

/**
 * The company's street context: one published centre line, or the honest
 * absence of one. A point without coordinates never borrows a row.
 */
function NearestRoadRow({
	coordinates,
	loaded,
	street,
	locale,
	copy,
}: {
	coordinates: string | null;
	loaded: boolean;
	street: NearestRoad | null;
	locale: Locale;
	copy: (typeof detailCopy)[Locale];
}) {
	if (!coordinates) return null;
	return (
		<div>
			<dt>{copy.nearestRoad}</dt>
			<dd>
				{!loaded
					? copy.nearestRoadWaiting
					: street
						? nearestRoadText(street, locale, copy)
						: copy.nearestRoadNone(formatMeters(nearestRoadMaxMeters, locale))}
			</dd>
		</div>
	);
}

type DetailStatus = "idle" | "saved" | "removed";

export function PointDetail({
	selection,
	data,
	embedded = false,
}: {
	selection: Selection | null;
	data: Data;
	/**
	 * Rendered inside the place card, which already shows the media and the
	 * quick actions: the facts, the disclosure fold and an inline copy button
	 * stay, so no photograph and no action appears twice in one card.
	 */
	embedded?: boolean;
}) {
	const locale = useLocale();
	const copy = detailCopy[locale];
	const [saved, setSaved] = useState<SurveyPoint[]>([]);
	const [status, setStatus] = useState<DetailStatus>("idle");
	// The company's honest street context: one published centre line, measured
	// from the same verified road geometry the analysis uses.
	const street = useMemo(() => {
		if (selection?.dataset !== "companies" || !data.roads) return null;
		const at = coordinatesOf(selection.feature);
		return at ? nearestRoadWithin(data, at) : null;
	}, [selection, data]);

	useEffect(() => {
		try {
			setSaved(
				parseSurveyPoints(window.localStorage.getItem(surveyStorageKey)),
			);
		} catch {
			setSaved([]);
		}
	}, []);

	useEffect(() => {
		if (status === "idle") return;
		const timer = window.setTimeout(() => setStatus("idle"), 4000);
		return () => window.clearTimeout(timer);
	}, [status]);

	const wardCode = selection?.feature.properties?.ward ?? "";
	const wardName = data.wards?.features.find(
		(feature) => feature.properties?.code === wardCode,
	)?.properties?.name as string | undefined;

	if (!selection) return <p className="hue-hint">{copy.empty}</p>;
	if (selection.dataset !== "pois" && selection.dataset !== "companies")
		return <p className="hue-hint">{copy.notAPoint}</p>;

	const props = pointProperties(selection.feature);
	const coordinates = coordinatesText(selection.feature);
	const ids = selection.feature.properties?.sourceIds;
	const sources = [
		...new Set([props.id, ...(Array.isArray(ids) ? ids : [])]),
	].filter((id): id is string => typeof id === "string" && !!osmHref(id));
	const overture =
		props.source === "overture" || props.id.startsWith("overture/");
	const date = props.sourceDate ?? (overture ? null : osmSnapshot);
	const sourceDate = date ? date.split("-").reverse().join("/") : copy.missing;
	const map = mapHref(selection.feature);
	const group = poiGroupById(poiGroup(props.kind));
	const isSavedPoint = isSaved(saved, props.id);

	function toggleSurvey() {
		const entry = surveyPointFrom(
			selection?.feature as GeoJSON.Feature,
			new Date().toISOString(),
		);
		if (!entry) return;
		const next = isSavedPoint
			? dropSurveyPoint(saved, entry.id)
			: mergeSurveyPoint(saved, entry);
		setSaved(next);
		try {
			window.localStorage.setItem(surveyStorageKey, JSON.stringify(next));
		} catch {
			// Storage can be unavailable; the detail card still shows the change.
		}
		setStatus(isSavedPoint ? "removed" : "saved");
	}

	const statusText =
		status === "saved"
			? copy.savedStatus
			: status === "removed"
				? copy.removedStatus
				: "";

	return (
		<div>
			{embedded && (
				<p className="hue-hint">
					{wardName && props.ward
						? copy.wardName(wardName, props.ward)
						: props.ward || copy.missing}{" "}
					· {verificationLabels[props.verification][locale]}
				</p>
			)}
			<CoordinateBadge
				compact={embedded}
				feature={selection.feature}
				wardName={wardName ?? null}
			/>
			<details open={!embedded} className="hue-place-more">
				<summary>
					{locale === "vi" ? "Thông tin và nguồn" : "Details and sources"}
				</summary>
				{!props.name && <p className="hue-hint">{copy.unnamed}</p>}
				{embedded ? null : (
					<PointMedia feature={selection.feature} locale={locale} />
				)}
				<dl className="hue-facts">
					<div>
						<dt>{copy.kind}</dt>
						<dd>{kindLabel(props.kind, locale)}</dd>
					</div>
					{selection.dataset === "pois" && group ? (
						<div>
							<dt>{copy.group}</dt>
							<dd>
								{group.label[locale]} ({group.icon})
							</dd>
						</div>
					) : null}
					<div>
						<dt>{copy.ward}</dt>
						<dd>
							{props.ward
								? wardName
									? copy.wardName(wardName, props.ward)
									: props.ward
								: copy.missing}
						</dd>
					</div>
					<div>
						<dt>{copy.address}</dt>
						<dd>{props.address ?? copy.missing}</dd>
					</div>
					<div>
						<dt>{copy.verification}</dt>
						<dd>
							{verificationLabels[props.verification][locale]}{" "}
							{selection.dataset === "companies" &&
								`· ${props.sample ? copy.sample : copy.candidate}`}
						</dd>
					</div>
					<div>
						<dt>{copy.source}</dt>
						<dd>
							{overture ? (
								<>
									<a
										href="https://docs.overturemaps.org/guides/places/"
										target="_blank"
										rel="noreferrer"
									>
										{copy.sourceOverture}
									</a>
									{` · ${sourceDate} · `}
									<a
										href="/hue/CDLA-Permissive-2.0.txt"
										target="_blank"
										rel="noreferrer"
									>
										CDLA-Permissive-2.0
									</a>
								</>
							) : sources.length ? (
								<>
									{copy.sourceOsm}
									{" · "}
									{sources.map((id, i) => (
										<span key={id}>
											{i > 0 ? " · " : ""}
											<a
												href={osmHref(id) ?? undefined}
												target="_blank"
												rel="noreferrer"
											>
												{id}
											</a>
										</span>
									))}
									{` · ${sourceDate}`}
								</>
							) : (
								props.id || copy.missing
							)}
						</dd>
					</div>
					{overture ? (
						<div>
							<dt>{copy.gers}</dt>
							<dd className="hue-id">{props.id}</dd>
						</div>
					) : null}
					{props.confidence !== null ? (
						<div>
							<dt>{copy.confidence}</dt>
							<dd>
								{formatNumber(locale, props.confidence, {
									maximumFractionDigits: 4,
								})}
							</dd>
						</div>
					) : null}
					<div>
						<dt>{copy.openingHours}</dt>
						<dd>{props.openingHours ?? copy.missing}</dd>
					</div>
					{selection.dataset === "companies" ? (
						<>
							<div>
								<dt>{copy.enterpriseCode}</dt>
								<dd>{props.enterpriseCode ?? copy.missing}</dd>
							</div>
							<div>
								<dt>{copy.legalName}</dt>
								<dd>{props.legalName ?? copy.missing}</dd>
							</div>
							<div>
								<dt>{copy.siteType}</dt>
								<dd>
									{props.siteType
										? siteTypeLabel(props.siteType, locale)
										: copy.missing}
								</dd>
							</div>
							<div>
								<dt>{copy.industrial}</dt>
								<dd>
									{props.inIndustrialPark === null
										? copy.industrialUnknown
										: props.inIndustrialPark
											? copy.industrialInside
											: copy.industrialOutside}
								</dd>
							</div>
							<NearestRoadRow
								coordinates={coordinates}
								loaded={Boolean(data.roads)}
								street={street}
								locale={locale}
								copy={copy}
							/>
						</>
					) : null}
				</dl>

				{street ? <p className="hue-hint">{copy.nearestRoadNote}</p> : null}

				{props.representative ? (
					<p className="hue-hint">{copy.representative}</p>
				) : null}

				{embedded ? null : (
					<div className="hue-tools">
						{map ? (
							<a
								className="hue-retry"
								href={map}
								target="_blank"
								rel="noreferrer"
							>
								{copy.map}
							</a>
						) : null}
						{coordinates ? (
							<button
								type="button"
								aria-pressed={isSavedPoint}
								onClick={toggleSurvey}
							>
								{isSavedPoint ? copy.saved : copy.save}
							</button>
						) : null}
					</div>
				)}
				<p className="hue-hint" role="status">
					{statusText}
				</p>
				<details className="hue-about">
					<summary>{`ⓘ ${copy.about}`}</summary>
					<p className="hue-hint">
						{selection.dataset === "companies"
							? copy.businessDisclosure
							: copy.disclosure}
					</p>
				</details>
			</details>
		</div>
	);
}
