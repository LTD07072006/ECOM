export const inventoryKinds = ["land", "factory", "warehouse"] as const;
export type InventoryKind = (typeof inventoryKinds)[number];
export const projectInventoryLimit = 30;

type Localized = { en: string; vi: string };

export type InventoryListing = {
	id: string;
	name: Localized;
	kind: InventoryKind;
	provinceCode: string;
	operator: string;
	location: Localized;
	areaM2: number | null;
	areaBasis: "land" | "unit" | "gla";
	scope: "unit" | "park";
	availability: "unconfirmed" | "park_advertised";
	floorLoad?: number;
	clearHeight?: number;
	parkWaterM3Day?: number;
	parkWastewaterM3Day?: number;
	referencePoint?: "IP-DEEPC";
	sourceUrl: string;
	contactUrl: string;
};

export const inventoryReviewedOn = "2026-11-30";

export const inventoryProvinces: Readonly<Record<string, Localized>> = {
	"24": { vi: "Bắc Ninh", en: "Bac Ninh" },
	"25": { vi: "Phú Thọ", en: "Phu Tho" },
	"31": { vi: "Hải Phòng", en: "Hai Phong" },
	"80": { vi: "Tây Ninh", en: "Tay Ninh" },
};

const kizuna = {
	kind: "factory",
	provinceCode: "80",
	operator: "Kizuna",
	location: {
		vi: "Kizuna 3, KCN Tân Kim",
		en: "Kizuna 3, Tan Kim Industrial Park",
	},
	areaM2: 648,
	areaBasis: "unit",
	scope: "unit",
	availability: "unconfirmed",
	sourceUrl: "https://www.kizuna.vn/en/factory-finder/",
	contactUrl: "https://leasing.kizuna.vn/en/",
} as const;

const deepC = {
	kind: "warehouse",
	provinceCode: "31",
	operator: "BW Industrial",
	location: {
		vi: "BW DEEP C 1, KCN Đình Vũ",
		en: "BW DEEP C 1, Dinh Vu Industrial Park",
	},
	areaBasis: "gla",
	scope: "unit",
	availability: "unconfirmed",
	floorLoad: 3,
	clearHeight: 10.5,
	referencePoint: "IP-DEEPC",
	sourceUrl:
		"https://bwindustrial.com/wp-content/uploads/2024/05/BW-Project-Pitchbook-Deep-C-Hai-Phong-1.pdf",
	contactUrl:
		"https://bwindustrial.com/propertys/properties-for-lease/ready-built-warehouse/",
} as const;

const viglacera = {
	kind: "land",
	operator: "Viglacera IP",
	areaBasis: "land",
	areaM2: null,
	scope: "park",
	availability: "park_advertised",
	contactUrl: "https://viglaceraip.com/",
} as const;

export const inventoryListings: readonly InventoryListing[] = [
	{
		...viglacera,
		id: "phu-ha-industrial-land",
		provinceCode: "25",
		name: { vi: "Đất công nghiệp Phú Hà", en: "Phu Ha industrial land" },
		location: { vi: "KCN Phú Hà", en: "Phu Ha Industrial Park" },
		parkWaterM3Day: 10000,
		parkWastewaterM3Day: 7500,
		sourceUrl:
			"https://viglaceraip.com/projects/industrial-parks/phu-ha-industrial-park-phu-tho-province/",
	},
	{
		...viglacera,
		id: "thuan-thanh-industrial-land",
		provinceCode: "24",
		name: {
			vi: "Đất công nghiệp Thuận Thành",
			en: "Thuan Thanh industrial land",
		},
		location: {
			vi: "KCN Thuận Thành Eco-smart",
			en: "Thuan Thanh Eco-smart Industrial Park",
		},
		parkWaterM3Day: 15000,
		parkWastewaterM3Day: 9000,
		sourceUrl:
			"https://viglaceraip.com/projects/industrial-parks/thuan-thanh-eco-smart-ip-bac-ninh-province/",
	},
	{
		...kizuna,
		id: "kizuna-3-g4",
		name: { vi: "Nhà xưởng Kizuna 3 G4", en: "Kizuna 3 G4 factory" },
		floorLoad: 2,
	},
	{
		...kizuna,
		id: "kizuna-3-j1",
		name: { vi: "Nhà xưởng Kizuna 3 J1", en: "Kizuna 3 J1 factory" },
		floorLoad: 3,
	},
	{
		...deepC,
		id: "bw-deep-c-1-a1-a",
		name: { vi: "Kho BW DEEP C 1 A1-A", en: "BW DEEP C 1 A1-A warehouse" },
		areaM2: 7185.9,
	},
	{
		...deepC,
		id: "bw-deep-c-1-a1-c",
		name: { vi: "Kho BW DEEP C 1 A1-C", en: "BW DEEP C 1 A1-C warehouse" },
		areaM2: 6352.1,
	},
];

export function inventoryListing(id: string) {
	return inventoryListings.find((listing) => listing.id === id);
}

export function matchInventory(
	listing: InventoryListing,
	filters: {
		kind: string;
		province: string;
		minArea: number | null;
		scope: string;
	},
) {
	return (
		(!filters.kind || listing.kind === filters.kind) &&
		(!filters.province || listing.provinceCode === filters.province) &&
		(!filters.scope || listing.scope === filters.scope) &&
		(filters.minArea === null ||
			(listing.areaM2 !== null && listing.areaM2 >= filters.minArea))
	);
}
