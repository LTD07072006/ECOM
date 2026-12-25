/**
 * Bilingual copy and credits for the direct PDF report. Labels follow the
 * Compare report wording so the printed file and the on-screen report agree.
 */

const vi = {
	brand: "Huế Market Research",
	documentTitle: "Báo cáo khảo sát mặt bằng",
	generated: "Xuất lúc",
	page: "Trang",
	noData: "Chưa có dữ liệu",
	dashNote: "— : Chưa có dữ liệu.",
	summary: "Tóm tắt điều hành",
	fieldTitle: "Tiêu đề",
	fieldIndustry: "Ngành",
	fieldRadius: "Bán kính",
	fieldScope: "Phạm vi",
	fieldDate: "Ngày xuất",
	fieldDataset: "Phiên bản dữ liệu",
	fieldFormula: "Phiên bản công thức",
	fieldReference: "Tập tham chiếu",
	fieldWeights: "Trọng số",
	fieldCandidates: "Mốc ứng viên đã xét",
	fieldComparison: "So sánh A/B/C",
	fieldTerm: "Thuật ngữ đếm",
	cityScope: "Toàn TP Huế",
	scopeWard: "{ward} ({code})",
	candidatesValue:
		"{valid} hợp lệ / {scored} đã chấm / {eligible} có điểm / {skipped} bỏ qua",
	referenceValue: "{unit} (n={size})",
	weightsValue:
		"Nhu cầu {demand}% · Cạnh tranh {competition}% · Tiếp cận {access}% (tổng {sum}%)",
	invalidWeights: "Trọng số không hợp lệ: {reason}",
	priorityTitle: "Ưu tiên khảo sát trước",
	priorityLeader: "{letter} · {name} — {score}/100",
	priorityTop: "Thứ tự đề xuất #{rank} · {name} — {score}/100",
	priorityTie:
		"Đồng hạng: {letters} — cần khảo sát thực địa trước khi kết luận.",
	priorityNone: "Chưa đủ dữ liệu để đề xuất vị trí khảo sát.",
	limitationTitle: "Hạn chế chính",
	limitationThin: "Mẫu mỏng: {names} có dưới 10 POI cùng ngành trong vòng.",
	limitationMissingAxes: "Thiếu trục chấm điểm: {letters}.",
	limitationRoads: "Lớp đường chưa đủ để chấm tiếp cận; không quy đổi thành 0.",
	limitationCandidateBias:
		"Ứng viên là POI có tên đã công bố, thiên lệch về nơi có nhiều POI; không phải mặt bằng đang cho thuê.",
	limitationComparisonTie:
		"Các điểm đang đồng hạng; báo cáo không công bố người thắng.",
	limitationUncomparable:
		"Thiếu dữ liệu để so sánh kết luận; cần bổ sung lớp hoặc cấu hình hợp lệ.",
	limitationGeneric:
		"Chỉ phục vụ khảo sát ban đầu; không thay thế kiểm tra thực địa.",
	mapTitle: "Bản đồ tổng quan",
	schematicTitle: "Sơ đồ vị trí",
	mapLegend: "Mốc khảo sát",
	north: "B",
	mapSource:
		"EPSG:32648 · Nguồn: © OpenStreetMap contributors (ODbL) · OCHA COD-AB (CC BY 3.0 IGO) · Overture Places (CDLA-Permissive-2.0)",
	recommendations: "Danh sách đề xuất",
	topEmpty:
		"Không có mốc nào đạt ngưỡng chấm điểm. Hãy mở rộng phạm vi hoặc tải lớp dữ liệu còn thiếu rồi chạy lại.",
	topDiversityOn:
		"Thứ tự đề xuất · khoảng cách tối thiểu {meters} m giữa các tâm (min(250 m, bán kính / 2)).",
	topDiversityOff: "Thứ tự theo điểm thuần (không lọc khoảng cách).",
	topTieNote: "Đồng hạng trong 1e-6: {ranks}. Thứ tự hiển thị ổn định theo ID.",
	topCandidateScope:
		"Nguồn ứng viên: POI có tên đã công bố. Quét {examined} POI; chấm {scored}/{valid} mốc hợp lệ; {eligible} có điểm; {skipped} bỏ qua.",
	topRejected: "Lý do loại: {reasons}.",
	topNotListing:
		"Đây không phải năm mặt bằng đang cho thuê hay vị trí tối ưu tuyệt đối.",
	colRank: "Hạng",
	colSite: "Mốc",
	colWard: "Phường",
	colCoords: "Tọa độ (WGS84)",
	colScore: "Điểm /100",
	colCaveat: "Hạn chế chính",
	colMetric: "Chỉ tiêu",
	reasonLabels: {
		missing: "Thiếu dữ liệu",
		outside: "Ngoài địa giới",
		sparse: "Mẫu mỏng",
		radius: "Bán kính không hỗ trợ",
		weights: "Trọng số không hợp lệ",
	} as Record<string, string>,
	axisLabels: {
		demand: "Nhu cầu",
		competition: "Cạnh tranh",
		access: "Tiếp cận",
	} as Record<string, string>,
	thinSampleCaveat: "Mẫu mỏng (n={count} < 10)",
	missingAxesCaveat: "Thiếu trục: {axes}",
	multiWardCaveat: "Vòng giao nhiều phường",
	outsideShareCaveat: "{percent}% vòng ngoài địa giới",
	noCaveat: "Không có cảnh báo nổi bật",
	comparison: "So sánh A/B/C",
	comparisonIntro:
		"{industry} · {radius} · {weights} · n={reference} · {dataset} · {formula}",
	chartNote:
		"Điểm trục 0–100 (percentile); đóng góp sau khi nhân trọng số ở bảng dưới.",
	rowOverall: "Điểm tổng (x/100)",
	rowRaw: "Điểm thô",
	rowAxisDemand: "Nhu cầu (điểm trục)",
	rowAxisCompetition: "Cạnh tranh (điểm trục)",
	rowAxisAccess: "Tiếp cận (điểm trục)",
	rowWeightedDemand: "Nhu cầu × trọng số (điểm)",
	rowWeightedCompetition: "Cạnh tranh × trọng số (điểm)",
	rowWeightedAccess: "Tiếp cận × trọng số (điểm)",
	rowCompetitors: "Đối thủ được tính",
	rowMatched: "POI cùng ngành",
	rowBroad: "POI nhóm rộng",
	rowAllPoi: "POI mọi nhóm",
	rowEstablishments: "Cơ sở kinh doanh mẫu",
	rowRoad: "Tiếp cận đường",
	rowDensity: "Mật độ dân cư (người/km²)",
	rowWarnings: "Cảnh báo",
	rowRank: "Hạng",
	tied: "Đồng hạng",
	verdictLabel: "Kết luận",
	verdictTie:
		"Đồng hạng: {letters}. Không công bố người thắng khi chưa đủ bằng chứng phân định.",
	verdictUncomparable:
		"Chưa đủ dữ liệu để kết luận; xem trục thiếu và cách khắc phục.",
	missingAxesLine: "{letter}: thiếu {axes}",
	roadCell: "{road} · {meters} m · {main} đường chính / {local} đường nhánh",
	roadNone: "Chưa có dữ liệu đường",
	warningNone: "Không có cảnh báo",
	sensitivityLine:
		"Độ nhạy đa bán kính: {valid}/{total} cấu hình hợp lệ ({wins}).",
	winsLine: "{letter}: {wins} thắng / {ties} đồng hạng",
	financeTitle: "Tài chính (₫)",
	financeNote:
		"Chỉ gồm số liệu người dùng chủ động nhập; không suy đoán doanh thu, giá thuê hay lượng khách.",
	financeMissing: "Chưa có dữ liệu tài chính.",
	financeStatus: {
		missing: "Chưa có dữ liệu",
		aligned: "Cùng hướng với điểm vị trí",
		conflict: "Khác hướng với điểm vị trí",
		tie: "Đồng hạng",
	} as Record<string, string>,
	financeMetric: {
		rentHeadroom: "chênh lệch giá thuê tối đa",
		surplusMonth: "thặng dư tháng",
	} as Record<string, string>,
	financeLine:
		"{status} · {metric} · vị trí {location} / tài chính {finance}. {note}",
	conclusion: "Kết luận và phương pháp",
	orderingTop:
		"Xếp giảm dần theo scoreRaw; chỉ làm tròn khi hiển thị; đồng hạng khi chênh lệch ≤ 1e-6, thứ tự ổn định theo ID.",
	orderingDiversity:
		"Quy tắc đa dạng vị trí giữ khoảng cách tối thiểu min(250 m, bán kính / 2) giữa các tâm đã nhận, tách khỏi công thức chấm điểm.",
	orderingComparison:
		"Thứ tự so sánh dùng đúng cấu hình Compare; không tính lại phân vị theo các điểm thắng cuộc.",
	fieldChecks:
		"Chỉ phục vụ khảo sát ban đầu. Cần kiểm tra lối vào, giá thuê, lưu lượng thực địa; không suy đoán doanh thu, mặt tiền, giá thuê hoặc lượng khách.",
	methodTitle: "Phụ lục phương pháp",
	methodConfig: "Cấu hình chấm điểm",
	methodFormulaTitle: "Công thức",
	formulaLine:
		"Điểm = (nhu cầu × {d} + cạnh tranh × {c} + tiếp cận × {a}) / 100",
	formulaNote:
		"Percentile trung vị hạng trên tập tham chiếu của đúng ngành và đúng bán kính; trục cạnh tranh đảo dấu. Không tính lại phân vị theo các điểm thắng cuộc.",
	sampleNote: "Cỡ mẫu tham chiếu: {size} ({unit}).",
	missingNote: "Dấu — nghĩa là Chưa có dữ liệu; không quy đổi thành 0.",
	limitsTitle: "Giới hạn phải đọc kèm",
	limits: [
		"Mẫu mỏng khi dưới 10 POI cùng ngành trong vòng; cảnh báo không thay đổi điểm.",
		"POI gồm cả bản ghi chưa xác minh hoặc đại diện; không tự xác minh hay tạo địa chỉ.",
		"Phân bố dân cư là ước tính theo phường; vòng có thể giao nhiều phường hoặc ra ngoài địa giới.",
		"Vòng bán kính là hình học, không phải đo đạc pháp lý.",
		"Báo cáo không dùng ảnh nền nhà cung cấp; bản đồ là vector nội bộ từ dữ liệu dự án.",
		"Không cộng các vòng chồng lấn thành tổng khách hàng.",
	],
	limitThinSites: "Hạn mức mẫu mỏng: {names}.",
	limitTopCounts:
		"Ứng viên: {valid} hợp lệ / {scored} đã chấm / {eligible} có điểm / {skipped} bỏ qua.",
	limitRejected: "Đã loại: {reasons}.",
	sourcesTitle: "Nguồn, giấy phép và ghi công",
	fontCredit: "Phông chữ: Be Vietnam Pro · SIL OFL 1.1 (nhúng subset).",
	yes: "Có",
	no: "Không",
	none: "Không có",
	researchAddonOption: "Phụ lục nghiên cứu 6 tiêu chí (A1–A6)",
	researchAppendixTitle: "Phụ lục nghiên cứu 6 tiêu chí (A1–A6)",
	researchQuestionsTitle: "1. Sáu câu hỏi quyết định",
	researchEvidenceTitle: "2. Bảng bằng chứng bốn trụ cột",
	researchEvidenceEmpty: "Chưa có dòng bằng chứng.",
	researchEvidenceCols: [
		"Vị trí",
		"Nhóm",
		"Chỉ tiêu",
		"Giá trị",
		"Trạng thái",
		"Nguồn",
	] as readonly string[],
	researchDecisionsTitle: "3. Danh sách rút gọn & quyết định ứng viên",
	researchDecisionsEmpty: "Chưa có quyết định ứng viên.",
	researchShortlistSummary:
		"Rút gọn: {keep} giữ · {defer} tạm hoãn · {reject} loại",
	researchDeferAll: "Tất cả tạm hoãn (defer all)",
	researchDecisionCols: [
		"Vị trí",
		"Hạng GIS",
		"Hành động",
		"Kết luận & mã lý do",
		"Bước tiếp theo",
	] as readonly string[],
	researchShortlistLabels: {
		keep: "Giữ",
		defer: "Tạm hoãn",
		reject: "Loại",
	} as Record<string, string>,
	researchVerificationTitle: "4. Chất lượng xác minh, hạn chế & ngày dữ liệu",
	researchVerificationLine:
		"Xác minh: {verified} đã xác minh · {pending} chờ · {disputed} tranh chấp — {note}",
	researchDataDatesLabel: "Ngày dữ liệu (tách biệt với ngày xuất {exportDate})",
	researchDataDatesEmpty: "Chưa ghi nhận ngày dữ liệu.",
	researchHistoryTitle: "5. So sánh trước/sau & theo dõi kết quả",
	researchDiffSummary:
		"Vị trí thay đổi: {sites} · Phạm vi: {scope} · Trọng số: {weights} · Dữ liệu: {dataset} · Công thức: {formula}",
	researchDiffUnchanged: "Khuyến nghị không đổi",
	researchDiffWarning: "Cảnh báo so sánh: {warning}",
	researchDiffCols: [
		"Vị trí",
		"GIS trước/sau",
		"Rút gọn trước/sau",
		"Khuyến nghị trước/sau",
	] as readonly string[],
	researchWeightVersion: "Phiên bản trọng số: {note}",
	researchOutcomeLine: "Theo dõi kết quả: {count} bản ghi ({mode})",
	researchOutcomeModes: {
		measurement_plan_only: "chỉ kế hoạch đo",
		compared: "đã đối chiếu thực tế",
	} as Record<string, string>,
	researchOutcomeCols: [
		"Vị trí / kỳ",
		"Trạng thái",
		"Đơn hàng 0",
		"Giả định cần rà soát",
	] as readonly string[],
	researchOutcomeStatuses: {
		not_opened: "Chưa mở",
		surveyed: "Đã khảo sát",
		operating: "Đang vận hành",
	} as Record<string, string>,
	researchFinanceTitle: "6. Tóm tắt tài chính (tùy chọn, người dùng nhập)",
	researchFinanceRent: "Tiền thuê/tháng",
	researchFinanceFixed: "Chi phí cố định/tháng",
	researchFinanceVariable: "Chi phí biến đổi/đơn",
	researchFinanceBreakEven: "Điểm hòa vốn (đơn/ngày)",
	tornadoTitle: "Độ nhạy tài chính — {site} (±{shock}%)",
	tornadoNote:
		"Biến động thặng dư tháng (₫) khi từng giả định thay đổi ±{shock}% so với kịch bản gốc.",
	tornadoFields: {
		orders: "Sản lượng đơn/ngày",
		price: "Giá bán/đơn",
		cost: "Chi phí biến đổi/đơn",
		share: "Thị phần mục tiêu",
		rent: "Tiền thuê/tháng",
		openDays: "Số ngày mở cửa/tháng",
	} as Record<string, string>,
	sources: [
		{
			label: "NQ 1675/NQ-UBTVQH15 — 40 đơn vị cấp phường",
			license: "văn bản công",
		},
		{
			label: "OCHA COD-AB Việt Nam — ranh giới công bố",
			license: "CC BY 3.0 IGO",
		},
		{
			label: "Overture Maps — places theme",
			license: "CDLA-Permissive-2.0 / Apache-2.0",
		},
		{ label: "OpenStreetMap", license: "ODbL" },
		{
			label: "Cổng thông tin TP Huế — số liệu niên giám 2025",
			license: "số liệu cổng thông tin",
		},
		{
			label: "GSO PX-Web — PL.V02.01, PL.V05.01, PL.V08.01",
			license: "bảng thống kê",
		},
		{
			label: "GIS Huế lớp 191 — không phát hành lại",
			license: "không có giấy phép phân phối",
		},
	],
};

