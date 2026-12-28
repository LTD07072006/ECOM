/**
 * Huế studies — the AI block shared by the five decision pages.
 * Pure module: no React, no filesystem, no network at import time, so both the
 * browser widget and the server route can read the same contract.
 *
 * What may leave the browser is deliberately narrow. The payload carries the
 * study scope (wards, up to three centres, one industry, one radius) and the
 * free question — never a note, a contact, a saved survey row or a share link.
 * Money typed into the compare page travels only when the reader ticks the
 * consent box, and the server recomputes every figure from the published files
 * before a model sees it.
 */
import type { Locale } from "../../../lib/i18n/locale";
import { redactPii } from "../../ai/investor-chat-intent";
import type { Industry } from "../competition";
import type { Data } from "../model";
import { type Coordinates, coordinatesOf, pointProperties } from "../points";
import { sights } from "../sights-data";
import { demoCenters } from "./study";

/** The catalogue record at one point: a POI, a sample company, or a sight. */
function publishedAt(
	center: Coordinates,
	data?: Data,
): { id: string; sendable: boolean } | null {
	const demo = demoCenters.findIndex(
		(p) => p.lon === center.lon && p.lat === center.lat,
	);
	if (demo >= 0)
		return {
			id: ["node/13764151602", "node/9852477504"][demo],
			sendable: true,
		};
	const match = (f: GeoJSON.Feature) => {
		const p = coordinatesOf(f);
		return (
			p?.lon === center.lon && p.lat === center.lat && !!pointProperties(f).name
		);
	};
	const f =
		data?.pois?.features.find(match) ??
		data?.companies?.features.find(
			(p) => match(p) && pointProperties(p).sample,
		);
	if (f) return { id: pointProperties(f).id, sendable: true };
	/*
	 * The published sight catalogue is public even when its anchor is not a POI
	 * (Kỳ Đài, Lăng Tự Đức, Ga Huế, Đồi Vọng Cảnh). Its record id says the point
	 * is public; it is not a POI id, so it is never sent as a centre.
	 */
	const sight = sights.find(
		(entry) => entry.lon === center.lon && entry.lat === center.lat,
	);
	return sight ? { id: sight.id, sendable: false } : null;
}

export function publicIds(centers: Coordinates[], data?: Data) {
	const ids: string[] = [];
	for (const center of centers) {
		const published = publishedAt(center, data);
		// The server labels by index: never move B into A’s slot.
		if (!published?.sendable) return [];
		ids.push(published.id);
	}
	return ids;
}

export type CenterSendability = "sendable" | "catalogue-only" | "private";

/**
 * Classifies one centre so the UI never silently drops a public monument
 * anchor and never mislabels a published sight as a private point.
 */
export function centerSendability(
	center: Coordinates,
	data?: Data,
): CenterSendability {
	const published = publishedAt(center, data);
	if (!published) return "private";
	return published.sendable ? "sendable" : "catalogue-only";
}

/**
 * Whether a centre is a published point at all. The widget's “a centre is
 * private” note must stay off for a public monument, even when that monument's
 * anchor is a catalogue record the centre list cannot send.
 */
export function publicCentre(center: Coordinates, data?: Data): boolean {
	return publishedAt(center, data) !== null;
}

export type StudyAiRedactedKind = "email" | "phone" | "cccd" | "location";

export type SafeQuestionResult = {
	sanitized: string;
	redactedKinds: StudyAiRedactedKind[];
};

const COORD_PAIR_RE =
	/[-+]?\d{1,3}[.,]\d{3,}\s*[,;/ ]+\s*[-+]?\d{1,3}[.,]\d{3,}/g;
const COORD_SINGLE_RE = /[-+]?\d{1,3}[.,]\d{4,}/g;

export function sanitizeStudyQuestion(text: string): SafeQuestionResult {
	const pii = redactPii(text);
	const kinds = new Set<StudyAiRedactedKind>(pii.redactedKinds);
	let sanitized = pii.sanitized.replace(COORD_PAIR_RE, () => {
		kinds.add("location");
		return "[location]";
	});
	sanitized = sanitized.replace(COORD_SINGLE_RE, () => {
		kinds.add("location");
		return "[location]";
	});
	return { sanitized, redactedKinds: [...kinds] };
}

export function safeQuestion(text: string) {
	return sanitizeStudyQuestion(text).sanitized;
}

