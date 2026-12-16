import type { OfficialPluginCatalog, OfficialPluginEntry, UpdaterState } from "@preload/api";
import { describe, expect, it } from "vitest";
import { summarizeUpdates } from "./update-summary";

function plugin(id: string, updateAvailable: boolean): OfficialPluginEntry {
	return {
		id,
		name: { zh: id, en: id },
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
		updateAvailable,
	};
}

const catalog: OfficialPluginCatalog = {
	name: "official",
	updatedAt: null,
	fetchedFrom: null,
	stale: false,
	plugins: [plugin("a", true), plugin("b", false), plugin("c", true)],
};

describe("summarizeUpdates", () => {
	it("客户端与插件更新合并计数", () => {
		const updater: UpdaterState = { phase: "ready", currentVersion: "0.1.6", latestVersion: "0.1.7" };
		const summary = summarizeUpdates(updater, catalog);
		expect(summary.clientUpdate).toBe(true);
		expect(summary.pluginUpdates.map((p) => p.id)).toEqual(["a", "c"]);
		expect(summary.total).toBe(3);
	});

	it("无更新与无目录时总数为零；无版本号的失败不计角标", () => {
		expect(summarizeUpdates({ phase: "idle", currentVersion: "0.1.6" }, null).total).toBe(0);
		expect(summarizeUpdates({ phase: "error", currentVersion: "0.1.6" }, catalog).total).toBe(2);
		expect(summarizeUpdates({ phase: "error", currentVersion: "0.1.6", latestVersion: "0.1.7" }, null).total).toBe(1);
	});
});
