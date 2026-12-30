import type { IpcRenderer, IpcRendererEvent, WebUtils } from "electron";
import {
	PERSIST_IMAGE_FILES_CHANNEL,
	PERSIST_PASTED_TEXT_CHANNEL,
	STAGE_LOCAL_ATTACHMENTS_CHANNEL,
} from "../../shared/image-cache.js";
import { PROJECTS_CHANNELS } from "../../shared/projects-ipc.js";
import type { DesktopApi } from "../api.js";
import type { DesktopThemeChangeRequest } from "../api-types/theme.js";
import {
	FS_NEEDS_PREVIEW_CONSENT_CHANNEL,
	FS_READ_TEXT_PREVIEW_CHANNEL,
	FS_REQUEST_PREVIEW_CONSENT_CHANNEL,
} from "../fs-types.js";
import { onIpcEvent, onIpcVoidEvent } from "./helper.js";

export function createSystemApi(
	ipc: IpcRenderer,
	webUtils: WebUtils,
): Pick<
	DesktopApi,
	| "dialog"
	| "theme"
	| "fs"
	| "skills"
	| "config"
	| "knowledge"
	| "models"
	| "mcp"
	| "media"
	| "runtimes"
	| "settings"
	| "subscription"
	| "shell"
	| "clipboard"
	| "window"
	| "auth"
	| "sponsors"
	| "updater"
	| "tray"
	| "debug"
	| "diagnostics"
	| "permissions"
