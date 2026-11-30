"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MessageKey } from "../../lib/i18n";
import type { DriveTimeResult } from "./drive-time";

type Status =
	| { kind: "idle" | "pending" }
	| { kind: "ready"; result: DriveTimeResult }
	| { kind: "error"; message: MessageKey };

export function useDriveTime() {
	const [status, setStatus] = useState<Status>({ kind: "idle" });
	const active = useRef<AbortController | null>(null);
	useEffect(() => () => active.current?.abort(), []);

	const clear = useCallback(() => {
		active.current?.abort();
		active.current = null;
		setStatus({ kind: "idle" });
	}, []);

	async function calculate(origin: { longitude: number; latitude: number }) {
		active.current?.abort();
		const request = new AbortController();
		active.current = request;
		setStatus({ kind: "pending" });
		try {
			const response = await fetch("/api/site-visit/drive-time", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					longitude: origin.longitude,
					latitude: origin.latitude,
				}),
				signal: request.signal,
			});
			if (!response.ok) {
				const message =
					response.status === 422
						? "driveTime.noRoad"
						: response.status === 429
							? "driveTime.rateLimited"
							: "driveTime.error";
				if (!request.signal.aborted) setStatus({ kind: "error", message });
				return;
			}
			const result = (await response.json()) as DriveTimeResult;
			if (!request.signal.aborted) setStatus({ kind: "ready", result });
		} catch {
			if (!request.signal.aborted)
				setStatus({ kind: "error", message: "driveTime.error" });
		} finally {
			if (active.current === request) active.current = null;
		}
	}

	return { status, calculate, clear };
}
