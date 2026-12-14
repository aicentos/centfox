import { app, ipcMain } from "electron";
import { currentReleaseNotePath, readCurrentReleaseNote } from "../current-release-note.js";
import { getAppLanguage } from "../i18n/index.js";
import { getAppVersion, updaterService } from "../updater.js";

export function registerUpdaterIpc(): () => void {
	ipcMain.handle("centfox:updater:check", async () => {
		return updaterService.check();
	});

	ipcMain.handle("centfox:updater:sync", async () => {
		await updaterService.syncInBackground();
	});

	ipcMain.handle("centfox:updater:get-state", () => {
		return updaterService.getState();
	});

	ipcMain.handle("centfox:updater:get-current-version", () => {
		return getAppVersion();
	});

	ipcMain.handle("centfox:updater:get-current-release-note", () => {
		const options = {
			version: getAppVersion(),
			isPackaged: app.isPackaged,
			resourcesPath: process.resourcesPath,
			cwd: process.cwd(),
		};
		const note = readCurrentReleaseNote({ ...options, language: getAppLanguage() });
		if (!note) {
			// 缺文件时界面上只有「暂无这个版本的介绍」，看不出是版本号对不上还是没打包。
			console.warn("[updater] release note missing:", currentReleaseNotePath(options));
		}
		return note ?? null;
	});

	ipcMain.handle("centfox:updater:download", async () => {
		return updaterService.startDownload();
	});

	ipcMain.handle("centfox:updater:install", async () => {
		await updaterService.install();
	});

	ipcMain.handle("centfox:updater:dismiss", () => {
		updaterService.dismissReady();
	});

	ipcMain.handle("centfox:updater:cancel", () => {
		updaterService.cancel();
	});

	return () => {
		ipcMain.removeHandler("centfox:updater:check");
		ipcMain.removeHandler("centfox:updater:sync");
		ipcMain.removeHandler("centfox:updater:get-state");
		ipcMain.removeHandler("centfox:updater:get-current-version");
		ipcMain.removeHandler("centfox:updater:get-current-release-note");
		ipcMain.removeHandler("centfox:updater:download");
		ipcMain.removeHandler("centfox:updater:install");
		ipcMain.removeHandler("centfox:updater:dismiss");
		ipcMain.removeHandler("centfox:updater:cancel");
	};
}
