"use client";

/**
 * The small "Chỉ đường" panel for one Huế destination. It asks for a starting
 * point (a published preset, or the point the visitor picked on the map after
 * ticking the consent box), calls `POST /api/hue/route` and hands the line back
 * to the parent, which draws it on the WeMap instance. Teardown, a second
 * request and a destination change all abort the request in flight.
 *
 * FIX-06: opening the panel asks for the route on the published default preset
 * straight away. A point the visitor picked is never sent unprompted.
 *
 * The browser position is never read: without a selected point the default is
 * the published Cầu Trường Tiền preset.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "../../app/styles/hue-directions.css";
import {
	createHueRouteClient,
	formatHueRouteSummary,
	type HueDirectionsProps,
	type HueRoute,
	type HueRouteBody,
	hueRouteDistanceKm,
	hueRouteExternalUrl,
	hueRouteMaxOriginKm,
	hueRouteOpenBody,
	hueRoutePresets,
} from "./hue-routing";

export type { HueDirectionsProps };

const copy = {
	vi: {
		title: "Chỉ đường",
		origin: "Điểm xuất phát",
		picked: "Điểm bạn đã chọn trên bản đồ",
		pick: "Chấm một điểm trên bản đồ",
		consent: "Đồng ý gửi điểm tôi đã chọn tới máy chủ để tính tuyến đường.",
		consentHint:
			"Chỉ điểm này được gửi. Trình duyệt không đọc vị trí hiện tại của bạn.",
		submit: "Chỉ đường",
		retry: "Thử lại",
		loading: "Đang tính tuyến đường…",
		clear: "Xoá tuyến",
		external: "Mở bản đồ ngoài",
		live: "Tuyến đường thực tế từ WeMap Routing, chỉ để tham khảo.",
		estimate:
			"Ước lượng theo đường chim bay (nét đứt) — không phải tuyến đường thực tế.",
		error:
			"Không tính được tuyến đường. Thử lại, hoặc mở bản đồ ngoài để xem chỉ dẫn.",
		close: "Đóng bảng chỉ đường",
		unavailable: "Chưa có tuyến đường.",
	},
	en: {
		title: "Directions",
		origin: "Starting point",
		picked: "The point you picked on the map",
		pick: "Pick a point on the map",
		consent:
			"Agree to send the point I picked to the server so the route can be calculated.",
		consentHint:
			"Only that point is sent. The browser never reads your current position.",
		submit: "Get directions",
		retry: "Try again",
		loading: "Calculating the route…",
		clear: "Clear route",
		external: "Open in external map",
		live: "A live WeMap Routing route, for orientation only.",
		estimate: "Straight-line estimate (dashed) — not an actual street route.",
		error:
			"No route could be calculated. Try again, or open an external map for directions.",
		close: "Close the directions panel",
		unavailable: "No route yet.",
	},
} as const;

type Status = "idle" | "loading" | "ready" | "error";

export function HueDirections({
	destination,
	locale,
	pickedOrigin,
	onPickOrigin,
	onRoute,
	onClose,
}: HueDirectionsProps) {
	const text = copy[locale];
	const client = useMemo(() => createHueRouteClient(), []);
	const [originId, setOriginId] = useState(hueRoutePresets[0]?.id ?? "");
	const [consent, setConsent] = useState(false);
	const [status, setStatus] = useState<Status>("idle");
	const [route, setRoute] = useState<HueRoute | null>(null);
	// Parents re-create the callback freely; only its latest value is called.
	const onRouteRef = useRef(onRoute);
	onRouteRef.current = onRoute;

	const useCustom =
		consent && pickedOrigin !== undefined && pickedOrigin !== null;
	const tooFar =
		useCustom &&
		hueRouteDistanceKm(pickedOrigin, destination.coordinates) >
			hueRouteMaxOriginKm;
	const groupName = `hue-directions-origin-${destination.id.replace(/[^\w-]/g, "")}`;

	const release = useCallback(() => {
		client.clear();
		setStatus("idle");
		setRoute(null);
		onRouteRef.current(null);
	}, [client]);

	// Leaving the panel ends the request; a parent that swaps the destination
	// remounts this component with `key={destination.id}` (see props).
	useEffect(
		() => () => {
			client.clear();
		},
		[client],
	);

	/** One request: the panel's own state follows whatever the client returns. */
	const run = useCallback(
		async (body: HueRouteBody) => {
			setStatus("loading");
			setRoute(null);
			onRouteRef.current(null);
			const result = await client.run(body);
			if (result.status === "aborted") return;
			if (result.status === "error") {
				setStatus("error");
				return;
			}
			setRoute(result.route);
			setStatus("ready");
			onRouteRef.current(result.route);
		},
		[client],
	);

	const submit = () => {
		const body: HueRouteBody = {
			destinationId: destination.id,
		};
		if (useCustom && pickedOrigin) body.origin = pickedOrigin;
		else body.originId = originId;
		return run(body);
	};

	// FIX-06: opening the panel on the published default asks for the real route
	// at once, so the reader never has to press a button to move off the
	// straight-line estimate. Only a published preset leaves unprompted: a point
	// the visitor picked stays on the device until they tick consent and press.
	const asked = useRef(false);
	useEffect(() => {
		if (asked.current) return;
		asked.current = true;
		if (useCustom) return;
		const body = hueRouteOpenBody(destination.id);
		if (!body) return;
		void run(body);
	}, [destination.id, run, useCustom]);

	const chooseOrigin = (value: string) => {
		setOriginId(value);
		if (status !== "idle" || route) release();
	};

	return (
		<form
			className="hue-directions"
			aria-label={text.title}
			onSubmit={(event) => {
				event.preventDefault();
				if (status === "loading" || tooFar) return;
				void submit();
			}}
		>
			<header className="hue-directions-head">
				<h3>{text.title}</h3>
				{onClose ? (
					<button
						type="button"
						className="hue-directions-close"
						aria-label={text.close}
						onClick={onClose}
					>
						×
					</button>
				) : null}
			</header>

			<fieldset className="hue-directions-origin">
				<legend>{text.origin}</legend>
				{hueRoutePresets.map((preset) => (
					<label key={preset.id}>
						<input
							type="radio"
							name={groupName}
							value={preset.id}
							checked={!useCustom && originId === preset.id}
							onChange={() => chooseOrigin(preset.id)}
						/>
						<span>{preset.name[locale]}</span>
					</label>
				))}
				{pickedOrigin ? (
					<>
						<label className="hue-directions-consent">
							<input
								type="checkbox"
								checked={consent}
								onChange={(event) => {
									setConsent(event.currentTarget.checked);
									if (!event.currentTarget.checked)
										chooseOrigin(hueRoutePresets[0]?.id ?? "");
								}}
							/>
							<span>{text.consent}</span>
						</label>
						<p className="hue-directions-hint">{text.consentHint}</p>
						<label>
							<input
								type="radio"
								name={groupName}
								value="picked"
								// Consent comes first: the point is only an option once it may be sent.
								disabled={!consent}
								checked={useCustom}
								onChange={() => {
									setConsent(true);
									if (status !== "idle" || route) release();
								}}
							/>
							<span>{text.picked}</span>
						</label>
					</>
				) : onPickOrigin ? (
					<button
						type="button"
						className="hue-directions-pick"
						onClick={onPickOrigin}
					>
						{text.pick}
					</button>
				) : null}
			</fieldset>

			<div className="hue-directions-actions">
				{tooFar && (
					<p role="alert">
						{locale === "vi"
							? `Chọn điểm xuất phát cách đích không quá ${hueRouteMaxOriginKm} km.`
							: `Choose a start within ${hueRouteMaxOriginKm} km of the destination.`}
					</p>
				)}
				<button type="submit" disabled={status === "loading" || tooFar}>
					{status === "loading"
						? text.loading
						: route?.estimate
							? text.retry
							: text.submit}
				</button>
				{route ? (
					<button type="button" onClick={release}>
						{text.clear}
					</button>
				) : null}
			</div>

			<p className="hue-directions-status" aria-live="polite">
				{status === "loading" ? text.loading : null}
			</p>

			{route ? (
				<div
					className={
						route.estimate
							? "hue-directions-result is-estimate"
							: "hue-directions-result is-live"
					}
				>
					<p className="hue-directions-summary">
						<span className="hue-directions-swatch" aria-hidden="true" />
						{formatHueRouteSummary(route, locale)}
					</p>
					<p className="hue-directions-note">
						{route.estimate ? text.estimate : text.live}
					</p>
					<a
						className="hue-directions-external"
						href={route.externalUrl}
						target="_blank"
						rel="noreferrer noopener"
					>
						{text.external} ↗
					</a>
				</div>
			) : null}

			{status === "error" ? (
				<div className="hue-directions-result is-error" role="alert">
					<p className="hue-directions-note">{text.error}</p>
					<div className="hue-directions-actions">
						<button type="button" onClick={() => void submit()}>
							{text.retry}
						</button>
						<a
							className="hue-directions-external"
							href={hueRouteExternalUrl(destination.coordinates)}
							target="_blank"
							rel="noreferrer noopener"
						>
							{text.external} ↗
						</a>
					</div>
				</div>
			) : null}
		</form>
	);
}
