import { useI18n } from "../../lib/i18n/provider";
import type { ProvinceDistrictProfile } from "../map/province-districts";

const mapSource = "https://sapnhap.bando.com.vn/";
const localSource =
	"https://caugiay.hanoi.gov.vn/gioi-thieu-chung/gioi-thieu-chung-2805250626170626104.htm";
function airportSource(code: string) {
	return `https://aim.vatm.vn/images/stories/vnaic.vn/SanPhamDichVu/AIPVietNam/AIP/2026-01-22-AIRAC/html/eAIP/VV-AD-2.${code}-en-GB.html`;
}

export function SiteFacts({
	unit,
	loading,
}: {
	unit?: ProvinceDistrictProfile;
	loading: boolean;
}) {
	const { locale, t } = useI18n();
	if (loading) return <p>{t("district.loading")}</p>;
	if (!unit)
		return (
			<p className="muted">
				{locale === "vi"
					? "Chưa xác định được đơn vị cấp xã tại tọa độ này."
					: "No confirmed commune for these coordinates."}
			</p>
		);
	return (
		<details>
			<summary>
				{locale === "vi" ? "Địa bàn tại điểm ghim" : "Area at pin"} ·{" "}
				{unit.name[locale]}
			</summary>
			<p>
				{locale === "vi"
					? "Số liệu của toàn đơn vị cấp xã, không phải của riêng dự án."
					: "Figures cover the entire commune, not the individual project."}
			</p>
			<CommuneFacts item={unit} context={unit} />
		</details>
	);
}

