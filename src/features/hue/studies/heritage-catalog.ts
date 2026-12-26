import { type Sight, sights } from "../sights-data";
import { normalizeText } from "../workspace-search";

function group(id: string, vi: string, en: string, ids: string[]) {
	return {
		id,
		name: { vi, en },
		sights: ids.map((key) => {
			const sight = sights.find((entry) => entry.id === key);
			if (!sight) throw new Error(`Unknown catalogue sight: ${key}`);
			return sight;
		}),
	};
}

const citadel = group("citadel", "Kinh thành", "Citadel", [
	"ngo-mon",
	"dien-thai-hoa",
	"ky-dai",
	"bao-tang-co-vat",
]);
const river = group(
	"river",
	"Sông Hương và phố Huế",
	"Perfume River and Huế streets",
	["truong-tien", "cho-dong-ba", "ga-hue", "cung-an-dinh", "quoc-hoc-hue"],
);

export const openingSights: readonly Sight[] = [
	...citadel.sights,
	...river.sights.slice(0, 2),
];
export const sightGroups = [
	citadel,
	river,
	group("temples", "Chùa, đền và nhà thờ", "Pagodas, temples and churches", [
		"thien-mu",
		"tu-hieu",
		"huyen-khong-son-thuong",
		"phu-cam",
		"dien-hon-chen",
	]),
	group("tombs", "Lăng tẩm", "Royal tombs", [
		"lang-tu-duc",
		"lang-khai-dinh",
		"lang-minh-mang",
		"lang-dong-khanh",
	]),
	group("landscape", "Cảnh quan", "Landscapes", [
		"doi-vong-canh",
		"pha-tam-giang",
		"hai-van-quan",
	]),
] as const;

export function searchSights(query: string): readonly Sight[] {
	const term = normalizeText(query);
	return sights.filter(({ name, id }) =>
		[id, name.vi, name.en].some((value) => normalizeText(value).includes(term)),
	);
}
