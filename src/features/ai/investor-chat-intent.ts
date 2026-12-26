import { z } from "zod";
import {
	newProvinceCode,
	normalizeProvinceName,
	oldProvinceKeys,
} from "../admin/province-crosswalk-2025";
import { marketActorDataGap } from "../decision/market-actors";
import type { SectorId } from "../decision/model";

export type ChatRole = "user" | "assistant";

export type ChatMessage = {
	role: ChatRole;
	content: string;
};

export type ChatIntent =
	| "province_stats"
	| "compare"
	| "parcels"
	| "competition"
	| "legal"
	| "incentives"
	| "survey_needs"
	| "flood"
	| "general_help";

export type ChatCitation = {
	id: string;
	label: string;
	source: string;
	period?: string | null;
	url?: string | null;
	isDemo?: boolean;
};

export type ChatProvinceEvidence = {
	geoId: string;
	code: string;
	name: string;
	indicators: {
		code: string;
		label: string;
		value: number | null;
		unit: string;
		period: string;
		source: string;
	}[];
};

export type ChatParcelEvidence = {
	id: string;
	code: string;
	parkName: string;
	provinceCode: string;
	kind: string;
	areaM2: number;
	expectedHandover: string | null;
	isDemo: boolean;
	confirmedAt: string;
};

export type ChatLegalEvidence = {
	code: string;
	title: { vi: string; en: string };
	documentCode: string;
	effectiveFrom: string;
	officialUrl: string;
	reviewStatus: string;
};

export type ChatIncentiveEvidence = {
	code: string;
	title: { vi: string; en: string };
	headlineBenefit: { vi: string; en: string };
	documentCode: string;
	officialUrl: string;
};

export type ChatSurveyEvidence = {
	code: string;
	title: { vi: string; en: string };
	segment: string;
	sampleSize: number;
	periodLabel: string;
	isDemo: boolean;
	verified: boolean;
	sourceName: string;
	sourceUrl: string | null;
};

export type ChatMarketActorEvidence = {
	actorId: string;
	name: string;
	actorKind: string;
	provinceName: string;
	channelPresence: string;
	sourceName: string;
	sourceUrl: string;
	sourceLicense: string;
	verifiedAt: string | null;
};

export type ChatEvidenceSource = "parcels" | "surveys" | "marketActors";

export const unavailableSourceText: Record<
	ChatEvidenceSource,
	{ vi: string; en: string }
> = {
	parcels: {
		vi: "Danh mục lô KCN tạm thời không đọc được, vui lòng thử lại sau.",
		en: "The industrial parcel catalog is temporarily unavailable. Please try again later.",
	},
	surveys: {
		vi: "Dữ liệu khảo sát khách hàng tạm thời không đọc được, vui lòng thử lại sau.",
		en: "Customer survey data is temporarily unavailable. Please try again later.",
	},
	marketActors: {
		vi: "Dữ liệu đối thủ và nhà cung cấp tạm thời không đọc được, vui lòng thử lại sau.",
		en: "Competitor and supplier data is temporarily unavailable. Please try again later.",
	},
};

export type ChatEvidenceBundle = {
	provinces: ChatProvinceEvidence[];
	parcels: ChatParcelEvidence[];
	legalItems: ChatLegalEvidence[];
	incentives: ChatIncentiveEvidence[];
	surveys: ChatSurveyEvidence[];
	marketActors?: ChatMarketActorEvidence[];
	/** Sources whose read failed: an empty list there is an outage, not an answer. */
	unavailable?: ChatEvidenceSource[];
	citations: ChatCitation[];
	dataGaps: string[];
	geographyIds: string[];
	geographyLabels: string[];
};

export type ChatContext = {
	provinceCodes: string[];
	sector: SectorId | null;
	intents: ChatIntent[];
	carriedProvinceContext: boolean;
	carriedSectorContext: boolean;
	latestUserQuery: string;
};

export const chatReplySchema = z.object({
	answer: z.string().trim().min(1).max(4000),
	citationIds: z.array(z.string()).max(25),
	dataGaps: z.array(z.string().trim().min(1).max(300)).max(10),
	suggestedFollowUps: z.array(z.string().trim().min(2).max(160)).max(4),
	suggestInquiry: z.boolean(),
});

