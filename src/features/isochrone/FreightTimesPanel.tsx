"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";

type Row = {
	id: string;
	name: string;
	kind: string;
	minutes: number | null;
	km: number | null;
};
type Data = { mode: "network" | "simulated"; rows: Row[]; notice: string };

const copy = {
	vi: {
		title: "Thời gian vận tải tới cửa ngõ",
		truck: "Xe container",
		car: "Xe con",
		simulated: "Mô phỏng",
		network: "Theo mạng đường",
		gateway: "Điểm đến",
		kind: "Loại",
		time: "Thời gian",
		distance: "Quãng đường",
		loading: "Đang tính…",
		error: "Không tính được thời gian vận tải.",
		empty: "Không có cảng, ICD hay sân bay trong phạm vi dữ liệu.",
		kinds: { seaport: "Cảng biển", icd: "ICD", airport: "Sân bay" } as Record<
			string,
			string
		>,
		min: "phút",
	},
	en: {
		title: "Freight time to gateways",
		truck: "Container truck",
		car: "Car",
		simulated: "Simulated",
		network: "Road network",
		gateway: "Gateway",
		kind: "Type",
		time: "Time",
		distance: "Distance",
		loading: "Calculating…",
		error: "Could not calculate travel times.",
		empty: "No seaport, ICD or airport in the data range.",
		kinds: { seaport: "Seaport", icd: "ICD", airport: "Airport" } as Record<
			string,
			string
		>,
		min: "min",
	},
} as const;

export function FreightTimesPanel({
	origin,
}: {
	origin: { lat: number; lng: number };
}) {
	const locale = useLocale();
	const t = copy[locale];
	const [costing, setCosting] = useState<"truck" | "auto">("truck");
	const [data, setData] = useState<Data | null>(null);
	const [error, setError] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		setData(null);
		setError(false);
		const q = new URLSearchParams({
			lat: String(origin.lat),
			lng: String(origin.lng),
			costing,
		});
		fetch(`/api/map/freight-times?${q}`, { signal: controller.signal })
			.then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
			.then((b) => setData(b.data))
			.catch(() => {
				if (!controller.signal.aborted) setError(true);
			});
		return () => controller.abort();
	}, [origin.lat, origin.lng, costing]);

	const number = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
		maximumFractionDigits: 1,
	});

	return (
		<section aria-labelledby="freight-title">
			<h3 id="freight-title">{t.title}</h3>
			<fieldset>
				<legend className="visually-hidden">{t.title}</legend>
				{(["truck", "auto"] as const).map((c) => (
					<label key={c}>
						<input
							type="radio"
							name="freight-costing"
							checked={costing === c}
							onChange={() => setCosting(c)}
						/>{" "}
						{c === "truck" ? t.truck : t.car}
					</label>
				))}
			</fieldset>
			{error && <p role="alert">{t.error}</p>}
			{!data && !error && <p aria-live="polite">{t.loading}</p>}
			{data && (
				<>
					<p>
						<strong>
							{data.mode === "simulated" ? t.simulated : t.network}
						</strong>{" "}
						· {data.notice}
					</p>
					{data.rows.length === 0 ? (
						<p>{t.empty}</p>
					) : (
						<table>
							<caption>{t.title}</caption>
							<thead>
								<tr>
									<th scope="col">{t.gateway}</th>
									<th scope="col">{t.kind}</th>
									<th scope="col">{t.time}</th>
									<th scope="col">{t.distance}</th>
								</tr>
							</thead>
							<tbody>
								{data.rows.map((r) => (
									<tr key={`${r.kind}-${r.id}`}>
										<th scope="row">{r.name}</th>
										<td>{t.kinds[r.kind] ?? r.kind}</td>
										<td>
											{r.minutes === null ? "—" : `${r.minutes} ${t.min}`}
										</td>
										<td>{r.km === null ? "—" : `${number.format(r.km)} km`}</td>
									</tr>
								))}
							</tbody>
						</table>
					)}
				</>
			)}
		</section>
	);
}
