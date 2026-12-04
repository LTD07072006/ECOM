"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import {
	blendedTariff,
	DEFAULT_TOU_SHARES,
	EVN_PRODUCTION_TARIFF,
	PILLAR_TWO,
	REGIONAL_MIN_WAGE,
	type Voltage,
	type WageRegion,
} from "./reference-costs";
import { estimateTco, incentiveSchedule } from "./tco";
import styles from "./tco-model.module.css";

const PRESETS = {
	standard: {
		vi: "Thuế suất phổ thông 20%",
		en: "Standard 20%",
		schedule: null,
	},
	special: {
		vi: "10% trong 15 năm, miễn 4 năm, giảm 50% 9 năm",
		en: "10% for 15 yrs, 4 yrs exempt, 9 yrs at 50%",
		schedule: {
			preferentialRate: 0.1,
			preferentialYears: 15,
			exemptYears: 4,
			halfYears: 9,
		},
	},
	encouraged: {
		vi: "17% trong 10 năm, miễn 2 năm, giảm 50% 4 năm",
		en: "17% for 10 yrs, 2 yrs exempt, 4 yrs at 50%",
		schedule: {
			preferentialRate: 0.17,
			preferentialYears: 10,
			exemptYears: 2,
			halfYears: 4,
		},
	},
} as const;
type Preset = keyof typeof PRESETS;

const copy = {
	vi: {
		title: "Mô hình TCO và dòng tiền 10–15 năm",
		lede: "Dòng tiền chiết khấu cho một dự án nhà máy. Số liệu tham chiếu lấy theo văn bản pháp luật; các giả định khác do bạn nhập.",
		horizon: "Số năm",
		discount: "Lãi suất chiết khấu (%/năm)",
		region: "Vùng lương tối thiểu",
		wageMultiple: "Lương bình quân / lương tối thiểu",
		voltage: "Cấp điện áp",
		upfront: "Vốn đầu tư ban đầu (tỷ VND)",
		area: "Diện tích thuê (m²)",
		rent: "Giá thuê (VND/m²/năm)",
		workers: "Số lao động",
		mwh: "Điện tiêu thụ (MWh/năm)",
		revenue: "Doanh thu năm 1 (tỷ VND)",
		growth: "Tăng trưởng doanh thu (%/năm)",
		variable: "Chi phí biến đổi (% doanh thu)",
		containers: "Số container/năm",
		km: "Quãng đường tới cảng (km, một chiều)",
		costKm: "Cước vận tải (VND/km/container)",
		incentive: "Ưu đãi thuế TNDN",
		pillar: "Tập đoàn có doanh thu hợp nhất ≥ 750 triệu EUR (chịu QDMTT 15%)",
		npv: "NPV",
		irr: "IRR",
		payback: "Hoàn vốn",
		dpayback: "Hoàn vốn có chiết khấu",
		years: "năm",
		never: "Không hoàn vốn trong kỳ",
		incentiveGross: "Giá trị ưu đãi thuế (danh nghĩa)",
		topUp: "Thuế bổ sung QDMTT",
		incentiveNet: "Giá trị ưu đãi còn lại",
		invalid: "Giả định chưa hợp lệ.",
		freightAuto: "Lấy từ tuyến đường thực tới cảng/ICD gần nhất",
		sources: "Nguồn tham chiếu",
		assumption:
			"Giả định (không có nguồn chính thức): cước vận tải, cơ cấu giờ dùng điện, tăng trưởng, chi phí biến đổi. Chưa tính giá trị cuối kỳ và Quỹ hỗ trợ đầu tư.",
		table: "Dòng tiền theo năm (tỷ VND)",
		bnUnit: "tỷ VND",
		cols: ["Năm", "Doanh thu", "EBITDA", "Thuế TNDN", "QDMTT", "Dòng tiền"],
	},
	en: {
		title: "10–15 year TCO and cash-flow model",
		lede: "Discounted cash flow for a factory project. Reference values follow the cited legal texts; other inputs are your assumptions.",
		horizon: "Years",
		discount: "Discount rate (%/yr)",
		region: "Minimum-wage region",
		wageMultiple: "Average wage / minimum wage",
		voltage: "Supply voltage",
		upfront: "Upfront capex (VND bn)",
		area: "Leased area (m²)",
		rent: "Rent (VND/m²/yr)",
		workers: "Workers",
		mwh: "Electricity use (MWh/yr)",
		revenue: "Year-1 revenue (VND bn)",
		growth: "Revenue growth (%/yr)",
		variable: "Variable cost (% of revenue)",
		containers: "Containers per year",
		km: "Distance to port (km, one way)",
		costKm: "Haulage (VND/km/container)",
		incentive: "CIT incentive",
		pillar: "Group consolidated revenue ≥ EUR 750m (15% QDMTT applies)",
		npv: "NPV",
		irr: "IRR",
		payback: "Payback",
		dpayback: "Discounted payback",
		years: "yrs",
		never: "Not recovered within horizon",
		incentiveGross: "CIT incentive (nominal)",
		topUp: "QDMTT top-up",
		incentiveNet: "Incentive retained",
		invalid: "Assumptions are not valid.",
		freightAuto: "Taken from the road route to the nearest port/ICD",
		sources: "Reference sources",
		assumption:
			"Assumptions (no official source): haulage rate, time-of-use mix, growth, variable cost. Terminal value and the Investment Support Fund are not modelled.",
		table: "Annual cash flow (VND bn)",
		bnUnit: "VND bn",
		cols: ["Year", "Revenue", "EBITDA", "CIT", "QDMTT", "Cash flow"],
	},
} as const;

