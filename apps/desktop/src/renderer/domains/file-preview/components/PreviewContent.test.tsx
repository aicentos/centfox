// @vitest-environment jsdom

import {
	pluginFilePreviewsAtom,
	previewDefaultRenderersAtom,
	type RegisteredFilePreview,
} from "@shared/store/atoms";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("react-i18next", () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key}:${Object.values(options).join(",")}` : key,
		i18n: { language: "zh" },
	}),
}));
vi.mock("../../plugins/runtime/plugin-i18n", () => ({
	PluginI18nBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	usePluginTextResolver: () => (_pluginId: string, raw: string | undefined) => raw ?? "",
}));

import { PreviewBody } from "./PreviewContent";

function renderer(pluginId: string, label: string, priority = 0): RegisteredFilePreview {
	return {
		pluginId,
		label,
		extensions: ["csv"],
		priority,
		component: () => <div>{`renderer:${label}`}</div>,
	};
}

function renderPreview(store: ReturnType<typeof createStore>, name = "data.csv", mime?: string) {
	return render(
		<Provider store={store}>
			<PreviewBody item={{ name, path: `/tmp/${name}`, mime }} />
		</Provider>,
	);
}

beforeEach(() => {
	localStorage.clear();
	// usePreviewBodyModel 的文件监听 / 读取走 window.centfox，测试里给空实现
	(window as unknown as { centfox: unknown }).centfox = {
		fs: {
			watchDir: vi.fn(async () => {}),
			unwatchDir: vi.fn(async () => {}),
			onDirChanged: vi.fn(() => () => {}),
			readTextPreviewFile: vi.fn(async () => ({ status: "unsupported" })),
			readFile: vi.fn(async () => ({ content: "", encoding: "utf8" })),
		},
		shell: { openPathWithDefaultApplication: vi.fn(async () => {}) },
		media: { getAudioMetadata: vi.fn(async () => null) },
	};
	navigate.mockClear();
	// jsdom 缺这些 Radix 菜单要用的 API
	HTMLElement.prototype.hasPointerCapture ??= () => false;
	HTMLElement.prototype.setPointerCapture ??= () => {};
	HTMLElement.prototype.releasePointerCapture ??= () => {};
	HTMLElement.prototype.scrollIntoView ??= () => {};
});

describe("PreviewBody 打开方式（P1-5）", () => {
	it("候选 >1 时可切换渲染器即时生效，并可设为默认持久化", async () => {
		const user = userEvent.setup();
		const store = createStore();
		store.set(pluginFilePreviewsAtom, [renderer("alpha", "Alpha", 10), renderer("beta", "Beta")]);
		renderPreview(store);
		expect(screen.getByText("renderer:Alpha")).toBeTruthy();

		await user.click(screen.getByRole("button", { name: "fileEditor.openWith" }));
		await user.click(await screen.findByText("Beta"));
		expect(screen.getByText("renderer:Beta")).toBeTruthy();
		// 仅切换不落盘
		expect(localStorage.getItem("centfox.preview.default.csv")).toBeNull();

		await user.click(screen.getByRole("button", { name: "fileEditor.openWith" }));
		await user.click(await screen.findByText("fileEditor.setDefaultRenderer:csv"));
		expect(localStorage.getItem("centfox.preview.default.csv")).toBe("beta");
		expect(store.get(previewDefaultRenderersAtom)).toEqual({ csv: "beta" });
	});

	it("已设默认时优先用默认渲染器，菜单可取消默认", async () => {
		const user = userEvent.setup();
		localStorage.setItem("centfox.preview.default.csv", "beta");
		const store = createStore();
		// atom 初始化时扫描 localStorage 的是在模块加载时；这里直接播种等价状态
		store.set(previewDefaultRenderersAtom, { extension: "csv", rendererId: "beta" });
		store.set(pluginFilePreviewsAtom, [renderer("alpha", "Alpha", 10), renderer("beta", "Beta")]);
		renderPreview(store);
		expect(screen.getByText("renderer:Beta")).toBeTruthy();

		await user.click(screen.getByRole("button", { name: "fileEditor.openWith" }));
		await user.click(await screen.findByText("fileEditor.clearDefaultRenderer:csv"));
		expect(localStorage.getItem("centfox.preview.default.csv")).toBeNull();
	});

	it("单候选时不出选择器", () => {
		const store = createStore();
		store.set(pluginFilePreviewsAtom, [renderer("alpha", "Alpha")]);
		// 单候选走 usePreviewBodyModel → PluginFilePreview，无打开方式按钮
		renderPreview(store);
		expect(screen.queryByRole("button", { name: "fileEditor.openWith" })).toBeNull();
	});
});

describe("PreviewBody 动态推荐插件", () => {
	function mockMarketplace(abilities: unknown[]) {
		const centfox = (window as unknown as { centfox: Record<string, unknown> }).centfox;
		const installOpenAbility = vi.fn(async () => {});
		const grantPermissions = vi.fn(async () => ({}));
		const setEnabled = vi.fn(async () => {});
		const reload = vi.fn(async () => ({}));
		centfox.abilities = {
			listOpenMarketplaces: vi.fn(async () => ({ abilities })),
			installOpenAbility,
		};
		centfox.plugins = { grantPermissions, setEnabled, reload };
		return { installOpenAbility, grantPermissions, setEnabled, reload };
	}

	it("市场无匹配时诚实提示暂不支持，不出安装按钮", async () => {
		mockMarketplace([]);
		const store = createStore();
		store.set(pluginFilePreviewsAtom, []);
		renderPreview(store, "drawing.dwg");
		expect((await screen.findAllByText(/fileEditor\.previewPluginUnavailable/)).length).toBeGreaterThan(0);
		expect(screen.queryByRole("button", { name: /previewPluginInstallAndOpen/ })).toBeNull();
	});

	it("市场有匹配时出安装并打开，点击走安装+授权+启用+重载", async () => {
		const user = userEvent.setup();
		const mocks = mockMarketplace([
			{
				slug: "model3d-viewer",
				type: "plugin",
				name: "3D Model Viewer",
				description: "Preview GLB models",
				tags: ["3d", "glb"],
				config: { permissions: ["ui.slot.file-preview"] },
				origin: { sourceId: "official" },
			},
		]);
		const store = createStore();
		store.set(pluginFilePreviewsAtom, []);
		renderPreview(store, "robot.glb");
		const button = await screen.findByRole("button", { name: /previewPluginInstallAndOpen/ });
		await user.click(button);
		expect(mocks.installOpenAbility).toHaveBeenCalledWith("plugin", "model3d-viewer", "official");
		expect(mocks.grantPermissions).toHaveBeenCalledWith("model3d-viewer", ["ui.slot.file-preview"]);
		expect(mocks.setEnabled).toHaveBeenCalledWith("model3d-viewer", true);
		expect(mocks.reload).toHaveBeenCalledWith("model3d-viewer");
	});

	it("未知扩展名触发官方源+市场查询，catalog 声明匹配时推荐安装", async () => {
		const user = userEvent.setup();
		const centfox = (window as unknown as { centfox: Record<string, unknown> }).centfox;
		const listOfficialPlugins = vi.fn(async () => ({
			plugins: [
				{
					id: "xyz-viewer",
					name: { zh: "XYZ 预览", en: "XYZ Viewer" },
					permissions: ["ui.slot.file-preview"],
					capabilities: { extensions: ["xyz123"], mimeTypes: [] },
					installedVersion: null,
				},
			],
		}));
		const listOpenMarketplaces = vi.fn(async () => ({ abilities: [] }));
		const installOfficialPlugin = vi.fn(async () => ({ id: "xyz-viewer", version: "1.0.0" }));
		const grantPermissions = vi.fn(async () => ({}));
		const setEnabled = vi.fn(async () => {});
		const reload = vi.fn(async () => ({}));
		centfox.abilities = { listOfficialPlugins, listOpenMarketplaces, installOfficialPlugin };
		centfox.plugins = { grantPermissions, setEnabled, reload };
		const store = createStore();
		store.set(pluginFilePreviewsAtom, []);
		renderPreview(store, "drawing.xyz123");
		const button = await screen.findByRole("button", { name: /previewPluginInstallAndOpen/ });
		expect(listOfficialPlugins).toHaveBeenCalled();
		expect(listOpenMarketplaces).toHaveBeenCalled();
		expect(screen.getByText(/previewPluginAvailable:XYZ 预览,\.xyz123/)).toBeTruthy();
		await user.click(button);
		expect(installOfficialPlugin).toHaveBeenCalledWith("xyz-viewer");
		expect(grantPermissions).toHaveBeenCalledWith("xyz-viewer", ["ui.slot.file-preview"]);
		expect(setEnabled).toHaveBeenCalledWith("xyz-viewer", true);
		expect(reload).toHaveBeenCalledWith("xyz-viewer");
	});

	it("未知扩展名两边都未匹配时诚实提示暂不支持", async () => {
		const centfox = (window as unknown as { centfox: Record<string, unknown> }).centfox;
		const listOfficialPlugins = vi.fn(async () => ({ plugins: [] }));
		const listOpenMarketplaces = vi.fn(async () => ({ abilities: [] }));
		centfox.abilities = { listOfficialPlugins, listOpenMarketplaces };
		const store = createStore();
		store.set(pluginFilePreviewsAtom, []);
		renderPreview(store, "drawing.xyz123");
		expect((await screen.findAllByText(/fileEditor\.previewPluginUnavailable/)).length).toBeGreaterThan(0);
		expect(listOfficialPlugins).toHaveBeenCalled();
		expect(listOpenMarketplaces).toHaveBeenCalled();
		expect(screen.queryByRole("button", { name: /previewPluginInstallAndOpen/ })).toBeNull();
	});

	it("无扩展名且无 MIME 时不发起动态查询", async () => {
		const centfox = (window as unknown as { centfox: Record<string, unknown> }).centfox;
		const listOfficialPlugins = vi.fn(async () => ({ plugins: [] }));
		const listOpenMarketplaces = vi.fn(async () => ({ abilities: [] }));
		centfox.abilities = { listOfficialPlugins, listOpenMarketplaces };
		const store = createStore();
		store.set(pluginFilePreviewsAtom, []);
		renderPreview(store, "README");
		// 给 effect 一个机会跑完，确认确实没有查询而非还没查。
		await screen.findByText(/fileEditor\.unsupported/);
		expect(listOfficialPlugins).not.toHaveBeenCalled();
		expect(listOpenMarketplaces).not.toHaveBeenCalled();
	});
});
