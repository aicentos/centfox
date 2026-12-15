/**
 * 预览内容读取服务：宿主文本预览与插件 readText/readBytes 的统一读路径。
 *
 * - 缓存：PreviewContentCache 单例（LRU 字节上限）。本地文件 key 带
 *   path + mtime + size（经 fs.stat 取版本，命中不重复读内容）；URL key 带
 *   url + 已知 size。watch 变更 / 手动刷新经 invalidatePreviewSource 失效。
 *   无版本信息（stat 不可用/文件不存在）时不缓存，避免陈旧内容。
 * - 分段/流式：window.centfox.fs 没有分段读 API，本地文件改走已有的
 *   centfox-media:// Range 协议（主进程 media-protocol 支持 206 分段、
 *   与 fs 预览同一沙箱），远程 URL 直接 fetch；两者都用 Range 分块 +
 *   ReadableStream reader 逐块读，maxBytes 超限即取消 reader 并抛错，
 *   不把整文件先读进内存再判断大小。媒体协议不可用时整文件读回退
 *   fs.readFile（旧路径，含不存在文件返回空内容的语义）。
 * - 取消：options.signal 真正传给 fetch；并发同 key 请求合并为一次读，
 *   最后一个等待者取消时才 abort 底层读取。fs IPC 本身不可取消，
 *   取消只保证结果被丢弃且不进缓存。
 */

import { PreviewContentCache, type PreviewContentCacheStats } from "../preview-registry";
import { isTextExtension } from "../preview-utils";

/** 宿主文本预览上限，与主进程 readFile/readTextPreviewFile 的 10MB 对齐。 */
export const HOST_PREVIEW_MAX_BYTES = 10 * 1024 * 1024;
/** 插件整文件读默认上限；插件可用 options.maxBytes 显式放宽/收紧。 */
export const PLUGIN_PREVIEW_MAX_BYTES = 32 * 1024 * 1024;
/** Range 分块大小：单块驻留内存有界，本地协议下往返开销可忽略。 */
export const PREVIEW_READ_CHUNK_BYTES = 1024 * 1024;
/** 本地声明文本超过此大小改走 Range 流式读（可取消），小文件走 fs IPC。 */
export const HOST_PREVIEW_STREAM_THRESHOLD_BYTES = 2 * 1024 * 1024;

export interface PreviewReadOptions {
	/** 取消信号：abort 后底层 fetch 真正停止，promise 以 AbortError 拒绝。 */
	signal?: AbortSignal;
	/**
	 * 本次读取允许的最大字节数，超限抛 PreviewContentTooLargeError
	 * （不静默截断）。与 limit 同时给出时取较小者作为实际读取长度。
	 */
	maxBytes?: number;
	/** 分段读起始字节偏移（默认 0）。 */
	offset?: number;
	/** 分段读长度（字节）；给出时只读该段，不要求读完整文件。 */
	limit?: number;
}

export interface PreviewSourceRef {
	path?: string;
	url?: string;
	/** 已知文件大小（附件/产物元数据），用于 cache key 与预检超限。 */
	size?: number;
}

export class PreviewContentTooLargeError extends Error {
	readonly code = "PREVIEW_CONTENT_TOO_LARGE";
	constructor(readonly limitBytes: number) {
		super(`File too large to preview (>${limitBytes} bytes)`);
		this.name = "PreviewContentTooLargeError";
	}
}

interface PreviewFsApi {
	stat?(filePath: string): Promise<{ size: number; modifiedAt: number } | null>;
	readFile(filePath: string): Promise<{ content: string; encoding: "utf8" | "base64" }>;
	readTextPreviewFile(
		filePath: string,
	): Promise<{ status: "text"; content: string; size: number } | { status: "binary"; size: number }>;
}

export interface PreviewContentDeps {
	fetchImpl?: typeof fetch;
	fs?: PreviewFsApi;
	chunkBytes?: number;
}

type CachedPreview = { kind: "bytes"; buffer: ArrayBuffer } | { kind: "text"; text: string } | { kind: "unsupported" };

