import type { Feature, FeatureCollection, Point } from "geojson";
import type { CustomerResearchRecord } from "../customer-research/types";
import type { Geography } from "../geography/types";

export type NeedsSeverity = "high" | "medium" | "moderate";

export interface CustomerNeedsFeatureProperties {
	provinceCode: string;
	provinceName: string;
	geoId: string;
	avgUnmetNeedsRate: number;
	totalSampleSize: number;
	recordCount: number;
	wardCount: number;
	topChannel: string | null;
	topWtpBand: string | null;
	topPainPoint: string | null;
	severity: NeedsSeverity;
	color: string;
}

export function unmetNeedsColor(rate: number): {
	severity: NeedsSeverity;
	color: string;
} {
	if (rate >= 75) return { severity: "high", color: "#b91c1c" };
	if (rate >= 65) return { severity: "medium", color: "#d97706" };
	return { severity: "moderate", color: "#0f766e" };
}

export function buildCustomerNeedsOverlayGeoJson(
	records: readonly CustomerResearchRecord[],
	provinces: readonly Geography[],
): FeatureCollection<Point, CustomerNeedsFeatureProperties> {
	const provinceByCode = new Map<string, Geography>();
	for (const item of provinces) {
		if (
			item.level === "province" &&
			item.longitude !== null &&
			item.latitude !== null
		) {
			provinceByCode.set(item.code, item);
		}
	}

	const grouped = new Map<string, CustomerResearchRecord[]>();
	for (const record of records) {
		const list = grouped.get(record.provinceCode) ?? [];
		list.push(record);
		grouped.set(record.provinceCode, list);
	}

	const features: Feature<Point, CustomerNeedsFeatureProperties>[] = [];
	for (const [provinceCode, group] of grouped.entries()) {
		const province = provinceByCode.get(provinceCode);
		if (
			!province ||
			province.longitude === null ||
			province.latitude === null
		) {
			continue;
		}

		let totalWeight = 0;
		let weightedUnmet = 0;
		const wards = new Set<string>();
		const channelScores = new Map<string, number>();
		const wtpScores = new Map<string, number>();
		let topPainRecord: CustomerResearchRecord | null = null;

		for (const rec of group) {
			const weight = Math.max(1, rec.sampleSize);
			totalWeight += weight;
			weightedUnmet += rec.unmetNeedsRate * weight;
			if (rec.wardOrCommune.trim()) wards.add(rec.wardOrCommune.trim());
			for (const ch of rec.preferredChannels) {
				const name = ch.channel.trim();
				if (!name) continue;
				channelScores.set(
					name,
					(channelScores.get(name) ?? 0) + ch.sharePercent * weight,
				);
			}
			if (rec.wtpBand.trim()) {
				const band = rec.wtpBand.trim();
				wtpScores.set(band, (wtpScores.get(band) ?? 0) + weight);
			}
			if (
				rec.painPoint.trim() &&
				(!topPainRecord || rec.unmetNeedsRate > topPainRecord.unmetNeedsRate)
			) {
				topPainRecord = rec;
			}
		}

		const avgUnmetNeedsRate =
			totalWeight > 0 ? Math.round((weightedUnmet / totalWeight) * 10) / 10 : 0;
		const { severity, color } = unmetNeedsColor(avgUnmetNeedsRate);
		const topChannel =
			[...channelScores.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
		const topWtpBand =
			[...wtpScores.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

		features.push({
			type: "Feature",
			geometry: {
				type: "Point",
				coordinates: [province.longitude, province.latitude],
			},
			properties: {
				provinceCode,
				provinceName: province.displayName,
				geoId: province.id,
				avgUnmetNeedsRate,
				totalSampleSize: group.reduce((sum, r) => sum + r.sampleSize, 0),
				recordCount: group.length,
				wardCount: wards.size,
				topChannel,
				topWtpBand,
				topPainPoint: topPainRecord?.painPoint ?? null,
				severity,
				color,
			},
		});
	}

	return { type: "FeatureCollection", features };
}
