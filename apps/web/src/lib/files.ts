import { REMOTE_FILE_CHUNK_BYTES, REMOTE_MAX_FILE_BYTES, type RemoteFileChunk } from "@centfox/remote-control";

/**
 * 文件只读预览的纯逻辑：分块拼接、预览分发、面包屑、转写路径提取。
 * 协议层 file.list/stat/read 与桌面 host 已现成，这里只管 Web 侧口径：
 * 单块 ≤700KB、预览上限 10MB、modifiedAt 透传防读到一半文件被改。
 */

export interface DownloadedFile {
	readonly bytes: Uint8Array;
	readonly mimeType: string;
	readonly totalSize: number;
	readonly modifiedAt: number;
}

export interface FileReadProgress {
	readonly received: number;
	readonly total: number;
}

export type FileChunkRequest = (payload: {
	readonly path: string;
	readonly offset: number;
	readonly length: number;
	readonly modifiedAt?: number;
}) => Promise<RemoteFileChunk | undefined>;

export class FilePreviewError extends Error {
	constructor(
		readonly code: "too_large" | "malformed_chunk" | "cancelled",
		message: string,
	) {
		super(message);
		this.name = "FilePreviewError";
	}
}

/** 分块 btoa，避免大数组 spread 爆栈。 */
export function bytesToBase64(bytes: Uint8Array): string {
	let binary = "";
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
	}
	return btoa(binary);
}

