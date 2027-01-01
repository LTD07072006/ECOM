"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatNumber } from "../../../lib/i18n";
import {
	industries,
	industryLabel,
	isIndustry,
	matchesIndustry,
} from "../competition";
import {
	buildFallbackIsochrones,
	countPointsInIsochrones,
	fallbackContourRadiusKm,
	HUE_DEFAULT_CONTOURS,
	HUE_ISOCHRONE_COSTINGS,
	type HueIsochroneCosting,
	type HueIsochroneResult,
	isHueCoordinate,
} from "../engines/valhalla-hue";
import type { BasemapSource } from "../hue-display-policy";
import { formatArea, formatDistance } from "../map-tools";
import type { PointMode, Selection } from "../model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	kindLabel,
} from "../points";
import { computeWardCircleIntersection } from "../site-score";
import {
	allSources,
	centerCensus,
	centerName,
	customerRadii,
	customerReadout,
	customerSampleMinimum,
	customerSourceLabel,
	customerSources,
	customersMapData,
	defaultSources,
	gapRowLabel,
	type NearestCompetitorItem,
	nearestCompetitors,
	type SourceToggles,
	serviceGaps,
} from "./customers-analysis";
import {
	buildMarketGapAnalysis,
	type MarketGapGroup,
	marketGapGroupLabel,
	marketGapGroups,
	marketGapReasonLabel,
} from "./market-gaps";
import { TourismGrid } from "./TourismGrid";
import { WhatToOpen } from "./WhatToOpen";
import "./customers.css";
import customersCasesBundle from "../demo-cases/customers-cases.json";
import { DemoCaseBar } from "../demo-cases/DemoCaseBar";
import {
	type CustomersDemoState,
	customersSectionAnchors,
	type HueDemoCase,
	parseDemoCaseJson,
	validateCustomersDemoState,
} from "../demo-cases/schema";
import { useMasterDemoAutoApply } from "../demo-cases/storage";
import {
	createDefaultSamplePlan,
	EvidenceDrawer,
	filterObservationsByScope,
	loadResearchConsent,
	type PrimaryObservation,
	PrimarySurveyPanel,
	saveResearchConsent,
	selectResearchEvidenceSummary,
	useResearchFlowState,
} from "../research-flow";
import { buildScopeKey } from "../research-flow/brief";
import { hueDefaultBasemap } from "../wemap-map";
import { CaseStudyEvidenceSection } from "./CaseStudyEvidenceSection";
import { CustomerSurveySummaryBlock } from "./CustomerSurveySummaryBlock";
import { placeDetail } from "./point-readout";
// `./study` (props, demo centres) and `./StudyMap` (the shared map wrapper) are
// supplied by the page shell; this page owns neither file.
import { StudyMap, type StudyStyleStatus } from "./StudyMap";
import { StudyPointReadout } from "./StudyPointReadout";
import { demoCenters, type StudyProps } from "./study";

