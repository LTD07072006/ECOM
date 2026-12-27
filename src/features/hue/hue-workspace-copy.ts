/**
 * Huế workspace copy — every label the shell owns, in Vietnamese and English.
 * Pure data plus a placeholder filler, so parity and wording are unit testable.
 * Geographic names, codes and figures never pass through here.
 */
import type { Locale } from "../../lib/i18n/locale";
import type {
	BasemapSource,
	HiddenLayerReason,
	VietmapPurpose,
} from "./hue-display-policy";
import type { LayerOverviewState } from "./layer-overview";
import type { Layer } from "./model";

/** Detail sheet heights: collapsed, half and full. */
export const sheetSizeOrder = ["collapsed", "half", "full"] as const;
export type SheetSize = (typeof sheetSizeOrder)[number];

export type FooterPart = string | { label: string; href: string };
export type FooterItem = FooterPart[];

export type WorkspaceCopy = {
	heroTitle: string;
	heroLede: string;
	/** The one-line figures beside the title: units, roads, POI, businesses. */
	heroCounts: Record<"units" | "roads" | "pois" | "companies", string>;
	/** The folded rail's own switch, with the live layer count. */
	layersButton: string;
	jumpAnalytics: string;
	sourcesToggle: string;
	panels: {
		layers: string;
		wards: string;
		roads: string;
		points: string;
		files: string;
	};
	layersHint: string;
	layerLabels: Record<Layer, string>;
	alleyLabel: string;
	roadsScope: string;
	layerFooterHint: string;
	files: {
		ready: string;
		failed: string;
		failedShape: string;
		failedNetwork: string;
		loading: string;
		retry: string;
		emptyMap: string;
	};
	detail: {
		heading: string;
		emptyHeading: string;
		emptyHint: string;
		hiddenLayer: string;
		clear: string;
		unnamed: string;
		numberUnit: string;
		areaUnit: string;
		missing: string;
		notLoaded: string;
		noPois: string;
		noCompanies: string;
		wardCode: string;
		population: string;
		area: string;
		pois: string;
		companies: string;
		pcode: string;
		cityScope: string;
		cityScopeValue: string;
		sourceAndAdminIds: string;
		adminSource: string;
		adminSourceValue: string;
		featureId: string;
	};
	sheet: {
		handle: string;
		actions: {
			collapse: string;
			expand: string;
		};
		sizes: Record<SheetSize, string>;
	};
	readout: {
		center: string;
		cursor: string;
		selected: string;
		unpin: string;
		axis: string;
		copy: string;
		copied: string;
		copyGeoJson: string;
		copyGeoJsonLabel: string;
		copiedGeoJson: string;
		/** The one-tap switch's accessible name, filled with the format it shows. */
		format: string;
		/** The camera's scale, filled with the zoom level. */
		zoom: string;
	};
	sources: {
		heading: string;
		items: FooterItem[];
	};
	labels: {
		on: string;
		off: string;
		toggleAria: string;
		overlayNote: string;
	};
	basemapMenu: {
		label: string;
		loading: string;
		fallback: string;
		retry: string;
		resetDefaults: string;
		customInOriginal: string;
		temporaryLightOverride: string;
		sources: Record<BasemapSource, { name: string; description: string }>;
		unavailable: Record<BasemapSource, string>;
	};
	vietmapModes: {
		groupLabel: string;
		items: Record<VietmapPurpose, { label: string; description: string }>;
	};
	hiddenReasons: Record<HiddenLayerReason, string>;
	overlapPicker: {
		title: string;
		hint: string;
		close: string;
	};
	layerOverview: {
		countSingle: string;
		countPair: string;
		countUnavailable: string;
		metaLine: string;
		states: Record<LayerOverviewState, string>;
		zoomFrom: string;
		labelsFrom: string;
		pinFrom: string;
		explainSummary: string;
		reconcilePois: string;
		reconcileCafes: string;
		reconcileCompanies: string;
		reconcilePopulation: string;
		reconcileUnavailable: string;
	};
};

