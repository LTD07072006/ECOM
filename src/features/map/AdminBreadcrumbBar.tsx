"use client";

import { useEffect, useRef, useState } from "react";
import { formalPlaceName, levelLabel } from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import { normalizeSearch } from "../geography/domain";
import type { Profile } from "../geography/types";
import type { ProvinceDistrictProfile } from "./province-districts";

type Props = {
	profile: Profile | null;
	district: ProvinceDistrictProfile | null;
	districts: ProvinceDistrictProfile[];
	districtsLoading: boolean;
	districtsFailed: boolean;
	onRetry(): void;
	totalProvinces: number;
	totalCommunes: number;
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

export function AdminBreadcrumbBar({
	profile,
	district,
	districts,
	districtsLoading,
	districtsFailed,
	onRetry,
	totalProvinces,
	totalCommunes,
	onResetCountry,
	onResetDistrict,
	onSelectDistrict,
}: Props) {
	const { locale, formatNumber, t } = useI18n();
	const [isPickerOpen, setIsPickerOpen] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const pickerRef = useRef<HTMLDivElement>(null);
	const toggleRef = useRef<HTMLButtonElement>(null);
	const searchRef = useRef<HTMLInputElement>(null);
	const pickerLabel =
		locale === "vi"
			? "Chọn xã, phường, đặc khu"
			: "Choose a commune, ward or special zone";

	useEffect(() => {
		if (!isPickerOpen) return;
		searchRef.current?.focus({ preventScroll: true });
		function dismiss(event: Event) {
			if (
				event.target instanceof Node &&
				!pickerRef.current?.contains(event.target)
			) {
				setIsPickerOpen(false);
			}
		}
		function handleKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setIsPickerOpen(false);
				toggleRef.current?.focus();
			}
		}
		document.addEventListener("pointerdown", dismiss);
		document.addEventListener("focusin", dismiss);
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("pointerdown", dismiss);
			document.removeEventListener("focusin", dismiss);
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [isPickerOpen]);

	const query = normalizeSearch(searchQuery);
	const displayedDistricts = districts.filter(
		(item) =>
			!query ||
			item.code.includes(query) ||
			normalizeSearch(item.name.vi).includes(query) ||
			normalizeSearch(item.name.en).includes(query),
	);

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
			aria-label={
				locale === "vi"
					? "Điều hướng địa bàn"
					: "Administrative hierarchy navigation"
			}
		>
			<button
				type="button"
				className="admin-crumb-btn"
				onClick={onResetCountry}
			>
				{t("common.vietnam")}{" "}
				<span className="admin-crumb-count">
					({formatNumber(totalProvinces)}{" "}
					{locale === "vi" ? "tỉnh/thành" : "provinces/cities"} ·{" "}
					{formatNumber(totalCommunes)}{" "}
					{locale === "vi" ? "đơn vị cấp xã" : "commune-level units"})
				</span>
			</button>

			{profile?.level === "commune" && (
				<>
					{" "}
					<span aria-hidden="true">›</span>
					<button
						type="button"
						className="admin-crumb-btn"
						onClick={onResetDistrict}
					>
						{profile.parentName}
					</button>
					<span aria-hidden="true">›</span>
					<span className="admin-crumb-text active">
						{formalPlaceName(locale, profile)}
					</span>
				</>
			)}
			{profile?.level === "province" && (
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

						<div className="admin-ward-picker-wrapper" ref={pickerRef}>
							<button
								type="button"
								className={`admin-ward-picker-toggle ${isPickerOpen ? "active" : ""}`}
								ref={toggleRef}
								onClick={() => {
									setSearchQuery("");
									setIsPickerOpen(!isPickerOpen);
								}}
								aria-expanded={isPickerOpen}
								aria-haspopup="dialog"
							>
								{district?.scope === "current"
									? district.name[locale]
									: pickerLabel}
								{!districtsLoading && !districtsFailed && (
									<span className="picker-count">{districts.length}</span>
								)}
							</button>

							{isPickerOpen && (
								<div
									aria-label={pickerLabel}
									className="admin-ward-popover"
									role="dialog"
									aria-modal="false"
								>
									<input
										type="text"
										className="admin-ward-search"
										ref={searchRef}
										aria-label={
											locale === "vi"
												? "Tìm xã, phường, đặc khu"
												: "Search communes, wards and special zones"
										}
										placeholder={locale === "vi" ? "Tìm kiếm..." : "Search..."}
										value={searchQuery}
										onChange={(e) => setSearchQuery(e.target.value)}
									/>

									{districtsLoading ? (
										<div className="admin-ward-loading" role="status">
											{t("district.loading")}
										</div>
									) : districtsFailed ? (
										<div className="admin-ward-loading">
											<p role="alert">{t("district.error")}</p>
											<button
												type="button"
												className="btn btn-secondary btn-sm"
												onClick={() => {
													searchRef.current?.focus();
													onRetry();
												}}
											>
												{t("district.retry")}
											</button>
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
															toggleRef.current?.focus();
															setIsPickerOpen(false);
															setSearchQuery("");
														}}
													>
														<div className="ward-name">{item.name[locale]}</div>
														<div className="ward-meta">
															<span className="ward-badge current">
																{levelLabel(locale, "commune", {
																	displayName: item.name.vi,
																})}{" "}
																· {item.code}
															</span>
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

			{district?.scope === "current" && (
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