export function base64ToBytes(data: string): Uint8Array {
	const binary = atob(data);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

/**
 * 按 offset 顺序拉全部分块并拼接。首块带回 totalSize/modifiedAt/mimeType，
 * 后续请求透传 modifiedAt；桌面若回 file_changed 直接抛给调用方。
 * signal 取消在块间生效（在途请求无法中断，回来后丢弃）。
 */
export async function readFileInChunks(
	request: FileChunkRequest,
	path: string,
	options?: {
		readonly signal?: AbortSignal;
		readonly onProgress?: (progress: FileReadProgress) => void;
	},
): Promise<DownloadedFile> {
	const parts: Uint8Array[] = [];
	let offset = 0;
	let totalSize: number | undefined;
	let modifiedAt: number | undefined;
	let mimeType = "application/octet-stream";
	for (;;) {
		if (options?.signal?.aborted) throw new FilePreviewError("cancelled", "file read cancelled");
		const chunk = await request({
			path,
			offset,
			length: REMOTE_FILE_CHUNK_BYTES,
			...(modifiedAt !== undefined ? { modifiedAt } : {}),
		});
		if (!chunk || chunk.offset !== offset) {
			throw new FilePreviewError("malformed_chunk", "desktop returned a malformed file chunk");
		}
		if (totalSize === undefined) {
			totalSize = chunk.totalSize;
			modifiedAt = chunk.modifiedAt;
			mimeType = chunk.mimeType;
			if (totalSize > REMOTE_MAX_FILE_BYTES) {
				throw new FilePreviewError(
					"too_large",
					`file is ${totalSize} bytes, preview limit is ${REMOTE_MAX_FILE_BYTES}`,
				);
			}
		}
		const bytes = base64ToBytes(chunk.data);
		parts.push(bytes);
		offset += bytes.length;
		options?.onProgress?.({ received: Math.min(offset, totalSize), total: totalSize });
		if (offset >= totalSize) break;
		if (bytes.length === 0) {
			throw new FilePreviewError("malformed_chunk", "desktop returned an empty file chunk before EOF");
		}
	}
	const all = new Uint8Array(totalSize ?? 0);
	let cursor = 0;
	for (const part of parts) {
		all.set(part.subarray(0, Math.min(part.length, all.length - cursor)), cursor);
		cursor += part.length;
		if (cursor >= all.length) break;
	}
	return { bytes: all, mimeType, totalSize: totalSize ?? 0, modifiedAt: modifiedAt ?? 0 };
}

export type FilePreviewKind = "markdown" | "text" | "image" | "pdf" | "binary";

const TEXT_EXTENSIONS = new Set([
	"txt",
	"log",
	"json",
	"jsonc",
	"yaml",
	"yml",
	"toml",
	"ini",
	"cfg",
	"conf",
	"env",
	"ts",
	"tsx",
	"js",
	"jsx",
	"mjs",
	"cjs",
	"css",
	"scss",
	"less",
	"html",
	"htm",
	"xml",
	"py",
	"rb",
	"go",
	"rs",
	"java",
	"kt",
	"swift",
	"c",
	"h",
	"cpp",
	"hpp",
	"cs",
	"php",
	"sh",
	"bash",
	"zsh",
	"fish",
	"sql",
	"csv",
	"tsv",
	"diff",
	"patch",
	"gitignore",
	"dockerfile",
]);

/**
 * 预览分发。HTML 一律按文本（text/html 也不内联渲染）：凭据在
 * localStorage，内联渲染桌面上的 HTML 是 XSS 面，宁可看源码。
 */
export function previewKind(mimeType: string, name: string): FilePreviewKind {
	const ext = name.toLowerCase().split(".").pop() ?? "";
	if (ext === "md" || ext === "markdown" || mimeType === "text/markdown") return "markdown";
	if (mimeType.startsWith("image/")) return "image";
	if (mimeType === "application/pdf" || ext === "pdf") return "pdf";
	if (mimeType.startsWith("text/") || TEXT_EXTENSIONS.has(ext) || name.toLowerCase() === "dockerfile") {
		return "text";
	}
	return "binary";
}

export function formatBytes(size: number): string {
	if (size < 1024) return `${size} B`;
	if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
	return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export interface Breadcrumb {
	readonly label: string;
	/** 传给 file.list 的 canonical path；根目录为 ""。 */
	readonly path: string;
}

/**
 * 面包屑只拆桌面给的 canonical path（相对 cwd 的相对路径、~/… 或绝对），
 * 不自己拼新路径语义：每级 path 是原 path 的前缀截断，桌面认。
 */
export function breadcrumbs(path: string, rootLabel: string): Breadcrumb[] {
	const crumbs: Breadcrumb[] = [{ label: rootLabel, path: "" }];
	if (!path) return crumbs;
	const isHome = path === "~" || path.startsWith("~/");
	const isAbsolute = path.startsWith("/");
	const segments = path.split("/").filter((segment) => segment.length > 0 && segment !== "~");
	let current = isHome ? "~" : "";
	if (isHome) crumbs.push({ label: "~", path: "~" });
	for (const segment of segments) {
		current = current ? `${current}/${segment}` : isAbsolute ? `/${segment}` : segment;
		crumbs.push({ label: segment, path: current });
	}
	return crumbs;
}

/**
 * 从转写文本提取疑似文件路径（file.stat 接受助手写下的链接形态）。
 * 只认带扩展名或明确前缀的 token，避免把普通词组误报成路径；
 * 点击时先 stat 探活，不存在就提示，不直接报错刷屏。
 */
const PATH_PATTERN =
	/(?:file:\/\/[\w@./%~-]+|~\/[\w@./%~-]+|(?<![/:\w])\/[\w@./%~-]+|(?<![\w@./:-])[\w@.-]+(?:\/[\w@.-]+)+\.[A-Za-z0-9]{1,10})/g;
const TRAILING_PUNCT = /[.,;:!?，。；：！？、）】」』]+$/;

export function extractFilePaths(text: string, limit = 6): string[] {
	const seen = new Set<string>();
	for (const match of text.matchAll(PATH_PATTERN)) {
		const candidate = match[0].replace(TRAILING_PUNCT, "");
		if (!candidate || (candidate.includes("://") && !candidate.startsWith("file://"))) continue;
		// 纯日期/版本号类误报：无字母段直接跳过。
		if (!/[A-Za-z]/.test(candidate)) continue;
		seen.add(candidate);
		if (seen.size >= limit) break;
	}
	return [...seen];
}