let cache = new PreviewContentCache<CachedPreview>();
const inflight = new Map<
	string,
	{ promise: Promise<CachedPreview>; controller: AbortController; waiters: number; settled: boolean }
>();
/** 失效代次：invalidate 后在途读的结果不得再写回缓存（防陈旧回填）。 */
const epochs = new Map<string, number>();
let globalEpoch = 0;

export function previewContentCacheStats(): PreviewContentCacheStats {
	return cache.stats();
}

export function clearPreviewContentCache(): void {
	cache.clear();
	globalEpoch++;
}

/** 释放缓存单例并重建（测试隔离 / 热更新）；在途请求一并取消。 */
export function disposePreviewContentCache(): void {
	for (const entry of inflight.values()) entry.controller.abort();
	inflight.clear();
	epochs.clear();
	globalEpoch++;
	cache.dispose();
	cache = new PreviewContentCache<CachedPreview>();
}

function sourcePrefix(source: PreviewSourceRef): string | null {
	if (source.path) return `path:${source.path}`;
	if (source.url) return `url:${source.url}`;
	return null;
}

/**
 * 文件变更（watchDir）或手动刷新（refreshNonce）时失效该来源的全部缓存
 * 变体（字节/文本/探测结果/分段），并阻止在途读回填。返回删除条目数。
 */
export function invalidatePreviewSource(source: PreviewSourceRef): number {
	const prefix = sourcePrefix(source);
	if (!prefix) return 0;
	epochs.set(prefix, (epochs.get(prefix) ?? 0) + 1);
	return cache.invalidate((key) => key.startsWith(`${prefix}@`));
}

/** 本地文件的 Range 流式 URL（与插件 getUrl 同一协议形态）。 */
export function previewMediaUrl(path: string, mediaKind?: "audio" | "video"): string {
	const params = new URLSearchParams({ path });
	if (mediaKind) params.set("kind", mediaKind);
	return `centfox-media://local/stream?${params.toString()}`;
}

function defaultFs(deps?: PreviewContentDeps): PreviewFsApi | undefined {
	if (deps?.fs) return deps.fs;
	if (typeof window === "undefined") return undefined;
	return window.centfox?.fs as PreviewFsApi | undefined;
}

function abortError(signal?: AbortSignal): Error {
	const reason: unknown = signal?.reason;
	if (reason instanceof Error) return reason;
	const error = new Error("The operation was aborted");
	error.name = "AbortError";
	return error;
}

function throwIfAborted(signal?: AbortSignal): void {
	if (signal?.aborted) throw abortError(signal);
}

function isAbortError(error: unknown): boolean {
	return error instanceof Error && error.name === "AbortError";
}

function validateOptions(options: PreviewReadOptions): void {
	for (const [name, value] of [
		["maxBytes", options.maxBytes],
		["offset", options.offset],
		["limit", options.limit],
	] as const) {
		if (value !== undefined && (!Number.isInteger(value) || value < 0)) {
			throw new RangeError(`PreviewReadOptions.${name} must be a non-negative integer`);
		}
	}
}

interface SourceVersion {
	/** cache key 前缀（含版本）；null 表示无版本信息、不可缓存。 */
	keyPrefix: string | null;
	size?: number;
}

async function resolveVersion(source: PreviewSourceRef, deps?: PreviewContentDeps): Promise<SourceVersion> {
	if (source.path) {
		const fs = defaultFs(deps);
		if (!fs?.stat) return { keyPrefix: null, size: source.size };
		try {
			const stat = await fs.stat(source.path);
			if (!stat) return { keyPrefix: null, size: source.size };
			return {
				keyPrefix: `path:${source.path}@${stat.modifiedAt}:${stat.size}`,
				size: stat.size,
			};
		} catch {
			return { keyPrefix: null, size: source.size };
		}
	}
	if (source.url) {
		return { keyPrefix: `url:${source.url}@${source.size ?? "?"}`, size: source.size };
	}
	return { keyPrefix: null, size: source.size };
}

