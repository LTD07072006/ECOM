"use client";

import { useEffect, useMemo, useState } from "react";
import "../../app/styles/hue-heritage.css";
import { useLocale } from "../../lib/i18n/provider";
import { MediaIllustration } from "./discovery-media";
import { mediaPhoto, mediaYear } from "./media";
import {
	type AoDaiAmountKey,
	type AoDaiPlan,
	type AoDaiStopKey,
	afterShowPlaces,
	aoDaiPlan,
	clockText,
	conservationLookup,
	defaultAoDaiPlan,
	distanceText,
	emptyHeritageFilters,
	eventPhase,
	eventsBetween,
	festivalEvents,
	heritageBasemapNote,
	heritageCounts,
	heritageDynasties,
	heritageFilter,
	heritageListing,
	heritagePeriods,
	heritageSites,
	heritageStatuses,
	heritageStyles,
	moneyText,
	pointById,
	sourceCheckedOn,
	splitEndedEvents,
	vnToday,
} from "./heritage-calendar";
import { LocalMedia } from "./LocalMedia";
import type { Data, Selection } from "./model";
import { coordinatesOf, kindLabel } from "./points";
import { featureProperties } from "./workspace-data";

const COPY = {
	vi: {
		heading: "Lịch di sản và lễ hội Huế",
		lede: "Lịch Festival theo ngày đã công bố, niên đại và hiện trạng từng công trình di sản, thông tin tham chiếu bảo tồn cho điểm đang chọn, và bảng tính một ngày áo dài theo ngân sách cùng quỹ thời gian của bạn.",
		checkedOn: (date: string) => `Đối chiếu nguồn lần cuối: ${date}.`,
		source: "Nguồn",
		festivalHeading: "BS-03 · Huế theo mùa lễ hội",
		festivalLede:
			"Khoảng ngày của chương trình Festival Huế 2026 lấy từ kế hoạch và phụ lục chương trình của UBND thành phố Huế. Văn bản nêu ngày, không nêu giờ diễn, nên giờ bắt đầu và kết thúc để trống chứ không được điền thay.",
		from: "Từ ngày",
		to: "Đến ngày",
		rangeInvalid: "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.",
		today: (date: string) => `Hôm nay theo giờ Việt Nam: ${date}.`,
		archiveTitle: (year: string | null) =>
			year
				? `Festival Huế ${year} · ảnh lưu trữ`
				: "Festival Huế · ảnh lưu trữ",
		archiveNote:
			"Ảnh này chụp trong kỳ Festival 2007, không phải chương trình đang mở: ngày tháng ở danh sách bên dưới mới là lịch từ văn bản thành phố.",
		clearRange: "Xóa khoảng ngày",
		showOnMap: "Hiện trên bản đồ",
		openMap: "Bản đồ",
		placeColumn: "Cơ sở",
		hoursColumn: "Giờ mở cửa",
		actionColumn: "Thao tác",
		openDetails: "Mở chi tiết",
		afterShow: "Sau giờ diễn",
		afterShowHeading: (title: string) => `Quanh địa điểm diễn · ${title}`,
		afterShowNoEnd: (venue: string) =>
			`Văn bản không công bố giờ kết thúc, nên chưa đối chiếu được địa điểm nào còn mở sau ${venue}. Danh sách dưới đây là nơi ăn uống và mua sắm trong bán kính 1 km có giờ mở cửa công bố, để bạn tự so sánh.`,
		afterShowVenueMissing:
			"Địa điểm diễn không có điểm nào trong dữ liệu bản đồ, nên không đo được bán kính và không suy ra vị trí.",
		afterShowCoverage: (withHours: number, total: number) =>
			`${withHours}/${total} cơ sở ăn uống và mua sắm trong bán kính có giờ mở cửa công bố.`,
		afterShowEmpty:
			"Không có cơ sở ăn uống hoặc mua sắm nào trong bán kính 1 km.",
		hoursUnknown: "Chưa có giờ mở cửa",
		phase: {
			upcoming: "Sắp diễn ra",
			running: "Đang diễn ra",
			ended: "Đã kết thúc",
		},
		showEnded: (count: number) => `Hiện ${count} lễ hội đã kết thúc`,
		hideEnded: (count: number) => `Ẩn ${count} lễ hội đã kết thúc`,
		endedOnly: (count: number) =>
			`Cả ${count} lễ hội đã công bố đều đã kết thúc; lịch mùa sau chưa có nguồn.`,
		organizer: "Đơn vị tổ chức",
		venue: "Địa điểm",
		timelineHeading: "HUE-26–29 · Dòng thời gian di sản",
		timelineLede:
			"Chọn mốc thời gian, triều vua, phong cách kiến trúc và hiện trạng bảo tồn để lọc danh mục công trình. Mỗi mục ghi nguồn riêng; công trình chưa có nguồn phân loại không được gán nhãn.",
		period: "Mốc thời gian",
		allPeriods: "Mọi mốc thời gian",
		dynastyLegend: "Triều vua",
		styleLegend: "Phong cách kiến trúc",
		statusLegend: "Hiện trạng",
		styleUnlisted: (count: number) =>
			`${count} phong cách chưa có công trình được phân loại trong nguồn đã đọc`,
		statusUnlisted: (count: number) =>
			`${count} hiện trạng chưa có công trình trong nguồn đã đọc`,
		dynastyUnknown: "Chưa rõ triều vua trong nguồn",
		unnamed: "Chưa có tên trong nguồn",
		undated: (count: number) =>
			`${count} công trình không được xếp vào triều vua nào vì nguồn không nêu niên đại khởi dựng.`,
		matches: (kept: number, total: number) =>
			`${kept}/${total} công trình khớp bộ lọc.`,
		reset: "Bỏ toàn bộ bộ lọc",
		emptySites: "Không có công trình nào khớp bộ lọc đang chọn.",
		unesco: "Thuộc quần thể UNESCO 678",
		agency: "Cơ quan quản lý",
		fees: "Biểu phí tham quan công bố",
		listingTitle: "Ghi danh cấp quần thể",
		conservationHeading: "HUE-30 · Vùng bảo tồn cho điểm đang chọn",
		conservationLede:
			"Khoảng cách dưới đây là đường chim bay tới điểm di tích gần nhất có trong dữ liệu. Đây không phải khoảng cách tới ranh giới vùng bảo vệ, và không phải kết luận về quyền xây dựng.",
		conservationNoSelection:
			"Chưa chọn điểm nào trên bản đồ. Chọn một POI, một điểm công ty hoặc một phường, xã để xem thông tin tham chiếu.",
		pointIsPolygon:
			"Điểm đang chọn là một vùng, không có tọa độ điểm nên chưa đo được khoảng cách.",
		conservationPoint: (name: string) => `Điểm đang chọn: ${name}.`,
		nearest: (site: string, distance: string) =>
			`Di tích gần nhất trong dữ liệu: ${site}, cách ${distance} theo đường thẳng.`,
		noAnchor: "Chưa tới được điểm di tích nào trong dữ liệu để đo khoảng cách.",
		noPolygon:
			"Chưa có đa giác khu di sản, vùng đệm hay vùng bảo vệ nào được công bố trong bộ dữ liệu, nên hệ thống không trả lời được điểm này nằm trong hay ngoài vùng bảo vệ.",
		noLegal:
			"Thông tin chỉ để tham chiếu. Không dùng để kết luận được phép xây dựng, cải tạo hay kinh doanh; phải đối chiếu văn bản gốc và hỏi cơ quan quản lý.",
		unmapped: (sites: string) =>
			`${sites} không có điểm trong dữ liệu bản đồ nên không đo được khoảng cách.`,
		updated: "Ngày cập nhật dữ liệu",
		save: "Lưu điểm đang chọn vào sổ tay",
		saved: "Đã gửi điểm đang chọn vào sổ tay địa phương.",
		noSelection: "Chọn một điểm trên bản đồ trước khi lưu.",
		aodaiHeading: "HUE-40 · Một ngày áo dài trong ngân sách và quỹ thời gian",
		aodaiLede:
			"Bảng tính theo số bạn nhập: chưa có bảng giá thuê áo, may đo hay phí chụp ảnh nào được công bố trong nguồn đã đọc, nên mọi khoản tiền đều do bạn điền và tiền cọc luôn được tách khỏi phí dịch vụ.",
		startAt: "Giờ nhận áo",
		returnBy: "Giờ phải trả áo",
		step: {
			preparing: "Chuẩn bị và nhận áo",
			travel: "Di chuyển giữa các điểm",
			fitting: "Chỉnh sửa tại tiệm",
			photos: "Chụp ảnh tại điểm đến",
		} satisfies Record<AoDaiStopKey, string>,
		stepColumn: "Bước",
		startColumn: "Bắt đầu",
		endColumn: "Kết thúc",
		minutesUnit: "phút",
		durationsLegend: "Thời lượng từng bước, phút",
		moneyLegend: "Các khoản tiền, đồng; để trống nếu chưa biết",
		refundable: "Tiền cọc được hoàn lại",
		budget: "Ngân sách",
		service: "Phí dịch vụ",
		ticket: "Phí tham quan, chụp ảnh",
		deposit: "Tiền cọc",
		finish: (clock: string) => `Kết thúc dự kiến lúc ${clock}.`,
		spare: (minutes: string) => `Còn dư ${minutes} phút trước giờ trả áo.`,
		overdue: (minutes: string) =>
			`Xung đột lịch: kế hoạch vượt ${minutes} phút so với giờ phải trả áo.`,
		timeUnknown: "Cần giờ nhận, giờ trả áo và thời lượng từng bước.",
		cashNeeded: (amount: string) =>
			`Tiền phải có sẵn trong ngày, gồm cả cọc: ${amount}.`,
		spendWithRefund: (amount: string) =>
			`Chi phí dịch vụ và tham quan, không tính cọc hoàn lại: ${amount}.`,
		spendWithoutRefund: (amount: string) =>
			`Nếu mất cọc, tổng chi là ${amount}.`,
		budgetWithin: (amount: string) => `Nằm trong ngân sách ${amount}.`,
		budgetOver: (over: string, budget: string) =>
			`Vượt ngân sách ${budget} là ${over}.`,
		photoRule:
			"Quy định chụp ảnh tại điểm di tích do đơn vị quản lý quy định và có thể khác nhau giữa các khu vực; biểu phí và quy định công bố nằm ở trang của Trung tâm Bảo tồn Di tích Cố đô Huế. Không mặc định mọi không gian di sản đều cho phép chụp ảnh thương mại.",
		demoNote:
			"Thời lượng và ngân sách khởi tạo là giá trị mẫu để bạn sửa, không phải số liệu nguồn.",
		limits:
			"Lịch, niên đại và hiện trạng công trình ở đây chỉ gồm những gì đã đọc được từ nguồn công khai, không đồng nghĩa với toàn bộ di tích của Huế. Bộ dữ liệu bản đồ là ảnh chụp OSM 03/12/2026 và chưa có đa giác vùng bảo vệ.",
		methodology: "Nguồn, cách tính và giới hạn",
		method: [
			[
				"Lịch lễ hội",
				"Ngày lấy từ Kế hoạch 500/KH-UBND và phụ lục chương trình Festival Huế 2026, cùng bài công bố Tuần lễ Áo dài Huế 2026 của Sở VHTTDL Huế. Giờ diễn không được nêu trong các văn bản đã đọc nên để trống.",
			],
			[
				"Trạng thái sự kiện",
				"So sánh ngày hôm nay theo múi giờ Việt Nam với khoảng ngày của chương trình; chương trình đã qua được ghi là đã kết thúc, không giới thiệu lại như sắp tới.",
			],
			[
				"Niên đại và hiện trạng",
				"Mỗi công trình giữ đúng mốc và hiện trạng mà nguồn nêu. Khởi công tu bổ không được ghi thành đã hoàn thành, và công trình không có niên đại khởi dựng không được xếp vào triều vua.",
			],
			[
				"Phân loại kiến trúc",
				"Chỉ những phong cách có công trình kèm nguồn mới nhận nhãn. Các nhóm còn lại hiện 0 và ghi rõ là chưa phân loại, thay vì suy đoán từ tên công trình.",
			],
			[
				"Khoảng cách bảo tồn",
				"Đo đường chim bay từ điểm đang chọn tới tọa độ điểm di tích gần nhất có trong dữ liệu. Không có đa giác vùng bảo vệ nên không có khoảng cách tới ranh giới và không có kết luận pháp lý.",
			],
			[
				"Sau giờ diễn",
				"Chỉ liệt kê cơ sở ăn uống và mua sắm trong bán kính 1 km quanh địa điểm diễn, kèm giờ mở cửa công bố. Vì lịch không nêu giờ kết thúc, hệ thống không khẳng định cơ sở nào còn mở sau khi diễn.",
			],
			[
				"Bảng tính áo dài",
				"Cộng các bước theo thứ tự chuẩn bị, di chuyển, chỉnh sửa, chụp ảnh từ giờ nhận áo và so với giờ trả áo. Khoản tiền nào để trống thì tổng được coi là chưa biết, không thay bằng 0.",
			],
			[
				"Tiền cọc",
				"Cọc luôn được báo riêng. Tiền phải có sẵn gồm cọc; chi phí không tính cọc hoàn lại chỉ gồm phí dịch vụ và phí tham quan.",
			],
			[
				"Quyền sử dụng tư liệu",
				"Không có bản đồ cổ, ảnh, âm thanh hay video nào được sao chép vào kho dữ liệu, vì chưa xác minh được giấy phép. Các mục chỉ dẫn tới trang nguồn.",
			],
		] as readonly (readonly [string, string])[],
	},
	en: {
		heading: "Huế heritage and festival calendar",
		lede: "The Festival calendar by published dates, the dates and conservation state of each monument, a conservation reference for the selected point, and an áo dài day planner against your own budget and hours.",
		checkedOn: (date: string) => `Sources last compared: ${date}.`,
		source: "Source",
		festivalHeading: "BS-03 · Huế through its festival seasons",
		festivalLede:
			"The Festival Huế 2026 date ranges come from the city's plan and its programme appendix. The documents give dates and no clock times, so start and end times stay empty rather than filled in.",
		from: "From",
		to: "To",
		rangeInvalid: "The end date must fall on or after the start date.",
		today: (date: string) => `Today in Vietnam time: ${date}.`,
		archiveTitle: (year: string | null) =>
			year
				? `Festival Huế ${year} · archive photograph`
				: "Festival Huế · archive photograph",
		archiveNote:
			"This frame was shot during the 2007 Festival, not a programme that is open now: only the dates in the list below come from the city's documents.",
		clearRange: "Clear the dates",
		showOnMap: "Show on the map",
		openMap: "Map",
		placeColumn: "Place",
		hoursColumn: "Opening hours",
		actionColumn: "Action",
		openDetails: "Open details",
		afterShow: "After the show",
		afterShowHeading: (title: string) => `Around the venue · ${title}`,
		afterShowNoEnd: (venue: string) =>
			`The documents publish no closing time, so nothing can be confirmed as open after ${venue}. The list below is food and shopping places within 1 km that publish opening hours, for you to compare yourself.`,
		afterShowVenueMissing:
			"The venue has no point in the map data, so no radius can be measured and no location is inferred.",
		afterShowCoverage: (withHours: number, total: number) =>
			`${withHours}/${total} food and shopping places in the radius publish opening hours.`,
		afterShowEmpty: "No food or shopping place falls within 1 km.",
		hoursUnknown: "No opening hours published",
		phase: {
			upcoming: "Upcoming",
			running: "Running",
			ended: "Ended",
		},
		showEnded: (count: number) => `Show ${count} ended events`,
		hideEnded: (count: number) => `Hide ${count} ended events`,
		endedOnly: (count: number) =>
			`All ${count} published events have ended; no next-season calendar is sourced yet.`,
		organizer: "Organiser",
		venue: "Venue",
		timelineHeading: "HUE-26–29 · Heritage timeline",
		timelineLede:
			"Filter the catalogue by period, reign, architectural style and conservation state. Every row cites its own source; a monument with no sourced classification is left unlabelled.",
		period: "Period",
		allPeriods: "Every period",
		dynastyLegend: "Reign",
		styleLegend: "Architectural style",
		statusLegend: "Conservation state",
		styleUnlisted: (count: number) =>
			`${count} styles have no classified monument in the sources read`,
		statusUnlisted: (count: number) =>
			`${count} conservation states carry no monument in the sources read`,
		dynastyUnknown: "Reign not stated by the source",
		unnamed: "No name in the source",
		undated: (count: number) =>
			`${count} monument(s) carry no reign because the source states no construction date.`,
		matches: (kept: number, total: number) =>
			`${kept}/${total} monuments match the filters.`,
		reset: "Clear every filter",
		emptySites: "No monument matches the current filters.",
		unesco: "Within UNESCO 678 complex",
		agency: "Managing body",
		fees: "Published visitor fees",
		listingTitle: "Complex-level inscription",
		conservationHeading: "HUE-30 · Conservation zone for the selected point",
		conservationLede:
			"The distance below is a straight line to the nearest monument point in the data. It is not a distance to a protection boundary, and it is not a finding about building rights.",
		conservationNoSelection:
			"Nothing is selected on the map yet. Select a POI, a company point or a ward to see the reference information.",
		pointIsPolygon:
			"The selection is an area with no point coordinate, so no distance can be measured.",
		conservationPoint: (name: string) => `Selection: ${name}.`,
		nearest: (site: string, distance: string) =>
			`Nearest monument in the data: ${site}, ${distance} away in a straight line.`,
		noAnchor: "No monument point in the data is available to measure against.",
		noPolygon:
			"No heritage area, buffer or protection polygon is published into this dataset, so the system cannot say whether this point sits inside or outside a protection zone.",
		noLegal:
			"Reference only. This cannot establish whether building, renovation or trade is permitted; read the source document and ask the managing body.",
		unmapped: (sites: string) =>
			`${sites} has no point in the map data, so no distance can be measured.`,
		updated: "Data updated",
		save: "Save the selection to the notebook",
		saved: "The selection was handed to the local notebook.",
		noSelection: "Select a point on the map before saving.",
		aodaiHeading: "HUE-40 · An áo dài day inside your budget and hours",
		aodaiLede:
			"Arithmetic on the figures you type: no hire, tailoring or photography price list was published in the sources read, so every amount is yours, and the deposit is always reported apart from the service cost.",
		startAt: "Pick-up time",
		returnBy: "Return by",
		step: {
			preparing: "Prepare and collect",
			travel: "Travel between stops",
			fitting: "Adjustments at the shop",
			photos: "Photographs on location",
		} satisfies Record<AoDaiStopKey, string>,
		stepColumn: "Step",
		startColumn: "Starts",
		endColumn: "Ends",
		minutesUnit: "minutes",
		durationsLegend: "Minutes per step",
		moneyLegend: "Amounts in đồng; leave blank when unknown",
		refundable: "The deposit is refundable",
		budget: "Budget",
		service: "Service fee",
		ticket: "Visit and photography fee",
		deposit: "Deposit",
		finish: (clock: string) => `Projected finish at ${clock}.`,
		spare: (minutes: string) =>
			`${minutes} minutes to spare before the return time.`,
		overdue: (minutes: string) =>
			`Schedule conflict: the plan runs ${minutes} minutes past the return time.`,
		timeUnknown: "Enter pick-up and return times and a duration for each step.",
		cashNeeded: (amount: string) =>
			`Cash needed on the day, deposit included: ${amount}.`,
		spendWithRefund: (amount: string) =>
			`Service and visit cost, refundable deposit excluded: ${amount}.`,
		spendWithoutRefund: (amount: string) =>
			`If the deposit is kept, the total cost is ${amount}.`,
		budgetWithin: (amount: string) => `Within the ${amount} budget.`,
		budgetOver: (over: string, budget: string) =>
			`${over} over the ${budget} budget.`,
		photoRule:
			"Photography rules at monuments are set by the managing body and differ between areas; the published fee and rules sit on the Huế Monuments Conservation Centre site. Not every heritage space allows commercial photography.",
		demoNote:
			"The starting durations and budget are sample values to edit, not figures from a source.",
		limits:
			"The calendar, dates and conservation states here cover only what the public sources state; they are not every monument in Huế. The map data is the OSM snapshot of 03/12/2026 and holds no protection polygon.",
		methodology: "Sources, arithmetic and limits",
		method: [
			[
				"Festival calendar",
				"Dates come from Plan 500/KH-UBND and the Festival Huế 2026 programme appendix, plus the culture department's Áo dài Week 2026 article. Clock times are absent from the documents read, so they stay empty.",
			],
			[
				"Event phase",
				"Today in Vietnam time is compared with the published date range; a finished programme is labelled ended rather than presented as upcoming.",
			],
			[
				"Dates and conservation state",
				"Each monument keeps the milestone and state its source states. Groundbreaking is not written as completion, and a monument with no construction date is not assigned to a reign.",
			],
			[
				"Style classification",
				"Only styles with a sourced monument carry a label. The remaining groups show 0 and say they are unclassified instead of guessing from a name.",
			],
			[
				"Conservation distance",
				"A straight line from the selected point to the nearest monument point in the data. With no protection polygon there is no boundary distance and no legal finding.",
			],
			[
				"After the show",
				"Only food and shopping places within 1 km of the venue are listed, with published hours. Because the calendar publishes no closing time, nothing is claimed to be open after the show.",
			],
			[
				"Áo dài planner",
				"Steps run prepare, travel, adjust, photograph from the pick-up time and are compared with the return time. Any blank amount makes the total unknown instead of zero.",
			],
			[
				"Deposit",
				"The deposit is always reported separately. Cash needed includes it; the cost excluding a refundable deposit is the service and visit fees only.",
			],
			[
				"Media rights",
				"No historic map, image, audio or video is copied into the dataset because no licence was verified. Entries link to the source page instead.",
			],
		] as readonly (readonly [string, string])[],
	},
} as const;

