import type { ModelsConfigData, PresetError, PresetModelsResult } from "@preload/api.js";

/**
 * 内嵌 aicentos.com 与宿主之间的导入协议（纯逻辑，无 DOM / IPC 依赖）。
 *
 * 注入脚本在 guest 页面里拿到完整 key 后写进 `window.__centfoxPendingImport`，
 * 宿主轮询取走并立刻清掉：key 不进 URL、不进日志、不落盘到 guest 存储。
 * 宿主侧一律先过这里的校验，再弹确认框——确认不可跳过。
 */

export const AICENTOS_ORIGIN = "https://aicentos.com";
export const AICENTOS_TOKEN_URL = `${AICENTOS_ORIGIN}/console/token?p=1&page_size=20`;
/** 内嵌站点独立 partition：登录态持久保留，与通用浏览器互不干扰。 */
export const AICENTOS_PARTITION = "persist:aicentos";

/** Aicentos 双预置 id（与 main/models/presets/catalog.ts 对应，同一把 key）。 */
export const AICENTOS_PRESET_IDS = ["aicentos-claude", "aicentos"] as const;
export type AicentosPresetId = (typeof AICENTOS_PRESET_IDS)[number];

export interface AicentosImportRequest {
	key: string;
	/** token 备注名，可能为空。 */
	name: string;
	tokenId: number;
}

const IMPORT_MESSAGE_TYPE = "centfox:aicentos-import";
const KEY_PATTERN = /^sk-[A-Za-z0-9_-]{8,200}$/;

/** 只认 aicentos.com 一个 origin（含其子路径），其余一律不注入、不接受导入。 */
export function isAicentosOrigin(url: string): boolean {
	try {
		return new URL(url).origin === AICENTOS_ORIGIN;
	} catch {
		return false;
	}
}

/** 校验 guest 交回的导入请求；形状不对直接丢弃，不弹框、不报错给页面。 */
export function parseImportRequest(raw: unknown): AicentosImportRequest | null {
	if (!raw || typeof raw !== "object") return null;
	const record = raw as Record<string, unknown>;
	if (record.type !== IMPORT_MESSAGE_TYPE) return null;
	if (typeof record.key !== "string" || !KEY_PATTERN.test(record.key)) return null;
	if (typeof record.tokenId !== "number" || !Number.isInteger(record.tokenId) || record.tokenId <= 0) return null;
	const name = typeof record.name === "string" ? record.name.slice(0, 100) : "";
	return { key: record.key, name, tokenId: record.tokenId };
}

/** 确认框里展示的脱敏 key：只露首尾，中间一律打码。 */
export function maskKey(key: string): string {
	if (key.length <= 10) return "sk-****";
	return `${key.slice(0, 6)}****${key.slice(-4)}`;
}

type ProviderEntry = ModelsConfigData["providers"][string];

export interface PresetImportEntry {
	id: AicentosPresetId;
	displayName: string;
	icon: string;
	api: string;
	baseUrl: string;
	models: NonNullable<ProviderEntry["models"]>;
}

/** 单个预置的一次拉取尝试：预置元信息 + refreshPresetModels 的结果。 */
export interface PresetImportAttempt {
	id: AicentosPresetId;
	displayName: string;
	icon: string;
	api: string;
	baseUrl: string;
	fetched: PresetModelsResult;
}

/** 没拉到模型的预置：保留结构化错误，toast 里带出来便于诊断。 */
export interface PresetImportFailure {
	id: AicentosPresetId;
	displayName: string;
	error?: PresetError;
}

export interface ImportOutcome {
	entries: PresetImportEntry[];
	failures: PresetImportFailure[];
}

/**
 * 双预置是同一把 key 的两种协议，key 所在分组决定哪边有模型
 * （如 codex 分组只有 OpenAI 模型、Claude 分组只有 Claude 模型），
 * 所以不能要求两边都成功：成功的收集落盘，失败的记录下来明示跳过；
 * 两个都失败时 entries 为空，调用方据此报导入失败、不保存。
 */
export function collectImportOutcome(attempts: readonly PresetImportAttempt[]): ImportOutcome {
	const entries: PresetImportEntry[] = [];
	const failures: PresetImportFailure[] = [];
	for (const attempt of attempts) {
		const { fetched } = attempt;
		if (fetched.error || fetched.models.length === 0) {
			failures.push({
				id: attempt.id,
				displayName: attempt.displayName,
				...(fetched.error ? { error: fetched.error } : {}),
			});
			continue;
		}
		entries.push({
			id: attempt.id,
			displayName: attempt.displayName,
			icon: attempt.icon,
			api: attempt.api,
			baseUrl: attempt.baseUrl,
			models: fetched.models,
		});
	}
	return { entries, failures };
}

