/**
 * Huế studies — server-side evidence, finance and answer checks for the AI
 * block. Pure module: the published layers arrive as arguments, so the whole
 * pipeline is testable without a filesystem, a database or a provider.
 *
 * Three rules hold everywhere below.
 *
 * 1. Numbers come from the files, not from the browser. This module recounts
 *    every figure from `pois.geojson`, `companies.geojson` and `wards.geojson`,
 *    so a tampered request can change the question but never a count.
 * 2. What the model receives is an aggregate. A centre becomes a published
 *    object id (`node/…`) when it sits on one; otherwise it is an anonymous
 *    label with counts. Coordinates never enter the evidence.
 * 3. An answer is admitted only when every number it states appears in the
 *    evidence, every ward it names is inside the scope, and every link it
 *    prints is a citation. Anything else falls back to the rule table.
 */
import type { Locale } from "../../../lib/i18n/locale";
import { safeSourceUrl } from "../../../lib/source-url";
import { type Coordinates, distanceKm, pointProperties } from "../points";
import { pointInShape, surveyCircles } from "../survey";
import { featureProperties } from "../workspace-data";
import {
	type StudyAiCenterEvidence,
	type StudyAiCitation,
	type StudyAiEvidence,
	type StudyAiFinanceEntry,
	type StudyAiFinanceLine,
	type StudyAiPage,
	type StudyAiScope,
	type StudyAiTotals,
	type StudyAiWardEvidence,
	studyAiIndustryLabel,
	studyAiMaxCenters,
	studyAiMaxWards,
} from "./study-ai";

export type PublishedStudyData = {
	version: string;
	wards: GeoJSON.FeatureCollection;
	pois: GeoJSON.FeatureCollection;
	companies: GeoJSON.FeatureCollection;
};

/** A centre this close to a published named point is that point, not a guess. */
export const publicPointToleranceKm = 0.05;

const nf = (locale: Locale) =>
	new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
		maximumFractionDigits: 2,
	});

import { matchesIndustry } from "../competition";
import { sharedDefinitions } from "../market-metrics";

const labels = ["A", "B", "C"];

/* ------------------------------------------------------------------ centres */

type Anchored = { id: string; name: string; kind: string; ward: string };

function coordinatesOf(feature: GeoJSON.Feature): Coordinates | null {
	const geometry = feature.geometry;
	if (!geometry || geometry.type !== "Point") return null;
	const [lon, lat] = geometry.coordinates;
	return Number.isFinite(lon) && Number.isFinite(lat) ? { lon, lat } : null;
}

/** Named POIs and sample establishments (unverified): the only points a centre may become. */
function publicPoints(data: PublishedStudyData): Anchored[] {
	const points: Anchored[] = [];
	for (const feature of data.pois.features) {
		const props = pointProperties(feature);
		if (!props.name.trim() || !props.id) continue;
		points.push({
			id: props.id,
			name: props.name,
			kind: props.kind,
			ward: props.ward,
		});
	}
	for (const feature of data.companies.features) {
		const props = pointProperties(feature);
		// Two review rows stay private, so they can never anchor a centre.
		if (!props.sample || !props.name.trim() || !props.id) continue;
		points.push({
			id: props.id,
			name: props.name,
			kind: props.kind,
			ward: props.ward,
		});
	}
	return points;
}

function anchoredPoint(
	center: Coordinates,
	points: readonly Anchored[],
	data: PublishedStudyData,
): Anchored | null {
	let best: Anchored | null = null;
	let bestKm = publicPointToleranceKm;
	for (const point of points) {
		// Re-read the published position of the candidate point once it wins.
		const distance = distanceKm(center, publishedPosition(point.id, data));
		if (distance <= bestKm) {
			bestKm = distance;
			best = point;
		}
	}
	return best;
}

const positions = new WeakMap<PublishedStudyData, Map<string, Coordinates>>();

function publishedPosition(id: string, data: PublishedStudyData): Coordinates {
	let index = positions.get(data);
	if (!index) {
		index = new Map<string, Coordinates>();
		for (const collection of [data.pois, data.companies]) {
			for (const feature of collection.features) {
				const props = pointProperties(feature);
				const coordinates = coordinatesOf(feature);
				if (props.id && coordinates) index.set(props.id, coordinates);
			}
		}
		positions.set(data, index);
	}
	// A caller only ever passes an id this module read from the same files.
	return index.get(id) ?? { lon: Number.NaN, lat: Number.NaN };
}

/* ----------------------------------------------------------------- finance */

const finiteOrNull = (value: number): number | null =>
	Number.isFinite(value) ? value : null;

