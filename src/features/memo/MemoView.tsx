import type { MemoCandidate, MemoPayload } from "./build";

const vnd = (x: number) =>
	new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(x / 1e9);
const pct = (x: number | null) =>
	x === null ? "—" : `${(x * 100).toFixed(1).replace(".", ",")}%`;
const num = (x: number) =>
	new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(x);
const COLORS = [
	"#8b2e16",
	"#1f5f8b",
	"#2f6b3a",
	"#7a4f9a",
	"#b8860b",
	"#455a64",
	"#ad1457",
	"#00695c",
];
const SECTOR: Record<string, string> = {
	retail: "Bán lẻ",
	manufacturing: "Sản xuất",
	logistics: "Logistics",
	enterprise: "Doanh nghiệp / văn phòng",
};
const VERDICT: Record<string, string> = {
	no_data: "Không có dữ liệu",
	partial_data: "Thiếu dữ liệu một phần",
	low: "Thấp",
	medium: "Trung bình",
	high: "Cao",
};

/** Static SVG map of candidates and their 30-minute catchments (no basemap tiles needed). */
function CatchmentMap({ candidates }: { candidates: MemoCandidate[] }) {
	const pts = candidates.flatMap((c) => [
		[c.lng, c.lat],
		...(c.isochrone.bands.find((b) => b.minutes === 30)?.polygon ?? []),
	]);
	if (pts.length === 0) return null;
	const lngs = pts.map((p) => p[0]);
	const lats = pts.map((p) => p[1]);
	const [minX, maxX, minY, maxY] = [
		Math.min(...lngs),
		Math.max(...lngs),
		Math.min(...lats),
		Math.max(...lats),
	];
	const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
	const w = 800;
	const spanX = Math.max((maxX - minX) * k, 1e-3);
	const spanY = Math.max(maxY - minY, 1e-3);
	const h = Math.min(520, Math.max(260, (w * spanY) / spanX));
	const s = Math.min((w - 40) / spanX, (h - 40) / spanY);
	const xy = ([x, y]: number[]) =>
		`${(20 + (x - minX) * k * s).toFixed(1)},${(h - 20 - (y - minY) * s).toFixed(1)}`;
	return (
		<svg
			viewBox={`0 0 ${w} ${h}`}
			role="img"
			aria-label="Bản đồ ứng viên và vùng tiếp cận 30 phút"
			className="memo-map"
		>
			<rect width={w} height={h} fill="#f6f1e7" />
			{candidates.map((c, i) => {
				const band = c.isochrone.bands.find((b) => b.minutes === 30);
				return band ? (
					<polygon
						key={`p-${c.id}`}
						points={band.polygon.map(xy).join(" ")}
						fill={COLORS[i % COLORS.length]}
						fillOpacity={0.14}
						stroke={COLORS[i % COLORS.length]}
						strokeWidth={1.5}
					/>
				) : null;
			})}
			{candidates.map((c, i) => {
				const [x, y] = xy([c.lng, c.lat]).split(",").map(Number);
				return (
					<g key={`m-${c.id}`}>
						<circle
							cx={x}
							cy={y}
							r={6}
							fill={COLORS[i % COLORS.length]}
							stroke="#fff"
							strokeWidth={2}
						/>
						<text x={x + 9} y={y + 4} fontSize={13} fill="#222">
							{i + 1}. {c.name}
						</text>
					</g>
				);
			})}
		</svg>
	);
}

function Section({
	title,
	slides,
	children,
}: {
	title: string;
	slides: boolean;
	children: React.ReactNode;
}) {
	return (
		<section className={slides ? "memo-slide" : "memo-section"}>
			<h2>{title}</h2>
			{children}
		</section>
	);
}

