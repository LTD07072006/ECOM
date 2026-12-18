/**
 * So sánh mặt bằng — hai khung bản đồ đồng tỷ lệ, bảng tối đa ba điểm, phần
 * giao của hai vòng, và phép tính hòa vốn trên đúng những con số người xem nhập.
 *
 * Every number on this page is either counted from the published layers or typed
 * by the reader. The page never supplies a rent, a price, an order count or a
 * revenue forecast, and it never turns a missing input into a zero: a gap reads
 * as a named gap. The two map panes share one zoom and one pan offset, so the
 * same circle is the same size in both, and a circle is only a counting frame —
 * not a travel time, a catchment or a boundary.
 */

"use client";

import {
	useCallback,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";

import { formatNumber } from "../../../lib/i18n";
import {
	blankFinance,
	type CompareFinance,
	draftGaps,
	type FinanceDraft,
	type FinanceField,
	type FinanceReadout,
	financeFields,
	financeReadout,
	maxDaysPerMonth,
	parseFinanceDraft,
	rankFinance,
	reversalBetween,
} from "../compare-finance";
import { circleOverlap, sharedPoints } from "../compare-geometry";
import {
	analyzeSurveyCenter,
	filterIndustry,
	industries,
	industryLabel,
	matchesIndustry,
} from "../competition";
import {
	type ComparePaneCamera,
	nudgeByMeters,
	OpenLayersCompareMap,
	projectToUtm48N,
} from "../engines/OpenLayersCompareMap";
import { SiteRadarChart } from "../HueCharts";
import type { HueMapMode } from "../hue-basemap";
import {
	geometryDeficit,
	profileTotals,
	publishedGeometryKm2,
	yearbookFigures,
} from "../market-report";
import type { Data, Layer, PointMode } from "../model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	poiGroup,
	poiGroupLabel,
	pointProperties,
} from "../points";
import {
	sensitivityLabel,
	sensitivityWeights,
	type SensitivityRow,
	weightSensitivity,
} from "../site-sensitivity";
import {
	type Pillars,
	type Sector,
	scoreSites,
	siteWeights,
} from "../site-score";
import type { WemapMap } from "../wemap-map";
import "./compare.css";
import { placeDetail } from "./point-readout";
import { StudyMap } from "./StudyMap";
import { StudyPointReadout } from "./StudyPointReadout";
import { demoCenters, type StudyProps } from "./study";

const letters = ["A", "B", "C"] as const;
const maxSites = 3;
/** One shared empty circle list, so an empty pane keeps one prop identity. */
const noCenter: Coordinates[] = [];
/** The two frames the panes draw, in kilometres; 250–1,000 m per the note. */
const radiusOptions = [0.25, 0.5, 0.75, 1] as const;
/** Radii the published scoring reference covers; anything else is unscored. */
const scoredRadii = [0.5, 1, 2] as const;
/** The demo journey's one-time budget, in đồng. */
const demoBudgetVnd = 500_000_000;
/** Step sizes in metres for fine N/S/E/W site nudging. */
const nudgeMeterOptions = [5, 20, 50, 100] as const;
type PaneEngine = "openlayers" | "maplibre";
const modeChoices = ["light", "dark", "3d"] as const;
/** Rent shocks the sensitivity grid draws, in percent. */
const rentShocks = [0, 10, 20, 30] as const;
const amenityGroups = ["education", "lodging", "tourism"] as const;

/**
 * The published sources and licences the printable report cites. Labels are
 * proper names, so both locales print the same line; the licence is what
 * decides whether the layer may be republished at all.
 */
const reportSources = [
	{
		label: "NQ 1675/NQ-UBTVQH15 — 40 units at ward level",
		url: "https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-1675-nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-thanh-pho-hue-nam-2025-119250616195617897.htm",
		license: "public document",
	},
	{
		label: "Huế city portal — 2025 yearbook figures",
		url: "https://hue.gov.vn/",
		license: "portal figures",
	},
	{
		label: "GSO PX-Web — PL.V02.01, PL.V05.01, PL.V08.01",
		url: "https://www.nso.gov.vn/px-web-2/?pxid=PLV0201",
		license: "statistics office tables",
	},
	{
		label: "OCHA COD-AB Việt Nam — published boundaries",
		url: "https://data.humdata.org/dataset/cod-ab-vnm",
		license: "CC BY 3.0 IGO",
	},
	{
		label: "Overture Maps — places theme",
		url: "https://docs.overturemaps.org/guides/places/",
		license: "CDLA-Permissive-2.0 / Apache-2.0",
	},
	{
		label: "OpenStreetMap",
		url: "https://www.openstreetmap.org/copyright",
		license: "ODbL",
	},
	{
		label: "GIS Huế layer 191 metadata — not released",
		url: "https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191?f=json",
		license: "no redistribution licence found",
	},
] as const;

const unusableReadout = financeReadout(blankFinance);

type FieldRow = { field: FinanceField; kind: "money" | "count"; max?: number };
const fieldRows: readonly FieldRow[] = [
	{ field: "rent", kind: "money" },
	{ field: "fitOut", kind: "money" },
	{ field: "payroll", kind: "money" },
	{ field: "utilities", kind: "money" },
	{ field: "operations", kind: "money" },
	{ field: "price", kind: "money" },
	{ field: "variableCost", kind: "money" },
	{ field: "days", kind: "count", max: maxDaysPerMonth },
	{ field: "orders", kind: "count" },
];

