import { z } from "zod";
import { safeSourceUrl } from "../../lib/source-url";
import { SECTOR_IDS, type SectorId } from "./model";

export const marketActorDataGap = {
	vi: "Chưa có dữ liệu về đối thủ, nhà phân phối hoặc nhà cung cấp đã qua xác minh độc lập và xác nhận quyền sử dụng nguồn.",
	en: "No competitor, distributor or supplier records have passed both independent verification and source licensing checks.",
} as const;

export const MARKET_ACTOR_KINDS = [
	"competitor",
	"distributor",
	"supplier",
	"retail_chain",
	"service_provider",
] as const;

export type MarketActorKind = (typeof MARKET_ACTOR_KINDS)[number];

export const CHANNEL_PRESENCE_VALUES = [
	"offline",
	"online",
	"omnichannel",
	"b2b_direct",
	"unknown",
] as const;

export type ChannelPresence = (typeof CHANNEL_PRESENCE_VALUES)[number];

export const MARKET_ACTOR_STATUSES = [
	"draft",
	"verified",
	"rejected",
	"retired",
] as const;

export type MarketActorVerificationStatus =
	(typeof MARKET_ACTOR_STATUSES)[number];

export type PublicMarketActor = {
	actorId: string;
	geoId: string;
	provinceCode: string;
	provinceName: string;
	sector: SectorId;
	actorKind: MarketActorKind;
	name: string;
	address: string | null;
	latitude: number | null;
	longitude: number | null;
	channelPresence: ChannelPresence;
	sourceName: string;
	sourceUrl: string;
	sourceLicense: string;
	licenseVerified: boolean;
	isDemo: boolean;
	verificationStatus: MarketActorVerificationStatus;
	verifiedAt: string | null;
};

export type InternalMarketActor = PublicMarketActor & {
	createdBy: string;
	verifiedBy: string | null;
	reviewNote: string | null;
	createdAt: string;
	updatedAt: string;
};

export const createMarketActorSchema = z
	.strictObject({
		geoId: z.uuid(),
		sector: z.enum(SECTOR_IDS),
		actorKind: z.enum(MARKET_ACTOR_KINDS),
		name: z.string().trim().min(2).max(160),
		address: z.string().trim().min(2).max(300).optional(),
		latitude: z.number().min(8).max(24).optional(),
		longitude: z.number().min(102).max(110).optional(),
		channelPresence: z.enum(CHANNEL_PRESENCE_VALUES).default("unknown"),
		sourceName: z.string().trim().min(2).max(180),
		sourceUrl: z
			.string()
			.trim()
			.max(400)
			.refine((value) => Boolean(safeSourceUrl(value)), {
				message: "Source URL must use HTTPS.",
			}),
		sourceLicense: z.string().trim().min(2).max(180),
		licenseVerified: z.boolean().default(false),
		isDemo: z.boolean().default(false),
	})
	.refine(
		(data) =>
			(data.latitude === undefined && data.longitude === undefined) ||
			(data.latitude !== undefined && data.longitude !== undefined),
		{
			message: "Latitude and longitude must be provided together.",
			path: ["latitude"],
		},
	);

export type CreateMarketActorInput = z.infer<typeof createMarketActorSchema>;

export const reviewMarketActorSchema = z.strictObject({
	actorId: z.uuid(),
	action: z.enum(["verify", "reject", "retire"]),
	note: z.string().trim().min(10).max(1000),
	licenseVerified: z.boolean().optional(),
});

export type ReviewMarketActorInput = z.infer<typeof reviewMarketActorSchema>;

export type MarketActorsSummary = {
	status: "available" | "unavailable";
	totalVerified: number;
	byKind: Record<MarketActorKind, number>;
	byChannel: Record<ChannelPresence, number>;
	coveredGeoIds: string[];
	missingGeoIds: string[];
	disclosure: {
		vi: string;
		en: string;
	};
};

export const MARKET_ACTOR_KIND_LABELS: Record<
	MarketActorKind,
	{ vi: string; en: string }
