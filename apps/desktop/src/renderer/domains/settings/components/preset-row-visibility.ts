import { isAicentosProvider } from "./provider-icon-symbol";

/**
 * 预设服务商列表的按需显示划分。
 *
 * 现有口径：Aicentos 两条默认展示，其余预置折叠进「更多服务商」勾选显示。
 * 问题：Aicentos 预置已有导入/已配置条目（如「Aicentos Claude · claude」）时，
 * 未启用的占位条目（0 模型）还单独占一行，与已导入条目并排造成混淆。
 * 修复：占位条目在已有同预置条目时降级为折叠项（进「更多服务商」勾选，
 * 手动给占位填 Key 的路径保留）；无导入时占位正常展示引导配置；
 * 预置本身已配置（adopted）时始终展示。
 */
export interface PresetRowVisibilityInput {
	readonly id: string;
	readonly templateId?: string;
	readonly adopted: boolean;
}

export interface PresetRowPartition<T> {
	/** 默认直接展示的行。 */
	readonly alwaysVisible: T[];
	/** 折叠进「更多服务商」、勾选后才展示的行。 */
	readonly foldable: T[];
	/** 被同预置已配置条目取代的 Aicentos 占位行 id（折叠原因标注用）。 */
	readonly supersededPlaceholderIds: ReadonlySet<string>;
}

export function partitionPresetRows<T extends PresetRowVisibilityInput>(rows: readonly T[]): PresetRowPartition<T> {
	// 已有导入/已配置条目指向的预置集合：条目 id 不是预置本身、templateId 指回预置。
	const configuredTemplateIds = new Set(
		rows
			.filter((row) => row.templateId !== undefined && row.templateId !== row.id)
			.map((row) => row.templateId as string),
	);
	const alwaysVisible: T[] = [];
	const foldable: T[] = [];
	const supersededPlaceholderIds = new Set<string>();
	for (const row of rows) {
		if (!isAicentosProvider(row)) {
			// 非 Aicentos 预置与导入条目维持现有按需显示口径。
			// 例外：已导入/已配置的非 Aicentos 条目（templateId 指向预置）也折叠，
			// 与改动前一致（它们此前同样不在默认展示集里）。
			foldable.push(row);
			continue;
		}
		const isPlaceholder = !row.adopted && row.templateId === row.id;
		if (isPlaceholder && configuredTemplateIds.has(row.id)) {
			supersededPlaceholderIds.add(row.id);
			foldable.push(row);
		} else {
			alwaysVisible.push(row);
		}
	}
	return { alwaysVisible, foldable, supersededPlaceholderIds };
}
