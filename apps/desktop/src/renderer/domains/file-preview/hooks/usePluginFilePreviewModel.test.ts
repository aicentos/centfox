// @vitest-environment jsdom

import type { DesktopApi } from "@preload/api";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { disposePreviewContentCache } from "../services/preview-content-service";
import { usePluginFilePreviewModel } from "./usePluginFilePreviewModel";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe("usePluginFilePreviewModel", () => {
	let stat: ReturnType<typeof vi.fn>;
	let readFile: ReturnType<typeof vi.fn>;
	let dirChangedHandler: ((dir: string) => void) | undefined;
	let content: Uint8Array;

	beforeEach(() => {
		disposePreviewContentCache();
		content = encoder.encode("0123456789");
		stat = vi.fn(async () => ({ size: content.byteLength, modifiedAt: 1, createdAt: 1 }));
		readFile = vi.fn(async () => ({ content: "", encoding: "utf8" as const }));
		dirChangedHandler = undefined;
		Object.defineProperty(window, "centfox", {
			configurable: true,
			value: {
				fs: {
					stat,
					readFile,
					readTextPreviewFile: vi.fn(),
					watchDir: vi.fn(async () => undefined),
					unwatchDir: vi.fn(async () => undefined),
					onDirChanged: vi.fn((handler: (dir: string) => void) => {
						dirChangedHandler = handler;
						return () => undefined;
					}),
				},
				media: { getAudioMetadata: vi.fn(async () => null) },
			} as unknown as DesktopApi,
		});
		vi.stubGlobal(
			"fetch",
			vi.fn(async (_url: string, init?: RequestInit) => {
				const range = new Headers(init?.headers).get("range");
				if (!range) return new Response(content.slice(), { status: 200 });
				const match = /^bytes=(\d+)-(\d+)$/.exec(range);
				if (!match) return new Response(null, { status: 400 });
				const start = Number(match[1]);
				const end = Math.min(Number(match[2]), content.byteLength - 1);
				if (start >= content.byteLength) return new Response(null, { status: 416 });
				return new Response(content.slice(start, end + 1), {
					status: 206,
					headers: { "content-range": `bytes ${start}-${end}/${content.byteLength}` },
				});
			}),
		);
	});

	it("readBytes/readText accept segment options and share the cache", async () => {
		const { result } = renderHook(() =>
			usePluginFilePreviewModel({ name: "data.bin", path: "/ws/data.bin", size: 10 }, "bin"),
		);
		const { file } = result.current;

		const segment = await file.readBytes({ offset: 2, limit: 3 });
		expect(decoder.decode(new Uint8Array(segment))).toBe("234");
		await expect(file.readText({ offset: 2, limit: 3 })).resolves.toBe("234");
		// 分段结果已缓存：第二次同段读不再 fetch
		expect(fetch).toHaveBeenCalledTimes(1);

		await expect(file.readText()).resolves.toBe("0123456789");
		await expect(file.readText()).resolves.toBe("0123456789");
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(readFile).not.toHaveBeenCalled();
	});

	it("watch invalidates the cache before notifying the plugin", async () => {
		const { result } = renderHook(() =>
			usePluginFilePreviewModel({ name: "data.bin", path: "/ws/data.bin", size: 10 }, "bin"),
		);
		const { file } = result.current;
		await expect(file.readText()).resolves.toBe("0123456789");

		const listener = vi.fn();
		const subscription = file.watch(listener);
		content = encoder.encode("abcdefghij");
		dirChangedHandler?.("/ws");
		expect(listener).toHaveBeenCalledTimes(1);

		await expect(file.readText()).resolves.toBe("abcdefghij");
		subscription.dispose();
	});

	it("honours maxBytes and abort signal options", async () => {
		const { result } = renderHook(() =>
			usePluginFilePreviewModel({ name: "data.bin", path: "/ws/data.bin", size: 10 }, "bin"),
		);
		const { file } = result.current;

		await expect(file.readBytes({ maxBytes: 4 })).rejects.toMatchObject({
			code: "PREVIEW_CONTENT_TOO_LARGE",
		});
		const controller = new AbortController();
		controller.abort();
		await expect(file.readBytes({ signal: controller.signal })).rejects.toMatchObject({
			name: "AbortError",
		});
	});
});
