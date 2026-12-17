/**
 * 模型服务商配置导入/导出的文件格式与纯逻辑（主进程与渲染层共用）。
 *
 * 安全口径：导出默认不含 API Key——配置文件常被分享或进 git 仓库，
 * 默认安全优先；只有用户显式勾选「包含 API Key」时才写入真实密钥，
 * 且真实密钥只在主进程内组装落盘，永不经 IPC 回到渲染层。
 * 不含 Key 时连 headers 里疑似密钥的字段（Authorization 等）一并剔除，
 * 只导出配置骨架（名称/baseUrl/协议/模型列表与启停等），导入后由
 * 使用者填自己的 Key。
 */

export const PROVIDER_CONFIG_EXPORT_FORMAT = "centfox-provider-config";
export const PROVIDER_CONFIG_EXPORT_VERSION = 1;

/** 与 models.json 中单个服务商条目同构（不含 credentialRef——那是本机钥匙串引用，跨机无意义）。 */
export interface TransferProviderConfig {
	baseUrl?: string;
	apiKey?: string;
	api?: string;
	headers?: Record<string, string>;
	authHeader?: boolean;
	displayName?: string;
	source?: "template" | "magpie";
	templateId?: string;
	icon?: string;
	useProxy?: boolean;
	disabled?: boolean;
	models?: Array<{
		id: string;
		modelId?: string;
		name?: string;
		api?: string;
		reasoning?: boolean;
		reasoningLevels?: string[];
		defaultReasoningLevel?: string;
		input?: string[];
		contextWindow?: number;
		maxTokens?: number;
		cost?: { input: number; output: number; cacheRead: number; cacheWrite: number };
		disabled?: boolean;
	}>;
	modelOverrides?: Record<string, Record<string, unknown>>;
}

export interface ProviderConfigExportEntry {
	/** 服务商 id（models.json 里的 provider key）。 */
	id: string;
	config: TransferProviderConfig;
}

export interface ProviderConfigExportFile {
	format: typeof PROVIDER_CONFIG_EXPORT_FORMAT;
	version: typeof PROVIDER_CONFIG_EXPORT_VERSION;
	exportedAt: string;
	/** 文件里是否包含真实 API Key；导入预览据此提示。 */
	includesApiKeys: boolean;
	providers: ProviderConfigExportEntry[];
}

const SECRET_HEADER_PATTERN = /authorization|api-key|apikey|x-api-key|token|secret|password/i;

/** 脱敏占位符不是真密钥，任何模式下都不写进导出文件。 */
const MASKED_API_KEY = "***";

function stripSecretHeaders(headers: Record<string, string> | undefined): Record<string, string> | undefined {
	if (!headers) return undefined;
	const next: Record<string, string> = {};
	for (const [key, value] of Object.entries(headers)) {
		if (!SECRET_HEADER_PATTERN.test(key)) next[key] = value;
	}
	return Object.keys(next).length > 0 ? next : undefined;
}

function cloneConfig(config: TransferProviderConfig): TransferProviderConfig {
	return JSON.parse(JSON.stringify(config)) as TransferProviderConfig;
}

/**
 * 按勾选组装导出文件。selectedIds 之外的条目不导出；不存在的 id 跳过。
 * includeApiKeys=false 时剔除 apiKey 与疑似密钥的 headers。
 */
export function buildProviderConfigExport(
	providers: Readonly<Record<string, TransferProviderConfig>>,
	selectedIds: readonly string[],
	options: { includeApiKeys: boolean; exportedAt: string },
): ProviderConfigExportFile {
	const entries: ProviderConfigExportEntry[] = [];
	for (const id of selectedIds) {
		const provider = providers[id];
		if (!provider) continue;
		const config = cloneConfig(provider);
		// credentialRef 等本机字段不在 TransferProviderConfig 里，clone 后再兜底删除。
		delete (config as Record<string, unknown>).credentialRef;
		delete (config as Record<string, unknown>).modelsSyncedAt;
		if (!options.includeApiKeys || !config.apiKey || config.apiKey === MASKED_API_KEY) {
			delete config.apiKey;
		}
		if (!options.includeApiKeys) {
			const headers = stripSecretHeaders(config.headers);
			if (headers) config.headers = headers;
			else delete config.headers;
		}
		entries.push({ id, config });
	}
	return {
		format: PROVIDER_CONFIG_EXPORT_FORMAT,
		version: PROVIDER_CONFIG_EXPORT_VERSION,
		exportedAt: options.exportedAt,
		includesApiKeys: options.includeApiKeys,
		providers: entries,
	};
}

export type ProviderConfigParseErrorCode =
	| "not-json"
	| "not-object"
	| "wrong-format"
	| "unsupported-version"
	| "no-providers"
	| "invalid-entry";