export function studyAiRedactionWarning(
	redactedKinds: readonly StudyAiRedactedKind[],
	locale: Locale,
): string | null {
	if (redactedKinds.length === 0) return null;
	const hasPersonal = redactedKinds.some((kind) => kind !== "location");
	const hasLocation = redactedKinds.includes("location");
	if (hasPersonal && hasLocation) {
		return locale === "vi"
			? "Đã ẩn thông tin cá nhân và tọa độ trong câu hỏi trước khi xử lý."
			: "Personal identifiers and coordinates in the question were masked before processing.";
	}
	if (hasLocation) {
		return locale === "vi"
			? "Đã ẩn tọa độ trong câu hỏi trước khi xử lý."
			: "Coordinates in the question were masked before processing.";
	}
	return locale === "vi"
		? "Đã ẩn thông tin cá nhân trong câu hỏi trước khi xử lý."
		: "Personal identifiers in the question were masked before processing.";
}

/* ------------------------------------------------------------------- pages */

export const studyAiPages = [
	"atlas",
	"compare",
	"customers",
	"fieldwork",
	"heritage",
] as const;
/** Includes `"map"` for the `/hue` drawer while keeping `studyAiPages` aligned with `studyRoutes`. */
export const studyAiAllPages = [...studyAiPages, "map"] as const;
export type StudyAiPage = (typeof studyAiAllPages)[number];

export const studyAiClientTimeoutMs = 55_000;

export const studyAiFallbackReasons = [
	"no-consent",
	"unavailable",
	"outage",
	"invalid",
] as const;
export type StudyAiFallbackReason = (typeof studyAiFallbackReasons)[number];

/** Same five keys `competition.ts` counts, repeated so a route never loads the SDK. */
export const studyAiIndustries = [
	"cafe",
	"restaurant",
	"hotel",
	"school",
	"tourism",
] as const satisfies readonly Industry[];

export const studyAiMaxCenters = 3;
export const studyAiMaxWards = 3;
export const studyAiMinRadiusKm = 0.05;
export const studyAiMaxRadiusKm = 50;
export const studyAiMaxQuestion = 500;

/* ------------------------------------------------------------------ inputs */

export type StudyAiScope = {
	wards: string[];
	centers: Coordinates[];
	industry: Industry;
	radiusKm: number;
};

/**
 * One site's money. `fitOut` is one-time and stays out of the monthly fixed
 * cost, so a break-even day never pays the fitting-out bill twice.
 */
export type StudyAiFinanceEntry = {
	rent: number;
	fitOut: number;
	payroll: number;
	utilities: number;
	operations: number;
	price: number;
	variableCost: number;
	days: number;
	orders: number;
};

export type StudyAiRequest = {
	page: StudyAiPage;
	locale: Locale;
	question: string;
	/** True only after the reader agreed to send the summary to a provider. */
	consent: boolean;
	scope: StudyAiScope;
	finance?: StudyAiFinanceEntry[];
};

/* ----------------------------------------------------------------- outputs */

export type StudyAiCitation = {
	id: string;
	label: string;
	source: string;
	period?: string | null;
	url?: string | null;
};

export type StudyAiWardEvidence = {
	code: string;
	name: string;
	population: number | null;
	areaKm2: number | null;
	pois: number;
	namedPois: number;
	companies: number;
};

export type StudyAiCenterEvidence = {
	/** A, B or C in the order the reader placed them. */
	label: string;
	/** Published object id, e.g. `node/9852477504`; null for a taken point. */
	publicId: string | null;
	name: string | null;
	kind: string | null;
	ward: string | null;
	wardName: string | null;
	radiusKm: number;
	pois: number;
	namedPois: number;
	companies: number;
	/** Points of the page's industry inside the circle, the anchor included. */
	industry: number;
};

export type StudyAiFinanceLine = {
	label: string;
	/** Monthly fixed cost, fitting-out excluded. */
	monthlyFixed: number | null;
	contributionPerOrder: number | null;
	breakEvenOrdersPerDay: number | null;
	/** Contribution the site must earn on one open day. */
	breakEvenPerDay: number | null;
	/** Typed orders per day minus the break-even day. */
	gapOrders: number | null;
	/** One-time fitting-out, reported beside the monthly cost, never inside it. */
	fitOut: number | null;
	/** Months to repay fitting-out from the monthly surplus; null when there is none. */
	paybackMonths: number | null;
	/** Rent the site can still pay while the typed orders break even. */
	rentCeiling: number | null;
	rent?: number;
	headroom?: number;
	problem: null | "inputs" | "contribution" | "days";
};

