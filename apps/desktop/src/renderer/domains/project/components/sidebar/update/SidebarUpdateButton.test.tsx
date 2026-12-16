/**
 * @vitest-environment jsdom
 */
import type { UpdaterState } from "@preload/api";
import { officialPluginCatalogAtom, updateCenterOpenAtom, updaterStateAtom } from "@shared/store/atoms";
import { fireEvent, render } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { SidebarUpdateButton } from "./SidebarUpdateButton";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));

function renderButton(state: UpdaterState) {
	const store = createStore();
	store.set(updaterStateAtom, state);
	const view = render(
		<Provider store={store}>
			<SidebarUpdateButton />
		</Provider>,
	);
	return { ...view, store };
}

function glyphOf(container: HTMLElement): string | null {
	const glyph = container.querySelector("[aria-hidden='true'].relative");
	return glyph?.className ?? null;
}

describe("SidebarUpdateButton", () => {
	it("没有可装的更新时不占位", () => {
		const { container } = renderButton({ phase: "idle", currentVersion: "1.0.0" });
		expect(container.querySelector("button")).toBeNull();
	});

	it("发现新版本时用上游那枚箭头，实底带涟漪，点击交给更新对话框", () => {
		const { container, store } = renderButton({
			phase: "available",
			currentVersion: "1.0.0",
			latestVersion: "1.1.0",
		});
		const button = container.querySelector("button");

		expect(glyphOf(container)).toContain("icon-[solar--arrow-down-linear]");
		expect(button?.className).toContain("update-entry-ripple");
		expect(container.querySelector("svg")).toBeNull();

		fireEvent.click(button as HTMLElement);
		expect(store.get(updateCenterOpenAtom)).toBe(true);
	});

	it("下载中把进度环画在同一个图标位上，且不再叠加涟漪", () => {
		const { container } = renderButton({
			phase: "downloading",
			currentVersion: "1.0.0",
			latestVersion: "1.1.0",
			progress: 0.42,
		});
		const button = container.querySelector("button");

		expect(container.querySelector("svg")).not.toBeNull();
		expect(button?.className).not.toContain("update-entry-ripple");
		expect(button?.getAttribute("aria-label")).toBe("update.downloading");
	});

	it("下载就绪时与上游一致：同一枚箭头加涟漪实底", () => {
		const { container } = renderButton({
			phase: "ready",
			currentVersion: "1.0.0",
			latestVersion: "1.1.0",
		});
		const button = container.querySelector("button");

		expect(glyphOf(container)).toContain("icon-[solar--arrow-down-linear]");
		expect(button?.className).toContain("update-entry-ripple");
	});

	it("下载失败时用危险色实底与上游的危险圆圈图标", () => {
		const { container } = renderButton({
			phase: "error",
			currentVersion: "1.0.0",
			latestVersion: "1.1.0",
			error: "updater.errors.downloadFailed",
		});

		expect(glyphOf(container)).toContain("icon-[solar--danger-circle-linear]");
		expect(container.querySelector(".bg-destructive")).not.toBeNull();
		expect(container.querySelector(".bg-primary")).toBeNull();
	});
});

describe("SidebarUpdateButton 统一更新中心角标", () => {
	it("只有官方插件待更新时也出现入口，角标为插件数，点击打开更新中心", () => {
		const store = createStore();
		store.set(updaterStateAtom, { phase: "idle", currentVersion: "1.0.0" });
		store.set(officialPluginCatalogAtom, {
			name: "official",
			updatedAt: null,
			fetchedFrom: null,
			stale: false,
			plugins: [
				{
					id: "viewer",
					name: { zh: "查看器", en: "Viewer" },
					description: { zh: "", en: "" },
					category: "viewer",
					version: "1.0.0",
					pluginApiVersion: "1",
					permissions: [],
					capabilities: { extensions: [], mimeTypes: [], features: [] },
					latest: {
						version: "1.1.0",
						tag: "v1.1.0",
						status: "stable",
						releasedAt: null,
						releaseUrl: "",
						download: {},
						sha256: "",
						size: 0,
					},
					versions: [],
					installedVersion: "1.0.0",
					updateAvailable: true,
				},
			],
		});
		const view = render(
			<Provider store={store}>
				<SidebarUpdateButton />
			</Provider>,
		);
		expect(view.getByTestId("update-badge").textContent).toBe("1");
		fireEvent.click(view.container.querySelector("button") as HTMLElement);
		expect(store.get(updateCenterOpenAtom)).toBe(true);
	});
});
