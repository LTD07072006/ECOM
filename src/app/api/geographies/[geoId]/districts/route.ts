import { withCommuneReference } from "../../../../../features/geography/commune-reference";
import {
	loadDatabaseCatalog,
	loadPublishedCommuneBoundary,
	loadPublishedProvinceCommuneBoundaries,
} from "../../../../../features/geography/database-repository";
import {
	isLocalDemoCatalogEnabled,
	loadLocalBundleCatalog,
} from "../../../../../features/geography/local-bundle";
import { getProvinceDistricts } from "../../../../../features/map/province-districts";
import {
	boundedQuery,
	observeApi,
	uuidPattern,
} from "../../../../../lib/api-operations";
import { error, json } from "../../../../../lib/http";

async function loadLocalDistricts(
	geoId: string,
	unit: string | null,
	includeBoundaries: boolean,
) {
	const catalog = loadLocalBundleCatalog();
	const province = catalog.geographies.find(
		(geography) => geography.id === geoId && geography.level === "province",
	);
	if (!province) return error("Province not found.", 404);

	const districts = getProvinceDistricts(province, catalog.geographies);
	return json({
		data: unit ? null : districts.map(withCommuneReference),
		...(!unit && includeBoundaries ? { boundaries: {} } : {}),
	});
}

export function GET(
	request: Request,
	context: { params: Promise<{ geoId: string }> },
) {
	return observeApi("profile", request, async () => {
		const { geoId } = await context.params;
		const params = boundedQuery(request, "unit", "boundaries");
		const unit = params?.get("unit");
		const boundariesParam = params?.get("boundaries");
		if (
			boundariesParam !== null &&
			boundariesParam !== undefined &&
			boundariesParam !== "0" &&
			boundariesParam !== "1"
		) {
			return error("Invalid sub-area parameters.", 400);
		}
		const includeBoundaries = boundariesParam === "1";
		if (
			!params ||
			(unit !== null && (unit === undefined || !uuidPattern.test(unit)))
		)
			return error("Invalid sub-area parameters.", 400);
		if (!uuidPattern.test(geoId)) return error("Province not found.", 404);
		try {
			const id = geoId.toLowerCase();
			const catalog = await loadDatabaseCatalog([id], false, "province");
			const province = catalog.geographies[0];
			if (!province) {
				if (isLocalDemoCatalogEnabled()) {
					return loadLocalDistricts(id, unit, includeBoundaries);
				}
				return error("Province not found.", 404);
			}
			if (unit)
				return json({
					data: await loadPublishedCommuneBoundary(id, unit.toLowerCase()),
				});
			const children = await loadDatabaseCatalog(
				undefined,
				false,
				"commune",
				id,
			);
			const boundaries = includeBoundaries
				? await loadPublishedProvinceCommuneBoundaries(id)
				: undefined;
			return json({
				data: getProvinceDistricts(province, children.geographies).map(
					withCommuneReference,
				),
				...(boundaries ? { boundaries } : {}),
			});
		} catch {
			if (isLocalDemoCatalogEnabled()) {
				return loadLocalDistricts(
					geoId.toLowerCase(),
					unit,
					boundariesParam === "1",
				);
			}
			return error("Sub-area data is temporarily unavailable.", 503);
		}
	});
}
