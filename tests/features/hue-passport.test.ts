import { describe, expect, test } from "bun:test";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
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
	findSelection,
	missingPresetIds,
	movePlace,
	parseFeedback,
	presetIds,
	presetSelections,
	putAnswer,
	rainPlan,
	removePlace,
	savedIds,
	serializeFeedback,
} from "../../src/features/hue/itinerary";
import type { Data, Selection } from "../../src/features/hue/model";
import { Passport } from "../../src/features/hue/Passport";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/* --------------------------------------------------------------- fixtures */

const poi = (
	id: string,
	name: string,
	kind: string,
	ward: string,
	lon: number,
	lat: number,
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, name, kind, ward },
	geometry: { type: "Point", coordinates: [lon, lat] },
});

// Two of the documented preset ids, plus a museum and a café nearby.
const mo = poi(
	"node/9852477504",
	"Mọt",
	"cafe",
	"19789",
	107.5983449,
	16.4695754,
);
const comHen = poi(
	"node/7223176485",
	"Cơm hến Hoa Đông",
	"restaurant",
	"19777",
	107.5935644,
	16.47932,
);
const museum = poi(
	"node/9000000001",
	"Bảo tàng gần",
	"museum",
	"19789",
	107.599,
	16.4701,
);
const park = poi(
	"node/9000000002",
	"Công viên gần",
	"park",
	"19789",
	107.6,
	16.471,
);

const data: Data = {
	pois: {
		type: "FeatureCollection",
		features: [mo, comHen, museum, park],
	},
};

const selection = (feature: GeoJSON.Feature): Selection => ({
	dataset: "pois",
	feature,
});

/* -------------------------------------------------------------- itinerary */

describe("saved itinerary", () => {
	test("resolves the documented preset ids and reports the absent ones", () => {
		const found = presetSelections(data);
		expect(found.map((entry) => featureId(entry.feature))).toEqual([
			"node/9852477504",
			"node/7223176485",
		]);
		expect(missingPresetIds(data)).toEqual(
			presetIds.filter(
				(id) => id !== "node/9852477504" && id !== "node/7223176485",
			),
		);
		expect(findSelection(data, "node/7223176485")?.dataset).toBe("pois");
		expect(findSelection(data, "node/missing")).toBeNull();
	});

	test("adds a place once and never duplicates it", () => {
		let saved: Selection[] = [];
		saved = addPlace(saved, selection(mo));
		saved = addPlace(saved, selection(mo));
		saved = addPlace(saved, selection(museum));
		expect(savedIds(saved)).toEqual(["node/9852477504", "node/9000000001"]);
	});

	test("moves a stop inside the list and clamps at both ends", () => {
		const saved = [selection(mo), selection(comHen), selection(museum)];
		expect(savedIds(movePlace(saved, "node/7223176485", -1))).toEqual([
			"node/7223176485",
			"node/9852477504",
			"node/9000000001",
		]);
		expect(savedIds(movePlace(saved, "node/9852477504", -5))).toEqual([
			"node/9852477504",
			"node/7223176485",
			"node/9000000001",
		]);
		expect(savedIds(movePlace(saved, "node/9000000001", 9))).toEqual([
			"node/9852477504",
			"node/7223176485",
			"node/9000000001",
		]);
		expect(savedIds(movePlace(saved, "node/unknown", 1))).toEqual([
			"node/9852477504",
			"node/7223176485",
			"node/9000000001",
		]);
	});

	test("removes one stop and leaves the rest in order", () => {
		const saved = [selection(mo), selection(comHen)];
		expect(savedIds(removePlace(saved, "node/9852477504"))).toEqual([
			"node/7223176485",
		]);
	});
});

/* --------------------------------------------------------------- rainy day */

