import { ipcMain } from "electron";
import {
	EXTERNAL_SESSION_SOURCES,
	type ExternalSessionSource,
	SESSION_TRANSFER_CHANNELS,
	type SessionExportFormat,
	type SessionImportConflictStrategy,
} from "../../shared/session-transfer.js";
import { getSessionTransferService } from "../conversations/session-transfer/session-transfer-service.js";

/** 会话迁移 IPC：薄桥接，校验后交给 SessionTransferService。 */
export function registerSessionTransferIpc(): () => void {
	const service = getSessionTransferService();
	ipcMain.handle(SESSION_TRANSFER_CHANNELS.scanExternal, () => service.scanExternal());
	ipcMain.handle(
		SESSION_TRANSFER_CHANNELS.previewExternal,
		(_event, source: unknown, sourcePath: unknown, sourceSessionId: unknown) =>
			service.previewExternal(
				assertSource(source),
				assertString(sourcePath, "sourcePath"),
				typeof sourceSessionId === "string" && sourceSessionId ? sourceSessionId : undefined,
			),
	);
	ipcMain.handle(SESSION_TRANSFER_CHANNELS.importExternal, (_event, items: unknown) => {
		if (!Array.isArray(items)) throw new Error("items must be an array.");
		return service.importExternal(
			items.map((item) => {
				const record = item as {
					source?: unknown;
					sourcePath?: unknown;
					sourceSessionId?: unknown;
					projectDir?: unknown;
				};
				return {
					source: assertSource(record?.source),
					sourcePath: assertString(record?.sourcePath, "sourcePath"),
					...(typeof record?.sourceSessionId === "string" && record.sourceSessionId
						? { sourceSessionId: record.sourceSessionId }
						: {}),
					...(typeof record?.projectDir === "string" && record.projectDir
						? { projectDir: record.projectDir }
						: {}),
				};
			}),
		);
	});
	ipcMain.handle(SESSION_TRANSFER_CHANNELS.exportSession, (_event, sessionPath: unknown, format: unknown) =>
		service.exportSession(assertString(sessionPath, "sessionPath"), assertFormat(format)),
	);
	ipcMain.handle(SESSION_TRANSFER_CHANNELS.importSessionFile, (_event, conflict: unknown) =>
		service.importSessionFile(assertConflict(conflict)),
	);
	ipcMain.handle(SESSION_TRANSFER_CHANNELS.exportPackage, (_event, sessionPaths: unknown) => {
		if (!Array.isArray(sessionPaths)) throw new Error("sessionPaths must be an array.");
		return service.exportPackage(sessionPaths.map((path) => assertString(path, "sessionPath")));
	});
	ipcMain.handle(SESSION_TRANSFER_CHANNELS.importPackage, (_event, conflict: unknown) =>
		service.importPackageFile(assertConflict(conflict)),
	);
	return () => {
		for (const channel of Object.values(SESSION_TRANSFER_CHANNELS)) ipcMain.removeHandler(channel);
	};
}

function assertSource(value: unknown): ExternalSessionSource {
	if (typeof value === "string" && (EXTERNAL_SESSION_SOURCES as readonly string[]).includes(value)) {
		return value as ExternalSessionSource;
	}
	throw new Error("Invalid external session source.");
}

function assertConflict(value: unknown): SessionImportConflictStrategy {
	return value === "copy" ? "copy" : "skip";
}

function assertFormat(value: unknown): SessionExportFormat {
	if (value === "markdown" || value === "json") return value;
	throw new Error("Invalid export format.");
}

function assertString(value: unknown, name: string): string {
	if (typeof value === "string" && value.length > 0) return value;
	throw new Error(`Invalid ${name}.`);
}
