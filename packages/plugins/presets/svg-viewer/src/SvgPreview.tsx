import type { PluginFilePreviewProps } from "@centfox-org/plugin-sdk";
import { useTranslation } from "@centfox-org/plugin-sdk";
import { Button } from "@centfox-org/ui";
import type { JSX, PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	computeTextRange,
	describeRegion,
	type NormalizedRegion,
	parseSvgViewBox,
	regionFromPoints,
} from "./selection";

type LoadState =
	| { status: "loading" }
	| { status: "error"; message: string }
	| { status: "loaded"; text: string };

const CHECKERBOARD: React.CSSProperties = {
	backgroundColor: "var(--muted)",
	backgroundImage:
		"linear-gradient(45deg, color-mix(in srgb, var(--foreground) 8%, transparent) 25%, transparent 25%, transparent 75%, color-mix(in srgb, var(--foreground) 8%, transparent) 75%), linear-gradient(45deg, color-mix(in srgb, var(--foreground) 8%, transparent) 25%, transparent 25%, transparent 75%, color-mix(in srgb, var(--foreground) 8%, transparent) 75%)",
	backgroundSize: "20px 20px",
	backgroundPosition: "0 0, 10px 10px",
};

function formatBytes(bytes: number): string {
	if (!bytes) return "";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function SvgPreview({ file, host }: PluginFilePreviewProps): JSX.Element {
	const { t } = useTranslation();
	const [state, setState] = useState<LoadState>({ status: "loading" });
	const [mode, setMode] = useState<"preview" | "source">("preview");
	const [zoom, setZoom] = useState(1);
	const [selectMode, setSelectMode] = useState(false);
	const [region, setRegion] = useState<NormalizedRegion | null>(null);
	const [drag, setDrag] = useState<{
		a: { x: number; y: number };
		b: { x: number; y: number };
	} | null>(null);
	const [sent, setSent] = useState(false);
	const [pendingText, setPendingText] = useState<{
		text: string;
		range: ReturnType<typeof computeTextRange>;
	} | null>(null);
	const imageWrapRef = useRef<HTMLDivElement | null>(null);
	const sourceRef = useRef<HTMLPreElement | null>(null);

	useEffect(() => {
		let cancelled = false;
		setMode("preview");
		setZoom(1);
		setSelectMode(false);
		setRegion(null);
		setPendingText(null);
		setSent(false);
		const load = (initial: boolean) => {
			if (initial) setState({ status: "loading" });
			file
				.readText()
				.then((text) => {
					if (!cancelled) setState({ status: "loaded", text });
				})
				.catch(() => {
					if (!cancelled) setState({ status: "error", message: t("error.read") });
				});
		};
		load(true);
		// Live-update: re-read whenever the file changes on disk.
		const watcher = file.watch(() => load(false));
		return () => {
			cancelled = true;
			watcher.dispose();
		};
	}, [file, t]);

	const dataUrl = useMemo(() => {
		if (state.status !== "loaded") return "";
		return `data:image/svg+xml;utf8,${encodeURIComponent(state.text)}`;
	}, [state]);

	const viewBox = useMemo(
		() => (state.status === "loaded" ? parseSvgViewBox(state.text) : null),
		[state],
	);

	const normalizedPoint = (event: ReactPointerEvent) => {
		const wrap = imageWrapRef.current;
		if (!wrap) return null;
		const rect = wrap.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) return null;
		return {
			x: (event.clientX - rect.left) / rect.width,
			y: (event.clientY - rect.top) / rect.height,
		};
	};

	const sendRegion = async () => {
		if (!host?.sendToAgent || !region) return;
		await host.sendToAgent({
			kind: "image-region",
			region,
			text: describeRegion(region, viewBox),
		});
		setSent(true);
	};

	const captureSourceSelection = () => {
		if (!host?.sendToAgent || state.status !== "loaded" || !sourceRef.current) return;
		const selection = window.getSelection();
		if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
			setPendingText(null);
			return;
		}
		const range = selection.getRangeAt(0);
		if (!sourceRef.current.contains(range.commonAncestorContainer)) return;
		const prefix = document.createRange();
		prefix.selectNodeContents(sourceRef.current);
		prefix.setEnd(range.startContainer, range.startOffset);
		const startOffset = prefix.toString().length;
		const text = selection.toString();
		setPendingText(
			text.trim() === ""
				? null
				: { text, range: computeTextRange(state.text, startOffset, startOffset + text.length) },
		);
	};

	const tab =
		"cursor-pointer rounded-[7px] px-[10px] py-[4px] text-[12px] font-semibold transition-colors";
	const tabActive = "bg-[var(--background)] text-[var(--foreground)] shadow-[var(--shadow-sm)]";
	const tabIdle = "text-[var(--muted-foreground)] hover:text-[var(--foreground)]";
	const dragRegion = drag ? regionFromPoints(drag.a, drag.b) : null;
	const shownRegion = dragRegion ?? region;

	return (
		<div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--background)] font-[var(--font-sans)]">
			<div className="flex shrink-0 flex-wrap items-center gap-[8px] border-b border-[color-mix(in_srgb,var(--border)_50%,transparent)] px-[10px] py-[7px]">
				<div className="flex items-center gap-[2px] rounded-[9px] bg-[var(--muted)] p-[2px]">
					<button
						type="button"
						className={`${tab} ${mode === "preview" ? tabActive : tabIdle}`}
						onClick={() => setMode("preview")}
					>
						{t("tab.rendered")}
					</button>
					<button
						type="button"
						className={`${tab} ${mode === "source" ? tabActive : tabIdle}`}
						onClick={() => setMode("source")}
					>
						{t("tab.source")}
					</button>
				</div>

				{mode === "preview" && (
					<div className="flex items-center gap-[2px]">
						<Button
							type="button"
							variant="ghost"
							size="icon-xs"
							title={t("action.zoomOut")}
							onClick={() => setZoom((z) => Math.max(0.1, +(z - 0.25).toFixed(2)))}
						>
							−
						</Button>
						<Button
							type="button"
							variant="ghost"
							size="xs"
							className="min-w-[44px] tabular-nums"
							title={t("action.resetZoom")}
							onClick={() => setZoom(1)}
						>
							{Math.round(zoom * 100)}%
						</Button>
						<Button
							type="button"
							variant="ghost"
							size="icon-xs"
							title={t("action.zoomIn")}
							onClick={() => setZoom((z) => Math.min(8, +(z + 0.25).toFixed(2)))}
						>
							+
						</Button>
					</div>
				)}

				{mode === "preview" && host?.sendToAgent && (
					<div className="flex items-center gap-[4px]">
						<Button
							type="button"
							variant={selectMode ? "secondary" : "ghost"}
							size="xs"
							aria-pressed={selectMode}
							onClick={() => setSelectMode((value) => !value)}
						>
							{t("action.selectRegion")}
						</Button>
						{region && (
							<>
								<Button type="button" variant="secondary" size="xs" onClick={sendRegion}>
									{sent ? t("action.regionSent") : t("action.sendRegion")}
								</Button>
								<Button
									type="button"
									variant="ghost"
									size="xs"
									onClick={() => {
										setRegion(null);
										setSent(false);
									}}
								>
									{t("action.clearRegion")}
								</Button>
							</>
						)}
					</div>
				)}
				{mode === "source" && host?.sendToAgent && pendingText && (
					<Button
						type="button"
						variant="secondary"
						size="xs"
						onClick={async () => {
							await host.sendToAgent?.({
								kind: "selection",
								text: pendingText.text,
								range: pendingText.range,
							});
							setPendingText(null);
						}}
					>
						{t("action.sendSelection", { count: pendingText.text.length })}
					</Button>
				)}

				<div className="ml-auto flex items-center gap-[8px] text-[11px] text-[var(--muted-foreground)]">
					{viewBox && (
						<span className="tabular-nums">
							{viewBox.width}×{viewBox.height}
						</span>
					)}
					<span className="rounded-full bg-[var(--muted)] px-[7px] py-[2px] font-bold tracking-wider uppercase">
						svg
					</span>
					{file.size > 0 && <span className="tabular-nums">{formatBytes(file.size)}</span>}
				</div>
			</div>

			<div className="min-h-0 flex-1 overflow-hidden">
				{state.status === "loading" && (
					<div className="flex h-full items-center justify-center text-[13px] text-[var(--muted-foreground)]">
						{t("state.loading")}
					</div>
				)}
				{state.status === "error" && (
					<div className="flex h-full items-center justify-center text-[13px] text-[var(--destructive)]">
						{state.message}
					</div>
				)}
				{state.status === "loaded" &&
					(mode === "preview" ? (
						<div
							className="flex h-full w-full items-center justify-center overflow-auto p-[20px]"
							style={CHECKERBOARD}
						>
							<div
								ref={imageWrapRef}
								className="relative shrink-0"
								style={{
									width: `${zoom * 100}%`,
									cursor: selectMode ? "crosshair" : undefined,
									touchAction: selectMode ? "none" : undefined,
								}}
								onPointerDown={(event) => {
									if (!selectMode || event.button !== 0) return;
									const point = normalizedPoint(event);
									if (!point) return;
									event.preventDefault();
									event.currentTarget.setPointerCapture(event.pointerId);
									setSent(false);
									setDrag({ a: point, b: point });
								}}
								onPointerMove={(event) => {
									if (!drag) return;
									const point = normalizedPoint(event);
									if (point) setDrag((current) => (current ? { ...current, b: point } : current));
								}}
								onPointerUp={() => {
									if (!drag) return;
									const next = regionFromPoints(drag.a, drag.b);
									setDrag(null);
									if (next) {
										setRegion(next);
										setSelectMode(false);
									}
								}}
							>
								<img
									src={dataUrl}
									alt={file.name}
									className="block w-full max-w-none select-none"
									style={{ height: "auto" }}
									draggable={false}
								/>
								{shownRegion && (
									<div
										aria-hidden
										className="pointer-events-none absolute border-2 border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_15%,transparent)]"
										style={{
											left: `${shownRegion.x * 100}%`,
											top: `${shownRegion.y * 100}%`,
											width: `${shownRegion.width * 100}%`,
											height: `${shownRegion.height * 100}%`,
										}}
									/>
								)}
							</div>
						</div>
					) : (
						<pre
							ref={sourceRef}
							onMouseUp={captureSourceSelection}
							onKeyUp={captureSourceSelection}
							className="h-full overflow-auto bg-[var(--card)] p-[16px] text-[12px] leading-[1.6] text-[var(--foreground)]"
						>
							<code>{state.text}</code>
						</pre>
					))}
			</div>
		</div>
	);
}
