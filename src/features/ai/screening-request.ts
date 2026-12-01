import { z } from "zod";
import {
	newProvinceCode,
	normalizeProvinceName,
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
	s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase();

/** Numbers literally present in the query ("8", "45", "20", "2027", "1,5" → 1.5). */
export function queryNumbers(query: string): number[] {
	return [...query.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) =>
		Number(m[0].replace(",", ".")),
	);
}

/** Last day before a quarter or year mentioned as "trước Q4/2027", "before 2027". */
export function quarterDeadline(quarter: number | null, year: number): string {
	if (!quarter) return `${year - 1}-12-31`;
	const month = (quarter - 1) * 3; // last month of the previous quarter (0 = December of year-1)
	if (month === 0) return `${year - 1}-12-31`;
	const end = new Date(Date.UTC(year, month, 0));
	return end.toISOString().slice(0, 10);
}

/**
 * Grounding check: drop any number Claude produced that cannot be derived from
 * the user's own words (ha→m², quarter→date). Returns warnings for each drop.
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
	if (out.gateway && !ok(out.gateway.maxMinutes)) {
		warnings.push(
			`Bỏ thời gian tối đa ${out.gateway.maxMinutes} phút vì không có trong yêu cầu gốc.`,
		);
		out.gateway.maxMinutes = null;
	}
	if (out.handoverBefore) {
		const year = Number(out.handoverBefore.slice(0, 4));
		if (
			!/^\d{4}-\d{2}-\d{2}$/.test(out.handoverBefore) ||
			!nums.some((n) => n === year || n === year + 1)
		) {
			warnings.push(
				`Bỏ hạn bàn giao ${out.handoverBefore} vì năm không có trong yêu cầu gốc.`,
			);
			out.handoverBefore = null;
		}
	}
	const known = out.provinces.filter((p) => newProvinceCode(p));
	for (const p of out.provinces)
		if (!newProvinceCode(p)) warnings.push(`Không nhận diện được tỉnh "${p}".`);
	out.provinces = known;
	return { request: out, warnings };
}

const PROVINCE_KEYS = [
	"ha noi",
	"hai phong",
	"bac ninh",
	"bac giang",
	"hai duong",
	"hung yen",
	"thai binh",
	"nam dinh",
	"ninh binh",
	"ha nam",
	"vinh phuc",
	"phu tho",
	"thai nguyen",
	"quang ninh",
	"thanh hoa",
	"nghe an",
	"ha tinh",
	"quang tri",
	"hue",
	"da nang",
	"quang nam",
	"quang ngai",
	"binh dinh",
	"khanh hoa",
	"lam dong",
	"dak lak",
	"dong nai",
	"binh duong",
	"ho chi minh",
	"ba ria vung tau",
	"long an",
	"tay ninh",
	"can tho",
	"vinh long",
	"dong thap",
	"an giang",
	"ca mau",
	"binh phuoc",
	"tien giang",
	"ben tre",
	"soc trang",
	"kien giang",
	"bac lieu",
	"lao cai",
	"yen bai",
	"son la",
	"lang son",
	"cao bang",
];

/** Deterministic parser used without an API key (and as a cross-check). */
export function parseScreeningRules(query: string): ScreeningRequest {
	const q = fold(query).replace(/-/g, " ");
	const req: ScreeningRequest = {
		...EMPTY_REQUEST,
		kinds: [],
		provinces: [],
		unsupported: [],
	};
	const num = (s: string) => Number(s.replace(",", "."));
	const ha = q.match(/(\d+(?:[.,]\d+)?)\s*(ha|hecta)\b/);
	const m2 = q.match(/(\d+(?:[.,]\d+)?)\s*(m2|m²)/);
	if (ha) req.minAreaM2 = num(ha[1]) * 10_000;
	else if (m2) req.minAreaM2 = num(m2[1]);
	if (/\b(kho|warehouse)\b/.test(q)) req.kinds.push("warehouse");
	if (/(nha xuong|factory|xuong)/.test(q)) req.kinds.push("factory");
	if (/\b(dat cong nghiep|dat trong|land|lo dat)\b/.test(q))
		req.kinds.push("land");
	const minutes = q.match(
		/(?:<|duoi|toi da|trong|under|within)?\s*(\d+)\s*(phut|minutes?|min)\b/,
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
			/(?:cang|port|san bay|airport|icd)\s+([a-z ]{3,25}?)(?=\s*(?:<|duoi|trong|,|\.|$|\d))/,
		);
		req.gateway = {
			kind,
			name: near ? near[1].trim() : null,
			maxMinutes: minutes ? Number(minutes[1]) : null,
		};
	}
	if (/khong ngap sau|it ngap|low flood|not deeply flooded/.test(q))
		req.maxFloodClass = "low";
	else if (/khong ngap|no flood|flood free/.test(q)) req.maxFloodClass = "none";
	const mva = q.match(/(\d+(?:[.,]\d+)?)\s*mva/);
	if (mva) req.minPowerMva = num(mva[1]);
	const quarter = q.match(/(?:truoc|before)\s*q([1-4])\s*[/ -]?\s*(\d{4})/);
	const yearOnly = q.match(/(?:truoc|before)\s*(?:nam\s*)?(\d{4})/);
	if (quarter)
		req.handoverBefore = quarterDeadline(
			Number(quarter[1]),
			Number(quarter[2]),
		);
	else if (yearOnly)
		req.handoverBefore = quarterDeadline(null, Number(yearOnly[1]));
	const gatewayName = req.gateway?.name
		? normalizeProvinceName(req.gateway.name)
		: "";
	for (const key of PROVINCE_KEYS)
		if (q.includes(key) && key !== gatewayName) req.provinces.push(key);
	if (/(nuoc thai|wastewater)/.test(q))
		req.unsupported.push(
			"Công suất xử lý nước thải (chưa có ngưỡng lọc tự động)",
		);
	if (/(lao dong|workers|nhan luc)/.test(q))
		req.unsupported.push("Nguồn lao động");
	return req;
}
