import type { FloodScreening } from "./repository";

export type FloodDepthBar = {
	cls: "low" | "medium" | "high" | "very_high";
	labelVi: string;
	labelEn: string;
	share: number;
	percentText: string;
};

const depthBarLabels = [
	{ cls: "low", labelVi: "<0,5 m", labelEn: "<0.5 m" },
	{ cls: "medium", labelVi: "0,5–1 m", labelEn: "0.5–1 m" },
	{ cls: "high", labelVi: "1–2 m", labelEn: "1–2 m" },
	{ cls: "very_high", labelVi: ">2 m", labelEn: ">2 m" },
] as const;

/** Turn the repository's shares into the four consistently ordered UI bars. */
export function depthBars(
	screening: Pick<FloodScreening, "shareByClass">,
): FloodDepthBar[] {
	return depthBarLabels.map(({ cls, labelVi, labelEn }) => {
		const share = Math.min(
			1,
			Math.max(0, Number(screening.shareByClass[cls]) || 0),
		);
		return {
			cls,
			labelVi,
			labelEn,
			share,
			percentText: `${Math.round(share * 100)}%`,
		};
	});
}

type ScreenQuery =
	| { kind: "parcel"; parcelId: string }
	| { kind: "point"; lat: number; lng: number; bufferM?: number };

const uuidPattern =
	/^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;

function boundedNumber(
	value: string | null,
	min: number,
	max: number,
): number | null {
	if (value === null || value.trim() === "") return null;
	const number = Number(value);
	return Number.isFinite(number) && number >= min && number <= max
		? number
		: null;
}

/** Parse the deliberately small GET API query without coercing malformed values. */
export function parseScreenQuery(sp: URLSearchParams): ScreenQuery | null {
	const allowed = new Set(["parcelId", "lat", "lng", "bufferM"]);
	const counts = new Map<string, number>();
	for (const key of sp.keys()) {
		if (!allowed.has(key)) return null;
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	if ([...counts.values()].some((count) => count !== 1)) return null;

	const parcelId = sp.get("parcelId");
	const latValue = sp.get("lat");
	const lngValue = sp.get("lng");
	if (parcelId !== null) {
		return latValue === null &&
			lngValue === null &&
			sp.get("bufferM") === null &&
			uuidPattern.test(parcelId)
			? { kind: "parcel", parcelId }
			: null;
	}
	if (latValue === null || lngValue === null) return null;
	const lat = boundedNumber(latValue, 8, 24);
	const lng = boundedNumber(lngValue, 102, 110);
	if (lat === null || lng === null) return null;
	const bufferValue = sp.get("bufferM");
	if (bufferValue === null) return { kind: "point", lat, lng };
	const bufferM = boundedNumber(bufferValue, 1, 2000);
	return bufferM === null ? null : { kind: "point", lat, lng, bufferM };
}