describe("rainy-day preference", () => {
	test("reads outdoor kinds and offers indoor substitutes inside the reach", () => {
		const saved = [selection(mo), selection(park)];
		const plan = rainPlan(data, saved);
		expect(plan[0].reason).toBe("indoor");
		expect(plan[0].alternatives).toEqual([]);
		// The park is outdoors, so the museum is a candidate; the saved café is not.
		expect(plan[1].reason).toBe("outdoor");
		// Same-ward first, then the nearest; both are indoor kinds inside 2 km.
		expect(
			plan[1].alternatives.map((entry) => featureId(entry.selection.feature)),
		).toEqual(["node/9000000001", "node/7223176485"]);
		expect(plan[1].alternatives[0].sameWard).toBe(true);
		expect(plan[1].alternatives[1].sameWard).toBe(false);
	});

	test("a required stop is kept and gets no substitute", () => {
		const saved = [selection(park)];
		const plan = rainPlan(data, saved, ["node/9000000002"]);
		expect(plan[0].kept).toBe(true);
		expect(plan[0].alternatives).toEqual([]);
	});

	test("an unknown kind is neither outdoor nor indoor, and no stop stays unnamed", () => {
		const odd: Data = {
			pois: {
				type: "FeatureCollection",
				features: [poi("node/7", "", "kiosk", "19789", 107.6, 16.47)],
			},
		};
		const plan = rainPlan(odd, [selection(odd.pois?.features[0] as never)]);
		expect(plan[0].reason).toBe("unknown");
		expect(plan[0].name).toBe("");
		expect(plan[0].alternatives).toEqual([]);
	});
});

/* ---------------------------------------------------------------- feedback */

const entry = (placeId: string, questionId: string, answer: string) => ({
	placeId,
	questionId,
	answer,
	at: "2026-12-15T00:00:00.000Z",
});

describe("voluntary feedback", () => {
	test("a self-reported visit is not a verified visit or a count of saves", () => {
		const report = putAnswer(emptyFeedback, entry("node/1", "visit", "yes"));
		expect(answerFor(report, "node/1", "visit")).toBe("yes");
		expect(aggregateFeedback(report)).toBeNull();
	});
	test("keeps one answer per place and question, the later one wins", () => {
		let feedback = putAnswer(emptyFeedback, entry("node/1", "heard", "bạn bè"));
		feedback = putAnswer(feedback, entry("node/1", "heard", "mạng xã hội"));
		feedback = putAnswer(feedback, entry("node/1", "no-buy", "giá"));
		expect(feedback.entries).toHaveLength(2);
		expect(answerFor(feedback, "node/1", "heard")).toBe("mạng xã hội");
		expect(answerFor(feedback, "node/1", "unknown")).toBe("");
		feedback = dropAnswer(feedback, "node/1", "no-buy");
		expect(feedback.entries).toHaveLength(1);
	});

	test("refuses an empty answer and an unknown question", () => {
		expect(putAnswer(emptyFeedback, entry("node/1", "heard", "   "))).toEqual(
			emptyFeedback,
		);
		expect(
			putAnswer(emptyFeedback, entry("node/1", "not-a-question", "x")),
		).toEqual(emptyFeedback);
	});

	test("parses storage defensively", () => {
		expect(parseFeedback(null)).toEqual(emptyFeedback);
		expect(parseFeedback("{not json")).toEqual(emptyFeedback);
		expect(parseFeedback('{"consent":"yes","entries":[]}')).toEqual(
			emptyFeedback,
		);
		const stored = serializeFeedback({
			consent: true,
			entries: [entry("node/1", "heard", "bạn bè")],
		});
		expect(parseFeedback(stored)).toEqual({
			consent: true,
			entries: [entry("node/1", "heard", "bạn bè")],
		});
		expect(
			parseFeedback(
				'{"consent":true,"entries":[{"placeId":"node/1","questionId":"heard","answer":""}]}',
			),
		).toEqual({ consent: true, entries: [] });
	});

	test("no consent means no aggregate at all", () => {
		const feedback: Feedback = {
			consent: false,
			entries: [entry("node/1", "heard", "bạn bè")],
		};
		expect(aggregateFeedback(feedback)).toBeNull();
		expect(aggregateFeedback(emptyFeedback)).toBeNull();
		expect(aggregateFeedback({ consent: true, entries: [] })).toBeNull();
	});

	test("with consent, reports the sample size and the answers as given", () => {
		const feedback: Feedback = {
			consent: true,
			entries: [
				entry("node/1", "heard", "bạn bè"),
				entry("node/2", "heard", "bạn bè"),
				entry("node/3", "no-buy", "giá cao"),
			],
		};
		const aggregate = aggregateFeedback(feedback);
		expect(aggregate).not.toBeNull();
		if (!aggregate) return;
		expect(aggregate.sampleSize).toBe(3);
		expect(aggregate.places).toBe(3);
		const heard = aggregate.tallies.find(
			(tally) => tally.questionId === feedbackQuestions[0].id,
		);
		expect(heard?.answers).toBe(2);
		expect(heard?.texts).toEqual([{ text: "bạn bè", count: 2 }]);
	});

	test("erase clears consent and every answer", () => {
		expect(eraseFeedback()).toEqual({ consent: false, entries: [] });
	});
});

