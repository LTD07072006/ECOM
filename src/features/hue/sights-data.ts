/**
 * Huế destination sights for the /hue fieldwork panel.
 *
 * Every record pairs one published map anchor with one Wikimedia Commons
 * photograph whose licence was read from the file's `imageinfo` metadata and
 * whose subject was checked by opening the downloaded file. Coordinates are
 * the OSM object's point, not a surveyed entrance: the marker is a label.
 *
 * Twenty records: fifteen whose photograph ships in `public/hue/sights/` and
 * five bonus landmarks whose photograph ships in `public/hue/media/` (their id
 * is that shelf's key). Twelve are anchored in the published `pois.geojson`
 * snapshot (03/12/2026). Kỳ Đài, Lăng Tự Đức, Lăng Minh Mạng, Cung An Định,
 * Điện Hòn Chén, Lăng Đồng Khánh, Ga Huế and Đồi Vọng Cảnh have no POI in that
 * snapshot, so their OSM coordinates live here and are marked `inPois: false`
 * rather than being mixed into the analysis layers.
 */

import type { Locale } from "../../lib/i18n/locale";
import { mediaPhoto } from "./media";
import type { Data, Selection } from "./model";
import { featureProperties } from "./workspace-data";

export type SightKind =
	| "gate"
	| "flag-tower"
	| "pass"
	| "pagoda"
	| "bridge"
	| "palace"
	| "museum"
	| "tomb"
	| "market"
	| "church"
	| "station"
	| "hill"
	| "lagoon"
	| "school";

export type SightSource = {
	label: Record<Locale, string>;
	url: string;
};

/** A claim and the index of the source in the same record's `sources`. */
export type SightFact = {
	vi: string;
	en: string;
	source: number;
};

export type SightPhoto = {
	/** Path under public/, served as a static file; no runtime remote request. */
	file: string;
	commons: string;
	page: string;
	author: string;
	license: string;
	licenseUrl: string;
	/** Encoded pixels; also the intrinsic size of the <img>. */
	width: number;
	height: number;
	bytes: number;
	sha256: string;
	subject: Record<Locale, string>;
	change: Record<Locale, string>;
};

export type Sight = {
	id: string;
	name: Record<Locale, string>;
	kind: SightKind;
	/** Ward code from the published wards layer, point-in-polygon checked. */
	ward: string;
	lon: number;
	lat: number;
	anchor: { osm: string; inPois: boolean };
	photo: SightPhoto;
	facts: readonly SightFact[];
	sources: readonly SightSource[];
};

/** QA-04: a card is drawn at 272–380 CSS px, so 640 px is its 2× card size. */
const DOWNSCALED = {
	vi: "Thu nhỏ còn 640 px chiều rộng và chuyển sang WebP (q60).",
	en: "Downscaled to 640 px wide and converted to WebP (q60).",
};

const sources = {
	unesco: {
		label: {
			vi: "UNESCO 678 · Quần thể di tích Cố đô Huế",
			en: "UNESCO 678 · Complex of Hué Monuments",
		},
		url: "https://whc.unesco.org/en/list/678/",
	},
	citadel: {
		label: {
			vi: "Trung tâm Bảo tồn Di tích Cố đô Huế · Kinh thành",
			en: "Hue Monuments Conservation Centre · Citadel",
		},
		url: "https://hueworldheritage.org.vn/Di-san/Chi-tiet/tid/Di-tich-lich-su-va-kien-truc-nghe-thuat-Quan-the-kien-truc-Co-do-Hue/pid/44B59D2F-3609-4744-9D05-AE7000AD7324/cid/AA5F67C2-26B2-4A9A-B20E-AE660086FE66",
	},
	ngoMonTourism: {
		label: {
			vi: "Cổng thông tin Du lịch Việt Nam · Ngọ Môn",
			en: "Vietnam Tourism · Ngọ Môn gate",
		},
		url: "https://vietnamtourism.vn/index.php/tourism/items/447/8",
	},
	thaiHoaTourism: {
		label: {
			vi: "Cổng thông tin Du lịch Việt Nam · Điện Thái Hòa",
			en: "Vietnam Tourism · Thái Hòa palace",
		},
		url: "https://vietnamtourism.vn/index.php/tourism/items/448",
	},
	thaiHoaRestoration: {
		label: {
			vi: "Bộ VHTTDL · khởi công tu bổ Điện Thái Hòa 2021",
			en: "Ministry of Culture · 2021 restoration groundbreaking",
		},
		url: "https://bvhttdl.gov.vn/khoi-cong-du-an-bao-ton-tu-bo-tong-the-di-tich-dien-thai-hoa-thuoc-dai-noi-hue-20211123200045195.htm",
	},
	haiVanPortal: {
		label: {
			vi: "Cổng thông tin Đà Nẵng · Di tích quốc gia Hải Vân Quan",
			en: "Da Nang portal · Hải Vân Quan national monument",
		},
		url: "https://danang.gov.vn/vi/w/di-tich-quoc-gia-hai-van-quan",
	},
	dongBaPhoto: {
		label: {
			vi: "Wikimedia Commons · ảnh bảng hiệu chợ, 7/2024",
			en: "Wikimedia Commons · market sign photo, July 2024",
		},
		url: "https://commons.wikimedia.org/wiki/File:Dong_Ba_Market_(Hue)_-_Chợ_Đông_Ba_Huế_(July_2024)_-_img_02.jpg",
	},
} as const;

const osm = (object: string): SightSource => ({
	label: {
		vi: `OpenStreetMap · ${object}`,
		en: `OpenStreetMap · ${object}`,
	},
	url: `https://www.openstreetmap.org/${object}`,
});

/** The Commons file page the credit already links, usable as a cited source. */
function commonsSource(photo: SightPhoto): SightSource {
	const title = photo.commons.replace(/^File:/, "");
	return {
		label: {
			vi: `Wikimedia Commons · ${title}`,
			en: `Wikimedia Commons · ${title}`,
		},
		url: photo.page,
	};
}

/**
 * The five bonus landmarks ship on the `/hue/media` shelf and their record id
 * is that shelf's key. Reading the same credit row the cards read keeps one
 * authority for author, licence, pixel size and the recorded change.
 */
function landmarkPhoto(key: string): SightPhoto {
	const photo = mediaPhoto(key);
	if (!photo) throw new Error(`/hue/media/credits.json has no ${key}.webp`);
	return photo;
}

const huyenKhongPhoto = landmarkPhoto("huyen-khong-son-thuong");
const phuCamPhoto = landmarkPhoto("phu-cam");
const gaHuePhoto = landmarkPhoto("ga-hue");
const doiVongCanhPhoto = landmarkPhoto("doi-vong-canh");
const phaTamGiangPhoto = landmarkPhoto("pha-tam-giang");

