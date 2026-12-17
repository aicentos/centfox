import { ModelSelect } from "@shared/components/ModelSelect";
import { activeSessionAtom, reasoningByModelAtom, selectedModelAtom } from "@shared/store/atoms";
import { readRecentChatModel, resolveNewChatModel } from "@shared/store/new-chat-model";
import { SettingRow, SettingSection } from "@centfox-org/theme-ui/settings";
import { useAtom, useAtomValue } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SETTINGS_SECTION } from "../registry";
import { firstAvailableModelKey, resolveDefaultModelStatus } from "./model-list-ux";
import type { ModelsSettingsModel } from "./useModelsSettingsModel";

/**
 * 默认模型：新会话、定时任务等没有显式选模型时使用。
 *
 * 选择器与输入栏同源，预设与自定义服务商一视同仁——原先只有自定义服务商的模型行能设星标，
 * 预设服务商没有入口，两处对不上。
 */
export function ModelsDefaultModelSection({ model }: { model: ModelsSettingsModel }): JSX.Element {
	const { t } = useTranslation("settings");
	// 档位与输入栏共用「按模型记忆」的那份：这里改了，新会话发消息时就按这个档位走。
	const [reasoningByModel, setReasoningByModel] = useAtom(reasoningByModelAtom);
	const selected = useAtomValue(selectedModelAtom);
	const activeSession = useAtomValue(activeSessionAtom);
	const config = model.config;
	const defaultModel = config?.defaultModel;
	const effective = config ? resolveNewChatModel(config, activeSession ? selected : null, readRecentChatModel(selected)) : undefined;
	const followLabel = t("defaultModelSection.followSession");
	const description = effective?.unavailable
		? effective.key
			? t("defaultModelSection.fallback", { unavailable: effective.unavailable, model: effective.key })
			: t("defaultModelSection.noFallback", { unavailable: effective.unavailable })
		: effective && !effective.key
			? t("defaultModelSection.noModels")
			: !defaultModel && effective?.key
				? t("defaultModelSection.followingModel", { model: effective.key })
				: t("defaultModelSection.rowDescription");
	const reasoning = useMemo(
		() => ({
			value: defaultModel ? reasoningByModel[defaultModel] : undefined,
			onChange: (level: string) => {
				if (defaultModel) setReasoningByModel({ ...reasoningByModel, [defaultModel]: level });
			},
		}),
		[defaultModel, reasoningByModel, setReasoningByModel],
	);

	const status = resolveDefaultModelStatus(model.config);
	const fallbackKey = status.kind === "unavailable" ? firstAvailableModelKey(model.config) : null;

	return (
		<SettingSection
			title={t("section_models-default")}
			section={SETTINGS_SECTION["models-default"]}
			description={t("defaultModelSection.description")}
		>
			<SettingRow title={t("defaultModelSection.rowTitle")} description={description} border={false}>
				<ModelSelect
					value={model.config?.defaultModel ?? null}
					onChange={(key) => void model.onChangeDefaultModel(key)}
					allowClear
					reasoning={reasoning}
					clearLabel={followLabel}
					placeholder={followLabel}
					ariaLabel={t("defaultModelSection.rowTitle")}
				/>
			</SettingRow>
			{status.kind !== "unset" && (
				<div className="px-5 pb-3 text-xs" aria-live="polite">
					{status.kind === "ok" ? (
						<span className="text-muted-foreground">
							{t("defaultModelSection.providerStatus", {
								provider: status.providerName,
								model: status.modelId,
							})}
						</span>
					) : (
						<span className="flex flex-wrap items-center gap-2 text-amber-600">
							<span>
								{t(`defaultModelSection.unavailable.${status.reason}`, {
									provider: status.providerName,
									model: status.modelId,
								})}
							</span>
							{fallbackKey && (
								<button
									type="button"
									className="rounded-md border border-border px-2 py-0.5 text-foreground transition-colors hover:bg-accent"
									onClick={() => void model.onChangeDefaultModel(fallbackKey)}
								>
									{t("defaultModelSection.switchToAvailable", { model: fallbackKey })}
								</button>
							)}
						</span>
					)}
				</div>
			)}
		</SettingSection>
	);
}