const copy = {
	vi: {
		panelHeading: "Chọn vị trí và ngành",
		mapLabel: "Bản đồ hai tâm khảo sát và điểm cùng ngành",
		industryLabel: "Ngành đối thủ",
		industryNote:
			"Bộ lọc đang áp: ngành đối thủ nhận diện bằng mã loại OSM, hoặc bằng phân loại thị trường với du lịch (gồm bảo tàng, di tích). Tên điểm không được đọc.",
		radiusLegend: "Bán kính phân tích",
		radiusNote: "Các bảng dùng bán kính bạn chọn: 500 m, 1 km, 2 km hoặc 5 km.",
		radiusOutside: (value: string) =>
			`Bán kính đang chọn là ${value} km, ngoài bốn mức đề xuất; bảng vẫn tính đúng giá trị này.`,
		modeLegend: "Cách hiển thị điểm",
		modes: {
			heat: "Bản đồ nhiệt",
			clusters: "Gom cụm",
			points: "Từng điểm",
		},
		modeNote:
			"Bản đồ nhiệt và cụm cho thấy mật độ. Chọn Từng điểm để xem địa điểm có tên.",
		sourcesLegend: "Lớp điểm trên bản đồ",
		sourceNote:
			"Ba nhóm sau là nguồn hút khách giả định, đọc từ nhóm POI và mã loại. Chúng không phải số khách và không chứng minh ai sẽ ghé quán.",
		heritageNote:
			"Di tích, tham quan dùng chung phân loại thị trường du lịch, gồm cả điểm thông tin và đại lý du lịch; không gồm cơ sở thờ tự.",
		centersLegend: "Hai tâm khảo sát",
		noCenters:
			"Chưa có tâm. Chọn một trong hai cách bên dưới. Tâm phường không được chọn tự động.",
		loadExamples: "Tải hai tâm ví dụ công khai",
		placeFirst: "Đặt tâm A trên bản đồ",
		placeFirstNote: "Chọn vị trí trên bản đồ hoặc dùng hai điểm mẫu A/B.",
		loadExamplesNote:
			"Hai địa điểm công cộng để so sánh, không phải mặt bằng cho thuê.",
		armPick: "Đặt tâm bằng cách bấm bản đồ",
		armPickActive: "Đang chờ bấm trên bản đồ để đặt tâm.",
		armPickCancel: "Hủy đặt tâm",
		centerFull: "Đã đủ hai tâm. Bỏ một tâm trước khi thêm.",
		centerLabel: (index: number) => `Tâm ${centerName(index)}`,
		selectCenter: (index: number) => `Xem tâm ${centerName(index)} trên bản đồ`,
		removeCenter: (index: number) => `Bỏ tâm ${centerName(index)}`,
		clearCenters: "Xóa cả hai tâm",
		viewBoth: "Xem cả hai",
		centerSummary: (total: number, competitors: number) =>
			`Đang vẽ ${total} · cùng ngành ${competitors}`,
		extraCenters: (count: number) =>
			`Có ${count} tâm thừa ngoài hai tâm được tính. Trang này chỉ phân tích hai tâm đầu.`,
		dropExtras: "Bỏ các tâm thừa",
		mapHint: "Kéo A hoặc B trên bản đồ để cập nhật số đếm.",
		datasetLine: (pois: string, named: string) =>
			`Toàn tệp: ${pois} POI, ${named} điểm có tên. Đây là số dòng trước khi lọc, không phải tổng cơ sở đang kinh doanh.`,
		noPois:
			"Chưa tải lớp POI nên không đếm được điểm nào. Kiểm tra lại kết nối rồi mở lại trang.",
		noFootfall:
			"Đây là số địa điểm ghi nhận trong mỗi vòng, không phải số khách, lưu lượng qua lại hay doanh thu.",
		countsHeading: "Đếm điểm trong vòng bán kính theo từng tâm",
		countsNote:
			"Bảng đếm cả bốn nhóm. Mỗi địa điểm chỉ tính một lần, ưu tiên theo thứ tự: cùng ngành, lưu trú, trường học, di tích/tham quan. Bản đồ chỉ hiện nhóm đang bật nên có thể ít điểm hơn.",
		hotelDedupNote: (
			label: string,
			industry: string,
			lodging: string,
			sum: string,
		) =>
			`${label}: kiểm tra trùng lặp lưu trú ${industry} + ${lodging} = ${sum} điểm (không trùng).`,
		thCenter: "Tâm",
		thRadius: "Bán kính",
		thArea: "Diện tích",
		thTotal: "POI thuộc 4 nhóm theo dõi (không phải số khách hàng)",
		countsCaption: "Bảng đếm điểm POI từ 4 nguồn trong vòng tròn.",
		thNamed: "Có tên",
		sparse: (count: number) =>
			`Dữ liệu thưa: dưới ${count} điểm cùng ngành trong vòng, chưa đủ để kết luận cạnh tranh thấp.`,
		gapsHeading: "Khoảng trống dịch vụ trong vòng",
		gapsNote:
			"0 nghĩa là không có điểm nào của ngành đó được ghi trong vòng (không chứng minh ngành vắng trên thực địa). Ô trống là thiếu lớp POI.",
		gapsCriterion:
			"Mỗi hàng ở bảng này đếm theo quy tắc đối thủ chung: mã loại OSM, hoặc phân loại thị trường du lịch. Vì vậy “Trường học” ở đây chỉ là mã OSM school, còn cột “Trường học” ở bảng đếm phía trên tính cả nhóm POI giáo dục (đại học, cao đẳng, mẫu giáo, thư viện…). Hai số khác nhau là do hai cách lọc, không phải mâu thuẫn.",
		gapMissing: "Thiếu lớp",
		gapZero: "0 ghi nhận",
		thIndustry: "Ngành",
		nearestHeading: (index: number) =>
			`Đối thủ gần nhất quanh tâm ${centerName(index)} (tối đa 5)`,
		nearestNote:
			"Khoảng cách đường chim bay từ tâm đang chọn. Bấm một dòng để xem vị trí trên bản đồ.",
		nearestEmpty: "Không có đối thủ cùng ngành nào trong vòng bán kính này.",
		nearestMissing: "Chưa tải lớp POI nên chưa liệt kê được đối thủ gần nhất.",
		nearestDistanceTag: "đường chim bay",
		nearestUnnamed: "Chưa có tên",
		nearestUnnamedPlace: "Địa điểm chưa đặt tên",
		marketGapsHeading: "Phường, xã nào ít điểm cùng ngành?",
		marketGapsNote:
			"Đối chiếu mật độ dân số với số điểm cùng ngành trên 10.000 dân. Các phường, xã có dưới 3 điểm ghi nhận hoặc thiếu dữ liệu được xếp vào nhóm Cần xác minh.",
		marketGapsCohort: "Ngành đối chiếu",
		marketGapsMedianDensity: "Trung vị mật độ",
		marketGapsMedianPer10k: "Trung vị đối thủ / 10.000 dân",
		marketGapsThinRule: (n: number) => `Ngưỡng xác minh ≥ ${n} điểm`,
		marketGapsAll: "Tất cả",
		marketGapsEmpty: "Không có phường, xã nào thuộc nhóm đang lọc.",
		marketGapsNoWards: "Chưa tải lớp ranh giới phường, xã.",
		marketGapsThWard: "Phường, xã",
		marketGapsThPop: "Dân số",
		marketGapsThDensity: "Mật độ (người/km²)",
		marketGapsThCompetitors: "Cùng ngành",
		marketGapsThPer10k: "Điểm / 10.000 dân",
		marketGapsThCompanies: "Cơ sở kinh doanh",
		marketGapsThEvidence: "Phân nhóm & căn cứ",
		marketGapsShowMore: (n: number) => `Xem thêm (${n} phường, xã)`,
		marketGapsShowLess: "Thu gọn bảng",
		hypothesesHeading: "Cần kiểm tra gì tại chỗ?",
		hypothesesEmpty: "Đặt hai tâm để so sánh hai khu vực cùng bán kính.",
		questionsHeading: "Câu hỏi cho khách và chủ quán",
		questionsNote:
			"Đây là câu hỏi khảo sát, không phải số liệu. Để lưu ghi chú trên thiết bị, mở phiếu thực địa ở đầu trang và đồng ý lưu. Để gửi yêu cầu riêng, chọn Yêu cầu hỗ trợ.",
		writeHeading: "Ghi khảo sát",
		writeNote:
			"Mở phiếu cho tâm đang chọn. Bật “Đồng ý lưu trên thiết bị này” để giữ phiếu sau khi tải lại trang.",
		samplesHeading: "Tổng hợp khảo sát trên thiết bị",
		engineBadge: {
			loading: "Đang nối nền OpenFreeMap…",
			openfreemap: "Nền vector OpenFreeMap",
			fallback: "Nền Huế nội bộ",
			unavailable: "Bản đồ WebGL tạm tắt · dữ liệu bảng vẫn sẵn sàng",
		},
		engineWemap: "Nền WeMap",
		retryOpenFreeMap: "Thử lại nền OpenFreeMap",
		isochroneLegend: "Vùng tiếp cận từ tâm A",
		isochroneToggleLabel: "Hiện vùng tiếp cận",
		isochroneCosting: {
			auto: "Ô tô",
			bicycle: "Xe đạp",
			pedestrian: "Đi bộ",
		},
		isochroneProvider: {
			valhalla: "Valhalla mạng đường thực",
			fallback:
				"Ước tính cục bộ · khoảng cách tham khảo, không phải thời gian đi bộ theo mạng đường Valhalla.",
		},
		isochroneLoading: "Đang tính vùng tiếp cận…",
		isochroneNoCenter:
			"Đặt tâm A để xem ba vùng tiếp cận và đếm POI cùng cơ sở mẫu.",
		isochroneOutOfBounds:
			"Tâm A nằm ngoài khung tọa độ Huế (15,9–16,8°N; 107,0–108,3°E) nên không vẽ vùng tiếp cận.",
		isochroneThBand: "Vòng",
		isochroneThPois: "POI",
		isochroneThNamed: "Có tên",
		isochroneThCompanies: "Cơ sở kinh doanh",
		isochroneMin: (min: number) => `${min} phút`,
		isochroneSeparateNote:
			"POI và cơ sở kinh doanh mẫu được đếm ở hai cột riêng, không cộng dồn; đây là phạm vi địa lý từ tâm A, không phải số lượt ghé quán.",
	},
	en: {
		panelHeading: "Centres, industry and point layers",
		mapLabel: "Map of the two survey centres and the same-industry points",
		industryLabel: "Competitor industry",
		industryNote:
			"The active filter: a competitor is recognised by OSM kind code, or by the tourism market category (museums and landmarks included). A point's name is never read.",
		radiusLegend: "Analysis radius",
		radiusNote:
			"All tables use your selected radius: 500 m, 1 km, 2 km or 5 km.",
		radiusOutside: (value: string) =>
			`The selected radius is ${value} km, outside the four proposed steps; the tables still use it.`,
		modeLegend: "How points are drawn",
		modes: {
			heat: "Heatmap",
			clusters: "Clusters",
			points: "Single points",
		},
		modeNote:
			"Heat and clusters show density. Select Single points to open a named place.",
		sourcesLegend: "Point layers on the map",
		sourceNote:
			"The last three are assumed attraction sources, read from the POI group and kind code. They are not visitor counts and do not prove anyone will come.",
		heritageNote:
			"Heritage and attractions follow the shared tourism category, which also holds information points and travel agencies; places of worship are not included.",
		centersLegend: "Two survey centres",
		noCenters:
			"Choose a centre below. The ward centre isn’t selected automatically.",
		loadExamples: "Load the two public example centres",
		placeFirst: "Place centre A on the map",
		placeFirstNote: "Pick a location on the map or use sample points A and B.",
		loadExamplesNote:
			"These two public places are examples, not rental listings.",
		armPick: "Place a centre by clicking the map",
		armPickActive: "Waiting for a click on the map to place the centre.",
		armPickCancel: "Cancel placing a centre",
		centerFull: "Both centres are set. Remove one before adding another.",
		centerLabel: (index: number) => `Centre ${centerName(index)}`,
		selectCenter: (index: number) =>
			`Show centre ${centerName(index)} on the map`,
		removeCenter: (index: number) => `Remove centre ${centerName(index)}`,
		clearCenters: "Clear both centres",
		viewBoth: "View both",
		centerSummary: (total: number, competitors: number) =>
			`Drawn ${total} · same industry ${competitors}`,
		extraCenters: (count: number) =>
			`${count} extra centre(s) sit outside the two this page analyses. Only the first two are counted.`,
		dropExtras: "Drop the extra centres",
		mapHint: "Drag A or B on the map to update the counts.",
		datasetLine: (pois: string, named: string) =>
			`Whole file: ${pois} POIs, ${named} with a name. These are rows before any filter, not the number of businesses open today.`,
		noPois:
			"The POI layer is not loaded, so nothing can be counted. Check the connection and open the page again.",
		noFootfall:
			"Figures count recorded places in each circle, not visitors, passing traffic or revenue.",
		countsHeading: "Points inside the radius, per centre",
		countsNote:
			"The table counts all four groups. Each place counts once, in this order: same industry, lodging, schools, then heritage and attractions. The map may show fewer places because it shows only active groups.",
		hotelDedupNote: (
			label: string,
			industry: string,
			lodging: string,
			sum: string,
		) =>
			`${label}: lodging check ${industry} + ${lodging} = ${sum} points (no duplicates).`,
		thCenter: "Centre",
		thRadius: "Radius",
		thArea: "Area",
		thTotal: "POIs in the 4 tracked groups (not customers)",
		countsCaption:
			"Counts recorded POI points from 4 sources inside each circle (not customer headcount or footfall).",
		thNamed: "Named",
		sparse: (count: number) =>
			`Sparse data: fewer than ${count} same-industry points inside the circle, not enough to call competition low.`,
		gapsHeading: "Service gaps inside the circle",
		gapsNote:
			"A zero means no point of that industry is recorded in the circle (it does not prove the industry is absent on the ground). An empty cell is a missing POI layer.",
		gapsCriterion:
			"Every row here follows the shared competitor rule: an OSM kind code, or the tourism market category. So “Schools” here is the OSM school kind only, while the “Schools” column in the count table above counts the whole education POI group (universities, colleges, kindergartens, libraries…). The two figures differ by filter, not by contradiction.",
		gapMissing: "Missing layer",
		gapZero: "0 recorded",
		thIndustry: "Industry",
		nearestHeading: (index: number) =>
			`Nearest competitors around centre ${centerName(index)} (max 5)`,
		nearestNote:
			"Straight-line distance from the active centre. Click a row to view it on the map.",
		nearestEmpty: "No same-industry competitor inside this radius.",
		nearestMissing:
			"The POI layer is not loaded, so nearest competitors cannot be listed.",
		nearestDistanceTag: "straight-line",
		nearestUnnamed: "Unnamed",
		nearestUnnamedPlace: "Unnamed place",
		marketGapsHeading: "Market gaps by ward or commune",
		marketGapsNote:
			"Compares population density with same-industry points per 10,000 residents. Wards with fewer than 3 recorded points or missing data are grouped under Needs verification.",
		marketGapsCohort: "Industry cohort",
		marketGapsMedianDensity: "Median density",
		marketGapsMedianPer10k: "Median per 10,000",
		marketGapsThinRule: (n: number) => `Verified minimum ≥ ${n} points`,
		marketGapsAll: "All",
		marketGapsEmpty: "No ward or commune matches the selected group.",
		marketGapsNoWards: "The ward boundary layer is not loaded.",
		marketGapsThWard: "Ward / commune",
		marketGapsThPop: "Population",
		marketGapsThDensity: "Density (people/km²)",
		marketGapsThCompetitors: "Same industry",
		marketGapsThPer10k: "Per 10,000",
		marketGapsThCompanies: "Businesses",
		marketGapsThEvidence: "Group & evidence",
		marketGapsShowMore: (n: number) => `Show all (${n} wards)`,
		marketGapsShowLess: "Show fewer",
		hypothesesHeading: "Hypotheses to test",
		hypothesesEmpty: "Set two centres to compare areas at the same radius.",
		questionsHeading: "Questions for customers and owners",
		questionsNote:
			"These are survey questions, not figures. To save notes on this device, open the field survey at the top and agree to local storage. For separate help, select Support Request.",
		writeHeading: "Write a survey",
		writeNote:
			"Open a form for the selected centre. Enable local storage to keep records after reloading.",
		samplesHeading: "On-device survey aggregate",
		engineBadge: {
			loading: "Connecting OpenFreeMap…",
			openfreemap: "OpenFreeMap vector tiles",
			fallback: "Local Huế basemap",
			unavailable: "WebGL map unavailable · table data remains ready",
		},
		engineWemap: "WeMap basemap",
		retryOpenFreeMap: "Retry OpenFreeMap",
		isochroneLegend: "Catchment from A",
		isochroneToggleLabel: "Show catchment",
		isochroneCosting: {
			auto: "Car",
			bicycle: "Bicycle",
			pedestrian: "Walk",
		},
		isochroneProvider: {
			valhalla: "Live Valhalla road network",
			fallback:
				"Local estimate · reference distances, not Valhalla street-network walking times.",
		},
		isochroneLoading: "Calculating catchment rings…",
		isochroneNoCenter:
			"Place Centre A to see three catchment bands and count POIs and sample businesses.",
		isochroneOutOfBounds:
			"Centre A sits outside the Huế bounds (15.9–16.8°N, 107.0–108.3°E), so no catchment is drawn.",
		isochroneThBand: "Band",
		isochroneThPois: "POIs",
		isochroneThNamed: "Named",
		isochroneThCompanies: "Sample businesses",
		isochroneMin: (min: number) => `${min} min`,
		isochroneSeparateNote:
			"POIs and sample business sites stay in separate columns and are never summed; rings show geographic reach from A, not visitor counts.",
	},
} as const;

