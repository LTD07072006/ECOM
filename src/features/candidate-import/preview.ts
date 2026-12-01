export type PreviewRow = {
	ok?: boolean;
	lat?: unknown;
	lng?: unknown;
};

/** Return the southwest and northeast corners for the importable rows. */
export function previewBounds(
	rows: readonly PreviewRow[],
): [[number, number], [number, number]] | null {
	let minLng = Number.POSITIVE_INFINITY;
	let minLat = Number.POSITIVE_INFINITY;
	let maxLng = Number.NEGATIVE_INFINITY;
	let maxLat = Number.NEGATIVE_INFINITY;

	for (const row of rows) {
		if (row.ok !== true) continue;
		const lat = typeof row.lat === "number" ? row.lat : Number(row.lat);
		const lng = typeof row.lng === "number" ? row.lng : Number(row.lng);
		if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
		minLng = Math.min(minLng, lng);
		minLat = Math.min(minLat, lat);
		maxLng = Math.max(maxLng, lng);
		maxLat = Math.max(maxLat, lat);
	}

	if (!Number.isFinite(minLng)) return null;
	return [
		[minLng, minLat],
		[maxLng, maxLat],
	];
}
