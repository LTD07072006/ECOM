import "../styles/read.css";
import Link from "next/link";
import { hueMapCredits } from "../../features/hue/hue-basemap";
import { googleMapsAttribution } from "../../features/hue/google-maps";
import { creditsStrings, odblUrl } from "../../features/map/map-attribution";
import { getI18n } from "../../lib/i18n/server";
import styles from "./credits.module.css";

export default async function CreditsPage() {
	const { t, uiLocale, locale } = await getI18n();
	const vi = locale === "vi";
	const copy = creditsStrings(uiLocale);
	const sources = hueMapCredits({
		locale,
		engine: "maplibre",
		wemapBasemap: false,
	});
	return (
		<main id="main-content" className="read-page" tabIndex={-1}>
			<article className="read-sheet">
				<div className="read-column">
					<Link href="/hue" className="btn btn-quiet btn-sm">
						{t("common.returnToMap")}
					</Link>
					<h1>{copy.title}</h1>
					<p>
						{vi
							? "Khi đã cấu hình, bản đồ Huế ưu tiên WeMap. Nếu không tải được, MapLibre hiển thị dữ liệu có sẵn của Huế."
							: "The Huế map uses WeMap when configured. If it cannot load, MapLibre displays the local Huế data."}
					</p>
					<ul>
						<li>
							<a href="https://docs.wemap.asia/web-sdk">WeMap</a> ·{" "}
							{vi ? "nền tùy chọn" : "optional basemap"}
						</li>
						<li>
							<a href={googleMapsAttribution.href}>Google Maps</a> ·{" "}
							{vi
								? "nền tùy chọn thứ hai, chỉ tải khi người đọc bật và khi đơn vị vận hành đã cấu hình khóa"
								: "second optional basemap, loaded only when a reader turns it on and the operator configured a key"}
						</li>
						{sources.map(({ href, label }) => (
							<li key={href}>
								<a href={href}>{label}</a>
							</li>
						))}
					</ul>
					<p>
						{copy.osmLicenseBody} <a href={odblUrl}>ODbL 1.0</a>.
					</p>
					<dl className={styles.provenance}>
						<dt>{vi ? "Địa giới" : "Boundaries"}</dt>
						<dd>
							OCHA COD-AB v01 · 18/02/2026 ·{" "}
							<a href="https://creativecommons.org/licenses/by/3.0/igo/">
								CC BY 3.0 IGO
							</a>
						</dd>
						<dt>{vi ? "Dữ liệu" : "Data"}</dt>
						<dd>
							<a href="/hue/OSM.md">
								{vi
									? "Nguồn, cách xử lý và giới hạn"
									: "Sources, processing and limitations (Vietnamese)"}
							</a>
						</dd>
						<dt>{vi ? "Ảnh" : "Photos"}</dt>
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
				</div>
			</article>
		</main>
	);
}
