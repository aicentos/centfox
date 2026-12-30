import { getCentfoxHomePath } from "@centfox/action-rpc";
import { app, session, shell } from "electron";
import { DEFAULT_CONVERSATION_SESSION_DIR } from "../config/desktop-config-store.js";
import { getDesktopBusySessionPaths } from "../conversations/desktop-busy-session-paths.js";
import { resolveDesktopRuntimeSessionRoots } from "../conversations/session-catalog-roots.js";
import { readSessionCwdFromHeader } from "../conversations/session-paths.js";
import { getAppLogger } from "../logger.js";
import { getSharedRuntime } from "../runtime.js";
import { getBusySessionPaths } from "../swarm/swarm-activity.js";
import { judgeWorktreeForStorage } from "../worktrees/worktree-service.js";
import { readProcessUsage } from "./process-usage.js";
import { StorageService } from "./storage-service.js";

const log = getAppLogger("storage");

let service: StorageService | undefined;

export function getDesktopStorageService(): StorageService {
	service ??= new StorageService({
		home: getCentfoxHomePath(),
		appDataDir: app.getPath("sessionData"),
		conversationSessionDir: DEFAULT_CONVERSATION_SESSION_DIR,
		readSessionCwd: readSessionCwdFromHeader,
		runningSessionPaths: () => getBusySessionPaths(getSharedRuntime()),
		readProcessUsage,
		clearAppCache: async () => {
			await session.defaultSession.clearCache();
			await session.defaultSession.clearCodeCaches({});
		},
		trash: (path) => shell.trashItem(path),
		judgeWorktree: judgeWorktreeForStorage,
		onError: (path, error) => log.warn("storage operation failed", { path, error: String(error) }),
		resolveSessionRoots: resolveDesktopRuntimeSessionRoots,
	});
	return service;
}
