// 63 → 34 province crosswalk (Resolution 202/2025/QH15, effective 2025-07-01),
// keyed by the July 2025 province codes used in VN_ADMIN_2025_07.

export const NEW_PROVINCES: Record<string, string> = {
	"01": "Hà Nội",
	"04": "Cao Bằng",
	"08": "Tuyên Quang",
	"11": "Điện Biên",
	"12": "Lai Châu",
	"14": "Sơn La",
	"15": "Lào Cai",
	"19": "Thái Nguyên",
	"20": "Lạng Sơn",
	"22": "Quảng Ninh",
	"24": "Bắc Ninh",
	"25": "Phú Thọ",
	"31": "Hải Phòng",
	"33": "Hưng Yên",
	"37": "Ninh Bình",
	"38": "Thanh Hóa",
	"40": "Nghệ An",
	"42": "Hà Tĩnh",
	"44": "Quảng Trị",
	"46": "Huế",
	"48": "Đà Nẵng",
	"51": "Quảng Ngãi",
	"52": "Gia Lai",
	"56": "Khánh Hòa",
	"66": "Đắk Lắk",
	"68": "Lâm Đồng",
	"75": "Đồng Nai",
	"79": "Hồ Chí Minh",
	"80": "Tây Ninh",
	"82": "Đồng Tháp",
	"86": "Vĩnh Long",
	"91": "An Giang",
	"92": "Cần Thơ",
	"96": "Cà Mau",
};

/** Pre-July-2025 province (normalized name) → new province code. */
const OLD_TO_NEW: Record<string, string> = {
	"ha noi": "01",
	"cao bang": "04",
	"ha giang": "08",
	"tuyen quang": "08",
	"dien bien": "11",
	"lai chau": "12",
	"son la": "14",
	"lao cai": "15",
	"yen bai": "15",
	"bac kan": "19",
	"thai nguyen": "19",
	"lang son": "20",
	"quang ninh": "22",
	"bac giang": "24",
	"bac ninh": "24",
	"vinh phuc": "25",
	"phu tho": "25",
	"hoa binh": "25",
	"hai duong": "31",
	"hai phong": "31",
	"thai binh": "33",
	"hung yen": "33",
	"ha nam": "37",
	"nam dinh": "37",
	"ninh binh": "37",
	"thanh hoa": "38",
	"nghe an": "40",
	"ha tinh": "42",
	"quang binh": "44",
	"quang tri": "44",
	"thua thien hue": "46",
	hue: "46",
	"quang nam": "48",
	"da nang": "48",
	"kon tum": "51",
	"quang ngai": "51",
	"binh dinh": "52",
	"gia lai": "52",
	"ninh thuan": "56",
	"khanh hoa": "56",
	"phu yen": "66",
	"dak lak": "66",
	"dak nong": "68",
	"lam dong": "68",
	"binh thuan": "68",
	"binh phuoc": "75",
	"dong nai": "75",
	"ba ria vung tau": "79",
	"binh duong": "79",
	"ho chi minh": "79",
	"long an": "80",
	"tay ninh": "80",
	"tien giang": "82",
	"dong thap": "82",
	"ben tre": "86",
	"vinh long": "86",
	"tra vinh": "86",
	"kien giang": "91",
	"an giang": "91",
	"soc trang": "92",
	"hau giang": "92",
	"can tho": "92",
	"bac lieu": "96",
	"ca mau": "96",
};

/** Lowercase, strip diacritics and administrative prefixes ("Tỉnh", "TP.", "Thành phố"). */
export function normalizeProvinceName(name: string): string {
	return name
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/[đĐ]/g, "d")
		.toLowerCase()
		.replace(/[.\-–_,()*]/g, " ")
		.replace(/\b(tinh|thanh pho|tp|t p)\b/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.replace(/^tp /, "");
}

/** Resolve an old or new province name to its July 2025 code, or null. */
export function newProvinceCode(name: string): string | null {
	const key = normalizeProvinceName(name);
	if (OLD_TO_NEW[key]) return OLD_TO_NEW[key];
	for (const [code, newName] of Object.entries(NEW_PROVINCES))
		if (normalizeProvinceName(newName) === key) return code;
	return null;
}

export const OLD_PROVINCE_COUNT = 63;
export function oldProvinceKeys(): string[] {
	return Object.keys(OLD_TO_NEW).filter((k) => k !== "hue");
}
