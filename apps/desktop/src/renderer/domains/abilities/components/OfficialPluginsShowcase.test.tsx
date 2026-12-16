// @vitest-environment jsdom

import type { OfficialPluginCatalog, OfficialPluginEntry } from "@preload/api";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key}:${Object.values(options).join(",")}` : key,
		i18n: { language: "zh" },
	}),
}));

import { OfficialPluginsShowcase } from "./OfficialPluginsShowcase";

function entry(overrides: Partial<OfficialPluginEntry> & { id: string }): OfficialPluginEntry {
	const latest = overrides.latest?.version ?? "0.2.0";
	const version = {
		version: latest,
		tag: `${overrides.id}-v${latest}`,
		status: "released",
		releasedAt: null,
		releaseUrl: "",
		download: { raw: `https://raw.example/${overrides.id}.centfoxpkg` },
		sha256: "a".repeat(64),
		size: 1,
	};
	return {
		name: { zh: `${overrides.id} 名称`, en: overrides.id },
		description: { zh: `${overrides.id} 描述`, en: `${overrides.id} description` },
		category: "file-preview",
		version: latest,
		pluginApiVersion: "^2.0.0",
		permissions: ["ui.slot.file-preview"],
		capabilities: { extensions: ["glb", "gltf"], mimeTypes: [], features: [] },
		latest: version,
		versions: [version],
		installedVersion: null,
		updateAvailable: false,
		...overrides,
	};
}

function catalog(plugins: OfficialPluginEntry[]): OfficialPluginCatalog {
	return { name: "centfox-plugins", updatedAt: null, fetchedFrom: null, stale: false, plugins };
}

describe("OfficialPluginsShowcase", () => {
	const listOfficialPlugins = vi.fn();
	const installOfficialPlugin = vi.fn(async (id: string) => ({ id, version: "0.2.0" }));
	const grantPermissions = vi.fn(async () => ({}));
	const setEnabled = vi.fn(async () => ({}));
	const reload = vi.fn(async () => ({}));

	beforeEach(() => {
		vi.clearAllMocks();
		localStorage.clear();
		(window as unknown as { centfox: unknown }).centfox = {
			abilities: { listOfficialPlugins, installOfficialPlugin },
			plugins: { grantPermissions, setEnabled, reload },
		};
	});
	afterEach(cleanup);

	it("置顶展示名称/描述/格式/安装状态/更新角标，并可一键安装与更新", async () => {
		const plugins = [
			entry({ id: "model3d-viewer" }),
			entry({ id: "cad-viewer", installedVersion: "0.1.0", updateAvailable: true }),
			entry({
				id: "done-viewer",
				installedVersion: "0.2.0",
				capabilities: {
					extensions: ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"],
					mimeTypes: [],
					features: [],
				},
			}),
		];
		listOfficialPlugins.mockImplementation(async () => catalog(plugins));
		render(<OfficialPluginsShowcase />);

		expect(await screen.findByText("abilities:sources.official.showcaseTitle")).toBeTruthy();
		expect(screen.getByText("model3d-viewer 名称")).toBeTruthy();
		expect(screen.getByText("model3d-viewer 描述")).toBeTruthy();
		expect(screen.getAllByText(".glb")).toHaveLength(2);
		expect(screen.getByText("+2")).toBeTruthy();
		// 更新角标：专区总数 + 单插件新版
		expect(screen.getByText("abilities:sources.official.updateBadge:1")).toBeTruthy();
		expect(screen.getByText("abilities:sources.official.newVersion:0.2.0")).toBeTruthy();
		// 安装状态：未装 / 已装旧版 / 已装最新版（禁用按钮）
		expect(screen.getByText("abilities:sources.official.notInstalled:0.2.0")).toBeTruthy();
		expect(screen.getByText("abilities:sources.official.installed:0.1.0,0.2.0")).toBeTruthy();
		expect(screen.getByText("abilities:sources.official.installedBadge").closest("button")?.disabled).toBe(true);

		const user = userEvent.setup();
		await user.click(screen.getByText("abilities:sources.official.install"));
		await waitFor(() => expect(installOfficialPlugin).toHaveBeenCalledWith("model3d-viewer", undefined));
		expect(grantPermissions).toHaveBeenCalledWith("model3d-viewer", ["ui.slot.file-preview"]);
		expect(setEnabled).toHaveBeenCalledWith("model3d-viewer", true);
		expect(reload).toHaveBeenCalledWith("model3d-viewer");

		await user.click(screen.getByText("abilities:sources.official.update"));
		await waitFor(() => expect(installOfficialPlugin).toHaveBeenCalledWith("cad-viewer", undefined));
	});

	it("官方源被关闭时整区隐藏且不拉目录", async () => {
		localStorage.setItem("centfox.officialPluginSource.enabled", "false");
		const { container } = render(<OfficialPluginsShowcase />);
		expect(container.firstChild).toBeNull();
		expect(listOfficialPlugins).not.toHaveBeenCalled();
	});

	it("目录加载失败时显示失败与重试，重试可恢复", async () => {
		listOfficialPlugins.mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Error("offline"));
		render(<OfficialPluginsShowcase />);
		expect(await screen.findByText("abilities:sources.official.loadFailed")).toBeTruthy();

		listOfficialPlugins.mockImplementation(async () => catalog([entry({ id: "model3d-viewer" })]));
		const user = userEvent.setup();
		await user.click(screen.getByText("abilities:sources.official.retry"));
		expect(await screen.findByText("model3d-viewer 名称")).toBeTruthy();
	});

	it("目录为空时不占位", async () => {
		listOfficialPlugins.mockImplementation(async () => catalog([]));
		const { container } = render(<OfficialPluginsShowcase />);
		await waitFor(() => expect(listOfficialPlugins).toHaveBeenCalledWith(true));
		await waitFor(() => expect(container.firstChild).toBeNull());
	});
});