/* ------------------------------------------------------------------ render */

const render = (
	locale: "vi" | "en",
	overrides: {
		saved?: Selection[];
		selection?: Selection | null;
		data?: Data;
	} = {},
): string =>
	renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as ComponentProps<typeof LocaleProvider>,
			createElement(Passport, {
				data: overrides.data ?? data,
				selection: overrides.selection ?? null,
				onSelect: () => undefined,
				onShow: () => undefined,
				onSave: () => undefined,
				saved: overrides.saved ?? [],
				onChange: () => undefined,
			}),
		),
	);

describe("Passport block", () => {
	test("is a labelled section with no form and no sign-in", () => {
		const html = render("vi");
		expect(html).toContain("Hộ chiếu trải nghiệm");
		expect(html).toContain("Không cần đăng nhập");
		expect(html).toContain("Dùng hành trình gợi ý");
		expect(html).not.toContain("<form");
	});

	test("an empty passport keeps the itinerary entry point only", () => {
		const html = render("vi");
		expect(html).toContain("Chưa lưu điểm nào");
		expect(html).toContain("Dùng hành trình gợi ý");
		expect(html).not.toContain("Chế độ ngày mưa");
		expect(html).not.toContain("Phản hồi tự nguyện");
	});

	test("a saved itinerary brings back the rainy-day and feedback blocks", () => {
		const html = render("vi", { saved: [selection(mo)] });
		expect(html).toContain("Chế độ ngày mưa");
		expect(html).toContain("Phản hồi tự nguyện");
	});

	test("lists the saved stops in order with reorder and remove actions", () => {
		const html = render("vi", { saved: [selection(mo), selection(comHen)] });
		expect(html).toContain("Mọt");
		expect(html).toContain("Cơm hến Hoa Đông");
		expect(html).toContain("Điểm 1");
		expect(html).toContain("Điểm 2");
		expect(html).toContain("Bỏ khỏi hành trình: Mọt");
		expect(html).toContain("Bắt buộc giữ");
		expect(html).toContain("Bạn biết nơi này qua đâu?");
	});

	test("gates the aggregate behind consent and shows the sample size", () => {
		const blocked = render("vi", { saved: [selection(mo)] });
		expect(blocked).toContain("Chưa có đồng ý nên không có bảng tổng hợp");
		expect(blocked).not.toContain("Cỡ mẫu");
		expect(render("en", { saved: [selection(mo)] })).toContain(
			"I agree that these answers may be aggregated",
		);
	});

	test("names each preset id the loaded files do not carry", () => {
		const html = render("en");
		expect(html).toContain("Not in the loaded files:");
		expect(html).toContain("node/9960123517");
		expect(html).not.toContain("node/9852477504,");
		expect(html).toContain("Load the suggested itinerary");
	});

	test("is honest about the sample and about privacy", () => {
		expect(render("vi")).toContain("Không cần đăng nhập để xem hành trình");
		const html = render("vi", { saved: [selection(mo)] });
		expect(html).toContain("Chỉ lưu trên thiết bị này");
		expect(html).toContain("không có theo dõi hành vi");
	});
});