export type StudyAiTotals = {
	wards: number;
	pois: number;
	namedPois: number;
	companyRows: number;
	companySample: number;
	companyReview: number;
};

export type StudyAiEvidence = {
	version: string;
	page: StudyAiPage;
	industry: Industry;
	industryLabel: string;
	radiusKm: number;
	totals: StudyAiTotals;
	wards: StudyAiWardEvidence[];
	centers: StudyAiCenterEvidence[];
	finance: StudyAiFinanceLine[];
	/** Fixed honesty statements for this locale, sent to the model verbatim. */
	limits: string[];
	citations: StudyAiCitation[];
	dataGaps: string[];
};

export type StudyAiActionId =
	| "explain"
	| "sources"
	| "map"
	| "compare"
	| "survey";

export type StudyAiAction = {
	id: StudyAiActionId;
	label: string;
	/** Absent for the two actions the widget opens in place. */
	href?: string;
};

export type StudyAiAnswer = {
	answer: string;
	/** Provider model name, or `grounded-rules` when nothing was sent. */
	model: string;
	aiUsed: boolean;
	/** Present when `aiUsed` is false and the server answered via the rule table. */
	reason?: StudyAiFallbackReason;
	citations: StudyAiCitation[];
	actions: StudyAiAction[];
	evidence: StudyAiEvidence;
	dataGaps: string[];
	warnings: string[];
	followUps: string[];
};

/* -------------------------------------------------------------------- copy */

const pageCopy: Record<
	StudyAiPage,
	{ vi: string; en: string; ask: { vi: string[]; en: string[] } }
> = {
	atlas: {
		vi: "Chọn địa bàn",
		en: "Choose a ward",
		ask: {
			vi: [
				"Phường nào rời nhóm dẫn đầu nếu xét mật độ?",
				"Vì sao nên khảo sát phường đã chọn trước?",
			],
			en: [
				"Which wards drop out of the lead by density?",
				"Why survey the selected ward first?",
			],
		},
	},
	compare: {
		vi: "So sánh mặt bằng",
		en: "Compare sites",
		ask: {
			vi: ["Khi nào A và B đổi hạng?", "A hay B chịu được mức thuê này?"],
			en: [
				"When would A and B switch ranks?",
				"Which site can afford this rent?",
			],
		},
	},
	customers: {
		vi: "Khách hàng & cạnh tranh",
		en: "Customers & competition",
		ask: {
			vi: [
				"Cùng bán kính, hai khu vực khác nhau thế nào?",
				"Cần hỏi khách điều gì để kiểm chứng cụm này?",
			],
			en: [
				"How do the areas compare at the same radius?",
				"What should we ask customers here?",
			],
		},
	},
	fieldwork: {
		vi: "Đường tiếp cận & thực địa",
		en: "Access & fieldwork",
		ask: {
			vi: ["Cần kiểm tra gì ở mỗi điểm?", "Sau khảo sát còn thiếu gì?"],
			en: [
				"What should I check at each stop?",
				"What’s missing after the visit?",
			],
		},
	},
	heritage: {
		vi: "Di sản, mùa vụ & thủ tục",
		en: "Heritage, seasons & permits",
		ask: {
			vi: [
				"Cần hỏi cơ quan nào trước khi ký?",
				"Sự kiện nào cần kiểm tra ngày và nguồn?",
			],
			en: [
				"Who should I contact before signing?",
				"Which event dates and sources need checking?",
			],
		},
	},
	map: {
		vi: "Bản đồ Huế",
		en: "Huế map",
		ask: {
			vi: [
				"Khu này có bao nhiêu địa điểm và cơ sở thuộc mẫu (chưa xác minh)?",
				"Cần kiểm tra gì tại chỗ?",
			],
			en: [
				"How many places and sample establishments (unverified) are here?",
				"What should I check on site?",
			],
		},
	},
};

export function studyAiPageLabel(page: StudyAiPage, locale: Locale): string {
	return pageCopy[page][locale];
}

