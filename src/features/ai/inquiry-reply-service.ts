import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { safeSourceUrl } from "../../lib/source-url";
import { loadInvestmentIncentives } from "../decision/investment-incentives-repository";
import { loadLegalChecklistBySector } from "../decision/legal-readiness-repository";
import { loadVerifiedMarketActors } from "../decision/market-actors-repository";
import { loadPublishedSurveyStudies } from "../decision/survey-evidence-repository";
import { loadDatabaseCatalog } from "../geography/database-repository";
import { getInquiry } from "../inquiries/repository";
import { searchParcels } from "../parcels/repository";
import {
	aiConfigured,
	anthropic,
	REFUSAL_FALLBACK,
	resolveAiModel,
} from "./client";
import {
	buildClarifyingQuestions,
	composeDeterministicInquiryDraft,
	type InquiryDraftReplyResult,
	inquiryDraftSchema,
	resolveInquirySector,
	verifyInquiryDraftReply,
} from "./inquiry-reply-draft";
import {
	type ChatCitation,
	type ChatEvidenceBundle,
	extractChatContext,
	redactPii,
} from "./investor-chat-intent";

const INDUSTRIAL_SECTORS = new Set([
	"manufacturing",
	"logistics",
	"data_center",
	"semiconductor",
	"agritech_coldchain",
]);

const SYSTEM_PROMPT = `You draft a response email and clarifying follow-up questions on behalf of an ECOM Data Steward answering a foreign investor inquiry.
Strict governance rules:
1. Human-in-the-loop: this is ONLY an internal draft for the Steward to review before sending. Never promise investment approval or send commitments.
2. M03 Grounding: use ONLY numbers, dates, indicators, parcels, legal codes, incentives, and survey facts present in the EVIDENCE JSON or the investor's anonymized message.
3. Explicitly note missing indicators, DEMO-only parcels (isDemo: true), and missing non-demo customer needs/wants surveys (M03).
4. §6 Legal Notice: cite legal references only as verification checklist items and explicitly state this does not constitute formal legal advice or certify investment eligibility.
5. Do NOT include any personal identifiers (email, phone, personal name, organization, ID numbers). Address the investor generically ("Kính gửi Quý đối tác," / "Dear Investor,").
6. Produce 3 to 5 concrete clarifyingQuestions targeting decision gaps in the investor's inquiry.`;

export type DraftInquiryReplyOutcome =
	| { ok: true; data: InquiryDraftReplyResult }
	| { ok: false; status: 404 | 409; message: string };

