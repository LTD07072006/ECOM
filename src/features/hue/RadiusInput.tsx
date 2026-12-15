import { useState } from "react";
import { maxSurveyRadiusKm, minSurveyRadiusKm } from "./survey";

export function RadiusInput({
	id,
	radiusKm,
	onRadius,
}: {
	id: string;
	radiusKm: number;
	onRadius: (value: number) => void;
}) {
	// Keep intermediate keystrokes like 0. local until they form a usable radius.
	const [draft, setDraft] = useState<string | null>(null);
	return (
		<input
			id={id}
			type="number"
			inputMode="decimal"
			min={minSurveyRadiusKm}
			max={maxSurveyRadiusKm}
			step="0.05"
			value={draft ?? (Number.isFinite(radiusKm) ? radiusKm : "")}
			onChange={({ currentTarget }) => {
				const next = currentTarget.valueAsNumber;
				if (next >= minSurveyRadiusKm && next <= maxSurveyRadiusKm) {
					setDraft(null);
					onRadius(next);
				} else setDraft(currentTarget.value);
			}}
			onBlur={() => setDraft(null)}
		/>
	);
}
