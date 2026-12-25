"use client";

import { memo, useMemo, useState } from "react";
import "../../app/styles/hue-score.css";
import { useLocale } from "../../lib/i18n/provider";
import {
	type CoffeeBlocker,
	type CoffeeConfidence,
	type CoffeeCriterionKey,
	type CoffeeRow,
	type CoffeeWeights,
	coffeeAssessment,
	coffeeCriteria,
	coffeeDefaultWeights,
	coffeeWeightsTotal,
	validCoffeeWeights,
} from "./coffee-score";
import type { Data, Selection } from "./model";
import { formatWardNumber } from "./wards";
import { featureProperties } from "./workspace-data";

const COPY = {
	vi: {
		heading: "Đánh giá vị trí kinh doanh · quán cà phê",
		lede: "Chấm điểm từng phường, xã cho một quán cà phê mới từ sáu tiêu chí công khai. Điểm chỉ so sánh mức phù hợp tương đối theo dữ liệu đã công bố, không phải dự báo doanh thu.",
		weightsLegend: "Trọng số sáu tiêu chí, tổng phải bằng 100%",
		reset: "Khôi phục mặc định",
		total: (sum: string) => `Tổng trọng số: ${sum}%`,
		gateLive: "Chênh lệch so với 100% phải bằng 0 thì mới xếp hạng.",
		gateBlocked: (sum: string) =>
			`Tổng trọng số đang là ${sum}%. Điều chỉnh để tổng bằng đúng 100% rồi xem xếp hạng; hệ thống không tự chuẩn hóa thay bạn.`,
		coverage: (ranked: number, total: number, cafes: string, pois: string) =>
			`Xếp hạng được ${ranked}/${total} địa bàn · mẫu ${cafes} quán cà phê và ${pois} POI`,
		summary: "Bảng xếp hạng theo trọng số đang đặt",
		summaryHint:
			"Hạng, điểm và độ tin cậy tính lại mỗi khi đổi trọng số. Bấm tên địa bàn để xem phần đóng góp và định vị trên bản đồ.",
		rank: "Hạng",
		name: "Địa bàn",
		score: "Điểm",
		confidence: "Độ tin cậy",
		cafes: "Quán cà phê trong mẫu",
		sample: "POI mẫu",
		unrankable: "Chưa đủ dữ liệu để xếp hạng",
		reason: "Lý do",
		unrankableHint:
			"Các địa bàn dưới đây không được chấm điểm. Thiếu dữ liệu không phải giá trị 0 và không phải bằng chứng vắng cạnh tranh.",
		empty:
			"Chưa có địa bàn nào đủ sáu tiêu chí để xếp hạng. Thử bật lớp điểm và lớp đường.",
		contributions: (name: string) => `Đóng góp điểm của ${name}`,
		contributionsHint:
			"Điểm chung bằng tổng điểm thành phần nhân trọng số tương ứng.",
		criterion: "Tiêu chí",
		direction: "Chiều",
		positive: "Cao hơn tốt hơn",
		negative: "Thấp hơn tốt hơn",
		weight: "Trọng số",
		value: "Giá trị đo",
		component: "Điểm thành phần",
		points: "Điểm đóng góp",
		totalRow: "Tổng",
		confidenceValue: {
			high: "Cao",
			medium: "Trung bình",
			insufficient: "Chưa đủ dữ liệu",
		} satisfies Record<CoffeeConfidence, string>,
		blockers: {
			"missing-density": "Thiếu dân số hoặc diện tích hồ sơ.",
			"missing-points": "Lớp điểm chưa tải nên không có số liệu cạnh tranh.",
			"zero-competition": "Chưa ghi nhận quán cà phê nào trong mẫu.",
			"missing-roads": "Thiếu chiều dài đường đã cắt theo địa bàn.",
		} satisfies Record<CoffeeBlocker, string>,
		limits:
			"318 quán cà phê và 2.935 POI là ảnh chụp OSM 03/12/2026. Có 1.181 điểm không tên và hai xã chưa có điểm nào, nên số đếm là mức ghi nhận của mẫu, không phải mức hiện có ngoài thực tế.",
		noRevenue:
			"Điểm không phải dự báo doanh thu, lợi nhuận, chi phí thuê hay khả năng tồn tại của quán.",
		methodology: "Nguồn, cách tính và giới hạn",
		method: [
			[
				"Nguồn và kỳ dữ liệu",
				"Dân số và diện tích theo hồ sơ sắp xếp 2025; POI và đường theo ảnh chụp HOT/OpenStreetMap 03/12/2026; địa giới theo OCHA COD-AB hiệu lực 18/02/2026; mã phường theo danh mục hành chính 2025.",
			],
			[
				"Chuẩn hóa",
				"Mỗi tiêu chí đưa về thang 0–100 bằng min–max trên các địa bàn xếp hạng được, áp dụng đúng chiều tác động.",
			],
			[
				"Chiều tác động",
				"Mật độ dân số, tiếp cận trường học, tiếp cận giao thông, địa điểm du lịch và dịch vụ bổ trợ cao hơn thì tốt hơn. Mức cạnh tranh thấp hơn thì tốt hơn.",
			],
			[
				"Cùng một giá trị",
				"Nếu mọi địa bàn có cùng một giá trị, tiêu chí đó nhận điểm giữa 50 thay vì tự tạo ra người đứng đầu.",
			],
			[
				"Xử lý ngoại lệ",
				"Không cắt và không winsorize. Giá trị nhỏ nhất và lớn nhất quan sát được đặt hai đầu thang, nên một đơn vị cực đoan làm phẳng phần còn lại. Đây là giới hạn được nêu, không phải lỗi được sửa.",
			],
			[
				"Xếp hạng bằng điểm",
				"Điểm bằng nhau sau khi làm tròn hai chữ số thập phân dùng chung một hạng và hạng kế tiếp bỏ trống, theo kiểu 1, 1, 3.",
			],
			[
				"Cạnh tranh và dữ liệu thiếu",
				"Địa bàn chưa ghi nhận quán cà phê nào không nhận điểm tối đa. Mẫu OSM thưa nên số 0 không phân biệt được với việc chưa thu thập; địa bàn đó bị đánh dấu chưa đủ dữ liệu để xếp hạng. Thiếu tiêu chí quan trọng cũng xếp vào nhóm này.",
			],
			[
				"Độ tin cậy",
				"Cao khi địa bàn có từ 20 POI trong mẫu; trung bình khi ít hơn; chưa đủ dữ liệu khi thiếu tiêu chí.",
			],
			[
				"Tính lặp lại",
				"Cùng dữ liệu và cùng trọng số luôn cho cùng điểm, cùng hạng và cùng thứ tự.",
			],
		] as readonly (readonly [string, string])[],
	},
	en: {
		heading: "Business location score · coffee shop",
		lede: "Scores each ward and commune for a new coffee shop from six published criteria. The score compares relative suitability from published data; it is not a revenue forecast.",
		weightsLegend: "Six criterion weights, totals must equal 100%",
		reset: "Restore defaults",
		total: (sum: string) => `Weight total: ${sum}%`,
		gateLive: "The difference from 100% must be zero before ranking runs.",
		gateBlocked: (sum: string) =>
			`Weights currently total ${sum}%. Adjust them to exactly 100% to see the ranking; nothing is rescaled for you.`,
		coverage: (ranked: number, total: number, cafes: string, pois: string) =>
			`${ranked}/${total} units ranked · sample of ${cafes} cafés and ${pois} POIs`,
		summary: "Ranking for the current weights",
		summaryHint:
			"Rank, score and confidence recompute on every weight change. Select a unit name to see its contributions and locate it on the map.",
		rank: "Rank",
		name: "Unit",
		score: "Score",
		confidence: "Confidence",
		cafes: "Cafés in sample",
		sample: "POI sample",
		unrankable: "Not enough data to rank",
		reason: "Reason",
		unrankableHint:
			"These units are not scored. Missing data is not a measured zero and is not evidence of absent competition.",
		empty:
			"No unit carries all six criteria yet. Try enabling the point and road layers.",
		contributions: (name: string) => `Score contributions for ${name}`,
		contributionsHint:
			"The total is the sum of each component score times its weight.",
		criterion: "Criterion",
		direction: "Direction",
		positive: "Higher is better",
		negative: "Lower is better",
		weight: "Weight",
		value: "Measured value",
		component: "Component score",
		points: "Contributed points",
		totalRow: "Total",
		confidenceValue: {
			high: "High",
			medium: "Medium",
			insufficient: "Not enough data",
		} satisfies Record<CoffeeConfidence, string>,
		blockers: {
			"missing-density": "Recorded population or area is missing.",
			"missing-points":
				"The point layer has not loaded, so competition is unavailable.",
			"zero-competition": "No café is recorded in the sample for this unit.",
			"missing-roads": "Clipped road length for this unit is missing.",
		} satisfies Record<CoffeeBlocker, string>,
		limits:
			"318 cafés and 2,935 POIs come from the OSM snapshot of 03/12/2026. 1,181 points have no name and two communes have none at all, so these counts describe the sample, not what exists on the ground.",
		noRevenue:
			"The score is not a forecast of revenue, profit, rent or survival.",
		methodology: "Sources, arithmetic and limits",
		method: [
			[
				"Sources and periods",
				"Population and area from the 2025 administrative arrangement records; POIs and roads from the HOT/OpenStreetMap snapshot of 03/12/2026; boundaries from OCHA COD-AB effective 18/02/2026; ward codes from the 2025 administrative catalogue.",
			],
			[
				"Normalisation",
				"Each criterion is mapped to 0–100 with min–max across the units that can be ranked, following its direction.",
			],
			[
				"Direction",
				"Population density, school access, transport access, tourism places and supporting services reward higher values. Competition rewards lower values.",
			],
			[
				"Identical values",
				"When every ranked unit shares one value, that criterion scores the midpoint 50 instead of inventing a leader.",
			],
			[
				"Outlier treatment",
				"No trimming and no winsorising. The observed minimum and maximum set the ends of the scale, so one extreme unit flattens the rest. This is a stated limitation, not a corrected error.",
			],
			[
				"Ties",
				"Scores equal after rounding to two decimals share a rank and the next rank is skipped, as in 1, 1, 3.",
			],
			[
				"Competition and missing data",
				"A unit with no recorded café does not receive full marks. The OSM sample is sparse, so a zero cannot be told apart from an unrecorded area; that unit is flagged unrankable. A missing critical criterion is treated the same way.",
			],
			[
				"Confidence",
				"High when the unit has at least 20 POIs in the sample, medium below that, not enough data when a criterion is missing.",
			],
			[
				"Reproducibility",
				"The same data and the same weights always produce the same scores, ranks and order.",
			],
		] as readonly (readonly [string, string])[],
	},
} as const;