export function studyAiSuggestedQuestions(
	page: StudyAiPage,
	locale: Locale,
): string[] {
	return pageCopy[page].ask[locale].slice(0, 3);
}

/* ----------------------------------------------------------------- actions */

const industryLabelOf: Record<Industry, Record<Locale, string>> = {
	cafe: { vi: "quán cà phê", en: "cafés" },
	restaurant: { vi: "nhà hàng", en: "restaurants" },
	hotel: { vi: "khách sạn", en: "hotels" },
	school: { vi: "trường học", en: "schools" },
	tourism: { vi: "điểm du lịch", en: "tourism points" },
};

export function studyAiIndustryLabel(
	industry: Industry,
	locale: Locale,
): string {
	return industryLabelOf[industry]?.[locale] ?? industry;
}

/** The published `/hue` link format (`share-state.ts`), so an action opens the map. */
export function studyAiMapHref(scope: StudyAiScope): string {
	const centers = scope.centers
		.filter(
			(center) => Number.isFinite(center.lon) && Number.isFinite(center.lat),
		)
		.filter((c) => publicIds([c]).length > 0)
		.slice(0, 2);
	const radius = Number.isFinite(scope.radiusKm)
		? Math.min(Math.max(scope.radiusKm, studyAiMinRadiusKm), studyAiMaxRadiusKm)
		: studyAiMinRadiusKm;
	if (centers.length > 0) {
		const survey = centers
			.map((center) => `${center.lon},${center.lat}`)
			.join(";");
		return `/hue?survey=${survey}&radius=${radius}`;
	}
	const wards = scope.wards.slice(0, studyAiMaxWards);
	if (wards.length === 1) return `/hue?sel=wards:${wards[0]}`;
	if (wards.length > 1) return `/hue?compare=${wards.join(",")}`;
	return "/hue";
}

export function buildStudyAiActions(
	page: StudyAiPage,
	locale: Locale,
	scope: StudyAiScope,
): StudyAiAction[] {
	const vi = locale === "vi";
	const actions: StudyAiAction[] = [
		{ id: "explain", label: vi ? "Xem phép tính" : "Show the calculation" },
		{ id: "sources", label: vi ? "Nguồn và hạn chế" : "Sources and limits" },
	];
	if (page !== "map")
		actions.push({
			id: "map",
			label: vi ? "Mở trong Thị trường Huế" : "Open in the Huế map",
			href: studyAiMapHref(scope),
		});
	if (page !== "compare")
		actions.push({
			id: "compare",
			label: vi ? "So sánh mặt bằng" : "Compare sites",
			href: "/hue/compare",
		});
	actions.push({
		id: "survey",
		label: vi ? "Xem khảo sát khách hàng" : "See customer surveys",
		href: "/hue/customers",
	});
	return actions;
}

/* ---------------------------------------------------------- client contract */

const questionIsBounded = (value: string) =>
	value.trim().length > 0 && value.trim().length <= studyAiMaxQuestion;

/**
 * The payload the widget posts. Built field by field so a wider parent scope
 * object cannot smuggle a note, a camera or a share state into the request.
 */
