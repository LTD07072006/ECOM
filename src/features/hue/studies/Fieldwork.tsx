"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import "./fieldwork.css";
import { usePrintDetails } from "../../../components/usePrintDetails";
import { formatNumber } from "../../../lib/i18n";
import type { Locale } from "../../../lib/i18n/locale";
import { industryLabel, matchesIndustry } from "../competition";
import { formatGeoJson, nudgeCoordinates as nudgeWgs84 } from "../coordinates";
import { DemoCaseBar } from "../demo-cases/DemoCaseBar";
import fieldworkCasesBundle from "../demo-cases/fieldwork-cases.json";
import {
	type FieldworkDemoState,
	type HueDemoCase,
	parseDemoCaseJson,
	validateFieldworkDemoState,
} from "../demo-cases/schema";
import {
	readActiveMasterDemoCase,
	useMasterDemoAutoApply,
} from "../demo-cases/storage";
import {
	buildGoogleMapsDirectionsUrl,
	buildGoogleMapsPlaceUrl,
	type FieldAnchorSelection,
	formatUtm48N,
	type GpsState,
	LeafletFieldworkMap,
} from "../engines/LeafletFieldworkMap";
import {
	createHueRouteClient,
	formatHueRouteSummary,
	hueRoutePresets,
} from "../hue-routing";
import { formatArea, formatDistance } from "../map-tools";
import type { Selection } from "../model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	pointProperties,
} from "../points";
import {
	createDefaultSamplePlan,
	loadResearchConsent,
	type PrimaryObservation,
	PrimarySurveyPanel,
	saveResearchConsent,
	useResearchFlowState,
} from "../research-flow";
import { buildScopeKey } from "../research-flow/brief";
import { formatMeters, roadKindLabel, surfaceLabel, wardNames } from "../roads";
import { CaseStudyEvidenceSection } from "./CaseStudyEvidenceSection";
import {
	acceptFieldPhoto,
	type FieldPhotoRefusal,
	fieldPhotoLimit,
} from "./field-photo";
import { computeFieldworkCatchment } from "./fieldwork-catchment";
import {
	corridorCentres,
	corridorNamed,
	corridorsMissing,
	type FieldCorridor,
	fieldCorridors,
	fieldworkScanKm,
	stopCandidates,
} from "./fieldwork-corridor";
import {
	addCustomFieldStop,
	addFieldStop,
	applyFieldworkImport,
	archiveFieldworkSession,
	type CompareFieldworkHandoff,
	canRouteStop,
	canStop,
	clearFieldworkHandoff,
	customStopId,
	defaultSiteChecklist,
	detectLegacyDuplicateStops,
	exportFieldPlanCsv,
	exportFieldPlanGeoJson,
	type FieldOrigin,
	type FieldPlanRow,
	type FieldRouteOutcome,
	type FieldStop,
	type FieldStopPatch,
	type FieldworkImportApplyOptions,
	type FieldworkImportItem,
	type FieldworkImportMode,
	type FloodStatus,
	fieldPlanKey,
	fieldPlanSummary,
	fieldRouteOffline,
	floodStatuses,
	floodStatusLabels,
	footfallBuckets,
	footfallLabels,
	mergeLegacyDuplicateStops,
	missingFieldTasks,
	moveFieldStop,
	parseCompareUrlFallback,
	readFieldPlan,
	readFieldworkHandoff,
	readFootfallCount,
	readFrontageMetres,
	removeFieldStop,
	requestFieldRoute,
	resolveExactPoiAtCoord,
	resolveFieldPlan,
	resolveFieldworkImportPreview,
	setFieldStop,
	urlFallbackToHandoff,
	writeFieldPlan,
} from "./fieldwork-plan";
import { formatPointDD, formatPointDMS, placeDetail } from "./point-readout";
import { StudyPointReadout } from "./StudyPointReadout";
import { demoCenters, fieldworkReturnHref, type StudyProps } from "./study";

