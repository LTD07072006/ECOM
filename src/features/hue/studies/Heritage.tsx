"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatNumber } from "../../../lib/i18n";
import type { Locale } from "../../../lib/i18n/locale";
import { places as craftPlaces } from "../craft-atlas";
import {
	conservationLookup,
	festivalEvents,
	heritageListing,
	heritageSites,
	sourceCheckedOn,
	vnToday,
} from "../heritage-calendar";
import type { Selection } from "../model";
import { type Coordinates, coordinatesOf } from "../points";
import { type CreditedPhoto, MediaCredit } from "../discovery-media";
import { mediaCredits } from "../media";
import "../../../app/styles/hue-discovery.css";
import { sightFeature, sights } from "../sights-data";
import {
	bridgePoiSummary,
	compareSurveyWindows,
	craftPlaceHasPoint,
	dateText,
	type HeritageGroupId,
	heritageBridgeSummaryCsv,
	heritageDenominators,
	heritageFacets,
	heritageStops,
	heritageGates,
	heritageGroups,
	heritageMapData,
	heritageProcedures,
	heritageRadii,
	heritageRadius,
	heritageTimeline,
	procedureCounts,
} from "./heritage-study";
import "./heritage.css";
import { placeDetail } from "./point-readout";
import { StudyMap } from "./StudyMap";
import { StudyPointReadout } from "./StudyPointReadout";
import type { StudyProps } from "./study";

/* -------------------------------------------------------------------- copy */

