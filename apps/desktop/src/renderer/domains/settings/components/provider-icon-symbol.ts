/**
 * Aicentos 预置服务商的品牌图标判定。
 *
 * 预置行本身（id 为 aicentos / aicentos-claude）与导入新增条目
 * （id 带后缀、templateId 指回预置）都应显示 Aicentos/Centfox 品牌图标，
 * 而不是条目里可能残留的通用图标 symbol（如旧导入写入的缺省值或空值）。
 * 其他服务商保持其自身 icon symbol 不变。
 */
export const AICENTOS_PRESET_IDS: ReadonlySet<string> = new Set(["aicentos", "aicentos-claude"]);

export interface ProviderIconIdentity {
	readonly id: string;
	readonly templateId?: string;
	readonly icon?: string;
}

export function isAicentosProvider(identity: Pick<ProviderIconIdentity, "id" | "templateId">): boolean {
	return (
		AICENTOS_PRESET_IDS.has(identity.id) ||
		(identity.templateId !== undefined && AICENTOS_PRESET_IDS.has(identity.templateId))
	);
}

export function resolveProviderIconSymbol(identity: ProviderIconIdentity): string | undefined {
	if (isAicentosProvider(identity)) return "aicentos";
	return identity.icon;
}