export type HeritageCalendarProps = {
	data: Data;
	selection: Selection | null;
	onSelect: (selection: Selection) => void;
	onShow: (places: Selection[]) => void;
	onSave: (selection: Selection) => void;
};

function selectionFor(feature: GeoJSON.Feature): Selection {
	return { dataset: "pois", feature };
}

function toNumber(raw: string): number | null {
	if (raw.trim() === "") return null;
	const value = Number(raw);
	return Number.isFinite(value) && value >= 0 ? value : null;
}

function eventDates(event: { startsOn: string; endsOn: string }): string {
	return event.startsOn === event.endsOn
		? event.startsOn
		: `${event.startsOn} – ${event.endsOn}`;
}

export function HeritageCalendar({
	data,
	selection,
	onSelect,
	onShow,
	onSave,
}: HeritageCalendarProps) {
	const locale = useLocale();
	const copy = COPY[locale];
	const [today, setToday] = useState<string | null>(null);
	const [from, setFrom] = useState("");
	const [to, setTo] = useState("");
	const [trialDate, setTrialDate] = useState("");
	const [openEventId, setOpenEventId] = useState<string | null>(null);
	const [showEnded, setShowEnded] = useState(false);
	const [filters, setFilters] = useState(emptyHeritageFilters);
	const [plan, setPlan] = useState<AoDaiPlan>(defaultAoDaiPlan);
	const [savedNotice, setSavedNotice] = useState("");
	const festivalPhoto = mediaPhoto("festival-hue");

	useEffect(() => {
		setToday(vnToday(new Date()));
	}, []);

	const range = useMemo(
		() =>
			eventsBetween(
				trialDate
					? festivalEvents.map((event) =>
							event.id === "festival-opening"
								? { ...event, startsOn: trialDate, endsOn: trialDate }
								: event,
						)
					: festivalEvents,
				from,
				to,
			),
		[from, to, trialDate],
	);
	const openEvent =
		range.events.find((event) => event.id === openEventId) ?? null;
	const afterShow = openEvent ? afterShowPlaces(data, openEvent, 1) : null;
	const split = splitEndedEvents(range.events, today);
	const rangeSet = Boolean(from || to);
	// A chosen date range shows exactly that window; the default view never lists
	// a programme that has already finished unless it is asked for.
	const listed = rangeSet || showEnded ? range.events : split.live;

	const sites = useMemo(
		() => heritageFilter(heritageSites, filters),
		[filters],
	);
	const counts = useMemo(() => heritageCounts(heritageSites), []);
	const point = selection ? coordinatesOf(selection.feature) : null;
	const conservation = useMemo(
		() => conservationLookup(data, point),
		[data, point],
	);
	const planner = useMemo(() => aoDaiPlan(plan), [plan]);

	const siteFeatures = sites
		.map((site) => pointById(data, site.osmRef))
		.filter((feature): feature is GeoJSON.Feature => Boolean(feature));

	const eventFeatures = listed
		.map((event) => pointById(data, event.venueRef))
		.filter((feature): feature is GeoJSON.Feature => Boolean(feature));

	const selectionProps = selection
		? featureProperties(selection.feature)
		: null;

	const applyFilters = (next: typeof filters) => {
		setFilters(next);
		onShow(
			heritageFilter(heritageSites, next)
				.map((site) => pointById(data, site.osmRef))
				.filter((feature): feature is GeoJSON.Feature => Boolean(feature))
				.map(selectionFor),
		);
	};

	const toggle = <Key extends string>(list: readonly Key[], key: Key): Key[] =>
		list.includes(key) ? list.filter((entry) => entry !== key) : [...list, key];

	const toggleStyle = (key: (typeof heritageStyles)[number]["key"]) =>
		applyFilters({ ...filters, styles: toggle(filters.styles, key) });
	const toggleDynasty = (key: (typeof heritageDynasties)[number]["key"]) =>
		applyFilters({ ...filters, dynasties: toggle(filters.dynasties, key) });
	const toggleStatus = (key: (typeof heritageStatuses)[number]["key"]) =>
		applyFilters({ ...filters, statuses: toggle(filters.statuses, key) });

	const setDuration = (key: AoDaiStopKey, raw: string) =>
		setPlan((current) => ({
			...current,
			durations: { ...current.durations, [key]: toNumber(raw) },
		}));
	const setAmount = (key: AoDaiAmountKey, raw: string) =>
		setPlan((current) => ({
			...current,
			money: { ...current.money, [key]: toNumber(raw) },
		}));

	const amountName = (key: AoDaiAmountKey) =>
		key === "budget"
			? copy.budget
			: key === "service"
				? copy.service
				: key === "ticket"
					? copy.ticket
					: copy.deposit;

	const method = copy.method;

	return (
		<section className="hue-heritage" aria-labelledby="hue-heritage-heading">
			<header className="hue-heritage-head">
				<h2 id="hue-heritage-heading">{copy.heading}</h2>
				<p className="hue-hint">{copy.lede}</p>
				<p className="hue-heritage-note">{copy.checkedOn(sourceCheckedOn)}</p>
			</header>

			<section
				className="hue-heritage-block"
				aria-labelledby="hue-festival-heading"
			>
				<h3 id="hue-festival-heading">{copy.festivalHeading}</h3>
				<p className="hue-hint">{copy.festivalLede}</p>
				{festivalPhoto ? (
					<MediaIllustration
						photo={festivalPhoto}
						className="hue-heritage-archive"
						title={copy.archiveTitle(mediaYear(festivalPhoto))}
						note={copy.archiveNote}
					/>
				) : null}
				<div className="hue-heritage-dates">
					<label htmlFor="hue-festival-from">
						<span>{copy.from}</span>
						<input
							id="hue-festival-from"
							type="date"
							value={from}
							onChange={(event) => setFrom(event.target.value)}
						/>
					</label>
					<label htmlFor="hue-festival-to">
						<span>{copy.to}</span>
						<input
							id="hue-festival-to"
							type="date"
							value={to}
							onChange={(event) => setTo(event.target.value)}
						/>
					</label>
					<button
						type="button"
						onClick={() => {
							setFrom("");
							setTo("");
						}}
					>
						{copy.clearRange}
					</button>
					<button
						type="button"
						disabled={!eventFeatures.length}
						onClick={() => onShow(eventFeatures.map(selectionFor))}
					>
						{copy.showOnMap}
					</button>
				</div>
				<div className="hue-heritage-dates">
					<label>
						{locale === "vi"
							? "Thử đổi ngày khai mạc (mô phỏng, không thay lịch gốc)"
							: "Simulate rescheduling opening day (does not edit the source)"}
						<input
							type="date"
							value={trialDate}
							onChange={(event) => setTrialDate(event.target.value)}
						/>
					</label>
					{trialDate && (
						<button type="button" onClick={() => setTrialDate("")}>
							{locale === "vi" ? "Khôi phục 25/04/2026" : "Restore 25 Apr 2026"}
						</button>
					)}
				</div>
				{range.invalid ? (
					<p className="hue-heritage-warn" role="alert">
						{copy.rangeInvalid}
					</p>
				) : null}
				{today ? <p className="hue-hint">{copy.today(today)}</p> : null}
				{today && !rangeSet && listed.length === 0 && split.ended.length ? (
					<p className="hue-hint">{copy.endedOnly(split.ended.length)}</p>
				) : null}
				<ul className="hue-heritage-list" id="hue-festival-list">
					{listed.map((event) => {
						const venueFeature = pointById(data, event.venueRef);
						const phase = today ? eventPhase(event, today) : null;
						return (
							<li key={event.id}>
								<div className="hue-heritage-row">
									<h4 className="hue-heritage-title">
										{event.title[locale]}{" "}
										{trialDate &&
											event.id === "festival-opening" &&
											(locale === "vi" ? "· MÔ PHỎNG" : "· SIMULATION")}
									</h4>
									{phase ? (
										<span className="hue-heritage-badge" data-phase={phase}>
											{copy.phase[phase]}
										</span>
									) : null}
								</div>
								<p className="hue-heritage-meta">
									{eventDates(event)} · {copy.venue}: {event.venue[locale]}
								</p>
								<p className="hue-heritage-meta">
									{copy.organizer}: {event.organizer[locale]}
								</p>
								{event.note ? (
									<p className="hue-hint">{event.note[locale]}</p>
								) : null}
								<div className="hue-heritage-actions">
									<button
										type="button"
										disabled={!venueFeature}
										onClick={() =>
											venueFeature && onSelect(selectionFor(venueFeature))
										}
									>
										{copy.openDetails}
									</button>
									<button
										type="button"
										aria-expanded={openEventId === event.id}
										aria-controls="hue-after-show"
										onClick={() =>
											setOpenEventId(openEventId === event.id ? null : event.id)
										}
									>
										{copy.afterShow}
									</button>
									{event.sources.map((source) => (
										<a
											key={source.url}
											href={source.url}
											target="_blank"
											rel="noreferrer noopener"
										>
											{source.label[locale]}
										</a>
									))}
								</div>
							</li>
						);
					})}
				</ul>
				{today && !rangeSet && split.ended.length ? (
					<div className="hue-heritage-actions">
						<button
							type="button"
							aria-expanded={showEnded}
							aria-controls="hue-festival-list"
							onClick={() => setShowEnded(!showEnded)}
						>
							{showEnded
								? copy.hideEnded(split.ended.length)
								: copy.showEnded(split.ended.length)}
						</button>
					</div>
				) : null}
				{openEvent && afterShow ? (
					<div id="hue-after-show" className="hue-heritage-detail">
						<h4>{copy.afterShowHeading(openEvent.title[locale])}</h4>
						<p className="hue-heritage-note">
							{copy.afterShowNoEnd(openEvent.venue[locale])}
						</p>
						{afterShow.status === "ok" ? (
							<>
								<p className="hue-hint">
									{copy.afterShowCoverage(afterShow.withHours, afterShow.total)}
								</p>
								{afterShow.places.length ? (
									<table className="hue-heritage-table">
										<thead>
											<tr>
												<th scope="col">{copy.placeColumn}</th>
												<th scope="col">{copy.hoursColumn}</th>
												<th scope="col">{copy.actionColumn}</th>
											</tr>
										</thead>
										<tbody>
											{afterShow.places.map((place) => (
												<tr key={place.id}>
													<th scope="row">
														{place.name || kindLabel(place.kind, locale)}
														<span className="hue-heritage-meta">
															{" "}
															{distanceText(place.meters, locale)}
														</span>
													</th>
													<td>{place.openingHours ?? "—"}</td>
													<td>
														<button
															type="button"
															onClick={() =>
																onSelect(selectionFor(place.feature))
															}
														>
															{copy.openDetails}
														</button>
													</td>
												</tr>
											))}
										</tbody>
									</table>
								) : (
									<p className="hue-hint">{copy.afterShowEmpty}</p>
								)}
							</>
						) : (
							<p className="hue-heritage-warn">{copy.afterShowVenueMissing}</p>
						)}
					</div>
				) : null}
			</section>

			<section
				className="hue-heritage-block"
				aria-labelledby="hue-timeline-heading"
			>
				<h3 id="hue-timeline-heading">{copy.timelineHeading}</h3>
				<p className="hue-hint">{copy.timelineLede}</p>
				<p className="hue-heritage-note">{heritageBasemapNote[locale]}</p>
				<LocalMedia
					key={selectionProps?.id || "none"}
					place={
						selectionProps?.name ||
						selectionProps?.id ||
						(locale === "vi" ? "Chưa chọn địa điểm" : "No location selected")
					}
				/>

				<label className="hue-heritage-period" htmlFor="hue-heritage-period">
					<span>{copy.period}</span>
					<select
						id="hue-heritage-period"
						value={filters.period ?? ""}
						onChange={(event) =>
							applyFilters({
								...filters,
								period: (event.target.value || null) as typeof filters.period,
							})
						}
					>
						<option value="">{copy.allPeriods}</option>
						{heritagePeriods.map((period) => (
							<option key={period.key} value={period.key}>
								{period.label[locale]}
							</option>
						))}
					</select>
				</label>

				<fieldset className="hue-heritage-facets">
					<legend>{copy.dynastyLegend}</legend>
					{heritageDynasties.map((dynasty) => (
						<label key={dynasty.key} className="hue-heritage-chip">
							<input
								type="checkbox"
								checked={filters.dynasties.includes(dynasty.key)}
								onChange={() => toggleDynasty(dynasty.key)}
							/>
							<span>
								{dynasty.label[locale]} ({counts.dynasties[dynasty.key] ?? 0})
							</span>
						</label>
					))}
					{counts.undated ? (
						<p className="hue-hint">{copy.undated(counts.undated)}</p>
					) : null}
				</fieldset>

				<fieldset className="hue-heritage-facets">
					<legend>{copy.styleLegend}</legend>
					{heritageStyles
						.filter((style) => (counts.styles[style.key] ?? 0) > 0)
						.map((style) => (
							<label key={style.key} className="hue-heritage-chip">
								<input
									type="checkbox"
									checked={filters.styles.includes(style.key)}
									onChange={() => toggleStyle(style.key)}
								/>
								<span>
									{style.label[locale]} ({counts.styles[style.key]})
								</span>
							</label>
						))}
					{(() => {
						const unlisted = heritageStyles.filter(
							(style) => !(counts.styles[style.key] ?? 0),
						);
						if (!unlisted.length) return null;
						return (
							<details className="hue-heritage-unlisted">
								<summary>{copy.styleUnlisted(unlisted.length)}</summary>
								<p className="hue-hint">
									{unlisted.map((style) => style.label[locale]).join(", ")}
								</p>
							</details>
						);
					})()}
				</fieldset>

				<fieldset className="hue-heritage-facets">
					<legend>{copy.statusLegend}</legend>
					{heritageStatuses
						.filter((status) => (counts.statuses[status.key] ?? 0) > 0)
						.map((status) => (
							<label key={status.key} className="hue-heritage-chip">
								<input
									type="checkbox"
									checked={filters.statuses.includes(status.key)}
									onChange={() => toggleStatus(status.key)}
								/>
								<span>
									{status.label[locale]} ({counts.statuses[status.key]})
								</span>
							</label>
						))}
					{(() => {
						const unlisted = heritageStatuses.filter(
							(status) => !(counts.statuses[status.key] ?? 0),
						);
						if (!unlisted.length) return null;
						return (
							<details className="hue-heritage-unlisted">
								<summary>{copy.statusUnlisted(unlisted.length)}</summary>
								<p className="hue-hint">
									{unlisted.map((status) => status.label[locale]).join(", ")}
								</p>
							</details>
						);
					})()}
				</fieldset>

				<div className="hue-heritage-actions">
					<p className="hue-heritage-meta" role="status">
						{copy.matches(sites.length, heritageSites.length)}
					</p>
					<button
						type="button"
						disabled={!siteFeatures.length}
						onClick={() => onShow(siteFeatures.map(selectionFor))}
					>
						{copy.showOnMap}
					</button>
					<button
						type="button"
						onClick={() => applyFilters(emptyHeritageFilters)}
					>
						{copy.reset}
					</button>
				</div>

				{sites.length ? (
					<ol className="hue-heritage-timeline">
						{sites.map((site) => {
							const feature = pointById(data, site.osmRef);
							return (
								<li key={site.id}>
									<p className="hue-heritage-year">{site.year ?? "—"}</p>
									<div>
										<h4 className="hue-heritage-title">{site.name[locale]}</h4>
										<p className="hue-heritage-meta">{site.built[locale]}</p>
										<p className="hue-heritage-meta">
											{heritageDynasties
												.map((dynasty) =>
													site.dynasties.includes(dynasty.key)
														? dynasty.label[locale]
														: null,
												)
												.filter((entry): entry is string => Boolean(entry))
												.join(", ") || copy.dynastyUnknown}
										</p>
										<p className="hue-heritage-meta">
											{heritageStyles
												.map((style) =>
													site.styles.includes(style.key)
														? style.label[locale]
														: null,
												)
												.filter((entry): entry is string => Boolean(entry))
												.join(", ")}
											{" · "}
											{heritageStatuses.find(
												(entry) => entry.key === site.status,
											)?.label[locale] ?? site.status}
											{site.unesco ? ` · ${copy.unesco}` : ""}
										</p>
										<p className="hue-hint">{site.note[locale]}</p>
										<div className="hue-heritage-actions">
											<button
												type="button"
												disabled={!feature}
												onClick={() =>
													feature && onSelect(selectionFor(feature))
												}
											>
												{copy.openDetails}
											</button>
											{site.sources.map((source) => (
												<a
													key={source.url}
													href={source.url}
													target="_blank"
													rel="noreferrer noopener"
												>
													{source.label[locale]}
												</a>
											))}
										</div>
									</div>
								</li>
							);
						})}
					</ol>
				) : (
					<p className="hue-hint">{copy.emptySites}</p>
				)}

				<div className="hue-heritage-detail">
					<h4>
						{copy.listingTitle}: {heritageListing.label[locale]}
					</h4>
					<p className="hue-hint">{heritageListing.note[locale]}</p>
					<div className="hue-heritage-actions">
						<a
							href={heritageListing.url}
							target="_blank"
							rel="noreferrer noopener"
						>
							UNESCO 678
						</a>
						<a
							href={heritageListing.agencyUrl}
							target="_blank"
							rel="noreferrer noopener"
						>
							{heritageListing.agency[locale]}
						</a>
						<a
							href={heritageListing.feesUrl}
							target="_blank"
							rel="noreferrer noopener"
						>
							{copy.fees}
						</a>
					</div>
				</div>
			</section>

			<section
				className="hue-heritage-block"
				aria-labelledby="hue-conservation-heading"
			>
				<h3 id="hue-conservation-heading">{copy.conservationHeading}</h3>
				<p className="hue-hint">{copy.conservationLede}</p>
				{selection && !point ? (
					<p className="hue-heritage-warn">{copy.pointIsPolygon}</p>
				) : null}
				{point ? (
					<>
						<p className="hue-heritage-meta">
							{copy.conservationPoint(selectionProps?.name || copy.unnamed)}
						</p>
						{conservation.nearest ? (
							<p className="hue-heritage-figure">
								{copy.nearest(
									conservation.nearest.site.name[locale],
									distanceText(conservation.nearest.meters, locale),
								)}
							</p>
						) : (
							<p className="hue-heritage-warn">{copy.noAnchor}</p>
						)}
						<p className="hue-heritage-warn">{copy.noPolygon}</p>
						<p className="hue-heritage-note">{copy.noLegal}</p>
						{conservation.unmapped.length ? (
							<p className="hue-hint">
								{copy.unmapped(
									conservation.unmapped
										.map((site) => site.name[locale])
										.join(", "),
								)}
							</p>
						) : null}
					</>
				) : (
					<p className="hue-hint">{copy.conservationNoSelection}</p>
				)}
				<dl className="hue-heritage-facts">
					<div>
						<dt>{copy.agency}</dt>
						<dd>{heritageListing.agency[locale]}</dd>
					</div>
					<div>
						<dt>{copy.updated}</dt>
						<dd>{sourceCheckedOn}</dd>
					</div>
				</dl>
				<div className="hue-heritage-actions">
					<button
						type="button"
						disabled={!selection}
						onClick={() => {
							if (!selection) return;
							onSave(selection);
							setSavedNotice(copy.saved);
						}}
					>
						{copy.save}
					</button>
					<p className="hue-heritage-meta" role="status" aria-live="polite">
						{savedNotice}
					</p>
				</div>
			</section>

			<section
				className="hue-heritage-block"
				aria-labelledby="hue-aodai-heading"
			>
				<h3 id="hue-aodai-heading">{copy.aodaiHeading}</h3>
				<p className="hue-hint">{copy.aodaiLede}</p>
				<p className="hue-heritage-note">{copy.demoNote}</p>

				<div className="hue-heritage-clocks">
					<label htmlFor="hue-aodai-start">
						<span>{copy.startAt}</span>
						<input
							id="hue-aodai-start"
							type="time"
							value={plan.startAt}
							onChange={(event) =>
								setPlan((current) => ({
									...current,
									startAt: event.target.value,
								}))
							}
						/>
					</label>
					<label htmlFor="hue-aodai-return">
						<span>{copy.returnBy}</span>
						<input
							id="hue-aodai-return"
							type="time"
							value={plan.returnBy}
							onChange={(event) =>
								setPlan((current) => ({
									...current,
									returnBy: event.target.value,
								}))
							}
						/>
					</label>
				</div>

				<fieldset className="hue-heritage-facets">
					<legend>{copy.durationsLegend}</legend>
					{(["preparing", "travel", "fitting", "photos"] as AoDaiStopKey[]).map(
						(key) => (
							<label
								key={key}
								htmlFor={`hue-aodai-${key}`}
								className="hue-heritage-chip"
							>
								<span>{copy.step[key]}</span>
								<input
									id={`hue-aodai-${key}`}
									type="number"
									inputMode="numeric"
									min={0}
									step={5}
									value={plan.durations[key] ?? ""}
									onChange={(event) => setDuration(key, event.target.value)}
								/>
							</label>
						),
					)}
				</fieldset>

				<fieldset className="hue-heritage-facets">
					<legend>{copy.moneyLegend}</legend>
					{(["budget", "service", "ticket", "deposit"] as AoDaiAmountKey[]).map(
						(key) => (
							<label
								key={key}
								htmlFor={`hue-aodai-money-${key}`}
								className="hue-heritage-chip"
							>
								<span>{amountName(key)}</span>
								<input
									id={`hue-aodai-money-${key}`}
									type="number"
									inputMode="numeric"
									min={0}
									step={1000}
									value={plan.money[key] ?? ""}
									onChange={(event) => setAmount(key, event.target.value)}
								/>
							</label>
						),
					)}
					<label className="hue-heritage-chip">
						<input
							type="checkbox"
							checked={plan.depositRefundable}
							onChange={(event) =>
								setPlan((current) => ({
									...current,
									depositRefundable: event.target.checked,
								}))
							}
						/>
						<span>{copy.refundable}</span>
					</label>
				</fieldset>

				{planner.timeline.length ? (
					<table className="hue-heritage-table">
						<thead>
							<tr>
								<th scope="col">{copy.stepColumn}</th>
								<th scope="col">{copy.startColumn}</th>
								<th scope="col">{copy.endColumn}</th>
							</tr>
						</thead>
						<tbody>
							{planner.timeline.map((stop) => (
								<tr key={stop.key}>
									<th scope="row">{copy.step[stop.key]}</th>
									<td>{clockText(stop.startMinute)}</td>
									<td>{clockText(stop.endMinute)}</td>
								</tr>
							))}
						</tbody>
					</table>
				) : null}

				<div
					className="hue-heritage-detail"
					data-state={planner.timeStatus}
					role="status"
					aria-live="polite"
				>
					{planner.timeStatus === "unknown" ? (
						<p className="hue-heritage-warn">{copy.timeUnknown}</p>
					) : (
						<>
							<p className="hue-heritage-figure">
								{copy.finish(
									planner.finishesAt === null
										? "—"
										: clockText(planner.finishesAt),
								)}
							</p>
							<p
								className={
									planner.timeStatus === "conflict"
										? "hue-heritage-warn"
										: "hue-heritage-note"
								}
							>
								{planner.spareMinutes !== null && planner.spareMinutes >= 0
									? copy.spare(String(planner.spareMinutes))
									: copy.overdue(String(Math.abs(planner.spareMinutes ?? 0)))}
							</p>
						</>
					)}
					{planner.cashNeeded === null ? null : (
						<p className="hue-heritage-meta">
							{copy.cashNeeded(moneyText(planner.cashNeeded, locale))}
						</p>
					)}
					{planner.spendWithRefund === null ? null : (
						<p className="hue-heritage-meta">
							{copy.spendWithRefund(moneyText(planner.spendWithRefund, locale))}
						</p>
					)}
					{planner.spendWithoutRefund === null ? null : (
						<p className="hue-heritage-meta">
							{copy.spendWithoutRefund(
								moneyText(planner.spendWithoutRefund, locale),
							)}
						</p>
					)}
					{planner.budgetStatus === "unknown" ? null : (
						<p
							className={
								planner.budgetStatus === "over"
									? "hue-heritage-warn"
									: "hue-heritage-note"
							}
						>
							{planner.budgetStatus === "over"
								? copy.budgetOver(
										moneyText(planner.overBy, locale),
										moneyText(plan.money.budget, locale),
									)
								: copy.budgetWithin(moneyText(plan.money.budget, locale))}
						</p>
					)}
				</div>
				<p className="hue-heritage-note">{copy.photoRule}</p>
			</section>

			<p className="hue-heritage-limits">{copy.limits}</p>
			<details className="hue-heritage-method">
				<summary>{copy.methodology}</summary>
				<dl>
					{method.map(([term, text]) => (
						<div key={term}>
							<dt>{term}</dt>
							<dd>{text}</dd>
						</div>
					))}
				</dl>
			</details>
		</section>
	);
}