export function MemoView({
	payload,
	label,
	expiresAt,
	slides,
}: {
	payload: MemoPayload;
	label: string;
	expiresAt: string;
	slides: boolean;
}) {
	const c = payload.candidates;
	const anySimulated = c.some(
		(x) => x.isochrone.mode === "simulated" || x.freight.mode === "simulated",
	);
	const anyDemo = c.some(
		(x) => x.parcel?.isDemo || x.flood?.screening.source?.isDemo,
	);
	return (
		<article className={slides ? "memo memo--slides" : "memo"}>
			<header className={slides ? "memo-slide memo-cover" : "memo-cover"}>
				<h1>{payload.project.name}</h1>
				<p className="memo-meta">
					Hồ sơ trình Hội đồng Đầu tư · Chỉ đọc · Ngành:{" "}
					{SECTOR[payload.project.sector] ?? payload.project.sector} · Lập lúc{" "}
					{new Date(payload.generatedAt).toLocaleString("vi-VN")} · Nhãn:{" "}
					{label}
				</p>
				<p className="memo-meta">
					Liên kết hết hạn: {new Date(expiresAt).toLocaleString("vi-VN")}
				</p>
				{(anySimulated || anyDemo) && (
					<p className="memo-warning">
						{anySimulated && "Một số kết quả tiếp cận/vận tải là mô phỏng. "}
						{anyDemo &&
							"Có dữ liệu thí điểm (lô đất / lớp ngập) — không dùng làm căn cứ pháp lý."}
					</p>
				)}
			</header>

			<Section title="Tóm tắt so sánh ứng viên" slides={slides}>
				<table>
					<thead>
						<tr>
							<th scope="col">#</th>
							<th scope="col">Ứng viên</th>
							<th scope="col">Rủi ro ngập</th>
							<th scope="col">Hạ tầng trong 30 phút</th>
							<th scope="col">Tới cảng/ICD gần nhất</th>
							<th scope="col">NPV 15 năm (tỷ VND)</th>
							<th scope="col">IRR</th>
							<th scope="col">Hoàn vốn</th>
						</tr>
					</thead>
					<tbody>
						{c.map((x, i) => {
							const port = x.freight.rows.find(
								(r) =>
									(r.kind === "seaport" || r.kind === "icd") &&
									r.minutes !== null,
							);
							return (
								<tr key={x.id}>
									<td>{i + 1}</td>
									<th scope="row">
										{x.name}
										{x.parcel
											? ` (${x.parcel.parkName} · ${x.parcel.code})`
											: ""}
									</th>
									<td>{x.flood ? VERDICT[x.flood.verdict.level] : "—"}</td>
									<td>
										{x.isochrone.infrastructure.find((b) => b.minutes === 30)
											?.count ?? 0}
									</td>
									<td>
										{port
											? `${port.name}: ${port.minutes} phút / ${num(port.km ?? 0)} km`
											: "Chưa có dữ liệu cảng/ICD"}
									</td>
									<td>{x.tco ? vnd(x.tco.npv) : "—"}</td>
									<td>{x.tco ? pct(x.tco.irr) : "—"}</td>
									<td>
										{x.tco?.payback != null ? `${num(x.tco.payback)} năm` : "—"}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
				{payload.omittedCandidates > 0 && (
					<p>
						Còn {payload.omittedCandidates} ứng viên không đưa vào hồ sơ (giới
						hạn 8).
					</p>
				)}
			</Section>

			<Section title="Bản đồ ứng viên và vùng tiếp cận 30 phút" slides={slides}>
				<CatchmentMap candidates={c} />
			</Section>

			{c.map((x, i) => (
				<Section key={x.id} title={`${i + 1}. ${x.name}`} slides={slides}>
					<p>{x.address ?? `${x.lat.toFixed(5)}, ${x.lng.toFixed(5)}`}</p>
					{x.parcel && (
						<p>
							Lô {x.parcel.code}, {x.parcel.parkName}: {num(x.parcel.areaM2)}{" "}
							m², tình trạng {x.parcel.leaseStatus}, bàn giao dự kiến{" "}
							{x.parcel.expectedHandover ?? "—"}, xác nhận{" "}
							{x.parcel.confirmedAt}
							{x.parcel.isDemo && " (dữ liệu thí điểm)"}
						</p>
					)}
					<h3>
						Vùng tiếp cận (
						{x.isochrone.mode === "network"
							? `theo mạng đường, ${x.isochrone.provider}`
							: "mô phỏng"}
						)
					</h3>
					<p>
						{x.isochrone.infrastructure
							.map((b) => `${b.minutes} phút: ${b.count} điểm hạ tầng`)
							.join(" · ")}
					</p>
					<h3>
						Vận tải xe container (
						{x.freight.mode === "network" ? "Valhalla" : "mô phỏng"})
					</h3>
					<ul>
						{x.freight.rows.map((r) => (
							<li key={`${r.kind}-${r.id}`}>
								{r.name}: {r.minutes ?? "—"} phút,{" "}
								{r.km === null ? "—" : `${num(r.km)} km`}
							</li>
						))}
					</ul>
					<h3>Rủi ro ngập</h3>
					{x.flood ? (
						<p>
							{x.flood.verdict.messageVi} Độ phủ dữ liệu{" "}
							{pct(x.flood.screening.coveredShare)}.
							{x.flood.screening.source &&
								` Nguồn: ${x.flood.screening.source.name}, ${x.flood.screening.source.returnPeriod}, ${x.flood.screening.source.periodLabel}, độ phân giải ${x.flood.screening.source.resolutionM} m.`}
						</p>
					) : (
						<p>Chưa sàng lọc được.</p>
					)}
					<h3>Chồng lấn với cửa hàng hiện hữu / đối thủ (địa lý)</h3>
					<p>
						{x.overlap.length === 0
							? "Chưa có điểm tham chiếu."
							: x.overlap
									.map(
										(o) =>
											`${o.minutes} phút: đối thủ tối đa ${pct(o.competitorMaxShare)} (${o.competitorCount}), cửa hàng hiện hữu tối đa ${pct(o.ownStoreMaxShare)} (${o.ownStoreCount})`,
									)
									.join(" · ")}
					</p>
					<h3>Độ nhạy NPV (tỷ VND) theo CAPEX và giá điện</h3>
					<table>
						<thead>
							<tr>
								<th scope="col">CAPEX \ Điện</th>
								{[-20, 0, 20].map((e) => (
									<th key={e} scope="col">
										{e > 0 ? `+${e}` : e}%
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{[-20, 0, 20].map((cx) => (
								<tr key={cx}>
									<th scope="row">{cx > 0 ? `+${cx}` : cx}%</th>
									{[-20, 0, 20].map((e) => (
										<td key={e}>
											{vnd(
												x.sensitivity.find(
													(s) => s.capexShock === cx && s.elecShock === e,
												)?.npv ?? Number.NaN,
											)}
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</Section>
			))}

			{payload.rfi && (
				<Section
					title={`Ma trận trả lời RFI: ${payload.rfi.rfi.title}`}
					slides={slides}
				>
					<table>
						<thead>
							<tr>
								<th scope="col">Câu hỏi</th>
								{payload.rfi.recipients.map((r) => (
									<th key={r.recipientId} scope="col">
										{r.candidateName}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{payload.rfi.rfi.questions.map((q) => (
								<tr key={q.id}>
									<th scope="row">
										{q.prompt}
										{q.unit ? ` (${q.unit})` : ""}
									</th>
									{payload.rfi?.recipients.map((r) => (
										<td key={r.recipientId}>
											{r.status === "declined"
												? "Từ chối"
												: (r.answers[q.id] ?? "Chưa trả lời")}
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</Section>
			)}

			<Section
				title="Giả định mô hình tài chính và nguồn trích dẫn"
				slides={slides}
			>
				<p>
					Mô hình 15 năm, chiết khấu {pct(payload.tcoAssumptions.discountRate)},
					vốn ban đầu {vnd(payload.tcoAssumptions.upfront)} tỷ VND,{" "}
					{payload.tcoAssumptions.workers} lao động, doanh thu năm 1{" "}
					{vnd(payload.tcoAssumptions.revenueYear1)} tỷ VND, ưu đãi TNDN{" "}
					{payload.tcoAssumptions.incentive}, cước{" "}
					{num(payload.tcoAssumptions.freightCostPerKm)} VND/km/container,{" "}
					{num(payload.tcoAssumptions.containersPerYear)} container/năm. Đây là
					giả định mặc định, cần thay bằng số liệu dự án thực tế.
				</p>
				<ol>
					{payload.sources.map((s) => (
						<li key={s}>{s}</li>
					))}
				</ol>
				<p className="memo-disclaimer">
					Tài liệu tham khảo cho thẩm định nội bộ; không thay thế tư vấn pháp
					lý, thuế hoặc thẩm định kỹ thuật tại hiện trường.
				</p>
			</Section>
		</article>
	);
}
