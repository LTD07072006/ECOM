"use client";

import { memo, useMemo, useRef, useState } from "react";
import "../../app/styles/hue-craft-atlas.css";
import { useLocale } from "../../lib/i18n/provider";
import {
	type AtlasFilters,
	atlasCounts,
	crafts,
	defaultAtlasFilters,
	defaultProductFilters,
	type EvidenceGrade,
	type FieldNote,
	featureIndex,
	filterPlaces,
	filterProducts,
	gradeFor,
	type NoteDraft,
	type NoteKind,
	noteIndex,
	type OcRank,
	ocopState,
	ocopSourced,
	type Product,
	type ProductFilters,
	parseMonths,
	placeSelection,
	places,
	products,
	type Role,
	relationsFor,
	seasonState,
	showTargets,
	validateNote,
} from "./craft-atlas";
import type { Data, Selection } from "./model";
import { featureProperties } from "./workspace-data";
import { MediaIllustration } from "./discovery-media";
import { type MediaPhoto, mediaKey, mediaOfGroup } from "./media";

const ROLES: readonly Role[] = ["making", "experience", "shop"];
const YEARS_MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
const OC_RANKS: readonly OcRank[] = [3, 4, 5];

const COPY = {
	vi: {
		heading: "Làng nghề, nghệ nhân và chuỗi giá trị",
		lede: "Phân biệt nơi sản xuất, nơi trải nghiệm và điểm bán của từng nghề Huế, kèm mức bằng chứng cho từng vai trò. Địa danh trên bản đồ không phải xưởng đã xác minh, và không có mối quan hệ mua bán nào được suy ra từ khoảng cách hay tên giống nhau.",
		photos: "Ảnh nghề và làng nghề",
		photosHint:
			"Mỗi ảnh chụp đúng cảnh ghi trong chú thích, không phải ảnh minh họa thay thế. Nơi chụp có thể không phải làng: ảnh hoa giấy chụp trước chùa Thiên Mụ, ảnh hương chụp ở quầy ven đường.",
		photoTitles: { "non-la-hue": "Nón lá thường" } as Record<string, string>,
		counts: (
			linked: number,
			total: number,
			verified: number,
			context: number,
			missing: number,
		) =>
			`${linked}/${total} địa điểm có neo công khai · ${verified} vai trò đã xác minh · ${context} chỉ là địa danh · ${missing} chưa có neo`,
		filters: "Lọc theo vai trò, nghề và địa bàn",
		role: "Vai trò",
		all: "Tất cả",
		craft: "Nghề, sản phẩm",
		ward: "Phường, xã",
		verifiedOnly: "Chỉ hiện vai trò đã có nguồn xác nhận",
		show: "Hiện trên bản đồ",
		showHint:
			"Đánh dấu các điểm và phường, xã của danh sách đang lọc trên bản đồ hiện có. Bản đồ không được tạo mới ở đây.",
		shown: (points: number, wards: number) =>
			`Đã gửi ${points} điểm và ${wards} phường, xã sang bản đồ.`,
		matches: (rows: number) => `${rows} địa điểm khớp bộ lọc`,
		roles: {
			making: "Nơi sản xuất",
			experience: "Nơi trải nghiệm",
			shop: "Điểm bán",
		},
		roleGlyph: { making: "▲", experience: "●", shop: "■" },
		grades: {
			verified: "Đã xác minh",
			fieldwork: "Ghi chép thực địa",
			context: "Chỉ là địa danh công khai",
		} satisfies Record<EvidenceGrade, string>,
		statusLabel: "Tiếp khách",
		status: {
			open: "Đang tiếp khách (theo nguồn)",
			paused: "Tạm ngừng",
			unknown: "Chưa xác minh trạng thái",
		},
		place: "Địa điểm",
		evidence: "Nguồn và ngày kiểm tra",
		actions: "Hành động",
		openDetails: "Mở chi tiết",
		save: "Lưu hộ chiếu",
		noAnchor: "Chưa có neo công khai",
		noCraft: "Chưa xác định nghề",
		noAnchorHint:
			"Chưa có điểm công khai trong dữ liệu nền, nên chỉ thêm ghi chép thực địa thay vì tự đặt toạ độ.",
		empty:
			"Không địa điểm nào khớp bộ lọc. Bỏ bớt điều kiện hoặc thêm ghi chép thực địa.",
		ocopHeading: "Sản phẩm OCOP",
		ocopLede:
			"Sao, quyết định công nhận, thời hạn và kênh trực tuyến chỉ hiện khi nguồn công bố. Thiếu dữ liệu ghi là chưa rõ, không quy về còn hiệu lực.",
		stars: "Sao",
		unit: "Đơn vị sản xuất",
		decision: "Quyết định",
		validity: "Hiệu lực",
		validityValue: {
			valid: "Còn hiệu lực",
			expired: "Hết hiệu lực",
			unknown: "Chưa rõ hiệu lực",
		},
		online: "Kênh trực tuyến",
		conditions: "Điều kiện",
		product: "Sản phẩm",
		unknown: "Chưa rõ",
		valid: "Còn hiệu lực",
		expired: "Hết hiệu lực",
		onlineValue: { yes: "Có", no: "Không", unknown: "Chưa rõ kênh trực tuyến" },
		ocopEmpty: "Không sản phẩm nào khớp bộ lọc OCOP.",
		seasonHeading: "Mùa vụ, đầm phá và cộng đồng",
		seasonLede:
			"Mùa vụ thông thường tách khỏi tình trạng còn hàng trong ngày. Mỗi tháng chỉ nhận trạng thái khi có nguồn ghi lại, nếu không thì để chưa xác minh.",
		month: "Tháng",
		seasonValue: {
			"in-season": "Trong mùa (theo nguồn)",
			"out-of-season": "Ngoài mùa (theo nguồn)",
			unknown: "Chưa có nguồn mùa vụ",
		},
		stock: "Còn hàng trong ngày",
		stockValue: {
			unknown: "Chưa xác minh",
			"in-season": "Cơ sở tự báo còn hàng",
			"out-of-season": "Cơ sở tự báo hết vụ",
			paused: "Cơ sở tự báo tạm ngừng",
		},
		reconfirm: "Phải xác nhận lại với đơn vị tổ chức trước mỗi chuyến.",
		sensitive:
			"Không công bố toạ độ khai thác; chỉ điểm hẹn do đơn vị tổ chức cung cấp.",
		consent: "Mức đồng thuận",
		consentValue: {
			published: "Đã đồng ý công bố",
			pending: "Chưa có đồng thuận — chưa công bố lời kể",
			withdrawn: "Đã rút đồng thuận — đã gỡ nội dung",
		},
		language: "Bản ghi ngôn ngữ địa phương",
		languageValue: (available: boolean, consent: boolean) =>
			!available
				? "Chưa có bản ghi"
				: consent
					? "Có, đã được đồng ý"
					: "Có bản ghi, chưa được đồng ý",
		capacity: "Số khách tối đa",
		capacityValue: (value: number | null) =>
			value === null ? "Chưa được cơ sở xác nhận" : `${value} khách`,
		contact: "Kênh đặt trải nghiệm",
		contactValue: (value: string | null) =>
			value ?? "Chưa có kênh được phép công bố",
		addFieldwork: "Thêm ghi chép thực địa",
		chainHeading: "Chuỗi giá trị của một sản phẩm",
		chainLede:
			"Đường liền chỉ dành cho quan hệ đã có nguồn xác nhận hai đầu. Đường đứt là quan hệ còn thiếu bằng chứng, không phải giao dịch đã biết.",
		chainStep: "Mắt xích",
		chainState: "Bằng chứng",
		chainSteps: [
			["source", "Nguồn nguyên liệu"],
			["making", "Nghệ nhân và cơ sở sản xuất"],
			["gathering", "Điểm tập kết"],
			["shop", "Cửa hàng phân phối"],
			["tourist", "Điểm bán tại khu du lịch"],
			["online", "Kênh thương mại điện tử"],
		] as readonly (readonly [string, string])[],
		chainMissing: "Chưa có bằng chứng",
		chainLinked: "Có ghi chép thực địa",
		chainVerified: "Đã xác minh",
		chainRelation: "Quan hệ chưa xác minh",
		chainSolid: "Nét liền: quan hệ đã xác minh",
		chainDashed: "Nét đứt: quan hệ chưa xác minh",
		chainNone: "Chưa có quan hệ nào giữa hai đầu của chuỗi này.",
		notesHeading: "Ghi chép thực địa trên thiết bị",
		notesLede:
			"Ghi chép chỉ lưu trong phiên trình duyệt, cần tên nguồn và ngày kiểm tra. Ghi chép không nâng mức đã xác minh và không thay thế xác nhận của cơ sở.",
		notesEmpty: "Chưa có ghi chép nào trong phiên này.",
		contribute: "Đóng góp dữ liệu thực địa (nhập tay)",
		kind: "Loại ghi chép",
		kinds: {
			role: "Xác nhận vai trò",
			relation: "Xác nhận quan hệ",
			season: "Ghi mùa vụ",
		},
		source: "Nguồn (bắt buộc)",
		sourcePlaceholder: "Ví dụ: phiếu khảo sát tại xưởng ngày 15/12",
		url: "Đường dẫn nguồn",
		checked: "Ngày kiểm tra",
		summary: "Ghi chú",
		consentBox:
			"Người cung cấp đã đồng ý cho công bố chi tiết này (bắt buộc với hồ sơ cộng đồng hoặc địa điểm không công khai).",
		toPlace: "Nối tới địa điểm",
		months: "Tháng trong mùa, cách nhau dấu phẩy",
		submit: "Lưu ghi chép",
		remove: "Xoá",
		reasons: {
			source: "Cần tên nguồn trước khi lưu.",
			checked: "Ngày kiểm tra phải theo dạng năm-tháng-ngày.",
			target: "Chọn đủ địa điểm, vai trò hoặc tháng cho loại ghi chép này.",
			consent:
				"Hồ sơ cộng đồng cần đồng thuận của người cung cấp trước khi lưu.",
		},
		saved: "Đã lưu ghi chép trong phiên này.",
		legend: "Chú giải",
		legendRows: [
			["▲", "Nơi sản xuất", "xưởng, lò hoặc gia đình làm nghề."],
			["●", "Nơi trải nghiệm", "điểm đón khách, có thể trùng nơi sản xuất."],
			["■", "Điểm bán", "cửa hàng, chợ hoặc quầy quà tặng."],
			["— —", "Nét đứt", "quan hệ chưa xác minh, không phải lộ trình."],
		] as readonly (readonly [string, string, string])[],
		limits:
			"10/12 địa điểm có neo trong ảnh chụp OSM 03/12/2026; hai làng nghề chưa có điểm công khai nên không được ghim. Không địa điểm nào xác nhận lịch tiếp khách, giá hay năng lực đón khách trong ngày.",
		noRank:
			"Không xếp hạng nghệ nhân hay cơ sở. Thiếu dữ liệu không phải giá trị 0 và không phải bằng chứng vắng khách.",
		method: "Nguồn, mức bằng chứng và giới hạn",
		methodRows: [
			[
				"Mức bằng chứng",
				"Đã xác minh khi nguồn công khai nêu đúng vai trò của địa điểm. Chỉ là địa danh khi nguồn mới đặt tên làng nghề hoặc điểm đến. Ghi chép thực địa là mức riêng, do người khảo sát nhập.",
			],
			[
				"Neo bản đồ",
				"Chỉ dùng ID gốc của ảnh chụp OSM. Không tạo điểm mới, không suy ra toạ độ cho làng nghề chưa có điểm công khai.",
			],
			[
				"Quan hệ chuỗi",
				"Chỉ nối hai đầu khi có nguồn xác nhận quan hệ cung ứng. Khoảng cách gần, tên giống nhau hoặc cùng loại sản phẩm không phải bằng chứng.",
			],
			[
				"OCOP",
				"Sao lấy từ nguồn công bố sản phẩm. Quyết định, thời hạn và kênh trực tuyến để chưa rõ khi nguồn không nêu; không suy ra còn hiệu lực. Sản phẩm chỉ có số sao mà không có trường nào khác có nguồn thì không được liệt kê.",
			],
			[
				"Mùa vụ",
				"Mùa vụ và tình trạng còn hàng trong ngày là hai trường riêng. Cả hai chỉ nhận giá trị khi có nguồn hoặc ghi chép thực địa.",
			],
			[
				"Đồng thuận",
				"Hồ sơ cộng đồng chỉ công bố khi người cung cấp đồng ý, và có thể yêu cầu chỉnh sửa hoặc gỡ.",
			],
		] as readonly (readonly [string, string])[],
	},
	en: {
		heading: "Craft villages, artisans and value chains",
		lede: "Separates where a Huế craft is made, where it can be experienced and where it is sold, with the evidence grade of every role. A mapped place name is not a verified workshop, and no supply relationship is inferred from distance or a similar name.",
		photos: "Photographs of the crafts",
		photosHint:
			"Each frame shows exactly what its note says, never a stand-in. Where it was shot may not be the village: the paper flowers were shot in front of Thiên Mụ pagoda and the incense at a roadside stall.",
		photoTitles: { "non-la-hue": "Plain nón lá" } as Record<string, string>,
		counts: (
			linked: number,
			total: number,
			verified: number,
			context: number,
			missing: number,
		) =>
			`${linked}/${total} places carry a public anchor · ${verified} verified roles · ${context} landmark only · ${missing} without an anchor`,
		filters: "Filter by role, craft and ward",
		role: "Role",
		all: "All",
		craft: "Craft, product",
		ward: "Ward, commune",
		verifiedOnly: "Only roles a source confirms",
		show: "Highlight on the map",
		showHint:
			"Marks the points and wards of the filtered list on the existing map. No map is created here.",
		shown: (points: number, wards: number) =>
			`Sent ${points} points and ${wards} wards to the map.`,
		matches: (rows: number) => `${rows} places match the filters`,
		roles: { making: "Making", experience: "Experience", shop: "Shop" },
		roleGlyph: { making: "▲", experience: "●", shop: "■" },
		grades: {
			verified: "Verified",
			fieldwork: "Field note",
			context: "Public landmark only",
		} satisfies Record<EvidenceGrade, string>,
		statusLabel: "Visitors",
		status: {
			open: "Receiving visitors (per source)",
			paused: "Paused",
			unknown: "State unverified",
		},
		place: "Place",
		evidence: "Source and check date",
		actions: "Actions",
		openDetails: "Open details",
		save: "Save to passport",
		noAnchor: "No public anchor",
		noCraft: "Craft not confirmed",
		noAnchorHint:
			"No public point exists in the base data, so a field note is recorded instead of inventing coordinates.",
		empty:
			"No place matches the filters. Relax a condition or add a field note.",
		ocopHeading: "OCOP products",
		ocopLede:
			"Stars, recognition decision, validity and online channels show only what the source states. Missing data reads as unknown and never as still valid.",
		stars: "Stars",
		unit: "Producing unit",
		decision: "Decision",
		validity: "Validity",
		validityValue: {
			valid: "Valid",
			expired: "Expired",
			unknown: "Validity unknown",
		},
		online: "Online channel",
		conditions: "Conditions",
		product: "Product",
		unknown: "Unknown",
		valid: "Valid",
		expired: "Expired",
		onlineValue: { yes: "Yes", no: "No", unknown: "Online channel unknown" },
		ocopEmpty: "No product matches the OCOP filters.",
		seasonHeading: "Seasons, lagoon and community",
		seasonLede:
			"The usual season stays apart from stock on the day. A month takes a state only when a source records it; otherwise it stays unknown.",
		month: "Month",
		seasonValue: {
			"in-season": "In season (per source)",
			"out-of-season": "Out of season (per source)",
			unknown: "No season source yet",
		},
		stock: "Stock on the day",
		stockValue: {
			unknown: "Unverified",
			"in-season": "Provider reports stock",
			"out-of-season": "Provider reports the crop ended",
			paused: "Provider reports a pause",
		},
		reconfirm: "Confirmed again with the organiser before every trip.",
		sensitive:
			"Harvest coordinates are not published; only the organiser's meeting point is.",
		consent: "Consent level",
		consentValue: {
			published: "Published with consent",
			pending: "No consent yet — the story stays unpublished",
			withdrawn: "Consent withdrawn — content removed",
		},
		language: "Local-language record",
		languageValue: (available: boolean, consent: boolean) =>
			!available
				? "No record yet"
				: consent
					? "Recorded, with consent"
					: "Recorded, without consent",
		capacity: "Maximum guests",
		capacityValue: (value: number | null) =>
			value === null ? "Not confirmed by the provider" : `${value} guests`,
		contact: "Booking channel",
		contactValue: (value: string | null) => value ?? "No approved channel yet",
		addFieldwork: "Add a field note",
		chainHeading: "Value chain of one product",
		chainLede:
			"A solid line is reserved for links with a source for both ends. A dashed line is a link still missing evidence, not a known transaction.",
		chainStep: "Link",
		chainState: "Evidence",
		chainSteps: [
			["source", "Raw material"],
			["making", "Artisan and workshop"],
			["gathering", "Collection point"],
			["shop", "Distribution shop"],
			["tourist", "Sale point at a tourist site"],
			["online", "E-commerce channel"],
		] as readonly (readonly [string, string])[],
		chainMissing: "No evidence yet",
		chainLinked: "Field note on file",
		chainVerified: "Verified",
		chainRelation: "Unverified link",
		chainSolid: "Solid: verified relationship",
		chainDashed: "Dashed: unverified relationship",
		chainNone: "No relationship is recorded between these two ends.",
		notesHeading: "Field notes on this device",
		notesLede:
			"Notes stay in this browser session and need a named source and a check date. A note does not raise a claim to verified and does not replace the provider's own confirmation.",
		notesEmpty: "No note in this session yet.",
		contribute: "Fieldwork contribution (typed by hand)",
		kind: "Note type",
		kinds: {
			role: "Confirm a role",
			relation: "Confirm a relationship",
			season: "Record a season",
		},
		source: "Source (required)",
		sourcePlaceholder: "For example: workshop survey sheet, 15/12",
		url: "Source link",
		checked: "Check date",
		summary: "Note",
		consentBox:
			"The provider agreed to publish this detail (required for a community record or a non-public location).",
		toPlace: "Link to place",
		months: "Months in season, comma separated",
		submit: "Save note",
		remove: "Remove",
		reasons: {
			source: "A source name is required before saving.",
			checked: "The check date must be year-month-day.",
			target: "Choose the place, role or months this note type needs.",
			consent: "A community record needs the provider's consent before saving.",
		},
		saved: "Note saved for this session.",
		legend: "Legend",
		legendRows: [
			["▲", "Making", "Workshop, kiln or working household."],
			["●", "Experience", "Visitor point, possibly the same place as making."],
			["■", "Shop", "Store, market or gift counter."],
			["— —", "Dashed", "Unconfirmed link, not a travel route."],
		] as readonly (readonly [string, string, string])[],
		limits:
			"10 of 12 places carry an anchor in the OSM snapshot of 03/12/2026; two craft villages have no public point and stay unpinned. No place confirms visitor hours, prices or same-day capacity.",
		noRank:
			"Artisans and workshops are not ranked. Missing data is not a measured zero and is not evidence of absent demand.",
		method: "Sources, evidence grades and limits",
		methodRows: [
			[
				"Evidence grades",
				"Verified when a public source states that place's role. Landmark only when the source just names the village or destination. A field note is its own grade, entered by the surveyor.",
			],
			[
				"Map anchors",
				"Only the original IDs of the OSM snapshot are used. No marker is invented, and a craft village without a public point gets no coordinates.",
			],
			[
				"Chain links",
				"Two ends are joined only when a source confirms the supply relationship. Proximity, a similar name or the same product type is not evidence.",
			],
			[
				"OCOP",
				"Stars come from the product announcement. Decision, validity and online channel stay unknown when the source omits them; nothing is inferred as still valid. A product with only a star count and no other sourced field is not listed.",
			],
			[
				"Seasons",
				"Season and same-day stock are separate fields. Both take a value only from a source or a field note.",
			],
			[
				"Consent",
				"A community record is published only with the provider's consent, and the provider can ask for an edit or a removal.",
			],
		] as readonly (readonly [string, string])[],
	},
} as const;

