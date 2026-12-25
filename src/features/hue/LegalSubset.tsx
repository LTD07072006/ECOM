"use client";

import { useCallback, useMemo } from "react";
import "../../app/styles/hue-legal-subset.css";
import { formatDate, formatNumber, formatPercent } from "../../lib/i18n";
import type { Locale } from "../../lib/i18n/locale";
import { useLocale } from "../../lib/i18n/provider";
import { HUE_ENTERPRISE_DENOMINATORS } from "./hue-ward-context";
import {
	type LegalLicence,
	type LegalSubset as LegalSubsetRows,
	legalAudit,
	legalEntityFields,
	legalImportWorkflow,
	legalSubset,
	legalSubsetCsv,
	noLicence,
	populationProvenance,
	publishedQuality,
} from "./legal-subset";
import type { Data } from "./model";

type Copy = {
	heading: string;
	lede: string;
	statusHeading: string;
	statusEmpty: string;
	statusGranted: (date: string) => string;
	licenceHeading: string;
	workflow: string;
	accessRight: string;
	accessRights: Record<LegalLicence["accessRight"], string>;
	redistribution: string;
	taxPermission: string;
	granted: string;
	notGranted: string;
	source: string;
	none: string;
	qualityHeading: string;
	rows: string;
	coverage: string;
	missingAddress: string;
	duplicates: string;
	duplicateRows: (count: string) => string;
	review: string;
	reviewNote: (count: string) => string;
	verifiedRange: string;
	sources: string;
	excludedHeading: string;
	excluded: Record<keyof LegalSubsetRows["excluded"], string>;
	fieldsHeading: string;
	fieldNote: string;
	taxGated: string;
	wardsHeading: string;
	wardsCaption: (covered: string, total: string, share: string) => string;
	colWard: string;
	colRows: string;
	wardEmpty: string;
	provenanceHeading: string;
	provenanceNote: string;
	yearbook: string;
	arrangement: string;
	people: string;
	area: string;
	density: string;
	noConversion: string;
	limitsHeading: string;
	limits: readonly string[];
	exportCsv: string;
	exportHint: string;
	tableCaption: (count: string) => string;
	colCompany: string;
	colTax: string;
	colIndustry: string;
	colAddress: string;
	colCoordinates: string;
	colAccuracy: string;
	colVerified: string;
	empty: string;
};

