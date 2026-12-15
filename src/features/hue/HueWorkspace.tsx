"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { HueMap } from "./HueMap";
import { colors, type Layer, type Selection } from "./model";
import { PointControls, PointDetail } from "./PointControls";
import { filterPoints, initialPoints } from "./points";
import { RoadControls, RoadDetail } from "./RoadControls";
import { filterRoads, initialRoads } from "./roads";
import { WardControls, WardDetailMetric } from "./WardControls";
import { initialWards, wardView } from "./wards";
import {
	collectionsFromLoad,
	type DatasetKey,
	datasetOrder,
	datasources,
	featureProperties,
	formatAreaKm2,
	formatCount,
	type LoadMap,
	type LoadState,
	wardDetail,
} from "./workspace-data";
import {
	buildSearchIndex,
	isSelectionVisible,
	normalizeText,
	reconcileAlleyFilter,
	reconcileSelection,
	roadsForDisplay,
	type SearchResult,
	searchResults,
	stepIndex,
	toggleLayer,
} from "./workspace-search";

const resultLimit = 30;

const layerLabels: Record<Layer, string> = {
	city: "Đường bao thành phố",
	wards: "Phường, xã",
	roads: "Đường và kiệt",
	pois: "Địa điểm, dịch vụ",
	population: "Tô màu theo dân số hồ sơ",
	companies: "Điểm công ty (mẫu)",
};

const layerSwatch: Record<Exclude<Layer, "population">, string> = {
	city: colors.city,
	wards: colors.wards,
	roads: colors.roads,
	pois: colors.pois,
	companies: colors.companies,
};

const defaultVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const defaultAttempts: Record<DatasetKey, number> = {
	city: 0,
	wards: 0,
	roads: 0,
	pois: 0,
	companies: 0,
};

/** Each file loads on its own so one failure cannot hide the other four. */
function useDataset(
	path: string,
	attempt: number,
): LoadState<GeoJSON.FeatureCollection> {
	const [state, setState] = useState<LoadState<GeoJSON.FeatureCollection>>({
		status: "loading",
	});

	useEffect(() => {
		void attempt; // retry counter: change it to refetch this file only
		const controller = new AbortController();
		setState({ status: "loading" });
		fetch(path, { signal: controller.signal })
			.then(async (response) => {
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				const body = (await response.json()) as GeoJSON.FeatureCollection;
				if (body?.type !== "FeatureCollection" || !Array.isArray(body.features))
					throw new Error("Tệp không phải FeatureCollection");
				setState({ status: "ready", value: body });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				setState({
					status: "failed",
					message: error instanceof Error ? error.message : "Không tải được",
				});
			});
		return () => controller.abort();
	}, [path, attempt]);

	return state;
}