/**
 * Break-even per open day, as the compare page defines it: monthly fixed cost
 * divided by the contribution of one order, divided by the days the site opens,
 * rounded up. Fitting-out is one-time and stays out of the monthly figure.
 * Every denominator that is not positive stops the line instead of inventing a
 * result.
 */
export function studyAiFinanceLines(
	entries: readonly StudyAiFinanceEntry[],
): StudyAiFinanceLine[] {
	return entries.slice(0, studyAiMaxCenters).map((entry, index) => {
		const line: StudyAiFinanceLine = {
			label: labels[index] ?? String(index + 1),
			monthlyFixed: null,
			contributionPerOrder: null,
			breakEvenOrdersPerDay: null,
			breakEvenPerDay: null,
			gapOrders: null,
			fitOut: finiteOrNull(entry.fitOut),
			paybackMonths: null,
			rentCeiling: null,
			problem: "inputs",
		};
		const values = [
			entry.rent,
			entry.fitOut,
			entry.payroll,
			entry.utilities,
			entry.operations,
			entry.price,
			entry.variableCost,
			entry.days,
			entry.orders,
		];
		if (!values.every((value) => Number.isFinite(value) && value >= 0))
			return line;
		if (!Number.isInteger(entry.days) || entry.days < 1 || entry.days > 31)
			return { ...line, problem: "days" };
		const monthlyFixed =
			entry.rent + entry.payroll + entry.utilities + entry.operations;
		const contribution = entry.price - entry.variableCost;
		if (contribution <= 0)
			return { ...line, monthlyFixed, problem: "contribution" };
		const breakEvenOrdersPerDay = Math.ceil(
			monthlyFixed / (contribution * entry.days),
		);
		const monthlySurplus =
			contribution * entry.orders * entry.days - monthlyFixed;
		return {
			label: line.label,
			rent: entry.rent,
			headroom: monthlySurplus,
			monthlyFixed,
			contributionPerOrder: contribution,
			breakEvenOrdersPerDay,
			breakEvenPerDay: monthlyFixed / entry.days,
			gapOrders: entry.orders - breakEvenOrdersPerDay,
			fitOut: entry.fitOut,
			paybackMonths:
				entry.fitOut > 0 && monthlySurplus > 0
					? Math.round((entry.fitOut / monthlySurplus) * 10) / 10
					: null,
			// The rent that makes the typed orders exactly break even.
			rentCeiling:
				contribution * entry.orders * entry.days -
				(entry.payroll + entry.utilities + entry.operations),
			problem: null,
		};
	});
}

/* ---------------------------------------------------------------- evidence */

export function studyAiTotals(data: PublishedStudyData): StudyAiTotals {
	let namedPois = 0;
	for (const feature of data.pois.features)
		if (pointProperties(feature).name.trim()) namedPois += 1;
	let sample = 0;
	let review = 0;
	for (const feature of data.companies.features)
		if (pointProperties(feature).sample) sample += 1;
		else review += 1;
	return {
		wards: data.wards.features.length,
		pois: data.pois.features.length,
		namedPois,
		companyRows: data.companies.features.length,
		companySample: sample,
		companyReview: review,
	};
}

function wardEvidence(
	data: PublishedStudyData,
	codes: readonly string[],
): StudyAiWardEvidence[] {
	const wards: StudyAiWardEvidence[] = [];
	for (const code of codes.slice(0, studyAiMaxWards)) {
		const feature = data.wards.features.find(
			(candidate) =>
				(featureProperties(candidate).code ||
					featureProperties(candidate).id) === code,
		);
		if (!feature) continue;
		const props = featureProperties(feature);
		let pois = 0;
		let namedPois = 0;
		for (const point of data.pois.features) {
			const pointProps = pointProperties(point);
			if (pointProps.ward !== code) continue;
			pois += 1;
			if (pointProps.name.trim()) namedPois += 1;
		}
		let companies = 0;
		for (const point of data.companies.features) {
			const pointProps = pointProperties(point);
			if (pointProps.sample && pointProps.ward === code) companies += 1;
		}
		wards.push({
			code,
			name: props.name,
			population:
				typeof props.population === "number" ? props.population : null,
			areaKm2: typeof props.areaKm2 === "number" ? props.areaKm2 : null,
			pois,
			namedPois,
			companies,
		});
	}
	return wards;
}

