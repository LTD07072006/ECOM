import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	extractValidWardCode,
	resolveHueAiWardScope,
} from "../../src/features/hue/hue-ai-scope";
import { HueAiDrawer } from "../../src/features/hue/HueAiDrawer";
import { sharedDefinitions } from "../../src/features/hue/market-metrics";
import { StudyAI } from "../../src/features/hue/studies/StudyAI";
import { studyAiSuggestedQuestions } from "../../src/features/hue/studies/study-ai";
import {
	buildStudyEvidence,
	composeStudyReply,
	type PublishedStudyData,
} from "../../src/features/hue/studies/study-ai-evidence";

const dir = join(import.meta.dir, "../../public/hue");
const readGeo = (file: string) =>
	JSON.parse(
		readFileSync(join(dir, file), "utf8"),
	) as GeoJSON.FeatureCollection;

const wards = readGeo("wards.geojson");
const pois = readGeo("pois.geojson");
const companies = readGeo("companies.geojson");
const published: PublishedStudyData = {
	version: "test-snapshot",
	wards,
	pois,
	companies,
};

const phuXuan = wards.features.find(
	(feature) => feature.properties?.code === "19753",
);
if (!phuXuan) throw new Error("missing ward 19753");

const thuanHoa = wards.features.find(
	(feature) => feature.properties?.code === "19789",
);
if (!thuanHoa) throw new Error("missing ward 19789");

describe("P0.1 AI ward scope resolution", () => {
	test("extractValidWardCode validates dataset, 5-digit pattern, and ward membership", () => {
		expect(
			extractValidWardCode({ dataset: "wards", feature: phuXuan }, wards),
		).toBe("19753");
		expect(
			extractValidWardCode(
				{
					dataset: "wards",
					feature: {
						type: "Feature",
						properties: { id: "19789", name: "Phường Thuận Hóa" },
						geometry: { type: "Polygon", coordinates: [] },
					},
				},
				wards,
			),
		).toBe("19789");
		expect(
			extractValidWardCode(
				{
					dataset: "pois",
					feature: {
						type: "Feature",
						properties: { id: "node/1", ward: "19753", name: "Quán" },
						geometry: { type: "Point", coordinates: [107.58, 16.47] },
					},
				},
				wards,
			),
		).toBe("19753");
		expect(
			extractValidWardCode(
				{
					dataset: "companies",
					feature: {
						type: "Feature",
						properties: { id: "overture/1", ward: "19789", name: "Cơ sở" },
						geometry: { type: "Point", coordinates: [107.58, 16.47] },
					},
				},
				wards,
			),
		).toBe("19789");
		// Never accept roads, city, malformed codes, unknown codes, or name guessing.
		expect(
			extractValidWardCode(
				{
					dataset: "roads",
					feature: {
						type: "Feature",
						properties: { id: "way/1", ward: "19753", name: "Phường Phú Xuân" },
						geometry: { type: "LineString", coordinates: [] },
					},
				},
				wards,
			),
		).toBeNull();
		expect(
			extractValidWardCode(
				{
					dataset: "city",
					feature: {
						type: "Feature",
						properties: { id: "city", code: "19753", name: "Phường Phú Xuân" },
						geometry: { type: "Polygon", coordinates: [] },
					},
				},
				wards,
			),
		).toBeNull();
		expect(
			extractValidWardCode(
				{
					dataset: "wards",
					feature: {
						type: "Feature",
						properties: { code: "99999", name: "Phường Phú Xuân" },
						geometry: { type: "Polygon", coordinates: [] },
					},
				},
				wards,
			),
		).toBeNull();
		expect(
			extractValidWardCode(
				{
					dataset: "wards",
					feature: {
						type: "Feature",
						properties: { code: "1975", name: "Phường Phú Xuân" },
						geometry: { type: "Polygon", coordinates: [] },
					},
				},
				wards,
			),
		).toBeNull();
	});

	test("resolveHueAiWardScope prefers selected ward by default, supports switching, caps compare at 3, and never mutates compare", () => {
		const compare = ["19789", "19815", "19774", "19777"];
		const snapshot = [...compare];

		const bothDefault = resolveHueAiWardScope({
			selection: { dataset: "wards", feature: phuXuan },
			compare,
			preferredMode: "selected",
			wards,
		});
		expect(bothDefault.mode).toBe("selected");
		expect(bothDefault.canSwitch).toBe(true);
		expect(bothDefault.wards).toEqual(["19753"]);
		expect(bothDefault.wardOptions).toEqual([
			{ code: "19753", name: "Phường Phú Xuân" },
		]);
		expect(bothDefault.compareTruncated).toBe(true);
		expect(compare).toEqual(snapshot);

		const bothCompare = resolveHueAiWardScope({
			selection: { dataset: "wards", feature: phuXuan },
			compare,
			preferredMode: "compare",
			wards,
		});
		expect(bothCompare.mode).toBe("compare");
		expect(bothCompare.canSwitch).toBe(true);
		expect(bothCompare.wards).toEqual(["19789", "19815", "19774"]);
		expect(bothCompare.compareTruncated).toBe(true);
		expect(bothCompare.wardOptions.map((item) => item.code)).toEqual([
			"19789",
			"19815",
			"19774",
		]);
		expect(compare).toEqual(snapshot);

		const onlySelected = resolveHueAiWardScope({
			selection: { dataset: "wards", feature: phuXuan },
			compare: [],
			preferredMode: "compare",
			wards,
		});
		expect(onlySelected.mode).toBe("selected");
		expect(onlySelected.canSwitch).toBe(false);
		expect(onlySelected.wards).toEqual(["19753"]);

		const onlyCompare = resolveHueAiWardScope({
			selection: null,
			compare,
			preferredMode: "selected",
			wards,
		});
		expect(onlyCompare.mode).toBe("compare");
		expect(onlyCompare.canSwitch).toBe(false);
		expect(onlyCompare.wards).toEqual(["19789", "19815", "19774"]);
		expect(onlyCompare.compareTruncated).toBe(true);
	});
});

