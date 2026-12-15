import { useEffect, useRef, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";

// The parent keys this panel by location. No files, URLs or consent survive a change of point.
export function LocalMedia({ place }: { place: string }) {
	const vi = useLocale() === "vi";
	const [allowed, setAllowed] = useState(false);
	return (
		<details
			className="hue-local-media"
			onToggle={(e) => {
				if (!e.currentTarget.open) setAllowed(false);
			}}
		>
			<summary>
				{vi ? "Tư liệu tại điểm" : "Local media at"} · {place}
			</summary>
			<p>
				{vi
					? "Chưa có tư liệu được phép công bố. Đối chiếu hai ảnh cạnh nhau, không căn chỉnh. Điểm ghi âm không phải lịch biểu diễn. Đóng mục này để xóa bản xem thử."
					: "No licensed public media. Compare two photos side by side without alignment. A recording site is not a performance listing. Close to clear this preview."}
			</p>
			<a href="https://ich.unesco.org/en/RL/nha-nhac-vietnamese-court-music-00074">
				UNESCO · Nhã nhạc
			</a>
			<label>
				<input
					type="checkbox"
					checked={allowed}
					onChange={(e) => setAllowed(e.target.checked)}
				/>
				{vi
					? "Tôi được phép dùng những tệp này, kể cả sự đồng ý của người ghi hình, ghi âm và biểu diễn. Chỉ xem trên thiết bị."
					: "I have permission to use these files, including consent of creators and performers. Device preview only."}
			</label>
			{allowed && <Preview vi={vi} />}
		</details>
	);
}
function Photo({ label }: { label: string }) {
	const [url, setUrl] = useState("");
	useEffect(
		() => () => {
			if (url) URL.revokeObjectURL(url);
		},
		[url],
	);
	return (
		<label>
			{label}
			<input
				type="file"
				accept="image/png,image/jpeg,image/webp"
				onChange={(e) => {
					const f = e.target.files?.[0];
					setUrl(
						f && ["image/png", "image/jpeg", "image/webp"].includes(f.type)
							? URL.createObjectURL(f)
							: "",
					);
				}}
			/>
			{url && (
				<span
					role="img"
					aria-label={label}
					style={{
						display: "block",
						height: "15rem",
						background: `center / contain no-repeat url(${url})`,
					}}
				/>
			)}
		</label>
	);
}
function Preview({ vi }: { vi: boolean }) {
	const [credit, setCredit] = useState("");
	const [caption, setCaption] = useState("");
	const [file, setFile] = useState<File>();
	const [playing, setPlaying] = useState(false);
	const [failed, setFailed] = useState(false);
	const active = useRef<AudioContext | null>(null);
	useEffect(
		() => () => {
			void active.current?.close();
			active.current = null;
		},
		[],
	);
	function stop() {
		void active.current?.close();
		active.current = null;
		setPlaying(false);
	}
	async function play() {
		setFailed(false);
		setPlaying(true);
		let ctx: AudioContext | undefined;
		try {
			if (
				!file ||
				!file.type.startsWith("audio/") ||
				file.size > 10 * 1024 * 1024
			)
				throw Error();
			ctx = new AudioContext();
			active.current = ctx;
			await ctx.resume();
			const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
			if (active.current !== ctx) return;
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.connect(ctx.destination);
			source.onended = () => {
				if (active.current === ctx) stop();
			};
			source.start();
		} catch {
			if (ctx && active.current !== ctx) return;
			stop();
			setFailed(true);
		}
	}
	return (
		<>
			<label>
				{vi
					? "Tác giả, người diễn, ngày, nguồn và quyền sử dụng"
					: "Creator, performers, dates, source and licence"}
				<input
					type="text"
					value={credit}
					onChange={(e) => {
						stop();
						if (!e.target.value.trim()) {
							setFile(undefined);
							setCaption("");
						}
						setCredit(e.target.value);
					}}
				/>
			</label>
			{credit.trim() && (
				<>
					<div className="hue-heritage-dates">
						<Photo label={vi ? "Ảnh tư liệu" : "Archive photo"} />
						<Photo label={vi ? "Ảnh hiện nay" : "Current photo"} />
					</div>
					<label>
						{vi
							? "Lời chép hoặc mô tả âm thanh"
							: "Transcript or sound description"}
						<textarea
							value={caption}
							onChange={(e) => {
								stop();
								setCaption(e.target.value);
							}}
						/>
					</label>
					<label>
						{vi ? "Bản ghi (tối đa 10 MiB)" : "Recording (up to 10 MiB)"}
						<input
							type="file"
							accept="audio/*"
							onChange={(e) => {
								stop();
								setFile(e.target.files?.[0]);
								setFailed(false);
							}}
						/>
					</label>
					<button
						type="button"
						disabled={!file || !caption.trim()}
						onClick={playing ? stop : play}
					>
						{playing
							? vi
								? "Dừng phát"
								: "Stop playback"
							: vi
								? "Nghe bản ghi"
								: "Play recording"}
					</button>
					{failed && (
						<p role="alert">
							{vi
								? "Không đọc được bản ghi. Kiểm tra loại tệp và dung lượng."
								: "Cannot play recording. Check its format and size."}
						</p>
					)}
				</>
			)}
		</>
	);
}
