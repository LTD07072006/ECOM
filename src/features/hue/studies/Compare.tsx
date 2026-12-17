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
import { SiteRadarChart } from "../HueCharts";
import type { HueMapMode } from "../hue-basemap";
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
/** A keyboard nudge is about 22 m of latitude. */
const nudgeStep = 0.0002;
const modeChoices = ["light", "dark", "3d"] as const;
/** Rent shocks the sensitivity grid draws, in percent. */
const rentShocks = [0, 10, 20, 30] as const;
const amenityGroups = ["education", "lodging", "tourism"] as const;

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
		demand: "Nhu cầu",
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
		demand: "Demand",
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

/**
 * Linked panes: one zoom, one pan offset. Each frame keeps its own site centred,
 * so the same circle is the same size in both and a drag on one moves the other
 * by the same offset instead of showing the same view twice.
 */
function linkPanes(
	a: WemapMap,
	b: WemapMap,
	baseA: Coordinates,
	baseB: Coordinates,
	onSettle: (zoom: number) => void,
): () => void {
	let busy = false;
	const same = (left: number, right: number) => Math.abs(left - right) < 1e-9;
	const follower = (
		from: WemapMap,
		fromBase: Coordinates,
		to: WemapMap,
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
	a.on("move", followA);
	b.on("move", followB);
	a.on("moveend", settle);
	b.on("moveend", settle);
	return () => {
		a.off("move", followA);
		b.off("move", followB);
		a.off("moveend", settle);
		b.off("moveend", settle);
	};
}

export function Compare({
	locale,
	onlineBasemap,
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
	const [zoom, setZoom] = useState(15);
	const [picking, setPicking] = useState(false);
	const [maps, setMaps] = useState<[WemapMap | null, WemapMap | null]>([
		null,
		null,
	]);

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

	const readyA = useCallback((map: WemapMap | null) => {
		setMaps((current) => (current[0] === map ? current : [map, current[1]]));
	}, []);
	const readyB = useCallback((map: WemapMap | null) => {
		setMaps((current) => (current[1] === map ? current : [current[0], map]));
	}, []);

	useEffect(() => {
		const [a, b] = maps;
		if (!a || !b || sites.length < 2) return;
		return linkPanes(a, b, sites[0], sites[1], setZoom);
	}, [maps, sites]);

	const jumpBoth = useCallback(
		(patch: { zoom?: number }) => {
			for (const map of maps) map?.jumpTo(patch);
		},
		[maps],
	);

	const reframe = useCallback(() => {
		for (let index = 0; index < 2; index += 1) {
			const map = maps[index];
			const center = sites[index];
			if (map && center) map.jumpTo({ center: [center.lon, center.lat], zoom });
		}
	}, [maps, sites, zoom]);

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
									<StudyMap
										data={mapData}
										onlineBasemap={onlineBasemap}
										centers={paneCenters[index]}
										radiusKm={scope.radiusKm}
										focus={center}
										zoom={zoom}
										mapMode={mapMode}
										onMapModeChange={setMapMode}
										pinOffset={index}
										pointMode={pointMode}
										visible={visible}
										onMapReady={index === 0 ? readyA : readyB}
										onMovePin={center ? pinMovers[index] : undefined}
										onPick={picking ? addSite : undefined}
										label={placeDetail(
											locale,
											`${text.site} ${letters[index]} · ${index === 0 ? text.paneA : text.paneB}`,
											center ?? null,
											data,
										)}
									/>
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
							disabled={sites.length < 1 || (!maps[0] && !maps[1])}
						>
							{text.frame}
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
					</fieldset>

					<fieldset className="study-compare-fieldset">
						<legend>{text.sites}</legend>
						{sites.length === 0 && <p className="hue-hint">{text.addSecond}</p>}
						<ol className="study-compare-sites">
							{sites.map((site, index) => (
								<li key={`${letters[index]}-${site.lon}-${site.lat}`}>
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
												moveSite(index, { ...site, lat: site.lat + nudgeStep })
											}
										>
											↑
										</button>
										<button
											type="button"
											aria-label={`${text.nudgeDown} ${letters[index]}`}
											onClick={() =>
												moveSite(index, { ...site, lat: site.lat - nudgeStep })
											}
										>
											↓
										</button>
										<button
											type="button"
											aria-label={`${text.nudgeLeft} ${letters[index]}`}
											onClick={() =>
												moveSite(index, { ...site, lon: site.lon - nudgeStep })
											}
										>
											←
										</button>
										<button
											type="button"
											aria-label={`${text.nudgeRight} ${letters[index]}`}
											onClick={() =>
												moveSite(index, { ...site, lon: site.lon + nudgeStep })
											}
										>
											→
										</button>
									</div>
								</li>
							))}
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
}: Pick<StudyProps, "locale" | "data" | "scope" | "update"> & {
	sites: Coordinates[];
	pairs: { from: number; to: number }[];
	ref: React.Ref<{ remove: (index: number) => void }>;
	number: (value: number | null, digits?: number) => string;
	km: (value: number | null, digits?: number) => string;
	fill: (template: string, values: Record<string, string>) => string;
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
	const leader = ranking[0] ?? null;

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
				{leader !== null && (
					<p className="hue-hint">
						{text.leader}: {letters[leader]}
					</p>
				)}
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
