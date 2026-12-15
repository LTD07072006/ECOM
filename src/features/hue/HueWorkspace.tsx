"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { HueMap } from "./HueMap";
import { bands, colors, type Layer, type Selection } from "./model";
import {
	cloneLoadMap,
	collectionsFromLoad,
	coordinatesLabel,
	type DatasetKey,
	datasetOrder,
	datasources,
	featureProperties,
	formatAreaKm2,
	formatCount,
	type LoadMap,
	type LoadState,
	osmHref,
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

function populationBandLabel(min: number, index: number): string {
	if (index === 0) return `Dưới ${formatCount(bands[1].min)}`;
	return `${formatCount(min)}+`;
}

export function HueWorkspace() {
	const [attempts, setAttempts] =
		useState<Record<DatasetKey, number>>(defaultAttempts);
	const city = useDataset("/hue/city.geojson", attempts.city);
	const wards = useDataset("/hue/wards.geojson", attempts.wards);
	const roads = useDataset("/hue/roads.geojson", attempts.roads);
	const pois = useDataset("/hue/pois.geojson", attempts.pois);
	const companies = useDataset("/hue/companies.geojson", attempts.companies);

	const loads: LoadMap = useMemo(() => {
		const next = cloneLoadMap({});
		next.city = city;
		next.wards = wards;
		next.roads = roads;
		next.pois = pois;
		next.companies = companies;
		return next;
	}, [city, wards, roads, pois, companies]);

	const collections = useMemo(() => collectionsFromLoad(loads), [loads]);

	const [visible, setVisible] =
		useState<Record<Layer, boolean>>(defaultVisible);
	const [selection, setSelection] = useState<Selection | null>(null);
	const [namedAlleyOnly, setNamedAlleyOnly] = useState(false);
	const [query, setQuery] = useState("");
	const [activeIndex, setActiveIndex] = useState(-1);

	const roadsForMap = useMemo(
		() => roadsForDisplay(collections, namedAlleyOnly),
		[collections, namedAlleyOnly],
	);

	const mapData = useMemo(
		() => ({ ...collections, roads: roadsForMap }),
		[collections, roadsForMap],
	);

	const index = useMemo(
		() => buildSearchIndex(collections, visible, { roads: roadsForMap }),
		[collections, visible, roadsForMap],
	);

	const results = useMemo(
		() => (normalizeText(query) ? searchResults(index, query) : []),
		[index, query],
	);

	const handleToggle = useCallback((layer: Layer) => {
		setVisible((current) => {
			const next = toggleLayer(current, layer);
			setSelection((active) => reconcileSelection(active, next));
			return next;
		});
	}, []);

	const handleNamedAlleyToggle = useCallback(() => {
		setNamedAlleyOnly((current) => {
			const next = !current;
			setSelection((active) => reconcileAlleyFilter(active, next));
			return next;
		});
	}, []);

	const handleSelect = useCallback((next: Selection | null) => {
		setSelection(next);
	}, []);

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
		<main className="hue-page">
			<header className="hue-hero">
				<p className="hue-eyebrow">Khảo sát địa bàn · 46 · Huế</p>
				<h1>Huế theo phường, xã, đường và điểm dịch vụ</h1>
				<p className="hue-lede">
					Bản đồ mở để tra từng phường, xã: dân số theo hồ sơ sắp xếp 2025, các
					tuyến đường và kiệt OpenStreetMap, điểm dịch vụ và một mẫu điểm công
					ty trong cùng đường bao thành phố.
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
								aria-controls="hue-search-results"
								aria-autocomplete="list"
								aria-activedescendant={
									activeIndex >= 0 ? `hue-result-${activeIndex}` : undefined
								}
								placeholder="Ví dụ: Phú Hội, Bến Nghé, công ty"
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
								? `Tìm thấy ${results.length} kết quả`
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
								checked={namedAlleyOnly}
								onChange={handleNamedAlleyToggle}
							/>
							<span>Chỉ giữ kiệt, ngõ, ngách có tên</span>
						</label>
						<p className="hue-hint">
							Lối đi không tên không nằm trong bộ lọc này vì không kiểm chứng
							được tên.
						</p>
					</section>

					<section
						className="hue-panel"
						aria-labelledby="hue-legend-heading"
						hidden={!visible.population}
					>
						<h2 id="hue-legend-heading">Dân số hồ sơ theo phường, xã</h2>
						<ul className="hue-legend">
							{bands.map((band, position) => (
								<li key={band.min}>
									<span
										aria-hidden="true"
										className="hue-swatch"
										style={{ background: band.color }}
									/>
									<span>{populationBandLabel(band.min, position)} người</span>
								</li>
							))}
						</ul>
						<p className="hue-hint">
							Quy mô dùng khi sắp xếp đơn vị hành chính, không phải số liệu tổng
							điều tra dân số.
						</p>
					</section>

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
					<div className="hue-map" role="group" aria-label="Bản đồ Huế">
						{datasetOrder.every((key) => loads[key]?.status === "failed") ? (
							<p className="hue-map-empty">
								Chưa tải được tệp dữ liệu nào. Dùng nút “Thử lại” trong danh
								sách tệp.
							</p>
						) : (
							<HueMap
								data={mapData}
								visible={visible}
								selection={selection}
								onSelect={handleSelect}
							/>
						)}
					</div>

					<section className="hue-detail" aria-labelledby="hue-detail-heading">
						<h2 id="hue-detail-heading">
							{selection ? "Chi tiết lựa chọn" : "Chọn một đối tượng"}
						</h2>
						{selection ? (
							selectionVisible ? (
								<>
									<p className="hue-focus">{focusLabel}</p>
									<SelectionDetail
										selection={selection}
										collections={collections}
									/>
									<button
										type="button"
										className="hue-clear"
										onClick={() => handleSelect(null)}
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
						. Dùng cho phân tích, không dùng phân định pháp lý.
					</li>
					<li>
						Dân số: hồ sơ phục vụ sắp xếp đơn vị hành chính 2025, đơn vị người.
						Đây không phải số liệu tổng điều tra dân số hiện tại.
					</li>
					<li>
						Đường, kiệt và điểm: ©{" "}
						<a href="https://www.openstreetmap.org/copyright">
							OpenStreetMap contributors
						</a>
						, qua HOT Raw Data API, theo{" "}
						<a href="https://opendatacommons.org/licenses/odbl/1-0/">
							ODbL 1.0
						</a>
						. Dữ liệu máy đọc được:{" "}
						<a href="/hue/roads.geojson">roads.geojson</a>,{" "}
						<a href="/hue/pois.geojson">pois.geojson</a>,{" "}
						<a href="/hue/companies.geojson">companies.geojson</a>.
					</li>
					<li>
						Đếm đoạn đường, không phải số phố duy nhất. Nhiều lối đi không có
						tên nên không nhận diện được là kiệt.
					</li>
					<li>
						Công ty là mẫu điểm OpenStreetMap, không phải danh bạ đăng ký kinh
						doanh và không xác nhận trụ sở hay tình trạng hoạt động. Số điểm ít
						có thể do thiếu dữ liệu, không chứng minh thiếu dịch vụ.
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
	const props = featureProperties(selection.feature);
	const href = osmHref(props.id);
	const coordinates = coordinatesLabel(selection.feature);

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
						{detail.hasPoints
							? `${formatCount(detail.pois)} địa điểm · ${formatCount(detail.companies)} điểm công ty`
							: "Chưa có điểm nào gắn mã này trong dữ liệu"}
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
		return (
			<dl className="hue-facts">
				<div>
					<dt>Nhóm</dt>
					<dd>{props.kind || "chưa phân loại"}</dd>
				</div>
				<div>
					<dt>Mã phường, xã</dt>
					<dd>{props.ward || "—"}</dd>
				</div>
				<div>
					<dt>Tọa độ (WGS84)</dt>
					<dd>{coordinates ?? "—"}</dd>
				</div>
				<div>
					<dt>Nguồn</dt>
					<dd>
						{href ? (
							<a href={href}>Xem đối tượng {props.id} trên OSM</a>
						) : (
							props.id || "—"
						)}
					</dd>
				</div>
				{selection.dataset === "companies" ? (
					<p className="hue-hint">
						Đây là điểm trong mẫu OpenStreetMap, không phải hồ sơ đăng ký kinh
						doanh.
					</p>
				) : null}
			</dl>
		);
	}

	if (selection.dataset === "roads") {
		return (
			<dl className="hue-facts">
				<div>
					<dt>Loại đường</dt>
					<dd>{props.kind || "—"}</dd>
				</div>
				<div>
					<dt>Kiệt, ngõ, ngách</dt>
					<dd>{props.alley ? "Có, theo tên" : "Không"}</dd>
				</div>
				<div>
					<dt>Mã đối tượng</dt>
					<dd>{props.id}</dd>
				</div>
				<div>
					<dt>Nguồn</dt>
					<dd>{href ? <a href={href}>Xem trên OSM</a> : "—"}</dd>
				</div>
				{props.name ? null : (
					<p className="hue-hint">
						Đoạn đường chưa có tên trong nguồn, nên không tìm được theo tên.
					</p>
				)}
			</dl>
		);
	}

	return (
		<dl className="hue-facts">
			<div>
				<dt>Phạm vi</dt>
				<dd>Hợp 40 phường, xã, không dùng phân định pháp lý</dd>
			</div>
		</dl>
	);
}