export type ProviderConfigParseResult =
	| { ok: true; file: ProviderConfigExportFile }
	| { ok: false; code: ProviderConfigParseErrorCode; detail?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidEntry(value: unknown): value is ProviderConfigExportEntry {
	if (!isRecord(value)) return false;
	if (typeof value.id !== "string" || !value.id.trim()) return false;
	if (!isRecord(value.config)) return false;
	const config = value.config;
	for (const field of ["baseUrl", "apiKey", "api", "displayName", "templateId", "icon"] as const) {
		if (config[field] !== undefined && typeof config[field] !== "string") return false;
	}
	if (config.models !== undefined) {
		if (!Array.isArray(config.models)) return false;
		for (const model of config.models) {
			if (!isRecord(model) || typeof model.id !== "string" || !model.id.trim()) return false;
		}
	}
	if (config.headers !== undefined) {
		if (!isRecord(config.headers)) return false;
		for (const headerValue of Object.values(config.headers)) {
			if (typeof headerValue !== "string") return false;
		}
	}
	return true;
}

/** 解析并校验导入文件文本。畸形文件返回结构化错误码，由 UI 翻成人话。 */
export function parseProviderConfigExport(text: string): ProviderConfigParseResult {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return { ok: false, code: "not-json" };
	}
	if (!isRecord(parsed)) return { ok: false, code: "not-object" };
	if (parsed.format !== PROVIDER_CONFIG_EXPORT_FORMAT) return { ok: false, code: "wrong-format" };
	if (parsed.version !== PROVIDER_CONFIG_EXPORT_VERSION) {
		return { ok: false, code: "unsupported-version", detail: String(parsed.version ?? "") };
	}
	if (!Array.isArray(parsed.providers) || parsed.providers.length === 0) {
		return { ok: false, code: "no-providers" };
	}
	const seen = new Set<string>();
	for (const entry of parsed.providers) {
		if (!isValidEntry(entry)) {
			const id = isRecord(entry) && typeof entry.id === "string" ? entry.id : undefined;
			return { ok: false, code: "invalid-entry", ...(id ? { detail: id } : {}) };
		}
		if (seen.has(entry.id)) return { ok: false, code: "invalid-entry", detail: entry.id };
		seen.add(entry.id);
	}
	return {
		ok: true,
		file: {
			format: PROVIDER_CONFIG_EXPORT_FORMAT,
			version: PROVIDER_CONFIG_EXPORT_VERSION,
			exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : "",
			includesApiKeys: parsed.includesApiKeys === true,
			providers: parsed.providers as ProviderConfigExportEntry[],
		},
	};
}

export interface ProviderImportPlanEntry {
	/** 文件里的原始 id。 */
	sourceId: string;
	/** 落盘用的最终 id；冲突时加后缀，永不覆盖已有条目。 */
	id: string;
	/** 最终显示名；冲突新增时带可辨识后缀。 */
	displayName: string;
	/** 是否因同 id/同名冲突而新增（而非原样落盘）。 */
	renamed: boolean;
	config: TransferProviderConfig;
}

/**
 * 规划导入落盘：沿用导入 Key 的 add-new 口径——同 id 或同显示名都不覆盖，
 * 新增条目 id 加 `-imported`/`-imported-2`… 后缀，显示名加「（导入）」类后缀
 * 由调用方按语言传入（suffix 参数），保证可辨识。
 */
export function planProviderImport(
	existing: Readonly<Record<string, TransferProviderConfig>>,
	entries: readonly ProviderConfigExportEntry[],
	selectedIds: readonly string[],
	options: { importedNameSuffix: string },
): ProviderImportPlanEntry[] {
	const selected = new Set(selectedIds);
	const takenIds = new Set(Object.keys(existing));
	const takenNames = new Set(Object.entries(existing).map(([id, config]) => config.displayName ?? id));
	const plan: ProviderImportPlanEntry[] = [];
	for (const entry of entries) {
		if (!selected.has(entry.id)) continue;
		const baseName = entry.config.displayName ?? entry.id;
		let id = entry.id;
		let displayName = baseName;
		let renamed = false;
		if (takenIds.has(id) || takenNames.has(displayName)) {
			renamed = true;
			let counter = 1;
			do {
				id = counter === 1 ? `${entry.id}-imported` : `${entry.id}-imported-${counter}`;
				counter += 1;
			} while (takenIds.has(id));
			displayName = `${baseName}${options.importedNameSuffix}`;
			let nameCounter = 2;
			while (takenNames.has(displayName)) {
				displayName = `${baseName}${options.importedNameSuffix} ${nameCounter}`;
				nameCounter += 1;
			}
		}
		takenIds.add(id);
		takenNames.add(displayName);
		const config = cloneConfig(entry.config);
		delete (config as Record<string, unknown>).credentialRef;
		if (config.apiKey === MASKED_API_KEY || config.apiKey === "") delete config.apiKey;
		// 历史遗留的 magpie 标记跨机不成立：导入后按普通条目处理，避免只读锁死。
		if (config.source === "magpie") delete config.source;
		config.displayName = displayName;
		plan.push({ sourceId: entry.id, id, displayName, renamed, config });
	}
	return plan;
}

/** IPC 合同：导出结果（取消保存对话框时主进程返回 null）。 */
export interface ProviderConfigExportResult {
	path: string;
	count: number;
	includesApiKeys: boolean;
}

/** IPC 合同：导入预览条目——不含密钥，只有是否带 Key 的标记。 */
export interface ProviderConfigImportPreviewEntry {
	id: string;
	displayName: string;
	baseUrl?: string;
	api?: string;
	modelCount: number;
	hasApiKey: boolean;
	/** 与现有条目同 id 或同名，导入时会新增不覆盖。 */
	conflicts: boolean;
}

export type ProviderConfigImportPreview =
	| {
			ok: true;
			/** 主进程暂存已解析文件的凭据，apply 时回传；文件内容（含 Key）不进渲染层。 */
			token: string;
			fileName: string;
			includesApiKeys: boolean;
			entries: ProviderConfigImportPreviewEntry[];
	  }
	| { ok: false; code: ProviderConfigParseErrorCode; detail?: string };

export interface ProviderConfigImportResult {
	imported: Array<{ id: string; displayName: string; renamed: boolean; hasApiKey: boolean }>;
}
