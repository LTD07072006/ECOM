"use client";

import { useEffect, useId, useMemo, useState } from "react";
import "../../app/styles/hue-passport.css";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import {
	addPlace,
	aggregateFeedback,
	answerFor,
	dropAnswer,
	emptyFeedback,
	eraseFeedback,
	type Feedback,
	featureId,
	feedbackQuestions,
	feedbackStorageKey,
	missingPresetIds,
	movePlace,
	parseFeedback,
	presetSelections,
	putAnswer,
	rainPlan,
	removePlace,
	serializeFeedback,
} from "./itinerary";
import { formatDistance } from "./map-tools";
import type { Data, Selection } from "./model";
import { kindLabel } from "./points";
import { featureIndex, placeSelection, places } from "./craft-atlas";
import { MediaIllustration } from "./discovery-media";
import { mediaPhoto } from "./media";

/** The village gate of a stop the suggested itinerary actually carries. */
const PASSPORT_PHOTO = mediaPhoto("lang-phuoc-tich");

const copy = {
	vi: {
		heading: "Hộ chiếu trải nghiệm và phản hồi",
		lede: "Tự tạo hành trình từ những điểm công khai, đánh dấu điểm bắt buộc, thử chế độ ngày mưa và trả lời một câu hỏi ngắn sau mỗi điểm. Không cần đăng nhập để xem hành trình.",
		itinerary: "Hành trình đã lưu",
		empty:
			"Chưa lưu điểm nào. Chọn một điểm trên bản đồ rồi thêm vào hành trình, hoặc dùng hành trình gợi ý.",
		addCurrent: "Thêm điểm đang chọn",
		noSelection: "Bản đồ chưa chọn điểm nào.",
		alreadySaved: "Điểm này đã có trong hành trình.",
		preset: "Dùng hành trình gợi ý",
		presetNote:
			"Bảy điểm công khai nêu trong hồ sơ khảo sát, lấy đúng mã gốc; điểm nào không có trong tệp sẽ được báo thay vì thay bằng điểm khác.",
		missingPreset: (ids: string) => `Chưa có trong tệp đang tải: ${ids}.`,
		clear: "Xóa toàn bộ hành trình",
		show: "Làm nổi bật hành trình trên bản đồ",
		locate: "Mở chi tiết điểm này",
		photoNote:
			"Ảnh cổng làng cổ Phước Tích — một trong bảy điểm của hành trình gợi ý, nên đây là ảnh của đúng điểm sẽ mở trên bản đồ chứ không phải ảnh thay thế.",
		moveUp: "Lên",
		moveDown: "Xuống",
		remove: "Bỏ khỏi hành trình",
		keep: "Bắt buộc giữ",
		keepOn: "Đang giữ",
		order: (index: number) => `Điểm ${index}`,
		unnamed: "Chưa có tên trong nguồn",
		rainLegend: "Chế độ ngày mưa",
		rainOn: "Đang bật chế độ ngày mưa",
		rainOff: "Đang tắt chế độ ngày mưa",
		rainNote:
			"Đây là bộ lọc theo sở thích, đọc mã loại của nguồn: không xác nhận nơi nào thực sự có mái che, không kết luận tuyến an toàn khi ngập.",
		rainOutdoor: (kind: string) =>
			`Loại ${kind} thường ở ngoài trời nên cần phương án thay.`,
		rainIndoor: (kind: string) => `Loại ${kind} thường ở trong nhà.`,
		rainUnknown: (kind: string) =>
			`Chưa rõ loại ${kind || "của điểm này"} nên không xếp vào nhóm nào.`,
		rainKept: "Bạn đã đánh dấu bắt buộc giữ nên không gợi ý thay.",
		rainNone: "Chưa thấy điểm thay thế trong 2 km theo loại POI.",
		rainSwap: "Đổi sang điểm này",
		rainAlt: (name: string, kind: string, km: string, sameWard: boolean) =>
			`${name || kind} · ${kind} · ${km}${sameWard ? " · cùng phường" : ""}`,
		rainLimit:
			"Giờ mở cửa, giá và chênh lệch chi phí chưa có nguồn nên không hiển thị.",
		feedbackHeading: "Phản hồi tự nguyện",
		feedbackNote:
			"Mỗi điểm một câu hỏi ngắn. Bỏ trống được, không có theo dõi hành vi, không có đăng nhập.",
		saveAnswer: "Lưu câu trả lời",
		answerSaved: "Đã lưu trên thiết bị này.",
		answerEmpty: "Câu trả lời đang trống.",
		clearAnswer: "Xóa câu trả lời",
		consentLegend: "Đồng ý tổng hợp",
		consent:
			"Tôi đồng ý để các câu trả lời trên được tổng hợp thành số liệu ẩn danh trên thiết bị này.",
		consentNeeded:
			"Chưa có đồng ý nên không có bảng tổng hợp. Câu trả lời vẫn nằm trên thiết bị của bạn.",
		aggregateHeading: "Tổng hợp trên thiết bị",
		sample: (n: number) => `Cỡ mẫu n = ${formatNumber("vi", n)} câu trả lời`,
		places: (n: number) => `${formatNumber("vi", n)} điểm`,
		limits:
			"Mẫu tự chọn nên không đại diện cho khách đến Huế. Không xếp hạng nghệ nhân hay cơ sở dựa trên vài lượt trả lời; đây là ý định tự báo, không phải giao dịch đã xác nhận.",
		erase: "Xóa toàn bộ phản hồi",
		erased: "Đã xóa toàn bộ phản hồi trên thiết bị này.",
		privacy:
			"Chỉ lưu trên thiết bị này. Không gửi lên máy chủ, không đặt cookie theo dõi, không chia sẻ cho bên thứ ba.",
		area: "Phường",
		kindLabel: "Loại",
		noData: "Chưa tải lớp dữ liệu nên chưa thêm được điểm.",
	},
	en: {
		heading: "Experience passport and feedback",
		lede: "Build an itinerary from public places, mark the stops you must keep, try the rainy-day mode and answer one short question per stop. No sign-in is needed to read the itinerary.",
		itinerary: "Saved itinerary",
		empty:
			"No place saved yet. Select a point on the map and add it to the itinerary, or load the suggested itinerary.",
		addCurrent: "Add the current selection",
		noSelection: "Nothing is selected on the map.",
		alreadySaved: "This place is already in the itinerary.",
		preset: "Load the suggested itinerary",
		presetNote:
			"The seven public places named in the survey file, resolved by their original id; an absent id is reported instead of being swapped for another place.",
		missingPreset: (ids: string) => `Not in the loaded files: ${ids}.`,
		clear: "Clear the whole itinerary",
		show: "Highlight the itinerary on the map",
		locate: "Open this place's details",
		photoNote:
			"The gate of Phước Tích village, one of the seven stops in the suggested itinerary, so this is a photograph of the very place the button opens.",
		moveUp: "Up",
		moveDown: "Down",
		remove: "Remove from the itinerary",
		keep: "Required stop",
		keepOn: "Kept",
		order: (index: number) => `Stop ${index}`,
		unnamed: "No name in the source",
		rainLegend: "Rainy-day mode",
		rainOn: "Rainy-day mode is on",
		rainOff: "Rainy-day mode is off",
		rainNote:
			"A preference filter read from the source kind tag: it does not confirm which place is really covered, and it never calls a route safe in a flood.",
		rainOutdoor: (kind: string) =>
			`Kind ${kind} is usually outdoors, so it needs a substitute.`,
		rainIndoor: (kind: string) => `Kind ${kind} is usually indoors.`,
		rainUnknown: (kind: string) =>
			`Kind ${kind || "of this place"} is unknown, so it is in neither group.`,
		rainKept: "You marked this stop as required, so nothing is suggested.",
		rainNone: "No alternative found by POI type within 2 km.",
		rainSwap: "Swap to this point",
		rainAlt: (name: string, kind: string, km: string, sameWard: boolean) =>
			`${name || kind} · ${kind} · ${km}${sameWard ? " · same ward" : ""}`,
		rainLimit:
			"Opening hours, prices and the cost difference have no source, so none is shown.",
		feedbackHeading: "Voluntary feedback",
		feedbackNote:
			"One short question per stop. Leaving it blank is fine; there is no behaviour tracking and no sign-in.",
		saveAnswer: "Save the answer",
		answerSaved: "Saved on this device.",
		answerEmpty: "The answer is empty.",
		clearAnswer: "Delete the answer",
		consentLegend: "Consent to aggregate",
		consent:
			"I agree that these answers may be aggregated into anonymous figures on this device.",
		consentNeeded:
			"No consent yet, so there is no aggregate. Your answers stay on your device.",
		aggregateHeading: "On-device aggregate",
		sample: (n: number) => `Sample size n = ${formatNumber("en", n)} answers`,
		places: (n: number) => `${formatNumber("en", n)} places`,
		limits:
			"A self-selected sample does not represent visitors to Huế. No maker or business is ranked on a handful of answers; this is self-reported intent, not a confirmed transaction.",
		erase: "Erase all feedback",
		erased: "All feedback on this device was erased.",
		privacy:
			"Stored on this device only. Nothing is sent to a server, no tracking cookie is set, and nothing is shared with a third party.",
		area: "Ward",
		kindLabel: "Kind",
		noData: "No data layer is loaded, so nothing can be added.",
	},
} as const;

