import { ipcMain } from "electron";
import {
	type ExternalSessionSource,
	SESSION_TRANSFER_CHANNELS,
	type SessionExportFormat,
} from "../../shared/session-transfer.js";
import { getSessionTransferService } from "../conversations/session-transfer/session-transfer-service.js";

/** 会话迁移 IPC：薄桥接，校验后交给 SessionTransferService。 */
export function registerSessionTransferIpc(): () => void {
	const service = getSessionTransferService();
	ipcMain.handle(SESSION_TRANSFER_CHANNELS.scanExternal, () => service.scanExternal());
	ipcMain.handle(SESSION_TRANSFER_CHANNELS.previewExternal, (_event, source: unknown, sourcePath: unknown) =>
		service.previewExternal(assertSource(source), assertString(sourcePath, "sourcePath")),
	);
	ipcMain.handle(SESSION_TRANSFER_CHANNELS.importExternal, (_event, items: unknown) => {
		if (!Array.isArray(items)) throw new Error("items must be an array.");
		return service.importExternal(
			items.map((item) => {
				const record = item as { source?: unknown; sourcePath?: unknown };
				return {
					source: assertSource(record?.source),
					sourcePath: assertString(record?.sourcePath, "sourcePath"),
				};
			}),
		);
	});
	ipcMain.handle(SESSION_TRANSFER_CHANNELS.exportSession, (_event, sessionPath: unknown, format: unknown) =>
		service.exportSession(assertString(sessionPath, "sessionPath"), assertFormat(format)),
	);
	ipcMain.handle(SESSION_TRANSFER_CHANNELS.importSessionFile, () => service.importSessionFile());
	return () => {
		for (const channel of Object.values(SESSION_TRANSFER_CHANNELS)) ipcMain.removeHandler(channel);
	};
}

function assertSource(value: unknown): ExternalSessionSource {
	if (value === "claude-code" || value === "codex") return value;
	throw new Error("Invalid external session source.");
}

function assertFormat(value: unknown): SessionExportFormat {
	if (value === "markdown" || value === "json") return value;
	throw new Error("Invalid export format.");
}

function assertString(value: unknown, name: string): string {
	if (typeof value === "string" && value.length > 0) return value;
	throw new Error(`Invalid ${name}.`);
}