const copy = {
	vi: {
		panelLabel: "Kế hoạch thực địa và danh sách điểm dừng",
		mapLabel: "Bản đồ thực địa với các điểm dừng",
		corridorHeading: "Thứ tự điểm dừng & khảo sát",

		corridorLede:
			"Bản đồ ghép các đoạn đường cùng tên để vẽ cầu, kể cả đường dẫn.",
		roadsGate: "Chưa tải lớp đường nên chưa đọc được cầu, phố và kiệt.",
		roadsGateAction: "Tải lớp đường",
		poisGate: "Chưa tải lớp điểm nên chưa đếm được điểm quanh đầu cầu.",
		noCorridors: "Không có dữ liệu đường cho các cầu trong danh sách.",
		missingBridges: (names: string) =>
			`Thiếu hình học: ${names}. Các cầu này chưa có đoạn đường tương ứng trong lớp đường OSM (ví dụ Cầu Bạch Hổ / cầu đường sắt).`,
		span: "Khoảng cách thẳng",
		spanCounts: (segments: string, vertices: string) =>
			`đoạn: ${segments} · đỉnh: ${vertices}`,
		endNorth: "Đầu bắc",
		endSouth: "Đầu nam",
		endRadius: (radius: string) =>
			`Bán kính đọc dữ liệu ${radius} quanh mỗi đầu cầu`,
		roadHeading: "Phố và kiệt trong bán kính",
		roadName: "Tên đường",
		roadKind: "Loại",
		roadDistance: "Cách đầu cầu",
		roadSurface: "Mặt đường",
		noRoads: "Không có đoạn đường có tên trong bán kính này.",
		unnamed: (count: string) => `Đoạn không có tên không hiển thị: ${count}.`,
		alleyNote:
			"Nhãn kiệt không nói được tải trọng hay xe tải có vào được; phải ghi tại chỗ.",
		poiHeading: "Điểm quanh mỗi đầu cầu",
		poiTotal: "Toàn bộ điểm",
		poiNamed: "Trong đó có tên",
		poiNote:
			"Số đếm gồm cả địa điểm không tên. Chỉ địa điểm có tên mới được gợi ý làm điểm dừng.",
		candidateHeading: "Gợi ý điểm dừng",
		candidateAdd: "Thêm",
		candidateAdded: "Đã thêm",
		candidateEmpty:
			"Chưa có điểm có tên trong hai đầu cầu. Phóng to bản đồ và chọn trực tiếp.",
		selectionAdd: "Thêm điểm đang chọn trên bản đồ",
		selectionNone: "Chưa chọn điểm nào có tên trên bản đồ.",
		planHeading: "Điểm dừng theo thứ tự",
		planEmpty: "Thêm điểm dừng từ gợi ý hoặc bản đồ theo thứ tự khảo sát.",
		planMissing: (count: string) =>
			`${count} điểm đã lưu không còn trong lớp điểm đang tải nên không hiện.`,
		planFull: (limit: number) => `Đã đủ ${limit} điểm; bỏ bớt trước khi thêm.`,
		stopNumber: "Điểm",
		up: "Lên",
		down: "Xuống",
		remove: "Bỏ",
		route: "Tuyến",
		checkHeading: "Phiếu kiểm tra tại chỗ",
		checkLede:
			"Đánh dấu chỉ khi đã đứng tại điểm. Phiếu ở lại thiết bị này; không có gì được gửi đi.",
		entrance: "Đã thấy lối vào",
		parking: "Đã thấy chỗ dừng hoặc quay xe",
		delivery: "Khung giờ giao hàng ghi tại chỗ",
		deliveryPlaceholder: "Ví dụ: 7–9h các ngày thường",
		notes: "Ghi chú tại chỗ",
		notesPlaceholder: "Biển hiệu, bậc thềm, chỗ đỗ, người liên hệ…",
		rent: "Giá thuê ghi tại chỗ",
		rentPlaceholder: "Chỉ khi chủ nhà cho biết: ví dụ 12 triệu/tháng",
		frontage: "Mặt tiền đo tại chỗ (m)",
		frontagePlaceholder: "Ví dụ: 4,5",
		footfall: "Lưu lượng người qua, đếm tại chỗ",
		photosAdd: "Thêm ảnh tại chỗ",
		photosNote:
			"Ảnh chỉ nằm trong phiên này trên thiết bị. Không tải lên, không vào bản sao chép, không in kèm.",
		photoRemove: "Bỏ ảnh",
		photoRefusalType: "Chỉ nhận tệp ảnh.",
		photoRefusalSize: "Ảnh quá lớn để giữ trên thiết bị này.",
		photoRefusalLimit: "Điểm này đã đủ ảnh.",
		left: (count: string) => `còn thiếu ${count} mục`,
		complete: "đủ mục",
		routeHeading: "Tuyến thực tế hay đường thẳng",
		routeLede:
			"Ghim tự đặt chỉ dùng để đo đường thẳng trên thiết bị. Điểm xuất phát (kể cả GPS trực tiếp khi bạn bật) chỉ được gửi tới dịch vụ định tuyến khi bạn đồng ý.",
		origin: "Điểm xuất phát",
		originGps: (accuracy: string) => `GPS trực tiếp (${accuracy})`,
		originPin: "Ghim thực địa hiện tại",
		originPreset: "Mốc công khai",
		originCentre: "đầu cầu",
		originScan: "điểm quét",
		consent:
			"Tôi đồng ý gửi điểm xuất phát và mã điểm đến tới dịch vụ tính tuyến (WeMap / VIETMAP).",
		consentOff: "Chưa đồng ý thì chỉ xem được khoảng cách thẳng, không gửi gì.",
		straightLine: "Đường thẳng",
		routeOffline:
			"Chưa bật dịch vụ định tuyến trực tuyến. Khoảng cách đường thẳng được tính trên thiết bị, không gửi dữ liệu.",
		routeTarget: "Điểm đến",
		routeTargetNone: "Chọn một điểm dừng để tính tuyến.",
		routeAsk: "Tính tuyến",
		routeBusy: "Đang hỏi dịch vụ tính tuyến…",
		routeLive: "Tuyến thực tế",
		routeEstimate: "Đường thẳng, chưa có tuyến thực tế",
		routeProvider: "Nguồn tuyến",
		routeProviderEstimate: "Ước lượng đường chim bay (không cần khóa)",
		routeEstimateNote:
			"Đây là đường chim bay nét đứt, không phải lộ trình đường phố. Không có vùng 15 phút và không suy thời gian đi.",
		routeError:
			"Dịch vụ tính tuyến không trả lời. Vẫn xem được khoảng cách thẳng và mở chỉ đường Google Maps.",
		routeBlockedConsent: "Chưa đồng ý nên không gửi.",
		routeBlockedOrigin: "Điểm xuất phát nằm ngoài phạm vi thành phố Huế.",
		routeBlockedDestination: "Điểm đến chưa có mã công bố.",
		routeAgain: "Thử lại",
		routeExternal: "Chỉ đường Google Maps (ô tô/xe máy)",
		routeExternalWalk: "Đi bộ Google Maps",
		routeExternalPlace: "Xem điểm trên Google Maps",
		routeNoConsentLine:
			"Chưa tính tuyến: bảng dưới chỉ là khoảng cách thẳng giữa hai điểm.",
		pinHeading: "Ghim thực địa & tinh chỉnh tọa độ",
		pinHint:
			"Kéo ghim trên bản đồ hoặc dùng nút dịch theo mét để căn chính xác vị trí khảo sát thực tế.",
		pinStep: "Bước dịch chuyển",
		pinNorth: (m: number) => `↑ Bắc +${m} m`,
		pinSouth: (m: number) => `↓ Nam −${m} m`,
		pinWest: (m: number) => `← Tây −${m} m`,
		pinEast: (m: number) => `→ Đông +${m} m`,
		pinUndo: "Hoàn tác dịch chuyển",
		pinResetAnchor: "Về tọa độ gốc",
		pinAnchorLabel: "Tọa độ gốc chưa đổi",
		pinCopyAnchor: "Chép tọa độ gốc",
		pinCopyDone: "Đã chép",
		pinCopyFailed: "Không chép được",
		pinOpenMaps: "Mở Google Maps",
		pinDirections: "Chỉ đường Google Maps",
		pinWalk: "Đi bộ Google Maps",
		pinAddStop: "Thêm ghim này vào phiếu thực địa",
		catchmentHeading: "Vùng đi bộ (4,5 km/h)",
		catchmentShow: "Đang hiện",
		catchmentHide: "Đã ẩn",
		catchmentColRing: "Vùng",
		catchmentColCompetitors: "Đối thủ",
		catchmentColSchools: "Trường học",
		catchmentColCompanies: "Cơ sở kinh doanh",
		catchmentColArea: "Diện tích",
		catchmentRow5: "0–5 phút",
		catchmentRow10: "5–10 phút",
		catchmentRow15: "10–15 phút",
		catchmentRowTotal: "≤15 phút (tổng)",
		catchmentBridges: (names: string) => `Qua cầu: ${names}`,
		handoffTitle: "Đã tiếp nhận từ So sánh mặt bằng",
		handoffSummary: (count: string, industry: string, radius: string) =>
			`${count} điểm so sánh · ngành ${industry} · bán kính ${radius}. Dữ liệu chi phí riêng tư không được chuyển qua URL.`,
		handoffDismiss: "Ẩn thông báo",
		recommendSurveyFirst: (slot: string) => `Gợi ý khảo sát ${slot} trước`,
		recommendSelectSite: (slot: string) => `Chọn điểm ${slot}`,
		recoveryTitle: "Khôi phục danh sách điểm từ liên kết So sánh",
		recoverySummary: (count: string, industry: string, radius: string) =>
			`${count} điểm hợp lệ · ngành ${industry} · bán kính ${radius}. Chưa tự tạo phiếu cho đến khi bạn xác nhận.`,
		recoveryRejected: (count: string) =>
			`Đã bỏ qua ${count} tọa độ không hợp lệ hoặc ngoài phạm vi thành phố Huế.`,
		recoveryCreate: (count: string) => `Tạo phiếu từ ${count} điểm`,
		recoveryAddMissing: (count: string) => `Thêm ${count} điểm còn thiếu`,
		recoveryMergeUpgrade: "Hợp nhất / Nâng cấp",
		recoveryKeepExisting: "Giữ phiếu cũ",
		recoveryUpdateContext: "Cập nhật ngữ cảnh",
		recoveryNewSession: "Tạo lượt khảo sát riêng",
		recoveryDuplicate: "Các điểm này đã có trong phiếu",
		recoveryDismiss: "Bỏ qua",
		importFilterWard: "Địa bàn lọc",
		importStopWard: "Vị trí điểm",
		importWardMismatch: "Khác địa bàn lọc",
		importSavedContext: "Phiếu đã lưu",
		importIncomingContext: "Liên kết đang mở",
		importAmbiguousNote:
			"Có nhiều điểm công bố (POI) trùng tọa độ này nên hệ thống không tự hợp nhất hoặc nâng cấp.",
		importStatusExact: "đã có",
		importStatusUpgradePoi: "cập nhật điểm công khai",
		importStatusKeepPoi: "giữ điểm công khai",
		importStatusMissing: "còn thiếu",
		importStatusDistinctPoi: "POI khác mã",
		importStatusConflict: "xung đột ngữ cảnh",
		importStatusAmbiguous: "trùng nhiều POI",
		legacyDupTitle: "Phát hiện bản ghi trùng cũ (ghim tùy chỉnh ↔ POI)",
		legacyDupHint:
			"Các cặp dưới đây nằm gần như trùng vị trí nhưng khác mục. Hệ thống không tự gộp để bảo toàn ghi chú cũ.",
		legacyDupConfirm: "Hợp nhất bản ghi trùng cũ",
		legacyDupDismiss: "Để sau",
		exportCsv: "Tải CSV",
		exportGeoJson: "Tải GeoJSON",
		mapSourceBadge: "Thuộc tính từ bản đồ",
		fieldSourceBadge: "Quan sát tại hiện trường",
		customPinTag: "Ghim tùy chỉnh (chưa có mã OSM)",
		osmIdTag: (id: string) => `Mã OSM: ${id}`,
		checklistHeading: "Danh sách cần kiểm chứng từ So sánh",
		approachDirection: "Hướng tiếp cận & chiều giao thông",
		approachPlaceholder: "Ví dụ: 1 chiều từ cầu Phú Xuân, dễ rẽ phải",
		surveyedAt: "Ngày giờ khảo sát",
		surveyedAtPlaceholder: "Ví dụ: 2026-12-18 09:30",
		surveyedNow: "Ghi giờ hiện tại",
		floodStatus: "Tình trạng ngập ghi nhận tại chỗ",
		routeCustomNote:
			"Ghim tự đặt không có mã POI công bố. Nút này chỉ đo đường thẳng trên thiết bị.",
		summaryHeading: "Tổng hợp cục bộ và hỗ trợ",
		summaryLede:
			"Bản nháp chỉ nằm trên thiết bị này. Sao chép để dán vào biên bản hoặc gửi cho người phụ trách; trang không tự nộp khảo sát hay yêu cầu.",
		summaryEmpty: "Thêm ít nhất một điểm dừng để có bản tổng hợp.",
		summaryCopy: "Sao chép bản nháp",
		summaryCopied: "Đã sao chép.",
		summaryCopyFailed:
			"Trình duyệt chặn sao chép. Chọn toàn bộ văn bản để chép tay.",
		printRecord: "In phiếu thực địa",
		storageBlocked:
			"Bộ nhớ thiết bị không dùng được. Thay đổi chỉ có trong phiên này.",
		supportHeading: "Đầu mối hỗ trợ",
		supportStatus: "Tra cứu yêu cầu hỗ trợ",
		supportStatusNote:
			"Gửi câu hỏi về lối vào, tải trọng hoặc giấy tờ mặt bằng và theo dõi mã.",
		privacyHeading: "Dữ liệu và giới hạn",
		privacyPoints: [
			"Bạn có thể đo đường thẳng tới mọi điểm dừng. Dịch vụ tính tuyến chỉ nhận điểm có mã POI công bố.",
			"Đếm công ty theo bản ghi mẫu đã công bố; dòng chỉ để rà soát không hiển thị và không dùng làm mẫu số.",
			"Ghi chú, giờ giao hàng, giá thuê, mặt tiền và lưu lượng nằm trong bộ nhớ thiết bị, không gửi lên máy chủ.",
			"Ảnh tại chỗ chỉ ở trong phiên này; không tải lên, không vào bản sao chép hay tuyến, không in kèm.",
			"GPS trình duyệt chỉ bật khi bạn bấm Định vị GPS và ở lại trên thiết bị trừ khi bạn chọn làm điểm xuất phát và đồng ý; liên kết Google Maps hoàn toàn không dùng khóa API.",
		],
		poiDenominator: (total: string, named: string) =>
			`Lớp điểm phân tích: ${total} điểm, ${named} điểm có tên.`,
		companyDenominator: (sample: string, _review: string) =>
			`Công ty: ${sample} bản ghi mẫu.`,
		companyLoading: "Chưa tải lớp công ty.",
	},
	en: {
		panelLabel: "Approach and fieldwork sheet",
		mapLabel: "Map of the bridge corridor and fieldwork stops",
		corridorHeading: "Choose a bridge and its two ends",
		corridorLede:
			"The map traces each bridge along road segments with the same name, including approaches.",
		roadsGate:
			"The roads layer is not loaded, so bridges, streets and alleys cannot be read.",
		roadsGateAction: "Load the roads layer",
		poisGate:
			"The point layer is not loaded, so nothing can be counted around the bridge ends.",
		noCorridors: "No road data is available for the listed bridges.",
		missingBridges: (names: string) =>
			`No geometry for: ${names}. These bridges have no matching road-network segment in the OSM road layer (e.g. Bạch Hổ / railway bridge); nothing is measured or inferred.`,
		span: "Straight span",
		spanCounts: (segments: string, vertices: string) =>
			`segments: ${segments} · vertices: ${vertices}`,
		endNorth: "North end",
		endSouth: "South end",
		endRadius: (radius: string) =>
			`Data read within ${radius} of each bridge end`,
		roadHeading: "Streets and alleys in the radius",
		roadName: "Road",
		roadKind: "Class",
		roadDistance: "From the bridge end",
		roadSurface: "Surface",
		noRoads: "No named road inside this radius.",
		unnamed: (count: string) => `Unnamed segments left unlisted: ${count}.`,
		alleyNote:
			"An alley label says nothing about load capacity or whether a truck gets in; that is written on site.",
		poiHeading: "Points around each bridge end",
		poiTotal: "All points",
		poiNamed: "Of which named",
		poiNote:
			"Counts include unnamed places. Only named places appear as suggested stops.",
		candidateHeading: "Suggested stops",
		candidateAdd: "Add",
		candidateAdded: "Added",
		candidateEmpty:
			"No named point inside the two bridge ends yet. Zoom the map and pick one directly.",
		selectionAdd: "Add the point selected on the map",
		selectionNone: "No named point selected on the map.",
		planHeading: "Stops in order",
		planEmpty:
			"Add stops from the suggestions or map in the order you plan to visit.",
		planMissing: (count: string) =>
			`${count} saved stops are not in the loaded point layer and stay hidden.`,
		planFull: (limit: number) =>
			`${limit} stops is the limit; remove one first.`,
		stopNumber: "Stop",
		up: "Up",
		down: "Down",
		remove: "Remove",
		route: "Route",
		checkHeading: "On-site checklist",
		checkLede:
			"Tick only after standing at the point. The sheet stays on this device; nothing is sent.",
		entrance: "Entrance seen",
		parking: "Parking or turning space seen",
		delivery: "Delivery window written on site",
		deliveryPlaceholder: "For example: 7–9h on weekdays",
		notes: "On-site note",
		notesPlaceholder: "Signage, kerb, parking, contact person…",
		rent: "Rent as stated on site",
		rentPlaceholder: "Only if the landlord states it, e.g. VND 12m/month",
		frontage: "Frontage measured on site (m)",
		frontagePlaceholder: "For example: 4.5",
		footfall: "Footfall counted on site",
		photosAdd: "Add on-site photos",
		photosNote:
			"Photos stay in this session on this device. Not uploaded, not copied into the draft, not printed.",
		photoRemove: "Remove photo",
		photoRefusalType: "Only image files are accepted.",
		photoRefusalSize: "That photo is too large to keep on this device.",
		photoRefusalLimit: "This stop already has the maximum number of photos.",
		left: (count: string) => `${count} checks open`,
		complete: "complete",
		routeHeading: "A real route or a straight line",
		routeLede:
			"Custom pins only support on-device straight-line measurements. The starting point (including live GPS when enabled) leaves this device only when you agree.",
		origin: "Starting point",
		originGps: (accuracy: string) => `Live GPS (${accuracy})`,
		originPin: "Current fieldwork pin",
		originPreset: "Public landmark",
		originCentre: "bridge end",
		originScan: "scan point",
		consent:
			"I agree to send the starting point and the destination id to the routing service (WeMap / VIETMAP).",
		consentOff:
			"Without consent you only read a straight distance, and nothing is sent.",
		straightLine: "Straight line",
		routeOffline:
			"Online routing is off. Straight-line distances are calculated on this device. Nothing is sent.",
		routeTarget: "Destination",
		routeTargetNone: "Choose a stop to route to.",
		routeAsk: "Get the route",
		routeBusy: "Asking the routing service…",
		routeLive: "Live route",
		routeEstimate: "Straight line, no live route",
		routeProvider: "Route provider",
		routeProviderEstimate: "Straight-line estimate (key-free)",
		routeEstimateNote:
			"This is a dashed straight line, not a street itinerary. No 15-minute area is drawn and no duration is inferred.",
		routeError:
			"The routing service did not answer. The straight distance and Google Maps deep links still work.",
		routeBlockedConsent: "No consent, so nothing was sent.",
		routeBlockedOrigin: "The starting point is outside the city of Huế.",
		routeBlockedDestination: "The destination has no published id.",
		routeAgain: "Try again",
		routeExternal: "Google Maps Directions (driving)",
		routeExternalWalk: "Google Maps Walking",
		routeExternalPlace: "View stop in Google Maps",
		routeNoConsentLine:
			"No route was requested: the table below is only the straight distance between two points.",
		pinHeading: "Fieldwork pin & coordinate fine-tune",
		pinHint:
			"Drag the pin on the map or use the metre nudge controls to lock in the exact survey spot.",
		pinStep: "Nudge step",
		pinNorth: (m: number) => `↑ N +${m} m`,
		pinSouth: (m: number) => `↓ S −${m} m`,
		pinWest: (m: number) => `← W −${m} m`,
		pinEast: (m: number) => `→ E +${m} m`,
		pinUndo: "Undo nudge",
		pinResetAnchor: "Reset to anchor",
		pinAnchorLabel: "Original anchor (unchanged)",
		pinCopyAnchor: "Copy anchor",
		pinCopyDone: "Copied",
		pinCopyFailed: "Copy failed",
		pinOpenMaps: "Open in Google Maps",
		pinDirections: "Google Maps Directions",
		pinWalk: "Walking Directions",
		pinAddStop: "Add this pin to fieldwork sheet",
		catchmentHeading: "Walking catchment (4.5 km/h)",
		catchmentShow: "Shown",
		catchmentHide: "Hidden",
		catchmentColRing: "Ring",
		catchmentColCompetitors: "Competitors",
		catchmentColSchools: "Schools",
		catchmentColCompanies: "Business sites",
		catchmentColArea: "Area",
		catchmentRow5: "0–5 min",
		catchmentRow10: "5–10 min",
		catchmentRow15: "10–15 min",
		catchmentRowTotal: "≤15 min (total)",
		catchmentBridges: (names: string) => `Bridges crossed: ${names}`,
		handoffTitle: "Received from Site Comparison",
		handoffSummary: (count: string, industry: string, radius: string) =>
			`${count} comparison sites · ${industry} · ${radius} radius. Private financial figures are never passed in the URL.`,
		handoffDismiss: "Dismiss",
		recommendSurveyFirst: (slot: string) => `Suggested: survey ${slot} first`,
		recommendSelectSite: (slot: string) => `Select site ${slot}`,
		recoveryTitle: "Recover sites from Comparison link",
		recoverySummary: (count: string, industry: string, radius: string) =>
			`${count} valid sites · ${industry} · ${radius} radius. Nothing is added until you confirm.`,
		recoveryRejected: (count: string) =>
			`Skipped ${count} invalid or out-of-Huế coordinates.`,
		recoveryCreate: (count: string) => `Create sheet from ${count} sites`,
		recoveryAddMissing: (count: string) => `Add ${count} missing`,
		recoveryMergeUpgrade: "Merge / Upgrade",
		recoveryKeepExisting: "Keep existing sheet",
		recoveryUpdateContext: "Update context",
		recoveryNewSession: "Start separate session",
		recoveryDuplicate: "These sites are already in the sheet",
		recoveryDismiss: "Dismiss",
		importFilterWard: "Filter area",
		importStopWard: "Stop location",
		importWardMismatch: "Outside filter area",
		importSavedContext: "Saved sheet",
		importIncomingContext: "Incoming link",
		importAmbiguousNote:
			"Multiple published POIs share this coordinate, so nothing is auto-merged or upgraded.",
		importStatusExact: "already saved",
		importStatusUpgradePoi: "upgrade to POI",
		importStatusKeepPoi: "keep POI ID",
		importStatusMissing: "missing",
		importStatusDistinctPoi: "distinct POI ID",
		importStatusConflict: "context conflict",
		importStatusAmbiguous: "ambiguous POIs",
		legacyDupTitle: "Legacy duplicate stops detected (custom pin ↔ POI)",
		legacyDupHint:
			"These pairs sit at nearly the same location with different entries. Nothing is auto-merged so saved notes stay intact.",
		legacyDupConfirm: "Merge legacy duplicates",
		legacyDupDismiss: "Later",
		exportCsv: "Download CSV",
		exportGeoJson: "Download GeoJSON",
		mapSourceBadge: "Map attributes",
		fieldSourceBadge: "On-site field observations",
		customPinTag: "Custom pin (no OSM ID)",
		osmIdTag: (id: string) => `OSM ID: ${id}`,
		checklistHeading: "Verification checklist from Compare",
		approachDirection: "Approach direction & traffic flow",
		approachPlaceholder:
			"For example: one-way from Phú Xuân Bridge, easy right turn",
		surveyedAt: "Survey date & time",
		surveyedAtPlaceholder: "For example: 2026-12-18 09:30",
		surveyedNow: "Stamp now",
		floodStatus: "On-site flood status",
		routeCustomNote:
			"Custom pins have no published POI ID. This button only measures a straight line on this device.",
		summaryHeading: "Local summary and support",
		summaryLede:
			"The draft lives on this device only. Copy it into a report or send it to the person in charge; the page never submits a survey or a request by itself.",
		summaryEmpty: "Add at least one stop to get a summary.",
		summaryCopy: "Copy the draft",
		summaryCopied: "Copied.",
		summaryCopyFailed:
			"The browser blocked copying. Select the text to copy by hand.",
		printRecord: "Print the field record",
		storageBlocked:
			"Device storage is unavailable. Changes last for this session only.",
		supportHeading: "Support contacts",
		supportStatus: "Check a support request",
		supportStatusNote:
			"Ask about entrances, load capacity or premises paperwork, and follow the reference.",
		privacyHeading: "Data and its limits",
		privacyPoints: [
			"You can measure a straight line to any stop. Online routes require a published POI ID.",
			"Company counts use published sample records; review-only rows stay hidden and are never a denominator.",
			"Notes, delivery windows, rent, frontage and footfall live in device memory and are not uploaded.",
			"On-site photos stay in this session; they are not uploaded, copied into the draft or route, or printed.",
			"Browser GPS activates only when you click Live GPS and stays on-device unless selected as a consented route origin; Google Maps links are key-free URLs only.",
		],
		poiDenominator: (total: string, named: string) =>
			`Analysis point layer: total ${total}, named ${named}.`,
		companyDenominator: (sample: string, review: string) =>
			`Companies: sample records ${sample}, review-only rows hidden ${review}.`,
		companyLoading: "The company layer is not loaded.",
	},
} as const;