const en: typeof vi = {
	brand: "Huế Market Research",
	documentTitle: "Site survey report",
	generated: "Exported",
	page: "Page",
	noData: "No data yet",
	dashNote: "— : No data yet.",
	summary: "Executive summary",
	fieldTitle: "Title",
	fieldIndustry: "Industry",
	fieldRadius: "Radius",
	fieldScope: "Scope",
	fieldDate: "Export date",
	fieldDataset: "Dataset version",
	fieldFormula: "Formula version",
	fieldReference: "Reference set",
	fieldWeights: "Weights",
	fieldCandidates: "Candidate places examined",
	fieldComparison: "A/B/C comparison",
	fieldTerm: "Counting term",
	cityScope: "All of Huế city",
	scopeWard: "{ward} ({code})",
	candidatesValue:
		"{valid} valid / {scored} scored / {eligible} with score / {skipped} skipped",
	referenceValue: "{unit} (n={size})",
	weightsValue:
		"Demand {demand}% · Competition {competition}% · Access {access}% (sum {sum}%)",
	invalidWeights: "Invalid weights: {reason}",
	priorityTitle: "Survey first",
	priorityLeader: "{letter} · {name} — {score}/100",
	priorityTop: "Recommended order #{rank} · {name} — {score}/100",
	priorityTie: "Tied: {letters} — survey in the field before concluding.",
	priorityNone: "Not enough data to recommend a survey site yet.",
	limitationTitle: "Main limitation",
	limitationThin:
		"Thin sample: {names} has fewer than 10 same-industry POIs in the circle.",
	limitationMissingAxes: "Missing scoring axes: {letters}.",
	limitationRoads:
		"Road layer incomplete for access scoring; not replaced with zero.",
	limitationCandidateBias:
		"Candidates are published named POIs, biased toward POI-dense areas; not vacant listings.",
	limitationComparisonTie: "Sites are tied; the report declares no winner.",
	limitationUncomparable:
		"Not enough data to conclude; load missing layers or a valid configuration.",
	limitationGeneric:
		"For an initial survey only; not a substitute for field checks.",
	mapTitle: "Overview map",
	schematicTitle: "Location schematic",
	mapLegend: "Survey place",
	north: "N",
	mapSource:
		"EPSG:32648 · Source: © OpenStreetMap contributors (ODbL) · OCHA COD-AB (CC BY 3.0 IGO) · Overture Places (CDLA-Permissive-2.0)",
	recommendations: "Recommended sites",
	topEmpty:
		"No place reached the scoring threshold. Widen the scope or load the missing data layer, then run again.",
	topDiversityOn:
		"Recommended order · minimum spacing {meters} m between centres (min(250 m, radius / 2)).",
	topDiversityOff: "Pure score order (no spacing filter).",
	topTieNote: "Tied within 1e-6: {ranks}. Display order is stable by ID.",
	topCandidateScope:
		"Candidate source: published named POIs. Scanned {examined} POIs; evaluated {scored}/{valid} valid places; {eligible} scored; {skipped} skipped.",
	topRejected: "Rejected reasons: {reasons}.",
	topNotListing:
		"These are not five vacant listings or absolute optimal locations.",
	colRank: "Rank",
	colSite: "Place",
	colWard: "Ward",
	colCoords: "Coordinates (WGS84)",
	colScore: "Score /100",
	colCaveat: "Main caveat",
	colMetric: "Metric",
	reasonLabels: {
		missing: "Missing data",
		outside: "Outside boundary",
		sparse: "Thin sample",
		radius: "Unsupported radius",
		weights: "Invalid weights",
	} as Record<string, string>,
	axisLabels: {
		demand: "Demand",
		competition: "Competition",
		access: "Access",
	} as Record<string, string>,
	thinSampleCaveat: "Thin sample (n={count} < 10)",
	missingAxesCaveat: "Missing axes: {axes}",
	multiWardCaveat: "Circle spans multiple wards",
	outsideShareCaveat: "{percent}% of circle outside boundary",
	noCaveat: "No notable caveat",
	comparison: "A/B/C comparison",
	comparisonIntro:
		"{industry} · {radius} · {weights} · n={reference} · {dataset} · {formula}",
	chartNote:
		"Axis scores 0–100 (percentile); weighted contributions are in the table below.",
	rowOverall: "Overall score (x/100)",
	rowRaw: "Raw score",
	rowAxisDemand: "Demand (axis score)",
	rowAxisCompetition: "Competition (axis score)",
	rowAxisAccess: "Access (axis score)",
	rowWeightedDemand: "Demand × weight (points)",
	rowWeightedCompetition: "Competition × weight (points)",
	rowWeightedAccess: "Access × weight (points)",
	rowCompetitors: "Counted competitors",
	rowMatched: "Same-industry POIs",
	rowBroad: "Broad-group POIs",
	rowAllPoi: "All-group POIs",
	rowEstablishments: "Sample establishments",
	rowRoad: "Road access",
	rowDensity: "Resident density (people/km²)",
	rowWarnings: "Warnings",
	rowRank: "Rank",
	tied: "Tied",
	verdictLabel: "Verdict",
	verdictTie:
		"Tied: {letters}. No winner is declared without enough evidence to separate them.",
	verdictUncomparable:
		"Not enough data to conclude; check the missing axes and remediation.",
	missingAxesLine: "{letter}: missing {axes}",
	roadCell: "{road} · {meters} m · {main} major roads / {local} local roads",
	roadNone: "No road data yet",
	warningNone: "No warnings",
	sensitivityLine:
		"Multi-radius sensitivity: {valid}/{total} valid configurations ({wins}).",
	winsLine: "{letter}: {wins} wins / {ties} ties",
	financeTitle: "Finance (₫)",
	financeNote:
		"User-entered figures only; no revenue, rent or footfall is inferred.",
	financeMissing: "No finance data yet.",
	financeStatus: {
		missing: "No data yet",
		aligned: "Aligned with location score",
		conflict: "Conflicts with location score",
		tie: "Tied",
	} as Record<string, string>,
	financeMetric: {
		rentHeadroom: "rent headroom",
		surplusMonth: "monthly surplus",
	} as Record<string, string>,
	financeLine:
		"{status} · {metric} · location {location} / finance {finance}. {note}",
	conclusion: "Conclusion and method",
	orderingTop:
		"Sorted by descending scoreRaw; rounded for display only; ties within 1e-6 keep stable ID order.",
	orderingDiversity:
		"The spacing rule keeps at least min(250 m, radius / 2) between accepted centres, separate from scoring.",
	orderingComparison:
		"Comparison order uses the exact Compare configuration; percentiles are not recomputed on winners.",
	fieldChecks:
		"For an initial survey only. Check entrances, rent and actual footfall in person; infer no revenue, frontage, rent or footfall.",
	methodTitle: "Method appendix",
	methodConfig: "Scoring configuration",
	methodFormulaTitle: "Formula",
	formulaLine:
		"Score = (demand × {d} + competition × {c} + access × {a}) / 100",
	formulaNote:
		"Midrank percentile against the reference set for the exact industry and radius; competition is inverted. Percentiles are not recomputed on the winners.",
	sampleNote: "Reference sample size: {size} ({unit}).",
	missingNote: "An em dash means No data yet; it is never converted to zero.",
	limitsTitle: "Limits to read alongside",
	limits: [
		"Thin sample below 10 same-industry POIs in the circle; the warning does not change the score.",
		"POIs include unverified or representative records; nothing is auto-verified or given an invented address.",
		"Population distribution is a ward-level estimate; the circle may span wards or cross the boundary.",
		"Radius circles are geometric, not a legal survey.",
		"No vendor basemap imagery is used; the map is internal vector geometry from project data.",
		"Overlapping circles are never added into a customer total.",
	],
	limitThinSites: "Thin-sample places: {names}.",
	limitTopCounts:
		"Candidates: {valid} valid / {scored} scored / {eligible} with score / {skipped} skipped.",
	limitRejected: "Rejected: {reasons}.",
	sourcesTitle: "Sources, licences and credits",
	fontCredit: "Font: Be Vietnam Pro · SIL OFL 1.1 (subset embedded).",
	yes: "Yes",
	no: "No",
	none: "None",
	researchAddonOption: "Six-criteria research appendix (A1–A6)",
	researchAppendixTitle: "Six-criteria research appendix (A1–A6)",
	researchQuestionsTitle: "1. Six decision questions",
	researchEvidenceTitle: "2. Four-pillar evidence table",
	researchEvidenceEmpty: "No evidence rows yet.",
	researchEvidenceCols: [
		"Site",
		"Group",
		"Label",
		"Value",
		"Status",
		"Source",
	] as readonly string[],
	researchDecisionsTitle: "3. Shortlist & candidate decisions",
	researchDecisionsEmpty: "No candidate decisions yet.",
	researchShortlistSummary:
		"Shortlist: {keep} keep · {defer} defer · {reject} reject",
	researchDeferAll: "Defer all",
	researchDecisionCols: [
		"Site",
		"GIS rank",
		"Action",
		"Conclusion & reason codes",
		"Next action",
	] as readonly string[],
	researchShortlistLabels: {
		keep: "Keep",
		defer: "Defer",
		reject: "Reject",
	} as Record<string, string>,
	researchVerificationTitle:
		"4. Verification quality, limitations & data dates",
	researchVerificationLine:
		"Verification: {verified} verified · {pending} pending · {disputed} disputed — {note}",
	researchDataDatesLabel: "Data dates (separate from export time {exportDate})",
	researchDataDatesEmpty: "No data dates recorded yet.",
	researchHistoryTitle: "5. Before/after diff & outcome tracking",
	researchDiffSummary:
		"Changed sites: {sites} · Scope: {scope} · Weights: {weights} · Dataset: {dataset} · Formula: {formula}",
	researchDiffUnchanged: "Recommendation unchanged",
	researchDiffWarning: "Comparability warning: {warning}",
	researchDiffCols: [
		"Site",
		"GIS before/after",
		"Shortlist before/after",
		"Recommendation before/after",
	] as readonly string[],
	researchWeightVersion: "Weight version: {note}",
	researchOutcomeLine: "Outcome tracking: {count} records ({mode})",
	researchOutcomeModes: {
		measurement_plan_only: "measurement plan only",
		compared: "compared with actuals",
	} as Record<string, string>,
	researchOutcomeCols: [
		"Site / period",
		"Status",
		"Zero order",
		"Assumptions to review",
	] as readonly string[],
	researchOutcomeStatuses: {
		not_opened: "Not opened",
		surveyed: "Surveyed",
		operating: "Operating",
	} as Record<string, string>,
	researchFinanceTitle: "6. Optional finance summary (user-entered)",
	researchFinanceRent: "Monthly rent",
	researchFinanceFixed: "Fixed monthly cost",
	researchFinanceVariable: "Variable cost/order",
	researchFinanceBreakEven: "Break-even (orders/day)",
	tornadoTitle: "Finance sensitivity — {site} (±{shock}%)",
	tornadoNote:
		"Monthly surplus change (₫) when each assumption shifts ±{shock}% from the baseline scenario.",
	tornadoFields: {
		orders: "Orders/day",
		price: "Price/order",
		cost: "Variable cost/order",
		share: "Target share",
		rent: "Monthly rent",
		openDays: "Open days/month",
	} as Record<string, string>,
	sources: [
		{
			label: "NQ 1675/NQ-UBTVQH15 — 40 ward-level units",
			license: "public document",
		},
		{
			label: "OCHA COD-AB Viet Nam — published boundaries",
			license: "CC BY 3.0 IGO",
		},
		{
			label: "Overture Maps — places theme",
			license: "CDLA-Permissive-2.0 / Apache-2.0",
		},
		{ label: "OpenStreetMap", license: "ODbL" },
		{
			label: "Huế city portal — 2025 yearbook figures",
			license: "portal figures",
		},
		{
			label: "GSO PX-Web — PL.V02.01, PL.V05.01, PL.V08.01",
			license: "statistics office tables",
		},
		{
			label: "GIS Huế layer 191 — not released",
			license: "no redistribution licence found",
		},
	],
};

export const REPORT_COPY = { vi, en } as const;
export type ReportCopy = typeof vi;
export type ReportLocale = keyof typeof REPORT_COPY;