export function CommuneFacts({
	item,
	context,
}: {
	item: ProvinceDistrictProfile;
	context?: ProvinceDistrictProfile;
}) {
	const { t, locale, formatNumber } = useI18n();
	const vi = locale === "vi";
	const ref = context?.reference;
	const stats = context?.demographics;
	const unavailable = vi
		? "Chưa xác minh ở cấp xã"
		: "Unverified at commune level";
	const number = (value: number | null | undefined) =>
		value == null
			? t("district.missing")
			: formatNumber(value, { maximumFractionDigits: 2 });
	const advisory = item.scope === "advisory";
	const role = item.economicRole?.[locale] ?? unavailable;
	const transport = item.realEstateAndUtilities.connections?.[locale];
	return (
		<>
			{advisory && (
				<>
					<dl className="dataset-details">
						<div>
							<dt>{t("district.role")}</dt>
							<dd>{role}</dd>
						</div>
						<div>
							<dt>{t("district.connections")}</dt>
							<dd>{transport ?? t("district.missing")}</dd>
						</div>
					</dl>
					{context ? (
						<p>
							<strong>
								{vi ? "Địa bàn tại điểm ghim" : "Area at pin"} ·{" "}
								{context.name[locale]}
							</strong>
							<br />
							{vi
								? "Số liệu bên dưới thuộc toàn đơn vị cấp xã, không đại diện cho cụm đầu tư."
								: "Figures below cover the entire commune, not the investment cluster."}
						</p>
					) : (
						<p>{t("district.noMembership")}</p>
					)}
				</>
			)}
			{ref && context && stats ? (
				<div data-testid="commune-facts" data-code={context.code}>
					<p className="muted">
						{vi ? "Mã đơn vị" : "Unit code"} {context.code} ·{" "}
						{vi ? "Hồ sơ sắp xếp 2025" : "2025 reorganisation"}
					</p>
					<dl className="dataset-details">
						<div>
							<dt>{t("district.population")}</dt>
							<dd>{number(stats.population)}</dd>
						</div>
						<div>
							<dt>{vi ? "Diện tích tự nhiên" : "Land area"}</dt>
							<dd>
								{ref.areaKm2 > 0 ? <>{number(ref.areaKm2)} km²</> : unavailable}
							</dd>
						</div>
						<div>
							<dt>{t("district.density")}</dt>
							<dd>{number(stats.density)}</dd>
						</div>
						<div>
							<dt>{t("district.role")}</dt>
							<dd>
								{context.economicRole ? (
									<>
										{vi ? "Hoạt động ghi nhận" : "Reported activities"} ·{" "}
										{context.economicRole[locale]}
									</>
								) : (
									unavailable
								)}
							</dd>
						</div>
						<div>
							<dt>{t("district.connections")}</dt>
							<dd>
								{context.realEstateAndUtilities.connections?.[locale] ??
									unavailable}
							</dd>
						</div>
						<div>
							<dt>{t("district.purchasingPower")}</dt>
							<dd>
								{stats.purchasingPower?.[locale] ?? unavailable}
								{ref.demandNote && (
									<p>
										{vi ? "Ghi nhận theo thời điểm" : "Seasonal observation"} ·{" "}
										{ref.demandNote[locale]}
									</p>
								)}
							</dd>
						</div>
						<div>
							<dt>{t("district.urbanization")}</dt>
							<dd>
								{stats.urbanization === null
									? unavailable
									: `${number(stats.urbanization)}% · ${vi ? "ước tính GHSL 2025" : "GHSL 2025 estimate"}`}
							</dd>
						</div>
						<div>
							<dt>{t("district.rent")}</dt>
							<dd>
								{context.realEstateAndUtilities.rent?.[locale] ?? unavailable}
							</dd>
						</div>
					</dl>
					{ref.sources.length > 0 && (
						<details>
							<summary>
								{vi
									? "Nguồn địa phương và cơ sở kinh tế"
									: "Local and business sources"}
							</summary>
							<p>
								{vi
									? "Ngành ghi nhận tại địa bàn không thể hiện tỷ trọng hay ngành chủ lực. Giá của một tài sản không đại diện cho giá thuê bình quân."
									: "Listed activities do not establish sector shares. Individual offers do not measure average rent."}
							</p>
							<ul>
								{ref.sources.map((source) => (
									<li key={source.vi}>
										<a
											href={source.url}
											target="_blank"
											rel="noopener noreferrer"
										>
											{source[locale]}
										</a>
									</li>
								))}
							</ul>
						</details>
					)}
					{stats.urbanization !== null && (
						<details>
							<summary>
								{vi ? "Cách ước tính đô thị hóa" : "Urban share methodology"}
							</summary>
							<p>
								{vi
									? "Tỷ trọng dân số mô hình nằm trong các cụm đô thị, kể cả vùng ven, theo lưới GHSL 2025 của Ủy ban châu Âu. Đây là ước tính theo ranh giới, có thể sai lệch ở xã nhỏ và không phải tỷ lệ chính thức của Việt Nam."
									: "Modelled share of residents in urban clusters including suburban cells, using European Commission GHSL 2025 grids. Small-area estimates may vary and are not official Vietnamese rates."}
							</p>
							<a
								href="https://human-settlement.emergency.copernicus.eu/download.php?ds=pop"
								target="_blank"
								rel="noopener noreferrer"
							>
								GHS-POP 100 m
							</a>{" "}
							·{" "}
							<a
								href="https://human-settlement.emergency.copernicus.eu/download.php?ds=smod"
								target="_blank"
								rel="noopener noreferrer"
							>
								GHS-SMOD 1 km
							</a>
						</details>
					)}
					{context.code === "30823" ? (
						<p>
							<a
								href="https://hondat.kiengiangportal.gov.vn/sites/default/files/OldFiles/812-SNV%20ve%20tai%20lieu%20lay%20y%20kien%20cu%20tri.pdf#page=146"
								target="_blank"
								rel="noopener noreferrer"
							>
								{vi
									? "Dân số và diện tích theo hồ sơ Sở Nội vụ, trang 146, dòng 16. Bản đồ ghi trùng với Hòn Đất."
									: "Population and area from the Department of Home Affairs, page 146, row 16. The map duplicates Hòn Đất’s figures."}
							</a>
						</p>
					) : context.code === "01147" ? (
						<p>
							<a
								href="https://khodulieu.sohoa.tuyenquang.gov.vn/congthongtin/media/dbdda9d629e4a26b3f10f897847c2dd5.pdf#page=38"
								target="_blank"
								rel="noopener noreferrer"
							>
								{vi
									? "Dân số theo đề án sắp xếp, mục 63, trang 38. Bảng tra cứu ghi 802 người, khác với đề án."
									: "Population from the reorganisation proposal, section 63, page 38. The lookup lists 802 people instead."}
							</a>
						</p>
					) : (
						ref.differs &&
						stats.population !== 0 && (
							<p className="muted">
								{vi
									? "Dùng bảng tra cứu. Thuộc tính số liệu của lớp bản đồ khác bảng này."
									: "Lookup figures used. Map feature attributes differ."}
							</p>
						)
					)}
					{stats.population === 0 && (
						<p>
							{vi
								? "Nguồn ghi 0. Không dùng để kết luận về cư trú thực tế."
								: "The source records zero. Actual residency is unconfirmed."}
						</p>
					)}
					<p className="muted">{stats.sourceNote[locale]}</p>
					<p>
						<a href={mapSource} target="_blank" rel="noopener noreferrer">
							{vi
								? "Bản đồ sáp nhập · Bộ Nông nghiệp và Môi trường"
								: "Administrative map · Ministry of Agriculture and Environment"}{" "}
							· {ref.sourceCode}
						</a>
						{context.code === "00166" && (
							<>
								{" "}
								·{" "}
								<a href={localSource} target="_blank" rel="noopener noreferrer">
									{vi ? "UBND phường Cầu Giấy" : "Cầu Giấy ward"}
								</a>
							</>
						)}
					</p>
					{ref.airportName && (
						<details>
							<summary>
								{vi ? "Cách tính khoảng cách" : "Distance method"}
							</summary>
							<p>
								{vi
									? "Từ điểm đại diện trong địa giới đến điểm quy chiếu gần nhất trong 22 sân bay của danh mục AIP. Không phải quãng đường đi xe hoặc cam kết khai thác."
									: "Straight line from a representative point inside the unit to the closest of 22 aerodrome reference points. Road distance and flight availability may differ."}
							</p>
							<a
								href={airportSource(ref.airport)}
								target="_blank"
								rel="noopener noreferrer"
							>
								AIP Việt Nam · {ref.airport} · AD 2.2 · 22/01/2026
							</a>
						</details>
					)}
				</div>
			) : (
				!advisory && <p>{t("district.missing")}</p>
			)}
		</>
	);
}
