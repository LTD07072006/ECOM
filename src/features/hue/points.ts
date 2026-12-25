/**
 * Huế study — POI and company point filters, grouping, distance, entity counts
 * and field-survey helpers. Pure module: no React, no DOM, safe to unit test.
 */
import { filterMarketCategories, marketCategoryIds } from "./market-categories";
import type { Data } from "./model";

export type Locale = "vi" | "en";

/** HOT release for OSM rows without an individual source date. */
export const osmSnapshot = "2026-12-03";

export type Verification = "unverified" | "representative" | "review";

export const verifications: readonly Verification[] = [
	"unverified",
	"representative",
	"review",
];

export type CompanyEvidenceTier = "verified-business" | "reference" | "review";

export const companyEvidenceTiers: readonly CompanyEvidenceTier[] = [
	"verified-business",
	"reference",
	"review",
];

/**
 * Classifies one company row strictly by evidence.
 * Only rows with `verifiedBusiness === true`, non-empty `evidence`, and
 * `sample: true` (non-review) return `"verified-business"`; unverified sample
 * rows return `"reference"`; out-of-sample / review rows return `"review"`.
 */
export function companyEvidenceTier(
	feature: GeoJSON.Feature,
): CompanyEvidenceTier {
	const props = pointProperties(feature);
	if (!props.sample || props.verification === "review") return "review";
	const raw = (feature.properties ?? {}) as Record<string, unknown>;
	if (
		raw.verifiedBusiness === true &&
		typeof raw.evidence === "string" &&
		raw.evidence.trim() !== ""
	) {
		return "verified-business";
	}
	return "reference";
}

export type PointProperties = {
	id: string;
	name: string;
	kind: string;
	ward: string;
	address: string | null;
	openingHours: string | null;
	/** Regional stand-in marker, not a door or entrance. */
	representative: boolean;
	verification: Verification;
	enterpriseCode: string | null;
	legalName: string | null;
	siteType: string | null;
	/** null means the source says nothing — never read it as "outside". */
	inIndustrialPark: boolean | null;
	/** False only for points excluded from the analytical sample. */
	sample: boolean;
	establishment: boolean;
	/** `overture` for Places sites; null for an OSM point. */
	source: string | null;
	/** ISO date the source released the record, when it publishes one. */
	sourceDate: string | null;
	/** Overture confidence, 0–1; null when the source states none. */
	confidence: number | null;
};

function stringOrNull(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	return trimmed === "" ? null : trimmed;
}

function verificationOf(value: unknown): Verification {
	return verifications.includes(value as Verification)
		? (value as Verification)
		: "unverified";
}

/** Reads the documented point properties without inventing defaults for facts. */
export function pointProperties(feature: GeoJSON.Feature): PointProperties {
	const raw = (feature.properties ?? {}) as Record<string, unknown>;
	return {
		id: stringOrNull(raw.id) ?? "",
		// Correct the display label without changing the audited OSM snapshot.
		name:
			raw.id === "node/13516110330" && raw.name === "Làng Hué"
				? "Làng Huế"
				: (stringOrNull(raw.name) ?? ""),
		kind: stringOrNull(raw.kind) ?? "",
		ward: stringOrNull(raw.ward) ?? "",
		address: stringOrNull(raw.address),
		openingHours: stringOrNull(raw.openingHours),
		representative: raw.representative === true,
		verification: verificationOf(raw.verification),
		enterpriseCode: stringOrNull(raw.enterpriseCode),
		legalName: stringOrNull(raw.legalName),
		siteType: stringOrNull(raw.siteType),
		inIndustrialPark:
			typeof raw.inIndustrialPark === "boolean" ? raw.inIndustrialPark : null,
		sample: raw.sample !== false,
		establishment: raw.establishment === true,
		source: stringOrNull(raw.source),
		sourceDate: stringOrNull(raw.sourceDate),
		confidence:
			typeof raw.confidence === "number" && Number.isFinite(raw.confidence)
				? raw.confidence
				: null,
	};
}

/* ---------------------------------------------------------------- grouping */

export const poiGroups = [
	{
		id: "food",
		icon: "🍜",
		color: "#b4451f",
		label: { vi: "Ăn uống", en: "Food & drink" },
	},
	{
		id: "shopping",
		icon: "🛒",
		color: "#8a6d00",
		label: { vi: "Mua sắm, dịch vụ", en: "Shopping & services" },
	},
	{
		id: "education",
		icon: "🏫",
		color: "#21618c",
		label: { vi: "Giáo dục", en: "Education" },
	},
	{
		id: "health",
		icon: "🏥",
		color: "#b02b4b",
		label: { vi: "Y tế", en: "Health" },
	},
	{
		id: "tourism",
		icon: "🗺️",
		color: "#1f7a6b",
		label: { vi: "Du lịch", en: "Tourism" },
	},
	{
		id: "lodging",
		icon: "🛏️",
		color: "#7a4b9a",
		label: { vi: "Lưu trú", en: "Lodging" },
	},
	{
		id: "finance",
		icon: "🏦",
		color: "#3f4f9e",
		label: { vi: "Tài chính", en: "Finance" },
	},
	{
		id: "transport",
		icon: "🚌",
		color: "#4a6b2f",
		label: { vi: "Giao thông", en: "Transport" },
	},
	{
		id: "civic",
		icon: "🏛️",
		color: "#55606b",
		label: { vi: "Hành chính", en: "Civic" },
	},
	{
		id: "culture",
		icon: "⛩️",
		color: "#9b3f7a",
		label: { vi: "Văn hóa", en: "Culture" },
	},
	{
		id: "leisure",
		icon: "🌳",
		color: "#0f7f4f",
		label: { vi: "Giải trí", en: "Leisure" },
	},
	{
		id: "industrial",
		icon: "🏭",
		color: "#6d4c2f",
		label: { vi: "Công nghiệp", en: "Industrial" },
	},
	{
		id: "other",
		icon: "•",
		color: "#6b7280",
		label: { vi: "Khác, tiện ích công cộng", en: "Other, public amenities" },
	},
] as const;

