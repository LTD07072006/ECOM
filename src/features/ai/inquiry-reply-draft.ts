import { z } from "zod";
import { SECTOR_IDS, type SectorId } from "../decision/model";
import {
	buildAllowedEvidenceNumbers,
	type ChatCitation,
	type ChatEvidenceBundle,
	extractChatContext,
	extractNumbersForVerification,
	extractNumberTokenGroups,
	findUnverifiedUrls,
} from "./investor-chat-intent";

export type InquiryReplyInput = {
	referenceCode: string;
	country: string | null;
	sector: string | null;
	message: string;
	locale: "vi" | "en";
};

export type InquiryDraftReplyResult = {
	referenceCode: string;
	locale: "vi" | "en";
	model: string;
	subject: string;
	replyBody: string;
	clarifyingQuestions: string[];
	dataGaps: string[];
	citations: ChatCitation[];
	warnings: string[];
};

export const inquiryDraftSchema = z.object({
	subject: z.string().trim().min(5).max(200),
	replyBody: z.string().trim().min(20).max(5000),
	clarifyingQuestions: z.array(z.string().trim().min(8).max(240)).min(2).max(5),
	citationIds: z.array(z.string()).max(25),
	dataGaps: z.array(z.string().trim().min(1).max(300)).max(10),
});

export type AiInquiryDraftOutput = z.infer<typeof inquiryDraftSchema>;

const fold = (value: string) =>
	value
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[đĐ]/g, "d")
		.toLowerCase()
		.trim();

const DIRECT_SECTOR_MAP: Record<string, SectorId> = {
	retail: "retail",
	"ban le": "retail",
	"retail & consumer": "retail",
	manufacturing: "manufacturing",
	"light manufacturing": "manufacturing",
	"san xuat": "manufacturing",
	logistics: "logistics",
	"logistics & warehousing": "logistics",
	"kho van": "logistics",
	enterprise: "enterprise",
	"b2b & enterprise": "enterprise",
	"doanh nghiep": "enterprise",
	data_center: "data_center",
	"data center": "data_center",
	"trung tam du lieu": "data_center",
	semiconductor: "semiconductor",
	"ban dan": "semiconductor",
	agritech_coldchain: "agritech_coldchain",
	"agritech / cold chain": "agritech_coldchain",
	"nong nghiep": "agritech_coldchain",
	"chuoi lanh": "agritech_coldchain",
};

const PHYSICAL_SECTORS = new Set<SectorId>([
	"manufacturing",
	"logistics",
	"data_center",
	"semiconductor",
	"agritech_coldchain",
]);

const HIGH_POWER_SECTORS = new Set<SectorId>([
	"manufacturing",
	"data_center",
	"semiconductor",
]);

const CHANNEL_SECTORS = new Set<SectorId>(["retail", "enterprise"]);

const LEGAL_DISCLAIMER = {
	vi: "Lưu ý pháp lý (§6): Các văn bản trên chỉ phục vụ đối chiếu danh mục điều kiện tham khảo, không cấu thành ý kiến tư vấn pháp lý chính thức hay xác nhận dự án đã đủ điều kiện đầu tư.",
	en: "Legal notice (§6): The legal references above are checklist items for verification only and do not constitute formal legal advice or certify investment eligibility.",
} as const;

export function resolveInquirySector(
	rawSector: string | null,
	message: string,
): SectorId {
	if (rawSector) {
		const trimmed = rawSector.trim();
		if ((SECTOR_IDS as readonly string[]).includes(trimmed)) {
			return trimmed as SectorId;
		}
		const normalized = fold(trimmed);
		if (DIRECT_SECTOR_MAP[normalized]) {
			return DIRECT_SECTOR_MAP[normalized];
		}
		const fromLabel = extractChatContext([
			{ role: "user", content: rawSector },
		]);
		if (fromLabel.sector) return fromLabel.sector;
	}
	const fromMessage = extractChatContext([{ role: "user", content: message }]);
	return fromMessage.sector ?? "retail";
}

