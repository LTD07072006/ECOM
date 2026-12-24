import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueDetailPanel } from "../../src/features/hue/hue-detail-panel";
import {
	hueRouteExternalUrl,
	hueRouteNote,
	hueRouteOpenBody,
	hueRoutePresets,
} from "../../src/features/hue/hue-routing";
import {
	companyMediaById,
	companyMediaFor,
	companyPhotoSearch,
} from "../../src/features/hue/media";
import type { Data, Layer, Selection } from "../../src/features/hue/model";
import { PointDetail } from "../../src/features/hue/PointControls";
import {
	coordinatesOf,
	coordinatesText,
	mapHref,
} from "../../src/features/hue/points";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/**
 * One public company pin: its published coordinate, its external place lookup
 * and the navigation handoff the card offers when it has no photograph.
 *
 * The card promises three things, and this file holds it to all three:
 *  - the coordinate is the digits the published file carries, labelled as
 *    latitude before longitude, with a copy button beside it — never a rounded
 *    pair whose precision depends on an unrelated optional property;
 *  - a place with no credited photograph still has an explicit way out: the
 *    public place on a map, and a public photo search — links, never a hotlinked
 *    image and never a query the browser sends before the visitor clicks;
 *  - the Google Maps handoff names a chosen public destination and no origin, so
 *    a route is never stated on someone else's behalf.
 */

const published = JSON.parse(
	readFileSync(
		new URL("../../public/hue/companies.geojson", import.meta.url),
		"utf8",
	),
) as GeoJSON.FeatureCollection;

const publishedPois = JSON.parse(
	readFileSync(
		new URL("../../public/hue/pois.geojson", import.meta.url),
		"utf8",
	),
) as GeoJSON.FeatureCollection;

const feature = (
	properties: Record<string, unknown>,
	coordinates: [number, number],
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates },
	properties,
});

/** A published company row, six decimals, exactly as the file spells it. */
const companyRow = feature(
	{
		id: "node/14305328588",
		name: "Công Ty TNHH Mỹ Hoàng",
		kind: "electronics_store",
		ward: "19777",
		sample: true,
		verification: "unverified",
		siteType: "osm-company",
	},
	[107.601205, 16.471517],
);

/** A café: a service point keeps the five decimals its card has always shown. */
const cafe = feature(
	{
		id: "node/1",
		name: "Cà phê Một",
		kind: "cafe",
		ward: "19753",
		verification: "unverified",
	},
	[107.5795349, 16.4675502],
);

/** Vincom Plaza Huế, a published POI that ships a credited photograph. */
const photographed = feature(
	{
		id: "way/749331141",
		name: "Vincom Plaza Huế",
		kind: "mall",
		ward: "19753",
	},
	[107.594444, 16.463183],
);

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const data: Data = {
	pois: collection([cafe, photographed]),
	companies: collection([companyRow]),
};

const visible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const wardFilters = {
	admin: "all",
	codes: [],
	bins: [],
	metric: "population",
	binMode: "equal",
	binCount: 4,
	opacity: 0.35,
} as never;

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

const render = (locale: Locale, node: ReactElement): string =>
	renderToStaticMarkup(createElement(Provider, { locale }, node));

type PanelProps = ComponentProps<typeof HueDetailPanel>;

function renderCard(
	locale: Locale,
	selection: Selection,
	overrides: Partial<PanelProps> = {},
): string {
	return render(
		locale,
		createElement(HueDetailPanel, {
			selection,
			visible,
			collections: data,
			raw: data,
			points: data,
			wardFilters,
			sheet: "half",
			onSheet: () => undefined,
			onClear: () => undefined,
			...overrides,
		}),
	);
}