function centerEvidence(
	data: PublishedStudyData,
	scope: StudyAiScope,
	points: readonly Anchored[],
): StudyAiCenterEvidence[] {
	const centers: StudyAiCenterEvidence[] = [];
	for (const [index, center] of scope.centers
		.slice(0, studyAiMaxCenters)
		.entries()) {
		const [shape] = surveyCircles([center], scope.radiusKm);
		const anchor = anchoredPoint(center, points, data);
		const entry: StudyAiCenterEvidence = {
			label: labels[index] ?? String(index + 1),
			publicId: anchor?.id ?? null,
			name: anchor?.name ?? null,
			kind: anchor?.kind ?? null,
			ward: anchor?.ward ?? null,
			wardName: null,
			radiusKm: scope.radiusKm,
			pois: 0,
			namedPois: 0,
			companies: 0,
			industry: 0,
		};
		if (!shape) {
			centers.push(entry);
			continue;
		}
		for (const feature of data.pois.features) {
			const coordinates = coordinatesOf(feature);
			if (!coordinates || !pointInShape(shape, coordinates)) continue;
			entry.pois += 1;
			const props = pointProperties(feature);
			if (props.name.trim()) entry.namedPois += 1;
			if (matchesIndustry(feature, scope.industry)) entry.industry += 1;
		}
		for (const feature of data.companies.features) {
			const props = pointProperties(feature);
			if (!props.sample) continue;
			const coordinates = coordinatesOf(feature);
			if (coordinates && pointInShape(shape, coordinates)) entry.companies += 1;
		}
		centers.push(entry);
	}
	return centers;
}

function citationsFor(page: StudyAiPage, locale: Locale): StudyAiCitation[] {
	const citations: StudyAiCitation[] = [
		{
			id: "osm",
			label: "OpenStreetMap contributors (ODbL)",
			source: "OpenStreetMap",
			period: "2026-12-03",
			url: "https://www.openstreetmap.org/copyright",
		},
		{
			id: "overture",
			label: "Overture Places",
			source: "Overture Maps Foundation",
			period: "2026-11-18",
			url: "https://docs.overturemaps.org/guides/places/",
		},
		{
			id: "admin",
			label:
				locale === "vi"
					? "Ranh hành chính (OCHA)"
					: "Administrative bounds (OCHA)",
			source: "OCHA / HDX, CC BY 3.0 IGO",
			period: "2025",
			url: "https://data.humdata.org/dataset/cod-ab-vnm",
		},
	];
	if (page === "heritage")
		citations.push(
			{
				id: "unesco",
				label: "UNESCO World Heritage 678",
				source: "UNESCO",
				period: null,
				url: "https://whc.unesco.org/en/list/678/",
			},
			{
				id: "hue-heritage",
				label:
					locale === "vi"
						? "Trung tâm Bảo tồn Di tích Cố đô Huế"
						: "Hue Monuments Conservation Centre",
				source: "hueworldheritage.org.vn",
				period: null,
				url: "https://hueworldheritage.org.vn/",
			},
		);
	return citations.map((citation) => ({
		...citation,
		url: safeSourceUrl(citation.url ?? null),
	}));
}

function limitsFor(locale: Locale, totals: StudyAiTotals): string[] {
	const n = nf(locale);
	const shared = sharedDefinitions[locale];
	return locale === "vi"
		? [
				`Phép đếm dùng dữ liệu công bố: ${n.format(totals.pois)} POI (${n.format(totals.namedPois)} có tên); ${n.format(totals.companySample)} cơ sở thuộc mẫu (chưa xác minh), ${n.format(totals.companyReview)} dòng chờ rà soát không tính; ${n.format(totals.wards)} đơn vị hành chính.`,
				shared.poi,
				shared.sample,
				shared.legalEntity,
				shared.tourism,
				shared.coverage,
				shared.population,
				"Vòng tròn là bán kính đo trên mặt đất, không phải thời gian đi đường và không phải ranh giới phường.",
				"Số trong vòng tròn tính cả mốc; không cộng hai vòng chồng nhau.",
				"Dân số và diện tích chỉ có theo đơn vị hành chính, không suy ra cho vòng tròn.",
				"Không có dữ liệu số khách, doanh thu, giá thuê, lưu lượng hay mức ngập.",
			]
		: [
				`Counts use the published snapshot: ${n.format(totals.pois)} POIs (${n.format(totals.namedPois)} named); ${n.format(totals.companySample)} sample establishments (unverified), ${n.format(totals.companyReview)} rows under review excluded; ${n.format(totals.wards)} administrative units.`,
				shared.poi,
				shared.sample,
				shared.legalEntity,
				shared.tourism,
				shared.coverage,
				shared.population,
				"A circle is a measured ground radius, not a drive time and not a ward boundary.",
				"Circle counts include the anchor point; overlapping circles are never added together.",
				"Population and area exist only per administrative unit and are never scaled onto a circle.",
				"No customer counts, revenue, rent, visitor flow or flood depth are available.",
			];
}

