// @vitest-environment jsdom

import type { RegisteredFilePreview } from "@shared/store/atoms";
import type { PluginFilePreviewProps } from "@centfox-org/plugin-sdk";
import { render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { useEffect, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: "zh" },
	}),
}));
vi.mock("../../plugins/runtime/plugin-i18n", () => ({
	usePluginTextResolver: () => (_pluginId: string, raw: string | undefined) => raw ?? "",
}));

import { PluginFilePreview } from "./PluginFilePreview";
import { previewViewStateStore, viewStateKey } from "./preview-host";

function PagedPreview({ host }: PluginFilePreviewProps): JSX.Element {
	const [restored, setRestored] = useState<string>("none");
	useEffect(() => {
		const state = host?.restoreViewState?.();
		setRestored(state ? `page:${state.page} zoom:${state.zoom}` : "none");
		host?.saveViewState?.({ page: 7, zoom: 1.5 });
	}, [host]);
	return (
		<div>
			<div>{restored}</div>
			<div data-testid="scroller" style={{ overflowY: "auto", height: 50 }}>
				<div style={{ height: 500 }} />
			</div>
		</div>
	);
}

const contribution: RegisteredFilePreview = {
	pluginId: "pdf-viewer",
	label: "PDF",
	extensions: ["pdf"],
	capabilities: { viewState: true },
	viewState: true,
	component: PagedPreview,
};

beforeEach(() => {
	localStorage.clear();
	(window as unknown as { centfox: unknown }).centfox = {
		fs: {
			watchDir: vi.fn(async () => {}),
			unwatchDir: vi.fn(async () => {}),
			onDirChanged: vi.fn(() => () => {}),
		},
		shell: { openPathWithDefaultApplication: vi.fn(async () => {}) },
		media: { getAudioMetadata: vi.fn(async () => null) },
	};
});

describe("PluginFilePreview 视图状态（P1-10）", () => {
	it("插件经 host 保存页码/缩放，刷新重挂后恢复", async () => {
		const store = createStore();
		const item = { name: "a.pdf", path: "/tmp/a.pdf" };
		const first = render(
			<Provider store={store}>
				<PluginFilePreview item={item} ext="pdf" contribution={contribution} />
			</Provider>,
		);
		expect(await screen.findByText("none")).toBeTruthy();
		first.unmount(); // 卸载 flush 待落盘状态
		expect(previewViewStateStore.restore(viewStateKey("pdf-viewer", "/tmp/a.pdf"))).toEqual({
			page: 7,
			zoom: 1.5,
		});

		render(
			<Provider store={store}>
				<PluginFilePreview item={item} ext="pdf" contribution={contribution} />
			</Provider>,
		);
		expect(await screen.findByText("page:7 zoom:1.5")).toBeTruthy();
	});
});