export type AiChatOutput = z.infer<typeof chatReplySchema>;

export type GroundedChatResult = {
	answer: string;
	model: string;
	citations: ChatCitation[];
	dataGaps: string[];
	warnings: string[];
	suggestedFollowUps: string[];
	suggestInquiry: boolean;
};

const fold = (value: string) =>
	value
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[đĐ]/g, "d")
		.toLowerCase();

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const CCCD_RE = /(?<!\d)0(?:[\s.-]?\d){11}(?!\d)/g;
const VN_PHONE_RE =
	/(?<!\d)(?:\+84[\s.-]*(?:\(?0\)?[\s.-]*)?|0)(?:3|5|7|8|9)(?:[\s.-]?\d){8}(?!\d)/g;

/** Mask emails, 12-digit CCCD numbers, and VN mobile numbers before external AI or echo (Law 91/2025/QH15). */
export function redactPii(text: string): {
	sanitized: string;
	redactedKinds: ("email" | "phone" | "cccd")[];
} {
	const kinds = new Set<"email" | "phone" | "cccd">();
	let sanitized = text.replace(EMAIL_RE, () => {
		kinds.add("email");
		return "[email đã ẩn]";
	});
	sanitized = sanitized.replace(CCCD_RE, () => {
		kinds.add("cccd");
		return "[CCCD đã ẩn]";
	});
	sanitized = sanitized.replace(VN_PHONE_RE, () => {
		kinds.add("phone");
		return "[số điện thoại đã ẩn]";
	});
	return { sanitized, redactedKinds: [...kinds] };
}

const ALL_PROVINCE_PATTERNS = [...new Set([...oldProvinceKeys(), "hue"])]
	.sort((a, b) => b.length - a.length)
	.map((key) => ({
		key,
		code: newProvinceCode(key),
		pattern: new RegExp(`(?:^|\\b)${key}(?:$|\\b)`),
	}));

function extractProvinceCodesFromText(text: string): string[] {
	const q = fold(text).replace(/[-_.]/g, " ");
	const found: string[] = [];
	const seen = new Set<string>();
	const add = (code: string | null) => {
		if (code && !seen.has(code)) {
			seen.add(code);
			found.push(code);
		}
	};

	if (/\b(tphcm|tp\s*hcm|hcmc|sai gon)\b/.test(q)) {
		add("79");
	}
	if (/\b(ha noi|hanoi)\b/.test(q)) {
		add("01");
	}
	if (/\b(hai phong|haiphong)\b/.test(q)) {
		add("31");
	}
	if (/\b(da nang|danang)\b/.test(q)) {
		add("48");
	}

	for (const entry of ALL_PROVINCE_PATTERNS) {
		if (entry.pattern.test(q)) {
			add(entry.code);
		}
	}
	return found;
}

const SECTOR_KEYWORDS: [SectorId, RegExp][] = [
	[
		"semiconductor",
		/\b(ban dan|semiconductor|chip|vi mach|ic design|osat|wafer)\b/,
	],
	[
		"data_center",
		/\b(data center|trung tam du lieu|cloud|hyperscale|server|ai cluster)\b/,
	],
	[
		"agritech_coldchain",
		/\b(agritech|nong nghiep|chuoi lanh|cold chain|kho lanh|nong san|thuc pham)\b/,
	],
	[
		"logistics",
		/\b(logistics|kho van|kho bai|warehouse|icd|cang bien|giao nhan)\b/,
	],
	[
		"manufacturing",
		/\b(san xuat|nha may|che tao|che bien|manufacturing|factory|nha xuong)\b/,
	],
	[
		"enterprise",
		/\b(doanh nghiep|enterprise|b2b|saas|phan mem|dich vu so|outsourcing)\b/,
	],
	[
		"retail",
		/\b(ban le|retail|fmcg|cua hang|sieu thi|tmdt|thuong mai dien tu|ecommerce|ent)\b/,
	],
];