export type PoiGroupId = (typeof poiGroups)[number]["id"];

const kindGroups: Record<string, PoiGroupId> = {
	restaurant: "food",
	cafe: "food",
	fast_food: "food",
	bar: "food",
	pub: "food",
	biergarten: "food",
	bakery: "food",
	beverages: "food",
	confectionery: "food",
	pastry: "food",
	ice_cream: "food",
	chocolate: "food",
	tea: "food",
	convenience: "shopping",
	supermarket: "shopping",
	marketplace: "shopping",
	gift: "shopping",
	kiosk: "shopping",
	clothes: "shopping",
	mall: "shopping",
	department_store: "shopping",
	electronics: "shopping",
	mobile_phone: "shopping",
	computer: "shopping",
	stationery: "shopping",
	florist: "shopping",
	furniture: "shopping",
	jewelry: "shopping",
	books: "shopping",
	boutique: "shopping",
	second_hand: "shopping",
	antiques: "shopping",
	fabric: "shopping",
	shoes: "shopping",
	baby_goods: "shopping",
	copyshop: "shopping",
	hardware: "shopping",
	doityourself: "shopping",
	garden_centre: "shopping",
	houseware: "shopping",
	appliance: "shopping",
	kitchen: "shopping",
	musical_instrument: "shopping",
	optician: "shopping",
	photo: "shopping",
	tyres: "shopping",
	outdoor: "shopping",
	kitchenware: "shopping",
	hairdresser: "shopping",
	beauty: "shopping",
	tattoo: "shopping",
	motorcycle: "shopping",
	bicycle: "shopping",
	motorcycle_repair: "shopping",
	car_repair: "shopping",
	laundry: "shopping",
	vending_machine: "shopping",
	trade: "shopping",
	art: "shopping",
	school: "education",
	university: "education",
	college: "education",
	kindergarten: "education",
	library: "education",
	language_school: "education",
	driver_training: "education",
	research_institute: "education",
	hospital: "health",
	pharmacy: "health",
	clinic: "health",
	doctors: "health",
	dentist: "health",
	veterinary: "health",
	herbalist: "health",
	attraction: "tourism",
	viewpoint: "tourism",
	view: "tourism",
	information: "tourism",
	ticket: "tourism",
	artwork: "tourism",
	travel_agency: "tourism",
	lighthouse: "tourism",
	hotel: "lodging",
	guest_house: "lodging",
	hostel: "lodging",
	motel: "lodging",
	apartment: "lodging",
	chalet: "lodging",
	alpine_hut: "lodging",
	resort: "lodging",
	camp_site: "lodging",
	bank: "finance",
	atm: "finance",
	bureau_de_change: "finance",
	money_transfer: "finance",
	fuel: "transport",
	parking: "transport",
	parking_entrance: "transport",
	motorcycle_parking: "transport",
	bicycle_parking: "transport",
	bus_station: "transport",
	bus_stop: "transport",
	taxi: "transport",
	bicycle_rental: "transport",
	motorcycle_rental: "transport",
	car_rental: "transport",
	charging_station: "transport",
	ferry_terminal: "transport",
	pier: "transport",
	luggage_locker: "transport",
	bridge: "transport",
	tunnel: "transport",
	townhall: "civic",
	police: "civic",
	post_office: "civic",
	post_box: "civic",
	register_office: "civic",
	office: "civic",
	fire_station: "civic",
	ranger_station: "civic",
	monitoring_station: "civic",
	place_of_worship: "culture",
	monastery: "culture",
	stupa: "culture",
	grave_yard: "culture",
	museum: "culture",
	gallery: "culture",
	theatre: "culture",
	arts_centre: "culture",
	cross: "culture",
	ceremonial_gate: "culture",
	memorial: "culture",
	monument: "culture",
	obelisk: "culture",
	park: "leisure",
	playground: "leisure",
	sports_centre: "leisure",
	swimming_pool: "leisure",
	cinema: "leisure",
	nightclub: "leisure",
	fitness_centre: "leisure",
	golf_course: "leisure",
	massage: "leisure",
	spa: "leisure",
	dojo: "leisure",
	community_centre: "leisure",
	fishing: "leisure",
	game_feeding: "leisure",
	works: "industrial",
	factory: "industrial",
	quarry: "industrial",
	warehouse: "industrial",
	storage_tank: "industrial",
	water_works: "industrial",
	water_tower: "industrial",
	power_plant: "industrial",
	substation: "industrial",
	wastewater_plant: "industrial",
	mast: "industrial",
	communications_tower: "industrial",
	tower: "industrial",
	windmill: "industrial",
	toilets: "other",
	bench: "other",
	fountain: "other",
	waste_basket: "other",
	waste_disposal: "other",
	drinking_water: "other",
	water_tap: "other",
	water_point: "other",
	shower: "other",
	shelter: "other",
	surveillance: "other",
	planter: "other",
	birdhouse: "other",
	flagpole: "other",
	advertising: "other",
	gate: "other",
	gatehouse: "other",
	// Overture Places company kinds mapped to their closest sector groups.
	electronics_store: "shopping",
	hardware_home_and_garden_store: "shopping",
	auto_dealer: "shopping",
	automotive_service: "shopping",
	printing_service: "shopping",
	supplier_or_distributor: "shopping",
	financial_service: "finance",
	bank_or_credit_union: "finance",
	travel_service: "tourism",
	shipping_or_delivery_service: "transport",
	b2b_transportation_and_storage_service: "transport",
	manufacturer: "industrial",
	building_or_construction_service: "industrial",
	agricultural_service: "industrial",
	b2b_industrial_and_machine_service: "industrial",
	b2b_energy_and_utility_service: "industrial",
	professional_service: "civic",
	real_estate_service: "civic",
	technical_service: "civic",
	corporate_or_business_office: "civic",
	media_service: "civic",
	attorney_or_law_firm: "civic",
	legal_service: "civic",
	design_service: "civic",
	b2b_service: "civic",
	b2b_office_and_professional_service: "civic",
	b2b_science_and_technology_service: "civic",
};

