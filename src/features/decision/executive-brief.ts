import type { Locale, UiLocale } from "../../lib/i18n/locale";

export function executiveCostBrief<
	T extends {
		province: { code: string; displayName: string };
		estimate: { net: number } | null;
		sensitivity: { delta: number } | null;
	},
>(locations: readonly T[], rentShock: number, elecShock: number) {
	return {
		advisoryOnly: true as const,
		currency: "VND",
		rentShock,
		elecShock,
		rows: locations.map(({ province, estimate, sensitivity }) => ({
			code: province.code,
			name: province.displayName,
			net: estimate?.net ?? null,
			delta: sensitivity?.delta ?? null,
		})),
	};
}

import type { Profile } from "../geography/types";
import { resolveIpaContactsForInquiry } from "../inquiries/ipa-directory";
import {
	canonicalInvestmentIncentives,
	type InvestmentIncentiveItem,
	matchIncentivesForSectorAndProvinces,
} from "./investment-incentives";
import {
	canonicalInvestmentOpportunities,
	filterOpportunities,
	type InvestmentOpportunityItem,
} from "./investment-opportunities";
import type { LegalReadinessItem } from "./legal-readiness";
import {
	type CriterionDefinition,
	type Evidence,
	normalizeCustomerEvidence,
	type ScoringReason,
	type SectorId,
} from "./model";
import type { PublishedSurveyRead } from "./survey-evidence-repository";

