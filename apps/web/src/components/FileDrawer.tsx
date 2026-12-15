import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, Download, ExternalLink, File, Folder, X } from "lucide-react";
import type { RemoteFileEntry, RemoteFileInfo } from "@centfox/remote-control";
import {
	breadcrumbs,
	bytesToBase64,
	type DownloadedFile,
	FilePreviewError,
	formatBytes,
	previewKind,
} from "../lib/files";
import { classifyError } from "../lib/errors";
import type { MessageKey } from "../lib/i18n";
import type { AppStore } from "../lib/store";
import { LazyMarkdown } from "./LazyMarkdown";

interface FileDrawerProps {
	readonly t: Record<MessageKey, string>;
	readonly store: AppStore;
	/** 转写路径直达：打开即 stat 探活后预览该文件。 */
	readonly initialPath?: string;
	readonly onClose: () => void;
}

type View =
	| { readonly kind: "browse"; readonly path: string; readonly entries: readonly RemoteFileEntry[] }
	| { readonly kind: "preview"; readonly info: RemoteFileInfo; readonly file: DownloadedFile };

/**
 * 文件只读预览抽屉：目录浏览 + 按 mime 分发预览。
 * HTML 按文本不内联渲染（凭据在 localStorage，防 XSS）；
 * PDF 走 Blob 新标签/下载，不用 iframe（CSP object-src 'none'）。
 */