const copy = {
	vi: {
		controls: "Điều khiển so sánh",
		loadDemo: "Nạp A/B mẫu",
		demoNote:
			"Hai mốc công cộng trong dữ liệu: A – Cà phê Chân Cầu (107,5616013; 16,4539007) và B – Mọt (107,5983449; 16,4695754). Đây là mốc so sánh, không phải mặt bằng đang cho thuê.",
		startPick: "Bấm bản đồ để thêm điểm",
		stopPick: "Đang chọn điểm: bấm để tắt",
		pickNote:
			"Khi bật, mỗi lần bấm trên khung bản đồ thêm điểm C; đủ ba điểm thì thay điểm C.",
		frame: "Căn lại A/B",
		frameHint:
			"Hai khung giữ cùng mức phóng và cùng bán kính, còn khung nhìn dịch theo nhau.",
		zoomIn: "Phóng to",
		zoomOut: "Thu nhỏ",
		radius: "Bán kính vòng (km)",
		radiusShared:
			"Bán kính dùng chung với các trang nghiên cứu khác trong cùng phiên.",
		radiusScored:
			"Chỉ số sàng lọc chỉ tính ở 0,5 / 1 / 2 km. Bảng đếm vẫn đúng ở mọi bán kính.",
		industry: "Ngành so sánh",
		tableScope:
			"Cột “Đối thủ cùng ngành trong vòng” đếm đúng ngành {industry} trong vòng {radius}.",
		radarScope:
			"Radar và số thô ở chú giải đếm cả nhóm {sector} trong cùng bán kính {radius}; {industry} chỉ là một phần của nhóm đó, nên số thô có thể lớn hơn số trong bảng.",
		roadsGate:
			"Cần nạp mạng đường phố Huế (1 lần) để chấm điểm Tiếp cận và vẽ Biểu đồ Radar 3 trục.",
		roadsGateAction: "Tải lớp đường ngay",
		layers: "Lớp trên bản đồ",
		competition: "Cùng ngành (đối thủ)",
		amenities: "Tiện ích: trường, lưu trú, tham quan",
		companies: "Cơ sở kinh doanh mẫu",
		roads: "Đường phố",
		loadRoads: "Tải lớp đường",
		roadsNote: "Lớp đường gồm 30.444 đoạn, chỉ tải khi cần để trang mở nhanh.",
		heat: "Nền nhiệt mật độ",
		mode: "Nền và góc nhìn",
		light: "Sáng",
		dark: "Tối",
		"3d": "3D",
		sites: "Điểm so sánh (tối đa ba)",
		site: "Điểm",
		addSecond:
			"Chưa có điểm thứ hai. Nạp A/B mẫu, hoặc bấm bản đồ khi đã bật chế độ chọn điểm.",
		remove: "Bỏ điểm",
		lat: "Vĩ độ",
		lon: "Kinh độ",
		nudgeUp: "Dịch lên bắc",
		nudgeDown: "Dịch xuống nam",
		nudgeLeft: "Dịch sang tây",
		nudgeRight: "Dịch sang đông",
		paneA: "Khung A",
		paneB: "Khung B",
		engineToggle: "Động cơ bản đồ",
		engineOpenLayers: "OpenLayers Vệ tinh",
		engineMapLibre: "MapLibre / WeMap",
		linkPanes: "Đồng bộ A/B",
		nudgeMeters: "Bước dịch",
		utm48n: "UTM 48N",
		modeHint: "Áp dụng cho khung MapLibre / WeMap.",
		tableTitle: "Bảng so sánh song song",
		tableHint:
			"Mỗi cột là một điểm, cùng bán kính và cùng ngành. Số đếm lấy từ các lớp đã công bố; dấu — là thiếu dữ liệu, khác với số 0.",
		tableColumn: "Chỉ tiêu",
		competitors: "Đối thủ cùng ngành trong vòng",
		density: "Điểm ghi nhận mỗi km²",
		poiSample: "POI trong vòng (mọi nhóm)",
		companySample: "Cơ sở kinh doanh mẫu trong vòng",
		companyReview: "Cơ sở cần duyệt",
		supportEducation: "Trường học",
		supportLodging: "Lưu trú",
		supportTourism: "Tham quan",
		majorRoad: "Đường chính gần nhất",
		clearance: "Cách biên thành phố",
		beyond: "Vòng vượt ra ngoài ranh thành phố",
		score: "Chỉ số sàng lọc",
		notScored: "Chưa chấm điểm",
		gapMissing: "Thiếu lớp dữ liệu",
		gapOutside: "Ngoài ranh thành phố",
		gapSparse: "Mẫu tham chiếu quá mỏng",
		gapRadius: "Bán kính chưa có bộ tham chiếu",
		gapWeights: "Trọng số chưa đủ 100%",
		gapSector: "Ngành này chưa có bộ tham chiếu ba trục",
		sparseNote:
			"Dưới 10 đối thủ ghi nhận: đọc là mẫu mỏng, không phải thị trường trống.",
		intersectionTitle: "Phần giao của hai vòng",
		intersectionHint:
			"Diện tích giao tính trên cùng bán kính. Điểm chung là số điểm nằm trong cả hai vòng, mỗi điểm đếm một lần; đây là hình học, không phải vùng khách chung.",
		intersectionPair: "Cặp",
		intersectionDistance: "Khoảng cách hai tâm",
		intersectionArea: "Diện tích giao",
		intersectionShare: "Tỉ lệ của một vòng",
		intersectionPoints: "Điểm chung",
		intersectionNone: "Chưa đủ hai điểm để tính phần giao.",
		radarTitle: "Trọng số và radar ba trục",
		radarHint:
			"Trọng số chỉ đổi điểm tổng hợp; radar vẽ bách phân vị của từng trục trong bộ tham chiếu cùng bán kính và cùng ngành.",
		weights: "Trọng số nhu cầu / cạnh tranh / tiếp cận",
		demand: "Chỉ báo nhu cầu",
		competitionShort: "Cạnh tranh",
		access: "Tiếp cận",
		weightsSum: "Tổng trọng số phải đúng 100%.",
		financeTitle: "Hòa vốn trên số bạn nhập",
		financeHint:
			"Chi phí cố định tháng gồm thuê, lương, điện nước và vận hành khác. Fit-out là khoản một lần nên không cộng vào chi phí tháng. Đơn hòa vốn mỗi ngày làm tròn lên; thiếu đầu vào thì dừng, không đoán số.",
		budgetNote:
			"Hành trình demo: mở quán cà phê với 500.000.000 ₫ một lần. Fit-out bạn nhập chiếm {share} ngân sách tham chiếu đó; trang không tự điền giá thuê hay giá bán.",
		fieldLabels: {
			rent: "Thuê mặt bằng mỗi tháng",
			fitOut: "Fit-out một lần",
			payroll: "Lương mỗi tháng",
			utilities: "Điện nước mỗi tháng",
			operations: "Vận hành khác mỗi tháng",
			price: "Giá bình quân mỗi đơn",
			variableCost: "Chi phí biến đổi mỗi đơn",
			days: "Ngày mở mỗi tháng",
			orders: "Đơn mỗi ngày",
		} as Record<FinanceField, string>,
		scenarioLow: "Đơn mỗi ngày — kịch bản thấp (để trống = bằng cơ sở)",
		scenarioHigh: "Đơn mỗi ngày — kịch bản cao (để trống = bằng cơ sở)",
		derivedTitle: "Kết quả tính từ đầu vào trên",
		monthlyFixed: "Chi phí cố định mỗi tháng",
		contribution: "Biên đóng góp mỗi đơn",
		breakEvenPerDay: "Đơn hòa vốn mỗi ngày",
		breakEvenMonth: "Đơn hòa vốn mỗi tháng",
		surplusMonth: "Thặng dư mỗi tháng",
		maxRent: "Thuê tối đa còn hòa vốn",
		rentHeadroom: "Khoản dư thuê mỗi tháng",
		paybackMonths: "Số tháng trả lại fit-out",
		leader: "Đứng đầu theo khoản dư thuê",
		leaderNeedTwo:
			"Cần ít nhất hai điểm đủ đầu vào để xếp hạng; một điểm không phải người dẫn.",
		leaderTie: "Đồng hạng theo khoản dư thuê",
		problems: {
			finite: "Có ô không phải số.",
			negative: "Có ô âm.",
			price: "Chưa nhập giá bình quân mỗi đơn.",
			contribution:
				"Biên đóng góp không dương: giá không lớn hơn chi phí biến đổi.",
			days: "Ngày mở mỗi tháng phải là số nguyên từ 1 đến 31.",
		} as Record<string, string>,
		gaps: "Còn thiếu ô: {fields}",
		scenarioTitle: "Ba kịch bản số đơn mỗi ngày",
		scenarioHint:
			"Kịch bản thấp và cao lấy đúng số bạn nhập cho từng điểm; để trống thì dùng số cơ sở. Không có mức nào do trang tự đặt.",
		scenarioRow: { low: "Thấp", base: "Cơ sở", high: "Cao" },
		scenarioPass: "Đạt hòa vốn",
		scenarioFail: "Thiếu {orders} đơn/ngày",
		sensitivityTitle: "Độ nhạy theo mức thuê",
		sensitivityHint:
			"Mỗi dòng áp cùng một mức tăng thuê cho cả ba điểm, giữ nguyên mọi đầu vào khác. Ô in đậm là điểm cần ít đơn hòa vốn nhất ở dòng đó.",
		sensitivityCell: "{orders} đơn/ngày",
		rentShocks: "Mức thuê",
		problemLabel: "Đầu vào",
		inputsOk: "Đủ đầu vào",
		reversalTitle: "Điều kiện đảo thứ hạng",
		reversalHint:
			"Tính từ chính các ô đã nhập: mức thuê chung, hoặc số đơn mỗi ngày chung, tại đó hai điểm bằng nhau.",
		reversalRent: "Đảo khi thuê {value}",
		reversalRentNone: "Không đảo trong khoảng thuê ≥ 0",
		reversalOrders: "Đảo khi cả hai cùng bán {value} đơn/ngày",
		reversalOrdersNone: "Không đảo theo số đơn: biên mỗi ngày bằng nhau",
		reversalGap: "Chưa đủ đầu vào cho cả hai điểm.",
		reportTitle: "Bản in bằng chứng",
		reportHint:
			"In trang này làm bản ghi: phạm vi, kỳ dữ liệu, đầu vào, kết quả và giới hạn. Nguồn và giấy phép từng lớp nằm ở phần ghi công của trang.",
		print: "In bản bằng chứng",
		reportScope: "Phạm vi đã dùng",
		reportInputs: "Đầu vào tài chính đã nhập",
		reportGeometry: "Hình học được phép công bố",
		reportNoGeometry:
			"Chưa tải lớp ranh giới nên chưa đo được hình học đã công bố.",
		reportGeometryValue:
			"{geometry} km² đo trên ranh giới OCHA COD-AB (CC BY 3.0 IGO), niên giám ({yearbook} km²) trừ diện tích đo: {deficit} km² ({percent}%). Đây là chỉ dấu trên hình đã lược điểm, không phải diện tích địa chính. Lớp GIS Huế 191 không được phát hành: chưa tìm thấy giấy phép tái phân phối và chưa xác minh đơn vị nào.",
		reportPopulation: "Dân số — hai nguồn, không quy đổi",
		reportNoPopulation:
			"Chưa tải hồ sơ phường, xã nên chưa cộng được số dân cư.",
		reportPopulationValue:
			"Niên giám 2025 dẫn trên cổng thành phố: {yearbook} người. Hồ sơ sắp xếp 2025 cộng {wards} đơn vị: {population} người, {area} km². Hai số đo hai khái niệm khác nhau; bản in không cộng, không đổi và không chia tỉ lệ giữa chúng.",
		reportCompetition: "Cạnh tranh đã ghi nhận",
		reportCompetitionValue:
			"Đối thủ cùng ngành, POI trong vòng và điểm kinh doanh mẫu nằm ở bảng so sánh phía trên. Đó là số điểm trong ảnh chụp, không phải pháp nhân, không phải số cơ sở đang mở và không phải doanh thu.",
		reportFinance: "Tài chính",
		reportFinanceAssumption:
			"Mọi số tài chính là giả định người xem tự nhập, không phải bằng chứng thị trường.",
		reportSensitivity: "Độ nhạy thứ hạng theo trọng số",
		reportSensitivityHint:
			"Chấm lại cùng dữ liệu và bán kính dưới năm bộ trọng số cố định. Hạng chỉ so trong từng bộ; điểm không chấm được ghi thiếu chứ không xếp cuối; điểm bằng nhau chia cùng hạng.",
		reportWins: "Số bộ dẫn đầu",
		reportRange: "Khoảng hạng",
		reportStable: "Ổn định",
		reportTies: "Bộ đồng hạng",
		reportMissing: "Bộ thiếu điểm",
		reportCell: "{score} · hạng {rank}",
		reportRankRange: "{best}–{worst}",
		reportYes: "Có",
		reportNo: "Không",
		reportNoCompare:
			"Chưa đủ dữ liệu tham chiếu cùng bán kính và cùng ngành để so hạng.",
		scoreNote: "Hai thang điểm khác nhau, không so trực tiếp",
		scoreNoteValue:
			"Điểm địa bàn dùng sáu tiêu chí mật độ, chuẩn hóa Min–Max trên các địa bàn được xếp thành 0–100. Điểm mặt bằng trên trang này dùng ba trục bách phân vị so với các phường tham chiếu cùng bán kính, cùng ngành. Cả hai chỉ xếp hạng tương đối từ dữ liệu đã công bố, không phải dự báo doanh thu.",
		reportFormulas: "Công thức đã dùng",
		formulas: [
			"Điểm ba trục = (bách phân vị nhu cầu × w₁ + bách phân vị cạnh tranh × w₂ + bách phân vị tiếp cận × w₃) ÷ 100; bách phân vị là hạng giữa của bộ phường tham chiếu cùng bán kính và cùng ngành.",
			"Điểm sáu tiêu chí = Σ (giá trị chuẩn hóa Min–Max 0–100 × trọng số) ÷ 100, chỉ trên các địa bàn được xếp.",
			"Đơn hòa vốn mỗi ngày = làm tròn lên [chi phí cố định ÷ (giá − chi phí biến đổi) ÷ ngày mở].",
			"Thuê tối đa = đơn/ngày × ngày mở × biên − (lương + điện nước + vận hành); số tháng trả fit-out = fit-out ÷ thặng dư tháng, chỉ khi thặng dư dương.",
		],
		reportField: "Việc phải kiểm tại thực địa",
		fieldChecks: [
			"Hợp đồng thuê: giá, thời hạn, tăng giá, tiền cọc, phí quản lý và điều kiện trả mặt bằng.",
			"Mặt bằng thật: diện tích sử dụng, mặt tiền, chỗ đậu xe, bốc xếp và giới hạn giờ mở cửa.",
			"Lưu lượng khách đếm tại chỗ theo giờ, không suy từ số điểm dữ liệu.",
			"Đối thủ gần nhất: giờ mở, thực đơn, giá và khuyến mãi đang áp dụng.",
			"Tư cách pháp lý bên thuê và giấy phép kinh doanh: kiểm qua hồ sơ đăng ký, không qua điểm dữ liệu.",
		],
		reportSources: "Nguồn và giấy phép",
		reportNoBasemap:
			"Bản in không chứa bản đồ nền: khung bản đồ bị ẩn khi in, chỉ còn số, nguồn và giới hạn.",
		reportLimits: "Giới hạn phải đọc kèm",
		reportDataset: "Phiên bản dữ liệu",
		reportSnapshot:
			"Ảnh chụp OSM 03/12/2026, Overture 18/11/2026, hồ sơ hành chính 2025.",
		reportCounts:
			"2.935 POI, trong đó 1.750 điểm có tên; 968 điểm kinh doanh mẫu và 2 điểm cần duyệt. Đây là số dòng của mẫu, không phải tổng cơ sở đang kinh doanh.",
		reportWards: "{count} phường, xã trong phạm vi chọn của phiên",
		limitPoi:
			"Số đếm là điểm đã ghi nhận trong ảnh chụp, không phải số cơ sở thực tế ngoài đường.",
		limitNamed:
			"Bản đồ chỉ vẽ điểm có tên (1.750); bảng đếm cả 2.935 điểm nên hai số không bằng nhau.",
		limitSample:
			"968 điểm kinh doanh mẫu và 2 điểm cần duyệt là điểm dữ liệu, không phải pháp nhân.",
		limitCircle:
			"Vòng tròn là khung đếm, không phải thời gian đi lại, vùng hấp dẫn hay ranh pháp lý.",
		limitFitOut:
			"Fit-out là khoản một lần, không nằm trong chi phí cố định tháng; số tháng trả lại chỉ dùng thặng dư bạn nhập.",
		limitForecast:
			"Không có dự báo doanh thu: đơn hòa vốn và thuê tối đa chỉ là phép chia từ các ô đã nhập.",
		limitUnverified:
			"Điểm đại diện chưa xác minh; phần giao nhau không phải vùng khách chung.",
		limitPrice:
			"Giá thuê, giá bán và số đơn là giả định của bạn, không phải giá thị trường do trang cung cấp.",
		limitRoads:
			"Trục tiếp cận chỉ đếm đoạn đường đã công bố trong vòng; không phải thời gian đi lại và không xét một chiều, cấm rẽ hay cầu.",
		noPois:
			"Chưa tải được lớp POI, nên bảng chỉ báo thiếu dữ liệu thay vì đếm 0.",
		money: "₫",
		months: "tháng",
		km: "km",
		km2: "km²",
		openDays: "ngày",
	},
	en: {
		controls: "Comparison controls",
		loadDemo: "Load sample A/B",
		demoNote:
			"Two public marks in the data: A – Chân Cầu café (107.5616013, 16.4539007) and B – Mọt (107.5983449, 16.4695754). These are comparison marks, not premises for rent.",
		startPick: "Click the map to add a site",
		stopPick: "Picking a site: click to stop",
		pickNote:
			"While on, each click on a map frame adds site C; once three exist it replaces site C.",
		frame: "Reframe A/B",
		frameHint: "Both frames keep one zoom and one radius, and pan together.",
		zoomIn: "Zoom in",
		zoomOut: "Zoom out",
		radius: "Circle radius (km)",
		radiusShared:
			"The radius is shared with the other study pages in this session.",
		radiusScored:
			"The screening score is computed at 0.5 / 1 / 2 km only. The counts hold at every radius.",
		industry: "Industry compared",
		tableScope:
			"The “same-industry competitors in the circle” row counts exactly {industry} within {radius}.",
		radarScope:
			"The radar and its raw key count the whole {sector} sector at the same {radius}; {industry} is only part of that sector, so the raw figure can exceed the table count.",
		roadsGate:
			"The Huế street network has to load once before the access pillar can score and the three-axis radar can draw.",
		roadsGateAction: "Load the road layer now",
		layers: "Layers on the map",
		competition: "Same industry (competitors)",
		amenities: "Amenities: schools, lodging, sights",
		companies: "Sample business sites",
		roads: "Streets",
		loadRoads: "Load the road layer",
		roadsNote:
			"The road layer holds 30,444 segments; it loads only when asked so the page opens fast.",
		heat: "Density heat layer",
		mode: "Basemap and camera",
		light: "Light",
		dark: "Dark",
		"3d": "3D",
		sites: "Compared sites (up to three)",
		site: "Site",
		addSecond:
			"No second site yet. Load sample A/B, or click a map frame with site picking on.",
		remove: "Remove site",
		lat: "Latitude",
		lon: "Longitude",
		nudgeUp: "Nudge north",
		nudgeDown: "Nudge south",
		nudgeLeft: "Nudge west",
		nudgeRight: "Nudge east",
		paneA: "Frame A",
		paneB: "Frame B",
		engineToggle: "Map engine",
		engineOpenLayers: "OpenLayers Satellite",
		engineMapLibre: "MapLibre / WeMap",
		linkPanes: "Sync A/B",
		nudgeMeters: "Nudge step",
		utm48n: "UTM 48N",
		modeHint: "Applies to MapLibre / WeMap panes.",
		tableTitle: "Side-by-side comparison",
		tableHint:
			"Each column is one site at the same radius and industry. Counts come from the published layers; a dash is missing data, not zero.",
		tableColumn: "Metric",
		competitors: "Same-industry competitors in the circle",
		density: "Recorded points per km²",
		poiSample: "POIs in the circle (all groups)",
		companySample: "Sample business sites in the circle",
		companyReview: "Sites needing review",
		supportEducation: "Schools",
		supportLodging: "Lodging",
		supportTourism: "Sights",
		majorRoad: "Nearest main road",
		clearance: "Distance to the city edge",
		beyond: "Circle extends beyond the city boundary",
		score: "Screening score",
		notScored: "Not scored",
		gapMissing: "A data layer is missing",
		gapOutside: "Outside the city boundary",
		gapSparse: "Reference sample too thin",
		gapRadius: "No reference set at this radius",
		gapWeights: "Weights do not add up to 100%",
		gapSector: "This industry has no three-axis reference",
		sparseNote:
			"Fewer than 10 recorded competitors: a thin sample, not an empty market.",
		intersectionTitle: "Where the two circles meet",
		intersectionHint:
			"The overlap is geometry at one radius. A shared point sits inside both circles and is counted once; it is not a shared catchment.",
		intersectionPair: "Pair",
		intersectionDistance: "Distance between centres",
		intersectionArea: "Overlap area",
		intersectionShare: "Share of one circle",
		intersectionPoints: "Shared points",
		intersectionNone: "Two sites are needed to measure an overlap.",
		radarTitle: "Weights and the three-axis radar",
		radarHint:
			"Only the combined score changes with the weights; the radar draws each axis percentile against the reference set at the same radius and industry.",
		weights: "Demand / competition / access weights",
		demand: "Demand proxy",
		competitionShort: "Competition",
		access: "Access",
		weightsSum: "The weights must add up to exactly 100%.",
		financeTitle: "Break-even on your own numbers",
		financeHint:
			"Monthly fixed costs are rent, payroll, utilities and other operations. Fit-out is one-time, so it stays out of the month. Break-even orders a day are rounded up; a missing input stops the arithmetic instead of guessing.",
		budgetNote:
			"Demo journey: opening a café with 500,000,000 ₫ up front. The fit-out you enter is {share} of that reference budget; the page never fills a rent or a price for you.",
		fieldLabels: {
			rent: "Rent a month",
			fitOut: "One-time fit-out",
			payroll: "Payroll a month",
			utilities: "Utilities a month",
			operations: "Other operations a month",
			price: "Average price an order",
			variableCost: "Variable cost an order",
			days: "Open days a month",
			orders: "Orders a day",
		} as Record<FinanceField, string>,
		scenarioLow: "Orders a day — low scenario (blank = base)",
		scenarioHigh: "Orders a day — high scenario (blank = base)",
		derivedTitle: "What the inputs above produce",
		monthlyFixed: "Fixed cost a month",
		contribution: "Contribution an order",
		breakEvenPerDay: "Break-even orders a day",
		breakEvenMonth: "Break-even orders a month",
		surplusMonth: "Monthly surplus",
		maxRent: "Maximum rent that still breaks even",
		rentHeadroom: "Rent headroom a month",
		paybackMonths: "Months to repay the fit-out",
		leader: "Leads on rent headroom",
		leaderNeedTwo:
			"At least two sites with complete inputs are needed to rank; one site alone is not a leader.",
		leaderTie: "Tied on rent headroom",
		problems: {
			finite: "A box is not a number.",
			negative: "A box is negative.",
			price: "The average price an order is missing.",
			contribution:
				"The contribution is not positive: the price does not exceed the variable cost.",
			days: "Open days a month must be a whole number from 1 to 31.",
		} as Record<string, string>,
		gaps: "Still missing: {fields}",
		scenarioTitle: "Three order scenarios",
		scenarioHint:
			"Low and high use exactly the number you typed for that site; blank falls back to the base. The page never adds a level of its own.",
		scenarioRow: { low: "Low", base: "Base", high: "High" },
		scenarioPass: "Breaks even",
		scenarioFail: "{orders} orders/day short",
		sensitivityTitle: "Sensitivity to rent",
		sensitivityHint:
			"Each row applies one rent increase to all three sites and keeps every other input. The bold cell needs the fewest break-even orders on that row.",
		sensitivityCell: "{orders} orders/day",
		rentShocks: "Rent level",
		problemLabel: "Inputs",
		inputsOk: "Inputs complete",
		reversalTitle: "When the order flips",
		reversalHint:
			"Computed from the boxes you filled: the rent change, or the shared order level, at which two sites tie.",
		reversalRent: "Flips when rent changes {value}",
		reversalRentNone: "No flip while rent stays at or above zero",
		reversalOrders: "Flips when both sell {value} orders/day",
		reversalOrdersNone: "No flip on orders: the daily contribution is equal",
		reversalGap: "Both sites need complete inputs.",
		reportTitle: "Printable evidence report",
		reportHint:
			"Print this page as the record: scope, data period, inputs, results and limits. Source and licence for each layer sit in the page's attribution block.",
		print: "Print the evidence report",
		reportScope: "Scope used",
		reportInputs: "Financial inputs entered",
		reportGeometry: "Geometry that may be published",
		reportNoGeometry:
			"The boundary layer did not load, so the published geometry could not be measured.",
		reportGeometryValue:
			"{geometry} km² measured on the OCHA COD-AB rings (CC BY 3.0 IGO), yearbook ({yearbook} km²) minus measured area: {deficit} km² ({percent}%). That is an indicator on simplified geometry, not a cadastral measurement. Huế GIS layer 191 is not released: no redistribution licence was found and no entity is verified.",
		reportPopulation: "Population — two sources, no conversion",
		reportNoPopulation:
			"The ward profiles did not load, so the population could not be summed.",
		reportPopulationValue:
			"The 2025 yearbook cited by the city portal: {yearbook} people. The 2025 reorganisation profiles over {wards} units: {population} people and {area} km². The two count different things; this report never adds, converts or ratio-links them.",
		reportCompetition: "Recorded competition",
		reportCompetitionValue:
			"Same-industry competitors, POIs in the circle and sample business sites sit in the comparison table above. They are points in the snapshot, not legal entities, not the number of open businesses and not revenue.",
		reportFinance: "Finance",
		reportFinanceAssumption:
			"Every financial figure is the reader's own assumption, not market evidence.",
		reportSensitivity: "Rank sensitivity to the weights",
		reportSensitivityHint:
			"The same data and radius are re-scored under five fixed weight sets. Ranks compare inside one set only; an unplaced site reads as missing rather than last, and equal scores share a rank.",
		reportWins: "Sets led",
		reportRange: "Rank range",
		reportStable: "Stable",
		reportTies: "Sets tied",
		reportMissing: "Sets missing",
		reportCell: "{score} · rank {rank}",
		reportRankRange: "{best}–{worst}",
		reportYes: "Yes",
		reportNo: "No",
		reportNoCompare:
			"No reference at this radius and sector, so no ranks can be compared.",
		scoreNote: "Two different scales, never compared directly",
		scoreNoteValue:
			"The area score uses six density criteria normalised Min–Max across ranked areas to 0–100. The site score on this page uses three percentile axes against reference wards at the same radius and the same sector. Both rank published data relatively and neither forecasts revenue.",
		reportFormulas: "Formulas used",
		formulas: [
			"Score = (demand percentile × w₁ + competition percentile × w₂ + access percentile × w₃) ÷ 100; a percentile is the midrank within the reference wards at the same radius and sector.",
			"The six-criterion area score = Σ (Min–Max normalised value 0–100 × weight) ÷ 100, over ranked areas only.",
			"Break-even orders a day = ceil [fixed cost ÷ (price − variable cost) ÷ open days].",
			"Maximum rent = orders a day × open days × contribution − (payroll + utilities + operations); payback months = fit-out ÷ monthly surplus, only while the surplus is positive.",
		],
		reportField: "What fieldwork must check",
		fieldChecks: [
			"Lease contract: rent, term, escalations, deposit, management fees and hand-back terms.",
			"The premises themselves: usable area, frontage, parking, loading and permitted opening hours.",
			"Footfall counted on site by hour; never inferred from the number of data points.",
			"Nearest competitors: opening hours, menu, prices and promotions actually running.",
			"The tenant's legal identity and business registration: check the registry, not a data point.",
		],
		reportSources: "Sources and licences",
		reportNoBasemap:
			"The printout carries no basemap: the map frames are hidden when printing, leaving only figures, sources and limits.",
		reportLimits: "Limits to read alongside",
		reportDataset: "Dataset version",
		reportSnapshot:
			"OSM snapshot 03/12/2026, Overture 18/11/2026, 2025 administrative record.",
		reportCounts:
			"2,935 POIs, of which 1,750 carry a name; 968 sample business sites and 2 needing review. These are the sample's rows, not every operating business.",
		reportWards: "{count} wards or communes selected in this session",
		limitPoi:
			"The counts are points recorded in the snapshot, not businesses on the street.",
		limitNamed:
			"The map draws named points only (1,750); the table counts all 2,935, so the two numbers differ.",
		limitSample:
			"The 968 sample business sites and 2 review points are data points, never legal entities.",
		limitCircle:
			"A circle is a counting frame, not a travel time, a catchment or a legal boundary.",
		limitFitOut:
			"Fit-out is one-time and excluded from monthly fixed costs; the payback months use only the surplus you entered.",
		limitForecast:
			"No revenue forecast: break-even and the maximum rent are divisions over the boxes you typed.",
		limitUnverified:
			"Representative points are unverified, and an overlap is not a shared catchment.",
		limitPrice:
			"Rent, price and orders are your assumptions, not market prices supplied by the page.",
		limitRoads:
			"The access axis only counts published road segments inside the circle; it is not travel time and does not model one-way streets, turn bans or bridges.",
		noPois:
			"The POI layer did not load, so the table reports missing data instead of counting zero.",
		money: "₫",
		months: "months",
		km: "km",
		km2: "km²",
		openDays: "days",
	},
} as const;