/** Four destination cards added later; each ships on the `/hue/sights` shelf. */
const minhMangPhoto: SightPhoto = {
	file: "/hue/sights/lang-minh-mang.webp",
	commons: "File:Lăng Minh Mạng - Minh Lâu (2024) - img 02.jpg",
	page: "https://commons.wikimedia.org/wiki/File:Lăng_Minh_Mạng_-_Minh_Lâu_(2024)_-_img_02.jpg",
	author: "Chainwit.",
	license: "CC BY 4.0",
	licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
	width: 640,
	height: 480,
	bytes: 61974,
	sha256: "6c5b9bc4f4b0ce52d9dc85a1a049b5f2e3c31f9317c24e4ea65c9ae87151c90e",
	subject: {
		vi: "Minh Lâu trong khu lăng Minh Mạng, nhìn qua hồ và cầu đá dẫn tới lầu.",
		en: "Minh Lâu in the Minh Mạng tomb grounds, seen across the pond and the stone bridge that leads to the pavilion.",
	},
	change: DOWNSCALED,
};

const anDinhPhoto: SightPhoto = {
	file: "/hue/sights/cung-an-dinh.webp",
	commons:
		"File:An Dinh Palace - Cung An Định (2024) - front facade - img 04.jpg",
	page: "https://commons.wikimedia.org/wiki/File:An_Dinh_Palace_-_Cung_An_Định_(2024)_-_front_facade_-_img_04.jpg",
	author: "Chainwit.",
	license: "CC BY 4.0",
	licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
	width: 640,
	height: 480,
	bytes: 65754,
	sha256: "cc509c46c85c30b303b5651f789a5530b991ac48f9a3f971a306352a7f5a5000",
	subject: {
		vi: "Mặt tiền cung An Định nhìn từ sân, mặt dựng màu vàng kiểu Pháp thuộc địa.",
		en: "Front facade of An Định Palace from the courtyard, its yellow French-colonial elevation.",
	},
	change: DOWNSCALED,
};

const honChenPhoto: SightPhoto = {
	file: "/hue/sights/dien-hon-chen.webp",
	commons: "File:Điện Hòn Chén1.jpg",
	page: "https://commons.wikimedia.org/wiki/File:Điện_Hòn_Chén1.jpg",
	author: "Lưu Ly",
	license: "Public domain (PD-self)",
	licenseUrl: "https://commons.wikimedia.org/wiki/Template:PD-self",
	width: 640,
	height: 426,
	bytes: 53208,
	sha256: "a057cc0192650cc2c92b2839cca5a356d9b964729b0f7a87a822b28f44b67661",
	subject: {
		vi: "Chính điện Hòn Chén với hai chậu cảnh trước cửa, nhìn từ sân.",
		en: "The main hall at Hòn Chén with two potted plants by the doors, seen from the courtyard.",
	},
	change: DOWNSCALED,
};

const dongKhanhPhoto: SightPhoto = {
	file: "/hue/sights/lang-dong-khanh.webp",
	commons:
		"File:Mausoleum of Emperor Dong Khanh (Hue) - Lăng Đồng Khánh (2024 July) - img 06.jpg",
	page: "https://commons.wikimedia.org/wiki/File:Mausoleum_of_Emperor_Dong_Khanh_(Hue)_-_Lăng_Đồng_Khánh_(2024_July)_-_img_06.jpg",
	author: "Chainwit.",
	license: "CC BY 4.0",
	licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
	width: 640,
	height: 480,
	bytes: 45156,
	sha256: "d8301a859f4adf1dae5aff4b25b7527326245d14e6a4f9becfb6ec827d447549",
	subject: {
		vi: "Sân trước và toà nhà chính trong khu lăng Đồng Khánh, lư hương đồng ở giữa sân.",
		en: "The forecourt and main building of the Đồng Khánh tomb grounds, with a bronze incense burner in the middle.",
	},
	change: DOWNSCALED,
};

