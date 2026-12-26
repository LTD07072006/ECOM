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
import {
	aiConfigured,
	anthropic,
	REFUSAL_FALLBACK,
	resolveAiModel,
} from "./client";
import { redactPii } from "./investor-chat-intent";
import { DEFAULT_TOTAL_BUDGET_MS } from "./openai-compatible-chat";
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
	id:
		| "area"
		| "kind"
		| "province"
		| "handover"
		| "power"
		| "flood"
		| "gateway"
		| "verification";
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
	signal?: AbortSignal,
): Promise<{ request: ScreeningRequest; parser: string; warnings: string[] }> {
	const { sanitized, redactedKinds } = redactPii(query);
	const warnings: string[] =
		redactedKinds.length > 0
			? [
					"Đã tự động ẩn thông tin cá nhân (email / SĐT / CCCD) theo Luật 91/2025/QH15 trước khi phân tích.",
				]
			: [];
	if (useClaude && aiConfigured()) {
		try {
			const budget = AbortSignal.timeout(DEFAULT_TOTAL_BUDGET_MS);
			const response = await anthropic().beta.messages.parse(
				{
					model: resolveAiModel("screening"),
					max_tokens: 4096,
					...REFUSAL_FALLBACK,
					system: SYSTEM,
					output_config: {
						effort: "low",
						format: betaZodOutputFormat(screeningRequestSchema),
					},
					messages: [{ role: "user", content: sanitized }],
				},
				{ signal: signal ? AbortSignal.any([signal, budget]) : budget },
			);
			if (response.stop_reason !== "refusal" && response.parsed_output) {
				const grounded = groundRequest(sanitized, response.parsed_output);
				return {
					request: grounded.request,
					parser: response.model,
					warnings: [...warnings, ...grounded.warnings],
				};
			}
			warnings.push(
				"AI không trả về kết quả hợp lệ; dùng bộ phân tích quy tắc.",
			);
		} catch {
			warnings.push("Không gọi được dịch vụ AI; dùng bộ phân tích quy tắc.");
		}
	}
	const grounded = groundRequest(sanitized, parseScreeningRules(sanitized));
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
	signal?: AbortSignal,
): Promise<ScreeningResponse> {
	const { sanitized } = redactPii(query);
	const { request, parser, warnings } = await interpretQuery(
		sanitized,
		useClaude,
		signal,
	);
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

	const infraCache = new Map<
		string,
		ReturnType<typeof loadInfrastructureNear>
	>();
	const getNearInfra = (lng: number, lat: number) => {
		const cellKey = `${Math.round(lat * 10)}:${Math.round(lng * 10)}`;
		const cached = infraCache.get(cellKey);
		if (cached) return cached;
		const pending = loadInfrastructureNear([
			[lng - 4, lat - 4],
			[lng + 4, lat + 4],
		]);
		infraCache.set(cellKey, pending);
		return pending;
	};

	const evaluateParcel = async (parcel: Parcel) => {
		const checks: CriterionCheck[] = [];
		const catalog = `Lô ${parcel.code}, ${parcel.parkName}, xác nhận ${parcel.confirmedAt}${parcel.isDemo ? " (thí điểm)" : ""}`;
		if (parcel.isDemo)
			checks.push({
				id: "verification",
				label: "Xác minh mặt bằng",
				status: "unknown",
				detail:
					"Hồ sơ mô phỏng để minh họa. Cần hồ sơ và xác nhận thực tế của đơn vị vận hành.",
				source: catalog,
			});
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
				status: parcel.expectedHandover ? "pass" : "unknown",
				detail: parcel.expectedHandover ?? "Chưa có ngày bàn giao được công bố",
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

		const extraSources: string[] = [];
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
					status: flood.source?.isDemo
						? "unknown"
						: flood.coveredShare < 0.95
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
					extraSources.push(`${flood.source.name} — ${flood.source.provider}`);
			}
		}

		let gatewayMinutes: number | null = null;
		if (request.gateway) {
			const g = request.gateway;
			const near = await getNearInfra(
				parcel.centroid.lng,
				parcel.centroid.lat,
			).catch(() => null);
			const wanted = g.name ? normalizeProvinceName(g.name) : null;
			const crow = (p: { lat: number; lng: number }) =>
				(p.lat - parcel.centroid.lat) ** 2 +
				((p.lng - parcel.centroid.lng) *
					Math.cos((parcel.centroid.lat * Math.PI) / 180)) **
					2;
			const candidates: TravelTarget[] = (near ?? [])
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
					detail: near
						? "Bản phát hành dữ liệu chưa có điểm hạ tầng đang hoạt động này"
						: "Tạm thời chưa đọc được dữ liệu hạ tầng — chưa thể đánh giá",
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
				extraSources.push(`Định tuyến: ${routing}`);
			}
		}

		if (checks.some((c) => c.status === "fail")) {
			return {
				status: "excluded" as const,
				name: `${parcel.parkName} · ${parcel.code}`,
				reasons: checks
					.filter((c) => c.status === "fail")
					.map((c) => `${c.label}: ${c.detail}`),
				extraSources,
			};
		}
		const { boundary: _b, ...summary } = parcel;
		return {
			status: "matched" as const,
			result: {
				parcel: { ...summary, powerCapacityMva: mva },
				checks,
				unknowns: checks.filter((c) => c.status === "unknown").length,
				gatewayMinutes,
			},
			extraSources,
		};
	};

	const results: ScreeningResult[] = [];
	let excluded = 0;
	const excludedDetails: { name: string; reasons: string[] }[] = [];
	const slice = parcels.slice(0, 40);
	for (let offset = 0; offset < slice.length; offset += 6) {
		const batch = await Promise.all(
			slice.slice(offset, offset + 6).map(evaluateParcel),
		);
		for (const outcome of batch) {
			for (const src of outcome.extraSources) sources.add(src);
			if (outcome.status === "excluded") {
				excluded += 1;
				if (excludedDetails.length < 20) {
					excludedDetails.push({
						name: outcome.name,
						reasons: outcome.reasons,
					});
				}
			} else {
				results.push(outcome.result);
			}
		}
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
		query: sanitized,
		parser,
		request,
		warnings,
		results,
		excluded,
		excludedDetails,
		sources: [...sources],
	};
}