/** A photo held for this tab only: a local object URL and its file name. */
type LocalPhoto = { id: string; url: string; name: string };

/** Letters the parent draws for the shared scan centres, in order. */
const letters = ["A", "B", "C"] as const;
const nudgeSteps = [5, 10, 25] as const;
const defaultFieldPin: Coordinates = { lon: 107.5886, lat: 16.469 };

type ActiveAnchor = {
	kind: "center" | "stop" | "pin" | "corridor";
	id: string;
	slot?: string;
	label: string;
	coordinates: Coordinates;
};

function nudgePointWgs84(
	point: Coordinates,
	northMeters: number,
	eastMeters: number,
): Coordinates {
	const [lon, lat] = nudgeWgs84(point.lon, point.lat, northMeters, eastMeters);
	return { lon, lat };
}

type OriginOption =
	| { key: string; label: string; kind: "preset"; id: string }
	| { key: string; label: string; kind: "point"; lon: number; lat: number };

function routeProviderLabel(
	provider: string,
	estimate: boolean,
	estimateLabel: string,
): string {
	if (estimate || provider === "straight-line") return estimateLabel;
	const lower = provider.toLowerCase();
	if (lower.includes("vietmap")) return "VIETMAP";
	if (lower.includes("wemap")) return "WeMap";
	return provider;
}

function downloadTextFile(
	filename: string,
	content: string,
	mimeType: string,
): void {
	if (typeof document === "undefined") return;
	const blob = new Blob([content], { type: mimeType });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	URL.revokeObjectURL(url);
}

function formatWardList(
	codes: readonly string[],
	names: Map<string, string>,
): string {
	return codes
		.map((code) => {
			const label = names.get(code);
			return label ? `${label} (${code})` : code;
		})
		.join(", ");
}

function importItemStatusText(
	item: FieldworkImportItem,
	t: (typeof copy)[Locale],
): string {
	if (item.reason === "ambiguous-coords") return t.importStatusAmbiguous;
	if (item.reason === "distinct-poi-same-coords") {
		return t.importStatusDistinctPoi;
	}
	if (item.status === "exact") return t.importStatusExact;
	if (item.status === "upgradeable") {
		return item.reason === "poi-to-custom"
			? t.importStatusKeepPoi
			: t.importStatusUpgradePoi;
	}
	if (item.status === "conflict") return t.importStatusConflict;
	return t.importStatusMissing;
}

const BUILT_IN_FIELDWORK_CASES: readonly HueDemoCase<FieldworkDemoState>[] =
	(() => {
		const parsed = parseDemoCaseJson(
			JSON.stringify(fieldworkCasesBundle),
			"fieldwork",
			validateFieldworkDemoState,
		);
		return parsed.ok ? parsed.cases : [];
	})();

