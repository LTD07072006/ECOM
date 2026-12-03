import { z } from "zod";
import {
	newProvinceCode,
	normalizeProvinceName,
	oldProvinceKeys,
} from "../admin/province-crosswalk-2025";

/** What the user asked for, in machine form. Produced by Claude or by the rule parser. */
export const screeningRequestSchema = z.object({
	minAreaM2: z.number().nullable(),
	maxAreaM2: z.number().nullable(),
	kinds: z.array(z.enum(["land", "factory", "warehouse"])),
	provinces: z.array(z.string()),
	gateway: z
		.object({
			kind: z.enum(["seaport", "icd", "airport"]),
			name: z.string().nullable(),
			maxMinutes: z.number().nullable(),
		})
		.nullable(),
	maxFloodClass: z.enum(["none", "low", "medium", "high"]).nullable(),
	minPowerMva: z.number().nullable(),
	handoverBefore: z.string().nullable(),
	unsupported: z.array(z.string()),
});
export type ScreeningRequest = z.infer<typeof screeningRequestSchema>;

export const EMPTY_REQUEST: ScreeningRequest = {
	minAreaM2: null,
	maxAreaM2: null,
	kinds: [],
	provinces: [],
	gateway: null,
	maxFloodClass: null,
	minPowerMva: null,
	handoverBefore: null,
	unsupported: [],
};

const fold = (s: string) =>
	s
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[đĐ]/g, "d")
		.toLowerCase();

function isRealIsoDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const [year, month, day] = value.split("-").map(Number);
	const dt = new Date(Date.UTC(year, month - 1, day));
	return (
		dt.getUTCFullYear() === year &&
		dt.getUTCMonth() === month - 1 &&
		dt.getUTCDate() === day
	);
}

function parseAreaToken(raw: string): number {
	if (/^\d{1,3}(?:\.\d{3})+$/.test(raw) || /^\d{1,3}(?:,\d{3})+$/.test(raw)) {
		return Number(raw.replace(/[.,]/g, ""));
	}
	return Number(raw.replace(",", "."));
}

/**
 * Numbers literally present in the query ("8", "45", "20", "2027", "1,5" → 1.5,
 * "10.000" → 10000). Keeps both interpretations when `.ddd` / `,ddd` is ambiguous.
 */
export function queryNumbers(query: string): number[] {
	const results = new Set<number>();
	for (const match of query.matchAll(/\d+(?:[.,]\d+)*/g)) {
		const raw = match[0];
		if (!/[.,]/.test(raw)) {
			results.add(Number(raw));
			continue;
		}
		if (
			/^\d{1,3}(?:\.\d{3}){2,}$/.test(raw) ||
			/^\d{1,3}(?:,\d{3}){2,}$/.test(raw)
		) {
			results.add(Number(raw.replace(/[.,]/g, "")));
			continue;
		}
		if (/^\d{1,3}[.,]\d{3}$/.test(raw)) {
			results.add(Number(raw.replace(/[.,]/g, "")));
			results.add(Number(raw.replace(",", ".")));
			continue;
		}
		if (raw.includes(".") && raw.includes(",")) {
			const lastDot = raw.lastIndexOf(".");
			const lastComma = raw.lastIndexOf(",");
			const decSep = lastComma > lastDot ? "," : ".";
			const thouSep = decSep === "," ? "." : ",";
			const normalized = raw.replaceAll(thouSep, "").replace(decSep, ".");
			results.add(Number(normalized));
			continue;
		}
		results.add(Number(raw.replace(",", ".")));
	}
	return [...results].filter((n) => Number.isFinite(n));
}

/** Last day before a quarter or year mentioned as "trước Q4/2027", "before 2027". */
export function quarterDeadline(quarter: number | null, year: number): string {
	if (!quarter) return `${year - 1}-12-31`;
	const month = (quarter - 1) * 3; // last month of the previous quarter (0 = December of year-1)
	if (month === 0) return `${year - 1}-12-31`;
	const end = new Date(Date.UTC(year, month, 0));
	return end.toISOString().slice(0, 10);
}

/** Last day of a quarter mentioned as "trong Q4/2027", "in Q1 2027". */
export function quarterEndDeadline(quarter: number, year: number): string {
	const month = quarter * 3;
	const end = new Date(Date.UTC(year, month, 0));
	return end.toISOString().slice(0, 10);
}

/**
 * Grounding check: drop any number Claude produced that cannot be derived from
 * the user's own words (ha→m², hours→min, quarter→date). Returns warnings for each drop.
 */