function blankDraft(): FinanceDraft {
	return Object.fromEntries(
		financeFields.map((field) => [field, ""]),
	) as FinanceDraft;
}

function draftRows(
	finance: readonly CompareFinance[] | undefined,
	count: number,
): FinanceDraft[] {
	const rows: FinanceDraft[] = [];
	for (let index = 0; index < count; index += 1) {
		const input = finance?.[index];
		rows.push(
			input
				? (Object.fromEntries(
						financeFields.map((field) => [field, String(input[field])]),
					) as FinanceDraft)
				: blankDraft(),
		);
	}
	return rows;
}

function resize<T>(rows: readonly T[], count: number, blank: T): T[] {
	const next = rows.slice(0, count);
	while (next.length < count) next.push(blank);
	return next;
}

/** Point counts per company verification level inside the circle. */
function companyCounts(data: Data, center: Coordinates, radiusKm: number) {
	let sample = 0;
	let review = 0;
	for (const feature of data.companies?.features ?? []) {
		const point = coordinatesOf(feature);
		if (!point || !(distanceKm(center, point) <= radiusKm)) continue;
		const props = pointProperties(feature);
		if (props.verification === "review") review += 1;
		else if (props.sample) sample += 1;
	}
	return { sample, review };
}

function finitePoint(point: Coordinates): boolean {
	return (
		Number.isFinite(point.lon) &&
		Number.isFinite(point.lat) &&
		Math.abs(point.lat) <= 90 &&
		Math.abs(point.lon) <= 180
	);
}