export function Fieldwork({
	locale,
	onlineBasemap,
	onlineRouting = false,
	data,
	scope,
	update,
	loadRoads,
	reportNextAction,
}: StudyProps) {
	const t = copy[locale];
	const vi = locale === "vi";
	const headingId = useId();
	const [bridgeName, setBridgeName] = useState<string | null>(null);
	const [selection, setSelection] = useState<Selection | null>(null);
	const [stops, setStops] = useState<FieldStop[]>([]);
	const [compareHandoff, setCompareHandoff] =
		useState<CompareFieldworkHandoff | null>(null);
	const [pendingHandoff, setPendingHandoff] =
		useState<CompareFieldworkHandoff | null>(null);
	const [urlRecoverySearch, setUrlRecoverySearch] = useState<string | null>(
		null,
	);
	const [legacyBannerDismissed, setLegacyBannerDismissed] = useState(false);
	const [storageBlocked, setStorageBlocked] = useState(false);
	const [originKey, setOriginKey] = useState("preset:truong-tien");
	const [consent, setConsent] = useState(false);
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
	const researchScopeKey = buildScopeKey({
		industry: scope.industry,
		radiusKm: scope.radiusKm,
		wardCodes: scope.wards,
		centerIds: scope.centers.map(
			(center) => `${center.lon.toFixed(6)},${center.lat.toFixed(6)}`,
		),
		datasetVersion: data.version ?? "unknown",
	});
	const flowState = useResearchFlowState({
		scopeKey: researchScopeKey,
		brief: null,
		consent: researchConsent,
		storage: typeof window === "undefined" ? null : window.localStorage,
	});
	const researchObservations = flowState.state.observations;
	const [target, setTarget] = useState<string | null>(null);
	const [outcome, setOutcome] = useState<{
		stopId: string;
		result: FieldRouteOutcome;
	} | null>(null);
	const [busy, setBusy] = useState(false);
	const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
	const [pinCopyStatus, setPinCopyStatus] = useState<string>("");
	const [loaded, setLoaded] = useState(false);
	const [editedSite, setEditedSite] = useState<string | null>(null);
	const planDirtyRef = useRef(false);
	const commitStops = (
		updater: FieldStop[] | ((current: FieldStop[]) => FieldStop[]),
	) => {
		planDirtyRef.current = true;
		setStops(updater);
	};
	const [gps, setGps] = useState<GpsState>({ status: "idle" });
	const [activeAnchor, setActiveAnchor] = useState<ActiveAnchor>(() => {
		const initial = scope.centers[0] ?? defaultFieldPin;
		return {
			kind: "center",
			id: "center:0",
			slot: scope.centers[0] ? "A" : undefined,
			label: scope.centers[0]
				? locale === "vi"
					? "Điểm A"
					: "Site A"
				: locale === "vi"
					? "Ghim thực địa"
					: "Field pin",
			coordinates: initial,
		};
	});
	const mapPoiIds = useMemo(() => {
		const ids: string[] = [];
		for (const feature of data.pois?.features ?? []) {
			const id = feature.properties?.id;
			if (typeof id === "string" && id.trim()) ids.push(id.trim());
		}
		return ids;
	}, [data.pois?.features]);
	const nearbyPois = useMemo(() => {
		if (!activeAnchor.coordinates || !data.pois?.features?.length) return [];
		const rows: { id: string; name: string; distanceM: number }[] = [];
		for (const feature of data.pois.features) {
			if (!matchesIndustry(feature, scope.industry)) continue;
			const coords = coordinatesOf(feature);
			if (!coords) continue;
			const distKm = distanceKm(activeAnchor.coordinates, coords);
			if (distKm > scope.radiusKm) continue;
			const props = feature.properties;
			const id = typeof props?.id === "string" ? props.id.trim() : "";
			const name = typeof props?.name === "string" ? props.name.trim() : "";
			if (!id || !name) continue;
			rows.push({ id, name, distanceM: Math.round(distKm * 1000) });
		}
		rows.sort((a, b) => a.distanceM - b.distanceM);
		return rows;
	}, [
		activeAnchor.coordinates,
		data.pois?.features,
		scope.industry,
		scope.radiusKm,
	]);
	const researchSiteId = `${activeAnchor.coordinates.lon.toFixed(6)},${activeAnchor.coordinates.lat.toFixed(6)}`;
	const samplePlan = useMemo(
		() => createDefaultSamplePlan([researchSiteId], 5),
		[researchSiteId],
	);
	const returnToCompareHref = fieldworkReturnHref(
		scope,
		typeof window === "undefined" ? null : window.location.search,
	);
	useEffect(() => {
		if (
			!reportNextAction ||
			new URLSearchParams(window.location.search).get("from") !== "compare"
		)
			return;
		reportNextAction({ href: returnToCompareHref });
		return () => reportNextAction(null);
	}, [reportNextAction, returnToCompareHref]);
	const [workingPoint, setWorkingPoint] = useState<Coordinates>(
		() => scope.centers[0] ?? defaultFieldPin,
	);
	const [nudgeHistory, setNudgeHistory] = useState<Coordinates[]>([]);
	const [mapFocus, setMapFocus] = useState<Coordinates | null>(
		() => scope.centers[0] ?? null,
	);
	const [nudgeStep, setNudgeStep] = useState<(typeof nudgeSteps)[number]>(10);
	const skipNextOriginResetRef = useRef(false);
	const recordRef = useRef<HTMLDivElement>(null);
	const printRecord = usePrintDetails(recordRef);
	const [photos, setPhotos] = useState<Record<string, LocalPhoto[]>>({});
	const [photoRefusal, setPhotoRefusal] = useState<{
		stop: string;
		reason: FieldPhotoRefusal;
	} | null>(null);
	/** Object URLs this tab holds; they are revoked individually and on unmount. */
	const photoUrls = useRef<string[]>([]);
	const clientRef = useRef<ReturnType<typeof createHueRouteClient> | null>(
		null,
	);

	useEffect(
		() => () => {
			for (const url of photoUrls.current) URL.revokeObjectURL(url);
			photoUrls.current = [];
		},
		[],
	);

	const corridors = useMemo(() => fieldCorridors(data), [data]);
	const missingBridges = useMemo(() => corridorsMissing(data), [data]);
	const corridor = corridorNamed(corridors, bridgeName);
	const roadsLoaded = Boolean(data.roads?.features?.length);
	const catchment = useMemo(
		() => computeFieldworkCatchment(data, workingPoint, scope.industry),
		[data, workingPoint, scope.industry],
	);
	const [showCatchment, setShowCatchment] = useState(true);
	const [demoRevision, setDemoRevision] = useState(0);

	const roleCounts = useMemo(() => {
		let named = 0;
		for (const feature of data.pois?.features ?? [])
			if (pointProperties(feature).name) named += 1;
		let sample = 0;
		let review = 0;
		for (const feature of data.companies?.features ?? []) {
			const props = pointProperties(feature);
			if (props.sample) sample += 1;
			else review += 1;
		}
		return {
			poiTotal: data.pois?.features?.length ?? 0,
			poiNamed: named,
			companySample: sample,
			companyReview: review,
		};
	}, [data]);

	const plan = useMemo(() => resolveFieldPlan(data, stops), [data, stops]);
	const wardNameMap = useMemo(() => wardNames(data), [data]);
	const planIds = useMemo(
		() => new Set(plan.rows.map((row) => row.id)),
		[plan.rows],
	);
	const urlRecovery = useMemo(
		() =>
			urlRecoverySearch
				? parseCompareUrlFallback(urlRecoverySearch, data)
				: null,
		[urlRecoverySearch, data],
	);
	const recoveredUrl = useRef<string | null>(null);
	// The fieldwork URL allows C; the map serializer intentionally stops at B.
	useEffect(() => {
		if (
			recoveredUrl.current !== urlRecoverySearch &&
			urlRecovery?.sites.length === 3 &&
			scope.centers.length === 2 &&
			scope.centers.every(
				(point, i) =>
					point.lon === urlRecovery.sites[i].coordinates.lon &&
					point.lat === urlRecovery.sites[i].coordinates.lat,
			)
		) {
			recoveredUrl.current = urlRecoverySearch;
			update({ centers: urlRecovery.sites.map((site) => site.coordinates) });
		}
	}, [urlRecovery, urlRecoverySearch, scope.centers, update]);
	const activeImportSource: "handoff" | "url" | null = pendingHandoff
		? "handoff"
		: urlRecovery && urlRecovery.sites.length > 0
			? "url"
			: null;
	const activeIncomingHandoff = useMemo<CompareFieldworkHandoff | null>(() => {
		if (pendingHandoff) return pendingHandoff;
		if (urlRecovery && urlRecovery.sites.length > 0) {
			return urlFallbackToHandoff(urlRecovery, defaultSiteChecklist(locale));
		}
		return null;
	}, [pendingHandoff, urlRecovery, locale]);
	const importPreview = useMemo(
		() =>
			activeIncomingHandoff
				? resolveFieldworkImportPreview(stops, activeIncomingHandoff, data)
				: null,
		[stops, activeIncomingHandoff, data],
	);
	const legacyDuplicateGroups = useMemo(
		() =>
			loaded && !legacyBannerDismissed
				? detectLegacyDuplicateStops(stops, data)
				: [],
		[loaded, legacyBannerDismissed, stops, data],
	);
	const candidates = useMemo(
		() => (corridor ? stopCandidates(data, corridor) : []),
		[data, corridor],
	);

	const localeRef = useRef(locale);
	localeRef.current = locale;

	// Read once with zero localStorage mutations. Neither a URL preview nor a
	// pending Compare handoff ever overwrites saved stops until the user
	// explicitly confirms an action.
	useEffect(() => {
		if (readActiveMasterDemoCase()) {
			setLoaded(true);
			return;
		}
		let initialStops: FieldStop[] = [];
		try {
			initialStops = readFieldPlan(localStorage.getItem(fieldPlanKey));
			setStorageBlocked(false);
		} catch {
			setStorageBlocked(true);
		}
		const pending = readFieldworkHandoff();
		if (pending) {
			setPendingHandoff(pending);
			const firstSite = pending.sites[0];
			if (firstSite) {
				const firstId =
					firstSite.poiId ||
					customStopId(firstSite.slot, firstSite.coordinates);
				const firstLabel =
					firstSite.name ||
					(localeRef.current === "vi"
						? `Điểm ${firstSite.slot}`
						: `Site ${firstSite.slot}`);
				setActiveAnchor({
					kind: "stop",
					id: firstId,
					slot: firstSite.slot,
					label: firstLabel,
					coordinates: firstSite.coordinates,
				});
				setWorkingPoint(firstSite.coordinates);
				setMapFocus(firstSite.coordinates);
				setNudgeHistory([]);
			}
		}
		if (typeof window !== "undefined" && window.location.search) {
			setUrlRecoverySearch(window.location.search);
		}
		setStops(initialStops);
		setLoaded(true);
	}, []);
	useEffect(() => {
		if (!loaded || !planDirtyRef.current) return;
		planDirtyRef.current = false;
		try {
			if (stops.length)
				localStorage.setItem(fieldPlanKey, writeFieldPlan(stops));
			else localStorage.removeItem(fieldPlanKey);
			setStorageBlocked(false);
		} catch {
			setStorageBlocked(true);
		}
	}, [stops, loaded]);
	useEffect(() => () => clientRef.current?.clear(), []);

	const origins = useMemo<OriginOption[]>(() => {
		const liveGps: OriginOption[] =
			gps.status === "active" && gps.coords
				? [
						{
							key: "gps:live",
							label: t.originGps(`±${Math.round(gps.accuracyMeters ?? 0)} m`),
							kind: "point",
							lon: gps.coords[1],
							lat: gps.coords[0],
						},
					]
				: [];
		const pinOption: OriginOption = {
			key: "pin:field",
			label: t.originPin,
			kind: "point",
			lon: workingPoint.lon,
			lat: workingPoint.lat,
		};
		const presets: OriginOption[] = hueRoutePresets.map((preset) => ({
			key: `preset:${preset.id}`,
			label: `${t.originPreset} · ${preset.name[locale]}`,
			kind: "preset",
			id: preset.id,
		}));
		const centres: OriginOption[] = scope.centers
			.slice(0, letters.length)
			.map((center, index) => ({
				key: `center:${index}`,
				label: `${letters[index]} · ${
					corridor && index < 2 ? t.originCentre : t.originScan
				}`,
				kind: "point",
				lon: center.lon,
				lat: center.lat,
			}));
		return [...liveGps, pinOption, ...presets, ...centres];
	}, [locale, scope.centers, corridor, t, gps, workingPoint]);

	const origin =
		origins.find((option) => option.key === originKey) ??
		origins.find((option) => option.key === "preset:truong-tien") ??
		origins[0];
	const activeOriginKey = origin?.key ?? null;
	useEffect(() => {
		if (activeOriginKey) setOriginKey(activeOriginKey);
		if (skipNextOriginResetRef.current) {
			skipNextOriginResetRef.current = false;
			return;
		}
		clientRef.current?.clear();
		setConsent(false);
		setOutcome(null);
		setTarget(null);
	}, [activeOriginKey]);
	const activeRoute =
		outcome?.stopId === target && outcome.result.status === "ready"
			? outcome.result.route
			: null;
	const routeSummary = useMemo(() => {
		if (!activeRoute) return null;
		return formatHueRouteSummary(activeRoute, locale);
	}, [activeRoute, locale]);
	const photoCounts = useMemo(() => {
		const counts: Record<string, number> = {};
		for (const [id, list] of Object.entries(photos))
			if (list.length) counts[id] = list.length;
		return counts;
	}, [photos]);
	const summary = useMemo(
		() =>
			fieldPlanSummary(
				plan.rows,
				{
					bridge: corridor?.name ?? null,
					spanKm: corridor?.spanKm ?? null,
					route: routeSummary,
					photos: photoCounts,
				},
				locale,
			),
		[plan.rows, corridor, routeSummary, locale, photoCounts],
	);

	const selectAnchor = (
		next: ActiveAnchor,
		options?: { stopId?: string | null; pan?: boolean },
	) => {
		setActiveAnchor(next);
		setWorkingPoint(next.coordinates);
		setNudgeHistory([]);
		setPinCopyStatus("");
		if (options?.stopId !== undefined) {
			setTarget(options.stopId);
		}
		if (options?.pan !== false) {
			setMapFocus(next.coordinates);
		}
		if (activeOriginKey === "pin:field") {
			clientRef.current?.clear();
			setOutcome(null);
		}
	};

	const chooseBridge = (next: FieldCorridor) => {
		setBridgeName(next.name);
		setCopied("idle");
		selectAnchor(
			{
				kind: "corridor",
				id: `corridor:${next.name}`,
				label: next.name,
				coordinates: next.midpoint,
			},
			{ pan: true },
		);
		// Only the two ends are this page's survey centres. The 250 m scan radius
		// stays on this page: writing it into the shared scope would silently
		// shrink the radius Customers, Sites and the map were working in.
		update({ centers: corridorCentres(next) });
	};

	const loadExamples = () => {
		setBridgeName(null);
		selectAnchor(
			{
				kind: "center",
				id: "center:0",
				slot: "A",
				label: vi ? "Điểm A" : "Site A",
				coordinates: demoCenters[0],
			},
			{ pan: true },
		);
		update({ centers: demoCenters, radiusKm: 0.5 });
		commitStops((current) => {
			let next = current;
			for (let i = 0; i < demoCenters.length; i += 1) {
				const coords = demoCenters[i];
				const slot = letters[i] ?? "A";
				const exact = resolveExactPoiAtCoord(data, coords);
				if (exact.match && !exact.ambiguous) {
					const feature = data.pois?.features?.find(
						(candidate) => pointProperties(candidate).id === exact.match?.id,
					);
					if (feature) {
						next = addFieldStop(next, { dataset: "pois", feature });
						continue;
					}
				}
				const alreadyExists = next.some((stop) => {
					const stopCoords = stop.mapAttributes?.coordinates;
					if (!stopCoords) return false;
					return (
						Math.abs(stopCoords.lon - coords.lon) <= 1e-6 &&
						Math.abs(stopCoords.lat - coords.lat) <= 1e-6
					);
				});
				if (alreadyExists) continue;
				next = addCustomFieldStop(
					next,
					{
						slot,
						poiId: null,
						name: vi ? `Điểm mẫu ${slot}` : `Example site ${slot}`,
						coordinates: coords,
					},
					{ industry: scope.industry, radiusKm: 0.5 },
				);
			}
			return next;
		});
	};

	const addSelection = () => {
		if (!selection) return;
		const next = addFieldStop(stops, selection);
		if (next.length === stops.length) return;
		commitStops(next);
		setSelection(null);
	};

	const addCurrentPinStop = () => {
		const isOffset =
			distanceKm(workingPoint, activeAnchor.coordinates) > 0.0005 ||
			Math.abs(workingPoint.lat - activeAnchor.coordinates.lat) > 1e-6 ||
			Math.abs(workingPoint.lon - activeAnchor.coordinates.lon) > 1e-6;
		if (!isOffset) {
			const exactCheck = resolveExactPoiAtCoord(data, workingPoint);
			if (exactCheck.match && !exactCheck.ambiguous) {
				const feature = data.pois?.features?.find(
					(candidate) => pointProperties(candidate).id === exactCheck.match?.id,
				);
				if (feature) {
					commitStops((current) =>
						addFieldStop(current, { dataset: "pois", feature }),
					);
					return;
				}
			}
		}
		const sourceHandoff = activeIncomingHandoff ?? compareHandoff;
		const matchingSite = sourceHandoff?.sites.find(
			(site) =>
				Math.abs(site.coordinates.lon - workingPoint.lon) <= 1e-6 &&
				Math.abs(site.coordinates.lat - workingPoint.lat) <= 1e-6,
		);
		commitStops((current) =>
			addCustomFieldStop(
				current,
				{
					slot: matchingSite?.slot,
					poiId: null,
					name: vi
						? `Ghim thực địa (${formatPointDD(workingPoint)})`
						: `Field pin (${formatPointDD(workingPoint)})`,
					coordinates: workingPoint,
				},
				{ industry: scope.industry, radiusKm: scope.radiusKm },
			),
		);
	};

	const remapStopState = (idMap: Record<string, string>) => {
		if (!Object.keys(idMap).length) return;
		setTarget((prev) => (prev && idMap[prev] ? idMap[prev] : prev));
		setOutcome((prev) =>
			prev && idMap[prev.stopId]
				? { stopId: idMap[prev.stopId], result: prev.result }
				: prev,
		);
		setActiveAnchor((prev) =>
			idMap[prev.id] ? { ...prev, id: idMap[prev.id] } : prev,
		);
		setPhotos((prev) => {
			let changed = false;
			const next: Record<string, LocalPhoto[]> = {};
			for (const [key, list] of Object.entries(prev)) {
				const mappedKey = idMap[key] ?? key;
				if (mappedKey !== key) changed = true;
				next[mappedKey] = next[mappedKey]
					? [...next[mappedKey], ...list]
					: list;
			}
			return changed ? next : prev;
		});
	};

	const handleSelectMapAnchor = (anchor: FieldAnchorSelection) => {
		selectAnchor(
			{
				kind: anchor.kind === "center" ? "center" : "stop",
				id: anchor.id,
				slot: anchor.slot,
				label: anchor.label,
				coordinates: anchor.coordinates,
			},
			{ stopId: anchor.stopId ?? null, pan: false },
		);
	};

	const dismissImport = () => {
		if (activeImportSource === "handoff") {
			clearFieldworkHandoff();
			setPendingHandoff(null);
		}
		setUrlRecoverySearch(null);
	};

	const applyImport = (
		mode: FieldworkImportMode,
		options?: FieldworkImportApplyOptions,
	) => {
		if (!importPreview) return;
		const applied = applyFieldworkImport(stops, importPreview, mode, options);
		if (mode === "new-session") {
			if (applied.archivedStops?.length) {
				archiveFieldworkSession(applied.archivedStops);
			}
			for (const url of photoUrls.current) URL.revokeObjectURL(url);
			photoUrls.current = [];
			setPhotos({});
			setTarget(null);
			setOutcome(null);
		} else {
			remapStopState(applied.idMap);
		}
		const didMutate =
			mode !== "keep-existing" ||
			(Boolean(options?.addMissing) && applied.addedCount > 0);
		if (didMutate) {
			commitStops(applied.stops);
		}
		const remappedHandoff: CompareFieldworkHandoff = {
			...importPreview.handoff,
			...(applied.preferredSiteId
				? { preferredSiteId: applied.preferredSiteId }
				: {}),
			...(applied.preferredSlot
				? { preferredSlot: applied.preferredSlot }
				: {}),
		};
		if (mode !== "keep-existing" || options?.addMissing) {
			setCompareHandoff(remappedHandoff);
			const focusSite =
				remappedHandoff.sites.find(
					(site) => site.slot === remappedHandoff.preferredSlot,
				) ?? remappedHandoff.sites[0];
			if (focusSite) {
				const rawFocusId =
					focusSite.poiId ??
					customStopId(focusSite.slot, focusSite.coordinates);
				const focusId =
					applied.idMap[rawFocusId] ??
					(applied.preferredSlot === focusSite.slot
						? applied.preferredSiteId
						: undefined) ??
					applied.stops.find(
						(stop) =>
							stop.id === rawFocusId ||
							(stop.mapAttributes?.slot === focusSite.slot &&
								Math.abs(
									stop.mapAttributes.coordinates.lon -
										focusSite.coordinates.lon,
								) <= 1e-6 &&
								Math.abs(
									stop.mapAttributes.coordinates.lat -
										focusSite.coordinates.lat,
								) <= 1e-6),
					)?.id ??
					rawFocusId;
				const focusLabel =
					focusSite.name ||
					(vi ? `Điểm ${focusSite.slot}` : `Site ${focusSite.slot}`);
				selectAnchor(
					{
						kind: "stop",
						id: focusId,
						slot: focusSite.slot,
						label: focusLabel,
						coordinates: focusSite.coordinates,
					},
					{ pan: true },
				);
			}
			if (
				mode === "new-session" ||
				mode === "update-context" ||
				(stops.length === 0 && mode === "merge-and-upgrade")
			) {
				update({
					centers: remappedHandoff.sites.map((site) => site.coordinates),
					industry: remappedHandoff.industry,
					radiusKm: remappedHandoff.radiusKm,
				});
			}
		}
		dismissImport();
	};

	const confirmMergeLegacyDuplicates = () => {
		if (!legacyDuplicateGroups.length) return;
		const merged = mergeLegacyDuplicateStops(stops, legacyDuplicateGroups);
		remapStopState(merged.idMap);
		setCompareHandoff((current) => {
			if (!current?.preferredSiteId) return current;
			const nextPreferredId = merged.idMap[current.preferredSiteId];
			if (!nextPreferredId || nextPreferredId === current.preferredSiteId) {
				return current;
			}
			return { ...current, preferredSiteId: nextPreferredId };
		});
		commitStops(merged.stops);
	};

	const usesRoutingService = (row: FieldPlanRow) =>
		onlineRouting && consent && !row.isCustom;
	const askRoute = async (stopId: string, originOverride?: FieldOrigin) => {
		const row = plan.rows.find((candidate) => candidate.id === stopId);
		if (!row || !canRouteStop(row)) return;
		setTarget(stopId);
		const resolvedOrigin: FieldOrigin | null =
			originOverride ??
			(origin
				? origin.kind === "preset"
					? { kind: "preset" as const, id: origin.id }
					: {
							kind: "point" as const,
							coordinates: { lon: origin.lon, lat: origin.lat },
						}
				: null);
		const input = {
			destination: {
				id: row.id,
				coordinates: row.coordinates,
				isCustom: row.isCustom,
			},
			origin: resolvedOrigin,
			consent,
		};
		if (!usesRoutingService(row)) {
			setOutcome({ stopId, result: fieldRouteOffline(input) });
			return;
		}
		setBusy(true);
		clientRef.current ??= createHueRouteClient();
		const result = await requestFieldRoute(clientRef.current, input);
		setBusy(false);
		setOutcome({ stopId, result });
	};

	const handleUseGpsAsOrigin = (coords: Coordinates) => {
		const destinationId = target ?? plan.rows[0]?.id ?? null;
		const canRouteNow = Boolean(destinationId && (consent || !onlineRouting));
		if (canRouteNow && activeOriginKey !== "gps:live") {
			skipNextOriginResetRef.current = true;
		}
		setOriginKey("gps:live");
		if (destinationId && canRouteNow) {
			void askRoute(destinationId, { kind: "point", coordinates: coords });
		}
	};

	const handleWorkingPointChange = (next: Coordinates) => {
		setNudgeHistory((history) => [...history, workingPoint]);
		setWorkingPoint(next);
		setPinCopyStatus("");
		if (activeOriginKey === "pin:field") {
			clientRef.current?.clear();
			setOutcome(null);
		}
	};

	const handleUndoNudge = () => {
		setNudgeHistory((history) => {
			if (!history.length) return history;
			const previous = history[history.length - 1];
			if (previous) setWorkingPoint(previous);
			return history.slice(0, -1);
		});
		setPinCopyStatus("");
		if (activeOriginKey === "pin:field") {
			clientRef.current?.clear();
			setOutcome(null);
		}
	};

	const handleResetToAnchor = () => {
		setWorkingPoint(activeAnchor.coordinates);
		setNudgeHistory([]);
		setPinCopyStatus("");
		if (activeOriginKey === "pin:field") {
			clientRef.current?.clear();
			setOutcome(null);
		}
	};

	const copyPinText = async (value: string, label: string) => {
		if (!navigator.clipboard?.writeText) {
			setPinCopyStatus(t.pinCopyFailed);
			return;
		}
		try {
			await navigator.clipboard.writeText(value);
			setPinCopyStatus(`${t.pinCopyDone} (${label})`);
		} catch {
			setPinCopyStatus(t.pinCopyFailed);
		}
	};

	const addPhotos = (stop: string, files: FileList | null) => {
		if (!files?.length) return;
		const next = [...(photos[stop] ?? [])];
		let refusal: FieldPhotoRefusal | null = null;
		for (const file of Array.from(files)) {
			const accepted = acceptFieldPhoto(file, next.length);
			if (!accepted.ok) {
				refusal ??= accepted.reason;
				continue;
			}
			const url = URL.createObjectURL(file);
			photoUrls.current.push(url);
			next.push({ id: url, url, name: file.name.slice(0, 80) });
		}
		setPhotos((all) => ({ ...all, [stop]: next }));
		setPhotoRefusal(refusal ? { stop, reason: refusal } : null);
	};

	const removePhoto = (stop: string, id: string) => {
		const list = photos[stop] ?? [];
		const photo = list.find((entry) => entry.id === id);
		if (photo) {
			URL.revokeObjectURL(photo.url);
			photoUrls.current = photoUrls.current.filter((url) => url !== photo.url);
		}
		setPhotos((all) => ({
			...all,
			[stop]: list.filter((entry) => entry.id !== id),
		}));
		setPhotoRefusal(null);
	};

	const copySummary = async () => {
		if (!summary) return;
		try {
			await navigator.clipboard.writeText(summary);
			setCopied("done");
		} catch {
			setCopied("failed");
		}
	};

	const routeFor = outcome && outcome.stopId === target ? outcome.result : null;
	const routeRow = routeFor
		? (plan.rows.find((row) => row.id === target) ?? null)
		: null;
	/*
	 * The rings on this page are the 250 m the bridge ends were counted in, so a
	 * chosen corridor draws its own radius and leaves the shared one untouched.
	 */
	const mapRadiusKm = corridor ? fieldworkScanKm : scope.radiusKm;
	const isOffsetFromAnchor =
		distanceKm(workingPoint, activeAnchor.coordinates) > 0.0005 ||
		Math.abs(workingPoint.lat - activeAnchor.coordinates.lat) > 1e-6 ||
		Math.abs(workingPoint.lon - activeAnchor.coordinates.lon) > 1e-6;
	const recommendedSource = importPreview?.handoff ?? compareHandoff;
	const recommendedSite = useMemo(() => {
		if (
			!recommendedSource ||
			(!recommendedSource.preferredSlot && !recommendedSource.preferredSiteId)
		) {
			return null;
		}
		const matchedRow =
			(recommendedSource.preferredSiteId
				? plan.rows.find((row) => row.id === recommendedSource.preferredSiteId)
				: undefined) ??
			(recommendedSource.preferredSlot
				? plan.rows.find(
						(row) => row.mapSource.slot === recommendedSource.preferredSlot,
					)
				: undefined);
		if (matchedRow) {
			const slot =
				matchedRow.mapSource.slot ?? recommendedSource.preferredSlot ?? "A";
			return {
				slot,
				id: matchedRow.id,
				stopId: matchedRow.id,
				label: matchedRow.name,
				coordinates: matchedRow.coordinates,
			};
		}
		const matchedSite =
			(recommendedSource.preferredSiteId
				? recommendedSource.sites.find(
						(site) =>
							site.poiId === recommendedSource.preferredSiteId ||
							customStopId(site.slot, site.coordinates) ===
								recommendedSource.preferredSiteId,
					)
				: undefined) ??
			(recommendedSource.preferredSlot
				? recommendedSource.sites.find(
						(site) => site.slot === recommendedSource.preferredSlot,
					)
				: undefined);
		if (!matchedSite) return null;
		const id =
			matchedSite.poiId ||
			customStopId(matchedSite.slot, matchedSite.coordinates);
		return {
			slot: matchedSite.slot,
			id,
			stopId: null,
			label:
				matchedSite.name ||
				(vi ? `Điểm ${matchedSite.slot}` : `Site ${matchedSite.slot}`),
			coordinates: matchedSite.coordinates,
		};
	}, [recommendedSource, plan.rows, vi]);
	const savedContextForConflict = useMemo(() => {
		const ind = importPreview?.contextDiffs.find((d) => d.kind === "industry");
		const rad = importPreview?.contextDiffs.find((d) => d.kind === "radiusKm");
		if (!ind && !rad) return null;
		const industry =
			ind?.kind === "industry" ? ind.existing : importPreview?.handoff.industry;
		const radiusKm =
			rad?.kind === "radiusKm" ? rad.existing : importPreview?.handoff.radiusKm;
		return { industry, radiusKm };
	}, [importPreview]);
	const mapLabelPrefix = activeAnchor.label
		? `${t.mapLabel} · ${activeAnchor.label}`
		: corridor
			? `${t.mapLabel} · ${corridor.name}`
			: t.mapLabel;
	/*
	 * Without a configured server routing credential (WeMap or VIETMAP), the
	 * route button draws the straight-line estimate locally with no consent gate.
	 */
	const offline = !onlineRouting;
	const activeGpsOrigin: [number, number] | null =
		gps.status === "active" && gps.coords ? gps.coords : null;
	const selectedOriginLatLon: [number, number] | null = (() => {
		if (!origin) return activeGpsOrigin;
		if (origin.kind === "point") return [origin.lat, origin.lon];
		const preset = hueRoutePresets.find((entry) => entry.id === origin.id);
		return preset ? [preset.coordinates[1], preset.coordinates[0]] : null;
	})();

	const applyFieldworkDemoCase = (
		demoCase: HueDemoCase<FieldworkDemoState>,
	) => {
		const { state } = demoCase;
		const nextCenters = state.scope.centers.slice(0, 3);
		update({
			centers: nextCenters,
			industry: state.scope.industry,
			radiusKm: state.scope.radiusKm,
			wards: state.scope.wards ? [...state.scope.wards] : [],
		});
		if (state.loadRoads && !roadsLoaded) {
			loadRoads();
		}
		setBridgeName(state.bridgeName ?? null);
		setShowCatchment(state.showCatchment ?? true);

		const fallbackPoint = nextCenters[0] ?? defaultFieldPin;
		const nextAnchor = state.activeAnchor ?? {
			kind: "center" as const,
			id: "center:0",
			slot: nextCenters[0] ? ("A" as const) : undefined,
			label: vi ? "Điểm A" : "Site A",
			coordinates: fallbackPoint,
		};
		const nextPin = state.workingPoint ?? nextAnchor.coordinates;
		setActiveAnchor(nextAnchor);
		setWorkingPoint(nextPin);
		setMapFocus(nextPin);
		setNudgeHistory(
			nextPin.lon !== nextAnchor.coordinates.lon ||
				nextPin.lat !== nextAnchor.coordinates.lat
				? [nextAnchor.coordinates]
				: [],
		);
		if (state.nudgeStep) setNudgeStep(state.nudgeStep);

		setPendingHandoff(null);
		setUrlRecoverySearch("");
		const nextStops = state.stops ? [...state.stops] : [];
		commitStops(nextStops);
		setDemoRevision((rev) => rev + 1);

		const nextOriginKey = state.originKey ?? "preset:truong-tien";
		if (state.targetStopId) {
			skipNextOriginResetRef.current = true;
		}
		setOriginKey(nextOriginKey);
		setConsent(false);
		setTarget(state.targetStopId ?? null);

		if (state.triggerRoutePreview && state.targetStopId) {
			const resolvedRows = resolveFieldPlan(data, nextStops).rows;
			const targetRow = resolvedRows.find((r) => r.id === state.targetStopId);
			const preset = hueRoutePresets.find(
				(entry) => `preset:${entry.id}` === nextOriginKey,
			);
			const fieldOrigin: FieldOrigin | null = preset
				? { kind: "preset", id: preset.id }
				: nextOriginKey === "pin:field"
					? { kind: "point", coordinates: nextPin }
					: null;
			if (targetRow && fieldOrigin) {
				const offlineResult = fieldRouteOffline({
					origin: fieldOrigin,
					destination: targetRow,
					consent: false,
				});
				setOutcome({ stopId: state.targetStopId, result: offlineResult });
			} else {
				setOutcome(null);
			}
		} else {
			setOutcome(null);
		}

		if (state.scrollToSection && typeof document !== "undefined") {
			const targetId = state.scrollToSection;
			requestAnimationFrame(() => {
				const destination = document.getElementById(targetId);
				if (destination instanceof HTMLDetailsElement) destination.open = true;
				if (targetId === "hue-fieldwork-pin" || state.nudgeStep) {
					recordRef.current
						?.querySelector(".fieldwork-pin-tools")
						?.setAttribute("open", "");
				}
				destination?.scrollIntoView({
					behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
						.matches
						? "instant"
						: "smooth",
					block: "start",
				});
			});
		}
	};

	const getCurrentFieldworkState = (): FieldworkDemoState => ({
		scope: {
			centers: scope.centers.slice(0, 3).map((pt) => ({ ...pt })),
			industry: scope.industry,
			radiusKm: scope.radiusKm,
			wards: [...scope.wards],
		},
		bridgeName,
		showCatchment,
		activeAnchor: {
			kind: activeAnchor.kind,
			id: activeAnchor.id,
			...(activeAnchor.slot === "A" ||
			activeAnchor.slot === "B" ||
			activeAnchor.slot === "C"
				? { slot: activeAnchor.slot }
				: {}),
			label: activeAnchor.label,
			coordinates: { ...activeAnchor.coordinates },
		},
		workingPoint: { ...workingPoint },
		nudgeStep,
		stops: [...stops],
		originKey,
		targetStopId: target,
		loadRoads: roadsLoaded,
	});

	const handleResetDemoCase = () => {
		update({
			wards: ["19789"],
			centers: demoCenters,
			industry: "cafe",
			radiusKm: 0.5,
		});
		setBridgeName(null);
		setShowCatchment(true);
		commitStops([]);
		setDemoRevision((rev) => rev + 1);
		setOriginKey("preset:truong-tien");
		setConsent(false);
		setTarget(null);
		setOutcome(null);
		setNudgeStep(10);
		setNudgeHistory([]);
		const resetPoint = demoCenters[0] ?? defaultFieldPin;
		setActiveAnchor({
			kind: "center",
			id: "center:0",
			slot: "A",
			label: vi ? "Điểm A" : "Site A",
			coordinates: resetPoint,
		});
		setWorkingPoint(resetPoint);
		setMapFocus(resetPoint);
	};

	useMasterDemoAutoApply("fieldwork", applyFieldworkDemoCase);

	return (
		<div className="fieldwork" ref={recordRef}>
			<DemoCaseBar<FieldworkDemoState>
				locale={locale}
				page="fieldwork"
				cases={BUILT_IN_FIELDWORK_CASES}
				validateState={validateFieldworkDemoState}
				onApplyCase={applyFieldworkDemoCase}
				getCurrentState={getCurrentFieldworkState}
				onReset={handleResetDemoCase}
			/>
			{flowState.storageError && (
				<p role="alert">
					{locale === "vi"
						? "Chưa lưu được trên thiết bị. Hãy xuất phiếu trước khi rời trang."
						: "Unable to save locally. Export records before leaving."}
				</p>
			)}
			<nav
				className="fieldwork-steps"
				aria-label={vi ? "Các bước khảo sát" : "Fieldwork steps"}
			>
				<a href="#hue-fieldwork-sites">
					1. {vi ? "Chọn điểm" : "Choose sites"}
				</a>
				<a href="#hue-fieldwork-plan">2. {vi ? "Lập tuyến" : "Plan route"}</a>
				<a href="#hue-fieldwork-survey">
					3. {vi ? "Ghi khảo sát" : "Record survey"}
				</a>
				<a href="#hue-fieldwork-summary">4. {vi ? "Tổng hợp" : "Summary"}</a>
			</nav>
			{scope.centers.length > 2 && (
				<p className="hue-hint">
					{vi
						? "Để giữ điểm C, quay lại trong thẻ này và cho phép lưu phiên trình duyệt. URL quay lại không chứa các tâm."
						: "Return in this tab with session storage enabled to keep C. The return URL contains no centres."}
				</p>
			)}
			<Link className="rf-fieldwork-return-link" href={returnToCompareHref}>
				{vi
					? "← Quay lại Mặt bằng để lưu lần đánh giá tiếp theo"
					: "← Return to Sites to save next evaluation"}
			</Link>
			{compareHandoff && !importPreview && (
				<div className="fieldwork-gate" role="status">
					<p>
						<strong>{t.handoffTitle}</strong> ·{" "}
						{t.handoffSummary(
							formatNumber(locale, compareHandoff.sites.length),
							industryLabel(compareHandoff.industry, locale),
							formatDistance(compareHandoff.radiusKm, locale),
						)}
					</p>
					<button type="button" onClick={() => setCompareHandoff(null)}>
						{t.handoffDismiss}
					</button>
				</div>
			)}
			{recommendedSite && (
				<div
					className="fieldwork-gate"
					role="status"
					data-recommended-slot={recommendedSite.slot}
				>
					<p>
						<strong>{t.recommendSurveyFirst(recommendedSite.slot)}</strong> ·{" "}
						{recommendedSite.label}
					</p>
					<button
						type="button"
						onClick={() =>
							selectAnchor(
								{
									kind: recommendedSite.stopId ? "stop" : "center",
									id: recommendedSite.id,
									slot: recommendedSite.slot,
									label: recommendedSite.label,
									coordinates: recommendedSite.coordinates,
								},
								{ stopId: recommendedSite.stopId, pan: true },
							)
						}
					>
						{t.recommendSelectSite(recommendedSite.slot)}
					</button>
				</div>
			)}
			{legacyDuplicateGroups.length > 0 && (
				<div
					className="fieldwork-gate fieldwork-conflict-banner"
					role="status"
					data-legacy-duplicates="true"
				>
					<p>
						<strong>{t.legacyDupTitle}</strong> · {t.legacyDupHint}
					</p>
					<ul className="fieldwork-recovery-list">
						{legacyDuplicateGroups.map((group) => (
							<li key={group.poiStopId}>
								<code>{group.customStopIds.join(", ")}</code> ↔{" "}
								<code>{group.poiStopId}</code>
							</li>
						))}
					</ul>
					<div className="study-actions">
						<button type="button" onClick={confirmMergeLegacyDuplicates}>
							{t.legacyDupConfirm}
						</button>
						<button
							type="button"
							onClick={() => setLegacyBannerDismissed(true)}
						>
							{t.legacyDupDismiss}
						</button>
					</div>
				</div>
			)}
			{importPreview && importPreview.items.length > 0 && (
				<div
					className={`fieldwork-gate${
						importPreview.hasContextConflict ||
						importPreview.hasAmbiguousConflict
							? " fieldwork-conflict-banner"
							: ""
					}`}
					role="status"
					data-url-recovery={activeImportSource === "url" ? "true" : undefined}
					data-import-source={activeImportSource ?? undefined}
				>
					<p>
						<strong>
							{activeImportSource === "handoff"
								? t.handoffTitle
								: t.recoveryTitle}
						</strong>{" "}
						·{" "}
						{t.recoverySummary(
							formatNumber(locale, importPreview.items.length),
							industryLabel(importPreview.handoff.industry, locale),
							formatDistance(importPreview.handoff.radiusKm, locale),
						)}
					</p>
					{importPreview.handoff.wards?.length ? (
						<p className="fieldwork-hint">
							<strong>{t.importFilterWard}:</strong>{" "}
							{formatWardList(importPreview.handoff.wards, wardNameMap)}
						</p>
					) : null}
					{importPreview.hasContextConflict && savedContextForConflict && (
						<div className="fieldwork-context-diff">
							<span>
								<strong>{t.importSavedContext}:</strong>{" "}
								{savedContextForConflict.industry
									? industryLabel(savedContextForConflict.industry, locale)
									: "—"}
								{savedContextForConflict.radiusKm !== undefined
									? ` · ${formatDistance(savedContextForConflict.radiusKm, locale)}`
									: ""}
							</span>
							<span>
								<strong>{t.importIncomingContext}:</strong>{" "}
								{industryLabel(importPreview.handoff.industry, locale)} ·{" "}
								{formatDistance(importPreview.handoff.radiusKm, locale)}
							</span>
						</div>
					)}
					<ul className="fieldwork-recovery-list">
						{importPreview.items.map((item) => {
							const stopWardText = item.actualWard
								? formatWardList([item.actualWard], wardNameMap)
								: "";
							return (
								<li
									key={`${item.slot}:${item.site.coordinates.lat},${item.site.coordinates.lon}`}
								>
									<strong>[{item.slot}]</strong>{" "}
									{item.site.name ? `${item.site.name} · ` : ""}
									<code>{formatPointDD(item.site.coordinates)}</code>{" "}
									<span className={`fieldwork-import-badge is-${item.status}`}>
										{importItemStatusText(item, t)}
									</span>
									{stopWardText && (
										<span className="fieldwork-hint">
											{" "}
											· {t.importStopWard}: {stopWardText}
											{item.wardMismatch ? ` (${t.importWardMismatch})` : ""}
										</span>
									)}
								</li>
							);
						})}
					</ul>
					{importPreview.hasAmbiguousConflict && (
						<p className="fieldwork-hint">{t.importAmbiguousNote}</p>
					)}
					{activeImportSource === "url" &&
						urlRecovery &&
						urlRecovery.rejectedCount > 0 && (
							<p className="fieldwork-hint">
								{t.recoveryRejected(
									formatNumber(locale, urlRecovery.rejectedCount),
								)}
							</p>
						)}
					<div className="study-actions">
						{importPreview.hasContextConflict ? (
							<>
								<button type="button" onClick={dismissImport}>
									{t.recoveryKeepExisting}
								</button>
								<button
									type="button"
									onClick={() => applyImport("update-context")}
								>
									{t.recoveryUpdateContext}
								</button>
								<button
									type="button"
									onClick={() => applyImport("new-session")}
								>
									{t.recoveryNewSession}
								</button>
							</>
						) : importPreview.allExact ? (
							<>
								<span className="fieldwork-hint">{t.recoveryDuplicate}</span>
								<button type="button" onClick={dismissImport}>
									{t.recoveryDismiss}
								</button>
							</>
						) : (
							<>
								{importPreview.hasUpgradeable && (
									<button
										type="button"
										onClick={() => applyImport("merge-and-upgrade")}
									>
										{t.recoveryMergeUpgrade}
									</button>
								)}
								{importPreview.hasMissing &&
									(stops.length === 0 ? (
										<button
											type="button"
											onClick={() => applyImport("merge-and-upgrade")}
										>
											{t.recoveryCreate(
												formatNumber(locale, importPreview.counts.missing),
											)}
										</button>
									) : (
										<button
											type="button"
											onClick={() =>
												applyImport("keep-existing", { addMissing: true })
											}
										>
											{t.recoveryAddMissing(
												formatNumber(locale, importPreview.counts.missing),
											)}
										</button>
									))}
								<button type="button" onClick={dismissImport}>
									{t.recoveryDismiss}
								</button>
							</>
						)}
					</div>
				</div>
			)}
			<div id="hue-fieldwork-sites" className="study-grid">
				<LeafletFieldworkMap
					locale={locale}
					data={data}
					wemapAvailable={onlineBasemap}
					selectedCodes={scope.wards}
					corridor={corridor}
					centers={scope.centers}
					radiusKm={mapRadiusKm}
					focus={mapFocus}
					zoom={corridor ? 15 : 13}
					stops={plan.rows}
					targetStopId={target}
					activeAnchorId={activeAnchor.id}
					selection={selection}
					onSelect={setSelection}
					onSelectAnchor={handleSelectMapAnchor}
					route={activeRoute}
					walkingCatchment={catchment}
					showWalkingCatchment={showCatchment}
					fieldPin={workingPoint}
					onFieldPinChange={handleWorkingPointChange}
					gps={gps}
					onGpsChange={setGps}
					onUseGpsAsOrigin={handleUseGpsAsOrigin}
					label={placeDetail(locale, mapLabelPrefix, workingPoint, data)}
				/>
				<section
					className="study-panel fieldwork-panel"
					aria-label={t.panelLabel}
				>
					<h2>1. {vi ? "Chọn điểm" : "Choose sites"}</h2>
					<p className="fieldwork-note">{t.corridorLede}</p>
					<StudyPointReadout
						locale={locale}
						point={workingPoint}
						data={data}
						pin={activeAnchor.slot}
						place={activeAnchor.label}
					/>

					<div id="hue-fieldwork-pin" className="fieldwork-pin-card">
						<h3>{t.pinHeading}</h3>
						<div className="fieldwork-pin-coords">
							<span>
								<strong>WGS84 · DD:</strong>{" "}
								<code>{formatPointDD(workingPoint)}</code>
							</span>
						</div>
						<details className="fieldwork-pin-tools">
							<summary>
								{locale === "vi"
									? "Tọa độ khác và chỉnh ghim"
									: "Other coordinates and pin adjustment"}
							</summary>
							<div className="fieldwork-pin-coords">
								<span>
									<strong>DMS:</strong>{" "}
									<code>{formatPointDMS(workingPoint)}</code>
								</span>
								<span>
									<strong>UTM 48N:</strong>{" "}
									<code>
										{formatUtm48N(workingPoint.lon, workingPoint.lat)}
									</code>
								</span>
								<span>
									<strong>GeoJSON:</strong>{" "}
									<code>
										{formatGeoJson(workingPoint.lon, workingPoint.lat, 6)}
									</code>
								</span>
							</div>
							<div className="fieldwork-copy-row">
								<button
									type="button"
									onClick={() =>
										void copyPinText(formatPointDD(workingPoint), "DD")
									}
								>
									DD
								</button>
								<button
									type="button"
									onClick={() =>
										void copyPinText(formatPointDMS(workingPoint), "DMS")
									}
								>
									DMS
								</button>
								<button
									type="button"
									onClick={() =>
										void copyPinText(
											formatUtm48N(workingPoint.lon, workingPoint.lat),
											"UTM 48N",
										)
									}
								>
									UTM 48N
								</button>
								<button
									type="button"
									onClick={() =>
										void copyPinText(
											formatGeoJson(workingPoint.lon, workingPoint.lat, 6),
											"GeoJSON",
										)
									}
								>
									GeoJSON
								</button>
								{pinCopyStatus && (
									<span className="fieldwork-hint" role="status">
										{pinCopyStatus}
									</span>
								)}
							</div>
							{isOffsetFromAnchor && (
								<div className="fieldwork-pin-anchor" role="status">
									<span>
										<strong>{t.pinAnchorLabel}:</strong>{" "}
										<code>{formatPointDD(activeAnchor.coordinates)}</code>
									</span>
									<button
										type="button"
										onClick={() =>
											void copyPinText(
												formatPointDD(activeAnchor.coordinates),
												t.pinAnchorLabel,
											)
										}
									>
										{t.pinCopyAnchor}
									</button>
								</div>
							)}
							<div className="fieldwork-nudge-controls">
								<div
									className="fieldwork-nudge-steps"
									role="group"
									aria-label={t.pinStep}
								>
									{nudgeSteps.map((step) => (
										<button
											key={step}
											type="button"
											aria-pressed={nudgeStep === step}
											onClick={() => setNudgeStep(step)}
										>
											{step} m
										</button>
									))}
								</div>
								<div className="fieldwork-nudge-grid">
									<button
										type="button"
										onClick={() =>
											handleWorkingPointChange(
												nudgePointWgs84(workingPoint, nudgeStep, 0),
											)
										}
									>
										{t.pinNorth(nudgeStep)}
									</button>
									<button
										type="button"
										onClick={() =>
											handleWorkingPointChange(
												nudgePointWgs84(workingPoint, -nudgeStep, 0),
											)
										}
									>
										{t.pinSouth(nudgeStep)}
									</button>
									<button
										type="button"
										onClick={() =>
											handleWorkingPointChange(
												nudgePointWgs84(workingPoint, 0, -nudgeStep),
											)
										}
									>
										{t.pinWest(nudgeStep)}
									</button>
									<button
										type="button"
										onClick={() =>
											handleWorkingPointChange(
												nudgePointWgs84(workingPoint, 0, nudgeStep),
											)
										}
									>
										{t.pinEast(nudgeStep)}
									</button>
								</div>
								<div className="study-actions">
									<button
										type="button"
										disabled={nudgeHistory.length === 0}
										onClick={handleUndoNudge}
									>
										{t.pinUndo}
									</button>
									<button
										type="button"
										disabled={!isOffsetFromAnchor}
										onClick={handleResetToAnchor}
									>
										{t.pinResetAnchor}
									</button>
								</div>
							</div>
						</details>
						<div className="fieldwork-ext-links">
							<button
								type="button"
								disabled={stops.length >= 6}
								onClick={addCurrentPinStop}
							>
								{t.pinAddStop}
							</button>
							<a
								className="fieldwork-maps-link"
								href={buildGoogleMapsPlaceUrl(
									workingPoint.lat,
									workingPoint.lon,
									activeAnchor.label,
								)}
								target="_blank"
								rel="noreferrer"
							>
								{t.pinOpenMaps} ↗
							</a>
							<a
								className="fieldwork-maps-link"
								href={buildGoogleMapsDirectionsUrl(
									[workingPoint.lat, workingPoint.lon],
									activeGpsOrigin,
									"driving",
								)}
								target="_blank"
								rel="noreferrer"
							>
								{t.pinDirections} ↗
							</a>
							<a
								className="fieldwork-maps-link"
								href={buildGoogleMapsDirectionsUrl(
									[workingPoint.lat, workingPoint.lon],
									activeGpsOrigin,
									"walking",
								)}
								target="_blank"
								rel="noreferrer"
							>
								{t.pinWalk} ↗
							</a>
						</div>
					</div>

					<details
						id="hue-fieldwork-catchment"
						className="fieldwork-catchment-card"
						aria-label={t.catchmentHeading}
						data-catchment-mode={catchment.mode}
					>
						<summary>{t.catchmentHeading}</summary>
						<div className="fieldwork-catchment-head">
							<button
								type="button"
								aria-pressed={showCatchment}
								onClick={() => setShowCatchment((visible) => !visible)}
							>
								{showCatchment ? t.catchmentShow : t.catchmentHide}
							</button>
						</div>
						{catchment.mode === "radius-fallback" &&
							catchment.fallbackNotice && (
								<div className="fieldwork-catchment-fallback" role="status">
									<p>{catchment.fallbackNotice[locale]}</p>
								</div>
							)}
						<div className="study-table fieldwork-catchment-table">
							<table>
								<thead>
									<tr>
										<th scope="col">{t.catchmentColRing}</th>
										<th scope="col">{t.catchmentColCompetitors}</th>
										<th scope="col">{t.catchmentColSchools}</th>
										<th scope="col">{t.catchmentColCompanies}</th>
										<th scope="col">{t.catchmentColArea}</th>
									</tr>
								</thead>
								<tbody>
									{(
										[
											{ label: t.catchmentRow5, ring: catchment.rings[0] },
											{ label: t.catchmentRow10, ring: catchment.rings[1] },
											{ label: t.catchmentRow15, ring: catchment.rings[2] },
										] as const
									).map(({ label, ring }) => (
										<tr key={ring.minutes}>
											<th scope="row">{label}</th>
											<td>
												{catchment.poisLoaded
													? formatNumber(locale, ring.incremental.competitors)
													: "—"}
											</td>
											<td>
												{catchment.poisLoaded
													? formatNumber(locale, ring.incremental.schools)
													: "—"}
											</td>
											<td>
												{catchment.companiesLoaded
													? formatNumber(locale, ring.incremental.companies)
													: "—"}
											</td>
											<td>{formatArea(ring.areaKm2, locale)}</td>
										</tr>
									))}
									<tr className="fieldwork-catchment-total">
										<th scope="row">{t.catchmentRowTotal}</th>
										<td>
											{catchment.poisLoaded
												? formatNumber(locale, catchment.total15.competitors)
												: "—"}
										</td>
										<td>
											{catchment.poisLoaded
												? formatNumber(locale, catchment.total15.schools)
												: "—"}
										</td>
										<td>
											{catchment.companiesLoaded
												? formatNumber(locale, catchment.total15.companies)
												: "—"}
										</td>
										<td>{formatArea(catchment.rings[2].areaKm2, locale)}</td>
									</tr>
								</tbody>
							</table>
						</div>
						{catchment.bridgesCrossed.length > 0 && (
							<p className="fieldwork-catchment-bridges">
								{t.catchmentBridges(catchment.bridgesCrossed.join(", "))}
							</p>
						)}
					</details>
					<div id="hue-fieldwork-corridor">
						<h3 id={headingId}>{t.corridorHeading}</h3>
					</div>
					{!roadsLoaded ? (
						<div className="fieldwork-gate">
							<p>{t.roadsGate}</p>
							<button type="button" className="btn" onClick={loadRoads}>
								{t.roadsGateAction}
							</button>
						</div>
					) : (
						<div
							className="study-actions"
							role="group"
							aria-labelledby={headingId}
						>
							{corridors.map((candidate) => (
								<button
									key={candidate.name}
									type="button"
									aria-pressed={candidate.name === bridgeName}
									onClick={() => chooseBridge(candidate)}
								>
									{candidate.name}
								</button>
							))}
							<button type="button" onClick={loadExamples}>
								{vi ? "Dùng hai điểm mẫu A/B" : "Load the public A/B examples"}
							</button>
						</div>
					)}

					{roadsLoaded && !corridors.length && (
						<p className="fieldwork-gate" role="status">
							{t.noCorridors}
						</p>
					)}
					{roadsLoaded && missingBridges.length > 0 && (
						<p className="fieldwork-hint">
							{t.missingBridges(missingBridges.join(", "))}
						</p>
					)}
					{!roadsLoaded && missingBridges.length > 0 && (
						<p className="fieldwork-hint">
							{t.missingBridges(missingBridges.join(", "))}
						</p>
					)}

					{corridor && (
						<>
							<p className="fieldwork-figure">
								{t.span}:{" "}
								<strong>{formatDistance(corridor.spanKm, locale)}</strong> ·{" "}
								{t.spanCounts(
									formatNumber(locale, corridor.segments),
									formatNumber(locale, corridor.vertices),
								)}
							</p>
							<div className="fieldwork-ends">
								{([corridor.north, corridor.south] as const).map(
									(end, index) => (
										<article key={end.side} className="fieldwork-end">
											<h3>
												{index === 0 ? t.endNorth : t.endSouth} ·{" "}
												{letters[index]}
											</h3>
											<StudyPointReadout
												locale={locale}
												point={end.coordinates}
												data={data}
												pin={letters[index]}
											/>
											{data.pois?.features?.length ? (
												<p>
													{t.poiTotal}:{" "}
													<strong>{formatNumber(locale, end.poiTotal)}</strong>{" "}
													· {t.poiNamed}:{" "}
													<strong>{formatNumber(locale, end.poiNamed)}</strong>
												</p>
											) : (
												<p className="fieldwork-hint">{t.poisGate}</p>
											)}
											<h4>{t.roadHeading}</h4>
											{end.roads.length ? (
												<div className="study-table">
													<table>
														<thead>
															<tr>
																<th scope="col">{t.roadName}</th>
																<th scope="col">{t.roadKind}</th>
																<th scope="col">{t.roadDistance}</th>
															</tr>
														</thead>
														<tbody>
															{end.roads.map((road) => (
																<tr key={`${road.name}|${road.kind}`}>
																	<th scope="row">{road.name}</th>
																	<td>
																		{roadKindLabel(road.kind, locale)} ·{" "}
																		{surfaceLabel(road.surface, locale)}
																	</td>
																	<td>{formatMeters(road.meters, locale)}</td>
																</tr>
															))}
														</tbody>
													</table>
												</div>
											) : (
												<p className="fieldwork-hint">{t.noRoads}</p>
											)}
											{end.unnamedSegments > 0 && (
												<p className="fieldwork-hint">
													{t.unnamed(formatNumber(locale, end.unnamedSegments))}
												</p>
											)}
										</article>
									),
								)}
							</div>
						</>
					)}

					<h3>{t.candidateHeading}</h3>
					{corridor && candidates.length ? (
						<ul className="fieldwork-candidates">
							{candidates.map((candidate) => {
								const added = planIds.has(candidate.id);
								return (
									<li key={`${candidate.side}:${candidate.id}`}>
										<span>
											{candidate.name} · {formatDistance(candidate.km, locale)}
										</span>
										<button
											type="button"
											disabled={added || stops.length >= 6}
											onClick={() =>
												commitStops((current) =>
													addFieldStop(current, {
														dataset: "pois",
														feature: candidate.feature,
													}),
												)
											}
										>
											{added ? t.candidateAdded : t.candidateAdd}
										</button>
									</li>
								);
							})}
						</ul>
					) : (
						<p className="fieldwork-hint">{t.candidateEmpty}</p>
					)}
					{selection && (
						<div className="study-actions">
							<button
								type="button"
								disabled={!canStop(selection) || stops.length >= 6}
								onClick={addSelection}
							>
								{t.selectionAdd}
							</button>
							<span className="fieldwork-hint">
								{canStop(selection)
									? selection && pointProperties(selection.feature).name
									: t.selectionNone}
							</span>
						</div>
					)}
				</section>
			</div>

			<section id="hue-fieldwork-plan" className="study-section">
				<h2>2. {vi ? "Lập tuyến" : "Plan route"}</h2>
				<h3>{t.planHeading}</h3>
				{plan.rows.length ? (
					<ol className="fieldwork-plan">
						{plan.rows.map((row, index) => (
							<li
								key={row.id}
								aria-current={row.id === target || row.id === activeAnchor.id}
							>
								<button
									type="button"
									className="fieldwork-plan-select"
									onClick={() =>
										selectAnchor(
											{
												kind: "stop",
												id: row.id,
												slot: row.mapSource.slot,
												label: row.name,
												coordinates: row.coordinates,
											},
											{ stopId: row.id, pan: true },
										)
									}
								>
									{index + 1}.{" "}
									{row.mapSource.slot ? `[${row.mapSource.slot}] ` : ""}
									{row.name}
									{row.wardName ? ` · ${row.wardName}` : ""}
								</button>
								<span className="study-actions">
									<button
										type="button"
										disabled={index === 0}
										onClick={() =>
											commitStops((c) => moveFieldStop(c, row.id, -1))
										}
									>
										{t.up}
									</button>
									<button
										type="button"
										disabled={index === plan.rows.length - 1}
										onClick={() =>
											commitStops((c) => moveFieldStop(c, row.id, 1))
										}
									>
										{t.down}
									</button>
									<button
										type="button"
										aria-pressed={row.id === target}
										disabled={!canRouteStop(row) || busy}
										title={row.isCustom ? t.routeCustomNote : undefined}
										onClick={() => void askRoute(row.id)}
									>
										{usesRoutingService(row) ? t.route : t.straightLine}
									</button>
									<button
										type="button"
										onClick={() => {
											for (const photo of photos[row.id] ?? []) {
												URL.revokeObjectURL(photo.url);
												photoUrls.current = photoUrls.current.filter(
													(url) => url !== photo.url,
												);
											}
											setPhotos((all) => {
												const next = { ...all };
												delete next[row.id];
												return next;
											});
											commitStops((c) => removeFieldStop(c, row.id));
											if (target === row.id) setTarget(null);
										}}
									>
										{t.remove}
									</button>
								</span>
							</li>
						))}
					</ol>
				) : null}
				{plan.missing.length > 0 && (
					<p className="fieldwork-hint">
						{t.planMissing(formatNumber(locale, plan.missing.length))}
					</p>
				)}
				{stops.length >= 6 && <p className="fieldwork-hint">{t.planFull(6)}</p>}
				{storageBlocked && (
					<p className="fieldwork-gate" role="status">
						{t.storageBlocked}
					</p>
				)}
			</section>
			<section
				id="hue-fieldwork-route"
				className="study-section"
				aria-labelledby={`${headingId}-route`}
			>
				<h2 id={`${headingId}-route`}>{t.routeHeading}</h2>
				<fieldset className="fieldwork-origin">
					<legend>{t.origin}</legend>
					{origins.map((option) => (
						<label key={option.key}>
							<input
								type="radio"
								name={`${headingId}-origin`}
								value={option.key}
								checked={option.key === origin?.key}
								onChange={() => setOriginKey(option.key)}
							/>
							{option.label}
						</label>
					))}
				</fieldset>
				{onlineRouting && (
					<>
						<label className="fieldwork-consent">
							<input
								type="checkbox"
								checked={consent}
								onChange={(event) => setConsent(event.target.checked)}
							/>
							{t.consent}
						</label>
						{!consent && <p className="fieldwork-hint">{t.consentOff}</p>}
					</>
				)}
				{offline && (
					<p className="fieldwork-hint" role="status">
						{t.routeOffline}
					</p>
				)}
				<p className="fieldwork-hint">
					{t.routeTarget}:{" "}
					{routeRow
						? `${routeRow.name}`
						: (plan.rows.find((row) => row.id === target)?.name ??
							t.routeTargetNone)}
				</p>
				{busy && (
					<p className="fieldwork-hint" role="status">
						{t.routeBusy}
					</p>
				)}
				{routeFor && (
					<div className="fieldwork-route" role="status" aria-live="polite">
						{routeFor.status === "ready" ? (
							<>
								<p>
									<strong>
										{routeFor.route.estimate ? t.routeEstimate : t.routeLive}
									</strong>{" "}
									· {formatHueRouteSummary(routeFor.route, locale)}
								</p>
								<p className="fieldwork-hint">
									{t.routeProvider}:{" "}
									<strong>
										{routeProviderLabel(
											routeFor.route.provider,
											routeFor.route.estimate,
											t.routeProviderEstimate,
										)}
									</strong>
								</p>
								{routeFor.route.estimate && (
									<p className="fieldwork-hint">{t.routeEstimateNote}</p>
								)}
								<div className="fieldwork-ext-links">
									<a
										className="fieldwork-maps-link"
										href={buildGoogleMapsDirectionsUrl(
											[
												routeFor.route.destination[1],
												routeFor.route.destination[0],
											],
											selectedOriginLatLon,
											"driving",
										)}
										target="_blank"
										rel="noreferrer"
									>
										{t.routeExternal} ↗
									</a>
									<a
										className="fieldwork-maps-link"
										href={buildGoogleMapsDirectionsUrl(
											[
												routeFor.route.destination[1],
												routeFor.route.destination[0],
											],
											selectedOriginLatLon,
											"walking",
										)}
										target="_blank"
										rel="noreferrer"
									>
										{t.routeExternalWalk} ↗
									</a>
									<a
										className="fieldwork-maps-link"
										href={buildGoogleMapsPlaceUrl(
											routeFor.route.destination[1],
											routeFor.route.destination[0],
											routeRow?.name,
										)}
										target="_blank"
										rel="noreferrer"
									>
										{t.routeExternalPlace} ↗
									</a>
								</div>
							</>
						) : null}
						{routeFor.status === "blocked" && (
							<p className="fieldwork-hint">
								{routeFor.reason === "consent"
									? t.routeBlockedConsent
									: routeFor.reason === "origin"
										? t.routeBlockedOrigin
										: t.routeBlockedDestination}
							</p>
						)}
						{(routeFor.status === "error" || routeFor.status === "aborted") && (
							<p className="fieldwork-hint">
								{t.routeError}{" "}
								{target && (
									<button type="button" onClick={() => void askRoute(target)}>
										{t.routeAgain}
									</button>
								)}
							</p>
						)}
					</div>
				)}
				{!routeFor && !busy && (
					<p className="fieldwork-hint">{t.routeNoConsentLine}</p>
				)}
			</section>

			<section id="hue-fieldwork-survey" className="study-section">
				<h2>3. {vi ? "Ghi khảo sát" : "Record survey"}</h2>
				<PrimarySurveyPanel
					locale={locale}
					researchId={flowState.researchId}
					siteId={researchSiteId}
					siteName={activeAnchor.label ?? researchSiteId}
					industry={scope.industry}
					records={researchObservations}
					allSiteRecords={researchObservations}
					samplePlan={samplePlan}
					mapPoiIds={mapPoiIds}
					nearbyPois={nearbyPois}
					minSample={5}
					consent={researchConsent}
					onChange={(next: PrimaryObservation[]) => {
						setEditedSite(researchSiteId);
						flowState.update({ observations: next });
					}}
					saveStatus={
						editedSite === researchSiteId
							? flowState.storageError
								? "failed"
								: !researchConsent
									? "memory"
									: flowState.dirty
										? "pending"
										: "saved"
							: undefined
					}
					onConsentChange={handleResearchConsentChange}
				/>
			</section>
			<section
				id="hue-fieldwork-checklist"
				className="study-section"
				aria-labelledby={`${headingId}-check`}
			>
				<h2 id={`${headingId}-check`}>{t.checkHeading}</h2>
				<p className="fieldwork-note">{t.checkLede}</p>
				{plan.rows.length ? (
					<ul className="fieldwork-sheet">
						{plan.rows.map((row, index) => (
							<FieldStopCard
								key={`${row.id}-${demoRevision}`}
								row={row}
								index={index}
								locale={locale}
								photos={photos[row.id] ?? []}
								photoNotice={
									photoRefusal?.stop === row.id ? photoRefusal.reason : null
								}
								onPhotos={(files) => addPhotos(row.id, files)}
								onRemovePhoto={(photoId) => removePhoto(row.id, photoId)}
								onChange={(patch) =>
									commitStops((current) => setFieldStop(current, row.id, patch))
								}
							/>
						))}
					</ul>
				) : null}
			</section>

			<section
				id="hue-fieldwork-summary"
				className="study-section"
				aria-labelledby={`${headingId}-summary`}
			>
				<h2 id={`${headingId}-summary`}>4. {t.summaryHeading}</h2>
				{summary ? (
					<>
						<pre className="fieldwork-summary">{summary}</pre>
						<div className="study-actions">
							<button type="button" onClick={() => void copySummary()}>
								{t.summaryCopy}
							</button>
							<button type="button" onClick={printRecord}>
								{t.printRecord}
							</button>
							<button
								type="button"
								onClick={() =>
									downloadTextFile(
										"hue-fieldwork-plan.csv",
										exportFieldPlanCsv(plan.rows),
										"text/csv;charset=utf-8",
									)
								}
							>
								{t.exportCsv}
							</button>
							<button
								type="button"
								onClick={() =>
									downloadTextFile(
										"hue-fieldwork-plan.geojson",
										exportFieldPlanGeoJson(plan.rows),
										"application/geo+json;charset=utf-8",
									)
								}
							>
								{t.exportGeoJson}
							</button>
							<span className="fieldwork-hint" role="status" aria-live="polite">
								{copied === "done"
									? t.summaryCopied
									: copied === "failed"
										? t.summaryCopyFailed
										: ""}
							</span>
						</div>
					</>
				) : (
					<p className="fieldwork-hint">{t.summaryEmpty}</p>
				)}

				<h3>{t.supportHeading}</h3>
				<ul className="fieldwork-support">
					<li>
						<a href="/inquiries/status">{t.supportStatus}</a> —{" "}
						{t.supportStatusNote}
					</li>
				</ul>

				<p className="fieldwork-hint">
					{t.poiDenominator(
						formatNumber(locale, roleCounts.poiTotal),
						formatNumber(locale, roleCounts.poiNamed),
					)}
				</p>
				<p className="fieldwork-hint">
					{data.companies?.features?.length
						? t.companyDenominator(
								formatNumber(locale, roleCounts.companySample),
								formatNumber(locale, roleCounts.companyReview),
							)
						: t.companyLoading}
				</p>
			</section>
			<CaseStudyEvidenceSection variant="fieldwork" locale={locale} />
		</div>
	);
}