const COPY = {
	vi: {
		panelHeading: "Chọn cụm di tích để kiểm chứng",
		lede: "Lịch sự kiện có nguồn, vòng tham chiếu quanh một di tích, và những thủ tục phải hỏi cơ quan trước khi ký. Vòng trên bản đồ dùng để đếm, không phải ranh bảo vệ.",
		mapLabel: "Bản đồ cụm di tích và điểm quanh vòng tham chiếu",
		facetsHeading: "Lớp điểm đang vẽ",
		facetsHint:
			"Bật tắt để đổi điểm hiển thị trên bản đồ. Số bên cạnh đọc từ toàn bộ lớp dữ liệu, không phải từ phần đang vẽ.",
		taxonomyNote:
			"“Du lịch” đọc danh mục thị trường du lịch, cùng vị từ với bộ lọc bản đồ và khối thị trường. “Lưu trú” đọc nhóm lưu trú của lớp POI, rộng hơn danh mục “Khách sạn” (chỉ mã khách sạn), nên hai số không cộng với nhau.",
		radiusHeading: "Bán kính vòng tham chiếu",
		radiusOption: (km: string) => `${km} km`,
		centreHeading: "Tâm vòng",
		noCentre: "Chưa chọn tâm.",
		centreKind: {
			sight: "Di tích trong danh mục",
			pick: "Điểm bấm trên bản đồ",
			survey: "Tâm khảo sát dùng chung",
		},
		clearCentre: "Bỏ tâm",
		centreNotes: "Vòng chỉ là tham chiếu để đếm, không phải ranh bảo vệ.",
		pickHint: "Bấm lên bản đồ để đặt tâm, hoặc chọn một di tích bên dưới.",
		pickerHeading: "Di tích có điểm đã phát hành",
		pickerNote:
			"Điểm là điểm đại diện của nguồn, không phải cổng hay lối vào. Di tích không có điểm trong dữ liệu vẫn được liệt kê nhưng không thành tâm.",
		surveyCentre: (label: string) => `Dùng tâm ${label}`,
		pickSight: "Đặt tâm",
		unmappedSight: "Không có điểm trong dữ liệu",
		noWard: "Chưa rõ phường",
		loadRoads: "Tải lớp đường để đo đầu cầu",
		roadsLoading: "Đang tải lớp đường…",
		countsHeading: "Đếm trong vòng tham chiếu",
		countsEmpty: "Chưa có tâm nên chưa đếm.",
		columnFacet: "Lớp",
		columnInside: "Trong vòng",
		columnTotal: "Toàn lớp",
		columnNamed: "Có tên",
		facetDefinitionsHeading: "Định nghĩa từng lớp",
		bridgeSummaryHeading: (bridges: number, segments: number, pois: number) =>
			`Phân rã theo cầu: ${bridges} cầu có tên · ${segments} đoạn đường · ${pois} POI duy nhất trong 250 m quanh đầu cầu`,
		bridgeSummaryNamed: (namedPois: number, pois: number) =>
			`${namedPois} có tên / ${pois} POI duy nhất trong 250 m quanh đầu cầu.`,
		bridgeSummaryNote:
			"Số cầu, số đoạn đường và số POI là ba đơn vị khác nhau; không gọi số POI là số cầu.",
		bridgeColumnName: "Cầu",
		bridgeColumnSegments: "Đoạn đường",
		bridgeColumnPois: "POI (250 m)",
		bridgeColumnNamedPois: "POI có tên (250 m)",
		exportBridgeCsv: "Xuất CSV phân rã đầu cầu",
		unavailable: {
			layer: "Thiếu lớp POI",
			roads: "Chưa tải lớp đường",
		},
		denominatorHeading: "Mẫu số đang dùng",
		denominatorPois: (total: string, named: string) =>
			`${total} điểm POI đã ghi nhận, ${named} điểm có tên. Phân tích đọc cả ${total}; bản đồ chỉ vẽ ${named}.`,
		denominatorCompanies: (total: string, sample: string, review: string) =>
			`${total} dòng cơ sở: ${sample} dòng trong mẫu và ${review} dòng nguồn gắn cờ rà soát. Không cộng POI với cơ sở.`,
		denominatorCrafts: (total: number, mapped: number) =>
			`${total} bản ghi làng nghề, ${mapped} bản ghi có điểm trong lớp POI đã phát hành.`,
		denominatorEvents: (total: number, mapped: number) =>
			`${total} sự kiện đã công bố, ${mapped} sự kiện có điểm diễn trong dữ liệu.`,
		missingLayers: (layers: string) =>
			`Chưa tải được lớp ${layers}. Số liệu liên quan để trống thay vì hiện 0.`,
		timelineHeading: "Lịch 12 tháng có nguồn",
		timelineLede:
			"Chỉ những dòng đã công bố ngày mới vào lịch. Tháng trống được ghi rõ để không bị đọc thành tháng không có lễ hội.",
		eventPhase: {
			upcoming: "Sắp diễn ra",
			running: "Đang diễn ra",
			ended: "Đã kết thúc",
		},
		venue: "Điểm diễn",
		organizer: "Đơn vị tổ chức",
		sources: "Nguồn",
		venueNoPoint: "Chỉ biết cấp thành phố: giữ trên lịch, không gán tọa độ.",
		emptyMonth: "Chưa có dòng nào được công bố cho tháng này.",
		undatedHeading: "Dòng chưa có ngày dùng được",
		undatedNote:
			"Ngày của dòng này không đọc được như một ngày lịch, nên không được xếp vào tháng nào.",
		compareHeading: "Trước và trong sự kiện",
		compareLede:
			"So sánh hai khoảng ngày để lên lịch khảo sát. Đây là so lịch, không phải dự báo khách: lớp POI là một ảnh chụp nên số điểm và số điểm có giờ mở cửa giữ nguyên.",
		compareEvent: "Sự kiện để so",
		compareBefore: "Trước sự kiện",
		compareDuring: "Trong sự kiện",
		compareMetricColumn: "Tiêu chí so sánh",
		compareFrom: "Từ ngày",
		compareTo: "Đến ngày",
		compareDays: "Số ngày",
		compareClash: "Sự kiện trùng khoảng",
		compareHours: "Điểm trong vòng có giờ mở cửa",
		compareInside: "Điểm trong vòng",
		compareSame: "Giữ nguyên ở cả hai khoảng",
		compareNone: "Không có",
		compareMatch: (date: string) =>
			`Ngày khảo sát ${date} nằm trong khoảng sự kiện đang đối chiếu.`,
		surveyDate: "Ngày khảo sát dự kiến",
		surveyDateNote:
			"Ngày này chỉ để đối chiếu với khoảng sự kiện; trang không gửi và không lưu ở đâu khác.",
		proceduresHeading: "Kiểm tra thủ tục và đầu mối",
		proceduresLede:
			"Mỗi dòng ghi cơ quan, trang nguồn và ngày rà soát, hoặc ghi rõ là chưa xác minh. Không mục nào là kết luận pháp lý.",
		procedureTopic: "Nội dung",
		procedureQuestion: "Câu hỏi cho cơ quan",
		procedureAgency: "Cơ quan",
		procedureChecked: "Ngày rà soát",
		procedureStatus: {
			sourced: "Có nguồn đã đọc",
			unverified: "Chưa xác minh",
		},
		procedureSummary: (sourced: number, unverified: number) =>
			`${sourced} mục có nguồn đã đọc, ${unverified} mục chưa xác minh.`,
		conservationHeading: "Tham chiếu bảo tồn",
		conservationNearest: (name: string, meters: string) =>
			`Di tích gần nhất có điểm: ${name}, cách ${meters} m theo đường thẳng.`,
		conservationNoPoint:
			"Chưa có tâm nên chưa đo được khoảng cách tới di tích.",
		conservationNoPolygon:
			"Chưa có đa giác vùng bảo vệ hay vùng đệm được công bố trong dữ liệu, nên chỉ đo được khoảng cách thẳng.",
		conservationUnmapped: (names: string) =>
			`Di tích không có điểm trong dữ liệu nên không đo được: ${names}.`,
		contactHeading: "Liên hệ và yêu cầu hỗ trợ",
		contactLede:
			"Tra cứu yêu cầu đã gửi. Trang này không tự gửi yêu cầu và không lưu dữ liệu cá nhân.",
		contactInquiries: "Tra cứu yêu cầu theo mã theo dõi",
		contactConservation: "Trung tâm Bảo tồn Di tích Cố đô Huế",
		contactUnesco: "UNESCO · Quần thể di tích Cố đô Huế",
		contactFees: "Giá vé và thông tin tham quan",
		checkedOn: (date: string) => `Đối chiếu nguồn lần cuối: ${date}.`,
		craftsHeading: "Làng nghề có bằng chứng",
		craftsLede:
			"Bản ghi làng nghề đi kèm mức bằng chứng cho từng vai trò. Điểm trên bản đồ là mốc đã có tên trong lớp POI, không phải xưởng đã xác minh đang mở cửa.",
		craftName: "Bản ghi",
		craftWard: "Mã phường",
		craftRoles: "Vai trò đã ghi nhận",
		craftRole: {
			making: "sản xuất",
			experience: "trải nghiệm",
			shop: "bán",
		},
		craftGrade: {
			verified: "đã kiểm",
			fieldwork: "ghi thực địa",
			context: "bối cảnh",
		},
		craftNoRole: "Chưa ghi nhận vai trò nào",
		craftPoint: "Điểm bản đồ",
		craftHasPoint: "Có điểm",
		craftNoPoint: "Không có điểm",
		imperialModeHeading: "Bản đồ Cố đô Huế · MapLibre GL",
		imperialMode2d: "2D Phẳng",
		imperialMode3d: "3D Cố đô",
		imperialModeNote:
			"Bảng màu Cố đô (nền giấy sắc phong, Sông Hương ngọc bích, son kinh thành & vàng hoàng kim) cùng khối kiến trúc 3D cục bộ. Chạy hoàn toàn không cần khóa API.",
		engineBadge3d: "MapLibre GL · Cố đô Huế 3D (khối công trình & di sản)",
		engineBadge2d: "MapLibre GL · Bản đồ Cố đô Huế 2D",
		showcaseHeading: "Kho ảnh di sản Huế · Wikimedia Commons",
		showcaseLede:
			"Mọi ảnh dưới đây là tệp WebP cục bộ đối chiếu trực tiếp từ danh mục tín nhiệm Wikimedia Commons (tác giả, giấy phép và liên kết trang nguồn gốc). Không tạo ảnh hay nguồn giả.",
		showcaseFilterAll: "Tất cả",
		showcaseFilterSights: "Di tích & Địa danh",
		showcaseFilterArchive: "Lễ hội, Sông Hương & Làng nghề",
		showcaseAuthor: "Tác giả",
		showcaseLicense: "Giấy phép",
		showcaseSourceLink: "Xem trang gốc Wikimedia Commons",
		showcaseFallbackNote:
			"Tệp ảnh cục bộ tạm không hiển thị; xem trực tiếp trang nguồn Wikimedia Commons bên dưới.",
		showcaseFocusMap: "Xem trên bản đồ Cố đô",
	},
	en: {
		panelHeading: "Pick a monument cluster to verify",
		lede: "A sourced event calendar, a reference ring around one monument, and the procedures to ask a body before signing. The ring counts points; it is not a protection boundary.",
		mapLabel:
			"Map of the monument cluster and the points inside the reference ring",
		facetsHeading: "Layers being drawn",
		facetsHint:
			"Toggle to change which points the map draws. The count beside each one reads the whole layer, not the drawn subset.",
		taxonomyNote:
			'"Tourism" reads the market tourism category, the same predicate as the map filter and the market block. "Lodging" reads the POI lodging group, wider than the "Hotels" category (the hotel code only), so the two figures are never added.',
		radiusHeading: "Reference ring radius",
		radiusOption: (km: string) => `${km} km`,
		centreHeading: "Ring centre",
		noCentre: "No centre chosen.",
		centreKind: {
			sight: "Catalogue monument",
			pick: "Point clicked on the map",
			survey: "Shared survey centre",
		},
		clearCentre: "Clear centre",
		centreNotes: "The ring is a counting reference, not a protection boundary.",
		pickHint: "Click the map to place the centre, or pick a monument below.",
		pickerHeading: "Monuments with a published point",
		pickerNote:
			"A point represents an area in the source, not a gate or entrance. A monument without a point is still listed but cannot be a centre.",
		surveyCentre: (label: string) => `Use centre ${label}`,
		pickSight: "Set centre",
		unmappedSight: "No point in the data",
		noWard: "Ward unknown",
		loadRoads: "Load the roads layer to measure bridge ends",
		roadsLoading: "Loading the roads layer…",
		countsHeading: "Counts inside the reference ring",
		countsEmpty: "No centre, so nothing is counted yet.",
		columnFacet: "Layer",
		columnInside: "Inside",
		columnTotal: "Whole layer",
		columnNamed: "Named",
		facetDefinitionsHeading: "Layer definitions",
		bridgeSummaryHeading: (bridges: number, segments: number, pois: number) =>
			`Bridge breakdown: ${bridges} named bridges · ${segments} road segments · ${pois} unique POIs within 250 m of bridgeheads`,
		bridgeSummaryNamed: (namedPois: number, pois: number) =>
			`${namedPois} named / ${pois} unique POIs within 250 m of bridgeheads.`,
		bridgeSummaryNote:
			"Bridges, road segments, and POIs are three separate units; never read the POI count as a bridge count.",
		bridgeColumnName: "Bridge",
		bridgeColumnSegments: "Road segments",
		bridgeColumnPois: "POIs (250 m)",
		bridgeColumnNamedPois: "Named POIs (250 m)",
		exportBridgeCsv: "Export bridgehead CSV",
		unavailable: {
			layer: "POI layer missing",
			roads: "Roads layer not loaded",
		},
		denominatorHeading: "Denominators in use",
		denominatorPois: (total: string, named: string) =>
			`${total} recorded POI rows, ${named} with a name. Analysis reads all ${total}; the map draws only ${named}.`,
		denominatorCompanies: (total: string, sample: string, review: string) =>
			`${total} company rows: ${sample} in the sample and ${review} the source flags for review. POIs and companies are never summed.`,
		denominatorCrafts: (total: number, mapped: number) =>
			`${total} craft-atlas rows, ${mapped} with a point in the published POI layer.`,
		denominatorEvents: (total: number, mapped: number) =>
			`${total} published events, ${mapped} with a venue point in the data.`,
		missingLayers: (layers: string) =>
			`The ${layers} layer did not load. Related figures stay blank rather than showing 0.`,
		timelineHeading: "Sourced twelve-month calendar",
		timelineLede:
			"Only rows with a published date enter the calendar. An empty month is stated so it cannot be read as a month without a festival.",
		eventPhase: {
			upcoming: "Upcoming",
			running: "Running",
			ended: "Ended",
		},
		venue: "Venue",
		organizer: "Organiser",
		sources: "Sources",
		venueNoPoint:
			"City level only: kept on the calendar, no coordinate assigned.",
		emptyMonth: "No published row covers this month.",
		undatedHeading: "Rows without a usable date",
		undatedNote:
			"This row's date does not read as a calendar day, so it is filed under no month.",
		compareHeading: "Before and during an event",
		compareLede:
			"Compare two date windows to plan a survey. This compares calendars, not visitor volume: the POI layer is one snapshot, so its counts and opening-hours coverage stay the same.",
		compareEvent: "Event to compare",
		compareBefore: "Before the event",
		compareDuring: "During the event",
		compareMetricColumn: "Comparison field",
		compareFrom: "From",
		compareTo: "To",
		compareDays: "Days",
		compareClash: "Events overlapping",
		compareHours: "Points in the ring with opening hours",
		compareInside: "Points in the ring",
		compareSame: "Unchanged in both windows",
		compareNone: "None",
		compareMatch: (date: string) =>
			`Survey date ${date} falls within the compared event window.`,
		surveyDate: "Planned survey date",
		surveyDateNote:
			"This date is only matched against the event windows; the page sends it nowhere and stores it nowhere.",
		proceduresHeading: "Procedures and contacts",
		proceduresLede:
			"Each row names the body, the source page and the review date, or says plainly that it is unverified. No row is a legal conclusion.",
		procedureTopic: "Topic",
		procedureQuestion: "Question for the body",
		procedureAgency: "Body",
		procedureChecked: "Reviewed on",
		procedureStatus: { sourced: "Source read", unverified: "Unverified" },
		procedureSummary: (sourced: number, unverified: number) =>
			`${sourced} rows with a source read, ${unverified} unverified.`,
		conservationHeading: "Conservation reference",
		conservationNearest: (name: string, meters: string) =>
			`Nearest monument with a point: ${name}, ${meters} m away in a straight line.`,
		conservationNoPoint:
			"No centre, so no distance to a monument can be measured.",
		conservationNoPolygon:
			"No published protection or buffer polygon is in the dataset, so only straight-line distance is measurable.",
		conservationUnmapped: (names: string) =>
			`Monuments with no point in the data, so unmeasurable: ${names}.`,
		contactHeading: "Contacts and support",
		contactLede:
			"Look up a request already sent. This page sends no request and stores no personal data.",
		contactInquiries: "Look up a request by tracking code",
		contactConservation: "Huế Monuments Conservation Centre",
		contactUnesco: "UNESCO · Complex of Hué Monuments",
		contactFees: "Visitor fees and information",
		checkedOn: (date: string) => `Sources last compared on ${date}.`,
		craftsHeading: "Craft villages with evidence",
		craftsLede:
			"Each craft row carries an evidence grade per role. A point on the map is a named anchor in the POI layer, not a verified workshop that is open.",
		craftName: "Row",
		craftWard: "Ward code",
		craftRoles: "Recorded roles",
		craftRole: {
			making: "making",
			experience: "experience",
			shop: "selling",
		},
		craftGrade: {
			verified: "verified",
			fieldwork: "fieldwork",
			context: "context",
		},
		craftNoRole: "No role recorded",
		craftPoint: "Map point",
		craftHasPoint: "Has a point",
		craftNoPoint: "No point",
		imperialModeHeading: "Imperial Huế Map · MapLibre GL",
		imperialMode2d: "2D Flat",
		imperialMode3d: "3D Imperial",
		imperialModeNote:
			"Custom Imperial Huế cartography (warm parchment, Hương River jade, citadel vermilion & royal gold) with local 3D extruded buildings. Runs 100% key-free.",
		engineBadge3d: "MapLibre GL · Imperial Huế 3D (buildings & heritage)",
		engineBadge2d: "MapLibre GL · Imperial Huế 2D custom style",
		showcaseHeading: "Huế heritage gallery · Wikimedia Commons",
		showcaseLede:
			"Every photograph below is a verified local WebP matched to the shipped Wikimedia Commons credits manifests (real author, licence, and source page link). Zero fabricated media or credits.",
		showcaseFilterAll: "All",
		showcaseFilterSights: "Monuments & landmarks",
		showcaseFilterArchive: "Festival, river & craft villages",
		showcaseAuthor: "Author",
		showcaseLicense: "Licence",
		showcaseSourceLink: "Open Wikimedia Commons source page",
		showcaseFallbackNote:
			"Local preview unavailable; open the verified Wikimedia Commons source page below.",
		showcaseFocusMap: "Focus on Imperial map",
	},
} as const;