/** Groups an OSM kind; unlisted kinds fall back to `other`, never to a guess. */
export function poiGroup(kind: string): string {
	return kindGroups[kind.trim()] ?? "other";
}

export function poiGroupById(id: string): (typeof poiGroups)[number] | null {
	return poiGroups.find((group) => group.id === id) ?? null;
}

export function poiGroupLabel(id: string, locale: Locale): string {
	return poiGroupById(id)?.label[locale] ?? id;
}

const kindLabels: Record<string, { vi: string; en: string }> = {
	restaurant: { vi: "Nhà hàng", en: "Restaurant" },
	cafe: { vi: "Quán cà phê", en: "Café" },
	fast_food: { vi: "Đồ ăn nhanh", en: "Fast food" },
	bar: { vi: "Quán bar", en: "Bar" },
	pub: { vi: "Quán bia", en: "Pub" },
	biergarten: { vi: "Bia sân vườn", en: "Beer garden" },
	bakery: { vi: "Tiệm bánh", en: "Bakery" },
	beverages: { vi: "Đồ uống", en: "Beverages" },
	confectionery: { vi: "Bánh kẹo", en: "Confectionery" },
	pastry: { vi: "Bánh ngọt", en: "Pastry" },
	ice_cream: { vi: "Kem", en: "Ice cream" },
	chocolate: { vi: "Sô-cô-la", en: "Chocolate" },
	tea: { vi: "Trà", en: "Tea" },
	convenience: { vi: "Cửa hàng tiện lợi", en: "Convenience store" },
	supermarket: { vi: "Siêu thị", en: "Supermarket" },
	marketplace: { vi: "Chợ", en: "Marketplace" },
	gift: { vi: "Cửa hàng quà tặng", en: "Gift shop" },
	kiosk: { vi: "Ki-ốt", en: "Kiosk" },
	clothes: { vi: "Quần áo", en: "Clothing" },
	mall: { vi: "Trung tâm thương mại", en: "Shopping mall" },
	department_store: { vi: "Bách hóa", en: "Department store" },
	electronics: { vi: "Điện tử", en: "Electronics" },
	mobile_phone: { vi: "Điện thoại di động", en: "Mobile phone" },
	computer: { vi: "Máy tính", en: "Computer" },
	stationery: { vi: "Văn phòng phẩm", en: "Stationery" },
	florist: { vi: "Cửa hàng hoa", en: "Florist" },
	furniture: { vi: "Nội thất", en: "Furniture" },
	jewelry: { vi: "Trang sức", en: "Jewelry" },
	books: { vi: "Sách", en: "Books" },
	boutique: { vi: "Cửa hàng thời trang", en: "Boutique" },
	second_hand: { vi: "Đồ cũ", en: "Second hand" },
	antiques: { vi: "Đồ cổ", en: "Antiques" },
	fabric: { vi: "Vải", en: "Fabric" },
	shoes: { vi: "Giày dép", en: "Shoes" },
	baby_goods: { vi: "Đồ mẹ và bé", en: "Baby goods" },
	copyshop: { vi: "Sao in", en: "Copy shop" },
	hardware: { vi: "Đồ kim khí", en: "Hardware" },
	doityourself: { vi: "Vật liệu tự làm", en: "DIY store" },
	garden_centre: { vi: "Cửa hàng cây cảnh", en: "Garden centre" },
	houseware: { vi: "Đồ gia dụng", en: "Houseware" },
	appliance: { vi: "Thiết bị gia dụng", en: "Appliance" },
	kitchenware: { vi: "Dụng cụ nhà bếp", en: "Kitchenware" },
	kitchen: { vi: "Bếp", en: "Kitchen" },
	musical_instrument: { vi: "Nhạc cụ", en: "Musical instrument" },
	optician: { vi: "Kính mắt", en: "Optician" },
	photo: { vi: "Ảnh", en: "Photo" },
	tyres: { vi: "Lốp xe", en: "Tyres" },
	outdoor: { vi: "Đồ dã ngoại", en: "Outdoor" },
	hairdresser: { vi: "Cắt tóc", en: "Hairdresser" },
	beauty: { vi: "Làm đẹp", en: "Beauty" },
	tattoo: { vi: "Xăm", en: "Tattoo" },
	motorcycle: { vi: "Xe máy", en: "Motorcycle" },
	bicycle: { vi: "Xe đạp", en: "Bicycle" },
	motorcycle_repair: { vi: "Sửa xe máy", en: "Motorcycle repair" },
	car_repair: { vi: "Sửa ô tô", en: "Car repair" },
	laundry: { vi: "Giặt là", en: "Laundry" },
	vending_machine: { vi: "Máy bán háng", en: "Vending machine" },
	trade: { vi: "Doanh nghiệp thương mại", en: "Trade business" },
	art: { vi: "Cửa hàng nghệ thuật", en: "Art shop" },
	school: { vi: "Trường học", en: "School" },
	university: { vi: "Đại học", en: "University" },
	college: { vi: "Cao đẳng", en: "College" },
	kindergarten: { vi: "Mẫu giáo", en: "Kindergarten" },
	library: { vi: "Thư viện", en: "Library" },
	language_school: { vi: "Trung tâm ngoại ngữ", en: "Language school" },
	driver_training: { vi: "Dạy lái xe", en: "Driving school" },
	research_institute: { vi: "Viện nghiên cứu", en: "Research institute" },
	hospital: { vi: "Bệnh viện", en: "Hospital" },
	pharmacy: { vi: "Nhà thuốc", en: "Pharmacy" },
	clinic: { vi: "Phòng khám", en: "Clinic" },
	doctors: { vi: "Phòng mạch", en: "Doctors" },
	dentist: { vi: "Nha khoa", en: "Dentist" },
	veterinary: { vi: "Thú y", en: "Veterinary" },
	herbalist: { vi: "Thuốc nam", en: "Herbalist" },
	attraction: { vi: "Điểm tham quan", en: "Attraction" },
	viewpoint: { vi: "Điểm ngắm cảnh", en: "Viewpoint" },
	view: { vi: "Góc nhìn", en: "View" },
	information: { vi: "Thông tin", en: "Information" },
	ticket: { vi: "Bán vé", en: "Ticket office" },
	artwork: { vi: "Tác phẩm nghệ thuật", en: "Artwork" },
	travel_agency: { vi: "Đại lý du lịch", en: "Travel agency" },
	lighthouse: { vi: "Hải đăng", en: "Lighthouse" },
	hotel: { vi: "Khách sạn", en: "Hotel" },
	guest_house: { vi: "Nhà nghỉ", en: "Guest house" },
	hostel: { vi: "Nhà trọ", en: "Hostel" },
	motel: { vi: "Nhà nghỉ ven đường", en: "Motel" },
	apartment: { vi: "Căn hộ", en: "Apartment" },
	chalet: { vi: "Nhà nghỉ gỗ", en: "Chalet" },
	alpine_hut: { vi: "Nhà nghỉ núi", en: "Alpine hut" },
	resort: { vi: "Khu nghỉ dưỡng", en: "Resort" },
	camp_site: { vi: "Khu cắm trại", en: "Camp site" },
	bank: { vi: "Ngân hàng", en: "Bank" },
	atm: { vi: "ATM", en: "ATM" },
	bureau_de_change: { vi: "Đổi ngoại tệ", en: "Bureau de change" },
	money_transfer: { vi: "Chuyển tiền", en: "Money transfer" },
	fuel: { vi: "Trạm nhiên liệu", en: "Fuel station" },
	parking: { vi: "Bãi đỗ xe", en: "Parking" },
	parking_entrance: { vi: "Lối vào bãi đỗ", en: "Parking entrance" },
	motorcycle_parking: { vi: "Bãi giữ xe máy", en: "Motorcycle parking" },
	bicycle_parking: { vi: "Bãi giữ xe đạp", en: "Bicycle parking" },
	bus_station: { vi: "Bến xe buýt", en: "Bus station" },
	bus_stop: { vi: "Trạm xe buýt", en: "Bus stop" },
	taxi: { vi: "Taxi", en: "Taxi" },
	bicycle_rental: { vi: "Cho thuê xe đạp", en: "Bicycle rental" },
	motorcycle_rental: { vi: "Cho thuê xe máy", en: "Motorcycle rental" },
	car_rental: { vi: "Cho thuê ô tô", en: "Car rental" },
	charging_station: { vi: "Trạm sạc", en: "Charging station" },
	ferry_terminal: { vi: "Bến phà", en: "Ferry terminal" },
	pier: { vi: "Cầu tàu", en: "Pier" },
	luggage_locker: { vi: "Tủ gửi hành lý", en: "Luggage locker" },
	bridge: { vi: "Cầu", en: "Bridge" },
	tunnel: { vi: "Hầm", en: "Tunnel" },
	townhall: { vi: "Trụ sở chính quyền", en: "Town hall" },
	police: { vi: "Công an", en: "Police" },
	post_office: { vi: "Bưu điện", en: "Post office" },
	post_box: { vi: "Hòm thư", en: "Post box" },
	register_office: { vi: "Phòng đăng ký", en: "Register office" },
	office: { vi: "Văn phòng", en: "Office" },
	fire_station: { vi: "Trạm cứu hỏa", en: "Fire station" },
	ranger_station: { vi: "Trạm kiểm lâm", en: "Ranger station" },
	monitoring_station: { vi: "Trạm quan trắc", en: "Monitoring station" },
	place_of_worship: { vi: "Cơ sở thờ tự", en: "Place of worship" },
	monastery: { vi: "Chùa, tu viện", en: "Monastery" },
	stupa: { vi: "Bảo tháp", en: "Stupa" },
	grave_yard: { vi: "Lăng, mộ", en: "Grave yard" },
	museum: { vi: "Bảo tàng", en: "Museum" },
	gallery: { vi: "Phòng tranh", en: "Gallery" },
	theatre: { vi: "Nhà hát", en: "Theatre" },
	arts_centre: { vi: "Trung tâm nghệ thuật", en: "Arts centre" },
	cross: { vi: "Thánh giá", en: "Cross" },
	ceremonial_gate: { vi: "Cổng nghi môn", en: "Ceremonial gate" },
	memorial: { vi: "Đài tưởng niệm", en: "Memorial" },
	monument: { vi: "Tượng đài", en: "Monument" },
	obelisk: { vi: "Bia đá", en: "Obelisk" },
	park: { vi: "Công viên", en: "Park" },
	playground: { vi: "Sân chơi", en: "Playground" },
	sports_centre: { vi: "Trung tâm thể thao", en: "Sports centre" },
	swimming_pool: { vi: "Bể bơi", en: "Swimming pool" },
	cinema: { vi: "Rạp chiếu phim", en: "Cinema" },
	nightclub: { vi: "Câu lạc bộ đêm", en: "Nightclub" },
	fitness_centre: { vi: "Phòng tập", en: "Fitness centre" },
	golf_course: { vi: "Sân golf", en: "Golf course" },
	massage: { vi: "Mát-xa", en: "Massage" },
	spa: { vi: "Spa", en: "Spa" },
	dojo: { vi: "Võ đường", en: "Dojo" },
	community_centre: { vi: "Nhà văn hóa", en: "Community centre" },
	fishing: { vi: "Câu cá", en: "Fishing" },
	game_feeding: { vi: "Cho động vật ăn", en: "Game feeding" },
	works: { vi: "Nhà máy", en: "Works" },
	factory: { vi: "Xí nghiệp", en: "Factory" },
	quarry: { vi: "Mỏ đá", en: "Quarry" },
	warehouse: { vi: "Kho hàng", en: "Warehouse" },
	storage_tank: { vi: "Bồn chứa", en: "Storage tank" },
	water_works: { vi: "Nhà máy nước", en: "Water works" },
	water_tower: { vi: "Tháp nước", en: "Water tower" },
	power_plant: { vi: "Nhà máy điện", en: "Power plant" },
	substation: { vi: "Trạm biến áp", en: "Substation" },
	wastewater_plant: { vi: "Nhà máy xử lý nước thải", en: "Wastewater plant" },
	mast: { vi: "Cột ăng-ten", en: "Mast" },
	communications_tower: { vi: "Cột thông tin", en: "Communications tower" },
	tower: { vi: "Tháp", en: "Tower" },
	windmill: { vi: "Cối xay gió", en: "Windmill" },
	toilets: { vi: "Nhà vệ sinh", en: "Toilets" },
	bench: { vi: "Ghế ngồi", en: "Bench" },
	fountain: { vi: "Đài phun nước", en: "Fountain" },
	waste_basket: { vi: "Thùng rác", en: "Waste basket" },
	waste_disposal: { vi: "Điểm xả rác", en: "Waste disposal" },
	drinking_water: { vi: "Nước uống", en: "Drinking water" },
	water_tap: { vi: "Vòi nước", en: "Water tap" },
	water_point: { vi: "Điểm cấp nước", en: "Water point" },
	shower: { vi: "Buồng tắm", en: "Shower" },
	shelter: { vi: "Chỗ trú", en: "Shelter" },
	surveillance: { vi: "Camera giám sát", en: "Surveillance" },
	planter: { vi: "Bồn cây", en: "Planter" },
	birdhouse: { vi: "Nhà chim", en: "Birdhouse" },
	flagpole: { vi: "Cột cờ", en: "Flagpole" },
	advertising: { vi: "Biển quảng cáo", en: "Advertising" },
	gate: { vi: "Cổng", en: "Gate" },
	gatehouse: { vi: "Nhà cổng", en: "Gatehouse" },
	// Overture Places basic categories kept in companies.geojson, 18/11/2026.
	electronics_store: { vi: "Cửa hàng điện tử", en: "Electronics store" },
	professional_service: {
		vi: "Dịch vụ chuyên môn",
		en: "Professional service",
	},
	hardware_home_and_garden_store: {
		vi: "Đồ kim khí, nhà cửa và vườn",
		en: "Hardware, home and garden store",
	},
	travel_service: { vi: "Dịch vụ du lịch", en: "Travel service" },
	real_estate_service: {
		vi: "Dịch vụ bất động sản",
		en: "Real estate service",
	},
	technical_service: {
		vi: "Dịch vụ kỹ thuật, sửa chữa",
		en: "Technical service",
	},
	auto_dealer: { vi: "Đại lý ô tô", en: "Auto dealer" },
	financial_service: { vi: "Dịch vụ tài chính", en: "Financial service" },
	automotive_service: { vi: "Dịch vụ ô tô", en: "Automotive service" },
	bank_or_credit_union: {
		vi: "Ngân hàng, quỹ tín dụng",
		en: "Bank or credit union",
	},
	building_or_construction_service: {
		vi: "Dịch vụ xây dựng",
		en: "Building or construction service",
	},
	printing_service: { vi: "Dịch vụ in ấn", en: "Printing service" },
	manufacturer: { vi: "Nhà sản xuất", en: "Manufacturer" },
	corporate_or_business_office: {
		vi: "Văn phòng doanh nghiệp",
		en: "Corporate or business office",
	},
	supplier_or_distributor: {
		vi: "Nhà cung cấp, phân phối",
		en: "Supplier or distributor",
	},
	b2b_service: {
		vi: "Dịch vụ cho doanh nghiệp",
		en: "Business-to-business service",
	},
	media_service: { vi: "Dịch vụ truyền thông", en: "Media service" },
	attorney_or_law_firm: { vi: "Văn phòng luật sư", en: "Attorney or law firm" },
	legal_service: { vi: "Dịch vụ pháp lý", en: "Legal service" },
	b2b_transportation_and_storage_service: {
		vi: "Vận tải và kho bãi cho doanh nghiệp",
		en: "Business transport and storage",
	},
	design_service: { vi: "Dịch vụ thiết kế", en: "Design service" },
	b2b_office_and_professional_service: {
		vi: "Văn phòng và dịch vụ chuyên môn",
		en: "Business office and professional service",
	},
	shipping_or_delivery_service: {
		vi: "Vận chuyển, giao nhận",
		en: "Shipping or delivery service",
	},
	agricultural_service: {
		vi: "Dịch vụ nông nghiệp",
		en: "Agricultural service",
	},
	b2b_industrial_and_machine_service: {
		vi: "Dịch vụ công nghiệp và máy móc",
		en: "Industrial and machine service",
	},
	b2b_energy_and_utility_service: {
		vi: "Dịch vụ năng lượng, tiện ích",
		en: "Energy and utility service",
	},
	b2b_science_and_technology_service: {
		vi: "Dịch vụ khoa học, công nghệ",
		en: "Science and technology service",
	},
};

