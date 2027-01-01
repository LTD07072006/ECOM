import type { Locale } from "./competition";

// Separate from the scoring model: each mapped place has at most one sector.
const sectors: Record<string, [string, string, string]> = {
	cafe: ["Cà phê", "Cafés", "cafe"],
	restaurant: ["Quán ăn", "Restaurants", "restaurant"],
	fast_food: ["Đồ ăn nhanh", "Fast food", "fast_food"],
	bakery: [
		"Bánh và đồ ngọt",
		"Bakeries and sweets",
		"bakery confectionery pastry chocolate ice_cream",
	],
	drinks: ["Đồ uống", "Drinks", "beverages tea bar pub biergarten"],
	lodging: [
		"Lưu trú",
		"Accommodation",
		"hotel guest_house hostel motel apartment chalet resort camp_site alpine_hut",
	],
	pharmacy: ["Nhà thuốc", "Pharmacies", "pharmacy"],
	clinic: ["Phòng khám", "Clinics", "clinic doctors dentist"],
	beauty: ["Làm đẹp", "Beauty and hair", "beauty hairdresser massage tattoo"],
	fashion: ["Thời trang", "Fashion", "clothes shoes boutique fabric jewelry"],
	convenience: ["Cửa hàng tiện lợi", "Convenience stores", "convenience"],
	supermarket: ["Siêu thị", "Supermarkets", "supermarket department_store"],
	laundry: ["Giặt là", "Laundry", "laundry"],
	gifts: ["Quà lưu niệm", "Souvenirs", "gift antiques"],
	travel: ["Dịch vụ du lịch", "Travel services", "travel_agency ticket"],
	rental: [
		"Cho thuê xe",
		"Vehicle rental",
		"bicycle_rental motorcycle_rental car_rental",
	],
	repair: ["Sửa xe", "Vehicle repair", "motorcycle_repair car_repair tyres"],
	electronics: [
		"Điện thoại và điện tử",
		"Phones and electronics",
		"mobile_phone electronics computer appliance",
	],
	stationery: [
		"Sách và văn phòng phẩm",
		"Books and stationery",
		"books stationery copyshop",
	],
	fuel: ["Trạm xăng", "Fuel stations", "fuel"],
	bank: ["Ngân hàng", "Banks", "bank"],
};
export const discoverySectors = Object.keys(sectors);
const byKind = new Map(
	discoverySectors.flatMap((key) =>
		sectors[key][2].split(" ").map((kind) => [kind, key] as const),
	),
);
export function discoverySector(kind: string) {
	return byKind.get(kind) ?? null;
}
export function discoveryLabel(key: string, locale: Locale) {
	return sectors[key][locale === "vi" ? 0 : 1];
}