const BN = 1e9;

export function TcoModelPanel({
	origin,
}: {
	origin?: { lat: number; lng: number };
}) {
	const locale = useLocale();
	const t = copy[locale];
	const [v, setV] = useState({
		horizon: 15,
		discount: 10,
		region: "I" as WageRegion,
		wageMultiple: 1.6,
		voltage: "1-35kV" as Voltage,
		upfront: 100,
		area: 20000,
		rent: 1_500_000,
		workers: 300,
		mwh: 4000,
		revenue: 400,
		growth: 5,
		variable: 60,
		containers: 800,
		km: 60,
		costKm: 30_000,
		preset: "special" as Preset,
		pillar: false,
	});
	const [freightSource, setFreightSource] = useState<string | null>(null);

	const lat = origin?.lat;
	const lng = origin?.lng;
	useEffect(() => {
		if (lat === undefined || lng === undefined) return;
		const controller = new AbortController();
		const q = new URLSearchParams({
			lat: String(lat),
			lng: String(lng),
			costing: "truck",
		});
		fetch(`/api/map/freight-times?${q}`, { signal: controller.signal })
			.then((r) => (r.ok ? r.json() : null))
			.then((b) => {
				const port = (b?.data?.rows ?? []).find(
					(r: { kind: string; km: number | null }) =>
						(r.kind === "seaport" || r.kind === "icd") && r.km !== null,
				);
				if (port) {
					setV((prev) => ({ ...prev, km: Math.round(port.km) }));
					setFreightSource(
						`${port.name} (${b.data.mode === "network" ? "Valhalla" : "mô phỏng"})`,
					);
				}
			})
			.catch(() => {});
		return () => controller.abort();
	}, [lat, lng]);

	const result = useMemo(() => {
		const preset = PRESETS[v.preset];
		return estimateTco({
			horizonYears: v.horizon,
			startYear: new Date().getFullYear() + 1,
			discountRate: v.discount / 100,
			upfront: v.upfront * BN,
			depreciationYears: 10,
			areaM2: v.area,
			rentPerM2Year: v.rent,
			rentEscalation: 0.03,
			workers: v.workers,
			monthlyWage: REGIONAL_MIN_WAGE.values[v.region] * v.wageMultiple,
			wageGrowth: 0.06,
			annualMWh: v.mwh,
			tariffPerKWh: blendedTariff(v.voltage, DEFAULT_TOU_SHARES) ?? 0,
			tariffGrowth: 0.03,
			revenueYear1: v.revenue * BN,
			revenueGrowth: v.growth / 100,
			variableCostShare: v.variable / 100,
			containersPerYear: v.containers,
			freightKmOneWay: v.km,
			freightCostPerKm: v.costKm,
			citRates: preset.schedule
				? incentiveSchedule(v.horizon, preset.schedule)
				: [],
			landExemptYears: 0,
			pillarTwoInScope: v.pillar,
		});
	}, [v]);

	const tag = locale === "vi" ? "vi-VN" : "en-US";
	const bn = (x: number) =>
		new Intl.NumberFormat(tag, { maximumFractionDigits: 1 }).format(x / BN);
	const pct = (x: number | null) =>
		x === null
			? "—"
			: `${new Intl.NumberFormat(tag, { maximumFractionDigits: 1 }).format(x * 100)}%`;
	const yrs = (x: number | null) =>
		x === null
			? t.never
			: `${new Intl.NumberFormat(tag, { maximumFractionDigits: 1 }).format(x)} ${t.years}`;

	const num = (
		key: keyof typeof v,
		label: string,
		step = 1,
		min = 0,
		max?: number,
	) => (
		<label key={key} className={styles.field}>
			{label}
			<input
				type="number"
				min={min}
				max={max}
				step={step}
				value={v[key] as number}
				onChange={(e) => setV({ ...v, [key]: Number(e.target.value) })}
			/>
		</label>
	);

	return (
		<section aria-labelledby="tco-title" className={styles.panel}>
			<header className={styles.header}>
				<h2 id="tco-title">{t.title}</h2>
				<p>{t.lede}</p>
			</header>
			<div className={`${styles.inputs} tco-inputs`}>
				{num("horizon", t.horizon, 1, 10, 15)}
				{num("discount", t.discount, 0.5, 0, 30)}
				<label className={styles.field}>
					{t.region}
					<select
						value={v.region}
						onChange={(e) =>
							setV({ ...v, region: e.target.value as WageRegion })
						}
					>
						{(["I", "II", "III", "IV"] as WageRegion[]).map((r) => (
							<option key={r} value={r}>
								{r} —{" "}
								{new Intl.NumberFormat(tag).format(REGIONAL_MIN_WAGE.values[r])}{" "}
								VND
							</option>
						))}
					</select>
				</label>
				{num("wageMultiple", t.wageMultiple, 0.1, 1, 10)}
				<label className={styles.field}>
					{t.voltage}
					<select
						value={v.voltage}
						onChange={(e) => setV({ ...v, voltage: e.target.value as Voltage })}
					>
						{(Object.keys(EVN_PRODUCTION_TARIFF.values) as Voltage[]).map(
							(k) => (
								<option key={k} value={k}>
									{k} — {Math.round(blendedTariff(k) ?? 0)} VND/kWh
								</option>
							),
						)}
					</select>
				</label>
				{num("upfront", t.upfront, 1)}
				{num("area", t.area, 100)}
				{num("rent", t.rent, 10000)}
				{num("workers", t.workers, 1)}
				{num("mwh", t.mwh, 100)}
				{num("revenue", t.revenue, 1)}
				{num("growth", t.growth, 0.5, -20, 50)}
				{num("variable", t.variable, 1, 0, 99)}
				{num("containers", t.containers, 10)}
				<label className={styles.field}>
					{t.km}
					<input
						type="number"
						min={0}
						value={v.km}
						onChange={(e) => {
							setFreightSource(null);
							setV({ ...v, km: Number(e.target.value) });
						}}
					/>
					{freightSource && (
						<small className={styles.fieldNote}>
							{t.freightAuto}: {freightSource}
						</small>
					)}
				</label>
				{num("costKm", t.costKm, 1000)}
				<label className={`${styles.field} ${styles.fieldFull}`}>
					{t.incentive}
					<select
						value={v.preset}
						onChange={(e) => setV({ ...v, preset: e.target.value as Preset })}
					>
						{(Object.keys(PRESETS) as Preset[]).map((p) => (
							<option key={p} value={p}>
								{PRESETS[p][locale]}
							</option>
						))}
					</select>
				</label>
				<label className={styles.checkbox}>
					<input
						type="checkbox"
						checked={v.pillar}
						onChange={(e) => setV({ ...v, pillar: e.target.checked })}
					/>{" "}
					{t.pillar}
				</label>
			</div>

			{!result ? (
				<p role="alert">{t.invalid}</p>
			) : (
				<>
					<dl className={`${styles.kpis} tco-kpis`}>
						<div className={styles.kpi}>
							<dt>{t.npv}</dt>
							<dd>
								{bn(result.npv)} {t.bnUnit}
							</dd>
						</div>
						<div className={styles.kpi}>
							<dt>{t.irr}</dt>
							<dd>{pct(result.irr)}</dd>
						</div>
						<div className={styles.kpi}>
							<dt>{t.payback}</dt>
							<dd>{yrs(result.payback)}</dd>
						</div>
						<div className={styles.kpi}>
							<dt>{t.dpayback}</dt>
							<dd>{yrs(result.discountedPayback)}</dd>
						</div>
						<div className={styles.kpi}>
							<dt>{t.incentiveGross}</dt>
							<dd>
								{bn(result.totals.incentiveGross)} {t.bnUnit}
							</dd>
						</div>
						<div className={styles.kpi}>
							<dt>{t.topUp}</dt>
							<dd>
								{bn(result.totals.topUp)} {t.bnUnit}
							</dd>
						</div>
						<div className={styles.kpi}>
							<dt>{t.incentiveNet}</dt>
							<dd>
								{bn(result.totals.incentiveNet)} {t.bnUnit}
							</dd>
						</div>
					</dl>
					<div className={styles.tableWrap}>
						<table className={styles.table}>
							<caption>{t.table}</caption>
							<thead>
								<tr>
									{t.cols.map((c) => (
										<th key={c} scope="col">
											{c}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{result.rows.map((r) => (
									<tr key={r.year}>
										<th scope="row">
											{r.year} ({r.calendarYear})
										</th>
										<td>{bn(r.revenue)}</td>
										<td>{bn(r.ebitda)}</td>
										<td>{bn(r.cit)}</td>
										<td>{bn(r.topUp)}</td>
										<td>{bn(r.cashFlow)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</>
			)}
			<details className={styles.sources}>
				<summary>{t.sources}</summary>
				<ul>
					<li>
						{locale === "vi"
							? REGIONAL_MIN_WAGE.sourceVi
							: REGIONAL_MIN_WAGE.sourceEn}{" "}
						({REGIONAL_MIN_WAGE.effectiveFrom})
					</li>
					<li>
						{locale === "vi"
							? EVN_PRODUCTION_TARIFF.sourceVi
							: EVN_PRODUCTION_TARIFF.sourceEn}{" "}
						({EVN_PRODUCTION_TARIFF.effectiveFrom})
					</li>
					<li>{locale === "vi" ? PILLAR_TWO.sourceVi : PILLAR_TWO.sourceEn}</li>
					<li>
						{locale === "vi"
							? "Đóng góp bảo hiểm của người sử dụng lao động 21,5% (BHXH 17,5%, BHYT 3%, BHTN 1%)"
							: "Employer contributions 21.5% (social 17.5%, health 3%, unemployment 1%)"}
					</li>
				</ul>
				<p>{t.assumption}</p>
			</details>
		</section>
	);
}
