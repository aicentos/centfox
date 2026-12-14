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
	const visibleRows = model.rows.filter((row) => alwaysVisibleIds.has(row.id) || visibleExtras.has(row.id));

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
							<div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-2 pb-1">
								{extras.map((row) => (
									<label key={row.id} className="flex min-w-0 cursor-pointer items-center gap-2">
										<input
											type="checkbox"
											className="accent-primary"
											checked={visibleExtras.has(row.id)}
											disabled={model.batchTestingId === row.id}
											onChange={(event) => toggleVisibility(row.id, event.currentTarget.checked)}
										/>
										<span className="truncate" title={row.displayName}>
											{row.displayName}
											{supersededPlaceholderIds.has(row.id) && (
												<span className="text-muted-foreground"> {t("presetPlaceholderSuperseded")}</span>
											)}
										</span>
									</label>
								))}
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
						/>
					))}
				</>
			}
		/>
	);
}
