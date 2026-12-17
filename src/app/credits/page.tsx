import "../styles/read.css";
import Link from "next/link";
import { loadProvinceBoundaryDataset } from "../../features/geography/database-repository";
import { boundaryProvenance } from "../../features/map/boundary-provenance";
import {
	creditsStrings,
	odblUrl,
	openFreeMapUrl,
	osmCopyrightUrl,
	wemapUrl,
} from "../../features/map/map-attribution";
import { getI18n } from "../../lib/i18n/server";
import styles from "./credits.module.css";

export const dynamic = "force-dynamic";

export default async function CreditsPage() {
	const [{ t, uiLocale, formatDate }, dataset] = await Promise.all([
		getI18n(),
		loadProvinceBoundaryDataset().catch(() => null),
	]);
	const copy = creditsStrings(uiLocale);
	const boundary = boundaryProvenance(dataset);

	return (
		<main id="main-content" className="read-page" tabIndex={-1}>
			<article className="read-sheet">
				<div className="read-column">
					<p>
						<Link href="/hue" className="btn btn-quiet btn-sm">
							{t("common.returnToMap")}
						</Link>
					</p>
					<h1>{copy.title}</h1>
					<p>{copy.intro}</p>

					<h2>{copy.basemapHeading}</h2>
					<p>{copy.basemapIntro}</p>
					<dl className={styles.provenance}>
						<dt>
							<a href={wemapUrl}>WeMap</a>
						</dt>
						<dd>{copy.wemapBody}</dd>
						<dt>
							<a href={openFreeMapUrl}>OpenFreeMap</a>
						</dt>
						<dd>{copy.openFreeMapBody}</dd>
						<dt>
							<a href={osmCopyrightUrl}>OpenStreetMap</a>
						</dt>
						<dd>{copy.openStreetMapBody}</dd>
					</dl>
					<p>
						{copy.osmLicenseBody} <a href={odblUrl}>(ODbL)</a>.
					</p>

					<h2>{copy.boundaryHeading}</h2>
					<p>{dataset ? copy.boundaryIntro : copy.bundledBoundaryIntro}</p>
					<dl className={styles.provenance}>
						<dt>{copy.sourceLabel}</dt>
						<dd>
							{boundary.sourceUrl ? (
								<a href={boundary.sourceUrl}>{boundary.publisher}</a>
							) : (
								boundary.publisher
							)}
						</dd>
						<dt>{copy.datasetLabel}</dt>
						<dd>{boundary.title}</dd>
						<dt>{copy.versionLabel}</dt>
						<dd>{boundary.version}</dd>
						<dt>{copy.dataAsOfLabel}</dt>
						<dd>{formatDate(boundary.dataAsOf, { timeZone: "UTC" })}</dd>
						<dt>{copy.licenseLabel}</dt>
						<dd>
							{boundary.licenseUrl ? (
								<a href={boundary.licenseUrl}>{boundary.license}</a>
							) : (
								boundary.license
							)}
						</dd>
						<dt>{copy.citationLabel}</dt>
						<dd>{boundary.citation}</dd>
					</dl>
					<p>{copy.simplifiedBody}</p>
				</div>
			</article>
		</main>
	);
}