/**
 * The published reference sectors, and only those. Cafés and restaurants are the
 * food sector, hotels lodging; schools and tourism have no three-axis reference,
 * so they read as unscored instead of borrowing another sector's percentiles.
 */
function sectorOf(industry: string): Sector | null {
	if (industry === "cafe" || industry === "restaurant") return "food";
	if (industry === "hotel") return "lodging";
	return null;
}

function wrapWemapCamera(map: WemapMap): ComparePaneCamera {
	return {
		getCenter: () => map.getCenter(),
		getZoom: () => map.getZoom(),
		jumpTo: (options) => map.jumpTo(options),
		onMove: (listener) => {
			map.on("move", listener);
			return () => map.off("move", listener);
		},
		onMoveEnd: (listener) => {
			map.on("moveend", listener);
			return () => map.off("moveend", listener);
		},
	};
}

/**
 * Linked panes: one zoom, one pan offset. Each frame keeps its own site centred,
 * so the same circle is the same size in both and a drag on one moves the other
 * by the same offset instead of showing the same view twice.
 */
function linkPanes(
	a: ComparePaneCamera,
	b: ComparePaneCamera,
	baseA: Coordinates,
	baseB: Coordinates,
	onSettle: (zoom: number) => void,
): () => void {
	let busy = false;
	const same = (left: number, right: number) => Math.abs(left - right) < 1e-9;
	const follower = (
		from: ComparePaneCamera,
		fromBase: Coordinates,
		to: ComparePaneCamera,
		toBase: Coordinates,
	) => {
		return () => {
			if (busy) return;
			const center = from.getCenter();
			const zoom = from.getZoom();
			const target: [number, number] = [
				toBase.lon + center.lng - fromBase.lon,
				toBase.lat + center.lat - fromBase.lat,
			];
			const current = to.getCenter();
			if (
				same(current.lng, target[0]) &&
				same(current.lat, target[1]) &&
				same(to.getZoom(), zoom)
			)
				return;
			busy = true;
			to.jumpTo({ center: target, zoom });
			busy = false;
		};
	};
	const followA = follower(a, baseA, b, baseB);
	const followB = follower(b, baseB, a, baseA);
	const settle = () => onSettle(a.getZoom());
	const offMoveA = a.onMove(followA);
	const offMoveB = b.onMove(followB);
	const offEndA = a.onMoveEnd(settle);
	const offEndB = b.onMoveEnd(settle);
	return () => {
		offMoveA();
		offMoveB();
		offEndA();
		offEndB();
	};
}