export function buildClarifyingQuestions(input: {
	sector: SectorId;
	message: string;
	hasGeographyIds: boolean;
	locale: "vi" | "en";
}): string[] {
	const q = fold(input.message);
	const context = extractChatContext([
		{ role: "user", content: input.message },
	]);
	const questions: string[] = [];

	if (!input.hasGeographyIds && context.provinceCodes.length === 0) {
		questions.push(
			input.locale === "vi"
				? "Quý doanh nghiệp đang ưu tiên tỉnh/thành nào (theo danh mục 34 tỉnh/thành VN_ADMIN_2025_07) hoặc tiêu chí kết nối cảng/sân bay?"
				: "Which target provinces (under Vietnam's 34-province catalog) or port/airport proximity constraints are prioritized?",
		);
	}

	const hasArea =
		/\d+(?:[.,]\d+)*\s*(?:ha\b|hecta\b|m2\b|m²(?=\s|[.,;:!?)\]]|$))/.test(q);
	if (PHYSICAL_SECTORS.has(input.sector) && !hasArea) {
		questions.push(
			input.locale === "vi"
				? "Nhu cầu diện tích đất công nghiệp / nhà xưởng / kho dự kiến là bao nhiêu m² hoặc ha?"
				: "What industrial land, factory, or warehouse footprint (m² or ha) does your project require?",
		);
	}

	const hasPower = /\b(mva|mw|kva|dien|power|nuoc|wastewater|nuoc thai)\b/.test(
		q,
	);
	if (HIGH_POWER_SECTORS.has(input.sector) && !hasPower) {
		questions.push(
			input.locale === "vi"
				? "Yêu cầu công suất điện dự kiến (MVA/MW), nguồn dự phòng và công suất cấp/xử lý nước là bao nhiêu?"
				: "What dedicated electrical power capacity (MVA/MW), redundancy, and water/wastewater utility loads are required?",
		);
	}

	const hasTimeline =
		/\b(q[1-4]|202[6-9]|203\d|ban giao|handover|ra mat|launch|thang|nam)\b/.test(
			q,
		);
	if (!hasTimeline) {
		questions.push(
			input.locale === "vi"
				? "Mốc thời gian dự kiến nhận mặt bằng hoặc chính thức đi vào vận hành (ví dụ Q3/2027) là khi nào?"
				: "What is your target timeline for site handover or commercial operations (e.g., Q3/2027)?",
		);
	}

	const hasChannel =
		/\b(online|offline|tmdt|ecommerce|cua hang|store|b2b|b2c|phan phoi|dai ly)\b/.test(
			q,
		);
	if (CHANNEL_SECTORS.has(input.sector) && !hasChannel) {
		questions.push(
			input.locale === "vi"
				? "Mô hình tiếp cận khách hàng là B2C hay B2B, qua kênh trực tuyến (TMĐT — Luật 122/2025/QH15) hay điểm bán vật lý (Nghị định 342/2026/NĐ-CP)?"
				: "Is the go-to-market segment B2C or B2B, via online channels (Law 122/2025/QH15) or physical outlets (Decree 342/2026/ND-CP)?",
		);
	}

	const fallbackQuestions =
		input.locale === "vi"
			? [
					"Trong các yếu tố chi phí thuê/vận hành, tốc độ cấp phép và tiêu chuẩn hạ tầng/tuân thủ, đâu là tiêu chí ưu tiên số 1 khi chốt địa bàn?",
					"Quý doanh nghiệp đã có nghiên cứu nhu cầu khách hàng tại Việt Nam hay cần ECOM đánh dấu thêm hạng mục khảo sát thực địa?",
					"Hình thức đầu tư dự kiến là 100% vốn nước ngoài, liên doanh hay thuê ngoài/đối tác phân phối?",
				]
			: [
					"Between total occupancy cost, licensing timeline, and infrastructure/compliance readiness, which criterion carries the highest weight?",
					"Do you already hold verified local customer demand data, or should ECOM scope primary market research for your segment?",
					"Is the planned entry structure a wholly foreign-owned entity, joint venture, or local distribution partnership?",
				];

	for (const candidate of fallbackQuestions) {
		if (questions.length >= 5) break;
		if (!questions.includes(candidate)) questions.push(candidate);
	}

	return questions.slice(0, 5);
}