/**
 * 失败原因的人话 i18n key（aicentos ns 的 import.error.*）。
 * 裸错误码/状态码只进技术细节，不直接上 toast 主文案。
 */
export type PresetFailureErrorKey =
	| "import.error.invalidKey"
	| "import.error.rateLimited"
	| "import.error.serverError"
	| "import.error.httpStatus"
	| "import.error.emptyModels"
	| "import.error.timeout"
	| "import.error.network"
	| "import.error.missingKey"
	| "import.error.unknownProvider";

export function presetFailureErrorKey(failure: PresetImportFailure): PresetFailureErrorKey {
	const { error } = failure;
	if (!error) return "import.error.emptyModels";
	const status = Number(error.params?.status);
	switch (error.code) {
		case "invalid-key":
			return "import.error.invalidKey";
		case "http-status":
			if (status === 401 || status === 403) return "import.error.invalidKey";
			if (status === 429) return "import.error.rateLimited";
			if (status >= 500) return "import.error.serverError";
			return "import.error.httpStatus";
		case "empty-models":
			return "import.error.emptyModels";
		case "timeout":
			return "import.error.timeout";
		case "missing-key":
			return "import.error.missingKey";
		case "unknown-provider":
			return "import.error.unknownProvider";
		default:
			return "import.error.network";
	}
}

/** 技术细节：错误码 + 状态码 + 原始 detail，脱敏截断后降级展示。 */
export function presetFailureTechnicalDetail(failure: PresetImportFailure): string {
	const { error } = failure;
	if (!error) return `${failure.displayName}: empty-models`;
	const status = error.params?.status;
	const parts = [
		error.code,
		...(status !== undefined ? [String(status)] : []),
		...(error.detail ? [error.detail] : []),
	];
	return `${failure.displayName}: ${redactTechnicalDetail(parts.join(" "))}`;
}

/** 技术细节脱敏：key 形状一律打码，长度截断，避免 toast 被原文淹没。 */
export function redactTechnicalDetail(text: string): string {
	return text.replace(/sk-[A-Za-z0-9_-]{8,}/g, "sk-****").slice(0, 200);
}

/** 协议选择：确认框两个复选框，默认都选。 */
export interface ProtocolSelection {
	claude: boolean;
	openai: boolean;
}

/** 按选择决定要拉取/新增的预置；都没选返回空，调用方应禁止确认。 */
export function selectPresetIds(selection: ProtocolSelection): AicentosPresetId[] {
	const ids: AicentosPresetId[] = [];
	if (selection.claude) ids.push("aicentos-claude");
	if (selection.openai) ids.push("aicentos");
	return ids;
}

/**
 * 新增条目的唯一 id：`<presetId>-<tokenId>`，同 token 重复导入时追加序号。
 * 已有配置（包括同名预置条目）一律不覆盖。
 */
export function uniqueProviderId(
	providers: ModelsConfigData["providers"],
	presetId: AicentosPresetId,
	tokenId: number,
): string {
	const base = `${presetId}-${tokenId}`;
	if (!providers[base]) return base;
	for (let n = 2; ; n++) {
		const candidate = `${base}-${n}`;
		if (!providers[candidate]) return candidate;
	}
}

/** 新增条目的显示名：带 token 备注名区分多把 key，无备注名用 token id。 */
export function importedDisplayName(displayName: string, tokenName: string, tokenId: number): string {
	const suffix = tokenName.trim() || `#${tokenId}`;
	return `${displayName} · ${suffix}`;
}

export interface CreatedProvider {
	id: string;
	displayName: string;
}

/**
 * 把导入条目作为**新增**配置合并进现有配置：每条生成唯一 id
 * （templateId 指向预置，后台模型同步照常），已有条目原样保留、永不覆盖。
 * 纯函数，落盘由调用方走既有 `window.centfox.models.set`。
 */
export function mergeImportedProviders(
	config: ModelsConfigData,
	key: string,
	entries: readonly PresetImportEntry[],
	token: { name: string; tokenId: number },
): { config: ModelsConfigData; created: CreatedProvider[] } {
	const providers = { ...config.providers };
	const created: CreatedProvider[] = [];
	for (const entry of entries) {
		const id = uniqueProviderId(providers, entry.id, token.tokenId);
		const displayName = importedDisplayName(entry.displayName, token.name, token.tokenId);
		providers[id] = {
			source: "template",
			templateId: entry.id,
			displayName,
			icon: entry.icon,
			api: entry.api,
			baseUrl: entry.baseUrl,
			apiKey: key,
			models: entry.models,
			modelsSyncedAt: new Date().toISOString(),
		};
		created.push({ id, displayName });
	}
	return { config: { ...config, providers }, created };
}
