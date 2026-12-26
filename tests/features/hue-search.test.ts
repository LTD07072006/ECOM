import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueSearch } from "../../src/features/hue/HueSearch";
import type { QuickFilterId } from "../../src/features/hue/hue-quick-filters";
import type { Data, Layer, Selection } from "../../src/features/hue/model";
import { sights } from "../../src/features/hue/sights-data";
import {
	buildHueIndex,
	huePageSize,
	searchHue,
	shortAdminName,
} from "../../src/features/hue/workspace-search";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const ward = (code: string, name: string): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Polygon", coordinates: [] },
	properties: { id: code, name, code, population: 130_247, areaKm2: 10.38 },
});

// Two segments meeting at one node form one route; the pair below never touch,
// so "Kiệt 27 Ngự Bình" stays two routes in two wards.
const line = (
	id: string,
	name: string,
	from: [number, number],
	to: [number, number],
	wardCode: string,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "LineString", coordinates: [from, to] },
	properties: {
		id,
		name,
		kind: "residential",
		alley: false,
		wardMeters: { [wardCode]: 60 },
	},
});

const point = (
	id: string,
	name: string,
	kind: string,
	wardCode: string,
	options: { address?: string; coordinates?: [number, number] } = {},
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: {
		type: "Point",
		coordinates: options.coordinates ?? [107.5795, 16.4796],
	},
	properties: {
		id,
		name,
		kind,
		ward: wardCode,
		address: options.address ?? null,
	},
});

const data: Data = {
	city: collection([
		{
			type: "Feature",
			geometry: { type: "Polygon", coordinates: [] },
			properties: { id: "46", name: "Thành phố Huế" },
		},
	]),
	wards: collection([
		ward("19753", "Phường Phú Xuân"),
		ward("90001", "Xã A Lưới 1"),
	]),
	roads: collection([
		line("way/1", "Cầu Phú Xuân", [107.5, 16.4], [107.51, 16.4], "19753"),
		line("way/2", "Cầu Phú Xuân", [107.51, 16.4], [107.52, 16.4], "19753"),
		line("way/3", "Kiệt 27 Ngự Bình", [107.6, 16.5], [107.61, 16.5], "19753"),
		line("way/4", "Kiệt 27 Ngự Bình", [107.7, 16.6], [107.71, 16.6], "90001"),
		line("way/5", "", [107.8, 16.7], [107.81, 16.7], "19753"),
	]),
	pois: collection([
		point("node/1", "Cafe 116", "cafe", "19753"),
		point("node/2", "", "cafe", "19753"),
		point("node/3", "Cà phê 2N", "cafe", "19753"),
		point("node/4", "Nhà hàng Bốn Mùa", "restaurant", "19753"),
		point("node/5", "Cầu Phú Xuân", "bridge", "19753"),
	]),
	companies: collection([
		point("node/20", "Công ty TNHH Mỹ Hoàng", "trade", "19777", {
			address: "9 Đường số 3, Hương An, Huế",
			coordinates: [107.6, 16.47],
		}),
	]),
};

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const index = buildHueIndex(data, allVisible);

test("business search accepts both industry labels and the original code", () => {
	const sites = buildHueIndex(
		{
			companies: collection([
				point("overture/example", "Nam", "real_estate_service", "19777"),
			]),
		},
		allVisible,
	);
	for (const label of [
		"dich vu bat dong san",
		"Real estate service",
		"real_estate_service",
	])
		expect(searchHue(sites, label, { scope: "companies" }).total).toBe(1);
});

/** 45 cafés, none named, to page through the 30-row page size. */
const cafeIndex = buildHueIndex(
	{
		...data,
		pois: collection(
			Array.from({ length: 45 }, (_, position) =>
				point(`node/${100 + position}`, "", "cafe", "19753", {
					coordinates: [107.5 + position / 10_000, 16.4],
				}),
			),
		),
	},
	allVisible,
);

