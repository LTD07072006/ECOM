import "dotenv/config";
import { databasePool } from "../src/db/pool";
import { aiConfigured } from "../src/features/ai/client";
import { extractFromPdf, parkSpecsSchema } from "../src/features/ai/extraction";
import { interpretQuery } from "../src/features/ai/screening";
import { sectorScenarios, type SectorId } from "../src/features/decision/model";
import {
	emptyEvidenceDraft,
	scenarioSurveyEvidence,
} from "../src/features/decision/scenario-evidence";
import { loadPublishedSurveyStudies } from "../src/features/decision/survey-evidence-repository";
import { projectEmailDeliveryConfigured } from "../src/features/monitoring/email";
import {
	loadValhallaContours,
	valhallaConfig,
	valhallaHasLiveTraffic,
} from "../src/features/site-visit/valhalla";
import { wemapRoutingToken } from "../src/features/site-visit/wemap-config";
import { mailTransport } from "../src/lib/mail";

const sample = { longitude: 105.8542, latitude: 21.0285 }; // Public Hoan Kiem Lake landmark.

function samplePdf() {
	const content =
		"BT /F1 12 Tf 24 240 Td (ECOM Test Park: Power capacity is 20 MVA.) Tj ET";
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 450 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
		`<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
	];
	let pdf = "%PDF-1.4\n";
	const offsets = objects.map((object, index) => {
		const offset = pdf.length;
		pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
		return offset;
	});
	const start = pdf.length;
	pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
	return new TextEncoder().encode(pdf);
}

async function probe(configured: boolean, check: () => Promise<boolean>) {
	if (!configured) return "not_configured";
	try {
		return (await check()) ? "passed" : "failed";
	} catch {
		return "failed";
	}
}

async function probeWemap() {
	const key = wemapRoutingToken();
	if (!key) return false;
	// Never print vendor error messages, which may contain request URLs.
	const { default: wemap } = await import("wemap-gl-js");
	const we = wemap.weRoutingProvider({ apiKey: key, version: 2 });
	const routes = await we.getRoute(
		[
			[sample.longitude, sample.latitude],
			[105.815, 21.0358],
		],
		{
			apiKey: key,
			profile: "driving",
			language: "vi",
		},
	);
	return routes.length > 0;
}

const sql = databasePool();
try {
	const args = process.argv.slice(2);
	if (args.some((arg) => arg !== "--probe" && arg !== "--strict"))
		throw new Error("Usage: bun run ops:readiness [--probe] [--strict]");
	const [counts] = await sql<
		{
			survey: number;
			verifiedSurvey: number;
			parcels: number;
			recentParcels: number;
			demoParcels: number;
			flood: number;
			demoFlood: number;
		}[]
	>`
		select
			(select count(*)::int from market_entry.survey_studies where publication_status = 'published') as survey,
			(select count(*)::int from market_entry.survey_studies where publication_status = 'published'
				and not is_demo and verified_at is not null) as "verifiedSurvey",
			(select count(*)::int from market_entry.industrial_parcels p
				join market_entry.industrial_parks k using (park_id)
				where not p.is_demo and not k.is_demo and k.provenance is not null) as parcels,
			(select count(*)::int from market_entry.industrial_parcels p
				join market_entry.industrial_parks k using (park_id)
				where not p.is_demo and not k.is_demo and k.provenance is not null and p.confirmed_at between
				current_date - interval '90 days' and current_date) as "recentParcels",
			(select count(*)::int from market_entry.industrial_parcels where is_demo) as "demoParcels",
			(select count(*)::int from market_entry.flood_sources where not is_demo and provenance is not null) as flood,
			(select count(*)::int from market_entry.flood_sources where is_demo) as "demoFlood"`;
	const surveys = await loadPublishedSurveyStudies();
	const eligibleDemandSectors = (
		Object.keys(sectorScenarios) as SectorId[]
	).filter((sector) => {
		const evidence = scenarioSurveyEvidence(
			surveys,
			emptyEvidenceDraft,
			[],
			sector,
			"",
		);
		const reference = evidence.demandAssessment.reference;
		return reference.status === "ready" && reference.mode === "verified";
	});
	const valhalla = valhallaConfig();
	const providers = {
		wemapRouting: Boolean(wemapRoutingToken()),
		wemapPrivateCredential: Boolean(process.env.WEMAP_SERVER_TOKEN?.trim()),
		valhalla: valhalla
			? valhalla.demo
				? "demo"
				: "managed"
			: "not_configured",
		liveTrafficRequested: Boolean(valhalla?.trafficRequested),
		anthropic: aiConfigured(),
		mailTransport: mailTransport(),
		projectEmail: projectEmailDeliveryConfigured(),
	};
	const report: Record<string, unknown> = {
		counts,
		eligibleDemandSectors,
		providers,
		humanAcceptance: "pending",
	};
	let failedProbes = false;
	if (args.includes("--probe")) {
		const [wemap, driveTime, aiSearch, aiExtraction, liveTrafficFeed] =
			await Promise.all([
				probe(providers.wemapRouting, async () => {
					let timer: ReturnType<typeof setTimeout> | undefined;
					try {
						return await Promise.race([
							probeWemap(),
							new Promise<boolean>((resolve) => {
								timer = setTimeout(() => resolve(false), 10_000);
								timer.unref();
							}),
						]);
					} finally {
						clearTimeout(timer);
					}
				}),
				probe(Boolean(valhalla), async () =>
					Boolean(
						valhalla &&
							(
								await loadValhallaContours(
									valhalla,
									sample,
									AbortSignal.timeout(10_000),
								)
							).length === 3,
					),
				),
				probe(providers.anthropic, async () => {
					const parsed = await interpretQuery(
						"Nhà xưởng tối thiểu 2000 m² tại Hải Phòng",
						true,
					);
					return parsed.parser !== "rules" && parsed.request.minAreaM2 === 2000;
				}),
				probe(providers.anthropic, async () => {
					const { output } = await extractFromPdf(
						samplePdf(),
						"Extract only the park name and power in MVA. Quote the source with its page number.",
						parkSpecsSchema,
					);
					return (
						output.powerCapacityMva === 20 &&
						output.evidence.some(
							({ page, quote }) => page === 1 && quote.includes("20 MVA"),
						)
					);
				}),
				probe(providers.liveTrafficRequested, async () =>
					Boolean(valhalla && (await valhallaHasLiveTraffic(valhalla))),
				),
			]);
		failedProbes = [
			wemap,
			driveTime,
			aiSearch,
			aiExtraction,
			liveTrafficFeed,
		].some((result) => result !== "passed");
		report.probes = {
			wemap,
			driveTime,
			aiSearch,
			aiExtraction,
			liveTrafficFeed,
			email: "not_sent",
		};
	}
	console.log(JSON.stringify(report, null, 2));
	if (
		args.includes("--strict") &&
		(failedProbes ||
			!counts.verifiedSurvey ||
			!eligibleDemandSectors.length ||
			!counts.recentParcels ||
			!counts.flood ||
			!providers.projectEmail ||
			!providers.wemapPrivateCredential ||
			!providers.anthropic ||
			!providers.liveTrafficRequested)
	) {
		process.exitCode = 2;
	}
} catch (cause) {
	console.error(
		"Operational readiness could not be evaluated.",
		cause instanceof Error ? cause.name : "UnknownError",
	);
	process.exitCode = 1;
} finally {
	await sql.end();
}
