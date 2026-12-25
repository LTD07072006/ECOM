import "../styles/read.css";
import Link from "next/link";
import { googleMapsAttribution } from "../../features/hue/google-maps";
import { hueMapCredits } from "../../features/hue/hue-basemap";
import {
	creditsStrings,
	odblUrl,
	openFreeMapUrl,
	openMapTilesUrl,
} from "../../features/map/map-attribution";
import { getI18n } from "../../lib/i18n/server";
import styles from "./credits.module.css";

const NQ_1675_URL =
	"https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-1675-nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-thanh-pho-hue-nam-2025-119250616195617897.htm";

export const dynamic = "force-dynamic";

export default async function CreditsPage() {
	const { t, uiLocale, locale } = await getI18n();
	const vi = locale === "vi";
	const copy = creditsStrings(uiLocale);
	const sources = hueMapCredits({
		locale,
		engine: "maplibre",
		wemapBasemap: false,
	});
	const datasetSources = sources.filter(
		(source) => source.href !== "https://maplibre.org/",
	);
	const maplibreSources = sources.filter(
		(source) => source.href === "https://maplibre.org/",
	);

	return (
		<main id="main-content" className="read-page" tabIndex={-1}>
			<article className="read-sheet">
				<div className="read-column">
					<p>
						<Link href="/hue" className="btn btn-quiet btn-sm">
							{t("common.returnToMap")}
						</Link>
					</p>
					<h1>{copy.title}</h1>
					<p>
						{vi
							? "Trang này hợp nhất toàn bộ nguồn dữ liệu, bản đồ nền, công cụ dựng bản đồ, định tuyến, hồ sơ nguồn nội bộ và tệp giấy phép sử dụng trong không gian làm việc Huế."
							: "This page consolidates every dataset, basemap provider, mapping engine, routing service, local source note and bundled licence used across the Huế workspace."}
					</p>

					<h2>
						{vi
							? "Dữ liệu & ranh giới hành chính"
							: "Datasets & administrative boundaries"}
					</h2>
					<ul className={styles.sourceList}>
						{datasetSources.map(({ href, label }) => (
							<li key={href}>
								<a href={href}>{label}</a>
							</li>
						))}
						<li>
							<a href="https://www.nso.gov.vn/px-web-2/">
								GSO PX-Web (PL.V02.01, PL.V05.01, PL.V08.01)
							</a>{" "}
							·{" "}
							{vi
								? "chỉ tiêu dân số, doanh nghiệp đăng ký mới và bán lẻ cấp tỉnh năm 2025"
								: "2025 provincial population, new business registrations and retail turnover"}
						</li>
						<li>
							<a href={NQ_1675_URL}>NQ 1675/NQ-UBTVQH15</a> ·{" "}
							{vi
								? "16/06/2025 · sắp xếp 40 đơn vị hành chính cấp xã thành phố Huế (21 phường, 19 xã)"
								: "16/06/2025 · arrangement of 40 commune-level units in Huế City (21 wards, 19 communes)"}
						</li>
						<li>
							<a href="https://hue.gov.vn/">
								{vi
									? "Cổng thông tin điện tử TP. Huế (hue.gov.vn)"
									: "Huế City Portal (hue.gov.vn)"}
							</a>{" "}
							·{" "}
							{vi
								? "số liệu tổng quan niên giám thống kê 2025"
								: "2025 statistical yearbook headline figures"}
						</li>
					</ul>
					<p>
						{copy.osmLicenseBody} <a href={odblUrl}>ODbL 1.0</a>.
					</p>

					<h2>
						{vi
							? "Bản đồ nền, công cụ dựng bản đồ & định tuyến"
							: "Basemaps, engines & routing"}
					</h2>
					<ul className={styles.sourceList}>
						<li>
							<a href="https://docs.wemap.asia/web-sdk">WeMap</a> ·{" "}
							{vi
								? "nền vector tùy chọn qua proxy cùng nguồn khi đơn vị vận hành cấu hình khóa"
								: "optional proxied vector basemap when configured by the operator"}
						</li>
						<li>
							<a href="https://maps.vietmap.vn/">VIETMAP</a> ·{" "}
							{vi
								? "nền bản đồ Việt Nam tùy chọn qua proxy cùng nguồn khi cấu hình khóa"
								: "optional proxied Vietnam basemap when configured by the operator"}
						</li>
						<li>
							<a href={googleMapsAttribution.href}>Google Maps</a> ·{" "}
							{vi
								? "nền tùy chọn trên khung so sánh, chỉ tải khi người đọc bật và đã cấu hình khóa; trang Thực địa dùng liên kết mở ngoài không cần khóa"
								: "opt-in basemap on Compare, loaded only when enabled by the reader with a configured key; Fieldwork uses key-free external deep links"}
						</li>
						<li>
							<a href={openFreeMapUrl}>OpenFreeMap</a> /{" "}
							<a href={openMapTilesUrl}>OpenMapTiles</a> ·{" "}
							{vi
								? "lược đồ và ô vector mở dự phòng dựa trên OpenStreetMap"
								: "open vector tile fallback and schema built from OpenStreetMap"}
						</li>
						<li>
							<a href="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer">
								Esri World Imagery
							</a>{" "}
							·{" "}
							{vi
								? "ảnh vệ tinh nền trên trang Mặt bằng và Thực địa"
								: "satellite raster tiles on Compare and Fieldwork"}
						</li>
						{maplibreSources.map(({ href, label }) => (
							<li key={href}>
								<a href={href}>{label}</a> ·{" "}
								{vi
									? "công cụ dựng bản đồ WebGL mặc định"
									: "default WebGL map renderer"}
							</li>
						))}
						<li>
							<a href="https://leafletjs.com/">Leaflet</a> ·{" "}
							{vi
								? "công cụ bản đồ khảo sát trên trang Thực địa"
								: "fieldwork map engine on Fieldwork"}
						</li>
						<li>
							<a href="https://openlayers.org/">OpenLayers</a> ·{" "}
							{vi
								? "công cụ bản đồ so sánh song song trên trang Mặt bằng"
								: "dual-pane comparison engine on Compare"}
						</li>
						<li>
							<a href="https://proj4js.org/">Proj4js</a> ·{" "}
							{vi
								? "phép chiếu WGS84 sang UTM múi 48N (EPSG:32648)"
								: "WGS84 to UTM Zone 48N (EPSG:32648) coordinate projection"}
						</li>
						<li>
							<a href="https://valhalla.github.io/valhalla/">Valhalla</a> /{" "}
							<a href="https://project-osrm.org/">OSRM</a> ·{" "}
							{vi
								? "dịch vụ định tuyến và vùng tiếp cận theo thời gian; khi chưa cấu hình sẽ dùng ước tính đường thẳng hoặc vùng trắc địa"
								: "routing and isochrone services; falls back to straight-line or geodesic estimates when unconfigured"}
						</li>
					</ul>

					<h2>
						{vi
							? "Hồ sơ nguồn & tệp giấy phép nội bộ"
							: "Local manifests & licence files"}
					</h2>
					<dl className={styles.provenance}>
						<dt>{vi ? "Địa giới" : "Boundaries"}</dt>
						<dd>
							OCHA COD-AB v01 · <span className="tabular-nums">18/02/2026</span>{" "}
							·{" "}
							<a href="https://creativecommons.org/licenses/by/3.0/igo/">
								CC BY 3.0 IGO
							</a>
						</dd>
						<dt>{vi ? "Xử lý dữ liệu" : "Processing notes"}</dt>
						<dd>
							<a href="/hue/OSM.md">
								{vi
									? "Nguồn, cách xử lý và giới hạn (OSM.md)"
									: "Sources, processing and limitations (OSM.md)"}
							</a>{" "}
							·{" "}
							<a href="/hue/local/SOURCES.md">
								{vi
									? "Nền địa phương (local/SOURCES.md)"
									: "Local context layers (local/SOURCES.md)"}
							</a>
						</dd>
						<dt>{vi ? "Giấy phép kèm theo" : "Bundled licences"}</dt>
						<dd>
							<a href="/hue/CDLA-Permissive-2.0.txt">CDLA-Permissive-2.0.txt</a>{" "}
							· <a href="/hue/maplibre-LICENSE.txt">maplibre-LICENSE.txt</a>
						</dd>
						<dt>{vi ? "Ảnh & tư liệu" : "Photos & media"}</dt>
						<dd>
							<a href="/hue/sights/credits.json">
								{vi ? "Điểm đến" : "Sights"}
							</a>{" "}
							·{" "}
							<a href="/hue/media/credits.json">
								{vi ? "Di sản và đời sống" : "Heritage and daily life"}
							</a>{" "}
							·{" "}
							<a href="/hue/business-media/credits.json">
								{vi ? "Cơ sở kinh doanh" : "Businesses"}
							</a>
						</dd>
					</dl>

					<h2>{vi ? "Phạm vi và giới hạn" : "Scope and limitations"}</h2>
					<p className={styles.caveat}>
						{vi
							? "Bộ dữ liệu phân tích gồm 2.935 POI (1.754 có tên) và mẫu 772 điểm kinh doanh (trong đó 38 doanh nghiệp đã xác minh MST đang hoạt động và khớp phường qua VietQR/GDT) cùng 179 bản ghi chỉ để rà soát. Không cộng hai nguồn. Các yếu tố ngập lụt, giao thông trực tiếp, đỗ xe, chỗ trống cho thuê, vùng thời gian đi lại và ranh pháp lý chưa được xác minh đầy đủ. Lớp GIS 191 không được sử dụng do chưa có quyền tái phân phối."
							: "The analysis dataset covers 2,935 POIs (1,754 named) and 772 sample business sites (including 38 VietQR/GDT tax-verified active businesses matching post-2025 wards) plus 179 review-only records. Do not add the two sources together. Flood exposure, live traffic, parking, vacancies, travel-time catchments and legal boundaries remain unverified in full. GIS layer 191 is excluded pending formal redistribution permission."}
					</p>
				</div>
			</article>
		</main>
	);
}