async function loadThroughCache(
	key: string | null,
	estimateBytes: (value: CachedPreview) => number,
	loader: (signal: AbortSignal) => Promise<CachedPreview>,
	signal?: AbortSignal,
): Promise<CachedPreview> {
	throwIfAborted(signal);
	if (!key) {
		// 无版本信息：不缓存、不合并，直接读（signal 原样下传）。
		const controller = new AbortController();
		const onAbort = () => controller.abort(signal?.reason);
		signal?.addEventListener("abort", onAbort, { once: true });
		try {
			return await loader(controller.signal);
		} finally {
			signal?.removeEventListener("abort", onAbort);
		}
	}

	const hit = cache.get(key);
	if (hit) return hit;

	let entry = inflight.get(key);
	if (!entry) {
		const prefix = key.slice(0, key.indexOf("@"));
		const epoch = epochs.get(prefix) ?? 0;
		const epochAtStart = globalEpoch;
		const controller = new AbortController();
		const promise = (async (): Promise<CachedPreview> => {
			const value = await loader(controller.signal);
			// 读期间发生过失效（文件已变更）则不回填，避免陈旧内容复活。
			if ((epochs.get(prefix) ?? 0) === epoch && globalEpoch === epochAtStart) {
				cache.set(key, value, estimateBytes(value));
			}
			return value;
		})();
		const created = { promise, controller, waiters: 0, settled: false };
		entry = created;
		inflight.set(key, created);
		const cleanup = () => {
			created.settled = true;
			if (inflight.get(key) === created) inflight.delete(key);
		};
		promise.then(cleanup, cleanup);
	}

	entry.waiters++;
	try {
		if (!signal) return await entry.promise;
		return await new Promise<CachedPreview>((resolve, reject) => {
			const onAbort = () => reject(abortError(signal));
			if (signal.aborted) {
				onAbort();
				return;
			}
			signal.addEventListener("abort", onAbort, { once: true });
			entry.promise.then(
				(value) => {
					signal.removeEventListener("abort", onAbort);
					resolve(value);
				},
				(error: unknown) => {
					signal.removeEventListener("abort", onAbort);
					reject(error instanceof Error ? error : new Error(String(error)));
				},
			);
		});
	} finally {
		entry.waiters--;
		// 最后一个等待者离开（取消/卸载）才真正停掉底层读取。
		if (entry.waiters === 0 && !entry.settled) entry.controller.abort();
	}
}

class PreviewHttpError extends Error {
	constructor(readonly status: number) {
		super(`HTTP ${status}`);
		this.name = "PreviewHttpError";
	}
}

async function readBodyCapped(
	response: Response,
	skipBytes: number,
	wantBytes: number,
	signal: AbortSignal,
): Promise<{ chunks: Uint8Array[]; collected: number; exhausted: boolean }> {
	const chunks: Uint8Array[] = [];
	let collected = 0;
	let skipped = 0;
	if (!response.body) {
		const buffer = new Uint8Array(await response.arrayBuffer());
		const slice = buffer.subarray(skipBytes, skipBytes + wantBytes);
		return { chunks: slice.byteLength ? [slice] : [], collected: slice.byteLength, exhausted: true };
	}
	const reader = response.body.getReader();
	try {
		for (;;) {
			throwIfAborted(signal);
			const { done, value } = await reader.read();
			if (done) return { chunks, collected, exhausted: true };
			if (!value?.byteLength) continue;
			let chunk: Uint8Array = value;
			if (skipped < skipBytes) {
				const skip = Math.min(skipBytes - skipped, chunk.byteLength);
				skipped += skip;
				chunk = chunk.subarray(skip);
				if (!chunk.byteLength) continue;
			}
			const remaining = wantBytes - collected;
			if (chunk.byteLength > remaining) {
				// 已读够所需长度：取消 reader 停读，不等整文件下载完。
				chunks.push(chunk.subarray(0, remaining));
				collected += remaining;
				await reader.cancel().catch(() => undefined);
				return { chunks, collected, exhausted: false };
			}
			chunks.push(chunk);
			collected += chunk.byteLength;
			if (collected >= wantBytes) {
				await reader.cancel().catch(() => undefined);
				return { chunks, collected, exhausted: false };
			}
		}
	} catch (error) {
		await reader.cancel().catch(() => undefined);
		throw error;
	} finally {
		reader.releaseLock();
	}
}