describe("published company precision", () => {
	test("every published company row keeps its own digits, latitude first", () => {
		let exact = 0;
		let sevenDecimals = 0;
		for (const row of published.features) {
			const point = coordinatesOf(row);
			if (!point) throw new Error(`no point: ${row.properties?.id}`);
			// The card and the search index read the same line, so the pair the
			// card prints is the pair the file carries — no rounding, no truncation.
			const pair = `${point.lat}, ${point.lon}`;
			expect(coordinatesText(row), String(row.properties?.id)).toBe(pair);
			exact += 1;
			if (String(point.lat).split(".")[1]?.length === 7) sevenDecimals += 1;
		}
		expect(exact).toBe(881);
		// A rounding bug would be invisible if the file were all short values.
		expect(sevenDecimals).toBeGreaterThan(0);
	});

	test("a company row publishes its own digits, a service point five", () => {
		expect(coordinatesText(companyRow)).toBe("16.471517, 107.601205");
		expect(coordinatesText(cafe)).toBe("16.46755, 107.57953");
		// The published POI file keeps the five decimals its cards have always shown.
		for (const row of publishedPois.features.slice(0, 100)) {
			const point = coordinatesOf(row);
			if (!point) throw new Error("published POI without a point");
			expect(coordinatesText(row)).toBe(
				`${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`,
			);
		}
		expect(publishedPois.features.length).toBe(2935);
	});

	test("the place card prints the published pair beside its lat/lon label", () => {
		const html = render(
			"vi",
			createElement(PointDetail, {
				selection: { dataset: "companies", feature: companyRow },
				data,
				embedded: true,
			}),
		);
		expect(html).toContain("Tọa độ WGS84 (vĩ độ, kinh độ)");
		expect(html).toContain("16.471517, 107.601205");
		expect(html).toContain("Sao chép tọa độ");

		const en = render(
			"en",
			createElement(PointDetail, {
				selection: { dataset: "companies", feature: companyRow },
				data,
				embedded: true,
			}),
		);
		expect(en).toContain("WGS84 coordinates (latitude, longitude)");
		expect(en).toContain("Copy coordinates");
	});
});

describe("public place and photo lookup", () => {
	test("a name becomes a Commons image search, never a hotlinked file", () => {
		const url = companyPhotoSearch("Vincom Plaza Huế");
		expect(url).not.toBeNull();
		if (!url) return;
		const parsed = new URL(url);
		expect(parsed.protocol).toBe("https:");
		expect(parsed.hostname).toBe("commons.wikimedia.org");
		expect(parsed.searchParams.get("title")).toBe("Special:MediaSearch");
		expect(parsed.searchParams.get("type")).toBe("image");
		expect(parsed.searchParams.get("search")).toBe("Vincom Plaza Huế");
		// An upload thumbnail or a file page would be a claim about one photo.
		expect(url).not.toContain("upload.wikimedia.org");
		expect(url).not.toContain("/wiki/File:");
		for (const blank of ["", "   "])
			expect(companyPhotoSearch(blank)).toBeNull();
	});

	test("a company with no photograph offers both lookups, off-site only", () => {
		const card = renderCard("vi", {
			dataset: "companies",
			feature: companyRow,
		} as Selection);
		expect(companyMediaFor("node/14305328588")).toBeUndefined();
		expect(card).toContain("hue-place-lookup");
		// The public place on a map application, at the published pair.
		expect(card).toContain(
			'href="https://www.google.com/maps?q=16.471517,107.601205"',
		);
		expect(card).toContain('target="_blank"');
		expect(card).toContain("noopener");
		// The photo search, because this card has no credited photograph.
		expect(card).toContain("commons.wikimedia.org");
		expect(card).toContain("Special%3AMediaSearch");
		expect(card).toContain("Tìm ảnh");
		expect(card).toContain("Chỉ đường bằng Google Maps");
		expect(card).toContain("destination=16.471517%2C107.601205");
		// Nothing is fetched or embedded from another site.
		expect(card).not.toContain('<img src="https://');
		expect(card).not.toContain("<img src='https://");
	});

	test("a point that already ships a photograph offers no photo search", () => {
		const media = companyMediaFor("way/749331141");
		expect(media).toBeDefined();
		const card = renderCard("vi", {
			dataset: "pois",
			feature: photographed,
		} as Selection);
		expect(card).toContain("/hue/business-media/vincom-plaza-hue.webp");
		expect(card).toContain("Xem ảnh gốc");
		expect(card).not.toContain("Special%3AMediaSearch");
		// The place itself is still one press away.
		expect(card).toContain("hue-place-lookup");
	});

	test("an unnamed point offers the map and no invented photo query", () => {
		const card = renderCard("en", {
			dataset: "companies",
			feature: feature(
				{
					id: "node/9",
					kind: "trade",
					ward: "19753",
					sample: true,
					verification: "unverified",
					siteType: "osm-company",
				},
				[107.59, 16.47],
			),
		} as Selection);
		expect(card).toContain("hue-place-lookup");
		expect(card).toContain("https://www.google.com/maps?q=16.47,107.59");
		expect(card).not.toContain("Special%3AMediaSearch");
		expect(card).toContain("Open the place on a map");
	});

	test("a published company row is never handed another place's photo", () => {
		const ids = new Set<string>();
		for (const row of published.features) ids.add(String(row.properties?.id));
		for (const media of companyMediaById.values())
			expect(ids.has(media.id), media.id).toBe(false);
		// The shelf only decorates the rows it names, by id.
		expect(companyMediaById.size).toBe(10);
		const pairs = new Map<string, string>();
		for (const media of companyMediaById.values())
			expect(pairs.get(media.id) ?? media.file).toBe(media.file);
	});
});