describe("shortAdminName", () => {
	test("drops the administrative prefix a searcher leaves out", () => {
		expect(shortAdminName("Phường Phú Xuân")).toBe("phu xuan");
		expect(shortAdminName("Xã A Lưới 1")).toBe("a luoi 1");
		expect(shortAdminName("Thành phố Huế")).toBe("hue");
		expect(shortAdminName("Cầu Phú Xuân")).toBe("cau phu xuan");
	});
});

describe("searchHue ranking", () => {
	test("browse a single point layer and search within it without changing map filters", () => {
		expect(
			searchHue(index, "", { scope: "companies" }).rows.map(
				(row) => row.entry.name,
			),
		).toEqual(["Công ty TNHH Mỹ Hoàng"]);
		expect(searchHue(index, "", { scope: "pois" }).total).toBe(5);
		expect(searchHue(index, "phu xuan", { scope: "pois" }).total).toBe(1);
		expect(searchHue(index, "phu xuan", { scope: "companies" }).total).toBe(0);
		expect(searchHue(index, "").total).toBe(0);
	});
	test("puts the ward first by matching its name without the prefix", () => {
		const page = searchHue(index, "phu xuan");
		expect(page.total).toBeGreaterThan(1);
		expect(page.rows[0].entry.name).toBe("Phường Phú Xuân");
		expect(page.rows[0].match).toBe("name");
		// The bridge route and the bridge point still answer, after the ward.
		const roles = page.rows.map((row) => row.entry.role);
		expect(roles[0]).toBe("wards");
		expect(roles).toContain("roads");
		expect(roles).toContain("pois");
	});

	test("keeps the ward first when the prefix is typed", () => {
		const page = searchHue(index, "phuong phu xuan");
		expect(page.rows[0].entry.name).toBe("Phường Phú Xuân");
	});

	test("finds a ward by its administrative code", () => {
		const page = searchHue(index, "19753");
		expect(page.total).toBe(1);
		expect(page.rows[0].entry.name).toBe("Phường Phú Xuân");
		expect(page.rows[0].match).toBe("code");
	});

	test("groups connected same-name segments into one route", () => {
		const routes = searchHue(index, "cau phu xuan").rows.filter(
			(row) => row.entry.role === "roads",
		);
		expect(routes).toHaveLength(1);
		expect(routes[0].entry.segments).toBe(2);
		expect(routes[0].entry.wardCodes).toEqual(["19753"]);
	});

	test("keeps two same-name lanes in two wards as two routes", () => {
		const routes = searchHue(index, "kiet 27").rows.filter(
			(row) => row.entry.role === "roads",
		);
		expect(routes).toHaveLength(2);
		expect(routes.map((row) => row.entry.wardCodes[0]).sort()).toEqual([
			"19753",
			"90001",
		]);
	});

	test("keeps the grouped route and its segment list on the row", () => {
		const row = searchHue(index, "cau phu xuan").rows.find(
			(candidate) => candidate.entry.role === "roads",
		);
		expect(row?.entry.route?.segments).toHaveLength(2);
		expect(row?.entry.route?.representative).toBe(row?.entry.feature);
		const ward = searchHue(index, "19753").rows[0];
		expect(ward.entry.route).toBeNull();
	});

	test("never indexes an unnamed road", () => {
		expect(index.some((entry) => entry.role === "roads" && !entry.name)).toBe(
			false,
		);
	});
});

