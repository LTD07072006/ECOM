import { useEffect, useState } from "react";
import {
	applyFloodDisruption,
	type ChannelFinanceInput,
	type CompareFinance,
	channelFinanceReadout,
	channelRentSensitivity,
	financeFields,
	type SalesChannel,
} from "../compare-finance";
import type { CompareChannelDemoState } from "../demo-cases/schema";
import type { Locale } from "../research-flow/types";

export type ChannelFinanceSite = {
	id: string;
	label: string;
	input: CompareFinance | null;
};

export type InitialFloodScenario = {
	disruptionDays: number;
	orderDeltaPct?: number;
};

export type DemoChannelPreset = {
	nonce: number;
	scenario: CompareChannelDemoState;
};

export type ChannelFinancePanelProps = {
	locale: Locale;
	sites: readonly ChannelFinanceSite[];
	scopeKey: string;
	consent: boolean;
	initialFloodScenario?: InitialFloodScenario | null;
	demoChannelPreset?: DemoChannelPreset | null;
};

const labels = {
	vi: {
		title: "Kịch bản bán đa kênh",
		channel: "Mô hình phục vụ",
		dine_in: "Tại chỗ",
		delivery: "Giao hàng",
		hybrid: "Kết hợp",
		share: "Tỷ lệ đơn online (%)",
		fee: "Phí nền tảng (%)",
		packaging: "Đóng gói/đơn giao (đ)",
		profitTarget: "Mục tiêu lãi tháng (đ)",
		compare: "So sánh hai kịch bản",
		save: "Lưu kịch bản",
		assumed: "Kịch bản giả định",
		revenue: "Doanh thu tháng",
		platform: "Phí nền tảng",
		packagingCost: "Chi phí đóng gói",
		profit: "Lãi vận hành tháng",
		breakEven: "Hòa vốn/ngày",
		payback: "Hoàn vốn đơn giản",
		noPayback: "Chưa hoàn vốn do lãi tháng không dương.",
		sensitivity: "Độ nhạy tiền thuê",
		maxRent: "Trần thuê theo mục tiêu",
		missing: "Nhập đủ số liệu tài chính để xem kết quả.",
	},
	en: {
		title: "Multi-channel sales scenarios",
		channel: "Service model",
		dine_in: "Dine-in",
		delivery: "Delivery",
		hybrid: "Hybrid",
		share: "Online order share (%)",
		fee: "Platform fee (%)",
		packaging: "Packaging/order (VND)",
		profitTarget: "Monthly profit target (VND)",
		compare: "Compare two scenarios",
		save: "Save scenario",
		assumed: "Scenario assumption",
		revenue: "Monthly revenue",
		platform: "Platform fee",
		packagingCost: "Packaging cost",
		profit: "Monthly operating profit",
		breakEven: "Break-even/day",
		payback: "Simple payback",
		noPayback: "No payback because monthly profit is not positive.",
		sensitivity: "Rent sensitivity",
		maxRent: "Maximum rent at target",
		missing: "Enter complete finance inputs to see the result.",
	},
} as const;

const channels = ["dine_in", "delivery", "hybrid"] as const;
const STORAGE_KEY = "hue.compare.channel-finance.v1";
type Scenario = { name: string; input: ChannelFinanceInput };
type ScenarioRecord = Record<string, unknown>;

function readArchive(): ScenarioRecord {
	const raw = window.localStorage.getItem(STORAGE_KEY);
	const parsed: unknown = raw === null ? {} : JSON.parse(raw);
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
		throw new TypeError("Invalid channel finance archive");
	}
	return parsed as ScenarioRecord;
}

function isScenario(value: unknown): value is Scenario {
	if (!value || typeof value !== "object") return false;
	const { name, input } = value as Partial<Scenario>;
	return (
		typeof name === "string" &&
		!!input &&
		typeof input === "object" &&
		Number.isFinite(input.onlineShare) &&
		channelFinanceReadout(input).monthlyOperatingProfit !== null
	);
}

function parseField(value: string) {
	return value.trim() === "" ? Number.NaN : Number(value);
}

function clampFloodDays(value: number): number {
	return Number.isFinite(value)
		? Math.max(0, Math.min(15, Math.trunc(value)))
		: 0;
}