const copy: Record<Locale, Copy> = {
	vi: {
		heading: "Tập con pháp lý đã xác minh",
		lede: "Một tập riêng, không phải lớp thứ bảy: chỉ những dòng chạy qua đúng một quy trình nhập đã kiểm và có quyền tái phân phối bằng văn bản mới được đứng ở đây. Điểm OSM và Overture ở các lớp khác là địa điểm, không phải pháp nhân; chúng không được dùng để lấp chỗ trống của tập này.",
		statusHeading: "Trạng thái quyền",
		statusEmpty:
			"Chưa có văn bản cho phép tái phân phối lớp 191 của GIS Huế, nên tập này để trống. Không suy ra, không cào dữ liệu, không thay bằng nguồn khác.",
		statusGranted: (date) => `Đã có văn bản cho phép, ghi ngày ${date}.`,
		licenceHeading: "Giấy phép và quy trình nhập",
		workflow: "Quy trình nhập đã kiểm",
		accessRight: "Quyền truy cập nguồn",
		accessRights: {
			public: "công khai",
			internal: "nội bộ",
			restricted: "hạn chế",
		},
		redistribution: "Quyền tái phân phối",
		taxPermission: "Mã số thuế",
		granted: "có",
		notGranted: "chưa có",
		source: "Nguồn",
		none: "—",
		qualityHeading: "Kiểm tra chất lượng",
		rows: "Dòng đã xác minh",
		coverage: "Phường, xã có ít nhất một dòng",
		missingAddress: "Thiếu địa chỉ",
		duplicates: "Nhóm trùng tọa độ",
		duplicateRows: (count) => `${count} dòng cùng tọa độ`,
		review: "Dòng nguồn chờ rà soát",
		reviewNote: (count) =>
			`${count} dòng nguồn bị đánh dấu rà soát, không vào tập này. Dòng đang rà soát trong tập phải bằng 0.`,
		verifiedRange: "Khoảng ngày xác minh",
		sources: "Nguồn trong tập",
		excludedHeading: "Vì sao một dòng bị loại",
		excluded: {
			licence: "Không có quyền tái phân phối",
			workflow: "Sai hoặc thiếu quy trình nhập",
			fields: "Thiếu hoặc sai trường bắt buộc",
			unverified: "Chưa xác minh",
			undated: "Không có ngày xác minh hợp lệ",
			nogeometry: "Không có tọa độ điểm",
		},
		fieldsHeading: "Trường được phép công bố",
		fieldNote:
			"Mỗi dòng chỉ công bố các trường dưới đây; thiếu trường nào thì để trống, không suy ra, không điền từ nguồn khác.",
		taxGated:
			"Mã số thuế chỉ xuất hiện khi văn bản cho phép; hiện không có nên cột này không được ghi.",
		wardsHeading: "Độ phủ theo phường, xã",
		wardsCaption: (covered, total, share) =>
			`${covered}/${total} đơn vị có ít nhất một dòng đã xác minh (${share})`,
		colWard: "Phường, xã",
		colRows: "Dòng",
		wardEmpty: "chưa có",
		provenanceHeading: "Nguồn gốc số dân",
		provenanceNote:
			"Hai con số dân khác khái niệm. Không cộng, không chia, không quy đổi con này thành con kia, và không dùng con số cấp thành phố cho một phường hay một mặt bằng.",
		yearbook: "Niên giám thống kê 2025",
		arrangement: "Quy mô dân số hồ sơ sắp xếp 2025",
		people: "người",
		area: "km²",
		density: "người/km²",
		noConversion: "Không quy đổi giữa hai nguồn",
		limitsHeading: "Hạn chế của nguồn độc lập",
		limits: [
			"Điểm OSM và Overture Places là địa điểm, không phải chủ thể kinh doanh: không có mã đăng ký, mã số thuế hay loại hình pháp lý.",
			"Lớp 191 của GIS Huế có mã doanh nghiệp và loại hình, nhưng trang lớp không nêu bản quyền, không nằm trong danh mục dữ liệu mở, và Nghị định 194/2025/NĐ-CP Điều 26 chỉ cho khai thác dữ liệu mở khi có Công bố mở.",
			"Chưa đối chiếu thực địa: ngay cả khi có quyền, một dòng đã xác minh vẫn chỉ là bản ghi nguồn tại ngày ghi, không phải chứng nhận đang hoạt động.",
			"Mã số thuế và mã doanh nghiệp có thể nhận dạng hộ kinh doanh cá thể; chỉ công bố khi văn bản nêu rõ và cấm tái nhận dạng.",
			"Số doanh nghiệp đăng ký mới 2025 của Cục Thống kê (1.042) đếm lượt đăng ký trong năm, không phải tồn kho doanh nghiệp đang hoạt động.",
		],
		exportCsv: "Xuất CSV tập đã xác minh",
		exportHint:
			"Chỉ ghi các trường được phép; tập trống thì tệp chỉ có dòng tiêu đề.",
		tableCaption: (count) => `${count} dòng đã xác minh`,
		colCompany: "Doanh nghiệp",
		colTax: "Mã số thuế",
		colIndustry: "Ngành",
		colAddress: "Địa chỉ",
		colCoordinates: "Tọa độ (Lat, Lng)",
		colAccuracy: "Sai số",
		colVerified: "Xác minh",
		empty: "Chưa có dòng nào đã xác minh — tập này để trống có chủ đích.",
	},
	en: {
		heading: "Verified legal subset",
		lede: "A separate subset, not a seventh layer: only rows written by the one validated import workflow, under a written redistribution right, stand here. OSM and Overture points in the other layers are locations, not legal entities, and are never used to fill this subset's gaps.",
		statusHeading: "Rights status",
		statusEmpty:
			"No written redistribution right for GIS Huế layer 191 was found, so this subset is empty. Nothing is inferred, scraped or substituted from another source.",
		statusGranted: (date) => `Written grant on file, dated ${date}.`,
		licenceHeading: "Licence and import workflow",
		workflow: "Validated import workflow",
		accessRight: "Source access right",
		accessRights: {
			public: "public",
			internal: "internal",
			restricted: "restricted",
		},
		redistribution: "Redistribution right",
		taxPermission: "Tax code",
		granted: "granted",
		notGranted: "not granted",
		source: "Source",
		none: "—",
		qualityHeading: "Quality check",
		rows: "Verified rows",
		coverage: "Wards with at least one row",
		missingAddress: "Missing address",
		duplicates: "Duplicate coordinate groups",
		duplicateRows: (count) => `${count} rows share a coordinate`,
		review: "Source rows awaiting review",
		reviewNote: (count) =>
			`${count} source rows are flagged for review and stay out. Rows under review inside the subset must stay 0.`,
		verifiedRange: "Verified date range",
		sources: "Sources in the subset",
		excludedHeading: "Why a row was left out",
		excluded: {
			licence: "No redistribution right",
			workflow: "Wrong or missing import workflow",
			fields: "Missing or invalid required fields",
			unverified: "Not verified",
			undated: "No valid verified date",
			nogeometry: "No point coordinate",
		},
		fieldsHeading: "Fields this licence publishes",
		fieldNote:
			"A row publishes only the fields below; a gap stays empty rather than being inferred or pulled from another source.",
		taxGated:
			"The tax code appears only when a written grant permits it; none exists, so that column is never written.",
		wardsHeading: "Coverage by ward, commune",
		wardsCaption: (covered, total, share) =>
			`${covered}/${total} units hold at least one verified row (${share})`,
		colWard: "Ward, commune",
		colRows: "Rows",
		wardEmpty: "none yet",
		provenanceHeading: "Population provenance",
		provenanceNote:
			"Two population figures, two different concepts. Never added, divided or converted into each other, and never read as a ward or a site figure.",
		yearbook: "2025 statistical yearbook",
		arrangement: "2025 arrangement population scale",
		people: "people",
		area: "km²",
		density: "people/km²",
		noConversion: "No conversion between the two sources",
		limitsHeading: "Independent source limitations",
		limits: [
			"OSM and Overture Places points are locations, not business entities: no registration code, tax code or legal form.",
			"GIS Huế layer 191 carries an enterprise code and a legal form, but its page declares no copyright, it is in no open-data listing, and Nghị định 194/2025/NĐ-CP art. 26 allows reuse only under an open publication.",
			"No fieldwork comparison: even with a grant, a verified row is a source record as of its date, never a certificate that the business still operates.",
			"Tax and enterprise codes can re-identify a sole proprietorship; they are published only when the grant says so and forbids re-identification.",
			"The statistics office's 1,042 new enterprise registrations for 2025 count registrations in the year, not the stock of operating businesses.",
		],
		exportCsv: "Export the verified subset as CSV",
		exportHint:
			"Writes only the permitted fields; an empty subset writes the header row alone.",
		tableCaption: (count) => `${count} verified rows`,
		colCompany: "Company",
		colTax: "Tax code",
		colIndustry: "Industry",
		colAddress: "Address",
		colCoordinates: "Coordinates (Lat, Lng)",
		colAccuracy: "Accuracy",
		colVerified: "Verified",
		empty: "No verified row yet — this subset is empty on purpose.",
	},
} as const;