export function HueWorkspace() {
	const [attempts, setAttempts] =
		useState<Record<DatasetKey, number>>(defaultAttempts);
	const city = useDataset("/hue/city.geojson", attempts.city);
	const wards = useDataset("/hue/wards.geojson", attempts.wards);
	const roads = useDataset("/hue/roads.geojson", attempts.roads);
	const pois = useDataset("/hue/pois.geojson", attempts.pois);
	const companies = useDataset("/hue/companies.geojson", attempts.companies);

	const loads: LoadMap = useMemo(
		() => ({ city, wards, roads, pois, companies }),
		[city, wards, roads, pois, companies],
	);

	const collections = useMemo(() => collectionsFromLoad(loads), [loads]);

	const [visible, setVisible] =
		useState<Record<Layer, boolean>>(defaultVisible);
	const [selection, setSelection] = useState<Selection | null>(null);
	const [namedAlleyOnly, setNamedAlleyOnly] = useState(false);
	const [query, setQuery] = useState("");
	const [activeIndex, setActiveIndex] = useState(-1);

	const [pointFilters, setPointFilters] = useState(initialPoints);
	const [wardFilters, setWardFilters] = useState(initialWards);
	const [roadFilters, setRoadFilters] = useState(initialRoads);
	const points = useMemo(
		() => filterPoints(collections, pointFilters),
		[collections, pointFilters],
	);
	const scope = useMemo(
		() => wardView(points, wardFilters),
		[points, wardFilters],
	);
	const roadsForMap = useMemo(
		() =>
			!scope.codes.length && collections.wards
				? { type: "FeatureCollection" as const, features: [] }
				: filterRoads(
						{
							...collections,
							roads: roadsForDisplay(collections, namedAlleyOnly),
						},
						roadFilters,
						scope.codes,
					),
		[collections, namedAlleyOnly, roadFilters, scope.codes],
	);
	const mapData = useMemo(
		() => ({
			...scope.data,
			roads: collections.roads ? roadsForMap : undefined,
		}),
		[scope.data, collections.roads, roadsForMap],
	);
	const pointScope = useMemo(() => {
		if (
			!collections.wards ||
			scope.codes.length === collections.wards.features.length
		)
			return collections;
		const allowed = new Set(scope.codes);
		const restrict = (value?: GeoJSON.FeatureCollection) =>
			value && {
				...value,
				features: value.features.filter((f) => allowed.has(f.properties?.ward)),
			};
		return {
			...collections,
			pois: restrict(collections.pois),
			companies: restrict(collections.companies),
		};
	}, [collections, scope.codes]);
	const index = useMemo(
		() => buildSearchIndex(mapData, visible),
		[mapData, visible],
	);
	useEffect(() => {
		if (!selection) return;
		const id = selection.feature.properties?.id;
		if (
			!mapData[selection.dataset]?.features.some((f) => f.properties?.id === id)
		)
			setSelection(null);
	}, [mapData, selection]);
	const selectFeature = useCallback((next: Selection | null) => {
		if (!next) {
			setSelection(null);
			return;
		}
		setVisible((current) =>
			isSelectionVisible(next, current)
				? current
				: { ...current, [next.dataset]: true },
		);
		setSelection(next);
	}, []);

	const results = useMemo(
		() =>
			normalizeText(query) ? searchResults(index, query, resultLimit) : [],
		[index, query],
	);

	useEffect(() => {
		if (activeIndex >= 0)
			document
				.getElementById(`hue-result-${activeIndex}`)
				?.scrollIntoView({ block: "nearest" });
	}, [activeIndex]);

	function handleToggle(layer: Layer) {
		const next = toggleLayer(visible, layer);
		setVisible(next);
		if (!next.roads) setNamedAlleyOnly(false);
		setSelection(reconcileSelection(selection, next));
	}

	function handleNamedAlleyToggle() {
		setNamedAlleyOnly(!namedAlleyOnly);
		setSelection(reconcileAlleyFilter(selection, !namedAlleyOnly));
	}

	const handlePick = useCallback((result: SearchResult) => {
		setSelection({ dataset: result.kind, feature: result.feature });
		setQuery("");
		setActiveIndex(-1);
	}, []);

	const handleKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLInputElement>) => {
			if (event.key === "ArrowDown" || event.key === "ArrowUp") {
				if (!results.length) return;
				event.preventDefault();
				setActiveIndex((current) =>
					stepIndex(
						current,
						event.key === "ArrowDown" ? 1 : -1,
						results.length,
					),
				);
				return;
			}
			if (event.key === "Enter") {
				const picked = results[activeIndex];
				if (picked) {
					event.preventDefault();
					handlePick(picked);
				}
				return;
			}
			if (event.key === "Escape") {
				setQuery("");
				setActiveIndex(-1);
			}
		},
		[activeIndex, handlePick, results],
	);

	const retry = (key: DatasetKey) =>
		setAttempts((current) => ({ ...current, [key]: current[key] + 1 }));

	const selectionVisible = isSelectionVisible(selection, visible);
	const focusLabel = selection
		? featureProperties(selection.feature).name || "Đối tượng chưa có tên"
		: null;

	return (
		<main id="main-content" lang="vi" className="hue-page" tabIndex={-1}>
			<header className="hue-hero">
				<h1>Thị trường thành phố Huế</h1>
				<p className="hue-lede">
					Khảo sát 40 phường, xã theo dân số hồ sơ năm 2025, mạng đường, điểm
					dịch vụ và mẫu địa điểm công ty.
				</p>
			</header>

			<div className="hue-layout">
				<form className="hue-rail" onSubmit={(event) => event.preventDefault()}>
					<section className="hue-panel" aria-labelledby="hue-search-heading">
						<h2 id="hue-search-heading">Tìm phường, xã, đường, điểm</h2>
						<label className="hue-field" htmlFor="hue-search">
							<span>Tìm không phân biệt dấu và hoa thường</span>
							<input
								id="hue-search"
								type="search"
								autoComplete="off"
								role="combobox"
								aria-expanded={results.length > 0}
								aria-controls={
									results.length ? "hue-search-results" : undefined
								}
								aria-autocomplete="list"
								aria-activedescendant={
									results[activeIndex] ? `hue-result-${activeIndex}` : undefined
								}
								placeholder="Ví dụ: Phú Xuân, Kiệt 2, công ty"
								value={query}
								onChange={(event) => {
									setQuery(event.target.value);
									setActiveIndex(-1);
								}}
								onKeyDown={handleKeyDown}
							/>
						</label>
						<p className="hue-hint" role="status">
							{normalizeText(query)
								? `Hiển thị ${results.length} kết quả (tối đa ${resultLimit})`
								: "Gõ để tìm, dùng phím mũi tên và Enter để chọn."}
						</p>
						{results.length > 0 ? (
							<div
								className="hue-results"
								id="hue-search-results"
								role="listbox"
								aria-label="Kết quả tìm kiếm"
							>
								{results.map((result, position) => (
									<button
										key={result.key}
										type="button"
										id={`hue-result-${position}`}
										role="option"
										tabIndex={-1}
										aria-selected={position === activeIndex}
										className={
											position === activeIndex ? "is-active" : undefined
										}
										onClick={() => handlePick(result)}
									>
										<span className="hue-result-name">{result.name}</span>
										<span className="hue-result-detail">{result.detail}</span>
									</button>
								))}
							</div>
						) : null}
					</section>

					<section className="hue-panel" aria-labelledby="hue-layers-heading">
						<h2 id="hue-layers-heading">Lớp dữ liệu</h2>
						<fieldset className="hue-toggles">
							<legend className="hue-hint">
								Bật, tắt từng lớp. Tắt lớp đang chọn sẽ bỏ lựa chọn.
							</legend>
							{(
								[
									"city",
									"wards",
									"roads",
									"pois",
									"population",
									"companies",
								] as Layer[]
							).map((layer) => (
								<label key={layer} className="hue-toggle">
									<input
										type="checkbox"
										checked={visible[layer]}
										onChange={() => handleToggle(layer)}
									/>
									{layer === "population" ? null : (
										<span
											aria-hidden="true"
											className="hue-swatch"
											style={{ background: layerSwatch[layer] }}
										/>
									)}
									<span>{layerLabels[layer]}</span>
								</label>
							))}
						</fieldset>
						<label className="hue-toggle">
							<input
								type="checkbox"
								disabled={!visible.roads}
								checked={namedAlleyOnly}
								onChange={handleNamedAlleyToggle}
							/>
							<span>Chỉ giữ kiệt, ngõ, ngách có tên</span>
						</label>
						{visible.roads && collections.roads && (
							<p className="hue-hint" role="status">
								{formatCount(roadsForMap.features.length)} /{" "}
								{formatCount(collections.roads.features.length)} đoạn đường
							</p>
						)}
						<p className="hue-hint">
							Phóng to để xem tên địa điểm và các kiệt nét đứt màu hồng. Chọn
							chấm tím để xem tên công ty, chấm xanh để xem dịch vụ.
						</p>
					</section>

					<WardControls
						showLegend={visible.population}
						data={points}
						filters={wardFilters}
						onChange={setWardFilters}
						selection={selection}
						onSelect={selectFeature}
					/>
					<RoadControls
						data={mapData}
						filters={roadFilters}
						onChange={setRoadFilters}
						visible={visible.roads}
						onSelect={selectFeature}
					/>
					<PointControls
						data={pointScope}
						filters={pointFilters}
						onChange={setPointFilters}
						selection={selection}
						onSelect={selectFeature}
					/>
					<section className="hue-panel" aria-labelledby="hue-load-heading">
						<h2 id="hue-load-heading">Tệp dữ liệu</h2>
						<ul className="hue-statuses">
							{datasources.map((source) => {
								const state = loads[source.key];
								return (
									<li key={source.key}>
										<span className="hue-status-name">{source.label}</span>
										<span
											className={`hue-status is-${state?.status ?? "loading"}`}
											role="status"
										>
											{state?.status === "ready"
												? `${formatCount(state.value.features.length)} đối tượng`
												: state?.status === "failed"
													? `Lỗi: ${state.message}`
													: "Đang tải…"}
										</span>
										{state?.status === "failed" ? (
											<button
												type="button"
												className="hue-retry"
												onClick={() => retry(source.key)}
											>
												Thử lại
											</button>
										) : null}
									</li>
								);
							})}
						</ul>
					</section>
				</form>

				<div className="hue-stage">
					<div className="hue-map">
						{datasetOrder.every((key) => loads[key]?.status === "failed") ? (
							<p className="hue-map-empty">
								Chưa tải được tệp dữ liệu nào. Dùng nút “Thử lại” trong danh
								sách tệp.
							</p>
						) : (
							<HueMap
								data={mapData}
								visible={visible}
								opacity={wardFilters.opacity}
								selectedCodes={wardFilters.codes}
								selection={selection}
								onSelect={setSelection}
							/>
						)}
					</div>

					<section
						className="hue-detail"
						aria-live="polite"
						aria-labelledby="hue-detail-heading"
					>
						<h2 id="hue-detail-heading">
							{selection ? "Chi tiết lựa chọn" : "Chọn một đối tượng"}
						</h2>
						{selection ? (
							selectionVisible ? (
								<>
									{selection.dataset !== "pois" &&
										selection.dataset !== "companies" && (
											<p className="hue-focus">{focusLabel}</p>
										)}
									<SelectionDetail
										selection={selection}
										collections={mapData}
									/>
									{selection.dataset === "wards" && (
										<WardDetailMetric
											data={points}
											filters={wardFilters}
											selection={selection}
										/>
									)}
									<button
										type="button"
										className="hue-clear"
										onClick={() => setSelection(null)}
									>
										Bỏ lựa chọn
									</button>
								</>
							) : (
								<p className="hue-hint">
									Lớp của đối tượng đang tắt, nên lựa chọn được bỏ.
								</p>
							)
						) : (
							<p className="hue-hint">
								Bấm vào bản đồ hoặc chọn trong kết quả tìm kiếm để xem dân số,
								điểm dịch vụ và tọa độ.
							</p>
						)}
					</section>
				</div>
			</div>

			<footer className="hue-sources">
				<h2>Nguồn, giấy phép và giới hạn</h2>
				<ul>
					<li>
						Địa giới:{" "}
						<a href="https://data.humdata.org/dataset/cod-ab-vnm">
							OCHA COD-AB Việt Nam, HDX
						</a>
						, giấy phép{" "}
						<a href="https://creativecommons.org/licenses/by/3.0/igo/">
							CC BY 3.0 IGO
						</a>
						. Bản 18/02/2026, trích 40 đơn vị và hợp thành đường bao Huế. Không
						dùng phân định pháp lý.
					</li>
					<li>
						Dân số:{" "}
						<a href="https://sapnhap.bando.com.vn/">
							hồ sơ sắp xếp đơn vị hành chính 2025
						</a>
						, đơn vị người. Đây không phải số liệu tổng điều tra dân số hiện
						tại.
					</li>
					<li>
						Đường, kiệt và điểm: ©{" "}
						<a href="https://www.openstreetmap.org/copyright">
							OpenStreetMap contributors
						</a>
						, qua HOT Raw Data API (03/12/2026), theo{" "}
						<a href="https://opendatacommons.org/licenses/odbl/1-0/">
							ODbL 1.0
						</a>
						. Dữ liệu máy đọc được:{" "}
						<a href="/hue/roads.geojson">roads.geojson</a>,{" "}
						<a href="/hue/pois.geojson">pois.geojson</a>,{" "}
						<a href="/hue/companies.geojson">companies.geojson</a>.
					</li>
					<li>
						<a href="/hue/OSM.md">Phương pháp và độ phủ</a>: đếm đoạn đường,
						không phải số phố duy nhất. Nhiều lối đi không có tên nên không nhận
						diện được là kiệt.
					</li>
					<li>
						Điểm đại diện vùng không phải lối vào. Mẫu công ty chủ yếu thuộc
						ngành tôn thép, không phải danh bạ đăng ký kinh doanh và không xác
						nhận trụ sở hay tình trạng hoạt động. Số điểm ít có thể do thiếu dữ
						liệu, không chứng minh thiếu dịch vụ.
					</li>
				</ul>
			</footer>
		</main>
	);
}

