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

import { OfficialPluginSourceSection } from "./OfficialPluginSourceSection";

function entry(id: string, installed: string, latest: string): OfficialPluginEntry {
	const version = {
		version: latest,
		tag: `${id}-v${latest}`,
		status: "released",
		releasedAt: null,
		releaseUrl: "",
		download: { raw: `https://raw.example/${id}.centfoxpkg` },
		sha256: "a".repeat(64),
		size: 1,
	};
	return {
		id,
		name: { zh: id, en: id },
		description: { zh: "", en: "" },
		category: "file-preview",
		version: latest,
		pluginApiVersion: "^2.0.0",
		permissions: ["ui.slot.file-preview"],
		capabilities: { extensions: ["glb"], mimeTypes: [], features: [] },
		latest: version,
		versions: [version],
		installedVersion: installed,
		updateAvailable: installed !== latest,
	};
}

function catalog(plugins: OfficialPluginEntry[]): OfficialPluginCatalog {
	return { name: "centfox-plugins", updatedAt: null, fetchedFrom: null, stale: false, plugins };
}

describe("OfficialPluginSourceSection", () => {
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

	it("先展示缓存再后台刷新，显示更新角标并可检查更新/全部更新", async () => {
		const cached = catalog([entry("a-viewer", "0.1.0", "0.2.0"), entry("b-viewer", "0.1.0", "0.2.0")]);
		listOfficialPlugins.mockImplementation(async (_force?: boolean, cachedOnly?: boolean) =>
			cachedOnly ? cached : cached,
		);
		render(<OfficialPluginSourceSection />);

		// 缓存优先 + 后台 force 刷新
		await waitFor(() => expect(listOfficialPlugins).toHaveBeenCalledWith(false, true));
		await waitFor(() => expect(listOfficialPlugins).toHaveBeenCalledWith(true));
		// 更新角标（总数 + 单插件新版）
		expect(await screen.findByText("abilities:sources.official.updateBadge:2")).toBeTruthy();
		expect(screen.getAllByText("abilities:sources.official.newVersion:0.2.0")).toHaveLength(2);

		// 检查更新强制刷新
		const user = userEvent.setup();
		listOfficialPlugins.mockClear();
		await user.click(screen.getByText("abilities:sources.official.checkUpdates"));
		await waitFor(() => expect(listOfficialPlugins).toHaveBeenCalledWith(true));

		// 一键更新全部
		await user.click(screen.getByText("abilities:sources.official.updateAll:2"));
		await waitFor(() => expect(installOfficialPlugin).toHaveBeenCalledTimes(2));
		expect(installOfficialPlugin).toHaveBeenCalledWith("a-viewer", undefined);
		expect(installOfficialPlugin).toHaveBeenCalledWith("b-viewer", undefined);
		expect(grantPermissions).toHaveBeenCalledWith("a-viewer", ["ui.slot.file-preview"]);
	});
});