export function buildStudyEvidence(input: {
	page: StudyAiPage;
	locale: Locale;
	data: PublishedStudyData;
	scope: StudyAiScope;
	/** Only passed after the reader consents to sending typed money figures. */
	finance?: readonly StudyAiFinanceEntry[];
}): StudyAiEvidence {
	const { page, locale, data, scope } = input;
	const totals = studyAiTotals(data);
	const points = scope.centers.length ? publicPoints(data) : [];
	const wards = wardEvidence(data, scope.wards);
	const centers = centerEvidence(data, scope, points);
	const industryLabel = studyAiIndustryLabel(scope.industry, locale);
	const finance = input.finance?.length
		? studyAiFinanceLines(input.finance)
		: [];
	const vi = locale === "vi";

	for (const center of centers) {
		const ward = wards.find((entry) => entry.code === center.ward);
		if (ward) center.wardName = ward.name;
	}

	const dataGaps: string[] = [];
	if (wards.length === 0)
		dataGaps.push(
			vi
				? "Chưa chọn phường/xã: chỉ có số đếm trong vòng bán kính."
				: "No ward selected: only in-circle counts are available.",
		);
	if (centers.length === 0)
		dataGaps.push(
			vi
				? "Chưa có tâm: chưa tính được số trong bán kính."
				: "No centre yet: no in-circle counts can be computed.",
		);
	for (const center of centers)
		if (!center.publicId)
			dataGaps.push(
				vi
					? `Tâm ${center.label} không trùng điểm công khai nào trong tệp: chỉ có số đếm, không có tên.`
					: `Centre ${center.label} is not a published point: counts only, no name.`,
			);
	for (const line of finance)
		if (line.problem)
			dataGaps.push(
				line.problem === "contribution"
					? vi
						? `Tâm ${line.label}: giá bán không cao hơn biến phí nên không có đơn hòa vốn.`
						: `Site ${line.label}: price does not exceed variable cost, so no break-even order exists.`
					: vi
						? `Tâm ${line.label}: thiếu đầu vào hợp lệ (số ngày mở 1–31) nên dừng tính.`
						: `Site ${line.label}: inputs are incomplete (opening days must be 1–31), so the calculation stops.`,
			);
	dataGaps.push(
		vi
			? "Không suy ra số khách, doanh thu, giá thuê hay thời gian đi đường từ POI."
			: "Customer counts, revenue, rent and drive times are never inferred from POIs.",
	);
	if (page === "fieldwork")
		dataGaps.push(
			vi
				? "Chưa có dịch vụ tính tuyến trong phạm vi này: thứ tự điểm dừng là dự kiến, không phải thời gian đi đường."
				: "No routing service in this scope: stop order is a plan, not a drive time.",
		);
	if (page === "heritage")
		dataGaps.push(
			vi
				? "Chưa có ranh bảo vệ hay giấy phép: cần cơ quan có thẩm quyền xác nhận."
				: "No protection boundary or permit is published: a competent office must confirm.",
		);

	return {
		version: data.version,
		page,
		industry: scope.industry,
		industryLabel,
		radiusKm: scope.radiusKm,
		totals,
		wards,
		centers,
		finance,
		limits: limitsFor(locale, totals),
		citations: citationsFor(page, locale),
		dataGaps: [...new Set(dataGaps)],
	};
}

/* ------------------------------------------------------------------- checks */

const fold = (value: string) =>
	value
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[đĐ]/g, "d")
		.toLowerCase();

/** Keep ambiguous follow-ups in scope; reject clear topic switches locally. */
export function offTopicStudyQuestion(question: string) {
	const text = fold(question)
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
	if (/\b(binary (search )?trees?|cay (tim kiem )?nhi phan)\b/.test(text))
		return true;
	if (
		/\b(hue|poi[s]?|ward[s]?|market|map|survey|rent|site|shop|customer[s]?|cafe|coffee|revenue|population|phuong|xa|thi truong|ban do|khao sat|mat bang|doanh thu|dan so|quan|ca phe|khach|hoa von)\b/.test(
			text,
		)
	)
		return false;
	return /\b(python|javascript|typescript|html|sql|algorithm[s]?|thuat toan|lap trinh|write (a )?(poem|code|song)|viet (tho|code)|recipe[s]?|cong thuc nau|bong da|football|bitcoin|horoscope|tu vi|solar system|he mat troi)\b/.test(
		text,
	);
}

