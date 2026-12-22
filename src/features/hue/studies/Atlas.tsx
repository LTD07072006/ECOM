"use client";

import Link from "next/link";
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
} from "./atlas-data";
import "./atlas.css";
import { populationProvenance } from "../legal-subset";
import { boundsCenter, placeDetail } from "./point-readout";
import { StudyMap } from "./StudyMap";
import { StudyPointReadout } from "./StudyPointReadout";
import type { StudyProps } from "./study";

const COPY = {
	vi: {
		mapLabel: "Bản đồ 40 đơn vị hành chính Huế",
		lede: "Tô một chỉ tiêu mỗi lần trên 40 đơn vị đã công bố. Đổi chỉ tiêu để thấy đơn vị nào rơi khỏi nhóm dẫn đầu khi chuyển từ số tuyệt đối sang mật độ.",
		metricGroup: "Chỉ tiêu tô màu",
		legendHeading: "Chú giải",
		classNote:
			"Năm lớp chia theo phân vị trên các đơn vị đang giữ, nên mỗi lớp gần tám đơn vị; khoảng trong chú giải là giá trị thật của lớp, không phải thang chia đều.",
		rampNote:
			"Thang màu đậm dần theo giá trị. Với chỉ tiêu càng ít càng tốt, màu đậm là nhiều lỗ hổng hơn.",
		missingHeading: "Vùng thiếu dữ liệu",
		missingNote: (count: number, names: string) =>
			`${count} đơn vị chưa có số liệu cho chỉ tiêu này — không phải giá trị 0: ${names}.`,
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
		engineLabel: "Động cơ bản đồ",
		engineWemap:
			"WeMap SDK (chính) · bản đồ tô màu GeoJSON 40 phường/xã & khối 3D",
		engineFallback:
			"MapLibre GL (dự phòng tự động · thiếu token WeMap hoặc ngoại tuyến) · GeoJSON 40 phường/xã & khối nhà OSM nội bộ",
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
			"Chỉ tiêu này đọc lớp đường, mà lớp đó chưa tải. Bấm để tải đúng lớp đường, không tải cả bộ dữ liệu.",
		scopeHeading: (count: number, limit: number) =>
			`Phạm vi bản đồ (${count}/${limit} địa bàn)`,
		scopeNote:
			"Phạm vi bản đồ quyết định địa bàn nào được tô màu và đọc số. Danh sách 2–3 nơi bên dưới là danh sách quyết định, có lý do, tách khỏi phạm vi này.",
		scopeEmpty: "Chưa chọn địa bàn nào. Bấm một phường, xã trên bản đồ.",
		scopeFull:
			"Đã đủ ba địa bàn trong phạm vi — bỏ bớt một địa bàn trước khi thêm.",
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
			"Bấm tên để định vị trên bản đồ và đưa đơn vị vào phạm vi đang chọn. Cột chỉ tiêu theo đúng chỉ tiêu đang tô màu.",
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
		columnAdd: "Chọn",
		columnPicked: "Đã chọn",
		addLabel: (name: string) => `Thêm ${name} vào danh sách chọn có lý do`,
		shortlistHeading: "Danh sách chọn 2–3 nơi",
		shortlistHint:
			"Thêm tối đa ba nơi và ghi lý do cho từng nơi. Danh sách được giữ trong trình duyệt này để mở lại vẫn còn.",
		shortlistCount: (count: number) =>
			`${count}/${shortlistMax} nơi đã chọn, cần ít nhất ${shortlistMin}`,
		shortlistEmpty: "Chưa chọn nơi nào. Dùng cột Chọn ở bảng đơn vị để thêm.",
		shortlistFull: "Đã đủ ba nơi — bỏ bớt một nơi trước khi thêm.",
		reasonLabel: (name: string) => `Lý do chọn ${name}`,
		reasonPlaceholder: "Vì sao chọn nơi này? Ghi bằng chứng đã xem.",
		removeShortlistLabel: (name: string) => `Bỏ ${name} khỏi danh sách chọn`,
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
		groupHeading: "Độ phủ và lỗ hổng dịch vụ",
		groupHint:
			"Đếm trên các đơn vị đang giữ sau điều kiện loại trừ. Một nhóm không có điểm nào là lỗ hổng của ảnh chụp, không phải bằng chứng nơi đó không có dịch vụ.",
		groupColumn: "Nhóm POI",
		groupTotal: "Điểm",
		groupUnits: "Đơn vị có điểm",
		groupMissing: "Đơn vị chưa có điểm",
		groupMissingTitle: (names: string) => `Chưa có điểm: ${names}`,
		groupsMissingLayer: "Lớp POI chưa tải nên chưa đọc được độ phủ.",
		dataNote:
			"POI đếm mọi dòng trong ảnh chụp, gồm cả điểm không tên và chưa kiểm chứng còn mở. Cơ sở kinh doanh là mẫu từ OpenStreetMap và Overture Places, không phải danh bạ doanh nghiệp, và không cộng POI với cơ sở.",
		layersMissing:
			"Chưa tải được lớp ranh giới phường, xã nên chưa dựng được Atlas.",
		noFigure: "Chưa có số liệu",
	},
	en: {
		mapLabel: "Map of Huế's 40 administrative units",
		lede: "One metric at a time across the 40 published units. Switch metric to see which units drop out of the leading group when an absolute count becomes a density.",
		metricGroup: "Fill metric",
		legendHeading: "Legend",
		classNote:
			"The five classes split by rank across the kept units, so each holds about eight; the range in the legend is the class's real value range, not an equal-value scale.",
		rampNote:
			"The ramp darkens with the value. On a metric where less is better, a darker fill means more gaps.",
		missingHeading: "Units without a figure",
		missingNote: (count: number, names: string) =>
			`${count} ${count === 1 ? "unit has" : "units have"} no figure for this metric — not a measured zero: ${names}.`,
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
		engineWemap:
			"WeMap SDK (primary) · 40-ward GeoJSON choropleth & 3D extrusions",
		engineFallback:
			"MapLibre GL (automatic fallback · WeMap token absent or offline) · 40-ward GeoJSON choropleth & local OSM buildings",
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
			"This metric reads the road layer, which is not loaded. Load only that layer, not the whole dataset.",
		scopeHeading: (count: number, limit: number) =>
			`Map scope (${count}/${limit} units)`,
		scopeNote:
			"The map scope decides which units are coloured and read. The list of 2–3 places below is the decision shortlist, with a reason each, and is separate from this scope.",
		scopeEmpty: "No unit selected yet. Click a ward or commune on the map.",
		scopeFull:
			"Three units already in scope — remove one before adding another.",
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
			"Click a name to locate it on the map and add it to the active scope. The metric column follows the fill metric.",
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
		columnAdd: "Pick",
		columnPicked: "Picked",
		addLabel: (name: string) => `Add ${name} to the shortlist of reasons`,
		shortlistHeading: "Shortlist of 2–3 places",
		shortlistHint:
			"Add up to three places and write a reason for each. The list is kept in this browser, so reopening the page keeps it.",
		shortlistCount: (count: number) =>
			`${count}/${shortlistMax} picked, ${shortlistMin} needed at least`,
		shortlistEmpty:
			"Nothing picked yet. Use the Pick column in the units table.",
		shortlistFull: "Three places already — remove one before adding another.",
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
		if (!reportNextAction || !picked) return;
		const query = new URLSearchParams({
			ward: picked,
			radius: String(scope.radiusKm),
			industry: scope.industry,
		});
		reportNextAction({ href: "/hue/customers?" + query });
		return () => reportNextAction(null);
	}, [picked, reportNextAction, scope.industry, scope.radiusKm]);
	const yearbook = atlasNumber(populationProvenance.yearbook.people, 0, locale);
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
		setShortlist(readShortlist());
		setRestored(true);
	}, []);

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
			update({ wards: scope.wards.filter((entry) => entry !== code) });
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
			detail:
				locale === "vi" ? "Toàn TP · hồ sơ 2025" : "Citywide · 2025 profile",
		},
		{
			label: locale === "vi" ? "Dân số hồ sơ 2025" : "2025 profile population",
			value: atlasNumber(publishedPopulation, 0, locale),
			detail:
				locale === "vi"
					? "Không quy đổi sang dân số niên giám 2025: " + yearbook
					: "Not interchangeable with the 2025 yearbook: " + yearbook,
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
			label: locale === "vi" ? "Cơ sở mẫu có tọa độ" : "Geocoded sample sites",
			value:
				sampleBusinesses === null
					? "—"
					: atlasNumber(sampleBusinesses, 0, locale),
			detail:
				locale === "vi"
					? "Mẫu dữ liệu, chưa xác minh"
					: "Sample data, unverified",
		},
	];
	const shortlistRows = shortlist.map((entry) => ({
		entry,
		row: byCode.get(entry.code) ?? null,
	}));

	return (
		<div className="hue-atlas">
			<section
				className="hue-atlas-kpis"
				aria-label={
					locale === "vi" ? "Số liệu toàn thành phố" : "Citywide figures"
				}
			>
				{cityStats.map((stat) => (
					<div className="hue-atlas-kpi" key={stat.label}>
						<span>{stat.label}</span>
						<strong>{stat.value}</strong>
						{stat.action ? (
							<button
								type="button"
								className="hue-atlas-kpi-action"
								onClick={stat.action}
							>
								{" "}
								{roadState === "error"
									? locale === "vi"
										? "Tải lại"
										: "Retry"
									: copy.loadRoads}
							</button>
						) : (
							<small>{stat.detail}</small>
						)}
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
							<Link className="hue-atlas-compare-link" href="/hue/compare">
								{locale === "vi"
									? `So sánh (${shortlist.length}) →`
									: `Compare (${shortlist.length}) →`}
							</Link>
						) : null}
					</section>

					<h3>{copy.legendHeading}</h3>
					{active.categorical ? (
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
						<ul className="hue-atlas-legend">
							{classification.buckets.map((bucket) => (
								<li key={bucket.index}>
									<span
										className="hue-atlas-swatch"
										style={{ background: bucket.color }}
									/>
									<span>
										{bucket.from === null
											? "—"
											: `${atlasNumber(bucket.from, active.decimals, locale)}–${atlasNumber(bucket.to, active.decimals, locale)}`}
									</span>
									<span className="hue-atlas-count">{bucket.count}</span>
								</li>
							))}
						</ul>
					)}

					<ul className="hue-atlas-legend">
						<li>
							<span
								className="hue-atlas-swatch"
								style={{ background: wardMissingColor }}
							/>
							<span>{copy.noFigure}</span>
							<span className="hue-atlas-count">{missingCodes.size}</span>
						</li>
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
						onClick={() => update({ wards: [] })}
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

			<section className="study-section" aria-labelledby="hue-atlas-banks">
				<h2 id="hue-atlas-banks">{copy.bankHeading}</h2>
				<p className="hue-hint">{copy.bankNote}</p>
				<div className="study-table">
					<table>
						<caption>
							{copy.bankHeading} · {active.period[locale]}
						</caption>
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
								<th scope="col">{copy.columnAdd}</th>
							</tr>
						</thead>
						<tbody>
							{ranked.map(({ row, value, rank }) => {
								const gap = row.gaps === null ? null : row.gaps.length;
								return (
									<tr key={row.code}>
										<th scope="row">
											<button
												type="button"
												data-ward={row.code}
												aria-pressed={scope.wards.includes(row.code)}
												onClick={() => selectWard(row.code)}
											>
												{row.name}
											</button>
										</th>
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
														{picked ? copy.columnPicked : copy.columnAdd}
													</button>
												);
											})()}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
				<p className="hue-hint">{copy.dataNote}</p>
			</section>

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

			<section className="study-section" aria-labelledby="hue-atlas-groups">
				<h2 id="hue-atlas-groups">{copy.groupHeading}</h2>
				<p className="hue-hint">{copy.groupHint}</p>
				{groupCoverage ? (
					<div className="study-table">
						<table>
							<caption>
								{copy.groupHeading} · {atlasMetric("poiDensity").period[locale]}
							</caption>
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
			</section>
		</div>
	);
}
