"use client";

import type { Locale } from "../../../lib/i18n/locale";
import type { Data } from "../model";
import type { Coordinates } from "../points";
import {
	formatPointDD,
	formatPointDMS,
	pointGeography,
	pointGeographyText,
} from "./point-readout";

/**
 * The selected point of a study screen, printed under the map it belongs to:
 * the pin letter, the published ward and its figures, then the coordinate in
 * decimal degrees and in degrees–minutes–seconds. Display only — no link, no
 * request and no stored value, so a chosen point never leaves the page.
 */
export function StudyPointReadout({
	locale,
	point,
	data,
	pin,
	place,
}: {
	locale: Locale;
	point: Coordinates;
	data: Data;
	/** The pin letter the map draws, when the frame has more than one. */
	pin?: string;
	/** A name the page already knows, e.g. the corridor or the site. */
	place?: string;
}) {
	const geography = pointGeography(data, point);
	return (
		<p className="study-point">
			{pin ? (
				<span className="study-point-pin" aria-hidden="true">
					{pin}
				</span>
			) : null}
			<span className="study-point-geo">
				{place ? `${place} · ` : ""}
				{pointGeographyText(locale, geography)}
			</span>
			<span className="study-point-dd">{formatPointDD(point)}</span>
			<span className="study-point-dms">{formatPointDMS(point)}</span>
		</p>
	);
}
