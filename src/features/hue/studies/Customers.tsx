"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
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
import {
	dish,
	type FoodSurveyStore,
	foodSurveyStorageKey,
	parseFoodSurvey,
	portions,
	priceUnits,
} from "../food-survey";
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
	type ScopedSamples,
	type SourceToggles,
	scopedSurveySamples,
	serviceGaps,
} from "./customers-analysis";
import {
	buildMarketGapAnalysis,
	type MarketGapGroup,
	marketGapGroupLabel,
	marketGapGroups,
	marketGapReasonLabel,
} from "./market-gaps";
import "./customers.css";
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
import customersCasesBundle from "../demo-cases/customers-cases.json";
import { DemoCaseBar } from "../demo-cases/DemoCaseBar";
import {
	type CustomersDemoState,
	type HueDemoCase,
	parseDemoCaseJson,
	validateCustomersDemoState,
} from "../demo-cases/schema";
import { useMasterDemoAutoApply } from "../demo-cases/storage";
import { hueDefaultBasemap } from "../wemap-map";
import { CaseStudyEvidenceSection } from "./CaseStudyEvidenceSection";
import { placeDetail } from "./point-readout";
// `./study` (props, demo centres) and `./StudyMap` (the shared map wrapper) are
// supplied by the page shell; this page owns neither file.
import { StudyMap, type StudyStyleStatus } from "./StudyMap";
import { StudyPointReadout } from "./StudyPointReadout";
import { demoCenters, type StudyProps } from "./study";