function formatKm(locale: "vi" | "en", value: number): string {
	return formatNumber(locale, value, { maximumFractionDigits: 2 });
}

function readWardField(value: unknown): string {
	if (typeof value === "string") return value.trim();
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
	return "";
}

/**
 * Resolve selected ward codes into display names from the published ward layer.
 * Published `properties.name` already contains its administrative prefix (e.g.
 * "Phường Thuận Hóa"), so no prefix is prepended; missing codes fall back to
 * the raw ward code.
 */
export function selectedWardLabels(
	wards: readonly string[],
	wardCollection?: GeoJSON.FeatureCollection | null,
): string[] {
	if (wards.length === 0) return [];
	const nameByCode = new Map<string, string>();
	for (const feature of wardCollection?.features ?? []) {
		const props = feature.properties;
		if (!props || typeof props !== "object") continue;
		const code = readWardField(props.code) || readWardField(props.id);
		if (!code) continue;
		const name = readWardField(props.name) || code;
		nameByCode.set(code, name);
	}
	const seen = new Set<string>();
	const labels: string[] = [];
	for (const entry of wards) {
		const code = entry.trim();
		if (!code || seen.has(code)) continue;
		seen.add(code);
		labels.push(nameByCode.get(code) ?? code);
	}
	return labels;
}

/**
 * Customers & competition: two circles at one radius, counted by source, with
 * the hypotheses and questions a field visit can answer. The parent owns the
 * page frame, the data and the AI; this page only shows counts it can name.
 */
const BUILT_IN_CUSTOMERS_CASES: readonly HueDemoCase<CustomersDemoState>[] =
	(() => {
		const parsed = parseDemoCaseJson(
			JSON.stringify(customersCasesBundle),
			"customers",
			validateCustomersDemoState,
		);
		return parsed.ok ? parsed.cases : [];
	})();

