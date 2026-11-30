"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { MessageKey } from "../../lib/i18n/index";
import { useI18n } from "../../lib/i18n/provider";
import { projectErrorKey, projectRequest } from "./client";
import { projectToken } from "./contract";
import styles from "./projects.module.css";

export function JoinProject() {
	const { t } = useI18n();
	const router = useRouter();
	const [error, setError] = useState<MessageKey | null>(null);
	const [busy, setBusy] = useState(false);

	async function accept() {
		if (busy) return;
		const parsed = projectToken.safeParse(window.location.hash.slice(1));
		if (!parsed.success) {
			setError("projects.missingInvite");
			return;
		}
		setError(null);
		setBusy(true);
		try {
			const { id } = await projectRequest<{ id: string }>("/join", {
				method: "POST",
				body: { token: parsed.data },
			});
			router.replace(`/projects/${id}`);
		} catch (cause) {
			setError(projectErrorKey(cause));
			setBusy(false);
		}
	}

	return (
		<main id="main-content" className={styles.page} tabIndex={-1}>
			<header className={styles.heading}>
				<h1>{t("projects.joinTitle")}</h1>
				<p>{t("projects.joinHint")}</p>
			</header>
			<div className={styles.actions}>
				<button
					type="button"
					className="btn btn-primary"
					onClick={accept}
					disabled={busy}
				>
					{t("projects.accept")}
				</button>
				<Link className="btn btn-quiet" href="/projects">
					{t("projects.back")}
				</Link>
			</div>
			{error && (
				<p role="alert" className="field-error">
					{t(error)}
				</p>
			)}
		</main>
	);
}