function extractSectorFromText(text: string): SectorId | null {
	const q = fold(text);
	for (const [sector, pattern] of SECTOR_KEYWORDS) {
		if (pattern.test(q)) return sector;
	}
	return null;
}

function detectIntents(
	text: string,
	matchedProvinces: readonly string[],
): ChatIntent[] {
	const q = fold(text);
	const intents: ChatIntent[] = [];

	if (
		/\b(so sanh|compare|vs|doi chieu|chenh lech|tot hon|khac nhau)\b/.test(q) ||
		matchedProvinces.length >= 2
	) {
		intents.push("compare");
	}
	if (
		/\b(dan so|population|grdp|fdi|lao dong|workforce|ban le|chi so|so lieu|thong ke|stats|quy mo)\b/.test(
			q,
		)
	) {
		intents.push("province_stats");
	}
	if (
		/\b(lo dat|kcn|khu cong nghiep|nha xuong|kho|mat bang|parcel|land|factory|warehouse|mva|dien|\d+\s*ha|hecta|hectare|m2)\b/.test(
			q,
		)
	) {
		intents.push("parcels");
	}
	if (/\b(ngap|flood|ngap lut|rui ro ngap|thuy van)\b/.test(q)) {
		intents.push("flood");
	}
	if (
		/\b(phap ly|luat|nghi dinh|giay phep|dieu kien|irc|erc|ent|legal|law|decree|license|tu van|91\/2025|122\/2025|342\/2026)\b/.test(
			q,
		)
	) {
		intents.push("legal");
	}
	// Folding Vietnamese accents turns both “thuê” (rent) and “thuế” (tax) into “thue”.
	const taxQuery = fold(
		text
			.normalize("NFC")
			.replace(/(?<!\p{L})thuê(?!\p{L})/giu, " ")
			.replace(/(?<!\p{L})thuế(?!\p{L})/giu, "tax"),
	);
	if (
		/\b(uu dai|thue|cit|qdmtt|mien giam|incentive|tax|holiday)\b/.test(
			taxQuery.replace(
				/\bthue (?=mat bang|nha|cua hang|quan|van phong|kho|dat|phong)\b/g,
				"",
			),
		)
	) {
		intents.push("incentives");
	}
	if (
		/\b(khao sat|nhu cau|needs|wants|wtp|san long chi tra|kenh mua|tan suat|survey|khach hang|phan khuc|b2b|b2c)\b/.test(
			q,
		)
	) {
		intents.push("survey_needs");
	}
	if (
		/\b(doi thu|canh tranh|nha phan phoi|nha cung cap|chuoi ban le|poi|competitor|distributor|supplier|market actor)\b/.test(
			q,
		)
	) {
		intents.push("competition");
	}

	if (intents.length === 0) {
		return matchedProvinces.length > 0 ? ["province_stats"] : ["general_help"];
	}
	return intents;
}

/** Extract province codes, sector, and intents across multi-turn conversation history. */
export function extractChatContext(
	messages: readonly ChatMessage[],
): ChatContext {
	const userMessages = messages.filter((m) => m.role === "user");
	const latestUserQuery = userMessages.at(-1)?.content ?? "";

	const directProvinces = extractProvinceCodesFromText(latestUserQuery);
	let provinceCodes = directProvinces;
	let carriedProvinceContext = false;

	if (provinceCodes.length === 0) {
		for (let i = userMessages.length - 2; i >= 0; i -= 1) {
			const prior = extractProvinceCodesFromText(userMessages[i].content);
			if (prior.length > 0) {
				provinceCodes = prior;
				carriedProvinceContext = true;
				break;
			}
		}
	}

	const directSector = extractSectorFromText(latestUserQuery);
	let sector = directSector;
	let carriedSectorContext = false;

	if (!sector) {
		for (let i = userMessages.length - 2; i >= 0; i -= 1) {
			const priorSector = extractSectorFromText(userMessages[i].content);
			if (priorSector) {
				sector = priorSector;
				carriedSectorContext = true;
				break;
			}
		}
	}

	const intents = detectIntents(latestUserQuery, directProvinces);

	return {
		provinceCodes,
		sector,
		intents,
		carriedProvinceContext,
		carriedSectorContext,
		latestUserQuery,
	};
}

