import type { IpcRenderer } from "electron";
import { SPACES_CHANNELS, type SpaceStoreSnapshot } from "../../shared/spaces-ipc.js";
import type { DesktopApi } from "../api.js";
import { onIpcEvent } from "./helper.js";

const CHANNELS = {
	EXPORT: "centfox:project:export",
	IMPORT: "centfox:project:import",
	CLONE: "centfox:project:clone",
	CANCEL_CLONE: "centfox:project:clone-cancel",
	READ_META: "centfox:project:read-meta",
	LIST: "centfox:projects:list",
	CREATE: "centfox:projects:create",
	OPEN: "centfox:projects:open",
	RENAME: "centfox:projects:rename",
	ARCHIVE: "centfox:projects:archive",
	UNARCHIVE: "centfox:projects:unarchive",
	REMOVE: "centfox:projects:remove",
} as const;

export function createProjectApi(ipc: IpcRenderer): Pick<DesktopApi, "project"> {
	return {
		project: {
			export: (projectDir) => ipc.invoke(CHANNELS.EXPORT, projectDir),
			import: () => ipc.invoke(CHANNELS.IMPORT),
			clone: (input) => ipc.invoke(CHANNELS.CLONE, input),
			cancelClone: (requestId) => ipc.invoke(CHANNELS.CANCEL_CLONE, requestId),
			readMeta: (projectDir) => ipc.invoke(CHANNELS.READ_META, projectDir),
			list: () => ipc.invoke(CHANNELS.LIST),
			create: (input) => ipc.invoke(CHANNELS.CREATE, input),
			open: (input) => ipc.invoke(CHANNELS.OPEN, input),
			rename: (input) => ipc.invoke(CHANNELS.RENAME, input),
			archive: (path) => ipc.invoke(CHANNELS.ARCHIVE, path),
			unarchive: (path) => ipc.invoke(CHANNELS.UNARCHIVE, path),
			remove: (path) => ipc.invoke(CHANNELS.REMOVE, path),
			syncSpaces: (request) => ipc.invoke(SPACES_CHANNELS.SYNC, request),
			saveSpaces: (data) => ipc.invoke(SPACES_CHANNELS.SAVE, data),
			onSpacesChanged: (handler) => onIpcEvent<SpaceStoreSnapshot>(ipc, SPACES_CHANNELS.CHANGED, handler),
		},
	};
}
