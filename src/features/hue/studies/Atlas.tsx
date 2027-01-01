"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hueModeCamera } from "../hue-basemap";
import {
	hueExtrusionMaxHeight,
	hueExtrusionMinHeight,
	hueWardExtrusionHeight,
} from "../hue-map-modes";
import type { MapEngine, Selection } from "../model";
import { poiGroupLabel, pointProperties } from "../points";
import { wardMissingColor } from "../wards";
import { hueDefaultBasemap, type WemapMap } from "../wemap-map";
import {
	type AtlasExclusions,
	type AtlasMetric,
	type AtlasMetricKey,
	type AtlasRanked,
	applyExclusions,
	atlasBanks,
	atlasBankValue,
	atlasBucketRange,
	atlasCellStatus,
	atlasExcludedColor,
	atlasFigure,
	atlasGroupCoverage,
	atlasMetric,
	atlasMetrics,
	atlasNumber,
	atlasRows,
	atlasValue,
	classifyAtlas,
	decodeShortlist,
	type ExclusionReason,
	encodeShortlist,
	hasExclusions,
	noExclusions,
	rankAtlasRows,
	type ShortlistEntry,
	scopeAdd,
	scopeLimit,
	shortlistAdd,
	shortlistHas,
	shortlistMax,
	shortlistMin,
	shortlistReady,
	shortlistReason,
	shortlistRemove,
	shortlistStorageKey,
	visibleAtlasBuckets,
} from "./atlas-data";
import "./atlas.css";
import atlasCasesBundle from "../demo-cases/atlas-cases.json";
import { DemoCaseBar } from "../demo-cases/DemoCaseBar";
import {
	type AtlasDemoState,
	type HueDemoCase,
	parseDemoCaseJson,
	validateAtlasDemoState,
} from "../demo-cases/schema";
import {
	readActiveMasterDemoCase,
	useMasterDemoAutoApply,
} from "../demo-cases/storage";
import {
	HUE_CITY_MACRO,
	HUE_TOURISM_SEASONALITY,
	HUE_UNIVERSITY_CLUSTERS,
	HUE_UNIVERSITY_ENROLLMENT_CITATIONS,
} from "../hue-ward-context";
import { boundsCenter, placeDetail } from "./point-readout";
import { StudyMap } from "./StudyMap";
import { StudyPointReadout } from "./StudyPointReadout";
import { atlasCustomersHref, type StudyProps } from "./study";