describe("P0.1 StudyAI / HueAiDrawer pre-ask scope and honest wording", () => {
	test("displays active scope, ward name+code, switcher when canSwitch, and cap notice when truncated", () => {
		const meta = {
			mode: "compare" as const,
			wards: ["19789", "19815", "19774"],
			wardOptions: [
				{ code: "19789", name: "Phường Thuận Hóa" },
				{ code: "19815", name: "Phường An Cựu" },
				{ code: "19774", name: "Phường Thuận An" },
			],
			selectedWardCode: "19753",
			compareCodes: ["19789", "19815", "19774", "19777"],
			canSwitch: true,
			compareTruncated: true,
		};
		const vi = renderToStaticMarkup(
			createElement(StudyAI, {
				page: "map",
				locale: "vi",
				onlineBasemap: false,
				data: { wards, pois, companies },
				scope: {
					wards: meta.wards,
					centers: [],
					industry: "cafe",
					radiusKm: 1,
				},
				defaultOpen: true,
				embedded: true,
				wardScopeMeta: meta,
				onWardScopeModeChange: () => undefined,
			}),
		);
		expect(vi).toContain("Phường đang xem");
		expect(vi).toContain("Nhóm so sánh");
		expect(vi).toContain("Phường Thuận Hóa");
		expect(vi).toContain("19789");
		expect(vi).toContain('type="radio"');
		expect(vi).toMatch(/tối đa\s*3|3\s*phường/i);

		const en = renderToStaticMarkup(
			createElement(HueAiDrawer, {
				locale: "en",
				data: { wards, pois, companies },
				scope: {
					wards: ["19753"],
					centers: [],
					industry: "cafe",
					radiusKm: 1,
				},
				wardScopeMeta: {
					...meta,
					mode: "selected",
					wards: ["19753"],
					wardOptions: [{ code: "19753", name: "Phường Phú Xuân" }],
				},
			}),
		);
		expect(en).toContain('data-testid="hue-ai-launcher"');
	});

	test("study pages without wardScopeMeta still name the published ward before asking", () => {
		const vi = renderToStaticMarkup(
			createElement(StudyAI, {
				page: "map",
				locale: "vi",
				onlineBasemap: false,
				data: { wards, pois, companies },
				scope: {
					wards: ["19753"],
					centers: [],
					industry: "cafe",
					radiusKm: 1,
				},
				defaultOpen: true,
				embedded: true,
			}),
		);
		expect(vi).toContain("Phường đang xem");
		expect(vi).toContain("Phường Phú Xuân (19753)");

		const en = renderToStaticMarkup(
			createElement(StudyAI, {
				page: "compare",
				locale: "en",
				onlineBasemap: false,
				data: { wards, pois, companies },
				scope: {
					wards: ["19753", "19789"],
					centers: [],
					industry: "cafe",
					radiusKm: 1,
				},
				defaultOpen: true,
				embedded: true,
			}),
		);
		expect(en).toContain("Compare group");
		expect(en).toContain("Phường Phú Xuân (19753)");
		expect(en).toContain("Phường Thuận Hóa (19789)");
	});

	test("replaces approved company row wording across StudyAI, study-ai, evidence, server, and market-metrics", () => {
		const viSuggestions = studyAiSuggestedQuestions("map", "vi").join(" ");
		const enSuggestions = studyAiSuggestedQuestions("map", "en").join(" ");
		expect(viSuggestions).not.toContain("dòng công ty đã duyệt");
		expect(viSuggestions).toContain("cơ sở thuộc mẫu (chưa xác minh)");
		expect(enSuggestions).not.toContain("approved company rows");
		expect(enSuggestions).toContain("sample establishments (unverified)");

		const evidence = buildStudyEvidence({
			page: "map",
			locale: "vi",
			data: published,
			scope: {
				wards: ["19753"],
				centers: [],
				industry: "cafe",
				radiusKm: 1,
			},
		});
		const replyVi = composeStudyReply(evidence, "vi", "no-consent");
		expect(replyVi).not.toContain("dòng công ty đã duyệt");
		expect(replyVi).toContain(
			"130.247 người · 488 POI, trong đó 276 có tên · 121 cơ sở thuộc mẫu",
		);
		expect(evidence.limits.join(" ")).not.toContain("dòng công ty đã duyệt");
		expect(evidence.limits.join(" ")).toContain(
			"cơ sở thuộc mẫu (chưa xác minh)",
		);

		const evidenceEn = buildStudyEvidence({
			page: "map",
			locale: "en",
			data: published,
			scope: {
				wards: ["19753"],
				centers: [],
				industry: "cafe",
				radiusKm: 1,
			},
		});
		const replyEn = composeStudyReply(evidenceEn, "en", "no-consent");
		expect(replyEn).not.toContain("approved company rows");
		expect(replyEn).toContain("sample establishments (unverified)");
		expect(replyEn).toContain("130,247");
		expect(replyEn).toContain("488");
		expect(replyEn).toContain("276");
		expect(replyEn).toContain("121");

		expect(sharedDefinitions.vi.sample).not.toContain("đã duyệt");
		expect(sharedDefinitions.vi.sample).toContain("chưa xác minh");
		expect(sharedDefinitions.en.sample).not.toContain("approved");
		expect(sharedDefinitions.en.sample).toContain("unverified");

		const serverSrc = readFileSync(
			join(
				import.meta.dir,
				"../../src/features/hue/studies/study-ai-server.ts",
			),
			"utf8",
		);
		expect(serverSrc).not.toContain("dòng công ty đã duyệt");
		expect(serverSrc).not.toContain("approved company rows");

		const widgetSrc = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/StudyAI.tsx"),
			"utf8",
		);
		expect(widgetSrc).not.toContain("dòng công ty đã duyệt");
		expect(widgetSrc).toContain("cơ sở thuộc mẫu (chưa xác minh)");
		expect(widgetSrc).toContain("setPanel(null)");

		const workspaceSrc = readFileSync(
			join(import.meta.dir, "../../src/features/hue/HueWorkspace.tsx"),
			"utf8",
		);
		expect(workspaceSrc).toContain("resolveHueAiWardScope");
		expect(workspaceSrc).toContain("wardScopeMeta=");
		expect(workspaceSrc).toContain("onWardScopeModeChange=");
	});
});