export function groundRequest(
	query: string,
	req: ScreeningRequest,
): { request: ScreeningRequest; warnings: string[] } {
	const nums = queryNumbers(query);
	const allowed = new Set<number>();
	for (const n of nums)
		for (const k of [1, 10_000, 1_000_000, 60])
			allowed.add(Math.round(n * k * 1000) / 1000);
	const ok = (v: number | null) =>
		v === null || allowed.has(Math.round(v * 1000) / 1000);
	const warnings: string[] = [];
	const out = { ...req, gateway: req.gateway ? { ...req.gateway } : null };
	for (const field of ["minAreaM2", "maxAreaM2", "minPowerMva"] as const) {
		if (!ok(out[field])) {
			warnings.push(
				`Bỏ giá trị ${field}=${out[field]} vì không có trong yêu cầu gốc.`,
			);
			out[field] = null;
		}
	}
	if (
		out.minAreaM2 !== null &&
		out.maxAreaM2 !== null &&
		out.minAreaM2 > out.maxAreaM2
	) {
		warnings.push(
			`Bỏ diện tích tối đa (${out.maxAreaM2} m²) vì nhỏ hơn diện tích tối thiểu (${out.minAreaM2} m²).`,
		);
		out.maxAreaM2 = null;
	}
	if (out.gateway && !ok(out.gateway.maxMinutes)) {
		warnings.push(
			`Bỏ thời gian tối đa ${out.gateway.maxMinutes} phút vì không có trong yêu cầu gốc.`,
		);
		out.gateway.maxMinutes = null;
	}
	if (out.handoverBefore) {
		const year = Number(out.handoverBefore.slice(0, 4));
		if (
			!isRealIsoDate(out.handoverBefore) ||
			!nums.some((n) => n === year || n === year + 1)
		) {
			warnings.push(
				`Bỏ hạn bàn giao ${out.handoverBefore} vì ngày không hợp lệ hoặc năm không có trong yêu cầu gốc.`,
			);
			out.handoverBefore = null;
		}
	}
	const known: string[] = [];
	const seenCodes = new Set<string>();
	for (const p of out.provinces) {
		const normP = normalizeProvinceName(p);
		const code =
			newProvinceCode(p) ??
			(/^(hcm|tphcm|hcmc|sai gon)$/.test(normP) ? "79" : null);
		if (!code) {
			warnings.push(`Không nhận diện được tỉnh "${p}".`);
			continue;
		}
		if (!seenCodes.has(code)) {
			seenCodes.add(code);
			known.push(code === "79" && !newProvinceCode(p) ? "Hồ Chí Minh" : p);
		}
	}
	out.provinces = known;
	return { request: out, warnings };
}

const ALL_PROVINCE_KEYS = [...new Set([...oldProvinceKeys(), "hue"])].sort(
	(a, b) => b.length - a.length,
);

const PROVINCE_PATTERNS = ALL_PROVINCE_KEYS.map((key) => ({
	key,
	pattern: new RegExp(`(?:^|\\b)${key}(?:$|\\b)`),
}));

