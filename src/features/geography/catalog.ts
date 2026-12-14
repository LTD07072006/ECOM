import { reportUnavailable } from "../../lib/api-operations";
import {
	type CatalogSummary,
	type ComparableCatalogResult,
	checkDatabaseReadiness,
	type DatabaseSearchOptions,
	loadComparableDatabaseCatalog,
	loadDatabaseCatalog,
	loadDatabaseCatalogSummary,
	type SearchGeographiesResult,
	searchDatabaseGeographies,
} from "./database-repository";
import {
	isLocalDemoCatalogEnabled,
	loadLocalBundleCatalog,
	loadLocalBundleComparableCatalog,
	loadLocalBundleSummary,
	searchLocalBundleGeographies,
} from "./local-bundle";
import type { Catalog, Geography } from "./types";

export function canUseDecisionCatalog(catalog: Catalog): boolean {
	return (
		(catalog.mode === "database" || catalog.mode === "demo") &&
		catalog.publicationStatus === "published"
	);
}

export async function loadPublicCatalog(
	geoIds?: string[],
	includeObservations = true,
	level?: Geography["level"],
): Promise<Catalog> {
	try {
		const catalog = await loadDatabaseCatalog(
			geoIds,
			includeObservations,
			level,
		);
		if (catalog.publicationStatus !== "published") {
			if (isLocalDemoCatalogEnabled())
				return loadLocalBundleCatalog(geoIds, includeObservations, level);
			reportUnavailable("catalog");
		}
		return catalog;
	} catch {
		if (isLocalDemoCatalogEnabled())
			return loadLocalBundleCatalog(geoIds, includeObservations, level);
		reportUnavailable("database");
		reportUnavailable("catalog");
		return {
			mode: "unavailable",
			publicationStatus: "unavailable",
			source: null,
			geographies: [],
			observations: [],
		};
	}
}

export async function loadComparablePublicCatalog(
	geoIds: string[],
	period?: string,
): Promise<ComparableCatalogResult> {
	try {
		const catalog = await loadComparableDatabaseCatalog(geoIds, period);
		if (catalog.publicationStatus !== "published") {
			if (isLocalDemoCatalogEnabled())
				return loadLocalBundleComparableCatalog(geoIds, period);
			reportUnavailable("catalog");
		}
		return catalog;
	} catch {
		if (isLocalDemoCatalogEnabled())
			return loadLocalBundleComparableCatalog(geoIds, period);
		reportUnavailable("database");
		reportUnavailable("catalog");
		return {
			mode: "unavailable",
			publicationStatus: "unavailable",
			source: null,
			geographies: [],
			observations: [],
			availablePeriods: [],
			selectedPeriod: period ?? null,
		};
	}
}

export async function checkPublicReadiness(): Promise<{
	mode: Catalog["mode"];
	publicationStatus: Catalog["publicationStatus"];
}> {
	try {
		const status = await checkDatabaseReadiness();
		if (status.publicationStatus !== "published") {
			if (isLocalDemoCatalogEnabled()) {
				const summary = loadLocalBundleSummary();
				return {
					mode: summary.mode,
					publicationStatus: summary.publicationStatus,
				};
			}
			reportUnavailable("catalog");
		}
		return status;
	} catch {
		if (isLocalDemoCatalogEnabled()) {
			const summary = loadLocalBundleSummary();
			return {
				mode: summary.mode,
				publicationStatus: summary.publicationStatus,
			};
		}
		reportUnavailable("database");
		reportUnavailable("catalog");
		return {
			mode: "unavailable",
			publicationStatus: "unavailable",
		};
	}
}

export async function loadPublicCatalogSummary(): Promise<CatalogSummary> {
	try {
		const summary = await loadDatabaseCatalogSummary();
		if (summary.publicationStatus !== "published") {
			if (isLocalDemoCatalogEnabled()) return loadLocalBundleSummary();
			reportUnavailable("catalog");
		}
		return summary;
	} catch {
		if (isLocalDemoCatalogEnabled()) return loadLocalBundleSummary();
		reportUnavailable("database");
		reportUnavailable("catalog");
		return {
			mode: "unavailable",
			publicationStatus: "unavailable",
			dataset: null,
			coverage: {
				communes: 0,
				total: 0,
				pointOnly: 0,
				boundaryReady: 0,
				publicBoundaryAvailable: false,
			},
		};
	}
}

export async function searchPublicGeographies(
	options: DatabaseSearchOptions,
): Promise<SearchGeographiesResult> {
	try {
		const result = await searchDatabaseGeographies(options);
		if (result.publicationStatus !== "published") {
			if (isLocalDemoCatalogEnabled())
				return searchLocalBundleGeographies(options);
			reportUnavailable("catalog");
		}
		return result;
	} catch {
		if (isLocalDemoCatalogEnabled())
			return searchLocalBundleGeographies(options);
		reportUnavailable("database");
		reportUnavailable("catalog");
		return {
			mode: "unavailable",
			publicationStatus: "unavailable",
			dataset: null,
			geographies: [],
		};
	}
}