/* ------------------------------------------------------------------- types */

type Centre = {
	point: Coordinates;
	label: string;
	kind: "sight" | "pick" | "survey";
};

type ImperialMapMode = "light" | "3d";
type ShowcaseFilter = "all" | "sights" | "archive";

type HeritageShowcaseItem = {
	id: string;
	category: "sights" | "archive";
	title: Record<Locale, string>;
	photo: CreditedPhoto;
	point?: Coordinates;
	sightId?: string;
};

/** Verified heritage & cultural archive items from `sights-data.ts` and `media/credits.json`. */
const archiveMediaGroups = new Set(["festival", "craft", "river"]);

export const heritageShowcaseItems: readonly HeritageShowcaseItem[] = [
	...sights.map(
		(sight): HeritageShowcaseItem => ({
			id: `sight-${sight.id}`,
			category: "sights",
			title: sight.name,
			photo: sight.photo,
			point: { lon: sight.lon, lat: sight.lat },
			sightId: sight.id,
		}),
	),
	...mediaCredits
		.filter((item) => archiveMediaGroups.has(item.group))
		.map(
			(item): HeritageShowcaseItem => ({
				id: `media-${item.file}`,
				category: "archive",
				title: item.location,
				photo: item,
			}),
		),
];

function HeritagePhoto({
	photo,
	title,
	locale,
	fallbackNote,
	sourceLinkLabel,
}: {
	photo: CreditedPhoto;
	title: string;
	locale: Locale;
	fallbackNote: string;
	sourceLinkLabel: string;
}) {
	const [failed, setFailed] = useState(false);
	const imgRef = useRef<HTMLImageElement>(null);

	useEffect(() => {
		const el = imgRef.current;
		if (el?.complete && el.naturalWidth === 0) {
			setFailed(true);
		}
	}, []);

	if (failed) {
		return (
			<div className="heritage-photo-fallback" role="img" aria-label={title}>
				<strong>{title}</strong>
				<p>{photo.subject[locale]}</p>
				<small>{fallbackNote}</small>
				<a href={photo.page} target="_blank" rel="noopener noreferrer">
					{sourceLinkLabel}
				</a>
			</div>
		);
	}

	return (
		// biome-ignore lint/performance/noImgElement: verified static local WebP from Wikimedia Commons manifest
		<img
			ref={imgRef}
			src={photo.file}
			width={photo.width}
			height={photo.height}
			loading="lazy"
			decoding="async"
			alt={photo.subject[locale]}
			onError={() => setFailed(true)}
		/>
	);
}