/** Deterministic parser used without an API key (and as a cross-check). */
export function parseScreeningRules(query: string): ScreeningRequest {
	const q = fold(query).replace(/-/g, " ");
	const req: ScreeningRequest = {
		...EMPTY_REQUEST,
		kinds: [],
		provinces: [],
		unsupported: [],
	};

	const areaRange = q.match(
		/(?:tu|from)?\s*(\d+(?:[.,]\d+)*)\s*(?:den|toi|to)\s*(\d+(?:[.,]\d+)*)\s*(ha\b|hecta\b|m2\b|m²(?=\s|[.,;:!?)\]]|$))/,
	);
	const hyphenAreaRange = query
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[đĐ]/g, "d")
		.toLowerCase()
		.match(
			/(\d+(?:[.,]\d+)*)\s*[-–]\s*(\d+(?:[.,]\d+)*)\s*(ha\b|hecta\b|m2\b|m²(?=\s|[.,;:!?)\]]|$))/,
		);
	const matchedRange = areaRange ?? hyphenAreaRange;
	if (matchedRange) {
		const factor =
			matchedRange[3].startsWith("ha") || matchedRange[3] === "hecta"
				? 10_000
				: 1;
		const minVal = parseAreaToken(matchedRange[1]) * factor;
		const maxVal = parseAreaToken(matchedRange[2]) * factor;
		if (
			Number.isFinite(minVal) &&
			Number.isFinite(maxVal) &&
			minVal <= maxVal
		) {
			req.minAreaM2 = minVal;
			req.maxAreaM2 = maxVal;
		}
	} else {
		const maxOnly = q.match(
			/(?:toi da|duoi|khong qua|<=|up to|under|max(?:imum)?)\s*(\d+(?:[.,]\d+)*)\s*(ha\b|hecta\b|m2\b|m²(?=\s|[.,;:!?)\]]|$))/,
		);
		if (maxOnly) {
			const factor =
				maxOnly[2].startsWith("ha") || maxOnly[2] === "hecta" ? 10_000 : 1;
			req.maxAreaM2 = parseAreaToken(maxOnly[1]) * factor;
		} else {
			const ha = q.match(/(\d+(?:[.,]\d+)*)\s*(ha|hecta)\b/);
			const m2 = q.match(/(\d+(?:[.,]\d+)*)\s*(?:m2\b|m²(?=\s|[.,;:!?)\]]|$))/);
			if (ha) req.minAreaM2 = parseAreaToken(ha[1]) * 10_000;
			else if (m2) req.minAreaM2 = parseAreaToken(m2[1]);
		}
	}

	if (/\b(kho|warehouse)\b/.test(q)) req.kinds.push("warehouse");
	if (/(nha xuong|factory|xuong)/.test(q)) req.kinds.push("factory");
	if (/\b(dat cong nghiep|dat trong|land|lo dat)\b/.test(q))
		req.kinds.push("land");

	const hours = q.match(
		/(?:<|<=|duoi|toi da|trong|within|under)?\s*(\d+(?:[.,]\d+)?)\s*(gio|tieng|hours?|hrs?)\b/,
	);
	const minutes = q.match(
		/(?:<|<=|duoi|toi da|trong|under|within)?\s*(\d+)\s*(phut|minutes?|min)\b/,
	);
	const kind = /\bicd\b/.test(q)
		? "icd"
		: /(cang|port|seaport)/.test(q)
			? "seaport"
			: /(san bay|airport)/.test(q)
				? "airport"
				: null;
	if (kind) {
		const near = q.match(
			/(?:cang|port|san bay|airport|icd)\s+([a-z ]{3,25}?)(?=\s*(?:<|<=|duoi|toi da|trong|,|\.|$|\d))/,
		);
		req.gateway = {
			kind,
			name: near ? near[1].trim() : null,
			maxMinutes: hours
				? Math.round(Number(hours[1].replace(",", ".")) * 60)
				: minutes
					? Number(minutes[1])
					: null,
		};
	}

	if (/khong ngap sau|it ngap|low flood|not deeply flooded/.test(q))
		req.maxFloodClass = "low";
	else if (/khong ngap|no flood|flood free/.test(q)) req.maxFloodClass = "none";
	const mva = q.match(/(\d+(?:[.,]\d+)?)\s*mva/);
	if (mva) req.minPowerMva = Number(mva[1].replace(",", "."));

	const beforeQuarter = q.match(
		/(?:truoc|before)\s*q([1-4])\s*[/ -]?\s*(\d{4})/,
	);
	const duringQuarter = q.match(/(?:trong|in)\s*q([1-4])\s*[/ -]?\s*(\d{4})/);
	const yearOnly = q.match(/(?:truoc|before)\s*(?:nam\s*)?(\d{4})/);
	if (beforeQuarter)
		req.handoverBefore = quarterDeadline(
			Number(beforeQuarter[1]),
			Number(beforeQuarter[2]),
		);
	else if (duringQuarter)
		req.handoverBefore = quarterEndDeadline(
			Number(duringQuarter[1]),
			Number(duringQuarter[2]),
		);
	else if (yearOnly)
		req.handoverBefore = quarterDeadline(null, Number(yearOnly[1]));

	const gatewayName = req.gateway?.name
		? normalizeProvinceName(req.gateway.name)
		: "";
	const seenCodes = new Set<string>();
	const addProvince = (key: string) => {
		if (key === gatewayName) return;
		const code = newProvinceCode(key);
		if (!code || seenCodes.has(code)) return;
		seenCodes.add(code);
		req.provinces.push(key);
	};

	if (/\b(tphcm|tp\.?\s*hcm|hcmc|sai gon)\b/.test(q)) {
		addProvince("ho chi minh");
	}
	for (const { key, pattern } of PROVINCE_PATTERNS) {
		if (pattern.test(q)) addProvince(key);
	}

	if (/(nuoc thai|wastewater)/.test(q))
		req.unsupported.push(
			"Công suất xử lý nước thải (chưa có ngưỡng lọc tự động)",
		);
	if (/(lao dong|workers|nhan luc)/.test(q))
		req.unsupported.push("Nguồn lao động");
	return req;
}