type Props = {
	data: Data;
	selection: Selection | null;
	onSelect: (selection: Selection) => void;
	onShow: (places: Selection[]) => void;
	onSave: (selection: Selection) => void;
};

export const CraftAtlas = memo(function CraftAtlas({
	data,
	selection,
	onSelect,
	onShow,
	onSave,
}: Props) {
	const locale = useLocale();
	const copy = COPY[locale];
	const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
	const [filters, setFilters] = useState<AtlasFilters>(defaultAtlasFilters);
	const [ocopFilters, setOcopFilters] = useState<ProductFilters>(
		defaultProductFilters,
	);
	const [craftId, setCraftId] = useState("gom-phuoc-tich");
	const [notes, setNotes] = useState<FieldNote[]>([]);
	const [monthText, setMonthText] = useState("");
	const [message, setMessage] = useState<string | null>(null);
	const [draft, setDraft] = useState<NoteDraft>(() => ({
		kind: "role",
		placeId: places[0].id,
		role: "making",
		toPlaceId: null,
		productId: null,
		months: [],
		source: "",
		url: "",
		checked: today,
		summary: "",
		consent: false,
	}));
	const sourceRef = useRef<HTMLInputElement>(null);

	const features = useMemo(() => featureIndex(data), [data]);
	const craftPhotos = useMemo(() => mediaOfGroup("craft"), []);
	// A photo's anchor is a craft or a place id; only a place with a published
	// POI can be opened on the map, so the rest render without a map button.
	const photoPlace = (photo: MediaPhoto) => {
		// Without an anchor there is no place to look up: an unanchored craft
		// (the plain nón lá) must never fall through to a shop that has none.
		if (!photo.anchorId) return null;
		return (
			places.find((entry) => entry.id === photo.anchorId) ??
			places.find((entry) => entry.craftId === photo.anchorId) ??
			null
		);
	};
	const photoTitle = (photo: MediaPhoto) => {
		const place = photoPlace(photo);
		if (place) return place.name;
		const craft = crafts.find((entry) => entry.id === photo.anchorId);
		if (craft) return craft.name[locale];
		return copy.photoTitles[mediaKey(photo)] ?? photo.subject[locale];
	};
	const index = useMemo(() => noteIndex(notes), [notes]);
	const rows = useMemo(
		() => filterPlaces(places, index, filters),
		[index, filters],
	);
	const targets = useMemo(() => showTargets(rows, features), [rows, features]);
	const counts = atlasCounts(places, index, features);
	const ocopRows = filterProducts(products, today, ocopFilters);
	const ocopAvailable = products.some((product) => ocopSourced(product.ocop));
	const selectedId =
		selection?.dataset === "pois"
			? featureProperties(selection.feature).id
			: null;
	const wardNames = useMemo(() => {
		const names = new Map<string, string>();
		for (const feature of data.wards?.features ?? []) {
			const props = featureProperties(feature);
			const code = props.code || props.id;
			if (code) names.set(code, props.name);
		}
		return names;
	}, [data.wards]);

	const craftName = (id: string | null) =>
		id
			? (crafts.find((craft) => craft.id === id)?.name[locale] ?? id)
			: copy.noCraft;
	const placeName = (id: string) =>
		places.find((place) => place.id === id)?.name ?? id;
	const wardLabel = (code: string | null) =>
		code ? (wardNames.get(code) ?? `${copy.ward} ${code}`) : "—";

	const starter = (placeId: string, productId: string | null) => {
		setDraft((current) => ({
			...current,
			placeId,
			productId,
			kind: productId ? "season" : "role",
			months: [],
		}));
		setMonthText("");
		sourceRef.current?.focus();
	};
	const addNote = () => {
		const product = draft.productId
			? (products.find((entry) => entry.id === draft.productId) ?? null)
			: null;
		const place = places.find((entry) => entry.id === draft.placeId) ?? null;
		const months = draft.kind === "season" ? parseMonths(monthText) : [];
		const result = validateNote({ ...draft, months }, place, product);
		if (!result.ok) {
			setMessage(copy.reasons[result.reason]);
			return;
		}
		setNotes((current) =>
			current.some((note) => note.id === result.note.id)
				? current
				: [...current, result.note],
		);
		setMessage(copy.saved);
		setDraft((current) => ({
			...current,
			source: "",
			url: "",
			summary: "",
			months: [],
		}));
		setMonthText("");
	};

	const removeNote = (id: string) =>
		setNotes((current) => current.filter((note) => note.id !== id));

	const chain = relationsFor(craftId, index);
	const chainPlaces = places.filter((place) => place.craftId === craftId);
	const chainRows = copy.chainSteps.map(([step, label]) => {
		const entries =
			step === "making"
				? chainPlaces.flatMap((place) => {
						const grade = gradeFor(place, "making", index);
						return grade ? [{ place, grade }] : [];
					})
				: [];
		return {
			step,
			label,
			entries,
			links: step === "shop" ? chain : [],
		};
	});

	return (
		<section className="hue-craft" aria-labelledby="hue-craft-heading">
			<header className="hue-craft-head">
				<h2 id="hue-craft-heading">{copy.heading}</h2>
				<p className="hue-hint">{copy.lede}</p>
				<p className="hue-craft-counts" role="status" aria-live="polite">
					{copy.counts(
						counts.linked,
						counts.places,
						counts.roles.verified,
						counts.roles.context,
						counts.missingAnchor,
					)}
				</p>
			</header>

			<section className="hue-craft-photos" aria-labelledby="hue-craft-photos">
				<h3 id="hue-craft-photos">{copy.photos}</h3>
				<p className="hue-hint">{copy.photosHint}</p>
				<div className="hue-media-illustrations">
					{craftPhotos.map((photo) => {
						const place = photoPlace(photo);
						const target = place ? placeSelection(place, features) : null;
						return (
							<MediaIllustration
								key={photo.file}
								photo={photo}
								title={photoTitle(photo)}
								className="hue-craft-photo-card"
							>
								{target ? (
									<button
										type="button"
										className="hue-media-anchor"
										onClick={() => onSelect(target)}
									>
										{copy.openDetails}
									</button>
								) : null}
							</MediaIllustration>
						);
					})}
				</div>
			</section>

			<fieldset className="hue-craft-filters">
				<legend>{copy.filters}</legend>
				<label htmlFor="hue-craft-role">
					{copy.role}
					<select
						id="hue-craft-role"
						value={filters.role}
						onChange={(event) =>
							setFilters((current) => ({
								...current,
								role: event.target.value as AtlasFilters["role"],
							}))
						}
					>
						<option value="all">{copy.all}</option>
						{ROLES.map((role) => (
							<option key={role} value={role}>
								{copy.roles[role]}
							</option>
						))}
					</select>
				</label>
				<label htmlFor="hue-craft-craft">
					{copy.craft}
					<select
						id="hue-craft-craft"
						value={filters.craftId}
						onChange={(event) =>
							setFilters((current) => ({
								...current,
								craftId: event.target.value,
							}))
						}
					>
						<option value="all">{copy.all}</option>
						{crafts.map((craft) => (
							<option key={craft.id} value={craft.id}>
								{craft.name[locale]}
							</option>
						))}
					</select>
				</label>
				<label htmlFor="hue-craft-ward">
					{copy.ward}
					<select
						id="hue-craft-ward"
						value={filters.wardCode}
						onChange={(event) =>
							setFilters((current) => ({
								...current,
								wardCode: event.target.value,
							}))
						}
					>
						<option value="all">{copy.all}</option>
						{[...new Set(places.map((place) => place.wardCode).filter(Boolean))]
							.map((code) => code as string)
							.sort()
							.map((code) => (
								<option key={code} value={code}>
									{wardLabel(code)}
								</option>
							))}
					</select>
				</label>
				<label className="hue-craft-check" htmlFor="hue-craft-verified">
					<input
						id="hue-craft-verified"
						type="checkbox"
						checked={filters.verifiedOnly}
						onChange={(event) =>
							setFilters((current) => ({
								...current,
								verifiedOnly: event.target.checked,
							}))
						}
					/>
					{copy.verifiedOnly}
				</label>
				<div className="hue-craft-show">
					<button
						type="button"
						onClick={() => onShow(targets)}
						disabled={!targets.length}
					>
						{copy.show}
					</button>
					<p className="hue-hint">{copy.showHint}</p>
					<p className="hue-craft-matches">
						{copy.matches(rows.length)}
						{targets.length
							? ` · ${copy.shown(
									targets.filter((entry) => entry.dataset === "pois").length,
									targets.filter((entry) => entry.dataset === "wards").length,
								)}`
							: ""}
					</p>
				</div>
			</fieldset>

			<div className="hue-craft-tablewrap">
				<table className="hue-craft-table">
					<caption className="hue-visually-hidden">{copy.heading}</caption>
					<thead>
						<tr>
							<th scope="col">{copy.place}</th>
							<th scope="col">{copy.role}</th>
							<th scope="col">{copy.ward}</th>
							<th scope="col">{copy.statusLabel}</th>
							<th scope="col">{copy.evidence}</th>
							<th scope="col">{copy.actions}</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((place) => {
							const target = placeSelection(place, features);
							return (
								<tr
									key={place.id}
									className={
										target && selectedId === place.featureId
											? "is-open"
											: undefined
									}
								>
									<th scope="row">
										{place.name}
										<span className="hue-craft-craft">
											{craftName(place.craftId)}
										</span>
									</th>
									<td>
										<ul className="hue-craft-roles">
											{ROLES.map((role) => {
												const grade = gradeFor(place, role, index);
												if (!grade) return null;
												return (
													<li key={role} data-grade={grade}>
														<span aria-hidden="true">
															{copy.roleGlyph[role]}
														</span>{" "}
														{copy.roles[role]} · {copy.grades[grade]}
													</li>
												);
											})}
										</ul>
									</td>
									<td>{wardLabel(place.wardCode)}</td>
									<td>{copy.status[place.status]}</td>
									<td>
										<ul className="hue-craft-sources">
											{place.evidence.map((source) => (
												<li key={source.url}>
													<a
														href={source.url}
														target="_blank"
														rel="noreferrer noopener"
													>
														{source.label}
													</a>{" "}
													<span>{source.checked}</span>
												</li>
											))}
										</ul>
									</td>
									<td>
										{target && place.featureId ? (
											<div className="hue-craft-actions">
												<button type="button" onClick={() => onSelect(target)}>
													{copy.openDetails}
												</button>
												<button type="button" onClick={() => onSave(target)}>
													{copy.save}
												</button>
												<button
													type="button"
													onClick={() => starter(place.id, null)}
												>
													{copy.addFieldwork}
												</button>
											</div>
										) : (
											<div className="hue-craft-actions">
												<p
													className="hue-craft-missing"
													title={copy.noAnchorHint}
												>
													{copy.noAnchor}
												</p>
												<button
													type="button"
													onClick={() => starter(place.id, null)}
												>
													{copy.addFieldwork}
												</button>
											</div>
										)}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
				{rows.length ? null : <p className="hue-hint">{copy.empty}</p>}
			</div>

			{ocopAvailable ? (
				<section className="hue-craft-board" aria-labelledby="hue-craft-ocop">
					<h3 id="hue-craft-ocop">{copy.ocopHeading}</h3>
					<p className="hue-hint">{copy.ocopLede}</p>
					<fieldset className="hue-craft-filters">
						<legend>{copy.ocopHeading}</legend>
						<label htmlFor="hue-craft-stars">
							{copy.stars}
							<select
								id="hue-craft-stars"
								value={String(ocopFilters.stars)}
								onChange={(event) =>
									setOcopFilters((current) => ({
										...current,
										stars:
											event.target.value === "all"
												? "all"
												: (Number(event.target.value) as OcRank),
									}))
								}
							>
								<option value="all">{copy.all}</option>
								{OC_RANKS.map((rank) => (
									<option key={rank} value={rank}>
										{rank}★
									</option>
								))}
							</select>
						</label>
						<label htmlFor="hue-craft-validity">
							{copy.validity}
							<select
								id="hue-craft-validity"
								value={ocopFilters.validity}
								onChange={(event) =>
									setOcopFilters((current) => ({
										...current,
										validity: event.target.value as ProductFilters["validity"],
									}))
								}
							>
								<option value="all">{copy.all}</option>
								<option value="valid">{copy.valid}</option>
								<option value="expired">{copy.expired}</option>
								<option value="unknown">{copy.unknown}</option>
							</select>
						</label>
						<label htmlFor="hue-craft-online">
							{copy.online}
							<select
								id="hue-craft-online"
								value={ocopFilters.online}
								onChange={(event) =>
									setOcopFilters((current) => ({
										...current,
										online: event.target.value as ProductFilters["online"],
									}))
								}
							>
								<option value="all">{copy.all}</option>
								<option value="yes">{copy.onlineValue.yes}</option>
								<option value="no">{copy.onlineValue.no}</option>
								<option value="unknown">{copy.onlineValue.unknown}</option>
							</select>
						</label>
					</fieldset>
					<div className="hue-craft-tablewrap">
						<table className="hue-craft-table">
							<caption className="hue-visually-hidden">
								{copy.ocopHeading}
							</caption>
							<thead>
								<tr>
									<th scope="col">{copy.product}</th>
									<th scope="col">{copy.stars}</th>
									<th scope="col">{copy.unit}</th>
									<th scope="col">{copy.decision}</th>
									<th scope="col">{copy.validity}</th>
									<th scope="col">{copy.online}</th>
									<th scope="col">{copy.evidence}</th>
								</tr>
							</thead>
							<tbody>
								{ocopRows.map((product) => {
									const ocop = product.ocop;
									if (!ocop) return null;
									const state = ocopState(ocop, today);
									return (
										<tr key={product.id}>
											<th scope="row">{product.name[locale]}</th>
											<td>{ocop.stars}★</td>
											<td>{ocop.unit ?? copy.unknown}</td>
											<td>{ocop.decision ?? copy.unknown}</td>
											<td>
												{state === "valid"
													? copy.valid
													: state === "expired"
														? copy.expired
														: copy.validityValue.unknown}
											</td>
											<td>{copy.onlineValue[ocop.online]}</td>
											<td>
												<a
													href={ocop.source.url}
													target="_blank"
													rel="noreferrer noopener"
												>
													{ocop.source.label}
												</a>{" "}
												<span>{ocop.source.checked}</span>
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
						{ocopRows.length ? null : (
							<p className="hue-hint">{copy.ocopEmpty}</p>
						)}
					</div>
				</section>
			) : null}

			<section className="hue-craft-board" aria-labelledby="hue-craft-season">
				<h3 id="hue-craft-season">{copy.seasonHeading}</h3>
				<p className="hue-hint">{copy.seasonLede}</p>
				<div className="hue-craft-cards">
					{(
						[
							"thanh-tra-thuy-bieu",
							"san-vat-dam-pha",
							"trai-nghiem-a-luoi",
						] as const
					)
						.map((id) => products.find((product) => product.id === id))
						.filter((product): product is Product => product !== undefined)
						.map((product) => (
							<article className="hue-craft-card" key={product.id}>
								<h4>{product.name[locale]}</h4>
								<dl>
									<div>
										<dt>{copy.month}</dt>
										<dd>
											{(() => {
												const months = YEARS_MONTHS.filter(
													(month) =>
														seasonState(product, month, index) === "in-season",
												);
												return months.length
													? `${months.map((month) => `T${month}`).join(", ")} · ${copy.seasonValue["in-season"]}`
													: copy.seasonValue.unknown;
											})()}
										</dd>
									</div>
									<div>
										<dt>{copy.stock}</dt>
										<dd>{copy.stockValue[product.stock]}</dd>
									</div>
									{product.booking ? (
										<div>
											<dt>{copy.conditions}</dt>
											<dd>
												{copy.reconfirm} {copy.sensitive}
											</dd>
										</div>
									) : null}
									{product.community ? (
										<>
											<div>
												<dt>{copy.consent}</dt>
												<dd>{copy.consentValue[product.community.consent]}</dd>
											</div>
											<div>
												<dt>{copy.language}</dt>
												<dd>
													{copy.languageValue(
														product.community.languageRecord.available,
														product.community.languageRecord.consent,
													)}
												</dd>
											</div>
											<div>
												<dt>{copy.capacity}</dt>
												<dd>
													{copy.capacityValue(product.community.groupSizeMax)}
												</dd>
											</div>
											<div>
												<dt>{copy.contact}</dt>
												<dd>{copy.contactValue(product.community.contact)}</dd>
											</div>
										</>
									) : null}
									<div>
										<dt>{copy.evidence}</dt>
										<dd>
											{product.source ? (
												<>
													<a
														href={product.source.url}
														target="_blank"
														rel="noreferrer noopener"
													>
														{product.source.label}
													</a>{" "}
													<span>{product.source.checked}</span>
												</>
											) : (
												copy.unknown
											)}
										</dd>
									</div>
									{product.placeIds.map((placeId) => (
										<div key={placeId}>
											<dt>{copy.place}</dt>
											<dd>
												{placeName(placeId)}
												{placeSelection(
													places.find((place) => place.id === placeId) ??
														places[0],
													features,
												) ? (
													<button
														type="button"
														onClick={() => {
															const place = places.find(
																(entry) => entry.id === placeId,
															);
															const target = place
																? placeSelection(place, features)
																: null;
															if (target) onSelect(target);
														}}
													>
														{copy.openDetails}
													</button>
												) : null}
											</dd>
										</div>
									))}
								</dl>
								<button
									type="button"
									onClick={() => starter(product.placeIds[0] ?? "", product.id)}
								>
									{copy.addFieldwork}
								</button>
							</article>
						))}
				</div>
			</section>

			<section className="hue-craft-board" aria-labelledby="hue-craft-chain">
				<h3 id="hue-craft-chain">{copy.chainHeading}</h3>
				<p className="hue-hint">{copy.chainLede}</p>
				<label htmlFor="hue-craft-chain-craft">
					{copy.craft}
					<select
						id="hue-craft-chain-craft"
						value={craftId}
						onChange={(event) => setCraftId(event.target.value)}
					>
						{crafts.map((craft) => (
							<option key={craft.id} value={craft.id}>
								{craft.name[locale]}
							</option>
						))}
					</select>
				</label>
				<table className="hue-craft-table">
					<caption className="hue-visually-hidden">{copy.chainHeading}</caption>
					<thead>
						<tr>
							<th scope="col">{copy.chainStep}</th>
							<th scope="col">{copy.chainState}</th>
						</tr>
					</thead>
					<tbody>
						{chainRows.map((row) => {
							const links = "links" in row && row.links ? row.links : [];
							const entries = "entries" in row ? row.entries : [];
							return (
								<tr key={row.step}>
									<th scope="row">{row.label}</th>
									<td>
										{entries.length ? (
											<ul className="hue-craft-sources">
												{entries.map(({ place, grade }) => (
													<li key={place.id}>
														{place.name} · {copy.grades[grade]}
													</li>
												))}
											</ul>
										) : null}
										{links.length ? (
											<ul className="hue-craft-sources">
												{links.map(({ relation, state }) => (
													<li
														key={relation.id}
														className={`hue-craft-link ${state === "unverified" ? "is-dashed" : "is-solid"}`}
													>
														→ {placeName(relation.to)} ·{" "}
														{state === "verified"
															? copy.chainVerified
															: state === "fieldwork"
																? copy.chainLinked
																: copy.chainRelation}
													</li>
												))}
											</ul>
										) : null}
										{entries.length || links.length ? null : (
											<p className="hue-craft-missing">{copy.chainMissing}</p>
										)}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
				<p className="hue-craft-legendline">
					<span className="hue-craft-link is-solid" aria-hidden="true" />{" "}
					{copy.chainSolid}{" "}
					<span className="hue-craft-link is-dashed" aria-hidden="true" />{" "}
					{copy.chainDashed}
				</p>
			</section>

			<section className="hue-craft-board" aria-labelledby="hue-craft-notes">
				<h3 id="hue-craft-notes">{copy.notesHeading}</h3>
				<p className="hue-hint">{copy.notesLede}</p>
				{/* Nothing in a typed note is sourced yet, so the form stays folded. */}
				<details className="hue-contribute">
					<summary>{copy.contribute}</summary>
					<form
						className="hue-craft-note"
						onSubmit={(event) => {
							event.preventDefault();
							addNote();
						}}
					>
						<fieldset>
							<legend>{copy.addFieldwork}</legend>
							<label htmlFor="hue-craft-kind">
								{copy.kind}
								<select
									id="hue-craft-kind"
									value={draft.kind}
									onChange={(event) =>
										setDraft((current) => ({
											...current,
											kind: event.target.value as NoteKind,
										}))
									}
								>
									{(["role", "relation", "season"] as const).map((kind) => (
										<option key={kind} value={kind}>
											{copy.kinds[kind]}
										</option>
									))}
								</select>
							</label>
							<label htmlFor="hue-craft-note-place">
								{copy.place}
								<select
									id="hue-craft-note-place"
									value={draft.placeId}
									onChange={(event) =>
										setDraft((current) => ({
											...current,
											placeId: event.target.value,
										}))
									}
								>
									<option value="">—</option>
									{places.map((place) => (
										<option key={place.id} value={place.id}>
											{place.name}
										</option>
									))}
								</select>
							</label>
							{draft.kind === "role" ? (
								<label htmlFor="hue-craft-note-role">
									{copy.role}
									<select
										id="hue-craft-note-role"
										value={draft.role ?? ""}
										onChange={(event) =>
											setDraft((current) => ({
												...current,
												role: (event.target.value || null) as Role | null,
											}))
										}
									>
										<option value="">—</option>
										{ROLES.map((role) => (
											<option key={role} value={role}>
												{copy.roles[role]}
											</option>
										))}
									</select>
								</label>
							) : null}
							{draft.kind === "relation" ? (
								<label htmlFor="hue-craft-note-to">
									{copy.toPlace}
									<select
										id="hue-craft-note-to"
										value={draft.toPlaceId ?? ""}
										onChange={(event) =>
											setDraft((current) => ({
												...current,
												toPlaceId: event.target.value || null,
											}))
										}
									>
										<option value="">—</option>
										{places.map((place) => (
											<option key={place.id} value={place.id}>
												{place.name}
											</option>
										))}
									</select>
								</label>
							) : null}
							{draft.kind === "season" ? (
								<>
									<label htmlFor="hue-craft-note-product">
										{copy.product}
										<select
											id="hue-craft-note-product"
											value={draft.productId ?? ""}
											onChange={(event) =>
												setDraft((current) => ({
													...current,
													productId: event.target.value || null,
												}))
											}
										>
											<option value="">—</option>
											{products.map((product) => (
												<option key={product.id} value={product.id}>
													{product.name[locale]}
												</option>
											))}
										</select>
									</label>
									<label htmlFor="hue-craft-note-months">
										{copy.months}
										<input
											id="hue-craft-note-months"
											type="text"
											inputMode="numeric"
											value={monthText}
											placeholder="8, 9, 10"
											onChange={(event) => setMonthText(event.target.value)}
										/>
									</label>
								</>
							) : null}
							<label htmlFor="hue-craft-note-source">
								{copy.source}
								<input
									id="hue-craft-note-source"
									ref={sourceRef}
									type="text"
									value={draft.source}
									placeholder={copy.sourcePlaceholder}
									onChange={(event) =>
										setDraft((current) => ({
											...current,
											source: event.target.value,
										}))
									}
								/>
							</label>
							<label htmlFor="hue-craft-note-url">
								{copy.url}
								<input
									id="hue-craft-note-url"
									type="url"
									value={draft.url}
									onChange={(event) =>
										setDraft((current) => ({
											...current,
											url: event.target.value,
										}))
									}
								/>
							</label>
							<label htmlFor="hue-craft-note-checked">
								{copy.checked}
								<input
									id="hue-craft-note-checked"
									type="date"
									value={draft.checked}
									onChange={(event) =>
										setDraft((current) => ({
											...current,
											checked: event.target.value,
										}))
									}
								/>
							</label>
							<label htmlFor="hue-craft-note-summary">
								{copy.summary}
								<input
									id="hue-craft-note-summary"
									type="text"
									value={draft.summary}
									onChange={(event) =>
										setDraft((current) => ({
											...current,
											summary: event.target.value,
										}))
									}
								/>
							</label>
							<label
								className="hue-craft-check"
								htmlFor="hue-craft-note-consent"
							>
								<input
									id="hue-craft-note-consent"
									type="checkbox"
									checked={draft.consent}
									onChange={(event) =>
										setDraft((current) => ({
											...current,
											consent: event.target.checked,
										}))
									}
								/>
								{copy.consentBox}
							</label>
							<button type="submit">{copy.submit}</button>
						</fieldset>
						<p className="hue-craft-message" role="status" aria-live="polite">
							{message ?? ""}
						</p>
					</form>
				</details>
				{notes.length ? (
					<ul className="hue-craft-notes">
						{notes.map((note) => (
							<li key={note.id}>
								<strong>{copy.kinds[note.kind]}</strong> ·{" "}
								{placeName(note.placeId)} · {note.checked} ·{" "}
								{note.url ? (
									<a href={note.url} target="_blank" rel="noreferrer noopener">
										{note.source}
									</a>
								) : (
									note.source
								)}
								{note.kind === "season" && note.months.length
									? ` · T${note.months.join(", T")}`
									: ""}
								{note.summary ? ` · ${note.summary}` : ""}{" "}
								<button type="button" onClick={() => removeNote(note.id)}>
									{copy.remove}
								</button>
							</li>
						))}
					</ul>
				) : (
					<p className="hue-hint">{copy.notesEmpty}</p>
				)}
			</section>

			<aside className="hue-craft-board" aria-labelledby="hue-craft-legend">
				<h3 id="hue-craft-legend">{copy.legend}</h3>
				<dl className="hue-craft-legend">
					{copy.legendRows.map(([glyph, label, text]) => (
						<div key={glyph}>
							<dt>
								<span aria-hidden="true">{glyph}</span> {label}
							</dt>
							<dd>{text}</dd>
						</div>
					))}
				</dl>
			</aside>

			<p className="hue-craft-limits">{copy.limits}</p>
			<p className="hue-craft-limits">{copy.noRank}</p>

			<details className="hue-craft-method">
				<summary>{copy.method}</summary>
				<dl>
					{copy.methodRows.map(([term, text]) => (
						<div key={term}>
							<dt>{term}</dt>
							<dd>{text}</dd>
						</div>
					))}
				</dl>
			</details>
		</section>
	);
});
