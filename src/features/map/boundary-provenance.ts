import manifest from "../../../data/sprint1/manifest.json";
import type { DatasetMetadata } from "../geography/types";

export function boundaryProvenance(dataset?: DatasetMetadata | null) {
	const fallback = manifest.boundaries;
	const source = dataset?.source ?? fallback.source;
	return {
		publisher: source.publisher,
		title: source.title,
		version: dataset?.version ?? fallback.version,
		dataAsOf: dataset?.dataAsOf ?? fallback.dataAsOf,
		citation: source.citation,
		license: source.license,
		licenseUrl:
			source.license === "CC BY 3.0 IGO"
				? "https://creativecommons.org/licenses/by/3.0/igo/"
				: source.url,
		sourceUrl: source.url,
	};
}