describe("navigation handoff", () => {
	const estimate = {
		mode: "estimate" as const,
		destinationId: "node/14305328588",
		originId: "truong-tien",
		origin: [107.5796, 16.4682] as [number, number],
		destination: [107.601205, 16.471517] as [number, number],
		distanceMeters: 2_800,
		durationSeconds: null,
		geometry: {
			type: "LineString" as const,
			coordinates: [
				[107.5796, 16.4682],
				[107.601205, 16.471517],
			] as [number, number][],
		},
		estimate: true,
		provider: "straight-line",
		externalUrl: hueRouteExternalUrl([107.601205, 16.471517]),
	};

	test("the Google Maps handoff names a public destination and nothing else", () => {
		const url = new URL(hueRouteExternalUrl([107.601205, 16.471517]));
		expect(url.hostname).toBe("www.google.com");
		expect(url.pathname).toBe("/maps/dir/");
		// Only two parameters: the API switch and the chosen public destination.
		expect([...url.searchParams.keys()].sort()).toEqual(["api", "destination"]);
		expect(url.searchParams.get("api")).toBe("1");
		expect(url.searchParams.get("destination")).toBe("16.471517,107.601205");
		for (const absent of [
			"origin",
			"waypoints",
			"travelmode",
			"dir_action",
			"key",
			"api_key",
		])
			expect(url.searchParams.has(absent), absent).toBe(false);
	});

	test("the place lookup is a search for one published point, no origin", () => {
		const url = new URL(mapHref(companyRow) ?? "");
		expect(url.hostname).toBe("www.google.com");
		expect(url.searchParams.get("q")).toBe("16.471517,107.601205");
		expect([...url.searchParams.keys()]).toEqual(["q"]);
	});

	test("opening the panel asks with a published id and no coordinate", () => {
		const body = hueRouteOpenBody("node/14305328588");
		expect(body).not.toBeNull();
		if (!body) return;
		expect(Object.keys(body).sort()).toEqual(["destinationId", "originId"]);
		expect(JSON.stringify(body)).not.toContain("107.");
		expect(JSON.stringify(body)).not.toContain("16.");
		expect(body.originId).toBe(hueRoutePresets[0]?.id);
		// No token is ever named by a request body.
		expect(JSON.stringify(body)).not.toContain("token");
	});

	test("an estimate states both honest causes and sends the reader outside", () => {
		const vi = hueRouteNote(estimate, "vi");
		expect(vi).toContain("đường chim bay");
		// The two real reasons: no routing credential on the server, or no provider answer.
		expect(vi).toContain("chưa cấu hình định tuyến");
		expect(vi).toContain("không trả tuyến");
		expect(vi).toContain("bản đồ ngoài");
		// An estimate never claims a travel time.
		expect(vi).not.toContain("phút");

		const en = hueRouteNote(estimate, "en");
		expect(en).toContain("straight-line");
		expect(en).toContain("not configured");
		expect(en).toContain("external map");
		expect(en).not.toContain("min");
	});

	test("a live route keeps its own note and never the fallback wording", () => {
		const live = {
			...estimate,
			mode: "live" as const,
			durationSeconds: 420,
			estimate: false,
			provider: "wemap",
		};
		const vi = hueRouteNote(live, "vi");
		expect(vi).toContain("WeMap Routing");
		expect(vi).not.toContain("đường chim bay");
		expect(hueRouteNote(live, "en")).toContain("WeMap Routing");
		expect(hueRouteNote(live, "en")).not.toContain("straight-line");
	});
});