> = {
	competitor: { vi: "Đối thủ cạnh tranh", en: "Competitor" },
	distributor: { vi: "Nhà phân phối", en: "Distributor" },
	supplier: { vi: "Nhà cung cấp", en: "Supplier" },
	retail_chain: { vi: "Chuỗi bán lẻ", en: "Retail chain" },
	service_provider: { vi: "Đơn vị dịch vụ hỗ trợ", en: "Service provider" },
};

export const CHANNEL_PRESENCE_LABELS: Record<
	ChannelPresence,
	{ vi: string; en: string }
> = {
	offline: { vi: "Kênh trực tiếp (Offline)", en: "Offline" },
	online: { vi: "Kênh trực tuyến (Online)", en: "Online" },
	omnichannel: { vi: "Đa kênh (Omnichannel)", en: "Omnichannel" },
	b2b_direct: { vi: "Bán trực tiếp B2B", en: "B2B Direct" },
	unknown: { vi: "Chưa rõ kênh", en: "Unknown" },
};

export function summarizeMarketActors(
	actors: readonly PublicMarketActor[],
	options: {
		sector?: SectorId;
		selectedGeoIds?: readonly string[];
	} = {},
): MarketActorsSummary {
	const selectedSet =
		options.selectedGeoIds && options.selectedGeoIds.length > 0
			? new Set(options.selectedGeoIds)
			: null;

	const eligible = actors.filter((actor) => {
		if (actor.verificationStatus !== "verified") return false;
		if (actor.isDemo || !actor.licenseVerified) return false;
		if (options.sector && actor.sector !== options.sector) return false;
		if (selectedSet && !selectedSet.has(actor.geoId)) return false;
		return true;
	});

	const byKind: Record<MarketActorKind, number> = {
		competitor: 0,
		distributor: 0,
		supplier: 0,
		retail_chain: 0,
		service_provider: 0,
	};
	const byChannel: Record<ChannelPresence, number> = {
		offline: 0,
		online: 0,
		omnichannel: 0,
		b2b_direct: 0,
		unknown: 0,
	};
	const coveredSet = new Set<string>();

	for (const actor of eligible) {
		byKind[actor.actorKind] += 1;
		byChannel[actor.channelPresence] += 1;
		coveredSet.add(actor.geoId);
	}

	const coveredGeoIds = [...coveredSet];
	const missingGeoIds = options.selectedGeoIds
		? options.selectedGeoIds.filter((geoId) => !coveredSet.has(geoId))
		: [];

	if (eligible.length === 0) {
		return {
			status: "unavailable",
			totalVerified: 0,
			byKind,
			byChannel,
			coveredGeoIds,
			missingGeoIds,
			disclosure: {
				vi: `${marketActorDataGap.vi} Phân tích loại trừ các địa điểm thu thập tự động hoặc chưa được xác minh.`,
				en: `${marketActorDataGap.en} Unverified or scraped places are excluded from the analysis.`,
			},
		};
	}

	return {
		status: "available",
		totalVerified: eligible.length,
		byKind,
		byChannel,
		coveredGeoIds,
		missingGeoIds,
		disclosure: {
			vi:
				missingGeoIds.length > 0
					? "Chỉ hiển thị các đối thủ/nhà cung cấp đã qua kiểm chứng 4 mắt và có giấy phép nguồn hợp lệ; một số tỉnh được chọn vẫn chưa có bản ghi kiểm chứng và cần khảo sát bổ sung."
					: "Chỉ hiển thị các đối thủ/nhà cung cấp đã qua kiểm chứng 4 mắt và có giấy phép nguồn hợp lệ; độ phủ theo từng kênh phản ánh phạm vi nguồn đã xác minh, không khẳng định toàn bộ thị trường.",
			en:
				missingGeoIds.length > 0
					? "Showing only four-eyes verified, license-cleared market actors; some selected provinces still lack verified records and require fieldwork."
					: "Showing only four-eyes verified, license-cleared market actors; channel counts reflect verified sources rather than an exhaustive national census.",
		},
	};
}
