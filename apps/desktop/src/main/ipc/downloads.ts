import { ipcMain, type WebContents } from "electron";
import type { DownloadStartParams, ModelSourceRequest } from "../../preload/api-types/downloads.js";
import { getDesktopDownloadService } from "../downloads/download-service.js";
import { resolveHuggingFaceSources } from "../downloads/huggingface-sources.js";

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

export { DOWNLOAD_CHANNELS };

export function registerDownloadsIpc(webContents: WebContents): () => void {
	const downloads = getDesktopDownloadService();
	const detachEventSink = downloads.attachEventSink((event) => {
		if (!webContents.isDestroyed()) webContents.send(DOWNLOAD_CHANNELS.EVENT, event);
	});
	ipcMain.handle(DOWNLOAD_CHANNELS.START, (_event, params: DownloadStartParams) => downloads.start(params));
	ipcMain.handle(DOWNLOAD_CHANNELS.PAUSE, (_event, id: string) => downloads.pause(id));
	ipcMain.handle(DOWNLOAD_CHANNELS.RESUME, (_event, id: string) => downloads.resume(id));
	ipcMain.handle(DOWNLOAD_CHANNELS.CANCEL, (_event, id: string) => downloads.cancel(id));
	ipcMain.handle(DOWNLOAD_CHANNELS.REMOVE, (_event, id: string, deleteFile: boolean) =>
		downloads.remove(id, deleteFile),
	);
	ipcMain.handle(DOWNLOAD_CHANNELS.LIST, () => downloads.list());
	ipcMain.handle(DOWNLOAD_CHANNELS.OPEN_FILE, (_event, id: string) => downloads.openFile(id));
	ipcMain.handle(DOWNLOAD_CHANNELS.SHOW_IN_FOLDER, (_event, id: string) => downloads.showInFolder(id));
	ipcMain.handle(DOWNLOAD_CHANNELS.GET_DEFAULT_DIR, () => downloads.getDefaultDir());
	ipcMain.handle(DOWNLOAD_CHANNELS.RESOLVE_MODEL_SOURCES, (_event, request: ModelSourceRequest) =>
		resolveHuggingFaceSources(request),
	);

	return () => {
		detachEventSink();
		for (const channel of Object.values(DOWNLOAD_CHANNELS)) {
			if (channel !== DOWNLOAD_CHANNELS.EVENT) ipcMain.removeHandler(channel);
		}
	};
}