const copy = {
	vi: {
		panelHeading: "Tâm, ngành và lớp điểm",
		mapLabel: "Bản đồ hai tâm khảo sát và điểm cùng ngành",
		industryLabel: "Ngành đối thủ",
		industryNote:
			"Bộ lọc đang áp: ngành đối thủ nhận diện bằng mã loại OSM, hoặc bằng phân loại thị trường với du lịch (gồm bảo tàng, di tích). Tên điểm không được đọc.",
		radiusLegend: "Bán kính phân tích",
		radiusNote:
			"Bốn mức đề xuất cho một cụm phố: 500 m, 1 km, 2 km, 5 km. Mọi bảng dưới tính đúng bán kính đang chọn.",
		radiusOutside: (value: string) =>
			`Bán kính đang chọn là ${value} km, ngoài bốn mức đề xuất; bảng vẫn tính đúng giá trị này.`,
		modeLegend: "Cách hiển thị điểm",
		modes: {
			heat: "Bản đồ nhiệt",
			clusters: "Gom cụm",
			points: "Từng điểm",
		},
		modeNote:
			"Ba cách vẽ cùng một tập điểm. Bản đồ nhiệt và cụm chỉ để nhìn mật độ; muốn mở một điểm có tên thì chọn Từng điểm.",
		sourcesLegend: "Lớp điểm trên bản đồ",
		sourceNote:
			"Ba nhóm sau là nguồn hút khách giả định, đọc từ nhóm POI và mã loại. Chúng không phải số khách và không chứng minh ai sẽ ghé quán.",
		heritageNote:
			"Di tích, tham quan dùng chung phân loại thị trường du lịch, gồm cả điểm thông tin và đại lý du lịch; không gồm cơ sở thờ tự.",
		centersLegend: "Hai tâm khảo sát",
		noCenters:
			"Chưa có tâm. Trang không tự lấy tâm hình học từ phường đang chọn; hãy đặt tâm bằng một trong hai cách dưới.",
		loadExamples: "Tải hai tâm ví dụ công khai",
		placeFirst: "Đặt tâm A trên bản đồ",
		placeFirstNote:
			"Bấm vị trí bạn muốn khảo sát. Có thể nạp A/B mẫu minh họa thay thế; không có tâm nào được tự chọn.",
		loadExamplesNote:
			"Hai mốc công khai từ dữ liệu địa điểm, dùng để so sánh; không phải mặt bằng đang cho thuê.",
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
		mapHint:
			"Kéo tâm A hoặc B trên bản đồ để đổi vị trí; số đếm cập nhật theo tâm mới.",
		datasetLine: (pois: string, named: string) =>
			`Toàn tệp: ${pois} POI, ${named} điểm có tên. Đây là số dòng trước khi lọc, không phải tổng cơ sở đang kinh doanh.`,
		noPois:
			"Chưa tải lớp POI nên không đếm được điểm nào. Kiểm tra lại kết nối rồi mở lại trang.",
		noFootfall:
			"Chưa có số khách, lưu lượng qua lại hay doanh thu. Mọi con số dưới đây là điểm ghi nhận trong một vòng tròn.",
		countsHeading: "Đếm điểm trong vòng bán kính theo từng tâm",
		countsNote:
			"Bảng này đếm cả bốn nguồn ở trên, không phụ thuộc công tắc. Mỗi POI chỉ được tính một lần theo thứ tự ưu tiên: cùng ngành trước, rồi phần lưu trú, trường học và di tích/tham quan còn lại (không trùng lặp). Bản đồ chỉ vẽ các nguồn đang bật, nên số trên bản đồ có thể nhỏ hơn tổng trong bảng.",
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
		marketGapsHeading: "Khoảng trống thị trường theo phường, xã",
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
		hypothesesHeading: "Giả thuyết cần kiểm chứng",
		hypothesesEmpty:
			"Chưa có tâm nên chưa có giả thuyết. Đặt hai tâm để so hai vòng cùng bán kính.",
		questionsHeading: "Câu hỏi cho khách và chủ quán",
		questionsNote:
			"Đây là câu hỏi để hỏi người, không phải số liệu. Bạn có thể ghi chép cục bộ ngay trong ngăn khảo sát thực địa ở đầu trang (cần bật đồng ý lưu cục bộ), hoặc dùng nút Yêu cầu hỗ trợ ở đầu trang nếu cần gửi yêu cầu.",
		writeHeading: "Ghi khảo sát",
		writeNote:
			"Trang này có ngăn khảo sát thực địa lưu cục bộ (cần bật đồng ý lưu trên thiết bị, không tự gửi đi). Nút Yêu cầu hỗ trợ ở đầu trang là luồng riêng dùng để gửi yêu cầu hỗ trợ.",
		samplesHeading: "Tổng hợp khảo sát trên thiết bị",
		samplesLoading: "Đang đọc dữ liệu khảo sát lưu trên thiết bị…",
		samplesConsent:
			"Chưa có đồng ý lưu cục bộ nên không tổng hợp gì. Bật đồng ý trong ngăn Thu thập sơ cấp để dùng phần này.",
		samplesScope:
			"Chọn ít nhất một phường hoặc một tâm để giới hạn phạm vi mẫu. Không có phạm vi thì không hiển thị tổng hợp.",
		samplesInsufficient: (eligible: number) =>
			`Chỉ có ${eligible} quan sát hợp lệ, đúng phạm vi và đã xác minh; cần tối thiểu ${customerSampleMinimum} cho mỗi nhóm món. Không hiển thị số tổng hợp.`,
		samplesCaption: "Giá đã xác minh trong phạm vi đang chọn",
		thDish: "Món",
		thUnit: "Đơn vị",
		thN: "Mẫu n",
		thMedian: "Trung vị",
		samplesNote:
			"Chỉ quan sát đã xác minh, đã đồng ý lưu cục bộ, đúng phường và đúng vòng bán kính. Không có tên người trả lời, không có tên quán, không định vị ai. Mẫu tự chọn không đại diện cho khách Huế.",
		samplesEligible: (n: number) => `${n} quan sát hợp lệ trong phạm vi này.`,
		samplesWindow: (from: string, to: string) =>
			`Quan sát từ ${from} đến ${to}. Cỡ mẫu và thời điểm quan sát không phải nhu cầu thị trường, cũng không phải tần suất bán.`,
		samplesWindowSingle: (day: string) =>
			`Quan sát ngày ${day}. Cỡ mẫu và thời điểm quan sát không phải nhu cầu thị trường, cũng không phải tần suất bán.`,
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
			"Four radii for a street cluster: 500 m, 1 km, 2 km, 5 km. Every table below uses the radius you pick.",
		radiusOutside: (value: string) =>
			`The selected radius is ${value} km, outside the four proposed steps; the tables still use it.`,
		modeLegend: "How points are drawn",
		modes: {
			heat: "Heatmap",
			clusters: "Clusters",
			points: "Single points",
		},
		modeNote:
			"Three ways to draw the same set. Heat and clusters only show density; switch to Single points to open a named place.",
		sourcesLegend: "Point layers on the map",
		sourceNote:
			"The last three are assumed attraction sources, read from the POI group and kind code. They are not visitor counts and do not prove anyone will come.",
		heritageNote:
			"Heritage and attractions follow the shared tourism category, which also holds information points and travel agencies; places of worship are not included.",
		centersLegend: "Two survey centres",
		noCenters:
			"No centre yet. The page never takes a geometric centre from the selected ward; place one of the two ways below.",
		loadExamples: "Load the two public example centres",
		placeFirst: "Place centre A on the map",
		placeFirstNote:
			"Click the location you want to study. You can load example A/B instead; no centre is selected automatically.",
		loadExamplesNote:
			"Two public places from the POI file, used as comparison anchors; not premises that are for rent.",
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
		mapHint:
			"Drag centre A or B on the map to move it; the counts follow the new position.",
		datasetLine: (pois: string, named: string) =>
			`Whole file: ${pois} POIs, ${named} with a name. These are rows before any filter, not the number of businesses open today.`,
		noPois:
			"The POI layer is not loaded, so nothing can be counted. Check the connection and open the page again.",
		noFootfall:
			"No visitor count, passing traffic or revenue. Every figure below is a recorded point inside one circle.",
		countsHeading: "Points inside the radius, per centre",
		countsNote:
			"This table counts all four sources above, whatever the switches say. Each POI is counted once in priority order: same industry first, then remaining lodging, schools, and heritage/attractions (disjoint buckets). The map draws only the sources switched on, so its figure can be smaller than the table's total.",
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
		hypothesesEmpty:
			"No centre yet, so no hypothesis. Set two centres to compare two circles at one radius.",
		questionsHeading: "Questions for customers and owners",
		questionsNote:
			"These are questions to ask people, not figures. You can record notes locally in the consent-gated survey drawer at the top of this page, or use the Support Request button in the header to send a separate support request.",
		writeHeading: "Write a survey",
		writeNote:
			"This page includes a local, consent-gated primary survey drawer that saves only on this device and sends nothing automatically. It is separate from the Support Request button in the header.",
		samplesHeading: "On-device survey aggregate",
		samplesLoading: "Reading the survey data stored on this device…",
		samplesConsent:
			"No local-storage consent, so nothing is aggregated. Give consent in the Primary Survey drawer to use this block.",
		samplesScope:
			"Pick at least one ward or one centre to scope the sample. Without a scope no aggregate is shown.",
		samplesInsufficient: (eligible: number) =>
			`Only ${eligible} verified observations inside this scope; at least ${customerSampleMinimum} are needed per dish group. No aggregate is shown.`,
		samplesCaption: "Verified prices inside the selected scope",
		thDish: "Dish",
		thUnit: "Unit",
		thN: "Sample n",
		thMedian: "Median",
		samplesNote:
			"Only verified observations, kept with local consent, matching both the ward and the circle. No respondent name, no venue name, nobody located. A self-selected sample does not represent Huế's customers.",
		samplesEligible: (n: number) => `${n} eligible observations in this scope.`,
		samplesWindow: (from: string, to: string) =>
			`Observed from ${from} to ${to}. Sample size and observation dates are not market demand, nor a sales frequency.`,
		samplesWindowSingle: (day: string) =>
			`Observed on ${day}. Sample size and observation date are not market demand, nor a sales frequency.`,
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

function dishLabel(locale: "vi" | "en", id: string): string {
	const entry = dish(id);
	return entry ? entry[locale] : id;
}

function portionLabel(locale: "vi" | "en", id: string): string {
	return portions.find((entry) => entry.id === id)?.[locale] ?? id;
}

function unitLabel(locale: "vi" | "en", id: string): string {
	return priceUnits.find((entry) => entry.id === id)?.[locale] ?? id;
}

function vnd(locale: "vi" | "en", value: number): string {
	return `${formatNumber(locale, value)} ₫`;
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

export function Customers({
	locale,
	loadRoads,
	data,
	scope,
	update,
	onlineBasemap = false,
	onlineWalking = false,
}: StudyProps) {
	const c = copy[locale];
	const ids = useId();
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
	const [store, setStore] = useState<FoodSurveyStore | null>(null);
	const [storeLoaded, setStoreLoaded] = useState(false);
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

	useEffect(() => {
		try {
			setStore(
				parseFoodSurvey(window.localStorage.getItem(foodSurveyStorageKey)),
			);
		} catch {
			setStore(null);
		} finally {
			setStoreLoaded(true);
		}
	}, []);

	const centers = useMemo(() => scope.centers.slice(0, 2), [scope.centers]);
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
		for (const feature of data.pois?.features ?? []) {
			const id = feature.properties?.id;
			if (typeof id === "string" && id.trim()) ids.push(id.trim());
		}
		return ids;
	}, [data.pois?.features]);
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
	const samples = useMemo(
		() =>
			scopedSurveySamples({
				observations: store?.observations ?? [],
				consent: store?.consent === true,
				data,
				wards: scope.wards,
				centers,
				radiusKm: scope.radiusKm,
			}),
		[centers, data, scope.radiusKm, scope.wards, store],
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
		if (state.scrollToSection && typeof document !== "undefined") {
			const targetId = state.scrollToSection;
			requestAnimationFrame(() => {
				document
					.getElementById(targetId)
					?.scrollIntoView({ behavior: "smooth", block: "start" });
			});
		}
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

	useMasterDemoAutoApply("customers", applyCustomersDemoCase);

	return (
		<>
			{activeCentre ? (
				<div className="research-flow-study-tools">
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
						mapPoiIds={mapPoiIds}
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
			<div className="study-grid hue-customers-grid">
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
											<td>{formatNumber(locale, census?.radiusKm ?? 0)} km</td>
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
						{c.marketGapsAll} ({formatNumber(locale, marketGaps.wards.length)})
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
				<p className="hue-customers-note">{c.writeNote}</p>
			</section>

			<section className="study-section">
				<h2>{c.samplesHeading}</h2>
				<SampleBlock locale={locale} samples={samples} loading={!storeLoaded} />
			</section>

			<CaseStudyEvidenceSection variant="customers" locale={locale} />
		</>
	);
}

function SampleBlock({
	locale,
	samples,
	loading,
}: {
	locale: "vi" | "en";
	samples: ScopedSamples;
	loading: boolean;
}) {
	const c = copy[locale];
	if (loading) {
		return (
			<p className="hue-customers-note" role="status">
				{c.samplesLoading}
			</p>
		);
	}
	if (samples.status === "consent") return <p>{c.samplesConsent}</p>;
	if (samples.status === "scope") return <p>{c.samplesScope}</p>;
	if (samples.status === "insufficient") {
		return (
			<>
				<p role="status">{c.samplesInsufficient(samples.eligible)}</p>
				<p className="hue-customers-note">{c.samplesNote}</p>
			</>
		);
	}
	return (
		<>
			<p className="hue-customers-note">
				{c.samplesEligible(samples.eligible)}
			</p>
			{samples.observedFrom !== null && samples.observedTo !== null ? (
				<p className="hue-customers-note">
					{samples.observedFrom === samples.observedTo
						? c.samplesWindowSingle(samples.observedFrom)
						: c.samplesWindow(samples.observedFrom, samples.observedTo)}
				</p>
			) : null}
			<div className="study-table">
				<table className="hue-customers-table">
					<caption className="hue-customers-caption">
						{c.samplesCaption}
					</caption>
					<thead>
						<tr>
							<th scope="col">{c.thDish}</th>
							<th scope="col">{c.thUnit}</th>
							<th scope="col">{c.thN}</th>
							<th scope="col">{c.thMedian}</th>
						</tr>
					</thead>
					<tbody>
						{samples.rows.map((row) => (
							<tr key={`${row.dishId}|${row.portion}|${row.unit}`}>
								<th scope="row">
									{dishLabel(locale, row.dishId)} ·{" "}
									{portionLabel(locale, row.portion)}
								</th>
								<td>{unitLabel(locale, row.unit)}</td>
								<td>{formatNumber(locale, row.n)}</td>
								<td>{vnd(locale, row.medianVnd)}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<p className="hue-customers-note">{c.samplesNote}</p>
		</>
	);
}