/** Bilingual OSM kind label; an unmapped kind keeps its raw source code. */
export function kindLabel(kind: string, locale: Locale): string {
	const key = kind.trim();
	return kindLabels[key]?.[locale] ?? key;
}

/* ----------------------------------------------------------------- filters */

export type Coordinates = { lon: number; lat: number };

export type IndustrialFilter = "any" | "inside" | "outside" | "unknown";

export type PointFilters = {
	includeReview: boolean;
	establishmentsOnly: boolean;
	/** POI group ids from `poiGroups`; empty means every group. */
	groups: string[];
	/** OSM kind codes for POIs and company industries; empty means every kind. */
	kinds: string[];
	/** Company verification levels; empty means every level. */
	verification: Verification[];
	/** Company evidence tiers; empty means every tier. */
	evidenceTiers?: CompanyEvidenceTier[];
	/** Company site types; empty means every type. */
	siteTypes: string[];
	hiddenCategories: string[];
	/** Industrial-park coverage; `unknown` matches absent information. */
	industrial: IndustrialFilter;
	/** Radius centre in WGS84; null keeps the radius off. */
	center: Coordinates | null;
	radiusKm: number | null;
};

export const initialPoints: PointFilters = {
	includeReview: false,
	establishmentsOnly: false,
	groups: [],
	kinds: [],
	verification: [],
	evidenceTiers: [],
	siteTypes: [],
	hiddenCategories: [],
	industrial: "any",
	center: null,
	radiusKm: null,
};