function SelectionDetail({
	selection,
	collections,
}: {
	selection: Selection;
	collections: ReturnType<typeof collectionsFromLoad>;
}) {
	if (selection.dataset === "wards") {
		const detail = wardDetail(selection.feature, collections);
		return (
			<dl className="hue-facts">
				<div>
					<dt>Mã phường, xã</dt>
					<dd>{detail.code || "—"}</dd>
				</div>
				<div>
					<dt>Dân số hồ sơ</dt>
					<dd>
						{detail.population === null
							? "—"
							: `${formatCount(detail.population)} người`}
					</dd>
				</div>
				<div>
					<dt>Diện tích hồ sơ</dt>
					<dd>{formatAreaKm2(detail.areaKm2)}</dd>
				</div>
				<div>
					<dt>Điểm dịch vụ trong phường, xã</dt>
					<dd>
						{!collections.pois
							? "Chưa tải dữ liệu"
							: detail.pois
								? formatCount(detail.pois)
								: "Chưa ghi nhận địa điểm"}
					</dd>
				</div>
				<div>
					<dt>Điểm công ty (mẫu)</dt>
					<dd>
						{!collections.companies
							? "Chưa tải dữ liệu"
							: detail.companies
								? formatCount(detail.companies)
								: "Chưa có điểm trong mẫu"}
					</dd>
				</div>
				<div>
					<dt>Mã OCHA</dt>
					<dd>{detail.pcode ?? "—"}</dd>
				</div>
			</dl>
		);
	}

	if (selection.dataset === "companies" || selection.dataset === "pois") {
		return <PointDetail selection={selection} data={collections} />;
	}
	if (selection.dataset === "roads")
		return <RoadDetail selection={selection} data={collections} />;

	return (
		<dl className="hue-facts">
			<div>
				<dt>Phạm vi</dt>
				<dd>Hợp 40 phường, xã, không dùng phân định pháp lý</dd>
			</div>
		</dl>
	);
}
