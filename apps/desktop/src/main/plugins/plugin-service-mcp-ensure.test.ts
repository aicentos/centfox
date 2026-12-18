import type { PluginServiceStatus } from "@centfox-org/plugin-sdk";
import { describe, expect, it, vi } from "vitest";
import type { InstalledPlugin } from "../../preload/api-types/plugins.js";
import { collectPluginServiceMcpTargets, PluginServiceMcpEnsurer } from "./plugin-service-mcp-ensure.js";

function plugin(overrides: Partial<InstalledPlugin> = {}): InstalledPlugin {
	return {
		id: "open-ai-canvas",
		name: "Open AI Canvas",
		version: "0.1.96",
		activeVersion: "0.1.96",
		pluginApiVersion: "^2.4.0",
		moduleFederation: { remoteName: "openAiCanvas", expose: "./plugin" },
		entryUrl: "centfox-plugin://open-ai-canvas/index.js",
		styleUrls: [],
		permissions: ["agent.mcp.control", "agent.skills.control"],
		grantedPermissions: ["agent.mcp.control", "agent.skills.control"],
		allowedNetworkHosts: [],
		allowedBrowserHosts: [],
		declaredCommands: [],
		grantedCommandNames: [],
		defaultLocale: "zh",
		locales: {},
		enabled: true,
		required: false,
		installedAt: "2026-01-01T00:00:00.000Z",
		updatedAt: "2026-01-01T00:00:00.000Z",
		source: "remote",
		trustLevel: "local",
		rootPath: "C:/plugins/open-ai-canvas",
		agent: {
			skillPaths: ["agent/skills"],
			mcpServers: {
				"open-ai-canvas": { type: "service", serviceId: "open-ai-canvas", path: "/mcp" },
			},
		},
		...overrides,
	};
}

function status(overrides: Partial<PluginServiceStatus> = {}): PluginServiceStatus {
	return {
		serviceId: "open-ai-canvas",
		phase: "stopped",
		version: "0.2.57",
		installed: true,
		recentOutput: "",
		...overrides,
	};
}

function ensurer(plugins: InstalledPlugin[], serviceStatus: PluginServiceStatus) {
	const start = vi.fn(async () => status({ phase: "ready" }));
	const installBundled = vi.fn(async () => status({ installed: true }));
	const getStatus = vi.fn(async () => serviceStatus);
	const logger = { debug: vi.fn(), warn: vi.fn() };
	const instance = new PluginServiceMcpEnsurer({
		listPlugins: () => plugins,
		isContributionModeActive: () => true,
		getStatus,
		installBundled,
		start,
		logger,
	});
	return { instance, start, installBundled, getStatus, logger };
}

describe("collectPluginServiceMcpTargets", () => {
	it("collects enabled, granted, mode-active service MCP targets", () => {
		expect(collectPluginServiceMcpTargets([plugin()], () => true)).toEqual([
			{ pluginId: "open-ai-canvas", localName: "open-ai-canvas", serviceId: "open-ai-canvas" },
		]);
	});

	it("skips disabled plugins, ungranted MCP, inactive contribution mode and disabled servers", () => {
		expect(collectPluginServiceMcpTargets([plugin({ enabled: false })], () => true)).toEqual([]);
		expect(collectPluginServiceMcpTargets([plugin({ grantedPermissions: [] })], () => true)).toEqual([]);
		expect(collectPluginServiceMcpTargets([plugin()], () => false)).toEqual([]);
		expect(
			collectPluginServiceMcpTargets(
				[
					plugin({
						agent: {
							mcpServers: {
								canvas: { type: "service", serviceId: "canvas", path: "/mcp", disabled: true },
							},
						},
					}),
				],
				() => true,
			),
		).toEqual([]);
	});
});

describe("PluginServiceMcpEnsurer", () => {
	it("starts an installed-but-stopped service so its tools inject into normal sessions", async () => {
		const { instance, start } = ensurer([plugin()], status());
		instance.ensureEnabled();
		await vi.waitFor(() => expect(start).toHaveBeenCalledWith("open-ai-canvas", "open-ai-canvas"));
	});

	it("auto-installs the bundled payload then starts when the runtime is not installed yet", async () => {
		const { instance, start, installBundled } = ensurer([plugin()], status({ installed: false }));
		instance.ensureEnabled();
		await vi.waitFor(() => expect(start).toHaveBeenCalledWith("open-ai-canvas", "open-ai-canvas"));
		expect(installBundled).toHaveBeenCalledWith("open-ai-canvas", "open-ai-canvas");
	});

	it("leaves the plugin install flow in charge when the bundled payload is missing", async () => {
		const { instance, start, installBundled } = ensurer([plugin()], status({ installed: false }));
		installBundled.mockRejectedValueOnce(new Error("Bundled service artifact missing"));
		instance.ensureEnabled();
		await vi.waitFor(() => expect(installBundled).toHaveBeenCalled());
		expect(start).not.toHaveBeenCalled();
	});

	it("does not restart a service that is already ready or starting", async () => {
		for (const phase of ["ready", "starting", "installing", "stopping", "disabled"] as const) {
			const { instance, start, getStatus } = ensurer([plugin()], status({ phase }));
			instance.ensurePlugin("open-ai-canvas");
			await vi.waitFor(() => expect(getStatus).toHaveBeenCalled());
			expect(start).not.toHaveBeenCalled();
		}
	});

	it("retries a failed service on the next explicit ensure", async () => {
		const { instance, start } = ensurer([plugin()], status({ phase: "failed" }));
		instance.ensurePlugin("open-ai-canvas");
		await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
	});
});
