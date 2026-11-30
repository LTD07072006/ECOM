import { loadPublicCatalog } from "../../../features/geography/catalog";
import { EmbedMapWidget } from "../../../features/partner-api/EmbedMapWidget";
import { uuidPattern } from "../../../lib/api-operations";

export const dynamic = "force-dynamic";

export default async function EmbedMapPage({
	searchParams,
}: {
	searchParams?: Promise<{ province?: string }>;
}) {
	const params = searchParams ? await searchParams : undefined;
	const provinceCatalog = await loadPublicCatalog(undefined, false, "province");
	const provinces = provinceCatalog.geographies
		.filter((geo) => geo.level === "province")
		.sort((left, right) => {
			const leftLat = left.latitude ?? 0;
			const rightLat = right.latitude ?? 0;
			return rightLat - leftLat || left.code.localeCompare(right.code);
		});

	const rawProvince = params?.province?.trim() ?? "";
	let initialGeoId: string | null = null;
	if (rawProvince) {
		if (uuidPattern.test(rawProvince)) {
			initialGeoId =
				provinces.find(
					(item) => item.id.toLowerCase() === rawProvince.toLowerCase(),
				)?.id ?? null;
		} else if (/^\d{2}$/.test(rawProvince)) {
			initialGeoId =
				provinces.find((item) => item.code === rawProvince)?.id ?? null;
		}
	}

	return (
		<main id="main-content" tabIndex={-1}>
			<EmbedMapWidget provinces={provinces} initialGeoId={initialGeoId} />
		</main>
	);
}