const LEGAL_DISCLAIMER = {
	vi: "Lưu ý pháp lý (§6): Danh mục trên chỉ mang tính kiểm tra hồ sơ nguồn tham chiếu, không thay thế tư vấn luật sư và không xác nhận đủ điều kiện đầu tư cho dự án cụ thể.",
	en: "Legal notice (§6): This checklist cites official legal references for verification only and does not certify market-entry eligibility without independent legal counsel.",
} as const;

export function buildSuggestedFollowUps(
	context: ChatContext,
	evidence: ChatEvidenceBundle,
	locale: "vi" | "en",
): string[] {
	const provinceLabel =
		evidence.provinces[0]?.name ??
		(locale === "vi" ? "Hải Phòng" : "Hai Phong");
	const suggestions: string[] = [];

	if (!context.intents.includes("parcels") && evidence.provinces.length > 0) {
		suggestions.push(
			locale === "vi"
				? `Ở ${provinceLabel} hiện có lô đất hoặc nhà xưởng KCN nào không?`
				: `Are any industrial parcels or factories available in ${provinceLabel}?`,
		);
	}
	if (!context.intents.includes("legal")) {
		suggestions.push(
			locale === "vi"
				? "Cần kiểm tra những văn bản pháp lý và giấy phép nào cho ngành này?"
				: "Which legal requirements and decrees apply to this sector?",
		);
	}
	if (!context.intents.includes("incentives")) {
		suggestions.push(
			locale === "vi"
				? "Có ưu đãi thuế hoặc miễn giảm nào áp dụng cho ngành này không?"
				: "What tax or land incentives apply to this sector?",
		);
	}
	if (!context.intents.includes("survey_needs")) {
		suggestions.push(
			locale === "vi"
				? `Đã có khảo sát nhu cầu khách hàng (needs/wants) tại ${provinceLabel} chưa?`
				: `Is there any verified customer needs/wants survey evidence for ${provinceLabel}?`,
		);
	}
	return suggestions.slice(0, 3);
}

