import { z } from "zod";
import {
	type ImportRowResult,
	parseCsv,
	summarizeImport,
	validateImportRows,
} from "../../../../../../features/candidate-import/parse";
import { requireProjectAccess } from "../../../../../../features/projects/access";
import {
	addCandidates,
	listCandidates,
} from "../../../../../../features/projects/repository";
import { boundedQuery, observeApi } from "../../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../../lib/http";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
	csv: z.string().max(1_000_000),
	commit: z.boolean(),
});

const acceptedHeaders = [
	"name | ten | tên",
	"address | dia_chi | địa chỉ",
	"lat | latitude | vi_do | vĩ độ",
	"lng | lon | longitude | kinh_do | kinh độ",
];

function normalizeHeader(header: string) {
	return header
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.trim()
		.replace(/[\s-]+/g, "_");
}

function hasHeader(headers: string[], names: string[]) {
	const normalized = new Set(headers.map(normalizeHeader));
	return names.some((name) => normalized.has(normalizeHeader(name)));
}

function missingHeaderMessage(headers: string[]) {
	const missing: string[] = [];
	if (!hasHeader(headers, ["name", "ten", "tên"])) missing.push("tên");
	if (
		!hasHeader(headers, ["lat", "latitude", "vi_do", "vĩ độ"]) ||
		!hasHeader(headers, ["lng", "lon", "longitude", "kinh_do", "kinh độ"])
	) {
		missing.push("vĩ độ và kinh độ");
	}
	return `Thiếu cột ${missing.join(" và ")}. Cột được chấp nhận: ${acceptedHeaders.join(
		"; ",
	)}.`;
}

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			if (!boundedQuery(request))
				return error("Invalid query parameters.", 400);
			const { projectId } = await params;
			const parsedProjectId = z.string().uuid().safeParse(projectId);
			if (!parsedProjectId.success) return error("Mã dự án không hợp lệ.", 400);

			const access = await requireProjectAccess(request, projectId, "edit");
			if (!access.ok) return error(access.message, access.status);

			const body = await readBoundedJson(request, 1_100_000);
			if (!body.ok) return error(body.message, body.status);
			const parsedBody = bodySchema.safeParse(body.value);
			if (!parsedBody.success)
				return error("Dữ liệu nhập CSV không hợp lệ.", 400);

			let parsedCsv: ReturnType<typeof parseCsv>;
			try {
				parsedCsv = parseCsv(parsedBody.data.csv);
			} catch {
				return error("Không thể đọc tệp CSV.", 400);
			}
			if (
				!hasHeader(parsedCsv.headers, ["name", "ten", "tên"]) ||
				!hasHeader(parsedCsv.headers, ["lat", "latitude", "vi_do", "vĩ độ"]) ||
				!hasHeader(parsedCsv.headers, [
					"lng",
					"lon",
					"longitude",
					"kinh_do",
					"kinh độ",
				])
			) {
				return error(missingHeaderMessage(parsedCsv.headers), 400);
			}
			const existing = await listCandidates(projectId);
			const results = validateImportRows(
				parsedCsv.rows,
				existing.map((candidate) => ({
					name: candidate.name,
					lat: candidate.lat,
					lng: candidate.lng,
				})),
			);
			const summary = summarizeImport(results);
			if (!parsedBody.data.commit)
				return json({ data: { rows: results, summary } });

			const rowsToInsert = results
				.filter(
					(row): row is Extract<ImportRowResult, { ok: true }> =>
						row.ok && row.duplicateOf === null,
				)
				.map((row) => ({
					name: row.name,
					address: row.address,
					lat: row.lat,
					lng: row.lng,
					source: "csv" as const,
				}));
			const inserted = await addCandidates(
				projectId,
				access.identity.actor,
				rowsToInsert,
			);
			return json(
				{ data: { rows: results, summary, inserted: inserted.length } },
				{ status: 201 },
			);
		},
		true,
	);
}