export const radiusOptions: readonly number[] = [0.25, 0.5, 1, 2, 3, 5];

const earthRadiusKm = 6371;

export function distanceKm(a: Coordinates, b: Coordinates): number {
	const toRad = (degrees: number) => (degrees * Math.PI) / 180;
	const dLat = toRad(b.lat - a.lat);
	const dLon = toRad(b.lon - a.lon);
	const h =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
	return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Point coordinates in GeoJSON order (longitude first); null for non-points. */
export function coordinatesOf(feature: GeoJSON.Feature): Coordinates | null {
	if (feature.geometry?.type !== "Point") return null;
	const [lon, lat] = feature.geometry.coordinates;
	if (typeof lon !== "number" || typeof lat !== "number") return null;
	if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
	return { lon, lat };
}

function inRadius(feature: GeoJSON.Feature, filters: PointFilters): boolean {
	if (!filters.center || !filters.radiusKm) return true;
	const coordinates = coordinatesOf(feature);
	if (!coordinates) return false;
	return distanceKm(filters.center, coordinates) <= filters.radiusKm;
}

function keepPoi(feature: GeoJSON.Feature, filters: PointFilters): boolean {
	// A point without coordinates cannot be drawn, so it never reaches the map.
	if (!coordinatesOf(feature)) return false;
	const props = pointProperties(feature);
	if (filters.establishmentsOnly && !props.establishment) return false;
	if (filters.groups.length && !filters.groups.includes(poiGroup(props.kind)))
		return false;
	if (filters.kinds.length && !filters.kinds.includes(props.kind)) return false;
	return inRadius(feature, filters);
}

function keepCompany(feature: GeoJSON.Feature, filters: PointFilters): boolean {
	if (!coordinatesOf(feature)) return false;
	const props = pointProperties(feature);
	if (!filters.includeReview && !props.sample) return false;
	if (filters.kinds.length && !filters.kinds.includes(props.kind)) return false;
	if (
		filters.verification.length &&
		!filters.verification.includes(props.verification)
	)
		return false;
	if (
		filters.evidenceTiers?.length &&
		!filters.evidenceTiers.includes(companyEvidenceTier(feature))
	)
		return false;
	if (
		filters.siteTypes.length &&
		!(props.siteType && filters.siteTypes.includes(props.siteType))
	)
		return false;
	if (filters.industrial !== "any") {
		const bucket =
			props.inIndustrialPark === null
				? "unknown"
				: props.inIndustrialPark
					? "inside"
					: "outside";
		if (bucket !== filters.industrial) return false;
	}
	return inRadius(feature, filters);
}

/** Filters POIs and company points; every other dataset key is carried over. */
export function filterPoints(data: Data, filters: PointFilters): Data {
	const next: Data = { ...data };
	// The renderer uses collection identity to avoid retiling an unchanged source.
	for (const key of ["pois", "companies"] as const) {
		const source = data[key];
		if (!source) continue;
		const keep = key === "pois" ? keepPoi : keepCompany;
		const features = source.features.filter((feature) =>
			keep(feature, filters),
		);
		if (features.length !== source.features.length)
			next[key] = { ...source, features };
	}
	return filters.hiddenCategories.length
		? filterMarketCategories(
				next,
				marketCategoryIds.filter(
					(id) => !filters.hiddenCategories.includes(id),
				),
			)
		: next;
}

/* ------------------------------------------------------------------ counts */

export type GroupCount = { id: string; count: number };

/** POI count per group in `poiGroups` order, zero included. */
export function groupCounts(data: Data): GroupCount[] {
	const counts = new Map<string, number>();
	for (const feature of data.pois?.features ?? []) {
		const group = poiGroup(pointProperties(feature).kind);
		counts.set(group, (counts.get(group) ?? 0) + 1);
	}
	return poiGroups.map((group) => ({
		id: group.id,
		count: counts.get(group.id) ?? 0,
	}));
}

export type KindCount = { kind: string; count: number };

/** Count one point layer at a time; trade and works occur in both. */
export function kindCounts(data: Data, groups: readonly string[]): KindCount[] {
	const counts = new Map<string, number>();
	for (const feature of data.pois?.features ?? []) {
		const props = pointProperties(feature);
		if (!props.kind) continue;
		if (groups.length && !groups.includes(poiGroup(props.kind))) continue;
		counts.set(props.kind, (counts.get(props.kind) ?? 0) + 1);
	}
	return [...counts]
		.map(([kind, count]) => ({ kind, count }))
		.sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
}

export function verificationCounts(
	data: Data,
): { verification: Verification; count: number }[] {
	const counts = new Map<Verification, number>();
	for (const feature of data.companies?.features ?? []) {
		const { verification } = pointProperties(feature);
		counts.set(verification, (counts.get(verification) ?? 0) + 1);
	}
	return verifications.map((verification) => ({
		verification,
		count: counts.get(verification) ?? 0,
	}));
}

export function companyEvidenceCounts(
	data: Data,
): { tier: CompanyEvidenceTier; count: number }[] {
	const counts = new Map<CompanyEvidenceTier, number>();
	for (const feature of data.companies?.features ?? []) {
		const tier = companyEvidenceTier(feature);
		counts.set(tier, (counts.get(tier) ?? 0) + 1);
	}
	return companyEvidenceTiers.map((tier) => ({
		tier,
		count: counts.get(tier) ?? 0,
	}));
}

export function siteTypeLabel(kind: string, locale: Locale) {
	if (kind === "osm-company")
		return locale === "vi" ? "Điểm công ty OSM" : "OSM company point";
	if (kind === "overture-place")
		return locale === "vi" ? "Cơ sở Overture" : "Overture establishment";
	return kind;
}

export function siteTypeCounts(data: Data, includeReview = false): KindCount[] {
	const counts = new Map<string, number>();
	for (const feature of data.companies?.features ?? []) {
		const { siteType, sample } = pointProperties(feature);
		if (!siteType || (!includeReview && !sample)) continue;
		counts.set(siteType, (counts.get(siteType) ?? 0) + 1);
	}
	return [...counts]
		.map(([kind, count]) => ({ kind, count }))
		.sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
}

export type IndustrialCounts = {
	inside: number;
	outside: number;
	unknown: number;
};

export function industrialCounts(data: Data): IndustrialCounts {
	const counts: IndustrialCounts = { inside: 0, outside: 0, unknown: 0 };
	for (const feature of data.companies?.features ?? []) {
		const { inIndustrialPark } = pointProperties(feature);
		if (inIndustrialPark === null) counts.unknown += 1;
		else if (inIndustrialPark) counts.inside += 1;
		else counts.outside += 1;
	}
	return counts;
}

/* ---------------------------------------------------------------- sectors */

/**
 * A drawing bucket for the business detail card. It groups the source
 * categories the way a reader pictures them; it is not a destination sector,
 * a size class or a claim about the premises.
 */
export type IndustrySector =
	| "technology"
	| "professional"
	| "home"
	| "industry"
	| "travel"
	| "logistics"
	| "property"
	| "automotive"
	| "workshop"
	| "finance"
	| "legal"
	| "studio"
	| "agriculture"
	| "trade"
	| "general";

const kindSectors: Record<string, IndustrySector> = {
	electronics_store: "technology",
	b2b_science_and_technology_service: "technology",
	professional_service: "professional",
	corporate_or_business_office: "professional",
	b2b_office_and_professional_service: "professional",
	b2b_service: "professional",
	hardware_home_and_garden_store: "home",
	building_or_construction_service: "home",
	manufacturer: "industry",
	b2b_industrial_and_machine_service: "industry",
	b2b_energy_and_utility_service: "industry",
	works: "industry",
	travel_service: "travel",
	b2b_transportation_and_storage_service: "logistics",
	shipping_or_delivery_service: "logistics",
	supplier_or_distributor: "logistics",
	real_estate_service: "property",
	auto_dealer: "automotive",
	technical_service: "workshop",
	automotive_service: "workshop",
	financial_service: "finance",
	bank_or_credit_union: "finance",
	attorney_or_law_firm: "legal",
	legal_service: "legal",
	printing_service: "studio",
	design_service: "studio",
	media_service: "studio",
	agricultural_service: "agriculture",
	trade: "trade",
};

/** The illustration bucket for a source kind; unknown kinds stay neutral. */
export function industrySector(kind: string): IndustrySector {
	return kindSectors[kind.trim()] ?? "general";
}

/* ------------------------------------------------------------------ counts */

export type BusinessCounts = {
	/** Recorded business and site points that carry coordinates. */
	points: number;
	samplePoints: number;
	reviewCandidates: number;
	withoutCoordinates: number;
};

/**
 * Counts recorded points, never businesses: two same-name branches stay two
 * points, and no enterprise code is read as a legal entity or as scale.
 */
export function businessCounts(data: Data): BusinessCounts {
	let points = 0;
	let samplePoints = 0;
	let reviewCandidates = 0;
	let withoutCoordinates = 0;

	for (const feature of data.companies?.features ?? []) {
		const props = pointProperties(feature);
		if (!coordinatesOf(feature)) {
			withoutCoordinates += 1;
			continue;
		}
		points += 1;
		if (props.sample) samplePoints += 1;
		if (props.verification === "review") reviewCandidates += 1;
	}

	return { points, samplePoints, reviewCandidates, withoutCoordinates };
}

/* ----------------------------------------------------------------- nearest */

export type NearestPoint = {
	feature: GeoJSON.Feature;
	dataset: "pois" | "companies";
	distanceKm: number;
};

/** Closest point to a centre; ties break on dataset then feature id. */
export function nearestPoint(
	data: Data,
	center: Coordinates,
): NearestPoint | null {
	let best: NearestPoint | null = null;
	const visit = (dataset: "pois" | "companies") => {
		for (const feature of data[dataset]?.features ?? []) {
			const coordinates = coordinatesOf(feature);
			if (!coordinates) continue;
			const distance = distanceKm(center, coordinates);
			const id = pointProperties(feature).id;
			if (
				!best ||
				distance < best.distanceKm ||
				(distance === best.distanceKm &&
					(dataset < best.dataset ||
						(dataset === best.dataset &&
							id.localeCompare(pointProperties(best.feature).id) < 0)))
			)
				best = { feature, dataset, distanceKm: distance };
		}
	};
	visit("pois");
	visit("companies");
	return best;
}

/** Points inside the active radius, counted over the current dataset. */
export function radiusCount(data: Data, filters: PointFilters): number {
	if (!filters.center || !filters.radiusKm) return 0;
	const count = (features: GeoJSON.Feature[] | undefined) =>
		(features ?? []).filter((feature) => {
			const coordinates = coordinatesOf(feature);
			return (
				coordinates !== null &&
				distanceKm(filters.center as Coordinates, coordinates) <=
					(filters.radiusKm as number)
			);
		}).length;
	return count(data.pois?.features) + count(data.companies?.features);
}

/* ---------------------------------------------------------------- sharing */

/** Only hide unnamed pins. Survey and scoring denominators still use the source. */
export function namedMapPoints(data: Data): Data {
	const pois = data.pois;
	if (!pois) return data;
	const features = pois.features.filter((f) =>
		stringOrNull(f.properties?.name),
	);
	return features.length === pois.features.length
		? data
		: { ...data, pois: { ...pois, features } };
}

/** All published company rows carry siteType; preserve their source digits. */
export function coordinatesText(feature: GeoJSON.Feature): string | null {
	const coordinates = coordinatesOf(feature);
	if (!coordinates) return null;
	return feature.properties?.siteType
		? `${coordinates.lat}, ${coordinates.lon}`
		: `${coordinates.lat.toFixed(5)}, ${coordinates.lon.toFixed(5)}`;
}

/**
 * Opens the one published point in a map application; no proxy, no key and no
 * origin, so the link never states where the reader started from.
 */
export function mapHref(feature: GeoJSON.Feature): string | null {
	const coordinates = coordinatesOf(feature);
	return coordinates === null
		? null
		: `https://www.google.com/maps?q=${coordinates.lat},${coordinates.lon}`;
}

/* ---------------------------------------------------------------- survey */

export const surveyStorageKey = "hue-survey-points";

export type SurveyPoint = {
	id: string;
	name: string;
	kind: string;
	ward: string;
	lon: number;
	lat: number;
	savedAt: string;
};

function surveyEntry(value: unknown): SurveyPoint | null {
	if (!value || typeof value !== "object") return null;
	const raw = value as Record<string, unknown>;
	if (typeof raw.id !== "string" || raw.id === "") return null;
	const lon = raw.lon;
	const lat = raw.lat;
	if (typeof lon !== "number" || typeof lat !== "number") return null;
	if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
	return {
		id: raw.id,
		name: typeof raw.name === "string" ? raw.name : "",
		kind: typeof raw.kind === "string" ? raw.kind : "",
		ward: typeof raw.ward === "string" ? raw.ward : "",
		lon,
		lat,
		savedAt: typeof raw.savedAt === "string" ? raw.savedAt : "",
	};
}

/** Tolerates an absent, corrupt or older stored value. */
export function parseSurveyPoints(raw: string | null): SurveyPoint[] {
	if (!raw) return [];
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return [];
	}
	if (!Array.isArray(parsed)) return [];
	return parsed
		.map(surveyEntry)
		.filter((entry): entry is SurveyPoint => entry !== null);
}

export function surveyPointFrom(
	feature: GeoJSON.Feature,
	savedAt: string,
): SurveyPoint | null {
	const props = pointProperties(feature);
	const coordinates = coordinatesOf(feature);
	if (!props.id || !coordinates) return null;
	return {
		id: props.id,
		name: props.name,
		kind: props.kind,
		ward: props.ward,
		lon: coordinates.lon,
		lat: coordinates.lat,
		savedAt,
	};
}

/** Adds or replaces one survey point; the list keeps its earlier order. */
export function mergeSurveyPoint(
	points: readonly SurveyPoint[],
	point: SurveyPoint,
): SurveyPoint[] {
	const index = points.findIndex((entry) => entry.id === point.id);
	if (index < 0) return [...points, point];
	const next = [...points];
	next[index] = point;
	return next;
}

export function dropSurveyPoint(
	points: readonly SurveyPoint[],
	id: string,
): SurveyPoint[] {
	return points.filter((entry) => entry.id !== id);
}

export function isSaved(points: readonly SurveyPoint[], id: string): boolean {
	return points.some((entry) => entry.id === id);
}