export function composeDeterministicInquiryDraft(
	input: InquiryReplyInput,
	resolvedSector: SectorId,
	evidence: ChatEvidenceBundle,
): InquiryDraftReplyResult {
	const numLocale = input.locale === "vi" ? "vi-VN" : "en-US";
	const placeList =
		evidence.provinces.map((p) => p.name).join(", ") ||
		(input.locale === "vi" ? "Việt Nam" : "Vietnam");
	const subject =
		input.locale === "vi"
			? `[ECOM · ${input.referenceCode}] Tổng hợp dữ liệu ban đầu & câu hỏi làm rõ (${placeList})`
			: `[ECOM · ${input.referenceCode}] Preliminary Grounded Brief & Clarifying Questions (${placeList})`;

	const clarifyingQuestions = buildClarifyingQuestions({
		sector: resolvedSector,
		message: input.message,
		hasGeographyIds: evidence.provinces.length > 0,
		locale: input.locale,
	});

	const parts: string[] = [
		input.locale === "vi"
			? `Kính gửi Quý đối tác,\n\nCảm ơn Quý đối tác đã gửi yêu cầu hỗ trợ mã ${input.referenceCode} cho lĩnh vực ${resolvedSector}. Dưới đây là thông tin ban đầu được trích xuất trực tiếp từ cơ sở dữ liệu đã công bố của ECOM:`
			: `Dear Investor,\n\nThank you for submitting inquiry ${input.referenceCode} for sector "${resolvedSector}". Below is our preliminary brief grounded strictly in ECOM's published database records:`,
	];

	if (evidence.provinces.length > 0) {
		const provinceLines = evidence.provinces.map((p) => {
			const metrics = p.indicators
				.slice(0, 5)
				.map((ind) =>
					ind.value === null
						? `${ind.code}: ${input.locale === "vi" ? "Chưa có dữ liệu" : "Unavailable"}`
						: `${ind.label}: ${ind.value.toLocaleString(numLocale)} ${ind.unit} (${ind.period})`,
				)
				.join("; ");
			return `- ${p.name} [${p.code}]: ${metrics || (input.locale === "vi" ? "Chưa có chỉ tiêu công bố." : "No published metrics.")}`;
		});
		parts.push(
			`${input.locale === "vi" ? "1. Số liệu địa bàn đã công bố:" : "1. Published provincial metrics:"}\n${provinceLines.join("\n")}`,
		);
	}

	if (evidence.parcels.length > 0) {
		const parcelLines = evidence.parcels.slice(0, 4).map((parcel) => {
			const demoTag = parcel.isDemo
				? input.locale === "vi"
					? " [Dữ liệu thí điểm DEMO]"
					: " [DEMO fixture]"
				: "";
			return `- ${parcel.parkName} · ${parcel.code} (tỉnh ${parcel.provinceCode}, ${parcel.kind}): ${parcel.areaM2.toLocaleString(numLocale)} m²${parcel.expectedHandover ? `, bàn giao ${parcel.expectedHandover}` : ""}${demoTag}`;
		});
		parts.push(
			`${input.locale === "vi" ? "2. Mặt bằng KCN tham khảo:" : "2. Reference industrial parcels:"}\n${parcelLines.join("\n")}`,
		);
	}

	if (evidence.legalItems.length > 0) {
		const legalLines = evidence.legalItems
			.slice(0, 4)
			.map(
				(item) =>
					`- ${item.title[input.locale]} (${item.documentCode}, ${input.locale === "vi" ? "hiệu lực" : "effective"} ${item.effectiveFrom})`,
			);
		parts.push(
			`${input.locale === "vi" ? "3. Văn bản pháp lý cần rà soát:" : "3. Legal references for review:"}\n${legalLines.join("\n")}\n${LEGAL_DISCLAIMER[input.locale]}`,
		);
	} else {
		parts.push(LEGAL_DISCLAIMER[input.locale]);
	}

	if (evidence.incentives.length > 0) {
		const incentiveLines = evidence.incentives
			.slice(0, 3)
			.map(
				(inc) =>
					`- ${inc.title[input.locale]}: ${inc.headlineBenefit[input.locale]} (${inc.documentCode})`,
			);
		parts.push(
			`${input.locale === "vi" ? "4. Ưu đãi tham chiếu:" : "4. Statutory incentives:"}\n${incentiveLines.join("\n")}`,
		);
	}

	const verifiedSurveys = evidence.surveys.filter(
		(s) => s.verified && !s.isDemo,
	);
	parts.push(
		verifiedSurveys.length > 0
			? `${input.locale === "vi" ? "5. Bằng chứng khảo sát Needs/Wants đã xác minh:" : "5. Verified Needs/Wants surveys:"}\n${verifiedSurveys.map((s) => `- ${s.title[input.locale]} (${s.segment}, n = ${s.sampleSize}, ${s.periodLabel})`).join("\n")}`
			: input.locale === "vi"
				? "5. Bằng chứng khảo sát Needs/Wants (M03): Hiện chưa có bộ khảo sát thực tế đã xác minh 4 mắt cho phân khúc này trong hệ thống; ECOM không tự suy diễn nhu cầu khách hàng."
				: "5. Customer Needs/Wants evidence (M03): No verified non-demo survey dataset is currently published for this segment; ECOM does not fabricate demand estimates.",
	);

	parts.push(
		`${input.locale === "vi" ? "Để chúng tôi chuẩn bị bảng phân tích và đề xuất chính xác hơn, kính mong Quý đối tác làm rõ thêm:" : "To refine our assessment for your decision, could you please clarify:"}\n${clarifyingQuestions.map((q, idx) => `${idx + 1}. ${q}`).join("\n")}`,
	);

	return {
		referenceCode: input.referenceCode,
		locale: input.locale,
		model: "grounded-rules",
		subject,
		replyBody: parts.join("\n\n"),
		clarifyingQuestions,
		dataGaps: evidence.dataGaps,
		citations: evidence.citations,
		warnings: [],
	};
}

