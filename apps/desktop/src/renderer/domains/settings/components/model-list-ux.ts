import type { ModelsConfigData } from "@preload/api.js";
import { isChatModelKind, type ModelKind, NON_CHAT_MODEL_KIND_ORDER } from "../../../../shared/model-kind";

/**
 * 模型设置页列表体验纯逻辑：延迟分档、系列分组、过滤排序、默认模型可用性。
 * 与 React/IPC 解耦，便于单测；文案由调用方走 i18n，这里只给语义键。
 */

export type LatencyTier = "fast" | "medium" | "slow";

/** 延迟分档：<1.5s 绿、<3s 黄、其余红。 */
export function latencyTier(durationMs: number): LatencyTier {
	if (durationMs < 1500) return "fast";
	if (durationMs < 3000) return "medium";
	return "slow";
}

/** 模型系列语义键，与 i18n `modelFamily.*` 一一对应；新增系列须同步补文案。 */
export type ModelFamily =
	| "fable"
	| "opus"
	| "sonnet"
	| "haiku"
	| "gpt"
	| "gemini"
	| "deepseek"
	| "qwen"
	| "kimi"
	| "glm"
	| "grok"
	| "llama"
	| "mistral"
	| "other";

const FAMILY_RULES: ReadonlyArray<{ key: Exclude<ModelFamily, "other">; pattern: RegExp }> = [
	{ key: "fable", pattern: /fable/i },
	{ key: "opus", pattern: /opus/i },
	{ key: "sonnet", pattern: /sonnet/i },
	{ key: "haiku", pattern: /haiku/i },
	{ key: "gpt", pattern: /(^|[-_/])gpt[-_0-9]/i },
	{ key: "gemini", pattern: /gemini/i },
	{ key: "deepseek", pattern: /deepseek/i },
	{ key: "qwen", pattern: /qwen/i },
	{ key: "kimi", pattern: /kimi|moonshot/i },
	{ key: "glm", pattern: /(^|[-_/])glm[-_0-9]/i },
	{ key: "grok", pattern: /grok/i },
	{ key: "llama", pattern: /llama/i },
	{ key: "mistral", pattern: /mistral|mixtral|codestral/i },
];

export const MODEL_FAMILY_ORDER: readonly ModelFamily[] = [...FAMILY_RULES.map((rule) => rule.key), "other"];

/** 按模型 id 归系列；认不出的进 other。 */
export function modelFamily(modelId: string): ModelFamily {
	for (const rule of FAMILY_RULES) {
		if (rule.pattern.test(modelId)) return rule.key;
	}
	return "other";
}

export interface ModelListRowLike {
	readonly id: string;
	readonly disabled?: boolean;
	readonly kind?: ModelKind;
}

export interface ModelListViewOptions {
	readonly onlyEnabled: boolean;
	readonly collapseDisabled: boolean;
	readonly sortByLatency: boolean;
	readonly latencyById: Readonly<Record<string, number | undefined>>;
}

/**
 * 过滤 + 分组排序：先按系列顺序、组内保持原序（或按延迟升序，未测排后）。
 * collapseDisabled 时已禁用行不进结果（由调用方给展开入口计数）。
 */
export function arrangeModelRows<T extends ModelListRowLike>(
	rows: readonly T[],
	options: ModelListViewOptions,
): Array<{ row: T; family: ModelFamily; kind: ModelKind }> {
	const visible = rows.filter((row) => {
		if (options.onlyEnabled && row.disabled) return false;
		if (options.collapseDisabled && row.disabled) return false;
		return true;
	});
	const familyRank = new Map(MODEL_FAMILY_ORDER.map((key, index) => [key, index]));
	const kindRank = new Map(NON_CHAT_MODEL_KIND_ORDER.map((key, index) => [key, index]));
	// 对话模型按系列分组排在前；非对话模型按类型分组排在后（图像/视频/音频/…）。
	const groupRank = (row: T): number =>
		isChatModelKind(row.kind)
			? (familyRank.get(modelFamily(row.id)) ?? 99)
			: 100 + (kindRank.get(row.kind as Exclude<ModelKind, "chat">) ?? 99);
	return visible
		.map((row, index) => ({ row, family: modelFamily(row.id), kind: row.kind ?? ("chat" as ModelKind), index }))
		.sort((a, b) => {
			const byGroup = groupRank(a.row) - groupRank(b.row);
			if (byGroup !== 0) return byGroup;
			if (options.sortByLatency) {
				const la = options.latencyById[a.row.id];
				const lb = options.latencyById[b.row.id];
				if (la !== undefined && lb !== undefined && la !== lb) return la - lb;
				if (la !== undefined && lb === undefined) return -1;
				if (la === undefined && lb !== undefined) return 1;
			}
			return a.index - b.index;
		})
		.map(({ row, family, kind }) => ({ row, family, kind }));
}

/** 已禁用模型不保留勾选：状态一致，批量测试不会再测到禁用行。 */
export function pruneDisabledSelection(
	selected: ReadonlySet<string>,
	rows: readonly ModelListRowLike[],
): ReadonlySet<string> {
	const disabledIds = new Set(rows.filter((row) => row.disabled).map((row) => row.id));
	if (![...selected].some((id) => disabledIds.has(id))) return selected;
	return new Set([...selected].filter((id) => !disabledIds.has(id)));
}

export type DefaultModelStatus =
	| { kind: "unset" }
	| { kind: "ok"; providerId: string; providerName: string; modelId: string }
	| {
			kind: "unavailable";
			providerId: string;
			providerName: string;
			modelId: string;
			reason: "provider-disabled" | "model-disabled" | "model-non-chat" | "missing";
	  };

/** 默认模型（provider/modelId）的所属服务商与可用状态。 */
export function resolveDefaultModelStatus(config: ModelsConfigData | null | undefined): DefaultModelStatus {
	const key = config?.defaultModel;
	if (!key) return { kind: "unset" };
	const slash = key.indexOf("/");
	const providerId = slash > 0 ? key.slice(0, slash) : "";
	const modelId = slash > 0 ? key.slice(slash + 1) : key;
	const provider = providerId ? config?.providers?.[providerId] : undefined;
	const providerName = provider?.displayName ?? providerId;
	if (!provider) return { kind: "unavailable", providerId, providerName, modelId, reason: "missing" };
	if (provider.disabled) {
		return { kind: "unavailable", providerId, providerName, modelId, reason: "provider-disabled" };
	}
	const model = provider.models?.find((entry) => entry.id === modelId);
	if (!model) return { kind: "unavailable", providerId, providerName, modelId, reason: "missing" };
	if (model.disabled) {
		return { kind: "unavailable", providerId, providerName, modelId, reason: "model-disabled" };
	}
	if (!isChatModelKind(model.kind)) {
		return { kind: "unavailable", providerId, providerName, modelId, reason: "model-non-chat" };
	}
	return { kind: "ok", providerId, providerName, modelId };
}

/** 一键切换目标：第一个启用服务商下的第一个未禁用模型；没有则 null。 */
export function firstAvailableModelKey(config: ModelsConfigData | null | undefined): string | null {
	if (!config) return null;
	for (const [providerId, provider] of Object.entries(config.providers ?? {})) {
		if (provider.disabled) continue;
		const model = provider.models?.find((entry) => !entry.disabled && isChatModelKind(entry.kind));
		if (model) return `${providerId}/${model.id}`;
	}
	return null;
}
