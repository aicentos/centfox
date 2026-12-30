import type { FSWatcher } from "node:fs";
import { watch } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { resolveNodeConfigurationValue } from "@centfox/runtime-node/host";
import { checkSandboxUserDirectory } from "@centfox/runtime-node/sandbox";
import { isSshProjectUri } from "@centfox/ssh-transport";
import { BrowserWindow, clipboard, ipcMain } from "electron";
import type {
	McpConfigData,
	McpHttpServerConfigData,
	McpServerCommonConfigData,
	McpServerConfigData,
	McpStdioServerConfigData,
} from "../../preload/api-types/mcp.js";
import type {
	FsEditableTextSnapshot,
	FsEntry,
	FsFileRef,
	FsSaveEditableTextOptions,
	FsSaveEditableTextResult,
	FsTextPreviewResult,
} from "../../preload/fs-types.js";
import {
	FS_NEEDS_PREVIEW_CONSENT_CHANNEL,
	FS_READ_TEXT_PREVIEW_CHANNEL,
	FS_REQUEST_PREVIEW_CONSENT_CHANNEL,
} from "../../preload/fs-types.js";
import { isRemoteMcpServer } from "../../shared/mcp-server-kind.js";
import { normalizeNotificationPreferences } from "../../shared/notification-preferences.js";
import { normalizeSandboxDirectories } from "../../shared/sandbox-directories.js";
import { normalizeSwarmSettings } from "../../shared/swarm-settings.js";
				sandboxDirectories:
					patch.sandboxDirectories !== undefined
						? normalizeSandboxDirectories({ ...current.sandboxDirectories, ...patch.sandboxDirectories })
						: current.sandboxDirectories,
			};
		});
		// Allow all known roots for file operations
		for (const p of next.projects) allowProjectRoot(p.path);
		for (const p of next.archivedProjects) allowProjectRoot(p.path);
		if (next.workspacePath) allowProjectRoot(next.workspacePath);
		if (patch.shortcuts !== undefined) {
			const bindings = next.shortcuts?.bindings ?? {};
			shortcuts.notifyBindingsChanged(bindings as Record<string, string>);
		}
		// 代理改动必须立刻生效：用户改完地址不该还得重启应用。
		if (patch.proxy !== undefined) await refreshDesktopProxy();
	});

	ipcMain.handle(CHANNELS.CONFIG_CHECK_SANDBOX_DIRECTORY, async (_event, path: unknown) => {
		assertNonEmptyString(path, "path");
		return (await checkSandboxUserDirectory(path)) ?? null;
	});

	ipcMain.handle(CHANNELS.CONFIG_RECHECK_SANDBOX, () => recheckSandboxCapability());

	ipcMain.handle(CHANNELS.MODELS_GET, async (): Promise<ModelsConfig> => {
		return models.getRendererConfig();
	});

	ipcMain.handle(CHANNELS.MODELS_SET, async (_event, config: unknown) => {
		if (typeof config !== "object" || config === null) throw new Error("Invalid models config");
		await models.replaceConfig(config as ModelsConfig);
	});

	ipcMain.handle(CHANNELS.MODELS_GET_DIAGNOSTICS, () => getDesktopModelsDiagnostics());

	ipcMain.handle(CHANNELS.MODELS_COPY_API_KEY, async (_event, providerId: unknown): Promise<boolean> => {
		assertNonEmptyString(providerId, "providerId");
		const keyConfig = await models.getProviderApiKey(providerId.trim());
		const apiKey = keyConfig ? resolveNodeConfigurationValue(keyConfig) : undefined;
		if (!apiKey) return false;

		clipboard.writeText(apiKey);
		if (apiKeyClipboardClearTimer) clearTimeout(apiKeyClipboardClearTimer);
		copiedApiKey = apiKey;
		apiKeyClipboardClearTimer = setTimeout(clearCopiedApiKey, 30_000);
		return true;
	});

	ipcMain.handle(CHANNELS.MODELS_PROBE, async (_event, ref: { provider: string; model: string }) => {
		return probeModelProvider(ref);
	});

	ipcMain.handle(CHANNELS.MODELS_FETCH_PROVIDER_MODELS, async (_event, providerName: unknown) => {
		if (typeof providerName !== "string" || !providerName.trim()) throw new Error("Invalid provider name");
		return fetchProviderModels(providerName.trim());
	});

	ipcMain.handle(CHANNELS.MODELS_LOOKUP_MODEL_METADATA, async (_event, modelId: unknown) => {
		if (typeof modelId !== "string" || !modelId.trim()) throw new Error("Invalid model id");
		return lookupModelMetadata(modelId.trim());
	});

	ipcMain.handle(CHANNELS.MCP_LIST_TOOLS, async (_event, serverName: unknown, cwd: unknown) => {
		if (typeof serverName !== "string" || !serverName.trim()) throw new Error("Invalid server name");
		return getDesktopMcpToolsService().list(serverName.trim(), typeof cwd === "string" ? cwd : undefined);
	});

	ipcMain.handle(CHANNELS.MCP_LIST_REFERENCEABLE, async (_event, cwd: unknown) => {
		return listDesktopReferenceableMcpServers(typeof cwd === "string" ? cwd : undefined);
	});

	ipcMain.handle(CHANNELS.MCP_GET, async (): Promise<McpConfig> => {
		return mcp.getConfig();
	});

	ipcMain.handle(CHANNELS.MCP_SET, async (_event, config: unknown) => {
		await mcp.replaceConfig(config);
		// 不再在保存时 fan-out 重建所有 session。改为每个 session 在用户发
		// prompt 时按需 diff-reload（见 AgentSession._maybeReloadMcpForPrompt）。
		// 这样未使用的 session 不付出代价，且批量任务也能自然感知到变化。
	});

	ipcMain.handle(CHANNELS.MCP_LOGIN, async (_event, serverName: unknown, options?: unknown) => {
		if (typeof serverName !== "string" || !serverName.trim()) {
			throw new Error("Invalid server name");
		}
		const name = serverName.trim();
		const opts = typeof options === "object" && options !== null ? (options as Record<string, unknown>) : {};
		const optionUrl = typeof opts.url === "string" ? opts.url.trim() : "";
		let oauthClientId = typeof opts.oauthClientId === "string" ? opts.oauthClientId.trim() : "";
		let deviceFlow = opts.oauthDeviceFlow === true;
		let scopes = typeof opts.oauthScopes === "string" ? opts.oauthScopes : "";

		let serverUrl = optionUrl;
		// 授权会话要与服务器实际使用的传输一致，否则 SSE 服务器的 token 端点对不上。
		let transport: "streamable-http" | "sse" = "streamable-http";
		// Read mcp.json for anything not passed by the renderer (re-authorize path).
		if (!serverUrl || !oauthClientId || !deviceFlow || !scopes) {
			const config = await mcp.getConfig();
			const server = config.mcpServers[name];
			if (!serverUrl) {
				if (!server) throw new Error(`MCP server '${name}' not found`);
				if (!isRemoteMcpServer(server) || typeof server.url !== "string" || !server.url.trim()) {
					throw new Error(`MCP server '${name}' is not a remote MCP server`);
				}
				serverUrl = server.url.trim();
			}
			if (server && isRemoteMcpServer(server)) {
				if (server.type === "sse") transport = "sse";
				if (!oauthClientId && typeof server.oauthClientId === "string") oauthClientId = server.oauthClientId.trim();
				if (!deviceFlow && server.oauthDeviceFlow === true) deviceFlow = true;
				if (!scopes && typeof server.oauthScopes === "string") scopes = server.oauthScopes;
			}
		}

		if (deviceFlow) {
			if (!oauthClientId) throw new Error(`MCP server '${name}' is missing oauthClientId for the device flow`);
			await mcpOAuth.loginDevice({
				serverName: name,
				serverUrl,
				clientId: oauthClientId,
				scopes: scopes || undefined,
			});
			return;
		}

		await mcpOAuth.loginBrowser({
			serverName: name,
			serverUrl,
			oauthClientId: oauthClientId || undefined,
			transport,
		});
	});

	ipcMain.handle(CHANNELS.MCP_LOGOUT, async (_event, serverName: unknown) => {
		if (typeof serverName !== "string" || !serverName.trim()) {
			throw new Error("Invalid server name");
		}
		mcpOAuth.logout(serverName.trim());
	});

	ipcMain.handle(CHANNELS.MCP_HAS_AUTH, async (_event, serverName: unknown): Promise<boolean> => {
		if (typeof serverName !== "string" || !serverName.trim()) return false;
		return mcpOAuth.hasAuth(serverName.trim());
	});

	ipcMain.handle(CHANNELS.MCP_AUTH_STATUS, async (_event, serverNames: unknown): Promise<Record<string, boolean>> => {
		if (!Array.isArray(serverNames)) return {};
		const result: Record<string, boolean> = {};
		for (const name of serverNames) {
			if (typeof name === "string" && name.trim()) {
				result[name.trim()] = mcpOAuth.hasAuth(name.trim());
			}
		}
		return result;
	});

	ipcMain.handle(CHANNELS.MCP_GET_SETUP_LOGIN_STATUS, async (_event, serverName: unknown) => {
		assertNonEmptyString(serverName, "serverName");
		return getDesktopMcpSetupLoginService().getStatus(serverName.trim());
	});

	ipcMain.handle(CHANNELS.MCP_START_SETUP_LOGIN, async (_event, serverName: unknown, requestId: unknown) => {
		assertNonEmptyString(serverName, "serverName");
		assertNonEmptyString(requestId, "requestId");
		return getDesktopMcpSetupLoginService().start(serverName.trim(), requestId.trim());
	});

	ipcMain.handle(CHANNELS.MCP_CANCEL_SETUP_LOGIN, (_event, requestId: unknown) => {
		assertNonEmptyString(requestId, "requestId");
		return getDesktopMcpSetupLoginService().cancel(requestId.trim());
	});

	ipcMain.handle(CHANNELS.MCP_CLEAR_SETUP_LOGIN, async (_event, serverName: unknown) => {
		assertNonEmptyString(serverName, "serverName");
		return getDesktopMcpSetupLoginService().clear(serverName.trim());
	});

	ipcMain.handle(CHANNELS.GIT_STATUS, async (_event, rootPath: unknown) => {
		assertNonEmptyString(rootPath, "rootPath");
		const statusMap = await getGitStatus(rootPath);
		const result: Record<string, string> = {};
		for (const [path, entry] of statusMap) result[path] = entry.status;
		return result;
	});
	return () => {
		void getDesktopMcpSetupLoginService().cancelAll();
		// Close all directory watchers
		for (const entry of watchers.values()) entry.watcher.close();
		watchers.clear();
		disposeAllRemoteDirectoryWatchers();
		for (const timer of debounceTimers.values()) clearTimeout(timer);
		debounceTimers.clear();
		if (apiKeyClipboardClearTimer) clearTimeout(apiKeyClipboardClearTimer);
		clearCopiedApiKey();

		ipcMain.removeHandler(CHANNELS.READ_DIR);
		ipcMain.removeHandler(CHANNELS.READ_FILE);
		ipcMain.removeHandler(FS_READ_TEXT_PREVIEW_CHANNEL);
		ipcMain.removeHandler(FS_NEEDS_PREVIEW_CONSENT_CHANNEL);
		ipcMain.removeHandler(FS_REQUEST_PREVIEW_CONSENT_CHANNEL);
		ipcMain.removeHandler(CHANNELS.READ_EDITABLE_TEXT);
		ipcMain.removeHandler(CHANNELS.SAVE_EDITABLE_TEXT);
		ipcMain.removeHandler(CHANNELS.WRITE_FILE);
		ipcMain.removeHandler(CHANNELS.STAT);
		ipcMain.removeHandler(CHANNELS.RENAME);
		ipcMain.removeHandler(CHANNELS.DELETE);
		ipcMain.removeHandler(CHANNELS.MOVE);
		ipcMain.removeHandler(CHANNELS.CREATE_ENTRY);
		ipcMain.removeHandler(CHANNELS.CREATE_DIRECTORY);
		ipcMain.removeHandler(CHANNELS.LIST_SUB_DIRS);
		ipcMain.removeHandler(CHANNELS.LIST_FILES_RECURSIVE);
		ipcMain.removeHandler(CHANNELS.WATCH_DIR);
		ipcMain.removeHandler(CHANNELS.UNWATCH_DIR);
		ipcMain.removeHandler(CHANNELS.CONFIG_GET);
		ipcMain.removeHandler(CHANNELS.CONFIG_SET);
		ipcMain.removeHandler(CHANNELS.CONFIG_CHECK_SANDBOX_DIRECTORY);
		ipcMain.removeHandler(CHANNELS.CONFIG_RECHECK_SANDBOX);
		ipcMain.removeHandler(CHANNELS.MODELS_GET);
		ipcMain.removeHandler(CHANNELS.MODELS_SET);
		ipcMain.removeHandler(CHANNELS.MODELS_GET_DIAGNOSTICS);
		ipcMain.removeHandler(CHANNELS.MODELS_COPY_API_KEY);
		ipcMain.removeHandler(CHANNELS.MODELS_PROBE);
		ipcMain.removeHandler(CHANNELS.MODELS_FETCH_PROVIDER_MODELS);
		ipcMain.removeHandler(CHANNELS.MODELS_LOOKUP_MODEL_METADATA);
		ipcMain.removeHandler(CHANNELS.MCP_LIST_TOOLS);
		ipcMain.removeHandler(CHANNELS.MCP_LIST_REFERENCEABLE);
		ipcMain.removeHandler(CHANNELS.MCP_GET);
		ipcMain.removeHandler(CHANNELS.MCP_SET);
		ipcMain.removeHandler(CHANNELS.MCP_LOGIN);
		ipcMain.removeHandler(CHANNELS.MCP_LOGOUT);
		ipcMain.removeHandler(CHANNELS.MCP_HAS_AUTH);
		ipcMain.removeHandler(CHANNELS.MCP_AUTH_STATUS);
		ipcMain.removeHandler(CHANNELS.MCP_GET_SETUP_LOGIN_STATUS);
		ipcMain.removeHandler(CHANNELS.MCP_START_SETUP_LOGIN);
		ipcMain.removeHandler(CHANNELS.MCP_CANCEL_SETUP_LOGIN);
		ipcMain.removeHandler(CHANNELS.MCP_CLEAR_SETUP_LOGIN);
		ipcMain.removeHandler(CHANNELS.GIT_STATUS);
		disposeModelChanged();
	};
}