export async function draftInquiryReply(input: {
	referenceCode: string;
	locale: "vi" | "en";
	useClaude?: boolean;
}): Promise<DraftInquiryReplyOutcome> {
	const record = await getInquiry(input.referenceCode);
	if (!record) {
		return { ok: false, status: 404, message: "Inquiry not found." };
	}

	const { inquiry } = record;
	if (inquiry.anonymized_at !== null) {
		return {
			ok: false,
			status: 409,
			message: "Cannot draft a reply for an anonymized inquiry.",
		};
	}

	// Never read inquiry.email, inquiry.name, or inquiry.organization into AI context.
	const { sanitized: sanitizedMessage, redactedKinds } = redactPii(
		inquiry.message ?? "",
	);
	const piiWarnings: string[] = [];
	if (redactedKinds.length > 0) {
		piiWarnings.push(
			input.locale === "vi"
				? "Đã tự động ẩn email/SĐT/CCCD trong nội dung yêu cầu trước khi soạn nháp (Luật 91/2025/QH15)."
				: "Masked email/phone/ID strings in the inquiry message before drafting (Law 91/2025/QH15).",
		);
	}

	const sector = resolveInquirySector(inquiry.sector, sanitizedMessage);
	const messageContext = extractChatContext([
		{ role: "user", content: sanitizedMessage },
	]);

	const catalog = await loadDatabaseCatalog(undefined, true, "province").catch(
		() => null,
	);
	const requestedIds = new Set(inquiry.geography_ids ?? []);
	const matchedGeos =
		catalog && catalog.geographies.length > 0
			? catalog.geographies.filter((geo) =>
					requestedIds.size > 0
						? requestedIds.has(geo.id)
						: messageContext.provinceCodes.includes(geo.code),
				)
			: [];
	const matchedProvinceCodes = matchedGeos.map((g) => g.code);
	const shouldQueryParcels =
		matchedProvinceCodes.length > 0 &&
		(INDUSTRIAL_SECTORS.has(sector) ||
			messageContext.intents.includes("parcels"));

	const matchedGeoIds = matchedGeos.map((g) => g.id);
	const [parcels, legalBySector, incentives, surveys, verifiedActors] =
		await Promise.all([
			shouldQueryParcels
				? searchParcels(
						{
							provinceCodes: matchedProvinceCodes,
							leaseStatuses: ["available", "reserved", "unknown"],
						},
						5,
					).catch(() => [])
				: Promise.resolve([]),
			loadLegalChecklistBySector().catch(() => null),
			loadInvestmentIncentives(sector).catch(() => []),
			loadPublishedSurveyStudies(sector).catch(() => []),
			loadVerifiedMarketActors({
				sector,
				geoIds: matchedGeoIds.length > 0 ? matchedGeoIds : undefined,
				limit: 12,
			}).catch(() => []),
		]);

	const citationsMap = new Map<string, ChatCitation>();
	const addCitation = (citation: ChatCitation) => {
		if (!citationsMap.has(citation.id)) {
			citationsMap.set(citation.id, {
				...citation,
				url: safeSourceUrl(citation.url ?? null),
			});
		}
	};

	const dataGaps: string[] = [];
	const provinceEvidence: ChatEvidenceBundle["provinces"] = matchedGeos.map(
		(geo) => {
			const obs = (catalog?.observations ?? []).filter(
				(o) => o.geoId === geo.id,
			);
			const indicators = obs.map((o) => {
				addCitation({
					id: `source-${o.source.id}-${o.indicator}`,
					label: `${o.label} (${o.indicator})`,
					source: o.source.publisher,
					period: o.period,
					url: o.source.url,
				});
				return {
					code: o.indicator,
					label: o.label,
					value: o.value,
					unit: o.unit,
					period: o.period,
					source: o.source.publisher,
				};
			});
			if (indicators.some((i) => i.value === null)) {
				dataGaps.push(
					input.locale === "vi"
						? `${geo.displayName} có chỉ tiêu thiếu dữ liệu chính thức.`
						: `${geo.displayName} has unavailable official indicators.`,
				);
			}
			return {
				geoId: geo.id,
				code: geo.code,
				name: geo.displayName,
				indicators,
			};
		},
	);

	if (requestedIds.size > 0 && provinceEvidence.length === 0) {
		dataGaps.push(
			input.locale === "vi"
				? "Không tra cứu được dữ liệu tỉnh từ danh mục hiện hành."
				: "Selected geography records are unavailable in the active catalog.",
		);
	}

	const parcelEvidence: ChatEvidenceBundle["parcels"] = parcels.map((p) => {
		addCitation({
			id: `parcel-${p.id}`,
			label: `${p.parkName} · ${p.code}`,
			source: p.isDemo
				? "Danh mục lô thí điểm (DEMO)"
				: "Danh mục KCN đã duyệt",
			period: p.confirmedAt,
			isDemo: p.isDemo,
		});
		return {
			id: p.id,
			code: p.code,
			parkName: p.parkName,
			provinceCode: p.provinceCode,
			kind: p.kind,
			areaM2: p.areaM2,
			expectedHandover: p.expectedHandover,
			isDemo: p.isDemo,
			confirmedAt: p.confirmedAt,
		};
	});

	if (shouldQueryParcels && parcelEvidence.every((p) => p.isDemo)) {
		dataGaps.push(
			input.locale === "vi"
				? parcelEvidence.length === 0
					? "Chưa có lô KCN phù hợp trong danh mục cho tỉnh đã chọn."
					: "Lô KCN hiển thị là dữ liệu thí điểm (DEMO), chưa phải hồ sơ xác nhận từ ban quản lý KCN."
				: parcelEvidence.length === 0
					? "No cataloged industrial parcels matched the selected province."
					: "Matching industrial parcels are DEMO fixtures pending park operator confirmation.",
		);
	}

	const legalEvidence: ChatEvidenceBundle["legalItems"] = (
		legalBySector?.[sector] ?? []
	).map((item) => {
		addCitation({
			id: `legal-${item.reference.documentCode}`,
			label: item.reference.documentCode,
			source: item.reference.issuingAuthority[input.locale],
			period: item.reference.effectiveFrom,
			url: item.reference.officialUrl,
		});
		return {
			code: item.code,
			title: item.title,
			documentCode: item.reference.documentCode,
			effectiveFrom: item.reference.effectiveFrom,
			officialUrl: item.reference.officialUrl,
			reviewStatus: item.reviewStatus,
		};
	});

	const incentiveEvidence: ChatEvidenceBundle["incentives"] = incentives.map(
		(item) => {
			addCitation({
				id: `incentive-${item.reference.documentCode}`,
				label: item.reference.documentCode,
				source: item.reference.issuingAuthority[input.locale],
				period: item.validFrom,
				url: item.reference.officialUrl,
			});
			return {
				code: item.code,
				title: item.title,
				headlineBenefit: item.headlineBenefit,
				documentCode: item.reference.documentCode,
				officialUrl: item.reference.officialUrl,
			};
		},
	);

	const surveyEvidence: ChatEvidenceBundle["surveys"] = surveys.map((s) => {
		const verified = Boolean(s.verifiedAt) && !s.isDemo;
		addCitation({
			id: `survey-${s.code}`,
			label: `${s.title[input.locale]} (${s.code})`,
			source: s.sourceName,
			period: s.periodLabel,
			url: s.sourceUrl,
			isDemo: s.isDemo,
		});
		return {
			code: s.code,
			title: s.title,
			segment: s.segment,
			sampleSize: s.sampleSize,
			periodLabel: s.periodLabel,
			isDemo: s.isDemo,
			verified,
			sourceName: s.sourceName,
			sourceUrl: s.sourceUrl,
		};
	});

	if (surveyEvidence.filter((s) => s.verified && !s.isDemo).length === 0) {
		dataGaps.push(
			input.locale === "vi"
				? "Chưa có nghiên cứu khảo sát nhu cầu khách hàng (needs/wants) thực tế đã xác minh 4 mắt."
				: "No verified non-demo customer needs/wants survey evidence published yet.",
		);
	}

	const marketActorEvidence = verifiedActors.map((actor) => {
		addCitation({
			id: `actor-${actor.actorId}`,
			label: `${actor.name} (${actor.provinceName})`,
			source: `${actor.sourceName} (${actor.sourceLicense})`,
			period: actor.verifiedAt ? actor.verifiedAt.slice(0, 10) : null,
			url: actor.sourceUrl,
		});
		return {
			actorId: actor.actorId,
			name: actor.name,
			actorKind: actor.actorKind,
			provinceName: actor.provinceName,
			channelPresence: actor.channelPresence,
			sourceName: actor.sourceName,
			sourceUrl: actor.sourceUrl,
			sourceLicense: actor.sourceLicense,
			verifiedAt: actor.verifiedAt,
		};
	});
	if (matchedGeos.length > 0 && marketActorEvidence.length === 0) {
		dataGaps.push(
			input.locale === "vi"
				? "Chưa có bản ghi đối thủ/nhà phân phối kiểm chứng 4 mắt và bản quyền nguồn (M03/R4); cần rà soát bổ sung."
				: "Competitive & distributor landscape has no four-eyes verified, license-cleared records yet (M03/R4).",
		);
	}

	const evidence: ChatEvidenceBundle = {
		provinces: provinceEvidence,
		parcels: parcelEvidence,
		legalItems: legalEvidence,
		incentives: incentiveEvidence,
		surveys: surveyEvidence,
		...(marketActorEvidence.length > 0
			? { marketActors: marketActorEvidence }
			: {}),
		citations: [...citationsMap.values()],
		dataGaps: [...new Set(dataGaps)],
		geographyIds: provinceEvidence.map((p) => p.geoId),
		geographyLabels: provinceEvidence.map((p) => p.name),
	};

	const redactedCountry = inquiry.country
		? redactPii(inquiry.country).sanitized
		: null;
	const draftInput = {
		referenceCode: inquiry.reference_code,
		country: redactedCountry,
		sector: inquiry.sector,
		message: sanitizedMessage,
		locale: input.locale,
	};

	let result: InquiryDraftReplyResult;
	if ((input.useClaude ?? true) && aiConfigured()) {
		try {
			const suggestedQuestions = buildClarifyingQuestions({
				sector,
				message: sanitizedMessage,
				hasGeographyIds: provinceEvidence.length > 0,
				locale: input.locale,
			});
			const response = await anthropic().beta.messages.parse({
				model: resolveAiModel("inquiry_reply"),
				max_tokens: 2048,
				...REFUSAL_FALLBACK,
				system: SYSTEM_PROMPT,
				output_config: {
					effort: "low",
					format: betaZodOutputFormat(inquiryDraftSchema),
				},
				messages: [
					{
						role: "user",
						content: JSON.stringify({
							locale: input.locale,
							referenceCode: inquiry.reference_code,
							country: redactedCountry,
							sector,
							anonymizedMessage: sanitizedMessage,
							suggestedClarifyingQuestions: suggestedQuestions,
							evidence,
						}),
					},
				],
			});
			if (response.stop_reason !== "refusal" && response.parsed_output) {
				const verified = verifyInquiryDraftReply(
					response.parsed_output,
					draftInput,
					sector,
					evidence,
				);
				result = {
					referenceCode: verified.referenceCode,
					locale: verified.locale,
					model:
						verified.rejectedNumbers.length > 0
							? "grounded-rules"
							: response.model,
					subject: verified.subject,
					replyBody: verified.replyBody,
					clarifyingQuestions: verified.clarifyingQuestions,
					dataGaps: verified.dataGaps,
					citations: verified.citations,
					warnings: verified.warnings,
				};
			} else {
				result = composeDeterministicInquiryDraft(draftInput, sector, evidence);
				result.warnings.push(
					input.locale === "vi"
						? "AI không trả về bản nháp hợp lệ; sử dụng mẫu tổng hợp chuẩn xác từ CSDL."
						: "AI returned no structured draft; used deterministic database template.",
				);
			}
		} catch {
			result = composeDeterministicInquiryDraft(draftInput, sector, evidence);
			result.warnings.push(
				input.locale === "vi"
					? "Không kết nối được dịch vụ AI; sử dụng mẫu tổng hợp chuẩn xác từ CSDL."
					: "AI service unreachable; used deterministic database template.",
			);
		}
	} else {
		result = composeDeterministicInquiryDraft(draftInput, sector, evidence);
	}

	return {
		ok: true,
		data: {
			...result,
			warnings: [...piiWarnings, ...result.warnings],
		},
	};
}