describe("searchHue types and synonyms", () => {
	test("returns every café, including the unnamed one", () => {
		const page = searchHue(index, "ca phe");
		const cafes = page.rows.filter((row) => row.entry.kind === "cafe");
		expect(cafes).toHaveLength(3);
		expect(cafes.some((row) => row.entry.name === "")).toBe(true);
		expect(page.rows.some((row) => row.entry.kind === "restaurant")).toBe(
			false,
		);
	});

	test("ranks a name match above a type match", () => {
		const page = searchHue(index, "cafe");
		expect(page.rows[0].entry.name).toBe("Cafe 116");
		expect(page.rows[0].match).toBe("name");
		const unnamed = page.rows.find((row) => row.entry.name === "");
		expect(unnamed?.match).toBe("type");
	});

	test("maps synonyms such as coffee and khách sạn to the same class", () => {
		const byCoffee = searchHue(index, "coffee");
		const byCafe = searchHue(index, "cafe");
		expect(byCoffee.total).toBe(byCafe.total);
		const hotels = buildHueIndex(
			{
				...data,
				pois: collection([point("node/30", "", "hotel", "19753")]),
			},
			allVisible,
		);
		expect(searchHue(hotels, "khach san").rows[0].match).toBe("type");
	});

	test("matches an address and a coordinate when nothing else does", () => {
		const byAddress = searchHue(index, "huong an");
		expect(byAddress.rows[0].entry.name).toBe("Công ty TNHH Mỹ Hoàng");
		expect(byAddress.rows[0].match).toBe("address");
		const byCoordinates = searchHue(index, "16.47000");
		expect(byCoordinates.rows[0].entry.name).toBe("Công ty TNHH Mỹ Hoàng");
		expect(byCoordinates.rows[0].match).toBe("coordinates");
	});
});

describe("searchHue pages and groups", () => {
	test("keeps 30 rows per page and clamps the requested page", () => {
		expect(huePageSize).toBe(30);
		const first = searchHue(cafeIndex, "ca phe");
		expect(first.total).toBe(45);
		expect(first.rows).toHaveLength(30);
		expect(first.pages).toBe(2);
		const second = searchHue(cafeIndex, "ca phe", { page: 2 });
		expect(second.page).toBe(2);
		expect(second.rows).toHaveLength(15);
		const clamped = searchHue(cafeIndex, "ca phe", { page: 99 });
		expect(clamped.page).toBe(2);
		expect(clamped.rows).toHaveLength(15);
	});

	test("an include filter reports its own total and pages without losing the original total", () => {
		const filtered = searchHue(cafeIndex, "ca phe", {
			include: (entry) => {
				const id = Number(
					String(entry.feature.properties?.id ?? "").split("/")[1],
				);
				return id < 135;
			},
		});
		expect(filtered.total).toBe(45);
		expect(filtered.filteredTotal).toBe(35);
		expect(filtered.pages).toBe(2);
		expect(filtered.rows).toHaveLength(30);
		const second = searchHue(cafeIndex, "ca phe", {
			include: (entry) => {
				const id = Number(
					String(entry.feature.properties?.id ?? "").split("/")[1],
				);
				return id < 135;
			},
			page: 2,
		});
		expect(second.filteredTotal).toBe(35);
		expect(second.page).toBe(2);
		expect(second.rows).toHaveLength(5);
	});

	test("reports nothing for an empty query", () => {
		const page = searchHue(index, "   ");
		expect(page.total).toBe(0);
		expect(page.pages).toBe(0);
		expect(page.rows).toEqual([]);
		expect(page.groups).toEqual([]);
	});

	test("groups the visible page by typed role", () => {
		const page = searchHue(index, "phu xuan");
		expect(page.groups.length).toBeGreaterThan(1);
		const counted = page.groups.reduce(
			(total, group) => total + group.rows.length,
			0,
		);
		expect(counted).toBe(page.rows.length);
		expect(page.groups[0].role).toBe("wards");
		expect(page.groups[0].rows[0].entry.name).toBe("Phường Phú Xuân");
	});

	test("drops a group whose layer is hidden", () => {
		const hidden = buildHueIndex(data, {
			...allVisible,
			companies: false,
			roads: false,
		});
		const page = searchHue(hidden, "phu xuan");
		expect(page.rows.every((row) => row.entry.role !== "companies")).toBe(true);
		expect(page.rows.every((row) => row.entry.role !== "roads")).toBe(true);
	});

	test("keeps wards searchable while only the population fill is on", () => {
		const fillOnly = buildHueIndex(data, {
			...allVisible,
			wards: false,
			roads: false,
			pois: false,
			companies: false,
			city: false,
		});
		expect(searchHue(fillOnly, "19753").total).toBe(1);
	});
});