/** Deterministic response composed strictly from PostgreSQL evidence (zero hallucination, zero LLM cost). */
export function composeDeterministicReply(
	context: ChatContext,
	evidence: ChatEvidenceBundle,
	locale: "vi" | "en",
): GroundedChatResult {
	const sections: string[] = [];
	const numLocale = locale === "vi" ? "vi-VN" : "en-US";
	const unavailable = (source: ChatEvidenceSource) =>
		evidence.unavailable?.includes(source) ?? false;

	if (
		context.intents.includes("general_help") &&
		evidence.provinces.length === 0
	) {
		sections.push(
			locale === "vi"
				? [
						"Tôi trả lời dựa trên số liệu đã công bố và nêu rõ khi thiếu dữ liệu.",
						"Bạn có thể hỏi nối tiếp theo tỉnh, ngành hoặc nhu cầu mặt bằng, ví dụ:",
						"• So sánh Hà Nội và Hải Phòng về dân số, GRDP, FDI",
						"• Có lô đất hoặc nhà xưởng KCN nào ở TP.HCM / Bình Dương không?",
						"• Cần kiểm tra giấy phép gì khi đầu tư bán lẻ (Nghị định 342/2026/NĐ-CP) hoặc TMĐT (Luật 122/2025/QH15)?",
						"• Đã có khảo sát nhu cầu khách hàng (needs/wants) được xác minh chưa?",
					].join("\n")
				: [
						"I use published figures and flag any missing data.",
						"You can ask multi-turn questions by province, sector, parcels, legal rules, or incentives:",
						"• Compare Ha Noi and Hai Phong on population, GRDP, and FDI",
						"• Which industrial parcels are listed in HCMC / Binh Duong?",
						"• Which legal requirements apply to retail (Decree 342/2026/ND-CP) or e-commerce (Law 122/2025/QH15)?",
						"• Is there verified customer needs/wants survey evidence for this sector?",
					].join("\n"),
		);
	}

	if (
		(context.intents.includes("province_stats") ||
			context.intents.includes("compare")) &&
		evidence.provinces.length > 0
	) {
		const header =
			locale === "vi"
				? `Số liệu cấp tỉnh đã công bố (${evidence.provinces.map((p) => `${p.name} [${p.code}]`).join(" · ")}):`
				: `Published provincial indicators (${evidence.provinces.map((p) => `${p.name} [${p.code}]`).join(" · ")}):`;
		const lines = evidence.provinces.map((p) => {
			const metrics = p.indicators
				.slice(0, 6)
				.map((ind) =>
					ind.value === null
						? `${ind.code}: ${locale === "vi" ? "Chưa có dữ liệu" : "Unavailable"}`
						: `${ind.label}: ${ind.value.toLocaleString(numLocale)} ${ind.unit} (${ind.period})`,
				)
				.join("; ");
			return `• ${p.name}: ${metrics || (locale === "vi" ? "Chưa có chỉ tiêu công bố." : "No published indicators.")}`;
		});
		sections.push(`${header}\n${lines.join("\n")}`);
	}

	if (
		context.intents.includes("parcels") ||
		context.intents.includes("flood")
	) {
		if (unavailable("parcels")) {
			sections.push(unavailableSourceText.parcels[locale]);
		} else if (evidence.parcels.length === 0) {
			sections.push(
				locale === "vi"
					? "Mặt bằng KCN & ngập lụt: Chưa có lô KCN phù hợp trong danh mục đã công bố cho địa bàn đang hỏi."
					: "Industrial parcels & flood: No matching published industrial parcels were found for the requested province.",
			);
		} else {
			const header =
				locale === "vi"
					? `Danh mục lô KCN ghi nhận (${evidence.parcels.length} lô):`
					: `Recorded industrial parcels (${evidence.parcels.length} lots):`;
			const lines = evidence.parcels.map((parcel) => {
				const tag = parcel.isDemo
					? locale === "vi"
						? " [Dữ liệu thí điểm DEMO]"
						: " [DEMO fixture]"
					: "";
				return `• ${parcel.parkName} · ${parcel.code} (tỉnh ${parcel.provinceCode}, ${parcel.kind}): ${parcel.areaM2.toLocaleString(numLocale)} m²${parcel.expectedHandover ? `, bàn giao ${parcel.expectedHandover}` : ""}, xác nhận ${parcel.confirmedAt}${tag}`;
			});
			sections.push(`${header}\n${lines.join("\n")}`);
		}
	}

	if (context.intents.includes("legal")) {
		const header =
			locale === "vi"
				? `Khung kiểm tra pháp lý (${context.sector ?? "retail"}):`
				: `Legal readiness checklist (${context.sector ?? "retail"}):`;
		const lines = evidence.legalItems
			.slice(0, 6)
			.map(
				(item) =>
					`• ${item.title[locale]} — ${item.documentCode} (${locale === "vi" ? "hiệu lực" : "effective"} ${item.effectiveFrom})`,
			);
		sections.push(
			`${header}\n${lines.join("\n")}\n${LEGAL_DISCLAIMER[locale]}`,
		);
	}

	if (context.intents.includes("incentives")) {
		if (evidence.incentives.length === 0) {
			sections.push(
				locale === "vi"
					? "Ưu đãi đầu tư: Chưa ghi nhận ưu đãi riêng trong danh mục cho ngữ cảnh hiện tại."
					: "Investment incentives: No matching sector incentives are currently cataloged.",
			);
		} else {
			const header =
				locale === "vi"
					? "Ưu đãi đầu tư tham chiếu từ văn bản pháp lý:"
					: "Statutory investment incentives:";
			const lines = evidence.incentives
				.slice(0, 5)
				.map(
					(inc) =>
						`• ${inc.title[locale]}: ${inc.headlineBenefit[locale]} (${inc.documentCode})`,
				);
			sections.push(`${header}\n${lines.join("\n")}`);
		}
	}

	if (context.intents.includes("survey_needs")) {
		const verifiedSurveys = evidence.surveys.filter(
			(s) => s.verified && !s.isDemo,
		);
		if (unavailable("surveys")) {
			sections.push(unavailableSourceText.surveys[locale]);
		} else if (verifiedSurveys.length === 0) {
			sections.push(
				locale === "vi"
					? "Hiện chưa có nghiên cứu khảo sát thực tế được xác minh độc lập cho lựa chọn này. Không thể suy ra nhu cầu từ mật độ dân số hay dữ liệu mẫu."
					: "No independently verified field survey has been published for this selection. Population density and sample data alone cannot establish demand.",
			);
		} else {
			const header =
				locale === "vi"
					? `Bằng chứng khảo sát đã xác minh (${verifiedSurveys.length}):`
					: `Verified survey evidence (${verifiedSurveys.length}):`;
			const lines = verifiedSurveys.map(
				(s) =>
					`• ${s.title[locale]} — ${s.segment}, n = ${s.sampleSize} (${s.periodLabel}, ${s.sourceName})`,
			);
			sections.push(`${header}\n${lines.join("\n")}`);
		}
	}

	if (context.intents.includes("competition")) {
		const verifiedActors = evidence.marketActors ?? [];
		if (unavailable("marketActors")) {
			sections.push(unavailableSourceText.marketActors[locale]);
		} else if (verifiedActors.length === 0) {
			sections.push(marketActorDataGap[locale]);
		} else {
			const header =
				locale === "vi"
					? `Đối thủ & nhà cung cấp đã kiểm chứng 4 mắt (${verifiedActors.length}):`
					: `Four-eyes verified competitors & supply actors (${verifiedActors.length}):`;
			const lines = verifiedActors
				.slice(0, 8)
				.map(
					(actor) =>
						`• ${actor.name} (${actor.actorKind}, ${actor.provinceName}, ${actor.channelPresence}) — ${actor.sourceName} (${actor.sourceLicense})`,
				);
			sections.push(`${header}\n${lines.join("\n")}`);
		}
	}

	const answer =
		sections.join("\n\n") ||
		(locale === "vi"
			? "Chưa có dữ liệu khớp trực tiếp trong danh mục đã công bố."
			: "No directly matching published catalog records were found.");

	const suggestInquiry =
		evidence.dataGaps.length > 0 ||
		context.intents.includes("legal") ||
		evidence.parcels.some((p) => p.isDemo);

	return {
		answer,
		model: "grounded-rules",
		citations: evidence.citations,
		dataGaps: evidence.dataGaps,
		warnings: [],
		suggestedFollowUps: buildSuggestedFollowUps(context, evidence, locale),
		suggestInquiry,
	};
}

