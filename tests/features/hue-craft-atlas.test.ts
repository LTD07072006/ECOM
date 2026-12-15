/**
 * HUE-36–39 · craft, OCOP and value-chain atlas.
 *
 * The published snapshot is the 03/12/2026 OSM layer and the 40-ward 2025
 * arrangement. A new snapshot updates the linkage block; the grading and
 * filter rules are tested separately from the file.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CraftAtlas } from "../../src/features/hue/CraftAtlas";
import {
	type AtlasFilters,
	atlasCounts,
	defaultAtlasFilters,
	defaultProductFilters,
	type FieldNote,
	featureIndex,
	filterPlaces,
	filterProducts,
	gradeFor,
	type NoteDraft,
	noteIndex,
	type OcProtocol,
	ocopSourced,
	ocopState,
	parseMonths,
	placeSelection,
	places,
	products,
	relationState,
	relationsFor,
	seasonState,
	showTargets,
	validateNote,
} from "../../src/features/hue/craft-atlas";
import type { Data } from "../../src/features/hue/model";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const dir = join(import.meta.dir, "../../public/hue");
const load = (name: string): GeoJSON.FeatureCollection =>
	JSON.parse(readFileSync(join(dir, name), "utf8"));

const published: Data = {
	wards: load("wards.geojson"),
	pois: load("pois.geojson"),
	roads: load("roads.geojson"),
	companies: load("companies.geojson"),
};
const index = featureIndex(published);
const empty = noteIndex([]);

const filtersFor = (labels: Partial<AtlasFilters>): AtlasFilters => ({
	...defaultAtlasFilters,
	...labels,
});

const placeById = (id: string) => {
	const place = places.find((entry) => entry.id === id);
	if (!place) throw new Error(`missing place ${id}`);
	return place;
};

const productById = (id: string) => {
	const product = products.find((entry) => entry.id === id);
	if (!product) throw new Error(`missing product ${id}`);
	return product;
};

function accepted(draft: Partial<NoteDraft>): FieldNote {
	const result = validateNote(
		{
			kind: "role",
			placeId: "phuoc-tich",
			role: "making",
			toPlaceId: null,
			productId: null,
			months: [],
			source: "Phỏng vấn trực tiếp tại xưởng",
			url: "",
			checked: "2026-12-15",
			summary: "",
			consent: false,
			...draft,
		},
		placeById(draft.placeId ?? "phuoc-tich"),
		draft.productId ? productById(draft.productId) : null,
	);
	if (!result.ok) throw new Error(`unexpected rejection: ${result.reason}`);
	return result.note;
}

describe("HUE-36 public anchors and original IDs", () => {
	test("every stored anchor resolves to the feature with that exact ID", () => {
		for (const place of places) {
			const selection = placeSelection(place, index);
			if (!place.featureId) {
				expect(selection).toBeNull();
				continue;
			}
			if (!selection) throw new Error(`missing feature ${place.featureId}`);
			expect(selection.dataset).toBe("pois");
			expect(selection.feature.properties?.id).toBe(place.featureId);
		}
	});

	test("a recorded ward code matches the ward on the published point", () => {
		for (const place of places) {
			const feature = placeSelection(place, index)?.feature;
			if (!feature || !place.wardCode) continue;
			expect(feature.properties?.ward).toBe(place.wardCode);
		}
	});

	test("a place without a public anchor is not pinned anywhere", () => {
		const thuyXuan = placeById("thuy-xuan");
		expect(placeSelection(thuyXuan, index)).toBeNull();
		expect(showTargets([thuyXuan], index)).toEqual([]);
	});
});

describe("HUE-36 role, craft and ward filters", () => {
	const ids = (labels: Partial<AtlasFilters>) =>
		filterPlaces(places, empty, filtersFor(labels)).map((place) => place.id);

	test("making, experience and shop stay distinct", () => {
		expect(ids({ role: "making" })).toEqual([
			"phuoc-tich",
			"bao-la",
			"lang-sinh",
			"ke-mon",
			"duong-xuan",
			"thuy-xuan",
			"thanh-tien",
		]);
		expect(ids({ role: "experience" })).toEqual([
			"phuoc-tich",
			"lang-sinh",
			"pha-tam-giang",
		]);
		expect(ids({ role: "shop" })).toEqual([
			"tinh-hoa-shop",
			"lang-hue-shop",
			"tre-thoi-dai",
			"cho-thuy-bieu",
		]);
	});

	test("craft and ward filters narrow the same rows", () => {
		expect(ids({ craftId: "gom-phuoc-tich" })).toEqual(["phuoc-tich"]);
		expect(ids({ wardCode: "19813" })).toEqual([
			"lang-hue-shop",
			"cho-thuy-bieu",
		]);
		expect(ids({ role: "shop", wardCode: "19813" })).toEqual([
			"lang-hue-shop",
			"cho-thuy-bieu",
		]);
	});

	test("verifiedOnly drops landmark-only claims but keeps a verified role", () => {
		expect(ids({ verifiedOnly: true, role: "making" })).toEqual([
			"thuy-xuan",
			"thanh-tien",
		]);
		expect(ids({ verifiedOnly: true, role: "shop" })).toEqual([]);
		expect(ids({ verifiedOnly: true })).toEqual(["thuy-xuan", "thanh-tien"]);
	});
});

describe("HUE-38 OCOP stars, validity and online channels", () => {
	const today = "2026-12-15";
	const baseOcop = {
		stars: 5 as const,
		decision: null,
		validUntil: null,
		online: "unknown" as const,
		unit: null,
		source: { label: "", url: "", checked: "" },
	};

	test("a missing decision date is unknown validity, never still valid", () => {
		expect(ocopState(baseOcop, today)).toBe("unknown");
		expect(ocopState({ ...baseOcop, validUntil: "2027-01-01" }, today)).toBe(
			"valid",
		);
		expect(ocopState({ ...baseOcop, validUntil: "2025-12-31" }, today)).toBe(
			"expired",
		);
		expect(ocopState({ ...baseOcop, validUntil: "not-a-date" }, today)).toBe(
			"unknown",
		);
	});

	test("star, validity and channel filters select only on stated values", () => {
		expect(
			filterProducts(products, today, {
				...defaultProductFilters,
				stars: 5,
			}).map((product) => product.id),
		).toEqual(["gia-vi-bun-bo"]);
		expect(
			filterProducts(products, today, { ...defaultProductFilters, stars: 4 }),
		).toEqual([]);
		expect(
			filterProducts(products, today, {
				...defaultProductFilters,
				validity: "valid",
			}),
		).toEqual([]);
		expect(
			filterProducts(products, today, {
				...defaultProductFilters,
				validity: "unknown",
			}).map((product) => product.id),
		).toEqual(["gia-vi-bun-bo"]);
		expect(
			filterProducts(products, today, {
				...defaultProductFilters,
				online: "yes",
			}),
		).toEqual([]);
	});

	test("no OCOP filter keeps the whole product list", () => {
		expect(filterProducts(products, today, defaultProductFilters)).toHaveLength(
			products.length,
		);
	});
});

describe("HUE-39 value-chain relations", () => {
	test("every published chain link starts unverified", () => {
		const links = relationsFor("gom-phuoc-tich", empty);
		expect(links.map(({ relation, state }) => [relation.to, state])).toEqual([
			["tinh-hoa-shop", "unverified"],
		]);
		expect(relationState(links[0].relation, empty)).toBe("unverified");
	});

	test("a field note records a link as fieldwork, not as verified", () => {
		const notes = noteIndex([
			accepted({ kind: "relation", toPlaceId: "tinh-hoa-shop" }),
		]);
		const links = relationsFor("gom-phuoc-tich", notes);
		expect(links[0].state).toBe("fieldwork");
	});

	test("production and sale are never joined by distance or name", () => {
		for (const craft of [
			"gom-phuoc-tich",
			"hoa-giay-thanh-tien",
			"may-tre-bao-la",
		]) {
			for (const { state } of relationsFor(craft, empty))
				expect(state).toBe("unverified");
		}
	});
});

describe("fieldwork notes and consent", () => {
	const phuocTich = placeById("phuoc-tich");
	const base = {
		kind: "role" as const,
		placeId: "phuoc-tich",
		role: "making" as const,
		toPlaceId: null,
		productId: null,
		months: [] as number[],
		source: "Phiếu khảo sát tại xưởng",
		url: "",
		checked: "2026-12-15",
		summary: "",
		consent: false,
	};

	test("a note needs a named source and an ISO check date", () => {
		expect(validateNote({ ...base, source: "  " }, phuocTich, null)).toEqual({
			ok: false,
			reason: "source",
		});
		expect(
			validateNote({ ...base, checked: "15/12/2026" }, phuocTich, null),
		).toEqual({ ok: false, reason: "checked" });
	});

	test("a relation note cannot point at itself or an unknown place", () => {
		const relation = {
			...base,
			kind: "relation" as const,
			role: null,
		};
		expect(
			validateNote({ ...relation, toPlaceId: "phuoc-tich" }, phuocTich, null),
		).toEqual({ ok: false, reason: "target" });
		expect(
			validateNote(
				{ ...relation, toPlaceId: "khong-ton-tai" },
				phuocTich,
				null,
			),
		).toEqual({ ok: false, reason: "target" });
	});

	test("a season note needs at least one month in range", () => {
		const season = {
			...base,
			kind: "season" as const,
			role: null,
			productId: "thanh-tra-thuy-bieu",
		};
		expect(validateNote({ ...season, months: [] }, phuocTich, null)).toEqual({
			ok: false,
			reason: "target",
		});
		expect(validateNote({ ...season, months: [13] }, phuocTich, null)).toEqual({
			ok: false,
			reason: "target",
		});
		expect(validateNote({ ...season, months: [9] }, phuocTich, null).ok).toBe(
			true,
		);
	});

	test("an A Lưới note needs the provider's consent before it is stored", () => {
		const aLuoi = productById("trai-nghiem-a-luoi");
		const draft = {
			...base,
			placeId: "pha-tam-giang",
			role: "experience" as const,
			productId: "trai-nghiem-a-luoi",
		};
		expect(validateNote(draft, placeById("pha-tam-giang"), aLuoi)).toEqual({
			ok: false,
			reason: "consent",
		});
		expect(
			validateNote(
				{ ...draft, consent: true },
				placeById("pha-tam-giang"),
				aLuoi,
			).ok,
		).toBe(true);
	});

	test("a note upgrades a landmark to fieldwork and never past verified", () => {
		const notes = noteIndex([accepted({ role: "making" })]);
		expect(gradeFor(phuocTich, "making", empty)).toBe("context");
		expect(gradeFor(phuocTich, "making", notes)).toBe("fieldwork");
		expect(gradeFor(phuocTich, "experience", notes)).toBe("context");
		expect(gradeFor(phuocTich, "shop", notes)).toBeNull();
	});

	test("a shop role only appears once a field note records it", () => {
		const notes = noteIndex([accepted({ role: "shop" })]);
		expect(
			filterPlaces(places, notes, filtersFor({ role: "shop" })).map(
				(place) => place.id,
			),
		).toContain("phuoc-tich");
	});
});

describe("BS-08 thanh trà season mechanism", () => {
	const thanhTra = productById("thanh-tra-thuy-bieu");

	test("the season is unknown until a source records months", () => {
		for (let month = 1; month <= 12; month += 1)
			expect(seasonState(thanhTra, month, empty)).toBe("unknown");
		expect(thanhTra.stock).toBe("unknown");
	});

	test("a season note sets the window without touching stock", () => {
		const notes = noteIndex([
			accepted({
				kind: "season",
				productId: "thanh-tra-thuy-bieu",
				months: [8, 9, 10],
			}),
		]);
		expect(seasonState(thanhTra, 9, notes)).toBe("in-season");
		expect(seasonState(thanhTra, 1, notes)).toBe("out-of-season");
		expect(thanhTra.stock).toBe("unknown");
	});

	test("month text is normalised and out-of-range values are dropped", () => {
		expect(parseMonths("9, 10; 8")).toEqual([8, 9, 10]);
		expect(parseMonths("0, 13, 12")).toEqual([12]);
		expect(parseMonths("")).toEqual([]);
	});
});

describe("map actions and counting over the published snapshot", () => {
	test("onShow targets are points plus the wards behind them", () => {
		const shops = filterPlaces(places, empty, filtersFor({ role: "shop" }));
		const targets = showTargets(shops, index);
		expect(targets.filter((entry) => entry.dataset === "pois")).toHaveLength(4);
		expect(
			targets
				.filter((entry) => entry.dataset === "wards")
				.map((entry) => entry.feature.properties?.code),
		).toEqual(["19789", "19813", "20107"]);
		expect(showTargets([...shops, ...shops.slice(0, 1)], index)).toEqual(
			targets,
		);
	});

	test("counts keep landmark-only roles apart from verified ones", () => {
		const counts = atlasCounts(places, empty, index);
		expect(counts.places).toBe(12);
		expect(counts.linked).toBe(10);
		expect(counts.missingAnchor).toBe(2);
		expect(counts.roles).toEqual({ verified: 2, fieldwork: 0, context: 12 });
	});
});

/* ------------------------------------------------------------------- render */

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function render(locale: Locale): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(CraftAtlas, {
				data: published,
				selection: null,
				onSelect: () => undefined,
				onShow: () => undefined,
				onSave: () => undefined,
			}),
		),
	);
}