/** A gated field is named but never written: the contract still says it exists. */
const gatedFields = new Set(["taxCode"]);

function coordinatesLabel(row: { lat: number; lon: number }): string {
	return `${row.lat}, ${row.lon}`;
}

export function LegalSubset({
	data,
	licence = noLicence,
}: {
	data: Data;
	licence?: LegalLicence;
}) {
	const locale = useLocale();
	const text = copy[locale === "vi" ? "vi" : "en"];
	const number = useCallback(
		(value: number) => formatNumber(locale, value),
		[locale],
	);
	const subset = useMemo(() => legalSubset(data, licence), [data, licence]);
	const audit = useMemo(() => legalAudit(subset, data), [subset, data]);
	const quality = useMemo(() => publishedQuality(data), [data]);
	const vi = locale === "vi";
	const columns = vi
		? [
				"POI",
				"Cơ sở mẫu",
				"POI thiếu địa chỉ",
				"Cơ sở thiếu địa chỉ",
				"POI trùng vị trí",
				"Cơ sở trùng vị trí",
				"Chờ rà soát",
			]
		: [
				"POIs",
				"Sample sites",
				"POIs without address",
				"Sites without address",
				"Repeat POI pins",
				"Repeat site pins",
				"In review",
			];
	const taxPermitted = licence.taxPermitted;
	const coverage = audit.wardsTotal
		? formatPercent(locale, audit.wardsCovered / audit.wardsTotal)
		: text.none;
	const dateLabel = useCallback(
		(value: string) => formatDate(locale, new Date(`${value}T00:00:00Z`)),
		[locale],
	);

	const exportCsv = useCallback(() => {
		const url = URL.createObjectURL(
			new Blob([legalSubsetCsv(subset, { taxPermitted })], {
				type: "text/csv;charset=utf-8",
			}),
		);
		const link = document.createElement("a");
		link.href = url;
		link.download = "hue-legal-verified.csv";
		link.click();
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	}, [subset, taxPermitted]);

	return (
		<details className="hue-legal">
			<summary>
				{vi
					? "Chất lượng dữ liệu và pháp nhân đã xác minh"
					: "Data quality and verified legal entities"}
			</summary>
			{quality ? (
				<>
					<p>
						© OpenStreetMap contributors · ODbL 1.0 · 2026-12-03 / Overture Maps
						Foundation · CDLA Permissive 2.0 · 2026-11-18
					</p>
					<p>
						{vi
							? "Toàn thành phố, không theo bộ lọc. Đếm bản ghi sau cùng vị trí trong từng lớp (5 chữ số thập phân), không tự gộp."
							: "Citywide, before filters. Repeat pins count subsequent records per layer (5 decimal places), without merging."}
					</p>
					<div className="hue-legal-scroll">
						<table className="hue-legal-wards">
							<caption>
								{vi ? "Số phường/xã có dữ liệu" : "Wards with records"}: POI{" "}
								{quality.rows.filter((r) => r.values[0] > 0).length}/
								{quality.rows.length} · {columns[1]}{" "}
								{quality.rows.filter((r) => r.values[1] > 0).length}/
								{quality.rows.length}
							</caption>
							<thead>
								<tr>
									<th scope="col">{text.colWard}</th>
									{columns.map((label) => (
										<th key={label} scope="col">
											{label}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{[
									{
										code: "total",
										name: vi ? "Tổng" : "Total",
										values: quality.total,
									},
									...quality.rows,
								].map((row) => (
									<tr key={row.code}>
										<th scope="row">{row.name}</th>
										{row.values.map((value, i) => (
											<td key={columns[i]}>{number(value)}</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<a
						download="hue-quality.csv"
						href={`data:text/csv;charset=utf-8,${encodeURIComponent(quality.csv)}`}
					>
						{vi ? "Tải bảng chất lượng CSV" : "Download quality CSV"}
					</a>
				</>
			) : (
				<p>
					{vi ? "Chưa đủ lớp để đối chiếu." : "Not all layers are available."}
				</p>
			)}
			<section aria-labelledby="hue-legal-denominators-heading">
				<h3 id="hue-legal-denominators-heading">
					{vi
						? "Mẫu số độ phủ doanh nghiệp toàn thành phố"
						: "Citywide enterprise coverage denominators"}
				</h3>
				<div className="hue-legal-scroll">
					<table className="hue-legal-wards">
						<caption>
							{vi
								? "So sánh lớp mẫu đã công bố với các mẫu số hành chính (không gộp, không suy diễn)."
								: "Comparison of published sample points against administrative denominators (not merged or extrapolated)."}
						</caption>
						<thead>
							<tr>
								<th scope="col">
									{vi ? "Nguồn / mẫu số" : "Source / denominator"}
								</th>
								<th scope="col">{vi ? "Quy mô" : "Count"}</th>
								<th scope="col">{vi ? "Ghi chú" : "Notes"}</th>
							</tr>
						</thead>
						<tbody>
							<tr key="sample-total">
								<th scope="row">
									{vi ? "Cơ sở mẫu đang hiển thị" : "Published sample sites"}
								</th>
								<td>{number(HUE_ENTERPRISE_DENOMINATORS.samplePointsTotal)}</td>
								<td>
									{vi
										? `${number(HUE_ENTERPRISE_DENOMINATORS.sampleOverture)} Overture + ${number(HUE_ENTERPRISE_DENOMINATORS.sampleOsm)} OSM (${number(HUE_ENTERPRISE_DENOMINATORS.verifiedBusinessCount)} xác minh VietQR) · loại ${number(HUE_ENTERPRISE_DENOMINATORS.reviewExcluded)} dòng chờ rà soát (tổng thô ${number(HUE_ENTERPRISE_DENOMINATORS.rawFeatureTotal)})`
										: `${number(HUE_ENTERPRISE_DENOMINATORS.sampleOverture)} Overture + ${number(HUE_ENTERPRISE_DENOMINATORS.sampleOsm)} OSM (${number(HUE_ENTERPRISE_DENOMINATORS.verifiedBusinessCount)} VietQR-verified) · ${number(HUE_ENTERPRISE_DENOMINATORS.reviewExcluded)} review excluded (${number(HUE_ENTERPRISE_DENOMINATORS.rawFeatureTotal)} raw)`}
								</td>
							</tr>
							<tr key="active-enterprises">
								<th scope="row">
									{vi
										? `Doanh nghiệp đang hoạt động (${HUE_ENTERPRISE_DENOMINATORS.activeEnterprisesYear}, ước tính)`
										: `Active enterprises (${HUE_ENTERPRISE_DENOMINATORS.activeEnterprisesYear}, approx.)`}
								</th>
								<td>
									~{number(HUE_ENTERPRISE_DENOMINATORS.activeEnterprisesApprox)}
								</td>
								<td>
									{vi
										? `Mẫu số quy mô doanh nghiệp cấp thành phố năm ${HUE_ENTERPRISE_DENOMINATORS.activeEnterprisesYear} (cuối 2025: ~${HUE_ENTERPRISE_DENOMINATORS.activeEnterprises2025Range})`
										: `Citywide active enterprise denominator in ${HUE_ENTERPRISE_DENOMINATORS.activeEnterprisesYear} (late 2025: ~${HUE_ENTERPRISE_DENOMINATORS.activeEnterprises2025Range})`}
								</td>
							</tr>
							<tr key="individual-establishments-2021">
								<th scope="row">
									{vi
										? "Cơ sở SXKD cá thể phi NLTS (TĐTKT 2021)"
										: "Non-agro-forestry-fishery individual establishments (2021 Census)"}
								</th>
								<td>
									{number(
										HUE_ENTERPRISE_DENOMINATORS.individualEstablishments2021,
									)}
								</td>
								<td>
									{vi
										? "Tổng điều tra Kinh tế 2021 (NSO) — khác khái niệm hộ kinh doanh do cơ quan thuế quản lý"
										: "NSO 2021 Economic Census — distinct from households directly under tax administration"}
								</td>
							</tr>
							<tr key="tax-managed-households">
								<th scope="row">
									{vi
										? "Hộ kinh doanh cơ quan thuế quản lý"
										: "Tax-managed business households"}
								</th>
								<td>
									&gt;
									{number(HUE_ENTERPRISE_DENOMINATORS.taxManagedHouseholdsMin)}
								</td>
								<td>
									{vi
										? "Hộ kinh doanh do cơ quan thuế quản lý trực tiếp (Nhân Dân)"
										: "Individual business households directly managed by tax authorities (Nhân Dân)"}
								</td>
							</tr>
							<tr key="gis-hue-191">
								<th scope="row">
									{vi ? "GIS Huế Lớp 191" : "GIS Huế Layer 191"}
								</th>
								<td>
									{number(HUE_ENTERPRISE_DENOMINATORS.gisHueLayer191Rows)}
								</td>
								<td>
									{
										HUE_ENTERPRISE_DENOMINATORS.gisHueLayer191Status[
											vi ? "vi" : "en"
										]
									}
								</td>
							</tr>
						</tbody>
					</table>
				</div>
				<p className="hue-hint">
					{
						HUE_ENTERPRISE_DENOMINATORS.boundaryAreaDriftCaveat.note[
							vi ? "vi" : "en"
						]
					}
				</p>
				<p className="hue-hint">
					{HUE_ENTERPRISE_DENOMINATORS.sources.map((src, index) => (
						<span key={src.url}>
							{index > 0 ? " · " : ""}
							<a href={src.url} rel="noreferrer" target="_blank">
								{src.label}
							</a>
						</span>
					))}
				</p>
			</section>
			<details>
				<summary>{text.heading}</summary>
				<div className="hue-legal-head">
					<h2 id="hue-legal-heading">{text.heading}</h2>
					<p className="hue-hint">{text.lede}</p>
				</div>

				<p
					className="hue-legal-status"
					role="status"
					data-empty={audit.rows === 0}
				>
					{licence.redistribution && licence.grantedOn
						? text.statusGranted(dateLabel(licence.grantedOn))
						: text.statusEmpty}
				</p>

				<div className="hue-legal-split">
					<section aria-labelledby="hue-legal-licence-heading">
						<h3 id="hue-legal-licence-heading">{text.licenceHeading}</h3>
						<dl className="hue-legal-facts">
							<div>
								<dt>{text.workflow}</dt>
								<dd>
									<code>{legalImportWorkflow}</code>
								</dd>
							</div>
							<div>
								<dt>{text.accessRight}</dt>
								<dd>{text.accessRights[licence.accessRight]}</dd>
							</div>
							<div>
								<dt>{text.redistribution}</dt>
								<dd>
									{licence.redistribution ? text.granted : text.notGranted}
								</dd>
							</div>
							<div>
								<dt>{text.taxPermission}</dt>
								<dd>{licence.taxPermitted ? text.granted : text.notGranted}</dd>
							</div>
							<div>
								<dt>{text.source}</dt>
								<dd>
									{licence.sourceUrl ? (
										<a href={licence.sourceUrl}>{licence.sourceUrl}</a>
									) : (
										text.none
									)}
								</dd>
							</div>
						</dl>
					</section>

					<section aria-labelledby="hue-legal-quality-heading">
						<h3 id="hue-legal-quality-heading">{text.qualityHeading}</h3>
						<dl className="hue-legal-facts">
							<div>
								<dt>{text.rows}</dt>
								<dd>{number(audit.rows)}</dd>
							</div>
							<div>
								<dt>{text.coverage}</dt>
								<dd>
									{text.wardsCaption(
										number(audit.wardsCovered),
										number(audit.wardsTotal),
										coverage,
									)}
								</dd>
							</div>
							<div>
								<dt>{text.missingAddress}</dt>
								<dd>{number(audit.missingAddress)}</dd>
							</div>
							<div>
								<dt>{text.duplicates}</dt>
								<dd>
									{number(audit.duplicateGroups)}
									{audit.duplicateRows > 0
										? ` · ${text.duplicateRows(number(audit.duplicateRows))}`
										: ""}
								</dd>
							</div>
							<div>
								<dt>{text.review}</dt>
								<dd>
									{number(audit.reviewCandidates)}
									<span className="hue-legal-hint">
										{text.reviewNote(number(audit.reviewCandidates))}
									</span>
								</dd>
							</div>
							<div>
								<dt>{text.verifiedRange}</dt>
								<dd>
									{audit.verifiedFrom && audit.verifiedTo
										? `${dateLabel(audit.verifiedFrom)} – ${dateLabel(audit.verifiedTo)}`
										: text.none}
								</dd>
							</div>
							<div>
								<dt>{text.sources}</dt>
								<dd>{audit.sources.join(", ") || text.none}</dd>
							</div>
						</dl>
					</section>
				</div>

				<div className="hue-legal-split">
					<section aria-labelledby="hue-legal-excluded-heading">
						<h3 id="hue-legal-excluded-heading">{text.excludedHeading}</h3>
						<ul className="hue-legal-excluded">
							{(
								Object.keys(subset.excluded) as Array<
									keyof LegalSubsetRows["excluded"]
								>
							).map((reason) => (
								<li key={reason}>
									<span>{text.excluded[reason]}</span>
									<span>{number(subset.excluded[reason])}</span>
								</li>
							))}
						</ul>
					</section>

					<section aria-labelledby="hue-legal-fields-heading">
						<h3 id="hue-legal-fields-heading">{text.fieldsHeading}</h3>
						<p className="hue-hint">{text.fieldNote}</p>
						<ul className="hue-legal-fields">
							{legalEntityFields.map((field) => (
								<li key={field} data-gated={gatedFields.has(field)}>
									<code>{field}</code>
									{gatedFields.has(field) ? (
										<span className="hue-legal-hint">
											{licence.taxPermitted ? text.granted : text.notGranted}
										</span>
									) : null}
								</li>
							))}
						</ul>
						<p className="hue-hint">{text.taxGated}</p>
					</section>
				</div>

				<section aria-labelledby="hue-legal-wards-heading">
					<h3 id="hue-legal-wards-heading">{text.wardsHeading}</h3>
					<div className="hue-legal-scroll">
						<table className="hue-legal-wards">
							<caption>
								{text.wardsCaption(
									number(audit.wardsCovered),
									number(audit.wardsTotal),
									coverage,
								)}
							</caption>
							<thead>
								<tr>
									<th scope="col">{text.colWard}</th>
									<th scope="col">{text.colRows}</th>
								</tr>
							</thead>
							<tbody>
								{audit.wards.map((ward) => (
									<tr key={ward.code} data-empty={ward.rows === 0}>
										<th scope="row">
											{ward.name} <code>{ward.code}</code>
										</th>
										<td>
											{ward.rows > 0 ? number(ward.rows) : text.wardEmpty}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</section>

				<section aria-labelledby="hue-legal-rows-heading">
					<div className="hue-legal-rows-head">
						<h3 id="hue-legal-rows-heading">{text.qualityHeading}</h3>
						<button
							type="button"
							className="hue-legal-csv"
							onClick={exportCsv}
							disabled={subset.rows.length === 0}
						>
							{text.exportCsv} · {number(subset.rows.length)}
						</button>
					</div>
					<p className="hue-hint">{text.exportHint}</p>
					<div className="hue-legal-scroll">
						<table className="hue-legal-rows">
							<caption>{text.tableCaption(number(subset.rows.length))}</caption>
							<thead>
								<tr>
									<th scope="col">{text.colCompany}</th>
									{taxPermitted ? <th scope="col">{text.colTax}</th> : null}
									<th scope="col">{text.colIndustry}</th>
									<th scope="col">{text.colAddress}</th>
									<th scope="col">{text.colCoordinates}</th>
									<th scope="col">{text.colAccuracy}</th>
									<th scope="col">{text.colVerified}</th>
								</tr>
							</thead>
							<tbody>
								{subset.rows.length === 0 ? (
									<tr>
										<td colSpan={taxPermitted ? 7 : 6}>{text.empty}</td>
									</tr>
								) : (
									subset.rows.map((row) => (
										<tr key={row.id}>
											<th scope="row">{row.name || row.id}</th>
											{taxPermitted ? (
												<td>{row.taxCode ?? text.none}</td>
											) : null}
											<td>{row.industry || text.none}</td>
											<td>{row.address || text.none}</td>
											<td>{coordinatesLabel(row)}</td>
											<td>
												{row.accuracyM === null
													? text.none
													: `${number(row.accuracyM)} m`}
											</td>
											<td>{dateLabel(row.verifiedDate)}</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</div>
				</section>

				<section aria-labelledby="hue-legal-population-heading">
					<h3 id="hue-legal-population-heading">{text.provenanceHeading}</h3>
					<p className="hue-hint">{text.provenanceNote}</p>
					<dl className="hue-legal-facts">
						<div>
							<dt>{text.yearbook}</dt>
							<dd>
								{number(populationProvenance.yearbook.people)} {text.people} ·{" "}
								{number(populationProvenance.yearbook.areaKm2)} {text.area} ·{" "}
								{number(populationProvenance.yearbook.density)} {text.density}
								<span className="hue-legal-hint">
									{populationProvenance.yearbook.source}
								</span>
							</dd>
						</div>
						<div>
							<dt>{text.arrangement}</dt>
							<dd>
								{number(populationProvenance.arrangement.people)} {text.people}{" "}
								· {number(populationProvenance.arrangement.areaKm2)} {text.area}
								<span className="hue-legal-hint">
									{populationProvenance.arrangement.source}
								</span>
							</dd>
						</div>
						<div>
							<dt>{text.noConversion}</dt>
							<dd>{text.provenanceNote}</dd>
						</div>
					</dl>
				</section>

				<section aria-labelledby="hue-legal-limits-heading">
					<h3 id="hue-legal-limits-heading">{text.limitsHeading}</h3>
					<ul className="hue-legal-limits">
						{text.limits.map((limit) => (
							<li key={limit}>{limit}</li>
						))}
					</ul>
				</section>
			</details>
		</details>
	);
}
