import type { ModelsConfigData } from "@preload/api.js";

/**
 * 内嵌 aicentos.com 与宿主之间的导入协议（纯逻辑，无 DOM / IPC 依赖）。
 *
 * 注入脚本在 guest 页面里拿到完整 key 后写进 `window.__centfoxPendingImport`，
 * 宿主轮询取走并立刻清掉：key 不进 URL、不进日志、不落盘到 guest 存储。
 * 宿主侧一律先过这里的校验，再弹确认框——确认不可跳过。
 */

export const AICENTOS_ORIGIN = "https://aicentos.com";
export const AICENTOS_KEYS_URL = `${AICENTOS_ORIGIN}/keys`;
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

/** 某个预置是否已采纳（有本地条目且带 key）。renderer 拿到的 apiKey 是脱敏占位，无法比对明文。 */
export function isPresetAdopted(config: ModelsConfigData, presetId: AicentosPresetId): boolean {
	const provider = config.providers[presetId];
	return Boolean(provider && (provider.apiKey || provider.credentialRef));
}

export type ImportPlan =
	| { kind: "create" }
	| { kind: "complete"; missing: AicentosPresetId[] }
	| { kind: "already-configured" };

/**
 * 去重决策：双预置都已配置时不重复建（确认框会明说将更新为这把 key）；
 * 只缺一个时只补缺的那个；都没配置时两个一起建。
 */
export function planImport(config: ModelsConfigData): ImportPlan {
	const missing = AICENTOS_PRESET_IDS.filter((id) => !isPresetAdopted(config, id));
	if (missing.length === 0) return { kind: "already-configured" };
	if (missing.length === AICENTOS_PRESET_IDS.length) return { kind: "create" };
	return { kind: "complete", missing };
}

export interface PresetImportEntry {
	id: AicentosPresetId;
	displayName: string;
	icon: string;
	api: string;
	baseUrl: string;
	models: NonNullable<ProviderEntry["models"]>;
}

/**
 * 把双预置条目合并进现有配置：保留用户手加的请求头，其余字段按预置重写并启用。
 * 纯函数，落盘由调用方走既有 `window.centfox.models.set`。
 */
export function mergeImportedProviders(
	config: ModelsConfigData,
	key: string,
	entries: readonly PresetImportEntry[],
): ModelsConfigData {
	const providers = { ...config.providers };
	for (const entry of entries) {
		const headers = providers[entry.id]?.headers;
		providers[entry.id] = {
			source: "template",
			templateId: entry.id,
			displayName: entry.displayName,
			icon: entry.icon,
			api: entry.api,
			baseUrl: entry.baseUrl,
			apiKey: key,
			...(headers ? { headers } : {}),
			models: entry.models,
			modelsSyncedAt: new Date().toISOString(),
		};
	}
	return { ...config, providers };
}
