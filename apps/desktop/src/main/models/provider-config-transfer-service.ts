import { randomUUID } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { dialog } from "electron";
import {
	buildProviderConfigExport,
	type ProviderConfigExportFile,
	type ProviderConfigExportResult,
	type ProviderConfigImportPreview,
	type ProviderConfigImportResult,
	parseProviderConfigExport,
	planProviderImport,
} from "../../shared/provider-config-transfer.js";
import { getDesktopModelSettingsService } from "./model-settings-host.js";

/**
 * 服务商配置导入/导出的主进程服务。
 *
 * 密钥边界：真实 API Key 只在本进程内从凭据库解析、组装进导出文件或
 * 从导入文件落回凭据库；渲染层只拿到条目清单与「是否带 Key」标记。
 * 导入文件解析后暂存在本进程，渲染层凭 token 确认勾选。
 */

const MAX_IMPORT_BYTES = 8 * 1024 * 1024;

let pendingImport: { token: string; file: ProviderConfigExportFile } | undefined;

export async function exportProviderConfig(input: {
	providerIds: readonly string[];
	includeApiKeys: boolean;
}): Promise<ProviderConfigExportResult | null> {
	const service = getDesktopModelSettingsService();
	// getConfig 已把 credentialRef 解析为真实密钥；不含 Key 模式下组装函数会剔除。
	const config = await service.getConfig();
	const file = buildProviderConfigExport(config.providers, input.providerIds, {
		includeApiKeys: input.includeApiKeys,
		exportedAt: new Date().toISOString(),
	});
	if (file.providers.length === 0) return null;
	const date = file.exportedAt.slice(0, 10);
	const result = await dialog.showSaveDialog({
		title: "Export Provider Config",
		defaultPath: `centfox-providers-${date}.json`,
		filters: [{ name: "JSON", extensions: ["json"] }],
	});
	if (result.canceled || !result.filePath) return null;
	// 含 Key 的文件即密钥：落盘权限收紧到仅本人可读写（POSIX；Windows 忽略 mode）。
	await writeFile(result.filePath, `${JSON.stringify(file, null, "\t")}\n`, {
		encoding: "utf8",
		mode: input.includeApiKeys ? 0o600 : 0o644,
	});
	return { path: result.filePath, count: file.providers.length, includesApiKeys: input.includeApiKeys };
}

export async function previewProviderConfigImport(): Promise<ProviderConfigImportPreview | null> {
	const result = await dialog.showOpenDialog({
		properties: ["openFile"],
		title: "Import Provider Config",
		filters: [{ name: "JSON", extensions: ["json"] }],
	});
	if (result.canceled || result.filePaths.length === 0) return null;
	const filePath = result.filePaths[0] as string;
	const info = await stat(filePath);
	if (info.size > MAX_IMPORT_BYTES) {
		return { ok: false, code: "invalid-entry", detail: basename(filePath) };
	}
	const parsed = parseProviderConfigExport(await readFile(filePath, "utf8"));
	if (!parsed.ok) return parsed;
	const existing = (await getDesktopModelSettingsService().getRendererConfig()).providers;
	const existingNames = new Set(Object.entries(existing).map(([id, config]) => config.displayName ?? id));
	const token = randomUUID();
	pendingImport = { token, file: parsed.file };
	return {
		ok: true,
		token,
		fileName: basename(filePath),
		includesApiKeys: parsed.file.includesApiKeys,
		entries: parsed.file.providers.map((entry) => ({
			id: entry.id,
			displayName: entry.config.displayName ?? entry.id,
			...(entry.config.baseUrl ? { baseUrl: entry.config.baseUrl } : {}),
			...(entry.config.api ? { api: entry.config.api } : {}),
			modelCount: entry.config.models?.length ?? 0,
			hasApiKey: Boolean(entry.config.apiKey),
			conflicts: Boolean(existing[entry.id]) || existingNames.has(entry.config.displayName ?? entry.id),
		})),
	};
}

export async function applyProviderConfigImport(input: {
	token: string;
	providerIds: readonly string[];
	importedNameSuffix: string;
}): Promise<ProviderConfigImportResult> {
	if (!pendingImport || pendingImport.token !== input.token) {
		throw new Error("Import preview expired; please choose the file again");
	}
	const { file } = pendingImport;
	const service = getDesktopModelSettingsService();
	const existing = (await service.getRendererConfig()).providers;
	const plan = planProviderImport(existing, file.providers, input.providerIds, {
		importedNameSuffix: input.importedNameSuffix,
	});
	if (plan.length === 0) return { imported: [] };
	await service.addProviders(Object.fromEntries(plan.map((entry) => [entry.id, entry.config])));
	pendingImport = undefined;
	return {
		imported: plan.map((entry) => ({
			id: entry.id,
			displayName: entry.displayName,
			renamed: entry.renamed,
			hasApiKey: Boolean(entry.config.apiKey),
		})),
	};
}