const vi: WorkspaceCopy = {
	// The short name: the hero is one 40 px row above a full-viewport map.
	heroTitle: "Thị trường TP. Huế",
	heroLede:
		"Khảo sát 40 phường, xã theo dân số (tổng hồ sơ hành chính), mạng đường, điểm dịch vụ và 772 cơ sở mẫu (10 điểm công ty OSM, 762 cơ sở Overture Places; trong đó 38 DN xác minh VietQR/GDT).",
	heroCounts: {
		units: "{count} phường/xã",
		roads: "{count} đoạn đường",
		pois: "{count} POI",
		companies: "{count} cơ sở kinh doanh mẫu",
	},
	layersButton: "Lớp ({on}/{total})",
	jumpAnalytics: "Biểu đồ & số liệu",
	sourcesToggle: "Nguồn & chú giải",
	panels: {
		layers: "Lớp dữ liệu",
		wards: "Phường, xã",
		roads: "Đường và kiệt",
		points: "Điểm dịch vụ, công ty và cơ sở",
		files: "Tệp dữ liệu",
	},
	layersHint: "Bật, tắt từng lớp. Tắt lớp đang chọn sẽ bỏ lựa chọn.",
	layerLabels: {
		city: "Đường bao thành phố",
		wards: "Phường, xã",
		roads: "Đường và kiệt",
		pois: "Địa điểm, dịch vụ",
		population: "Tô màu theo dân số hồ sơ",
		companies: "Công ty và cơ sở",
	},
	alleyLabel: "Chỉ giữ kiệt, ngõ, ngách có tên",
	roadsScope: "{shown} / {total} đoạn đường",
	layerFooterHint:
		"Phóng to để xem tên địa điểm và các kiệt nét đứt màu hồng. Từ mức 13, vòng tím đánh dấu công ty OSM, vòng chàm đánh dấu cơ sở Overture. Chấm màu là điểm dịch vụ.",
	files: {
		ready: "{count} đối tượng",
		failed: "Lỗi: {message}",
		failedShape: "Định dạng tệp dữ liệu bản đồ không hợp lệ",
		failedNetwork: "Không tải được tệp",
		loading: "Đang tải…",
		retry: "Thử lại",
		emptyMap:
			"Chưa tải được tệp dữ liệu nào. Dùng nút “Thử lại” trong danh sách tệp.",
	},
	detail: {
		heading: "Chi tiết lựa chọn",
		emptyHeading: "Chọn một đối tượng",
		emptyHint:
			"Bấm vào bản đồ hoặc chọn trong kết quả tìm kiếm để xem dân số, điểm dịch vụ và tọa độ.",
		hiddenLayer: "Lớp của đối tượng đang tắt, nên lựa chọn được bỏ.",
		clear: "Bỏ lựa chọn",
		unnamed: "Đối tượng chưa có tên",
		numberUnit: "{count} người",
		areaUnit: "{value} km²",
		missing: "—",
		notLoaded: "Chưa tải dữ liệu",
		noPois: "Chưa ghi nhận địa điểm",
		noCompanies: "Chưa ghi nhận công ty hay cơ sở",
		wardCode: "Mã phường, xã",
		population: "Dân số",
		area: "Diện tích hồ sơ",
		pois: "Điểm dịch vụ (có tên / tổng)",
		companies: "Cơ sở kinh doanh mẫu",
		pcode: "Mã OCHA",
		cityScope: "Phạm vi",
		cityScopeValue: "Hợp 40 phường, xã, không dùng phân định pháp lý",
		sourceAndAdminIds: "Nguồn & mã hành chính",
		adminSource: "Nguồn địa giới & hồ sơ",
		adminSourceValue: "OCHA COD-AB · Hồ sơ hành chính",
		featureId: "Mã đối tượng",
	},
	sheet: {
		handle: "Đổi chiều cao bảng chi tiết",
		actions: {
			collapse: "Thu gọn",
			expand: "Mở rộng",
		},
		sizes: {
			collapsed: "Thu gọn",
			half: "Một nửa",
			full: "Toàn màn hình",
		},
	},
	// The readout is pasted into other maps, so the axes are named outright.
	readout: {
		center: "Tâm bản đồ",
		cursor: "Con trỏ",
		selected: "Điểm đã chọn",
		unpin: "Bỏ ghim điểm",
		axis: "Vĩ độ {lat}, kinh độ {lon}",
		copy: "Sao chép",
		copied: "Đã chép tọa độ",
		copyGeoJson: "GeoJSON",
		copyGeoJsonLabel: "Sao chép GeoJSON [kinh độ, vĩ độ]",
		copiedGeoJson: "Đã chép GeoJSON",
		format: "Đổi sang định dạng {mode}",
		zoom: "Mức thu phóng {zoom}",
	},
	sources: {
		heading: "Nguồn, giấy phép và giới hạn",
		items: [
			[
				"Địa giới: ",
				{
					label: "OCHA COD-AB Việt Nam, HDX",
					href: "https://data.humdata.org/dataset/cod-ab-vnm",
				},
				", giấy phép ",
				{
					label: "CC BY 3.0 IGO",
					href: "https://creativecommons.org/licenses/by/3.0/igo/",
				},
				". Bản 18/02/2026, trích 40 đơn vị và hợp thành đường bao Huế. Không dùng phân định pháp lý.",
			],
			[
				"Dân số: ",
				{
					label: "hồ sơ sắp xếp đơn vị hành chính",
					href: "https://sapnhap.bando.com.vn/",
				},
				", đơn vị người. Đây không phải số liệu tổng điều tra dân số hiện tại.",
			],
			[
				"Đường, kiệt và điểm: © ",
				{
					label: "OpenStreetMap contributors",
					href: "https://www.openstreetmap.org/copyright",
				},
				", qua HOT Raw Data API (03/12/2026), theo ",
				{
					label: "ODbL 1.0",
					href: "https://opendatacommons.org/licenses/odbl/1-0/",
				},
				". Dữ liệu máy đọc được: ",
				{ label: "roads.geojson", href: "/hue/roads.geojson" },
				", ",
				{ label: "pois.geojson", href: "/hue/pois.geojson" },
				", ",
				{ label: "companies.geojson", href: "/hue/companies.geojson" },
				".",
			],
			[
				"Công ty và cơ sở bổ sung: ",
				{
					label: "Overture Maps Places",
					href: "https://docs.overturemaps.org/guides/places/",
				},
				" (18/11/2026) và OSM: 772 điểm mẫu (762 Overture, 10 OSM; gồm 38 DN xác minh VietQR/GDT; 179 điểm chờ duyệt gồm 170 Overture và 9 OSM), nguồn meta và Overture, theo ",
				{
					label: "CDLA-Permissive-2.0",
					href: "/hue/CDLA-Permissive-2.0.txt",
				},
				". Tệp kết hợp vẫn phát hành theo ODbL 1.0.",
			],
			[
				{ label: "Phương pháp và độ phủ", href: "/hue/OSM.md" },
				": đếm đoạn đường, không phải số phố duy nhất. Nhiều lối đi không có tên nên không nhận diện được là kiệt.",
			],
			[
				"Điểm đại diện vùng không phải lối vào. Công ty và cơ sở là điểm nguồn ghi nhận, không phải danh bạ đăng ký kinh doanh: không xác nhận mặt bằng, quy mô hay tình trạng hoạt động và không tính thành pháp nhân. Ngành do nguồn gán và có thể sai; số điểm ít có thể do thiếu dữ liệu, không chứng minh thiếu dịch vụ.",
			],
		],
	},
	labels: {
		on: "Nhãn bổ sung: bật",
		off: "Nhãn bổ sung: tắt",
		toggleAria: "Bật hoặc tắt nhãn lớp dữ liệu bổ sung",
		overlayNote:
			"Chỉ bật/tắt nhãn bổ sung của các lớp dữ liệu phân tích (phường/xã, POI, doanh nghiệp, đường, số nhà); không ảnh hưởng chữ vẽ sẵn trong nền raster VIETMAP.",
	},
	basemapMenu: {
		label: "Nguồn nền",
		loading: "Đang tải…",
		fallback: "Đang dùng dự phòng",
		retry: "Thử lại",
		resetDefaults: "Khôi phục mặc định",
		customInOriginal: "Đang tuỳ chỉnh lớp trên nền Nguyên bản",
		temporaryLightOverride: "Chế độ Nguyên bản tạm dùng nền sáng trung tính",
		sources: {
			vietmap: {
				name: "VIETMAP",
				description: "Bản đồ đường phố và địa danh Việt Nam",
			},
			wemap: {
				name: "WeMap",
				description: "Bản đồ vector WeMap trực tuyến",
			},
			local: {
				name: "Nền nội bộ",
				description: "Ranh giới phường, xã và đường nội bộ",
			},
		},
		unavailable: {
			vietmap: "Chưa cấu hình VIETMAP",
			wemap: "Chưa cấu hình WeMap",
			local: "Nền nội bộ không khả dụng",
		},
	},
	vietmapModes: {
		groupLabel: "Chế độ hiển thị VIETMAP",
		items: {
			original: {
				label: "Nguyên bản",
				description:
					"Chỉ hiển thị nền VIETMAP nguyên gốc, ẩn lớp dữ liệu phân tích.",
			},
			explore: {
				label: "Khám phá",
				description:
					"Mặc định ẩn đường OSM và vùng dân số. Cơ sở mẫu hiện khi tìm kiếm, lọc ngành hoặc chọn cơ sở.",
			},
			analysis: {
				label: "Phân tích",
				description: "Ưu tiên lớp tô màu dân số, vùng và đầy đủ điểm dữ liệu.",
			},
		},
	},
	hiddenReasons: {
		"mode-original": "Ẩn ở chế độ Nguyên bản",
		"vietmap-explore-default": "Mặc định tắt trên VIETMAP Khám phá",
		"user-off": "Đang tắt",
		"zoom-threshold": "Ẩn theo mức zoom",
		"data-loading": "Đang tải dữ liệu",
	},
	overlapPicker: {
		title: "Chọn cơ sở tại vị trí này",
		hint: "Nhiều điểm cùng tọa độ. Mỗi điểm vẫn giữ vị trí gốc.",
		close: "Đóng danh sách chọn",
	},
	layerOverview: {
		countSingle: "{total} {unit}",
		countPair: "{visible} / {total}",
		countUnavailable: "—",
		metaLine: "{unit} · {source} · {period}",
		states: {
			loading: "Đang tải",
			failed: "Lỗi tải",
			missing: "Chưa có dữ liệu",
			hidden: "Đang tắt",
			"zoom-gated": "Khi phóng to",
			active: "Đang hiện",
		},
		zoomFrom: "Hiện từ mức {zoom}",
		labelsFrom: "Nhãn từ mức {zoom}",
		pinFrom: "Ghim từ mức {zoom}",
		explainSummary: "Đối chiếu số liệu",
		reconcilePois: "POI OSM: {named} có tên / {total} tổng bản ghi.",
		reconcileCafes:
			"Quán cà phê OSM: {named} có tên / {total} tổng ({unnamed} bản ghi thiếu tên chưa hiện ghim).",
		reconcileCompanies:
			"Cơ sở kinh doanh: {total} điểm ({verified} xác minh VietQR/GDT, {reference} tham khảo, {review} đang rà soát).",
		reconcilePopulation:
			"Dân số hồ sơ: {populated} / {total} phường, xã có dữ liệu.",
		reconcileUnavailable: "Chưa đủ dữ liệu để đối chiếu.",
	},
};

