"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import type { SiteVisitCandidate } from "./site-visit-state";
import { createWemapSearch } from "./wemap-geocoder";

type Props = {
	token?: string;
	onSelect: (candidate: SiteVisitCandidate) => void;
};

export function CandidateSearch({ token, onSelect }: Props) {
	const { t } = useI18n();
	const [query, setQuery] = useState("");
	const [results, setResults] = useState<SiteVisitCandidate[]>([]);
	const [pending, setPending] = useState(false);
	const [searchState, setSearchState] = useState<"idle" | "empty" | "error">(
		"idle",
	);
	const sequence = useRef(0);
	const suppressNextSearchRef = useRef(false);

	useEffect(() => {
		if (suppressNextSearchRef.current) {
			suppressNextSearchRef.current = false;
			return;
		}
		const value = query.trim();
		if (!token || value.length < 2) {
			setResults([]);
			setPending(false);
			setSearchState("idle");
			return;
		}
		const id = ++sequence.current;
		const controller = new AbortController();
		const timer = setTimeout(() => {
			setPending(true);
			setSearchState("idle");
			void createWemapSearch(token)
				.then(async (search) => {
					if (id !== sequence.current) return;
					const found = await search(value, controller.signal);
					if (id !== sequence.current) return;
					setResults(found);
					setSearchState(found.length === 0 ? "empty" : "idle");
				})
				.catch(() => {
					if (controller.signal.aborted || id !== sequence.current) return;
					setResults([]);
					setSearchState("error");
				})
				.finally(() => {
					if (id === sequence.current) setPending(false);
				});
		}, 300);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [query, token]);

	return (
		<div className="site-visit-search">
			<label htmlFor="site-visit-search">{t("siteVisit.searchLabel")}</label>
			<input
				id="site-visit-search"
				disabled={!token}
				value={query}
				onChange={(event) => {
					setSearchState("idle");
					setQuery(event.target.value);
				}}
				placeholder={t("siteVisit.searchPlaceholder")}
				autoComplete="off"
			/>
			{pending && <p role="status">{t("siteVisit.searching")}</p>}
			{!pending && searchState === "empty" && (
				<p role="status" className="site-visit-empty-state">
					{t("siteVisit.searchNoResults")}
				</p>
			)}
			{!pending && searchState === "error" && (
				<p role="status" className="site-visit-empty-state">
					{t("siteVisit.searchFailed")}
				</p>
			)}
			{results.length > 0 && (
				<ul className="site-visit-search-results">
					{results.map((result) => (
						<li key={`${result.longitude}:${result.latitude}:${result.label}`}>
							<button
								type="button"
								onClick={() => {
									suppressNextSearchRef.current = true;
									onSelect(result);
									setQuery(result.label);
									setResults([]);
									setSearchState("idle");
								}}
							>
								{result.label}
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