/** Ward names the answer may not mention because the reader left them out. */
export function outOfScopeWardNames(
	data: PublishedStudyData,
	selected: readonly string[],
): string[] {
	// Empty ward selection means city-wide TP. Huế scope: naming Huế wards is allowed.
	if (selected.length === 0) return [];
	const names: string[] = [];
	for (const feature of data.wards.features) {
		const props = featureProperties(feature);
		const code = props.code || props.id;
		if (!code || selected.includes(code)) continue;
		const full = props.name.trim();
		if (!full) continue;
		names.push(full);
		// "Phường Thuận Hóa" is also mentioned as "Thuận Hóa".
		const stripped = full.replace(/^(Phường|Xã)\s+/, "").trim();
		if (stripped && stripped !== full) names.push(stripped);
	}
	return names;
}

const urlPattern = /https?:\/\/[^\s<>()[\]"']+/g;
const numberToken = /-?\d+(?:[.,]\d+)*/g;
const listMarker = /^\s*\d+[.)]\s/gm;

/** Every reading of one digit run, so `1.893` and `1,893` both mean 1893. */
export function numbersIn(text: string): number[] {
	const values: number[] = [];
	for (const match of text.replace(listMarker, " ").matchAll(numberToken)) {
		const raw = match[0];
		const plain = Number(raw.replace(/[.,]/g, ""));
		if (Number.isFinite(plain)) values.push(plain);
		if (/^-?\d+[.,]\d+$/.test(raw) && !/^\d{1,3}[.,]\d{3}$/.test(raw)) {
			values.pop();
			const decimal = Number(raw.replace(",", "."));
			if (Number.isFinite(decimal)) values.push(decimal);
		}
	}
	return values;
}

function evidenceNumbers(evidence: StudyAiEvidence): number[] {
	const found: number[] = [];
	const walk = (value: unknown) => {
		if (typeof value === "number" && Number.isFinite(value)) found.push(value);
		else if (typeof value === "string") found.push(...numbersIn(value));
		else if (Array.isArray(value)) for (const entry of value) walk(entry);
		else if (value && typeof value === "object")
			for (const entry of Object.values(value)) walk(entry);
	};
	walk(evidence);
	return found;
}

// A value can be present in the evidence but belong to another place or metric.
function mismatchedCount(answer: string, evidence: StudyAiEvidence) {
	const { centers, wards, totals, finance } = evidence;
	const industry = (["vi", "en"] as const).map((locale) => {
		const name = fold(studyAiIndustryLabel(evidence.industry, locale)).replace(
			/s$/,
			"",
		);
		return new RegExp(`^${name}s?\\b`);
	});
	for (const sentence of fold(
		answer.replace(listMarker, " ").replace(/\*/g, ""),
	).split(/[.!?;](?=\s)|\n/)) {
		for (const match of sentence.matchAll(numberToken)) {
			const [value] = numbersIn(match[0]);
			const before = sentence.slice(0, match.index);
			const after = sentence.slice(match.index + match[0].length).trimStart();
			const site = [
				...before.matchAll(/\b(?:tam|centre|center|site)\s+([abc])\b/g),
			].at(-1);
			let position = site?.index ?? -1;
			let label = site?.[1];
			let ward: (typeof wards)[number] | undefined;
			for (const row of wards) {
				const index = before.lastIndexOf(
					fold(row.name).replace(/^(phuong|xa) /, ""),
				);
				if (index > position) {
					position = index;
					ward = row;
					label = undefined;
				}
			}
			label ??= after.match(
				/^[^,;\d]*?\b(?:at|around|tai|o) (?:tam|centre|center|site) ([abc])\b/,
			)?.[1];
			const sites = label
				? centers.filter((c) => fold(c.label) === label)
				: centers;
			const locations = label
				? sites
				: ward
					? [ward]
					: [
							...centers,
							...wards,
							{ ...totals, companies: totals.companySample },
						];
			let valid = true;
			if (/^(?:named pois?|pois? co ten)\b/.test(after))
				valid = locations.some((row) => row.namedPois === value);
			else if (
				/^(?:pois?|diem quan tam|points? of interest)\b(?!\s*\/)/.test(after) ||
				/\bpois?\s*:\s*$/.test(before)
			)
				valid = locations.some((row) => row.pois === value);
			else if (
				/^(?:nguoi|residents?|people)\b(?!\s*\/)/.test(after) ||
				/\b(?:dan so|population)\s*(?:la|of|is|:)?\s*$/.test(before)
			)
				valid =
					!label &&
					(ward ? [ward] : wards).some((row) => row.population === value);
			else if (
				/^(?:co so|doanh nghiep|cong ty|(?:sample )?(?:companies|company|establishments?|businesses))\b/.test(
					after,
				)
			)
				valid = locations.some((row) => row.companies === value);
			else if (
				industry.some((pattern) => pattern.test(after)) ||
				(evidence.industry === "cafe" &&
					/^(?:ca phe|coffee shops?)\b/.test(after))
			)
				valid = sites.some((row) => row.industry === value);
			else if (
				/\b(?:hoa von|break[ -]even)\s*(?:la|at|is|:)?\s*$/.test(before) &&
				/^(?:don|orders?)\b/.test(after)
			)
				valid = finance.some(
					(row) =>
						(!label || fold(row.label) === label) &&
						row.breakEvenOrdersPerDay === value,
				);
			if (!valid) return match[0];
		}
	}
}

