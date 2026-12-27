import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import type {
	CompareAnalysis,
	CompareSiteAnalysis,
} from "../../src/features/hue/compare-analysis";
import {
	applyFloodDisruption,
	type ChannelFinanceInput,
	channelFinanceReadout,
	channelRentSensitivity,
} from "../../src/features/hue/compare-finance";
import type { ReportSnapshot } from "../../src/features/hue/report/compare-snapshot";
import {
	buildOnePageDecisionPdf,
	onePageDecisionFileName,
	type ReportPdfFonts,
} from "../../src/features/hue/report/export-pdf";
import { buildResearchReportAddon } from "../../src/features/hue/research-flow/report-addon";
import type { EnrichedSiteResult } from "../../src/features/hue/site-score";

const fontsDir = join(import.meta.dir, "../../public/fonts");
const fonts: ReportPdfFonts = {
	regular: new Uint8Array(
		readFileSync(join(fontsDir, "BeVietnamPro-Regular.ttf")),
	),
	bold: new Uint8Array(readFileSync(join(fontsDir, "BeVietnamPro-Bold.ttf"))),
};

const baseChannelInput: ChannelFinanceInput = {
	channel: "hybrid",
	onlineShare: 0.3,
	platformFeeRate: 0.25,
	packagingCostPerOrder: 2_000,
	fitOut: 129_000_000,
	price: 35_000,
	baseVariableCost: 12_000,
	monthlyFixedCost: 45_000_000,
	monthlyRent: 15_000_000,
	dailyOrders: 100,
	maxOrdersPerDay: 120,
	openDays: 30,
};

function makeSite(
	letter: "A" | "B" | "C",
	index: number,
	name: string,
	wardName: string,
	score: number,
	rank: number,
): CompareSiteAnalysis {
	const result = {
		pin: { lon: 107.59 + index * 0.005, lat: 16.46 + index * 0.002, name },
		ward: `1975${index + 3}`,
		wardName,
		competitors: 8 + index,
		matchedPoiCount: 14,
		countedCompetitorCount: 8 + index,
		percentiles: {
			demand: 72 - index * 5,
			competition: 66 - index * 4,
			access: 64 - index * 3,
		},
		score,
		scoreRaw: score,
		reason: null,
		missingAxes: [],
		thinSample: index === 2,
		multiWard: false,
		outsideShare: 0,
	} as unknown as EnrichedSiteResult;

	return {
		index,
		letter,
		name,
		coords: { lon: 107.59 + index * 0.005, lat: 16.46 + index * 0.002 },
		anchorId: null,
		scoreResult: result,
		survey: {
			privateNote: "Ghi chú mật riêng tư 0905123456 chủ nhà",
			phone: "0905123456",
		},
		rank,
		isLeader: rank === 1,
		isTiedLeader: false,
		warnings: [],
		cacheKey: `cmp-${letter}`,
	} as unknown as CompareSiteAnalysis;
}

