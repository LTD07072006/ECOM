import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	type Bilingual,
	guideMeta,
	guideRouteHrefs,
	guideSections,
} from "../../src/features/hue/guide/guide-content";
import { HueGuide } from "../../src/features/hue/guide/HueGuide";
import { studyRoutes } from "../../src/features/hue/studies/study";

const root = join(import.meta.dir, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const routeSections = [
	["route-map", "/hue"],
	["route-atlas", "/hue/atlas"],
	["route-customers", "/hue/customers"],
	["route-compare", "/hue/compare"],
	["route-fieldwork", "/hue/fieldwork"],
	["route-heritage", "/hue/heritage"],
] as const;

const storageKeys = [
	"hue.atlas.shortlist.v1",
	"hue.study.v1",
	"hue-fieldwork-plan-v1",
	"hue-fieldwork-sessions-v1",
	"hue-compare-fieldwork-handoff-v1",
	"hue-survey-points",
	"hue-food-survey",
	"hue-passport-feedback",
	"hue:display-policy:v1",
];

function localizedText(locale: 0 | 1): string {
	const parts: string[] = [];
	const addPair = (pair: Bilingual) => parts.push(pair[locale]);
	for (const value of Object.values(guideMeta))
		if (Array.isArray(value)) addPair(value as Bilingual);
	for (const section of guideSections) {
		addPair(section.kicker);
		addPair(section.nav);
		addPair(section.title);
		if (section.lede) addPair(section.lede);
		for (const block of section.blocks) {
			switch (block.kind) {
				case "p":
					addPair(block.text);
					break;
				case "callout":
					addPair(block.title);
					addPair(block.text);
					break;
				case "bullets":
					for (const item of block.items) addPair(item);
					break;
				case "steps":
					for (const step of block.items) {
						addPair(step.title);
						addPair(step.text);
						for (const control of step.controls ?? []) addPair(control);
					}
					break;
				case "cards":
					for (const card of block.items) {
						addPair(card.title);
						addPair(card.text);
						if (card.meta) addPair(card.meta);
					}
					break;
				case "links":
					for (const link of block.items) addPair(link.label);
					break;
			}
		}
	}
	return parts.join("\n");
}

function section(id: string) {
	const found = guideSections.find((entry) => entry.id === id);
	if (!found) throw new Error(`missing guide section ${id}`);
	return found;
}

function allLinks() {
	const links: string[] = [];
	for (const entry of guideSections)
		for (const block of entry.blocks)
			if (block.kind === "links")
				for (const link of block.items) links.push(link.href);
	return [...new Set(links)];
}

describe("Huế guide content", () => {
	test("links the six study routes without entering the six-page sequence", () => {
		expect(guideRouteHrefs).toEqual([
			"/hue",
			"/hue/atlas",
			"/hue/customers",
			"/hue/compare",
			"/hue/fieldwork",
			"/hue/heritage",
		]);
		const hrefs = allLinks();
		for (const href of guideRouteHrefs) expect(hrefs).toContain(href);
		for (const [id, href] of routeSections) {
			const links = section(id).blocks.flatMap((block) =>
				block.kind === "links" ? block.items.map((item) => item.href) : [],
			);
			expect(links, `${id} links its own route`).toContain(href);
		}
		expect(guideSections.map((entry) => entry.id)).toContain("top5");
		expect(guideSections.map((entry) => entry.id)).toContain("pdf");
		expect(guideSections.map((entry) => entry.id)).toContain("pham-vi-va-diem");
		expect(guideSections.map((entry) => entry.id)).toContain("du-lieu");
		expect(guideSections.map((entry) => entry.id)).toContain("rieng-tu");
		expect(guideSections.map((entry) => entry.id)).toContain("xu-ly-su-co");
		// /hue/guide is a separate page; the five-step study order stays untouched.
		expect([...studyRoutes]).toEqual([
			"atlas",
			"customers",
			"compare",
			"fieldwork",
			"heritage",
		]);
		expect(studyRoutes as readonly string[]).not.toContain("guide");
	});

	test("all bilingual pairs are complete and practical walkthroughs stay numbered", () => {
		const ids = guideSections.map((entry) => entry.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const metaPair of Object.values(guideMeta)) {
			if (!Array.isArray(metaPair)) continue;
			const pair = metaPair as Bilingual;
			expect(pair[0].trim().length).toBeGreaterThan(0);
			expect(pair[1].trim().length).toBeGreaterThan(0);
		}
		for (const entry of guideSections) {
			for (const pair of [entry.kicker, entry.nav, entry.title]) {
				expect(pair[0].trim().length).toBeGreaterThan(0);
				expect(pair[1].trim().length).toBeGreaterThan(0);
			}
			expect(entry.blocks.length).toBeGreaterThan(0);
			for (const block of entry.blocks) {
				if (block.kind !== "steps") continue;
				for (const step of block.items) {
					expect(step.title[0].trim().length).toBeGreaterThan(0);
					expect(step.title[1].trim().length).toBeGreaterThan(0);
					expect(step.text[0].trim().length).toBeGreaterThan(0);
					expect(step.text[1].trim().length).toBeGreaterThan(0);
					for (const control of step.controls ?? []) {
						expect(control[0].trim().length).toBeGreaterThan(0);
						expect(control[1].trim().length).toBeGreaterThan(0);
					}
				}
			}
		}
		for (const [id] of routeSections) {
			const steps = section(id).blocks.find((block) => block.kind === "steps");
			expect(steps?.kind, `${id} has numbered steps`).toBe("steps");
			if (steps?.kind === "steps")
				expect(steps.items.length).toBeGreaterThanOrEqual(5);
		}
		for (const id of ["top5", "pdf"]) {
			const steps = section(id).blocks.find((block) => block.kind === "steps");
			if (!steps || steps.kind !== "steps") throw new Error(`${id} steps`);
			expect(steps.items.length).toBeGreaterThanOrEqual(5);
		}
	});

	test("quotes the real VI/EN button labels for the V5 workflows", () => {
		const vi = localizedText(0);
		const en = localizedText(1);
		const viLabels = [
			"Tìm Top 5",
			"Tìm vị trí",
			"Hủy",
			"Phạm vi lọc tâm",
			"Thứ tự đề xuất (giữ khoảng cách)",
			"Thứ tự thuần điểm",
			"Chuyển sang bán kính",
			"Đưa vào so sánh",
			"Thay thế A/B/C",
			"Giữ nguyên",
			"Tải PDF từ kết quả này",
			"Tải PDF nâng cao",
			"Tải PDF",
			"In bản bằng chứng",
			"In báo cáo",
			"Chuyển sang Thực địa",
			"Nạp A/B mẫu",
			"Bấm bản đồ để thêm điểm",
			"Tải lớp đường",
			"Tổng hợp khảo sát trên thiết bị",
			"Hiện vùng tiếp cận",
			"Công cụ",
			"Nguồn bản đồ",
			"Chế độ vùng đếm",
			"Chia sẻ trạng thái bản đồ",
			"Tôi đồng ý gửi điểm xuất phát và mã điểm đến tới dịch vụ tính tuyến (WeMap / VIETMAP).",
			"Sao chép bản nháp",
			"In phiếu thực địa",
			"Tải CSV",
			"Tải GeoJSON",
			"Đặt lại phạm vi trong thẻ này",
			"Bật nền Google Maps",
			"Bật lại tất cả lớp",
			"Kết luận sàng lọc nhanh",
		];
		for (const label of viLabels)
			expect(vi, `VI guide quotes ${label}`).toContain(label);
		const enLabels = [
			"Find Top 5",
			"Find sites",
			"Cancel",
			"Candidate-centre scope",
			"Proposed order (spacing kept)",
			"Pure score order",
			"Switch to radius",
			"Send to comparison",
			"Replace A/B/C",
			"Keep as is",
			"Download PDF from these results",
			"Download advanced PDF",
			"Download PDF",
			"Print the evidence report",
			"Print report",
			"Send to Fieldwork",
			"Load sample A/B",
			"Click the map to add a site",
			"Load the road layer",
			"On-device survey aggregate",
			"Show catchment",
			"Tools",
			"Map source",
			"Catchment mode",
			"Share the map state",
			"I agree to send the starting point and the destination id to the routing service (WeMap / VIETMAP).",
			"Copy the draft",
			"Print the field record",
			"Download CSV",
			"Download GeoJSON",
			"Reset scope in this tab",
			"Turn on the Google Maps basemap",
			"Show all layers",
			"Executive screening summary",
		];
		for (const label of enLabels)
			expect(en, `EN guide quotes ${label}`).toContain(label);
	});

	test("keeps scope, score, data, privacy and troubleshooting caveats in both locales", () => {
		const vi = localizedText(0).toLowerCase();
		const en = localizedText(1).toLowerCase();
		for (const term of [
			"không phải doanh thu",
			"bách phân vị",
			"100%",
			"1e-6",
			"mẫu mỏng",
			"min(250 m",
			"ocha",
			"odbl",
			"overture",
			"772",
			"2.935",
			"1.754",
			"google",
			"localstorage",
			"sessionstorage",
			"webgl",
			"chưa có dữ liệu",
			"không phải 0",
		])
			expect(vi, `VI caveats mention ${term}`).toContain(term);
		for (const term of [
			"not revenue",
			"percentile",
			"100%",
			"1e-6",
			"thin sample",
			"min(250 m",
			"ocha",
			"odbl",
			"overture",
			"772",
			"2,935",
			"1,754",
			"google",
			"localstorage",
			"sessionstorage",
			"webgl",
			"no data",
			"never 0",
		])
			expect(en, `EN caveats mention ${term}`).toContain(term);
		for (const key of storageKeys) {
			expect(vi, `VI privacy names ${key}`).toContain(key);
			expect(en, `EN privacy names ${key}`).toContain(key);
		}
	});

	test("quoted labels still exist in the live Huế components", () => {
		const sources: Array<[string, string[]]> = [
			[
				"src/features/hue/studies/TopSitesPanel.tsx",
				[
					"Tìm Top 5",
					"Tìm vị trí",
					"Phạm vi lọc tâm",
					"Thứ tự đề xuất (giữ khoảng cách)",
					"Thứ tự thuần điểm",
					"Chuyển sang bán kính",
					"Đưa vào so sánh",
					"Thay thế A/B/C",
					"Tải PDF từ kết quả này",
					"Find Top 5",
					"Find sites",
					"Candidate-centre scope",
					"Proposed order (spacing kept)",
					"Pure score order",
					"Send to comparison",
					"Replace A/B/C",
					"Download PDF from these results",
				],
			],
			[
				"src/features/hue/report/ExportPdf.tsx",
				[
					"Tải PDF nâng cao",
					"Tải PDF",
					"Tải lại PDF",
					"In báo cáo",
					"Download advanced PDF",
					"Download PDF again",
					"Print report",
				],
			],
			[
				"src/features/hue/studies/Compare.tsx",
				[
					"Nạp A/B mẫu",
					"Bấm bản đồ để thêm điểm",
					"Tải lớp đường",
					"In bản bằng chứng",
					"Kết luận sàng lọc nhanh",
					"Chuyển sang Thực địa",
					"Chế độ vùng đếm",
					"Bán kính (m/km)",
					"Load sample A/B",
					"Click the map to add a site",
					"Load the road layer",
					"Print the evidence report",
					"Executive screening summary",
					"Send to Fieldwork",
					"Catchment mode",
				],
			],
			[
				"src/features/hue/studies/Fieldwork.tsx",
				[
					"Tôi đồng ý gửi điểm xuất phát và mã điểm đến tới dịch vụ tính tuyến (WeMap / VIETMAP).",
					"Phiếu kiểm tra tại chỗ",
					"Sao chép bản nháp",
					"In phiếu thực địa",
					"Tải CSV",
					"Tải GeoJSON",
					"Đã tiếp nhận từ So sánh mặt bằng",
					"Dùng hai điểm mẫu A/B",
					"I agree to send the starting point and the destination id to the routing service (WeMap / VIETMAP).",
					"On-site checklist",
					"Copy the draft",
					"Print the field record",
					"Download CSV",
					"Download GeoJSON",
				],
			],
			[
				"src/features/hue/studies/Customers.tsx",
				[
					"Tổng hợp khảo sát trên thiết bị",
					"Hiện vùng tiếp cận",
					"Tải hai tâm ví dụ công khai",
					"Đặt tâm bằng cách bấm bản đồ",
					"On-device survey aggregate",
					"Show catchment",
					"Load the two public example centres",
					"Place a centre by clicking the map",
				],
			],
			["src/features/hue/studies/Heritage.tsx", ["Công cụ"]],
			[
				"src/features/hue/studies/HeritageTools.tsx",
				[
					"Phân tích quanh điểm",
					"Lịch 12 tháng",
					"Làng nghề & Ẩm thực",
					"Tư liệu & Hỗ trợ",
					"Around a point",
					"12-month calendar",
					"Crafts & food",
					"Records & support",
				],
			],
			[
				"src/features/hue/HueMapProviders.tsx",
				["Bật nền Google Maps", "Turn on the Google Maps basemap"],
			],
			[
				"src/features/hue/share-state.ts",
				["Chia sẻ trạng thái bản đồ", "Share the map state"],
			],
		];
		for (const [file, labels] of sources) {
			const source = read(file);
			for (const label of labels)
				expect(source, `${file} still renders “${label}”`).toContain(label);
		}
	});

	test("page and navigation expose the guide without changing the six-route shell", () => {
		const page = read("src/app/hue/guide/page.tsx");
		expect(page).toContain('import "../../styles/read.css";');
		expect(page).toContain("getI18n");
		expect(page).toContain("HueGuide");
		expect(page).toContain("Hướng dẫn sử dụng · Bản đồ Huế");
		expect(page).toContain("Huế Map User Guide");

		const footer = read("src/components/SiteFooter.tsx");
		expect(footer).toContain('["/hue/guide", "Hướng dẫn", "Guide"]');

		const css = read("src/features/hue/guide/HueGuide.module.css");
		expect(css).toContain("scroll-margin-top");
		expect(css).toContain("@media (max-width: 40rem)");
		expect(css).toContain("overflow-wrap: anywhere");
		expect(css).toContain(":focus-visible");
	});

	test("renders accessible bilingual pages with valid anchors and links", () => {
		for (const locale of ["vi", "en"] as const) {
			const html = renderToStaticMarkup(createElement(HueGuide, { locale }));
			const title =
				locale === "vi"
					? "Hướng dẫn sử dụng · Bản đồ Huế"
					: "Huế Map User Guide";
			const otherTitle =
				locale === "vi"
					? "Huế Map User Guide"
					: "Hướng dẫn sử dụng · Bản đồ Huế";
			expect(html).toContain(`id="main-content"`);
			expect(html).toContain(`lang="${locale}"`);
			expect(html.match(/<h1[ >]/g) ?? []).toHaveLength(1);
			expect(html).toContain(title);
			expect(html).not.toContain(otherTitle);
			expect(html).toContain(
				locale === "vi"
					? 'aria-label="Mục lục hướng dẫn Huế"'
					: 'aria-label="Huế guide contents"',
			);
			for (const entry of guideSections) {
				expect(html).toContain(`id="${entry.id}"`);
				expect(html).toContain(`aria-labelledby="${entry.id}-title"`);
				expect(html).toContain(`id="${entry.id}-title"`);
			}
			for (const [id] of routeSections) {
				const entry = section(id);
				expect(html).toContain(
					entry.nav[locale === "vi" ? 0 : 1].replace(/&/g, "&amp;"),
				);
			}
			const ids = new Set(
				[...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]),
			);
			for (const anchor of html.matchAll(/href="#([^"]+)"/g))
				expect(ids.has(anchor[1]), `fragment #${anchor[1]} exists`).toBe(true);
			for (const href of allLinks()) {
				const escaped = href.replace(/&/g, "&amp;");
				expect(html, `${locale} links ${href}`).toContain(`href="${escaped}"`);
				if (href.startsWith("/")) {
					expect(href).toMatch(/^\/(?:hue|credits|privacy|inquiries)/);
				}
			}
			const external = html.match(/href="https?:\/\/[^"]+"/g) ?? [];
			expect(external.length).toBeGreaterThanOrEqual(3);
			expect(html).toContain('rel="noopener noreferrer"');
		}
	});
});