function FieldStopCard({
	row,
	index,
	locale,
	photos,
	photoNotice,
	onPhotos,
	onRemovePhoto,
	onChange,
}: {
	row: FieldPlanRow;
	index: number;
	locale: Locale;
	photos: LocalPhoto[];
	photoNotice: FieldPhotoRefusal | null;
	onPhotos: (files: FileList | null) => void;
	onRemovePhoto: (id: string) => void;
	onChange: (patch: FieldStopPatch) => void;
}) {
	const id = useId();
	const missing = missingFieldTasks(row);
	const t = copy[locale];
	/*
	 * The metres box keeps its own text: "4." is half-typed, not a reading, and a
	 * controlled input fed from the parsed number would drop digits while typing.
	 */
	const [frontageText, setFrontageText] = useState(
		row.frontage === null ? "" : String(row.frontage),
	);
	const refusalCopy: Record<FieldPhotoRefusal, string> = {
		type: t.photoRefusalType,
		size: t.photoRefusalSize,
		limit: t.photoRefusalLimit,
	};
	const refusal = photoNotice === null ? null : refusalCopy[photoNotice];
	const stampNow = () => {
		const now = new Date();
		const pad = (n: number) => String(n).padStart(2, "0");
		const value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
		onChange({ surveyedAt: value });
	};
	return (
		<li className="fieldwork-stop" data-stop-source={row.mapSource.source}>
			<fieldset>
				<legend>
					{index + 1}. {row.mapSource.slot ? `[${row.mapSource.slot}] ` : ""}
					{row.name}
					{row.wardName ? ` · ${row.wardName}` : ""}
					<span className="fieldwork-hint">
						{" "}
						· {missing.length ? t.left(String(missing.length)) : t.complete}
					</span>
				</legend>
				<div className="fieldwork-hint" data-attribute-source="map">
					<strong>{t.mapSourceBadge}:</strong>{" "}
					<code>{formatPointDD(row.coordinates)}</code> ·{" "}
					{row.isCustom
						? t.customPinTag
						: t.osmIdTag(row.mapSource.poiId ?? row.id)}
					{row.mapSource.industry
						? ` · ${industryLabel(row.mapSource.industry, locale)}`
						: ""}
					{row.mapSource.radiusKm !== undefined
						? ` · ${formatDistance(row.mapSource.radiusKm, locale)}`
						: ""}
				</div>
				{row.mapSource.checklist?.length ? (
					<div className="fieldwork-hint" data-attribute-source="map">
						<strong>{t.checklistHeading}:</strong>{" "}
						{row.mapSource.checklist.join(" · ")}
					</div>
				) : null}
				<p className="fieldwork-hint" data-attribute-source="field">
					<strong>{t.fieldSourceBadge}</strong>
				</p>
				<div className="fieldwork-checks" data-attribute-source="field">
					<label htmlFor={`${id}-access`}>
						<input
							id={`${id}-access`}
							type="checkbox"
							checked={row.access}
							onChange={(event) => onChange({ access: event.target.checked })}
						/>
						{t.entrance}
					</label>
					<label htmlFor={`${id}-parking`}>
						<input
							id={`${id}-parking`}
							type="checkbox"
							checked={row.parking}
							onChange={(event) => onChange({ parking: event.target.checked })}
						/>
						{t.parking}
					</label>
					<label htmlFor={`${id}-approach`}>
						{t.approachDirection}
						<input
							id={`${id}-approach`}
							type="text"
							maxLength={120}
							value={row.fieldSource.approachDirection}
							placeholder={t.approachPlaceholder}
							onChange={(event) =>
								onChange({ approachDirection: event.target.value })
							}
						/>
					</label>
					<label htmlFor={`${id}-surveyed`}>
						{t.surveyedAt}
						<span className="study-actions">
							<input
								id={`${id}-surveyed`}
								type="text"
								maxLength={40}
								value={row.fieldSource.surveyedAt}
								placeholder={t.surveyedAtPlaceholder}
								onChange={(event) =>
									onChange({ surveyedAt: event.target.value })
								}
							/>
							<button type="button" onClick={stampNow}>
								{t.surveyedNow}
							</button>
						</span>
					</label>
					<label htmlFor={`${id}-flood`}>
						{t.floodStatus}
						<select
							id={`${id}-flood`}
							value={row.fieldSource.floodStatus}
							onChange={(event) =>
								onChange({
									floodStatus: event.target.value as FloodStatus,
								})
							}
						>
							{floodStatuses.map((status) => (
								<option key={status || "empty"} value={status}>
									{floodStatusLabels[status][locale]}
								</option>
							))}
						</select>
					</label>
					<label htmlFor={`${id}-delivery`}>
						{t.delivery}
						<input
							id={`${id}-delivery`}
							type="text"
							maxLength={80}
							value={row.delivery}
							placeholder={t.deliveryPlaceholder}
							onChange={(event) => onChange({ delivery: event.target.value })}
						/>
					</label>
					<label htmlFor={`${id}-rent`}>
						{t.rent}
						<input
							id={`${id}-rent`}
							type="text"
							maxLength={80}
							value={row.rent}
							placeholder={t.rentPlaceholder}
							onChange={(event) => onChange({ rent: event.target.value })}
						/>
					</label>
					<label htmlFor={`${id}-frontage`}>
						{t.frontage}
						<input
							id={`${id}-frontage`}
							type="text"
							inputMode="decimal"
							maxLength={6}
							value={frontageText}
							placeholder={t.frontagePlaceholder}
							onChange={(event) => {
								setFrontageText(event.target.value);
								onChange({ frontage: readFrontageMetres(event.target.value) });
							}}
						/>
					</label>
					<fieldset className="fieldwork-footfall">
						<legend>{t.footfall}</legend>
						{footfallBuckets.map((bucket) => (
							<label key={bucket} htmlFor={`${id}-${bucket}`}>
								{footfallLabels[bucket][locale]}
								<input
									id={`${id}-${bucket}`}
									type="text"
									inputMode="numeric"
									maxLength={5}
									value={
										row.footfall[bucket] === null
											? ""
											: String(row.footfall[bucket])
									}
									onChange={(event) =>
										onChange({
											footfall: {
												[bucket]: readFootfallCount(event.target.value),
											},
										})
									}
								/>
							</label>
						))}
					</fieldset>
					<label htmlFor={`${id}-notes`}>
						{t.notes}
						<textarea
							id={`${id}-notes`}
							maxLength={600}
							rows={2}
							value={row.notes}
							placeholder={t.notesPlaceholder}
							onChange={(event) => onChange({ notes: event.target.value })}
						/>
					</label>
				</div>
				<div className="fieldwork-photos">
					<label htmlFor={`${id}-photos`}>
						<span className="fieldwork-photo-count">
							{locale === "vi" ? "Ảnh thực địa" : "Field photos"} (
							{photos.length}/{fieldPhotoLimit})
						</span>
						<input
							id={`${id}-photos`}
							type="file"
							accept="image/*"
							multiple
							onChange={(event) => {
								onPhotos(event.target.files);
								event.target.value = "";
							}}
						/>
					</label>
					{photos.length > 0 && (
						<ul className="fieldwork-photo-list">
							{photos.map((photo) => (
								<li key={photo.id}>
									{/* biome-ignore lint/performance/noImgElement: a local object URL held for this session, no remote loader */}
									<img src={photo.url} alt={photo.name} height={72} />
									<button type="button" onClick={() => onRemovePhoto(photo.id)}>
										{t.photoRemove}
									</button>
								</li>
							))}
						</ul>
					)}
					<p className="fieldwork-hint">{t.photosNote}</p>
					{refusal && (
						<p className="fieldwork-hint" role="status">
							{refusal}
						</p>
					)}
				</div>
			</fieldset>
		</li>
	);
}