function makeDecisionSnapshot(
	overrides: Partial<ReportSnapshot> = {},
): ReportSnapshot {
	const sites = [
		makeSite("A", 0, "Cà phê Chân Cầu", "Phường Phú Xuân", 70.1, 1),
		makeSite("B", 1, "Mọt", "Phường Vỹ Dạ", 62.4, 2),
		makeSite("C", 2, "Trường Tiền", "Phường Thuận Hóa", 54.8, 3),
	];
	const analysis = {
		industry: "cafe",
		industryLabel: { vi: "Quán cà phê", en: "Cafés" },
		competitorTerm: "competitor",
		competitorTermLabel: {
			vi: "đối thủ cùng ngành",
			en: "same-industry competitors",
		},
		broadGroupId: "food",
		broadGroupLabel: { vi: "Ăn uống", en: "Food & drink" },
		radiusKm: 0.5,
		weights: { demand: 40, competition: 35, access: 25 },
		weightsLabel: "40/35/25",
		weightsValid: true,
		weightsError: null,
		roadsLoaded: true,
		poisLoaded: true,
		dataVersion: "hue-2026-test",
		formulaVersion: "hue-site-score.v2",
		referenceUnit: "ward-representative-center-circle",
		referenceSize: 30,
		cacheKeys: [],
		sites,
		verdict: {
			state: "lead",
			comparedScope: "city",
			missingCNote: false,
			nextSiteSlot: "C",
			willReplaceC: false,
			leader: {
				index: 0,
				letter: "A",
				name: "Cà phê Chân Cầu",
				score: 70.1,
				scoreRaw: 70.1,
			},
			runnerUp: {
				index: 1,
				letter: "B",
				name: "Mọt",
				score: 62.4,
				scoreRaw: 62.4,
			},
			tiedLeaders: [],
			margin: 7.7,
			marginRaw: 7.7,
			thinSampleSites: [
				{ letter: "C", name: "Trường Tiền", matchedPoiCount: 5 },
			],
			hasThinSampleCaveat: true,
			needsRoadsLoad: false,
			missingAxesBySite: [],
			rankReversal: null,
			financeConflict: {
				status: "aligned",
				locationLeader: "A",
				financeLeader: "A",
				metric: "rentHeadroom",
				note: {
					vi: "Thuê dự kiến 18.000.000 ₫ ủng hộ cùng phương án A.",
					en: "Entered rent 18,000,000 ₫ aligns with site A.",
				},
			},
			headline: {
				vi: "Ưu tiên khảo sát A · Cà phê Chân Cầu",
				en: "Survey priority: A · Cà phê Chân Cầu",
			},
			bullets: {
				vi: ["Biên độ dẫn đầu 7,7 điểm."],
				en: ["Lead margin 7.7 points."],
			},
		},
		matrix: {
			radii: [0.25, 0.5, 0.75, 1],
			weightPresets: [],
			rows: [],
			cells: [],
			winsBySite: [],
			ties: 0,
			validConfigs: 4,
			totalConfigs: 4,
			interpretationNote: { vi: "", en: "" },
			activeRadiusSensitivity: [],
		},
		multiRadiusSeries: {
			radii: [0.25, 0.5, 0.75, 1],
			referenceSizes: {},
			sites: [],
			referenceNote: { vi: "", en: "" },
		},
	} as unknown as CompareAnalysis;

	const addon = buildResearchReportAddon({
		locale: overrides.locale ?? "vi",
		includeFinance: true,
		financeSummary: {
			monthlyRentVnd: 18_000_000,
			fixedCostVnd: 45_000_000,
			variableCostPerOrderVnd: 12_000,
			breakEvenOrdersPerDay: 74,
		},
		siteFinance: [
			{
				label: "A · Cà phê Chân Cầu",
				monthlyRentVnd: 18_000_000,
				fixedCostVnd: 45_000_000,
				variableCostPerOrderVnd: 12_000,
				breakEvenOrdersPerDay: 74,
				breakEvenOrdersPerMonth: 2220,
				demand: 3000,
				tamVnd: null,
				samVnd: null,
				somVnd: null,
				sellableOrdersPerMonth: 3000,
				surplus: 16_125_000,
			},
		],
	});

	return {
		title: "Tóm tắt quyết định mặt bằng Huế — Quán cà phê",
		createdAt: "2026-12-22T17:30:00.000Z",
		locale: "vi",
		analysis,
		top: null,
		map: null,
		includeComparison: true,
		includeMethod: false,
		includeFinance: true,
		researchAddon: addon,
		...overrides,
	};
}

/**
 * Extracts decompressed PDF page content stream bytes + raw PDF string for
 * deterministic inspection without relying on external CLI binaries.
 */
async function inspectPdfContentStreams(bytes: Uint8Array): Promise<{
	pageCount: number;
	width: number;
	height: number;
	streamCount: number;
	totalStreamBytes: number;
	rawAscii: string;
}> {
	const doc = await PDFDocument.load(bytes);
	const page = doc.getPage(0);
	let streamCount = 0;
	let totalStreamBytes = 0;
	const decodedChunks: string[] = [];

	for (const [, obj] of doc.context.enumerateIndirectObjects()) {
		if (obj instanceof PDFRawStream) {
			const filter = obj.dict.get(PDFName.of("Filter"));
			let data = obj.contents;
			if (filter && filter.toString() === "/FlateDecode") {
				try {
					data = new Uint8Array(inflateSync(data));
				} catch {
					// keep raw if non-zlib stream
				}
			}
			const text = new TextDecoder("latin1").decode(data);
			// Page content streams contain BT / ET / Tj / TJ operators.
			if (text.includes("BT") && text.includes("ET")) {
				streamCount += 1;
				totalStreamBytes += data.byteLength;
				decodedChunks.push(text);
			}
		}
	}

	return {
		pageCount: doc.getPageCount(),
		width: page.getWidth(),
		height: page.getHeight(),
		streamCount,
		totalStreamBytes,
		rawAscii: decodedChunks.join("\n"),
	};
}

