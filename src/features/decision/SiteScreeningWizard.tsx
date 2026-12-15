"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import type { Profile } from "../geography/types";
import { InquiryForm } from "../inquiries/InquiryForm";
import { getInvestmentAreas } from "../map/province-districts";
import { catchmentFacilities } from "../map/proximity";
import { type SectorId, sectorScenarios } from "./model";
import {
	type InfrastructurePriority,
	infrastructurePrioritiesFromFacilities,
	type ScreeningInput,
	screenLocations,
} from "./site-screening";
import { pilotParksForDistrict, verificationFields } from "./site-verification";

function resolveWizardSector(sector?: "" | SectorId): ScreeningInput["sector"] {
	return sector && sector in sectorScenarios ? sector : "retail";
}

export function SiteScreeningWizard({
	provinces,
	scenarioSector,
	presetSyncVersion = 0,
	onCompare,
}: {
	provinces: Profile[];
	scenarioSector?: "" | SectorId;
	presetSyncVersion?: number;
	onCompare: (sector: SectorId, ids: string[]) => void;
}) {
	const { t, locale, formatNumber } = useI18n();
	const isVi = locale === "vi";
	const [input, setInput] = useState<ScreeningInput>({
		sector: resolveWizardSector(scenarioSector),
		areaM2: null,
		infrastructure: "any",
		region: "any",
	});
	const [area, setArea] = useState("");
	const [ha, setHa] = useState(true);
	const [submitted, setSubmitted] = useState<ScreeningInput | null>(null);
	const lastSyncRef = useRef({
		sector: scenarioSector,
		version: presetSyncVersion,
	});

	useEffect(() => {
		const prev = lastSyncRef.current;
		if (prev.sector === scenarioSector && prev.version === presetSyncVersion) {
			return;
		}
		lastSyncRef.current = {
			sector: scenarioSector,
			version: presetSyncVersion,
		};
		const nextSector = resolveWizardSector(scenarioSector);
		setInput((current) => ({ ...current, sector: nextSector }));
		if (prev.version !== presetSyncVersion) {
			setSubmitted(null);
		} else {
			setSubmitted((current) =>
				current && current.sector !== nextSector ? null : current,
			);
		}
	}, [scenarioSector, presetSyncVersion]);

	const sectorDisplayLabel = (sector: ScreeningInput["sector"]) =>
		sector === "electronics"
			? t("screen.electronics")
			: t(sectorScenarios[sector].labelKey);
	const result =
		submitted &&
		screenLocations(
			submitted,
			provinces.flatMap((province) =>
				getInvestmentAreas(province).flatMap((district) => {
					const parks = pilotParksForDistrict(
						province.code,
						district.linkedMicroLocationIds,
					);
					return (parks.length ? parks : [undefined]).map((park) => {
						const longitude = park?.longitude ?? district.longitude;
						const latitude = park?.latitude ?? district.latitude;
						const facilities =
							longitude === null || latitude === null
								? []
								: catchmentFacilities([longitude, latitude]);
						const infrastructure = infrastructurePrioritiesFromFacilities(
							facilities.map((facility) => ({
								kind: facility.kind,
								airportClassification: facility.airportClassification,
								airportOperationalStatus: facility.airportOperationalStatus,
								portType: facility.portType,
								portOperationalStatus: facility.portOperationalStatus,
							})),
						);
						const area = park?.fields.area;
						return {
							id: park ? `${district.id}:${park.id}` : district.id,
							park,
							provinceId: province.id,
							provinceName: province.displayName,
							name: `${district.name[locale]} · ${province.displayName}`,
							sectors: district.recommendedSectors.map(({ sector }) => sector),
							availableAreaM2: area ? area.value * 10000 : null,
							wageRegion: park?.fields.region?.value ?? null,
							infrastructure:
								infrastructure === null
									? null
									: infrastructure.includes(
												submitted.infrastructure as InfrastructurePriority,
											)
										? infrastructure
										: [],
						};
					});
				}),
			),
		);
	const ids = [
		...new Set(result?.matches.map((item) => item.provinceId)),
	].slice(0, 3);
	return (
		<section className="decision-screening" aria-labelledby="screening-title">
			<div className="decision-section-heading">
				<h2 id="screening-title">{t("screen.title")}</h2>
				<p>{t("screen.caveat")}</p>
			</div>
			<form
				className="decision-screening-fields"
				onSubmit={(event) => {
					event.preventDefault();
					setSubmitted({
						...input,
						areaM2: area === "" ? null : Number(area) * (ha ? 10000 : 1),
					});
				}}
			>
				<label className="form-field">
					{t("screen.sector")}
					<select
						value={input.sector}
						onChange={(event) => {
							setSubmitted(null);
							setInput({
								...input,
								sector: event.target.value as ScreeningInput["sector"],
							});
						}}
					>
						{Object.values(sectorScenarios).map((item) => (
							<option key={item.id} value={item.id}>
								{t(item.labelKey)}
							</option>
						))}
						<option value="electronics">{t("screen.electronics")}</option>
					</select>
				</label>
				<div className="decision-screening-area">
					<label className="form-field">
						{t("screen.area")}
						<input
							type="number"
							min="0"
							max="100000000"
							step="any"
							value={area}
							onChange={(event) => setArea(event.target.value)}
						/>
					</label>
					<label className="form-field">
						{t("cost.areaUnit")}
						<select
							value={ha ? "ha" : "m²"}
							onChange={(event) => setHa(event.target.value === "ha")}
						>
							<option>ha</option>
							<option>m²</option>
						</select>
					</label>
				</div>
				<label className="form-field">
					{t("screen.infrastructure")}
					<select
						value={input.infrastructure}
						onChange={(event) =>
							setInput({
								...input,
								infrastructure: event.target
									.value as ScreeningInput["infrastructure"],
							})
						}
					>
						<option value="any">{t("district.all")}</option>
						{(
							["deep_port", "international_airport", "expressway"] as const
						).map((key) => (
							<option key={key} value={key}>
								{t(`screen.${key}`)}
							</option>
						))}
					</select>
				</label>
				<label className="form-field">
					{t("screen.region")}
					<select
						value={input.region}
						onChange={(event) =>
							setInput({
								...input,
								region: event.target.value as ScreeningInput["region"],
							})
						}
					>
						<option value="any">{t("district.all")}</option>
						{["I", "II", "III", "IV"].map((key) => (
							<option key={key}>{key}</option>
						))}
					</select>
				</label>
				<div className="decision-screening-actions">
					<button type="submit" className="btn btn-primary">
						{t("screen.run")}
					</button>
				</div>
			</form>
			{result && submitted && (
				<div className="decision-screening-results" aria-live="polite">
					<p className="muted" data-testid="screening-scope-note">
						{isVi
							? "Phạm vi sàng lọc địa điểm (KCN/cụm địa bàn):"
							: "Site-screening scope (industrial parks / investment areas):"}{" "}
						<strong>{sectorDisplayLabel(submitted.sector)}</strong>
					</p>
					{(
						[
							["verified", result.matches],
							["unknown", result.needsVerification],
						] as const
					).map(([key, items]) => (
						<div key={key} className="decision-screening-result-set">
							<h3>
								{t(`screen.${key}`)}
								<span className="tabular-nums">{items.length}</span>
							</h3>
							{items.length ? (
								<ol>
									{items.map((item) => (
										<li key={item.id}>
											<strong>
												{item.park
													? `${item.park.name[locale]} · ${item.provinceName}`
													: item.name}
											</strong>
											<p>
												{item.reasons
													.map((reason) => t(`screen.${reason}`))
													.join(" · ")}
												{item.missing.length > 0 &&
													` — ${t("district.missing")}: ${item.missing.map((reason) => t(`screen.${reason}`)).join(" · ")}`}
											</p>
											{item.park && (
												<>
													<dl>
														{(
															[
																["area", "site.availableLandHa"],
																["region", "screen.region"],
																["power", "site.powerCapacityMva"],
																["wastewater", "site.wastewaterCapacityM3Day"],
															] as const
														).map(([field, label]) => {
															const record = item.park?.fields[field];
															return (
																<div key={field}>
																	<dt>{t(label)}</dt>
																	<dd>
																		{record ? (
																			<>
																				<a href={record.sourceUrl}>
																					{typeof record.value === "number"
																						? formatNumber(record.value)
																						: record.value}
																				</a>{" "}
																				· {record.verifiedOn} · {record.scope}
																			</>
																		) : (
																			t("district.missing")
																		)}
																	</dd>
																</div>
															);
														})}
													</dl>
													<a href={item.park.contactUrl}>
														{t("screen.verificationContact")}
													</a>
												</>
											)}
											{item.missing.length > 0 && (
												<details>
													<summary>{t("screen.verificationDraft")}</summary>
													<InquiryForm
														key={JSON.stringify(submitted)}
														geographyIds={[item.provinceId]}
														geographyLabels={[item.provinceName]}
														defaultMessage={[
															`${t("screen.verificationIntro")} ${item.park?.name[locale] ?? item.name}`,
															...verificationFields(
																item.missing,
																item.park,
															).map(
																(field) => `- ${t(`screen.question.${field}`)}`,
															),
														].join("\n")}
													/>
												</details>
											)}
										</li>
									))}
								</ol>
							) : (
								<p>{t("district.empty")}</p>
							)}
						</div>
					))}
					<button
						type="button"
						className="btn btn-secondary"
						disabled={ids.length < 2}
						onClick={() =>
							onCompare(
								submitted.sector === "electronics"
									? "manufacturing"
									: submitted.sector,
								ids,
							)
						}
					>
						{t("screen.compare")}
					</button>
				</div>
			)}
		</section>
	);
}
