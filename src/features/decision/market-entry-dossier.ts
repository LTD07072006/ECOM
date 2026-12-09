import type { Profile } from "../geography/types";
import { resolveIpaContactsForInquiry } from "../inquiries/ipa-directory";
import {
	canonicalInvestmentIncentives,
	type InvestmentIncentiveItem,
	matchIncentivesForSectorAndProvinces,
} from "./investment-incentives";
import type { LegalReadinessItem } from "./legal-readiness";
import {
	MARKET_ACTOR_KIND_LABELS,
	type MarketActorsSummary,
	type PublicMarketActor,
	summarizeMarketActors,
} from "./market-actors";
import {
	type CriterionDefinition,
	type Evidence,
	normalizeCustomerEvidence,
	type ScoringReason,
	type SectorId,
} from "./model";
import type {
	PublishedSurveyRead,
	PublishedSurveyStudy,
} from "./survey-evidence-repository";
import {
	CANONICAL_NEEDS_WANTS_CODES,
	type CanonicalNeedsWantsCode,
	getStudyDisclosures,
	resolveNeedsWantsIndicator,
	type SegmentProfile,
	type SurveyDisclosure,
} from "./survey-framework";

export type RemainingDataGap = {
	code: string;
	severity: "blocking" | "advisory";
	layer:
		| "layer1_secondary"
		| "layer2_needs_wants"
		| "layer3_market_actors"
		| "layer4_legal";
	description: { vi: string; en: string };
	recommendedFieldwork: { vi: string; en: string };
};

export type MarketEntryDossier = {
	schemaVersion: "market-entry-dossier-v1";
	generatedAt: string;
	governanceStatus: {
		designed: string[];
		built: string[];
		verified: string[];
		advisoryNotice: { vi: string; en: string };
	};
	scope: {
		sector: SectorId;
		sectorLabel: string;
		targetSegment: string | null;
		hypotheses: string | null;
		provinces: Array<{
			id: string;
			code: string;
			name: string;
			geographyVersion: string;
		}>;
	};
	layer1_secondaryIndicators: {
		criteria: Array<{
			code: string;
			label: string;
			unit: string;
			weightPercent: number;
		}>;
		provinces: Array<{
			geoId: string;
			code: string;
			name: string;
			indicators: Array<{
				code: string;
				value: number | null;
				unit: string;
				period: string | null;
				quality: string;
				scoreEligible: boolean;
				sourcePublisher: string | null;
				sourceLicense: string | null;
				datasetVersion: string | null;
			}>;
		}>;
	};
	layer2_needsWantsAndSegments: {
		status: "verified" | "unverified_only" | "demo_only" | "unavailable";
		coveredFiveIndicators: CanonicalNeedsWantsCode[];
		missingFiveIndicators: CanonicalNeedsWantsCode[];
		studies: Array<{
			studyId: string;
			code: string;
			title: { vi: string; en: string };
			segment: string;
			segmentProfile: SegmentProfile | null;
			sampleSize: number;
			periodLabel: string;
			sourceName: string;
			sourceUrl: string | null;
			isDemo: boolean;
			verifiedAt: string | null;
			coveredGeoIds: string[];
			disclosures: SurveyDisclosure[];
		}>;
		decisionScoring: {
			officialStatus: "computed" | "refused";
			/** Present only when the caller reports the published read status. */
			evidenceReadStatus?: PublishedSurveyRead["status"];
			officialScores: Array<{ id: string; name: string; score: number }>;
			officialRefusalCodes: string[];
			exploratoryWhatIfScores: Array<{
				id: string;
				name: string;
				score: number;
			}>;
			customerEvidenceStatus: Evidence["status"];
		};
	};
	layer3_competitiveLandscape: {
		summary: MarketActorsSummary;
		actors: PublicMarketActor[];
	};
	layer4_legalAndIncentives: {
		legalStatusLabel: { vi: string; en: string };
		statuteCoverage2025_2026: {
			law91_2025_qh15: boolean;
			law122_2025_qh15: boolean;
			decree342_2026_nd_cp: boolean;
		};
		checklist: Array<{
			code: string;
			title: { vi: string; en: string };
			documentCode: string;
			effectiveFrom: string;
			reviewStatus: LegalReadinessItem["reviewStatus"];
			checklistItem: { vi: string; en: string };
			officialUrl: string;
		}>;
		incentives: Array<{
			code: string;
			title: { vi: string; en: string };
			documentCode: string;
			headlineBenefit: { vi: string; en: string };
		}>;
		ipaContacts: Array<{
			provinceName: string;
			organization: { vi: string; en: string };
			department: { vi: string; en: string };
			publicEmail: string;
			officialUrl: string;
		}>;
	};
	remainingDataGaps: RemainingDataGap[];
};