export function FileDrawer({ t, store, initialPath, onClose }: FileDrawerProps) {
	const [view, setView] = useState<View | undefined>();
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | undefined>();
	const retryRef = useRef<(() => void) | undefined>(undefined);
	const [progress, setProgress] = useState<{ received: number; total: number } | undefined>();
	const abortRef = useRef<AbortController | undefined>(undefined);
	const browsePathRef = useRef("");

	const browse = useCallback(
		async (path: string) => {
			abortRef.current?.abort();
			setLoading(true);
			setError(undefined);
			setProgress(undefined);
			try {
				const result = await store.listFiles(path || undefined);
				if (!result) {
					setError(t.filesUnavailable);
					return;
				}
				browsePathRef.current = result.path;
				const entries = [...result.entries].sort((a, b) =>
					a.isDirectory === b.isDirectory ? a.name.localeCompare(b.name) : a.isDirectory ? -1 : 1,
				);
				setView({ kind: "browse", path: result.path, entries });
			} catch (err) {
				retryRef.current = () => void browse(path);
				setError(fileErrorText(t, err));
			} finally {
				setLoading(false);
			}
		},
		[store, t],
	);

	const preview = useCallback(
		async (path: string) => {
			abortRef.current?.abort();
			const controller = new AbortController();
			abortRef.current = controller;
			setLoading(true);
			setError(undefined);
			setProgress(undefined);
			try {
				const info = await store.statFile(path);
				if (!info) {
					setError(t.filesNotFound);
					return;
				}
				if (info.isDirectory) {
					await browse(info.path);
					return;
				}
				const file = await store.readFile(info.path, {
					signal: controller.signal,
					onProgress: setProgress,
				});
				if (!file) {
					setError(t.filesUnavailable);
					return;
				}
				setView({ kind: "preview", info, file });
			} catch (err) {
				if (err instanceof FilePreviewError && err.code === "cancelled") return;
				retryRef.current = () => void preview(path);
				setError(
					err instanceof FilePreviewError && err.code === "too_large" ? t.filesTooLarge : fileErrorText(t, err),
				);
			} finally {
				if (abortRef.current === controller) setLoading(false);
				setProgress(undefined);
			}
		},
		[store, t, browse],
	);

	useEffect(() => {
		if (initialPath) void preview(initialPath);
		else void browse("");
		return () => abortRef.current?.abort();
		// 只在抽屉打开时跑一次；initialPath 变化由父组件 key 重挂载处理。
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const currentPath = view?.kind === "browse" ? view.path : browsePathRef.current;

	return (
		<div className="file-drawer-backdrop" onClick={onClose}>
			<aside
				className="file-drawer"
				role="dialog"
				aria-modal="true"
				aria-label={t.filesTitle}
				onClick={(event) => event.stopPropagation()}
			>
				<header className="file-drawer-head">
					<strong>{view?.kind === "preview" ? view.info.name : t.filesTitle}</strong>
					<button type="button" className="icon-btn" onClick={onClose} aria-label={t.closeFiles}>
						<X size={16} aria-hidden />
					</button>
				</header>
				<nav className="file-crumbs" aria-label={t.filesTitle}>
					{breadcrumbs(currentPath, t.filesRoot).map((crumb, index, all) => (
						<span key={`${crumb.path}-${index}`}>
							{index > 0 ? <ChevronRight size={13} aria-hidden /> : null}
							<button
								type="button"
								className="crumb"
								disabled={index === all.length - 1 && view?.kind === "browse"}
								onClick={() => void browse(crumb.path)}
							>
								{crumb.label}
							</button>
						</span>
					))}
				</nav>
				<div className="file-drawer-body">
					{loading ? (
						<p className="muted center" role="status">
							{t.filesLoading}
							{progress && progress.total > 0
								? ` ${formatBytes(progress.received)} / ${formatBytes(progress.total)}`
								: ""}
						</p>
					) : error ? (
						<div className="center">
							<p className="error" role="alert">
								{error}
							</p>
							{retryRef.current ? (
								<button type="button" className="ghost" onClick={() => retryRef.current?.()}>
									{t.retry}
								</button>
							) : null}
							<button type="button" className="ghost" onClick={() => void browse(browsePathRef.current)}>
								{t.backToFiles}
							</button>
						</div>
					) : view?.kind === "browse" ? (
						view.entries.length === 0 ? (
							<p className="muted center">{t.filesEmpty}</p>
						) : (
							<ul className="file-list">
								{view.entries.map((entry) => (
									<li key={entry.path}>
										<button
											type="button"
											className="file-row"
											onClick={() => void (entry.isDirectory ? browse(entry.path) : preview(entry.path))}
										>
											{entry.isDirectory ? <Folder size={16} aria-hidden /> : <File size={16} aria-hidden />}
											<span className="file-name">{entry.name}</span>
											{!entry.isDirectory ? (
												<span className="muted small">{formatBytes(entry.size)}</span>
											) : null}
										</button>
									</li>
								))}
							</ul>
						)
					) : view?.kind === "preview" ? (
						<FilePreview t={t} info={view.info} file={view.file} />
					) : null}
				</div>
			</aside>
		</div>
	);
}

function FilePreview({
	t,
	info,
	file,
}: {
	readonly t: Record<MessageKey, string>;
	readonly info: RemoteFileInfo;
	readonly file: DownloadedFile;
}) {
	const kind = previewKind(file.mimeType, info.name);
	const [blobUrl, setBlobUrl] = useState<string | undefined>();
	useEffect(() => {
		if (kind !== "image" && kind !== "pdf" && kind !== "binary") return;
		const url = URL.createObjectURL(new Blob([file.bytes.buffer as ArrayBuffer], { type: file.mimeType }));
		setBlobUrl(url);
		return () => URL.revokeObjectURL(url);
	}, [file, kind]);
	// 内联图片走 data:：CSP img-src 不放 blob:（实测会被拦），data: 在白名单内。
	const imageDataUrl =
		kind === "image" ? `data:${file.mimeType};base64,${bytesToBase64(file.bytes)}` : undefined;

	const text = kind === "markdown" || kind === "text" ? new TextDecoder().decode(file.bytes) : undefined;
	const isHtml = /\.html?$/i.test(info.name) || file.mimeType === "text/html";

	return (
		<div className="file-preview">
			<div className="file-meta muted small">
				<span>{info.displayPath}</span>
				<span>
					{formatBytes(file.totalSize)} · {file.mimeType}
				</span>
			</div>
			{kind === "markdown" && text !== undefined ? <LazyMarkdown content={text} className="md" /> : null}
			{kind === "text" && text !== undefined ? (
				<>
					{isHtml ? <p className="muted small">{t.filesHtmlNote}</p> : null}
					<pre className="file-text">{text}</pre>
				</>
			) : null}
			{kind === "image" && imageDataUrl ? <img className="file-image" src={imageDataUrl} alt={info.name} /> : null}
			{kind === "pdf" ? <p className="muted">{t.filesBinaryNote}</p> : null}
			{kind === "binary" ? <p className="muted">{t.filesBinaryNote}</p> : null}
			<div className="file-actions">
				{blobUrl && (kind === "pdf" || kind === "image") ? (
					<a className="ghost file-action" href={blobUrl} target="_blank" rel="noreferrer">
						<ExternalLink size={14} aria-hidden /> {t.filesOpenNewTab}
					</a>
				) : null}
				<DownloadButton t={t} info={info} file={file} />
			</div>
		</div>
	);
}

function DownloadButton({
	t,
	info,
	file,
}: {
	readonly t: Record<MessageKey, string>;
	readonly info: RemoteFileInfo;
	readonly file: DownloadedFile;
}) {
	function download() {
		const url = URL.createObjectURL(new Blob([file.bytes.buffer as ArrayBuffer], { type: file.mimeType }));
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = info.name;
		anchor.click();
		setTimeout(() => URL.revokeObjectURL(url), 10_000);
	}
	return (
		<button type="button" className="ghost file-action" onClick={download}>
			<Download size={14} aria-hidden /> {t.filesDownload}
		</button>
	);
}

/** 超时/断线别报「文件被删」：按错误分类给文案，只有桌面明确 not_found 才说不存在。 */
function fileErrorText(t: Record<MessageKey, string>, err: unknown): string {
	const kind = classifyError(err).kind;
	if (kind === "timeout" || kind === "transport-closed" || kind === "link-not-ready" || kind === "peer-offline") {
		return t.filesTimeout;
	}
	if (kind === "not-found") return t.filesNotFound;
	if (kind === "file-unavailable") return t.filesUnavailable;
	return t.filesReadFailed;
}
