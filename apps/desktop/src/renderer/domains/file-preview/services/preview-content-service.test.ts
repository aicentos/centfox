import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	disposePreviewContentCache,
	fetchPreviewBytesChunked,
	invalidatePreviewSource,
	loadHostPreviewText,
	PreviewContentTooLargeError,
	previewContentCacheStats,
	readPreviewBytes,
	readPreviewText,
} from "./preview-content-service";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function rangeServer(content: Uint8Array) {
	const requests: Array<{ url: string; range: string | null }> = [];
	const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
		const range = new Headers(init?.headers).get("range");
		requests.push({ url: String(url), range });
		if (!range) {
			return new Response(content.slice(), {
				status: 200,
				headers: { "content-length": String(content.byteLength) },
			});
		}
		const match = /^bytes=(\d+)-(\d+)$/.exec(range);
		if (!match) return new Response(null, { status: 400 });
		const start = Number(match[1]);
		const end = Math.min(Number(match[2]), content.byteLength - 1);
		if (start >= content.byteLength) return new Response(null, { status: 416 });
		return new Response(content.slice(start, end + 1), {
			status: 206,
			headers: {
				"content-range": `bytes ${start}-${end}/${content.byteLength}`,
				"content-length": String(end - start + 1),
			},
		});
	});
	return { fetchImpl: fetchImpl as unknown as typeof fetch, requests };
}