export type StudyAnswerCheck =
	| { ok: true; citations: StudyAiCitation[] }
	| {
			ok: false;
			problem: "empty" | "scope" | "links" | "numbers";
			detail: string;
	  };

/**
 * Admits a model answer only when it can be traced back to the evidence.
 * Citation ids are kept when they exist and dropped when they do not; the
 * checks below are what decide whether the answer survives at all.
 */
export function checkStudyAnswer(input: {
	answer: string;
	citationIds: readonly string[];
	evidence: StudyAiEvidence;
	outOfScopeWards: readonly string[];
}): StudyAnswerCheck {
	const { answer, evidence, outOfScopeWards } = input;
	const text = answer.trim();
	if (!text) return { ok: false, problem: "empty", detail: "empty answer" };

	const folded = fold(text);
	for (const name of outOfScopeWards) {
		// Word boundaries only: "An Cựu" must not match inside "cần cứu".
		const pattern = fold(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		if (new RegExp(`(?<![a-z0-9])${pattern}(?![a-z0-9])`).test(folded))
			return { ok: false, problem: "scope", detail: name };
	}

	const allowedUrls = new Set(
		evidence.citations
			.map((citation) => citation.url)
			.filter((url): url is string => typeof url === "string"),
	);
	const links = text.match(urlPattern) ?? [];
	for (const link of links)
		if (!allowedUrls.has(link.replace(/[.,;:]+$/, "")))
			return { ok: false, problem: "links", detail: link };

	const withoutUrls = text.replace(urlPattern, " ");
	const allowed = evidenceNumbers(evidence);
	if (Number.isFinite(evidence.radiusKm))
		allowed.push(evidence.radiusKm * 1000);
	for (const c of evidence.centers) allowed.push(c.radiusKm * 1000);
	const near = (value: number) =>
		allowed.some((candidate) => {
			return Math.abs(candidate - value) <= 1e-6;
		});
	for (const value of numbersIn(withoutUrls))
		if (!near(value))
			return { ok: false, problem: "numbers", detail: String(value) };

	const mismatch = mismatchedCount(withoutUrls, evidence);
	if (mismatch) return { ok: false, problem: "numbers", detail: mismatch };

	const wanted = new Set(input.citationIds);
	const citations = evidence.citations.filter(
		(citation) => wanted.has(citation.id) || wanted.size === 0,
	);
	if (wanted.size && !citations.length)
		return { ok: false, problem: "links", detail: "unknown citations" };
	return { ok: true, citations };
}

/* ---------------------------------------------------------------- fallback */

export type StudyReplyReason =
	| "no-consent"
	| "unavailable"
	| "outage"
	| "invalid";

const replyNotice: Record<StudyReplyReason, Record<Locale, string>> = {
	"no-consent": {
		vi: "Chưa đồng ý gửi dữ liệu cho AI.",
		en: "Nothing was sent to AI without your consent.",
	},
	unavailable: { vi: "AI chưa được cấu hình.", en: "AI is not configured." },
	outage: {
		vi: "Không kết nối được dịch vụ AI.",
		en: "The AI service did not respond.",
	},
	invalid: {
		vi: "Câu trả lời AI đã bị loại vì không khớp dữ liệu.",
		en: "The AI reply was rejected because it did not match the evidence.",
	},
};

/**
 * The rule table. It states only what the files and the reader's own inputs
 * support, names what is missing, and ends with the one step this page exists
 * for — so an outage still leaves a usable answer.
 */
export function composeStudyReply(
	evidence: StudyAiEvidence,
	locale: Locale,
	reason: StudyReplyReason,
	facts = studyFacts(evidence, locale),
): string {
	return `${facts.join(" ")} ${replyNotice[reason][locale]}`;
}

export function studyPreviewClaims(
	statement: string,
	evidence: StudyAiEvidence,
	facts: readonly string[],
	locale: Locale,
) {
	const text = fold(statement);
	const claims: string[] = [];
	if (!evidence.centers.length) {
		const vi = locale === "vi";
		const n = nf(locale);
		const rows = evidence.wards.length
			? evidence.wards
			: [
					{
						...evidence.totals,
						name: "",
						population: null,
						companies: evidence.totals.companySample,
					},
				];
		for (const row of rows) {
			if (
				rows.length > 1 &&
				!text.includes(fold(row.name).replace(/^(phuong|xa) /, ""))
			)
				continue;
			const prefix = rows.length > 1 ? row.name + ": " : "";
			if (
				row.population !== null &&
				/\b(?:dan so|nguoi|population|residents|people)\b/.test(text)
			)
				claims.push(
					prefix + n.format(row.population) + (vi ? " người." : " people."),
				);
			if (/\b(?:pois?|diem quan tam|dia diem|points? of interest)\b/.test(text))
				claims.push(
					prefix +
						n.format(row.pois) +
						(vi ? " POI" : " POIs") +
						" (" +
						n.format(row.namedPois) +
						(vi ? " có tên)." : " named)."),
				);
			if (
				/\b(?:co so|cong ty|doanh nghiep|companies|establishments|businesses)\b/.test(
					text,
				)
			)
				claims.push(
					prefix +
						n.format(row.companies) +
						(vi
							? " cơ sở thuộc mẫu (chưa xác minh)."
							: " sample establishments (unverified)."),
				);
		}
	}
	if (
		/\b(?:hoa von|chi phi|gia ban|bien phi|don\/ngay|tien thue|break[ -]even|costs?|orders? per day|payback|rent ceiling)\b/.test(
			text,
		)
	) {
		const labels = [
			...text.matchAll(/\b(?:tam|site|centre|center) ([abc])\b/g),
		].map((m) => m[1]);
		for (const [index, line] of evidence.finance.entries()) {
			if (!labels.length || labels.includes(fold(line.label)))
				claims.push(facts[facts.length - 2 - evidence.finance.length + index]);
		}
	}
	if (
		/\b(?:doanh thu|luong khach|so khach|luu luong|gia thue thi truong|thoi gian di|revenue|footfall|visitor flow|customer counts|market rent|drive times)\b/.test(
			text,
		)
	)
		claims.push(facts[facts.length - 2]);
	if (
		/\b(?:thuc dia|khao sat|kiem chung|fieldwork|survey|on site)\b/.test(text)
	)
		claims.push(facts[facts.length - 1]);
	return claims;
}

export function studyFacts(evidence: StudyAiEvidence, locale: Locale) {
	const vi = locale === "vi";
	const n = nf(locale);
	const parts: string[] = [];

	if (evidence.wards.length > 0) {
		const wards = evidence.wards.map((ward) =>
			vi
				? `${ward.name} (${ward.population === null ? "chưa có hồ sơ dân số" : `${n.format(ward.population)} người`} · ${n.format(ward.pois)} POI, trong đó ${n.format(ward.namedPois)} có tên · ${n.format(ward.companies)} cơ sở thuộc mẫu (chưa xác minh)${ward.areaKm2 === null ? "" : ` · ${n.format(ward.areaKm2)} km²`})`
				: `${ward.name} (${ward.population === null ? "no population record" : `${n.format(ward.population)} people`} · ${n.format(ward.pois)} POIs, ${n.format(ward.namedPois)} named · ${n.format(ward.companies)} sample establishments (unverified)${ward.areaKm2 === null ? "" : ` · ${n.format(ward.areaKm2)} km²`})`,
		);
		parts.push(
			vi
				? `Địa bàn đang chọn: ${wards.join("; ")}.`
				: `Selected wards: ${wards.join("; ")}.`,
		);
	} else if (!evidence.centers.length) {
		const { pois, namedPois, companySample } = evidence.totals;
		parts.push(
			vi
				? `Toàn TP. Huế: ${n.format(pois)} POI (${n.format(namedPois)} có tên), ${n.format(companySample)} cơ sở thuộc mẫu (chưa xác minh).`
				: `Huế city: ${n.format(pois)} POIs (${n.format(namedPois)} named), ${n.format(companySample)} sample establishments (unverified).`,
		);
	}

	if (evidence.centers.length > 0) {
		const centers = evidence.centers.map((center) => {
			const where = center.name
				? center.name
				: vi
					? "điểm tự chọn"
					: "a custom point";
			return vi
				? `Tâm ${center.label} (${where}), bán kính ${n.format(center.radiusKm)} km: ${n.format(center.pois)} POI tính cả mốc, ${n.format(center.industry)} ${evidence.industryLabel}, ${n.format(center.companies)} cơ sở thuộc mẫu (chưa xác minh)`
				: `Centre ${center.label} (${where}), ${n.format(center.radiusKm)} km radius: ${n.format(center.pois)} POIs including the anchor, ${n.format(center.industry)} ${evidence.industryLabel}, ${n.format(center.companies)} sample establishments (unverified)`;
		});
		parts.push(`${centers.join(" · ")}.`);
	}

	for (const line of evidence.finance) {
		if (line.problem === "contribution") {
			parts.push(
				vi
					? `Tâm ${line.label}: giá bán không cao hơn biến phí nên chưa có đơn hòa vốn.`
					: `Site ${line.label}: price does not exceed variable cost, so no break-even order exists.`,
			);
			continue;
		}
		if (line.problem || line.breakEvenOrdersPerDay === null) {
			parts.push(
				vi
					? `Tâm ${line.label}: thiếu đầu vào hợp lệ (số ngày mở 1–31) nên dừng tính.`
					: `Site ${line.label}: inputs are incomplete (opening days 1–31), so the calculation stops.`,
			);
			continue;
		}
		parts.push(
			vi
				? `Tâm ${line.label}: chi phí cố định ${n.format(line.monthlyFixed ?? 0)} đồng/tháng (chưa gồm cải tạo ${n.format(line.fitOut ?? 0)} đồng), biên ${n.format(line.contributionPerOrder ?? 0)} đồng/đơn, hòa vốn ${n.format(line.breakEvenOrdersPerDay)} đơn/ngày, mức bạn nhập lệch ${n.format(line.gapOrders ?? 0)} đơn/ngày; thuê còn hòa vốn tối đa ${n.format(line.rentCeiling ?? 0)} đồng/tháng${line.paybackMonths === null ? "; chưa hoàn vốn cải tạo ở mức này" : `; hoàn vốn cải tạo khoảng ${n.format(line.paybackMonths)} tháng`}.`
				: `Site ${line.label}: fixed cost ${n.format(line.monthlyFixed ?? 0)} VND/month (fitting-out ${n.format(line.fitOut ?? 0)} VND excluded), contribution ${n.format(line.contributionPerOrder ?? 0)} VND/order, break-even ${n.format(line.breakEvenOrdersPerDay)} orders/day, your figure is ${n.format(line.gapOrders ?? 0)} orders/day away; rent that still breaks even is at most ${n.format(line.rentCeiling ?? 0)} VND/month${line.paybackMonths === null ? "; fitting-out does not repay at this level" : `; fitting-out repays in about ${n.format(line.paybackMonths)} months`}.`,
		);
	}

	parts.push(
		vi
			? "Chưa có: số khách, doanh thu, giá thuê thị trường, lưu lượng, thời gian đi đường."
			: "Not available: customer counts, revenue, market rent, visitor flow, drive times.",
	);

	const next: Record<StudyAiPage, { vi: string; en: string }> = {
		atlas: {
			vi: "Bước tiếp: chọn 2–3 phường, ghi lý do chọn và loại, rồi so mật độ POI/km² với dân số hồ sơ.",
			en: "Next: pick two or three wards, record why each was kept or dropped, then compare POIs per km² with the population record.",
		},
		compare: {
			vi: "Bước tiếp: đếm khách cùng khung giờ ở cả hai điểm, ghi lối vào và chỗ dừng xe, rồi mới thử hòa vốn.",
			en: "Next: count customers in the same hours at both sites, note the entrance and parking, then test break-even.",
		},
		customers: {
			vi: "Bước tiếp: đặt câu hỏi kiểm chứng cho từng cụm và chỉ nối kết quả khảo sát đủ mẫu, đúng phạm vi.",
			en: "Next: write a verification question per cluster and only attach survey results with enough sample in scope.",
		},
		fieldwork: {
			vi: "Bước tiếp: lập phiếu kiểm tra lối vào, chỗ quay xe và khung giờ giao hàng cho từng điểm dừng.",
			en: "Next: build a checklist for the entrance, turning space and delivery hours at each stop.",
		},
		heritage: {
			vi: "Bước tiếp: ghi cơ quan, nguồn và ngày rà soát cho từng mục; mục chưa xác minh để trống có lý do.",
			en: "Next: record the office, source and review date for each item; leave unverified items blank with a reason.",
		},
		map: {
			vi: "Bước tiếp: chọn một phường hoặc ghim tối đa hai tâm công khai để đối chiếu POI và cơ sở thuộc mẫu (chưa xác minh), rồi kiểm tra thực địa.",
			en: "Next: select a ward or pin up to two public centres to compare POIs and sample establishments (unverified), then verify on site.",
		},
	};

	parts.push(next[evidence.page][locale]);
	return parts;
}
