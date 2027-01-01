import { PresetProvidersSectionView as ThemePresetProvidersSectionView } from "@centfox-org/theme-ui/settings";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SETTINGS_SECTION } from "../registry";
import { partitionPresetRows } from "./preset-row-visibility";
import { PresetProviderRow } from "./PresetProviderRow";
import type { PresetProvidersSectionModel } from "./usePresetProvidersSectionModel";

const VISIBILITY_KEY = "centfox.settings.visibleExtraPresets";

function readVisibleExtras(): Set<string> {
	try {
		const ids: unknown = JSON.parse(localStorage.getItem(VISIBILITY_KEY) ?? "[]");
		if (Array.isArray(ids)) return new Set(ids.filter((id) => typeof id === "string"));
	} catch {
		// 本地偏好不可读取时仍可在本次会话中调整。
	}
	return new Set();
}

export function PresetProvidersSectionView({ model }: { model: PresetProvidersSectionModel }): JSX.Element {
	const { t } = useTranslation("settings");
	const [visibleExtras, setVisibleExtras] = useState(readVisibleExtras);
	// Aicentos 占位条目已有导入/已配置条目时折叠进「更多服务商」，不再与导入条目并排；
	// 勾选后仍可显示并手动填 Key。划分口径见 preset-row-visibility。
	const { alwaysVisible, foldable: extras, supersededPlaceholderIds } = partitionPresetRows(model.rows);
	const alwaysVisibleIds = new Set(alwaysVisible.map((row) => row.id));
	// 已配置（已采纳/有 Key）置顶，其余保持原序。
	const configuredFirst = <T extends { adopted: boolean; hasApiKey: boolean }>(rows: readonly T[]): T[] =>
		[...rows].sort((a, b) => Number(b.adopted || b.hasApiKey) - Number(a.adopted || a.hasApiKey));
	const visibleRows = configuredFirst(
		model.rows.filter((row) => alwaysVisibleIds.has(row.id) || visibleExtras.has(row.id)),
	);
	const sortedExtras = configuredFirst(extras);

	function toggleVisibility(id: string, visible: boolean): void {
		const next = new Set(visibleExtras);
		if (visible) next.add(id);
		else next.delete(id);
		setVisibleExtras(next);
		try {
			localStorage.setItem(VISIBILITY_KEY, JSON.stringify([...next]));
		} catch {
			// 显示偏好不影响服务商配置。
		}
	}

export function PresetProvidersSectionView({
	model,
	rows = model.rows,
}: {
	model: PresetProvidersSectionModel;
	/** 要在这一节列出的行；赞助期内的服务商列在「广告位」里，不重复出现。 */
	rows?: readonly PresetProviderRowModel[];
}): JSX.Element {
	return (
		<ThemePresetProvidersSectionView
			section={SETTINGS_SECTION["models-preset-providers"]}
			labels={model.labels}
			error={model.error}
			hasRows={model.rows.length > 0}
			loading={model.loading}
			refreshingCatalog={model.refreshingCatalog}
			onRefreshCatalog={() => void model.onRefreshCatalog()}
			rows={
				<>
					{extras.length > 0 && (
						<details className="border-b border-border px-5 py-2 text-xs">
							<summary className="cursor-pointer text-muted-foreground hover:text-foreground">
								{t("morePresetProviders")}
							</summary>
							<p className="my-2 text-muted-foreground">{t("presetVisibilityHint")}</p>
							<div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2 pb-1">
								{sortedExtras.map((row) => {
									const shown = visibleExtras.has(row.id);
									const configured = row.adopted || row.hasApiKey;
									return (
										<div key={row.id} className="flex min-w-0 items-center gap-2">
											<button
												type="button"
												role="switch"
												aria-checked={shown}
												aria-label={t(shown ? "hidePresetProvider" : "showPresetProvider", {
													provider: row.displayName,
												})}
												disabled={model.batchTestingId === row.id}
												onClick={() => toggleVisibility(row.id, !shown)}
												className={
													"relative h-4 w-7 shrink-0 rounded-full transition-colors disabled:opacity-50 " +
													(shown ? "bg-primary" : "bg-muted-foreground/30")
												}
											>
												<span
													aria-hidden="true"
													className={
														"absolute top-0.5 size-3 rounded-full bg-background transition-all " +
														(shown ? "left-3.5" : "left-0.5")
													}
												/>
											</button>
											<span className="min-w-0 truncate" title={row.displayName}>
												{row.displayName}
												{configured && (
													<span className="ml-1.5 rounded bg-primary/10 px-1 py-0.5 text-[9px] text-primary">
														{t("presetConfigured")}
													</span>
												)}
												{supersededPlaceholderIds.has(row.id) && (
													<span className="text-muted-foreground"> {t("presetPlaceholderSuperseded")}</span>
												)}
											</span>
											<span className="shrink-0 text-muted-foreground">
												{t(shown ? "presetShown" : "presetHidden")}
											</span>
										</div>
									);
								})}
							</div>
						</details>
					)}
					{visibleRows.map((row) => (
						<PresetProviderRow
							key={row.id}
							row={row}
							draftKey={model.draftKeys[row.id] ?? ""}
							saving={model.saving}
							labels={model.labels}
							onToggleExpanded={model.onToggleExpanded}
							onToggleEditor={model.onToggleEditor}
							onDraftKeyChange={model.onDraftKeyChange}
							onAdopt={model.onAdopt}
							onRemove={model.onRemove}
							onToggleEnabled={model.onToggleEnabled}
							onOpenManagedGuide={model.onOpenManagedGuide}
							onTestModel={model.onTestModel}
							testStates={model.modelTestStates}
							onRefreshModels={model.onRefreshModels}
							onCopyApiKey={model.onCopyApiKey}
							onBatchTestModels={model.onBatchTestModels}
							onCancelBatchTest={model.onCancelBatchTest}
							batchTesting={model.batchTestingId === row.id}
							batchBusy={model.batchTestingId !== null}
							onEnableAvailableModels={model.onEnableAvailableModels}
							{...(model.defaultModel ? { defaultModel: model.defaultModel } : {})}
							{...(model.lastBatchResults[row.id]
								? { lastBatchResult: model.lastBatchResults[row.id] }
								: {})}
						/>
					))}
				</>
			}
		/>
	);
}