export function readStudyAiRequest(
	page: StudyAiPage,
	locale: Locale,
	question: string,
	consent: boolean,
	scope: StudyAiScope,
	finance?: StudyAiFinanceEntry[],
): StudyAiRequest | null {
	if (!questionIsBounded(question)) return null;
	const request: StudyAiRequest = {
		page,
		locale,
		question: question.trim(),
		consent,
		scope: {
			wards: scope.wards.slice(0, studyAiMaxWards),
			centers: scope.centers.slice(0, studyAiMaxCenters).map((center) => ({
				lon: center.lon,
				lat: center.lat,
			})),
			industry: scope.industry,
			radiusKm: scope.radiusKm,
		},
	};
	// Money is user-typed data, so it is attached only after explicit consent.
	if (consent && finance && finance.length > 0) request.finance = finance;
	return request;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

const optionalText = (value: unknown) =>
	typeof value === "string" ? value : null;

const present = <T>(value: T | null): value is T => value !== null;

function readCitation(value: unknown): StudyAiCitation | null {
	if (!isRecord(value)) return null;
	if (typeof value.id !== "string" || typeof value.label !== "string")
		return null;
	return {
		id: value.id,
		label: value.label,
		source: typeof value.source === "string" ? value.source : "",
		period: optionalText(value.period),
		url: optionalText(value.url),
	};
}

function readAction(value: unknown): StudyAiAction | null {
	if (!isRecord(value) || typeof value.label !== "string") return null;
	const id = value.id;
	if (!studyAiActionIds.includes(id as StudyAiActionId)) return null;
	const action: StudyAiAction = {
		id: id as StudyAiActionId,
		label: value.label,
	};
	if (typeof value.href === "string") action.href = value.href;
	return action;
}

/** The server's answer, re-checked before the widget renders anything. */
export function readStudyAiAnswer(value: unknown): StudyAiAnswer | null {
	if (!isRecord(value)) return null;
	const evidence = value.evidence;
	if (!isRecord(evidence)) return null;
	if (typeof value.answer !== "string" || value.answer.trim() === "")
		return null;
	if (!Array.isArray(value.citations) || !Array.isArray(value.actions))
		return null;
	if (!Array.isArray(value.warnings) || !Array.isArray(value.dataGaps))
		return null;
	const reason =
		typeof value.reason === "string" &&
		studyAiFallbackReasons.includes(value.reason as StudyAiFallbackReason)
			? (value.reason as StudyAiFallbackReason)
			: undefined;
	return {
		answer: value.answer,
		model: typeof value.model === "string" ? value.model : "grounded-rules",
		aiUsed: value.aiUsed === true,
		...(reason ? { reason } : {}),
		citations: value.citations.map(readCitation).filter(present),
		actions: value.actions.map(readAction).filter(present),
		// SAFETY: the route serialises only its own `buildStudyEvidence` output, and
		// the widget reads these fields through optional chaining, so a shorter
		// payload can hide a row but never throw.
		evidence: evidence as unknown as StudyAiEvidence,
		dataGaps: value.dataGaps.filter(
			(entry): entry is string => typeof entry === "string",
		),
		warnings: value.warnings.filter(
			(entry): entry is string => typeof entry === "string",
		),
		followUps: Array.isArray(value.followUps)
			? value.followUps.filter(
					(entry): entry is string => typeof entry === "string",
				)
			: [],
	};
}

export const studyAiActionIds: readonly StudyAiActionId[] = [
	"explain",
	"sources",
	"map",
	"compare",
	"survey",
];

export type StudyAiReply =
	| { ok: true; answer: StudyAiAnswer }
	| { ok: false; message: string; timedOut?: boolean };

async function readStudyAiBody(
	response: Response,
	aborted: Promise<never>,
	onFacts?: (text: string) => void,
): Promise<unknown> {
	if (!response.body) return null;
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	const streamed = response.headers
		.get("content-type")
		?.includes("application/x-ndjson");
	let buffer = "";
	let data: unknown = null;
	let finished = false;
	const consume = (line: string) => {
		if (!line.trim()) return;
		const event = JSON.parse(line);
		if (typeof event?.facts === "string") onFacts?.(event.facts);
		if (event?.error) throw new Error("study stream error");
		if (event?.data !== undefined) data = event.data;
	};
	try {
		for (;;) {
			const { done, value } = await Promise.race([reader.read(), aborted]);
			if (done) break;
			buffer += decoder.decode(value, { stream: true });
			if (!streamed) continue;
			const lines = buffer.split("\n");
			buffer = lines.pop() ?? "";
			for (const line of lines) consume(line);
			if (buffer.length > 512_000) throw new Error("oversized stream");
		}
		finished = true;
		buffer += decoder.decode();
		if (streamed) {
			if (buffer) consume(buffer);
			return data === null || data === undefined ? null : { data };
		}
		return buffer ? JSON.parse(buffer) : null;
	} finally {
		if (!finished) void reader.cancel().catch(() => {});
		reader.releaseLock();
	}
}

/** Post one question. Every failure returns a message the widget can show. */
export async function askStudyAi(
	request: StudyAiRequest,
	fetchImpl: typeof fetch = fetch,
	data?: Data,
	signal?: AbortSignal,
	timeoutMs = studyAiClientTimeoutMs,
	onFacts?: (text: string) => void,
): Promise<StudyAiReply> {
	const safe = sanitizeStudyQuestion(request.question);
	const sentCenters = publicIds(request.scope.centers, data);
	const controller = new AbortController();
	const relay = () => controller.abort();
	if (signal?.aborted) controller.abort();
	else signal?.addEventListener("abort", relay, { once: true });
	let rejectAbort = (_error: Error) => {};
	const aborted = new Promise<never>((_, reject) => {
		rejectAbort = reject;
	});
	const onAbort = () => rejectAbort(new Error("aborted"));
	controller.signal.addEventListener("abort", onAbort, { once: true });
	if (controller.signal.aborted) onAbort();
	let timedOut = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const fetchPromise = fetchImpl("/api/hue/study-ai", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Accept: "application/x-ndjson",
			},
			body: JSON.stringify({
				...request,
				question: safe.sanitized,
				...(safe.redactedKinds.length > 0
					? { redactedKinds: safe.redactedKinds }
					: {}),
				scope: {
					...request.scope,
					centers: sentCenters,
				},
			}),
			signal: controller.signal,
		});
		const timeoutPromise = new Promise<never>((_, reject) => {
			if (timeoutMs <= 0) {
				timedOut = true;
				controller.abort();
				reject(new Error("timeout"));
				return;
			}
			timer = setTimeout(() => {
				timedOut = true;
				controller.abort();
				reject(new Error("timeout"));
			}, timeoutMs);
		});
		const response = await Promise.race([
			fetchPromise,
			aborted,
			timeoutPromise,
		]);
		if (!response.ok)
			return {
				ok: false,
				message:
					response.status === 429
						? request.locale === "vi"
							? "Quá nhiều câu hỏi. Thử lại sau ít phút."
							: "Too many questions; try again shortly."
						: request.locale === "vi"
							? "Không nhận được câu trả lời."
							: "No answer received.",
			};
		const body = await readStudyAiBody(response, aborted, onFacts);
		const answer = readStudyAiAnswer(isRecord(body) ? body.data : null);
		if (!answer)
			return {
				ok: false,
				message:
					request.locale === "vi"
						? "Phản hồi không hợp lệ."
						: "Invalid response.",
			};
		const warnings = [...answer.warnings];
		const redactionNote = studyAiRedactionWarning(
			safe.redactedKinds,
			request.locale,
		);
		if (
			redactionNote &&
			!warnings.some(
				(entry) =>
					entry.includes("Đã ẩn") || entry.includes("masked before processing"),
			)
		) {
			warnings.push(redactionNote);
		}
		if (request.scope.centers.length > 0 && sentCenters.length === 0) {
			const statuses = request.scope.centers.map((center) =>
				centerSendability(center, data),
			);
			const hasPrivate = statuses.includes("private");
			const hasCatalogueOnly = statuses.includes("catalogue-only");
			const omittedNote = hasPrivate
				? request.locale === "vi"
					? "Có tâm riêng nên danh sách tâm không được gửi; kết quả chỉ tính theo địa bàn đã chọn (và số liệu tài chính nếu đồng ý)."
					: "A centre is private, so centres were kept local; the answer uses selected wards (and consented finance) only."
				: hasCatalogueOnly
					? request.locale === "vi"
						? "Có mốc công khai chưa gắn dữ liệu địa điểm nên danh sách tâm không được gửi để giữ đúng thứ tự A/B; kết quả chỉ tính theo địa bàn đã chọn (và số liệu tài chính nếu đồng ý)."
						: "A public landmark is not linked to a place entry, so centres were kept local to preserve A/B ordering; the answer uses selected wards (and consented finance) only."
					: null;
			if (
				omittedNote &&
				!warnings.some(
					(entry) =>
						entry.includes("danh sách tâm không được gửi") ||
						entry.includes("centres were kept local"),
				)
			) {
				warnings.push(omittedNote);
			}
		}
		return { ok: true, answer: { ...answer, warnings } };
	} catch {
		if (timedOut) {
			return {
				ok: false,
				timedOut: true,
				message:
					request.locale === "vi"
						? "Quá thời gian chờ (55 giây). Vui lòng thử lại."
						: "Request timed out after 55 seconds. Please try again.",
			};
		}
		return {
			ok: false,
			message: request.locale === "vi" ? "Mất kết nối." : "Connection lost.",
		};
	} finally {
		if (timer !== undefined) clearTimeout(timer);
		signal?.removeEventListener("abort", relay);
		controller.signal.removeEventListener("abort", onAbort);
	}
}
