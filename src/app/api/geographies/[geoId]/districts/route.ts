import {
	loadDatabaseCatalog,
	loadPublishedCommuneBoundary,
	loadPublishedProvinceCommuneBoundaries,
} from "../../../../../features/geography/database-repository";
import { getProvinceDistricts } from "../../../../../features/map/province-districts";
import {
	isLocalDemoCatalogEnabled,
	loadLocalBundleCatalog,
} from "../../../../../features/geography/local-bundle";
import {
	boundedQuery,
	observeApi,
	uuidPattern,
} from "../../../../../lib/api-operations";
import { error, json } from "../../../../../lib/http";

async function loadLocalDistricts(geoId: string, unit: string | null) {
	const catalog = loadLocalBundleCatalog();
	const province = catalog.geographies.find(
		(geography) => geography.id === geoId,
	);
	if (!province) return error("Province not found.", 404);

	const districts = getProvinceDistricts(province, catalog.geographies);
	return json({
		data: unit
			? districts.find((district) => district.id === unit.toLowerCase())
			: districts,
		...(unit ? {} : { boundaries: {} }),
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
		const includeBoundaries = params?.get("boundaries") === "1";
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
				if (isLocalDemoCatalogEnabled()) return loadLocalDistricts(id, unit);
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
				data: getProvinceDistricts(province, children.geographies),
				...(boundaries ? { boundaries } : {}),
			});
		} catch {
			if (isLocalDemoCatalogEnabled())
				return loadLocalDistricts(geoId.toLowerCase(), unit);
			return error("Sub-area data is temporarily unavailable.", 503);
		}
	});
}
