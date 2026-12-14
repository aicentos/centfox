import {
	PresetProviderModelsListView,
	type PresetProviderModelsListViewLabels,
	type PresetProviderModelsToolbar,
	type PresetProviderModelTestState,
} from "@centfox-org/theme-ui/settings";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PresetProviderRow, PresetProvidersSectionLabels } from "./usePresetProvidersSectionModel";

export function PresetProviderModelsList({
	row,
	labels,
	onTestModel,
	testStates,
	toolbar,
}: {
	row: PresetProviderRow;
	labels: PresetProvidersSectionLabels;
	/** 逐行真实测试；未采纳的服务商不给，列表里就不出现测试按钮。 */
	onTestModel?: (model: string) => void;
	testStates?: Readonly<Record<string, PresetProviderModelTestState>>;
	/** 批量测试/一键启用/同步工具栏；未采纳时不给。 */
	toolbar?: PresetProviderModelsToolbar;
}): JSX.Element {
	const { t } = useTranslation("settings");
	const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
	const [searchQuery, setSearchQuery] = useState("");
	const normalizedQuery = searchQuery.trim().normalize("NFKC").toLocaleLowerCase();
	const modelRows = useMemo(() => {
		if (!normalizedQuery) return row.modelRows;
		return row.modelRows.filter((model) => {
			const searchable = `${model.name}\n${model.id}`.normalize("NFKC").toLocaleLowerCase();
			return searchable.includes(normalizedQuery);
		});
	}, [normalizedQuery, row.modelRows]);
	// 搜索仅改变可见行，跨搜索保留勾选；同步移除的模型不计入本次测试。
	const targets = [...new Set(row.modelRows.map(({ id }) => id).filter((id) => selected.has(id)))];
	const testing = row.modelRows.some(({ id }) => testStates?.[id]?.status === "testing");
	function select(ids: readonly string[], checked: boolean): void {
		setSelected((previous) => {
			const next = new Set(previous);
			for (const id of ids) {
				if (checked) next.add(id);
				else next.delete(id);
			}
			return next;
		});
	}
	const viewLabels: PresetProviderModelsListViewLabels = {
		clearSearch: labels.clearModelSearch,
		listLabel: labels.modelListLabel(row.displayName),
		noMatchingModels: labels.noMatchingModels,
		noModels: labels.noModels,
		perMillionTokens: labels.perMillionTokens,
		searchPlaceholder: labels.searchModels(row.displayName),
		thinking: labels.thinking,
		batchTest: t("testSelectedModels", { count: targets.length }),
		selectVisible: normalizedQuery ? t("selectMatchingModels") : t("selectAllFetchedModels"),
		clearSelection: t("clearTestSelection"),
		selectModel: (id) => t("selectTestModel", { model: id }),
		cancelTest: labels.cancelBatchTest,
		enableAvailable: labels.enableAvailableModels,
		syncModels: labels.syncChannelModels,
		syncingModels: labels.syncingChannelModels,
		modelDisabled: labels.modelDisabled,
		testModel: labels.testModel,
		testOk: labels.testOk,
		testFailed: labels.testFailed,
	};
	return (
		<PresetProviderModelsListView
			labels={viewLabels}
			modelRows={testStates ? modelRows.map((model) => ({ ...model, test: testStates[model.id] })) : modelRows}
			{...(onTestModel ? { onTestModel } : {})}
			{...(toolbar
				? {
						toolbar: {
							...toolbar,
							canEnableAvailable:
								targets.length === 0
									? toolbar.canEnableAvailable
									: targets.some((id) => {
											const status = testStates?.[id]?.status;
											return status === "ok" || status === "fail";
										}),
						},
						selection: {
							selected,
							targets,
							testing,
							select,
							clear: () => setSelected(new Set()),
						},
					}
				: {})}
			onSearchQueryChange={setSearchQuery}
			searchQuery={searchQuery}
			totalModelCount={row.modelRows.length}
		/>
	);
}