function parseNumericTokenCandidates(raw: string): number[] {
	if (!/[.,]/.test(raw)) {
		const n = Number(raw);
		return Number.isFinite(n) ? [n] : [];
	}
	if (raw.includes(",") && raw.includes(".")) {
		const lastDot = raw.lastIndexOf(".");
		const lastComma = raw.lastIndexOf(",");
		const thouSep = lastDot > lastComma ? "," : ".";
		const decSep = lastDot > lastComma ? "." : ",";
		const normalized = Number(raw.replaceAll(thouSep, "").replace(decSep, "."));
		return Number.isFinite(normalized) ? [normalized] : [];
	}
	if (
		/^\d{1,3}(?:\.\d{3}){2,}$/.test(raw) ||
		/^\d{1,3}(?:,\d{3}){2,}$/.test(raw)
	) {
		const n = Number(raw.replace(/[.,]/g, ""));
		return Number.isFinite(n) ? [n] : [];
	}
	if (/^\d{1,3}[.,]\d{3}$/.test(raw)) {
		return [
			Number(raw.replace(/[.,]/g, "")),
			Number(raw.replace(",", ".")),
		].filter(Number.isFinite);
	}
	const n = Number(raw.replace(",", "."));
	return Number.isFinite(n) ? [n] : [];
}