> {
	return {
		dialog: {
			selectFolder: () => ipc.invoke("centfox:dialog:select-folder"),
			selectFolders: () => ipc.invoke("centfox:dialog:select-folders"),
			selectImages: () => ipc.invoke("centfox:dialog:select-images"),
			selectFiles: (defaultPath) => ipc.invoke("centfox:dialog:select-files", defaultPath),
			openFileContents: (options) => ipc.invoke("centfox:dialog:open-file-contents", options),
			saveHtml: (defaultFileName, content) => ipc.invoke("centfox:dialog:save-html", defaultFileName, content),
			selectFile: (options) => ipc.invoke("centfox:dialog:select-file", options),
			saveData: (defaultFileName, content, encoding, options) =>
				ipc.invoke("centfox:dialog:save-data", defaultFileName, content, encoding, options),
			saveCopy: (sourcePath, options) => ipc.invoke("centfox:dialog:save-copy", sourcePath, options),
			persistImages: (sessionId, images) => ipc.invoke("centfox:dialog:persist-images", sessionId, images),
			persistImageFiles: async (sessionId, files) => {
				const images = await Promise.all(
					files.map(async (file) => {
						const path = webUtils.getPathForFile(file);
						return {
							id: crypto.randomUUID(),
							mimeType: file.type || "image/png",
							source: path
								? ({ kind: "file-path", path } as const)
								: ({ kind: "bytes", data: await file.arrayBuffer() } as const),
						};
					}),
				);
				return ipc.invoke(PERSIST_IMAGE_FILES_CHANNEL, sessionId, images);
			},
			persistPastedText: (sessionId, id, text) => ipc.invoke(PERSIST_PASTED_TEXT_CHANNEL, sessionId, id, text),
			stageLocalAttachments: (sessionId, paths) =>
				ipc.invoke(STAGE_LOCAL_ATTACHMENTS_CHANNEL, sessionId, [...paths]),
		},
		theme: {
			set: (mode) => ipc.invoke("centfox:theme:set", mode),
			getNative: () => ipc.invoke("centfox:theme:get-native"),
			onNativeChanged: (handler) => onIpcEvent(ipc, "centfox:theme:native-changed", handler),
			onModeRequested: (handler) => onIpcEvent(ipc, "centfox:theme:mode-requested", handler),
			onChangeRequested: (handler) => {
				const listener = (_event: IpcRendererEvent, data: unknown) => {
					const request = data as {
						requestId?: unknown;
						mode?: unknown;
						themeId?: unknown;
						cursorStyle?: unknown;
					};
					if (typeof request.requestId !== "string") return;
					const changeRequest: DesktopThemeChangeRequest = {};
					if (request.mode === "light" || request.mode === "dark" || request.mode === "auto") {
						changeRequest.mode = request.mode;
					}
					if (typeof request.themeId === "string") {
						changeRequest.themeId = request.themeId;
					}
					if (request.cursorStyle === "default" || request.cursorStyle === "stoat") {
						changeRequest.cursorStyle = request.cursorStyle;
					}
					void Promise.resolve(handler(changeRequest)).then(
						(state) => ipc.send("centfox:theme:change-response", { requestId: request.requestId, state }),
						(error: unknown) =>
							ipc.send("centfox:theme:change-response", {
								requestId: request.requestId,
								error: error instanceof Error ? error.message : String(error),
							}),
					);
				};
				ipc.on("centfox:theme:change-requested", listener);
				return () => ipc.removeListener("centfox:theme:change-requested", listener);
			},
			onStateRequested: (handler) => {
				const listener = (_event: IpcRendererEvent, data: unknown) => {
					const request = data as { requestId?: unknown };
					if (typeof request.requestId !== "string") return;
					void Promise.resolve(handler()).then(
						(state) => ipc.send("centfox:theme:state-response", { requestId: request.requestId, state }),
						(error: unknown) =>
							ipc.send("centfox:theme:state-response", {
								requestId: request.requestId,
								error: error instanceof Error ? error.message : String(error),
							}),
					);
				};
				ipc.on("centfox:theme:state-requested", listener);
				return () => ipc.removeListener("centfox:theme:state-requested", listener);
			},
			onHelpRequested: (handler) => {
				const listener = (_event: IpcRendererEvent, data: unknown) => {
					const request = data as { requestId?: unknown };
					if (typeof request.requestId !== "string") return;
					void Promise.resolve(handler()).then(
						(help) => ipc.send("centfox:theme:help-response", { requestId: request.requestId, help }),
						(error: unknown) =>
							ipc.send("centfox:theme:help-response", {
								requestId: request.requestId,
								error: error instanceof Error ? error.message : String(error),
							}),
					);
				};
				ipc.on("centfox:theme:help-requested", listener);
				return () => ipc.removeListener("centfox:theme:help-requested", listener);
			},
		},
		fs: {
			readDir: (dirPath) => ipc.invoke("centfox:fs:read-dir", dirPath),
			readFile: (filePath) => ipc.invoke("centfox:fs:read-file", filePath),
			readTextPreviewFile: (filePath) => ipc.invoke(FS_READ_TEXT_PREVIEW_CHANNEL, filePath),
			needsPreviewConsent: (filePath) => ipc.invoke(FS_NEEDS_PREVIEW_CONSENT_CHANNEL, filePath),
			requestPreviewConsent: (filePath) => ipc.invoke(FS_REQUEST_PREVIEW_CONSENT_CHANNEL, filePath),
			readEditableTextFile: (filePath) => ipc.invoke("centfox:fs:read-editable-text", filePath),
			saveEditableTextFile: (filePath, content, options) =>
				ipc.invoke("centfox:fs:save-editable-text", filePath, content, options),
			writeFile: (filePath, content, encoding) =>
				ipc.invoke("centfox:fs:write-file", filePath, content, encoding ?? "utf8"),
			stat: (filePath) => ipc.invoke("centfox:fs:stat", filePath),
			rename: (oldPath, newPath) => ipc.invoke("centfox:fs:rename", oldPath, newPath),
			delete: (targetPath) => ipc.invoke("centfox:fs:delete", targetPath),
			move: (sourcePath, destDir) => ipc.invoke("centfox:fs:move", sourcePath, destDir),
			prepareDrop: (files, destinationDirectory) => {
				const sourcePaths = files.map((file) => webUtils.getPathForFile(file)).filter(Boolean);
				return ipc.invoke("centfox:file-transfer:prepare-drop", sourcePaths, destinationDirectory);
			},
			prepareTransfer: (sourcePaths, destinationDirectory) =>
				ipc.invoke("centfox:file-transfer:prepare-drop", [...sourcePaths], destinationDirectory),
			commitDrop: (planId, action, conflictPolicy) =>
				ipc.invoke("centfox:file-transfer:commit-drop", planId, action, conflictPolicy),
			cancelDrop: (planId) => ipc.invoke("centfox:file-transfer:cancel-drop", planId),
			startDrag: (paths) => ipc.send("centfox:file-transfer:start-drag", [...paths]),
			cacheDragIcon: (path, pngDataUrl) => ipc.send("centfox:file-transfer:cache-drag-icon", path, pngDataUrl),
			createEntry: (parentDirectory, name, kind) =>
				ipc.invoke("centfox:fs:create-entry", parentDirectory, name, kind),
			createDirectory: (dirPath) => ipc.invoke("centfox:fs:create-directory", dirPath),
			listSubDirs: (dirPath) => ipc.invoke("centfox:fs:list-sub-dirs", dirPath),
			listFilesRecursive: (rootPath, options) => ipc.invoke("centfox:fs:list-files-recursive", rootPath, options),
			gitStatus: (rootPath) => ipc.invoke("centfox:fs:git-status", rootPath),
			watchDir: (dirPath) => ipc.invoke("centfox:fs:watch-dir", dirPath),
			unwatchDir: (dirPath) => ipc.invoke("centfox:fs:unwatch-dir", dirPath),
			onDirChanged: (handler) => onIpcEvent(ipc, "centfox:fs:dir-changed", handler),
			pathForFile: (file) => webUtils.getPathForFile(file),
		},
		skills: {
			list: (cwd) => ipc.invoke("centfox:skills:list", cwd),
			installFromMarket: (name, archiveBuffer, type, meta) =>
				ipc.invoke("centfox:skills:install-from-market", name, archiveBuffer, type, meta),
			installFromMarketSlug: (type, slug) => ipc.invoke("centfox:skills:install-from-market-slug", type, slug),
			importCustom: (archiveBuffer) => ipc.invoke("centfox:skills:import-custom", archiveBuffer),
			uninstall: (name, type) => ipc.invoke("centfox:skills:uninstall", name, type),
			toggle: (name) => ipc.invoke("centfox:skills:toggle", name),
			getMarketManifest: () => ipc.invoke("centfox:skills:get-market-manifest"),
			getSkillMdPath: (name, type) => ipc.invoke("centfox:skills:get-skill-md-path", name, type),
			readSwarm: (name) => ipc.invoke("centfox:skills:swarm:read", name),
			previewSwarmWrite: (request) => ipc.invoke("centfox:skills:swarm:preview", request),
			createSwarm: (input) => ipc.invoke("centfox:skills:swarm:create", input),
			updateSwarm: (input) => ipc.invoke("centfox:skills:swarm:update", input),
			convertSwarmToRegular: (name) => ipc.invoke("centfox:skills:swarm:convert-to-regular", name),
			convertRegularToSwarm: (name) => ipc.invoke("centfox:skills:swarm:convert-from-regular", name),
			onChanged: (handler) => onIpcVoidEvent(ipc, "centfox:skills:changed", handler),
		},
		config: {
			get: () => ipc.invoke("centfox:config:get"),
			set: (config) => ipc.invoke("centfox:config:set", config),
			checkSandboxDirectory: (path) => ipc.invoke("centfox:config:check-sandbox-directory", path),
			recheckSandbox: () => ipc.invoke("centfox:config:recheck-sandbox"),
			onShortcutsChanged: (handler) => onIpcEvent(ipc, "centfox:shortcuts:changed", handler),
			onProjectsChanged: (handler) => onIpcVoidEvent(ipc, PROJECTS_CHANNELS.CHANGED, handler),
		},
		knowledge: {
			scanNow: () => ipc.invoke("centfox:kb:scan-now"),
			retryFailed: () => ipc.invoke("centfox:kb:retry-failed"),
			reload: () => ipc.invoke("centfox:kb:reload"),
			list: () => ipc.invoke("centfox:kb:list"),
			listDir: (kbId, relPath) => ipc.invoke("centfox:kb:list-dir", kbId, relPath),
			fileStatuses: () => ipc.invoke("centfox:kb:statuses"),
			addFiles: (kbId, sourcePaths, move) => ipc.invoke("centfox:kb:add-files", kbId, sourcePaths, move),
			deleteEntry: (kbId, relPath) => ipc.invoke("centfox:kb:delete-entry", kbId, relPath),
			renameEntry: (kbId, relPath, newName) => ipc.invoke("centfox:kb:rename-entry", kbId, relPath, newName),
			create: (name) => ipc.invoke("centfox:kb:create", name),
			delete: (name) => ipc.invoke("centfox:kb:delete", name),
			rename: (oldName, newName) => ipc.invoke("centfox:kb:rename", oldName, newName),
			clearWiki: () => ipc.invoke("centfox:kb:clear-wiki"),
			clearRecords: () => ipc.invoke("centfox:kb:clear-records"),
			deleteWiki: (kbId, relPaths) => ipc.invoke("centfox:kb:delete-wiki", kbId, relPaths),
			isProcessing: () => ipc.invoke("centfox:kb:is-processing"),
			onProcessingChanged: (handler) => onIpcEvent(ipc, "centfox:kb:processing-changed", handler),
			onStatusesChanged: (handler) => onIpcEvent(ipc, "centfox:kb:statuses-changed", handler),
		},
		models: {
			get: () => ipc.invoke("centfox:models:get"),
			set: (config) => ipc.invoke("centfox:models:set", config),
			getDiagnostics: () => ipc.invoke("centfox:models:get-diagnostics"),
			copyApiKey: (providerId) => ipc.invoke("centfox:models:copy-api-key", providerId),
			fetchRemote: () => ipc.invoke("centfox:models:fetch-remote"),
			listPresets: () => ipc.invoke("centfox:models:list-presets"),
			takeMagpieHandoverNotice: () => ipc.invoke("centfox:models:take-magpie-handover-notice"),
			refreshPresetModels: (providerId, apiKey, baseUrl, savedProviderId) =>
				ipc.invoke("centfox:models:refresh-preset-models", providerId, apiKey, baseUrl, savedProviderId),
			testModel: (providerId, modelId) => ipc.invoke("centfox:models:test-model", providerId, modelId),
			refreshPresetCatalog: () => ipc.invoke("centfox:models:refresh-preset-catalog"),
			onPresetsUpdated: (handler) => onIpcVoidEvent(ipc, "centfox:models:presets-updated", handler),
			probe: (ref) => ipc.invoke("centfox:models:probe", ref),
			fetchProviderModels: (providerName) => ipc.invoke("centfox:models:fetch-provider-models", providerName),
			lookupModelMetadata: (modelId) => ipc.invoke("centfox:models:lookup-model-metadata", modelId),
			onChanged: (handler) => onIpcEvent(ipc, "centfox:models:changed", handler),
			exportProviderConfig: (input) => ipc.invoke("centfox:models:export-provider-config", input),
			previewProviderConfigImport: () => ipc.invoke("centfox:models:preview-provider-config-import"),
			applyProviderConfigImport: (input) => ipc.invoke("centfox:models:apply-provider-config-import", input),
		},
		mcp: {
			listTools: (serverName, cwd) => ipc.invoke("centfox:mcp:list-tools", serverName, cwd),
			listReferenceable: (cwd) => ipc.invoke("centfox:mcp:list-referenceable", cwd),
			get: () => ipc.invoke("centfox:mcp:get"),
			set: (config) => ipc.invoke("centfox:mcp:set", config),
			login: (serverName, options) => ipc.invoke("centfox:mcp:login", serverName, options),
			logout: (serverName) => ipc.invoke("centfox:mcp:logout", serverName),
			hasAuth: (serverName) => ipc.invoke("centfox:mcp:has-auth", serverName),
			authStatus: (serverNames) => ipc.invoke("centfox:mcp:auth-status", serverNames),
			getSetupLoginStatus: (serverName) => ipc.invoke("centfox:mcp:get-setup-login-status", serverName),
			startSetupLogin: (serverName, requestId) => ipc.invoke("centfox:mcp:start-setup-login", serverName, requestId),
			cancelSetupLogin: (requestId) => ipc.invoke("centfox:mcp:cancel-setup-login", requestId),
			clearSetupLogin: (serverName) => ipc.invoke("centfox:mcp:clear-setup-login", serverName),
		},
		media: {
			listProviders: () => ipc.invoke("centfox:media:list-providers"),
			getAudioMetadata: (filePath) => ipc.invoke("centfox:media:audio-metadata", filePath),
			customImageProviders: {
				list: () => ipc.invoke("centfox:media:custom-image-providers:list"),
				save: (input) => ipc.invoke("centfox:media:custom-image-providers:save", input),
				remove: (id) => ipc.invoke("centfox:media:custom-image-providers:remove", id),
				fetchModels: (request) => ipc.invoke("centfox:media:custom-image-providers:fetch-models", request),
			},
			customVideoProviders: {
				list: () => ipc.invoke("centfox:media:custom-video-providers:list"),
				save: (input) => ipc.invoke("centfox:media:custom-video-providers:save", input),
				remove: (id) => ipc.invoke("centfox:media:custom-video-providers:remove", id),
			},
			listVideoServiceTemplates: () => ipc.invoke("centfox:media:video-service-templates:list"),
		},
		runtimes: {
			getStatus: () => ipc.invoke("centfox:runtimes:get-status"),
			reinstall: (type) => ipc.invoke("centfox:runtimes:reinstall", type),
			redetect: () => ipc.invoke("centfox:runtimes:redetect"),
			installGit: () => ipc.invoke("centfox:runtimes:install-git"),
			listShellCandidates: () => ipc.invoke("centfox:runtimes:list-shell-candidates"),
			probeShellVersions: (paths) => ipc.invoke("centfox:runtimes:probe-shell-versions", paths),
			getShellPath: () => ipc.invoke("centfox:runtimes:get-shell-path"),
			setShellPath: (path) => ipc.invoke("centfox:runtimes:set-shell-path", path),
		},
		settings: {
			getServerUrl: () => ipc.invoke("centfox:settings:get-server-url"),
			getSiteUrl: () => ipc.invoke("centfox:settings:get-site-url"),
			getServerToken: () => ipc.invoke("centfox:settings:get-server-token"),
			setServerToken: (token) => ipc.invoke("centfox:settings:set-server-token", token),
			getServerRefreshToken: () => ipc.invoke("centfox:settings:get-server-refresh-token"),
			setServerRefreshToken: (token) => ipc.invoke("centfox:settings:set-server-refresh-token", token),
			getModelTransport: () => ipc.invoke("centfox:settings:get-model-transport"),
			setModelTransport: (transport) => ipc.invoke("centfox:settings:set-model-transport", transport),
		},
		subscription: {
			getStatus: () => ipc.invoke("centfox:subscription:status"),
		},
		shell: {
			showInFolder: (fullPath) => ipc.invoke("centfox:shell:show-in-folder", fullPath),
			showItemInFolder: (fullPath) => ipc.invoke("centfox:shell:show-item-in-folder", fullPath),
			openExternal: (url) => ipc.invoke("centfox:shell:open-external", url),
			listExternalApplications: (targetPath) => ipc.invoke("centfox:shell:list-external-applications", targetPath),
			openPathWithApplication: (targetPath, appId, kind) =>
				ipc.invoke("centfox:shell:open-path-with-app", targetPath, appId, kind),
			openPathWithDefaultApplication: (targetPath) =>
				ipc.invoke("centfox:shell:open-path-with-default-app", targetPath),
		},
		clipboard: {
			writeImage: (dataUrl) => ipc.invoke("centfox:clipboard:write-image", dataUrl),
			writeUserMessage: (request) => ipc.invoke("centfox:clipboard:write-user-message", request),
			pasteUserMessage: (sessionId) => ipc.invoke("centfox:clipboard:paste-user-message", sessionId),
		},
		window: {
			minimize: () => ipc.invoke("centfox:window:minimize"),
			maximize: () => ipc.invoke("centfox:window:maximize"),
			close: () => ipc.invoke("centfox:window:close"),
			isMaximized: () => ipc.invoke("centfox:window:is-maximized"),
			onMaximizedChanged: (handler) => onIpcEvent(ipc, "centfox:window:maximized-changed", handler),
			toggleFullScreen: () => ipc.invoke("centfox:window:toggle-full-screen"),
			isFullScreen: () => ipc.invoke("centfox:window:is-full-screen"),
			onFullScreenChanged: (handler) => onIpcEvent(ipc, "centfox:window:full-screen-changed", handler),
			toggleAlwaysOnTop: () => ipc.invoke("centfox:window:toggle-always-on-top"),
			isAlwaysOnTop: () => ipc.invoke("centfox:window:is-always-on-top"),
			captureRegion: (rect, defaultFileName) => ipc.invoke("centfox:window:capture-region", rect, defaultFileName),
			zoom: (direction) => ipc.invoke("centfox:window:zoom", direction),
			setBackgroundColor: (color) => ipc.invoke("centfox:window:set-background-color", color),
		},
		auth: {
			openExternal: (url) => ipc.invoke("centfox:shell:open-external", url),
			startOAuth: () => ipc.invoke("centfox:auth:start-oauth"),
			reopenOAuth: () => ipc.invoke("centfox:auth:reopen-oauth"),
			refreshToken: () => ipc.invoke("centfox:auth:refresh-token"),
			onOAuthCallback: (handler) => onIpcEvent(ipc, "centfox:auth:oauth-callback", handler),
			onOAuthRejected: (handler) => onIpcVoidEvent(ipc, "centfox:auth:oauth-rejected", handler),
			onUnauthorized: (handler) => onIpcVoidEvent(ipc, "centfox:auth:unauthorized", handler),
			onTokenRefreshed: (handler) => onIpcEvent(ipc, "centfox:auth:token-refreshed", handler),
		},
		sponsors: {
			list: () => ipc.invoke("centfox:sponsors:list"),
			onChanged: (handler) => onIpcVoidEvent(ipc, "centfox:sponsors:changed", handler),
		},
		updater: {
			check: () => ipc.invoke("centfox:updater:check"),
			sync: () => ipc.invoke("centfox:updater:sync"),
			getState: () => ipc.invoke("centfox:updater:get-state"),
			getCurrentVersion: () => ipc.invoke("centfox:updater:get-current-version"),
			getCurrentReleaseNote: () => ipc.invoke("centfox:updater:get-current-release-note"),
			download: () => ipc.invoke("centfox:updater:download"),
			install: () => ipc.invoke("centfox:updater:install"),
			dismiss: () => ipc.invoke("centfox:updater:dismiss"),
			cancel: () => ipc.invoke("centfox:updater:cancel"),
			onStateChanged: (handler) => onIpcEvent(ipc, "centfox:updater:state", handler),
		},
		tray: {
			setQuitBehavior: (hideToTray) => ipc.invoke("centfox:tray:set-quit-behavior", hideToTray),
			getQuitBehavior: () => ipc.invoke("centfox:tray:get-quit-behavior"),
			setTooltip: (text) => ipc.invoke("centfox:tray:set-tooltip", text),
		},
		debug: {
			parseToolCalls: (sessionPath) => ipc.invoke("centfox:debug:parse-tool-calls", sessionPath),
			listRequestFiles: (projectName, sessionId) =>
				ipc.invoke("centfox:debug:list-request-files", projectName, sessionId),
			clearDebugDir: () => ipc.invoke("centfox:debug:clear-debug-dir"),
		},
		diagnostics: {
			exportDiagnosticsPackage: (options?: { dialogTitle?: string }) =>
				ipc.invoke("centfox:diagnostics:export", options),
			getLogDir: () => ipc.invoke("centfox:diagnostics:get-log-dir"),
			logRendererEvent: (scope: string, fields: unknown) =>
				ipc.invoke("centfox:diagnostics:log-renderer-event", scope, fields),
		},
		permissions: {
			checkAll: () => ipc.invoke("centfox:permissions:check-all"),
			openPane: (kind) => ipc.invoke("centfox:permissions:open-pane", kind),
		},
	};
}
