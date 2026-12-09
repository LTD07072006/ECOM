export type CustomerType = "b2c" | "b2b";

export interface ChannelPreference {
	channel: string;
	sharePercent: number;
}

export interface CustomerResearchRecord {
	id: string;
	provinceCode: string;
	provinceName: string;
	wardOrCommune: string;
	sector: string;
	customerType: CustomerType;
	segmentLabel: string;
	demographicsOrOrg: string;
	painPoint: string;
	unmetNeedsRate: number;
	preferredChannels: ChannelPreference[];
	wtpBand: string;
	purchaseFrequency: string;
	sampleSize: number;
	periodLabel: string;
	sourceLabel: string;
	origin: "seed" | "user";
	createdAt: string;
}

export interface CustomerResearchFilters {
	provinceCode?: string;
	wardQuery?: string;
	customerType?: "all" | CustomerType;
	sector?: string;
	keyword?: string;
}

export interface CustomerResearchSummary {
	totalRecords: number;
	totalSampleSize: number;
	avgUnmetNeedsRate: number;
	provinceCount: number;
	wardCount: number;
	topChannel: string | null;
	byProvince: {
		provinceName: string;
		avgUnmetNeedsRate: number;
		sampleSize: number;
	}[];
	byChannel: {
		channel: string;
		avgSharePercent: number;
	}[];
	byWtpBand: {
		band: string;
		count: number;
	}[];
	byFrequency: {
		frequency: string;
		count: number;
	}[];
}