const COPY = {
	vi: {
		mapLabel: "Bản đồ 40 đơn vị hành chính Huế",
		lede: "So sánh 40 phường, xã theo từng chỉ tiêu. Khi xét mật độ thay vì số lượng, nơi nào rời nhóm dẫn đầu?",
		metricGroup: "Chỉ tiêu tô màu",
		legendHeading: "Chú giải",
		classNote:
			"Năm lớp chia theo phân vị trên các đơn vị đang giữ, nên mỗi lớp gần tám đơn vị; khoảng trong chú giải là giá trị thật của lớp, không phải thang chia đều.",
		rampNote:
			"Thang màu đậm dần theo giá trị. Với chỉ tiêu càng ít càng tốt, màu đậm là nhiều khoảng trống hơn.",
		missingHeading: "Vùng thiếu dữ liệu",
		missingNote: (count: number, names: string) =>
			`${count} đơn vị chưa có số liệu cho chỉ tiêu này (không phải giá trị 0): ${names}.`,
		notRecorded: "Chưa ghi nhận trong mẫu",
		notRecordedNote: (count: number, names: string) =>
			`${count} đơn vị chưa ghi nhận trong mẫu (không phải khẳng định không có trên thực địa): ${names}.`,
		excludedHeading: "Bị loại bởi điều kiện",
		excludedNote: (count: number) =>
			`${count} đơn vị đang bị loại; lý do ghi bên cạnh từng đơn vị.`,
		excludedEmpty: "Chưa có điều kiện loại trừ nào.",
		excludedBadge: "Bị loại",
		threeD: "Cột 3D tương đối",
		threeDNote:
			"Chiều cao cột so với đơn vị cao nhất trong chỉ tiêu đang chọn, không phải cao độ thật và không phải số tầng. Từ mức phóng z15 hiện thêm khối toà nhà OSM/WeMap.",
		viewModeGroup: "Góc nhìn 2D / 3D",
		viewMode2d: "2D · Phẳng",
		viewMode3d: "3D · Khối phường & toà nhà",
		pitchLabel: "Góc nghiêng 3D (pitch)",
		bearingLabel: "Góc xoay 3D (bearing)",
		reset3dCamera: "Đặt lại góc 3D",
		ledeLabel: "Cách đọc trang này",
		metricDetailLabel: "Đơn vị, kỳ dữ liệu và chú giải cách chia lớp",
		coordinatesLabel: "Tọa độ khung bao đơn vị đang xem",
		moreRanks: (count: number) => `Xem tiếp ${count} hạng nữa`,
		engineLabel: "Nền bản đồ",
		engineWemap: "WeMap · bản đồ tô màu 40 phường/xã & khối 3D",
		engineFallback: "Bản đồ nội bộ · 40 phường/xã & khối nhà OSM",
		exclusionsHeading: "Điều kiện loại trừ",
		exclusionsHint:
			"Ngưỡng chỉ loại đơn vị có số liệu thấp hơn mức đặt. Đơn vị chưa có số liệu chỉ bị loại khi bật yêu cầu có số liệu, nên một lớp hỏng không bị đọc thành đơn vị yếu nhất.",
		thresholdPopulation: "Dân số tối thiểu (người)",
		thresholdDensity: "Mật độ tối thiểu (người/km²)",
		thresholdPoiDensity: "POI/km² tối thiểu",
		thresholdCoverage: "Độ phủ tối thiểu (%)",
		requireData: "Loại đơn vị chưa có số liệu cho chỉ tiêu này",
		clearRules: "Bỏ mọi điều kiện",
		reasonPopulation: (value: string, limit: string) =>
			`Dân số ${value} người, dưới ngưỡng ${limit} người`,
		reasonDensity: (value: string, limit: string) =>
			`Mật độ ${value} người/km², dưới ngưỡng ${limit}`,
		reasonPoiDensity: (value: string, limit: string) =>
			`POI ${value} điểm/km², dưới ngưỡng ${limit}`,
		reasonCoverage: (value: string, limit: string) =>
			`Độ phủ ${value}%, dưới ngưỡng ${limit}%`,
		reasonMissing: "Chưa có số liệu cho chỉ tiêu đang chọn",
		loadRoads: "Tải lớp đường",
		roadsMissing:
			"Cần tải lớp đường để xem chỉ tiêu này. Các lớp khác không cần tải.",
		scopeHeading: (count: number, limit: number) =>
			`Phạm vi bản đồ (${count}/${limit} địa bàn)`,
		scopeNote:
			"Phạm vi bản đồ (lưu trong thẻ này) quyết định địa bàn tô nổi trên bản đồ và mang sang tab Khách hàng / Mặt bằng. Danh sách rút gọn 2–3 nơi bên dưới tách riêng để ghi lý do và so sánh ngay trên trang Địa bàn.",
		scopeBadge: "Phạm vi",
		scopeEmpty: "Chưa chọn địa bàn nào. Bấm một phường, xã trên bản đồ.",
		scopeFull:
			"Đã đủ ba địa bàn trong phạm vi. Bỏ bớt một địa bàn trước khi thêm.",
		removeWardLabel: (name: string) => `Bỏ ${name} khỏi phạm vi`,
		clearScope: "Bỏ chọn cả phạm vi",
		bankHeading: "Hai bờ sông Hương",
		bankNote:
			"Nhóm bờ là quy ước nghiên cứu hai phường mỗi bờ, không phải ranh giới công bố và không phải cách gán bờ cho từng điểm. Phường có thể nằm vắt qua sông hoặc kênh.",
		bankNorth: "Bờ Bắc",
		bankSouth: "Bờ Nam",
		bankMissing: (codes: string) =>
			`Lớp ranh giới không có mã ${codes}, nên tổng của bờ này để trống thay vì cộng thiếu.`,
		bankExcluded: (codes: string) =>
			`Điều kiện loại trừ đang loại ${codes} khỏi nhóm bờ, nên tổng dưới đây là số của cả bờ chứ không phải phần còn lại.`,
		wardHeading: "Bảng đơn vị",
		wardHint:
			"Bấm tên ở cột Đơn vị để định vị trên bản đồ và đưa vào Phạm vi bản đồ (tối đa 3 địa bàn). Dùng cột Rút gọn ở cuối hàng để đưa vào danh sách rút gọn có lý do bên dưới.",
		viewingWards: (count: number) => `Đang xem ${count} địa bàn`,
		columnName: "Đơn vị",
		columnBank: "Bờ",
		columnValue: "Chỉ tiêu đang xem",
		columnRank: "Hạng",
		columnRankCityWide: "Hạng toàn thành phố",
		columnRankFiltered: "Hạng (sau lọc)",
		columnCoverage: "Độ phủ nhóm POI",
		columnGaps: "Nhóm còn thiếu",
		columnSector: "Nhóm trội",
		columnAdd: "Rút gọn",
		columnAddAction: "+ Rút gọn",
		columnPicked: "Trong DS",
		addLabel: (name: string) => `Thêm ${name} vào danh sách rút gọn có lý do`,
		shortlistHeading: "Danh sách rút gọn 2–3 nơi",
		shortlistHint:
			"Thêm tối đa ba nơi và ghi lý do để so sánh song song ngay trên trang Địa bàn (lưu trong trình duyệt này). Tách biệt với Phạm vi bản đồ; có thể áp dụng sang phạm vi bản đồ bằng nút bên dưới.",
		shortlistCount: (count: number) =>
			`${count}/${shortlistMax} nơi trong danh sách rút gọn, cần ít nhất ${shortlistMin}`,
		shortlistEmpty:
			"Chưa có nơi nào trong danh sách rút gọn. Dùng cột Rút gọn ở bảng đơn vị để thêm.",
		shortlistFull: "Đã đủ ba nơi. Bỏ bớt một nơi trước khi thêm.",
		applyShortlistToScope: "Đưa danh sách rút gọn vào phạm vi bản đồ",
		reasonLabel: (name: string) => `Lý do chọn ${name}`,
		reasonPlaceholder: "Vì sao chọn nơi này? Ghi bằng chứng đã xem.",
		removeShortlistLabel: (name: string) => `Bỏ ${name} khỏi danh sách rút gọn`,
		shortlistReadyNote:
			"Đã đủ điều kiện so sánh: từ hai nơi và mọi lý do đã ghi.",
		shortlistNotReadyNote:
			"So sánh mở khi có ít nhất hai nơi và mỗi nơi đã ghi lý do.",
		compareHeading: "So sánh nơi đã chọn",
		compareCaption: (count: number) =>
			`So sánh ${count} nơi, cùng thang và cùng kỳ dữ liệu`,
		compareBlocked:
			"Chưa đủ điều kiện so sánh. Ghi lý do cho từng nơi đã chọn.",
		compareOut: "Bị loại bởi điều kiện loại trừ",
		groupHeading: "Độ phủ và khoảng trống dịch vụ",
		groupHint:
			"Đếm trên các đơn vị đang giữ sau điều kiện loại trừ. Một nhóm không có điểm nào là khoảng trống dữ liệu, không phải bằng chứng nơi đó không có dịch vụ.",
		groupColumn: "Nhóm POI",
		groupTotal: "Điểm",
		groupUnits: "Đơn vị có điểm",
		groupMissing: "Đơn vị chưa có điểm",
		groupMissingTitle: (names: string) => `Chưa có điểm: ${names}`,
		groupsMissingLayer: "Lớp POI chưa tải nên chưa đọc được độ phủ.",
		dataNote:
			"POI đếm mọi điểm trong dữ liệu công bố, gồm cả điểm không tên và chưa kiểm chứng còn mở. Cơ sở kinh doanh là mẫu từ OpenStreetMap và Overture Places, không phải danh bạ doanh nghiệp, và không cộng POI với cơ sở.",
		layersMissing:
			"Chưa tải được lớp ranh giới phường, xã nên chưa dựng được Atlas.",
		noFigure: "Chưa có số liệu",
		legendEmpty: "Không có đơn vị đang giữ nào có số liệu cho chỉ tiêu này.",
	},
	en: {
		mapLabel: "Map of Huế's 40 administrative units",
		lede: "Compare 40 wards and communes by one measure at a time. Which drop out of the lead when you switch from counts to density?",
		metricGroup: "Fill metric",
		legendHeading: "Legend",
		classNote:
			"The five classes split by rank across the kept units, so each holds about eight; the range in the legend is the class's real value range, not an equal-value scale.",
		rampNote:
			"The ramp darkens with the value. On a metric where less is better, a darker fill means more gaps.",
		missingHeading: "Units without a figure",
		missingNote: (count: number, names: string) =>
			`${count} ${count === 1 ? "unit has" : "units have"} no figure for this metric (not a measured zero): ${names}.`,
		notRecorded: "Not recorded in sample",
		notRecordedNote: (count: number, names: string) =>
			`${count} ${count === 1 ? "unit is" : "units are"} not recorded in the sample (not proof of absence on site): ${names}.`,
		excludedHeading: "Dropped by a condition",
		excludedNote: (count: number) =>
			`${count} ${count === 1 ? "unit is" : "units are"} dropped; the reason sits beside each one.`,
		excludedEmpty: "No exclusion condition is set.",
		excludedBadge: "Dropped",
		threeD: "Relative 3D columns",
		threeDNote:
			"Column height is relative to the tallest unit on the active metric; it is not an elevation and not a storey count. From zoom z15, OSM/WeMap building extrusions appear.",
		viewModeGroup: "2D / 3D view",
		viewMode2d: "2D · Flat",
		viewMode3d: "3D · Extruded wards & buildings",
		pitchLabel: "3D pitch",
		bearingLabel: "3D bearing",
		reset3dCamera: "Reset 3D angle",
		ledeLabel: "How to read this page",
		metricDetailLabel: "Unit, data period and how the classes split",
		coordinatesLabel: "Bounding-box coordinates of the unit in view",
		moreRanks: (count: number) => `Show the next ${count} ranks`,
		engineLabel: "Map engine",
		engineWemap: "WeMap · 40-ward choropleth & 3D extrusions",
		engineFallback: "Local map · 40-ward choropleth & OSM buildings",
		exclusionsHeading: "Exclusion conditions",
		exclusionsHint:
			"A threshold only drops a unit whose measured figure sits below it. A unit with no figure falls only when the missing-figure rule is on, so a broken layer is never read as the weakest unit.",
		thresholdPopulation: "Minimum population (people)",
		thresholdDensity: "Minimum density (people/km²)",
		thresholdPoiDensity: "Minimum POI per km²",
		thresholdCoverage: "Minimum coverage (%)",
		requireData: "Drop units with no figure on this metric",
		clearRules: "Clear every condition",
		reasonPopulation: (value: string, limit: string) =>
			`Population ${value}, below the ${limit} threshold`,
		reasonDensity: (value: string, limit: string) =>
			`Density ${value} people/km², below the ${limit} threshold`,
		reasonPoiDensity: (value: string, limit: string) =>
			`POI ${value} per km², below the ${limit} threshold`,
		reasonCoverage: (value: string, limit: string) =>
			`Coverage ${value}%, below the ${limit}% threshold`,
		reasonMissing: "No figure for the active metric",
		loadRoads: "Load the road layer",
		roadsMissing:
			"Load the road layer to see this measure. No other layers are needed.",
		scopeHeading: (count: number, limit: number) =>
			`Map scope (${count}/${limit} units)`,
		scopeNote:
			"Map scope (saved in this tab) sets the highlighted wards on the map and carries over to Customers / Sites. The shortlist of 2–3 places below is separate: it stores reasons and compares inline on this Atlas page.",
		scopeBadge: "Scope",
		scopeEmpty: "No unit selected yet. Click a ward or commune on the map.",
		scopeFull:
			"Three units already in scope. Remove one before adding another.",
		removeWardLabel: (name: string) => `Remove ${name} from the scope`,
		clearScope: "Clear the map scope",
		bankHeading: "The two banks of the Hương",
		bankNote:
			"The bank grouping is a research proxy of two wards per bank, not a published boundary and not a per-point bank assignment. A ward polygon can straddle the river or a canal.",
		bankNorth: "North bank",
		bankSouth: "South bank",
		bankMissing: (codes: string) =>
			`The boundary layer carries no code ${codes}, so this bank's total stays empty rather than silently partial.`,
		bankExcluded: (codes: string) =>
			`The exclusion conditions drop ${codes} from the bank group, so the totals below describe the whole bank, not what is left.`,
		wardHeading: "Units",
		wardHint:
			"Click a name in the Unit column to locate it on the map and add it to the Map scope (up to 3 units). Use the Shortlist column on the right to add it to the reasoned shortlist below.",
		viewingWards: (count: number) =>
			`Viewing ${count} ${count === 1 ? "ward" : "wards"}`,
		columnName: "Unit",
		columnBank: "Bank",
		columnValue: "Active metric",
		columnRank: "Rank",
		columnRankCityWide: "City-wide rank",
		columnRankFiltered: "Rank (filtered)",
		columnCoverage: "POI group coverage",
		columnGaps: "Missing groups",
		columnSector: "Leading group",
		columnAdd: "Shortlist",
		columnAddAction: "+ Shortlist",
		columnPicked: "Shortlisted",
		addLabel: (name: string) => `Add ${name} to the shortlist of reasons`,
		shortlistHeading: "Shortlist of 2–3 places",
		shortlistHint:
			"Add up to three places with written reasons to compare side by side on this Atlas page (saved in this browser). Separate from Map scope; use the button below to apply it to Map scope.",
		shortlistCount: (count: number) =>
			`${count}/${shortlistMax} shortlisted, ${shortlistMin} needed at least`,
		shortlistEmpty:
			"No shortlisted place yet. Use the Shortlist column in the units table.",
		shortlistFull: "Three places already. Remove one before adding another.",
		applyShortlistToScope: "Apply shortlist to map scope",
		reasonLabel: (name: string) => `Reason for choosing ${name}`,
		reasonPlaceholder: "Why this place? Note the evidence you checked.",
		removeShortlistLabel: (name: string) => `Remove ${name} from the shortlist`,
		shortlistReadyNote:
			"Ready to compare: at least two places, each with a written reason.",
		shortlistNotReadyNote:
			"Comparison opens with at least two places and a reason for each.",
		compareHeading: "Compare the shortlist",
		compareCaption: (count: number) =>
			`Comparing ${count} ${count === 1 ? "place" : "places"} on one scale and one period`,
		compareBlocked:
			"Not ready to compare yet. Write a reason for each place already picked.",
		compareOut: "Dropped by an exclusion condition",
		groupHeading: "Coverage and service gaps",
		groupHint:
			"Counted on the units still kept after the exclusion conditions. A group with no point is a gap in the snapshot, not proof the place has no such service.",
		groupColumn: "POI group",
		groupTotal: "Points",
		groupUnits: "Units with a point",
		groupMissing: "Units without a point",
		groupMissingTitle: (names: string) => `No point yet: ${names}`,
		groupsMissingLayer:
			"The POI layer is not loaded, so coverage cannot be read.",
		dataNote:
			"POI counts every row in the snapshot, including unnamed points, and is not a check that a business is open. Business sites are a sample from OpenStreetMap and Overture Places, not a business register, and are never added to POI.",
		layersMissing:
			"The ward boundary layer did not load, so the Atlas cannot be drawn.",
		noFigure: "No figure yet",
		legendEmpty: "No kept unit has a figure for this metric.",
	},
} as const;

