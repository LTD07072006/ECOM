/**
 * Bilingual VI/EN guide for the Huế V5 workspace.
 *
 * Every label quoted here is taken from the live components in this folder
 * (`TopSitesPanel`, `ExportPdf`, `Compare`, `Fieldwork`, `Customers`,
 * `Atlas`, `Heritage`, `HueWorkspace`), so the walkthrough never sends a
 * reader to a button that does not exist. Pure data: no React, no DOM.
 */

/** [Vietnamese, English] */
export type Bilingual = readonly [string, string];

export type GuideLink = {
	href: string;
	label: Bilingual;
	external?: boolean;
};

export type GuideControl = Bilingual;

export type GuideStep = {
	title: Bilingual;
	text: Bilingual;
	controls?: readonly GuideControl[];
};

export type GuideBlock =
	| { kind: "p"; text: Bilingual }
	| {
			kind: "callout";
			tone: "note" | "warn" | "tip";
			title: Bilingual;
			text: Bilingual;
	  }
	| { kind: "steps"; items: readonly GuideStep[] }
	| { kind: "bullets"; items: readonly Bilingual[] }
	| {
			kind: "cards";
			items: readonly {
				title: Bilingual;
				text: Bilingual;
				meta?: Bilingual;
			}[];
	  }
	| { kind: "links"; items: readonly GuideLink[] };

export type GuideSection = {
	id: string;
	kicker: Bilingual;
	nav: Bilingual;
	title: Bilingual;
	lede?: Bilingual;
	blocks: readonly GuideBlock[];
};

export const guideMeta = {
	eyebrow: ["Hướng dẫn sử dụng", "User guide"] as Bilingual,
	title: ["Hướng dẫn sử dụng · Bản đồ Huế", "Huế Map User Guide"] as Bilingual,
	lede: [
		"Sáu trang và hai quy trình chính: xem bản đồ, chọn địa bàn, đếm khách hàng, so sánh A/B/C, tìm Top 5, xuất PDF nâng cao, rồi mang kết quả sang Thực địa hoặc tra cứu Bản sắc Huế.",
		"Six routes and two core workflows: read the map, pick areas, count customers, compare A/B/C, find the Top 5, export an advanced PDF, then carry the result to Fieldwork or browse Huế heritage.",
	] as Bilingual,
	note: [
		"Nội dung bám theo nhãn và luồng thao tác trên giao diện hiện tại. Số liệu chỉ hiện khi lớp dữ liệu tải xong; ô thiếu ghi “Chưa có số liệu”, “Chưa tải dữ liệu”, “—”, hoặc “Chưa có dữ liệu” trong báo cáo, không phải 0.",
		"This guide follows the labels and flows in the current interface. Figures appear only after their layer loads; a missing field reads “No data”, “Not loaded yet”, “—”, or “No data yet” in a report, never 0.",
	] as Bilingual,
	tocTitle: ["Mục lục", "Contents"] as Bilingual,
	tocLabel: ["Mục lục hướng dẫn Huế", "Huế guide contents"] as Bilingual,
	backToTop: ["Lên đầu trang", "Back to top"] as Bilingual,
	buttonsLabel: ["Nút & nhãn", "Buttons & labels"] as Bilingual,
	linksLabel: ["Mở tiếp", "Open next"] as Bilingual,
	quickLinksLabel: ["Đường dẫn nhanh", "Quick links"] as Bilingual,
	footer: [
		"Trang hướng dẫn nằm ngoài sáu trang nghiên cứu. Dữ liệu và bản đồ chỉ dùng cho sàng lọc ban đầu; luôn khảo sát thực địa trước khi cam kết.",
		"This guide sits outside the six study routes. Data and maps support initial screening only; always verify on site before committing.",
	] as Bilingual,
} as const;

const routeLinks: Record<string, GuideLink> = {
	map: { href: "/hue", label: ["Mở Bản đồ Huế", "Open the Huế map"] },
	atlas: { href: "/hue/atlas", label: ["Mở Địa bàn", "Open Areas"] },
	customers: {
		href: "/hue/customers",
		label: ["Mở Khách hàng", "Open Customers"],
	},
	compare: { href: "/hue/compare", label: ["Mở Mặt bằng", "Open Sites"] },
	fieldwork: {
		href: "/hue/fieldwork",
		label: ["Mở Thực địa", "Open Fieldwork"],
	},
	heritage: {
		href: "/hue/heritage",
		label: ["Mở Bản sắc Huế", "Open Huế heritage"],
	},
	guide: {
		href: "/hue/guide",
		label: ["Trang hướng dẫn này", "This guide page"],
	},
	credits: {
		href: "/credits",
		label: ["Nguồn dữ liệu & giấy phép", "Data credits & licences"],
	},
	privacy: {
		href: "/privacy/inquiries",
		label: ["Quyền riêng tư", "Privacy notice"],
	},
	status: {
		href: "/inquiries/status",
		label: ["Tra cứu yêu cầu hỗ trợ", "Track a support request"],
	},
	osmMethod: {
		href: "/hue/OSM.md",
		label: ["Phương pháp & độ phủ OSM", "OSM method & coverage"],
	},
	osmCopyright: {
		href: "https://www.openstreetmap.org/copyright",
		label: [
			"OpenStreetMap contributors (ODbL)",
			"OpenStreetMap contributors (ODbL)",
		],
		external: true,
	},
	overture: {
		href: "https://docs.overturemaps.org/guides/places/",
		label: ["Overture Maps Places", "Overture Maps Places"],
		external: true,
	},
	ocha: {
		href: "https://data.humdata.org/dataset/cod-ab-vnm",
		label: ["OCHA COD-AB Việt Nam (HDX)", "OCHA COD-AB Viet Nam (HDX)"],
		external: true,
	},
};

