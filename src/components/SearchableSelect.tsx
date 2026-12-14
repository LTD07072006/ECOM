"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { normalizeSearch } from "../features/geography/domain";
import { useI18n } from "../lib/i18n/provider";

export type SearchableSelectOption = {
	value: string;
	label: string;
	/** Rendered as a labelled group inside the list; options keep their order. */
	group?: string;
};

type SearchableSelectProps = {
	label: string;
	options: readonly SearchableSelectOption[];
	value: string;
	onChange: (value: string) => void;
	/** Shows a clear button that returns the field to its default option. */
	onClear?: () => void;
	id?: string;
	className?: string;
	disabled?: boolean;
};

/**
 * A searchable select for long option lists: a combobox input, an ARIA listbox
 * and accent-folded filtering, so "hai phong" finds "Hải Phòng". Short lists
 * keep their native `<select>`.
 */
export function SearchableSelect({
	label,
	options,
	value,
	onChange,
	onClear,
	id,
	className,
	disabled = false,
}: SearchableSelectProps) {
	const { t } = useI18n();
	const generated = useId();
	const fieldId = id ?? `searchable-select-${generated}`;
	const listId = `${fieldId}-list`;
	const [hydrated, setHydrated] = useState(false);
	useEffect(() => setHydrated(true), []);
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const container = useRef<HTMLDivElement>(null);

	const selected = options.find((option) => option.value === value) ?? null;
	const filtered = useMemo(() => {
		const needle = normalizeSearch(query);
		if (!needle) return options;
		return options.filter((option) =>
			normalizeSearch(option.label).includes(needle),
		);
	}, [options, query]);

	const activeOption = open ? filtered[active] : undefined;
	const sections = useMemo(() => {
		const built: { group?: string; options: SearchableSelectOption[] }[] = [];
		for (const option of filtered) {
			const last = built[built.length - 1];
			if (last && last.group === option.group) last.options.push(option);
			else built.push({ group: option.group, options: [option] });
		}
		return built;
	}, [filtered]);

	function close() {
		setOpen(false);
		setQuery("");
	}

	function commit(option: SearchableSelectOption) {
		onChange(option.value);
		close();
	}

	function openList() {
		setOpen(true);
		setQuery("");
		const index = filtered.findIndex((option) => option.value === value);
		setActive(index < 0 ? 0 : index);
	}

	function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
		const last = filtered.length - 1;
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			if (!open) {
				openList();
				return;
			}
			const step = event.key === "ArrowDown" ? 1 : -1;
			setActive((current) => Math.min(Math.max(current + step, 0), last));
			return;
		}
		if (event.key === "Home" && open) {
			event.preventDefault();
			setActive(0);
			return;
		}
		if (event.key === "End" && open) {
			event.preventDefault();
			setActive(Math.max(last, 0));
			return;
		}
		if (event.key === "Enter") {
			event.preventDefault();
			if (!open) openList();
			else if (activeOption) commit(activeOption);
			return;
		}
		if (event.key === "Escape") {
			if (!open) return;
			event.preventDefault();
			close();
		}
	}

	return (
		<div
			className={["form-field", "searchable-select", className]
				.filter(Boolean)
				.join(" ")}
			ref={container}
		>
			<label htmlFor={fieldId}>{label}</label>
			<div className="searchable-select-control">
				<input
					id={fieldId}
					type="text"
					role="combobox"
					autoComplete="off"
					aria-expanded={open}
					aria-controls={open ? listId : undefined}
					aria-autocomplete="list"
					aria-activedescendant={
						activeOption ? `${fieldId}-opt-${active}` : undefined
					}
					data-value={value}
					disabled={disabled || !hydrated}
					value={open ? query : (selected?.label ?? "")}
					placeholder={selected ? undefined : t("select.placeholder")}
					onFocus={() => {
						if (!open) openList();
					}}
					onClick={() => {
						if (!open) openList();
					}}
					onBlur={(event) => {
						if (!container.current?.contains(event.relatedTarget as Node)) {
							close();
						}
					}}
					onChange={(event) => {
						if (!open) setOpen(true);
						setQuery(event.target.value);
						setActive(0);
					}}
					onKeyDown={onKeyDown}
				/>
				{onClear && value !== "" && (
					<button
						type="button"
						className="searchable-select-clear"
						disabled={disabled || !hydrated}
						aria-label={t("select.clear")}
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => {
							onClear();
							close();
							container.current
								?.querySelector<HTMLInputElement>("input")
								?.focus();
						}}
					>
						<svg
							width="12"
							height="12"
							viewBox="0 0 12 12"
							aria-hidden="true"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.8"
							strokeLinecap="round"
						>
							<path d="M2 2l8 8M10 2l-8 8" />
						</svg>
					</button>
				)}
			</div>
			{open && (
				<div
					className="searchable-select-list"
					id={listId}
					role="listbox"
					aria-label={label}
				>
					{filtered.length === 0 && (
						<p className="searchable-select-empty" role="status">
							{t("select.noMatches")}
						</p>
					)}
					{sections.map((section, sectionIndex) => {
						const items = section.options.map((option) => {
							const index = filtered.indexOf(option);
							return (
								<button
									type="button"
									key={option.value}
									id={`${fieldId}-opt-${index}`}
									role="option"
									tabIndex={-1}
									aria-selected={option.value === value}
									data-value={option.value}
									className={
										index === active
											? "searchable-select-option is-active"
											: "searchable-select-option"
									}
									onMouseEnter={() => setActive(index)}
									onMouseDown={(event) => event.preventDefault()}
									onClick={() => commit(option)}
								>
									{option.label}
								</button>
							);
						});
						if (!section.group) return items;
						return (
							<div
								key={`${section.group}-${sectionIndex}`}
								role="group"
								aria-label={section.group}
								className="searchable-select-group"
							>
								<p className="searchable-select-group-label" aria-hidden="true">
									{section.group}
								</p>
								{items}
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}
