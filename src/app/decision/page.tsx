import Link from "next/link";
import { loadPublicCatalog } from "../../features/geography/catalog";
import { getProfile } from "../../features/geography/domain";
import { RetailScenario } from "../../features/decision/RetailScenario";
import { TcoModelPanel } from "../../features/decision/TcoModelPanel";
import { decisionIndicatorCodes } from "../../features/decision/model";
import { loadLegalChecklistBySector } from "../../features/decision/legal-readiness-repository";
import { loadInvestmentIncentives } from "../../features/decision/investment-incentives-repository";
import { loadInvestmentOpportunities } from "../../features/decision/investment-opportunities-repository";
import { loadPublishedSurveyStudies } from "../../features/decision/survey-evidence-repository";
import { getI18n } from "../../lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function DecisionPage() {
	const [
		{ t },
		catalog,
		legalChecklistBySector,
		surveyStudies,
		investmentIncentives,
		investmentOpportunities,
	] = await Promise.all([
		getI18n(),
		loadPublicCatalog(undefined, true, "province"),
		loadLegalChecklistBySector(),
		loadPublishedSurveyStudies(),
		loadInvestmentIncentives(),
		loadInvestmentOpportunities(),
	]);
	const provinces = catalog.geographies
		.filter((place) => place.level === "province")
		.map((place) => getProfile(catalog, place.id))
		.filter((profile) => profile !== null)
		.map((profile) => ({
			...profile,
			observations: profile.observations.filter((item) =>
				decisionIndicatorCodes.has(item.indicator),
			),
		}));
	return (
		<main id="main-content" className="decision-page" tabIndex={-1}>
			<header className="decision-page-header">
				<div>
					<Link href="/" className="btn btn-quiet btn-sm">
						{t("common.backToMap")}
					</Link>
				</div>
				<h1>{t("decision.title")}</h1>
				<p>{t("decision.lede")}</p>
			</header>
			{catalog.mode !== "database" ||
			catalog.publicationStatus !== "published" ? (
				<p className="banner banner--warning" role="alert">
					{t("decision.unavailable")}
				</p>
			) : (
				<RetailScenario
					provinces={provinces}
					legalChecklistBySector={legalChecklistBySector}
					surveyStudies={surveyStudies}
					investmentIncentives={investmentIncentives}
					investmentOpportunities={investmentOpportunities}
				/>
			)}
			<TcoModelPanel />
		</main>
	);
}
