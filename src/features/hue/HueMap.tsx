"use client";

import "wemap-gl-js/wemap-gl.css";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MapProps, Selection } from "./model";
import {
	WemapUnsupportedError,
	createWemapRenderer,
	wemapFindFeature,
	type WemapHit,
	type WemapRenderer,
} from "./wemap-map";

type Status = "loading" | "ready" | "unsupported" | "error";

const attribution = [
	{
		label: "© OpenStreetMap contributors · ODbL 1.0",
		href: "https://www.openstreetmap.org/copyright",
	},
	{
		label: "Ranh giới: OCHA HDX · CC BY 3.0 IGO",
		href: "https://data.humdata.org/dataset/cod-ab-vnm",
	},
	{
		label: "Dân số: hồ sơ sắp nhập 2025",
		href: "https://sapnhap.bando.com.vn/",
	},
];

const copy: Record<Exclude<Status, "ready">, string> = {
	loading: "Đang dựng bản đồ…",
	unsupported: "Trình duyệt này không hỗ trợ bản đồ WebGL.",
	error: "Không dựng được bản đồ. Bảng danh sách bên cạnh vẫn dùng được.",
};

/**
 * The Huế city map. It draws only the GeoJSON handed in by the page, so it needs
 * no map key and makes no tile request; everything local stays selectable.
 */
export function HueMap({ data, visible, selection, onSelect }: MapProps) {
	const frame = useRef<HTMLDivElement>(null);
	const surface = useRef<HTMLDivElement>(null);
	const renderer = useRef<WemapRenderer | null>(null);
	const [status, setStatus] = useState<Status>("loading");
	const [failed, setFailed] = useState(false);

	const dataRef = useRef(data);
	const visibleRef = useRef(visible);
	const selectionRef = useRef(selection);
	const onSelectRef = useRef(onSelect);
	dataRef.current = data;
	visibleRef.current = visible;
	selectionRef.current = selection;
	onSelectRef.current = onSelect;

	const hit = useCallback(({ dataset, id }: WemapHit) => {
		if (!id) {
			onSelectRef.current(null);
			return;
		}
		// Match the id against the untouched source data, not the tiled copy.
		const feature = wemapFindFeature(dataRef.current, dataset, id);
		if (feature) onSelectRef.current({ dataset, feature } as Selection);
	}, []);

	useEffect(() => {
		const element = surface.current;
		if (!element) return;
		let cancelled = false;
		let observer: ResizeObserver | undefined;
		let instance: WemapRenderer | null = null;
		setStatus("loading");
		setFailed(false);

		void createWemapRenderer(element, {
			data: dataRef.current,
			visible: visibleRef.current,
			onHit: (event) => {
				if (!cancelled) hit(event);
			},
		})
			.then((renderer_) => {
				if (cancelled) {
					renderer_.dispose();
					return;
				}
				instance = renderer_;
				renderer.current = renderer_;
				if (selectionRef.current) renderer_.setSelection(selectionRef.current);
				observer = new ResizeObserver(() => renderer_.resize());
				observer.observe(element);
				setStatus("ready");
			})
			.catch((error: unknown) => {
				if (cancelled) return;
				setFailed(
					error instanceof Error && error.name === "WemapUnsupportedError",
				);
				setStatus(
					error instanceof WemapUnsupportedError ? "unsupported" : "error",
				);
			});

		return () => {
			cancelled = true;
			observer?.disconnect();
			instance?.dispose();
			renderer.current = null;
		};
	}, [hit]);

	useEffect(() => {
		renderer.current?.setData(data);
	}, [data]);

	useEffect(() => {
		renderer.current?.setVisible(visible);
	}, [visible]);

	useEffect(() => {
		if (status === "ready") renderer.current?.setSelection(selection);
	}, [selection, status]);

	const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		if (event.key === "+" || event.key === "=") {
			event.preventDefault();
			renderer.current?.zoomBy(1);
		} else if (event.key === "-" || event.key === "_") {
			event.preventDefault();
			renderer.current?.zoomBy(-1);
		} else if (event.key === "0") {
			event.preventDefault();
			onSelectRef.current(null);
			renderer.current?.fitCity();
		} else if (event.key === "Escape") {
			onSelectRef.current(null);
		}
	};

	const fallbackText = status === "ready" ? null : copy[status];
	const showFallback = fallbackText !== null;

	return (
		<div
			ref={frame}
			onKeyDown={onKeyDown}
			role="group"
			aria-label="Bản đồ toàn thành phố Huế"
			style={{
				position: "relative",
				display: "flex",
				flexDirection: "column",
				inlineSize: "100%",
				blockSize: "100%",
				minBlockSize: "18rem",
			}}
		>
			<p
				style={{
					margin: 0,
					padding: "0.35rem 0.5rem",
					fontSize: "0.72rem",
					color: "#3f4c58",
					background: "#eef3f6",
				}}
			>
				Phím + và − để phóng to, thu nhỏ; phím 0 để về toàn thành phố.
			</p>
			<div
				ref={surface}
				aria-hidden={showFallback}
				style={{
					position: "relative",
					flex: 1,
					minBlockSize: "14rem",
					background: "#eef3f6",
					opacity: showFallback ? 0 : 1,
				}}
			/>
			{showFallback && (
				<p
					role="status"
					aria-live="polite"
					style={{
						position: "absolute",
						inset: "3rem 1rem auto",
						margin: 0,
						padding: "0.75rem",
						borderRadius: "0.5rem",
						background: "#ffffff",
						color: "#1c2b3a",
						fontSize: "0.85rem",
					}}
					data-map-status={failed ? "failed" : status}
				>
					{fallbackText}
				</p>
			)}
			<p
				style={{
					display: "flex",
					flexWrap: "wrap",
					gap: "0.15rem 0.75rem",
					margin: 0,
					padding: "0.25rem 0.5rem",
					fontSize: "0.7rem",
					color: "#3f4c58",
				}}
			>
				{attribution.map((link) => (
					<a
						key={link.href}
						href={link.href}
						target="_blank"
						rel="noreferrer"
						style={{ color: "inherit" }}
					>
						{link.label}
					</a>
				))}
			</p>
		</div>
	);
}
