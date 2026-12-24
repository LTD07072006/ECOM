/**
 * P1-03 — Official deterministic reproduction script for the Huế café case study.
 *
 * Reads `public/hue/*.geojson`, invokes the real scoring/comparison/ranking
 * functions in `src/features/hue/`, replays the in-memory OSM defect simulation
 * (S0–S3: -6 mislabeled cafés, +3 missing major cafés), and writes:
 *   - `docs/research/hue-case-study-repro.json`
 *   - `docs/research/hue-case-study-repro.csv`
 *
 * Compatible with both pre-P0-02 and post-P0-02 `TopRun` / `TopSite` shapes
 * (`smoothedScore`, `rawScore`, `confidence`, `rankingFormulaVersion`,
 * `lowEvidenceSites`, `lowEvidenceCount`).
 *
 * Usage:
 *   bun run scripts/hue/reproduce-case-study.ts
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	CASE_STUDY_CANDIDATES,
	CASE_STUDY_META,
	FLOOD_RISK_NOTES,
	LANDLORD_CHECKLIST,
	OSM_COVERAGE_STATS,
	PRICE_SEGMENT_SUMMARY,
	REMOTE_GROUND_TRUTH_SAMPLES,
	RENT_SEGMENT_BENCHMARKS,
	SECONDARY_RESEARCH_DISCLOSURE,
	VERIFIED_CAFE_COMPETITORS,
	VERIFIED_OSM_MISLABELED_CAFE_IDS,
	VERIFIED_OSM_MISSING_CAFES,
	VERIFIED_RENTAL_PREMISES,
} from "../../src/features/hue/case-study-data";
import {
	buildCompareAnalysis,
	type CompareSiteInput,
} from "../../src/features/hue/compare-analysis";
import { layerVersion } from "../../src/features/hue/dataset-version";
import type { Data, Dataset } from "../../src/features/hue/model";
import {
	compareDemandNormalization,
	DEMAND_NORM_FORMULA_VERSION,
	DEMAND_SUB_WEIGHT_PRESETS,
} from "../../src/features/hue/site-demand-sensitivity";
import {
	rankTopSites,
	type TopRun,
	type TopSite,
} from "../../src/features/hue/site-ranking";
import {
	defaultSiteWeights,
	SITE_FORMULA_VERSION,
	SITE_REFERENCE_UNIT,
	type SitePin,
	scoreSitesDetailed,
} from "../../src/features/hue/site-score";
import { sensitivityLabel } from "../../src/features/hue/site-sensitivity";

const ROOT = join(import.meta.dir, "..", "..");
const HUE_DIR = join(ROOT, "public", "hue");
const OUT_DIR = join(ROOT, "docs", "research");
const OUT_JSON = join(OUT_DIR, "hue-case-study-repro.json");
const OUT_CSV = join(OUT_DIR, "hue-case-study-repro.csv");

const LAYER_KEYS: readonly Dataset[] = [
	"city",
	"wards",
	"roads",
	"pois",
	"companies",
];

const RADII = [0.5, 1.0] as const;

type P02TopSiteFields = {
	rawScore?: number;
	smoothedScore?: number;
	rankingFormulaVersion?: string;
	confidence?: {
		score: number;
		tier: string;
		reasons: string[];
		recordedSameIndustry: number;
		referencePoiCount: number;
	};
};

type P02TopRunFields = {
	lowEvidenceSites?: TopSite[];
	lowEvidenceCount?: number;
};

type SerializedTopSite = {
	rank: number;
	id: string;
	name: string;
	wardCode: string;
	wardName: string;
	lon: number;
	lat: number;
	scoreRaw: number | null;
	rawScore: number | null;
	smoothedScore: number | null;
	rankingFormulaVersion: string | null;
	confidenceTier: string | null;
	confidenceScore: number | null;
	confidenceReasons: string[];
	demandPct: number | null;
	competitionPct: number | null;
	accessPct: number | null;
	matchedPoiCount: number | null;
	companies: number | null;
	proxyRaw: number | null;
	thinSample: boolean;
};

function round(value: number | null | undefined, digits = 4): number | null {
	if (typeof value !== "number" || !Number.isFinite(value)) return null;
	const factor = 10 ** digits;
	return Math.round(value * factor) / factor;
}

function serializeTopSite(site: TopSite): SerializedTopSite {
	const ext = site as TopSite & P02TopSiteFields;
	return {
		rank: site.rank,
		id: site.id,
		name: site.name,
		wardCode: site.wardCode,
		wardName: site.wardName,
		lon: site.lon,
		lat: site.lat,
		scoreRaw: round(site.result.scoreRaw),
		rawScore: round(ext.rawScore ?? site.result.scoreRaw),
		smoothedScore: round(ext.smoothedScore ?? null),
		rankingFormulaVersion: ext.rankingFormulaVersion ?? null,
		confidenceTier: ext.confidence?.tier ?? null,
		confidenceScore: round(ext.confidence?.score ?? null, 2),
		confidenceReasons: ext.confidence?.reasons ?? [],
		demandPct: round(site.result.percentilesRaw?.demand ?? null),
		competitionPct: round(site.result.percentilesRaw?.competition ?? null),
		accessPct: round(site.result.percentilesRaw?.access ?? null),
		matchedPoiCount: site.result.matchedPoiCount ?? null,
		companies: site.result.companies ?? null,
		proxyRaw: round(site.result.proxyRaw ?? null, 2),
		thinSample: site.result.thinSample,
	};
}

function serializeTopRun(run: TopRun) {
	const ext = run as TopRun & P02TopRunFields;
	const lowEvidenceSites = Array.isArray(ext.lowEvidenceSites)
		? ext.lowEvidenceSites.map(serializeTopSite)
		: [];
	return {
		key: run.key,
		dataVersion: run.dataVersion,
		formulaVersion: run.formulaVersion,
		industry: run.industry,
		radiusKm: run.radiusKm,
		wardCode: run.wardCode,
		wardName: run.wardName,
		examined: run.examined,
		valid: run.valid,
		scored: run.scored,
		eligible: run.eligible,
		skipped: run.skipped,
		minDistanceM: run.minDistanceM,
		sites: run.sites.map(serializeTopSite),
		lowEvidenceCount:
			typeof ext.lowEvidenceCount === "number" ? ext.lowEvidenceCount : null,
		lowEvidenceSites,
	};
}

function buildScenarioPois(
	basePois: GeoJSON.FeatureCollection,
	removeMislabeled: boolean,
	addMissing: boolean,
): GeoJSON.FeatureCollection {
	const removeSet = new Set(
		removeMislabeled ? VERIFIED_OSM_MISLABELED_CAFE_IDS : [],
	);
	const features = basePois.features.filter((feature) => {
		const id = feature.properties?.id;
		return !(typeof id === "string" && removeSet.has(id));
	});

	if (addMissing) {
		for (const seed of VERIFIED_OSM_MISSING_CAFES) {
			features.push({
				type: "Feature",
				geometry: {
					type: "Point",
					coordinates: [seed.lon, seed.lat],
				},
				properties: {
					id: seed.id,
					name: seed.name,
					group: "food",
					kind: "cafe",
					address: seed.address,
					openingHours: null,
					verification: "remote-verified-simulation",
				},
			});
		}
	}

	return {
		type: "FeatureCollection",
		features,
	};
}

function csvCell(value: unknown): string {
	if (value === null || value === undefined) return "";
	const str = String(value);
	if (/[",\n\r]/.test(str)) {
		return `"${str.replace(/"/g, '""')}"`;
	}
	return str;
}

function formatRankOrder(
	rows: readonly { code: string; score: number | null }[],
): string {
	const sorted = [...rows].sort(
		(a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity),
	);
	const parts: string[] = [];
	for (let i = 0; i < sorted.length; i += 1) {
		if (i > 0) {
			const prev = sorted[i - 1].score;
			const curr = sorted[i].score;
			if (prev !== null && curr !== null && Math.abs(prev - curr) <= 1e-6) {
				parts.push("=");
			} else {
				parts.push(">");
			}
		}
		parts.push(sorted[i].code);
	}
	return parts.join(" ");
}

async function loadPublishedData(): Promise<Data> {
	const data: Data = {};
	for (const key of LAYER_KEYS) {
		data[key] = (await Bun.file(
			join(HUE_DIR, `${key}.geojson`),
		).json()) as GeoJSON.FeatureCollection;
	}
	data.version = await layerVersion(HUE_DIR);
	return data;
}

async function main() {
	const data = await loadPublishedData();
	const basePois = data.pois;
	if (
		!basePois ||
		!data.wards ||
		!data.roads ||
		!data.companies ||
		!data.city
	) {
		throw new Error(
			"Missing one or more required GeoJSON layers in public/hue/",
		);
	}

	const weights = defaultSiteWeights(CASE_STUDY_META.industry);
	const pins: SitePin[] = CASE_STUDY_CANDIDATES.map((candidate) => ({
		lon: candidate.coords.lon,
		lat: candidate.coords.lat,
		name: candidate.name,
	}));
	const compareSites: CompareSiteInput[] = CASE_STUDY_CANDIDATES.map(
		(candidate) => ({
			letter: candidate.code,
			name: candidate.name,
			lon: candidate.coords.lon,
			lat: candidate.coords.lat,
		}),
	);

	const abort = new AbortController();
	const noopProgress = () => {};

	const candidatesByRadius: Record<
		string,
		Array<{
			code: string;
			name: string;
			osmId: string;
			address: string;
			lon: number;
			lat: number;
			scoreV2: number | null;
			demandPct: number | null;
			competitionPct: number | null;
			accessPct: number | null;
			cafesOsm: number | null;
			broadGroupCount: number | null;
			companies: number | null;
			proxyRaw: number | null;
			mainRoads: number | null;
			localRoads: number | null;
			thinSample: boolean;
			wardShares: Array<{ code: string; name: string; sharePct: number }>;
		}>
	> = {};

	const compareByRadius: Record<
		string,
		{
			verdictKind: string;
			verdictLeader: string | null;
			verdictRunnerUp: string | null;
			marginRaw: number | null;
			headlineVi: string;
			headlineEn: string;
			matrixSummary: {
				totalValid: number;
				ties: number;
				winsByLetter: Record<string, number>;
			};
			matrixCells: Array<{
				radiusKm: number;
				weightsLabel: string;
				leader: string | null;
				marginRaw: number | null;
				tieLetters: string[];
			}>;
		}
	> = {};

	const demandNormByRadius: Record<
		string,
		Array<{
			subWeights: { pop: number; sites: number };
			formulaVersion: string;
			referenceCount: number;
			v2Leader: string | null;
			normLeader: string | null;
			rankChanged: boolean;
			v2MarginRaw: number | null;
			normMarginRaw: number | null;
			rows: Array<{
				siteId: string;
				label: string;
				v2ScoreRaw: number | null;
				normScoreRaw: number | null;
				pPop: number | null;
				pSites: number | null;
				v2DemandPct: number | null;
				normDemandPct: number | null;
				deltaScore: number | null;
			}>;
		}>
	> = {};

	const top5Citywide: Record<string, ReturnType<typeof serializeTopRun>> = {};
	const top5ThuanHoa: Record<string, ReturnType<typeof serializeTopRun>> = {};

	for (const radiusKm of RADII) {
		const rKey = `${radiusKm}km`;
		const detailed = scoreSitesDetailed(
			data,
			pins,
			CASE_STUDY_META.industry,
			radiusKm,
			weights,
		);
		candidatesByRadius[rKey] = detailed.map((res, index) => {
			const candidate = CASE_STUDY_CANDIDATES[index];
			return {
				code: candidate.code,
				name: candidate.name,
				osmId: candidate.osmId,
				address: candidate.address,
				lon: candidate.coords.lon,
				lat: candidate.coords.lat,
				scoreV2: round(res.scoreRaw),
				demandPct: round(res.percentilesRaw?.demand ?? null),
				competitionPct: round(res.percentilesRaw?.competition ?? null),
				accessPct: round(res.percentilesRaw?.access ?? null),
				cafesOsm: res.matchedPoiCount ?? null,
				broadGroupCount: res.broadGroupCount ?? null,
				companies: res.companies ?? null,
				proxyRaw: round(res.proxyRaw ?? null, 2),
				mainRoads: res.main ?? null,
				localRoads: res.local ?? null,
				thinSample: res.thinSample,
				wardShares: res.wardShares.map((w) => ({
					code: w.code,
					name: w.name,
					sharePct: round(w.share * 100, 2) ?? 0,
				})),
			};
		});

		const analysis = buildCompareAnalysis({
			data,
			sites: compareSites,
			industry: CASE_STUDY_META.industry,
			radiusKm,
			weights,
		});
		const winsByLetter: Record<string, number> = { A: 0, B: 0, C: 0 };
		let totalValid = 0;
		let ties = 0;
		const matrixCells: Array<{
			radiusKm: number;
			weightsLabel: string;
			leader: string | null;
			marginRaw: number | null;
			tieLetters: string[];
		}> = [];
		for (const row of analysis.matrix.rows) {
			for (const cell of row.cells) {
				if (cell.status === "lead" && cell.leader) {
					totalValid += 1;
					winsByLetter[cell.leader.letter] =
						(winsByLetter[cell.leader.letter] ?? 0) + 1;
				} else if (cell.status === "tie") {
					totalValid += 1;
					ties += 1;
				}
				matrixCells.push({
					radiusKm: row.radiusKm,
					weightsLabel: sensitivityLabel(cell.weights),
					leader: cell.leader?.letter ?? null,
					marginRaw: round(cell.marginRaw),
					tieLetters: cell.tiedLeaders.map((entry) => entry.letter),
				});
			}
		}
		compareByRadius[rKey] = {
			verdictKind: analysis.verdict.state,
			verdictLeader: analysis.verdict.leader?.letter ?? null,
			verdictRunnerUp: analysis.verdict.runnerUp?.letter ?? null,
			marginRaw: round(analysis.verdict.marginRaw),
			headlineVi: analysis.verdict.headline.vi,
			headlineEn: analysis.verdict.headline.en,
			matrixSummary: { totalValid, ties, winsByLetter },
			matrixCells,
		};

		demandNormByRadius[rKey] = DEMAND_SUB_WEIGHT_PRESETS.map((subWeights) => {
			const comp = compareDemandNormalization({
				data,
				results: detailed.map((res, index) => ({
					...res,
					siteId: CASE_STUDY_CANDIDATES[index].code,
					label: `${CASE_STUDY_CANDIDATES[index].code} — ${CASE_STUDY_CANDIDATES[index].name}`,
				})),
				target: CASE_STUDY_META.industry,
				radiusKm,
				weights,
				subWeights,
			});
			return {
				subWeights: comp.subWeights,
				formulaVersion: comp.formulaVersion,
				referenceCount: comp.referenceCount,
				v2Leader: comp.v2Leader,
				normLeader: comp.normLeader,
				rankChanged: comp.rankChanged,
				v2MarginRaw: round(comp.v2MarginRaw),
				normMarginRaw: round(comp.normMarginRaw),
				rows: comp.rows.map((row) => ({
					siteId: row.siteId,
					label: row.label,
					v2ScoreRaw: round(row.v2ScoreRaw),
					normScoreRaw: round(row.normScoreRaw),
					pPop: round(row.pPop),
					pSites: round(row.pSites),
					v2DemandPct: round(row.v2DemandPct),
					normDemandPct: round(row.normDemandPct),
					deltaScore: round(row.deltaScore),
				})),
			};
		});

		top5Citywide[rKey] = serializeTopRun(
			await rankTopSites(
				{
					data,
					industry: CASE_STUDY_META.industry,
					radiusKm,
					weights,
					wardCode: "",
					diverse: true,
					excludedIds: [],
				},
				abort.signal,
				noopProgress,
			),
		);

		top5ThuanHoa[rKey] = serializeTopRun(
			await rankTopSites(
				{
					data,
					industry: CASE_STUDY_META.industry,
					radiusKm,
					weights,
					wardCode: CASE_STUDY_META.wardCode,
					diverse: true,
					excludedIds: [],
				},
				abort.signal,
				noopProgress,
			),
		);
	}

	// S0–S3 in-memory OSM defect simulation (-6 mislabeled, +3 missing)
	const scenarioSpecs = [
		{
			id: "S0_baseline",
			label: "Baseline published pois.geojson",
			removeMislabeled: false,
			addMissing: false,
		},
		{
			id: "S1_minus6_mislabeled",
			label: "Remove 6 verified mislabeled kind=cafe nodes",
			removeMislabeled: true,
			addMissing: false,
		},
		{
			id: "S2_plus3_missing",
			label: "Add 3 verified missing major cafés",
			removeMislabeled: false,
			addMissing: true,
		},
		{
			id: "S3_combined_fix",
			label: "Remove 6 mislabeled AND add 3 missing cafés",
			removeMislabeled: true,
			addMissing: true,
		},
	] as const;

	const osmSimulation: Array<{
		scenario: string;
		label: string;
		poiCount: number;
		radiusKm: number;
		rankOrder: string;
		sites: Array<{
			code: string;
			name: string;
			scoreV2: number | null;
			cafesOsm: number | null;
			competitionPct: number | null;
		}>;
	}> = [];

	for (const spec of scenarioSpecs) {
		const scenarioPois = buildScenarioPois(
			basePois,
			spec.removeMislabeled,
			spec.addMissing,
		);
		const scenarioData: Data = {
			...data,
			pois: scenarioPois,
			version: `${data.version ?? "live"}:repro-${spec.id}`,
		};
		for (const radiusKm of RADII) {
			const res = scoreSitesDetailed(
				scenarioData,
				pins,
				CASE_STUDY_META.industry,
				radiusKm,
				weights,
			);
			const sites = res.map((entry, index) => ({
				code: CASE_STUDY_CANDIDATES[index].code,
				name: CASE_STUDY_CANDIDATES[index].name,
				scoreV2: round(entry.scoreRaw),
				cafesOsm: entry.matchedPoiCount ?? null,
				competitionPct: round(entry.percentilesRaw?.competition ?? null),
			}));
			osmSimulation.push({
				scenario: spec.id,
				label: spec.label,
				poiCount: scenarioPois.features.length,
				radiusKm,
				rankOrder: formatRankOrder(
					sites.map((s) => ({ code: s.code, score: s.scoreV2 })),
				),
				sites,
			});
		}
	}

	const layerCounts = {
		city: data.city.features.length,
		wards: data.wards.features.length,
		roads: data.roads.features.length,
		pois: data.pois?.features.length ?? 0,
		companies: data.companies.features.length,
		companiesSample: data.companies.features.filter(
			(f) => f.properties?.sample === true,
		).length,
		companiesReview: data.companies.features.filter(
			(f) => f.properties?.verification === "review",
		).length,
		cafesCitywide: basePois.features.filter(
			(f) => f.properties?.kind === "cafe",
		).length,
	};

	const payload = {
		meta: {
			reproducedAt: new Date().toISOString(),
			dataVersion: data.version,
			formulaVersion: SITE_FORMULA_VERSION,
			demandNormFormulaVersion: DEMAND_NORM_FORMULA_VERSION,
			referenceUnit: SITE_REFERENCE_UNIT,
			baselineCommit: CASE_STUDY_META.baselineCommit,
			baselineReferenceVersion: CASE_STUDY_META.baselineReferenceVersion,
			checkedDate: CASE_STUDY_META.checkedDate,
			wardCode: CASE_STUDY_META.wardCode,
			wardName: CASE_STUDY_META.wardName,
			industry: CASE_STUDY_META.industry,
			weights,
			layerCounts,
		},
		candidatesByRadius,
		compareByRadius,
		demandNormByRadius,
		top5Citywide,
		top5ThuanHoa,
		osmSimulation: {
			mislabeledIdsRemovedInS1S3: VERIFIED_OSM_MISLABELED_CAFE_IDS,
			missingCafesAddedInS2S3: VERIFIED_OSM_MISSING_CAFES,
			results: osmSimulation,
		},
		evidence: {
			disclosure: SECONDARY_RESEARCH_DISCLOSURE,
			osmCoverageStats: OSM_COVERAGE_STATS,
			verifiedCompetitors: VERIFIED_CAFE_COMPETITORS,
			priceSegmentSummary: PRICE_SEGMENT_SUMMARY,
			verifiedRentalPremises: VERIFIED_RENTAL_PREMISES,
			rentSegmentBenchmarks: RENT_SEGMENT_BENCHMARKS,
			floodRiskNotes: FLOOD_RISK_NOTES,
			landlordChecklist: LANDLORD_CHECKLIST,
			remoteGroundTruthSamples: REMOTE_GROUND_TRUTH_SAMPLES,
		},
	};

	// Build flat CSV for Excel / Google Sheets inspection
	const csvHeader = [
		"section",
		"scope_or_scenario",
		"radius_km",
		"code_or_rank",
		"name",
		"osm_id",
		"ward",
		"score_v2",
		"smoothed_score",
		"confidence_tier",
		"confidence_score",
		"demand_pct",
		"competition_pct",
		"access_pct",
		"cafes_osm",
		"companies",
		"proxy_population",
		"main_roads",
		"local_roads",
		"thin_sample",
		"notes",
	];
	const csvRows: unknown[][] = [csvHeader];

	for (const radiusKm of RADII) {
		const rKey = `${radiusKm}km`;
		for (const row of candidatesByRadius[rKey]) {
			csvRows.push([
				"case_study_candidate",
				"free_pin_default_weights",
				radiusKm,
				row.code,
				row.name,
				row.osmId,
				CASE_STUDY_META.wardName,
				row.scoreV2,
				"",
				"",
				"",
				row.demandPct,
				row.competitionPct,
				row.accessPct,
				row.cafesOsm,
				row.companies,
				row.proxyRaw,
				row.mainRoads,
				row.localRoads,
				row.thinSample,
				row.address,
			]);
		}

		for (const norm of demandNormByRadius[rKey]) {
			for (const row of norm.rows) {
				csvRows.push([
					"demand_norm_p13",
					`pop${norm.subWeights.pop}_sites${norm.subWeights.sites}`,
					radiusKm,
					row.siteId,
					row.label,
					"",
					CASE_STUDY_META.wardName,
					row.v2ScoreRaw,
					row.normScoreRaw,
					"",
					"",
					row.normDemandPct,
					"",
					"",
					"",
					"",
					"",
					"",
					"",
					"",
					`pPop=${row.pPop}; pSites=${row.pSites}; delta=${row.deltaScore}; rankChanged=${norm.rankChanged}`,
				]);
			}
		}

		for (const [label, run] of [
			["top5_citywide", top5Citywide[rKey]],
			["top5_thuan_hoa", top5ThuanHoa[rKey]],
		] as const) {
			for (const site of run.sites) {
				csvRows.push([
					label,
					run.wardName || "all_city",
					radiusKm,
					site.rank,
					site.name,
					site.id,
					site.wardName,
					site.scoreRaw,
					site.smoothedScore,
					site.confidenceTier,
					site.confidenceScore,
					site.demandPct,
					site.competitionPct,
					site.accessPct,
					site.matchedPoiCount,
					site.companies,
					site.proxyRaw,
					"",
					"",
					site.thinSample,
					site.rankingFormulaVersion ?? run.formulaVersion,
				]);
			}
			for (const site of run.lowEvidenceSites) {
				csvRows.push([
					`${label}_low_evidence`,
					run.wardName || "all_city",
					radiusKm,
					site.rank,
					site.name,
					site.id,
					site.wardName,
					site.scoreRaw,
					site.smoothedScore,
					site.confidenceTier,
					site.confidenceScore,
					site.demandPct,
					site.competitionPct,
					site.accessPct,
					site.matchedPoiCount,
					site.companies,
					site.proxyRaw,
					"",
					"",
					site.thinSample,
					site.confidenceReasons.join("|"),
				]);
			}
		}
	}

	for (const sim of osmSimulation) {
		for (const site of sim.sites) {
			csvRows.push([
				"osm_simulation",
				sim.scenario,
				sim.radiusKm,
				site.code,
				site.name,
				"",
				CASE_STUDY_META.wardName,
				site.scoreV2,
				"",
				"",
				"",
				"",
				site.competitionPct,
				"",
				site.cafesOsm,
				"",
				"",
				"",
				"",
				"",
				`pois=${sim.poiCount}; order=${sim.rankOrder}`,
			]);
		}
	}

	await mkdir(OUT_DIR, { recursive: true });
	await writeFile(OUT_JSON, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
	const csvText = `${csvRows.map((row) => row.map(csvCell).join(",")).join("\n")}\n`;
	await writeFile(OUT_CSV, `\uFEFF${csvText}`, "utf8");

	console.log(`Reproduced Hue cafe case study (dataVersion=${data.version})`);
	console.log(
		`Layers: wards=${layerCounts.wards}, roads=${layerCounts.roads}, pois=${layerCounts.pois}, companies=${layerCounts.companies} (sample=${layerCounts.companiesSample}, review=${layerCounts.companiesReview})`,
	);
	console.log(`Wrote JSON: ${OUT_JSON}`);
	console.log(`Wrote CSV:  ${OUT_CSV} (${csvRows.length - 1} data rows)`);
	for (const radiusKm of RADII) {
		const rKey = `${radiusKm}km`;
		const cRows = candidatesByRadius[rKey]
			.map((s) => `${s.code}=${s.scoreV2?.toFixed(2)}`)
			.join(", ");
		const t5 = top5Citywide[rKey].sites
			.map((s) => `#${s.rank} ${s.name}(${s.matchedPoiCount})`)
			.join("; ");
		console.log(`  [${rKey}] Case Study: ${cRows}`);
		console.log(`  [${rKey}] Citywide Top 5: ${t5}`);
	}
	for (const sim of osmSimulation) {
		console.log(
			`  [OSM ${sim.scenario} ${sim.radiusKm}km] pois=${sim.poiCount} order=${sim.rankOrder} (${sim.sites.map((s) => `${s.code}:${s.scoreV2?.toFixed(2)}/${s.cafesOsm}`).join(", ")})`,
		);
	}
}

await main();