export function Compare({
	locale,
	onlineBasemap,
	googleMaps,
	data,
	scope,
	update,
	loadRoads,
}: StudyProps) {
	const text = copy[locale];
	const sites = useMemo(
		() => scope.centers.slice(0, maxSites),
		[scope.centers],
	);
	const sector = sectorOf(scope.industry);

	const financeRef = useRef<{ remove: (index: number) => void }>(null);
	const [weightsDraft, setWeightsDraft] = useState<Record<
		keyof Pillars,
		string
	> | null>(null);
	const [showCompetition, setShowCompetition] = useState(true);
	const [showAmenities, setShowAmenities] = useState(true);
	const [showCompanies, setShowCompanies] = useState(true);
	const [showRoads, setShowRoads] = useState(false);
	// The gate's button loads the 30k-segment file; the switch above it was still
	// off afterwards, so the layer the reader paid for never reached the canvas.
	useEffect(() => {
		if (data.roads) setShowRoads(true);
	}, [data.roads]);
	const [heat, setHeat] = useState(false);
	const [mapMode, setMapMode] = useState<HueMapMode>("light");
	const [paneEngines, setPaneEngines] = useState<[PaneEngine, PaneEngine]>([
		"openlayers",
		"openlayers",
	]);
	const [linked, setLinked] = useState(true);
	const [nudgeMeters, setNudgeMeters] = useState<number>(20);
	const [zoom, setZoom] = useState(15);
	const [picking, setPicking] = useState(false);
	const [cameras, setCameras] = useState<
		[ComparePaneCamera | null, ComparePaneCamera | null]
	>([null, null]);

	const updateRef = useRef(update);
	updateRef.current = update;

	/* ------------------------------------------------------------- geometry */

	const hasPois = Boolean(data.pois);
	const poiPoints = useMemo(
		() =>
			(data.pois?.features ?? [])
				.map(coordinatesOf)
				.filter((point): point is Coordinates => point !== null),
		[data.pois],
	);

	const filtered = useMemo(
		() => filterIndustry(data, scope.industry),
		[data, scope.industry],
	);

	const analyses = useMemo(
		() =>
			sites.map((center) =>
				analyzeSurveyCenter(
					data,
					scope.industry,
					center,
					scope.radiusKm,
					filtered,
				),
			),
		[data, sites, scope.industry, scope.radiusKm, filtered],
	);

	const companyRows = useMemo(
		() => sites.map((center) => companyCounts(data, center, scope.radiusKm)),
		[data, sites, scope.radiusKm],
	);

	const poiCounts = useMemo(
		() =>
			sites.map(
				(center) =>
					poiPoints.filter(
						(point) => distanceKm(center, point) <= scope.radiusKm,
					).length,
			),
		[sites, poiPoints, scope.radiusKm],
	);

	const pairs = useMemo(() => {
		const rows: {
			from: number;
			to: number;
			distanceKm: number;
			overlapKm2: number;
			share: number;
			shared: number;
		}[] = [];
		for (let from = 0; from < sites.length; from += 1) {
			for (let to = from + 1; to < sites.length; to += 1) {
				const overlap = circleOverlap(sites[from], sites[to], scope.radiusKm);
				rows.push({
					from,
					to,
					distanceKm: overlap.distanceKm,
					overlapKm2: overlap.overlapKm2,
					share: overlap.shareOfSmaller,
					shared: sharedPoints(
						sites[from],
						sites[to],
						scope.radiusKm,
						poiPoints,
					),
				});
			}
		}
		return rows;
	}, [sites, scope.radiusKm, poiPoints]);

	/* --------------------------------------------------------------- scoring */

	const scoreable =
		sector !== null &&
		(scoredRadii as readonly number[]).includes(scope.radiusKm);
	const weights: Pillars = weightsDraft
		? {
				demand: Number(weightsDraft.demand),
				competition: Number(weightsDraft.competition),
				access: Number(weightsDraft.access),
			}
		: sector
			? siteWeights[sector]
			: { demand: 40, competition: 35, access: 25 };
	const scored = useMemo(() => {
		if (!scoreable || !sector) return null;
		return scoreSites(
			data,
			sites.map((center, index) => ({
				lon: center.lon,
				lat: center.lat,
				name: `${text.site} ${letters[index] ?? "?"}`,
			})),
			sector,
			scope.radiusKm,
			weights,
		);
	}, [scoreable, sector, sites, data, scope.radiusKm, weights, text.site]);

	/** The radar only draws when at least one site carries percentiles. */
	const radarResults = useMemo(
		() => (scored?.some((result) => result.percentiles) ? scored : null),
		[scored],
	);

	/**
	 * The same sites re-scored under the five fixed weight sets, so the report
	 * prints a rank per set and whether the order survives. Null when the page has
	 * no percentile reference to score against at all.
	 */
	const sensitivity = useMemo(() => {
		if (sites.length < 2 || !scoreable || !sector) return null;
		const pins = sites.map((center, index) => ({
			lon: center.lon,
			lat: center.lat,
			name: `${text.site} ${letters[index] ?? "?"}`,
		}));
		return weightSensitivity(
			sensitivityWeights.map((weights) => ({
				weights,
				scores: scoreSites(data, pins, sector, scope.radiusKm, weights).map(
					(result) => result.score,
				),
			})),
		);
	}, [scoreable, sector, data, sites, scope.radiusKm, text.site]);

	/* ------------------------------------------------------------------ maps */

	const mapData = useMemo(() => {
		if ((!showCompetition && !showAmenities) || !data.pois) return data;
		const features = data.pois.features.filter((feature) => {
			if (showCompetition && matchesIndustry(feature, scope.industry))
				return true;
			if (
				showAmenities &&
				(amenityGroups as readonly string[]).includes(
					poiGroup(pointProperties(feature).kind),
				)
			)
				return true;
			return false;
		});
		return { ...data, pois: { ...data.pois, features } };
	}, [data, showCompetition, showAmenities, scope.industry]);

	const visible: Partial<Record<Layer, boolean>> = useMemo(
		() => ({
			city: true,
			wards: true,
			roads: showRoads && Boolean(data.roads),
			pois: true,
			companies: showCompanies,
			population: false,
		}),
		[showRoads, data.roads, showCompanies],
	);
	const pointMode: PointMode = heat ? "heat" : "points";

	const readyCameraA = useCallback((camera: ComparePaneCamera | null) => {
		setCameras((current) =>
			current[0] === camera ? current : [camera, current[1]],
		);
	}, []);
	const readyCameraB = useCallback((camera: ComparePaneCamera | null) => {
		setCameras((current) =>
			current[1] === camera ? current : [current[0], camera],
		);
	}, []);
	const readyWemapA = useCallback(
		(map: WemapMap | null) => {
			readyCameraA(map ? wrapWemapCamera(map) : null);
		},
		[readyCameraA],
	);
	const readyWemapB = useCallback(
		(map: WemapMap | null) => {
			readyCameraB(map ? wrapWemapCamera(map) : null);
		},
		[readyCameraB],
	);
	const setPaneEngine = useCallback((index: number, next: PaneEngine) => {
		setPaneEngines((current) => {
			if (current[index] === next) return current;
			return index === 0 ? [next, current[1]] : [current[0], next];
		});
		setCameras((current) =>
			index === 0 ? [null, current[1]] : [current[0], null],
		);
	}, []);

	useEffect(() => {
		const [a, b] = cameras;
		if (!linked || !a || !b || sites.length < 2) return;
		return linkPanes(a, b, sites[0], sites[1], setZoom);
	}, [linked, cameras, sites]);

	const jumpBoth = useCallback(
		(patch: { zoom?: number }) => {
			for (const camera of cameras) camera?.jumpTo(patch);
		},
		[cameras],
	);

	const reframe = useCallback(() => {
		for (let index = 0; index < 2; index += 1) {
			const camera = cameras[index];
			const center = sites[index];
			if (camera && center) {
				camera.jumpTo({ center: [center.lon, center.lat], zoom });
			}
		}
	}, [cameras, sites, zoom]);

	/* ----------------------------------------------------------- site edits */

	const moveSite = useCallback(
		(index: number, point: Coordinates) => {
			if (!finitePoint(point)) return;
			const next = sites.map((site, at) => (at === index ? point : site));
			updateRef.current({ centers: next });
		},
		[sites],
	);

	const addSite = useCallback(
		(point: Coordinates) => {
			if (!finitePoint(point)) return;
			const next =
				sites.length >= maxSites
					? [...sites.slice(0, maxSites - 1), point]
					: [...sites, point];
			updateRef.current({ centers: next });
		},
		[sites],
	);

	const removeSite = useCallback(
		(index: number) => {
			financeRef.current?.remove(index);
			updateRef.current({
				centers: sites.filter((_, at) => at !== index),
			});
		},
		[sites],
	);

	/**
	 * One array and one mover per frame, held across renders so a finance
	 * keystroke leaves both memoised map panes exactly as they were.
	 */
	const paneCenters = useMemo(
		() => [sites[0] ? [sites[0]] : noCenter, sites[1] ? [sites[1]] : noCenter],
		[sites],
	);
	const pinMovers = useMemo(
		() =>
			sites.map(
				(_, index) => (_pin: number, point: Coordinates) =>
					moveSite(index, point),
			),
		[sites, moveSite],
	);

	/* ------------------------------------------------------------ formatting */

	/** A count with no POI layer is missing data, never a zero. */
	const count = (value: number | null, digits = 0) =>
		hasPois ? number(value, digits) : "—";
	const number = (value: number | null, digits = 0) =>
		value === null
			? "—"
			: formatNumber(locale, value, { maximumFractionDigits: digits });

	const km = (value: number | null, digits = 2) =>
		value === null ? "—" : `${number(value, digits)} ${text.km}`;
	const fill = (template: string, values: Record<string, string>) =>
		template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");

	const radiusChoices = useMemo(() => {
		const choices: number[] = [...radiusOptions];
		if (!choices.includes(scope.radiusKm)) choices.push(scope.radiusKm);
		return choices.sort((left, right) => left - right);
	}, [scope.radiusKm]);

	const panes = [sites[0], sites[1]] as const;

	/* --------------------------------------------------------------- render */

	return (
		<div className="study-compare">
			<div className="study-grid">
				<div className="study-compare-maps study-compare-noprint">
					{panes.map((center, index) => (
						<div
							className="study-compare-pane"
							key={index === 0 ? "pane-a" : "pane-b"}
						>
							<div className="study-compare-pane-head">
								<span className="study-compare-pane-label">
									{index === 0 ? text.paneA : text.paneB} · {letters[index]} ·{" "}
									{km(scope.radiusKm)}
								</span>
								<div
									className="study-compare-engine-toggle"
									role="group"
									aria-label={`${text.engineToggle} ${letters[index]}`}
								>
									<button
										type="button"
										aria-pressed={paneEngines[index] === "openlayers"}
										onClick={() => setPaneEngine(index, "openlayers")}
									>
										{text.engineOpenLayers}
									</button>
									<button
										type="button"
										aria-pressed={paneEngines[index] === "maplibre"}
										onClick={() => setPaneEngine(index, "maplibre")}
									>
										{text.engineMapLibre}
									</button>
								</div>
							</div>
							{center ? (
								<StudyPointReadout
									locale={locale}
									point={center}
									data={data}
									pin={letters[index]}
								/>
							) : null}
							{center || index === 0 ? (
								<div className="study-compare-map">
									{paneEngines[index] === "openlayers" ? (
										<OpenLayersCompareMap
											locale={locale}
											data={mapData}
											centers={paneCenters[index]}
											radiusKm={scope.radiusKm}
											focus={center}
											zoom={zoom}
											pinOffset={index}
											pointMode={pointMode}
											visible={visible}
											onCameraReady={index === 0 ? readyCameraA : readyCameraB}
											onMovePin={center ? pinMovers[index] : undefined}
											onPick={picking ? addSite : undefined}
											label={placeDetail(
												locale,
												`${text.site} ${letters[index]} · ${index === 0 ? text.paneA : text.paneB}`,
												center ?? null,
												data,
											)}
										/>
									) : (
										<StudyMap
											data={mapData}
											onlineBasemap={onlineBasemap}
											googleMaps={googleMaps}
											centers={paneCenters[index]}
											radiusKm={scope.radiusKm}
											focus={center}
											zoom={zoom}
											mapMode={mapMode}
											onMapModeChange={setMapMode}
											pinOffset={index}
											pointMode={pointMode}
											visible={visible}
											onMapReady={index === 0 ? readyWemapA : readyWemapB}
											onMovePin={center ? pinMovers[index] : undefined}
											onPick={picking ? addSite : undefined}
											label={placeDetail(
												locale,
												`${text.site} ${letters[index]} · ${index === 0 ? text.paneA : text.paneB}`,
												center ?? null,
												data,
											)}
										/>
									)}
								</div>
							) : (
								<p className="study-compare-placeholder">{text.addSecond}</p>
							)}
						</div>
					))}
				</div>

				<section className="study-panel study-compare-noprint">
					<h2 className="study-compare-panel-title">{text.controls}</h2>
					<div className="study-actions">
						<button
							type="button"
							onClick={() => updateRef.current({ centers: demoCenters })}
						>
							{text.loadDemo}
						</button>
						<button
							type="button"
							aria-pressed={picking}
							onClick={() => setPicking((on) => !on)}
						>
							{picking ? text.stopPick : text.startPick}
						</button>
						<button
							type="button"
							onClick={reframe}
							disabled={sites.length < 1 || (!cameras[0] && !cameras[1])}
						>
							{text.frame}
						</button>
						<button
							type="button"
							aria-pressed={linked}
							onClick={() => setLinked((on) => !on)}
						>
							{text.linkPanes}
						</button>
						<button
							type="button"
							onClick={() => jumpBoth({ zoom: Math.min(20, zoom + 1) })}
							aria-label={text.zoomIn}
						>
							+
						</button>
						<button
							type="button"
							onClick={() => jumpBoth({ zoom: Math.max(8, zoom - 1) })}
							aria-label={text.zoomOut}
						>
							−
						</button>
					</div>
					<p className="hue-hint">{text.demoNote}</p>
					<p className="hue-hint">{text.pickNote}</p>
					<p className="hue-hint">{text.frameHint}</p>

					<fieldset className="study-compare-fieldset">
						<legend>{text.radius}</legend>
						<div className="study-actions">
							{radiusChoices.map((choice) => (
								<button
									type="button"
									key={choice}
									aria-pressed={choice === scope.radiusKm}
									onClick={() => updateRef.current({ radiusKm: choice })}
								>
									{km(choice)}
								</button>
							))}
						</div>
						<p className="hue-hint">{text.radiusShared}</p>
						{!scoreable && <p className="hue-hint">{text.radiusScored}</p>}
					</fieldset>

					<fieldset className="study-compare-fieldset">
						<legend>{text.industry}</legend>
						<label className="study-compare-field">
							<span>{text.industry}</span>
							<select
								value={scope.industry}
								onChange={(event) =>
									updateRef.current({
										industry: event.target.value as (typeof industries)[number],
									})
								}
							>
								{industries.map((industry) => (
									<option key={industry} value={industry}>
										{industryLabel(industry, locale)}
									</option>
								))}
							</select>
						</label>
					</fieldset>

					<fieldset className="study-compare-fieldset">
						<legend>{text.layers}</legend>
						<label className="study-compare-check">
							<input
								type="checkbox"
								checked={showCompetition}
								onChange={(event) => setShowCompetition(event.target.checked)}
							/>
							<span>{text.competition}</span>
						</label>
						<label className="study-compare-check">
							<input
								type="checkbox"
								checked={showAmenities}
								onChange={(event) => setShowAmenities(event.target.checked)}
							/>
							<span>{text.amenities}</span>
						</label>
						<label className="study-compare-check">
							<input
								type="checkbox"
								checked={showCompanies}
								onChange={(event) => setShowCompanies(event.target.checked)}
							/>
							<span>{text.companies}</span>
						</label>
						<label className="study-compare-check">
							<input
								type="checkbox"
								checked={showRoads && Boolean(data.roads)}
								disabled={!data.roads}
								onChange={(event) => setShowRoads(event.target.checked)}
							/>
							<span>{text.roads}</span>
						</label>
						{!data.roads && (
							<button type="button" onClick={loadRoads}>
								{text.loadRoads}
							</button>
						)}
						{!data.roads && <p className="hue-hint">{text.roadsNote}</p>}
						<label className="study-compare-check">
							<input
								type="checkbox"
								checked={heat}
								onChange={(event) => setHeat(event.target.checked)}
							/>
							<span>{text.heat}</span>
						</label>
					</fieldset>

					<fieldset className="study-compare-fieldset">
						<legend>{text.mode}</legend>
						<div className="study-actions">
							{modeChoices.map((mode) => (
								<button
									type="button"
									key={mode}
									aria-pressed={mapMode === mode}
									onClick={() => setMapMode(mode)}
								>
									{text[mode]}
								</button>
							))}
						</div>
						<p className="hue-hint">{text.modeHint}</p>
					</fieldset>

					<fieldset className="study-compare-fieldset">
						<legend>{text.sites}</legend>
						{sites.length === 0 && <p className="hue-hint">{text.addSecond}</p>}
						{sites.length > 0 && (
							<div className="study-compare-nudge-step">
								<span>{text.nudgeMeters}</span>
								<div className="study-actions study-compare-nudge">
									{nudgeMeterOptions.map((step) => (
										<button
											type="button"
											key={step}
											aria-pressed={nudgeMeters === step}
											onClick={() => setNudgeMeters(step)}
										>
											{step} m
										</button>
									))}
								</div>
							</div>
						)}
						<ol className="study-compare-sites">
							{sites.map((site, index) => {
								const utm = projectToUtm48N(site.lon, site.lat);
								return (
									<li key={letters[index] ?? index}>
										<div className="study-compare-site-head">
											<strong>
												{letters[index]} ·{" "}
												{formatNumber(locale, site.lat, {
													maximumFractionDigits: 5,
												})}
												,{" "}
												{formatNumber(locale, site.lon, {
													maximumFractionDigits: 5,
												})}
											</strong>
											<button
												type="button"
												onClick={() => removeSite(index)}
												aria-label={`${text.remove} ${letters[index]}`}
											>
												{text.remove}
											</button>
										</div>
										{utm ? (
											<p className="study-compare-site-utm">
												{text.utm48n}: {utm.formatted}
											</p>
										) : null}
										<div className="study-compare-site-grid">
											<label className="study-compare-field">
												<span>{text.lat}</span>
												<input
													type="number"
													step={0.0001}
													value={site.lat}
													onChange={(event) =>
														moveSite(index, {
															...site,
															lat: Number(event.target.value),
														})
													}
												/>
											</label>
											<label className="study-compare-field">
												<span>{text.lon}</span>
												<input
													type="number"
													step={0.0001}
													value={site.lon}
													onChange={(event) =>
														moveSite(index, {
															...site,
															lon: Number(event.target.value),
														})
													}
												/>
											</label>
										</div>
										<div className="study-actions study-compare-nudge">
											<button
												type="button"
												aria-label={`${text.nudgeUp} ${letters[index]}`}
												onClick={() =>
													moveSite(index, nudgeByMeters(site, 0, nudgeMeters))
												}
											>
												↑
											</button>
											<button
												type="button"
												aria-label={`${text.nudgeDown} ${letters[index]}`}
												onClick={() =>
													moveSite(index, nudgeByMeters(site, 0, -nudgeMeters))
												}
											>
												↓
											</button>
											<button
												type="button"
												aria-label={`${text.nudgeLeft} ${letters[index]}`}
												onClick={() =>
													moveSite(index, nudgeByMeters(site, -nudgeMeters, 0))
												}
											>
												←
											</button>
											<button
												type="button"
												aria-label={`${text.nudgeRight} ${letters[index]}`}
												onClick={() =>
													moveSite(index, nudgeByMeters(site, nudgeMeters, 0))
												}
											>
												→
											</button>
											<span className="study-compare-nudge-badge">
												±{nudgeMeters} m
											</span>
										</div>
									</li>
								);
							})}
						</ol>
					</fieldset>
				</section>
			</div>

			<section className="study-section" aria-labelledby="study-compare-table">
				<h2 id="study-compare-table">{text.tableTitle}</h2>
				<p className="hue-hint">{text.tableHint}</p>
				<p className="hue-hint">
					{fill(text.tableScope, {
						industry: industryLabel(scope.industry, locale),
						radius: km(scope.radiusKm),
					})}
				</p>
				{!data.pois && <p className="hue-hint">{text.noPois}</p>}
				<div className="study-table">
					<table>
						<thead>
							<tr>
								<th scope="col">{text.tableColumn}</th>
								{sites.map((site, index) => (
									<th scope="col" key={`${site.lon}-${site.lat}-head`}>
										{letters[index] ?? "?"}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							<tr>
								<th scope="row">{text.competitors}</th>
								{sites.map((site, index) => {
									const analysis = analyses[index];
									return (
										<td key={`${site.lon}-${site.lat}-competitors`}>
											{count(analysis?.competitors.length ?? null)}
										</td>
									);
								})}
							</tr>
							<tr>
								<th scope="row">{text.density}</th>
								{sites.map((site, index) => (
									<td key={`${site.lon}-${site.lat}-density`}>
										{number(analyses[index]?.densityPerKm2 ?? null, 1)}
									</td>
								))}
							</tr>
							<tr>
								<th scope="row">{text.poiSample}</th>
								{sites.map((site, index) => (
									<td key={`${site.lon}-${site.lat}-pois`}>
										{count(poiCounts[index] ?? null)}
									</td>
								))}
							</tr>
							<tr>
								<th scope="row">{text.companySample}</th>
								{sites.map((site, index) => (
									<td key={`${site.lon}-${site.lat}-companies`}>
										{count(companyRows[index]?.sample ?? null)}
									</td>
								))}
							</tr>
							<tr>
								<th scope="row">{text.companyReview}</th>
								{sites.map((site, index) => (
									<td key={`${site.lon}-${site.lat}-review`}>
										{count(companyRows[index]?.review ?? null)}
									</td>
								))}
							</tr>
							<tr>
								<th scope="row">{text.supportEducation}</th>
								{sites.map((site, index) => (
									<td key={`${site.lon}-${site.lat}-education`}>
										{count(analyses[index]?.support.education ?? null)}
									</td>
								))}
							</tr>
							<tr>
								<th scope="row">{text.supportLodging}</th>
								{sites.map((site, index) => (
									<td key={`${site.lon}-${site.lat}-lodging`}>
										{count(analyses[index]?.support.lodging ?? null)}
									</td>
								))}
							</tr>
							<tr>
								<th scope="row">{text.supportTourism}</th>
								{sites.map((site, index) => (
									<td key={`${site.lon}-${site.lat}-tourism`}>
										{count(analyses[index]?.support.tourism ?? null)}
									</td>
								))}
							</tr>
							<tr>
								<th scope="row">{text.majorRoad}</th>
								{sites.map((site, index) => {
									const road = analyses[index]?.roads[0];
									return (
										<td key={`${site.lon}-${site.lat}-road`}>
											{road
												? `${road.name || road.kind} · ${number(road.meters)} m`
												: data.roads
													? "—"
													: text.gapMissing}
										</td>
									);
								})}
							</tr>
							<tr>
								<th scope="row">{text.clearance}</th>
								{sites.map((site, index) => {
									const analysis = analyses[index];
									return (
										<td key={`${site.lon}-${site.lat}-clearance`}>
											{analysis?.insideTerritory === false
												? text.gapOutside
												: km(analysis?.clearanceKm ?? null)}
											{analysis?.extendsBeyondTerritory
												? ` · ${text.beyond}`
												: ""}
										</td>
									);
								})}
							</tr>
							<tr>
								<th scope="row">{text.score}</th>
								{sites.map((site, index) => {
									const result = scored?.[index];
									if (!result)
										return (
											<td key={`${site.lon}-${site.lat}-score`}>
												{sector ? text.gapRadius : text.gapSector}
											</td>
										);
									const label =
										result.score === null
											? (result.reason && gapReason(result.reason, text)) ||
												text.notScored
											: number(result.score, 1);
									return <td key={`${site.lon}-${site.lat}-score`}>{label}</td>;
								})}
							</tr>
						</tbody>
					</table>
				</div>
				<p className="hue-hint">{text.sparseNote}</p>
			</section>

			<section
				className="study-section"
				aria-labelledby="study-compare-overlap"
			>
				<h2 id="study-compare-overlap">{text.intersectionTitle}</h2>
				<p className="hue-hint">{text.intersectionHint}</p>
				{pairs.length ? (
					<div className="study-table">
						<table>
							<thead>
								<tr>
									<th scope="col">{text.intersectionPair}</th>
									<th scope="col">{text.intersectionDistance}</th>
									<th scope="col">{text.intersectionArea}</th>
									<th scope="col">{text.intersectionShare}</th>
									<th scope="col">{text.intersectionPoints}</th>
								</tr>
							</thead>
							<tbody>
								{pairs.map((pair) => (
									<tr key={`${pair.from}-${pair.to}`}>
										<th scope="row">
											{letters[pair.from]} – {letters[pair.to]}
										</th>
										<td>{km(pair.distanceKm)}</td>
										<td>
											{number(pair.overlapKm2, 3)} {text.km2}
										</td>
										<td>{number(pair.share * 100, 1)}%</td>
										<td>{count(pair.shared)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : (
					<p className="hue-hint">{text.intersectionNone}</p>
				)}
			</section>

			<section
				className="study-section study-compare-noprint"
				aria-labelledby="study-compare-radar"
			>
				<h2 id="study-compare-radar">{text.radarTitle}</h2>
				<p className="hue-hint">{text.radarHint}</p>
				{sector && (
					<p className="hue-hint">
						{fill(text.radarScope, {
							industry: industryLabel(scope.industry, locale),
							sector: poiGroupLabel(sector, locale),
							radius: km(scope.radiusKm),
						})}
					</p>
				)}
				{sector ? (
					<fieldset className="study-compare-fieldset">
						<legend>{text.weights}</legend>
						<div className="study-compare-weights">
							{(
								[
									["demand", text.demand],
									["competition", text.competitionShort],
									["access", text.access],
								] as const
							).map(([pillar, label]) => (
								<label className="study-compare-field" key={pillar}>
									<span>{label}</span>
									<input
										type="number"
										min={0}
										max={100}
										step={5}
										value={weights[pillar]}
										onChange={(event) =>
											setWeightsDraft({
												demand: String(
													pillar === "demand"
														? Number(event.target.value)
														: weights.demand,
												),
												competition: String(
													pillar === "competition"
														? Number(event.target.value)
														: weights.competition,
												),
												access: String(
													pillar === "access"
														? Number(event.target.value)
														: weights.access,
												),
											})
										}
									/>
								</label>
							))}
						</div>
						<p className="hue-hint">{text.weightsSum}</p>
					</fieldset>
				) : (
					<p className="hue-hint">{text.gapSector}</p>
				)}
				{!data.roads ? (
					<div className="study-compare-gate">
						<p>{text.roadsGate}</p>
						<button type="button" onClick={loadRoads}>
							{text.roadsGateAction}
						</button>
					</div>
				) : (
					radarResults && <SiteRadarChart results={radarResults} />
				)}
			</section>

			<CompareFinanceForm
				ref={financeRef}
				locale={locale}
				data={data}
				scope={scope}
				update={update}
				sites={sites}
				pairs={pairs}
				number={number}
				km={km}
				fill={fill}
				sensitivityRows={sensitivity}
			/>

			<section className="study-section" aria-labelledby="hue-compare-limits">
				<h2 id="hue-compare-limits">{text.reportLimits}</h2>
				<ul className="hue-compare-limits">
					<li>{text.limitPoi}</li>
					<li>{text.limitNamed}</li>
					<li>{text.limitSample}</li>
					<li>{text.limitCircle}</li>
					<li>{text.limitFitOut}</li>
					<li>{text.limitForecast}</li>
					<li>{text.limitUnverified}</li>
					<li>{text.limitPrice}</li>
					<li>{text.limitRoads}</li>
				</ul>
			</section>
		</div>
	);
}

function CompareFinanceForm({
	locale,
	data,
	scope,
	update,
	sites,
	pairs,
	ref,
	number,
	km,
	fill,
	sensitivityRows,
}: Pick<StudyProps, "locale" | "data" | "scope" | "update"> & {
	sites: Coordinates[];
	pairs: { from: number; to: number }[];
	ref: React.Ref<{ remove: (index: number) => void }>;
	number: (value: number | null, digits?: number) => string;
	km: (value: number | null, digits?: number) => string;
	fill: (template: string, values: Record<string, string>) => string;
	/** Per-site ranks under the fixed weight sets; null without a reference. */
	sensitivityRows: SensitivityRow[] | null;
}) {
	const text = copy[locale];
	const updateRef = useRef(update);
	updateRef.current = update;
	const [drafts, setDrafts] = useState<FinanceDraft[]>(() =>
		draftRows(scope.finance, Math.min(scope.centers.length, maxSites)),
	);
	const [scenarios, setScenarios] = useState(() =>
		Array.from({ length: Math.min(scope.centers.length, maxSites) }, () => ({
			low: "",
			high: "",
		})),
	);
	useImperativeHandle(
		ref,
		() => ({
			remove(index) {
				setDrafts((rows) => rows.filter((_, at) => at !== index));
				setScenarios((rows) => rows.filter((_, at) => at !== index));
			},
		}),
		[],
	);
	useEffect(() => {
		setDrafts((rows) =>
			rows.length === sites.length
				? rows
				: resize(rows, sites.length, blankDraft()),
		);
		setScenarios((rows) =>
			rows.length === sites.length
				? rows
				: resize(rows, sites.length, { low: "", high: "" }),
		);
	}, [sites.length]);
	/* --------------------------------------------------------------- finance */

	const readouts = useMemo(
		() =>
			sites.map((_, index) => {
				const parsed = drafts[index] ? parseFinanceDraft(drafts[index]) : null;
				return parsed ? financeReadout(parsed) : null;
			}),
		[drafts, sites],
	);

	const published = useMemo(() => {
		const inputs = sites.map((_, index) =>
			drafts[index] ? parseFinanceDraft(drafts[index]) : null,
		);
		return inputs.every((input) => input !== null)
			? (inputs as CompareFinance[])
			: undefined;
	}, [drafts, sites]);
	const publishedKey = published ? JSON.stringify(published) : "";
	useEffect(() => {
		updateRef.current({
			finance: publishedKey
				? (JSON.parse(publishedKey) as CompareFinance[])
				: undefined,
		});
	}, [publishedKey]);

	const ranking = useMemo(
		() => rankFinance(readouts.map((readout) => readout ?? unusableReadout)),
		[readouts],
	);

	const scenarioTable = useMemo(
		() =>
			readouts.map((readout, index) => {
				if (!readout) return null;
				const base = readout.input.orders;
				const at = (orders: number) =>
					financeReadout({ ...readout.input, orders });
				const typed = (value: string | undefined) => {
					const digits = (value ?? "").trim();
					if (!digits) return null;
					const orders = Number(digits);
					return Number.isFinite(orders) && orders >= 0 ? orders : null;
				};
				return {
					low: at(typed(scenarios[index]?.low) ?? base),
					base: readout,
					high: at(typed(scenarios[index]?.high) ?? base),
				};
			}),
		[readouts, scenarios],
	);

	const sensitivity = useMemo(
		() =>
			rentShocks.map((shock) => {
				const cells = readouts.map((readout) =>
					readout
						? financeReadout({
								...readout.input,
								rent: readout.input.rent * (1 + shock / 100),
							})
						: null,
				);
				let best: number | null = null;
				cells.forEach((cell, index) => {
					if (!cell || cell.breakEvenPerDay === null) return;
					if (
						best === null ||
						(cells[best]?.breakEvenPerDay ?? Number.POSITIVE_INFINITY) >
							cell.breakEvenPerDay
					)
						best = index;
				});
				return { shock, cells, best };
			}),
		[readouts],
	);

	const reversals = useMemo(
		() =>
			pairs.map((pair) => {
				const left = readouts[pair.from];
				const right = readouts[pair.to];
				return {
					...pair,
					value:
						left && right ? reversalBetween(left.input, right.input) : null,
				};
			}),
		[pairs, readouts],
	);
	const money = (value: number | null) =>
		value === null ? "—" : `${number(value)} ${text.money}`;
	/* The report's two evidence figures: the drawn boundary area and the profile
	   totals. Both are memoised so a finance keystroke never re-walks a polygon. */
	const geometry = useMemo(() => {
		const measured = publishedGeometryKm2(data);
		return measured === null
			? null
			: { measured, ...geometryDeficit(measured) };
	}, [data]);
	const totals = useMemo(() => profileTotals(data), [data]);
	const problemText = (readout: FinanceReadout) =>
		readout.problems
			.map((problem) => text.problems[problem] ?? problem)
			.join(" ");

	const draftHint = (draft: FinanceDraft) => {
		const gaps = draftGaps(draft);
		return gaps.length
			? fill(text.gaps, {
					fields: gaps.map((field) => text.fieldLabels[field]).join(", "),
				})
			: null;
	};
	return (
		<>
			<section
				className="study-section"
				aria-labelledby="study-compare-finance"
			>
				<h2 id="study-compare-finance">{text.financeTitle}</h2>
				<p className="hue-hint">{text.financeHint}</p>
				<p className="hue-hint">
					{fill(text.budgetNote, {
						share: `${number(
							((readouts[0]?.input.fitOut ?? 0) / demoBudgetVnd) * 100,
							1,
						)}%`,
					})}
				</p>
				<div className="study-table study-compare-noprint">
					<table>
						<thead>
							<tr>
								<th scope="col">{text.tableColumn}</th>
								{sites.map((site, index) => (
									<th scope="col" key={`${site.lon}-${site.lat}-input-head`}>
										{letters[index] ?? "?"}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{fieldRows.map(({ field, kind, max }) => (
								<tr key={field}>
									<th scope="row">{text.fieldLabels[field]}</th>
									{sites.map((site, index) => (
										<td key={`${site.lon}-${site.lat}-${field}`}>
											<input
												type="number"
												min={0}
												max={max}
												step={kind === "money" ? 1000 : 1}
												inputMode="numeric"
												value={drafts[index]?.[field] ?? ""}
												onChange={(event) => {
													const value = event.target.value;
													setDrafts((rows) =>
														rows.map((row, at) =>
															at === index ? { ...row, [field]: value } : row,
														),
													);
												}}
												aria-label={`${letters[index]} ${text.fieldLabels[field]}`}
											/>
										</td>
									))}
								</tr>
							))}
							<tr>
								<th scope="row">{text.scenarioLow}</th>
								{sites.map((site, index) => (
									<td key={`${site.lon}-${site.lat}-low`}>
										<input
											type="number"
											min={0}
											step={1}
											inputMode="numeric"
											value={scenarios[index]?.low ?? ""}
											onChange={(event) => {
												const value = event.target.value;
												setScenarios((rows) =>
													rows.map((row, at) =>
														at === index ? { ...row, low: value } : row,
													),
												);
											}}
											aria-label={`${letters[index]} ${text.scenarioLow}`}
										/>
									</td>
								))}
							</tr>
							<tr>
								<th scope="row">{text.scenarioHigh}</th>
								{sites.map((site, index) => (
									<td key={`${site.lon}-${site.lat}-high`}>
										<input
											type="number"
											min={0}
											step={1}
											inputMode="numeric"
											value={scenarios[index]?.high ?? ""}
											onChange={(event) => {
												const value = event.target.value;
												setScenarios((rows) =>
													rows.map((row, at) =>
														at === index ? { ...row, high: value } : row,
													),
												);
											}}
											aria-label={`${letters[index]} ${text.scenarioHigh}`}
										/>
									</td>
								))}
							</tr>
						</tbody>
					</table>
				</div>

				<h3>{text.derivedTitle}</h3>
				<p className="hue-hint">
					{ranking.complete < 2
						? text.leaderNeedTwo
						: ranking.leaders.length > 1
							? `${text.leaderTie}: ${ranking.leaders.map((index) => letters[index]).join(", ")}`
							: `${text.leader}: ${letters[ranking.leaders[0]]}`}
				</p>
				<div className="study-table">
					<table>
						<thead>
							<tr>
								<th scope="col">{text.tableColumn}</th>
								{sites.map((site, index) => (
									<th scope="col" key={`${site.lon}-${site.lat}-derived`}>
										{letters[index] ?? "?"}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{(
								[
									[
										"monthlyFixed",
										(readout: FinanceReadout) => money(readout.monthlyFixed),
									],
									[
										"contribution",
										(readout: FinanceReadout) => money(readout.contribution),
									],
									[
										"breakEvenPerDay",
										(readout: FinanceReadout) =>
											number(readout.breakEvenPerDay),
									],
									[
										"breakEvenMonth",
										(readout: FinanceReadout) =>
											number(readout.breakEvenMonth, 1),
									],
									[
										"surplusMonth",
										(readout: FinanceReadout) => money(readout.surplusMonth),
									],
									[
										"maxRent",
										(readout: FinanceReadout) => money(readout.maxRent),
									],
									[
										"rentHeadroom",
										(readout: FinanceReadout) => money(readout.rentHeadroom),
									],
									[
										"paybackMonths",
										(readout: FinanceReadout) =>
											readout.paybackMonths === null
												? "—"
												: `${number(readout.paybackMonths, 1)} ${text.months}`,
									],
								] as const
							).map(([key, format]) => (
								<tr key={key}>
									<th scope="row">{text[key]}</th>
									{readouts.map((readout, index) => (
										<td key={`${key}-${letters[index]}`}>
											{readout ? format(readout) : "—"}
										</td>
									))}
								</tr>
							))}
							<tr>
								<th scope="row">{text.problemLabel}</th>
								{readouts.map((readout, index) => (
									<td key={`problem-${letters[index]}`}>
										{readout
											? readout.usable
												? text.inputsOk
												: problemText(readout)
											: draftHint(drafts[index] ?? blankDraft())}
									</td>
								))}
							</tr>
						</tbody>
					</table>
				</div>

				<h3>{text.scenarioTitle}</h3>
				<p className="hue-hint">{text.scenarioHint}</p>
				<div className="study-table">
					<table>
						<thead>
							<tr>
								<th scope="col">{text.tableColumn}</th>
								{sites.map((site, index) => (
									<th scope="col" key={`${site.lon}-${site.lat}-scenario`}>
										{letters[index] ?? "?"}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{(["low", "base", "high"] as const).map((row) => (
								<tr key={row}>
									<th scope="row">{text.scenarioRow[row]}</th>
									{scenarioTable.map((entry, index) => (
										<td key={`${row}-${letters[index]}`}>
											{entry
												? scenarioCell(
														entry[row],
														text.scenarioPass,
														(orders) =>
															fill(text.scenarioFail, {
																orders: number(orders),
															}),
													)
												: "—"}
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</section>

			<section
				className="study-section"
				aria-labelledby="hue-compare-sensitivity"
			>
				<h2 id="hue-compare-sensitivity">{text.sensitivityTitle}</h2>
				<p className="hue-hint">{text.sensitivityHint}</p>
				<div className="study-table">
					<table>
						<thead>
							<tr>
								<th scope="col">{text.rentShocks}</th>
								{sites.map((site, index) => (
									<th scope="col" key={`${site.lon}-${site.lat}-shock`}>
										{letters[index] ?? "?"}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{sensitivity.map((row) => (
								<tr key={row.shock}>
									<th scope="row">+{number(row.shock)}%</th>
									{row.cells.map((cell, index) => (
										<td key={`shock-${row.shock}-${letters[index]}`}>
											{cell?.breakEvenPerDay === null || !cell ? (
												"—"
											) : (
												<span
													className={
														row.best === index ? "hue-compare-best" : undefined
													}
												>
													{fill(text.sensitivityCell, {
														orders: number(cell.breakEvenPerDay),
													})}
												</span>
											)}
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<h3>{text.reversalTitle}</h3>
				<p className="hue-hint">{text.reversalHint}</p>
				{pairs.length ? (
					<ul className="hue-compare-reversals">
						{pairs.map((pair) => {
							const entry = reversals.find(
								(candidate) =>
									candidate.from === pair.from && candidate.to === pair.to,
							);
							return (
								<li key={`reversal-${pair.from}-${pair.to}`}>
									<strong>
										{letters[pair.from]} – {letters[pair.to]}
									</strong>
									{entry?.value === null || !entry ? (
										<span className="hue-hint"> · {text.reversalGap}</span>
									) : (
										<>
											<span>
												{" · "}
												{reversalRent(entry.value.rentPercent, text, number)}
											</span>
											<span>
												{" · "}
												{reversalOrders(entry.value.ordersPerDay, text, number)}
											</span>
										</>
									)}
								</li>
							);
						})}
					</ul>
				) : (
					<p className="hue-hint">{text.intersectionNone}</p>
				)}
			</section>

			<section
				className="study-section hue-compare-report"
				aria-labelledby="hue-compare-report"
			>
				<h2 id="hue-compare-report">{text.reportTitle}</h2>
				<p className="hue-hint">{text.reportHint}</p>
				<div className="study-actions hue-compare-noprint">
					<button type="button" onClick={() => window.print()}>
						{text.print}
					</button>
				</div>
				<dl className="hue-compare-report-list">
					<dt>{text.reportDataset}</dt>
					<dd>{data.version || "—"}</dd>
					<dt>{text.reportSnapshot}</dt>
					<dd>{text.reportCounts}</dd>
					<dt>{text.reportScope}</dt>
					<dd>
						{industryLabel(scope.industry, locale)} · {km(scope.radiusKm)} ·{" "}
						{sites
							.map(
								(site, index) =>
									`${letters[index]} ${formatNumber(locale, site.lat, {
										maximumFractionDigits: 5,
									})}, ${formatNumber(locale, site.lon, {
										maximumFractionDigits: 5,
									})}`,
							)
							.join(" · ") || "—"}
					</dd>
					<dt>
						{text.reportWards.replace("{count}", number(scope.wards.length))}
					</dt>
					<dd>{scope.wards.join(", ") || "—"}</dd>
					<dt>{text.reportGeometry}</dt>
					<dd>
						{geometry === null
							? text.reportNoGeometry
							: fill(text.reportGeometryValue, {
									geometry: number(geometry.measured, 1),
									yearbook: number(yearbookFigures.areaKm2, 2),
									deficit: number(geometry.km2, 1),
									percent: number(geometry.percent, 2),
								})}
					</dd>
					<dt>{text.reportPopulation}</dt>
					<dd>
						{totals === null
							? text.reportNoPopulation
							: fill(text.reportPopulationValue, {
									yearbook: number(yearbookFigures.population),
									wards: number(totals.wards),
									population: number(totals.population),
									area: number(totals.areaKm2, 2),
								})}
					</dd>
					<dt>{text.reportCompetition}</dt>
					<dd>{text.reportCompetitionValue}</dd>
					<dt>{text.reportFinance}</dt>
					<dd>
						{ranking.complete < 2
							? text.leaderNeedTwo
							: ranking.leaders.length > 1
								? `${text.leaderTie}: ${ranking.leaders
										.map((index) => letters[index])
										.join(", ")}`
								: `${text.leader}: ${letters[ranking.leaders[0]]}`}{" "}
						· {text.reportFinanceAssumption}
					</dd>
				</dl>
				<h3>{text.reportInputs}</h3>
				{readouts.some(Boolean) ? (
					<div className="study-table">
						<table>
							<thead>
								<tr>
									<th scope="col">{text.tableColumn}</th>
									{sites.map((site, index) => (
										<th scope="col" key={`${site.lon}-${site.lat}-report`}>
											{letters[index] ?? "?"}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{financeFields.map((field) => (
									<tr key={`report-${field}`}>
										<th scope="row">{text.fieldLabels[field]}</th>
										{readouts.map((readout, index) => (
											<td key={`report-${field}-${letters[index]}`}>
												{readout
													? reportValue(
															field,
															readout.input[field],
															text,
															number,
														)
													: "—"}
											</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : (
					<p className="hue-hint">{text.reversalGap}</p>
				)}

				<h3>{text.reportSensitivity}</h3>
				<p className="hue-hint">{text.reportSensitivityHint}</p>
				{sensitivityRows?.length ? (
					<div className="study-table">
						<table>
							<thead>
								<tr>
									<th scope="col">{text.tableColumn}</th>
									{sensitivityWeights.map((weights) => (
										<th scope="col" key={sensitivityLabel(weights)}>
											{sensitivityLabel(weights)}
										</th>
									))}
									<th scope="col">{text.reportWins}</th>
									<th scope="col">{text.reportRange}</th>
									<th scope="col">{text.reportStable}</th>
									<th scope="col">{text.reportTies}</th>
									<th scope="col">{text.reportMissing}</th>
								</tr>
							</thead>
							<tbody>
								{sensitivityRows.map((row) => (
									<tr key={`sensitivity-${row.index}`}>
										<th scope="row">{letters[row.index] ?? "?"}</th>
										{row.scores.map((score, at) => (
											<td
												key={`sensitivity-${row.index}-${sensitivityLabel(
													sensitivityWeights[at],
												)}`}
											>
												{score === null || row.ranks[at] === null
													? "—"
													: fill(text.reportCell, {
															score: number(score, 1),
															rank: number(row.ranks[at]),
														})}
											</td>
										))}
										<td>{number(row.wins)}</td>
										<td>
											{row.range === null
												? "—"
												: row.best === row.worst
													? number(row.best)
													: fill(text.reportRankRange, {
															best: number(row.best),
															worst: number(row.worst),
														})}
										</td>
										<td>{row.stable ? text.reportYes : text.reportNo}</td>
										<td>{number(row.ties)}</td>
										<td>{number(row.missing)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : (
					<p className="hue-hint">{text.reportNoCompare}</p>
				)}

				<h3>{text.scoreNote}</h3>
				<p className="hue-hint">{text.scoreNoteValue}</p>

				<h3>{text.reportFormulas}</h3>
				<ul className="hue-compare-limits">
					{text.formulas.map((formula) => (
						<li key={formula}>{formula}</li>
					))}
				</ul>

				<h3>{text.reportField}</h3>
				<ul className="hue-compare-limits">
					{text.fieldChecks.map((check) => (
						<li key={check}>{check}</li>
					))}
				</ul>

				<h3>{text.reportSources}</h3>
				<ul className="hue-compare-limits">
					{reportSources.map((source) => (
						<li key={source.url}>
							<a href={source.url} target="_blank" rel="noopener noreferrer">
								{source.label}
							</a>
							{" — "}
							{source.license}
						</li>
					))}
				</ul>
				<p className="hue-hint">{text.reportNoBasemap}</p>
			</section>
		</>
	);
}
/* ------------------------------------------------------------------ helpers */

type Copy = (typeof copy)[keyof typeof copy];

function gapReason(reason: string, text: Copy): string | null {
	if (reason === "missing") return text.gapMissing;
	if (reason === "outside") return text.gapOutside;
	if (reason === "sparse") return text.gapSparse;
	if (reason === "radius") return text.gapRadius;
	if (reason === "weights") return text.gapWeights;
	return null;
}

function scenarioCell(
	readout: FinanceReadout,
	pass: string,
	fail: (orders: number) => string,
): string {
	if (readout.breakEvenPerDay === null) return "—";
	const surplusOrders = readout.input.orders - readout.breakEvenPerDay;
	return surplusOrders >= 0 ? pass : fail(-surplusOrders);
}

function reversalRent(
	value: number | null,
	text: Copy,
	format: (value: number | null, digits?: number) => string,
): string {
	if (value === null || value < -100) return text.reversalRentNone;
	return text.reversalRent.replace("{value}", `${format(value, 1)}%`);
}

function reversalOrders(
	value: number | null,
	text: Copy,
	format: (value: number | null, digits?: number) => string,
): string {
	if (value === null) return text.reversalOrdersNone;
	if (!Number.isFinite(value) || value < 0) return text.reversalOrdersNone;
	return text.reversalOrders.replace("{value}", format(value, 1));
}

function reportValue(
	field: FinanceField,
	value: number,
	text: Copy,
	format: (value: number | null, digits?: number) => string,
): string {
	if (field === "days") return `${format(value)} ${text.openDays}`;
	if (field === "orders") return format(value, 1);
	return `${format(value)} ${text.money}`;
}
