import { z } from "zod";

export const FIELD_CHECKLIST = [
	{
		id: "container_access",
		group: "Giao thông",
		label:
			"Đường vào cho xe container 40 feet (bề rộng, bán kính quay đầu, tải trọng cầu cống)",
	},
	{
		id: "road_width",
		group: "Giao thông",
		label: "Bề rộng mặt đường tiếp cận (m)",
		measure: "m",
	},
	{
		id: "gate_position",
		group: "Giao thông",
		label: "Vị trí cổng, khả năng ra vào không cản trở giao thông",
	},
	{
		id: "ground_level",
		group: "Nền và ngập",
		label: "Cao độ nền so với mặt đường (m, dương = cao hơn)",
		measure: "m",
	},
	{
		id: "flood_marks",
		group: "Nền và ngập",
		label: "Dấu vết ngập, lời kể người dân, hệ thống thoát nước mặt",
	},
	{
		id: "soil_condition",
		group: "Nền và ngập",
		label: "Hiện trạng nền (đất yếu, ao hồ, đã san lấp)",
	},
	{
		id: "power_line",
		group: "Hạ tầng",
		label: "Đường dây trung thế / trạm biến áp gần nhất",
	},
	{ id: "water_supply", group: "Hạ tầng", label: "Điểm đấu nối cấp nước" },
	{
		id: "wastewater",
		group: "Hạ tầng",
		label: "Điểm đấu nối nước thải / trạm xử lý KCN",
	},
	{ id: "telecom", group: "Hạ tầng", label: "Cáp quang, phủ sóng di động" },
	{
		id: "surroundings",
		group: "Hiện trạng",
		label: "Khu dân cư, công trình nhạy cảm, nguồn ô nhiễm lân cận",
	},
	{
		id: "boundary_markers",
		group: "Hiện trạng",
		label: "Mốc ranh giới, biển quy hoạch, hiện trạng sử dụng đất",
	},
] as const;

export type ChecklistItemId = (typeof FIELD_CHECKLIST)[number]["id"];
const ids = FIELD_CHECKLIST.map((i) => i.id) as [
	ChecklistItemId,
	...ChecklistItemId[],
];

const entrySchema = z.object({
	status: z.enum(["ok", "issue", "na"]).nullable(),
	note: z.string().trim().max(1000).optional(),
	value: z.number().min(-100).max(1000).nullable().optional(),
});
export type ChecklistEntry = z.infer<typeof entrySchema>;
export const checklistSchema = z.partialRecord(z.enum(ids), entrySchema);
export type ChecklistItems = z.infer<typeof checklistSchema>;

export function checklistProgress(items: ChecklistItems) {
	const done = FIELD_CHECKLIST.filter((i) => items[i.id]?.status).length;
	const issues = FIELD_CHECKLIST.filter(
		(i) => items[i.id]?.status === "issue",
	).length;
	return { done, total: FIELD_CHECKLIST.length, issues };
}

/** Sniff JPEG / WebP magic bytes; never trust the client-declared type. */
export function sniffImage(
	bytes: Uint8Array,
): "image/jpeg" | "image/webp" | null {
	if (
		bytes.length > 3 &&
		bytes[0] === 0xff &&
		bytes[1] === 0xd8 &&
		bytes[2] === 0xff
	)
		return "image/jpeg";
	if (
		bytes.length > 12 &&
		String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
		String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
	)
		return "image/webp";
	return null;
}

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