/** A feature's ward code, from the two properties the layer publishes. */
function wardCode(feature: GeoJSON.Feature): string {
	const raw = (feature.properties ?? {}) as Record<string, unknown>;
	const code = typeof raw.code === "string" ? raw.code : "";
	if (code) return code;
	return typeof raw.id === "string" ? raw.id : "";
}

const thresholdFields = [
	{ key: "population", copy: "thresholdPopulation" },
	{ key: "density", copy: "thresholdDensity" },
	{ key: "poiDensity", copy: "thresholdPoiDensity" },
	{ key: "coverage", copy: "thresholdCoverage" },
] as const;

function readShortlist(): ShortlistEntry[] {
	try {
		return decodeShortlist(window.localStorage.getItem(shortlistStorageKey));
	} catch {
		return [];
	}
}

function writeShortlist(list: readonly ShortlistEntry[]): void {
	try {
		window.localStorage.setItem(shortlistStorageKey, encodeShortlist(list));
	} catch {
		// A blocked storage keeps the list in memory for this visit only.
	}
}

/** One ranking row: a name press that locates and a share-of-top track. */
function RankRows({
	leaders,
	listClassName,
	top,
	active,
	locale,
	picked,
	onSelect,
}: {
	leaders: readonly AtlasRanked[];
	listClassName: string;
	top: number;
	active: AtlasMetric;
	locale: "vi" | "en";
	picked: string | null;
	onSelect: (code: string) => void;
}) {
	return (
		<ol className={listClassName}>
			{leaders.map(({ row, value, rank }) => {
				const width = value === null || top <= 0 ? 0 : (value / top) * 100;
				const name = row.name.replace(/^(Phường|Xã) /, "");
				return (
					<li
						key={row.code}
						className={picked === row.code ? "is-selected" : undefined}
					>
						<button
							type="button"
							aria-label={rank === null ? name : `#${rank} · ${name}`}
							onClick={() => onSelect(row.code)}
							aria-pressed={picked === row.code}
						>
							{rank ?? "—"}. {name}
						</button>
						<span className="hue-atlas-rank-track" aria-hidden="true">
							<span
								style={{ width: `${Math.min(100, Math.max(0, width))}%` }}
							/>
						</span>
						<strong>{atlasFigure(value, active, locale)}</strong>
					</li>
				);
			})}
		</ol>
	);
}

const BUILT_IN_ATLAS_CASES: readonly HueDemoCase<AtlasDemoState>[] = (() => {
	const parsed = parseDemoCaseJson(
		JSON.stringify(atlasCasesBundle),
		"atlas",
		validateAtlasDemoState,
	);
	return parsed.ok ? parsed.cases : [];
})();

