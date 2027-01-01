import type { IpcRenderer } from "electron";
import type { DesktopApi } from "../api.js";
import { onIpcEvent } from "./helper.js";

const DOWNLOAD_CHANNELS = {
	START: "centfox:downloads:start",
	PAUSE: "centfox:downloads:pause",
	RESUME: "centfox:downloads:resume",
	CANCEL: "centfox:downloads:cancel",
	REMOVE: "centfox:downloads:remove",
	LIST: "centfox:downloads:list",
	OPEN_FILE: "centfox:downloads:open-file",
	SHOW_IN_FOLDER: "centfox:downloads:show-in-folder",
	GET_DEFAULT_DIR: "centfox:downloads:get-default-dir",
	RESOLVE_MODEL_SOURCES: "centfox:downloads:resolve-model-sources",
	EVENT: "centfox:downloads:event",
} as const;

export function createDownloadsApi(ipc: IpcRenderer): Pick<DesktopApi, "downloads"> {
	return {
		downloads: {
			start: (params) => ipc.invoke(DOWNLOAD_CHANNELS.START, params),
			pause: (id) => ipc.invoke(DOWNLOAD_CHANNELS.PAUSE, id),
			resume: (id) => ipc.invoke(DOWNLOAD_CHANNELS.RESUME, id),
			cancel: (id) => ipc.invoke(DOWNLOAD_CHANNELS.CANCEL, id),
			remove: (id, deleteFile) => ipc.invoke(DOWNLOAD_CHANNELS.REMOVE, id, deleteFile),
			list: () => ipc.invoke(DOWNLOAD_CHANNELS.LIST),
			openFile: (id) => ipc.invoke(DOWNLOAD_CHANNELS.OPEN_FILE, id),
			showInFolder: (id) => ipc.invoke(DOWNLOAD_CHANNELS.SHOW_IN_FOLDER, id),
			getDefaultDir: () => ipc.invoke(DOWNLOAD_CHANNELS.GET_DEFAULT_DIR),
			resolveModelSources: (request) => ipc.invoke(DOWNLOAD_CHANNELS.RESOLVE_MODEL_SOURCES, request),
			onEvent: (handler) => onIpcEvent(ipc, DOWNLOAD_CHANNELS.EVENT, handler),
		},
	};
}