// React 19 types put `children` in the provider props, but the linter requires
// the third createElement argument. Widening the element type once keeps both.
const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function renderSearch(
	locale: Locale,
	options: {
		initialQuery?: string;
		fixture?: Data;
		filter?: QuickFilterId;
		visible?: Record<Layer, boolean>;
	} = {},
): string {
	const selections: Selection[] = [];
	void selections;
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(HueSearch, {
				data: options.fixture ?? data,
				visible: options.visible ?? allVisible,
				onSelect: () => undefined,
				initialQuery: options.initialQuery,
				filter: options.filter,
				onFilter: () => undefined,
			}),
		),
	);
}

describe("HueSearch", () => {
	test("does not scan roads for an idle search box", () => {
		const fixture = {
			...data,
			get roads(): GeoJSON.FeatureCollection {
				throw new Error("unexpected road scan");
			},
		};
		expect(renderSearch("vi", { fixture })).toContain('id="hue-search"');
	});
	test("identifies disconnected namesakes with the same class and ward", () => {
		const html = renderSearch("vi", {
			initialQuery: "cau ba bi",
			fixture: {
				...data,
				roads: collection([
					line(
						"way/1356816666",
						"Cầu Ba Bi",
						[107.5, 16.5],
						[107.51, 16.5],
						"20161",
					),
					line(
						"way/715001256",
						"Cầu Ba Bi",
						[107.5, 16.6],
						[107.51, 16.6],
						"20161",
					),
				]),
			},
		});
		expect(html).toContain("way/1356816666");
		expect(html).toContain("way/715001256");
	});
	test("labels the search box and its listbox in Vietnamese", () => {
		const html = renderSearch("vi", { initialQuery: "ca phe" });
		expect(html).toContain('id="hue-search"');
		expect(html).toContain('role="listbox"');
		expect(html).toContain('role="combobox"');
		expect(html).toContain("Địa điểm");
		expect(html).toContain("Quán cà phê");
		expect(html).toContain("Tổng 3 kết quả");
		expect(html).toContain("Xóa tìm kiếm");
	});

	test("switches every label to English", () => {
		const html = renderSearch("en", { initialQuery: "ca phe" });
		expect(html).toContain("Places");
		expect(html).toContain("Café");
		expect(html).toContain("3 results in total");
		expect(html).toContain("Clear search");
		expect(html).not.toContain("Tổng 3 kết quả");
	});

	test("pages with keyboard-reachable buttons and reports the total", () => {
		const html = renderSearch("vi", {
			initialQuery: "ca phe",
			fixture: {
				...data,
				pois: collection(
					Array.from({ length: 45 }, (_, position) =>
						point(`node/${100 + position}`, "", "cafe", "19753", {
							coordinates: [107.5 + position / 10_000, 16.4],
						}),
					),
				),
			},
		});
		expect(html).toContain("Tổng 45 kết quả");
		expect(html).toContain("Trang 1/2");
		expect(html).toContain("Trang trước");
		expect(html).toContain("Trang sau");
		expect(html.match(/role="option"/g) ?? []).toHaveLength(30);
	});

	test("suggests another query when nothing matches", () => {
		const html = renderSearch("vi", { initialQuery: "zzzz" });
		expect(html).toContain("Không tìm thấy kết quả");
		expect(html).toContain("Xóa tìm kiếm");
		expect(html).not.toContain('role="listbox"');
	});

	test("names the pressed chip when it is what hides every match", () => {
		const html = renderSearch("vi", { initialQuery: "zzzz", filter: "cafe" });
		expect(html).toContain("Không tìm thấy kết quả trong nhóm “Cà phê”");
	});
});