export function Atlas({
	locale,
	onlineBasemap,
	data,
	scope,
	update,
	loadRoads,
	roadState = "idle",
	reportNextAction,
	initialMetric = "density",
}: StudyProps & { initialMetric?: AtlasMetricKey }) {
	const copy = COPY[locale];
	const [metric, setMetric] = useState<AtlasMetricKey>(initialMetric);
	const [mode, setMode] =
		useState<import("../hue-basemap").HueMapMode>("light");
	const default3d = hueModeCamera("3d");
	const [pitch, setPitch] = useState(default3d.pitch);
	const [bearing, setBearing] = useState(default3d.bearing);
	const [activeEngine, setActiveEngine] = useState<MapEngine>(
		hueDefaultBasemap("atlas", onlineBasemap) === "wemap"
			? "wemap"
			: "maplibre",
	);
	const mapRef = useRef<WemapMap | null>(null);
	const cameraRef = useRef({ mode, pitch, bearing });
	cameraRef.current = { mode, pitch, bearing };
	const [rules, setRules] = useState<AtlasExclusions>(noExclusions);
	const [picked, setPicked] = useState<string | null>(null);
	useEffect(() => {
		if (!reportNextAction) return;
		const href = atlasCustomersHref({
			wards: scope.wards,
			industry: scope.industry,
			radiusKm: scope.radiusKm,
		});
		reportNextAction(href ? { href } : null);
		return () => reportNextAction(null);
	}, [reportNextAction, scope.wards, scope.industry, scope.radiusKm]);
	useEffect(() => {
		if (picked && !scope.wards.includes(picked)) {
			setPicked(null);
		}
	}, [picked, scope.wards]);
	const [limitHit, setLimitHit] = useState(false);
	const [shortlist, setShortlist] = useState<ShortlistEntry[]>([]);
	const [restored, setRestored] = useState(false);

	const applyCameraAngle = useCallback(
		(nextPitch: number, nextBearing: number) => {
			const live = mapRef.current;
			if (!live) return;
			try {
				const reduced =
					typeof window !== "undefined" &&
					window.matchMedia("(prefers-reduced-motion: reduce)").matches;
				if (reduced) {
					live.jumpTo({ pitch: nextPitch, bearing: nextBearing } as never);
				} else {
					live.easeTo({
						pitch: nextPitch,
						bearing: nextBearing,
						duration: 200,
					} as never);
				}
			} catch {
				// Ignore camera updates during an engine switch.
			}
		},
		[],
	);

	const applyAtlasDemoCase = useCallback(
		(demoCase: HueDemoCase<AtlasDemoState>) => {
			const { state } = demoCase;
			setMetric(state.metric);
			const nextMode = state.mode ?? "light";
			setMode(nextMode);
			if (nextMode === "3d") {
				const nextPitch = state.pitch ?? default3d.pitch;
				const nextBearing = state.bearing ?? default3d.bearing;
				setPitch(nextPitch);
				setBearing(nextBearing);
				applyCameraAngle(nextPitch, nextBearing);
			} else {
				applyCameraAngle(0, 0);
			}
			setRules(state.rules ?? noExclusions);
			if (state.scope) {
				const patch: Partial<typeof scope> = {};
				if (state.scope.wards !== undefined) patch.wards = state.scope.wards;
				if (state.scope.industry !== undefined)
					patch.industry = state.scope.industry;
				if (state.scope.radiusKm !== undefined)
					patch.radiusKm = state.scope.radiusKm;
				update(patch);
			}
			setPicked(state.picked ?? null);
			setShortlist(state.shortlist ?? []);
			setLimitHit(false);
			if (state.loadRoads && !data.roads && roadState !== "loading") {
				loadRoads();
			}
			if (state.scrollToSection && typeof document !== "undefined") {
				const targetId = state.scrollToSection;
				requestAnimationFrame(() => {
					const target = document.querySelector(
						`[aria-labelledby="${targetId}"]`,
					);
					if (target instanceof HTMLDetailsElement) target.open = true;
					target?.scrollIntoView({
						behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
							.matches
							? "instant"
							: "smooth",
						block: "start",
					});
				});
			}
		},
		[
			applyCameraAngle,
			data.roads,
			default3d.bearing,
			default3d.pitch,
			loadRoads,
			roadState,
			update,
		],
	);

	const getCurrentAtlasState = useCallback((): AtlasDemoState => {
		return {
			metric,
			mode,
			...(mode === "3d" ? { pitch, bearing } : {}),
			rules: { ...rules },
			scope: {
				wards: [...scope.wards],
				industry: scope.industry,
				radiusKm: scope.radiusKm,
			},
			picked,
			shortlist: shortlist.map((entry) => ({ ...entry })),
			loadRoads: Boolean(data.roads),
		};
	}, [
		bearing,
		data.roads,
		metric,
		mode,
		picked,
		pitch,
		rules,
		scope.industry,
		scope.radiusKm,
		scope.wards,
		shortlist,
	]);

	const handleResetDemoCase = useCallback(() => {
		setMetric(initialMetric);
		setMode("light");
		setPitch(default3d.pitch);
		setBearing(default3d.bearing);
		applyCameraAngle(0, 0);
		setRules(noExclusions);
		setPicked(null);
		setShortlist([]);
		setLimitHit(false);
		update({ wards: [], industry: "cafe", radiusKm: 0.5 });
	}, [
		applyCameraAngle,
		default3d.bearing,
		default3d.pitch,
		initialMetric,
		update,
	]);

	const handleMapReady = useCallback(
		(live: WemapMap | null) => {
			mapRef.current = live;
			if (!live) return;
			try {
				const raw = live
					.getContainer()
					.closest("[data-map-engine]")
					?.getAttribute("data-map-engine");
				if (raw === "wemap" || raw === "maplibre") setActiveEngine(raw);
			} catch {
				// Keep the known initial engine when the container cannot be queried.
			}
			const currentCamera = cameraRef.current;
			if (currentCamera.mode === "3d") {
				applyCameraAngle(currentCamera.pitch, currentCamera.bearing);
			}
		},
		[applyCameraAngle],
	);

	const switchDimension = useCallback(
		(target: "2d" | "3d") => {
			if (target === "3d") {
				setMode("3d");
				setPitch(default3d.pitch);
				setBearing(default3d.bearing);
				applyCameraAngle(default3d.pitch, default3d.bearing);
			} else {
				setMode("light");
				applyCameraAngle(0, 0);
			}
		},
		[applyCameraAngle, default3d.bearing, default3d.pitch],
	);

	useEffect(() => {
		if (!readActiveMasterDemoCase()) {
			setShortlist(readShortlist());
		}
		setRestored(true);
	}, []);

	useMasterDemoAutoApply("atlas", applyAtlasDemoCase);

	useEffect(() => {
		if (restored) writeShortlist(shortlist);
	}, [restored, shortlist]);

	const active = atlasMetric(metric);
	const rows = useMemo(() => atlasRows(data), [data]);
	const { kept, excluded } = useMemo(
		() => applyExclusions(rows, rules, metric),
		[rows, rules, metric],
	);
	const classification = useMemo(
		() => classifyAtlas(kept, metric),
		[kept, metric],
	);
	const ranked = useMemo(() => rankAtlasRows(kept, metric), [kept, metric]);
	const banks = useMemo(() => atlasBanks(rows), [rows]);
	const groupCoverage = useMemo(() => atlasGroupCoverage(kept), [kept]);
	const byCode = useMemo(
		() => new Map(rows.map((row) => [row.code, row])),
		[rows],
	);
	const excludedCodes = useMemo(
		() => new Set(excluded.map((entry) => entry.code)),
		[excluded],
	);
	const notRecordedSet = new Set(classification.notRecorded);
	const missingCodes = new Set(
		classification.missing.filter((code) => !notRecordedSet.has(code)),
	);
	const needsRoads =
		(metric === "streetDensity" || metric === "alleyDensity") && !data.roads;

	/** Relative block heights: the same ramp the map's 3D mode reads. */
	const heights = useMemo(() => {
		let max = 0;
		for (const row of kept) {
			const value = atlasValue(row, metric);
			if (value !== null && value > max) max = value;
		}
		const map = new Map<string, number>();
		for (const row of rows) {
			const value = excludedCodes.has(row.code)
				? null
				: atlasValue(row, metric);
			map.set(
				row.code,
				hueWardExtrusionHeight(value, max, {
					min: hueExtrusionMinHeight,
					max: hueExtrusionMaxHeight,
				}),
			);
		}
		return map;
	}, [rows, kept, metric, excludedCodes]);

	const mapData = useMemo(() => {
		if (!data.wards) return data;
		return {
			...data,
			wards: {
				...data.wards,
				features: data.wards.features.map((feature) => {
					const code = wardCode(feature);
					return {
						...feature,
						properties: {
							...feature.properties,
							fillColor: excludedCodes.has(code)
								? atlasExcludedColor
								: (classification.fill.get(code) ?? wardMissingColor),
							fillOpacity: 0.82,
							hueHeight: heights.get(code) ?? 0,
						},
					};
				}),
			},
		};
	}, [data, classification, excludedCodes, heights]);

	const selection = useMemo<Selection | null>(() => {
		if (!picked || !data.wards) return null;
		const feature = data.wards.features.find(
			(entry) => wardCode(entry) === picked,
		);
		return feature ? { dataset: "wards", feature } : null;
	}, [picked, data.wards]);

	const names = new Map(rows.map((row) => [row.code, row.name]));

	/*
	 * A ward has no pin, so the frame is labelled and the panel reports the
	 * centre of the ward's boundary box — the point the map frames, not a
	 * population-weighted centroid the page never computed. Before any press, the
	 * one ward already in scope is the selection this page is reporting.
	 */
	const reportedCode =
		picked ?? (scope.wards.length === 1 ? scope.wards[0] : null);
	const reportedFeature =
		reportedCode && data.wards
			? (data.wards.features.find(
					(entry) => wardCode(entry) === reportedCode,
				) ?? null)
			: null;
	const reportedPoint = reportedFeature ? boundsCenter(reportedFeature) : null;

	const toggleScope = (code: string) => {
		if (scope.wards.includes(code)) {
			const remaining = scope.wards.filter((entry) => entry !== code);
			update({ wards: remaining });
			if (picked === code) setPicked(remaining.at(-1) ?? null);
			setLimitHit(false);
			return;
		}
		if (scope.wards.length >= scopeLimit) {
			setLimitHit(true);
			return;
		}
		setLimitHit(false);
		update({ wards: [...scope.wards, code] });
	};

	const handleSelect = (next: Selection | null) => {
		if (!next || next.dataset !== "wards") return;
		const code = wardCode(next.feature);
		if (!code) return;
		if (scope.wards.includes(code)) {
			toggleScope(code);
			return;
		}
		setPicked(code);
		toggleScope(code);
	};

	/** A name press locates the unit and adds it; only the map press toggles. */
	const addScope = (code: string) => {
		if (scope.wards.includes(code)) {
			setLimitHit(false);
			return;
		}
		const next = scopeAdd(scope.wards, code);
		if (next.length === scope.wards.length) {
			setLimitHit(true);
			return;
		}
		setLimitHit(false);
		update({ wards: next });
	};

	const selectWard = (code: string) => {
		setPicked(code);
		addScope(code);
	};

	const reasonText = (reason: ExclusionReason) => {
		if (reason.id === "missing") return copy.reasonMissing;
		const own = atlasMetric(reason.id);
		const value = atlasNumber(reason.value, own.decimals, locale);
		const limit = atlasNumber(reason.limit, own.decimals, locale);
		switch (reason.id) {
			case "population":
				return copy.reasonPopulation(value, limit);
			case "density":
				return copy.reasonDensity(value, limit);
			case "poiDensity":
				return copy.reasonPoiDensity(value, limit);
			case "coverage":
				return copy.reasonCoverage(value, limit);
		}
	};

	if (!data.wards?.features.length) {
		return (
			<div className="hue-atlas">
				<section className="study-section">
					<p role="status">{copy.layersMissing}</p>
				</section>
			</div>
		);
	}

	const pickedRank = ranked.find(({ row }) => row.code === picked)?.rank;
	const leaders = ranked.filter(({ rank }) => rank !== null).slice(0, 6);
	const ready = shortlistReady(shortlist);
	const publishedPopulation = rows.every((row) => row.population !== null)
		? rows.reduce((total, row) => total + (row.population ?? 0), 0)
		: null;
	const sampleBusinesses =
		data.companies?.features.filter(
			(feature) => pointProperties(feature).sample,
		).length ?? null;
	const cityStats = [
		{
			label: locale === "vi" ? "Đơn vị hành chính" : "Administrative units",
			value: atlasNumber(rows.length, 0, locale),
			detail: locale === "vi" ? "Toàn TP" : "Citywide",
		},
		{
			label: locale === "vi" ? "Dân số" : "Population",
			value: atlasNumber(publishedPopulation, 0, locale),
			detail: "",
		},
		{
			label: locale === "vi" ? "Đường và kiệt, ngõ" : "Road and alley segments",
			value: data.roads
				? atlasNumber(data.roads.features.length, 0, locale)
				: roadState === "loading"
					? locale === "vi"
						? "Đang tải"
						: "Loading"
					: roadState === "error"
						? locale === "vi"
							? "Lỗi tải"
							: "Load failed"
						: locale === "vi"
							? "Chưa tải"
							: "Not loaded",
			detail: data.roads
				? locale === "vi"
					? "Đã nạp lớp đường"
					: "Road layer loaded"
				: locale === "vi"
					? "Chỉ nạp khi yêu cầu"
					: "Loaded on request",
			missing: !data.roads,
			// A KPI that names the missing layer should be able to load it.
			action: data.roads || roadState === "loading" ? undefined : loadRoads,
		},
		{
			label: locale === "vi" ? "Điểm POI dịch vụ" : "Service POIs",
			value: data.pois
				? atlasNumber(data.pois.features.length, 0, locale)
				: "—",
			detail: data.pois
				? locale === "vi"
					? "Điểm trong lớp đã nạp"
					: "Rows in loaded layer"
				: locale === "vi"
					? "Lớp chưa sẵn sàng"
					: "Layer unavailable",
		},
		{
			label: locale === "vi" ? "Cơ sở kinh doanh" : "Businesses",
			value:
				sampleBusinesses === null
					? "—"
					: atlasNumber(sampleBusinesses, 0, locale),
			detail: "",
		},
	];
	const shortlistRows = shortlist.map((entry) => ({
		entry,
		row: byCode.get(entry.code) ?? null,
	}));
	const populatedBuckets = visibleAtlasBuckets(classification.buckets);
	const shortlistCodes = shortlist
		.map((entry) => entry.code)
		.filter((code) => byCode.has(code))
		.slice(0, scopeLimit);
	const shortlistMatchesScope =
		shortlistCodes.length === scope.wards.length &&
		shortlistCodes.every((code, index) => scope.wards[index] === code);

	return (
		<div className="hue-atlas">
			<DemoCaseBar<AtlasDemoState>
				locale={locale}
				page="atlas"
				cases={BUILT_IN_ATLAS_CASES}
				validateState={validateAtlasDemoState}
				onApplyCase={applyAtlasDemoCase}
				getCurrentState={getCurrentAtlasState}
				onReset={handleResetDemoCase}
			/>
			<section
				className="hue-atlas-kpis"
				aria-label={
					locale === "vi" ? "Số liệu toàn thành phố" : "Citywide figures"
				}
			>
				{cityStats.map((stat) => (
					<div
						className="hue-atlas-kpi"
						key={stat.label}
						data-missing={stat.missing || undefined}
					>
						<span>{stat.label}</span>
						<strong>{stat.value}</strong>
						{stat.action ? (
							<button
								type="button"
								className="hue-atlas-kpi-action"
								onClick={stat.action}
							>
								{roadState === "error"
									? locale === "vi"
										? "Tải lại"
										: "Retry"
									: copy.loadRoads}
							</button>
						) : stat.detail ? (
							<small>{stat.detail}</small>
						) : null}
					</div>
				))}
			</section>
			<div className="study-grid">
				<StudyMap
					data={mapData}
					onlineBasemap={onlineBasemap}
					initialBasemap={hueDefaultBasemap("atlas", onlineBasemap)}
					unifiedBasemapMenu
					selection={selection}
					onSelect={handleSelect}
					onMapReady={handleMapReady}
					selectedCodes={scope.wards}
					mapMode={mode}
					onMapModeChange={setMode}
					fallbackHref="#hue-atlas-wards"
					visible={{
						population: true,
						pois: false,
						companies: false,
						// Once the density metric's button has loaded the network, the map
						// draws it: a loaded layer nobody can see is not "on demand".
						roads: Boolean(data.roads),
					}}
					label={placeDetail(
						locale,
						reportedCode
							? `${copy.mapLabel} · ${names.get(reportedCode) ?? reportedCode}`
							: copy.mapLabel,
						reportedPoint,
						data,
					)}
				/>

				<section className="study-panel" aria-labelledby="hue-atlas-metric">
					<details className="hue-atlas-fold">
						<summary id="hue-atlas-metric">
							{copy.metricGroup} · {active.label[locale]}
						</summary>
						<div
							className="hue-atlas-metrics"
							role="group"
							aria-label={copy.metricGroup}
						>
							{atlasMetrics.map((entry) => (
								<button
									key={entry.key}
									type="button"
									aria-pressed={entry.key === metric}
									onClick={() => setMetric(entry.key)}
								>
									{entry.label[locale]}
								</button>
							))}
						</div>
					</details>
					<p className="hue-hint" role="status">
						{active.unit[locale]} · {active.period[locale]}
					</p>
					{needsRoads ? (
						<div className="study-actions">
							<p className="hue-hint">{copy.roadsMissing}</p>
							<button type="button" onClick={loadRoads}>
								{copy.loadRoads}
							</button>
						</div>
					) : null}

					<section
						className="hue-atlas-ranking"
						aria-labelledby="hue-atlas-ranking-title"
					>
						<div className="hue-atlas-ranking-heading">
							<div>
								<h3 id="hue-atlas-ranking-title">
									{locale === "vi"
										? `Xếp hạng ${active.label.vi.toLowerCase()}`
										: `Ranking · ${active.label.en.toLowerCase()}`}
								</h3>
								<p className="hue-hint">
									{locale === "vi"
										? `Top ${leaders.length} / ${rows.length} đơn vị`
										: `Top ${leaders.length} / ${rows.length} units`}
								</p>
							</div>
							{pickedRank ? (
								<span className="hue-atlas-rank-badge">#{pickedRank}</span>
							) : null}
						</div>
						<RankRows
							leaders={leaders.slice(0, 3)}
							listClassName="hue-atlas-rank-list"
							top={atlasValue(ranked[0]?.row, metric) ?? 0}
							active={active}
							locale={locale}
							picked={picked}
							onSelect={selectWard}
						/>
						{leaders.length > 3 ? (
							<details className="hue-atlas-more">
								<summary>{copy.moreRanks(leaders.length - 3)}</summary>
								<RankRows
									leaders={leaders.slice(3)}
									listClassName="hue-atlas-rank-list"
									top={atlasValue(ranked[0]?.row, metric) ?? 0}
									active={active}
									locale={locale}
									picked={picked}
									onSelect={selectWard}
								/>
							</details>
						) : null}
						{shortlist.length >= shortlistMin ? (
							<a className="hue-atlas-compare-link" href="#hue-atlas-shortlist">
								{ready
									? locale === "vi"
										? `So sánh danh sách rút gọn (${shortlist.length}) ↓`
										: `Compare shortlist (${shortlist.length}) ↓`
									: locale === "vi"
										? `Ghi lý do danh sách rút gọn (${shortlist.length}) ↓`
										: `Write shortlist reasons (${shortlist.length}) ↓`}
							</a>
						) : null}
					</section>

					<h3>{copy.legendHeading}</h3>
					{active.categorical ? (
						classification.sectors.length > 0 ? (
							<ul className="hue-atlas-legend">
								{classification.sectors.map((sector) => (
									<li key={sector.id}>
										<span
											className="hue-atlas-swatch"
											style={{ background: sector.color }}
										/>
										<span>
											{poiGroupLabel(sector.id, locale)} · {sector.count}
										</span>
									</li>
								))}
							</ul>
						) : (
							<p className="hue-hint">{copy.legendEmpty}</p>
						)
					) : populatedBuckets.length > 0 ? (
						<ul className="hue-atlas-legend">
							{populatedBuckets.map((bucket) => (
								<li key={bucket.index}>
									<span
										className="hue-atlas-swatch"
										style={{ background: bucket.color }}
									/>
									<span>{atlasBucketRange(bucket, active, locale)}</span>
									<span className="hue-atlas-count">{bucket.count}</span>
								</li>
							))}
						</ul>
					) : (
						<p className="hue-hint">{copy.legendEmpty}</p>
					)}

					{missingCodes.size > 0 ||
					classification.notRecorded.length > 0 ||
					excluded.length > 0 ? (
						<ul className="hue-atlas-legend">
							{missingCodes.size > 0 ? (
								<li>
									<span
										className="hue-atlas-swatch"
										style={{ background: wardMissingColor }}
									/>
									<span>{copy.noFigure}</span>
									<span className="hue-atlas-count">{missingCodes.size}</span>
								</li>
							) : null}
							{classification.notRecorded.length ? (
								<li>
									<span
										className="hue-atlas-swatch"
										style={{ background: wardMissingColor }}
									/>
									<span>{copy.notRecorded}</span>
									<span className="hue-atlas-count">
										{classification.notRecorded.length}
									</span>
								</li>
							) : null}
							{excluded.length ? (
								<li>
									<span
										className="hue-atlas-swatch"
										style={{ background: atlasExcludedColor }}
									/>
									<span>{copy.excludedBadge}</span>
									<span className="hue-atlas-count">{excluded.length}</span>
								</li>
							) : null}
						</ul>
					) : null}

					<details className="hue-atlas-fold">
						<summary>{copy.metricDetailLabel}</summary>
						<p className="hue-hint">
							{active.unit[locale]} · {active.period[locale]}
						</p>
						{!active.categorical && (
							<p className="hue-hint">{copy.classNote}</p>
						)}
						<p className="hue-hint">{copy.rampNote}</p>
					</details>
					<details className="hue-atlas-fold">
						<summary>{copy.ledeLabel}</summary>
						<p className="hue-hint">{copy.lede}</p>
					</details>

					{reportedPoint ? (
						<details className="hue-atlas-fold">
							<summary>{copy.coordinatesLabel}</summary>
							<StudyPointReadout
								locale={locale}
								point={reportedPoint}
								data={data}
								displayPrecision={5}
								place={`${locale === "vi" ? "Tâm khung bao" : "Bounding-box centre"} · ${names.get(reportedCode ?? "") ?? reportedCode}`}
							/>
						</details>
					) : null}

					<p
						className="hue-hint"
						role="status"
						data-atlas-engine={activeEngine}
					>
						<strong>{copy.engineLabel}:</strong>{" "}
						{activeEngine === "wemap" ? copy.engineWemap : copy.engineFallback}
					</p>

					<div
						className="hue-atlas-metrics hue-atlas-3d"
						role="group"
						aria-label={copy.viewModeGroup}
					>
						<button
							type="button"
							aria-pressed={mode !== "3d"}
							onClick={() => switchDimension("2d")}
						>
							{copy.viewMode2d}
						</button>
						<button
							type="button"
							aria-pressed={mode === "3d"}
							onClick={() => switchDimension("3d")}
						>
							{copy.viewMode3d}
						</button>
					</div>
					{mode === "3d" ? (
						<div className="hue-atlas-rules" data-atlas-3d-controls="true">
							<label className="hue-field">
								<span>
									{copy.pitchLabel}: {pitch}°
								</span>
								<input
									type="range"
									min={0}
									max={60}
									step={2}
									value={pitch}
									onChange={(event) => {
										const next = Number(event.target.value);
										setPitch(next);
										applyCameraAngle(next, bearing);
									}}
								/>
							</label>
							<label className="hue-field">
								<span>
									{copy.bearingLabel}: {bearing}°
								</span>
								<input
									type="range"
									min={-180}
									max={180}
									step={6}
									value={bearing}
									onChange={(event) => {
										const next = Number(event.target.value);
										setBearing(next);
										applyCameraAngle(pitch, next);
									}}
								/>
							</label>
							<div className="study-actions">
								<button
									type="button"
									onClick={() => {
										setPitch(default3d.pitch);
										setBearing(default3d.bearing);
										applyCameraAngle(default3d.pitch, default3d.bearing);
									}}
								>
									{copy.reset3dCamera}
								</button>
							</div>
						</div>
					) : null}
					<details className="hue-atlas-fold">
						<summary>{copy.threeD}</summary>
						<p className="hue-hint">{copy.threeDNote}</p>
					</details>

					{missingCodes.size ? (
						<details className="hue-atlas-fold">
							<summary>
								{copy.missingHeading} · {missingCodes.size}
							</summary>
							<p className="hue-hint">
								{copy.missingNote(
									missingCodes.size,
									[...missingCodes]
										.map((code) => names.get(code) ?? code)
										.join(", "),
								)}
							</p>
						</details>
					) : null}
					{classification.notRecorded.length ? (
						<details className="hue-atlas-fold">
							<summary>
								{copy.notRecorded} · {classification.notRecorded.length}
							</summary>
							<p className="hue-hint">
								{copy.notRecordedNote(
									classification.notRecorded.length,
									classification.notRecorded
										.map((code) => names.get(code) ?? code)
										.join(", "),
								)}
							</p>
						</details>
					) : null}

					<h3>{copy.exclusionsHeading}</h3>
					<p className="hue-hint">{copy.exclusionsHint}</p>
					<div className="hue-atlas-rules">
						{thresholdFields.map((field) => (
							<label key={field.key} className="hue-field">
								<span>{copy[field.copy]}</span>
								<input
									type="number"
									inputMode="decimal"
									min={0}
									step="any"
									value={rules[field.key] ?? ""}
									onChange={(event) => {
										const raw = event.target.value.trim();
										const next = raw === "" ? null : Number(raw);
										setRules({
											...rules,
											[field.key]:
												next === null || Number.isFinite(next) ? next : null,
										});
									}}
								/>
							</label>
						))}
						<label className="hue-toggle">
							<input
								type="checkbox"
								checked={rules.requireData}
								onChange={(event) =>
									setRules({ ...rules, requireData: event.target.checked })
								}
							/>
							<span>{copy.requireData}</span>
						</label>
					</div>
					<div className="study-actions">
						<button
							type="button"
							disabled={!hasExclusions(rules)}
							onClick={() => setRules(noExclusions)}
						>
							{copy.clearRules}
						</button>
					</div>

					{excluded.length ? (
						<div>
							<h3>{copy.excludedHeading}</h3>
							<p className="hue-hint">{copy.excludedNote(excluded.length)}</p>
							<ul className="hue-atlas-excluded">
								{excluded.map((entry) => (
									<li key={entry.code}>
										<strong>{entry.name}</strong>{" "}
										{entry.reasons
											.map((reason) => reasonText(reason))
											.join("; ")}
									</li>
								))}
							</ul>
						</div>
					) : (
						<p className="hue-hint">{copy.excludedEmpty}</p>
					)}
				</section>
			</div>

			<section className="study-section" aria-labelledby="hue-atlas-shortlist">
				<h2 id="hue-atlas-shortlist">{copy.shortlistHeading}</h2>
				<p className="hue-hint">{copy.shortlistHint}</p>
				<p className="hue-hint" role="status">
					{copy.shortlistCount(shortlist.length)} ·{" "}
					{ready ? copy.shortlistReadyNote : copy.shortlistNotReadyNote}
				</p>
				{shortlistRows.length ? (
					<ul className="hue-atlas-shortlist">
						{shortlistRows.map(({ entry, row }) => (
							<li key={entry.code}>
								<div className="hue-atlas-shortlist-head">
									<strong>{row?.name ?? entry.code}</strong>
									<button
										type="button"
										className="hue-clear"
										aria-label={copy.removeShortlistLabel(
											row?.name ?? entry.code,
										)}
										onClick={() =>
											setShortlist(shortlistRemove(shortlist, entry.code))
										}
									>
										×
									</button>
								</div>
								{excludedCodes.has(entry.code) ? (
									<p className="hue-hint">{copy.compareOut}</p>
								) : null}
								<label className="hue-field">
									<span>{copy.reasonLabel(row?.name ?? entry.code)}</span>
									<textarea
										rows={2}
										value={entry.reason}
										placeholder={copy.reasonPlaceholder}
										onChange={(event) =>
											setShortlist(
												shortlistReason(
													shortlist,
													entry.code,
													event.target.value,
												),
											)
										}
									/>
								</label>
							</li>
						))}
					</ul>
				) : (
					<p className="hue-hint">{copy.shortlistEmpty}</p>
				)}
				{shortlist.length >= shortlistMax ? (
					<p className="hue-hint">{copy.shortlistFull}</p>
				) : null}
				{shortlist.length > 0 ? (
					<div className="study-actions">
						<button
							type="button"
							disabled={shortlistCodes.length === 0 || shortlistMatchesScope}
							onClick={() => {
								update({ wards: shortlistCodes });
								setPicked(shortlistCodes[0] ?? null);
								setLimitHit(false);
							}}
						>
							{copy.applyShortlistToScope}
						</button>
					</div>
				) : null}

				{ready ? (
					<div className="study-table">
						<table>
							<caption>{copy.compareCaption(shortlistRows.length)}</caption>
							<thead>
								<tr>
									<th scope="col">{copy.columnValue}</th>
									{shortlistRows.map(({ entry, row }) => (
										<th key={entry.code} scope="col">
											{row?.name ?? entry.code}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{atlasMetrics.map((entry) => (
									<tr key={entry.key}>
										<th scope="row">{entry.label[locale]}</th>
										{shortlistRows.map(({ entry: picked, row }) => (
											<td key={picked.code}>
												{!row || excludedCodes.has(picked.code)
													? copy.compareOut
													: atlasFigure(
															atlasValue(row, entry.key),
															entry,
															locale,
														)}
											</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : (
					<p className="hue-hint">{copy.compareBlocked}</p>
				)}
			</section>

			<section className="study-section" aria-labelledby="hue-atlas-wards">
				<h2 id="hue-atlas-wards">{copy.wardHeading}</h2>
				<p className="hue-hint">{copy.wardHint}</p>
				<div className="study-table hue-atlas-ward-table">
					<table>
						<caption>
							{copy.wardHeading} · {active.label[locale]}
							{scope.wards.length > 0
								? ` · ${copy.viewingWards(scope.wards.length)}`
								: ""}
							{" · "}
							{copy.shortlistCount(shortlist.length)}
						</caption>
						<thead>
							<tr>
								<th scope="col">{copy.columnName}</th>
								<th scope="col">{copy.columnAdd}</th>
								<th scope="col">{copy.columnBank}</th>
								<th scope="col">{copy.columnValue}</th>
								<th scope="col">
									{excluded.length > 0
										? copy.columnRankFiltered
										: copy.columnRankCityWide}
								</th>
								<th scope="col">{copy.columnCoverage}</th>
								<th scope="col">{copy.columnGaps}</th>
								<th scope="col">{copy.columnSector}</th>
							</tr>
						</thead>
						<tbody>
							{ranked.map(({ row, value, rank }) => {
								const gap = row.gaps === null ? null : row.gaps.length;
								const inScope = scope.wards.includes(row.code);
								return (
									<tr
										key={row.code}
										data-in-scope={inScope ? "true" : undefined}
									>
										<th scope="row">
											<button
												type="button"
												data-ward={row.code}
												aria-pressed={inScope}
												onClick={() => selectWard(row.code)}
											>
												{row.name}
											</button>
											{inScope ? (
												<span className="hue-atlas-scope-pill">
													{copy.scopeBadge}
												</span>
											) : null}
										</th>
										<td>
											{(() => {
												const picked = shortlistHas(shortlist, row.code);
												return (
													<button
														type="button"
														data-picked={picked ? "true" : "false"}
														aria-label={
															picked
																? copy.removeShortlistLabel(row.name)
																: copy.addLabel(row.name)
														}
														disabled={
															!picked && shortlist.length >= shortlistMax
														}
														onClick={() =>
															setShortlist(
																picked
																	? shortlistRemove(shortlist, row.code)
																	: shortlistAdd(shortlist, row.code),
															)
														}
													>
														{picked ? copy.columnPicked : copy.columnAddAction}
													</button>
												);
											})()}
										</td>
										<td>
											{row.bank === "north"
												? copy.bankNorth
												: row.bank === "south"
													? copy.bankSouth
													: "—"}
										</td>
										<td>
											{(() => {
												const status = atlasCellStatus(row, metric);
												if (status === "not-recorded-in-sample")
													return copy.notRecorded;
												if (status === "missing-layer") return "—";
												return atlasFigure(value, active, locale);
											})()}
										</td>
										<td>{rank ?? "—"}</td>
										<td>
											{row.coverage === null
												? "—"
												: `${atlasNumber(row.coverage, 0, locale)} %`}
										</td>
										<td>{gap === null ? "—" : atlasNumber(gap, 0, locale)}</td>
										<td>
											{row.sector
												? poiGroupLabel(row.sector, locale)
												: copy.noFigure}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			</section>

			<section className="study-section" aria-labelledby="hue-atlas-scope">
				<h2 id="hue-atlas-scope">
					{copy.scopeHeading(scope.wards.length, scopeLimit)}
				</h2>
				<p className="hue-hint">{copy.scopeNote}</p>
				{scope.wards.length ? (
					<ul className="hue-atlas-chips">
						{scope.wards.map((code) => {
							const name = names.get(code) ?? code;
							return (
								<li key={code}>
									<button type="button" onClick={() => selectWard(code)}>
										{name}
									</button>
									<button
										type="button"
										className="hue-clear"
										aria-label={copy.removeWardLabel(name)}
										onClick={() => toggleScope(code)}
									>
										×
									</button>
								</li>
							);
						})}
					</ul>
				) : (
					<p className="hue-hint">{copy.scopeEmpty}</p>
				)}
				<div className="study-actions">
					<button
						type="button"
						disabled={!scope.wards.length}
						onClick={() => {
							update({ wards: [] });
							setPicked(null);
							setLimitHit(false);
						}}
					>
						{copy.clearScope}
					</button>
				</div>
				{limitHit ? (
					<p className="hue-hint" role="status">
						{copy.scopeFull}
					</p>
				) : null}
			</section>

			<details
				className="study-section hue-atlas-fold"
				aria-labelledby="hue-atlas-banks"
			>
				<summary id="hue-atlas-banks">{copy.bankHeading}</summary>
				<div className="study-table">
					<table>
						<caption>{copy.bankHeading}</caption>
						<thead>
							<tr>
								<th scope="col">{copy.columnValue}</th>
								{banks.map((bank) => (
									<th key={bank.bank} scope="col">
										{bank.bank === "north" ? copy.bankNorth : copy.bankSouth}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{atlasMetrics.map((entry) => (
								<tr key={entry.key}>
									<th scope="row">{entry.label[locale]}</th>
									{banks.map((bank) => (
										<td key={bank.bank}>
											{atlasFigure(
												atlasBankValue(bank, entry.key),
												entry,
												locale,
											)}
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>
				{banks.map((bank) => {
					const label = bank.bank === "north" ? copy.bankNorth : copy.bankSouth;
					const dropped = bank.codes.filter((code) => excludedCodes.has(code));
					return (
						<div key={bank.bank}>
							{bank.missing.length ? (
								<p className="hue-hint">
									{label}: {copy.bankMissing(bank.missing.join(", "))}
								</p>
							) : null}
							{dropped.length ? (
								<p className="hue-hint">
									{label}:{" "}
									{copy.bankExcluded(
										dropped.map((code) => names.get(code) ?? code).join(", "),
									)}
								</p>
							) : null}
						</div>
					);
				})}
			</details>

			<details
				className="study-section hue-atlas-fold"
				aria-labelledby="hue-atlas-groups"
			>
				<summary id="hue-atlas-groups">{copy.groupHeading}</summary>
				{groupCoverage ? (
					<div className="study-table">
						<table>
							<caption>{copy.groupHeading}</caption>
							<thead>
								<tr>
									<th scope="col">{copy.groupColumn}</th>
									<th scope="col">{copy.groupTotal}</th>
									<th scope="col">{copy.groupUnits}</th>
									<th scope="col">{copy.groupMissing}</th>
								</tr>
							</thead>
							<tbody>
								{groupCoverage.map((group) => (
									<tr key={group.id}>
										<th scope="row">{poiGroupLabel(group.id, locale)}</th>
										<td>{atlasNumber(group.total, 0, locale)}</td>
										<td>
											{atlasNumber(group.units, 0, locale)}/
											{atlasNumber(kept.length, 0, locale)}
										</td>
										<td>
											{group.missing.length > 4 ? (
												<details className="hue-atlas-missing-details">
													<summary>
														{group.missing.length} ·{" "}
														{group.missing.slice(0, 4).join(", ")} +
														{group.missing.length - 4}
													</summary>
													<p className="hue-hint">
														{copy.groupMissingTitle(group.missing.join(", "))}
													</p>
												</details>
											) : group.missing.length ? (
												`${group.missing.length} · ${group.missing.join(", ")}`
											) : (
												group.missing.length
											)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : (
					<p className="hue-hint">{copy.groupsMissingLayer}</p>
				)}
			</details>

			<details
				className="study-section hue-atlas-fold"
				aria-labelledby="hue-atlas-context"
			>
				<summary id="hue-atlas-context">
					{locale === "vi"
						? "Bối cảnh đại học, sức mua vĩ mô và mùa vụ du lịch"
						: "University clusters, macro purchasing power & tourism seasonality"}
				</summary>

				<div className="hue-atlas-context-grid">
					<section aria-labelledby="hue-atlas-context-university">
						<h3 id="hue-atlas-context-university">
							{locale === "vi"
								? "Cụm cơ sở Đại học Huế"
								: "Hue University campus clusters"}
						</h3>
						<ul className="hue-atlas-context-list">
							{HUE_UNIVERSITY_CLUSTERS.map((cluster) => {
								const available = byCode.has(cluster.wardCode);
								return (
									<li key={cluster.wardCode}>
										<div>
											<strong>
												{cluster.wardName} <code>{cluster.wardCode}</code>
											</strong>{" "}
											{available ? (
												<button
													type="button"
													className="hue-atlas-kpi-action"
													onClick={() => selectWard(cluster.wardCode)}
												>
													{locale === "vi" ? "Chọn phường" : "Highlight ward"}
												</button>
											) : null}
										</div>
										<p className="hue-hint">{cluster.summary[locale]}</p>
										<p className="hue-hint">
											{cluster.campuses
												.map((campus) => campus.name)
												.join(" · ")}
										</p>
									</li>
								);
							})}
						</ul>
						<div className="hue-atlas-scroll">
							<table className="hue-atlas-table">
								<caption>
									{locale === "vi" ? "Quy mô sinh viên" : "Student enrollment"}
								</caption>
								<thead>
									<tr>
										<th scope="col">{locale === "vi" ? "Đơn vị" : "Unit"}</th>
										<th scope="col">
											{locale === "vi" ? "Quy mô" : "Enrollment"}
										</th>
										<th scope="col">{locale === "vi" ? "Nguồn" : "Source"}</th>
									</tr>
								</thead>
								<tbody>
									{HUE_UNIVERSITY_ENROLLMENT_CITATIONS.map((citation) => (
										<tr key={citation.unit}>
											<th scope="row">{citation.label[locale]}</th>
											<td>{citation.enrollmentText[locale]}</td>
											<td>
												<a
													href={citation.sourceUrl}
													target="_blank"
													rel="noreferrer"
												>
													{new URL(citation.sourceUrl).hostname}
												</a>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</section>

					<section aria-labelledby="hue-atlas-context-macro">
						<h3 id="hue-atlas-context-macro">
							{locale === "vi"
								? "Sức mua vĩ mô cấp thành phố"
								: "City macro purchasing power"}
						</h3>
						<dl className="hue-atlas-facts">
							<div>
								<dt>
									{locale === "vi"
										? "Tăng trưởng GRDP (ước 2026)"
										: "GRDP growth (2026 est.)"}
								</dt>
								<dd>
									{atlasNumber(HUE_CITY_MACRO.grdpGrowthPct, 2, locale)}% ·{" "}
									{locale === "vi" ? "quý IV" : "Q4"}{" "}
									{atlasNumber(HUE_CITY_MACRO.grdpGrowthQ4Pct, 2, locale)}%
								</dd>
							</div>
							<div>
								<dt>
									{locale === "vi"
										? "Quy mô GRDP (ước 2026)"
										: "GRDP (2026 est.)"}
								</dt>
								<dd>
									{atlasNumber(HUE_CITY_MACRO.grdpBillionVnd, 0, locale)}{" "}
									{locale === "vi" ? "tỷ đồng" : "billion VND"}
								</dd>
							</div>
							<div>
								<dt>
									{locale === "vi"
										? "GRDP bình quân đầu người (ước 2026)"
										: "GRDP per capita (2026 est.)"}
								</dt>
								<dd>
									~{atlasNumber(HUE_CITY_MACRO.grdpPerCapitaUsd, 0, locale)} USD
									(+
									{atlasNumber(
										HUE_CITY_MACRO.grdpPerCapitaGrowthPct,
										0,
										locale,
									)}
									%)
								</dd>
							</div>
							<div>
								<dt>
									{locale === "vi"
										? "Tổng mức bán lẻ hàng hóa & dịch vụ (ước 2026)"
										: "Retail sales & consumer services (2026 est.)"}
								</dt>
								<dd>
									{atlasNumber(HUE_CITY_MACRO.retailSalesBillionVnd, 0, locale)}{" "}
									{locale === "vi" ? "tỷ đồng" : "billion VND"} (+
									{atlasNumber(HUE_CITY_MACRO.retailSalesGrowthPct, 1, locale)}
									%)
								</dd>
							</div>
							<div>
								<dt>
									{locale === "vi"
										? "Doanh nghiệp thành lập mới (9 tháng 2026)"
										: "New enterprises (first 9 months of 2026)"}
								</dt>
								<dd>
									{atlasNumber(HUE_CITY_MACRO.newEnterprises, 0, locale)} ·{" "}
									{locale === "vi" ? "vốn" : "capital"}{" "}
									{atlasNumber(
										HUE_CITY_MACRO.newEnterpriseCapitalBillionVnd,
										0,
										locale,
									)}{" "}
									{locale === "vi" ? "tỷ đồng" : "billion VND"}
								</dd>
							</div>
							<div>
								<dt>
									{locale === "vi" ? "Lực lượng lao động" : "Labor force"}
								</dt>
								<dd>
									{atlasNumber(HUE_CITY_MACRO.laborForceThousands, 2, locale)}{" "}
									{locale === "vi" ? "nghìn người" : "thousand"}
								</dd>
							</div>
							<div>
								<dt>
									{locale === "vi"
										? "Tỷ lệ lao động qua đào tạo"
										: "Trained labor share"}
								</dt>
								<dd>
									{atlasNumber(HUE_CITY_MACRO.trainedLaborPct, 1, locale)}%
								</dd>
							</div>
						</dl>
						<ul className="hue-atlas-sources">
							{HUE_CITY_MACRO.sources.map((src) => (
								<li key={src.url}>
									<a href={src.url} rel="noreferrer" target="_blank">
										{src.label}
									</a>
								</li>
							))}
						</ul>
					</section>

					<section aria-labelledby="hue-atlas-context-tourism">
						<h3 id="hue-atlas-context-tourism">
							{locale === "vi"
								? "Mùa vụ du lịch và gián đoạn ngập lụt"
								: "Tourism seasonality & flood disruption"}
						</h3>
						<dl className="hue-atlas-facts">
							<div>
								<dt>
									{locale === "vi"
										? "Lượt khách du lịch (ước 2026)"
										: "Visitor arrivals (2026 est.)"}
								</dt>
								<dd>
									{atlasNumber(
										HUE_TOURISM_SEASONALITY.visitors2026Millions,
										2,
										locale,
									)}{" "}
									{locale === "vi" ? "triệu" : "million"}
								</dd>
							</div>
							<div>
								<dt>
									{locale === "vi"
										? "Doanh thu du lịch (ước 2026)"
										: "Tourism revenue (2026 est.)"}
								</dt>
								<dd>
									{atlasNumber(
										HUE_TOURISM_SEASONALITY.revenue2026BillionVnd,
										0,
										locale,
									)}{" "}
									{locale === "vi" ? "tỷ đồng" : "billion VND"}
								</dd>
							</div>
							<div>
								<dt>{locale === "vi" ? "Cao điểm" : "Peak window"}</dt>
								<dd>{HUE_TOURISM_SEASONALITY.peakWindow[locale]}</dd>
							</div>
							<div>
								<dt>{locale === "vi" ? "Thấp điểm" : "Dip window"}</dt>
								<dd>{HUE_TOURISM_SEASONALITY.dipWindow[locale]}</dd>
							</div>
							<div>
								<dt>
									{locale === "vi"
										? "Đợt ngập lụt 2025"
										: "2025 flood disruption"}
								</dt>
								<dd>
									{HUE_TOURISM_SEASONALITY.floodEvent2025.window[locale]} ·{" "}
									{atlasNumber(
										HUE_TOURISM_SEASONALITY.floodEvent2025.floodedWards,
										0,
										locale,
									)}
									/
									{atlasNumber(
										HUE_TOURISM_SEASONALITY.floodEvent2025.totalWards,
										0,
										locale,
									)}{" "}
									{locale === "vi" ? "phường/xã ngập" : "wards flooded"} ·{" "}
									{HUE_TOURISM_SEASONALITY.floodEvent2025.durationDays}{" "}
									{locale === "vi" ? "ngày" : "days"} · ~
									{atlasNumber(
										HUE_TOURISM_SEASONALITY.floodEvent2025
											.estimatedDamageBillionVnd,
										0,
										locale,
									)}{" "}
									{locale === "vi" ? "tỷ đồng thiệt hại" : "billion VND damage"}
								</dd>
							</div>
						</dl>
						<ul className="hue-atlas-sources">
							{HUE_TOURISM_SEASONALITY.sources.map((src) => (
								<li key={src.url}>
									<a href={src.url} rel="noreferrer" target="_blank">
										{src.label}
									</a>
								</li>
							))}
						</ul>
					</section>
				</div>
			</details>
		</div>
	);
}