function clampFloodOrderDeltaPct(value: number): number {
	return Number.isFinite(value)
		? Math.max(-50, Math.min(20, Math.round(value)))
		: 0;
}

function parseFloodDaysDraft(draft: string): number {
	const trimmed = draft.trim();
	if (trimmed === "") return 0;
	return clampFloodDays(Number(trimmed));
}

function parseFloodOrderDeltaDraft(draft: string): number {
	const trimmed = draft.trim();
	if (trimmed === "" || trimmed === "-" || trimmed === "+") return 0;
	return clampFloodOrderDeltaPct(Number(trimmed));
}

export function ChannelFinancePanel({
	locale,
	sites,
	scopeKey,
	consent,
	initialFloodScenario = null,
	demoChannelPreset = null,
}: ChannelFinancePanelProps) {
	const vi = locale === "vi";
	const text = labels[locale];
	const [selectedSiteId, setSelectedSiteId] = useState<string>();
	const [channel, setChannel] = useState<SalesChannel>("dine_in");
	const [share, setShare] = useState("");
	const [fee, setFee] = useState("");
	const [packaging, setPackaging] = useState("");
	const [target, setTarget] = useState("0");
	const [floodDaysDraft, setFloodDaysDraft] = useState(() =>
		initialFloodScenario
			? String(clampFloodDays(initialFloodScenario.disruptionDays))
			: "0",
	);
	const [floodOrderDeltaDraft, setFloodOrderDeltaDraft] = useState(() =>
		initialFloodScenario
			? String(clampFloodOrderDeltaPct(initialFloodScenario.orderDeltaPct ?? 0))
			: "0",
	);
	const floodDays = parseFloodDaysDraft(floodDaysDraft);
	const floodOrderDeltaPct = parseFloodOrderDeltaDraft(floodOrderDeltaDraft);
	const [capacity, setCapacity] = useState<Record<string, string>>({});
	const [scenarioName, setScenarioName] = useState("");
	const [drafts, setDrafts] = useState<Record<string, Scenario[]>>({});
	const [stored, setStored] = useState<ScenarioRecord>({});
	const [failedSaveKey, setFailedSaveKey] = useState<string | null>(null);
	const activeSite =
		sites.find((site) => site.id === selectedSiteId) ?? sites[0];
	const keyFor = (siteId: string) => JSON.stringify([scopeKey, siteId]);
	const key = activeSite ? keyFor(activeSite.id) : "";
	const capacityValue = capacity[key] ?? "";

	useEffect(() => {
		if (!initialFloodScenario) return;
		setFloodDaysDraft(
			String(clampFloodDays(initialFloodScenario.disruptionDays)),
		);
		setFloodOrderDeltaDraft(
			String(clampFloodOrderDeltaPct(initialFloodScenario.orderDeltaPct ?? 0)),
		);
	}, [initialFloodScenario]);

	useEffect(() => {
		if (!demoChannelPreset) return;
		const { scenario } = demoChannelPreset;
		const targetSite =
			scenario.siteIndex !== undefined
				? (sites[scenario.siteIndex] ?? sites[0])
				: sites[0];
		if (targetSite) {
			setSelectedSiteId(targetSite.id);
		}
		setChannel(scenario.channel);
		if (scenario.onlineSharePct !== undefined) {
			setShare(String(scenario.onlineSharePct));
		} else {
			setShare(
				scenario.channel === "delivery"
					? "100"
					: scenario.channel === "dine_in"
						? ""
						: "30",
			);
		}
		setFee(
			scenario.platformFeePct !== undefined
				? String(scenario.platformFeePct)
				: "",
		);
		setPackaging(
			scenario.packagingVnd !== undefined ? String(scenario.packagingVnd) : "",
		);
		setTarget(
			scenario.profitTargetVnd !== undefined
				? String(scenario.profitTargetVnd)
				: "0",
		);
		if (scenario.floodDays !== undefined) {
			setFloodDaysDraft(String(clampFloodDays(scenario.floodDays)));
		}
		if (scenario.floodOrderDeltaPct !== undefined) {
			setFloodOrderDeltaDraft(
				String(clampFloodOrderDeltaPct(scenario.floodOrderDeltaPct)),
			);
		}
		if (targetSite && scenario.maxOrdersPerDay !== undefined) {
			const siteKey = JSON.stringify([scopeKey, targetSite.id]);
			setCapacity((prev) => ({
				...prev,
				[siteKey]: String(scenario.maxOrdersPerDay),
			}));
		}
	}, [demoChannelPreset, scopeKey, sites]);

	useEffect(() => {
		if (!consent) return;
		try {
			setStored(readArchive());
		} catch {
			setStored({});
		}
	}, [consent]);

	const buildInput = (site: ChannelFinanceSite): ChannelFinanceInput | null => {
		const { input: base } = site;
		if (!base || financeFields.some((field) => base[field] < 0)) return null;
		const onlineShare =
			channel === "dine_in"
				? 0
				: channel === "delivery"
					? 1
					: parseField(share) / 100;
		// A blank online-only cost has no effect in a strictly offline scenario.
		const onlineCostsApply = onlineShare !== 0;
		const rawInput: ChannelFinanceInput = {
			fitOut: base.fitOut,
			price: base.price,
			baseVariableCost: base.variableCost,
			monthlyFixedCost:
				base.rent + base.payroll + base.utilities + base.operations,
			monthlyRent: base.rent,
			dailyOrders: base.orders,
			maxOrdersPerDay: parseField(capacity[keyFor(site.id)] ?? ""),
			openDays: base.days,
			channel,
			onlineShare,
			platformFeeRate: onlineCostsApply ? parseField(fee) / 100 : 0,
			packagingCostPerOrder: onlineCostsApply ? parseField(packaging) : 0,
		};
		if (floodDays > 0 || floodOrderDeltaPct !== 0) {
			return applyFloodDisruption(rawInput, {
				disruptionDays: floodDays,
				orderDeltaPct: floodOrderDeltaPct,
			});
		}
		return rawInput;
	};

	const input = activeSite ? buildInput(activeSite) : null;
	const readout = input ? channelFinanceReadout(input) : null;
	const targetValue = parseField(target);
	const validTarget = Number.isFinite(targetValue) && targetValue >= 0;
	const sensitivity = input ? channelRentSensitivity(input, targetValue) : null;
	const savedArchive = consent ? stored[key] : undefined;
	const saved =
		drafts[key] ??
		(Array.isArray(savedArchive)
			? savedArchive.filter(isScenario).slice(-2)
			: []);

	const formatted = new Intl.NumberFormat(vi ? "vi-VN" : "en-US", {
		maximumFractionDigits: 1,
	});
	const number = (value: number | null) =>
		value === null ? "—" : formatted.format(value);
	const money = (value: number | null) =>
		value === null ? "—" : `${number(value)} ${vi ? "đ" : "VND"}`;
	const months = (value: number | null) =>
		value === null ? "—" : `${number(value)} ${vi ? "tháng" : "months"}`;
	const inputProblem = readout?.problems[0];
	const invalidMessage =
		inputProblem === "days"
			? vi
				? "Nhập từ 1 đến 31 ngày mở cửa/tháng."
				: "Enter 1 to 31 open days per month."
			: inputProblem === "contribution"
				? vi
					? "Biên đóng góp mỗi đơn không dương nên chưa xác định được ngưỡng hòa vốn."
					: "Break-even is undefined because contribution per order is not positive."
				: inputProblem && inputProblem !== "finite"
					? vi
						? "Kiểm tra chi phí, công suất và tỷ lệ từ 0 đến 100%."
						: "Check costs, capacity, and percentages between 0 and 100%."
					: text.missing;

	const save = () => {
		if (!input || readout?.monthlyOperatingProfit == null || !key) return;
		const scenario = { name: scenarioName.trim(), input };
		const next = [...saved, scenario].slice(-2);
		setDrafts({ ...drafts, [key]: next });
		setScenarioName("");
		if (!consent) return;
		try {
			const archive = { ...readArchive(), [key]: next };
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify(archive));
			setStored(archive);
			setFailedSaveKey(null);
		} catch {
			setFailedSaveKey(key);
		}
	};

	const candidates = sites.flatMap((site) => {
		const candidate = buildInput(site);
		if (!candidate) return [];
		const result = channelFinanceReadout(candidate);
		return result.monthlyOperatingProfit == null
			? []
			: [
					{
						site,
						input: candidate,
						result,
						profit: result.monthlyOperatingProfit,
					},
				];
	});
	const equalBudget =
		candidates.length >= 2 &&
		candidates.length === sites.length &&
		candidates[0].input.fitOut > 0 &&
		candidates.every(
			({ input: candidate }) =>
				candidate.fitOut === candidates[0].input.fitOut &&
				candidate.openDays === candidates[0].input.openDays,
		);
	const eligible = candidates.filter(
		({ result, profit }) =>
			!result.ordersExceedCapacity &&
			!result.breakEvenExceedsCapacity &&
			!result.problems.length &&
			validTarget &&
			profit >= targetValue,
	);
	const best = eligible.reduce<number | null>(
		(max, row) => (max === null ? row.profit : Math.max(max, row.profit)),
		null,
	);
	const leaders = eligible.filter(({ profit }) => profit === best);

	return (
		<section
			className="channel-finance-panel study-compare-noprint"
			aria-labelledby="channel-finance-title"
		>
			<h3 id="channel-finance-title">{text.title}</h3>
			<p className="channel-finance-note">{text.assumed}</p>
			<div className="channel-finance-controls">
				{sites.length > 1 && (
					<label>
						{vi ? "Địa điểm" : "Site"}
						<select
							value={activeSite?.id ?? ""}
							onChange={(event) => setSelectedSiteId(event.target.value)}
						>
							{sites.map((site) => (
								<option key={site.id} value={site.id}>
									{site.label}
								</option>
							))}
						</select>
					</label>
				)}
				<label>
					{text.channel}
					<select
						value={channel}
						onChange={(event) => setChannel(event.target.value as SalesChannel)}
					>
						{channels.map((value) => (
							<option key={value} value={value}>
								{text[value]}
							</option>
						))}
					</select>
				</label>
				<label>
					{text.share}
					<input
						type="number"
						min={0}
						max={100}
						step="any"
						disabled={channel !== "hybrid"}
						value={
							channel === "dine_in"
								? "0"
								: channel === "delivery"
									? "100"
									: share
						}
						onChange={(event) => setShare(event.target.value)}
					/>
				</label>
				<label>
					{text.fee}
					<input
						type="number"
						min={0}
						max={100}
						step="any"
						value={fee}
						onChange={(event) => setFee(event.target.value)}
					/>
				</label>
				<label>
					{text.packaging}
					<input
						type="number"
						min={0}
						step="any"
						value={packaging}
						onChange={(event) => setPackaging(event.target.value)}
					/>
				</label>
				<label>
					{vi ? "Công suất tối đa (đơn/ngày)" : "Maximum capacity (orders/day)"}
					<input
						type="number"
						min={0}
						step={1}
						value={capacityValue}
						onChange={(event) =>
							setCapacity({ ...capacity, [key]: event.target.value })
						}
					/>
				</label>
				<label>
					{text.profitTarget}
					<input
						type="number"
						min={0}
						step="any"
						value={target}
						onChange={(event) => setTarget(event.target.value)}
					/>
				</label>
			</div>
			<p className="channel-finance-note">
				{vi
					? "Tỷ lệ đơn online, phí nền tảng và đóng gói dùng chung. Nhập công suất cho từng địa điểm."
					: "Online share, platform fee and packaging apply to all sites. Enter capacity for each site."}
			</p>
			<div
				className="channel-finance-flood"
				data-testid="channel-finance-flood"
			>
				<p className="channel-finance-flood-head">
					<strong>
						{vi ? "Kịch bản gián đoạn mưa lũ" : "Flood disruption scenario"}
					</strong>
				</p>
				<div className="channel-finance-flood-controls">
					<label>
						{vi
							? "Ngày gián đoạn/tháng (0–15)"
							: "Disruption days/month (0–15)"}
						<input
							type="number"
							min={0}
							max={15}
							step={1}
							data-testid="channel-flood-days"
							value={floodDaysDraft}
							onChange={(event) => setFloodDaysDraft(event.target.value)}
							onBlur={() =>
								setFloodDaysDraft(String(parseFloodDaysDraft(floodDaysDraft)))
							}
						/>
					</label>
					<label>
						{vi
							? "Biến động đơn/ngày (% từ −50 đến +20)"
							: "Daily order delta (% −50 to +20)"}
						<input
							type="number"
							min={-50}
							max={20}
							step={5}
							data-testid="channel-flood-order-delta"
							value={floodOrderDeltaDraft}
							onChange={(event) => setFloodOrderDeltaDraft(event.target.value)}
							onBlur={() =>
								setFloodOrderDeltaDraft(
									String(parseFloodOrderDeltaDraft(floodOrderDeltaDraft)),
								)
							}
						/>
					</label>
					<button
						type="button"
						data-testid="channel-flood-reset"
						disabled={floodDays === 0 && floodOrderDeltaPct === 0}
						onClick={() => {
							setFloodDaysDraft("0");
							setFloodOrderDeltaDraft("0");
						}}
					>
						{vi ? "Đặt lại 0" : "Reset to 0"}
					</button>
				</div>
				{activeSite?.input && (floodDays > 0 || floodOrderDeltaPct !== 0) ? (
					<p className="channel-finance-note" role="status">
						{vi
							? `Đang áp dụng giả định: ${activeSite.input.days} → ${input?.openDays ?? activeSite.input.days} ngày mở cửa/tháng${floodOrderDeltaPct !== 0 ? ` · đơn/ngày ${floodOrderDeltaPct > 0 ? `+${floodOrderDeltaPct}` : floodOrderDeltaPct}%` : ""} · tiền thuê và định phí tháng giữ nguyên.`
							: `Scenario active: ${activeSite.input.days} → ${input?.openDays ?? activeSite.input.days} open days/month${floodOrderDeltaPct !== 0 ? ` · daily orders ${floodOrderDeltaPct > 0 ? `+${floodOrderDeltaPct}` : floodOrderDeltaPct}%` : ""} · rent and monthly fixed cost unchanged.`}
					</p>
				) : null}
			</div>
			{readout && readout.monthlyOperatingProfit !== null && input ? (
				<dl className="channel-finance-readout" aria-live="polite">
					{[
						[text.revenue, money(readout.monthlyRevenue)],
						[text.platform, money(readout.monthlyPlatformFee)],
						[text.packagingCost, money(readout.monthlyPackagingCost)],
						[
							vi ? "Biên đóng góp/đơn" : "Contribution/order",
							money(readout.avgContribution),
						],
						[text.profit, money(readout.monthlyOperatingProfit)],
						[text.breakEven, number(readout.breakEvenDailyOrders)],
						[text.payback, months(readout.paybackMonths)],
						[
							vi
								? "Định phí tháng đã gồm thuê"
								: "Monthly fixed cost incl. rent",
							money(input.monthlyFixedCost),
						],
					].map(([label, value]) => (
						<div key={label}>
							<dt>{label}</dt>
							<dd>{value}</dd>
						</div>
					))}
				</dl>
			) : null}
			{!readout || inputProblem ? (
				<p className="channel-finance-note" role="status">
					{invalidMessage}
				</p>
			) : null}
			{readout?.ordersExceedCapacity ? (
				<p className="channel-finance-warning" role="alert">
					{vi
						? "Sản lượng giả định vượt công suất tối đa."
						: "Projected orders exceed maximum capacity."}
				</p>
			) : null}
			{readout?.breakEvenExceedsCapacity ? (
				<p className="channel-finance-warning" role="alert">
					{vi
						? "Ngưỡng hòa vốn vượt công suất tối đa."
						: "Break-even exceeds maximum capacity."}
				</p>
			) : null}
			{readout?.monthlyOperatingProfit != null &&
			readout.monthlyOperatingProfit <= 0 &&
			readout.paybackMonths == null ? (
				<p className="channel-finance-note">{text.noPayback}</p>
			) : null}
			{sensitivity ? (
				<div className="channel-finance-sensitivity">
					<h4>{text.sensitivity}</h4>
					<table>
						<thead>
							<tr>
								<th scope="col">{vi ? "Mức thuê" : "Rent scenario"}</th>
								<th scope="col">{vi ? "Thuê/tháng" : "Monthly rent"}</th>
								<th scope="col">
									{vi ? "Định phí/tháng" : "Monthly fixed cost"}
								</th>
								<th scope="col">{text.breakEven}</th>
								<th scope="col">{text.profit}</th>
							</tr>
						</thead>
						<tbody>
							{sensitivity.rows.map((row) => (
								<tr key={row.rentChangePercent}>
									<th scope="row">
										{row.rentChangePercent === 0
											? vi
												? "Cơ sở"
												: "Base"
											: row.rentChangePercent < 0
												? "−20%"
												: "+20%"}
									</th>
									<td>{money(row.monthlyRent)}</td>
									<td>{money(row.monthlyFixedCost)}</td>
									<td>{number(row.breakEvenDailyOrders)}</td>
									<td>{money(row.monthlyOperatingProfit)}</td>
								</tr>
							))}
						</tbody>
					</table>
					<p>
						{text.maxRent} <b>{money(sensitivity.maxRent)}</b>
					</p>
					{sensitivity.maxRent < 0 ? (
						<p className="channel-finance-note">
							{vi
								? "Miễn thuê vẫn chưa đạt mục tiêu."
								: "Even free rent would fall short of the target."}
						</p>
					) : null}
				</div>
			) : readout?.monthlyOperatingProfit != null && !validTarget ? (
				<p className="channel-finance-note" role="status">
					{vi
						? "Nhập mục tiêu lãi tháng từ 0 đ."
						: "Enter a nonnegative monthly profit target."}
				</p>
			) : null}
			{equalBudget && validTarget ? (
				<p className="channel-finance-priority" aria-live="polite">
					{leaders.length > 0
						? vi
							? `Ưu tiên khảo sát ${leaders.map(({ site }) => site.label).join(" · ")}. Lãi vận hành cao nhất trong các điểm đạt mục tiêu và đủ công suất (${money(best)}/tháng).`
							: `Survey priority for ${leaders.map(({ site }) => site.label).join(" · ")}. Highest operating profit among sites meeting the target within capacity (${money(best)}/month).`
						: vi
							? "Chưa có điểm nào đạt mục tiêu lãi và công suất theo kịch bản."
							: "No site meets both the profit and capacity conditions in this scenario."}
				</p>
			) : !equalBudget && sites.length > 1 ? (
				<p className="channel-finance-note">
					{vi
						? "Để so sánh địa điểm, nhập đủ giả định với cùng vốn đầu tư và số ngày mở cửa."
						: "To compare sites, complete inputs with equal fit-out investment and open days."}
				</p>
			) : null}
			<div className="channel-finance-save">
				<label>
					{vi ? "Tên kịch bản" : "Scenario name"}
					<input
						maxLength={60}
						value={scenarioName}
						onChange={(event) => setScenarioName(event.target.value)}
					/>
				</label>
				<button
					type="button"
					disabled={readout?.monthlyOperatingProfit == null}
					onClick={save}
				>
					{text.save}
				</button>
			</div>
			{(!consent || failedSaveKey === key) && saved.length > 0 ? (
				<p className="channel-finance-note" role="status">
					{vi
						? "Kịch bản chỉ giữ trong phiên đang mở."
						: "Scenarios are retained in the current session only."}
				</p>
			) : null}
			{saved.length > 0 ? (
				<div className="channel-finance-compare">
					<h4>{text.compare}</h4>
					<table>
						<thead>
							<tr>
								<th scope="col">{vi ? "Kịch bản" : "Scenario"}</th>
								<th scope="col">{text.share}</th>
								<th scope="col">{vi ? "Đơn/ngày" : "Orders/day"}</th>
								<th scope="col">{text.platform}</th>
								<th scope="col">{text.packagingCost}</th>
								<th scope="col">{text.breakEven}</th>
								<th scope="col">{text.profit}</th>
							</tr>
						</thead>
						<tbody>
							{saved.map(({ name, input: snapshot }, index) => {
								const result = channelFinanceReadout(snapshot);
								return (
									<tr key={index === 0 ? "first" : "second"}>
										<th scope="row">
											{name
												? `${name} · ${text[snapshot.channel]}`
												: text[snapshot.channel]}
										</th>
										<td>{number((result.onlineShare ?? 0) * 100)}%</td>
										<td>{number(snapshot.dailyOrders)}</td>
										<td>{money(result.monthlyPlatformFee)}</td>
										<td>{money(result.monthlyPackagingCost)}</td>
										<td>{number(result.breakEvenDailyOrders)}</td>
										<td>{money(result.monthlyOperatingProfit)}</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			) : null}
		</section>
	);
}
