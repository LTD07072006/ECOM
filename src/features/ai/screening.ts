import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { databasePool } from "../../db/pool";
import {
	newProvinceCode,
	normalizeProvinceName,
} from "../admin/province-crosswalk-2025";
import { screenFloodForParcel } from "../flood/repository";
import { fetchTravelTimes, type TravelTarget } from "../isochrone/provider";
import { loadInfrastructureNear } from "../isochrone/repository";
import { searchParcels } from "../parcels/repository";
import type { Parcel } from "../parcels/types";
import { AI_MODEL, aiConfigured, anthropic, REFUSAL_FALLBACK } from "./client";
import {
	groundRequest,
	parseScreeningRules,
	type ScreeningRequest,
	screeningRequestSchema,
} from "./screening-request";

const SYSTEM = `You convert an investor's site requirement (Vietnamese or English) into search criteria for a Vietnamese industrial land catalog. You only translate words into fields; you never estimate, look up or invent facts.

Fields:
- minAreaM2 / maxAreaM2: area in m². 1 ha = 10,000 m².
- kinds: "land" (đất công nghiệp, lô đất), "factory" (nhà xưởng), "warehouse" (kho). Empty if not stated.
- provinces: province or city names exactly as the user wrote them (e.g. "Hải Phòng", "Bình Dương"). Do not add provinces the user did not name. A province named only as the location of a port/airport ("gần cảng Hải Phòng") belongs in gateway.name, not provinces.
- gateway: the port (seaport), ICD (inland container depot) or airport the site must be close to, its name as written, and the maximum road travel time in minutes.
- maxFloodClass: deepest flood depth tolerated. "không ngập" → "none"; "không ngập sâu"/"ít ngập" → "low" (<0.5 m); "medium" is 0.5–1 m; "high" is 1–2 m.
- minPowerMva: minimum available power capacity in MVA.
- handoverBefore: latest acceptable handover date as YYYY-MM-DD. "trước Q4/2027" → 2027-09-30; "trước 2028" → 2027-12-31; "trong Q4/2027" → 2027-12-31.
- unsupported: each requirement in the text that none of the fields above can express, quoted briefly (e.g. labour pool, water price, tax incentives).

Every number you output must come from the user's text (unit conversions above are allowed). If a value is not stated, use null.`;

export type CriterionCheck = {
	id: "area" | "kind" | "province" | "handover" | "power" | "flood" | "gateway";
	label: string;
	status: "pass" | "fail" | "unknown";
	detail: string;
	source: string | null;
};

export type ScreeningResult = {
	parcel: Omit<Parcel, "boundary"> & { powerCapacityMva: number | null };
	checks: CriterionCheck[];
	unknowns: number;
	gatewayMinutes: number | null;
};

export type ScreeningResponse = {
	query: string;
	parser: string;
	request: ScreeningRequest;
	warnings: string[];
	results: ScreeningResult[];
	excluded: number;
	excludedDetails: { name: string; reasons: string[] }[];
	sources: string[];
};

/** Claude parses; on missing credentials, refusal or invalid output the rule parser takes over. */
export async function interpretQuery(
	query: string,
	useClaude: boolean,
): Promise<{ request: ScreeningRequest; parser: string; warnings: string[] }> {
	const warnings: string[] = [];
	if (useClaude && aiConfigured()) {
		try {
			const response = await anthropic().beta.messages.parse({
				model: AI_MODEL,
				max_tokens: 4096,
				...REFUSAL_FALLBACK,
				system: SYSTEM,
				output_config: {
					effort: "low",
					format: betaZodOutputFormat(screeningRequestSchema),
				},
				messages: [{ role: "user", content: query }],
			});
			if (response.stop_reason !== "refusal" && response.parsed_output) {
				const grounded = groundRequest(query, response.parsed_output);
				return {
					request: grounded.request,
					parser: response.model,
					warnings: grounded.warnings,
				};
			}
			warnings.push(
				"AI không trả về kết quả hợp lệ; dùng bộ phân tích quy tắc.",
			);
		} catch {
			warnings.push("Không gọi được dịch vụ AI; dùng bộ phân tích quy tắc.");
		}
	}
	const grounded = groundRequest(query, parseScreeningRules(query));
	return {
		request: grounded.request,
		parser: "rules",
		warnings: [...warnings, ...grounded.warnings],
	};
}

const FLOOD_ORDER = ["none", "low", "medium", "high", "very_high"] as const;
const KIND_VI = {
	land: "đất",
	factory: "nhà xưởng",
	warehouse: "kho",
} as const;

