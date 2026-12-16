import type { ModelsConfigData } from "@preload/api";

/**
 * 首启引导的模型纯逻辑：从已保存配置里挑可选模型、判断 Aicentos 是否已导入、
 * 给出推荐默认模型。无 DOM/IPC 依赖，步骤组件只负责读写配置与渲染。
 */

export interface SelectableModel {
	/** defaultModel 的取值格式："provider/modelId"。 */
	readonly value: string;
	readonly providerId: string;
	readonly providerLabel: string;
	readonly modelId: string;
	readonly modelLabel: string;
	/** 是否来自 Aicentos 预置导入（templateId 或 provider id 命中双预置）。 */
	readonly fromAicentos: boolean;
}

const AICENTOS_TEMPLATE_IDS = new Set(["aicentos", "aicentos-claude"]);

function isAicentosProvider(providerId: string, templateId: string | undefined): boolean {
	return (
		AICENTOS_TEMPLATE_IDS.has(templateId ?? "") || providerId === "aicentos" || providerId.startsWith("aicentos-")
	);
}

/** 展开全部启用中的 provider/model；停用的 provider 与模型不进候选。 */
export function listSelectableModels(config: ModelsConfigData | null | undefined): SelectableModel[] {
	if (!config) return [];
	const result: SelectableModel[] = [];
	for (const [providerId, provider] of Object.entries(config.providers ?? {})) {
		if (provider.disabled) continue;
		const providerLabel = provider.displayName?.trim() || providerId;
		for (const model of provider.models ?? []) {
			if (model.disabled || !model.id) continue;
			result.push({
				value: `${providerId}/${model.id}`,
				providerId,
				providerLabel,
				modelId: model.id,
				modelLabel: model.name?.trim() || model.id,
				fromAicentos: isAicentosProvider(providerId, provider.templateId),
			});
		}
	}
	return result;
}

/** Aicentos 步的完成判定：已有带模型的 Aicentos 导入条目。 */
export function hasImportedAicentosKey(config: ModelsConfigData | null | undefined): boolean {
	return listSelectableModels(config).some((model) => model.fromAicentos);
}

/**
 * 推荐默认模型：优先 Aicentos 导入的 Claude Sonnet 类，其次任意 Aicentos 模型，
 * 再其次候选第一项；无候选返回 null。只做字符串启发，不假装知道分组倍率。
 */
export function pickRecommendedModel(models: readonly SelectableModel[]): SelectableModel | null {
	if (models.length === 0) return null;
	const aicentos = models.filter((model) => model.fromAicentos);
	const pool = aicentos.length > 0 ? aicentos : models;
	return (
		pool.find((model) => /sonnet/i.test(model.modelId)) ??
		pool.find((model) => /claude/i.test(model.modelId)) ??
		pool[0]
	);
}