describe("HUE-36–39 CraftAtlas rendering", () => {
	test("Vietnamese copy names the three roles and the evidence grades", () => {
		const html = render("vi");
		expect(html).toContain("Làng nghề, nghệ nhân và chuỗi giá trị");
		expect(html).toContain("Nơi sản xuất");
		expect(html).toContain("Nơi trải nghiệm");
		expect(html).toContain("Điểm bán");
		expect(html).toContain("Đã xác minh");
		expect(html).toContain("Chỉ là địa danh công khai");
		expect(html).toContain("Làng cổ Phước Tích");
		expect(html).toContain("Chưa có neo công khai");
	});

	test("an OCOP protocol with every field unknown is not a source-backed row", () => {
		const unknown: OcProtocol = {
			stars: 5,
			decision: null,
			validUntil: null,
			online: "unknown",
			unit: null,
			source: {
				label: "Sở NN&MT Huế · sản phẩm OCOP",
				url: "https://example.test/ocop",
				checked: "2026-12-15",
			},
		};
		expect(ocopSourced(unknown)).toBe(false);
		expect(ocopSourced(null)).toBe(false);
		expect(ocopSourced({ ...unknown, validUntil: "2027-01-01" })).toBe(true);
		expect(ocopSourced({ ...unknown, decision: "QĐ 351/2025" })).toBe(true);
		expect(ocopSourced({ ...unknown, online: "yes" })).toBe(true);
		expect(ocopSourced({ ...unknown, unit: "Cơ sở sản xuất" })).toBe(true);
		expect(productById("gia-vi-bun-bo").ocop).not.toBeNull();
		expect(ocopSourced(productById("gia-vi-bun-bo").ocop)).toBe(false);
	});

	test("the unsourced OCOP product is hidden instead of a table of unknowns", () => {
		const html = render("en");
		expect(html).toContain("Craft villages, artisans and value chains");
		expect(html).toContain("<dd>Workshop");
		expect(html).not.toContain("5★");
		expect(html).not.toContain("Validity unknown");
		expect(html).not.toContain("Online channel unknown");
		expect(html).not.toContain("OCOP products");
	});

	test("each season card states one unknown month line, not twelve", () => {
		const html = render("vi");
		expect(html.split("Chưa có nguồn mùa vụ").length - 1).toBe(3);
		expect(html).not.toContain("<li data-state");
	});

	test("each season card prints the source check date its row claims", () => {
		const html = render("vi");
		for (const id of [
			"thanh-tra-thuy-bieu",
			"san-vat-dam-pha",
			"trai-nghiem-a-luoi",
		] as const) {
			const product = productById(id);
			const start = html.indexOf(`<h4>${product.name.vi}</h4>`);
			expect(start).toBeGreaterThan(-1);
			const card = html.slice(start, html.indexOf("</article>", start));
			expect(card).toContain(product.source?.checked ?? "missing source");
			expect(card).not.toContain("</dd><dt>");
		}
	});

	test("the three missing mechanisms are interactive, not prose only", () => {
		const html = render("vi");
		expect(html).toContain("Thanh trà Thủy Biều");
		expect(html).toContain("Tam Giang");
		expect(html).toContain("A Lưới");
		expect(html).toContain("Mùa vụ");
		expect(html).toContain("xác nhận lại");
		expect(html).toContain("Mức đồng thuận");
	});

	test("the chain shows unverified links and offers fieldwork", () => {
		const html = render("vi");
		expect(html).toContain("Quan hệ chưa xác minh");
		expect(html).toContain("Thêm ghi chép thực địa");
		expect(html).toContain("Ghi chép thực địa trên thiết bị");
	});
});