async function parkPower(parkIds: string[]) {
	if (parkIds.length === 0) return new Map<string, number | null>();
	const rows = await databasePool()<
		{ park_id: string; power_capacity_mva: string | null }[]
	>`
		select park_id, power_capacity_mva from market_entry.industrial_parks where park_id = any(${parkIds}::uuid[])`;
	return new Map(
		rows.map((r) => [
			r.park_id,
			r.power_capacity_mva === null ? null : Number(r.power_capacity_mva),
		]),
	);
}

/** Evaluate every criterion against published data; never fill a gap with a guess. */
export async function runScreening(
	query: string,
	useClaude: boolean,
): Promise<ScreeningResponse> {
	const { request, parser, warnings } = await interpretQuery(query, useClaude);
	const provinceCodes = [
		...new Set(
			request.provinces
				.map((p) => newProvinceCode(p))
				.filter((c): c is string => Boolean(c)),
		),
	];
	// Only area / kind / province / handover can be filtered in SQL; the rest is checked per parcel.
	const parcels = await searchParcels(
		{
			provinceCodes: provinceCodes.length ? provinceCodes : undefined,
			kinds: request.kinds.length ? request.kinds : undefined,
			minAreaM2: request.minAreaM2 ?? undefined,
			maxAreaM2: request.maxAreaM2 ?? undefined,
			handoverBefore: request.handoverBefore ?? undefined,
			leaseStatuses: ["available", "reserved", "unknown"],
		},
		200,
	);
	const power = await parkPower([...new Set(parcels.map((p) => p.parkId))]);
	const sources = new Set<string>([
		"Danh mục lô đất KCN (dữ liệu đối tác / thí điểm) — ECOM",
	]);

	const results: ScreeningResult[] = [];
	let excluded = 0;
	const excludedDetails: { name: string; reasons: string[] }[] = [];
	for (const parcel of parcels.slice(0, 40)) {
		const checks: CriterionCheck[] = [];
		const catalog = `Lô ${parcel.code}, ${parcel.parkName}, xác nhận ${parcel.confirmedAt}${parcel.isDemo ? " (thí điểm)" : ""}`;
		if (request.minAreaM2 || request.maxAreaM2)
			checks.push({
				id: "area",
				label: "Diện tích",
				status: "pass",
				detail: `${parcel.areaM2.toLocaleString("vi-VN")} m²`,
				source: catalog,
			});
		if (request.kinds.length)
			checks.push({
				id: "kind",
				label: "Loại",
				status: "pass",
				detail: KIND_VI[parcel.kind],
				source: catalog,
			});
		if (provinceCodes.length)
			checks.push({
				id: "province",
				label: "Tỉnh",
				status: "pass",
				detail: parcel.provinceCode,
				source: catalog,
			});
		if (request.handoverBefore)
			checks.push({
				id: "handover",
				label: "Bàn giao",
				status: "pass",
				detail: parcel.expectedHandover ?? "Sẵn sàng (còn trống)",
				source: catalog,
			});

		const mva = power.get(parcel.parkId) ?? null;
		if (request.minPowerMva !== null)
			checks.push(
				mva === null
					? {
							id: "power",
							label: `Điện ≥ ${request.minPowerMva} MVA`,
							status: "unknown",
							detail: "KCN chưa công bố công suất điện sẵn có",
							source: null,
						}
					: {
							id: "power",
							label: `Điện ≥ ${request.minPowerMva} MVA`,
							status: mva >= request.minPowerMva ? "pass" : "fail",
							detail: `${mva} MVA sẵn có`,
							source: `Thông số KCN ${parcel.parkName} (đã duyệt bốn mắt)`,
						},
			);

		if (request.maxFloodClass) {
			const flood = await screenFloodForParcel(parcel.id).catch(() => null);
			if (!flood || !flood.covered)
				checks.push({
					id: "flood",
					label: "Rủi ro ngập",
					status: "unknown",
					detail: "Vùng thiếu dữ liệu ngập — chưa thể đánh giá",
					source: null,
				});
			else {
				const okFlood =
					FLOOD_ORDER.indexOf(flood.maxDepthClass) <=
					FLOOD_ORDER.indexOf(request.maxFloodClass);
				checks.push({
					id: "flood",
					label: "Rủi ro ngập",
					status:
						flood.coveredShare < 0.95
							? okFlood
								? "unknown"
								: "fail"
							: okFlood
								? "pass"
								: "fail",
					detail: `Sâu nhất: ${flood.maxDepthClass}, độ phủ dữ liệu ${Math.round(flood.coveredShare * 100)}%`,
					source: flood.source
						? `${flood.source.name}, ${flood.source.returnPeriod}, ${flood.source.resolutionM} m${flood.source.isDemo ? " (thí điểm)" : ""}`
						: null,
				});
				if (flood.source)
					sources.add(`${flood.source.name} — ${flood.source.provider}`);
			}
		}

		let gatewayMinutes: number | null = null;
		if (request.gateway) {
			const g = request.gateway;
			const near = await loadInfrastructureNear([
				[parcel.centroid.lng - 4, parcel.centroid.lat - 4],
				[parcel.centroid.lng + 4, parcel.centroid.lat + 4],
			]);
			const wanted = g.name ? normalizeProvinceName(g.name) : null;
			const crow = (p: { lat: number; lng: number }) =>
				(p.lat - parcel.centroid.lat) ** 2 +
				((p.lng - parcel.centroid.lng) *
					Math.cos((parcel.centroid.lat * Math.PI) / 180)) **
					2;
			const candidates: TravelTarget[] = near
				.filter((p) => p.kind === g.kind)
				.filter(
					(p) => !wanted || normalizeProvinceName(p.name).includes(wanted),
				)
				.sort((a, b) => crow(a) - crow(b))
				.slice(0, 5);
			const label = `${g.kind === "seaport" ? "Cảng" : g.kind === "icd" ? "ICD" : "Sân bay"}${g.name ? ` ${g.name}` : ""}${g.maxMinutes ? ` ≤ ${g.maxMinutes} phút` : ""}`;
			if (candidates.length === 0)
				checks.push({
					id: "gateway",
					label,
					status: "unknown",
					detail: "Bản phát hành dữ liệu chưa có điểm hạ tầng này",
					source: null,
				});
			else {
				const times = await fetchTravelTimes(
					parcel.centroid,
					candidates,
					"truck",
				);
				const best = times.rows
					.filter((r) => r.minutes !== null)
					.sort((a, b) => (a.minutes ?? 0) - (b.minutes ?? 0))[0];
				const bestMinutes = best?.minutes ?? null;
				// Rows keep candidate order (nearest first): an unroutable nearer gateway makes the answer unknown, not a fail.
				const unroutedNearer = best
					? times.rows
							.slice(0, times.rows.indexOf(best))
							.find((r) => r.minutes === null)
					: times.rows[0];
				gatewayMinutes = bestMinutes;
				const routing =
					times.mode === "network"
						? "Valhalla, OSM (xe container)"
						: "mô phỏng theo khoảng cách";
				const overLimit =
					bestMinutes !== null &&
					g.maxMinutes !== null &&
					bestMinutes > g.maxMinutes;
				checks.push(
					!best || bestMinutes === null || (overLimit && unroutedNearer)
						? {
								id: "gateway",
								label,
								status: "unknown",
								detail: `Không định tuyến được xe container tới ${unroutedNearer?.name ?? "điểm gần nhất"}${best ? `; điểm gần nhất có tuyến: ${best.name} ${best.minutes} phút` : ""}`,
								source: routing,
							}
						: {
								id: "gateway",
								label,
								status:
									g.maxMinutes === null
										? "pass"
										: times.mode !== "network"
											? "unknown"
											: bestMinutes <= g.maxMinutes
												? "pass"
												: "fail",
								detail: `${best.name}: ${bestMinutes} phút, ${best.km} km${times.mode !== "network" ? " (mô phỏng)" : ""}`,
								source: routing,
							},
				);
				sources.add(`Định tuyến: ${routing}`);
			}
		}

		if (checks.some((c) => c.status === "fail")) {
			excluded++;
			if (excludedDetails.length < 20)
				excludedDetails.push({
					name: `${parcel.parkName} · ${parcel.code}`,
					reasons: checks
						.filter((c) => c.status === "fail")
						.map((c) => `${c.label}: ${c.detail}`),
				});
			continue;
		}
		const { boundary: _b, ...summary } = parcel;
		results.push({
			parcel: { ...summary, powerCapacityMva: mva },
			checks,
			unknowns: checks.filter((c) => c.status === "unknown").length,
			gatewayMinutes,
		});
	}
	results.sort(
		(a, b) =>
			a.unknowns - b.unknowns ||
			(a.gatewayMinutes ?? 1e9) - (b.gatewayMinutes ?? 1e9) ||
			b.parcel.areaM2 - a.parcel.areaM2,
	);
	if (parcels.length > 40)
		warnings.push(`Chỉ đánh giá chi tiết 40/${parcels.length} lô đầu tiên.`);
	return {
		query,
		parser,
		request,
		warnings,
		results,
		excluded,
		excludedDetails,
		sources: [...sources],
	};
}