interface ChunkedResult {
	buffer: ArrayBuffer;
	totalSize?: number;
}

/**
 * 分块读 URL：已知分段或大文件时逐块发 Range 请求（服务端不支持 Range
 * 回 200 时改为流式跳过 offset）；整文件读用 reader 流式累计并在超限/
 * 取消时真正停读。
 */
export async function fetchPreviewBytesChunked(
	url: string,
	options: PreviewReadOptions & { knownSize?: number } = {},
	deps?: PreviewContentDeps,
): Promise<ChunkedResult> {
	validateOptions(options);
	const fetchImpl = deps?.fetchImpl ?? fetch;
	const chunkBytes = Math.max(1, deps?.chunkBytes ?? PREVIEW_READ_CHUNK_BYTES);
	const signal = options.signal ?? new AbortController().signal;
	const offset = options.offset ?? 0;
	const segment = options.limit !== undefined || offset > 0;
	const wantBytes =
		options.limit !== undefined
			? Math.min(options.limit, options.maxBytes ?? Number.POSITIVE_INFINITY)
			: (options.maxBytes ?? Number.POSITIVE_INFINITY);
	if (wantBytes === 0) return { buffer: new ArrayBuffer(0), totalSize: options.knownSize };
	if (
		!segment &&
		options.maxBytes !== undefined &&
		options.knownSize !== undefined &&
		options.knownSize > options.maxBytes
	) {
		throw new PreviewContentTooLargeError(options.maxBytes);
	}

	// 整文件读带 maxBytes 时多读 1 字节作哨兵：读到即证明超限，抛错而非截断。
	const collectLimit = !segment && options.maxBytes !== undefined ? options.maxBytes + 1 : wantBytes;
	const useRange = segment || (options.knownSize !== undefined && options.knownSize > chunkBytes);
	const chunks: Uint8Array[] = [];
	let collected = 0;
	let totalSize = options.knownSize;

	if (!useRange) {
		const response = await fetchImpl(url, { signal });
		if (!response.ok) throw new PreviewHttpError(response.status);
		const contentLength = Number(response.headers.get("content-length"));
		if (Number.isFinite(contentLength) && contentLength > 0) totalSize = contentLength;
		if (options.maxBytes !== undefined && totalSize !== undefined && totalSize > options.maxBytes) {
			await response.body?.cancel().catch(() => undefined);
			throw new PreviewContentTooLargeError(options.maxBytes);
		}
		const read = await readBodyCapped(response, 0, collectLimit, signal);
		chunks.push(...read.chunks);
		collected = read.collected;
	} else {
		while (collected < collectLimit) {
			throwIfAborted(signal);
			const start = offset + collected;
			if (totalSize !== undefined && start >= totalSize) break;
			const end = start + Math.min(chunkBytes, collectLimit - collected) - 1;
			const response = await fetchImpl(url, {
				signal,
				headers: { Range: `bytes=${start}-${end}` },
			});
			if (response.status === 416) {
				// offset 已越过文件尾：分段读返回空段而非报错。
				await response.body?.cancel().catch(() => undefined);
				break;
			}
			if (!response.ok) throw new PreviewHttpError(response.status);
			if (response.status === 200) {
				// 服务端忽略 Range：整文件流式读，跳过 offset、只取所需段。
				const contentLength = Number(response.headers.get("content-length"));
				if (Number.isFinite(contentLength) && contentLength > 0) totalSize = contentLength;
				const read = await readBodyCapped(response, start, collectLimit - collected, signal);
				chunks.push(...read.chunks);
				collected += read.collected;
				break;
			}
			const rangeTotal = /\/(\d+)\s*$/.exec(response.headers.get("content-range") ?? "");
			if (rangeTotal) totalSize = Number(rangeTotal[1]);
			const read = await readBodyCapped(response, 0, collectLimit - collected, signal);
			chunks.push(...read.chunks);
			collected += read.collected;
			if (read.collected === 0) break;
			if (totalSize !== undefined && offset + collected >= totalSize) break;
		}
	}
	if (!segment && options.maxBytes !== undefined && collected > options.maxBytes) {
		throw new PreviewContentTooLargeError(options.maxBytes);
	}

	const merged = new Uint8Array(collected);
	let position = 0;
	for (const chunk of chunks) {
		merged.set(chunk, position);
		position += chunk.byteLength;
	}
	return { buffer: merged.buffer, totalSize };
}

