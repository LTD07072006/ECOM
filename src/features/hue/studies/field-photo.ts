/**
 * Local photos on the fieldwork sheet. The bytes never leave the device and are
 * never written into the plan: a tab holds them as object URLs and drops them
 * when the page is closed. Nothing here reads, resizes or uploads an image.
 */

/** More frames than this on one stop is a gallery, not a field observation. */
export const fieldPhotoLimit = 3;

/** A phone frame larger than this is not kept in a browser tab. */
export const fieldPhotoMaxBytes = 8 * 1024 * 1024;

export type FieldPhotoFile = { type: string; size: number };

export type FieldPhotoRefusal = "type" | "size" | "limit";

export type FieldPhotoAcceptance =
	| { ok: true }
	| { ok: false; reason: FieldPhotoRefusal };

/**
 * Accepts a frame only when it is an image, is a real size and the stop still
 * has room. The refusal is reported, so the sheet never silently drops a photo.
 */
export function acceptFieldPhoto(
	file: FieldPhotoFile,
	attached: number,
): FieldPhotoAcceptance {
	if (!file.type.startsWith("image/")) return { ok: false, reason: "type" };
	if (
		!Number.isFinite(file.size) ||
		file.size <= 0 ||
		file.size > fieldPhotoMaxBytes
	)
		return { ok: false, reason: "size" };
	if (!Number.isFinite(attached) || attached >= fieldPhotoLimit)
		return { ok: false, reason: "limit" };
	return { ok: true };
}
