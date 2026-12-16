"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import "../../app/styles/hue-food-survey.css";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import { MediaIllustration } from "./discovery-media";
import { mediaOfGroup } from "./media";
import {
	type BrandSource,
	brandRows,
	brandSources,
	type Candidate,
	type ChayDaysId,
	type ChayKind,
	candidates,
	chayDays,
	chayKinds,
	chaySummary,
	type DraftProblem,
	dish,
	dishes,
	dishGroups,
	draftProblem,
	type EvidenceKind,
	emptyStore,
	evidenceKinds,
	type FoodFilters,
	type FoodObservation,
	type FoodSurveyStore,
	filterObservations,
	foodSurveyStorageKey,
	initialDraft,
	initialFilters,
	locateFeature,
	type MealWindowId,
	mealWindows,
	observationFrom,
	type PortionId,
	type PriceBandId,
	type PriceUnitId,
	parseFoodSurvey,
	portions,
	priceBands,
	priceStatistics,
	priceUnits,
	removeObservation,
	saveObservation,
	servingLabel,
} from "./food-survey";
import type { Data, Selection } from "./model";
import { kindLabel } from "./points";
import { wardNames } from "./roads";

const COPY = {
	vi: {
		heading: "Ẩm thực Huế · khảo sát giá và món",
		lede: "Tra cứu quán theo từng món, ghi giá đã khảo sát và so sánh trong cùng một khẩu phần. Tên quán khớp với món chỉ là ứng viên theo tên OSM — chưa xác minh.",
		storyHeading: "BS-01 · Một món, một địa danh",
		storyBody:
			"Cổng du lịch Huế gắn cơm hến với Cồn Hến, làng nằm trên cồn giữa sông Hương. Bài giới thiệu kể cách làm món và nhắc bún bò, bánh, chè cùng ẩm thực chay, cung đình; không bài nào xác nhận thực đơn của từng quán.",
		storyCaveat:
			"Cồn Hến là địa danh, không phải ranh giới một phường. Tên và giờ mở cửa trên OSM không phải giờ bán món.",
		storyAction: "Khảo sát quán cơm hến",
		storySources: "Nguồn",
		storyTourism: "Cổng du lịch Huế",
		storyAgency: "Cục Du lịch",
		photos: "Món ăn trong ảnh",
		photosHint:
			"Năm ảnh minh họa món, mỗi ảnh chụp đúng nơi ghi ngay dưới ảnh. Không ảnh nào là mặt bằng của quán nào, kể cả quán cùng tên món.",
		candidatesHeading: "Quán theo tên món (ứng viên)",
		candidatesHint:
			"Chỉ điểm có tên OSM chứa tên món và là cơ sở ăn uống. Không gán món cho mọi nhà hàng.",
		groupLegend: "Nhóm món",
		dishLegend: "Món đang chọn",
		allGroups: "Tất cả",
		allDishes: "Tất cả món trong nhóm",
		noCandidates:
			"Không tìm thấy tên quán nào trong lớp điểm khớp món đang chọn.",
		candidateTag: "ứng viên · chưa xác minh",
		openingHours: "Giờ mở cửa (OSM)",
		openingUnknown: "OSM không ghi",
		servingHours: "Giờ bán món đã khảo sát",
		servingUnknown: "Chưa rõ giờ bán món",
		openDetails: "Mở chi tiết",
		keep: "Lưu sổ tay",
		surveyThis: "Khảo sát quán này",
		keepSelection: "Lưu điểm đang chọn vào sổ tay",
		filtersHeading: "Bộ lọc",
		priceLegend: "Khoảng giá",
		anyPrice: "Mọi mức giá",
		windowsLegend: "Khung giờ",
		verifiedOnly: "Chỉ quan sát đã xác minh",
		chayOnly: "Chỉ món chay",
		rowsHeading: "Quan sát giá đã ghi",
		rowsHint:
			"Mỗi chỉ số tính trên đúng các dòng đã xác minh. Quán chưa rõ giờ bán món được xếp riêng, không tính là khớp khung giờ.",
		matched: "Khớp khung giờ",
		unknownServing: "Chưa rõ giờ bán món",
		outside: "Ngoài khung giờ",
		noRows: "Chưa có quan sát nào khớp bộ lọc.",
		formHeading: "Phiếu khảo sát",
		contribute: "Đóng góp dữ liệu thực địa (nhập tay)",
		formHint:
			"Ghi đúng một món, một khẩu phần và ngày quan sát. Dữ liệu chỉ nằm trong trình duyệt này.",
		placeLabel: "Quán",
		placeEmpty: "Chọn một quán",
		dishLabel: "Món",
		priceLabel: "Giá bán (đồng)",
		portionLabel: "Khẩu phần",
		unitLabel: "Đơn vị tính",
		dateLabel: "Ngày khảo sát",
		servingLabel: "Giờ bán món (từ–đến, 0–24)",
		servingFrom: "Từ giờ",
		servingTo: "Đến giờ",
		servingHint:
			"Để trống khi chưa xác nhận. Giờ mở cửa của quán không thay cho giờ bán món.",
		evidenceLabel: "Bằng chứng",
		evidenceNoteLabel: "Ghi lại bằng chứng",
		evidenceNoteHint:
			"Ví dụ: thực đơn chụp tại quán ngày 15/12, hoặc giá do cơ sở xác nhận.",
		chayLabel: "Thông tin chay",
		chayDaysLabel: "Lịch mở cửa",
		brandLabel: "Mốc thành lập (nếu có)",
		brandYear: "Năm",
		brandSource: "Loại mốc",
		noteLabel: "Ghi chú",
		consent:
			"Tôi chỉ lưu khảo sát này trên thiết bị này. Đây là quan sát của tôi, không phải thực đơn chính thức của quán.",
		save: "Lưu trên thiết bị này",
		clearAll: "Xóa toàn bộ khảo sát",
		saved: "Đã lưu một quan sát trên thiết bị này.",
		cleared: "Đã xóa toàn bộ quan sát và sự đồng ý.",
		removed: "Đã xóa một quan sát.",
		problem: {
			place: "Chọn một quán có thật trong lớp điểm.",
			dish: "Chọn một món trong danh mục.",
			price: "Giá phải là số lớn hơn 0.",
			observedOn: "Ngày khảo sát phải có dạng yyyy-mm-dd.",
			serving: "Giờ bán món phải là hai số nguyên 0–24 và khác nhau.",
			evidence: "Cần một bằng chứng cụ thể trước khi lưu.",
			consent: "Cần đồng ý lưu cục bộ trước khi lưu.",
		},
		statsHeading: "HUE-33 · Giá theo món, khẩu phần và ngày",
		statsHint:
			"Chỉ gộp các quan sát cùng món, cùng khẩu phần và cùng đơn vị. Cỡ mẫu, ngày và đơn vị luôn hiển thị.",
		colDish: "Món",
		colComparable: "Khẩu phần / đơn vị",
		colN: "n",
		colMedian: "Trung vị",
		colMean: "Trung bình",
		colRange: "Thấp nhất–cao nhất",
		colQuartiles: "Phân vị 25–75%",
		colDates: "Ngày khảo sát",
		wardsHeading: "So sánh theo phường, xã",
		wardsHint: "Chỉ so sánh trong cùng một dòng món, khẩu phần và đơn vị.",
		colWard: "Phường, xã",
		chayHeading: "HUE-34 · Lớp ăn chay",
		chayHint:
			"Cơ sở chỉ mở ngày chay được tách khỏi cơ sở mở hàng ngày. Chưa có chuyển đổi ngày âm lịch, nên không suy ra rằm hay mùng một.",
		chayKind: "Loại",
		chayDaysCol: "Lịch mở cửa",
		chayPlaces: "Số cơ sở",
		brandHeading: "HUE-35 · Quán lâu đời và thương hiệu bản địa",
		brandHint:
			"Mốc cơ sở tự công bố và mốc có tài liệu độc lập được ghi khác nhau.",
		colPlace: "Cơ sở",
		colYear: "Năm",
		colSource: "Loại mốc",
		colChecked: "Kiểm tra ngày",
		colEvidence: "Bằng chứng",
		deleteRow: "Xóa",
		unknown: "Không rõ",
		kindFood: (kind: string) => kindLabel(kind, "vi"),
		vnd: (value: number) => `${formatNumber("vi", value)}đ`,
	},
	en: {
		heading: "Huế food · dish and price survey",
		lede: "Look venues up dish by dish, record a surveyed price and compare it inside one portion. A venue whose OSM name matches a dish is a candidate only, not a confirmed menu.",
		storyHeading: "BS-01 · One dish, one place",
		storyBody:
			"The Huế tourism portal ties clam rice to Cồn Hến, the islet village in the Perfume river. Its article explains how the dish is made and names bún bò, bánh, chè, vegetarian and court food; neither article confirms any single venue's menu.",
		storyCaveat:
			"Cồn Hến is a place name, not a ward boundary. A name and opening hours on OSM are not the hours a dish is served.",
		storyAction: "Survey a clam rice venue",
		storySources: "Sources",
		storyTourism: "Huế tourism portal",
		storyAgency: "Vietnam National Authority of Tourism",
		photos: "Dishes in the photographs",
		photosHint:
			"Five illustrative dish frames, each shot where its own line says. None of them is any venue's premises, not even a venue sharing the dish name.",
		candidatesHeading: "Venues matched on a dish name (candidates)",
		candidatesHint:
			"Only eating places whose OSM name contains a dish name. No dish is assigned from the OSM kind.",
		groupLegend: "Dish group",
		dishLegend: "Dishes selected",
		allGroups: "All",
		allDishes: "Every dish in the group",
		noCandidates:
			"No venue name in the point layer matches the selected dishes.",
		candidateTag: "candidate · not confirmed",
		openingHours: "Opening hours (OSM)",
		openingUnknown: "Not on OSM",
		servingHours: "Surveyed serving hours",
		servingUnknown: "Serving hours not confirmed",
		openDetails: "Open details",
		keep: "Add to passport",
		surveyThis: "Survey this venue",
		keepSelection: "Add the selected point to the passport",
		filtersHeading: "Filters",
		priceLegend: "Price band",
		anyPrice: "Any price",
		windowsLegend: "Time windows",
		verifiedOnly: "Verified observations only",
		chayOnly: "Vegetarian only",
		rowsHeading: "Recorded price observations",
		rowsHint:
			"Every figure uses verified rows only. Venues whose serving hours nobody confirmed are listed apart and never count as a time match.",
		matched: "Inside the window",
		unknownServing: "Serving hours not confirmed",
		outside: "Outside the window",
		noRows: "No observation matches the current filters.",
		formHeading: "Survey form",
		contribute: "Fieldwork contribution (typed by hand)",
		formHint:
			"Record one dish, one portion and the day you saw it. The data stays in this browser.",
		placeLabel: "Venue",
		placeEmpty: "Choose a venue",
		dishLabel: "Dish",
		priceLabel: "Price (đồng)",
		portionLabel: "Portion",
		unitLabel: "Unit",
		dateLabel: "Surveyed on",
		servingLabel: "Serving hours (from–to, 0–24)",
		servingFrom: "From",
		servingTo: "To",
		servingHint:
			"Leave empty while unconfirmed. A venue's opening hours never stand in for serving hours.",
		evidenceLabel: "Evidence",
		evidenceNoteLabel: "Write the evidence down",
		evidenceNoteHint:
			"For example: a menu photographed on 15/12, or a price the venue confirmed.",
		chayLabel: "Vegetarian information",
		chayDaysLabel: "Opening pattern",
		brandLabel: "Founding year (if known)",
		brandYear: "Year",
		brandSource: "Kind of year",
		noteLabel: "Note",
		consent:
			"I keep this survey on this device only. It is my own observation, not the venue's official menu.",
		save: "Save on this device",
		clearAll: "Delete every survey",
		saved: "Saved one observation on this device.",
		cleared: "Deleted every observation and the consent.",
		removed: "Deleted one observation.",
		problem: {
			place: "Choose a venue that exists in the point layer.",
			dish: "Choose a dish from the catalogue.",
			price: "The price must be a number above 0.",
			observedOn: "The survey date must be yyyy-mm-dd.",
			serving: "Serving hours must be two different whole hours, 0–24.",
			evidence: "An observation needs one concrete piece of evidence.",
			consent: "Consent to keep it locally is required before saving.",
		},
		statsHeading: "HUE-33 · Price by dish, portion and date",
		statsHint:
			"Only observations with the same dish, portion and unit are pooled. Sample size, dates and unit always show.",
		colDish: "Dish",
		colComparable: "Portion / unit",
		colN: "n",
		colMedian: "Median",
		colMean: "Mean",
		colRange: "Lowest–highest",
		colQuartiles: "25–75% quantile",
		colDates: "Surveyed",
		wardsHeading: "Compared by ward",
		wardsHint: "Only within the same dish, portion and unit row.",
		colWard: "Ward",
		chayHeading: "HUE-34 · Vegetarian layer",
		chayHint:
			"Venues that open on vegetarian days only are kept apart from every-day ones. No solar-to-lunar conversion exists here, so no rằm or mùng một is claimed.",
		chayKind: "Kind",
		chayDaysCol: "Opening pattern",
		chayPlaces: "Venues",
		brandHeading: "HUE-35 · Long-standing venues and local brands",
		brandHint:
			"A founding year the venue claims and one an independent document records are labelled apart.",
		colPlace: "Venue",
		colYear: "Year",
		colSource: "Kind of year",
		colChecked: "Checked on",
		colEvidence: "Evidence",
		deleteRow: "Delete",
		unknown: "Unknown",
		kindFood: (kind: string) => kindLabel(kind, "en"),
		vnd: (value: number) => `${formatNumber("en", value)}đ`,
	},
} as const;