export function extractNumberTokenGroups(text: string): number[][] {
	const groups: number[][] = [];
	for (const match of text.matchAll(/\d+(?:[.,]\d+)*/g)) {
		const candidates = parseNumericTokenCandidates(match[0]);
		if (candidates.length > 0) groups.push(candidates);
	}
	return groups;
}

export function extractNumbersForVerification(text: string): number[] {
	return extractNumberTokenGroups(text).flat();
}

export function findUnverifiedUrls(
	texts: readonly string[],
	allowedUrls: ReadonlySet<string>,
): string[] {
	const found: string[] = [];
	for (const text of texts) {
		for (const match of text.matchAll(/https?:\/\/[^\s)>\]]+/gi)) {
			const cleaned = match[0].replace(/[.,;:!?'"`]+$/, "");
			if (!allowedUrls.has(cleaned)) {
				found.push(cleaned);
			}
		}
	}
	return found;
}

export function hasCatalogEvidence(evidence: ChatEvidenceBundle): boolean {
	return (
		evidence.provinces.length > 0 ||
		evidence.parcels.length > 0 ||
		evidence.legalItems.length > 0 ||
		evidence.incentives.length > 0 ||
		evidence.surveys.length > 0 ||
		(evidence.marketActors ?? []).length > 0
	);
}

const HYBRID_GENERAL_NOTICE: Record<"vi" | "en", string> = {
	vi: "Phản hồi này kết hợp kiến thức tham khảo chung từ AI (chưa có dữ liệu đối chiếu trực tiếp trong cơ sở dữ liệu ECOM cho nội dung này).",
	en: "This answer includes general AI reference guidance (no directly matching verified ECOM database records were found for this query).",
};

export function buildAllowedEvidenceNumbers(
	evidence: ChatEvidenceBundle,
): Set<number> {
	const allowed = new Set<number>([
		1,
		2,
		3,
		4,
		5,
		6,
		7,
		8,
		9,
		10,
		100,
		10_000,
		evidence.provinces.length,
		evidence.parcels.length,
		evidence.legalItems.length,
		evidence.incentives.length,
		evidence.surveys.length,
		(evidence.marketActors ?? []).length,
	]);
	const addNum = (n: number) => {
		if (!Number.isFinite(n)) return;
		allowed.add(Math.round(n * 1000) / 1000);
		allowed.add(Math.round(n));
	};
	const addText = (text: string | null | undefined) => {
		if (!text) return;
		for (const n of extractNumbersForVerification(text)) addNum(n);
	};

	for (const p of evidence.provinces) {
		addText(p.code);
		for (const ind of p.indicators) {
			if (ind.value !== null) {
				addNum(ind.value);
				addNum(ind.value / 1_000);
				addNum(ind.value / 1_000_000);
			}
			addText(ind.period);
		}
	}
	for (const parcel of evidence.parcels) {
		addText(parcel.provinceCode);
		addNum(parcel.areaM2);
		addNum(parcel.areaM2 / 10_000);
		addText(parcel.expectedHandover);
		addText(parcel.confirmedAt);
	}
	for (const leg of evidence.legalItems) {
		addText(leg.documentCode);
		addText(leg.effectiveFrom);
		addText(leg.title.vi);
		addText(leg.title.en);
	}
	for (const inc of evidence.incentives) {
		addText(inc.documentCode);
		addText(inc.title.vi);
		addText(inc.headlineBenefit.vi);
		addText(inc.headlineBenefit.en);
	}
	for (const s of evidence.surveys) {
		addNum(s.sampleSize);
		addText(s.periodLabel);
	}
	for (const c of evidence.citations) {
		addText(c.label);
		addText(c.period);
	}
	return allowed;
}