describe("F09: Flood disruption arithmetic on channel finance", () => {
	test("30 -> 23 open days scales revenue, platform fee, and packaging by exact 23/30 while keeping rent & fixed cost unchanged", () => {
		const before = channelFinanceReadout(baseChannelInput);
		const disrupted = applyFloodDisruption(baseChannelInput, {
			disruptionDays: 7,
		});
		const after = channelFinanceReadout(disrupted);

		expect(disrupted.openDays).toBe(23);
		expect(disrupted.dailyOrders).toBe(baseChannelInput.dailyOrders);
		expect(disrupted.monthlyRent).toBe(baseChannelInput.monthlyRent);
		expect(disrupted.monthlyFixedCost).toBe(baseChannelInput.monthlyFixedCost);

		expect(after.monthlyRevenue).toBe((before.monthlyRevenue ?? 0) * (23 / 30));
		expect(after.monthlyPlatformFee).toBe(
			(before.monthlyPlatformFee ?? 0) * (23 / 30),
		);
		expect(after.monthlyPackagingCost).toBe(
			(before.monthlyPackagingCost ?? 0) * (23 / 30),
		);
		// Break-even daily orders increases because fixed cost is spread over fewer open days.
		expect(after.breakEvenDailyOrders).toBeGreaterThan(
			before.breakEvenDailyOrders ?? 0,
		);
		// Rent sensitivity base row preserves monthlyRent and monthlyFixedCost strictly.
		const sensitivity = channelRentSensitivity(disrupted, 0);
		expect(sensitivity).not.toBeNull();
		const baseRow = sensitivity?.rows.find((r) => r.rentChangePercent === 0);
		expect(baseRow?.monthlyRent).toBe(baseChannelInput.monthlyRent);
		expect(baseRow?.monthlyFixedCost).toBe(baseChannelInput.monthlyFixedCost);
	});

	test("orderDeltaPct scales dailyOrders and clamps safely", () => {
		const down = applyFloodDisruption(baseChannelInput, {
			disruptionDays: 5,
			orderDeltaPct: -20,
		});
		expect(down.openDays).toBe(25);
		expect(down.dailyOrders).toBe(80);
		expect(down.monthlyRent).toBe(baseChannelInput.monthlyRent);
		expect(down.monthlyFixedCost).toBe(baseChannelInput.monthlyFixedCost);

		const up = applyFloodDisruption(baseChannelInput, {
			disruptionDays: 0,
			orderDeltaPct: 15,
		});
		expect(up.openDays).toBe(30);
		expect(up.dailyOrders).toBeCloseTo(115, 6);

		const floored = applyFloodDisruption(baseChannelInput, {
			disruptionDays: 40,
			orderDeltaPct: -150,
		});
		expect(floored.openDays).toBe(1);
		expect(floored.dailyOrders).toBe(0);

		const negativeDays = applyFloodDisruption(baseChannelInput, {
			disruptionDays: -5,
		});
		expect(negativeDays.openDays).toBe(30);
	});

	test("preserves invalid openDays (0 and 35) so channelFinanceReadout reports days validation problem", () => {
		const zeroDisrupted = applyFloodDisruption(
			{ ...baseChannelInput, openDays: 0 },
			{ disruptionDays: 5 },
		);
		expect(zeroDisrupted.openDays).toBe(0);
		expect(channelFinanceReadout(zeroDisrupted).problems).toEqual(["days"]);

		const overDisrupted = applyFloodDisruption(
			{ ...baseChannelInput, openDays: 35 },
			{ disruptionDays: 5 },
		);
		expect(overDisrupted.openDays).toBe(35);
		expect(channelFinanceReadout(overDisrupted).problems).toEqual(["days"]);
	});
});

