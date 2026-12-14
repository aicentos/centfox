import type { IpcRenderer } from "electron";
import type { DesktopApi } from "../api.js";

export function createStorageApi(ipc: IpcRenderer): Pick<DesktopApi, "storage"> {
	return {
		storage: {
			scan: () => ipc.invoke("centfox:storage:scan"),
			getLastScan: () => ipc.invoke("centfox:storage:get-last-scan"),
			clean: (ids) => ipc.invoke("centfox:storage:clean", ids),
			trashOwner: (path) => ipc.invoke("centfox:storage:trash-owner", path),
		},
	};
}