/** Verify AI chat reply against evidence: reject invented URLs/numbers and enforce §6 disclaimer. */
export function verifyChatReply(
	aiOutput: AiChatOutput,
	context: ChatContext,
	evidence: ChatEvidenceBundle,
	locale: "vi" | "en",
	options?: { mode?: "strict" | "hybrid"; modelLabel?: string },
): GroundedChatResult & { rejectedNumbers: number[] } {
	const mode = options?.mode ?? "strict";
	const modelLabel = options?.modelLabel ?? "claude";

	const citationsById = new Map(evidence.citations.map((c) => [c.id, c]));
	const resolvedCitations = aiOutput.citationIds
		.map((id) => citationsById.get(id))
		.filter((c): c is ChatCitation => Boolean(c));

	const allowedNumbers = buildAllowedEvidenceNumbers(evidence);
	// An echoed shop area is a user assumption, not a verified market statistic.
	let answerForVerification = aiOutput.answer;
	if (
		context.intents.length === 1 &&
		context.intents[0] === "general_help" &&
		!hasCatalogEvidence(evidence)
	) {
		const area = /(?<![\d.,])\d+(?:[.,]\d+)?\s*m[²2](?![\p{L}\d])/giu;
		const supplied = new Set(context.latestUserQuery.match(area));
		answerForVerification = aiOutput.answer.replace(area, (value) =>
			supplied.has(value) ? " " : value,
		);
	}
	const ungroundedGroups = [
		...extractNumberTokenGroups(answerForVerification),
		...aiOutput.dataGaps.flatMap((gap) => extractNumberTokenGroups(gap)),
		...aiOutput.suggestedFollowUps.flatMap((q) => extractNumberTokenGroups(q)),
	].filter(
		(group) =>
			!group.some(
				(n) =>
					(n < 10 && Number.isInteger(n)) ||
					allowedNumbers.has(Math.round(n * 1000) / 1000),
			),
	);
	const rejectedNumbers = ungroundedGroups.map((group) => group[0]);

	const allowedUrls = new Set(
		evidence.citations
			.map((c) => c.url?.trim())
			.filter((u): u is string => Boolean(u)),
	);
	const unverifiedUrls = findUnverifiedUrls(
		[aiOutput.answer, ...aiOutput.dataGaps, ...aiOutput.suggestedFollowUps],
		allowedUrls,
	);

	const isGeneralWithoutDbEvidence =
		!hasCatalogEvidence(evidence) ||
		(context.intents.length === 1 &&
			context.intents[0] === "general_help" &&
			evidence.provinces.length === 0);

	const shouldRejectNumbers =
		mode === "strict" || (mode === "hybrid" && !isGeneralWithoutDbEvidence);

	if (
		(shouldRejectNumbers && rejectedNumbers.length > 0) ||
		unverifiedUrls.length > 0
	) {
		const fallback = composeDeterministicReply(context, evidence, locale);
		return {
			...fallback,
			warnings: [
				locale === "vi"
					? "Phát hiện con số hoặc liên kết chưa khớp dữ liệu gốc trong câu trả lời AI — đã chuyển sang tóm tắt chuẩn xác từ cơ sở dữ liệu."
					: "AI response contained unverified figures or URLs; fell back to verified database summary.",
			],
			rejectedNumbers,
		};
	}

	let answer = aiOutput.answer;
	if (
		context.intents.includes("legal") &&
		!normalizeProvinceName(answer).includes("khong thay the tu van") &&
		!answer.toLowerCase().includes("does not certify market-entry eligibility")
	) {
		answer = `${answer}\n\n${LEGAL_DISCLAIMER[locale]}`;
	}

	const warnings: string[] = [];
	if (mode === "hybrid" && isGeneralWithoutDbEvidence) {
		warnings.push(HYBRID_GENERAL_NOTICE[locale]);
	}

	return {
		answer,
		model: modelLabel,
		citations:
			resolvedCitations.length > 0 ? resolvedCitations : evidence.citations,
		dataGaps:
			aiOutput.dataGaps.length > 0 ? aiOutput.dataGaps : evidence.dataGaps,
		warnings,
		suggestedFollowUps:
			aiOutput.suggestedFollowUps.length > 0 ||
			context.intents.includes("general_help")
				? aiOutput.suggestedFollowUps
				: buildSuggestedFollowUps(context, evidence, locale),
		suggestInquiry:
			aiOutput.suggestInquiry ||
			evidence.dataGaps.length > 0 ||
			context.intents.includes("legal"),
		rejectedNumbers: [],
	};
}