export type PassportProps = {
	data: Data;
	selection: Selection | null;
	onSelect: (selection: Selection) => void;
	onShow: (places: Selection[]) => void;
	onSave: (selection: Selection) => void;
	/** Saved places, owned and persisted by the parent. */
	saved: Selection[];
	onChange: (next: Selection[]) => void;
};

/**
 * BS-11 / BS-12 block under the map: the saved itinerary with its rainy-day
 * preference and voluntary feedback. The parent owns the saved place ids; this
 * component owns the answers, stored locally and read only behind consent.
 */
export function Passport({
	data,
	selection,
	onSelect,
	onShow,
	onSave,
	saved,
	onChange,
}: PassportProps) {
	const locale = useLocale();
	const [storageError, setStorageError] = useState(false);
	const text = copy[locale];
	const headingId = useId();
	const [rain, setRain] = useState(false);
	const [kept, setKept] = useState<string[]>([]);
	const [feedback, setFeedback] = useState<Feedback>(emptyFeedback);
	const [drafts, setDrafts] = useState<Record<string, string>>({});
	const [status, setStatus] = useState("");

	useEffect(() => {
		if (typeof window === "undefined") return;
		let stored: Feedback;
		try {
			stored = parseFeedback(window.localStorage.getItem(feedbackStorageKey));
		} catch {
			setStorageError(true);
			return;
		}
		setFeedback(stored);
		setDrafts(
			Object.fromEntries(
				stored.entries.map((entry) => [
					`${entry.placeId}:${entry.questionId}`,
					entry.answer,
				]),
			),
		);
	}, []);

	const saveFeedback = (next: Feedback) => {
		setFeedback(next);
		if (typeof window === "undefined") return;
		try {
			window.localStorage.setItem(feedbackStorageKey, serializeFeedback(next));
			setStorageError(false);
		} catch {
			setStorageError(true);
		}
	};

	const ids = useMemo(
		() => saved.map((entry) => featureId(entry.feature)),
		[saved],
	);
	const plan = useMemo(
		() => (rain ? rainPlan(data, saved, kept) : []),
		[data, kept, rain, saved],
	);
	const aggregate = useMemo(() => aggregateFeedback(feedback), [feedback]);
	const missing = useMemo(() => missingPresetIds(data), [data]);
	const selectedId = selection ? featureId(selection.feature) : "";
	// The photo's anchor is an atlas place id; only a published POI opens on the map.
	const passportStop = useMemo(() => {
		const place = places.find(
			(entry) => entry.id === (PASSPORT_PHOTO?.anchorId ?? ""),
		);
		return place
			? { name: place.name, target: placeSelection(place, featureIndex(data)) }
			: null;
	}, [data]);
	const passportTarget = passportStop?.target ?? null;
	const alreadySaved = selectedId !== "" && ids.includes(selectedId);

	const addCurrent = () => {
		if (!selection) {
			setStatus(text.noSelection);
			return;
		}
		if (alreadySaved) {
			setStatus(text.alreadySaved);
			return;
		}
		onSave(selection);
		setStatus("");
	};

	const loadPreset = () => {
		let next = [...saved];
		for (const entry of presetSelections(data)) next = addPlace(next, entry);
		onChange(next);
	};

	const toggleKeep = (id: string) =>
		setKept((current) =>
			current.includes(id)
				? current.filter((entry) => entry !== id)
				: [...current, id],
		);

	const swap = (stopId: string, replacement: Selection) => {
		const index = saved.findIndex(
			(entry) => featureId(entry.feature) === stopId,
		);
		if (index < 0) return;
		const next = [...saved];
		next[index] = replacement;
		onChange(next);
	};

	const answer = (placeId: string, questionId: string) => {
		const key = `${placeId}:${questionId}`;
		const value = (drafts[key] ?? "").trim();
		if (!value) {
			setStatus(text.answerEmpty);
			return;
		}
		saveFeedback(
			putAnswer(feedback, {
				placeId,
				questionId,
				answer: value,
				at: new Date().toISOString(),
			}),
		);
		setStatus(text.answerSaved);
	};

	const erase = () => {
		saveFeedback(eraseFeedback());
		setDrafts({});
		setStatus(text.erased);
	};

	return (
		<section className="hue-passport" aria-labelledby={headingId}>
			{storageError && (
				<p role="alert">
					{locale === "vi"
						? "Không cập nhật được bộ nhớ. Thay đổi chỉ trong phiên; phản hồi cũ có thể vẫn còn."
						: "Storage unavailable. Session changes only; old answers may remain."}
				</p>
			)}
			<header className="hue-passport-head">
				<h2 id={headingId}>{text.heading}</h2>
				<p className="hue-hint">{text.lede}</p>
			</header>

			<section
				className="hue-passport-itinerary"
				aria-labelledby={`${headingId}-itinerary`}
			>
				<header>
					<h3 id={`${headingId}-itinerary`}>{text.itinerary}</h3>
					<p className="hue-passport-note">{text.presetNote}</p>
				</header>
				<div className="hue-passport-actions">
					<button
						type="button"
						onClick={addCurrent}
						disabled={!selection || alreadySaved}
					>
						{text.addCurrent}
					</button>
					<button type="button" onClick={loadPreset}>
						{text.preset}
					</button>
					<button
						type="button"
						onClick={() => onShow(saved)}
						disabled={!saved.length}
					>
						{text.show}
					</button>
					<button
						type="button"
						onClick={() => onChange([])}
						disabled={!saved.length}
					>
						{text.clear}
					</button>
				</div>
				{PASSPORT_PHOTO && passportStop ? (
					<MediaIllustration
						photo={PASSPORT_PHOTO}
						title={passportStop.name}
						note={text.photoNote}
					>
						{passportTarget ? (
							<button
								type="button"
								className="hue-media-anchor"
								onClick={() => onSelect(passportTarget)}
							>
								{text.locate}
							</button>
						) : null}
					</MediaIllustration>
				) : null}
				{selection || !saved.length ? null : (
					<p className="hue-hint">{text.noSelection}</p>
				)}
				{missing.length ? (
					<p className="hue-passport-warn">
						{text.missingPreset(missing.join(", "))}
					</p>
				) : null}
				{saved.length ? (
					<ol className="hue-passport-list">
						{saved.map((entry, index) => {
							const id = featureId(entry.feature);
							const props = (entry.feature.properties ?? {}) as Record<
								string,
								unknown
							>;
							const name = String(props.name ?? "");
							const kind = String(props.kind ?? "");
							const ward = String(props.ward ?? "");
							return (
								<li key={id || name}>
									<div className="hue-passport-row">
										<span className="hue-passport-order">
											{text.order(index + 1)}
										</span>
										<button
											type="button"
											className="hue-passport-name"
											onClick={() => onSelect(entry)}
										>
											{name || text.unnamed}
										</button>
										<span className="hue-passport-meta">
											{kind ? kindLabel(kind, locale) : text.kindLabel}
											{ward ? ` · ${text.area} ${ward}` : ""}
										</span>
									</div>
									<div className="hue-passport-row-actions">
										<button
											type="button"
											onClick={() => onChange(movePlace(saved, id, -1))}
											disabled={index === 0}
											aria-label={`${text.moveUp}: ${name || id}`}
										>
											{text.moveUp}
										</button>
										<button
											type="button"
											onClick={() => onChange(movePlace(saved, id, 1))}
											disabled={index === saved.length - 1}
											aria-label={`${text.moveDown}: ${name || id}`}
										>
											{text.moveDown}
										</button>
										<button
											type="button"
											onClick={() => onChange(removePlace(saved, id))}
											aria-label={`${text.remove}: ${name || id}`}
										>
											{text.remove}
										</button>
										<button
											type="button"
											aria-pressed={kept.includes(id)}
											onClick={() => toggleKeep(id)}
										>
											{kept.includes(id) ? text.keepOn : text.keep}
										</button>
									</div>
								</li>
							);
						})}
					</ol>
				) : (
					<p className="hue-hint">{text.empty}</p>
				)}
			</section>

			{saved.length ? (
				<section
					className="hue-passport-rain"
					aria-labelledby={`${headingId}-rain`}
				>
					<header>
						<h3 id={`${headingId}-rain`}>{text.rainLegend}</h3>
						<p className="hue-passport-note">{text.rainNote}</p>
					</header>
					<button
						type="button"
						aria-pressed={rain}
						onClick={() => setRain((current) => !current)}
					>
						{rain ? text.rainOn : text.rainOff}
					</button>
					{rain && plan.length ? (
						<ul className="hue-passport-rain-list">
							{plan.map((stop) => (
								<li key={stop.id}>
									<p className="hue-passport-rain-stop">
										<strong>{stop.name || text.unnamed}</strong>{" "}
										{stop.reason === "outdoor"
											? text.rainOutdoor(stop.kind)
											: stop.reason === "indoor"
												? text.rainIndoor(stop.kind)
												: text.rainUnknown(stop.kind)}
									</p>
									{stop.kept ? (
										<p className="hue-hint">{text.rainKept}</p>
									) : stop.alternatives.length ? (
										<ul className="hue-passport-alternatives">
											{stop.alternatives.map((alternative) => (
												<li key={featureId(alternative.selection.feature)}>
													<span>
														{text.rainAlt(
															alternative.name,
															kindLabel(alternative.kind, locale),
															formatDistance(alternative.km, locale),
															alternative.sameWard,
														)}
													</span>
													<button
														type="button"
														onClick={() => swap(stop.id, alternative.selection)}
													>
														{text.rainSwap}
													</button>
												</li>
											))}
										</ul>
									) : stop.reason === "outdoor" ? (
										<p className="hue-hint">{text.rainNone}</p>
									) : null}
								</li>
							))}
						</ul>
					) : null}
					{rain ? <p className="hue-passport-note">{text.rainLimit}</p> : null}
				</section>
			) : null}

			{saved.length ? (
				<section
					className="hue-passport-feedback"
					aria-labelledby={`${headingId}-feedback`}
				>
					<header>
						<h3 id={`${headingId}-feedback`}>{text.feedbackHeading}</h3>
						<p className="hue-passport-note">{text.feedbackNote}</p>
					</header>
					{saved.length ? (
						<ul className="hue-passport-questions">
							{saved.map((entry) => {
								const id = featureId(entry.feature);
								const props = (entry.feature.properties ?? {}) as Record<
									string,
									unknown
								>;
								const name = String(props.name ?? "");
								return (
									<li key={`${id || name}-question`}>
										<p className="hue-passport-question-place">
											{name || text.unnamed} · {id}
										</p>
										{feedbackQuestions.map((question) => {
											const key = `${id}:${question.id}`;
											const savedAnswer = answerFor(feedback, id, question.id);
											return (
												<div key={key} className="hue-passport-answer">
													<label htmlFor={key}>{question.label[locale]}</label>
													<input
														id={key}
														type="text"
														maxLength={200}
														value={drafts[key] ?? ""}
														onChange={(event) =>
															setDrafts((current) => ({
																...current,
																[key]: event.target.value,
															}))
														}
													/>
													<button
														type="button"
														onClick={() => answer(id, question.id)}
													>
														{text.saveAnswer}
													</button>
													{savedAnswer ? (
														<button
															type="button"
															onClick={() => {
																saveFeedback(
																	dropAnswer(feedback, id, question.id),
																);
																setDrafts((current) => ({
																	...current,
																	[key]: "",
																}));
															}}
														>
															{text.clearAnswer}
														</button>
													) : null}
												</div>
											);
										})}
									</li>
								);
							})}
						</ul>
					) : (
						<p className="hue-hint">{text.empty}</p>
					)}

					<fieldset className="hue-passport-consent">
						<legend>{text.consentLegend}</legend>
						<label>
							<input
								type="checkbox"
								checked={feedback.consent}
								onChange={(event) =>
									saveFeedback({ ...feedback, consent: event.target.checked })
								}
							/>
							{text.consent}
						</label>
					</fieldset>

					{aggregate ? (
						<div className="hue-passport-aggregate" aria-live="polite">
							<h4>{text.aggregateHeading}</h4>
							<p>
								{text.sample(aggregate.sampleSize)} ·{" "}
								{text.places(aggregate.places)}
							</p>
							<ul>
								{aggregate.tallies.map((tally) => (
									<li key={tally.questionId}>
										<span>
											{
												feedbackQuestions.find(
													(question) => question.id === tally.questionId,
												)?.label[locale]
											}
										</span>
										<ul>
											{tally.texts.map((entry) => (
												<li key={entry.text}>
													{entry.text} · {formatNumber(locale, entry.count)}
												</li>
											))}
										</ul>
									</li>
								))}
							</ul>
							<p className="hue-passport-note">{text.limits}</p>
							<button type="button" onClick={erase}>
								{text.erase}
							</button>
						</div>
					) : (
						<>
							<p className="hue-hint">{text.consentNeeded}</p>
							<button type="button" onClick={erase}>
								{text.erase}
							</button>
						</>
					)}
					<p className="sr-only" role="status" aria-live="polite">
						{!storageError && status}
					</p>
				</section>
			) : null}

			<footer className="hue-passport-notes">
				<p>{text.privacy}</p>
				{data.pois ? null : <p>{text.noData}</p>}
			</footer>
		</section>
	);
}