function base64ToBytes(base64: string): Uint8Array {
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
	let binary = "";
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
	}
	return btoa(binary);
}

async function readSourceBytes(
	source: PreviewSourceRef,
	options: PreviewReadOptions,
	knownSize: number | undefined,
	signal: AbortSignal,
	deps?: PreviewContentDeps,
): Promise<ArrayBuffer> {
	const segment = options.limit !== undefined || (options.offset ?? 0) > 0;
	if (source.url) {
		const { buffer } = await fetchPreviewBytesChunked(source.url, { ...options, signal, knownSize }, deps);
		return buffer;
	}
	if (!source.path) throw new Error("FILE_PREVIEW_NO_SOURCE");
	try {
		const { buffer } = await fetchPreviewBytesChunked(
			previewMediaUrl(source.path),
			{ ...options, signal, knownSize },
			deps,
		);
		return buffer;
	} catch (error) {
		// 取消/超限是确定性结果，不回退；分段读回退整文件会击穿内存上限。
		if (isAbortError(error) || error instanceof PreviewContentTooLargeError || segment) throw error;
		const fs = defaultFs(deps);
		if (!fs) throw error;
		throwIfAborted(signal);
		const result = await fs.readFile(source.path);
		throwIfAborted(signal);
		const bytes =
			result.encoding === "base64" ? base64ToBytes(result.content) : new TextEncoder().encode(result.content);
		if (options.maxBytes !== undefined && bytes.byteLength > options.maxBytes) {
			throw new PreviewContentTooLargeError(options.maxBytes);
		}
		return bytes.buffer as ArrayBuffer;
	}
}

/**
 * 读预览字节（插件 readBytes / 宿主远程文件）：整文件与分段都走缓存
 * （分段 key 含 offset/limit），命中不重复读盘/请求。
 */
export async function readPreviewBytes(
	source: PreviewSourceRef,
	options: PreviewReadOptions = {},
	deps?: PreviewContentDeps,
): Promise<ArrayBuffer> {
	validateOptions(options);
	throwIfAborted(options.signal);
	const version = await resolveVersion(source, deps);
	const offset = options.offset ?? 0;
	const variant = options.limit !== undefined || offset > 0 ? `bytes@${offset}+${options.limit ?? ""}` : "bytes";
	const key = version.keyPrefix ? `${version.keyPrefix}#${variant}` : null;
	const cached = await loadThroughCache(
		key,
		(value) => (value.kind === "bytes" ? value.buffer.byteLength : 64),
		async (signal) => ({
			kind: "bytes",
			buffer: await readSourceBytes(source, options, version.size, signal, deps),
		}),
		options.signal,
	);
	if (cached.kind !== "bytes") throw new Error("FILE_PREVIEW_CACHE_KIND_MISMATCH");
	if (
		options.limit === undefined &&
		offset === 0 &&
		options.maxBytes !== undefined &&
		cached.buffer.byteLength > options.maxBytes
	) {
		throw new PreviewContentTooLargeError(options.maxBytes);
	}
	// 返回副本：插件可能 transfer/修改 buffer，不能污染缓存条目。
	return cached.buffer.slice(0);
}

/**
 * 读预览文本（插件 readText）：复用字节缓存解码。分段读在 UTF-8 多字节
 * 边界切开时边缘字符会成替换符，插件分段读文本应自行对齐边界。
 */