describe("F10: One-page A4 decision brief PDF", () => {
	test("formats filename with Vietnam local date, industry slug, and rounded metres", () => {
		const snapshot = makeDecisionSnapshot({
			createdAt: "2026-12-22T17:30:00.000Z",
		});
		expect(onePageDecisionFileName(snapshot)).toBe(
			"Hue-Decision-Brief_cafe_500m_2026-12-23.pdf",
		);
	});

	test("produces strictly 1 A4 page with embedded BeVietnamPro fonts for includeFinance=true and includeFinance=false", async () => {
		const withFinance = makeDecisionSnapshot({ includeFinance: true });
		const withoutFinance = makeDecisionSnapshot({ includeFinance: false });

		const bytesWith = await buildOnePageDecisionPdf(withFinance, fonts);
		const bytesWithout = await buildOnePageDecisionPdf(withoutFinance, fonts);

		expect(new TextDecoder().decode(bytesWith.slice(0, 5))).toBe("%PDF-");
		expect(new TextDecoder().decode(bytesWithout.slice(0, 5))).toBe("%PDF-");
		expect(bytesWith.byteLength).toBeGreaterThan(10_000);
		expect(bytesWithout.byteLength).toBeGreaterThan(10_000);

		const infoWith = await inspectPdfContentStreams(bytesWith);
		const infoWithout = await inspectPdfContentStreams(bytesWithout);

		expect(infoWith.pageCount).toBe(1);
		expect(infoWithout.pageCount).toBe(1);
		expect(infoWith.width).toBeCloseTo(595.28, 1);
		expect(infoWith.height).toBeCloseTo(841.89, 1);
		expect(infoWithout.width).toBeCloseTo(595.28, 1);
		expect(infoWithout.height).toBeCloseTo(841.89, 1);

		// Including the finance band adds drawing operations to the single page stream.
		expect(infoWith.totalStreamBytes).toBeGreaterThan(
			infoWithout.totalStreamBytes,
		);

		// Private notes & phone numbers must never appear anywhere in the raw PDF bytes.
		const rawWithText = new TextDecoder("latin1").decode(bytesWith);
		const rawWithoutText = new TextDecoder("latin1").decode(bytesWithout);
		expect(rawWithText).not.toContain("0905123456");
		expect(rawWithoutText).not.toContain("0905123456");
		expect(infoWith.rawAscii).not.toContain("0905123456");
		expect(infoWithout.rawAscii).not.toContain("0905123456");

		// If pdftotext is available, also verify decoded UTF-8 text explicitly.
		const pdftotext = Bun.which("pdftotext");
		if (pdftotext) {
			const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
			const { tmpdir } = await import("node:os");
			const extract = (bytes: Uint8Array) => {
				const dir = mkdtempSync(join(tmpdir(), "hue-onepage-"));
				try {
					const file = join(dir, "brief.pdf");
					writeFileSync(file, bytes);
					const res = Bun.spawnSync([pdftotext, "-enc", "UTF-8", file, "-"], {
						stdout: "pipe",
						stderr: "pipe",
					});
					return res.stdout.toString().replace(/\s+/g, " ").trim();
				} finally {
					rmSync(dir, { recursive: true, force: true });
				}
			};
			const textWith = extract(bytesWith);
			const textWithout = extract(bytesWithout);
			expect(textWith).toContain("Trang 1 / 1");
			expect(textWithout).toContain("Trang 1 / 1");
			expect(textWith).toContain("18.000.000 ₫");
			expect(textWithout).not.toContain("18.000.000 ₫");
			expect(textWithout).not.toContain("Hòa vốn & tài chính");
			expect(textWith).not.toContain("0905123456");
			expect(textWithout).not.toContain("0905123456");
			expect(textWith).not.toContain("Ghi chú mật riêng tư");
			expect(textWithout).not.toContain("Ghi chú mật riêng tư");
		}
	});

	test("renders English 1-page A4 decision brief cleanly", async () => {
		const snapshot = makeDecisionSnapshot({
			locale: "en",
			title: "Huế Site Decision Brief — Cafés",
			includeFinance: false,
		});
		const bytes = await buildOnePageDecisionPdf(snapshot, fonts);
		const doc = await PDFDocument.load(bytes);
		expect(doc.getPageCount()).toBe(1);
		expect(bytes.byteLength).toBeGreaterThan(10_000);
	});
});