export const sights: readonly Sight[] = [
	{
		id: "ngo-mon",
		name: { vi: "Ngọ Môn", en: "Ngọ Môn gate" },
		kind: "gate",
		ward: "19753",
		lon: 107.5790797,
		lat: 16.4676837,
		anchor: { osm: "way/172657562", inPois: true },
		photo: {
			file: "/hue/sights/ngo-mon.webp",
			commons:
				"File:Huế (2024) - Meridian Gate - Ngọ Môn (Hoàng thành Huế) - img 01.jpg",
			page: "https://commons.wikimedia.org/wiki/File:Huế_(2024)_-_Meridian_Gate_-_Ngọ_Môn_(Hoàng_thành_Huế)_-_img_01.jpg",
			author: "Chainwit.",
			license: "CC BY 4.0",
			licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
			width: 640,
			height: 480,
			bytes: 53410,
			sha256:
				"65bf0dbd37d8828e120c16d424b727cc629be01dd3822d65a6f5c350ec6938d7",
			subject: {
				vi: "Cổng Ngọ Môn nhìn từ sân trước, ảnh chụp năm 2024.",
				en: "Ngọ Môn gate seen from the forecourt, photographed in 2024.",
			},
			change: DOWNSCALED,
		},
		facts: [
			{
				vi: "Xây năm 1833, triều Minh Mạng.",
				en: "Built in 1833, under Minh Mạng.",
				source: 1,
			},
			{
				vi: "Là cổng chính ở mặt nam Hoàng thành, trong dải phòng thủ ngoài cùng của Kinh thành.",
				en: "The main gate on the south side of the Imperial City, in the outermost defence band of the Citadel.",
				source: 2,
			},
			{
				vi: "Thuộc khu vực Kinh thành mà UNESCO ghi danh năm 1993 theo tiêu chí (iv).",
				en: "Part of the Citadel area inscribed by UNESCO in 1993 under criterion (iv).",
				source: 3,
			},
		],
		sources: [
			osm("way/172657562"),
			sources.ngoMonTourism,
			sources.citadel,
			sources.unesco,
		],
	},
	{
		id: "ky-dai",
		name: { vi: "Kỳ Đài", en: "Kỳ Đài flag tower" },
		kind: "flag-tower",
		ward: "19753",
		lon: 107.580276,
		lat: 16.466352,
		anchor: { osm: "way/218427614", inPois: false },
		photo: {
			file: "/hue/sights/ky-dai.webp",
			commons: "File:Vietnam, Hue, Citadel, Flag Tower of Huế.jpg",
			page: "https://commons.wikimedia.org/wiki/File:Vietnam,_Hue,_Citadel,_Flag_Tower_of_Huế.jpg",
			author: "Vyacheslav Argenberg",
			license: "CC BY 4.0",
			licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
			width: 640,
			height: 426,
			bytes: 17934,
			sha256:
				"906811b55df61960bffb44996fa07af642a0b1b931e79a431ba6e9f711623ebd",
			subject: {
				vi: "Bệ Kỳ Đài; Ngọ Môn ở bên phải khung hình.",
				en: "The Kỳ Đài base, with Ngọ Môn at the right of the frame.",
			},
			change: DOWNSCALED,
		},
		facts: [
			{
				vi: "Lớp POI đã phát hành không có điểm này; toạ độ lấy từ đối tượng OSM của Kỳ Đài.",
				en: "The published POI layer has no such point; the coordinates come from the OSM object for Kỳ Đài.",
				source: 0,
			},
			{
				vi: "Kinh thành Huế khởi công năm 1805, hoàn thành năm 1832, có 10 cửa chính cùng hệ thống vọng canh và hào nước.",
				en: "The Huế Citadel broke ground in 1805 and was completed in 1832, with 10 main gates plus a watch-post system and water moat.",
				source: 1,
			},
			{
				vi: "Quần thể di tích Cố đô Huế được UNESCO ghi danh năm 1993 theo tiêu chí (iv).",
				en: "The Complex of Hué Monuments was inscribed by UNESCO in 1993 under criterion (iv).",
				source: 2,
			},
		],
		sources: [osm("way/218427614"), sources.citadel, sources.unesco],
	},
	{
		id: "hai-van-quan",
		name: { vi: "Hải Vân Quan", en: "Hải Vân Quan pass gate" },
		kind: "pass",
		ward: "20137",
		lon: 108.13129,
		lat: 16.1877471,
		anchor: { osm: "way/466418347", inPois: true },
		photo: {
			file: "/hue/sights/hai-van-quan.webp",
			commons:
				"File:Fortress on top of the Hai Van Pass - Hải Vân Quan (2024) - img 08.jpg",
			page: "https://commons.wikimedia.org/wiki/File:Fortress_on_top_of_the_Hai_Van_Pass_-_Hải_Vân_Quan_(2024)_-_img_08.jpg",
			author: "Chainwit.",
			license: "CC BY 4.0",
			licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
			width: 640,
			height: 854,
			bytes: 67002,
			sha256:
				"12f04542fde5a0db0ff8c57f31c08d50fda03a8127417fa2a23aad0848b12e63",
			subject: {
				vi: "Tường đá và lối đi trên thành, ảnh chụp năm 2024.",
				en: "Stone wall and the walkway on top of the fort, photographed in 2024.",
			},
			change: DOWNSCALED,
		},
		facts: [
			{
				vi: "Di tích quốc gia ở độ cao 490 m, trên địa phận phường Hải Vân (Đà Nẵng) và xã Chân Mây - Lăng Cô (Huế).",
				en: "A national monument at 490 m, on the territory of Hải Vân ward (Da Nang) and Chân Mây - Lăng Cô commune (Huế).",
				source: 1,
			},
			{
				vi: "Điểm OSM nằm trong xã Chân Mây - Lăng Cô theo địa giới 2025; đây là một điểm trên tuyến, không phải diện tích của di tích.",
				en: "The OSM point falls in Chân Mây - Lăng Cô commune under the 2025 boundaries; it marks one point on the route, not the monument's area.",
				source: 0,
			},
			{
				vi: "Không đọc điểm này thành khẳng định di tích thuộc trọn địa phận Huế: công trình nằm trên địa phận cả hai địa phương.",
				en: "Do not read this point as the monument belonging wholly to Huế: the work straddles both localities.",
				source: 1,
			},
		],
		sources: [osm("way/466418347"), sources.haiVanPortal],
	},
	{
		id: "thien-mu",
		name: { vi: "Chùa Thiên Mụ", en: "Thiên Mụ pagoda" },
		kind: "pagoda",
		ward: "19774",
		lon: 107.5445808,
		lat: 16.4537195,
		anchor: { osm: "way/205794912", inPois: true },
		photo: {
			file: "/hue/sights/thien-mu.webp",
			commons: "File:Tháp Phước Duyên.jpg",
			page: "https://commons.wikimedia.org/wiki/File:Tháp_Phước_Duyên.jpg",
			author: "Bùi Thụy Đào Nguyên",
			license: "CC BY-SA 3.0",
			licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
			width: 640,
			height: 480,
			bytes: 66792,
			sha256:
				"a66cded9751cba910d8e117fc8c071bbd9a6b9a12f3167f6ed07c73801f1a299",
			subject: {
				vi: "Tháp Phước Duyên trước cổng chùa, nhìn qua rừng thông.",
				en: "The Phước Duyên pagoda tower in front of the temple entrance, seen through pine trees.",
			},
			change: DOWNSCALED,
		},
		facts: [
			{
				vi: "UNESCO nêu Chùa Thiên Mụ (Celestial Lady Pagoda) trong hồ sơ Quần thể di tích Cố đô Huế như một di tích ngoài Kinh thành.",
				en: "UNESCO names Chua Thien Mu (Celestial Lady Pagoda) in the Complex of Hué Monuments dossier as a monument outside the Citadel.",
				source: 1,
			},
			{
				vi: "Quần thể được ghi danh năm 1993, tiêu chí (iv); Huế là trung tâm chính trị, văn hoá và tôn giáo của triều Nguyễn từ 1802 đến 1945.",
				en: "The complex was inscribed in 1993 under criterion (iv); Huế was the political, cultural and religious centre of the Nguyễn dynasty from 1802 to 1945.",
				source: 1,
			},
		],
		sources: [osm("way/205794912"), sources.unesco],
	},
	{
		id: "truong-tien",
		name: { vi: "Cầu Trường Tiền", en: "Trường Tiền bridge" },
		kind: "bridge",
		ward: "19753",
		lon: 107.5887855,
		lat: 16.4689507,
		anchor: { osm: "way/1431129413", inPois: true },
		photo: {
			file: "/hue/sights/truong-tien.webp",
			commons: "File:Cau Trang tien ve dem.jpg",
			page: "https://commons.wikimedia.org/wiki/File:Cau_Trang_tien_ve_dem.jpg",
			author: "Lưu Ly",
			license: "Public domain (PD-self)",
			licenseUrl: "https://commons.wikimedia.org/wiki/Template:PD-self",
			width: 640,
			height: 426,
			bytes: 20580,
			sha256:
				"b27c8914309f1274a8b6e86ae41c4f42710b7acb50e0407f761d919b8da790d7",
			subject: {
				vi: "Cầu nhìn từ bờ sông về đêm; kết cấu thép nhiều nhịp.",
				en: "The bridge seen from the river bank at night; multi-span steel structure.",
			},
			change: DOWNSCALED,
		},
		facts: [
			{
				vi: "Lớp POI có cả một điểm attraction và một tuyến bridge cùng tên; mục này neo vào tuyến way/1431129413.",
				en: "The POI layer holds both an attraction point and a bridge line of the same name; this record anchors on the way/1431129413 line.",
				source: 0,
			},
			{
				vi: "Sông Hương chảy qua Kinh thành, Hoàng thành, Tử Cấm Thành và khu nội thành theo mô tả của UNESCO.",
				en: "The Perfume River runs through the Capital City, the Imperial City, the Forbidden Purple City and the Inner City, as UNESCO describes it.",
				source: 1,
			},
		],
		sources: [osm("way/1431129413"), sources.unesco],
	},
	{
		id: "dien-thai-hoa",
		name: { vi: "Điện Thái Hòa", en: "Thái Hòa palace" },
		kind: "palace",
		ward: "19753",
		lon: 107.5783867,
		lat: 16.4687445,
		anchor: { osm: "way/531031566", inPois: true },
		photo: {
			file: "/hue/sights/dien-thai-hoa.webp",
			commons: "File:Dien Thai Hoa.jpg",
			page: "https://commons.wikimedia.org/wiki/File:Dien_Thai_Hoa.jpg",
			author: "Lưu Ly",
			license: "Public domain (PD-self)",
			licenseUrl: "https://commons.wikimedia.org/wiki/Template:PD-self",
			width: 640,
			height: 426,
			bytes: 44132,
			sha256:
				"b8826804aeeab6d6a2d1560e110fa4ce1704786be563510977ff1b618612ebf0",
			subject: {
				vi: "Điện Thái Hòa nhìn qua bình phong và hồ nước trước điện.",
				en: "Thái Hòa palace seen past the ornamental screen and the pond in front of it.",
			},
			change: DOWNSCALED,
		},
		facts: [
			{
				vi: "Mốc 1805 và mốc 1833 theo Cổng thông tin Du lịch Việt Nam.",
				en: "Milestones of 1805 and 1833, per Vietnam Tourism.",
				source: 1,
			},
			{
				vi: "Khởi công tu bổ năm 2021; nguồn không nêu ngày hoàn thành hay mức mở cửa hiện tại.",
				en: "Restoration broke ground in 2021; the source states no completion date or current access.",
				source: 2,
			},
			{
				vi: "Thuộc khu vực Kinh thành mà UNESCO ghi danh năm 1993 theo tiêu chí (iv).",
				en: "Part of the Citadel area inscribed by UNESCO in 1993 under criterion (iv).",
				source: 3,
			},
		],
		sources: [
			osm("way/531031566"),
			sources.thaiHoaTourism,
			sources.thaiHoaRestoration,
			sources.unesco,
		],
	},
	{
		id: "bao-tang-co-vat",
		name: {
			vi: "Bảo tàng Cổ vật Cung đình Huế",
			en: "Museum of Royal Antiquities",
		},
		kind: "museum",
		ward: "19753",
		lon: 107.5819424,
		lat: 16.471309,
		anchor: { osm: "way/695810710", inPois: true },
		photo: {
			file: "/hue/sights/bao-tang-co-vat.webp",
			commons: "File:Bảo tàng Cổ vật Cung đình Huế (15245479432).jpg",
			page: "https://commons.wikimedia.org/wiki/File:Bảo_tàng_Cổ_vật_Cung_đình_Huế_(15245479432).jpg",
			author: "Gin The Wanderer",
			license: "CC BY 2.0",
			licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
			width: 640,
			height: 426,
			bytes: 46818,
			sha256:
				"22c55a77fd07aa8a56c330aedc35a2faf7c7355c1fa8b9e18e72ce553991afc8",
			subject: {
				vi: "Toà nhà bảo tàng, mái ngói; sân trước có súng thần công.",
				en: "The museum building with its tiled roof; cannon on the forecourt.",
			},
			change: DOWNSCALED,
		},
		facts: [
			{
				vi: "OSM ghi điểm là museum với tên Bảo tàng Cổ vật Cung đình Huế.",
				en: "OSM tags the point as a museum named Bảo tàng Cổ vật Cung đình Huế.",
				source: 0,
			},
			{
				vi: "UNESCO mô tả trong Kinh thành có các chức năng hành chính và quân sự, nơi ở của vua, Hoàng thành và Tử Cấm Thành.",
				en: "UNESCO describes the Citadel as holding administrative and military functions, the royal residence, the Imperial City and the Forbidden Purple City.",
				source: 1,
			},
		],
		sources: [osm("way/695810710"), sources.unesco],
	},
	{
		id: "tu-hieu",
		name: { vi: "Chùa Từ Hiếu", en: "Từ Hiếu pagoda" },
		kind: "pagoda",
		ward: "19813",
		lon: 107.5721507,
		lat: 16.4390272,
		anchor: { osm: "way/1174326145", inPois: true },
		photo: {
			file: "/hue/sights/tu-hieu.webp",
			commons: "File:Tu Hieu Pagoda.jpg",
			page: "https://commons.wikimedia.org/wiki/File:Tu_Hieu_Pagoda.jpg",
			author: "Lưu Ly",
			license: "Public domain (PD-self)",
			licenseUrl: "https://commons.wikimedia.org/wiki/Template:PD-self",
			width: 640,
			height: 420,
			bytes: 67064,
			sha256:
				"4ede1328b349cf1b3da9830aca76866f0c6fa0d05807c668d286844483349590",
			subject: {
				vi: "Chính điện chùa, sân gạch và cây cảnh; người tải mô tả là Tu Hieu Pagoda, Huế.",
				en: "The temple's main hall, brick yard and potted plants; the uploader describes it as Tu Hieu Pagoda, Huế.",
			},
			change: DOWNSCALED,
		},
		facts: [
			{
				vi: "OSM có hai đối tượng cùng tên: place_of_worship (way/519775822) và monastery (way/1174326145); mục này neo vào đối tượng monastery.",
				en: "OSM holds two objects of the same name: place_of_worship (way/519775822) and monastery (way/1174326145); this record anchors on the monastery.",
				source: 0,
			},
			{
				vi: "Chùa không được UNESCO nêu tên trong hồ sơ Quần thể di tích Cố đô Huế; hồ sơ chỉ nêu Chùa Thiên Mụ cùng các đàn, miếu và lăng.",
				en: "The pagoda is not named in the UNESCO dossier for the Complex of Hué Monuments; that dossier names Chùa Thiên Mụ along with the altars, temples and tombs.",
				source: 1,
			},
		],
		sources: [osm("way/1174326145"), sources.unesco],
	},
	{
		id: "lang-khai-dinh",
		name: { vi: "Lăng Khải Định", en: "Khải Định tomb" },
		kind: "tomb",
		ward: "19813",
		lon: 107.5902801,
		lat: 16.3989537,
		anchor: { osm: "node/6114438287", inPois: true },
		photo: {
			file: "/hue/sights/lang-khai-dinh.webp",
			commons: "File:Lăng Khải Định - NKS.jpg",
			page: "https://commons.wikimedia.org/wiki/File:Lăng_Khải_Định_-_NKS.jpg",
			author: "NKSTTSSHNVN",
			license: "CC BY-SA 4.0",
			licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
			width: 640,
			height: 426,
			bytes: 53740,
			sha256:
				"418034f8427de3b4573719c4026701375a37387f3bb38aaa38dfca273a2ca930",
			subject: {
				vi: "Bậc thềm đá và cổng lăng, ảnh chụp năm 2023.",
				en: "Stone steps and the tomb gateway, photographed in 2023.",
			},
			change: DOWNSCALED,
		},
		facts: [
			{
				vi: "OSM ghi nhận đây là tượng đài và điểm tham quan (Royal Tomb of Khai Dinh, Wikidata Q7818621).",
				en: "OSM records it as a monument and attraction (Royal Tomb of Khai Dinh, Wikidata Q7818621).",
				source: 0,
			},
			{
				vi: "UNESCO mô tả các lăng vua Nguyễn nằm dọc sông Hương, ở phía thượng nguồn Kinh thành.",
				en: "UNESCO describes the Nguyễn emperors' tombs as arranged along the Perfume River upstream of the Capital City.",
				source: 1,
			},
		],
		sources: [osm("node/6114438287"), sources.unesco],
	},
	{
		id: "lang-tu-duc",
		name: { vi: "Lăng Tự Đức", en: "Tự Đức tomb" },
		kind: "tomb",
		ward: "19813",
		lon: 107.5655159,
		lat: 16.4330399,
		anchor: { osm: "relation/18005954", inPois: false },
		photo: {
			file: "/hue/sights/lang-tu-duc.webp",
			commons: "File:Tu-Duc-Royal-Tomb.jpg",
			page: "https://commons.wikimedia.org/wiki/File:Tu-Duc-Royal-Tomb.jpg",
			author: "Barrysphere",
			license: "CC BY-SA 4.0",
			licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
			width: 640,
			height: 360,
			bytes: 36594,
			sha256:
				"89683e48cbeb68046eda773c55bb335daf7990f7697f48f3b926e84d1cd18031",
			subject: {
				vi: "Toà nhà trong khu lăng, ảnh chụp năm 2019.",
				en: "A building inside the tomb grounds, photographed in 2019.",
			},
			change: DOWNSCALED,
		},
		facts: [
			{
				vi: "Lớp POI đã phát hành không có lăng này; toạ độ là tâm đối tượng hình vùng relation/18005954 trong OSM, không phải cổng vào.",
				en: "The published POI layer has no such tomb; the coordinates are the centre of the OSM area relation/18005954, not an entrance.",
				source: 0,
			},
			{
				vi: "OSM ghi nhận đây là khu lăng mộ với tên Lăng Tự Đức (Tomb of Tu Duc).",
				en: "OSM records it as a tomb named Lăng Tự Đức (Tomb of Tu Duc).",
				source: 0,
			},
			{
				vi: "UNESCO mô tả các lăng vua Nguyễn nằm dọc sông Hương, ở phía thượng nguồn Kinh thành.",
				en: "UNESCO describes the Nguyễn emperors' tombs as arranged along the Perfume River upstream of the Capital City.",
				source: 1,
			},
		],
		sources: [osm("relation/18005954"), sources.unesco],
	},
	{
		id: "cho-dong-ba",
		name: { vi: "Chợ Đông Ba", en: "Đông Ba market" },
		kind: "market",
		ward: "19753",
		lon: 107.5886452,
		lat: 16.4724473,
		anchor: { osm: "way/161714451", inPois: true },
		photo: {
			file: "/hue/sights/cho-dong-ba.webp",
			commons:
				"File:Dong Ba Market (Hue) - Chợ Đông Ba Huế (July 2024) - img 02.jpg",
			page: "https://commons.wikimedia.org/wiki/File:Dong_Ba_Market_(Hue)_-_Chợ_Đông_Ba_Huế_(July_2024)_-_img_02.jpg",
			author: "Chainwit.",
			license: "CC BY 4.0",
			licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
			width: 640,
			height: 480,
			bytes: 61408,
			sha256:
				"9a08db7bdb0c173811c9913060b99ec238e9bf0fec4c0d56d8227701e995453a",
			subject: {
				vi: "Cổng chợ với bảng hiệu kỷ niệm 125 năm, ảnh chụp 7/2024.",
				en: "The market entrance with the 125-year anniversary sign, photographed in July 2024.",
			},
			change: DOWNSCALED,
		},
		facts: [
			{
				vi: "Bảng hiệu tại cổng chợ trong ảnh ghi “Chào mừng kỷ niệm 125 năm xây dựng và phát triển chợ Đông Ba (23/8/1899 – 23/8/2024)”.",
				en: "The sign at the entrance in the photograph reads “Chào mừng kỷ niệm 125 năm xây dựng và phát triển chợ Đông Ba (23/8/1899 – 23/8/2024)”.",
				source: 1,
			},
			{
				vi: "Lớp POI đã phát hành có điểm way/161714451 đại diện cho vùng chợ, không phải cổng hay lối vào.",
				en: "The published POI layer holds way/161714451 as a representative point inside the market area, not at a gate or entrance.",
				source: 0,
			},
		],
		sources: [osm("way/161714451"), sources.dongBaPhoto],
	},
	{
		id: "huyen-khong-son-thuong",
		name: {
			vi: "Chùa Huyền Không Sơn Thượng",
			en: "Huyền Không Sơn Thượng pagoda",
		},
		kind: "pagoda",
		ward: "19774",
		lon: 107.4938092,
		lat: 16.4508253,
		anchor: { osm: "node/5614454822", inPois: true },
		photo: huyenKhongPhoto,
		facts: [
			{
				vi: "OSM ghi node/5614454822 là nơi thờ tự Phật giáo mang tên tiếng Việt “Chùa Huyền Không Sơn Thượng”.",
				en: "OSM records node/5614454822 as a Buddhist place of worship named “Chùa Huyền Không Sơn Thượng”.",
				source: 0,
			},
			{
				vi: "Lớp POI đã phát hành giữ tên La-tinh “Huyen Khong Son Thuong Pagoda”; thẻ này hiện tên tiếng Việt, tên gốc ở lại đây.",
				en: "The published POI layer keeps the romanised name “Huyen Khong Son Thuong Pagoda”; the card shows the Vietnamese name and the source name stays here.",
				source: 0,
			},
			{
				vi: "Còn một điểm trùng tên node/5621121121 (tên tiếng Anh “Huyen Khong Son Thuong - Theravada Pagoda”); mục này chỉ neo vào node/5614454822.",
				en: "A same-named node/5621121121 (“Huyen Khong Son Thuong - Theravada Pagoda”) also exists; this record anchors on node/5614454822 only.",
				source: 0,
			},
			{
				vi: "Không phải Chùa Huyền Không Sơn Hạ ở 3 Lê Quý Đôn, Phường Thuận Hóa (way/632173201) — một ngôi chùa khác cùng tên trong phố.",
				en: "Not the Chùa Huyền Không Sơn Hạ at 3 Lê Quý Đôn, Thuận Hóa ward (way/632173201), a different same-named pagoda in town.",
				source: 1,
			},
			{
				vi: "Ảnh chụp chính điện nhìn từ sân vườn bonsai; tác giả Lê Thy, giấy phép CC BY 3.0.",
				en: "The photograph shows the main hall from the bonsai garden; Lê Thy, CC BY 3.0.",
				source: 2,
			},
		],
		sources: [
			osm("node/5614454822"),
			osm("way/632173201"),
			commonsSource(huyenKhongPhoto),
		],
	},
	{
		id: "phu-cam",
		name: {
			vi: "Nhà thờ Phủ Cam",
			en: "Phủ Cam Cathedral",
		},
		kind: "church",
		ward: "19789",
		lon: 107.5877342,
		lat: 16.4526467,
		anchor: { osm: "way/118792054", inPois: true },
		photo: phuCamPhoto,
		facts: [
			{
				vi: "OSM ghi way/118792054 là nhà thờ Công giáo mang tên “Nhà Thờ Phủ Cam” (tên tiếng Anh “Immaculate Heart of Mary Cathedral”), địa chỉ 1 Đoàn Hữu Trưng.",
				en: "OSM records way/118792054 as a Roman Catholic cathedral named “Nhà Thờ Phủ Cam” (“Immaculate Heart of Mary Cathedral”), at 1 Đoàn Hữu Trưng.",
				source: 0,
			},
			{
				vi: "Không phải Nhà thờ Dòng Chúa Cứu Thế Huế ở 142 Nguyễn Khuyến (way/1172894102), một nhà thờ Công giáo khác trong thành phố.",
				en: "Not the Redemptorist Church of Huế at 142 Nguyễn Khuyến (way/1172894102), a different Catholic church in the city.",
				source: 1,
			},
			{
				vi: "Ảnh chụp mặt tiền hai tháp chuông năm 2024; tác giả Chainwit., giấy phép CC BY 4.0.",
				en: "The photograph shows the twin-towered façade in 2024; Chainwit., CC BY 4.0.",
				source: 2,
			},
		],
		sources: [
			osm("way/118792054"),
			osm("way/1172894102"),
			commonsSource(phuCamPhoto),
		],
	},
	{
		id: "ga-hue",
		name: { vi: "Ga Huế", en: "Huế Railway Station" },
		kind: "station",
		ward: "19789",
		lon: 107.5780522,
		lat: 16.4564476,
		anchor: { osm: "way/175063593", inPois: false },
		photo: gaHuePhoto,
		facts: [
			{
				vi: "OSM ghi way/175063593 là nhà ga mang tên “Ga Huế” (“Hue Railway Station”), kiến trúc thuộc địa Pháp.",
				en: "OSM records way/175063593 as a railway station named “Ga Huế” (“Hue Railway Station”) with French colonial architecture.",
				source: 0,
			},
			{
				vi: "Lớp POI đã phát hành không có ga này, nên mục chỉ nằm trong lớp khám phá, không vào lớp phân tích.",
				en: "The published POI layer has no such station, so this record stays in the discovery layer and never enters the analysis layers.",
				source: 0,
			},
			{
				vi: "Còn một điểm khác cùng tên node/14101154794 ở Phú Quốc; mục này không phải điểm đó.",
				en: "A different same-named point node/14101154794 sits on Phú Quốc; this record is not that point.",
				source: 1,
			},
			{
				vi: "Ảnh chụp mặt tiền màu hồng của ga năm 2010; tác giả CEphoto, Uwe Aranas, giấy phép CC BY-SA 3.0.",
				en: "The photograph shows the station's pink façade in 2010; CEphoto, Uwe Aranas, CC BY-SA 3.0.",
				source: 2,
			},
		],
		sources: [
			osm("way/175063593"),
			osm("node/14101154794"),
			commonsSource(gaHuePhoto),
		],
	},
	{
		id: "doi-vong-canh",
		name: { vi: "Đồi Vọng Cảnh", en: "Vọng Cảnh hill" },
		kind: "hill",
		ward: "19813",
		lon: 107.5639447,
		lat: 16.4283613,
		anchor: { osm: "way/1075018793", inPois: false },
		photo: doiVongCanhPhoto,
		facts: [
			{
				vi: "OSM ghi way/1075018793 là rừng và điểm tham quan du lịch mang tên “Đồi Vọng Cảnh”.",
				en: "OSM records way/1075018793 as forest land and a tourist attraction named “Đồi Vọng Cảnh”.",
				source: 0,
			},
			{
				vi: "Lớp POI đã phát hành không có đồi này, nên mục chỉ nằm trong lớp khám phá, không vào lớp phân tích.",
				en: "The published POI layer has no such hill, so this record stays in the discovery layer and never enters the analysis layers.",
				source: 0,
			},
			{
				vi: "Không phải khách sạn “Vọng cảnh” (node/4247558393), điểm duy nhất trong lớp POI mang tên gần giống.",
				en: "Not the “Vọng cảnh” hotel (node/4247558393), the only POI row whose name comes close.",
				source: 1,
			},
			{
				vi: "Ảnh chụp năm 1992; bản gốc chỉ rộng 500 px nên tệp giữ nguyên khổ đó thay vì phóng to; giấy phép CC0.",
				en: "The photograph dates from 1992; the original is only 500 px wide, so the file keeps that size rather than upscaling; licence CC0.",
				source: 2,
			},
		],
		sources: [
			osm("way/1075018793"),
			osm("node/4247558393"),
			commonsSource(doiVongCanhPhoto),
		],
	},
	{
		id: "pha-tam-giang",
		name: { vi: "Phá Tam Giang", en: "Tam Giang lagoon" },
		kind: "lagoon",
		ward: "19873",
		lon: 107.5600626,
		lat: 16.589672,
		anchor: { osm: "node/5285085021", inPois: true },
		photo: phaTamGiangPhoto,
		facts: [
			{
				vi: "OSM ghi node/5285085021 là điểm tham quan mang tên “Phá Tam Giang”; lớp POI xếp điểm vào Phường Phong Quảng.",
				en: "OSM records node/5285085021 as an attraction named “Phá Tam Giang”; the POI layer places the point in Phong Quảng ward.",
				source: 0,
			},
			{
				vi: "Điểm neo là một điểm trên đầm phá, không phải đường bao diện tích của đầm.",
				en: "The anchor is one point on the lagoon, not the outline of its area.",
				source: 0,
			},
			{
				vi: "Còn một điểm khác node/6181892185 (“Tam giang lagoon”, điểm ngắm cảnh) ở toạ độ khác; mục này neo vào node/5285085021.",
				en: "Another row node/6181892185 (“Tam giang lagoon”, viewpoint) sits at a different point; this record anchors on node/5285085021.",
				source: 1,
			},
			{
				vi: "Ảnh chụp từ máy bay trên đường bay Phú Bài – Nội Bài năm 2018; tác giả Christophe95, giấy phép CC BY-SA 4.0.",
				en: "The photograph was taken from a plane on the Phú Bài – Nội Bài route in 2018; Christophe95, CC BY-SA 4.0.",
				source: 2,
			},
		],
		sources: [
			osm("node/5285085021"),
			osm("node/6181892185"),
			commonsSource(phaTamGiangPhoto),
		],
	},
	{
		id: "lang-minh-mang",
		name: { vi: "Lăng Minh Mạng", en: "Minh Mạng tomb" },
		kind: "tomb",
		ward: "19774",
		lon: 107.5678268,
		lat: 16.3877909,
		anchor: { osm: "relation/18005955", inPois: false },
		photo: minhMangPhoto,
		facts: [
			{
				vi: "Lớp POI đã phát hành không có điểm nào cho lăng này; toạ độ là tâm vùng của đối tượng OSM relation/18005955 (khu lăng mộ).",
				en: "The published POI layer holds no point for this tomb; the coordinates are the centre of the OSM area relation/18005955 (mausoleum).",
				source: 0,
			},
			{
				vi: "OSM còn ghi tên khác là Hiếu Lăng, tên chữ Hán 孝陵 và tên tiếng Anh “Tomb of Minh Mang”; thẻ này dùng tên tiếng Việt và để tên gốc ở đây.",
				en: "OSM also records the alternative name Hiếu Lăng, Chinese name 孝陵 and English name “Tomb of Minh Mang”; this card uses the Vietnamese name and keeps the source names here.",
				source: 0,
			},
			{
				vi: "Ảnh chụp Minh Lâu nhìn qua hồ và cầu đá; trang tệp ghi “Minh Lâu Pavilion, Mausoleum of Minh Mang”, tác giả Chainwit., giấy phép CC BY 4.0, chụp 31/07/2024.",
				en: "The photograph shows Minh Lâu across the pond and stone bridge; the file page reads “Minh Lâu Pavilion, Mausoleum of Minh Mang”, Chainwit., CC BY 4.0, taken 31/07/2024.",
				source: 1,
			},
		],
		sources: [osm("relation/18005955"), commonsSource(minhMangPhoto)],
	},
	{
		id: "cung-an-dinh",
		name: { vi: "Cung An Định", en: "An Định Palace" },
		kind: "palace",
		ward: "19789",
		lon: 107.5983094,
		lat: 16.4566343,
		anchor: { osm: "way/1172897446", inPois: false },
		photo: anDinhPhoto,
		facts: [
			{
				vi: "Lớp POI đã phát hành không có cung này; toạ độ là tâm toà nhà way/1172897446, được OSM ghi nhận là cung điện theo kiến trúc thuộc địa Pháp.",
				en: "The published POI layer holds no row for this palace; the coordinates are the centre of the building way/1172897446, recorded in OSM as a French-colonial palace.",
				source: 0,
			},
			{
				vi: "OSM ghi địa chỉ 179 Phan Đình Phùng và liên kết Wikidata Q10751137, Wikipedia vi:Cung An Định.",
				en: "OSM records the address 179 Phan Đình Phùng and links Wikidata Q10751137, Wikipedia vi:Cung An Định.",
				source: 0,
			},
			{
				vi: "Một đối tượng trùng tên way/1172894104 là khuôn viên (có ghi nhận phí tham quan 50.000đ trên OSM); mục này chỉ neo vào toà nhà way/1172897446.",
				en: "A same-named object way/1172894104 represents the grounds (listing a 50,000 VND fee on OSM); this record anchors on the building way/1172897446 only.",
				source: 0,
			},
			{
				vi: "Ảnh chụp mặt tiền cung từ sân; tác giả Chainwit., giấy phép CC BY 4.0, chụp 31/07/2024.",
				en: "The photograph shows the palace's front facade from the courtyard; Chainwit., CC BY 4.0, taken 31/07/2024.",
				source: 1,
			},
		],
		sources: [osm("way/1172897446"), commonsSource(anDinhPhoto)],
	},
	{
		id: "dien-hon-chen",
		name: { vi: "Điện Hòn Chén", en: "Hòn Chén temple" },
		kind: "pagoda",
		ward: "19774",
		lon: 107.5629208,
		lat: 16.4219646,
		anchor: { osm: "way/1075014568", inPois: false },
		photo: honChenPhoto,
		facts: [
			{
				vi: "Lớp POI đã phát hành không có điện này; toạ độ là tâm toà nhà way/1075014568, được OSM ghi nhận là đền thờ mang tên Điện Hòn Chén (chưa có nhãn di tích lịch sử).",
				en: "The published POI layer holds no row for this temple; the coordinates are the centre of the building way/1075014568, recorded in OSM as a temple named Điện Hòn Chén without a historic tag.",
				source: 0,
			},
			{
				vi: "Điểm neo là toà nhà, không phải bến thuyền hay khu lễ hội; bến và lễ hội không có toạ độ trong dữ liệu này.",
				en: "The anchor is the building, not the landing or the festival grounds; neither has a coordinate in this dataset.",
				source: 0,
			},
			{
				vi: "Ảnh chụp chính điện, mô tả trên trang tệp là “Chính điện Hòn Chén”; tác giả Lưu Ly, giấy phép PD-self, ngày trên trang tệp 10/06/2008 là lúc tải lên.",
				en: "The photograph shows the main hall, described on the file page as “Chính điện Hòn Chén”; Lưu Ly, PD-self, and the 10/06/2008 date on the page is the upload time.",
				source: 1,
			},
		],
		sources: [osm("way/1075014568"), commonsSource(honChenPhoto)],
	},
	{
		id: "lang-dong-khanh",
		name: { vi: "Lăng Đồng Khánh", en: "Đồng Khánh tomb" },
		kind: "tomb",
		ward: "19813",
		lon: 107.5691683,
		lat: 16.4300647,
		anchor: { osm: "relation/17953191", inPois: false },
		photo: dongKhanhPhoto,
		facts: [
			{
				vi: "Lớp POI đã phát hành không có điểm nào cho lăng này; toạ độ là tâm vùng của đối tượng OSM relation/17953191 (khu lăng mộ).",
				en: "The published POI layer holds no point for this tomb; the coordinates are the centre of the OSM area relation/17953191 (mausoleum).",
				source: 0,
			},
			{
				vi: "OSM còn ghi tên khác là Tư Lăng, tên chữ Hán 思陵 và có thu phí; đây là thông tin từ OSM, không phải mức phí đã xác minh.",
				en: "OSM also records the alternative name Tư Lăng, Chinese name 思陵 and notes an entry fee; that comes from OSM and is not a verified charge.",
				source: 0,
			},
			{
				vi: "Ảnh chụp sân trước và toà nhà chính trong khu lăng; tác giả Chainwit., giấy phép CC BY 4.0, chụp 31/07/2024.",
				en: "The photograph shows the forecourt and main building inside the tomb grounds; Chainwit., CC BY 4.0, taken 31/07/2024.",
				source: 1,
			},
		],
		sources: [osm("relation/17953191"), commonsSource(dongKhanhPhoto)],
	},
	{
		id: "quoc-hoc-hue",
		name: {
			vi: "Trường THPT Chuyên Quốc Học – Huế",
			en: "Quốc Học – Huế High School",
		},
		kind: "school",
		ward: "19789",
		lon: 107.5838074,
		lat: 16.459535,
		anchor: { osm: "way/695775622", inPois: true },
		photo: {
			file: "/hue/sights/quoc-hoc-hue.webp",
			commons: "File:Quốc Học Huế.jpg",
			page: "https://commons.wikimedia.org/wiki/File:Quốc_Học_Huế.jpg",
			author: "Lưu Ly",
			license: "Public domain (PD-self)",
			licenseUrl: "https://commons.wikimedia.org/wiki/Template:PD-self",
			width: 640,
			height: 427,
			bytes: 67772,
			sha256:
				"0e7268dc26679f0196727c72cc749ff51927c37a6089f214769631aacdea5579",
			subject: {
				vi: "Cổng chính màu đỏ thắm của Trường THPT Chuyên Quốc Học – Huế bên đường Lê Lợi.",
				en: "The iconic crimson main gate of Quốc Học – Huế High School on Lê Lợi Street.",
			},
			change: {
				vi: "Thu nhỏ còn 640 px chiều rộng và chuyển sang WebP (q74).",
				en: "Downscaled to 640 px wide and converted to WebP (q74).",
			},
		},
		facts: [
			{
				vi: "Thành lập năm 1896 tại số 12 Lê Lợi (bờ Nam sông Hương), nổi bật với kiến trúc Pháp – Đông Dương sơn màu đỏ thắm và cổng vòm hai tầng mái.",
				en: "Founded in 1896 at 12 Lê Lợi Street on the south bank of the Perfume River, known for its crimson French-Indochinese buildings and two-tier arched gate.",
				source: 0,
			},
			{
				vi: "Toạ độ gắn với đối tượng trường học OSM way/695775622 (phường Thuận Hóa, mã 19789), mở cửa tham khảo theo khung giờ hành chính ghi trong OSM.",
				en: "Anchored to OSM school object way/695775622 (Thuận Hóa ward, code 19789), with opening hours taken from the published OSM snapshot.",
				source: 0,
			},
		],
		sources: [
			osm("way/695775622"),
			{
				label: {
					vi: "Wikimedia Commons · File:Quốc Học Huế.jpg",
					en: "Wikimedia Commons · File:Quốc Học Huế.jpg",
				},
				url: "https://commons.wikimedia.org/wiki/File:Qu%E1%BB%91c_H%E1%BB%8Dc_Hu%E1%BA%BF.jpg",
			},
		],
	},
];

