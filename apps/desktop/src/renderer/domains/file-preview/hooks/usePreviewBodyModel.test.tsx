// @vitest-environment jsdom

import type { DesktopApi } from "@preload/api";
import { pluginFilePreviewsAtom } from "@shared/store/atoms";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { PropsWithChildren } from "react";
import { isValidElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	registerDeferredFilePreviewActivator,
	setDeferredFilePreviewPluginsPending,
} from "../../plugins/runtime/plugin-file-preview-activation";

const translations = vi.hoisted(() => ({
	t: (key: string) => key,
}));

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: translations.t }),
}));

import { disposePreviewContentCache } from "../services/preview-content-service";
import { usePreviewBodyModel } from "./usePreviewBodyModel";

function createWrapper(store = createStore()) {
	return function Wrapper({ children }: PropsWithChildren): JSX.Element {
		return <Provider store={store}>{children}</Provider>;
	};
}

describe("usePreviewBodyModel", () => {
	let readFile: ReturnType<typeof vi.fn>;
	let readTextPreviewFile: ReturnType<typeof vi.fn>;
	let stat: ReturnType<typeof vi.fn>;
	let dirChangedHandler: ((dir: string) => void) | undefined;

	afterEach(() => {
		setDeferredFilePreviewPluginsPending(false);
	});

	afterEach(() => {
		setDeferredFilePreviewPluginsPending(false);
	});

	beforeEach(() => {
		disposePreviewContentCache();
		readFile = vi.fn();
		readTextPreviewFile = vi.fn();
		stat = vi.fn(async () => ({ size: 3, modifiedAt: 1, createdAt: 1 }));
		dirChangedHandler = undefined;
		Object.defineProperty(window, "centfox", {
			configurable: true,
			value: {
				fs: {
					readFile,
					readTextPreviewFile,
					stat,
					watchDir: vi.fn(async () => undefined),
					unwatchDir: vi.fn(async () => undefined),
					onDirChanged: vi.fn((handler: (dir: string) => void) => {
						dirChangedHandler = handler;
						return () => undefined;
					}),
				},
			} as unknown as DesktopApi,
		});
	});

	it("renders an unknown local UTF-8 file through the plain-text fallback", async () => {
		readTextPreviewFile.mockResolvedValue({ status: "text", content: "custom content", size: 14 });
		const { result } = renderHook(
			() => usePreviewBodyModel({ name: "notes.custom", path: "C:\\workspace\\notes.custom" }),
			{ wrapper: createWrapper() },
		);

		await waitFor(() => expect(result.current.state.status).toBe("content"));
		expect(readTextPreviewFile).toHaveBeenCalledWith("C:\\workspace\\notes.custom");
		expect(readFile).not.toHaveBeenCalled();
		if (result.current.state.status !== "content") throw new Error("Expected content preview");
		expect(result.current.state.content).toMatchObject({ props: { content: "custom content", extension: "" } });
	});

	it("keeps an unknown binary file in the unsupported state", async () => {
		readTextPreviewFile.mockResolvedValue({ status: "binary", size: 4 });
		const { result } = renderHook(
			() => usePreviewBodyModel({ name: "payload.custom", path: "C:\\workspace\\payload.custom" }),
			{ wrapper: createWrapper() },
		);

		await waitFor(() => expect(result.current.state.status).toBe("unsupported"));
	});

	it("does not probe an unknown remote resource without a bounded host reader", () => {
		const { result } = renderHook(
			() => usePreviewBodyModel({ name: "notes.custom", url: "https://example.test/notes.custom" }),
			{ wrapper: createWrapper() },
		);

		expect(result.current.state.status).toBe("unsupported");
		expect(readTextPreviewFile).not.toHaveBeenCalled();
	});

	it("keeps a registered plugin preview ahead of the plain-text fallback", () => {
		const store = createStore();
		store.set(pluginFilePreviewsAtom, [
			{ pluginId: "custom-viewer", extensions: ["custom"], component: () => null },
		]);
		const { result } = renderHook(
			() => usePreviewBodyModel({ name: "notes.custom", path: "C:\\workspace\\notes.custom" }),
			{ wrapper: createWrapper(store) },
		);

		expect(result.current.state.status).toBe("plugin");
		expect(readTextPreviewFile).not.toHaveBeenCalled();
	});

	it("waits for deferred file preview plugins before falling back", async () => {
		const store = createStore();
		setDeferredFilePreviewPluginsPending(true);
		let release!: () => void;
		const unregister = registerDeferredFilePreviewActivator(
			() =>
				new Promise<void>((resolve) => {
					release = resolve;
				}),
		);
		const { result } = renderHook(
			() => usePreviewBodyModel({ name: "notes.custom", path: "C:\\workspace\\notes.custom" }),
			{ wrapper: createWrapper(store) },
		);
		expect(result.current.state.status).toBe("loading");

		store.set(pluginFilePreviewsAtom, [
			{ pluginId: "custom-viewer", extensions: ["custom"], component: () => null },
		]);
		setDeferredFilePreviewPluginsPending(false);
		release();
		await waitFor(() => expect(result.current.state.status).toBe("plugin"));
		unregister();
	});

	it("continues to use the existing reader for declared text formats", async () => {
		readFile.mockResolvedValue({ content: "# heading", encoding: "utf8" });
		const { result } = renderHook(
			() => usePreviewBodyModel({ name: "notes.md", path: "C:\\workspace\\notes.md" }),
			{ wrapper: createWrapper() },
		);

		await waitFor(() => expect(result.current.state.status).toBe("content"));
		expect(readFile).toHaveBeenCalledWith("C:\\workspace\\notes.md");
		expect(readTextPreviewFile).not.toHaveBeenCalled();
	});

	it("keeps declared markdown blobs rendered even past the large document threshold", async () => {
		const huge = `# Title\n\n${"text ".repeat(50_000)}`;
		// 读路径走流式 Response（headers/body），mock 必须给真实 Response，
		// 只给 ok/text 的假对象会在读 headers 时抛错、把预览打进 error 态。
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response(huge, { status: 200 })),
		);
		try {
			const { result } = renderHook(
				() =>
					usePreviewBodyModel({
						name: "v1.2.3_changelog.md",
						url: "blob:mock-changelog",
						mime: "text/markdown",
					}),
				{ wrapper: createWrapper() },
			);

			await waitFor(() => expect(result.current.state.status).toBe("content"));
			if (result.current.state.status !== "content") throw new Error("Expected content preview");
			if (!isValidElement(result.current.state.content)) throw new Error("Expected rendered content element");
			expect(
				(result.current.state.content.props as { renderLargeDocuments?: boolean }).renderLargeDocuments,
			).toBe(true);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("re-probes an unknown local file after a refresh", async () => {
		readTextPreviewFile.mockResolvedValue({ status: "text", content: "one", size: 3 });
		const { result, rerender } = renderHook(
			({ refreshNonce }) =>
				usePreviewBodyModel(
					{ name: "notes.custom", path: "C:\\workspace\\notes.custom" },
					refreshNonce,
				),
			{ initialProps: { refreshNonce: 0 }, wrapper: createWrapper() },
		);
		await waitFor(() => expect(result.current.state.status).toBe("content"));

		readTextPreviewFile.mockResolvedValue({ status: "text", content: "two", size: 3 });
		act(() => rerender({ refreshNonce: 1 }));

		await waitFor(() => expect(readTextPreviewFile).toHaveBeenCalledTimes(2));
	});

	it("serves a reopened file from cache without re-reading content", async () => {
		readFile.mockResolvedValue({ content: "# cached", encoding: "utf8" });
		const item = { name: "notes.md", path: "C:\\workspace\\notes.md" };
		const first = renderHook(() => usePreviewBodyModel(item), { wrapper: createWrapper() });
		await waitFor(() => expect(first.result.current.state.status).toBe("content"));
		first.unmount();

		const second = renderHook(() => usePreviewBodyModel(item), { wrapper: createWrapper() });
		await waitFor(() => expect(second.result.current.state.status).toBe("content"));
		expect(readFile).toHaveBeenCalledTimes(1);
		expect(stat).toHaveBeenCalledTimes(2);
	});

	it("invalidates the cache when the watched directory changes", async () => {
		readFile.mockResolvedValue({ content: "one", encoding: "utf8" });
		const { result } = renderHook(
			() => usePreviewBodyModel({ name: "notes.md", path: "C:\\workspace\\notes.md" }),
			{ wrapper: createWrapper() },
		);
		await waitFor(() => expect(result.current.state.status).toBe("content"));
		expect(readFile).toHaveBeenCalledTimes(1);

		readFile.mockResolvedValue({ content: "two", encoding: "utf8" });
		act(() => dirChangedHandler?.("C:\\workspace"));

		await waitFor(() => expect(readFile).toHaveBeenCalledTimes(2));
		await waitFor(() => {
			if (result.current.state.status !== "content") throw new Error("Expected content preview");
			expect(result.current.state.content).toMatchObject({ props: { content: "two" } });
		});
	});

	it("aborts the remote fetch on unmount", async () => {
		let fetchSignal: AbortSignal | undefined;
		const fetchMock = vi.fn(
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
		vi.stubGlobal("fetch", fetchMock);
		try {
			const { unmount } = renderHook(
				() =>
					usePreviewBodyModel({
						name: "remote.md",
						url: "https://example.test/remote.md",
						size: 10,
					}),
				{ wrapper: createWrapper() },
			);
			await waitFor(() => expect(fetchSignal).toBeDefined());
			unmount();
			await waitFor(() => expect(fetchSignal?.aborted).toBe(true));
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