const listedCandidates = 40;

type FoodSurveyProps = {
	data: Data;
	selection: Selection | null;
	onSelect: (selection: Selection) => void;
	onShow: (places: Selection[]) => void;
	onSave: (selection: Selection) => void;
};

export function FoodSurvey({
	data,
	selection,
	onSelect,
	onShow,
	onSave,
}: FoodSurveyProps) {
	const locale = useLocale();
	const [storageError, setStorageError] = useState(false);
	const copy = COPY[locale];
	const uid = useId();
	const [group, setGroup] = useState<(typeof dishGroups)[number]["id"] | "all">(
		"com",
	);
	const [filters, setFilters] = useState<FoodFilters>(initialFilters);
	const [store, setStore] = useState<FoodSurveyStore>(emptyStore);
	const [draft, setDraft] = useState(() => initialDraft(""));
	const [status, setStatus] = useState<string | null>(null);
	const [problem, setProblem] = useState<DraftProblem | null>(null);
	const firstRender = useRef(true);
	const formRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		try {
			setStore(
				parseFoodSurvey(window.localStorage.getItem(foodSurveyStorageKey)),
			);
		} catch {
			setStorageError(true);
		}
		setDraft({ ...initialDraft(new Date().toISOString().slice(0, 10)) });
	}, []);

	const wardOf = useMemo(() => wardNames(data), [data]);
	const nameMatches = useMemo(
		() => candidates(data, filters.dishIds),
		[data, filters.dishIds],
	);
	const visibleDishes = useMemo(
		() =>
			group === "all"
				? dishes
				: dishes.filter((entry) => entry.group === group),
		[group],
	);
	const visible = useMemo(
		() => filterObservations(store.observations, filters),
		[store.observations, filters],
	);
	const constrained = !!(
		filters.windows.length ||
		filters.priceBandId ||
		filters.chayOnly
	);
	const surveyed = filters.windows.length
		? visible.buckets.matched
		: visible.rows;
	const matched = useMemo(
		() =>
			constrained
				? nameMatches.filter((entry) =>
						surveyed.some(
							(row) =>
								row.placeId === entry.id && entry.dishIds.includes(row.dishId),
						),
					)
				: nameMatches,
		[constrained, surveyed, nameMatches],
	);
	const stats = useMemo(
		() => priceStatistics(store.observations),
		[store.observations],
	);
	const chay = useMemo(
		() => chaySummary(store.observations),
		[store.observations],
	);
	const brands = useMemo(
		() => brandRows(store.observations),
		[store.observations],
	);
	const placeChoices = useMemo(() => {
		const rows: { id: string; name: string; ward: string }[] = matched.map(
			(entry) => ({ id: entry.id, name: entry.name, ward: entry.ward }),
		);
		if (
			selection?.dataset === "pois" &&
			!rows.some(
				(entry) => entry.id === String(selection.feature.properties?.id ?? ""),
			)
		) {
			const properties = selection.feature.properties ?? {};
			rows.unshift({
				id: String(properties.id ?? ""),
				name: String(properties.name ?? ""),
				ward: String(properties.ward ?? ""),
			});
		}
		return rows;
	}, [matched, selection]);

	const servingByPlace = useMemo(() => {
		const map = new Map<string, FoodObservation[]>();
		for (const row of surveyed) {
			map.set(row.placeId, [...(map.get(row.placeId) ?? []), row]);
		}
		return map;
	}, [surveyed]);

	// Highlight on every filter change, but never on the first paint: the parent
	// owns the map and this panel must not clear its highlight while it mounts.
	const highlightKey = JSON.stringify([
		filters,
		matched.map((entry) => entry.id),
	]);
	const highlight = useRef(highlightKey);
	useEffect(() => {
		if (firstRender.current) {
			firstRender.current = false;
			highlight.current = highlightKey;
			return;
		}
		if (highlight.current === highlightKey) return;
		highlight.current = highlightKey;
		onShow(matched.slice(0, listedCandidates).map((entry) => entry.selection));
	}, [highlightKey, matched, onShow]);

	const commit = (next: FoodSurveyStore) => {
		setStore(next);
		try {
			window.localStorage.setItem(foodSurveyStorageKey, JSON.stringify(next));
			setStorageError(false);
		} catch {
			setStorageError(true);
		}
	};

	const toggleDish = (id: string) =>
		setFilters((current) => ({
			...current,
			dishIds: current.dishIds.includes(id)
				? current.dishIds.filter((entry) => entry !== id)
				: [...current.dishIds, id],
		}));

	const toggleWindow = (id: MealWindowId) =>
		setFilters((current) => ({
			...current,
			windows: current.windows.includes(id)
				? current.windows.filter((entry) => entry !== id)
				: [...current.windows, id],
		}));

	const startSurvey = (candidate: Candidate | null, dishId: string) => {
		setDraft((current) => ({
			...current,
			placeId: candidate?.id ?? current.placeId,
			dishId,
			observedOn:
				current.observedOn === ""
					? new Date().toISOString().slice(0, 10)
					: current.observedOn,
		}));
		setProblem(null);
		formRef.current?.scrollIntoView({ block: "center" });
	};

	const submit = () => {
		const refusal = draftProblem(draft, store.consent);
		setProblem(refusal);
		if (refusal !== null) return;
		const place =
			placeChoices.find((entry) => entry.id === draft.placeId) ??
			(() => {
				const saved = store.observations.find(
					(entry) => entry.placeId === draft.placeId,
				);
				return saved
					? { id: saved.placeId, name: saved.placeName, ward: saved.ward }
					: null;
			})();
		if (place === null) {
			setProblem("place");
			return;
		}
		commit(
			saveObservation(
				store,
				observationFrom(draft, {
					placeId: place.id,
					placeName: place.name,
					ward: place.ward,
				}),
			),
		);
		setStatus(copy.saved);
	};

	const wardLabel = (code: string) => {
		if (code === "") return copy.unknown;
		return wardOf.get(code) ?? code;
	};

	const dishLabel = (id: string) => {
		const entry = dish(id);
		return entry === null ? copy.unknown : entry[locale];
	};

	const observationRow = (row: FoodObservation, bucket: string) => (
		<li key={row.id} className="hue-food-row">
			<span className="hue-food-row-main">
				<strong>{dishLabel(row.dishId)}</strong>
				<span className="hue-food-meta">
					{row.placeName || row.placeId} · {wardLabel(row.ward)} ·{" "}
					{copy.vnd(row.priceVnd)} /{" "}
					{priceUnits.find((entry) => entry.id === row.unit)?.[locale] ??
						row.unit}{" "}
					·{" "}
					{portions.find((entry) => entry.id === row.portion)?.[locale] ??
						row.portion}
				</span>
				<span className="hue-food-meta">
					{row.observedOn} · {bucket} ·{" "}
					{row.serving === null
						? copy.servingUnknown
						: servingLabel(row.serving)}
				</span>
			</span>
			<span className="hue-food-buttons">
				<button
					type="button"
					onClick={() => {
						const real = locateFeature(data, row.placeId);
						if (real) onSelect(real);
					}}
				>
					{copy.openDetails}
				</button>
				<button
					type="button"
					onClick={() => {
						commit(removeObservation(store, row.id));
						setStatus(copy.removed);
					}}
				>
					{copy.deleteRow}
				</button>
			</span>
		</li>
	);

	const bucketList = (
		items: readonly FoodObservation[],
		label: string,
		key: string,
	) =>
		items.length === 0 ? null : (
			<div key={key}>
				<h5>
					{label} · n={formatNumber(locale, items.length)}
				</h5>
				<ul className="hue-food-rows">
					{items.map((row) => observationRow(row, label))}
				</ul>
			</div>
		);

	return (
		<section className="hue-food" aria-labelledby={`${uid}-heading`}>
			<header className="hue-food-head">
				<h3 id={`${uid}-heading`}>{copy.heading}</h3>
				<p>{copy.lede}</p>
			</header>

			<section className="hue-food-story" aria-labelledby={`${uid}-story`}>
				<h4 id={`${uid}-story`}>{copy.storyHeading}</h4>
				<p>{copy.storyBody}</p>
				<p className="hue-food-caveat">{copy.storyCaveat}</p>
				<div className="hue-food-buttons">
					<button
						type="button"
						onClick={() => {
							setFilters({
								...initialFilters,
								dishIds: ["com-hen"],
							});
							setGroup("com");
							startSurvey(null, "com-hen");
						}}
					>
						{copy.storyAction}
					</button>
					<span className="hue-food-meta">
						{copy.storySources}:{" "}
						<a href="https://huetourism.gov.vn/am-thuc-hue-tinh-hoa-ket-tinh-tu-lich-su-va-tam-hon-xu-co-do/">
							{copy.storyTourism}
						</a>{" "}
						·{" "}
						<a href="https://nongthon.vietnamtourism.gov.vn/com-hen-hue-mon-an-dan-da-ben-dong-song-huong">
							{copy.storyAgency}
						</a>
					</span>
				</div>
			</section>

			<section className="hue-food-media" aria-labelledby={`${uid}-photos`}>
				<h4 id={`${uid}-photos`}>{copy.photos}</h4>
				<p className="hue-food-hint">{copy.photosHint}</p>
				<div className="hue-media-illustrations">
					{mediaOfGroup("food").map((photo) => (
						<MediaIllustration
							key={photo.file}
							photo={photo}
							title={
								dish(photo.anchorId ?? "")?.[locale] ?? photo.subject[locale]
							}
						/>
					))}
				</div>
			</section>

			<section aria-labelledby={`${uid}-candidates`}>
				<h4 id={`${uid}-candidates`}>{copy.candidatesHeading}</h4>
				<p className="hue-food-hint">
					{copy.candidatesHint}{" "}
					{locale === "vi"
						? "Lọc giờ, giá hoặc món chay chỉ giữ ứng viên có phiếu phù hợp. Xem cả những quán không khớp tên ở phần quan sát."
						: "Time, price or vegetarian filters require a matching survey. Observations also include venues without a name match."}
				</p>
				<div className="hue-food-picker">
					<label>
						<span>{copy.groupLegend}</span>
						<select
							value={group}
							onChange={(event) =>
								setGroup(
									event.target.value as
										| (typeof dishGroups)[number]["id"]
										| "all",
								)
							}
						>
							<option value="all">{copy.allGroups}</option>
							{dishGroups.map((entry) => (
								<option key={entry.id} value={entry.id}>
									{entry[locale]}
								</option>
							))}
						</select>
					</label>
					<fieldset>
						<legend>{copy.dishLegend}</legend>
						<div className="hue-food-chips">
							{visibleDishes.map((entry) => (
								<label key={entry.id} className="hue-food-chip">
									<input
										type="checkbox"
										checked={filters.dishIds.includes(entry.id)}
										onChange={() => toggleDish(entry.id)}
									/>
									<span>{entry[locale]}</span>
								</label>
							))}
						</div>
					</fieldset>
				</div>

				{matched.length === 0 ? (
					<p className="hue-food-hint">{copy.noCandidates}</p>
				) : (
					<ul className="hue-food-candidates">
						{matched.slice(0, listedCandidates).map((entry) => {
							const servings = servingByPlace.get(entry.id) ?? [];
							const serving = servings.find(
								(row) =>
									row.serving !== null && entry.dishIds.includes(row.dishId),
							);
							return (
								<li key={entry.id} className="hue-food-candidate">
									<span className="hue-food-row-main">
										<strong>{entry.name}</strong>
										<span className="hue-food-meta">
											{copy.kindFood(entry.kind)} · {wardLabel(entry.ward)} ·{" "}
											{entry.dishIds.map(dishLabel).join(", ")}
										</span>
										<span className="hue-food-meta">
											{copy.openingHours}:{" "}
											{entry.openingHours ?? copy.openingUnknown}
										</span>
										<span className="hue-food-meta">
											{copy.servingHours}:{" "}
											{serving?.serving
												? `${dishLabel(serving.dishId)} · ${servingLabel(serving.serving)}`
												: copy.servingUnknown}
										</span>
										<span className="hue-food-tag">{copy.candidateTag}</span>
									</span>
									<span className="hue-food-buttons">
										<button
											type="button"
											onClick={() => onSelect(entry.selection)}
										>
											{copy.openDetails}
										</button>
										<button
											type="button"
											onClick={() => onSave(entry.selection)}
										>
											{copy.keep}
										</button>
										<button
											type="button"
											onClick={() => startSurvey(entry, entry.dishIds[0] ?? "")}
										>
											{copy.surveyThis}
										</button>
									</span>
								</li>
							);
						})}
					</ul>
				)}

				{selection?.dataset === "pois" ? (
					<p className="hue-food-buttons">
						<button type="button" onClick={() => onSave(selection)}>
							{copy.keepSelection}
						</button>
					</p>
				) : null}
			</section>

			<section aria-labelledby={`${uid}-filters`}>
				<h4 id={`${uid}-filters`}>{copy.filtersHeading}</h4>
				<div className="hue-food-picker">
					<label>
						<span>{copy.priceLegend}</span>
						<select
							value={filters.priceBandId ?? ""}
							onChange={(event) =>
								setFilters((current) => ({
									...current,
									priceBandId:
										event.target.value === ""
											? null
											: (event.target.value as PriceBandId),
								}))
							}
						>
							<option value="">{copy.anyPrice}</option>
							{priceBands.map((band) => (
								<option key={band.id} value={band.id}>
									{band[locale]}
								</option>
							))}
						</select>
					</label>
					<fieldset>
						<legend>{copy.windowsLegend}</legend>
						<div className="hue-food-chips">
							{mealWindows.map((window) => (
								<label key={window.id} className="hue-food-chip">
									<input
										type="checkbox"
										checked={filters.windows.includes(window.id)}
										onChange={() => toggleWindow(window.id)}
									/>
									<span>
										{window[locale]} ({String(window.from).padStart(2, "0")}–
										{String(window.to).padStart(2, "0")}h)
									</span>
								</label>
							))}
						</div>
					</fieldset>
					<label className="hue-food-chip">
						<input
							type="checkbox"
							checked={filters.verifiedOnly}
							onChange={() =>
								setFilters((current) => ({
									...current,
									verifiedOnly: !current.verifiedOnly,
								}))
							}
						/>
						<span>{copy.verifiedOnly}</span>
					</label>
					<label className="hue-food-chip">
						<input
							type="checkbox"
							checked={filters.chayOnly}
							onChange={() =>
								setFilters((current) => ({
									...current,
									chayOnly: !current.chayOnly,
								}))
							}
						/>
						<span>{copy.chayOnly}</span>
					</label>
				</div>
			</section>

			<section aria-labelledby={`${uid}-rows`}>
				<h4 id={`${uid}-rows`}>{copy.rowsHeading}</h4>
				<p className="hue-food-hint">{copy.rowsHint}</p>
				{visible.rows.length === 0 ? (
					<p className="hue-food-hint">{copy.noRows}</p>
				) : (
					<>
						{bucketList(visible.buckets.matched, copy.matched, "matched")}
						{bucketList(
							visible.buckets.unknown,
							copy.unknownServing,
							"unknown",
						)}
						{bucketList(visible.buckets.outside, copy.outside, "outside")}
					</>
				)}
			</section>

			{/* The form is typed fieldwork, not sourced data: it opens on request. */}
			<details className="hue-contribute">
				<summary>{copy.contribute}</summary>
				<section
					ref={formRef}
					className="hue-food-form"
					aria-labelledby={`${uid}-form`}
				>
					<h4 id={`${uid}-form`}>{copy.formHeading}</h4>
					<p className="hue-food-hint">
						{copy.formHint}{" "}
						{locale === "vi"
							? "Lưu lại cùng quán, món, khẩu phần, đơn vị và ngày sẽ cập nhật giá cũ. Nhập giá bằng chữ số, không có dấu phân cách."
							: "Saving the same venue, dish, portion, unit and day updates its price. Enter digits without separators."}
					</p>
					<div className="hue-food-grid">
						<label>
							<span>{copy.placeLabel}</span>
							<select
								value={draft.placeId}
								onChange={(event) =>
									setDraft({ ...draft, placeId: event.target.value })
								}
							>
								<option value="">{copy.placeEmpty}</option>
								{placeChoices.map((place) => (
									<option key={place.id} value={place.id}>
										{place.name} · {wardLabel(place.ward)}
									</option>
								))}
							</select>
						</label>
						<label>
							<span>{copy.dishLabel}</span>
							<select
								value={draft.dishId}
								onChange={(event) =>
									setDraft({ ...draft, dishId: event.target.value })
								}
							>
								<option value="">{copy.allDishes}</option>
								{dishes.map((entry) => (
									<option key={entry.id} value={entry.id}>
										{entry[locale]}
									</option>
								))}
							</select>
						</label>
						<label>
							<span>{copy.priceLabel}</span>
							<input
								inputMode="numeric"
								value={draft.price}
								onChange={(event) =>
									setDraft({ ...draft, price: event.target.value })
								}
							/>
						</label>
						<label>
							<span>{copy.portionLabel}</span>
							<select
								value={draft.portion}
								onChange={(event) =>
									setDraft({
										...draft,
										portion: event.target.value as PortionId,
									})
								}
							>
								{portions.map((entry) => (
									<option key={entry.id} value={entry.id}>
										{entry[locale]}
									</option>
								))}
							</select>
						</label>
						<label>
							<span>{copy.unitLabel}</span>
							<select
								value={draft.unit}
								onChange={(event) =>
									setDraft({
										...draft,
										unit: event.target.value as PriceUnitId,
									})
								}
							>
								{priceUnits.map((entry) => (
									<option key={entry.id} value={entry.id}>
										{entry[locale]}
									</option>
								))}
							</select>
						</label>
						<label>
							<span>{copy.dateLabel}</span>
							<input
								type="date"
								value={draft.observedOn}
								onChange={(event) =>
									setDraft({ ...draft, observedOn: event.target.value })
								}
							/>
						</label>
					</div>

					<fieldset className="hue-food-serving">
						<legend>{copy.servingLabel}</legend>
						<label>
							<span>{copy.servingFrom}</span>
							<input
								inputMode="numeric"
								value={draft.servingFrom}
								onChange={(event) =>
									setDraft({ ...draft, servingFrom: event.target.value })
								}
							/>
						</label>
						<label>
							<span>{copy.servingTo}</span>
							<input
								inputMode="numeric"
								value={draft.servingTo}
								onChange={(event) =>
									setDraft({ ...draft, servingTo: event.target.value })
								}
							/>
						</label>
						<p className="hue-food-hint">{copy.servingHint}</p>
					</fieldset>

					<div className="hue-food-grid">
						<label>
							<span>{copy.evidenceLabel}</span>
							<select
								value={draft.evidenceKind}
								onChange={(event) =>
									setDraft({
										...draft,
										evidenceKind: event.target.value as EvidenceKind,
									})
								}
							>
								{evidenceKinds.map((entry) => (
									<option key={entry.id} value={entry.id}>
										{entry[locale]}
									</option>
								))}
							</select>
						</label>
						<label>
							<span>{copy.evidenceNoteLabel}</span>
							<input
								value={draft.evidenceNote}
								onChange={(event) =>
									setDraft({ ...draft, evidenceNote: event.target.value })
								}
							/>
						</label>
						<label>
							<span>{copy.chayLabel}</span>
							<select
								value={draft.chayKind}
								onChange={(event) =>
									setDraft({
										...draft,
										chayKind: event.target.value as ChayKind | "",
									})
								}
							>
								<option value="">{copy.unknown}</option>
								{chayKinds.map((entry) => (
									<option key={entry.id} value={entry.id}>
										{entry[locale]}
									</option>
								))}
							</select>
						</label>
						<label>
							<span>{copy.chayDaysLabel}</span>
							<select
								value={draft.chayDays}
								onChange={(event) =>
									setDraft({
										...draft,
										chayDays: event.target.value as ChayDaysId | "",
									})
								}
							>
								<option value="">{copy.unknown}</option>
								{chayDays.map((entry) => (
									<option key={entry.id} value={entry.id}>
										{entry[locale]}
									</option>
								))}
							</select>
						</label>
						<label>
							<span>{copy.brandYear}</span>
							<input
								inputMode="numeric"
								value={draft.brandYear}
								onChange={(event) =>
									setDraft({ ...draft, brandYear: event.target.value })
								}
							/>
						</label>
						<label>
							<span>{copy.brandSource}</span>
							<select
								value={draft.brandSource}
								onChange={(event) =>
									setDraft({
										...draft,
										brandSource: event.target.value as BrandSource | "",
									})
								}
							>
								<option value="">{copy.unknown}</option>
								{brandSources.map((entry) => (
									<option key={entry.id} value={entry.id}>
										{entry[locale]}
									</option>
								))}
							</select>
						</label>
					</div>
					<p className="hue-food-hint">{copy.evidenceNoteHint}</p>
					<label>
						<span>{copy.noteLabel}</span>
						<input
							value={draft.note}
							onChange={(event) =>
								setDraft({ ...draft, note: event.target.value })
							}
						/>
					</label>
					<label className="hue-food-chip">
						<input
							type="checkbox"
							checked={store.consent}
							onChange={() => commit({ ...store, consent: !store.consent })}
						/>
						<span>{copy.consent}</span>
					</label>
					<div className="hue-food-buttons">
						<button type="button" onClick={submit}>
							{copy.save}
						</button>
						<button
							type="button"
							onClick={() => {
								commit(emptyStore());
								setStatus(copy.cleared);
							}}
						>
							{copy.clearAll}
						</button>
					</div>
					<p aria-live="polite" className="hue-food-status">
						{storageError
							? locale === "vi"
								? "Không cập nhật được bộ nhớ. Thay đổi chỉ trong phiên; dữ liệu cũ có thể vẫn còn."
								: "Storage unavailable. Session changes only; old records may remain."
							: problem === null
								? (status ?? "")
								: copy.problem[problem]}
					</p>
				</section>
			</details>

			{stats.length ? (
				<section aria-labelledby={`${uid}-stats`}>
					<h4 id={`${uid}-stats`}>{copy.statsHeading}</h4>
					<p className="hue-food-hint">{copy.statsHint}</p>
					<div className="hue-food-scroll">
						<table>
							<caption>{copy.statsHeading}</caption>
							<thead>
								<tr>
									<th scope="col">{copy.colDish}</th>
									<th scope="col">{copy.colComparable}</th>
									<th scope="col">{copy.colN}</th>
									<th scope="col">{copy.colMedian}</th>
									<th scope="col">{copy.colMean}</th>
									<th scope="col">{copy.colRange}</th>
									<th scope="col">{copy.colQuartiles}</th>
									<th scope="col">{copy.colDates}</th>
								</tr>
							</thead>
							<tbody>
								{stats.map((row) => (
									<tr key={row.key}>
										<th scope="row">{dishLabel(row.dishId)}</th>
										<td>
											{portions.find((entry) => entry.id === row.portion)?.[
												locale
											] ?? row.portion}{" "}
											/{" "}
											{priceUnits.find((entry) => entry.id === row.unit)?.[
												locale
											] ?? row.unit}
										</td>
										<td>{formatNumber(locale, row.n)}</td>
										<td>{copy.vnd(row.medianVnd)}</td>
										<td>{copy.vnd(row.meanVnd)}</td>
										<td>
											{copy.vnd(row.minVnd)}–{copy.vnd(row.maxVnd)}
										</td>
										<td>
											{copy.vnd(row.p25Vnd)}–{copy.vnd(row.p75Vnd)}
										</td>
										<td>
											{row.firstObservedOn} → {row.lastObservedOn}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<h5>{copy.wardsHeading}</h5>
					<p className="hue-food-hint">{copy.wardsHint}</p>
					<div className="hue-food-scroll">
						<table>
							<caption>{copy.wardsHeading}</caption>
							<thead>
								<tr>
									<th scope="col">{copy.colDish}</th>
									<th scope="col">{copy.colComparable}</th>
									<th scope="col">{copy.colWard}</th>
									<th scope="col">{copy.colN}</th>
									<th scope="col">{copy.colMedian}</th>
									<th scope="col">{copy.colRange}</th>
								</tr>
							</thead>
							<tbody>
								{stats.flatMap((group) =>
									group.wards.map((ward) => (
										<tr key={`${group.key}|${ward.ward}`}>
											<th scope="row">{dishLabel(group.dishId)}</th>
											<td>
												{portions.find((entry) => entry.id === group.portion)?.[
													locale
												] ?? group.portion}{" "}
												/{" "}
												{priceUnits.find((unit) => unit.id === group.unit)?.[
													locale
												] ?? group.unit}
											</td>
											<td>{wardLabel(ward.ward)}</td>
											<td>{formatNumber(locale, ward.n)}</td>
											<td>{copy.vnd(ward.medianVnd)}</td>
											<td>
												{copy.vnd(ward.minVnd)}–{copy.vnd(ward.maxVnd)}
											</td>
										</tr>
									)),
								)}
							</tbody>
						</table>
					</div>
				</section>
			) : null}

			{chay.length ? (
				<section aria-labelledby={`${uid}-chay`}>
					<h4 id={`${uid}-chay`}>{copy.chayHeading}</h4>
					<p className="hue-food-hint">{copy.chayHint}</p>
					<ul className="hue-food-rows">
						{chay.map((row) => (
							<li key={`${row.kind}|${row.days}`} className="hue-food-row">
								<span className="hue-food-row-main">
									<strong>
										{chayKinds.find((entry) => entry.id === row.kind)?.[
											locale
										] ?? row.kind}
									</strong>
									<span className="hue-food-meta">
										{copy.chayDaysCol}:{" "}
										{chayDays.find((entry) => entry.id === row.days)?.[
											locale
										] ?? row.days}
									</span>
									<span className="hue-food-meta">
										{copy.chayPlaces}: {formatNumber(locale, row.places.length)}{" "}
										· {copy.colN}={formatNumber(locale, row.n)}
									</span>
								</span>
							</li>
						))}
					</ul>
				</section>
			) : null}

			{brands.length ? (
				<section aria-labelledby={`${uid}-brand`}>
					<h4 id={`${uid}-brand`}>{copy.brandHeading}</h4>
					<p className="hue-food-hint">{copy.brandHint}</p>
					<div className="hue-food-scroll">
						<table>
							<caption>{copy.brandHeading}</caption>
							<thead>
								<tr>
									<th scope="col">{copy.colPlace}</th>
									<th scope="col">{copy.colYear}</th>
									<th scope="col">{copy.colSource}</th>
									<th scope="col">{copy.colChecked}</th>
									<th scope="col">{copy.colEvidence}</th>
								</tr>
							</thead>
							<tbody>
								{brands.map((row) => (
									<tr key={row.placeId}>
										<th scope="row">{row.placeName || row.placeId}</th>
										<td>{formatNumber(locale, row.foundedYear)}</td>
										<td>
											{brandSources.find((entry) => entry.id === row.source)?.[
												locale
											] ?? row.source}
										</td>
										<td>{row.checkedOn}</td>
										<td>{row.evidenceNote}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</section>
			) : null}

			<p className="hue-food-hint" aria-live="polite">
				{copy.filtersHeading}:{" "}
				{filters.dishIds.length === 0
					? copy.allDishes
					: filters.dishIds.map(dishLabel).join(", ")}{" "}
				·{" "}
				{filters.priceBandId === null
					? copy.anyPrice
					: priceBands.find((band) => band.id === filters.priceBandId)?.[
							locale
						]}{" "}
				·{" "}
				{filters.windows.length === 0
					? copy.windowsLegend
					: filters.windows
							.map(
								(window) =>
									mealWindows.find((entry) => entry.id === window)?.[locale],
							)
							.join(", ")}{" "}
				· n={formatNumber(locale, visible.rows.length)}
			</p>
		</section>
	);
}
