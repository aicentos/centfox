import {
	PresetProviderModelsListView,
	type PresetProviderModelsListViewLabels,
	type PresetProviderModelsToolbar,
	type PresetProviderModelTestState,
} from "@centfox-org/theme-ui/settings";
import { useMemo, useState } from "react";
import type {
	PresetProviderRow,
	PresetProvidersSectionLabels,
} from "./usePresetProvidersSectionModel";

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
	const [searchQuery, setSearchQuery] = useState("");
	const normalizedQuery = searchQuery.trim().normalize("NFKC").toLocaleLowerCase();
	const modelRows = useMemo(() => {
		if (!normalizedQuery) return row.modelRows;
		return row.modelRows.filter((model) => {
			const searchable = `${model.name}\n${model.id}`.normalize("NFKC").toLocaleLowerCase();
			return searchable.includes(normalizedQuery);
		});
	}, [normalizedQuery, row.modelRows]);
	const viewLabels: PresetProviderModelsListViewLabels = {
		clearSearch: labels.clearModelSearch,
		listLabel: labels.modelListLabel(row.displayName),
		noMatchingModels: labels.noMatchingModels,
		noModels: labels.noModels,
		perMillionTokens: labels.perMillionTokens,
		searchPlaceholder: labels.searchModels(row.displayName),
		thinking: labels.thinking,
		batchTest: labels.batchTestModels,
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
			{...(toolbar ? { toolbar } : {})}
			onSearchQueryChange={setSearchQuery}
			searchQuery={searchQuery}
			totalModelCount={row.modelRows.length}
		/>
	);
}