describe("preview-content-service", () => {
	beforeEach(() => {
		disposePreviewContentCache();
	});

	it("caches local bytes by path+mtime+size and does not re-read on hit", async () => {
		const content = encoder.encode("hello cache");
		const { fetchImpl, requests } = rangeServer(content);
		const fs = {
			stat: vi.fn(async () => ({ size: content.byteLength, modifiedAt: 100 })),
			readFile: vi.fn(async () => ({ content: "", encoding: "utf8" as const })),
			readTextPreviewFile: vi.fn(async () => ({ status: "binary" as const, size: 0 })),
		};
		const source = { path: "/ws/a.bin" };

		const first = await readPreviewBytes(source, {}, { fetchImpl, fs });
		const second = await readPreviewBytes(source, {}, { fetchImpl, fs });

		expect(decoder.decode(new Uint8Array(first))).toBe("hello cache");
		expect(decoder.decode(new Uint8Array(second))).toBe("hello cache");
		expect(requests).toHaveLength(1);
		expect(requests[0]?.url).toContain("centfox-media://local/stream?path=%2Fws%2Fa.bin");
		expect(fs.stat).toHaveBeenCalledTimes(2);
		expect(fs.readFile).not.toHaveBeenCalled();
		expect(previewContentCacheStats()).toMatchObject({ entries: 1, hits: 1, misses: 1 });

		// 返回的是副本：改掉返回值不污染缓存
		new Uint8Array(second)[0] = 88;
		const third = await readPreviewBytes(source, {}, { fetchImpl, fs });
		expect(decoder.decode(new Uint8Array(third))).toBe("hello cache");
		expect(requests).toHaveLength(1);
	});

	it("re-reads after invalidate and after mtime changes", async () => {
		let content = encoder.encode("v1");
		let modifiedAt = 1;
		const fetchImpl = vi.fn(async () => new Response(content.slice(), { status: 200 }));
		const fs = {
			stat: vi.fn(async () => ({ size: content.byteLength, modifiedAt })),
			readFile: vi.fn(async () => ({ content: "", encoding: "utf8" as const })),
			readTextPreviewFile: vi.fn(async () => ({ status: "binary" as const, size: 0 })),
		};
		const source = { path: "/ws/b.txt" };
		const deps = { fetchImpl: fetchImpl as unknown as typeof fetch, fs };

		await expect(readPreviewText(source, {}, deps)).resolves.toBe("v1");
		content = encoder.encode("v2");
		// 未失效且 mtime 未变：仍命中旧缓存
		await expect(readPreviewText(source, {}, deps)).resolves.toBe("v1");
		expect(invalidatePreviewSource(source)).toBe(1);
		await expect(readPreviewText(source, {}, deps)).resolves.toBe("v2");
		content = encoder.encode("v3");
		modifiedAt = 2;
		await expect(readPreviewText(source, {}, deps)).resolves.toBe("v3");
		expect(fetchImpl).toHaveBeenCalledTimes(3);
	});

	it("reads large content in Range chunks and supports offset/limit segments", async () => {
		const content = encoder.encode("0123456789abcdef");
		const { fetchImpl, requests } = rangeServer(content);

		const whole = await fetchPreviewBytesChunked(
			"https://example.test/big.bin",
			{ knownSize: content.byteLength },
			{ fetchImpl, chunkBytes: 4 },
		);
		expect(decoder.decode(new Uint8Array(whole.buffer))).toBe("0123456789abcdef");
		expect(requests.map((r) => r.range)).toEqual(["bytes=0-3", "bytes=4-7", "bytes=8-11", "bytes=12-15"]);

		requests.length = 0;
		const segment = await fetchPreviewBytesChunked(
			"https://example.test/big.bin",
			{ offset: 6, limit: 5 },
			{ fetchImpl, chunkBytes: 2 },
		);
		expect(decoder.decode(new Uint8Array(segment.buffer))).toBe("6789a");
		expect(requests.map((r) => r.range)).toEqual(["bytes=6-7", "bytes=8-9", "bytes=10-10"]);

		const pastEnd = await fetchPreviewBytesChunked(
			"https://example.test/big.bin",
			{ offset: 999, limit: 4 },
			{ fetchImpl, chunkBytes: 2 },
		);
		expect(pastEnd.buffer.byteLength).toBe(0);
	});

	it("falls back to streaming skip when the server ignores Range", async () => {
		const content = encoder.encode("0123456789");
		const fetchImpl = vi.fn(
			async () =>
				new Response(content.slice(), {
					status: 200,
					headers: { "content-length": String(content.byteLength) },
				}),
		);
		const segment = await fetchPreviewBytesChunked(
			"https://example.test/x.bin",
			{ offset: 3, limit: 4 },
			{ fetchImpl: fetchImpl as unknown as typeof fetch, chunkBytes: 2 },
		);
		expect(decoder.decode(new Uint8Array(segment.buffer))).toBe("3456");
	});

	it("stops reading and throws when maxBytes is exceeded mid-stream", async () => {
		let cancelled = false;
		const stream = new ReadableStream<Uint8Array>({
			pull(controller) {
				controller.enqueue(encoder.encode("0123456789"));
			},
			cancel() {
				cancelled = true;
			},
		});
		const fetchImpl = vi.fn(async () => new Response(stream, { status: 200 }));

		await expect(
			fetchPreviewBytesChunked(
				"https://example.test/huge.bin",
				{ maxBytes: 16 },
				{ fetchImpl: fetchImpl as unknown as typeof fetch },
			),
		).rejects.toBeInstanceOf(PreviewContentTooLargeError);
		expect(cancelled).toBe(true);
	});

	it("aborts the underlying fetch when the caller signal aborts", async () => {
		let fetchSignal: AbortSignal | undefined;
		const fetchImpl = vi.fn(
			(_url: string, init?: RequestInit) =>
				new Promise<Response>((_resolve, reject) => {
					fetchSignal = init?.signal ?? undefined;
					fetchSignal?.addEventListener("abort", () => {
						const error = new Error("aborted");
						error.name = "AbortError";
						reject(error);
					});
				}),
		);
		const controller = new AbortController();
		const pending = readPreviewBytes(
			{ url: "https://example.test/slow.bin", size: 10 },
			{ signal: controller.signal },
			{ fetchImpl: fetchImpl as unknown as typeof fetch },
		);
		await vi.waitFor(() => expect(fetchSignal).toBeDefined());
		controller.abort();

		await expect(pending).rejects.toMatchObject({ name: "AbortError" });
		expect(fetchSignal?.aborted).toBe(true);
		expect(previewContentCacheStats().entries).toBe(0);
	});

	it("merges concurrent reads of the same key into one fetch", async () => {
		const content = encoder.encode("shared");
		let release: (() => void) | undefined;
		const fetchImpl = vi.fn(
			() =>
				new Promise<Response>((resolve) => {
					release = () => resolve(new Response(content.slice(), { status: 200 }));
				}),
		);
		const deps = { fetchImpl: fetchImpl as unknown as typeof fetch };
		const source = { url: "https://example.test/shared.bin", size: content.byteLength };

		const a = readPreviewBytes(source, {}, deps);
		const b = readPreviewBytes(source, {}, deps);
		await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
		release?.();
		await expect(a).resolves.toBeInstanceOf(ArrayBuffer);
		await expect(b).resolves.toBeInstanceOf(ArrayBuffer);
		expect(fetchImpl).toHaveBeenCalledTimes(1);
	});

	it("falls back to fs.readFile when the media protocol rejects the path", async () => {
		const fetchImpl = vi.fn(async () => new Response("Forbidden", { status: 403 }));
		const fs = {
			stat: vi.fn(async () => ({ size: 3, modifiedAt: 1 })),
			readFile: vi.fn(async () => ({
				content: btoa("abc"),
				encoding: "base64" as const,
			})),
			readTextPreviewFile: vi.fn(async () => ({ status: "binary" as const, size: 0 })),
		};
		const buffer = await readPreviewBytes(
			{ path: "/outside/a.bin" },
			{},
			{ fetchImpl: fetchImpl as unknown as typeof fetch, fs },
		);
		expect(decoder.decode(new Uint8Array(buffer))).toBe("abc");
		expect(fs.readFile).toHaveBeenCalledWith("/outside/a.bin");
	});

	it("host text: caches declared text and unknown-extension probe results", async () => {
		const fs = {
			stat: vi.fn(async () => ({ size: 5, modifiedAt: 7 })),
			readFile: vi.fn(async () => ({ content: "# hi!", encoding: "utf8" as const })),
			readTextPreviewFile: vi.fn(async () => ({
				status: "text" as const,
				content: "probe",
				size: 5,
			})),
		};
		const declared = { source: { path: "/ws/a.md" }, extension: "md", declaredTextFormat: true };
		await expect(loadHostPreviewText(declared, { fs })).resolves.toMatchObject({
			status: "loaded",
			content: "# hi!",
		});
		await loadHostPreviewText(declared, { fs });
		expect(fs.readFile).toHaveBeenCalledTimes(1);

		const unknown = {
			source: { path: "/ws/a.custom" },
			extension: "custom",
			declaredTextFormat: false,
		};
		await expect(loadHostPreviewText(unknown, { fs })).resolves.toMatchObject({
			status: "loaded",
			content: "probe",
			extension: "",
		});
		await loadHostPreviewText(unknown, { fs });
		expect(fs.readTextPreviewFile).toHaveBeenCalledTimes(1);

		invalidatePreviewSource({ path: "/ws/a.md" });
		await loadHostPreviewText(declared, { fs });
		expect(fs.readFile).toHaveBeenCalledTimes(2);
	});

	it("host text: rejects oversized local text before reading content", async () => {
		const fs = {
			stat: vi.fn(async () => ({ size: 11 * 1024 * 1024, modifiedAt: 1 })),
			readFile: vi.fn(async () => ({ content: "", encoding: "utf8" as const })),
			readTextPreviewFile: vi.fn(async () => ({ status: "binary" as const, size: 0 })),
		};
		await expect(
			loadHostPreviewText({ source: { path: "/ws/big.log" }, extension: "log", declaredTextFormat: true }, { fs }),
		).rejects.toBeInstanceOf(PreviewContentTooLargeError);
		expect(fs.readFile).not.toHaveBeenCalled();
	});

	it("validates read options", async () => {
		await expect(readPreviewBytes({ url: "https://example.test/x" }, { offset: -1 })).rejects.toBeInstanceOf(
			RangeError,
		);
		await expect(readPreviewBytes({ url: "https://example.test/x" }, { limit: 1.5 })).rejects.toBeInstanceOf(
			RangeError,
		);
	});
});
