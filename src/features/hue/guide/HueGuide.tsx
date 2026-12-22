import Link from "next/link";
import type { Locale } from "../../../lib/i18n/locale";
import {
	type Bilingual,
	type GuideBlock,
	type GuideLink,
	guideMeta,
	guideSections,
} from "./guide-content";
import styles from "./HueGuide.module.css";

function pick(text: Bilingual, locale: Locale): string {
	return locale === "vi" ? text[0] : text[1];
}

function blockIdentity(block: GuideBlock): string {
	switch (block.kind) {
		case "p":
			return `p:${block.text[1].slice(0, 40)}`;
		case "callout":
			return `callout:${block.title[1]}`;
		case "steps":
			return `steps:${block.items.map((step) => step.title[1]).join("|")}`;
		case "bullets":
			return `bullets:${block.items.map((item) => item[1]).join("|")}`;
		case "cards":
			return `cards:${block.items.map((card) => card.title[1]).join("|")}`;
		case "links":
			return `links:${block.items.map((link) => link.href).join("|")}`;
	}
}

function GuideHref({ link, locale }: { link: GuideLink; locale: Locale }) {
	const label = pick(link.label, locale);
	if (link.external || /^https?:\/\//.test(link.href))
		return (
			<a href={link.href} target="_blank" rel="noopener noreferrer">
				{label}
				<span aria-hidden="true"> ↗</span>
			</a>
		);
	return (
		<Link href={link.href} prefetch={false}>
			{label}
		</Link>
	);
}

function GuideBlockView({
	block,
	locale,
	blockKey,
}: {
	block: GuideBlock;
	locale: Locale;
	blockKey: string;
}) {
	const buttonsLabel = pick(guideMeta.buttonsLabel, locale);
	switch (block.kind) {
		case "p":
			return <p className={styles.paragraph}>{pick(block.text, locale)}</p>;
		case "callout":
			return (
				<aside
					className={styles.callout}
					data-tone={block.tone}
					aria-label={pick(block.title, locale)}
				>
					<p className={styles.calloutTitle}>
						<strong>{pick(block.title, locale)}</strong>
					</p>
					<p>{pick(block.text, locale)}</p>
				</aside>
			);
		case "bullets":
			return (
				<ul className={styles.bullets}>
					{block.items.map((item) => (
						<li key={`${blockKey}-${item[1]}`}>{pick(item, locale)}</li>
					))}
				</ul>
			);
		case "steps":
			return (
				<ol className={styles.steps}>
					{block.items.map((step, index) => (
						<li
							key={`${blockKey}-${step.title[1]}`}
							className={styles.step}
							data-step={index + 1}
						>
							<h3>{pick(step.title, locale)}</h3>
							<p>{pick(step.text, locale)}</p>
							{step.controls && step.controls.length > 0 ? (
								<div className={styles.controls}>
									<span className={styles.controlsLabel}>{buttonsLabel}</span>
									<span className={styles.controlList}>
										{step.controls.map((control) => (
											<span
												key={`${blockKey}-${step.title[1]}-${control[1]}`}
												className={styles.controlChip}
											>
												{pick(control, locale)}
											</span>
										))}
									</span>
								</div>
							) : null}
						</li>
					))}
				</ol>
			);
		case "cards":
			return (
				<div className={styles.cards}>
					{block.items.map((card) => (
						<div key={`${blockKey}-${card.title[1]}`} className={styles.card}>
							<h3>{pick(card.title, locale)}</h3>
							{card.meta ? (
								<p className={styles.cardMeta}>{pick(card.meta, locale)}</p>
							) : null}
							<p>{pick(card.text, locale)}</p>
						</div>
					))}
				</div>
			);
		case "links":
			return (
				<ul
					className={styles.linkGrid}
					aria-label={pick(guideMeta.linksLabel, locale)}
				>
					{block.items.map((link) => (
						<li key={`${blockKey}-${link.href}-${link.label[1]}`}>
							<GuideHref link={link} locale={locale} />
						</li>
					))}
				</ul>
			);
	}
}

export function HueGuide({ locale }: { locale: Locale }) {
	const tocLabel = pick(guideMeta.tocLabel, locale);
	const backToTop = pick(guideMeta.backToTop, locale);
	return (
		<main
			id="main-content"
			className={`read-page ${styles.page}`}
			tabIndex={-1}
			lang={locale}
		>
			<article className={styles.sheet}>
				<header className={styles.hero}>
					<p className={styles.eyebrow}>{pick(guideMeta.eyebrow, locale)}</p>
					<h1>{pick(guideMeta.title, locale)}</h1>
					<p className={styles.lede}>{pick(guideMeta.lede, locale)}</p>
					<p className={styles.note}>{pick(guideMeta.note, locale)}</p>
				</header>

				<nav className={styles.toc} aria-label={tocLabel}>
					<h2>{pick(guideMeta.tocTitle, locale)}</h2>
					<ol className={styles.tocList}>
						{guideSections.map((section, index) => (
							<li key={section.id}>
								<a href={`#${section.id}`}>
									<span className={styles.tocIndex} aria-hidden="true">
										{String(index + 1).padStart(2, "0")}
									</span>
									<span>{pick(section.nav, locale)}</span>
								</a>
							</li>
						))}
					</ol>
				</nav>

				{guideSections.map((section) => (
					<section
						key={section.id}
						id={section.id}
						className={styles.section}
						aria-labelledby={`${section.id}-title`}
					>
						<p className={styles.kicker}>{pick(section.kicker, locale)}</p>
						<h2 id={`${section.id}-title`}>{pick(section.title, locale)}</h2>
						{section.lede ? (
							<p className={styles.sectionLede}>{pick(section.lede, locale)}</p>
						) : null}
						{section.blocks.map((block) => {
							const key = blockIdentity(block);
							return (
								<GuideBlockView
									key={`${section.id}-${key}`}
									block={block}
									locale={locale}
									blockKey={`${section.id}-${key}`}
								/>
							);
						})}
						<p className={styles.backTopRow}>
							<a href="#main-content" className={styles.backTop}>
								{backToTop} ↑
							</a>
						</p>
					</section>
				))}

				<footer className={styles.footerNote}>
					<p>{pick(guideMeta.footer, locale)}</p>
				</footer>
			</article>
		</main>
	);
}
