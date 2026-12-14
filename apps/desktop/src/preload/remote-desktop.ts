import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("centfoxRemoteDesktop", {
	onInput(message: unknown): void {
		ipcRenderer.send("centfox:remote-desktop:input", message);
	},
	onControlOpen(): void {
		ipcRenderer.send("centfox:remote-desktop:control-open");
	},
	onControlMessage(message: string): void {
		ipcRenderer.send("centfox:remote-desktop:control-message", message);
	},
	onControlClose(reason?: string): void {
		ipcRenderer.send("centfox:remote-desktop:control-close", reason);
	},
	onScreen(callback: (request: { id: number; active: boolean }) => void): () => void {
		const listener = (_event: Electron.IpcRendererEvent, request: { id: number; active: boolean }) =>
			callback(request);
		ipcRenderer.on("centfox:remote-desktop:screen", listener);
		return () => ipcRenderer.removeListener("centfox:remote-desktop:screen", listener);
	},
	screenReady(): void {
		ipcRenderer.send("centfox:remote-desktop:screen-ready");
	},
	screenResult(id: number, streaming: boolean): void {
		ipcRenderer.send("centfox:remote-desktop:screen-result", id, streaming);
	},
	onControlSend(callback: (message: string) => void): () => void {
		const listener = (_event: Electron.IpcRendererEvent, message: string) => callback(message);
		ipcRenderer.on("centfox:remote-desktop:control-send", listener);
		return () => ipcRenderer.removeListener("centfox:remote-desktop:control-send", listener);
	},
});
