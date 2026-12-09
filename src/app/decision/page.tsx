import nextDynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import manifest from "../../../data/sprint1/manifest.json";
import atlas from "../../features/decision/assets/vietnam-provinces.webp";
import { loadInvestmentIncentives } from "../../features/decision/investment-incentives-repository";
import { loadInvestmentOpportunities } from "../../features/decision/investment-opportunities-repository";
import { loadLegalChecklistBySector } from "../../features/decision/legal-readiness-repository";
import { loadVerifiedMarketActors } from "../../features/decision/market-actors-repository";
import { decisionIndicatorCodes } from "../../features/decision/model";
import { RetailScenario } from "../../features/decision/RetailScenario";
import { loadPublishedSurveyStudiesResult } from "../../features/decision/survey-evidence-repository";
import {
	canUseDecisionCatalog,
	loadPublicCatalog,
} from "../../features/geography/catalog";
import { getProfile } from "../../features/geography/domain";
import {
	isLocalDemoCatalogEnabled,
	loadLocalBundlePublishedSurveys,
} from "../../features/geography/local-bundle";
import { getI18n } from "../../lib/i18n/server";

export const dynamic = "force-dynamic";
const boundarySource = manifest.boundaries.source;
const EXTRA_WHITESPACE_INDICATORS = new Set([
	"POP_AVG",
	"POP_DENSITY",
	"RETAIL_PER_CAPITA",
	"URBANIZATION_RATE",
	"GRDP_PC",
	"GRDP_GROWTH",
	"ENTERPRISES_NEW",
]);
const TcoModelPanel = nextDynamic(() =>
	import("../../features/decision/TcoModelPanel").then(
		(mod) => mod.TcoModelPanel,
	),
);

export default async function DecisionPage() {
	const [
		{ t },
		catalog,
		legalChecklistBySector,
		surveyRead,
		investmentIncentives,
		investmentOpportunities,
		verifiedMarketActors,
	] = await Promise.all([
		getI18n(),
		loadPublicCatalog(undefined, true, "province"),
		loadLegalChecklistBySector(),
		loadPublishedSurveyStudiesResult(),
		loadInvestmentIncentives(),
		loadInvestmentOpportunities(),
		loadVerifiedMarketActors(),
	]);
	const provinces = catalog.geographies
		.filter((place) => place.level === "province")
		.map((place) => getProfile(catalog, place.id))
		.filter((profile) => profile !== null)
		.map((profile) => ({
			...profile,
			observations: profile.observations.filter(
				(item) =>
					decisionIndicatorCodes.has(item.indicator) ||
					EXTRA_WHITESPACE_INDICATORS.has(item.indicator),
			),
		}));
	const canScreen = canUseDecisionCatalog(catalog);
	const effectiveSurveyRead =
		(surveyRead.status === "unavailable" || surveyRead.studies.length === 0) &&
		isLocalDemoCatalogEnabled()
			? {
					status: "ok" as const,
					studies: loadLocalBundlePublishedSurveys(),
				}
			: surveyRead;
	return (
		<main id="main-content" className="decision-page" tabIndex={-1}>
			<header className="decision-page-header">
				<div className="decision-page-intro">
					<h1>{t("decision.title")}</h1>
					<p>{t("decision.lede")}</p>
					<div className="decision-page-actions">
						{canScreen && (
							<a href="#screening-title" className="btn btn-primary">
								{t("screen.run")}
							</a>
						)}
						<Link href="/" className="btn btn-secondary">
							{t("common.backToMap")}
						</Link>
					</div>
				</div>
				<div className="decision-atlas">
					<Image
						src={atlas}
						alt=""
						priority
						unoptimized
						className="decision-atlas-image"
					/>
					<div className="decision-atlas-credit">
						<a href={boundarySource.url}>{boundarySource.publisher}</a>
						{" · "}
						{boundarySource.license}
					</div>
				</div>
			</header>
			{!canScreen ? (
				<p className="banner banner--warning" role="alert">
					{t("decision.unavailable")}
				</p>
			) : (
				<RetailScenario
					provinces={provinces}
					legalChecklistBySector={legalChecklistBySector}
					surveyRead={effectiveSurveyRead}
					investmentIncentives={investmentIncentives}
					investmentOpportunities={investmentOpportunities}
					marketActors={verifiedMarketActors}
				/>
			)}
			<TcoModelPanel />
		</main>
	);
}