export function Customers(props: StudyProps) {
	const {
		locale,
		loadRoads,
		data,
		scope,
		update,
		onlineBasemap = false,
		onlineWalking = false,
	} = props;
	const c = copy[locale];
	const ids = useId();
	const labels =
		locale === "vi"
			? ["Nên mở gì?", "Đối thủ", "Du lịch", "Khảo sát"]
			: ["What to open?", "Competitors", "Tourism", "Survey"];
	const [tab, setTab] = useState(0);
	const [destination, setDestination] = useState<{
		id: string;
		behavior: ScrollBehavior;
	} | null>(null);
	useEffect(() => {
		function followHash() {
			const id = window.location.hash.slice(1);
			if (id === "nen-mo") setTab(0);
			else if (id === "hue-customers-tourism") setTab(2);
			else if (customersSectionAnchors.some((anchor) => anchor === id))
				setTab(1);
			else return;
			setDestination({ id, behavior: "auto" });
		}
		followHash();
		window.addEventListener("hashchange", followHash);
		return () => window.removeEventListener("hashchange", followHash);
	}, []);
	useEffect(() => {
		if (destination)
			document
				.getElementById(destination.id)
				?.scrollIntoView({ behavior: destination.behavior, block: "start" });
	}, [destination]);
	function selectTab(index: number) {
		setTab(index);
		if (window.location.hash)
			window.history.replaceState(
				window.history.state,
				"",
				window.location.pathname + window.location.search,
			);
	}
	const surveyTools = useRef<HTMLDivElement>(null);
	const [sources, setSources] = useState<SourceToggles>(defaultSources);
	const [mode, setMode] = useState<PointMode>("heat");
	const [active, setActive] = useState(0);
	const [selected, setSelected] = useState<Selection | null>(null);
	const [focusedPoi, setFocusedPoi] = useState<{
		coords: Coordinates;
		zoom: number;
	} | null>(null);
	const [gapGroupFilter, setGapGroupFilter] = useState<MarketGapGroup | "all">(
		"all",
	);
	const [showAllGapWards, setShowAllGapWards] = useState(false);
	const [fitNonce, setFitNonce] = useState(0);
	const [armed, setArmed] = useState(false);
	const [basemapStatus, setBasemapStatus] =
		useState<StudyStyleStatus>("loading");
	const [styleRetry, setStyleRetry] = useState(0);
	const [activeBasemap, setActiveBasemap] = useState<BasemapSource>(() =>
		hueDefaultBasemap("customers", onlineBasemap),
	);
	const [isochroneEnabled, setIsochroneEnabled] = useState(true);
	const [costing, setCosting] = useState<HueIsochroneCosting>("auto");
	const [remoteIsochrone, setRemoteIsochrone] =
		useState<HueIsochroneResult | null>(null);
	const [isochroneLoading, setIsochroneLoading] = useState(false);
	const [researchConsent, setResearchConsent] = useState(() =>
		typeof window === "undefined"
			? false
			: loadResearchConsent(window.localStorage),
	);
	const handleResearchConsentChange = (next: boolean) => {
		setResearchConsent(next);
		if (typeof window !== "undefined") {
			saveResearchConsent(window.localStorage, next);
		}
	};

	const centers = useMemo(() => scope.centers.slice(0, 2), [scope.centers]);
	const [extra, setExtra] = useState<
		GeoJSON.FeatureCollection | null | undefined
	>();
	useEffect(() => {
		if (process.env.NEXT_PUBLIC_HUE_SUPPLEMENT !== "1") return;
		const request = new AbortController();
		fetch("/hue/pois-wemap.geojson", { signal: request.signal })
			.then(async (response) => {
				if (!response.ok) throw new Error("Unavailable supplement");
				const layer: GeoJSON.FeatureCollection = await response.json();
				if (
					layer.type !== "FeatureCollection" ||
					!layer.features?.length ||
					!layer.features.every(
						(f) =>
							f.properties?.source === "WeMap" &&
							typeof f.properties.attribution === "string" &&
							f.properties.attribution.trim() &&
							f.geometry?.type === "Point" &&
							coordinatesOf(f),
					)
				)
					throw new Error("Invalid supplement");
				setExtra(layer);
			})
			.catch(() => {
				if (!request.signal.aborted) setExtra(null);
			});
		return () => request.abort();
	}, []);
	const discoveryData = useMemo(
		() =>
			extra && data.pois
				? {
						...data,
						pois: {
							...data.pois,
							features: data.pois.features.concat(extra.features),
						},
					}
				: data,
		[data, extra],
	);
	const credit = useMemo(
		() =>
			[...new Set(extra?.features.map((f) => f.properties?.attribution))].join(
				" · ",
			),
		[extra],
	);
	const selectedWards = useMemo(
		() => selectedWardLabels(scope.wards, data.wards),
		[data.wards, scope.wards],
	);
	const fitRadius = useMemo(
		() => ({
			centers,
			radiusKm: scope.radiusKm,
			token: `${activeBasemap}:${fitNonce}`,
		}),
		[activeBasemap, centers, fitNonce, scope.radiusKm],
	);
	const extraCenters = scope.centers.length - centers.length;
	const activeIndex = Math.min(active, Math.max(0, centers.length - 1));
	const activeCentre = centers[activeIndex] ?? null;
	const activeLon = activeCentre?.lon ?? null;
	const activeLat = activeCentre?.lat ?? null;

	const focusResetKey = `${activeLon ?? ""}:${activeLat ?? ""}:${scope.radiusKm}:${scope.industry}`;
	useEffect(() => {
		if (focusResetKey) {
			setFocusedPoi(null);
		}
	}, [focusResetKey]);

	const wardNameByCode = useMemo(() => {
		const map = new Map<string, string>();
		for (const feature of data.wards?.features ?? []) {
			const props = feature.properties;
			if (!props || typeof props !== "object") continue;
			const code = readWardField(props.code) || readWardField(props.id);
			if (!code) continue;
			const name = readWardField(props.name) || code;
			map.set(code, name);
		}
		return map;
	}, [data.wards]);
	const researchScopeKey = buildScopeKey({
		industry: scope.industry,
		radiusKm: scope.radiusKm,
		wardCodes: [...scope.wards],
		centerIds: scope.centers.map(
			(center) => `${center.lon.toFixed(6)},${center.lat.toFixed(6)}`,
		),
		datasetVersion: data.version ?? "unknown",
	});
	const researchSiteId = activeCentre
		? `${activeCentre.lon.toFixed(6)},${activeCentre.lat.toFixed(6)}`
		: "customers-active";
	const flowState = useResearchFlowState({
		scopeKey: researchScopeKey,
		brief: null,
		consent: researchConsent,
		storage: typeof window === "undefined" ? null : window.localStorage,
	});
	const researchObservations = flowState.state.observations;
	const activeSiteObservations = useMemo(
		() =>
			filterObservationsByScope(researchObservations, {
				researchId: flowState.researchId,
				siteId: researchSiteId,
			}),
		[flowState.researchId, researchObservations, researchSiteId],
	);
	const mapPoiIds = useMemo(() => {
		const ids: string[] = [];
		if (!activeCentre) return ids;
		for (const feature of data.pois?.features ?? []) {
			if (!matchesIndustry(feature, scope.industry)) continue;
			const coords = coordinatesOf(feature);
			if (!coords || distanceKm(activeCentre, coords) > scope.radiusKm)
				continue;
			const id = feature.properties?.id;
			if (typeof id === "string" && id.trim()) ids.push(id.trim());
		}
		return ids;
	}, [activeCentre, data.pois?.features, scope.industry, scope.radiusKm]);
	const nearbyPois = useMemo(() => {
		if (!activeCentre || !data.pois?.features?.length) return [];
		const rows: { id: string; name: string; distanceM: number }[] = [];
		for (const feature of data.pois.features) {
			if (!matchesIndustry(feature, scope.industry)) continue;
			const coords = coordinatesOf(feature);
			if (!coords) continue;
			const distKm = distanceKm(activeCentre, coords);
			if (distKm > scope.radiusKm) continue;
			const props = feature.properties;
			const id = typeof props?.id === "string" ? props.id.trim() : "";
			const name = typeof props?.name === "string" ? props.name.trim() : "";
			if (!id || !name) continue;
			rows.push({ id, name, distanceM: Math.round(distKm * 1000) });
		}
		rows.sort((a, b) => a.distanceM - b.distanceM);
		return rows;
	}, [activeCentre, data.pois?.features, scope.industry, scope.radiusKm]);
	const activeWardOverlap = useMemo(
		() =>
			activeCentre && data.wards
				? computeWardCircleIntersection(data, activeCentre, scope.radiusKm)
				: null,
		[activeCentre, data, scope.radiusKm],
	);
	const samplePlan = useMemo(
		() => createDefaultSamplePlan([researchSiteId], 5),
		[researchSiteId],
	);
	const pointA = centers[0] ?? null;
	const pointAInHue =
		pointA !== null && isHueCoordinate(pointA.lon, pointA.lat);

	const fallbackIsochrone = useMemo(() => {
		if (!isochroneEnabled || !pointA || !pointAInHue) return null;
		return buildFallbackIsochrones({
			origin: pointA,
			costing,
			contours: [...HUE_DEFAULT_CONTOURS],
		});
	}, [costing, isochroneEnabled, pointA, pointAInHue]);

	useEffect(() => {
		if (!onlineWalking || !isochroneEnabled || !pointA || !pointAInHue) {
			setRemoteIsochrone(null);
			setIsochroneLoading(false);
			return;
		}
		const abort = new AbortController();
		setRemoteIsochrone(null);
		setIsochroneLoading(true);
		const params = new URLSearchParams({
			lon: String(pointA.lon),
			lat: String(pointA.lat),
			costing,
			contours: HUE_DEFAULT_CONTOURS.join(","),
		});
		void fetch(`/api/hue/isochrone?${params.toString()}`, {
			signal: abort.signal,
			headers: { Accept: "application/json" },
		})
			.then((response) => {
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				return response.json() as Promise<HueIsochroneResult>;
			})
			.then((payload) => {
				if (abort.signal.aborted) return;
				if (
					payload &&
					(payload.provider === "valhalla" ||
						payload.provider === "fallback") &&
					payload.geojson?.type === "FeatureCollection"
				) {
					setRemoteIsochrone(payload);
				} else {
					setRemoteIsochrone(null);
				}
			})
			.catch(() => {
				if (!abort.signal.aborted) setRemoteIsochrone(null);
			})
			.finally(() => {
				if (!abort.signal.aborted) setIsochroneLoading(false);
			});
		return () => {
			abort.abort();
		};
	}, [costing, isochroneEnabled, pointA, pointAInHue, onlineWalking]);

	const activeIsochrone =
		isochroneEnabled && pointA && pointAInHue
			? (remoteIsochrone ?? fallbackIsochrone)
			: null;

	const isochroneCounts = useMemo(
		() => countPointsInIsochrones(activeIsochrone, data.pois, data.companies),
		[activeIsochrone, data.companies, data.pois],
	);

	const isochroneSwatches = useMemo(() => {
		const map = new Map<number, string>();
		for (const feature of activeIsochrone?.geojson.features ?? []) {
			map.set(feature.properties.minutes, feature.properties.color);
		}
		return map;
	}, [activeIsochrone]);

	const mapData = useMemo(
		() =>
			customersMapData(data, scope.industry, sources, centers, scope.radiusKm),
		[centers, data, scope.industry, scope.radiusKm, sources],
	);
	const censuses = useMemo(
		() =>
			centers.map((center) =>
				centerCensus(data, scope.industry, center, scope.radiusKm, allSources),
			),
		[data, centers, scope.industry, scope.radiusKm],
	);
	const activeCensus = censuses[activeIndex] ?? null;
	const researchEvidence = useMemo(() => {
		const hasPoiLayer = Boolean(data.pois);
		const topWard = activeWardOverlap?.wardShares?.[0] ?? null;
		return selectResearchEvidenceSummary({
			locale,
			scope: {
				industry: scope.industry,
				radiusKm: scope.radiusKm,
				wardCodes: scope.wards,
				centerIds: scope.centers.map(
					(center) => `${center.lon.toFixed(6)},${center.lat.toFixed(6)}`,
				),
				datasetVersion: data.version ?? null,
				researchId: flowState.researchId,
			},
			sites: activeCentre
				? [
						{
							siteId: researchSiteId,
							slotLabel: centerName(activeIndex),
							name: `Tâm ${centerName(activeIndex)}`,
							scopeKey: researchScopeKey,
							observations: activeSiteObservations,
							minSample: customerSampleMinimum,
							mapPoiIds: hasPoiLayer ? mapPoiIds : undefined,
							territory: {
								wardCode: topWard?.code ?? null,
								wardName: topWard?.name ?? null,
								profilePopulation: topWard?.population ?? null,
								profileAreaKm2: topWard?.areaKm2 ?? null,
								estimatedRadiusPopulation:
									activeWardOverlap?.proxy != null
										? Math.round(activeWardOverlap.proxy)
										: null,
								layersLoaded: {
									wards: Boolean(data.wards),
									pois: hasPoiLayer,
									companies: Boolean(data.companies),
								},
								datasetDate: data.version ?? null,
							},
							competitorPrice: {
								customersFourGroupPoiCount: hasPoiLayer
									? (activeCensus?.total ?? null)
									: null,
								sameIndustryCount: hasPoiLayer
									? (activeCensus?.counts.industry ?? null)
									: null,
								thinSample: activeCensus?.sparse ?? false,
								competitorListTotal:
									hasPoiLayer && activeCensus
										? activeCensus.counts.industry
										: null,
							},
						},
					]
				: [],
			activeSiteId: researchSiteId,
		});
	}, [
		activeCensus,
		activeCentre,
		activeIndex,
		activeSiteObservations,
		activeWardOverlap,
		data.companies,
		data.pois,
		data.version,
		data.wards,
		flowState.researchId,
		locale,
		mapPoiIds,
		researchScopeKey,
		researchSiteId,
		scope.centers,
		scope.industry,
		scope.radiusKm,
		scope.wards,
	]);
	const gaps = useMemo(
		() => serviceGaps(data, centers, scope.radiusKm),
		[data, centers, scope.radiusKm],
	);
	const readout = useMemo(
		() =>
			customerReadout({
				locale,
				industry: scope.industry,
				radiusKm: scope.radiusKm,
				censuses,
				toggles: sources,
			}),
		[censuses, locale, scope.industry, scope.radiusKm, sources],
	);
	const nearest = useMemo(
		() =>
			centers[activeIndex]
				? nearestCompetitors({
						data,
						industry: scope.industry,
						center: centers[activeIndex],
						radiusKm: scope.radiusKm,
						limit: 5,
					})
				: null,
		[activeIndex, centers, data, scope.industry, scope.radiusKm],
	);
	const marketGaps = useMemo(
		() =>
			buildMarketGapAnalysis({
				data,
				industry: scope.industry,
				wardCodes: scope.wards.length > 0 ? scope.wards : undefined,
			}),
		[data, scope.industry, scope.wards],
	);
	const filteredGapWards = useMemo(
		() =>
			gapGroupFilter === "all"
				? marketGaps.wards
				: marketGaps.wards.filter((row) => row.group === gapGroupFilter),
		[gapGroupFilter, marketGaps.wards],
	);
	const visibleGapWards = showAllGapWards
		? filteredGapWards
		: filteredGapWards.slice(0, 10);

	function focusNearestCompetitor(item: NearestCompetitorItem) {
		setSources((current) =>
			current.industry ? current : { ...current, industry: true },
		);
		setMode((current) => (current === "points" ? current : "points"));
		setSelected({ dataset: "pois", feature: item.feature });
		setFocusedPoi({ coords: item.coordinates, zoom: 16 });
	}

	const pois = data.pois?.features ?? [];
	const namedTotal = useMemo(
		() =>
			pois.filter((feature) => {
				const name = feature.properties?.name;
				return typeof name === "string" && name.trim() !== "";
			}).length,
		[pois],
	);

	function setCenters(next: Coordinates[]) {
		const kept = next.slice(0, 2);
		update({ centers: kept });
		setActive((index) => Math.min(index, Math.max(0, kept.length - 1)));
	}

	function placeCenter(point: Coordinates) {
		if (centers.length >= 2) return;
		setCenters([...centers, point]);
		setArmed(false);
	}

	function toggle(key: (typeof customerSources)[number]) {
		setSources((current) => ({ ...current, [key]: !current[key] }));
	}

	const maxCount = Math.max(
		1,
		...censuses.flatMap((census) =>
			customerSources.map((key) => census.counts[key]),
		),
	);

	const applyCustomersDemoCase = (
		demoCase: HueDemoCase<CustomersDemoState>,
		preserveDestination = false,
	) => {
		const { state } = demoCase;
		const nextCenters = state.scope.centers.slice(0, 2);
		update({
			centers: nextCenters,
			industry: state.scope.industry,
			radiusKm: state.scope.radiusKm,
			wards: state.scope.wards ? [...state.scope.wards] : [],
		});
		setMode(state.mode ?? "heat");
		setSources(
			state.sources ? { ...defaultSources, ...state.sources } : defaultSources,
		);
		setActive(
			Math.min(state.activeIndex ?? 0, Math.max(0, nextCenters.length - 1)),
		);
		setIsochroneEnabled(state.isochroneEnabled ?? true);
		setCosting(state.costing ?? "auto");
		setGapGroupFilter(state.gapGroupFilter ?? "all");
		setShowAllGapWards(state.showAllGapWards ?? false);
		setSelected(null);
		setFocusedPoi(null);
		setArmed(false);
		if (nextCenters.length === 2) {
			setFitNonce((v) => v + 1);
		}
		if (preserveDestination) return;
		selectTab(1);
		if (state.scrollToSection)
			setDestination({
				id: state.scrollToSection,
				behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
					? "instant"
					: "smooth",
			});
	};

	const getCurrentCustomersState = (): CustomersDemoState => ({
		scope: {
			centers: scope.centers.slice(0, 2).map((pt) => ({ ...pt })),
			industry: scope.industry,
			radiusKm: scope.radiusKm,
			wards: [...scope.wards],
		},
		mode,
		sources: { ...sources },
		activeIndex: active === 1 ? 1 : 0,
		isochroneEnabled,
		costing,
		gapGroupFilter,
		showAllGapWards,
	});

	const handleResetDemoCase = () => {
		update({ centers: [], industry: "cafe", radiusKm: 0.5, wards: [] });
		setMode("heat");
		setSources(defaultSources);
		setActive(0);
		setSelected(null);
		setFocusedPoi(null);
		setArmed(false);
		setIsochroneEnabled(true);
		setCosting("auto");
		setGapGroupFilter("all");
		setShowAllGapWards(false);
	};

	useMasterDemoAutoApply("customers", (preset) => {
		const id = window.location.hash.slice(1);
		applyCustomersDemoCase(
			preset,
			id === "nen-mo" ||
				id === "hue-customers-tourism" ||
				customersSectionAnchors.some((anchor) => anchor === id),
		);
	});

	return (
		<>
			<DemoCaseBar<CustomersDemoState>
				locale={locale}
				page="customers"
				cases={BUILT_IN_CUSTOMERS_CASES}
				validateState={validateCustomersDemoState}
				onApplyCase={applyCustomersDemoCase}
				getCurrentState={getCurrentCustomersState}
				onReset={handleResetDemoCase}
			/>
			<header className="hue-customers-intro">
				<div>
					<p>
						{locale === "vi" ? (
							<>
								So sánh mật độ <strong>điểm dịch vụ trong vùng</strong> quanh
								A/B. Ngành đang lọc:{" "}
								<strong>
									{industryLabel(scope.industry, locale)} ·{" "}
									{scope.radiusKm < 1
										? `${formatNumber(locale, scope.radiusKm * 1000)}\u00a0m`
										: `${formatNumber(locale, scope.radiusKm)}\u00a0km`}
								</strong>
								.
							</>
						) : (
							<>
								Compare the density of{" "}
								<strong>service locations in each area</strong> around A/B;
								these are not customer counts. Filter:{" "}
								<strong>
									{industryLabel(scope.industry, locale)} ·{" "}
									{scope.radiusKm < 1
										? `${formatNumber(locale, scope.radiusKm * 1000)} m`
										: `${formatNumber(locale, scope.radiusKm)} km`}
								</strong>
								.
							</>
						)}
					</p>
				</div>
				<div className="hue-customers-intro-actions">
					{selectedWards.length > 0 ? (
						<span
							className="hue-customers-scope-badge"
							data-testid="customers-ward-scope"
						>
							{locale === "vi"
								? `${selectedWards.length > 1 ? `Địa bàn (${selectedWards.length})` : "Địa bàn"}: ${selectedWards.join(", ")}`
								: `${selectedWards.length > 1 ? `Areas (${selectedWards.length})` : "Area"}: ${selectedWards.join(", ")}`}
						</span>
					) : null}
					<a href="#nen-mo">
						{locale === "vi" ? "Nên mở gì ở đây?" : "What should I open here?"}
					</a>
					<a href="#hue-customers-tourism">
						{locale === "vi" ? "Du lịch" : "Tourism"}
					</a>
					{centers.length === 2 ? (
						<button
							type="button"
							onClick={() => {
								setFocusedPoi(null);
								setFitNonce((value) => value + 1);
							}}
						>
							{c.viewBoth}
						</button>
					) : null}
					{centers.length === 1 ? (
						<span>
							{locale === "vi"
								? "Chọn thêm tâm B trên bản đồ"
								: "Pick centre B on the map"}
						</span>
					) : null}
					{centers.length === 2 ? (
						<Link href="/hue/compare">
							{locale === "vi"
								? "Chuyển sang Mặt bằng →"
								: "Continue to Site comparison →"}
						</Link>
					) : null}
				</div>
			</header>
			<div id="customer-map" className="study-grid hue-customers-grid">
				<div className="hue-customers-map-frame">
					<StudyMap
						data={mapData}
						visible={{ companies: false }}
						onlineBasemap={onlineBasemap}
						initialBasemap={hueDefaultBasemap("customers", onlineBasemap)}
						unifiedBasemapMenu
						stylePreset="openfreemap"
						styleRetryKey={styleRetry}
						onStyleStatusChange={setBasemapStatus}
						onActiveBasemapChange={setActiveBasemap}
						fallbackHref="#hue-customers-counts"
						isochroneGeoJson={activeIsochrone?.geojson ?? null}
						centers={centers}
						radiusKm={scope.radiusKm}
						fitRadius={centers.length === 2 ? fitRadius : null}
						selectedCodes={scope.wards}
						selection={selected}
						onSelect={setSelected}
						pointMode={mode}
						focus={focusedPoi?.coords ?? centers[activeIndex]}
						zoom={
							focusedPoi?.zoom ??
							(centers[activeIndex] ? 14 - Math.log2(scope.radiusKm / 0.5) : 11)
						}
						onMovePin={(index, point) =>
							setCenters(
								centers.map((center, at) => (at === index ? point : center)),
							)
						}
						onPick={armed ? placeCenter : undefined}
						label={placeDetail(
							locale,
							activeCentre
								? `${c.mapLabel} · ${c.centerLabel(activeIndex)}`
								: c.mapLabel,
							activeCentre,
							data,
						)}
					/>
					{centers.length === 0 && !armed ? (
						<div
							className="hue-customers-empty-map"
							role="region"
							aria-label={c.centersLegend}
						>
							<strong>{c.centersLegend}</strong>
							{selectedWards.length > 0 ? (
								<p className="hue-customers-empty-ward">
									{locale === "vi"
										? `Địa bàn đang chọn: ${selectedWards.join(", ")}`
										: `Selected area: ${selectedWards.join(", ")}`}
								</p>
							) : null}
							<p>{c.placeFirstNote}</p>
							<div className="hue-customers-empty-actions">
								<button
									type="button"
									aria-pressed={armed}
									onClick={() => setArmed((value) => !value)}
								>
									{armed ? c.armPickCancel : c.placeFirst}
								</button>
								<button
									type="button"
									className="hue-customers-secondary-action"
									onClick={() => {
										setCenters(demoCenters.slice(0, 2));
										setArmed(false);
									}}
								>
									{c.loadExamples}
								</button>
							</div>
						</div>
					) : null}
				</div>
				<section className="study-panel">
					<h2>{c.panelHeading}</h2>
					<section
						className="hue-customers-summary"
						aria-label={
							locale === "vi" ? "So sánh hai tâm" : "Two-centre comparison"
						}
					>
						{centers.map((center, index) => {
							const census = censuses[index];
							const marker = centerName(index);
							const color = index === 0 ? "jade" : "brick";
							return (
								<article
									className={`hue-customers-summary-card is-${color}`}
									key={`${center.lon},${center.lat}`}
									data-center={marker}
								>
									<header>
										<h3>
											{locale === "vi" ? `Tâm ${marker}` : `Centre ${marker}`} ·{" "}
											{formatNumber(
												locale,
												scope.radiusKm < 1
													? scope.radiusKm * 1000
													: scope.radiusKm,
											)}
											{scope.radiusKm < 1 ? " m" : " km"}
										</h3>
										<span className="hue-customers-coordinate">
											{center.lat.toFixed(4)}, {center.lon.toFixed(4)}
										</span>
									</header>
									<p className="hue-customers-total">
										<strong>
											{data.pois
												? formatNumber(locale, census?.total ?? 0)
												: "—"}
										</strong>
										<span>
											{locale === "vi"
												? `POI thuộc 4 nhóm theo dõi (${formatNumber(locale, census?.named ?? 0)} có tên)`
												: `POIs in the 4 tracked groups (${formatNumber(locale, census?.named ?? 0)} named)`}
										</span>
									</p>
									<div className="hue-customers-bars">
										{customerSources.map((key) => (
											<div className="hue-customers-bar-row" key={key}>
												<span>
													{customerSourceLabel(key, scope.industry, locale)}
												</span>
												<div
													className="hue-customers-bar"
													role="img"
													aria-label={`${customerSourceLabel(key, scope.industry, locale)}: ${data.pois ? formatNumber(locale, census?.counts[key] ?? 0) : locale === "vi" ? "thiếu lớp" : "layer missing"}`}
												>
													<span
														style={{
															width: `${data.pois ? Math.max(census?.counts[key] ? 2 : 0, ((census?.counts[key] ?? 0) / maxCount) * 100) : 0}%`,
														}}
													/>
												</div>
												<strong>
													{data.pois
														? formatNumber(locale, census?.counts[key] ?? 0)
														: "—"}
												</strong>
											</div>
										))}
									</div>
								</article>
							);
						})}
					</section>
					{basemapStatus === "fallback" && activeBasemap !== "wemap" ? (
						<button
							type="button"
							onClick={() => setStyleRetry((value) => value + 1)}
						>
							{c.retryOpenFreeMap}
						</button>
					) : null}
					{!data.roads && (
						<button
							type="button"
							className="hue-customers-load"
							onClick={loadRoads}
						>
							{locale === "vi" ? "Tải lớp đường" : "Load the road layer"}
						</button>
					)}
					{activeCentre ? (
						<StudyPointReadout
							locale={locale}
							point={activeCentre}
							data={data}
							pin={centerName(activeIndex)}
							place={c.centerLabel(activeIndex)}
						/>
					) : null}

					<div className="hue-customers-field">
						<label htmlFor={`${ids}-industry`}>{c.industryLabel}</label>
						<select
							id={`${ids}-industry`}
							value={scope.industry}
							onChange={(event) => {
								const value = event.target.value;
								if (isIndustry(value)) update({ industry: value });
							}}
						>
							{industries.map((industry) => (
								<option key={industry} value={industry}>
									{industryLabel(industry, locale)}
								</option>
							))}
						</select>
						<p className="hue-customers-note">{c.industryNote}</p>
					</div>

					<fieldset className="hue-customers-field">
						<legend>{c.radiusLegend}</legend>
						<div className="study-actions">
							{customerRadii.map((radius) => (
								<button
									key={radius}
									type="button"
									aria-pressed={scope.radiusKm === radius}
									onClick={() => update({ radiusKm: radius })}
								>
									{radius < 1
										? `${formatNumber(locale, radius * 1000)} m`
										: `${formatNumber(locale, radius)} km`}
								</button>
							))}
						</div>
						<p className="hue-customers-note">{c.radiusNote}</p>
						{(customerRadii as readonly number[]).includes(
							scope.radiusKm,
						) ? null : (
							<p className="hue-customers-note" role="status">
								{c.radiusOutside(formatKm(locale, scope.radiusKm))}
							</p>
						)}
					</fieldset>

					<fieldset className="hue-customers-field">
						<legend>{c.modeLegend}</legend>
						<div className="study-actions">
							{(["heat", "clusters", "points"] as const).map((value) => (
								<button
									key={value}
									type="button"
									aria-pressed={mode === value}
									onClick={() => setMode(value)}
								>
									{c.modes[value]}
								</button>
							))}
						</div>
						<p className="hue-customers-note">{c.modeNote}</p>
					</fieldset>

					<details className="hue-customers-advanced">
						<summary>
							{locale === "vi"
								? "Vùng tiếp cận, lớp bản đồ và phương pháp"
								: "Catchment, map layers and methods"}
						</summary>
						<fieldset className="hue-customers-field hue-isochrone-panel">
							<legend>{c.isochroneLegend}</legend>
							<div className="study-actions">
								<button
									type="button"
									aria-pressed={isochroneEnabled}
									onClick={() => setIsochroneEnabled((value) => !value)}
								>
									{c.isochroneToggleLabel}
								</button>
								{HUE_ISOCHRONE_COSTINGS.map((option) => (
									<button
										key={option}
										type="button"
										aria-pressed={costing === option}
										disabled={!isochroneEnabled}
										onClick={() => setCosting(option)}
									>
										{c.isochroneCosting[option]}
									</button>
								))}
							</div>
							{!pointA ? (
								<p className="hue-customers-note" role="status">
									{c.isochroneNoCenter}
								</p>
							) : !pointAInHue ? (
								<p className="hue-customers-note" role="status">
									{c.isochroneOutOfBounds}
								</p>
							) : isochroneEnabled && activeIsochrone ? (
								<>
									<p
										className="hue-isochrone-badge"
										role="status"
										data-isochrone-provider={activeIsochrone.provider}
									>
										{c.isochroneProvider[activeIsochrone.provider]}
										{isochroneLoading ? ` · ${c.isochroneLoading}` : ""}
									</p>
									<div className="study-table">
										<table className="hue-isochrone-table">
											<thead>
												<tr>
													<th scope="col">{c.isochroneThBand}</th>
													<th scope="col">{c.isochroneThPois}</th>
													<th scope="col">{c.isochroneThNamed}</th>
													<th scope="col">{c.isochroneThCompanies}</th>
												</tr>
											</thead>
											<tbody>
												{isochroneCounts.map((band) => (
													<tr key={band.minutes}>
														<th scope="row">
															<span
																aria-hidden="true"
																className="hue-isochrone-swatch"
																style={{
																	background:
																		isochroneSwatches.get(band.minutes) ??
																		"#0f766e",
																}}
															/>
															{activeIsochrone.provider === "fallback"
																? formatDistance(
																		fallbackContourRadiusKm(
																			activeIsochrone.costing,
																			band.minutes,
																		),
																		locale,
																	)
																: c.isochroneMin(band.minutes)}
														</th>
														<td>{formatNumber(locale, band.pois)}</td>
														<td>{formatNumber(locale, band.namedPois)}</td>
														<td>{formatNumber(locale, band.companies)}</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
									<p className="hue-customers-note">
										{activeIsochrone.note[locale]}
									</p>
									<p className="hue-customers-note">
										{c.isochroneSeparateNote}
									</p>
								</>
							) : null}
						</fieldset>

						<fieldset className="hue-customers-field">
							<legend>{c.sourcesLegend}</legend>
							<div className="hue-customers-toggles">
								{customerSources.map((key) => (
									<label key={key}>
										<input
											type="checkbox"
											checked={sources[key]}
											onChange={() => toggle(key)}
										/>
										<span>
											{customerSourceLabel(key, scope.industry, locale)}
										</span>
									</label>
								))}
							</div>
							<p className="hue-customers-note">{c.sourceNote}</p>
							<p className="hue-customers-note">{c.heritageNote}</p>
						</fieldset>
					</details>

					<fieldset className="hue-customers-field">
						<legend>{c.centersLegend}</legend>
						{centers.length === 0 ? (
							<p className="hue-customers-note" role="status">
								{c.noCenters}
							</p>
						) : null}
						<ul className="hue-customers-centers">
							{centers.map((center, index) => (
								<li key={`${center.lon},${center.lat}`}>
									<button
										type="button"
										aria-pressed={activeIndex === index}
										onClick={() => {
											setFocusedPoi(null);
											setActive(index);
										}}
										title={c.selectCenter(index)}
									>
										{c.centerLabel(index)}
									</button>
									<span>
										{c.centerSummary(
											censuses[index]?.total ?? 0,
											censuses[index]?.counts.industry ?? 0,
										)}
									</span>
									<button
										type="button"
										onClick={() =>
											setCenters(centers.filter((_, at) => at !== index))
										}
									>
										{c.removeCenter(index)}
									</button>
								</li>
							))}
						</ul>
						<div className="study-actions">
							{(centers.length === 1 || armed) && (
								<button
									type="button"
									aria-pressed={armed}
									onClick={() => setArmed((value) => !value)}
								>
									{armed ? c.armPickCancel : c.armPick}
								</button>
							)}
							{centers.length > 0 ? (
								<button type="button" onClick={() => setCenters([])}>
									{c.clearCenters}
								</button>
							) : null}
						</div>
						{armed ? (
							<p className="hue-customers-note" role="status">
								{c.armPickActive}
							</p>
						) : null}
						{centers.length === 0 ? (
							<p className="hue-customers-note">{c.loadExamplesNote}</p>
						) : (
							<p className="hue-customers-note">{c.mapHint}</p>
						)}
						{centers.length >= 2 ? (
							<p className="hue-customers-note">{c.centerFull}</p>
						) : null}
						{extraCenters > 0 ? (
							<>
								<p className="hue-customers-note" role="status">
									{c.extraCenters(extraCenters)}
								</p>
								<div className="study-actions">
									<button
										type="button"
										onClick={() =>
											update({ centers: scope.centers.slice(0, 2) })
										}
									>
										{c.dropExtras}
									</button>
								</div>
							</>
						) : null}
					</fieldset>

					<p className="hue-customers-note">
						{c.datasetLine(
							formatNumber(locale, pois.length),
							formatNumber(locale, namedTotal),
						)}
					</p>
					<p className="hue-customers-note">{c.noFootfall}</p>
				</section>
			</div>

			{pois.length === 0 ? (
				<section className="study-section">
					<p role="status">{c.noPois}</p>
				</section>
			) : null}

			{extra === null && (
				<p role="status">
					{locale === "vi"
						? "Không tải được địa điểm bổ sung. Chỉ dùng dữ liệu gốc."
						: "Extra places unavailable. Using the original dataset only."}
				</p>
			)}
			<div
				className="hue-customers-tabs"
				role="tablist"
				aria-label={
					locale === "vi" ? "Phân tích khách hàng" : "Customer analysis"
				}
			>
				{labels.map((label, index) => (
					<button
						type="button"
						role="tab"
						key={label}
						id={`${ids}-tab-${index}`}
						aria-selected={tab === index}
						aria-controls={`${ids}-panel-${index}`}
						tabIndex={tab === index ? 0 : -1}
						onClick={() => selectTab(index)}
						onKeyDown={(event) => {
							let next: number;
							switch (event.key) {
								case "ArrowRight":
									next = (index + 1) % labels.length;
									break;
								case "ArrowLeft":
									next = (index + labels.length - 1) % labels.length;
									break;
								case "Home":
									next = 0;
									break;
								case "End":
									next = labels.length - 1;
									break;
								default:
									return;
							}
							event.preventDefault();
							selectTab(next);
							document.getElementById(`${ids}-tab-${next}`)?.focus();
						}}
					>
						{label}
					</button>
				))}
			</div>
			<div
				role="tabpanel"
				id={`${ids}-panel-0`}
				aria-labelledby={`${ids}-tab-0`}
				hidden={tab !== 0}
			>
				<WhatToOpen
					{...props}
					data={discoveryData}
					scope={{ ...scope, centers }}
					credit={credit}
				/>
			</div>
			<div
				role="tabpanel"
				id={`${ids}-panel-1`}
				aria-labelledby={`${ids}-tab-1`}
				hidden={tab !== 1}
			>
				<section id="hue-customers-counts" className="study-section">
					<h2>{c.countsHeading}</h2>
					<div className="study-table">
						<table className="hue-customers-table">
							<caption className="hue-customers-caption">
								{c.countsCaption}
							</caption>
							<thead>
								<tr>
									<th scope="col">{c.thCenter}</th>
									<th scope="col">{c.thRadius}</th>
									<th scope="col">{c.thArea}</th>
									{customerSources.map((key) => (
										<th key={key} scope="col">
											{customerSourceLabel(key, scope.industry, locale)}
										</th>
									))}
									<th scope="col">{c.thTotal}</th>
									<th scope="col">{c.thNamed}</th>
								</tr>
							</thead>
							<tbody>
								{centers.length === 0 ? (
									<tr className="hue-customers-empty">
										<td colSpan={customerSources.length + 5}>{c.noCenters}</td>
									</tr>
								) : (
									centers.map((center, index) => {
										const census = censuses[index];
										return (
											<tr key={`${center.lon},${center.lat}`}>
												<th scope="row">{c.centerLabel(index)}</th>
												<td>
													{formatNumber(locale, census?.radiusKm ?? 0)} km
												</td>
												<td>{formatArea(census?.areaKm2 ?? 0, locale)}</td>
												{customerSources.map((key) => (
													<td key={key}>
														{formatNumber(locale, census?.counts[key] ?? 0)}
													</td>
												))}
												<td>{formatNumber(locale, census?.total ?? 0)}</td>
												<td>{formatNumber(locale, census?.named ?? 0)}</td>
											</tr>
										);
									})
								)}
							</tbody>
						</table>
					</div>
					{scope.industry === "hotel" && censuses.length > 0 ? (
						<div className="hue-customers-note" role="status">
							{censuses.map((census, index) => (
								<p key={`${census.center.lon},${census.center.lat}`}>
									{c.hotelDedupNote(
										c.centerLabel(index),
										formatNumber(locale, census.counts.industry),
										formatNumber(locale, census.counts.lodging),
										formatNumber(
											locale,
											census.counts.industry + census.counts.lodging,
										),
									)}
								</p>
							))}
						</div>
					) : null}
				</section>

				<section className="study-section">
					<h2>{c.gapsHeading}</h2>
					{centers.length === 0 ? <p>{c.noCenters}</p> : null}
					<div className="study-table" hidden={centers.length === 0}>
						<table className="hue-customers-table">
							<caption className="hue-customers-caption">
								{c.countsCaption}
							</caption>
							<thead>
								<tr>
									<th scope="col">{c.thIndustry}</th>
									{centers.map((_, index) => (
										<th key={centerName(index)} scope="col">
											{c.centerLabel(index)}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{gaps.map((row) => (
									<tr key={row.industry}>
										<th scope="row">{gapRowLabel(row.industry, locale)}</th>
										{row.counts.map((value: number | null, index: number) => (
											<td key={centerName(index)}>
												{value === null
													? c.gapMissing
													: value === 0
														? c.gapZero
														: formatNumber(locale, value)}
											</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<p className="hue-customers-note">{c.gapsNote}</p>
				</section>

				{centers[activeIndex] && nearest ? (
					<section className="study-section" id="hue-customers-nearest">
						<h2>{c.nearestHeading(activeIndex)}</h2>
						<p className="hue-customers-note">{c.nearestNote}</p>
						{nearest.status === "missing-pois" ? (
							<p role="status">{c.nearestMissing}</p>
						) : nearest.items.length === 0 ? (
							<p>{c.nearestEmpty}</p>
						) : (
							<ul className="hue-customers-nearest">
								{nearest.items.map((item) => {
									const selectedId =
										selected?.dataset === "pois"
											? String(selected.feature.properties?.id ?? "")
											: "";
									const isSelected = Boolean(item.id && selectedId === item.id);
									const wardLabel = item.ward
										? (wardNameByCode.get(item.ward) ?? item.ward)
										: "";
									return (
										<li
											key={
												item.id ||
												`${item.coordinates.lon},${item.coordinates.lat}`
											}
										>
											<button
												type="button"
												className="hue-nearest-item"
												aria-pressed={isSelected}
												onClick={() => focusNearestCompetitor(item)}
											>
												<span className="hue-nearest-main">
													<strong className="hue-nearest-name">
														{item.hasName ? item.name : c.nearestUnnamedPlace}
													</strong>
													<span className="hue-nearest-meta">
														{!item.hasName ? `${c.nearestUnnamed} · ` : ""}
														{kindLabel(item.kind, locale)}
														{wardLabel ? ` · ${wardLabel}` : ""}
													</span>
												</span>
												<span className="hue-nearest-right">
													<strong className="hue-nearest-dist">
														{formatDistance(item.distanceKm, locale)}{" "}
														<span className="hue-nearest-dist-type">
															({c.nearestDistanceTag})
														</span>
													</strong>
													<span className="hue-nearest-source">
														{item.sourceLabel} · {item.snapshotDate}
													</span>
												</span>
											</button>
										</li>
									);
								})}
							</ul>
						)}
					</section>
				) : null}

				<section className="study-section" id="hue-customers-market-gaps">
					<h2>{c.marketGapsHeading}</h2>
					<p className="hue-customers-note">{c.marketGapsNote}</p>
					<div
						className="hue-market-gaps-thresholds"
						role="group"
						aria-label={c.marketGapsHeading}
					>
						<span>
							{c.marketGapsCohort}:{" "}
							<strong>{marketGaps.cohortLabel[locale]}</strong>
						</span>
						<span>
							{c.marketGapsMedianDensity}:{" "}
							<strong>
								{marketGaps.thresholds.medianDensity !== null
									? `${formatNumber(locale, Math.round(marketGaps.thresholds.medianDensity))} ${locale === "vi" ? "người/km²" : "people/km²"}`
									: "—"}
							</strong>
						</span>
						<span>
							{c.marketGapsMedianPer10k}:{" "}
							<strong>
								{marketGaps.thresholds.medianPer10k !== null
									? formatNumber(locale, marketGaps.thresholds.medianPer10k, {
											maximumFractionDigits: 2,
										})
									: "—"}
							</strong>
						</span>
						<span>
							<strong>
								{c.marketGapsThinRule(marketGaps.thresholds.thinThreshold)}
							</strong>
						</span>
					</div>

					<div className="hue-market-gaps-pills" role="group">
						<button
							type="button"
							className="hue-market-gap-pill"
							aria-pressed={gapGroupFilter === "all"}
							onClick={() => {
								setGapGroupFilter("all");
								setShowAllGapWards(false);
							}}
						>
							{c.marketGapsAll} ({formatNumber(locale, marketGaps.wards.length)}
							)
						</button>
						{marketGapGroups.map((group) => (
							<button
								key={group}
								type="button"
								className={`hue-market-gap-pill is-${group}`}
								aria-pressed={gapGroupFilter === group}
								onClick={() => {
									setGapGroupFilter(group);
									setShowAllGapWards(false);
								}}
							>
								{marketGapGroupLabel(group, locale)} (
								{formatNumber(locale, marketGaps.countsByGroup[group])})
							</button>
						))}
					</div>

					{marketGaps.wards.length === 0 ? (
						<p className="hue-customers-note">{c.marketGapsNoWards}</p>
					) : filteredGapWards.length === 0 ? (
						<p className="hue-customers-note">{c.marketGapsEmpty}</p>
					) : (
						<>
							<div className="study-table">
								<table className="hue-customers-table hue-market-gaps-table">
									<thead>
										<tr>
											<th scope="col">{c.marketGapsThWard}</th>
											<th scope="col">{c.marketGapsThPop}</th>
											<th scope="col">{c.marketGapsThDensity}</th>
											<th scope="col">{c.marketGapsThCompetitors}</th>
											<th scope="col">{c.marketGapsThPer10k}</th>
											<th scope="col">{c.marketGapsThCompanies}</th>
											<th scope="col">{c.marketGapsThEvidence}</th>
										</tr>
									</thead>
									<tbody>
										{visibleGapWards.map((row) => (
											<tr key={row.code}>
												<th scope="row">{row.name}</th>
												<td>
													{row.population !== null
														? formatNumber(locale, row.population)
														: "—"}
												</td>
												<td>
													{row.density !== null
														? formatNumber(locale, Math.round(row.density))
														: "—"}
												</td>
												<td>
													{row.competitorCount === null
														? c.gapMissing
														: formatNumber(locale, row.competitorCount)}
												</td>
												<td>
													{row.competitorsPer10k !== null
														? formatNumber(locale, row.competitorsPer10k, {
																maximumFractionDigits: 2,
															})
														: "—"}
												</td>
												<td>
													{row.companiesCount !== null
														? formatNumber(locale, row.companiesCount)
														: "—"}
												</td>
												<td className="hue-market-gaps-evidence-cell">
													<span
														className={`hue-market-gap-badge is-${row.group}`}
													>
														{marketGapGroupLabel(row.group, locale)}
													</span>
													{row.verificationReasons.length > 0 ? (
														<span className="hue-market-gap-reasons">
															{row.verificationReasons
																.map((reason) =>
																	marketGapReasonLabel(
																		reason,
																		locale,
																		marketGaps.thresholds.thinThreshold,
																	),
																)
																.join("; ")}
														</span>
													) : null}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
							{filteredGapWards.length > 10 ? (
								<div className="hue-market-gaps-more">
									<button
										type="button"
										onClick={() => setShowAllGapWards((value) => !value)}
									>
										{showAllGapWards
											? c.marketGapsShowLess
											: c.marketGapsShowMore(filteredGapWards.length)}
									</button>
								</div>
							) : null}
						</>
					)}
				</section>
			</div>
			<div
				role="tabpanel"
				id={`${ids}-panel-2`}
				aria-labelledby={`${ids}-tab-2`}
				hidden={tab !== 2}
			>
				<TourismGrid {...props} data={discoveryData} credit={credit} />
			</div>
			<div
				role="tabpanel"
				id={`${ids}-panel-3`}
				aria-labelledby={`${ids}-tab-3`}
				hidden={tab !== 3}
			>
				{" "}
				{activeCentre ? (
					<div ref={surveyTools} className="research-flow-study-tools">
						<EvidenceDrawer
							siteEvidence={researchEvidence.sites[researchSiteId] ?? null}
							locale={locale}
						/>
						{flowState.storageError && (
							<p role="alert">
								{locale === "vi"
									? "Chưa lưu được trên thiết bị. Hãy xuất phiếu trước khi rời trang."
									: "Unable to save locally. Export records before leaving."}
							</p>
						)}
						<PrimarySurveyPanel
							locale={locale}
							researchId={flowState.researchId}
							siteId={researchSiteId}
							siteName={`${locale === "vi" ? "Tâm" : "Centre"} ${centerName(activeIndex)}`}
							industry={scope.industry}
							records={researchObservations}
							allSiteRecords={researchObservations}
							samplePlan={samplePlan}
							mapPoiIds={data.pois ? mapPoiIds : undefined}
							nearbyPois={nearbyPois}
							minSample={customerSampleMinimum}
							consent={researchConsent}
							onChange={(next: PrimaryObservation[]) =>
								flowState.update({ observations: next })
							}
							onConsentChange={handleResearchConsentChange}
						/>
					</div>
				) : null}
				<section className="study-section">
					<h2>{c.hypothesesHeading}</h2>
					{readout.hypotheses.length === 0 ? (
						<p>{c.hypothesesEmpty}</p>
					) : (
						<ul>
							{readout.hypotheses.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
					)}
					<h3>{c.questionsHeading}</h3>
					<ul>
						{readout.questions.map((line) => (
							<li key={line}>{line}</li>
						))}
					</ul>
				</section>
				<section className="study-section">
					<h2>{c.writeHeading}</h2>
					{activeCentre ? (
						<>
							<p className="hue-customers-note">{c.writeNote}</p>
							<div className="study-actions">
								{(["customer", "price", "traffic"] as const).map(
									(kind, index) => (
										<button
											type="button"
											key={kind}
											onClick={() =>
												surveyTools.current
													?.querySelector<HTMLButtonElement>(
														`button[data-survey="${kind}"]`,
													)
													?.click()
											}
										>
											{
												(locale === "vi"
													? [
															"Mở phiếu khách",
															"Ghi giá đối thủ",
															"Ghi lưu lượng",
														]
													: [
															"Open customer form",
															"Record competitor price",
															"Record traffic",
														])[index]
											}
										</button>
									),
								)}
							</div>
						</>
					) : (
						<p>
							{locale === "vi"
								? "Chọn tâm trên bản đồ hoặc nạp kịch bản để mở phiếu."
								: "Pick a centre on the map or load a case to open a form."}
						</p>
					)}
				</section>
				<section
					className="study-section"
					data-testid="customer-survey-summary"
				>
					<h2>{c.samplesHeading}</h2>
					{activeCentre ? (
						<>
							<strong>
								{locale === "vi" ? "Tâm" : "Centre"} {centerName(activeIndex)} ·{" "}
								{formatKm(locale, scope.radiusKm)} km
							</strong>
							<CustomerSurveySummaryBlock
								locale={locale}
								consent={researchConsent}
								observations={activeSiteObservations}
								mapPoiIds={data.pois ? mapPoiIds : undefined}
							/>
						</>
					) : (
						<p>
							{locale === "vi"
								? "Chưa chọn tâm khảo sát."
								: "No survey centre selected."}
						</p>
					)}
				</section>
			</div>
			<CaseStudyEvidenceSection variant="customers" locale={locale} />
		</>
	);
}