/** Records whose map point comes from the published POI snapshot. */
export const poiAnchoredSights: readonly Sight[] = sights.filter(
	(sight) => sight.anchor.inPois,
);

export function sightById(id: string): Sight | null {
	for (const sight of sights)
		if (sight.id === id || sight.anchor.osm === id) return sight;
	return null;
}

/** The published POI feature, or a label point for a sight the layer lacks. */
export function sightFeature(sight: Sight, data: Data): GeoJSON.Feature | null {
	if (sight.anchor.inPois) {
		for (const feature of data.pois?.features ?? []) {
			if (featureProperties(feature).id === sight.anchor.osm) return feature;
		}
		return null;
	}
	return {
		type: "Feature",
		properties: {
			id: sight.id,
			discoveryOnly: true,
			sourceIds: [sight.anchor.osm],
			sourceDate: "2026-12-16",
			representative: true,
			verification: "representative",
			name: sight.name.vi,
			kind: "attraction",
			ward: sight.ward,
		},
		geometry: { type: "Point", coordinates: [sight.lon, sight.lat] },
	};
}

export function sightSelection(sight: Sight, data: Data): Selection | null {
	const feature = sightFeature(sight, data);
	return feature ? { dataset: "pois", feature } : null;
}

/** Only the discovery map includes these two extra anchors, never the scoring inputs. */
export const extraSights = sights
	.filter((s) => !s.anchor.inPois)
	.flatMap((s) => sightFeature(s, {}) ?? []);