export type CoffeeScoreProps = {
	data: Data;
	onSelect: (selection: Selection) => void;
};

/** Locale number without trailing noise: integers stay integer, else 2 decimals. */
function weightText(value: number, locale: "vi" | "en"): string {
	return formatWardNumber(value, Number.isInteger(value) ? 0 : 2, locale);
}

export const CoffeeScore = memo(function CoffeeScore({
	data,
	onSelect,
}: CoffeeScoreProps) {
	const locale = useLocale();
	const copy = COPY[locale];
	const [weights, setWeights] = useState<CoffeeWeights>(coffeeDefaultWeights);
	const [openCode, setOpenCode] = useState<string | null>(null);

	const assessment = useMemo(
		() => coffeeAssessment(data, weights),
		[data, weights],
	);
	const total = coffeeWeightsTotal(weights);
	const valid = validCoffeeWeights(weights);
	const open =
		assessment.status === "ok"
			? (assessment.wards.find((ward) => ward.code === openCode) ?? null)
			: null;

	const pick = (code: string) => {
		setOpenCode(code === openCode ? null : code);
		const feature = data.wards?.features.find((entry) => {
			const props = featureProperties(entry);
			return (props.code || props.id) === code;
		});
		if (feature) onSelect({ dataset: "wards", feature });
	};
	const setWeight = (key: CoffeeCriterionKey, raw: string) => {
		const value = Number(raw);
		setWeights((current) => ({
			...current,
			[key]: Number.isFinite(value) ? value : 0,
		}));
	};

	return (
		<section className="hue-score" aria-labelledby="hue-coffee-heading">
			<header className="hue-score-head">
				<h2 id="hue-coffee-heading">{copy.heading}</h2>
				<p className="hue-hint">{copy.lede}</p>
			</header>

			<fieldset className="hue-score-weights">
				<legend>{copy.weightsLegend}</legend>
				{coffeeCriteria.map((criterion) => (
					<label
						key={criterion.key}
						className="hue-score-weight"
						htmlFor={`hue-coffee-weight-${criterion.key}`}
					>
						<span className="hue-score-weight-name">
							{criterion.label[locale]}
						</span>
						<span className="hue-score-weight-input">
							<input
								id={`hue-coffee-weight-${criterion.key}`}
								type="number"
								inputMode="numeric"
								min={0}
								max={100}
								step={1}
								value={weights[criterion.key]}
								aria-describedby={`hue-coffee-weight-note-${criterion.key}`}
								onChange={(event) =>
									setWeight(criterion.key, event.target.value)
								}
							/>
							<span aria-hidden="true">%</span>
						</span>
						<span
							id={`hue-coffee-weight-note-${criterion.key}`}
							className="hue-score-weight-hint"
						>
							{criterion.method[locale]} {criterion.unit[locale]}
						</span>
					</label>
				))}
				<div className="hue-score-weight-foot">
					<p
						className="hue-score-sum"
						data-valid={valid ? "true" : "false"}
						role="status"
						aria-live="polite"
					>
						{copy.total(weightText(total, locale))}
						{valid ? "" : ` · ${copy.gateLive}`}
					</p>
					<button
						type="button"
						onClick={() => setWeights(coffeeDefaultWeights)}
					>
						{copy.reset}
					</button>
				</div>
			</fieldset>

			{assessment.status === "invalid-weights" ? (
				<p className="hue-score-gate" role="alert">
					{copy.gateBlocked(weightText(assessment.total, locale))}
				</p>
			) : (
				<>
					<p className="hue-score-coverage">
						{copy.coverage(
							assessment.coverage.ranked,
							assessment.coverage.wards,
							formatWardNumber(assessment.coverage.cafes, 0, locale),
							formatWardNumber(assessment.coverage.pois, 0, locale),
						)}
					</p>

					<section
						className="hue-score-board"
						aria-labelledby="hue-coffee-board-heading"
					>
						<h3 id="hue-coffee-board-heading">{copy.summary}</h3>
						<p className="hue-hint">{copy.summaryHint}</p>
						{assessment.ranked.length ? (
							<div className="hue-score-tablewrap">
								<table className="hue-score-table">
									<caption className="hue-visually-hidden">
										{copy.summary}
									</caption>
									<thead>
										<tr>
											<th scope="col">{copy.rank}</th>
											<th scope="col">{copy.name}</th>
											<th scope="col">{copy.score}</th>
											<th scope="col">{copy.confidence}</th>
											<th scope="col">{copy.cafes}</th>
											<th scope="col">{copy.sample}</th>
										</tr>
									</thead>
									<tbody>
										{assessment.ranked.map((ward) => (
											<tr
												key={ward.code}
												className={
													ward.code === openCode ? "is-open" : undefined
												}
											>
												<td className="hue-score-num">{ward.rank}</td>
												<td>
													<button
														type="button"
														className="hue-score-pick"
														aria-expanded={ward.code === openCode}
														aria-controls="hue-coffee-contributions"
														onClick={() => pick(ward.code)}
													>
														{ward.name}
													</button>
												</td>
												<td className="hue-score-num">
													{formatWardNumber(ward.score, 2, locale)}
												</td>
												<td>{copy.confidenceValue[ward.confidence]}</td>
												<td className="hue-score-num">{ward.counts.cafes}</td>
												<td className="hue-score-num">{ward.poiCount}</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						) : (
							<p className="hue-hint">{copy.empty}</p>
						)}
					</section>

					{open ? (
						<section
							id="hue-coffee-contributions"
							className="hue-score-board"
							aria-labelledby="hue-coffee-contributions-heading"
						>
							<h3 id="hue-coffee-contributions-heading">
								{copy.contributions(open.name)}
							</h3>
							<p className="hue-hint">{copy.contributionsHint}</p>
							<div className="hue-score-tablewrap">
								<table className="hue-score-table">
									<caption className="hue-visually-hidden">
										{copy.contributions(open.name)}
									</caption>
									<thead>
										<tr>
											<th scope="col">{copy.criterion}</th>
											<th scope="col">{copy.direction}</th>
											<th scope="col">{copy.value}</th>
											<th scope="col">{copy.weight}</th>
											<th scope="col">{copy.component}</th>
											<th scope="col">{copy.points}</th>
										</tr>
									</thead>
									<tbody>
										{coffeeCriteria.map((criterion, index) => {
											const entry = open.contributions[index];
											return (
												<tr key={criterion.key}>
													<th scope="row">{criterion.label[locale]}</th>
													<td>
														{criterion.direction === "negative"
															? copy.negative
															: copy.positive}
													</td>
													<td className="hue-score-num">
														{formatWardNumber(entry?.value ?? null, 2, locale)}{" "}
														<span className="hue-score-unit">
															{criterion.unit[locale]}
														</span>
													</td>
													<td className="hue-score-num">
														{weightText(entry?.weight ?? 0, locale)}%
													</td>
													<td className="hue-score-num">
														{formatWardNumber(
															entry?.component ?? null,
															1,
															locale,
														)}
													</td>
													<td className="hue-score-num">
														{formatWardNumber(entry?.points ?? null, 2, locale)}
													</td>
												</tr>
											);
										})}
										<tr className="hue-score-total">
											<th scope="row">{copy.totalRow}</th>
											<td />
											<td />
											<td className="hue-score-num">
												{weightText(total, locale)}%
											</td>
											<td />
											<td className="hue-score-num">
												{formatWardNumber(open.score, 2, locale)}
											</td>
										</tr>
									</tbody>
								</table>
							</div>
						</section>
					) : null}

					{assessment.unrankable.length ? (
						<section
							className="hue-score-board"
							aria-labelledby="hue-coffee-unrankable-heading"
						>
							<h3 id="hue-coffee-unrankable-heading">{copy.unrankable}</h3>
							<p className="hue-hint">{copy.unrankableHint}</p>
							<div className="hue-score-tablewrap">
								<table className="hue-score-table">
									<caption className="hue-visually-hidden">
										{copy.unrankable}
									</caption>
									<thead>
										<tr>
											<th scope="col">{copy.name}</th>
											<th scope="col">{copy.reason}</th>
											<th scope="col">{copy.sample}</th>
										</tr>
									</thead>
									<tbody>
										{assessment.unrankable.map((ward) => (
											<tr key={ward.code}>
												<td>{ward.name}</td>
												<td>
													{ward.blockers
														.map((blocker) => copy.blockers[blocker])
														.join(" ")}
												</td>
												<td className="hue-score-num">{ward.poiCount}</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</section>
					) : null}

					<p className="hue-score-limits">{copy.limits}</p>
					<p className="hue-score-limits">{copy.noRevenue}</p>

					<details className="hue-score-method">
						<summary>{copy.methodology}</summary>
						<dl>
							{copy.method.map(([term, text]) => (
								<div key={term}>
									<dt>{term}</dt>
									<dd>{text}</dd>
								</div>
							))}
						</dl>
					</details>
				</>
			)}
		</section>
	);
});

export type { CoffeeRow };