export function verifyInquiryDraftReply(
	aiOutput: AiInquiryDraftOutput,
	input: InquiryReplyInput,
	resolvedSector: SectorId,
	evidence: ChatEvidenceBundle,
): InquiryDraftReplyResult & { rejectedNumbers: number[] } {
	const citationsById = new Map(evidence.citations.map((c) => [c.id, c]));
	const resolvedCitations = aiOutput.citationIds
		.map((id) => citationsById.get(id))
		.filter((c): c is ChatCitation => Boolean(c));

	const allowed = buildAllowedEvidenceNumbers(evidence);
	for (const n of extractNumbersForVerification(input.referenceCode)) {
		allowed.add(n);
	}
	for (const n of extractNumbersForVerification(input.message)) {
		allowed.add(Math.round(n * 1000) / 1000);
	}

	const bodyGroups = [
		...extractNumberTokenGroups(aiOutput.replyBody),
		...extractNumberTokenGroups(aiOutput.subject),
		...aiOutput.clarifyingQuestions.flatMap((q) => extractNumberTokenGroups(q)),
		...aiOutput.dataGaps.flatMap((g) => extractNumberTokenGroups(g)),
	];
	const ungroundedGroups = bodyGroups.filter(
		(group) =>
			!group.some(
				(n) =>
					(n < 10 && Number.isInteger(n)) ||
					allowed.has(Math.round(n * 1000) / 1000),
			),
	);
	const rejectedNumbers = ungroundedGroups.map((group) => group[0]);

	const allowedUrls = new Set(
		evidence.citations
			.map((c) => c.url?.trim())
			.filter((u): u is string => Boolean(u)),
	);
	const unverifiedUrls = findUnverifiedUrls(
		[
			aiOutput.replyBody,
			aiOutput.subject,
			...aiOutput.clarifyingQuestions,
			...aiOutput.dataGaps,
		],
		allowedUrls,
	);

	if (rejectedNumbers.length > 0 || unverifiedUrls.length > 0) {
		const fallback = composeDeterministicInquiryDraft(
			input,
			resolvedSector,
			evidence,
		);
		return {
			...fallback,
			warnings: [
				input.locale === "vi"
					? "Bản nháp AI chứa số liệu hoặc liên kết ngoài cơ sở dữ liệu — đã chuyển sang bản nháp chuẩn hóa từ CSDL."
					: "AI draft included unverified numbers or URLs; fell back to verified database draft.",
			],
			rejectedNumbers,
		};
	}

	let replyBody = aiOutput.replyBody;
	const lowerBody = fold(replyBody);
	if (
		!lowerBody.includes("khong cau thanh y kien tu van phap ly") &&
		!lowerBody.includes("khong thay the tu van") &&
		!lowerBody.includes("do not constitute formal legal advice")
	) {
		replyBody = `${replyBody}\n\n${LEGAL_DISCLAIMER[input.locale]}`;
	}

	const clarifyingQuestions =
		aiOutput.clarifyingQuestions.length >= 3
			? aiOutput.clarifyingQuestions.slice(0, 5)
			: buildClarifyingQuestions({
					sector: resolvedSector,
					message: input.message,
					hasGeographyIds: evidence.provinces.length > 0,
					locale: input.locale,
				});

	return {
		referenceCode: input.referenceCode,
		locale: input.locale,
		model: "claude",
		subject: aiOutput.subject,
		replyBody,
		clarifyingQuestions,
		dataGaps:
			aiOutput.dataGaps.length > 0 ? aiOutput.dataGaps : evidence.dataGaps,
		citations:
			resolvedCitations.length > 0 ? resolvedCitations : evidence.citations,
		warnings: [],
		rejectedNumbers: [],
	};
}