const en: WorkspaceCopy = {
	heroTitle: "Huế city market",
	heroLede:
		"A study of 40 wards and communes: administrative population (record total), the road network, service points and 772 sample establishments (10 OSM company points, 762 Overture establishments; 38 VietQR/GDT-verified active businesses).",
	heroCounts: {
		units: "{count} wards/communes",
		roads: "{count} road segments",
		pois: "{count} POI",
		companies: "{count} sample establishments",
	},
	layersButton: "Layers ({on}/{total})",
	jumpAnalytics: "Charts and figures",
	sourcesToggle: "Sources and notes",
	panels: {
		layers: "Map layers",
		wards: "Wards and communes",
		roads: "Roads and alleys",
		points: "Service, business and site points",
		files: "Data files",
	},
	layersHint:
		"Switch each layer on or off. Turning off the selected layer clears the selection.",
	layerLabels: {
		city: "City outline",
		wards: "Wards and communes",
		roads: "Roads and alleys",
		pois: "Places and services",
		population: "Fill by profile population",
		companies: "Businesses and sites",
	},
	alleyLabel: "Keep only named alleys and lanes",
	roadsScope: "{shown} / {total} road segments",
	layerFooterHint:
		"Zoom in for place names and the dashed pink alleys. From zoom 13, purple rings show OSM company points and indigo rings show Overture establishments. Coloured dots mark services.",
	files: {
		ready: "{count} features",
		failed: "Error: {message}",
		failedShape: "The map data file format is invalid",
		failedNetwork: "The file could not be loaded",
		loading: "Loading…",
		retry: "Retry",
		emptyMap: "No data file loaded. Use “Retry” in the file list.",
	},
	detail: {
		heading: "Selection details",
		emptyHeading: "Pick a feature",
		emptyHint:
			"Click the map or pick a search result to see population, service points and coordinates.",
		hiddenLayer:
			"The layer for this feature is off, so the selection was cleared.",
		clear: "Clear selection",
		unnamed: "Unnamed feature",
		numberUnit: "{count} people",
		areaUnit: "{value} km²",
		missing: "—",
		notLoaded: "Not loaded yet",
		noPois: "No places recorded",
		noCompanies: "No businesses or sites recorded",
		wardCode: "Ward or commune code",
		population: "Population",
		area: "Profile area",
		pois: "Service points (named / total)",
		companies: "Sample establishments",
		pcode: "OCHA code",
		cityScope: "Scope",
		cityScopeValue: "Union of 40 wards and communes, not a legal delimitation",
		sourceAndAdminIds: "Source & admin IDs",
		adminSource: "Boundary & profile source",
		adminSourceValue: "OCHA COD-AB · Administrative profile",
		featureId: "Feature ID",
	},
	sheet: {
		handle: "Resize the detail panel",
		actions: {
			collapse: "Collapse",
			expand: "Expand",
		},
		sizes: {
			collapsed: "Collapsed",
			half: "Half height",
			full: "Full height",
		},
	},
	readout: {
		center: "Map center",
		cursor: "Cursor",
		selected: "Selected point",
		unpin: "Unpin point",
		axis: "Latitude {lat}, longitude {lon}",
		copy: "Copy",
		copied: "Coordinates copied",
		copyGeoJson: "GeoJSON",
		copyGeoJsonLabel: "Copy GeoJSON [lon, lat]",
		copiedGeoJson: "GeoJSON copied",
		format: "Switch to {mode}",
		zoom: "Zoom level {zoom}",
	},
	sources: {
		heading: "Sources, licences and limits",
		items: [
			[
				"Boundaries: ",
				{
					label: "OCHA COD-AB Viet Nam, HDX",
					href: "https://data.humdata.org/dataset/cod-ab-vnm",
				},
				", licence ",
				{
					label: "CC BY 3.0 IGO",
					href: "https://creativecommons.org/licenses/by/3.0/igo/",
				},
				". Version 18/02/2026, 40 units extracted and merged into the Huế outline. Not a legal delimitation.",
			],
			[
				"Population: ",
				{
					label: "administrative reorganisation profiles",
					href: "https://sapnhap.bando.com.vn/",
				},
				", unit: people. This is not a current census figure.",
			],
			[
				"Roads, alleys and points: © ",
				{
					label: "OpenStreetMap contributors",
					href: "https://www.openstreetmap.org/copyright",
				},
				", via the HOT Raw Data API (03/12/2026), under ",
				{
					label: "ODbL 1.0",
					href: "https://opendatacommons.org/licenses/odbl/1-0/",
				},
				". Machine-readable data: ",
				{ label: "roads.geojson", href: "/hue/roads.geojson" },
				", ",
				{ label: "pois.geojson", href: "/hue/pois.geojson" },
				", ",
				{ label: "companies.geojson", href: "/hue/companies.geojson" },
				".",
			],
			[
				"Additional businesses and sites: ",
				{
					label: "Overture Maps Places",
					href: "https://docs.overturemaps.org/guides/places/",
				},
				" (18/11/2026) and OSM: 772 sample points (762 Overture, 10 OSM; 38 VietQR/GDT-verified active businesses; 179 under review comprising 170 Overture and 9 OSM), meta and Overture sources, under ",
				{
					label: "CDLA-Permissive-2.0",
					href: "/hue/CDLA-Permissive-2.0.txt",
				},
				". The combined file stays under ODbL 1.0.",
			],
			[
				{ label: "Method and coverage", href: "/hue/OSM.md" },
				": road segments are counted, not unique streets. Many lanes have no name, so they cannot be identified as alleys.",
			],
			[
				"A representative point is not an entrance. Businesses and sites are points the sources record, not a business registry: neither premises, scale nor trading status is confirmed, and the points are not counted as legal entities. The source-assigned industry can be wrong; few points may mean thin data, not missing services.",
			],
		],
	},
	labels: {
		on: "Extra labels: on",
		off: "Extra labels: off",
		toggleAria: "Turn analysis overlay labels on or off",
		overlayNote:
			"Toggles analysis overlay labels (wards, POIs, companies, roads, house numbers) only; text baked into VIETMAP raster tiles stays unchanged.",
	},
	basemapMenu: {
		label: "Basemap source",
		loading: "Loading…",
		fallback: "Using fallback",
		retry: "Retry",
		resetDefaults: "Reset defaults",
		customInOriginal: "Custom overlays active in Original mode",
		temporaryLightOverride:
			"Original mode temporarily uses neutral light style",
		sources: {
			vietmap: {
				name: "VIETMAP",
				description: "Vietnam street and place map tiles",
			},
			wemap: {
				name: "WeMap",
				description: "Online WeMap vector basemap",
			},
			local: {
				name: "Local basemap",
				description: "Built-in wards and street geometry",
			},
		},
		unavailable: {
			vietmap: "VIETMAP is not configured",
			wemap: "WeMap is not configured",
			local: "Local basemap unavailable",
		},
	},
	vietmapModes: {
		groupLabel: "VIETMAP display mode",
		items: {
			original: {
				label: "Original",
				description: "Clean VIETMAP basemap with analysis overlays hidden.",
			},
			explore: {
				label: "Explore",
				description:
					"OSM roads and population shading are off by default. Sample businesses appear on search, industry filter or business selection.",
			},
			analysis: {
				label: "Analysis",
				description:
					"Emphasizes ward choropleth, boundaries, and full data layers.",
			},
		},
	},
	hiddenReasons: {
		"mode-original": "Hidden in Original mode",
		"vietmap-explore-default": "Off by default in VIETMAP Explore",
		"user-off": "Turned off",
		"zoom-threshold": "Hidden at this zoom level",
		"data-loading": "Loading data",
	},
	overlapPicker: {
		title: "Select establishment at this location",
		hint: "Several points share these coordinates. Each one keeps its source position.",
		close: "Close chooser",
	},
	layerOverview: {
		countSingle: "{total} {unit}",
		countPair: "{visible} / {total}",
		countUnavailable: "—",
		metaLine: "{unit} · {source} · {period}",
		states: {
			loading: "Loading",
			failed: "Load error",
			missing: "No data",
			hidden: "Off",
			"zoom-gated": "Zoom-gated",
			active: "Shown",
		},
		zoomFrom: "From zoom {zoom}",
		labelsFrom: "Labels zoom {zoom}+",
		pinFrom: "Pins zoom {zoom}+",
		explainSummary: "Data counts",
		reconcilePois: "OSM POIs: {named} named / {total} total records.",
		reconcileCafes:
			"OSM cafés: {named} named / {total} total ({unnamed} unnamed records omitted from pins).",
		reconcileCompanies:
			"Businesses & sites: {total} records ({verified} VietQR/GDT-verified, {reference} reference, {review} under review).",
		reconcilePopulation:
			"Profile population: {populated} / {total} wards with data.",
		reconcileUnavailable: "Not enough data loaded to reconcile yet.",
	},
};

export const workspaceCopy: Record<Locale, WorkspaceCopy> = { vi, en };

/** Fill `{name}` placeholders; unknown names are left untouched. */
export function fill(
	template: string,
	params: Record<string, string | number>,
): string {
	return template.replace(/\{(\w+)\}/g, (match, name: string) =>
		Object.hasOwn(params, name) ? String(params[name]) : match,
	);
}

/** Load failures the panel localises; HTTP status codes pass through as they are. */
export const failureCodes = {
	shape: "ERR_SHAPE",
	network: "ERR_NETWORK",
} as const;

export function failureText(copy: WorkspaceCopy, message: string): string {
	if (message === failureCodes.shape) return copy.files.failedShape;
	if (message === failureCodes.network) return copy.files.failedNetwork;
	return fill(copy.files.failed, { message });
}