/** Every sight the current data can locate, for one onShow call. */
export function allSightSelections(data: Data): Selection[] {
	const list: Selection[] = [];
	for (const sight of sights) {
		const selection = sightSelection(sight, data);
		if (selection) list.push(selection);
	}
	return list;
}

/** True when the map's current selection is this sight's point. */
export function isSightSelected(
	sight: Sight,
	selection: Selection | null,
): boolean {
	if (!selection || selection.dataset !== "pois") return false;
	const id = featureProperties(selection.feature).id;
	return id === sight.anchor.osm || id === sight.id;
}

export function sightWardName(sight: Sight, data: Data): string {
	for (const feature of data.wards?.features ?? []) {
		const props = featureProperties(feature);
		if ((props.code || props.id) === sight.ward && props.name)
			return props.name;
	}
	return sight.ward;
}

/** External directions; only the sight's own numbers reach the URL. */
export function directionsUrl(sight: Sight): string {
	const destination = `${sight.lat.toFixed(6)}%2C${sight.lon.toFixed(6)}`;
	return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
}

export const kindLabels: Record<SightKind, Record<Locale, string>> = {
	gate: { vi: "Cổng thành", en: "Citadel gate" },
	"flag-tower": { vi: "Đài cờ", en: "Flag tower" },
	pass: { vi: "Cửa ải", en: "Pass gate" },
	pagoda: { vi: "Chùa", en: "Pagoda" },
	bridge: { vi: "Cầu", en: "Bridge" },
	palace: { vi: "Điện", en: "Palace" },
	museum: { vi: "Bảo tàng", en: "Museum" },
	tomb: { vi: "Lăng", en: "Royal tomb" },
	market: { vi: "Chợ", en: "Market" },
	church: { vi: "Nhà thờ", en: "Church" },
	station: { vi: "Ga tàu", en: "Railway station" },
	hill: { vi: "Đồi", en: "Hill" },
	lagoon: { vi: "Đầm phá", en: "Lagoon" },
	school: { vi: "Trường học lịch sử", en: "Historic school" },
};
