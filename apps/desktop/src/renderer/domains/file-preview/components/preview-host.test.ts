// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import {
	fitThumbnailSize,
	normalizePluginThumbnail,
	PreviewViewStateStore,
	rendererIdOf,
	sanitizeViewState,
	ThumbnailCache,
	thumbnailCacheKey,
	thumbnailKindFor,
	viewStateKey,
} from "./preview-host";

function fakeStorage(): Storage {
	const map = new Map<string, string>();
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
		removeItem: (key: string) => void map.delete(key),
		clear: () => map.clear(),
		key: (index: number) => [...map.keys()][index] ?? null,
		get length() {
			return map.size;
		},
	} as Storage;
}

describe("rendererIdOf", () => {
	it("prefers contribution id, falls back to pluginId", () => {
		expect(rendererIdOf({ pluginId: "p", id: "csv" })).toBe("csv");
		expect(rendererIdOf({ pluginId: "p" })).toBe("p");
	});
});

describe("sanitizeViewState", () => {
	it("keeps valid fields and drops garbage", () => {
		expect(
			sanitizeViewState({
				scrollTop: 120,
				zoom: 1.5,
				page: 3.9,
				currentTimeSec: -2,
				playing: true,
				custom: { sheet: "Q1" },
				bogus: "x",
			}),
		).toEqual({
			scrollTop: 120,
			zoom: 1.5,
			page: 3,
			currentTimeSec: 0,
			playing: true,
			custom: { sheet: "Q1" },
		});
		expect(sanitizeViewState({ zoom: 0, page: 0, scrollTop: Number.NaN })).toBeNull();
		expect(sanitizeViewState(null)).toBeNull();
		expect(sanitizeViewState("nope")).toBeNull();
	});

	it("drops oversized or unserializable custom but keeps the rest", () => {
		const circular: Record<string, unknown> = {};
		circular.self = circular;
		expect(sanitizeViewState({ page: 2, custom: circular })).toEqual({ page: 2 });
		expect(sanitizeViewState({ page: 2, custom: { blob: "x".repeat(9_000) } })).toEqual({
			page: 2,
		});
	});
});

describe("PreviewViewStateStore", () => {
	it("merges patches, persists across instances, and clears", () => {
		const storage = fakeStorage();
		const store = new PreviewViewStateStore(storage);
		const key = viewStateKey("pdf-viewer", "/tmp/a.pdf");
		expect(store.restore(key)).toBeNull();
		store.save(key, { page: 4, zoom: 2 });
		store.save(key, { scrollTop: 300 });
		expect(store.restore(key)).toEqual({ page: 4, zoom: 2, scrollTop: 300 });

		const reopened = new PreviewViewStateStore(storage);
		expect(reopened.restore(key)).toEqual({ page: 4, zoom: 2, scrollTop: 300 });
		reopened.clear(key);
		expect(reopened.restore(key)).toBeNull();
	});

	it("evicts oldest entries past the cap and survives dirty storage", () => {
		const storage = fakeStorage();
		storage.setItem("centfox.preview.viewState.v1", "{not json");
		const store = new PreviewViewStateStore(storage, 2);
		store.save("a", { page: 1 }, 1);
		store.save("b", { page: 2 }, 2);
		store.save("c", { page: 3 }, 3);
		expect(store.restore("a")).toBeNull();
		expect(store.restore("c")).toEqual({ page: 3 });
	});

	it("viewStateKey does not leak the local path", () => {
		expect(viewStateKey("p", "/Users/someone/secret.pdf")).not.toContain("secret");
	});
});

describe("thumbnailKindFor / fitThumbnailSize", () => {
	it("classifies image/pdf/video by extension and mime", () => {
		expect(thumbnailKindFor("a.PNG")).toBe("image");
		expect(thumbnailKindFor("a.pdf")).toBe("pdf");
		expect(thumbnailKindFor("a.mp4")).toBe("video");
		expect(thumbnailKindFor("blob", "video/webm")).toBe("video");
		expect(thumbnailKindFor("a.dwg")).toBeNull();
		expect(thumbnailKindFor("a.txt", "text/plain")).toBeNull();
	});

	it("fits inside the box without upscaling", () => {
		expect(fitThumbnailSize(800, 400, { width: 128, height: 128 })).toEqual({
			width: 128,
			height: 64,
		});
		expect(fitThumbnailSize(40, 20, { width: 128, height: 128 })).toEqual({
			width: 40,
			height: 20,
		});
		expect(fitThumbnailSize(0, 0, { width: 128, height: 128 })).toEqual({ width: 1, height: 1 });
	});
});

describe("ThumbnailCache", () => {
	it("serves from memory, persists to storage, and rejects non-image data", () => {
		const storage = fakeStorage();
		const cache = new ThumbnailCache(storage);
		cache.set("k1", "data:image/webp;base64,AAAA");
		expect(cache.get("k1")).toBe("data:image/webp;base64,AAAA");
		cache.set("bad", "https://example.test/x.png");
		expect(cache.get("bad")).toBeNull();
		const reopened = new ThumbnailCache(storage);
		expect(reopened.get("k1")).toBe("data:image/webp;base64,AAAA");
	});

	it("evicts by persisted char budget, keeping the newest", () => {
		const storage = fakeStorage();
		const cache = new ThumbnailCache(storage, { storageMaxChars: 60 });
		cache.set("a", `data:image/png;base64,${"A".repeat(20)}`, 1);
		cache.set("b", `data:image/png;base64,${"B".repeat(20)}`, 2);
		const reopened = new ThumbnailCache(storage);
		expect(reopened.get("a")).toBeNull();
		expect(reopened.get("b")).toContain("BBBB");
	});

	it("cache key includes identity, size and dimensions", () => {
		const item = { name: "a.png", path: "/tmp/a.png", size: 10 };
		expect(thumbnailCacheKey(item, { width: 64, height: 64 })).not.toBe(
			thumbnailCacheKey({ ...item, size: 11 }, { width: 64, height: 64 }),
		);
		expect(thumbnailCacheKey(item, { width: 64, height: 64 })).not.toBe(
			thumbnailCacheKey(item, { width: 128, height: 128 }),
		);
	});
});

describe("normalizePluginThumbnail", () => {
	it("accepts data URLs in string or object form only", () => {
		expect(normalizePluginThumbnail("data:image/png;base64,AA")).toBe("data:image/png;base64,AA");
		expect(normalizePluginThumbnail({ dataUrl: "data:image/webp;base64,BB" })).toBe("data:image/webp;base64,BB");
		expect(normalizePluginThumbnail("https://example.test/x.png")).toBeNull();
		expect(normalizePluginThumbnail(null)).toBeNull();
		expect(normalizePluginThumbnail({ dataUrl: 42 })).toBeNull();
	});
});