export const guideSections: readonly GuideSection[] = [
	{
		id: "bat-dau",
		kicker: ["Bắt đầu", "Start"],
		nav: ["Bắt đầu nhanh", "Quick start"],
		title: ["Bắt đầu nhanh trong 5 phút", "Quick start in 5 minutes"],
		lede: [
			"Đây là vòng thao tác chính: chọn cà phê, bán kính 500 m và phạm vi, tìm tối đa 5 điểm, chọn 2–3 điểm đưa vào A/B/C, xuất PDF rồi chuyển sang Thực địa.",
			"This is the main loop: choose coffee, a 500 m radius and a scope, find up to five sites, send two or three into A/B/C, export the PDF and continue to Fieldwork.",
		],
		blocks: [
			{
				kind: "steps",
				items: [
					{
						title: ["Chọn đầu vào", "Set the inputs"],
						text: [
							"Mở “Mặt bằng”. Ở thanh công cụ chọn “Ngành so sánh” (ví dụ Cà phê), bấm bán kính “500 m”, rồi mở “Tìm Top 5” và chọn “Phạm vi lọc tâm” là “Toàn TP Huế” hoặc một phường, xã. Nếu đang ở “Đi bộ 5/10/15 phút”, bấm “Chuyển sang bán kính” khi được nhắc.",
							"Open “Sites”. In the toolbar choose “Industry compared” (for example Coffee), click the “500 m” radius, then open “Find Top 5” and set “Candidate-centre scope” to “All of Huế city” or one ward or commune. If you are in “Walking 5/10/15 min”, click “Switch to radius” when prompted.",
						],
						controls: [
							["Mặt bằng", "Sites"],
							["Ngành so sánh", "Industry compared"],
							["500 m", "500 m"],
							["Tìm Top 5", "Find Top 5"],
							["Phạm vi lọc tâm", "Candidate-centre scope"],
						] as const,
					},
					{
						title: ["Tìm tối đa 5 điểm", "Find up to five sites"],
						text: [
							"Bấm “Tìm vị trí”. Nếu lớp đường chưa nạp, bảng hiện “Đang tải lớp đường…” rồi tự chạy tiếp sau khi tải xong; có thể dừng bằng “Hủy”. Khi chạy sẽ thấy tiến độ “Đang chấm x/y”.",
							"Click “Find sites”. If the road layer is not loaded yet, the panel shows “Loading the road layer…” and continues automatically once it arrives; “Cancel” stops it. While running you see “Scoring x/y”.",
						],
						controls: [
							["Tìm vị trí", "Find sites"],
							["Hủy", "Cancel"],
						] as const,
					},
					{
						title: [
							"Đưa 2–3 điểm vào A/B/C",
							"Send two or three sites to A/B/C",
						],
						text: [
							"Mở “Chi tiết” để xem tọa độ WGS84, ba trục điểm, số đối thủ và lý do; bấm “Chọn so sánh” theo thứ tự bạn muốn (tối đa ba). Kiểm tra dòng ánh xạ kiểu “#2 → A”, rồi bấm “Đưa vào so sánh”. Nếu đã có A/B/C hoặc số liệu tài chính, xác nhận “Thay thế A/B/C”; nếu không, chọn “Giữ nguyên”.",
							"Open “Details” for WGS84 coordinates, three axis scores, opponent count and reasons; click “Select for comparison” in the order you want (up to three). Check the mapping line such as “#2 → A”, then click “Send to comparison”. If A/B/C or financial inputs already exist, confirm “Replace A/B/C”; otherwise choose “Keep as is”.",
						],
						controls: [
							["Chi tiết", "Details"],
							["Chọn so sánh", "Select for comparison"],
							["Đưa vào so sánh", "Send to comparison"],
							["Thay thế A/B/C", "Replace A/B/C"],
						] as const,
					},
					{
						title: ["Xuất PDF nâng cao", "Export the advanced PDF"],
						text: [
							"Sang tab “Báo cáo” bấm “Tải PDF nâng cao”, hoặc bấm “Tải PDF từ kết quả này” ngay dưới bảng Top 5. Trong hộp “Xuất báo cáo PDF” chọn các phần cần đưa vào rồi bấm “Tải PDF”.",
							"Go to the “Print Report” tab and click “Download advanced PDF”, or click “Download PDF from these results” directly under the Top 5 list. In the “Export PDF report” dialog choose the sections to include, then click “Download PDF”.",
						],
						controls: [
							["Báo cáo", "Print Report"],
							["Tải PDF nâng cao", "Download advanced PDF"],
							["Tải PDF từ kết quả này", "Download PDF from these results"],
							["Tải PDF", "Download PDF"],
						] as const,
					},
					{
						title: ["Mang sang Thực địa", "Carry on to Fieldwork"],
						text: [
							"Ở kết luận Mặt bằng bấm “Chuyển sang Thực địa”. Trang Thực địa hiện “Đã tiếp nhận từ So sánh mặt bằng” và chỉ tạo phiếu khi bạn xác nhận “Tạo phiếu từ N điểm”; dữ liệu chi phí riêng tư không được chuyển qua URL.",
							"From the Sites verdict click “Send to Fieldwork”. Fieldwork shows “Received from Site Comparison” and only creates a sheet when you confirm “Create sheet from N sites”; private financial data is never passed in the URL.",
						],
						controls: [
							["Chuyển sang Thực địa", "Send to Fieldwork"],
							["Tạo phiếu từ N điểm", "Create sheet from N sites"],
						] as const,
					},
				],
			},
			{
				kind: "callout",
				tone: "note",
				title: ["Không tự tạo gì", "Nothing is created by itself"],
				text: [
					"Xem bản đồ, chạy Top 5 hay mở PDF không ghi yêu cầu hỗ trợ, không tạo phiếu thực địa và không gửi khảo sát. Chỉ nút gửi trong luồng Yêu cầu hỗ trợ hoặc xác nhận tạo phiếu mới tạo bản ghi.",
					"Reading the map, running Top 5 or opening the PDF does not file a support request, create a fieldwork sheet or submit a survey. Only the send action in the support request flow or an explicit sheet confirmation creates a record.",
				],
			},
			{
				kind: "links",
				items: [
					routeLinks.map,
					routeLinks.customers,
					routeLinks.compare,
					routeLinks.fieldwork,
					routeLinks.heritage,
				],
			},
		],
	},
	{
		id: "route-map",
		kicker: ["Trang 1/6", "Route 1/6"],
		nav: ["Bản đồ Huế", "Huế map"],
		title: [
			"Bản đồ Huế: tra cứu, tìm kiếm và đo đạc",
			"Huế map: find, read and measure",
		],
		lede: [
			"Trang /hue mở bằng bản đồ toàn thành phố, thanh tìm kiếm và nút “Lớp (…/6)”. Đây là nơi tra cứu dữ liệu nền trước khi phân tích.",
			"The /hue page opens on the whole-city map, the search bar and the “Layers (…/6)” button. Use it to read the underlying data before analysing.",
		],
		blocks: [
			{
				kind: "steps",
				items: [
					{
						title: ["Chọn chế độ nghiên cứu", "Choose the research mode"],
						text: [
							"Ba nút đầu trang “Bản đồ”, “Chấm vị trí”, “Khám phá Huế” đổi nội dung quanh bản đồ. Ở “Chấm vị trí”, bấm “Đặt ghim trên bản đồ” để thêm tối đa ba điểm A/B/C; “Hủy đặt ghim” dừng chế độ, “Xem bảng so sánh” mở phần tổng hợp còn “Xem chủ đề” quay lại bản đồ chủ đề.",
							"The three header buttons “Map”, “Site screening”, “Discover Huế” change what surrounds the map. In “Site screening”, click “Drop a pin on the map” to add up to three A/B/C sites; “Cancel pin” exits, “View comparison” opens the summary and “View topics” returns to the themed map.",
						],
						controls: [
							["Bản đồ", "Map"],
							["Chấm vị trí", "Site screening"],
							["Đặt ghim trên bản đồ", "Drop a pin on the map"],
							["Hủy đặt ghim", "Cancel pin"],
						] as const,
					},
					{
						title: [
							"Tìm phường, xã, đường hoặc điểm",
							"Find a ward, street or place",
						],
						text: [
							"Gõ vào ô có gợi ý “Phú Xuân, 19753, cà phê” (bản tiếng Anh: “Phú Xuân, 19753, coffee”). Tìm không phân biệt dấu và hoa thường; hỗ trợ tên, mã hành chính 5 số, loại hình, địa chỉ và tọa độ DD, DMS, UTM 48N, WGS84. Dùng phím mũi tên, Enter để chọn, PageUp/PageDown để sang trang; nút × là “Xóa tìm kiếm”. Các chip “Lọc nhanh trên bản đồ” lọc ngay theo nhóm có sẵn.",
							"Type into the box with the hint “Phú Xuân, 19753, coffee”. Search ignores accents and case and accepts names, 5-digit administrative codes, classes, addresses and coordinates in DD, DMS, UTM 48N or WGS84. Use arrow keys, Enter to select, PageUp/PageDown to page; × is “Clear search”. “Quick filters on the map” chips filter straight by built-in group.",
						],
						controls: [
							["Phú Xuân, 19753, cà phê", "Phú Xuân, 19753, coffee"],
							["Xóa tìm kiếm", "Clear search"],
							["Lọc nhanh trên bản đồ", "Quick filters on the map"],
						] as const,
					},
					{
						title: [
							"Bật, tắt lớp và kiểu điểm",
							"Switch layers and point display",
						],
						text: [
							"Mở “Lớp (…/6)” ở thanh bên trái. Trong “Lớp dữ liệu” bật/tắt sáu lớp: “Đường bao thành phố”, “Phường, xã”, “Đường và kiệt”, “Địa điểm, dịch vụ”, “Tô màu theo dân số hồ sơ”, “Công ty và cơ sở”. Nút “Chỉ giữ kiệt, ngõ, ngách có tên” lọc bớt đường nhỏ; ô “Hiển thị POI” đổi giữa “Từng điểm”, “Bản đồ nhiệt”, “Gom cụm”; ô “Ngành phân tích” lọc ngành; “Bật lại tất cả lớp” khôi phục. Tắt lớp đang chọn sẽ bỏ lựa chọn.",
							"Open “Layers (…/6)” in the left rail. Under “Map layers” toggle the six layers: “City outline”, “Wards and communes”, “Roads and alleys”, “Places and services”, “Fill by profile population”, “Businesses and sites”. “Keep only named alleys and lanes” narrows small roads; “POI display” switches “Points”, “Heat map”, “Clusters”; “Industry” filters by sector; “Show all layers” restores them. Turning off the selected layer clears the selection.",
						],
						controls: [
							["Lớp (…/6)", "Layers (…/6)"],
							[
								"Chỉ giữ kiệt, ngõ, ngách có tên",
								"Keep only named alleys and lanes",
							],
							["Hiển thị POI", "POI display"],
							["Ngành phân tích", "Industry"],
							["Bật lại tất cả lớp", "Show all layers"],
						] as const,
					},
					{
						title: [
							"Đọc chi tiết và sao chép tọa độ",
							"Read details and copy coordinates",
						],
						text: [
							"Bấm một phường, xã, đoạn đường hay điểm trên bản đồ để mở “Chi tiết lựa chọn”: dân số hồ sơ, diện tích, điểm dịch vụ, cơ sở mẫu, mã phường/xã, mã OCHA, mã đối tượng, nút “Bỏ lựa chọn”. Trên khung bản đồ có nhãn tọa độ và nút “Sao chép” hoặc “GeoJSON”; kéo bảng chi tiết bằng tay nắm để thu gọn, nửa màn hình hoặc toàn màn hình.",
							"Click a ward, road or point on the map to open “Selection details”: profile population, area, service points, sample businesses, ward code, OCHA code, feature id and “Clear selection”. The map readout offers coordinates and “Copy” or “GeoJSON”; drag the detail sheet handle to collapse, half-height or full-height.",
						],
						controls: [
							["Chi tiết lựa chọn", "Selection details"],
							["Bỏ lựa chọn", "Clear selection"],
							["Sao chép", "Copy"],
							["GeoJSON", "GeoJSON"],
						] as const,
					},
					{
						title: [
							"Đổi nền, chế độ hiển thị và nhãn",
							"Change basemap, display mode and labels",
						],
						text: [
							"Trong “Nguồn nền” chọn “VIETMAP”, “WeMap” hoặc “Nền nội bộ”. Với VIETMAP, chọn chế độ “Nguyên bản”, “Khám phá” hoặc “Phân tích” và bấm “Khôi phục mặc định” nếu cần. Trên khung bản đồ dùng “Đổi nền bản đồ”, các lựa chọn “Sáng”, “Tối”, “3D” (nhãn có thể là “Nền: WeMap” hoặc “Nền: tối giản” tùy nền), nút “Nhãn: bật/tắt” và “Nhãn bổ sung: bật/tắt”. Nút “Nhãn bổ sung” chỉ bật/tắt nhãn của lớp dữ liệu phân tích, không thay đổi chữ có sẵn trên bản đồ nền VIETMAP.",
							"Under “Basemap source” choose “VIETMAP”, “WeMap” or “Local basemap”. For VIETMAP pick “Original”, “Explore” or “Analysis” and “Reset defaults” if needed. On the map frame use “Change the basemap”, “Light”, “Dark”, “3D” (labels may read “Basemap: WeMap” or “Basemap: plain”), “Labels: on/off” and “Extra labels: on/off”. The extra-labels switch only toggles analysis overlay labels; it never changes text baked into VIETMAP basemap tiles.",
						],
						controls: [
							["Nguồn nền", "Basemap source"],
							[
								"Nguyên bản / Khám phá / Phân tích",
								"Original / Explore / Analysis",
							],
							["Đổi nền bản đồ", "Change the basemap"],
							["Nhãn bổ sung: bật/tắt", "Extra labels: on/off"],
						] as const,
					},
					{
						title: ["Đo và vẽ trên bản đồ", "Measure and draw on the map"],
						text: [
							"Mở “Đo và vẽ” để dùng “Công cụ bản đồ”: “Đo khoảng cách”, “Vẽ vùng khảo sát”, “Bán kính”, “Toàn màn hình”, “Hoàn tất vùng”, “Hủy công cụ”. Có thể bấm trực tiếp lên bản đồ hoặc nhập “Kinh độ”, “Vĩ độ” rồi bấm “Thêm điểm”; nút “Sao chép tọa độ” lấy tọa độ con trỏ. Khi tiêu điểm ở bảng công cụ, phím M, D, R đổi chế độ và Esc để hủy; phím không chạy khi đang gõ.",
							"Open “Map tools” to use the toolbar: “Measure distance”, “Draw a survey area”, “Radius”, “Fullscreen”, “Finish area”, “Cancel tool”. Click the map or type “Longitude”, “Latitude” and click “Add point”; “Copy coordinates” copies the cursor fix. When the panel has focus, M, D, R switch tools and Esc cancels; shortcuts never run while typing.",
						],
						controls: [
							["Công cụ bản đồ", "Map tools"],
							["Đo khoảng cách", "Measure distance"],
							["Vẽ vùng khảo sát", "Draw a survey area"],
							["Sao chép tọa độ", "Copy coordinates"],
						] as const,
					},
					{
						title: [
							"Chia sẻ và đọc bảng số liệu",
							"Share and read the analytics",
						],
						text: [
							"Bấm “Chia sẻ trạng thái bản đồ” để sao chép liên kết vùng phân tích. Liên kết chỉ ghi tâm công khai A/B, bán kính, lựa chọn, lớp và bộ lọc đang ảnh hưởng kết quả; không ghi GPS, ghi chú, ảnh, dữ liệu tài chính hay tâm riêng chưa được chia sẻ, và tọa độ camera chỉ được thêm khi bạn bấm chia sẻ. Cuộn tới “Biểu đồ & số liệu” hoặc dùng ô “Hiển thị khu vực” để xem tổng quan, xếp hạng, ma trận sàng lọc, hai bờ sông Hương và danh sách điểm.",
							"Click “Share the map state” to copy the analysis-area link. The link records only public A/B centres, radius, selection, layers and result-affecting filters; it never records GPS, notes, photos, financial data or unshared private centres, and camera coordinates are added only when you press share. Scroll to “Charts and figures” or use “Show section” to read overview, rankings, the screening matrix, the two Hương banks and the point table.",
						],
						controls: [
							["Chia sẻ trạng thái bản đồ", "Share the map state"],
							["Biểu đồ & số liệu", "Charts and figures"],
							["Hiển thị khu vực", "Show section"],
						] as const,
					},
				],
			},
			{
				kind: "callout",
				tone: "note",
				title: [
					"Điểm chọn là điểm sàng lọc",
					"Pinned points are screening coordinates",
				],
				text: [
					"Điểm trên bản đồ là vị trí sàng lọc tham chiếu, không xác nhận mặt bằng đang cho thuê, lối vào hay giá thuê thực tế. Số POI và cơ sở mẫu là điểm đã ghi trong bộ dữ liệu công bố, không phải số cơ sở đang mở.",
					"Map points are reference screening coordinates, not confirmation of premises for rent, entrances or actual rent. POI and sample-business figures are points recorded in the data snapshot, not the number of businesses trading today.",
				],
			},
			{
				kind: "links",
				items: [
					routeLinks.map,
					routeLinks.customers,
					routeLinks.compare,
					routeLinks.credits,
				],
			},
		],
	},
	{
		id: "route-atlas",
		kicker: ["Trang 2/6", "Route 2/6"],
		nav: ["Địa bàn", "Areas"],
		title: [
			"Địa bàn: xếp hạng 40 phường, xã",
			"Areas: rank the 40 wards and communes",
		],
		lede: [
			"Atlas tô một “Chỉ tiêu tô màu” mỗi lần trên 40 đơn vị hành chính đã công bố. Đổi giữa số tuyệt đối và mật độ để thấy đơn vị nào rơi khỏi nhóm dẫn đầu.",
			"Atlas fills one “Fill metric” at a time across the 40 published administrative units. Switch between absolute counts and density to see which units drop out of the leading group.",
		],
		blocks: [
			{
				kind: "steps",
				items: [
					{
						title: ["Chọn chỉ tiêu và góc nhìn", "Pick the metric and view"],
						text: [
							"Mở “Chỉ tiêu tô màu” và chọn một chỉ tiêu: “Dân số hồ sơ”, “Mật độ dân số”, “Cơ sở kinh doanh (mẫu)”, “POI trên km²”, “Nhóm dịch vụ trội”, “Mật độ đường phố (không gồm kiệt, ngõ)”, “Mật độ kiệt, ngõ”, “Độ phủ nhóm POI”, “Nhóm dịch vụ còn thiếu”. Đổi góc nhìn bằng “2D · Phẳng” hoặc “3D · Khối phường & toà nhà”; kéo “Góc nghiêng 3D (pitch)”, “Góc xoay 3D (bearing)” và bấm “Đặt lại góc 3D” để về mặc định. Chỉ tiêu đọc đường mà lớp chưa nạp sẽ hiện nút “Tải lớp đường”.",
							"Open “Fill metric” and choose one: “Profile population”, “Population density”, “Business sites (sample)”, “POI per km²”, “Dominant POI sector”, “Street density (alleys excluded)”, “Alley density”, “POI group coverage”, “Missing service groups”. Switch view with “2D · Flat” or “3D · Extruded wards & buildings”; adjust “3D pitch”, “3D bearing” and “Reset 3D angle”. A metric that reads roads before that layer loads shows “Load the road layer”.",
						],
						controls: [
							["Chỉ tiêu tô màu", "Fill metric"],
							["2D · Phẳng", "2D · Flat"],
							["3D · Khối phường & toà nhà", "3D · Extruded wards & buildings"],
							["Đặt lại góc 3D", "Reset 3D angle"],
							["Tải lớp đường", "Load the road layer"],
						] as const,
					},
					{
						title: [
							"Đọc chú giải và vùng thiếu dữ liệu",
							"Read the legend and missing areas",
						],
						text: [
							"Năm lớp màu chia theo phân vị trên các đơn vị đang giữ; khoảng trong chú giải là giá trị thật của lớp, không phải thang chia đều. “Vùng thiếu dữ liệu” liệt kê đơn vị chưa có số liệu cho chỉ tiêu đang chọn, “không phải giá trị 0”. “Chưa ghi nhận trong mẫu” nghĩa là bộ dữ liệu công bố không có điểm, không khẳng định ngoài thực địa không có dịch vụ.",
							"The five colour classes split by rank across kept units; the range in the legend is the class's real value range, not an equal-value scale. “Units without a figure” lists units with no value for the active metric, “not a measured zero”. “Not recorded in sample” means no point in the published dataset, never proof the service is absent on the ground.",
						],
						controls: [
							["Chú giải", "Legend"],
							["Vùng thiếu dữ liệu", "Units without a figure"],
							["Chưa ghi nhận trong mẫu", "Not recorded in sample"],
						] as const,
					},
					{
						title: ["Đặt điều kiện loại trừ", "Set exclusion conditions"],
						text: [
							"Trong “Điều kiện loại trừ”, nhập ngưỡng “Dân số tối thiểu (người)”, “Mật độ tối thiểu (người/km²)”, “POI/km² tối thiểu”, “Độ phủ tối thiểu (%)” và có thể bật “Loại đơn vị chưa có số liệu cho chỉ tiêu này”. Đơn vị bị loại hiện trong “Bị loại bởi điều kiện” kèm lý do; “Bỏ mọi điều kiện” xóa tất cả.",
							"Under “Exclusion conditions”, enter thresholds for “Minimum population (people)”, “Minimum density (people/km²)”, “Minimum POI per km²”, “Minimum coverage (%)” and optionally tick “Drop units with no figure on this metric”. Dropped units appear under “Dropped by a condition” with their reason; “Clear every condition” removes them all.",
						],
						controls: [
							["Điều kiện loại trừ", "Exclusion conditions"],
							["Bỏ mọi điều kiện", "Clear every condition"],
						] as const,
					},
					{
						title: [
							"Chọn phạm vi bản đồ và danh sách 2–3 nơi",
							"Pick map scope and the shortlist of 2–3 places",
						],
						text: [
							"“Phạm vi bản đồ (x/3 địa bàn)” quyết định đơn vị nào được tô màu và mang sang tab Khách hàng / Mặt bằng: bấm tên trên bảng hoặc trên bản đồ để thêm, bấm “Bỏ chọn cả phạm vi” để xóa. “Danh sách rút gọn 2–3 nơi” là quyết định riêng, tối đa ba nơi: bấm “+ Rút gọn” ở cột Rút gọn, viết “Lý do chọn …” vào ô lý do. Danh sách này được giữ trong trình duyệt tại khóa hue.atlas.shortlist.v1 để mở lại vẫn còn.",
							"“Map scope (x/3 units)” decides which units are coloured and carried to Customers / Sites: click names in the table or map to add, “Clear the map scope” to remove. “Shortlist of 2–3 places” is a separate decision, up to three places: click “+ Shortlist” in the Shortlist column and write the “Reason for choosing …” field. The list stays in this browser under hue.atlas.shortlist.v1 so reopening keeps it.",
						],
						controls: [
							["Phạm vi bản đồ", "Map scope"],
							["+ Rút gọn", "+ Shortlist"],
							["Lý do chọn …", "Reason for choosing …"],
							["Bỏ chọn cả phạm vi", "Clear the map scope"],
						] as const,
					},
					{
						title: [
							"So sánh các nơi đã chọn",
							"Compare the shortlisted places",
						],
						text: [
							"Khi có ít nhất hai nơi và mỗi nơi đã ghi lý do, phần “So sánh nơi đã chọn” mở cùng thang và cùng kỳ dữ liệu. Nơi bị loại bởi điều kiện được đánh dấu rõ; chưa đủ điều kiện thì phần này hiện hướng dẫn thay vì tự so sánh.",
							"With at least two places and a reason for each, “Compare the shortlist” opens on one scale and one period. Places dropped by a condition are labelled; if not ready, the block explains what is missing instead of comparing anyway.",
						],
						controls: [
							["So sánh nơi đã chọn", "Compare the shortlist"],
						] as const,
					},
					{
						title: [
							"Hai bờ sông Hương và độ phủ dịch vụ",
							"The two Hương banks and service coverage",
						],
						text: [
							"Khối “Hai bờ sông Hương” chia “Bờ Bắc” và “Bờ Nam” theo quy ước nghiên cứu hai phường mỗi bờ, không phải ranh giới công bố hay cách gán bờ cho từng điểm. Khối “Độ phủ và khoảng trống dịch vụ” đếm trên các đơn vị còn giữ sau điều kiện loại trừ; nhóm không có điểm là khoảng trống dữ liệu, không phải bằng chứng nơi đó không có dịch vụ.",
							"“The two banks of the Hương” splits “North bank” and “South bank” by the research proxy of two wards per bank — not a published boundary or per-point bank assignment. “Coverage and service gaps” counts over units still kept after exclusions; a group with no point is a data gap, not proof the place has no such service.",
						],
						controls: [
							["Bờ Bắc", "North bank"],
							["Bờ Nam", "South bank"],
							["Độ phủ và khoảng trống dịch vụ", "Coverage and service gaps"],
						] as const,
					},
				],
			},
			{
				kind: "callout",
				tone: "warn",
				title: ["Hai thang điểm khác nhau", "Two different scales"],
				text: [
					"Điểm địa bàn ở Atlas dùng sáu tiêu chí chuẩn hóa Min–Max trên các địa bàn được xếp thành 0–100; điểm mặt bằng ở trang Mặt bằng dùng ba trục bách phân vị so với các phường tham chiếu cùng bán kính, cùng ngành. Không so trực tiếp hai thang này và cả hai đều không phải dự báo doanh thu.",
					"The Atlas area score uses six density criteria normalised Min–Max across ranked areas to 0–100; the Sites score uses three percentile axes against reference wards at the same radius and industry. Never compare the two scales directly, and neither forecasts revenue.",
				],
			},
			{
				kind: "links",
				items: [routeLinks.atlas, routeLinks.map, routeLinks.compare],
			},
		],
	},
	{
		id: "route-customers",
		kicker: ["Trang 3/6", "Route 3/6"],
		nav: ["Khách hàng", "Customers"],
		title: [
			"Khách hàng: đếm hai vòng bán kính",
			"Customers: count two circles",
		],
		lede: [
			"Trang Khách hàng so hai tâm khảo sát A/B: chọn ngành đối thủ, bán kính, lớp điểm trên bản đồ rồi đọc bảng đếm và khoảng trống dịch vụ. Mọi số là điểm ghi nhận trong vòng tròn, không phải số khách hay lưu lượng.",
			"Customers compares two survey centres A/B: choose the competitor industry, radius and point layers, then read the count table and service gaps. Every figure is a recorded point inside a circle, never visitor counts or footfall.",
		],
		blocks: [
			{
				kind: "steps",
				items: [
					{
						title: ["Chọn ngành và bán kính", "Pick industry and radius"],
						text: [
							"Ở bảng “Tâm, ngành và lớp điểm”, chọn “Ngành đối thủ” (nhận diện bằng mã loại OSM hoặc phân loại thị trường du lịch; tên điểm không được đọc) và “Bán kính phân tích”: “500 m”, “1 km”, “2 km” hoặc “5 km”. Nếu bán kính đang chọn ngoài bốn mức, bảng vẫn tính đúng giá trị đó và ghi chú rõ.",
							"In the “Centres, industry and point layers” panel choose “Competitor industry” (recognised by OSM kind code or tourism market category; names are never read) and “Analysis radius”: “500 m”, “1 km”, “2 km” or “5 km”. A radius outside those steps is still computed and clearly noted.",
						],
						controls: [
							["Tâm, ngành và lớp điểm", "Centres, industry and point layers"],
							["Ngành đối thủ", "Competitor industry"],
							["Bán kính phân tích", "Analysis radius"],
						] as const,
					},
					{
						title: ["Đặt hai tâm A/B", "Place the two A/B centres"],
						text: [
							"Bấm “Tải hai tâm ví dụ công khai” để nạp cặp mốc công khai (Chân Cầu café và Mọt — không phải mặt bằng đang cho thuê), hoặc bấm “Đặt tâm bằng cách bấm bản đồ” rồi bấm lên bản đồ. Bấm “Hủy đặt tâm” để dừng. Kéo tâm A/B để đổi vị trí; “Xem cả hai” căn lại khung; “Xóa cả hai tâm” xóa hết. Nếu có nhiều hơn hai tâm, dùng “Bỏ các tâm thừa” vì trang chỉ phân tích hai tâm đầu.",
							"Click “Load the two public example centres” for the public pair (Chân Cầu café and Mọt — not premises for rent), or click “Place a centre by clicking the map” and click the map. “Cancel placing a centre” stops. Drag A/B to move; “View both” reframes; “Clear both centres” empties them. If more than two centres exist, use “Drop the extra centres”: only the first two are analysed.",
						],
						controls: [
							[
								"Tải hai tâm ví dụ công khai",
								"Load the two public example centres",
							],
							[
								"Đặt tâm bằng cách bấm bản đồ",
								"Place a centre by clicking the map",
							],
							["Hủy đặt tâm", "Cancel placing a centre"],
							["Xóa cả hai tâm", "Clear both centres"],
						] as const,
					},
					{
						title: [
							"Chọn cách vẽ điểm và lớp nguồn",
							"Choose point drawing and source layers",
						],
						text: [
							"Trong “Cách hiển thị điểm” chọn “Bản đồ nhiệt”, “Gom cụm” hoặc “Từng điểm”; muốn mở một điểm có tên thì dùng “Từng điểm”. “Lớp điểm trên bản đồ” bật/tắt các nguồn: cùng ngành, lưu trú, trường học, di tích/tham quan và lớp liên quan. Ba nhóm nguồn hút khách là giả định đọc từ nhóm POI, không phải số khách và không chứng minh ai sẽ ghé quán.",
							"Under “How points are drawn” choose “Heatmap”, “Clusters” or “Single points”; use Single points to open a named place. “Point layers on the map” toggles the sources: same industry, lodging, schools, heritage/attractions and related layers. The three attraction sources are assumptions read from POI groups, not visitor counts and no proof anyone will visit.",
						],
						controls: [
							["Cách hiển thị điểm", "How points are drawn"],
							[
								"Bản đồ nhiệt / Gom cụm / Từng điểm",
								"Heatmap / Clusters / Single points",
							],
							["Lớp điểm trên bản đồ", "Point layers on the map"],
						] as const,
					},
					{
						title: [
							"Đọc bảng đếm và khoảng trống dịch vụ",
							"Read counts and service gaps",
						],
						text: [
							"“Đếm điểm trong vòng bán kính theo từng tâm” đếm cả bốn nguồn theo thứ tự ưu tiên: cùng ngành trước, rồi lưu trú, trường học và di tích/tham quan còn lại, mỗi POI chỉ tính một lần. Bản đồ chỉ vẽ nguồn đang bật nên số trên bản đồ có thể nhỏ hơn bảng. “Khoảng trống dịch vụ trong vòng” ghi “0 ghi nhận” hoặc “Thiếu lớp”; 0 nghĩa là không có điểm nào được ghi trong vòng, không chứng minh ngành vắng trên thực địa. Cảnh báo “Dữ liệu thưa” xuất hiện khi có dưới ngưỡng điểm cùng ngành trong vòng. Phần “Điểm cùng ngành có tên, gần tâm …” liệt kê điểm có tên để khảo sát.",
							"“Points inside the radius, per centre” counts all four sources in priority order: same industry first, then remaining lodging, schools and heritage/attractions, each POI once. The map draws enabled sources only, so its figure can be smaller than the table. “Service gaps inside the circle” reads “0 recorded” or “Missing layer”; zero means no point recorded inside this circle, not proof the industry is absent on the ground. “Sparse data” warns when same-industry points fall below the sample threshold. “Named same-industry points near centre …” lists named places to survey.",
						],
						controls: [
							[
								"Đếm điểm trong vòng bán kính theo từng tâm",
								"Points inside the radius, per centre",
							],
							[
								"Khoảng trống dịch vụ trong vòng",
								"Service gaps inside the circle",
							],
							["Dữ liệu thưa", "Sparse data"],
						] as const,
					},
					{
						title: [
							"Xem vùng tiếp cận từ tâm A",
							"View the catchment from centre A",
						],
						text: [
							"Bật “Hiện vùng tiếp cận” để xem ba vòng tiếp cận từ tâm A; chọn phương tiện “Ô tô”, “Xe đạp” hoặc “Đi bộ”. Nếu máy chủ cấu hình Valhalla, nhãn ghi “Valhalla mạng đường thực”; nếu không, trang dùng “Ước tính cục bộ · khoảng cách tham khảo, không phải thời gian đi bộ theo mạng đường Valhalla.” Bảng đếm POI và cơ sở mẫu ở hai cột riêng, không cộng dồn; vùng tiếp cận là phạm vi địa lý từ tâm A, không phải số lượt ghé.",
							"Tick “Show catchment” for three bands from centre A; pick “Car”, “Bicycle” or “Walk”. With Valhalla configured the badge reads “Live Valhalla road network”; otherwise it falls back to “Local estimate · reference distances, not Valhalla street-network walking times.” POIs and sample businesses stay in separate columns and are never summed; the rings are geographic reach from A, not visitor counts.",
						],
						controls: [
							["Hiện vùng tiếp cận", "Show catchment"],
							["Ô tô / Xe đạp / Đi bộ", "Car / Bicycle / Walk"],
						] as const,
					},
					{
						title: [
							"Giả thuyết, câu hỏi và tổng hợp khảo sát",
							"Hypotheses, questions and survey aggregate",
						],
						text: [
							"Đọc “Giả thuyết cần kiểm chứng” và “Câu hỏi cho khách và chủ quán”: đây là câu hỏi để hỏi người, không phải số liệu. Để ghi phiếu khảo sát cục bộ, mở ngăn khảo sát trên trang Khách hàng (/hue/customers); dữ liệu chỉ lưu trên thiết bị khi bạn bật đồng ý lưu cục bộ (khác với nút Yêu cầu hỗ trợ ở đầu trang dùng để gửi yêu cầu hỗ trợ riêng). Phần “Tổng hợp khảo sát trên thiết bị” chỉ hiện khi bạn đã đồng ý lưu cục bộ trong ngăn Thu thập sơ cấp, đã xác minh quan sát, chọn ít nhất một phường hoặc một tâm và đủ cỡ mẫu tối thiểu cho mỗi nhóm món; thiếu đồng ý thì báo “Chưa có đồng ý lưu cục bộ nên không tổng hợp gì.”",
							"Read “Hypotheses to test” and “Questions for customers and owners”: these are questions for people, not figures. To record local survey entries, open the survey drawer on the Customers page (/hue/customers); entries stay on this device only after you enable local-storage consent (distinct from the Support Request button in the header, which submits a separate support ticket). “On-device survey aggregate” appears only after you consented to local storage in the Primary Survey drawer, verified the observation, picked at least one ward or centre and met the minimum sample per dish group; without consent it says “No local-storage consent, so nothing is aggregated.”",
						],
						controls: [
							["Giả thuyết cần kiểm chứng", "Hypotheses to test"],
							["Tổng hợp khảo sát trên thiết bị", "On-device survey aggregate"],
						] as const,
					},
				],
			},
			{
				kind: "callout",
				tone: "warn",
				title: ["0 khác thiếu dữ liệu", "Zero is not missing data"],
				text: [
					"Ô trống trong bảng là thiếu lớp POI, còn “0 ghi nhận” là đã đọc lớp nhưng không có điểm nào trong vòng. Cả hai không phải bằng chứng thị trường trống hay ngành vắng mặt; hãy kiểm tra thực địa và đối chiếu nguồn.",
					"An empty cell is a missing POI layer, while “0 recorded” means the layer loaded but no point sits inside the circle. Neither proves an empty market or absent industry; verify on site and check sources.",
				],
			},
			{
				kind: "links",
				items: [routeLinks.customers, routeLinks.compare, routeLinks.fieldwork],
			},
		],
	},
	{
		id: "route-compare",
		kicker: ["Trang 4/6", "Route 4/6"],
		nav: ["Mặt bằng & A/B/C", "Sites & A/B/C"],
		title: [
			"Mặt bằng: so sánh A/B/C trên một cấu hình",
			"Sites: compare A/B/C on one setup",
		],
		lede: [
			"Mặt bằng là bảng điều khiển trung tâm: chọn ngành, chế độ vùng đếm, bán kính và trọng số, chọn tối đa ba điểm A/B/C, rồi đọc kết luận, ma trận độ nhạy, tài chính tự nhập và xuất báo cáo. Tối đa ba điểm; truyền năm điểm vào bảng so sánh sẽ mất hai điểm cuối, nên hãy dùng Top 5 rồi chọn 2–3 điểm.",
			"Sites is the main console: choose industry, catchment mode, radius and weights, select up to three A/B/C sites, then read the verdict, sensitivity matrix, self-entered finance and export the report. The comparison holds at most three sites; posting five would drop the last two, so use Top 5 and then select two or three.",
		],
		blocks: [
			{
				kind: "steps",
				items: [
					{
						title: [
							"Chọn ngành, chế độ và bán kính",
							"Choose industry, mode and radius",
						],
						text: [
							"Trong thanh “Ngành, vùng đếm và điểm so sánh” chọn “Ngành so sánh”. Ở “Chế độ vùng đếm” chọn “Bán kính (m/km)” rồi bấm một trong bốn mức “250 m”, “500 m”, “750 m”, “1 km”; nếu chọn “Đi bộ 5/10/15 phút” (khi có cấu hình Valhalla) thì bấm “5 phút”, “10 phút” hoặc “15 phút”. Đổi bán kính ở đây đồng bộ với các trang nghiên cứu khác trong cùng phiên. Chưa tải đường thì bấm “Tải lớp đường” hoặc “Tải lớp đường ngay”.",
							"In the “Industry, catchment & sites” toolbar choose “Industry compared”. Under “Catchment mode” select “Radius (m/km)” then one of “250 m”, “500 m”, “750 m” or “1 km”; if you choose “Walking 5/10/15 min” (when Valhalla is configured) pick “5 min”, “10 min” or “15 min”. Changing radius here updates the shared study radius for this session. If roads are missing, click “Load the road layer” or “Load the road layer now”.",
						],
						controls: [
							["Ngành so sánh", "Industry compared"],
							["Chế độ vùng đếm", "Catchment mode"],
							["Bán kính (m/km)", "Radius (m/km)"],
							["250 m / 500 m / 750 m / 1 km", "250 m / 500 m / 750 m / 1 km"],
							["Đi bộ 5/10/15 phút", "Walking 5/10/15 min"],
						] as const,
					},
					{
						title: ["Nạp hoặc tự chọn A/B/C", "Load or pick A/B/C"],
						text: [
							"Bấm “Nạp A/B mẫu” để lấy cặp mốc công khai (Chân Cầu café, Mọt), hoặc bật “Bấm bản đồ để thêm điểm” rồi bấm lên khung bản đồ: mỗi lần thêm A → B → C, đủ ba thì điểm mới thay C và có nút “Hoàn tác thay điểm C”. Bấm “Đang chọn điểm: bấm để tắt” để dừng chọn. Mở “Lớp bản đồ & chỉnh tọa độ A/B/C” để sửa “Vĩ độ”, “Kinh độ”, dịch theo mét (“Bắc/Nam/Tây/Đông”) hoặc “Bỏ điểm”. “Căn lại A/B” và “Đồng bộ hai khung” hỗ trợ khung bản đồ đôi.",
							"Click “Load sample A/B” for the public pair (Chân Cầu café, Mọt), or turn on “Click the map to add a site” and click a map frame: each click adds A → B → C, and once three exist a new pin replaces C with “Undo replacing C”. Click “Picking a site: click to stop” to finish. Open “Map layers & A/B/C coordinates” to edit “Latitude”, “Longitude”, nudge by metres (“Nudge north/south/west/east”) or “Remove site”. “Reframe A/B” and “Sync panes” control the dual map.",
						],
						controls: [
							["Nạp A/B mẫu", "Load sample A/B"],
							["Bấm bản đồ để thêm điểm", "Click the map to add a site"],
							["Hoàn tác thay điểm C", "Undo replacing C"],
							[
								"Lớp bản đồ & chỉnh tọa độ A/B/C",
								"Map layers & A/B/C coordinates",
							],
							["Căn lại A/B", "Reframe A/B"],
							["Đồng bộ hai khung", "Sync panes"],
						] as const,
					},
					{
						title: [
							"Đọc kết luận sàng lọc nhanh",
							"Read the screening verdict",
						],
						text: [
							"Khối “Kết luận sàng lọc nhanh” hiện trạng thái “Chưa chọn điểm”, “Một điểm”, “Cần tải lớp đường”, “Trọng số chưa hợp lệ”, “Chưa đủ dữ liệu so hạng”, “Đồng hạng” hoặc “Gợi ý khảo sát trước”. Bấm “Xem nguyên nhân” để xuống phần giải thích; “Thử cấu hình đảo hạng” chỉ xem thử cấu hình đảo hạng (bán kính/trọng số) mà không ghi đè bán kính dùng chung và giữ nguyên số tài chính; “Hoàn tác” hoặc “Khôi phục thiết lập trước” để quay lại. Cảnh báo mẫu mỏng xuất hiện khi một điểm có dưới ngưỡng điểm cùng ngành trong vòng.",
							"The “Executive screening summary” shows “No sites selected”, “Single site”, “Road layer required”, “Invalid weights”, “Not comparable yet”, “Tie” or “Prioritize site survey”. Click “Why this score” to jump to the explanation; “Try rank-reversal setup” previews the reversed radius/weights without overwriting the shared session radius or financial inputs; “Undo” or “Restore previous setup” returns. A thin-sample warning appears when a site has fewer than the minimum same-industry points inside its circle.",
						],
						controls: [
							["Kết luận sàng lọc nhanh", "Executive screening summary"],
							["Xem nguyên nhân", "Why this score"],
							["Thử cấu hình đảo hạng", "Try rank-reversal setup"],
							["Hoàn tác", "Undo"],
						] as const,
					},
					{
						title: ["Đọc các tab phân tích", "Read the analysis tabs"],
						text: [
							"Sáu tab là “Tổng quan”, “Thị trường”, “Tiếp cận”, “Tài chính”, “Rủi ro”, “Báo cáo”. “Tổng quan” có “Bảng so sánh song song”, “Phần giao của hai vòng”, “Trọng số và radar ba trục”, “Ma trận độ nhạy 4 bán kính × 5 bộ trọng số” và “Điều kiện đảo thứ hạng (biến động đồng thời)”. Ba trọng số Nhu cầu / Cạnh tranh / Tiếp cận phải có tổng đúng 100% (hệ thống không tự chia lại); bấm một ô hợp lệ trong ma trận để áp dụng bán kính và bộ trọng số đó. Trục Cạnh tranh đã đảo chiều: ít điểm cùng ngành hơn → điểm cao hơn.",
							"The six tabs are “Overview”, “Market”, “Access”, “Finance”, “Risks & Limits” and “Print Report”. Overview holds “Side-by-side comparison”, “Where the two circles meet”, “Weights and the three-axis radar”, “4-radius × 5-weight sensitivity matrix” and “When the order flips (simultaneous change)”. The three Demand / Competition / Access weights must add up to exactly 100% (never silently renormalised); click a valid matrix cell to apply that radius and weight preset. The Competition axis is inverted: fewer same-industry points → higher percentile.",
						],
						controls: [
							[
								"Tổng quan / Thị trường / Tiếp cận / Tài chính / Rủi ro / Báo cáo",
								"Overview / Market / Access / Finance / Risks & Limits / Print Report",
							],
							[
								"Ma trận độ nhạy 4 bán kính × 5 bộ trọng số",
								"4-radius × 5-weight sensitivity matrix",
							],
							[
								"Trọng số nhu cầu / cạnh tranh / tiếp cận",
								"Demand / competition / access weights",
							],
						] as const,
					},
					{
						title: [
							"Giải thích điểm và loại mốc khỏi đối thủ",
							"Explain scores and exclude an anchor",
						],
						text: [
							"Mở “Vì sao có điểm này?” để xem giá trị gốc & đơn vị, phạm vi & công thức, cỡ mẫu & tham chiếu, bách phân vị trước/sau làm tròn và đóng góp sau nhân trọng số. Trong bảng giải thích có nút “Loại mốc “…” (mã) khỏi số đối thủ tính điểm”: chỉ khi bạn chủ động chọn đúng mốc thì mới loại mốc đó theo quy tắc hiện hành (thay thế cơ sở hiện hữu); mặc định không loại trừ. Phần “Phân bổ theo phường” cho biết phường dùng chung và phần ngoài ranh phường công bố (không cộng dân cư).",
							"Open “Why this score?” for raw value & unit, scope & formula, sample & reference, unrounded/display percentile and weighted contribution. The explanation table has “Exclude anchor “…” (id) from counted competitors”: only when you explicitly choose an anchor does the current rule (evaluating replacing an existing place) exclude it; nothing is excluded by default. “Ward coverage” shows shared wards and the share outside published ward boundaries (not assigned residents).",
						],
						controls: [
							["Vì sao có điểm này?", "Why this score?"],
							[
								"Loại mốc “…” (mã) khỏi số đối thủ tính điểm",
								"Exclude anchor “…” (id) from counted competitors",
							],
						] as const,
					},
					{
						title: [
							"Tài chính là giả định của bạn",
							"Finance is your own assumption",
						],
						text: [
							"Tab “Tài chính” chỉ tính từ các ô bạn nhập: “Thuê mặt bằng mỗi tháng”, “Fit-out một lần”, “Lương mỗi tháng”, “Điện nước mỗi tháng”, “Vận hành khác mỗi tháng”, “Giá bình quân mỗi đơn”, “Chi phí biến đổi mỗi đơn”, “Ngày mở mỗi tháng”, “Đơn mỗi ngày”. Bấm các nút ví dụ như “Tính từ các ô đã nhập” để xem “Chi phí cố định mỗi tháng”, “Biên đóng góp mỗi đơn”, “Đơn hòa vốn mỗi ngày”, “Thặng dư mỗi tháng”, “Thuê tối đa còn hòa vốn”; kịch bản thấp/cao chỉ tính khi nhập số hợp lệ, bỏ trống hiện “Chưa nhập” chứ không tự coi là 0. Thiếu đầu vào thì phép tính dừng và ghi rõ ô còn thiếu. Các số này không được ghi vào liên kết hay bộ nhớ chuyển tiếp sang Thực địa.",
							"The “Finance” tab computes only from what you type: “Rent a month”, “One-time fit-out”, “Payroll a month”, “Utilities a month”, “Other operations a month”, “Average price an order”, “Variable cost an order”, “Open days a month”, “Orders a day”. Use controls such as “What the inputs above produce” for “Fixed cost a month”, “Contribution an order”, “Break-even orders a day”, “Monthly surplus” and “Maximum rent that still breaks even”; low/high scenarios evaluate only on valid numbers and blank cells read “Not entered”, never 0. A missing input stops the arithmetic and names the gap. These figures are never written into the URL or the handoff to Fieldwork.",
						],
						controls: [
							["Tài chính", "Finance"],
							["Thuê mặt bằng mỗi tháng", "Rent a month"],
							["Fit-out một lần", "One-time fit-out"],
							["Tính từ các ô đã nhập", "What the inputs above produce"],
							["Chưa nhập", "Not entered"],
						] as const,
					},
					{
						title: ["Rủi ro, bản in và PDF", "Risks, printout and PDF"],
						text: [
							"Tab “Rủi ro” liệt kê “Cảnh báo phiên hiện tại theo từng điểm”. Tab “Báo cáo” giữ nút in cũ “In bản bằng chứng” và bên cạnh là “Tải PDF nâng cao”. Bản in cũ vẫn dùng hộp thoại in của trình duyệt và ẩn khung bản đồ khi in; PDF nâng cao được mô tả ở mục riêng bên dưới. Nút “Chuyển sang Thực địa” đưa các điểm A/B/C sang Thực địa mà không gửi chi phí riêng tư.",
							"The “Risks & Limits” tab lists “Active session warnings per site”. “Print Report” keeps the old “Print the evidence report” button and puts “Download advanced PDF” beside it. The old printout still uses the browser print dialog and hides map frames when printing; the advanced PDF has its own section below. “Send to Fieldwork” carries A/B/C to Fieldwork without sending private financial inputs.",
						],
						controls: [
							["Rủi ro", "Risks & Limits"],
							["In bản bằng chứng", "Print the evidence report"],
							["Tải PDF nâng cao", "Download advanced PDF"],
							["Chuyển sang Thực địa", "Send to Fieldwork"],
						] as const,
					},
				],
			},
			{
				kind: "callout",
				tone: "warn",
				title: [
					"Đồng hạng không tự chọn người thắng",
					"A tie never picks a winner",
				],
				text: [
					"Điểm cách nhau trong ngưỡng đồng hạng của Mặt bằng (1e-6) được xếp cùng hạng và giữ thứ tự ổn định theo mã; khi đồng hạng, không được kết luận điểm nào thắng. Điểm 0 hợp lệ nếu có trong dữ liệu; điểm thiếu do thiếu lớp, ngoài ranh hay mẫu mỏng được ghi rõ, không thay bằng 0.",
					"Scores within the Sites tie band (1e-6) share a rank and keep a stable order by id; on a tie no site is declared the winner. A score of 0 is valid when computed; a missing score from a missing layer, outside boundary or thin sample is named, never replaced by 0.",
				],
			},
			{
				kind: "links",
				items: [routeLinks.compare, routeLinks.fieldwork, routeLinks.credits],
			},
		],
	},
	{
		id: "top5",
		kicker: ["Quy trình chính", "Core workflow"],
		nav: ["Tìm Top 5", "Find Top 5"],
		title: ["Tìm Top 5 vị trí khảo sát", "Find the Top 5 survey sites"],
		lede: [
			"“Tìm Top 5” là bảng có thể thu gọn trong Mặt bằng. Nó lấy ngành, bán kính và trọng số hiện tại, xếp ứng viên là các POI có tên đã công bố, rồi cho chọn tối đa ba điểm đưa vào A/B/C.",
			"“Find Top 5” is a collapsible panel inside Sites. It reads the live industry, radius and weights, ranks published named POIs as candidates, then lets you select up to three to send into A/B/C.",
		],
		blocks: [
			{
				kind: "steps",
				items: [
					{
						title: [
							"Kiểm tra cấu hình đang áp dụng",
							"Check the configuration in use",
						],
						text: [
							"Mở “Tìm Top 5” và đọc “Cấu hình đang áp dụng”: ngành, bán kính, trọng số. Nếu Mặt bằng đang ở “Đi bộ 5/10/15 phút”, bảng báo “Đang ở chế độ vùng đi bộ. Chuyển sang bán kính trước khi tìm Top 5.” và cho bấm “Chuyển sang bán kính”; không chạy khi còn ở chế độ đi bộ. Đổi đầu vào ở Mặt bằng (ngành, bán kính, trọng số) sẽ làm kết quả cũ không còn hiệu lực.",
							"Open “Find Top 5” and read “Configuration in use”: industry, radius, weights. If Sites is in “Walking 5/10/15 min”, the panel says “You are in walking catchment mode. Switch to a radius before finding Top 5.” and offers “Switch to radius”; searching stays disabled while in walking mode. Changing Sites inputs (industry, radius, weights) invalidates the old result.",
						],
						controls: [
							["Cấu hình đang áp dụng", "Configuration in use"],
							["Chuyển sang bán kính", "Switch to radius"],
						] as const,
					},
					{
						title: [
							"Chọn phạm vi lọc tâm và quy tắc thứ tự",
							"Pick candidate-centre scope and ordering rule",
						],
						text: [
							"Trong “Phạm vi lọc tâm”, chọn “Toàn TP Huế” hoặc một “Phường, xã” theo mã hành chính. Nếu Mặt bằng đang chọn địa bàn, bảng gợi ý phường đó nhưng bạn được đổi; dòng nhắc ghi “Đổi phạm vi chỉ áp dụng cho lần tìm này.” Phạm vi chỉ lọc tâm ứng viên; vòng phân tích vẫn tính đúng phần giao nhiều phường như Mặt bằng. Ô chọn “Thứ tự đề xuất (giữ khoảng cách)” bật quy tắc giữ khoảng cách tối thiểu min(250 m, bán kính / 2) giữa các tâm đã nhận (ví dụ bán kính 500 m → 250 m; 250 m → 125 m); bỏ chọn để xem “Thứ tự thuần điểm”.",
							"Under “Candidate-centre scope” choose “All of Huế city” or a “Ward or commune” by administrative code. If Sites has selected wards, the panel suggests the first one but you can change it; the hint reads “Changing the scope only applies to this search.” Scope filters candidate centres only; the analysis circles still compute multi-ward intersections as Sites does. The checkbox “Proposed order (spacing kept)” enforces a minimum spacing of min(250 m, radius / 2) between accepted centres (500 m radius → 250 m; 250 m → 125 m); untick it for “Pure score order”.",
						],
						controls: [
							["Phạm vi lọc tâm", "Candidate-centre scope"],
							["Toàn TP Huế / Phường, xã", "All of Huế city / Ward or commune"],
							[
								"Thứ tự đề xuất (giữ khoảng cách)",
								"Proposed order (spacing kept)",
							],
							["Thứ tự thuần điểm", "Pure score order"],
						] as const,
					},
					{
						title: ["Chạy, theo dõi và hủy", "Run, follow progress and cancel"],
						text: [
							"Bấm “Tìm vị trí”. Nếu chưa có lớp đường, bảng hiện “Đang tải lớp đường…” và tự tiếp tục đúng yêu cầu sau khi tải xong; không chấm bằng số 0 giả. Khi chạy, nút đổi thành “Đang chấm x/y” và có nút “Hủy”. Lỗi hiện “Lần tìm bị lỗi. Thử lại.” kèm nút chạy lại. Đổi bất kỳ đầu vào nào khi đang chạy sẽ hủy yêu cầu cũ; không hiển thị kết quả dở như kết quả cuối.",
							"Click “Find sites”. If the road layer is missing, the panel shows “Loading the road layer…” and continues the same request once loaded; it never scores with fake zeros. While running the button reads “Scoring x/y” and “Cancel” is offered. Failures show “The search failed. Try again.” with a retry button. Changing any input aborts the in-flight request; incomplete output is never shown as final.",
						],
						controls: [
							["Tìm vị trí", "Find sites"],
							["Hủy", "Cancel"],
							["Lần tìm bị lỗi. Thử lại.", "The search failed. Try again."],
						] as const,
					},
					{
						title: ["Đọc kết quả và cảnh báo", "Read results and warnings"],
						text: [
							"Kết quả hiện dòng đếm “x ứng viên hợp lệ · đã chấm y · có điểm z · chọn n”, dòng phiên bản dữ liệu/công thức/phạm vi, số mốc bị bỏ qua vì quá gần (“Bỏ qua … mốc vì quá gần mốc đã chọn.”), cảnh báo “Mẫu mỏng: ít hơn 10 điểm cùng ngành trong vòng.” và “Thiếu điểm: …”. Chỉ tối đa 5 điểm; nếu chỉ có 1–4 điểm, bảng hiện đúng số lượng kèm lý do bị loại, không lặp điểm để đủ năm. Không có điểm nào đủ điểm hợp lệ thì hiện “0 mốc có điểm hợp lệ…” và gợi ý mở rộng phạm vi, đổi bán kính hoặc tải lớp thiếu. Điểm 0 hợp lệ khác với thiếu điểm.",
							"Results show “x valid candidates · y scored · z with a score · n selected”, the data/formula/scope line, spacing skips (“n sites skipped for being too close to an accepted one.”), “Thin sample: fewer than 10 same-industry points in the circle.” and “Missing score: …”. At most five sites; with only one to four found the panel shows that exact count with rejection reasons instead of padding to five. When none has a valid score it says “0 sites scored…” and suggests a wider scope, another radius or loading the missing layer. A valid 0 is not a missing score.",
						],
						controls: [
							[
								"Mẫu mỏng: ít hơn 10 điểm cùng ngành trong vòng.",
								"Thin sample: fewer than 10 same-industry points in the circle.",
							],
							[
								"Bỏ qua … mốc vì quá gần mốc đã chọn.",
								"… sites skipped for being too close to an accepted one.",
							],
						] as const,
					},
					{
						title: [
							"Xem bản đồ và chi tiết từng mốc",
							"Use the map and per-site details",
						],
						text: [
							"Bản đồ tổng quan và danh sách đồng bộ: chọn hàng làm nổi ghim và ngược lại; dùng “Xem tất cả” để căn lại mọi ghim, hoặc “Phóng tới mốc” trong chi tiết. Phím mũi tên di chuyển giữa các mốc, Enter để chọn. Mỗi hàng có hạng, tên, phường, điểm /100, cảnh báo, “Định vị” và “Chọn so sánh”; mở “Chi tiết” để xem tọa độ WGS84, “Sao chép tọa độ”, ba trục điểm, “Đối thủ đã tính”, “POI cùng ngành”, “Tiếp cận đường”, “Lý do”, “Trục đóng góp cao nhất” và “Hạn chế”. Mở chi tiết không thay đổi hai tâm A/B đang xem.",
							"The overview map and list stay in sync: selecting a row highlights its pin and vice versa; “Show all” refits every pin, and detail offers “Zoom to site”. Arrow keys move between sites, Enter selects. Each row shows rank, name, ward, score /100, warnings, “Locate” and “Select for comparison”; open “Details” for WGS84 coordinates, “Copy coordinates”, three axis scores, “Counted competitors”, “Same-industry POIs”, “Road access”, “Why”, “Highest contributing axis” and “Limitation”. Opening details never moves the A/B centres.",
						],
						controls: [
							["Xem tất cả", "Show all"],
							["Phóng tới mốc", "Zoom to site"],
							["Định vị", "Locate"],
							["Chi tiết", "Details"],
							["Sao chép tọa độ", "Copy coordinates"],
							["Chọn so sánh", "Select for comparison"],
						] as const,
					},
					{
						title: [
							"Gán vào A/B/C và xác nhận thay thế",
							"Map into A/B/C and confirm replacement",
						],
						text: [
							"Bấm “Chọn so sánh” theo thứ tự bạn muốn, tối đa ba điểm; bảng hiện ánh xạ ngay như “#2 → A”, “#1 → B”, “#4 → C”. Dùng “Lên”, “Xuống” để đổi thứ tự và “Bỏ chọn” để bỏ một điểm; nút “Đưa vào so sánh” cần 2–3 điểm. Nếu đã có A/B/C hoặc số liệu tài chính, bảng báo “A/B/C hiện tại và số liệu tài chính đã nhập sẽ bị thay bằng lựa chọn này.” và hỏi “Thay thế A/B/C” hay “Giữ nguyên”. Khi áp dụng, các tâm được cập nhật một lần theo đúng thứ tự chọn; không tự tạo phiếu hay gửi tọa độ ra ngoài, không mang chi phí/ghi chú/loại trừ của mốc cũ sang mốc mới. Từ kết quả này có nút “Tải PDF từ kết quả này”.",
							"Click “Select for comparison” in your chosen order, up to three; the panel previews mapping such as “#2 → A”, “#1 → B”, “#4 → C”. Use “Up”, “Down” to reorder and “Remove” to drop one; “Send to comparison” needs two or three sites. If A/B/C or financial inputs already exist, it warns “The current A/B/C and the finance you entered will be replaced by this selection.” and asks “Replace A/B/C” or “Keep as is”. Applying updates centres in one step in the selected order; it never creates a sheet or sends coordinates out, and never carries old costs, notes or exclusions to new sites. The result also offers “Download PDF from these results”.",
						],
						controls: [
							["Chọn so sánh", "Select for comparison"],
							["Lên / Xuống", "Up / Down"],
							["Bỏ chọn", "Remove"],
							["Đưa vào so sánh", "Send to comparison"],
							["Thay thế A/B/C / Giữ nguyên", "Replace A/B/C / Keep as is"],
							["Tải PDF từ kết quả này", "Download PDF from these results"],
						] as const,
					},
				],
			},
			{
				kind: "callout",
				tone: "warn",
				title: [
					"Ứng viên là POI có tên, không phải mặt bằng cho thuê",
					"Candidates are named POIs, not premises for rent",
				],
				text: [
					"Ứng viên được lấy từ các POI có tên đã công bố trong mọi nhóm POI phù hợp; ngành đang chọn dùng để đếm đối thủ. Tập này nghiêng về nơi có nhiều POI, không phải năm mặt bằng đang cho thuê hay năm vị trí tối ưu tuyệt đối của Huế. Quy tắc khoảng cách min(250 m, bán kính / 2) là quy tắc đa dạng vị trí đề xuất, tách khỏi công thức chấm điểm; điểm thô xếp hạng giảm dần, đồng hạng trong ngưỡng 1e-6 giữ thứ tự ổn định theo mã nguồn.",
					"Candidates are published named POIs across all eligible POI groups; the selected industry counts competitors. The set leans toward places with many POIs and is neither five premises for rent nor Huế's absolute optimal five sites. The min(250 m, radius / 2) spacing rule is a proposed diversity rule separate from scoring; raw scores sort descending and ties within 1e-6 keep a stable order by source id.",
				],
			},
			{
				kind: "links",
				items: [routeLinks.compare, routeLinks.credits],
			},
		],
	},
	{
		id: "pdf",
		kicker: ["Quy trình chính", "Core workflow"],
		nav: ["Xuất PDF nâng cao", "Advanced PDF export"],
		title: ["Xuất báo cáo PDF nâng cao", "Export the advanced PDF report"],
		lede: [
			"PDF nâng cao tải trực tiếp trong trình duyệt từ một bản dữ liệu bất biến, không cần chạy Top 5 nếu bạn đã có A/B/C. Nút in cũ vẫn nằm cạnh và luôn dùng được khi thay thế.",
			"The advanced PDF downloads directly in the browser from one frozen snapshot and does not require Top 5 if you already have A/B/C. The old print button stays beside it as an always-available fallback.",
		],
		blocks: [
			{
				kind: "steps",
				items: [
					{
						title: ["Mở hộp xuất báo cáo", "Open the export dialog"],
						text: [
							"Ở tab “Báo cáo” bấm “Tải PDF nâng cao”; hoặc từ bảng Top 5 bấm “Tải PDF từ kết quả này” (hộp có ghi “Xuất kèm kết quả Top 5 đang xem.”). Hộp “Xuất báo cáo PDF” hiện “Phạm vi đang áp dụng” gồm ngành, bán kính, phạm vi, A/B/C và tóm tắt Top 5 nếu có.",
							"In the “Print Report” tab click “Download advanced PDF”; or from the Top 5 result click “Download PDF from these results” (the dialog notes “Exports the Top 5 result currently on screen.”). The “Export PDF report” dialog shows “Scope in use” with industry, radius, scope, A/B/C and the Top 5 summary if present.",
						],
						controls: [
							["Tải PDF nâng cao", "Download advanced PDF"],
							["Tải PDF từ kết quả này", "Download PDF from these results"],
							["Xuất báo cáo PDF", "Export PDF report"],
						] as const,
					},
					{
						title: ["Chọn phần nội dung", "Choose what to include"],
						text: [
							"Sửa “Tiêu đề báo cáo” nếu muốn và chọn trong “Nội dung đưa vào báo cáo”: “Bản đồ vị trí”, “Chi tiết so sánh A/B/C”, “Phụ lục phương pháp” và tùy chọn “Số liệu tài chính do bạn nhập” (chỉ đưa vào khi bạn chủ động chọn; nếu chưa có dữ liệu tài chính, dòng nhắc “Chưa có dữ liệu tài chính để đưa vào báo cáo.” hiện ra). Nếu chưa có điểm để vẽ bản đồ, ô bản đồ bị khóa kèm lý do. Nếu cả Top 5 lẫn A/B/C đều trống, hộp báo “Chưa có dữ liệu để xuất báo cáo.” và hướng dẫn chọn ít nhất hai điểm A/B/C hoặc chạy “Tìm Top 5” trước; nút tải bị vô hiệu hóa. Báo cáo không tự chèn ghi chú riêng, bản nháp thực địa, lịch sử AI hay vị trí GPS cá nhân.",
							"Edit the report title if wanted, then tick under “Report contents”: “Location map”, “A/B/C comparison details”, “Method appendix” and optional “Financial inputs you entered” (included only when you tick it; without finance data the note “No financial inputs to include yet.” appears). If there are no pins to draw, the map box is disabled with a reason. If both Top 5 and A/B/C are empty, the dialog says “There is no result to export yet.” and tells you to select at least two A/B/C sites or run “Find Top 5” first; the download button stays disabled. The report never adds private notes, field drafts, AI history or personal GPS locations.",
						],
						controls: [
							["Tiêu đề báo cáo", "Report title"],
							["Bản đồ vị trí", "Location map"],
							["Chi tiết so sánh A/B/C", "A/B/C comparison details"],
							["Phụ lục phương pháp", "Method appendix"],
							["Số liệu tài chính do bạn nhập", "Financial inputs you entered"],
						] as const,
					},
					{
						title: [
							"Xử lý khi Top 5 và A/B/C lệch phiên",
							"Handle stale Top 5 and A/B/C",
						],
						text: [
							"Nếu Top 5 và bảng so sánh khác phiên bản dữ liệu, công thức chấm điểm, ngành, bán kính hoặc trọng số, hộp hiện cảnh báo “Top 5 và so sánh đang khác phiên dữ liệu hoặc cấu hình chấm điểm.” kèm danh sách khác biệt. Chọn “Chỉ xuất Top 5” hoặc “Chỉ xuất so sánh A/B/C”; bộ lọc không tự thay đổi. Muốn xuất cả hai thì tính lại Top 5 ở cấu hình hiện tại trước.",
							"If Top 5 and the comparison differ in data version, scoring formula, industry, radius or weights, the dialog warns “Top 5 and the comparison come from different data versions or scoring settings.” and lists the differences. Choose “Export Top 5 only” or “Export A/B/C comparison only”; filters are not changed automatically. To export both, recompute Top 5 under the current setup first.",
						],
						controls: [
							["Chỉ xuất Top 5", "Export Top 5 only"],
							["Chỉ xuất so sánh A/B/C", "Export A/B/C comparison only"],
						] as const,
					},
					{
						title: [
							"Tải tệp và xử lý trạng thái",
							"Download the file and handle states",
						],
						text: [
							"Bấm “Tải PDF”: nút đổi thành “Đang tạo PDF…” và chống bấm lặp; thành công hiện “Đã tạo tệp PDF. Có thể tải lại nếu cần.” với nút “Tải lại PDF”. Tệp tải xuống có dạng Hue-Market-Research_<industry>_<radius-m>m_<YYYY-MM-DD>.pdf, ngày theo giờ Việt Nam, tên tệp được làm an toàn. Khi lỗi, hộp hiện “Không tạo được PDF: … Kết quả trên màn hình vẫn giữ nguyên; hãy thử lại hoặc dùng nút in.” và nút “In báo cáo” vẫn dùng được. Snapshot được chốt ngay khi bấm tải để thay đổi bộ lọc sau đó không trộn hai lần chạy vào cùng tệp.",
							"Click “Download PDF”: the button becomes “Generating PDF…” and blocks repeat clicks; success shows “The PDF was created. You can download it again if needed.” with “Download PDF again”. The file is named Hue-Market-Research_<industry>_<radius-m>m_<YYYY-MM-DD>.pdf using the Vietnam calendar date with a safe name. On failure the dialog says “Could not create the PDF: … Results on screen are unchanged; try again or use the print button.” and “Print report” stays usable. The snapshot is frozen when you click download, so later filter changes cannot mix two runs into one file.",
						],
						controls: [
							["Tải PDF", "Download PDF"],
							["Đang tạo PDF…", "Generating PDF…"],
							["Tải lại PDF", "Download PDF again"],
							["In báo cáo", "Print report"],
						] as const,
					},
					{
						title: ["Biết báo cáo chứa gì", "Know what the report contains"],
						text: [
							"Báo cáo khổ A4 dọc, lề khoảng 15 mm, chữ thân khoảng 10 pt, nền trắng, tiêu đề phân cấp, số trang và ngày xuất; ca đầy đủ thường 3–5 trang và tự ngắt theo nội dung. Bìa tóm tắt nêu ngành, bán kính, phạm vi, ngày, số mốc đã xét và hạn chế chính; phần bản đồ là bản đồ vector dựng từ dữ liệu dự án được phép dùng (ranh giới, đường, nước) cùng chú giải, hướng Bắc, thước tỷ lệ và ghi công, không dùng ảnh chụp canvas hay tile nền bên ngoài. Phần so sánh có biểu đồ thanh ba trục cùng thang 0–100 kèm số, bảng điểm tổng, đối thủ, cơ sở mẫu, tiếp cận đường và cảnh báo. Trường thiếu ghi “Chưa có dữ liệu” hoặc dấu gạch kèm chú thích, không cộng các vòng chồng lấn thành tổng khách hàng.",
							"The report is A4 portrait with about 15 mm margins, 10 pt body text, white background, graded headings, page numbers and export date; a full case runs 3–5 pages and breaks naturally by content. The cover summary states industry, radius, scope, date, sites examined and the main limitation; the map is vector drawn from permitted project geometry (boundaries, roads, water) with legend, north arrow, scale bar and credits, never a canvas screenshot or external basemap tiles. The comparison section has a three-axis grouped bar chart on one 0–100 scale with values, plus scores, competitors, sample businesses, road access and warnings. Missing fields read “No data” or a dash with a note, and overlapping rings are never added into a customer total.",
						],
					},
				],
			},
			{
				kind: "callout",
				tone: "note",
				title: ["Bản in cũ vẫn còn", "The old printout remains"],
				text: [
					"“In bản bằng chứng” và “In báo cáo” dùng hộp thoại in của trình duyệt và không phụ thuộc vào thư viện PDF. Nếu trình duyệt chặn tải tệp hoặc quá trình tạo PDF lỗi, hãy dùng nút in làm phương án dự phòng.",
					"“Print the evidence report” and “Print report” use the browser print dialog and do not depend on the PDF library. If the browser blocks downloads or PDF generation fails, use the print button as the fallback.",
				],
			},
			{
				kind: "links",
				items: [routeLinks.compare, routeLinks.credits, routeLinks.privacy],
			},
		],
	},
	{
		id: "route-fieldwork",
		kicker: ["Trang 5/6", "Route 5/6"],
		nav: ["Thực địa", "Fieldwork"],
		title: [
			"Thực địa: tuyến tiếp cận và phiếu khảo sát",
			"Fieldwork: access routes and survey sheet",
		],
		lede: [
			"Thực địa dựng hành lang cầu, thứ tự điểm dừng, phép đo tọa độ và phiếu kiểm tra tại chỗ. Phiếu nằm trên thiết bị này; không có gì được gửi đi trừ khi bạn đồng ý và bấm tính tuyến.",
			"Fieldwork builds a bridge corridor, ordered stops, coordinate readouts and an on-site checklist. The sheet stays on this device; nothing is sent unless you consent and press calculate route.",
		],
		blocks: [
			{
				kind: "steps",
				items: [
					{
						title: [
							"Tiếp nhận từ Mặt bằng (nếu có)",
							"Receive from Sites (if any)",
						],
						text: [
							"Nếu đến từ nút “Chuyển sang Thực địa”, trang hiện “Đã tiếp nhận từ So sánh mặt bằng” kèm số điểm, ngành và bán kính. Bạn xác nhận bằng “Tạo phiếu từ N điểm” hoặc xử lý phần đã có: “Giữ phiếu cũ”, “Hợp nhất / Nâng cấp”, “Cập nhật ngữ cảnh”, “Tạo lượt khảo sát riêng”, “Bỏ qua”. Không tự tạo phiếu trước khi bạn xác nhận; dữ liệu chi phí riêng tư không đi qua URL hay bộ nhớ chuyển tiếp.",
							"If you arrive via “Send to Fieldwork”, the page shows “Received from Site Comparison” with site count, industry and radius. Confirm with “Create sheet from N sites” or handle the existing one: “Keep existing sheet”, “Merge / Upgrade”, “Update context”, “Start separate session”, “Dismiss”. Nothing is created before you confirm; private financial data never travels in the URL or handoff storage.",
						],
						controls: [
							[
								"Đã tiếp nhận từ So sánh mặt bằng",
								"Received from Site Comparison",
							],
							["Tạo phiếu từ N điểm", "Create sheet from N sites"],
							["Giữ phiếu cũ", "Keep existing sheet"],
							["Hợp nhất / Nâng cấp", "Merge / Upgrade"],
						] as const,
					},
					{
						title: [
							"Chọn cầu và hai đầu cầu",
							"Choose a bridge and its two ends",
						],
						text: [
							"Chưa có lớp đường thì bấm “Tải lớp đường” (bảng ghi “Chưa tải lớp đường nên chưa đọc được cầu, phố và kiệt.”). Chọn một cây cầu trong danh sách, hoặc bấm “Dùng hai điểm mẫu A/B”. Hình học cầu lấy từ các đoạn đường cùng tên trong lớp đường, gồm cả đường dẫn; “Khoảng cách thẳng” là đường thẳng giữa hai đỉnh xa nhau nhất, không phải chiều dài công bố của công trình. Bảng cạnh bên liệt kê “Phố và kiệt trong bán kính” và “Điểm quanh mỗi đầu cầu”; nhãn kiệt không nói tải trọng hay xe tải vào được, phải ghi tại chỗ.",
							"Without the road layer click “Load the road layer” (the panel says “The roads layer is not loaded, so bridges, streets and alleys cannot be read.”). Pick a bridge from the list or click “Load the public A/B examples”. Bridge geometry comes from same-named road segments in the roads layer, approaches included; “Straight span” is the straight line between the farthest vertices, not the official structure length. The side table lists “Streets and alleys in the radius” and “Points around each bridge end”; an alley label says nothing about load capacity or truck access, which is written on site.",
						],
						controls: [
							["Tải lớp đường", "Load the road layer"],
							["Dùng hai điểm mẫu A/B", "Load the public A/B examples"],
							["Khoảng cách thẳng", "Straight span"],
						] as const,
					},
					{
						title: ["Lập thứ tự điểm dừng", "Build the stop order"],
						text: [
							"Trong “Gợi ý điểm dừng” bấm “Thêm” cho điểm có tên muốn khảo sát, hoặc chọn một điểm có tên trên bản đồ rồi bấm “Thêm điểm đang chọn trên bản đồ”. Trong “Điểm dừng theo thứ tự” dùng “Lên”, “Xuống”, “Bỏ” để sắp xếp; thứ tự này là thứ tự đi thực địa. Giới hạn 6 điểm dừng: đủ thì báo “Đã đủ 6 điểm; bỏ bớt trước khi thêm.” Điểm đã lưu không còn trong lớp đang tải sẽ được báo rõ thay vì biến mất im lặng.",
							"Under “Suggested stops” click “Add” for a named point you want to survey, or select a named point on the map and click “Add the point selected on the map”. Under “Stops in order” use “Up”, “Down”, “Remove” to arrange them; the order is the driving order. The limit is six stops: “6 stops is the limit; remove one first.” Saved stops missing from the loaded layer are reported, not silently dropped.",
						],
						controls: [
							["Gợi ý điểm dừng", "Suggested stops"],
							["Thêm", "Add"],
							[
								"Thêm điểm đang chọn trên bản đồ",
								"Add the point selected on the map",
							],
							["Lên / Xuống / Bỏ", "Up / Down / Remove"],
						] as const,
					},
					{
						title: ["Tinh chỉnh ghim thực địa", "Fine-tune the fieldwork pin"],
						text: [
							"Kéo ghim trên bản đồ hoặc dùng “Ghim thực địa & tinh chỉnh tọa độ”: chọn “Bước dịch chuyển” 5 m, 10 m hoặc 25 m rồi bấm “↑ Bắc”, “↓ Nam”, “← Tây”, “→ Đông”; “Hoàn tác dịch chuyển” và “Về tọa độ gốc” đưa ghim về. Sao chép tọa độ ở các định dạng DD, DMS, UTM 48N, GeoJSON; nút “Thêm ghim này vào phiếu thực địa” thêm điểm dừng, còn “Mở Google Maps”, “Chỉ đường Google Maps”, “Đi bộ Google Maps” mở liên kết ngoài không dùng khóa API. Bấm “Định vị GPS” nếu muốn trình duyệt lấy vị trí; nút đổi thành “Dừng GPS” khi đang chạy và có thể “Dùng vị trí GPS làm điểm xuất phát”.",
							"Drag the pin or use “Fieldwork pin & coordinate fine-tune”: pick a “Nudge step” of 5 m, 10 m or 25 m then click “↑ N”, “↓ S”, “← W”, “→ E”; “Undo nudge” and “Reset to anchor” restore it. Copy coordinates in DD, DMS, UTM 48N or GeoJSON; “Add this pin to fieldwork sheet” adds a stop, while “Open in Google Maps”, “Google Maps Directions”, “Walking Directions” open key-free external links. Click “Live GPS” if you want the browser position; it becomes “Stop GPS” while active and offers “Use GPS as route origin”.",
						],
						controls: [
							[
								"Ghim thực địa & tinh chỉnh tọa độ",
								"Fieldwork pin & coordinate fine-tune",
							],
							["Bước dịch chuyển", "Nudge step"],
							[
								"Thêm ghim này vào phiếu thực địa",
								"Add this pin to fieldwork sheet",
							],
							["Định vị GPS / Dừng GPS", "Live GPS / Stop GPS"],
						] as const,
					},
					{
						title: [
							"Tính tuyến với đồng ý rõ ràng",
							"Calculate a route with explicit consent",
						],
						text: [
							"Trong “Tuyến thực tế hay đường thẳng”, chọn “Điểm xuất phát” (mốc công khai, đầu cầu, điểm quét hoặc “Ghim thực địa hiện tại”; GPS trực tiếp chỉ dùng khi đã bật GPS), rồi chọn “Điểm đến” là một điểm dừng. Muốn gửi yêu cầu, tích “Tôi đồng ý gửi điểm xuất phát và mã điểm đến tới dịch vụ tính tuyến (WeMap / VIETMAP).” rồi bấm “Tính tuyến”; chưa đồng ý thì chỉ xem được khoảng cách thẳng, không gửi gì. Kết quả ghi rõ “Tuyến thực tế” hoặc “Đường thẳng, chưa có tuyến thực tế”; đường thẳng là nét đứt ước lượng, không phải lộ trình đường phố. Nếu dịch vụ không trả lời, vẫn xem được khoảng cách thẳng và mở “Chỉ đường Google Maps (ô tô/xe máy)”, “Đi bộ Google Maps”.",
							"Under “A real route or a straight line”, pick “Starting point” (public landmark, bridge end, scan point or “Current fieldwork pin”; live GPS only after enabling GPS), then a stop as “Destination”. To send the request tick “I agree to send the starting point and the destination id to the routing service (WeMap / VIETMAP).” and click “Get the route”; without consent you only read a straight distance and nothing is sent. Results label “Live route” or “Straight line, no live route”; a straight line is a dashed estimate, not a street itinerary. If the service does not answer, straight distance and “Google Maps Directions (driving)” or “Google Maps Walking” still work.",
						],
						controls: [
							[
								"Tôi đồng ý gửi điểm xuất phát và mã điểm đến tới dịch vụ tính tuyến (WeMap / VIETMAP).",
								"I agree to send the starting point and the destination id to the routing service (WeMap / VIETMAP).",
							],
							["Tính tuyến", "Get the route"],
							["Tuyến thực tế", "Live route"],
							[
								"Đường thẳng, chưa có tuyến thực tế",
								"Straight line, no live route",
							],
						] as const,
					},
					{
						title: [
							"Ghi phiếu tại chỗ và xuất bản nháp",
							"Fill the on-site sheet and export the draft",
						],
						text: [
							"Trong “Phiếu kiểm tra tại chỗ”, chỉ đánh dấu sau khi đã đứng tại điểm: “Đã thấy lối vào”, “Đã thấy chỗ dừng hoặc quay xe”, “Khung giờ giao hàng ghi tại chỗ”, ghi chú, “Giá thuê ghi tại chỗ”, “Mặt tiền đo tại chỗ (m)”, “Lưu lượng người qua, đếm tại chỗ”. Nút “Thêm ảnh tại chỗ” chỉ giữ ảnh trong phiên này trên thiết bị; ảnh không tải lên, không vào bản sao chép, không in kèm. Ở “Tổng hợp cục bộ và hỗ trợ”, dùng “Sao chép bản nháp”, “In phiếu thực địa”, “Tải CSV”, “Tải GeoJSON”; nếu trình duyệt chặn sao chép, chọn toàn bộ văn bản để chép tay. Trang không tự nộp khảo sát hay yêu cầu hỗ trợ; muốn hỏi về lối vào, tải trọng hoặc giấy tờ, mở “Tra cứu yêu cầu hỗ trợ”.",
							"Under “On-site checklist”, tick only after standing at the point: “Entrance seen”, “Parking or turning space seen”, “Delivery window written on site”, notes, “Rent as stated on site”, “Frontage measured on site (m)”, “Footfall counted on site”. “Add on-site photos” keeps images only in this session on this device; they are not uploaded, copied into the draft or printed. Under “Local summary and support” use “Copy the draft”, “Print the field record”, “Download CSV”, “Download GeoJSON”; if copying is blocked, select the text to copy by hand. The page never submits a survey or request by itself; for entrance, load or paperwork questions open “Check a support request”.",
						],
						controls: [
							["Phiếu kiểm tra tại chỗ", "On-site checklist"],
							["Đã thấy lối vào", "Entrance seen"],
							["Thêm ảnh tại chỗ", "Add on-site photos"],
							["Sao chép bản nháp", "Copy the draft"],
							["In phiếu thực địa", "Print the field record"],
							["Tải CSV", "Download CSV"],
							["Tải GeoJSON", "Download GeoJSON"],
						] as const,
					},
				],
			},
			{
				kind: "callout",
				tone: "warn",
				title: [
					"Ghim tự đặt chỉ đo đường thẳng",
					"Custom pins only measure straight lines",
				],
				text: [
					"Ghim tự đặt không có mã POI công bố nên chỉ dùng để đo đường thẳng trên thiết bị. Dịch vụ tính tuyến chỉ nhận điểm có mã POI công bố khi bạn đã đồng ý; liên kết Google Maps là URL không khóa API. Ghi chú, giờ giao hàng, giá thuê, mặt tiền và lưu lượng nằm trong bộ nhớ thiết bị, không gửi lên máy chủ.",
					"A custom pin has no published POI id and only supports on-device straight-line measurement. Routing accepts published POI ids only after you consent; Google Maps links are key-free URLs. Notes, delivery windows, rent, frontage and footfall live in device memory and are not uploaded.",
				],
			},
			{
				kind: "links",
				items: [routeLinks.fieldwork, routeLinks.compare, routeLinks.privacy],
			},
		],
	},
	{
		id: "route-heritage",
		kicker: ["Trang 6/6", "Route 6/6"],
		nav: ["Bản sắc Huế", "Huế heritage"],
		title: [
			"Bản sắc Huế: địa danh, mùa vụ và thủ tục",
			"Huế heritage: sights, seasons and procedures",
		],
		lede: [
			"Trang /hue/heritage là bản đồ địa danh kèm bảng công cụ nghiên cứu: phân tích quanh điểm, lịch 12 tháng, làng nghề & ẩm thực, tư liệu & hỗ trợ và trợ lý AI. Mọi số đếm đều nêu rõ nhóm và phạm vi.",
			"The /hue/heritage page is a sight map with a research tools drawer: around a point, 12-month calendar, crafts & food, records & support and the AI assistant. Every count names its group and scope.",
		],
		blocks: [
			{
				kind: "steps",
				items: [
					{
						title: ["Tìm hoặc khám phá địa danh", "Search or explore sights"],
						text: [
							"Gõ vào ô tìm kiếm “Tìm địa danh Huế”; kết quả gợi ý hiện tên và loại, dùng phím mũi tên và Enter hoặc bấm để chọn. Nút “Khám phá (20 mốc)” mở danh mục theo nhóm; các chip nhanh gồm “Kinh thành”, “Sông Hương”, “Đền chùa”, “Lăng tẩm”. Dùng “Về trung tâm” hoặc “Toàn Huế” để căn lại khung; Esc đóng menu, popup hoặc ngăn công cụ.",
							"Type in “Search Huế sights”; suggestions show name and kind, use arrow keys and Enter or click to select. “Explore (20 sights)” opens the grouped catalogue; quick chips include “Citadel”, “Perfume River”, “Temples”, “Royal tombs”. “Back to centre” and “All Huế” reframe the map; Esc closes menus, popups or the tools drawer.",
						],
						controls: [
							["Tìm địa danh Huế", "Search Huế sights"],
							["Khám phá (20 mốc)", "Explore (20 sights)"],
							[
								"Kinh thành / Sông Hương / Đền chùa / Lăng tẩm",
								"Citadel / Perfume River / Temples / Royal tombs",
							],
						] as const,
					},
					{
						title: ["Đọc popup địa danh", "Read a sight popup"],
						text: [
							"Popup hiện tên, mô tả, ảnh kèm ghi công “Nguồn Wikimedia Commons” (hoặc “Chưa tải được ảnh”), vĩ độ, kinh độ, “Sao chép” và nút “Mở trên Bản đồ Huế”. Dòng “Điểm đại diện trên bản đồ, không phải lối vào đã xác minh.” nhắc rằng đây chỉ là mốc đại diện, không phải cổng vào đã kiểm chứng; nút × hoặc “Đóng” để tắt.",
							"The popup shows name, description, a photo with “Wikimedia Commons source” credit (or “Photo unavailable”), latitude, longitude, “Copy” and “Open in Huế map”. The line “Representative point on the map, not a verified entrance.” reminds you it is a representative mark, not a checked entrance; use × or “Close” to dismiss.",
						],
						controls: [
							["Sao chép", "Copy"],
							["Mở trên Bản đồ Huế", "Open in Huế map"],
							["Đóng", "Close"],
						] as const,
					},
					{
						title: ["Đổi nguồn bản đồ và chế độ", "Change map source and mode"],
						text: [
							"Trong “Nguồn bản đồ” chọn “Cố đô” hoặc “WeMap · 2D” (nếu WeMap chưa cấu hình sẽ ghi “Chưa cấu hình WeMap”); lỗi WeMap sẽ tự quay về Cố đô kèm nút “Thử lại”. Dùng “2D” hoặc “3D” để đổi chế độ; ở 3D, dòng nhắc ghi “Mô hình địa danh minh họa từ kích thước công bố, không phải bản sao 3D đo đạc.” Các nút “Phóng to”, “Thu nhỏ”, “Xoay trái”, “Xoay phải” điều khiển khung nhìn; bản đồ vẫn có ghi công nguồn theo giấy phép.",
							"Under “Map source” choose “Cố đô” or “WeMap · 2D” (if WeMap is absent it says “WeMap is not configured”); a WeMap failure falls back to Cố đô with “Try again”. Use “2D” or “3D” to switch mode; in 3D the note reads “Landmark models are illustrative, built from published dimensions, not measured 3D scans.” “Zoom in”, “Zoom out”, “Rotate left” and “Rotate right” move the camera, and map attribution remains visible.",
						],
						controls: [
							["Nguồn bản đồ", "Map source"],
							["Cố đô / WeMap · 2D", "Cố đô / WeMap · 2D"],
							["2D / 3D", "2D / 3D"],
							["Phóng to / Thu nhỏ", "Zoom in / Zoom out"],
						] as const,
					},
					{
						title: ["Mở ngăn Công cụ", "Open the Tools drawer"],
						text: [
							"Bấm “Công cụ” ở thanh phải để mở “Công cụ nghiên cứu”; nút × đóng ngăn. Năm mục là “Phân tích quanh điểm”, “Lịch 12 tháng”, “Làng nghề & Ẩm thực”, “Tư liệu & Hỗ trợ”, “Trợ lý AI”. Nếu thiếu lớp dữ liệu, ngăn báo “Không tải được: …” kèm “Thử lại”; thiếu POI thì “Đang tải dữ liệu…”. Chọn một mục để mở nội dung bên dưới.",
							"Click “Tools” on the right rail to open “Research tools”; × closes the drawer. The five sections are “Around a point”, “12-month calendar”, “Crafts & food”, “Records & support” and “AI assistant”. Missing layers show “Could not load: …” with “Retry”; without POIs it reads “Loading data…”. Pick a section to open its content.",
						],
						controls: [
							["Công cụ", "Tools"],
							["Phân tích quanh điểm", "Around a point"],
							["Lịch 12 tháng", "12-month calendar"],
							["Làng nghề & Ẩm thực", "Crafts & food"],
							["Tư liệu & Hỗ trợ", "Records & support"],
							["Trợ lý AI", "AI assistant"],
						] as const,
					},
					{
						title: [
							"Đọc phân tích, lịch và tư liệu",
							"Read analysis, calendar and records",
						],
						text: [
							"“Phân tích quanh điểm” cần một địa danh đang chọn và đo trong bán kính 2 km: bảng “Nhóm / Trong 2 km / Toàn lớp” cho các nhóm “Di tích, danh thắng”, “Du lịch, tham quan”, “Lưu trú”, “Ăn uống”, “Làng nghề”, cùng “Điểm gần nhất theo nhóm”. Dòng nhắc ghi rõ vòng tròn là vòng tham chiếu, không phải ranh giới bảo vệ hay bán kính pháp lý. “Lịch 12 tháng” liệt kê sự kiện đã công bố theo tháng/năm, mỗi sự kiện có nguồn; đây là chương trình đã công bố, không phải số lượt khách hay doanh thu. “Làng nghề & Ẩm thực” ghi rõ bản ghi làng nghề là mốc đã có tên, không phải xưởng đã xác minh, và liệt kê món ăn Huế. “Tư liệu & Hỗ trợ” mở hồ sơ và thủ tục kèm cơ quan và ngày kiểm tra. “Trợ lý AI” dùng cùng quy tắc đồng ý và dẫn nguồn như các trang nghiên cứu khác.",
							"“Around a point” needs a selected sight and measures within a 2 km reference circle: a table of “Group / Within 2 km / All” for “Monuments & sights”, “Tourism & attractions”, “Lodging”, “Food & drink”, “Craft villages”, plus “Nearest places by group”. The note states the circle is a reference ring, not a protection boundary or legal radius. “12-month calendar” lists published events by month/year with sources; it is a published programme, not visitor volume or revenue. “Crafts & food” states that craft records are named landmarks, not verified workshops, and lists Huế dishes. “Records & support” opens listings and procedures with agency and checked date. “AI assistant” follows the same consent and grounding rules as other study pages.",
						],
						controls: [
							["Phân tích quanh điểm", "Around a point"],
							["Lịch 12 tháng", "12-month calendar"],
							["Làng nghề & Ẩm thực", "Crafts & food"],
							["Tư liệu & Hỗ trợ", "Records & support"],
						] as const,
					},
				],
			},
			{
				kind: "callout",
				tone: "note",
				title: [
					"Vòng tham chiếu không phải ranh giới pháp lý",
					"Reference rings are not legal boundaries",
				],
				text: [
					"Không có lớp đa giác bảo vệ hay vùng đệm pháp lý trong dữ liệu đã công bố, nên trang chỉ đo khoảng cách thẳng và nói rõ giới hạn. Số đếm từng nhóm là một tập con được định nghĩa của lớp POI (ví dụ nhóm lưu trú rộng hơn danh mục thị trường “Khách sạn”), không đại diện cho toàn bộ điểm trong thành phố.",
					"No protection or buffer polygon is published in this dataset, so the page measures straight-line distance and states the limit. Each group count is a defined subset of the POI layer (for example the lodging group is wider than the “Hotels” market category), not the whole city's points.",
				],
			},
			{
				kind: "links",
				items: [routeLinks.heritage, routeLinks.map, routeLinks.credits],
			},
		],
	},
	{
		id: "dieu-khien",
		kicker: ["Thao tác", "Controls"],
		nav: ["Điều khiển & phím tắt", "Controls & shortcuts"],
		title: [
			"Điều khiển và phím tắt thường dùng",
			"Common controls and shortcuts",
		],
		lede: [
			"Bảng tra nhanh các nút và phím tắt đang có trên giao diện. Mọi nút đều dùng được bằng bàn phím và có nhãn trợ năng.",
			"A quick reference to the buttons and keys the source actually implements. Every control works from the keyboard and carries an accessible label.",
		],
		blocks: [
			{
				kind: "cards",
				items: [
					{
						title: ["Bản đồ Huế", "Huế map"],
						meta: [
							"Bàn phím: + / − / 0, mũi tên, Enter, PageUp/PageDown, Esc",
							"Keys: + / − / 0, arrows, Enter, PageUp/PageDown, Esc",
						],
						text: [
							"“Phóng to”, “Thu nhỏ”, “Toàn cảnh”; trong ô tìm kiếm dùng mũi tên để chọn và Enter để mở; PageUp/PageDown đổi trang kết quả. Esc đóng bảng chọn hoặc popup. Khi tiêu điểm ở bảng “Công cụ bản đồ”, M/D/R đổi chế độ đo, vẽ, bán kính.",
							"“Zoom in”, “Zoom out”, “Whole city”; in search use arrows and Enter to open a result, PageUp/PageDown to page. Esc closes a popup or picker. When the “Map tools” panel has focus, M/D/R switch measure, draw and radius.",
						],
					},
					{
						title: ["Mặt bằng & Top 5", "Sites & Top 5"],
						meta: [
							"A/B/C tối đa 3; 250 m · 500 m · 750 m · 1 km",
							"A/B/C max 3; 250 m · 500 m · 750 m · 1 km",
						],
						text: [
							"“Bấm bản đồ để thêm điểm” thêm lần lượt A → B → C; đủ ba thì thay C và có “Hoàn tác thay điểm C”. “Nạp A/B mẫu” đưa cặp công khai; “Căn lại A/B” và “x +/−” điều khiển khung đôi; “Đồng bộ hai khung” khóa cùng căn. Trong Top 5, chọn dòng bằng “Chọn so sánh”, đổi thứ tự bằng “Lên”/“Xuống”, bỏ bằng “Bỏ chọn”, xác nhận bằng “Đưa vào so sánh”.",
							"“Click the map to add a site” adds A → B → C in turn; after three it replaces C with “Undo replacing C”. “Load sample A/B” adds the public pair; “Reframe A/B” and “+ / −” drive the dual frames; “Sync panes” locks them together. In Top 5 select rows with “Select for comparison”, reorder with “Up”/“Down”, drop with “Remove”, confirm with “Send to comparison”.",
						],
					},
					{
						title: ["PDF & bản in", "PDF & print"],
						meta: [
							"“Tải PDF nâng cao” · “In bản bằng chứng” · “In báo cáo”",
							"“Download advanced PDF” · “Print the evidence report” · “Print report”",
						],
						text: [
							"Trong tab “Báo cáo”, nút PDF và nút in nằm cạnh nhau. Hộp PDF dùng checkbox cho bản đồ, so sánh, phụ lục phương pháp và tài chính; nút “Tải PDF” đổi thành “Đang tạo PDF…” khi chạy và “Tải lại PDF” sau khi xong. Khi lỗi hoặc cần in, dùng “In báo cáo”.",
							"In the “Print Report” tab the PDF and print buttons sit side by side. The PDF dialog uses checkboxes for map, comparison, method appendix and finance; “Download PDF” becomes “Generating PDF…” while working and “Download PDF again” after success. On error or when you need paper, use “Print report”.",
						],
					},
					{
						title: ["Thực địa & Bản sắc Huế", "Fieldwork & Huế heritage"],
						meta: [
							"Bước dịch 5/10/25 m; Esc đóng menu",
							"Nudge 5/10/25 m; Esc closes menus",
						],
						text: [
							"Thực địa: “Định vị GPS”/“Dừng GPS”, “Bước dịch chuyển” 5, 10, 25 m, “↑ Bắc/↓ Nam/← Tây/→ Đông”, “Thêm ghim này vào phiếu thực địa”; danh sách tối đa 6 điểm. Bản sắc Huế: “Về trung tâm”, “Toàn Huế”, “2D”/“3D”, “Phóng to/Thu nhỏ/Xoay trái/Xoay phải”; Esc đóng tìm kiếm, popup, menu nguồn hoặc ngăn công cụ.",
							"Fieldwork: “Live GPS”/“Stop GPS”, “Nudge step” 5, 10, 25 m, “↑ N/↓ S/← W/→ E”, “Add this pin to fieldwork sheet”; the stop list holds at most six. Huế heritage: “Back to centre”, “All Huế”, “2D”/“3D”, “Zoom in/out”, “Rotate left/right”; Esc closes search, popups, the source menu or the tools drawer.",
						],
					},
				],
			},
		],
	},
	{
		id: "pham-vi-va-diem",
		kicker: ["Đọc số đúng", "Read figures correctly"],
		nav: ["Phạm vi & điểm số", "Scope & scores"],
		title: [
			"Phạm vi, điểm số và giới hạn phải đọc kèm",
			"Scope, scores and limits to read alongside",
		],
		lede: [
			"Đây là các cảnh báo xuất hiện trong chính giao diện. Chúng quyết định cách đọc mọi con số và không được bỏ qua khi so sánh hay trích báo cáo.",
			"These are the caveats the interface itself displays. They govern how every figure should be read and must travel with any comparison or report excerpt.",
		],
		blocks: [
			{
				kind: "cards",
				items: [
					{
						title: [
							"Điểm mặt bằng là xếp hạng tương đối",
							"Site scores are relative ranks",
						],
						text: [
							"Điểm ba trục = (bách phân vị nhu cầu × w₁ + bách phân vị cạnh tranh × w₂ + bách phân vị tiếp cận × w₃) ÷ 100. Bách phân vị là hạng giữa (midrank) trong tập phường tham chiếu cùng bán kính, đúng ngành đang chọn. Trục Cạnh tranh đảo chiều: càng ít điểm cùng ngành → bách phân vị càng cao. Ba trọng số phải có tổng đúng 100%, hệ thống không tự chia lại. Đây không phải doanh thu, lưu lượng khách hay xác suất thành công; bảng “4 bán kính × 5 bộ trọng số” chỉ cho biết thứ hạng đổi thế nào khi đổi bán kính/trọng số.",
							"Three-axis score = (demand percentile × w₁ + competition percentile × w₂ + access percentile × w₃) ÷ 100. A percentile is the midrank within reference wards at the same radius and selected industry. The competition axis is inverted: fewer same-industry points → higher percentile. The three weights must total exactly 100%; nothing is renormalised. This is not revenue, footfall or success probability; the “4 radii × 5 weight sets” matrix only shows how ranks change when radius or weights change.",
						],
					},
					{
						title: [
							"0 khác thiếu dữ liệu, mẫu mỏng khác thị trường trống",
							"Zero is not missing; a thin sample is not an empty market",
						],
						text: [
							"Lớp chưa nạp hoặc điểm bị loại cho kết quả “—”, “Chưa có dữ liệu” hoặc lý do cụ thể như “Thiếu lớp dữ liệu”, “Ngoài ranh thành phố”, “Bán kính chưa có bộ tham chiếu”, “Mẫu tham chiếu quá mỏng”, “Trọng số chưa đủ 100%”. Điểm 0 hợp lệ khi có kết quả thật bằng 0. Dưới 10 điểm cùng ngành trong vòng được cảnh báo “mẫu mỏng”, không kết luận cạnh tranh thấp. Cỡ mẫu tham chiếu thay đổi theo bán kính: mức 500 m–2 km dùng các phường tham chiếu có POI trong phường (loại phường không có POI); riêng 250 m còn loại thêm phường không có đoạn đường trong vòng 250 m.",
							"A layer that has not loaded or a rejected point reads “—”, “No data” or a named reason such as “A data layer is missing”, “Outside the city boundary”, “No reference set at this radius”, “Reference sample too thin”, “Weights do not add up to 100%”. A score of 0 is valid when the computed value is zero. Fewer than 10 same-industry points in the circle triggers a thin-sample warning, never a low-competition conclusion. Reference coverage varies by radius: 500 m–2 km use reference wards with a POI in the ward (wards with no POI are excluded); 250 m additionally excludes wards with no road segment inside the 250 m circle.",
						],
					},
					{
						title: [
							"Vòng tròn, giao phường và vùng ngoài ranh",
							"Circles, ward overlap and outside-boundary area",
						],
						text: [
							"Vòng tròn là khung đếm hình học, không phải thời gian đi lại, vùng hấp dẫn hay ranh giới pháp lý. “Phần giao của hai vòng” là diện tích hình học và điểm chung; điểm chung được tính một lần, không phải vùng khách chung hay tổng khách hàng. Phần diện tích nằm ngoài ranh phường công bố không được gán dân cư; các phường dùng chung giữa nhiều điểm dùng cùng mật độ cấp phường, còn khác biệt thực tế đến từ phần giao phường khác, cơ sở mẫu, đối thủ và đường. Địa giới OCHA COD-AB không dùng để phân định pháp lý.",
							"A circle is a geometric counting frame, not travel time, a catchment or a legal boundary. “Where the two circles meet” is geometric overlap area and shared points, each counted once; it is not a shared customer pool or customer total. Area outside published ward boundaries is not assigned residents; wards shared by sites inherit the same ward-level density, while real differences come from other intersecting wards, sample businesses, competitors and roads. OCHA COD-AB boundaries are not a legal delimitation.",
						],
					},
					{
						title: [
							"Top 5 có chủ ý và có giới hạn",
							"Top 5 is deliberate and bounded",
						],
						text: [
							"Ứng viên là POI có tên đã công bố trong mọi nhóm phù hợp; ngành chọn dùng để đếm đối thủ. Tập nghiêng về nơi có nhiều POI và không đại diện cho mọi mặt bằng. Chỉ mốc do người dùng chủ động chọn mới bị loại khỏi số đối thủ. Quy tắc khoảng cách tối thiểu min(250 m, bán kính / 2) là quy tắc đa dạng vị trí đề xuất, có thể tắt để xem “Thứ tự thuần điểm”; nó tách khỏi công thức chấm điểm và số mốc bị bỏ qua được ghi rõ. Đồng hạng trong ngưỡng 1e-6 giữ thứ tự ổn định theo mã. Nếu chỉ tìm được 1–4 mốc, bảng hiển thị đúng như vậy thay vì bù điểm; không suy đoán doanh thu, mặt tiền, giá thuê hay lượng khách.",
							"Candidates are published named POIs across all eligible groups; the selected industry counts competitors. The set leans toward POI-rich places and is not representative of every premises. Only an anchor the reader explicitly chooses is excluded from competitor counts. The min(250 m, radius / 2) minimum spacing rule is a proposed diversity rule that can be switched off for “Pure score order”; it is separate from scoring and the skipped count is stated. Ties within 1e-6 keep a stable order by id. If only one to four sites are found the panel shows exactly that instead of padding; it never guesses revenue, frontage, rent or visitor volume.",
						],
					},
					{
						title: ["Dữ liệu mẫu chưa xác minh", "The sample is unverified"],
						text: [
							"POI đếm mọi dòng trong ảnh chụp, gồm cả điểm không tên và chưa kiểm chứng còn mở; bản đồ chỉ vẽ điểm có tên (1.754) nên số trên bản đồ và bảng có thể khác nhau. 772 điểm kinh doanh mẫu (10 điểm công ty OSM và 762 cơ sở Overture; trong đó 38 DN đã xác minh MST qua VietQR/GDT) cùng 179 điểm cần duyệt (9 OSM, 170 Overture) là điểm dữ liệu tham khảo, không thay thế danh bạ đăng ký kinh doanh toàn thành phố. Ngành do nguồn gán và có thể sai; ít điểm có thể do thiếu dữ liệu, không chứng minh thiếu dịch vụ. Điểm chưa xác minh chưa khẳng định lối vào, quy mô hay tình trạng hoạt động.",
							"POI counts read every row in the snapshot, including unnamed and unverified open points; the map draws named points only (1,754), so map and table figures can differ. The 772 sample business sites (10 OSM company points and 762 Overture establishments, including 38 VietQR/GDT-verified active businesses) plus 179 review rows (9 OSM, 170 Overture) are reference data points, not a complete citywide business registry. The source-assigned industry can be wrong; few points may mean thin data, not missing services. Unverified points confirm neither entrance, scale nor trading status.",
						],
					},
					{
						title: [
							"PDF và bản in chỉ là bằng chứng sàng lọc",
							"PDF and printouts are screening evidence only",
						],
						text: [
							"Báo cáo ghi rõ ngày xuất, phiên bản dữ liệu, công thức, cỡ mẫu, nguồn và giới hạn. Bản đồ PDF là vector dựng từ dữ liệu dự án, không dùng ảnh nền hay ảnh chụp canvas; nếu thiếu lớp, báo cáo ghi phần thiếu thay vì bịa số. Tệp chỉ chốt dữ liệu tại thời điểm bấm tải, nên hãy tải lại sau khi đổi đầu vào. Tài chính do bạn nhập là giả định, không phải bằng chứng thị trường; báo cáo không tự chèn ghi chú riêng, bản nháp thực địa, lịch sử AI hay GPS cá nhân. Khuyến nghị chỉ phục vụ khảo sát ban đầu: kiểm tra hợp đồng thuê, diện tích, mặt tiền, lối vào, chỗ đỗ, giờ giao hàng, lưu lượng đếm tại chỗ, đối thủ, ngập mùa mưa và tư cách pháp lý.",
							"The report states export date, data version, formula, sample size, sources and limits. Its map is vector drawn from project data, never a basemap image or canvas screenshot; when a layer is missing the report names the gap instead of inventing figures. The file freezes data at download time, so download again after changing inputs. Financial inputs are your assumptions, not market evidence; the report never adds private notes, field drafts, AI history or personal GPS. Recommendations support initial screening only: verify the lease, usable area, frontage, entrance, parking, delivery hours, counted footfall, competitors, seasonal flooding and legal status.",
						],
					},
				],
			},
		],
	},
	{
		id: "du-lieu",
		kicker: ["Nguồn", "Provenance"],
		nav: ["Dữ liệu & nguồn", "Data & sources"],
		title: ["Dữ liệu, bản đồ nền và nguồn", "Data, basemaps and sources"],
		lede: [
			"Toàn bộ số liệu đọc từ các tệp và dịch vụ đã công bố; không có dữ liệu kinh doanh hay giá thuê nào được tự sinh. Danh sách giấy phép đầy đủ nằm ở trang Nguồn dữ liệu & giấy phép.",
			"Every figure reads from published files and services; no business or rent data is invented. The full licence list lives on the Data credits & licences page.",
		],
		blocks: [
			{
				kind: "cards",
				items: [
					{
						title: ["Ranh giới hành chính", "Administrative boundaries"],
						meta: [
							"OCHA COD-AB Việt Nam (HDX) · CC BY 3.0 IGO · bản 18/02/2026",
							"OCHA COD-AB Viet Nam (HDX) · CC BY 3.0 IGO · version 18/02/2026",
						],
						text: [
							"40 phường, xã được trích và hợp thành đường bao thành phố Huế. Đây là dữ liệu công bố để nghiên cứu, không dùng phân định pháp lý. Cùng bộ địa giới này được vẽ lại trong bản đồ PDF bằng phép chiếu mét.",
							"40 wards and communes extracted and merged into the Huế city outline. It is published data for research, not a legal delimitation. The same boundaries are redrawn in the PDF map using a metre projection.",
						],
					},
					{
						title: ["Dân số hồ sơ hành chính", "Administrative profile population"],
						meta: [
							"Hồ sơ sắp xếp đơn vị hành chính · đơn vị người",
							"Administrative reorganisation profiles · unit: people",
						],
						text: [
							"Đây là tổng hồ sơ theo đơn vị hành chính, không phải số liệu tổng điều tra dân số thời gian thực. Niên giám thành phố và hồ sơ sắp xếp là hai nguồn đo hai khái niệm khác nhau; báo cáo không cộng, không quy đổi và không chia tỉ lệ giữa chúng.",
							"This is the record total across administrative units, not a live census figure. City yearbook figures and reorganisation profiles measure different concepts; the report never adds, converts or ratio-links them.",
						],
					},
					{
						title: [
							"Đường, POI và cơ sở mẫu",
							"Roads, POIs and sample businesses",
						],
						meta: [
							"OSM 03/12/2026 · Overture 18/11/2026 · ODbL 1.0 / CDLA-Permissive-2.0",
							"OSM 03/12/2026 · Overture 18/11/2026 · ODbL 1.0 / CDLA-Permissive-2.0",
						],
						text: [
							"Đường, kiệt và POI: © OpenStreetMap contributors, qua HOT Raw Data API (03/12/2026), theo ODbL 1.0; lớp đường hiện ghi 30.444 đoạn, POI 2.935 điểm trong đó 1.754 điểm có tên. Công ty và cơ sở bổ sung: Overture Maps Places (18/11/2026) và OSM, gồm 772 điểm mẫu (762 Overture + 10 OSM, trong đó 38 DN đã xác minh VietQR/GDT; 179 điểm chờ duyệt gồm 170 Overture + 9 OSM), theo CDLA-Permissive-2.0 và ODbL 1.0. Tệp máy đọc được: roads.geojson, pois.geojson, companies.geojson. Quy ước đếm là số đoạn đường, không phải số phố duy nhất; chi tiết phương pháp ở OSM.md.",
							"Roads, alleys and POIs: © OpenStreetMap contributors via the HOT Raw Data API (03/12/2026), under ODbL 1.0; the road layer currently records 30,444 segments and the POI layer 2,935 points, of which 1,754 are named. Additional businesses and sites: Overture Maps Places (18/11/2026) and OSM, totalling 772 sample points (762 Overture + 10 OSM, including 38 VietQR/GDT-verified active businesses; 179 under review comprising 170 Overture + 9 OSM), under CDLA-Permissive-2.0 and ODbL 1.0. Machine-readable files: roads.geojson, pois.geojson, companies.geojson. Road counts are segments, not unique streets; method details are in OSM.md.",
						],
					},
					{
						title: ["Bản đồ nền và công cụ", "Basemaps and engines"],
						meta: [
							"VIETMAP · WeMap · MapLibre GL · OpenLayers · OpenFreeMap",
							"VIETMAP · WeMap · MapLibre GL · OpenLayers · OpenFreeMap",
						],
						text: [
							"Bản đồ Huế và các trang nghiên cứu dùng nền nội bộ MapLibre GL (có thể có nền WeMap/VIETMAP/OpenFreeMap khi máy chủ cấu hình). Khách hàng có thể dùng OpenLayers/Leaflet; Bản sắc Huế dùng bản đồ Cố đô hoặc WeMap · 2D. Để kiểm chứng tích hợp WeMap SDK (gói wemap-gl-js 0.0.4): mở Nguồn nền → WeMap trên /hue, /hue/compare hoặc /hue/fieldwork (yêu cầu máy chủ đặt biến WEMAP_MAP_TOKEN hoặc NEXT_PUBLIC_WEMAP_TOKEN); nếu thiếu khóa, bản đồ tự fallback về MapLibre GL nội bộ để không mất dữ liệu. Google Maps chỉ xuất hiện như lựa chọn bật rõ ràng trên Mặt bằng và tắt mặc định. Mọi bản đồ luôn hiển thị ghi công nguồn và giấy phép; đường dân dụng nội bộ lấy từ OSM snapshot 03/12/2026 theo ODbL. Xem đầy đủ tại /credits.",
							"The Huế map and study pages use the local MapLibre GL basemap (with WeMap/VIETMAP/OpenFreeMap available when configured server-side). Customers may use OpenLayers/Leaflet; Huế heritage uses the Cố đô map or WeMap · 2D. To verify the WeMap SDK integration (wemap-gl-js 0.0.4): choose Basemap source → WeMap on /hue, /hue/compare or /hue/fieldwork (requires WEMAP_MAP_TOKEN or NEXT_PUBLIC_WEMAP_TOKEN on the server); when unset, the map falls back to the local MapLibre GL engine without losing data. Google Maps appears only as an explicit opt-in on Sites and is off by default. Every map keeps source and licence attribution visible; local context layers come from the OSM snapshot 03/12/2026 under ODbL. Full list at /credits.",
						],
					},
				],
			},
			{
				kind: "links",
				items: [
					routeLinks.credits,
					routeLinks.osmMethod,
					routeLinks.osmCopyright,
					routeLinks.overture,
					routeLinks.ocha,
				],
			},
		],
	},
	{
		id: "rieng-tu",
		kicker: ["Riêng tư", "Privacy"],
		nav: ["Riêng tư & bộ nhớ", "Privacy & local storage"],
		title: [
			"Dữ liệu cá nhân, bộ nhớ thiết bị và sự đồng ý",
			"Personal data, local storage and consent",
		],
		lede: [
			"Các trang Huế không có tài khoản và không đồng bộ hồ sơ cá nhân. Một số tùy chọn và bản nháp nằm trong localStorage hoặc sessionStorage của trình duyệt; các luồng gửi dữ liệu đều có bước đồng ý riêng.",
			"Huế pages have no accounts and sync no personal profile. Some preferences and drafts live in browser localStorage or sessionStorage; every outbound flow has its own consent step.",
		],
		blocks: [
			{
				kind: "cards",
				items: [
					{
						title: ["Khóa lưu trên thiết bị", "Keys kept on this device"],
						meta: [
							"localStorage · sessionStorage",
							"localStorage · sessionStorage",
						],
						text: [
							"hue.atlas.shortlist.v1 (localStorage) giữ danh sách chọn 2–3 nơi có lý do ở Địa bàn. hue.study.v1 (sessionStorage) giữ phạm vi thẻ nghiên cứu và bỏ qua dữ liệu tài chính khi ghi. hue-fieldwork-plan-v1, hue-fieldwork-sessions-v1 (tối đa 20 phiên lưu trữ) và hue-compare-fieldwork-handoff-v1 (localStorage/sessionStorage) giữ phiếu thực địa và bàn giao Compare → Fieldwork; dữ liệu được làm sạch khi đọc. hue-survey-points lưu điểm khảo sát trên thiết bị; hue-food-survey chỉ đọc/ghi quan sát món-giá khi đã đồng ý; hue-passport-feedback lưu câu trả lời hộ chiếu khi đã đồng ý. hue:display-policy:v1 (sessionStorage) lưu tùy chọn nền/lớp theo phiên.",
							"hue.atlas.shortlist.v1 (localStorage) keeps the shortlist of 2–3 places with reasons on Areas. hue.study.v1 (sessionStorage) keeps the study scope and strips financial data when written. hue-fieldwork-plan-v1, hue-fieldwork-sessions-v1 (up to 20 archived sessions) and hue-compare-fieldwork-handoff-v1 (localStorage/sessionStorage) keep the fieldwork sheet and Compare → Fieldwork handoff; payloads are sanitised on read. hue-survey-points stores on-device survey points; hue-food-survey reads/writes dish-price observations only after consent; hue-passport-feedback keeps passport answers after consent. hue:display-policy:v1 (sessionStorage) stores per-session basemap/layer preferences.",
						],
					},
					{
						title: [
							"Không vào URL, bản nháp hay bản in",
							"Never in URLs, drafts or printouts",
						],
						text: [
							"Liên kết “Chia sẻ trạng thái bản đồ” chỉ ghi tâm công khai A/B, bán kính, lựa chọn, lớp và bộ lọc ảnh hưởng kết quả; không ghi GPS, ghi chú, ảnh, dữ liệu tài chính hay tâm riêng chưa được chia sẻ. Tọa độ camera chỉ vào URL khi bạn bấm chia sẻ. Khi chuyển Compare → Fieldwork, chi phí riêng tư không đi qua URL hay bộ nhớ chuyển tiếp. PDF không tự chèn ghi chú riêng, bản nháp thực địa, lịch sử AI hay vị trí GPS cá nhân; số liệu tài chính chỉ vào báo cáo khi bạn tích chọn. Ảnh tại chỗ chỉ ở trong phiên, không tải lên, không sao chép, không in.",
							"The “Share the map state” link records only public A/B centres, radius, selection, layers and result-affecting filters; it never records GPS, notes, photos, financial data or unshared private centres. Camera coordinates enter the URL only when you press share. On Compare → Fieldwork handoff, private costs never cross the URL or handoff storage. The PDF never adds private notes, field drafts, AI history or personal GPS; financial inputs are included only when you tick the box. On-site photos stay in the session: not uploaded, not copied, not printed.",
						],
					},
					{
						title: [
							"Trợ lý AI có bước đồng ý riêng",
							"The AI assistant has its own consent",
						],
						text: [
							"Trong phần “Trợ lý AI”, câu hỏi chỉ được gửi tới nhà cung cấp AI khi bạn tích ô đồng ý; chưa tích thì câu trả lời được tổng hợp trực tiếp từ dữ liệu công bố và không gửi tới nhà cung cấp AI. Khi đồng ý, yêu cầu gồm câu hỏi và số liệu tài chính đã nhập nếu có; không gửi tâm riêng, ghi chú, câu trả lời khảo sát, điện thoại hay email. Chỉ khớp đúng điểm công khai; không nhập thông tin cá nhân. Kết quả vẫn là phân tích sàng lọc, không phải tư vấn pháp lý hay dự báo.",
							"In the “AI assistant”, a question reaches the AI provider only after you tick consent; without it the answer comes from the server rule table and is not sent to the provider. With consent the request includes your question and entered financial figures if any; private centres, notes, survey answers, phone numbers and emails are not sent. Only exact public points are matched; do not type personal details. Outputs remain screening analysis, not legal advice or forecasts.",
						],
					},
					{
						title: [
							"Định tuyến, GPS và Google Maps",
							"Routing, GPS and Google Maps",
						],
						text: [
							"Ở Thực địa, “Tính tuyến” chỉ gửi điểm xuất phát và mã điểm đến tới dịch vụ WeMap/VIETMAP khi bạn tích “Tôi đồng ý gửi điểm xuất phát và mã điểm đến tới dịch vụ tính tuyến (WeMap / VIETMAP).”; chưa đồng ý thì chỉ có khoảng cách thẳng tính trên thiết bị. GPS trình duyệt chỉ bật khi bạn bấm “Định vị GPS” và ở lại thiết bị, trừ khi bạn chọn làm điểm xuất phát và đồng ý; bấm “Dừng GPS” để tắt. Liên kết Google Maps ngoài không dùng khóa API. Trên Mặt bằng, nền Google Maps tắt mặc định và chỉ tải sau khi bạn tích “Bật nền Google Maps”; khi bật, Google nhận vùng bản đồ đang xem kể cả vị trí A/B đã chọn, không nhận vị trí thiết bị; bỏ tích để xóa lựa chọn và quay lại WeMap/MapLibre.",
							"In Fieldwork, “Get the route” sends the starting point and destination id to the WeMap/VIETMAP routing service only after you tick “I agree to send the starting point and the destination id to the routing service (WeMap / VIETMAP).”; without it you get only an on-device straight line. Browser GPS activates only when you click “Live GPS” and stays on device unless you choose it as a route origin and consent; “Stop GPS” ends it. External Google Maps links use no API key. On Sites, the Google Maps basemap is off by default and loads only after you tick “Turn on the Google Maps basemap”; while on, Google receives the viewed area including any chosen A/B site, not device location; clear the box to forget the choice and return to WeMap/MapLibre.",
						],
					},
					{
						title: [
							"Xóa dữ liệu và yêu cầu hỗ trợ",
							"Clear data and support requests",
						],
						text: [
							"Phạm vi thẻ nghiên cứu xóa bằng “Đặt lại phạm vi trong thẻ này”; danh sách Địa bàn xóa bằng “Bỏ chọn cả phạm vi” hoặc bỏ từng mục; khảo sát món ăn xóa bằng “Xóa toàn bộ khảo sát” (xóa cả quan sát và sự đồng ý). Đóng trình duyệt hoặc xóa dữ liệu trang web sẽ xóa localStorage/sessionStorage còn lại trên thiết bị đó. Trang không tự gửi yêu cầu; nếu bạn chủ động gửi yêu cầu hỗ trợ, phần xử lý và quyền riêng tư được mô tả tại /privacy/inquiries và có thể tra cứu tại /inquiries/status.",
							"Clear the study scope with “Reset scope in this tab”; clear the Areas shortlist with “Clear the map scope” or remove entries; clear food surveys with “Delete every survey” (removes observations and consent). Closing the browser or clearing site data removes the remaining localStorage/sessionStorage on that device. The page never sends a request by itself; if you actively submit a support request, its handling and privacy are described at /privacy/inquiries and can be tracked at /inquiries/status.",
						],
					},
				],
			},
			{
				kind: "links",
				items: [routeLinks.privacy, routeLinks.status, routeLinks.credits],
			},
		],
	},
	{
		id: "xu-ly-su-co",
		kicker: ["Gỡ rối", "Troubleshooting"],
		nav: ["Xử lý sự cố", "Troubleshooting"],
		title: ["Xử lý sự cố thường gặp", "Troubleshooting common issues"],
		lede: [
			"Đối chiếu thông báo trên màn hình với cách xử lý tương ứng. Nguyên tắc chung: không đọc ô thiếu thành 0 và không tự đoán số khi lớp dữ liệu chưa sẵn sàng.",
			"Match the on-screen message to the fix. The rule throughout: never read a missing field as 0 and never guess figures while a layer is not ready.",
		],
		blocks: [
			{
				kind: "cards",
				items: [
					{
						title: [
							"Bản đồ trống hoặc trình duyệt không mở WebGL",
							"Blank map or browser cannot start WebGL",
						],
						text: [
							"Thông báo “Phiên trình duyệt này hiện không khởi tạo được bản đồ WebGL.” hoặc “Không dựng được bản đồ. Bạn vẫn có thể tìm kiếm và xem chi tiết.” Tìm kiếm, danh sách điểm và các tab nghiên cứu vẫn đọc dữ liệu đã tải; thử bật tăng tốc phần cứng, đổi trình duyệt/thiết bị hoặc dùng liên kết “Danh sách điểm & tọa độ”. Khung bản đồ lỗi không xóa kết quả tính toán.",
							"Messages “This browser session could not initialize the WebGL map.” or “The map could not start. Search and the detail panel still work.” Search, the point list and study tabs still read loaded data; try hardware acceleration, another browser/device, or the “Points & coordinates” link. A failed map frame does not erase computed results.",
						],
					},
					{
						title: ["Cảnh báo thiếu lớp dữ liệu", "Missing data-layer alert"],
						text: [
							"Thông báo đầu trang “Thiếu lớp dữ liệu, không đọc số thiếu là 0” kèm nút “Thử lại”. Bấm “Thử lại” sau khi kiểm tra mạng; ở Mặt bằng/Địa bàn/Thực địa dùng “Tải lớp đường” hoặc “Tải lớp đường ngay” nếu chỉ thiếu đường. Các ô thiếu sẽ hiện “—”, “Chưa có dữ liệu” hoặc lý do cụ thể cho đến khi lớp tải xong.",
							"The header alert reads “Missing layers; missing counts are not zeros” with “Retry”. Click “Retry” after checking the network; on Sites/Areas/Fieldwork use “Load the road layer” or “Load the road layer now” when only roads are missing. Empty cells read “—”, “No data” or a named reason until the layer arrives.",
						],
					},
					{
						title: [
							"Top 5 không chạy hoặc đang ở chế độ đi bộ",
							"Top 5 will not run or is in walking mode",
						],
						text: [
							"Nếu bảng ghi “Đang ở chế độ vùng đi bộ. Chuyển sang bán kính trước khi tìm Top 5.”, bấm “Chuyển sang bán kính” (hoặc đổi “Chế độ vùng đếm” về “Bán kính (m/km)”). Khi đang chạy, dùng “Hủy” để dừng; lỗi hiện “Lần tìm bị lỗi. Thử lại.” thì bấm “Tìm vị trí” lần nữa. Nếu vừa đổi ngành, bán kính, trọng số hoặc phạm vi, kết quả cũ báo “Đầu vào đã đổi; kết quả cũ không còn hiệu lực.” — chạy lại thay vì đọc số cũ.",
							"If the panel says “You are in walking catchment mode. Switch to a radius before finding Top 5.”, click “Switch to radius” (or set “Catchment mode” back to “Radius (m/km)”). While running, “Cancel” stops it; on “The search failed. Try again.” click “Find sites” again. If you just changed industry, radius, weights or scope, the old result says “Inputs changed; the old result no longer applies.” — rerun instead of reading stale numbers.",
						],
					},
					{
						title: [
							"Top 5 trả về ít hoặc 0 điểm",
							"Top 5 returns few or zero sites",
						],
						text: [
							"Đọc dòng đếm và lý do bị loại trước tiên: “Mẫu mỏng”, “Thiếu điểm”, “Bỏ qua … mốc vì quá gần mốc đã chọn.”, hoặc thông báo “Không có điểm nào đủ điểm. Thử mở rộng phạm vi, đổi bán kính hoặc tải lớp thiếu.” Thử đổi “Phạm vi lọc tâm” sang “Toàn TP Huế”, đổi bán kính 500 m/750 m/1 km, bỏ chọn “Thứ tự đề xuất (giữ khoảng cách)”, hoặc bấm “Tải lớp đường” nếu đường chưa nạp. Nếu chỉ có 1–4 mốc, bảng hiển thị đúng số đó; không có nút bù điểm giả.",
							"Read the counts and rejection reasons first: “Thin sample”, “Missing score”, “skipped for being too close”, or “No site had a valid score. Try a wider scope, another radius, or load the missing layer.” Try “All of Huế city” scope, a 500 m/750 m/1 km radius, untick “Proposed order (spacing kept)”, or click “Load the road layer” if roads are missing. With one to four sites the panel shows exactly that; there is no button to pad fake points.",
						],
					},
					{
						title: ["Trọng số chưa hợp lệ", "Invalid weights"],
						text: [
							"Cảnh báo “Trọng số hiện tại không hợp lệ — cần ba số không âm có tổng đúng 100%.” hoặc “Trọng số chưa đủ 100%”. Chỉnh ba ô Nhu cầu / Cạnh tranh / Tiếp cận cho tổng đúng 100%; hệ thống không tự chia lại. Có thể bấm một ô hợp lệ trong “Ma trận độ nhạy 4 bán kính × 5 bộ trọng số” để áp dụng bộ có sẵn, rồi dùng “Hoàn tác” nếu cần.",
							"Alerts read “Current weights are invalid — enter three non-negative numbers summing to 100%.” or “Weights do not add up to 100%.” Set Demand / Competition / Access to total exactly 100%; nothing is renormalised. You can click a valid cell in the “4-radius × 5-weight sensitivity matrix” to apply a preset, then “Undo” if needed.",
						],
					},
					{
						title: [
							"PDF bị khóa hoặc báo lệch phiên",
							"PDF disabled or stale-session warning",
						],
						text: [
							"Nếu hộp ghi “Chưa có dữ liệu để xuất báo cáo.”, hãy chọn ít nhất hai điểm A/B/C hoặc chạy “Tìm Top 5” trước. Nếu có cảnh báo “Top 5 và so sánh đang khác phiên dữ liệu hoặc cấu hình chấm điểm.”, chọn “Chỉ xuất Top 5” hoặc “Chỉ xuất so sánh A/B/C” (bộ lọc không tự đổi) hoặc tính lại Top 5. Khi ô tài chính bị khóa, báo “Chưa có dữ liệu tài chính để đưa vào báo cáo.” và tài chính chỉ vào báo cáo khi được tích. Nếu tạo PDF lỗi, kết quả trên màn hình giữ nguyên; bấm “Tải lại PDF” hoặc dùng “In báo cáo”/“In bản bằng chứng”.",
							"If the dialog says “There is no result to export yet.”, select at least two A/B/C sites or run “Find Top 5” first. If “Top 5 and the comparison come from different data versions or scoring settings.” appears, choose “Export Top 5 only” or “Export A/B/C comparison only” (filters are unchanged) or recompute Top 5. When finance is disabled it says “No financial inputs to include yet.” and finance is included only when ticked. If PDF generation fails, on-screen results stay; click “Download PDF again” or use “Print report”/“Print the evidence report”.",
						],
					},
					{
						title: [
							"Nền bản đồ lỗi hoặc không đổi được nền",
							"Basemap failed or will not switch",
						],
						text: [
							"WeMap hoặc VIETMAP lỗi sẽ tự chuyển về nền nội bộ MapLibre kèm thông báo và nút “Thử lại”, “Thử WeMap”, “Thử VIETMAP”; nền “Nền nội bộ” vẫn vẽ đủ đường, phường và tên phố. Nếu Google Maps lỗi, bỏ tích “Bật nền Google Maps” rồi tích lại để thử; hộp ghi “Nền Google không tải được. Bản đồ giữ WeMap hoặc MapLibre; bỏ chọn rồi chọn lại để thử lại.” Trên trang Bản đồ Huế, “Nhãn bổ sung” chỉ đổi nhãn lớp dữ liệu phân tích, không đổi chữ trên nền raster VIETMAP.",
							"A failed WeMap or VIETMAP basemap falls back to the local MapLibre basemap with a message and “Retry”, “Try WeMap” or “Try VIETMAP”; “Local basemap” still draws roads, wards and street names. If Google Maps fails, clear “Turn on the Google Maps basemap” and tick it again; the note reads “The Google basemap could not load. The map keeps WeMap or MapLibre; clear the box and tick it again to retry.” On the Huế map, “Extra labels” toggles analysis overlay labels only and never edits raster tile text.",
						],
					},
					{
						title: [
							"Tuyến bị chặn hoặc không có tuyến thực tế",
							"Route blocked or no live route",
						],
						text: [
							"Đọc lý do ngay dưới khối tuyến: “Chưa đồng ý nên không gửi.” → tích ô đồng ý gửi điểm xuất phát và mã điểm đến; “Điểm xuất phát nằm ngoài phạm vi thành phố Huế.” → chọn lại điểm xuất phát; “Điểm đến chưa có mã công bố.” → ghim tự đặt không định tuyến được, chỉ đo đường thẳng. “Đường thẳng, chưa có tuyến thực tế” là ước lượng nét đứt, không phải lộ trình đường phố. Nếu dịch vụ không trả lời, bấm “Tính tuyến”/“Thử lại” hoặc mở liên kết Google Maps; chưa cấu hình dịch vụ thì trang chỉ tính đường thẳng trên thiết bị.",
							"Read the reason under the route block: “No consent, so nothing was sent.” → tick the consent box; “The starting point is outside the city of Huế.” → pick another origin; “The destination has no published id.” → custom pins cannot be routed, only measured straight-line. “Straight line, no live route” is a dashed estimate, not a street itinerary. If the service does not answer, click “Get the route”/“Try again” or open Google Maps; with online routing off the page only computes straight lines on-device.",
						],
					},
					{
						title: [
							"Thiếu đồng ý, không thấy tổng hợp khảo sát",
							"Missing consent or no survey aggregate",
						],
						text: [
							"Khách hàng báo “Chưa có đồng ý lưu cục bộ nên không tổng hợp gì.” → bật đồng ý lưu cục bộ trong ngăn Thu thập sơ cấp trước. Nếu đã đồng ý mà vẫn chưa thấy số, kiểm tra thông báo phạm vi: cần chọn ít nhất một phường hoặc một tâm, quan sát đã xác minh và đủ cỡ mẫu tối thiểu cho mỗi nhóm món (“Chỉ có … quan sát hợp lệ… Không hiển thị số tổng hợp.”). Trong Trợ lý AI, chưa tích đồng ý thì chỉ nhận phần tổng hợp trực tiếp từ dữ liệu công bố; Thực địa cần tích đồng ý trước khi “Tính tuyến” gửi dữ liệu.",
							"Customers says “No local-storage consent, so nothing is aggregated.” → give consent in the Primary Survey drawer first. If consent is on but no figures appear, check the scope messages: pick at least one ward or centre, use verified observations and meet the minimum sample per dish group (“Only … verified observations inside this scope… No aggregate is shown.”). In the AI assistant, without consent you get a rule-table answer only; Fieldwork requires consent before “Get the route” sends data.",
						],
					},
					{
						title: [
							"Bộ nhớ thiết bị bị chặn hoặc đầy",
							"Device storage blocked or full",
						],
						text: [
							"Thông báo “Bộ nhớ thiết bị không dùng được. Thay đổi chỉ có trong phiên này.” nghĩa là trình duyệt chặn localStorage/sessionStorage hoặc hết dung lượng; các thay đổi không được lưu qua lần tải lại. Trước khi đóng trang, dùng “Sao chép bản nháp”, “In phiếu thực địa”, “Tải CSV” hoặc “Tải GeoJSON” để giữ bản ghi. Nếu “Sao chép” bị chặn, chọn toàn bộ văn bản trong ô tổng hợp để chép tay. Lỗi lưu trữ không làm hỏng số liệu đã tính.",
							"The message “Device storage is unavailable. Changes last for this session only.” means the browser blocked localStorage/sessionStorage or ran out of space; changes will not survive reload. Before closing, use “Copy the draft”, “Print the field record”, “Download CSV” or “Download GeoJSON” to keep a record. If copying is blocked, select the summary text to copy by hand. Storage errors never corrupt computed figures.",
						],
					},
				],
			},
		],
	},
	{
		id: "lien-ket",
		kicker: ["Đi tiếp", "Go further"],
		nav: ["Liên kết nhanh", "Quick links"],
		title: ["Liên kết nhanh", "Quick links"],
		lede: [
			"Mở trực tiếp sáu trang nghiên cứu hoặc các trang nguồn, riêng tư và hỗ trợ.",
			"Jump straight to the six study pages or the provenance, privacy and support pages.",
		],
		blocks: [
			{
				kind: "links",
				items: [
					routeLinks.map,
					routeLinks.atlas,
					routeLinks.customers,
					routeLinks.compare,
					routeLinks.fieldwork,
					routeLinks.heritage,
					routeLinks.credits,
					routeLinks.osmMethod,
					routeLinks.privacy,
					routeLinks.status,
				],
			},
		],
	},
];

/** Helper for route metadata tests and the rendered page footer. */
export const guideRouteHrefs = [
	"/hue",
	"/hue/atlas",
	"/hue/customers",
	"/hue/compare",
	"/hue/fieldwork",
	"/hue/heritage",
] as const;