const TARGET_STATUTES_2025_2026 = [
	"91/2025/QH15",
	"122/2025/QH15",
	"342/2026/NĐ-CP",
] as const;

export function buildUnifiedMarketEntryDossier(input: {
	sector: SectorId;
	sectorLabel: string;
	targetSegment?: string;
	hypotheses?: string;
	criteria: readonly CriterionDefinition[];
	weights: readonly number[];
	profiles: readonly Profile[];
	evidence: Evidence;
	evidenceReadStatus?: PublishedSurveyRead["status"];
	officialResult:
		| { ok: true; results: Array<{ id: string; name: string; score: number }> }
		| { ok: false; reasons: ScoringReason[] };
	whatIfResult?:
		| { ok: true; results: Array<{ id: string; name: string; score: number }> }
		| { ok: false; reasons: ScoringReason[] }
		| null;
	surveyStudies?: readonly PublishedSurveyStudy[];
	marketActors?: readonly PublicMarketActor[];
	legalChecklist?: readonly LegalReadinessItem[];
	incentives?: readonly InvestmentIncentiveItem[];
	generatedAt?: Date;
}): MarketEntryDossier {
	const generatedAt = (input.generatedAt ?? new Date()).toISOString();
	const selectedGeoIds = input.profiles.map((p) => p.id);
	const selectedGeoSet = new Set(selectedGeoIds);
	const provinceCodes = input.profiles.map((p) => p.code);
	const provinceNames = input.profiles.map((p) => p.displayName);

	const layer1Provinces = input.profiles.map((profile) => ({
		geoId: profile.id,
		code: profile.code,
		name: profile.displayName,
		indicators: input.criteria.map((criterion) => {
			const obs = profile.observations.find(
				(item) => item.indicator === criterion.code,
			);
			return {
				code: criterion.code,
				value: obs?.value ?? null,
				unit: obs?.unit ?? criterion.unit,
				period: obs?.period ?? null,
				quality: obs?.quality ?? "unavailable",
				scoreEligible: obs?.scoreEligible ?? false,
				sourcePublisher: obs?.source.publisher ?? null,
				sourceLicense: obs?.source.license ?? null,
				datasetVersion: obs?.datasetVersion ?? null,
			};
		}),
	}));

	const matchingStudies = (input.surveyStudies ?? []).filter((study) => {
		if (study.sector !== input.sector) return false;
		if (selectedGeoSet.size === 0) return true;
		return (
			study.coveredGeoIds.length === 0 ||
			study.coveredGeoIds.some((geoId) => selectedGeoSet.has(geoId))
		);
	});

	const nonDemoVerifiedStudies = matchingStudies.filter(
		(study) => !study.isDemo && Boolean(study.verifiedAt),
	);
	const coveredFiveSet = new Set<CanonicalNeedsWantsCode>();
	for (const study of nonDemoVerifiedStudies) {
		for (const q of study.questions) {
			const spec = resolveNeedsWantsIndicator(q.questionCode);
			if (spec) coveredFiveSet.add(spec.code);
		}
	}
	const coveredFiveIndicators = CANONICAL_NEEDS_WANTS_CODES.filter((code) =>
		coveredFiveSet.has(code),
	);
	const missingFiveIndicators = CANONICAL_NEEDS_WANTS_CODES.filter(
		(code) => !coveredFiveSet.has(code),
	);

	const layer2Status: MarketEntryDossier["layer2_needsWantsAndSegments"]["status"] =
		nonDemoVerifiedStudies.length > 0
			? "verified"
			: matchingStudies.length > 0
				? matchingStudies.every((s) => s.isDemo)
					? "demo_only"
					: "unverified_only"
				: "unavailable";

	const summary = summarizeMarketActors(input.marketActors ?? [], {
		sector: input.sector,
		selectedGeoIds,
	});
	const verifiedActors = (input.marketActors ?? []).filter(
		(actor) =>
			actor.verificationStatus === "verified" &&
			!actor.isDemo &&
			actor.licenseVerified &&
			actor.sector === input.sector &&
			(selectedGeoSet.size === 0 || selectedGeoSet.has(actor.geoId)),
	);

	const matchedIncentives = matchIncentivesForSectorAndProvinces(
		input.incentives ?? canonicalInvestmentIncentives,
		input.sector,
		input.profiles.map((p) => ({
			id: p.id,
			code: p.code,
			displayName: p.displayName,
		})),
	);
	const checklistItems = input.legalChecklist ?? [];
	const docCodes = new Set(
		checklistItems.map((item) => item.reference.documentCode),
	);
	const statuteCoverage2025_2026 = {
		law91_2025_qh15: docCodes.has(TARGET_STATUTES_2025_2026[0]),
		law122_2025_qh15: docCodes.has(TARGET_STATUTES_2025_2026[1]),
		decree342_2026_nd_cp: docCodes.has(TARGET_STATUTES_2025_2026[2]),
	};
	const ipaContacts = resolveIpaContactsForInquiry({
		provinceCodes,
		provinceNames,
		sector: input.sector,
	});

	const remainingDataGaps: RemainingDataGap[] = [];

	const missingSecondary = layer1Provinces.flatMap((province) =>
		province.indicators
			.filter((ind) => ind.value === null || !ind.scoreEligible)
			.map((ind) => `${province.code}:${ind.code}`),
	);
	if (missingSecondary.length > 0) {
		remainingDataGaps.push({
			code: "GAP_SECONDARY_INDICATORS",
			severity: "blocking",
			layer: "layer1_secondary",
			description: {
				vi: `Thiếu hoặc chưa đủ điều kiện chấm điểm cho ${missingSecondary.length} cặp tỉnh/chỉ tiêu thứ cấp (${missingSecondary.slice(0, 5).join(", ")}).`,
				en: `Missing or non-score-eligible secondary statistics for ${missingSecondary.length} province-indicator pairs (${missingSecondary.slice(0, 5).join(", ")}).`,
			},
			recommendedFieldwork: {
				vi: "Đối chiếu Niên giám Thống kê cấp tỉnh mới nhất hoặc chỉ tiêu thay thế cùng kỳ, cùng ranh giới.",
				en: "Reconcile against latest official provincial statistical yearbook or comparable period indicators.",
			},
		});
	}

	const readUnavailable = input.evidenceReadStatus === "unavailable";
	if (layer2Status !== "verified") {
		remainingDataGaps.push({
			code: readUnavailable
				? "GAP_SURVEY_READ_UNAVAILABLE"
				: layer2Status === "demo_only"
					? "GAP_SURVEY_DEMO_ONLY"
					: layer2Status === "unverified_only"
						? "GAP_SURVEY_UNVERIFIED"
						: "GAP_SURVEY_MISSING",
			severity: "blocking",
			layer: "layer2_needs_wants",
			description: {
				vi: readUnavailable
					? "Tạm thời không thể tải dữ liệu khảo sát nhu cầu khách hàng; chưa thể kết luận là chưa có nghiên cứu đã công bố."
					: layer2Status === "demo_only"
						? "Mới có dữ liệu khảo sát DEMO/fixture cho ngành và địa bàn đã chọn; chưa mở khóa chấm điểm chính thức T04/T05 bằng dữ liệu thật (M03)."
						: layer2Status === "unverified_only"
							? "Đã có dữ liệu khảo sát công bố nhưng chưa hoàn tất xác minh độc lập 4 mắt; chưa mở khóa chấm điểm chính thức T04/T05 (M03)."
							: "Chưa có nghiên cứu nhu cầu khách hàng (T04) được công bố và kiểm chứng cho ngành/địa bàn đã chọn (M03).",
				en: readUnavailable
					? "Customer needs evidence is temporarily unavailable; this is not a no-study result."
					: layer2Status === "demo_only"
						? "Only DEMO/fixture survey records exist for this sector/geography; official T04/T05 scoring remains locked pending verified real fieldwork (M03)."
						: layer2Status === "unverified_only"
							? "Published non-demo survey records are still awaiting independent four-eyes verification; official T04/T05 scoring remains locked (M03)."
							: "No verified non-demo customer needs survey study is available for this sector/geography (M03).",
			},
			recommendedFieldwork: {
				vi: "Triển khai phỏng vấn B2B/nhà đầu tư và khảo sát thí điểm Phụ lục B.1, ẩn danh PII trước khi nhập /internal/surveys và kiểm chứng 4 mắt.",
				en: "Conduct pilot fieldwork per Appendix B.1, mask PII before /internal/surveys ingestion, and complete four-eyes reviewer verification.",
			},
		});
	}

	if (missingFiveIndicators.length > 0) {
		remainingDataGaps.push({
			code: "GAP_NEEDS_WANTS_FIVE_CODES",
			severity: "advisory",
			layer: "layer2_needs_wants",
			description: {
				vi: `Còn thiếu ${missingFiveIndicators.length}/5 mã chỉ tiêu Needs/Wants chuẩn (§2.5) đã xác minh thật: ${missingFiveIndicators.join(", ")}.`,
				en: `Missing ${missingFiveIndicators.length}/5 verified canonical §2.5 Needs/Wants indicators: ${missingFiveIndicators.join(", ")}.`,
			},
			recommendedFieldwork: {
				vi: "Bổ sung bộ câu hỏi còn thiếu trong đợt khảo sát thực địa (chú ý gắn recallPeriod cho PURCHASE_FREQUENCY và buyerRole cho B2B_SUPPLIER_CRITERIA).",
				en: "Include missing §2.5 questions in the fieldwork questionnaire (attach recallPeriod for PURCHASE_FREQUENCY and buyerRole for B2B_SUPPLIER_CRITERIA).",
			},
		});
	}

	if (summary.status === "unavailable" || summary.missingGeoIds.length > 0) {
		remainingDataGaps.push({
			code: "GAP_MARKET_ACTORS_UNVERIFIED",
			severity: "blocking",
			layer: "layer3_market_actors",
			description: {
				vi:
					summary.status === "unavailable"
						? "Chưa có bản ghi đối thủ/nhà phân phối/nhà cung cấp nào đạt kiểm chứng 4 mắt & bản quyền nguồn (R4) cho ngành và địa bàn này."
						: `Còn ${summary.missingGeoIds.length} tỉnh/thành đã chọn chưa có bản ghi đối thủ/nhà phân phối được kiểm chứng 4 mắt (R4).`,
				en:
					summary.status === "unavailable"
						? "Zero four-eyes verified, license-cleared competitors, distributors, or suppliers exist for this sector/geography (R4)."
						: `${summary.missingGeoIds.length} selected province(s) still lack verified four-eyes market actor records (R4).`,
			},
			recommendedFieldwork: {
				vi: "Thu thập danh sách đối thủ/nhà phân phối từ nguồn đăng ký DN hợp pháp hoặc khảo sát thực địa, gửi nháp qua /internal/reviews để Reviewer độc lập xác nhận.",
				en: "Collect licensed enterprise registry or field-verified competitor/distributor records and complete steward-reviewer four-eyes verification on /internal/reviews.",
			},
		});
	}

	const unverifiedLegalCount = checklistItems.filter(
		(item) => item.reviewStatus !== "verified_by_counsel",
	).length;
	if (checklistItems.length === 0 || unverifiedLegalCount > 0) {
		remainingDataGaps.push({
			code: "GAP_LEGAL_COUNSEL_REVIEW",
			severity: "advisory",
			layer: "layer4_legal",
			description: {
				vi:
					checklistItems.length === 0
						? "Chưa tải được danh mục văn bản pháp lý cho ngành đã chọn."
						: `${unverifiedLegalCount}/${checklistItems.length} hạng mục pháp lý mới dừng ở mức ghi nhận nguồn hoặc cần chuyên gia rà soát cho giao dịch cụ thể (§6).`,
				en:
					checklistItems.length === 0
						? "No legal checklist items loaded for the selected sector."
						: `${unverifiedLegalCount}/${checklistItems.length} legal checklist items require deal-specific independent counsel review (§6).`,
			},
			recommendedFieldwork: {
				vi: "Chuyển danh mục pháp lý (gồm 91/2025/QH15, 122/2025/QH15, 342/2026/NĐ-CP) cho tổ chức hành nghề luật sư Việt Nam rà soát điều kiện ngành nghề cụ thể.",
				en: "Engage licensed Vietnam legal counsel to verify sector- and deal-specific applicability (including 91/2025/QH15, 122/2025/QH15, 342/2026/ND-CP).",
			},
		});
	}

	return {
		schemaVersion: "market-entry-dossier-v1",
		generatedAt,
		governanceStatus: {
			designed: [
				"Khung Market Entry 4 lớp (thứ cấp, needs/wants & phân khúc 4 chiều, đối thủ/nhà cung cấp kiểm chứng, pháp lý & ưu đãi) (§2–§6).",
			],
			built: [
				"Hệ thống bảng/API/export hợp nhất dữ liệu thứ cấp, 5 chỉ tiêu §2.5, market_actors 4 mắt và danh mục pháp lý 2025–2026.",
			],
			verified: [
				...(layer2Status === "verified"
					? [
							"Đã có nghiên cứu nhu cầu khách hàng không phải DEMO được xác minh 4 mắt.",
						]
					: []),
				...(summary.status === "available"
					? [
							`Đã có ${summary.totalVerified} bản ghi đối thủ/nhà phân phối/nhà cung cấp kiểm chứng 4 mắt.`,
						]
					: []),
			],
			advisoryNotice: {
				vi: "Tài liệu phục vụ chuẩn bị gia nhập thị trường; tách bạch trạng thái Đã thiết kế / Đã xây / Đã xác minh (§8.3) và KHÔNG thay thế ý kiến pháp lý hoặc xác nhận đủ điều kiện đầu tư (§6).",
				en: "Advisory market-entry dossier separating Designed / Built / Verified states (§8.3); NOT a formal legal opinion or certification of investment eligibility (§6).",
			},
		},
		scope: {
			sector: input.sector,
			sectorLabel: input.sectorLabel,
			targetSegment: input.targetSegment?.trim() || null,
			hypotheses: input.hypotheses?.trim() || null,
			provinces: input.profiles.map((p) => ({
				id: p.id,
				code: p.code,
				name: p.displayName,
				geographyVersion: p.geographyVersion,
			})),
		},
		layer1_secondaryIndicators: {
			criteria: input.criteria.map((c, idx) => ({
				code: c.code,
				label: c.label,
				unit: c.unit,
				weightPercent: Number.isFinite(input.weights[idx])
					? input.weights[idx]
					: 0,
			})),
			provinces: layer1Provinces,
		},
		layer2_needsWantsAndSegments: {
			status: layer2Status,
			coveredFiveIndicators,
			missingFiveIndicators,
			studies: matchingStudies.map((study) => ({
				studyId: study.studyId,
				code: study.code,
				title: study.title,
				segment: study.segment,
				segmentProfile: study.segmentProfile ?? null,
				sampleSize: study.sampleSize,
				periodLabel: study.periodLabel,
				sourceName: study.sourceName,
				sourceUrl: study.sourceUrl,
				isDemo: study.isDemo,
				verifiedAt: study.verifiedAt ?? null,
				coveredGeoIds: study.coveredGeoIds,
				disclosures: getStudyDisclosures(
					study.questions.map((q) => q.questionCode),
					study.segmentProfile,
				),
			})),
			decisionScoring: {
				officialStatus: input.officialResult.ok ? "computed" : "refused",
				...(input.evidenceReadStatus
					? { evidenceReadStatus: input.evidenceReadStatus }
					: {}),
				officialScores: input.officialResult.ok
					? input.officialResult.results.map((r) => ({
							id: r.id,
							name: r.name,
							score: Number(r.score.toFixed(2)),
						}))
					: [],
				officialRefusalCodes: input.officialResult.ok
					? []
					: input.officialResult.reasons.map((r) => r.code),
				exploratoryWhatIfScores: input.whatIfResult?.ok
					? input.whatIfResult.results.map((r) => ({
							id: r.id,
							name: r.name,
							score: Number(r.score.toFixed(2)),
						}))
					: [],
				customerEvidenceStatus: normalizeCustomerEvidence(input.evidence)
					.status,
			},
		},
		layer3_competitiveLandscape: {
			summary,
			actors: verifiedActors,
		},
		layer4_legalAndIncentives: {
			legalStatusLabel: {
				vi: "Nguồn pháp lý đã ghi nhận — Cần kiểm tra theo ngành/địa điểm",
				en: "Legal sources recorded — Requires sector and location verification",
			},
			statuteCoverage2025_2026,
			checklist: checklistItems.map((item) => ({
				code: item.code,
				title: item.title,
				documentCode: item.reference.documentCode,
				effectiveFrom: item.reference.effectiveFrom,
				reviewStatus: item.reviewStatus,
				checklistItem: item.checklistItem,
				officialUrl: item.reference.officialUrl,
			})),
			incentives: matchedIncentives.incentives.map((inc) => ({
				code: inc.code,
				title: inc.title,
				documentCode: inc.reference.documentCode,
				headlineBenefit: inc.headlineBenefit,
			})),
			ipaContacts: ipaContacts.map((c) => ({
				provinceName: c.provinceName,
				organization: c.organization,
				department: c.department,
				publicEmail: c.publicEmail,
				officialUrl: c.officialUrl,
			})),
		},
		remainingDataGaps,
	};
}

