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
	/** Mean of each record's own share; a record without the channel counts 0. */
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

export interface RecordSourceSummary {
	/** Merged records after id de-duplication. */
	total: number;
	/** Records tagged origin "seed" (bundled demo data, published or not). */
	seed: number;
	/** Records tagged origin "user" (created through the survey form). */
	local: number;
	/**
	 * Filtered records whose id is also published in PostGIS; overlaps seed and
	 * local, so it is not a third disjoint bucket.
	 */
	published: number;
}