/* --------------------------------------------------------------- component */

export function Heritage({
	locale,
	data,
	scope,
	update,
	loadRoads,
}: StudyProps) {
	const copy = COPY[locale];
	const [groups, setGroups] = useState<HeritageGroupId[]>(() =>
		heritageGroups.map((group) => group.id),
	);
	const [radiusKm, setRadiusKm] = useState(() =>
		heritageRadius(scope.radiusKm),
	);
	const [centre, setCentre] = useState<Centre | null>(null);
	const [selection, setSelection] = useState<Selection | null>(null);
	const [eventId, setEventId] = useState<string>(
		() => festivalEvents[0]?.id ?? "",
	);
	const [surveyDate, setSurveyDate] = useState("");
	const [imperialMode, setImperialMode] = useState<ImperialMapMode>("3d");
	const [showcaseFilter, setShowcaseFilter] = useState<ShowcaseFilter>("all");

	const today = useMemo(() => vnToday(new Date()), []);
	const denominators = useMemo(() => heritageDenominators(data), [data]);
	const facets = useMemo(
		() => heritageFacets(data, centre?.point ?? null, radiusKm),
		[data, centre, radiusKm],
	);
	const riverSummary = useMemo(() => bridgePoiSummary(data), [data]);
	const timeline = useMemo(
		() => heritageTimeline(festivalEvents, data, today),
		[data, today],
	);
	const mapData = useMemo(() => heritageMapData(data, groups), [data, groups]);
	const riverUnavailable =
		facets.find((facet) => facet.id === "river")?.unavailable === "roads";

	const event = useMemo(
		() => festivalEvents.find((row) => row.id === eventId) ?? null,
		[eventId],
	);
	const comparison = useMemo(
		() =>
			event
				? compareSurveyWindows({
						event,
						data,
						center: centre?.point ?? null,
						radiusKm,
					})
				: null,
		[event, data, centre, radiusKm],
	);
	const conservation = useMemo(
		() => conservationLookup(data, centre?.point ?? null),
		[data, centre],
	);
	const counts = procedureCounts(heritageProcedures);

	const stops = useMemo(
		() => (centre ? heritageStops(data, centre.point, radiusKm) : null),
		[data, centre, radiusKm],
	);
	const visible = { population: false, companies: false } as const;

	function toggleGroup(id: HeritageGroupId) {
		setGroups((current) =>
			current.includes(id)
				? current.filter((group) => group !== id)
				: [...current, id],
		);
	}

	function changeRadius(next: number) {
		const radius = heritageRadius(next);
		setRadiusKm(radius);
		update({ radiusKm: radius });
	}

	function pickSight(id: string) {
		const sight = sights.find((row) => row.id === id);
		if (!sight) return;
		const feature = sightFeature(sight, data);
		const coordinates = (feature ? coordinatesOf(feature) : null) ?? {
			lon: sight.lon,
			lat: sight.lat,
		};
		setCentre({
			point: coordinates,
			label: sight.name[locale],
			kind: "sight",
		});
		setSelection(feature ? { dataset: "pois", feature } : null);
	}

	const filteredShowcase = useMemo(
		() =>
			showcaseFilter === "all"
				? heritageShowcaseItems
				: heritageShowcaseItems.filter(
						(item) => item.category === showcaseFilter,
					),
		[showcaseFilter],
	);

	function exportBridgeSummary() {
		if (!riverSummary) return;
		const csv = heritageBridgeSummaryCsv(riverSummary, locale);
		const url = URL.createObjectURL(
			new Blob([csv], { type: "text/csv;charset=utf-8" }),
		);
		const link = document.createElement("a");
		link.href = url;
		link.download = "hue-heritage-bridgeheads.csv";
		link.click();
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	function clearCentre() {
		setCentre(null);
	}

	return (
		<div className="heritage-page">
			<div className="study-grid">
				<StudyMap
					data={mapData}
					onlineBasemap={false}
					heritageTheme
					stylePreset="imperial"
					mapMode={imperialMode}
					onMapModeChange={(next) =>
						setImperialMode(next === "3d" ? "3d" : "light")
					}
					engineBadge={
						imperialMode === "3d" ? copy.engineBadge3d : copy.engineBadge2d
					}
					fallbackHref="#heritage-counts"
					selection={selection}
					onSelect={(next) => {
						setSelection(next);
						const coordinates = next ? coordinatesOf(next.feature) : null;
						if (coordinates) {
							setCentre({
								point: coordinates,
								label: next ? selectionName(next) : "",
								kind: "pick",
							});
						}
					}}
					onPick={(point) => setCentre({ point, label: "", kind: "pick" })}
					selectedCodes={scope.wards}
					visible={visible}
					centers={centre ? [centre.point] : []}
					radiusKm={centre ? radiusKm : undefined}
					focus={centre?.point}
					zoom={centre ? 14 : 12}
					label={placeDetail(
						locale,
						centre
							? `${copy.mapLabel} · ${centre.label || copy.centreKind[centre.kind]}`
							: copy.mapLabel,
						centre?.point ?? null,
						data,
					)}
				/>
				<section className="study-panel" aria-labelledby="heritage-panel">
					<h2 id="heritage-panel">
						{locale === "vi" ? "Cố đô Huế" : "Huế Imperial City"} ·{" "}
						{copy.panelHeading}
					</h2>
					<fieldset
						className="heritage-imperial-toggle"
						data-imperial-mode={imperialMode}
					>
						<legend>{copy.imperialModeHeading}</legend>
						<div className="study-actions">
							<button
								type="button"
								aria-pressed={imperialMode === "light"}
								onClick={() => setImperialMode("light")}
							>
								{copy.imperialMode2d}
							</button>
							<button
								type="button"
								aria-pressed={imperialMode === "3d"}
								onClick={() => setImperialMode("3d")}
							>
								{copy.imperialMode3d}
							</button>
						</div>
						<p className="heritage-hint">{copy.imperialModeNote}</p>
					</fieldset>
					{stops && (
						<section className="heritage-centre">
							<h3>
								{locale === "vi"
									? "Hành trình quanh tâm"
									: "Explore near the centre"}
							</h3>
							<p>
								{locale === "vi"
									? "Cơ sở dịch vụ du lịch mẫu"
									: "Sample travel services"}{" "}
								· {radiusKm} km: {stops.travel ?? "—"}
							</p>
							<p className="heritage-hint">
								{locale === "vi"
									? "Dịch vụ theo nhãn travel_service chưa kiểm chứng. Điểm có tên gần nhất cho du lịch, ăn uống và lưu trú, theo đường thẳng. Chọn để đổi tâm. Không phải lộ trình hay số khách."
									: "Services use the unverified travel_service tag. Nearest named tourism, food and lodging points by straight-line distance. Select to recenter. Not a route or visitor count."}
							</p>
							{stops.places.map((stop) => (
								<button
									key={stop.group}
									type="button"
									onClick={() => {
										setGroups((g) =>
											g.includes(stop.group) ? g : [...g, stop.group],
										);
										setSelection({ dataset: "pois", feature: stop.feature });
										setCentre({
											point: stop.point,
											label: stop.name,
											kind: "pick",
										});
									}}
								>
									{
										heritageGroups.find((g) => g.id === stop.group)?.label[
											locale
										]
									}{" "}
									· {stop.name} · {Math.round(stop.km * 1000)} m
								</button>
							))}
						</section>
					)}
					<p className="heritage-hint">{copy.lede}</p>

					{denominators.missingLayers.length > 0 && (
						<p className="heritage-gate" role="status">
							{copy.missingLayers(denominators.missingLayers.join(", "))}
						</p>
					)}

					<fieldset className="heritage-groups">
						<legend>{copy.facetsHeading}</legend>
						<p className="heritage-hint">{copy.facetsHint}</p>
						{heritageGroups.map((group) => {
							const facet = facets.find((row) => row.id === group.id);
							return (
								<label key={group.id} className="heritage-chip">
									<input
										type="checkbox"
										checked={groups.includes(group.id)}
										onChange={() => toggleGroup(group.id)}
									/>
									<span>{group.label[locale]}</span>
									<small>
										{facet?.unavailable
											? copy.unavailable[facet.unavailable]
											: formatNumber(locale as Locale, facet?.total ?? 0)}
									</small>
								</label>
							);
						})}
						<p className="heritage-hint">{copy.taxonomyNote}</p>
					</fieldset>

					<fieldset className="heritage-radius">
						<legend>{copy.radiusHeading}</legend>
						<div className="study-actions">
							{heritageRadii.map((radius) => (
								<button
									key={radius}
									type="button"
									aria-pressed={radiusKm === radius}
									onClick={() => changeRadius(radius)}
								>
									{copy.radiusOption(formatNumber(locale as Locale, radius))}
								</button>
							))}
						</div>
					</fieldset>

					<div className="heritage-centre">
						<h3>{copy.centreHeading}</h3>
						{centre ? (
							<>
								<p>
									<strong>{centre.label || copy.centreKind.pick}</strong>
									{" · "}
									{copy.centreKind[centre.kind]}
								</p>
								<StudyPointReadout
									locale={locale}
									point={centre.point}
									data={data}
								/>
								<button type="button" onClick={clearCentre}>
									{copy.clearCentre}
								</button>
							</>
						) : (
							<>
								<p className="heritage-hint">{copy.pickHint}</p>
								{/*
								 * The shared survey centre is a published point this page can report,
								 * so its coordinate is stated before anything is counted in a ring.
								 * No ring and no facet follows from it: `centre` is still null.
								 */}
								{scope.centers[0] ? (
									<StudyPointReadout
										locale={locale}
										point={scope.centers[0]}
										data={data}
										pin="A"
										place={copy.centreKind.survey}
									/>
								) : null}
							</>
						)}
						<p className="heritage-gate">{copy.centreNotes}</p>
						{scope.centers[0] && (
							<button
								type="button"
								onClick={() =>
									setCentre({
										point: scope.centers[0],
										label: "A",
										kind: "survey",
									})
								}
							>
								{copy.surveyCentre("A")}
							</button>
						)}
					</div>

					<div className="heritage-picker">
						<h3>{copy.pickerHeading}</h3>
						<p className="heritage-hint">{copy.pickerNote}</p>
						<ul>
							{sights.map((sight) => (
								<li key={sight.id}>
									<button
										type="button"
										aria-label={`${copy.pickSight}: ${sight.name[locale]}`}
										onClick={() => pickSight(sight.id)}
									>
										{copy.pickSight}
									</button>
									<div>
										<HeritagePhoto
											photo={sight.photo}
											title={sight.name[locale]}
											locale={locale as Locale}
											fallbackNote={copy.showcaseFallbackNote}
											sourceLinkLabel={copy.showcaseSourceLink}
										/>
										<strong>{sight.name[locale]}</strong>
										<MediaCredit photo={sight.photo} />
									</div>
								</li>
							))}
							{heritageSites
								.filter(
									(site) =>
										!site.osmRef ||
										!sights.some((sight) => sight.anchor.osm === site.osmRef),
								)
								.map((site) => (
									<li key={site.id} className="is-unmapped">
										<span>{site.name[locale]}</span>
										<small>{copy.unmappedSight}</small>
									</li>
								))}
						</ul>
					</div>

					{riverUnavailable && (
						<button type="button" onClick={loadRoads}>
							{copy.loadRoads}
						</button>
					)}
				</section>
			</div>

			<section
				className="study-section heritage-showcase"
				aria-labelledby="heritage-showcase"
			>
				<h2 id="heritage-showcase">{copy.showcaseHeading}</h2>
				<p className="heritage-hint">{copy.showcaseLede}</p>
				<div className="study-actions heritage-showcase-filters">
					{(
						[
							["all", copy.showcaseFilterAll],
							["sights", copy.showcaseFilterSights],
							["archive", copy.showcaseFilterArchive],
						] as const
					).map(([value, label]) => (
						<button
							key={value}
							type="button"
							aria-pressed={showcaseFilter === value}
							onClick={() => setShowcaseFilter(value)}
						>
							{label}
						</button>
					))}
				</div>
				<div className="heritage-showcase-grid">
					{filteredShowcase.map((item) => (
						<article key={item.id} className="heritage-showcase-card">
							<HeritagePhoto
								photo={item.photo}
								title={item.title[locale as Locale]}
								locale={locale as Locale}
								fallbackNote={copy.showcaseFallbackNote}
								sourceLinkLabel={copy.showcaseSourceLink}
							/>
							<div className="heritage-showcase-body">
								<h3>{item.title[locale as Locale]}</h3>
								<p className="heritage-hint">
									{item.photo.subject[locale as Locale]}
								</p>
								<p className="heritage-commons-meta">
									<span>
										{copy.showcaseAuthor}: <strong>{item.photo.author}</strong>
									</span>
									{" · "}
									<a
										href={item.photo.licenseUrl}
										target="_blank"
										rel="noopener noreferrer"
									>
										{copy.showcaseLicense}: {item.photo.license}
									</a>
								</p>
								<p className="heritage-commons-meta">
									<a
										href={item.photo.page}
										target="_blank"
										rel="noopener noreferrer"
									>
										{copy.showcaseSourceLink} ({item.photo.commons})
									</a>
								</p>
								{item.sightId ? (
									<button
										type="button"
										onClick={() => {
											if (item.sightId) pickSight(item.sightId);
										}}
									>
										{copy.showcaseFocusMap}
									</button>
								) : null}
							</div>
						</article>
					))}
				</div>
			</section>

			<section className="study-section" aria-labelledby="heritage-counts">
				<h2 id="heritage-counts">{copy.countsHeading}</h2>
				{centre ? (
					<div className="study-table">
						<table>
							<thead>
								<tr>
									<th scope="col">{copy.columnFacet}</th>
									<th scope="col">{copy.columnInside}</th>
									<th scope="col">{copy.columnTotal}</th>
									<th scope="col">{copy.columnNamed}</th>
								</tr>
							</thead>
							<tbody>
								{facets.map((facet) => {
									const group = heritageGroups.find(
										(row) => row.id === facet.id,
									);
									return (
										<tr key={facet.id}>
											<th scope="row">
												<span>{group?.label[locale]}</span>
												{group ? (
													<small
														className="heritage-hint"
														style={{
															display: "block",
															fontWeight: 400,
															marginBlockStart: "0.2rem",
														}}
													>
														{group.definition[locale]}
													</small>
												) : null}
											</th>
											<td>
												{facet.unavailable
													? copy.unavailable[facet.unavailable]
													: formatNumber(locale as Locale, facet.inside ?? 0)}
											</td>
											<td>
												{facet.unavailable
													? copy.unavailable[facet.unavailable]
													: formatNumber(locale as Locale, facet.total ?? 0)}
											</td>
											<td>
												{facet.unavailable
													? copy.unavailable[facet.unavailable]
													: formatNumber(locale as Locale, facet.named ?? 0)}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				) : (
					<>
						<p className="heritage-gate">{copy.countsEmpty}</p>
						<dl className="heritage-facet-definitions">
							{heritageGroups.map((group) => (
								<div key={group.id}>
									<dt>
										<strong>{group.label[locale]}</strong>
									</dt>
									<dd className="heritage-hint">{group.definition[locale]}</dd>
								</div>
							))}
						</dl>
					</>
				)}
				{riverSummary && riverSummary.bridges.length > 0 ? (
					<div className="heritage-bridge-summary">
						<h3>
							{copy.bridgeSummaryHeading(
								riverSummary.bridges.length,
								riverSummary.totalSegments,
								riverSummary.totalPois,
							)}
						</h3>
						<p className="heritage-hint">
							{copy.bridgeSummaryNamed(
								riverSummary.totalNamedPois,
								riverSummary.totalPois,
							)}{" "}
							{copy.bridgeSummaryNote}
						</p>
						<div className="study-actions">
							<button type="button" onClick={exportBridgeSummary}>
								{copy.exportBridgeCsv}
							</button>
						</div>
						<div className="study-table">
							<table>
								<thead>
									<tr>
										<th scope="col">{copy.bridgeColumnName}</th>
										<th scope="col">{copy.bridgeColumnSegments}</th>
										<th scope="col">{copy.bridgeColumnPois}</th>
										<th scope="col">{copy.bridgeColumnNamedPois}</th>
									</tr>
								</thead>
								<tbody>
									{riverSummary.bridges.map((row) => (
										<tr key={row.name}>
											<th scope="row">{row.name}</th>
											<td>{formatNumber(locale as Locale, row.segments)}</td>
											<td>{formatNumber(locale as Locale, row.pois)}</td>
											<td>{formatNumber(locale as Locale, row.namedPois)}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</div>
				) : null}
				<p className="heritage-gate">
					{heritageGates.circleNotBoundary[locale]}
				</p>
			</section>

			<section
				className="study-section"
				aria-labelledby="heritage-denominators"
			>
				<h2 id="heritage-denominators">{copy.denominatorHeading}</h2>
				<ul className="heritage-figures">
					{denominators.pois !== null && denominators.namedPois !== null && (
						<li>
							{copy.denominatorPois(
								formatNumber(locale as Locale, denominators.pois),
								formatNumber(locale as Locale, denominators.namedPois),
							)}
						</li>
					)}
					{denominators.companies !== null &&
						denominators.sampleCompanies !== null &&
						denominators.reviewCompanies !== null && (
							<li>
								{copy.denominatorCompanies(
									formatNumber(locale as Locale, denominators.companies),
									formatNumber(locale as Locale, denominators.sampleCompanies),
									formatNumber(locale as Locale, denominators.reviewCompanies),
								)}
							</li>
						)}
					<li>
						{copy.denominatorCrafts(
							denominators.craftPlaces,
							denominators.mappedCraftPlaces,
						)}
					</li>
					<li>
						{copy.denominatorEvents(
							denominators.events,
							denominators.mappedEvents,
						)}
					</li>
				</ul>
				{denominators.craftPlaces > denominators.mappedCraftPlaces && (
					<p className="heritage-gate">
						{heritageGates.craftsNotWorkshops[locale]}
					</p>
				)}
			</section>

			<section
				className="study-section heritage-timeline"
				aria-labelledby="heritage-timeline"
			>
				<h2 id="heritage-timeline">{copy.timelineHeading}</h2>
				<p className="heritage-hint">{copy.timelineLede}</p>
				{timeline.bands.map((band) => (
					<div key={band.year} className="heritage-year">
						<h3>{band.year}</h3>
						<ul className="heritage-months">
							{band.months.map((month) => (
								<li
									key={month.key}
									className={month.entries.length ? "is-filled" : "is-empty"}
								>
									<h4>{month.label[locale]}</h4>
									{month.entries.length === 0 ? (
										<p className="heritage-hint">{copy.emptyMonth}</p>
									) : (
										month.entries.map((entry) => (
											<div key={entry.event.id} className="heritage-event">
												<p>
													<strong>{entry.event.title[locale]}</strong>
													<span className="heritage-badge">
														{copy.eventPhase[entry.phase]}
													</span>
												</p>
												<p>
													{dateText(locale, entry.event.startsOn)}
													{entry.event.endsOn !== entry.event.startsOn &&
														` – ${dateText(locale, entry.event.endsOn)}`}
												</p>
												<p>
													{copy.venue}: {entry.event.venue[locale]}
													{!entry.hasPoint && ` · ${copy.venueNoPoint}`}
												</p>
												<p>
													{copy.organizer}: {entry.event.organizer[locale]}
												</p>
												<p className="heritage-sources">
													{copy.sources}:{" "}
													{entry.event.sources.map((source) => (
														<a
															key={source.url}
															href={source.url}
															target="_blank"
															rel="noopener noreferrer"
														>
															{source.label[locale]}
														</a>
													))}
												</p>
												{entry.event.note && <p>{entry.event.note[locale]}</p>}
											</div>
										))
									)}
								</li>
							))}
						</ul>
					</div>
				))}
				<p className="heritage-gate">
					{heritageGates.calendarNotTraffic[locale]}
				</p>
				<p className="heritage-gate">{heritageGates.planYearsOnly[locale]}</p>
				<p className="heritage-gate">{heritageGates.venueUnknown[locale]}</p>
				{timeline.undated.length > 0 && (
					<div className="heritage-undated">
						<h3>{copy.undatedHeading}</h3>
						<p className="heritage-hint">{copy.undatedNote}</p>
						<ul>
							{timeline.undated.map((row) => (
								<li key={row.id}>{row.title[locale]}</li>
							))}
						</ul>
					</div>
				)}
			</section>

			<section
				className="study-section heritage-compare"
				aria-labelledby="heritage-compare"
			>
				<h2 id="heritage-compare">{copy.compareHeading}</h2>
				<p className="heritage-hint">{copy.compareLede}</p>
				<div className="study-actions">
					<label>
						{copy.compareEvent}
						<select
							value={eventId}
							onChange={(change) => setEventId(change.target.value)}
						>
							{festivalEvents.map((row) => (
								<option key={row.id} value={row.id}>
									{row.title[locale]}
								</option>
							))}
						</select>
					</label>
					<label>
						{copy.surveyDate}
						<input
							type="date"
							value={surveyDate}
							onChange={(change) => setSurveyDate(change.target.value)}
						/>
					</label>
				</div>
				<p className="heritage-hint">{copy.surveyDateNote}</p>
				{comparison ? (
					<div className="study-table">
						<table>
							<thead>
								<tr>
									<th scope="col">
										<span className="sr-only">{copy.compareMetricColumn}</span>
									</th>
									<th scope="col">{copy.compareBefore}</th>
									<th scope="col">{copy.compareDuring}</th>
								</tr>
							</thead>
							<tbody>
								<tr>
									<th scope="row">{copy.compareFrom}</th>
									<td>{dateText(locale, comparison.before.from)}</td>
									<td>{dateText(locale, comparison.during.from)}</td>
								</tr>
								<tr>
									<th scope="row">{copy.compareTo}</th>
									<td>{dateText(locale, comparison.before.to)}</td>
									<td>{dateText(locale, comparison.during.to)}</td>
								</tr>
								<tr>
									<th scope="row">{copy.compareDays}</th>
									<td>{numberText(locale, comparison.before.days)}</td>
									<td>{numberText(locale, comparison.during.days)}</td>
								</tr>
								<tr>
									<th scope="row">{copy.compareClash}</th>
									<td>
										{numberText(locale, comparison.before.eventIds.length)}
									</td>
									<td>
										{numberText(locale, comparison.during.eventIds.length)}
									</td>
								</tr>
								<tr>
									<th scope="row">{copy.compareInside}</th>
									<td colSpan={2}>
										{numberText(locale, comparison.inside)} · {copy.compareSame}
									</td>
								</tr>
								<tr>
									<th scope="row">{copy.compareHours}</th>
									<td colSpan={2}>
										{numberText(locale, comparison.withHours)} ·{" "}
										{copy.compareSame}
									</td>
								</tr>
							</tbody>
						</table>
					</div>
				) : (
					<p className="heritage-gate">{copy.compareNone}</p>
				)}
				<p className="heritage-gate">{heritageGates.snapshotStatic[locale]}</p>
				<p className="heritage-gate">
					{heritageGates.calendarNotTraffic[locale]}
				</p>
				{!centre && (
					<p className="heritage-gate">{heritageGates.noCircle[locale]}</p>
				)}
				{centre && comparison?.withHours === 0 && (
					<p className="heritage-gate">{heritageGates.noHours[locale]}</p>
				)}
				{surveyDate &&
					(matchesAnyWindow(surveyDate, comparison) ? (
						<p className="heritage-match" role="status">
							{copy.compareMatch(dateText(locale, surveyDate))}
						</p>
					) : (
						<p className="heritage-hint" role="status">
							{copy.compareNone}: {dateText(locale, surveyDate)}
						</p>
					))}
			</section>

			<section
				className="study-section heritage-procedures"
				aria-labelledby="heritage-procedures"
			>
				<h2 id="heritage-procedures">{copy.proceduresHeading}</h2>
				<p className="heritage-hint">{copy.proceduresLede}</p>
				<p className="heritage-hint">
					{copy.procedureSummary(counts.sourced, counts.unverified)} ·{" "}
					{copy.checkedOn(sourceCheckedOn)}
				</p>
				<div className="study-table">
					<table>
						<thead>
							<tr>
								<th scope="col">{copy.procedureTopic}</th>
								<th scope="col">{copy.procedureQuestion}</th>
								<th scope="col">{copy.procedureAgency}</th>
								<th scope="col">{copy.procedureChecked}</th>
							</tr>
						</thead>
						<tbody>
							{heritageProcedures.map((row) => (
								<tr key={row.id}>
									<th scope="row">{row.topic[locale]}</th>
									<td>{row.question[locale]}</td>
									<td>
										<a href={row.url} target="_blank" rel="noopener noreferrer">
											{row.agency[locale]}
										</a>
										<small className="heritage-badge">
											{copy.procedureStatus[row.status]}
										</small>
									</td>
									<td>
										{row.checkedOn ? dateText(locale, row.checkedOn) : "—"}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
				<ul className="heritage-figures">
					{heritageProcedures.map((row) => (
						<li key={`${row.id}-note`}>{row.note[locale]}</li>
					))}
				</ul>
			</section>

			<section
				className="study-section heritage-conservation"
				aria-labelledby="heritage-conservation"
			>
				<h2 id="heritage-conservation">{copy.conservationHeading}</h2>
				{conservation.nearest ? (
					<p>
						{copy.conservationNearest(
							conservation.nearest.site.name[locale],
							formatNumber(locale as Locale, conservation.nearest.meters),
						)}
					</p>
				) : (
					<p className="heritage-gate">{copy.conservationNoPoint}</p>
				)}
				<p className="heritage-gate">{copy.conservationNoPolygon}</p>
				{conservation.unmapped.length > 0 && (
					<p className="heritage-hint">
						{copy.conservationUnmapped(
							conservation.unmapped.map((site) => site.name[locale]).join(", "),
						)}
					</p>
				)}
				<p className="heritage-hint">
					{heritageListing.label[locale]} · {copy.checkedOn(sourceCheckedOn)}
				</p>
			</section>

			<section
				className="study-section heritage-crafts"
				aria-labelledby="heritage-crafts"
			>
				<h2 id="heritage-crafts">{copy.craftsHeading}</h2>
				<p className="heritage-hint">{copy.craftsLede}</p>
				<div className="study-table">
					<table>
						<thead>
							<tr>
								<th scope="col">{copy.craftName}</th>
								<th scope="col">{copy.craftWard}</th>
								<th scope="col">{copy.craftRoles}</th>
								<th scope="col">{copy.craftPoint}</th>
							</tr>
						</thead>
						<tbody>
							{craftPlaces.map((place) => (
								<tr key={place.id}>
									<th scope="row">{place.name}</th>
									<td>{place.wardCode ?? "—"}</td>
									<td>{roleText(place.roles, locale) || copy.craftNoRole}</td>
									<td>
										{
											copy[
												craftPlaceHasPoint(place, data)
													? "craftHasPoint"
													: "craftNoPoint"
											]
										}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
				<p className="heritage-gate">
					{heritageGates.craftsNotWorkshops[locale]}
				</p>
			</section>

			<section
				className="study-section heritage-contact"
				aria-labelledby="heritage-contact"
			>
				<h2 id="heritage-contact">{copy.contactHeading}</h2>
				<p className="heritage-hint">{copy.contactLede}</p>
				<ul>
					<li>
						<a href="/inquiries/status">{copy.contactInquiries}</a>
					</li>
					<li>
						<a
							href={heritageListing.agencyUrl}
							target="_blank"
							rel="noopener noreferrer"
						>
							{copy.contactConservation}
						</a>
					</li>
					<li>
						<a
							href={heritageListing.url}
							target="_blank"
							rel="noopener noreferrer"
						>
							{copy.contactUnesco}
						</a>
					</li>
					<li>
						<a
							href={heritageListing.feesUrl}
							target="_blank"
							rel="noopener noreferrer"
						>
							{copy.contactFees}
						</a>
					</li>
				</ul>
			</section>
		</div>
	);
}

/* ---------------------------------------------------------------- helpers */

function selectionName(selection: Selection): string {
	const props = (selection.feature.properties ?? {}) as Record<string, unknown>;
	return typeof props.name === "string" ? props.name : "";
}

function numberText(locale: Locale, value: number | null): string {
	return value === null ? "—" : formatNumber(locale, value);
}

function matchesAnyWindow(
	date: string,
	comparison: ReturnType<typeof compareSurveyWindows> | null,
): boolean {
	if (!comparison) return false;
	for (const window of [comparison.before, comparison.during]) {
		if (!window.from || !window.to) continue;
		if (date >= window.from && date <= window.to) return true;
	}
	return false;
}

function roleText(
	roles: Partial<Record<"making" | "experience" | "shop", string>>,
	locale: Locale,
): string {
	const grades: Record<string, string> = {
		verified: locale === "vi" ? "đã kiểm" : "verified",
		fieldwork: locale === "vi" ? "ghi thực địa" : "fieldwork",
		context: locale === "vi" ? "bối cảnh" : "context",
	};
	const roleNames: Record<string, string> = {
		making: locale === "vi" ? "sản xuất" : "making",
		experience: locale === "vi" ? "trải nghiệm" : "experience",
		shop: locale === "vi" ? "bán" : "selling",
	};
	return Object.entries(roles)
		.map(
			([role, grade]) =>
				`${roleNames[role] ?? role} (${grades[grade] ?? grade})`,
		)
		.join(", ");
}