export function formatMarketEntryDossierMarkdown(
	dossier: MarketEntryDossier,
	locale: "vi" | "en",
): string {
	const isVi = locale === "vi";
	const pick = (pair: { vi: string; en: string }) => (isVi ? pair.vi : pair.en);
	const lines: string[] = [];

	lines.push(
		`# ${isVi ? "HỒ SƠ MARKET ENTRY HỢP NHẤT" : "UNIFIED MARKET ENTRY DOSSIER"} — ${dossier.scope.sectorLabel.toUpperCase()}`,
	);
	lines.push(`- **Schema:** ${dossier.schemaVersion}`);
	lines.push(
		`- **${isVi ? "Thời gian xuất" : "Generated at"}:** ${dossier.generatedAt}`,
	);
	lines.push(
		`- **${isVi ? "Địa bàn" : "Provinces"}:** ${dossier.scope.provinces.map((p) => `${p.name} (${p.code})`).join(", ") || (isVi ? "Chưa chọn" : "None")}`,
	);
	lines.push(
		`- **${isVi ? "Phân khúc mục tiêu" : "Target segment"}:** ${dossier.scope.targetSegment ?? (isVi ? "Chưa ghi nhận" : "Not specified")}`,
	);
	lines.push(
		`- **${isVi ? "Giả thuyết" : "Hypotheses"}:** ${dossier.scope.hypotheses ?? (isVi ? "Chưa ghi nhận" : "Not specified")}`,
	);
	lines.push(
		`- **${isVi ? "Trạng thái xác minh (§8.3)" : "Verification governance (§8.3)"}:** ${
			dossier.governanceStatus.verified.length > 0
				? dossier.governanceStatus.verified.join(" | ")
				: isVi
					? "Chưa có xác minh thực địa (mới ở trạng thái Đã thiết kế & Đã xây)."
					: "No verified fieldwork yet (Designed & Built only)."
		}`,
	);
	lines.push(
		`- **${isVi ? "Lưu ý" : "Notice"}:** ${pick(dossier.governanceStatus.advisoryNotice)}`,
	);

	lines.push("");
	lines.push(
		`## 1. ${isVi ? "Lớp 1 — Chỉ tiêu Thống kê Thứ cấp cấp Tỉnh" : "Layer 1 — Provincial Secondary Indicators"}`,
	);
	const cols = [
		isVi ? "Chỉ tiêu" : "Indicator",
		isVi ? "Đơn vị" : "Unit",
		isVi ? "Trọng số (%)" : "Weight (%)",
		...dossier.layer1_secondaryIndicators.provinces.map((p) => p.name),
	];
	lines.push(`| ${cols.join(" | ")} |`);
	lines.push(`| ${cols.map(() => "---").join(" | ")} |`);
	for (const c of dossier.layer1_secondaryIndicators.criteria) {
		const cells = dossier.layer1_secondaryIndicators.provinces.map((p) => {
			const hit = p.indicators.find((i) => i.code === c.code);
			return hit && hit.value !== null
				? `${hit.value} (${hit.period ?? "-"})`
				: "—";
		});
		lines.push(
			`| ${c.label} | ${c.unit} | ${c.weightPercent}% | ${cells.join(" | ")} |`,
		);
	}

	lines.push("");
	lines.push(
		`## 2. ${isVi ? "Lớp 2 — Nhu cầu/Mong muốn (§2.5) & Phân khúc 4 chiều (§2.3)" : "Layer 2 — Needs/Wants (§2.5) & 4-Dimension Segments (§2.3)"}`,
	);
	lines.push(
		`- **${isVi ? "Trạng thái bằng chứng" : "Evidence status"}:** ${dossier.layer2_needsWantsAndSegments.status}`,
	);
	lines.push(
		`- **${isVi ? "Chỉ tiêu §2.5 đã có dữ liệu thật" : "Verified §2.5 indicators"}:** ${dossier.layer2_needsWantsAndSegments.coveredFiveIndicators.join(", ") || (isVi ? "Chưa có" : "None")}`,
	);
	lines.push(
		`- **${isVi ? "Chỉ tiêu §2.5 còn thiếu" : "Missing §2.5 indicators"}:** ${dossier.layer2_needsWantsAndSegments.missingFiveIndicators.join(", ") || (isVi ? "Không" : "None")}`,
	);
	for (const study of dossier.layer2_needsWantsAndSegments.studies) {
		lines.push(
			`- **${study.code} (${study.isDemo ? "DEMO" : study.verifiedAt ? "VERIFIED" : "UNVERIFIED"}, n=${study.sampleSize}):** ${pick(study.title)} — ${study.segment} (${study.periodLabel})`,
		);
	}

	lines.push("");
	lines.push(
		`## 3. ${isVi ? "Lớp 3 — Môi trường Cạnh tranh & Nguồn cung (market_actor / POI)" : "Layer 3 — Verified Competitors, Distributors & Suppliers (market_actor)"}`,
	);
	lines.push(
		`- **${isVi ? "Ghi chú kiểm chứng" : "Governance disclosure"}:** ${pick(dossier.layer3_competitiveLandscape.summary.disclosure)}`,
	);
	if (dossier.layer3_competitiveLandscape.actors.length === 0) {
		lines.push(
			`- ${isVi ? "Chưa có đối thủ/nhà phân phối nào đạt kiểm chứng 4 mắt & bản quyền nguồn (M03)." : "No four-eyes verified, license-cleared market actors available (M03)."}`,
		);
	} else {
		for (const actor of dossier.layer3_competitiveLandscape.actors) {
			lines.push(
				`- **${actor.name}** (${pick(MARKET_ACTOR_KIND_LABELS[actor.actorKind])}, ${actor.provinceName}, ${actor.channelPresence}) — ${actor.sourceName} (${actor.sourceLicense}) · ${actor.sourceUrl}`,
			);
		}
	}

	lines.push("");
	lines.push(
		`## 4. ${isVi ? "Lớp 4 — Pháp lý Gia nhập Thị trường (2025–2026) & Ưu đãi Đầu tư" : "Layer 4 — Market-Entry Legal Readiness (2025–2026) & Investment Incentives"}`,
	);
	lines.push(
		`- **${isVi ? "Nhãn trạng thái hồ sơ" : "Dossier legal status"}:** ${pick(dossier.layer4_legalAndIncentives.legalStatusLabel)}`,
	);
	lines.push(
		`- **2025–2026 Statutes:** 91/2025/QH15=${dossier.layer4_legalAndIncentives.statuteCoverage2025_2026.law91_2025_qh15 ? "yes" : "no"}, 122/2025/QH15=${dossier.layer4_legalAndIncentives.statuteCoverage2025_2026.law122_2025_qh15 ? "yes" : "no"}, 342/2026/NĐ-CP=${dossier.layer4_legalAndIncentives.statuteCoverage2025_2026.decree342_2026_nd_cp ? "yes" : "no"}`,
	);
	for (const item of dossier.layer4_legalAndIncentives.checklist) {
		lines.push(
			`- [ ] **${pick(item.title)}** (${item.documentCode}, ${item.effectiveFrom}, status=${item.reviewStatus}): ${pick(item.checklistItem)}`,
		);
	}
	for (const inc of dossier.layer4_legalAndIncentives.incentives) {
		lines.push(
			`- **${isVi ? "Ưu đãi" : "Incentive"} — ${pick(inc.title)} (${inc.documentCode}):** ${pick(inc.headlineBenefit)}`,
		);
	}
	for (const contact of dossier.layer4_legalAndIncentives.ipaContacts) {
		lines.push(
			`- **IPA (${contact.provinceName}):** ${pick(contact.organization)} (${contact.publicEmail}) · ${contact.officialUrl}`,
		);
	}

	lines.push("");
	lines.push(
		`## 5. ${isVi ? "Danh sách Khoảng trống Dữ liệu & Khảo sát Thực địa Tiếp theo" : "Remaining Data Gaps & Recommended Fieldwork"}`,
	);
	if (dossier.remainingDataGaps.length === 0) {
		lines.push(
			`- ${isVi ? "Không phát hiện khoảng trống dữ liệu lớn trong phạm vi lựa chọn hiện tại." : "No blocking data gaps detected for the current selection."}`,
		);
	} else {
		for (const gap of dossier.remainingDataGaps) {
			lines.push(
				`- **[${gap.severity.toUpperCase()} · ${gap.code}]** ${pick(gap.description)} → *${isVi ? "Khuyến nghị thực địa" : "Next step"}:* ${pick(gap.recommendedFieldwork)}`,
			);
		}
	}

	return `${lines.join("\n")}\n`;
}
