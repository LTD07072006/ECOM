"use client";

import { useEffect, useRef, useState } from "react";
import type { Profile } from "../geography/types";
import type { ProvinceDistrictProfile } from "./province-districts";
import { useI18n } from "../../lib/i18n/provider";
import { formalPlaceName } from "../../lib/i18n/data-labels";

type Props = {
	profile: Profile | null;
	district: ProvinceDistrictProfile | null;
	districts: ProvinceDistrictProfile[];
	districtsLoading: boolean;
	totalProvinces: number;
	onResetCountry(): void;
	onResetDistrict(): void;
	onSelectDistrict(item: ProvinceDistrictProfile): void;
};

const METRIC_LABELS_VI: Record<string, string> = {
	POP_AVG: "Dân số TB",
	POP_DENSITY: "Mật độ",
	RETAIL_PER_CAPITA: "Bán lẻ/người",
	URBANIZATION_RATE: "Đô thị hóa",
};

const METRIC_LABELS_EN: Record<string, string> = {
	POP_AVG: "Avg Pop",
	POP_DENSITY: "Density",
	RETAIL_PER_CAPITA: "Retail/cap",
	URBANIZATION_RATE: "Urbanization",
};

const METRIC_KEYS = [
	"POP_AVG",
	"POP_DENSITY",
	"RETAIL_PER_CAPITA",
	"URBANIZATION_RATE",
] as const;

function normalizeText(raw: string): string {
	return raw
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.trim();
}

export function AdminBreadcrumbBar({
	profile,
	district,
	districts,
	districtsLoading,
	totalProvinces,
	onResetCountry,
	onResetDistrict,
	onSelectDistrict,
}: Props) {
	const { locale, formatNumber } = useI18n();
	const [isPickerOpen, setIsPickerOpen] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const popoverRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		function handleKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape" && isPickerOpen) {
				setIsPickerOpen(false);
			}
		}
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [isPickerOpen]);

	const provinceCount = totalProvinces || 34;
	const wardCount = 3321;

	const filteredDistricts = districts.filter((d) => {
		if (!searchQuery) return true;
		const q = normalizeText(searchQuery);
		const nameVi = normalizeText(d.name.vi);
		const nameEn = normalizeText(d.name.en);
		return nameVi.includes(q) || nameEn.includes(q);
	});

	const displayedDistricts = filteredDistricts.slice(0, 80);

	const observations = profile?.observations;
	const metricsToRender = observations
		? METRIC_KEYS.flatMap((key) => {
				const obs = observations.find(
					(obs) => obs.indicator === key && typeof obs.value === "number",
				);
				if (!obs || typeof obs.value !== "number") return [];
				return [{ key, value: obs.value }];
			})
		: [];

	return (
		<nav
			className="admin-breadcrumb-bar"
			aria-label="Administrative hierarchy navigation"
		>
			<button
				type="button"
				className="admin-crumb-btn"
				onClick={onResetCountry}
			>
				Việt Nam{" "}
				<span className="admin-crumb-count">
					({provinceCount} tỉnh · {formatNumber(wardCount)} xã/phường)
				</span>
			</button>

			{profile && (
				<>
					<span className="admin-crumb-sep" aria-hidden="true">
						›
					</span>
					<div className="admin-crumb-group">
						<button
							type="button"
							className="admin-crumb-btn"
							onClick={onResetDistrict}
						>
							{formalPlaceName(locale, profile)}
						</button>

						{metricsToRender.length > 0 && (
							<div className="admin-metric-chips">
								{metricsToRender.map(({ key, value }) => {
									const label =
										locale === "vi"
											? METRIC_LABELS_VI[key]
											: METRIC_LABELS_EN[key];
									let unit = "";
									if (key === "POP_DENSITY") unit = "/km²";
									else if (key === "URBANIZATION_RATE") unit = "%";

									return (
										<span
											key={key}
											className="admin-ward-chip"
											title={`${label}: ${value}${unit}`}
										>
											{label}: {formatNumber(value)}
											{unit}
										</span>
									);
								})}
							</div>
						)}

						<div className="admin-ward-picker-wrapper">
							<button
								type="button"
								className={`admin-ward-picker-toggle ${isPickerOpen ? "active" : ""}`}
								onClick={() => setIsPickerOpen(!isPickerOpen)}
								aria-expanded={isPickerOpen}
								aria-haspopup="dialog"
							>
								{district ? district.name[locale] : "Chọn Phường/Xã"}
								{!districtsLoading && (
									<span className="picker-count">{districts.length}</span>
								)}
							</button>

							{isPickerOpen && (
								<div
									ref={popoverRef}
									className="admin-ward-popover"
									role="dialog"
									aria-modal="false"
								>
									<input
										type="text"
										className="admin-ward-search"
										placeholder={locale === "vi" ? "Tìm kiếm..." : "Search..."}
										value={searchQuery}
										onChange={(e) => setSearchQuery(e.target.value)}
									/>

									{districtsLoading ? (
										<div className="admin-ward-loading">
											{locale === "vi"
												? "Đang tải dữ liệu..."
												: "Loading data..."}
										</div>
									) : (
										<ul className="admin-ward-list">
											{displayedDistricts.length === 0 && (
												<li className="admin-ward-empty">
													{locale === "vi"
														? "Không tìm thấy kết quả"
														: "No results found"}
												</li>
											)}
											{displayedDistricts.map((item) => (
												<li key={item.id}>
													<button
														type="button"
														className="admin-ward-option"
														onClick={() => {
															onSelectDistrict(item);
															setIsPickerOpen(false);
															setSearchQuery("");
														}}
													>
														<div className="ward-name">{item.name[locale]}</div>
														<div className="ward-meta">
															<span className={`ward-badge ${item.scope}`}>
																{item.scope === "advisory"
																	? locale === "vi"
																		? "Khu vực phân tích"
																		: "Advisory Zone"
																	: locale === "vi"
																		? "Phường/Xã"
																		: "Ward/Commune"}
															</span>
															{item.demographics.purchasingPower && (
																<span className="ward-purchasing-power">
																	{item.demographics.purchasingPower[locale]}
																</span>
															)}
														</div>
													</button>
												</li>
											))}
										</ul>
									)}
								</div>
							)}
						</div>
					</div>
				</>
			)}

			{district && (
				<>
					<span className="admin-crumb-sep" aria-hidden="true">
						›
					</span>
					<span className="admin-crumb-text active">
						{district.name[locale]}
					</span>
				</>
			)}
		</nav>
	);
}