describe("HueSearch quick chips", () => {
	test("offers the five one-tap filters with a live count", () => {
		const html = renderSearch("vi");
		for (const id of ["cafe", "restaurant", "hotel", "sights", "companies"])
			expect(html).toContain(`data-chip="${id}"`);
		// The fixture holds three cafés, one restaurant and no hotel, and the sight
		// count is the catalogue's, not the layer's.
		expect(html).toContain("Cà phê");
		expect(html).toContain("(3)");
		expect(html).toContain(`(${sights.length})`);
		expect(html).toMatch(/data-chip="hotel"[^>]*disabled/);
	});

	test("marks the pressed chip and browses only its rows", () => {
		const html = renderSearch("vi", { filter: "cafe" });
		expect(html).toMatch(/data-chip="cafe"[^>]*aria-pressed="true"/);
		expect(html).toContain("Cafe 116");
		expect(html).toContain("Cà phê 2N");
		expect(html).not.toContain("Nhà hàng Bốn Mùa");
	});

	test("lists the whole sight catalogue with its photo thumbnails", () => {
		const html = renderSearch("vi", { filter: "sights" });
		expect(html).toContain("/hue/sights/ky-dai.webp");
		expect(html).toContain("Kỳ Đài");
		expect(html).toContain("Lăng Tự Đức");
		// This fixture holds no published sight anchor, so the two catalogued
		// discovery-only anchors are the whole list here.
		expect(html.match(/role="option"/g) ?? []).toHaveLength(
			sights.filter((sight) => !sight.anchor.inPois).length,
		);
	});

	test("disables a chip whose layer is switched off", () => {
		const html = renderSearch("vi", {
			visible: { ...allVisible, companies: false },
		});
		expect(html).toMatch(/data-chip="companies"[^>]*disabled/);
	});

	test("switches the chip labels to English", () => {
		const html = renderSearch("en");
		expect(html).toContain("Businesses");
		expect(html).toContain("Sights");
		expect(html).not.toContain("Doanh nghiệp");
	});

	test("shows the source coordinate of every point row", () => {
		const html = renderSearch("vi", { initialQuery: "ca phe" });
		expect(html).toContain("16.47960");
	});
});

describe("HueSearch media and clear polish", () => {
	const css = () =>
		readFileSync(
			join(import.meta.dir, "../../src/app/styles/hue-search.css"),
			"utf8",
		);

	test("keeps a visible sector icon behind every local photo", () => {
		const html = renderSearch("vi", { filter: "sights" });
		const options = html.match(/role="option"/g) ?? [];
		expect(options.length).toBeGreaterThan(0);
		expect(html.match(/class="hue-search-icon"/g) ?? []).toHaveLength(
			options.length,
		);
		expect(html).toMatch(
			/class="hue-search-icon"[^>]*aria-hidden="true"[^>]*><svg[^>]*data-icon="landmark"[^>]*><path[^>]+><\/path><\/svg><\/span><img[^>]*class="hue-search-thumb"/,
		);
	});

	test("keeps the labelled sector icon when a place has no local photo", () => {
		const html = renderSearch("vi", { initialQuery: "ca phe" });
		const options = html.match(/role="option"/g) ?? [];
		expect(options.length).toBeGreaterThan(0);
		expect(html.match(/class="hue-search-icon"/g) ?? []).toHaveLength(
			options.length,
		);
		expect(html).toMatch(
			/class="hue-search-icon"[^>]*role="img"[^>]*aria-label="Biểu tượng:/,
		);
		expect(html).toContain('data-icon="coffee"');
		expect(html).not.toContain('class="hue-search-thumb"');
	});

	test("paints the pending thumbnail transparent over the V5 paper icon tile", () => {
		const sheet = css();
		expect(sheet).toContain("background: var(--lane-paper, #edf3f6);");
		expect(sheet).toMatch(
			/\.hue-search-thumb\s*\{[^}]*background:\s*transparent;/,
		);
	});

	test("hides the native search cancel button so only the custom clear remains", () => {
		const sheet = css();
		expect(sheet).toMatch(
			/\.hue-search-field input::-webkit-search-cancel-button[\s\S]*?display:\s*none/,
		);
		expect(sheet).toMatch(
			/\.hue-search-field input::-webkit-search-decoration[\s\S]*?display:\s*none/,
		);
	});
});