export async function readPreviewText(
	source: PreviewSourceRef,
	options: PreviewReadOptions = {},
	deps?: PreviewContentDeps,
): Promise<string> {
	const buffer = await readPreviewBytes(source, options, deps);
	return new TextDecoder().decode(new Uint8Array(buffer));
}

export type HostPreviewLoadResult =
	| { status: "loaded"; content: string; extension: string }
	| { status: "unsupported" };

/**
 * 宿主文本预览加载（usePreviewBodyModel 的读路径）：
 * 声明文本格式走缓存 + 大文件 Range 流式；未知扩展名走主进程内容探测
 * （readTextPreviewFile）并缓存探测结论；远程未知格式不探测（无有界
 * 宿主读者时保持 unsupported 的既有语义）。
 */
export async function loadHostPreviewText(
	args: {
		source: PreviewSourceRef;
		extension: string;
		declaredTextFormat: boolean;
		signal?: AbortSignal;
	},
	deps?: PreviewContentDeps,
): Promise<HostPreviewLoadResult> {
	const { source, extension, declaredTextFormat, signal } = args;
	throwIfAborted(signal);

	if (!source.path) {
		if (!source.url) throw new Error("FILE_PREVIEW_NO_SOURCE");
		if (!declaredTextFormat) return { status: "unsupported" };
		const buffer = await readPreviewBytes(source, { signal, maxBytes: HOST_PREVIEW_MAX_BYTES }, deps);
		const bytes = new Uint8Array(buffer);
		return {
			status: "loaded",
			content: isTextExtension(extension) ? new TextDecoder().decode(bytes) : bytesToBase64(bytes),
			extension,
		};
	}

	const fs = defaultFs(deps);
	if (!fs) throw new Error("FILE_PREVIEW_NO_FS");
	const version = await resolveVersion(source, deps);

	if (!declaredTextFormat) {
		const key = version.keyPrefix ? `${version.keyPrefix}#probe` : null;
		const cached = await loadThroughCache(
			key,
			(value) => (value.kind === "text" ? value.text.length * 2 : 64),
			async (loadSignal) => {
				throwIfAborted(loadSignal);
				const result = await fs.readTextPreviewFile(source.path as string);
				throwIfAborted(loadSignal);
				return result.status === "text" ? { kind: "text", text: result.content } : { kind: "unsupported" };
			},
			signal,
		);
		return cached.kind === "text"
			? { status: "loaded", content: cached.text, extension: "" }
			: { status: "unsupported" };
	}

	if (version.size !== undefined && version.size > HOST_PREVIEW_MAX_BYTES) {
		throw new PreviewContentTooLargeError(HOST_PREVIEW_MAX_BYTES);
	}
	const key = version.keyPrefix ? `${version.keyPrefix}#host-text` : null;
	const cached = await loadThroughCache(
		key,
		(value) => (value.kind === "text" ? value.text.length * 2 : 64),
		async (loadSignal) => {
			if (version.size !== undefined && version.size > HOST_PREVIEW_STREAM_THRESHOLD_BYTES) {
				// 大文本：Range 分块流式读，可取消、内存有界；协议不可用回退 IPC。
				try {
					const { buffer } = await fetchPreviewBytesChunked(
						previewMediaUrl(source.path as string),
						{ signal: loadSignal, maxBytes: HOST_PREVIEW_MAX_BYTES, knownSize: version.size },
						deps,
					);
					return { kind: "text", text: new TextDecoder().decode(new Uint8Array(buffer)) };
				} catch (error) {
					if (isAbortError(error) || error instanceof PreviewContentTooLargeError) throw error;
				}
			}
			throwIfAborted(loadSignal);
			const result = await fs.readFile(source.path as string);
			throwIfAborted(loadSignal);
			return {
				kind: "text",
				text: result.encoding === "utf8" ? result.content : new TextDecoder().decode(base64ToBytes(result.content)),
			};
		},
		signal,
	);
	if (cached.kind !== "text") throw new Error("FILE_PREVIEW_CACHE_KIND_MISMATCH");
	return { status: "loaded", content: cached.text, extension };
}
