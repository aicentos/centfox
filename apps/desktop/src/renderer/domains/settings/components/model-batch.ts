import type { ModelsConfigData } from "@preload/api.js";

type ProviderModels = NonNullable<ModelsConfigData["providers"][string]["models"]>;

/**
 * 服务商模型批量操作纯逻辑：同步 diff、按测试结果启停、并发池。
 * 与 React/IPC 解耦，便于单测。
 */

export interface ModelSyncDiff {
	/** 同步后的模型列表：以上游为准，保留本地模型级停用选择。 */
	merged: ProviderModels;
	addedIds: string[];
	removedIds: string[];
	/** 同步后仍保留本地禁用选择的模型（diff 预览展示用）。 */
	keptDisabledIds: string[];
}

/**
 * 同步渠道模型：新增模型加入（默认启用），已下线模型移除，
 * 仍存在的模型保留用户已有的启用/禁用选择不被冲掉。
 */
export function diffSyncModels(local: ProviderModels, fetched: ProviderModels): ModelSyncDiff {
	const localById = new Map(local.map((model) => [model.id, model]));
	const fetchedIds = new Set(fetched.map((model) => model.id));
	// 显式标注元素类型：去掉 disabled 的分支是 Omit 类型，联合上访问 .disabled 会报错。
	const merged: ProviderModels = fetched.map((model) => {
		const existing = localById.get(model.id);
		if (existing?.disabled) return { ...model, disabled: true };
		const { disabled: _ignored, ...rest } = model;
		return rest;
	});
	return {
		merged,
		addedIds: fetched.filter((model) => !localById.has(model.id)).map((model) => model.id),
		removedIds: local.filter((model) => !fetchedIds.has(model.id)).map((model) => model.id),
		keptDisabledIds: merged.filter((model) => model.disabled).map((model) => model.id),
	};
}

/**
 * 一键启用可用：有测试结果的模型按结果启停（通过启用、不通过禁用），
 * 没测过的保持原样。
 */
export function applyTestResults(models: ProviderModels, results: ReadonlyMap<string, boolean>): ProviderModels {
	return models.map((model) => {
		const ok = results.get(model.id);
		if (ok === undefined) return model;
		if (ok) {
			const { disabled: _ignored, ...rest } = model;
			return rest;
		}
		return { ...model, disabled: true };
	});
}

/** 受控并发执行：同时最多 limit 个；isCancelled 为真后不再调度新任务（在飞的等其结束）。 */
export async function runWithConcurrency<T>(
	items: readonly T[],
	limit: number,
	worker: (item: T) => Promise<void>,
	isCancelled: () => boolean = () => false,
): Promise<void> {
	let index = 0;
	const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
		while (index < items.length) {
			if (isCancelled()) return;
			const item = items[index++];
			await worker(item);
		}
	});
	await Promise.all(runners);
}