export function buildExecutiveBriefMarkdown(input: {
	locale: Locale;
	uiLocale?: UiLocale;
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
	snapshot?: {
		snapshotId: string;
		formulaVersion: string;
		datasetRelease: string;
		geographyRelease: string;
		surveyRelease: string;
	};
	whatIfResult?:
		| { ok: true; results: Array<{ id: string; name: string; score: number }> }
		| { ok: false; reasons: ScoringReason[] }
		| null;
	incentives?: readonly InvestmentIncentiveItem[];
	opportunities?: readonly InvestmentOpportunityItem[];
	legalChecklist?: readonly LegalReadinessItem[];
	generatedAt?: Date;
}): string {
	const isVi = input.locale === "vi";
	const uiLocale = input.uiLocale ?? input.locale;
	const pick = (pair: { vi: string; en: string }) => (isVi ? pair.vi : pair.en);
	const L = (t: {
		vi: string;
		en: string;
		ja: string;
		ko: string;
		zhHans: string;
		zhHant: string;
	}) =>
		t[
			uiLocale === "zh-Hans"
				? "zhHans"
				: uiLocale === "zh-Hant"
					? "zhHant"
					: uiLocale
		];
	const stamp = (input.generatedAt ?? new Date()).toISOString();
	const provinceCodes = input.profiles.map((p) => p.code);
	const provinceNames = input.profiles.map((p) => p.displayName);

	const matchedIncentives = matchIncentivesForSectorAndProvinces(
		input.incentives ?? canonicalInvestmentIncentives,
		input.sector,
		input.profiles.map((p) => ({
			id: p.id,
			code: p.code,
			displayName: p.displayName,
		})),
	);
	const matchedOpportunities = filterOpportunities(
		input.opportunities ?? canonicalInvestmentOpportunities,
		{
			sector: input.sector,
			provinceCodes,
		},
	);
	const ipaContacts = resolveIpaContactsForInquiry({
		provinceCodes,
		provinceNames,
		sector: input.sector,
	});

	const lines: string[] = [];
	lines.push(
		`# ${L({
			vi: "BÁO CÁO TÓM TẮT ĐIỀU HÀNH (EXECUTIVE LOCATION BRIEF)",
			en: "EXECUTIVE LOCATION BRIEF",
			ja: "エグゼクティブ立地概要",
			ko: "경영진 입지 브리프",
			zhHans: "高管选址简报",
			zhHant: "高階主管選址簡報",
		})} — ${input.sectorLabel.toUpperCase()}`,
	);
	lines.push(
		`- **${L({ vi: "Thời gian xuất", en: "Generated at", ja: "生成日時", ko: "생성 시각", zhHans: "生成时间", zhHant: "產生時間" })}:** ${stamp}\n- **${L({ vi: "Địa bàn so sánh", en: "Compared provinces", ja: "比較対象の省", ko: "비교 대상 성", zhHans: "比较省份", zhHant: "比較省份" })}:** ${provinceNames.join(", ") || L({ vi: "Chưa chọn", en: "None selected", ja: "未選択", ko: "선택 없음", zhHans: "未选择", zhHant: "未選取" })}\n- **${L({ vi: "Tính chất tài liệu", en: "Document status", ja: "文書の位置付け", ko: "문서 상태", zhHans: "文档状态", zhHant: "文件狀態" })}:** ${L({ vi: "Báo cáo phân tích bối cảnh thị trường & chuẩn bị hồ sơ (Không phải ý kiến pháp lý hoặc xác nhận đủ điều kiện đầu tư)", en: "Market-entry context & planning brief (Advisory only; does not certify legal eligibility or approval)", ja: "市場参入の状況分析・計画概要（助言目的のみ。法的適格性や承認を証明するものではありません）", ko: "시장 진입 맥락 및 계획 브리프 (자문용이며 법적 자격이나 승인을 인증하지 않음)", zhHans: "市场进入背景与规划简报（仅供参考；不证明法律资格或审批结果）", zhHant: "市場進入背景與規劃簡報（僅供參考；不證明法律資格或核准結果）" })}`,
	);
	if (input.snapshot) {
		lines.push(
			`- **Scenario snapshot:** ${input.snapshot.snapshotId} · ${input.snapshot.formulaVersion} · ${input.snapshot.datasetRelease} · ${input.snapshot.geographyRelease} · ${input.snapshot.surveyRelease}`,
		);
	}

	lines.push("");
	lines.push(
		`## 1. ${L({ vi: "Giả định Nhà đầu tư & Phân khúc mục tiêu", en: "Investor Assumptions & Target Segment", ja: "投資家の前提条件とターゲットセグメント", ko: "투자자 전제 및 목표 세그먼트", zhHans: "投资者假设与目标细分市场", zhHant: "投資者假設與目標細分市場" })}`,
	);
	lines.push(
		`- **${L({ vi: "Phân khúc khách hàng mục tiêu", en: "Target customer segment", ja: "ターゲット顧客セグメント", ko: "목표 고객 세그먼트", zhHans: "目标客户细分市场", zhHant: "目標客戶細分市場" })}:** ${input.targetSegment?.trim() || L({ vi: "Chưa ghi nhận", en: "Not specified", ja: "未記載", ko: "미기재", zhHans: "未填写", zhHant: "未填寫" })}`,
	);
	lines.push(
		`- **${L({ vi: "Giả thuyết nghiên cứu", en: "Research hypotheses", ja: "調査仮説", ko: "조사 가설", zhHans: "研究假设", zhHant: "研究假設" })}:** ${input.hypotheses?.trim() || L({ vi: "Chưa ghi nhận", en: "Not specified", ja: "未記載", ko: "미기재", zhHans: "未填写", zhHant: "未填寫" })}`,
	);

	lines.push("");
	lines.push(
		`## 2. ${L({ vi: "Bảng So sánh Chỉ tiêu Thống kê Đã công bố", en: "Published Provincial Indicator Comparison", ja: "公開済み省別指標の比較", ko: "공개된 성과 지표 비교", zhHans: "已发布省级指标比较", zhHant: "已發布省級指標比較" })}`,
	);
	const headerCols = [
		L({
			vi: "Chỉ tiêu",
			en: "Indicator",
			ja: "指標",
			ko: "지표",
			zhHans: "指标",
			zhHant: "指標",
		}),
		L({
			vi: "Đơn vị",
			en: "Unit",
			ja: "単位",
			ko: "단위",
			zhHans: "单位",
			zhHant: "單位",
		}),
		L({
			vi: "Trọng số (%)",
			en: "Weight (%)",
			ja: "重み (%)",
			ko: "가중치 (%)",
			zhHans: "权重 (%)",
			zhHant: "權重 (%)",
		}),
		...provinceNames,
	];
	lines.push(`| ${headerCols.join(" | ")} |`);
	lines.push(`| ${headerCols.map(() => "---").join(" | ")} |`);
	input.criteria.forEach((criterion, idx) => {
		const values = input.profiles.map((profile) => {
			const obs = profile.observations.find(
				(item) => item.indicator === criterion.code,
			);
			return obs?.value != null ? `${obs.value} (${obs.period})` : "—";
		});
		lines.push(
			`| ${criterion.label} | ${criterion.unit} | ${Number.isFinite(input.weights[idx]) ? input.weights[idx] : 0}% | ${values.join(" | ")} |`,
		);
	});

	const normalizedEvidence = normalizeCustomerEvidence(input.evidence);
	const evidenceSummary =
		input.evidenceReadStatus === "unavailable"
			? L({
					vi: "Tạm thời không thể tải dữ liệu khảo sát nhu cầu khách hàng.",
					en: "Customer needs evidence is temporarily unavailable.",
					ja: "顧客ニーズ証拠を一時的に取得できません。",
					ko: "고객 니즈 증거를 일시적으로 불러올 수 없습니다.",
					zhHans: "客户需求证据暂时不可用。",
					zhHant: "客戶需求證據暫時無法取得。",
				})
			: normalizedEvidence.status === "verified" ||
					normalizedEvidence.status === "self_reported"
				? `${normalizedEvidence.segment ?? ""}${normalizedEvidence.sampleSize != null ? ` (n=${normalizedEvidence.sampleSize}` : ""}${normalizedEvidence.source ? `${normalizedEvidence.sampleSize != null ? ", " : " ("}${normalizedEvidence.source})` : normalizedEvidence.sampleSize != null ? ")" : ""}`
				: normalizedEvidence.status === "synthetic"
					? `DEMO — ${normalizedEvidence.segment ?? ""}${normalizedEvidence.sampleSize != null ? ` (n=${normalizedEvidence.sampleSize})` : ""}`
					: L({
							vi: "Chưa có nghiên cứu nhu cầu khách hàng được công bố",
							en: "No published customer needs study available",
							ja: "公開済みの顧客ニーズ調査はありません",
							ko: "공개된 고객 니즈 조사가 없습니다",
							zhHans: "没有已发布的客户需求研究",
							zhHant: "沒有已發布的客戶需求研究",
						});

	lines.push("");
	lines.push(
		`## 3. ${L({ vi: "Kết quả Đánh giá Đa tiêu chí & Bằng chứng Nhu cầu (F04/F05)", en: "Multi-Criteria Assessment & Customer Evidence (F04/F05)", ja: "多基準評価と顧客ニーズの証拠 (F04/F05)", ko: "다기준 평가 및 고객 증거 (F04/F05)", zhHans: "多指标评估与客户需求证据 (F04/F05)", zhHant: "多指標評估與客戶需求證據 (F04/F05)" })}`,
	);
	lines.push(
		`- **${L({ vi: "Trạng thái bằng chứng nhu cầu (T04)", en: "Customer needs evidence status (T04)", ja: "顧客ニーズ証拠の状態 (T04)", ko: "고객 니즈 증거 상태 (T04)", zhHans: "客户需求证据状态 (T04)", zhHant: "客戶需求證據狀態 (T04)" })}:** ${evidenceSummary}`,
	);
	if (input.officialResult.ok) {
		for (const item of input.officialResult.results) {
			lines.push(`- **${item.name}:** ${item.score.toFixed(2)} / 100`);
		}
	} else {
		lines.push(
			`- **${L({ vi: "Điểm chính thức (T05)", en: "Official score (T05)", ja: "公式スコア (T05)", ko: "공식 점수 (T05)", zhHans: "正式评分 (T05)", zhHant: "正式評分 (T05)" })}:** ${L({ vi: "Từ chối chấm điểm chính thức do chưa đủ điều kiện dữ liệu/bằng chứng khảo sát", en: "Official score refused due to missing required survey evidence or scoring eligibility", ja: "必要な調査証拠または採点資格が不足しているため、公式スコアは算出されません", ko: "필수 설문 증거 또는 평가 자격이 없어 공식 점수를 산출하지 않음", zhHans: "由于缺少必要的调查证据或评分资格，未提供正式评分", zhHant: "因缺少必要的調查證據或評分資格，未提供正式評分" })}`,
		);
	}
	if (input.whatIfResult?.ok) {
		lines.push(
			`- **${L({ vi: "Xếp hạng What-if tham khảo (Không chính thức)", en: "Exploratory What-if Ranking (Non-official)", ja: "参考 What-if ランキング（非公式）", ko: "참고 What-if 순위 (비공식)", zhHans: "探索性 What-if 排名（非正式）", zhHant: "探索性 What-if 排名（非正式）" })}:** ${input.whatIfResult.results.map((r) => `${r.name}: ${r.score.toFixed(1)}/100`).join(" · ")}`,
		);
	}

	lines.push("");
	lines.push(
		`## 4. ${L({ vi: "Khu công nghiệp & Dự án Kêu gọi Đầu tư tiêu biểu", en: "Featured Industrial Parks & Investment Opportunities", ja: "主な工業団地と投資機会", ko: "주요 산업단지 및 투자 기회", zhHans: "重点工业园区与投资机会", zhHant: "重點工業區與投資機會" })}`,
	);
	if (matchedOpportunities.length === 0) {
		lines.push(
			`- ${L({ vi: "Chưa có dự án mẫu khớp trực tiếp với bộ tỉnh/ngành đã chọn.", en: "No featured zone/project records match the current province/sector filter.", ja: "選択した省・業種に直接一致する主なゾーン／プロジェクトはありません。", ko: "선택한 성·업종 필터에 직접 일치하는 주요 구역/프로젝트가 없습니다.", zhHans: "没有重点园区/项目记录直接匹配当前省份/行业筛选条件。", zhHant: "沒有重點園區／專案記錄直接符合目前省份／產業篩選條件。" })}`,
		);
	} else {
		for (const opp of matchedOpportunities) {
			const areaPart =
				opp.availableAreaHa !== null &&
				opp.totalAreaHa !== null &&
				opp.occupancyPercent !== null
					? `${L({ vi: "Diện tích trống", en: "Available", ja: "空き面積", ko: "가용 면적", zhHans: "可用面积", zhHant: "可用面積" })}: ${opp.availableAreaHa}/${opp.totalAreaHa} ha (${L({ vi: "Lấp đầy", en: "Occupancy", ja: "入居率", ko: "입주율", zhHans: "入住率", zhHant: "入住率" })}: ${opp.occupancyPercent}%)`
					: `${L({ vi: "Diện tích trống", en: "Available", ja: "空き面積", ko: "가용 면적", zhHans: "可用面积", zhHant: "可用面積" })}: —`;
			const capPart =
				opp.investmentMinUsdM !== null && opp.investmentMaxUsdM !== null
					? `$${opp.investmentMinUsdM}M–$${opp.investmentMaxUsdM}M`
					: "—";
			lines.push(
				`- **${pick(opp.title)} (${opp.provinceName})** — ${areaPart} · ${L({ vi: "Vốn mục tiêu", en: "Target cap", ja: "目標投資額", ko: "목표 투자액", zhHans: "目标投资额", zhHant: "目標投資額" })}: ${capPart}`,
			);
		}
	}

	lines.push("");
	lines.push(
		`## 5. ${L({ vi: "Khung Ưu đãi Đầu tư Tham khảo (Ngành × Địa bàn)", en: "Advisory Investment Incentives (Sector × Location)", ja: "参考投資優遇措置（業種 × 地域）", ko: "참고 투자 인센티브 (업종 × 지역)", zhHans: "参考投资优惠（行业 × 地区）", zhHant: "參考投資優惠（產業 × 地區）" })}`,
	);
	for (const inc of matchedIncentives.incentives) {
		lines.push(
			`- **${pick(inc.title)} (${inc.reference.documentCode}):** ${pick(inc.headlineBenefit)}`,
		);
	}

	if (input.legalChecklist && input.legalChecklist.length > 0) {
		lines.push("");
		lines.push(
			`## 6. ${L({ vi: "Danh mục Pháp lý Chuẩn bị Gia nhập Thị trường", en: "Market-Entry Legal Readiness Checklist", ja: "市場参入に向けた法務準備チェックリスト", ko: "시장 진입 법률 준비 체크리스트", zhHans: "市场进入法律准备清单", zhHant: "市場進入法律準備清單" })}`,
		);
		for (const item of input.legalChecklist) {
			lines.push(
				`- [ ] **${pick(item.title)}** (${item.reference.documentCode}, ${L({ vi: "hiệu lực", en: "effective", ja: "発効", ko: "시행", zhHans: "生效", zhHant: "生效" })} ${item.reference.effectiveFrom}): ${pick(item.checklistItem)}`,
			);
		}
	}

	lines.push("");
	lines.push(
		`## 7. ${L({ vi: "Đầu mối Xúc tiến Đầu tư Địa phương (IPA / Ban Quản lý KCN-KKT)", en: "Recommended Provincial IPA & Industrial Zone Authorities", ja: "推奨される省のIPA・工業団地当局", ko: "권장 성 IPA 및 산업단지 기관", zhHans: "推荐省级 IPA 与工业园区主管机构", zhHant: "推薦省級 IPA 與工業區主管機構" })}`,
	);
	for (const contact of ipaContacts) {
		lines.push(
			`- **${pick(contact.organization)} (${contact.provinceName}):** ${pick(contact.department)} · Email: ${contact.publicEmail} · ${contact.officialUrl}`,
		);
	}

	return `${lines.join("\n")}\n`;
}
