import type { StudyPage } from "./studies/study";

export type HuePage = StudyPage | "map";

function Canvas() {
	return (
		<div className="hue-loading-canvas">
			<div className="skeleton skeleton-field" />
			<div className="skeleton skeleton-line skeleton-line--tiny" />
		</div>
	);
}

export function HueSkeleton({ page }: { page: HuePage }) {
	return (
		<div aria-hidden="true" data-hue-loading={page}>
			{page === "map" || page === "heritage" ? (
				<Canvas />
			) : page === "compare" ? (
				<>
					<div className="skeleton skeleton-field" />
					<div className="hue-loading-pair">
						<Canvas />
						<Canvas />
					</div>
				</>
			) : (
				<>
					{page === "atlas" ? (
						<div className="hue-loading-kpis">
							<div />
							<div />
							<div />
							<div />
						</div>
					) : page === "customers" ? (
						<div className="skeleton skeleton-title" />
					) : null}
					<div className="study-grid">
						<div className="study-map">
							<Canvas />
						</div>
						<div className="study-panel skeleton-stack">
							<div className="skeleton skeleton-title" />
							<div className="skeleton skeleton-field" />
							<div className="skeleton skeleton-line" />
							<div className="skeleton skeleton-line skeleton-line--short" />
							<div className="skeleton skeleton-panel" />
						</div>
					</div>
				</>
			)}
		</div>
	);
}
