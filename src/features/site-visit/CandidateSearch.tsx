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
	const sequence = useRef(0);
	useEffect(() => {
		const value = query.trim();
		if (!token || value.length < 2) {
			setResults([]);
			return;
		}
		const id = ++sequence.current;
		const controller = new AbortController();
		const timer = setTimeout(() => {
			setPending(true);
			void createWemapSearch(token)
				.then(async (search) => {
					if (id !== sequence.current) return;
					const found = await search(value, controller.signal);
					if (id !== sequence.current) return;
					setResults(found);
				})
				.catch(() => {
					if (id === sequence.current) setResults([]);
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
				onChange={(event) => setQuery(event.target.value)}
				placeholder={t("siteVisit.searchPlaceholder")}
				autoComplete="off"
			/>
			{pending && <p role="status">{t("siteVisit.searching")}</p>}
			{results.length > 0 && (
				<ul className="site-visit-search-results">
					{results.map((result) => (
						<li key={`${result.longitude}:${result.latitude}:${result.label}`}>
							<button
								type="button"
								onClick={() => {
									onSelect(result);
									setQuery(result.label);
									setResults([]);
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
