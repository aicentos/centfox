import {
	PresetProviderModelsListView,
	type PresetProviderModelsListViewLabels,
	type PresetProviderModelsToolbar,
	type PresetProviderModelTestState,
} from "@centfox-org/theme-ui/settings";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { isChatModelKind } from "../../../../shared/model-kind";
import { arrangeModelRows, pruneDisabledSelection } from "./model-list-ux";
import type { PresetProviderRow, PresetProvidersSectionLabels } from "./usePresetProvidersSectionModel";

export function PresetProviderModelsList({
	row,
	labels,
	onTestModel,
	testStates,
	toolbar,
	defaultModel,
}: {
	row: PresetProviderRow;
	labels: PresetProvidersSectionLabels;
	/** 逐行真实测试；未采纳的服务商不给，列表里就不出现测试按钮。 */
	onTestModel?: (model: string) => void;
	testStates?: Readonly<Record<string, PresetProviderModelTestState>>;
	/** 批量测试/一键启用/同步工具栏；未采纳时不给。 */
	toolbar?: PresetProviderModelsToolbar;
	/** 当前默认模型 key（provider/modelId），用于行内打标。 */
	defaultModel?: string;
}): JSX.Element {
	const { t, i18n } = useTranslation("settings");
	const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
	const [searchQuery, setSearchQuery] = useState("");
	const [onlyEnabled, setOnlyEnabled] = useState(false);
	const [collapseDisabled, setCollapseDisabled] = useState(true);
	const [sortByLatency, setSortByLatency] = useState(false);
	// 已禁用模型自动取消勾选，避免「已禁用+勾选+绿勾」的状态矛盾。
	useEffect(() => {
		setSelected((previous) => pruneDisabledSelection(previous, row.modelRows));
	}, [row.modelRows]);
	const normalizedQuery = searchQuery.trim().normalize("NFKC").toLocaleLowerCase();
	const searched = useMemo(() => {
		if (!normalizedQuery) return row.modelRows;
		return row.modelRows.filter((model) => {
			const searchable = `${model.name}\n${model.id}`.normalize("NFKC").toLocaleLowerCase();
			return searchable.includes(normalizedQuery);
		});
	}, [normalizedQuery, row.modelRows]);
	const latencyById = useMemo(() => {
		const map: Record<string, number | undefined> = {};
		for (const model of row.modelRows) {
			const state = testStates?.[model.id];
			if (state && state.status !== "testing") map[model.id] = state.durationMs;
		}
		return map;
	}, [row.modelRows, testStates]);
	const arranged = useMemo(
		() =>
			arrangeModelRows(searched, {
				onlyEnabled,
				collapseDisabled: collapseDisabled && !onlyEnabled,
				sortByLatency,
				latencyById,
			}),
		[searched, onlyEnabled, collapseDisabled, sortByLatency, latencyById],
	);
	const disabledCount = searched.filter((model) => model.disabled).length;
	// 搜索仅改变可见行，跨搜索保留勾选；同步移除/已禁用的模型不计入本次测试。
	// 批量连通测试只测对话模型；非对话模型没有对话接口可测。
	const targets = [
		...new Set(
			row.modelRows
				.filter((model) => !model.disabled && isChatModelKind(model.kind) && selected.has(model.id))
				.map(({ id }) => id),
		),
	];
	const testing = row.modelRows.some(({ id }) => testStates?.[id]?.status === "testing");
	function select(ids: readonly string[], checked: boolean): void {
		const disabledIds = new Set(
			row.modelRows.filter((model) => model.disabled || !isChatModelKind(model.kind)).map((model) => model.id),
		);
		setSelected((previous) => {
			const next = new Set(previous);
			for (const id of ids) {
				if (checked && !disabledIds.has(id)) next.add(id);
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
		defaultModelBadge: t("defaultModelBadge"),
		onlyEnabled: t("onlyEnabledModels"),
		collapseDisabled: (count) => t("collapseDisabledModels", { count }),
		expandDisabled: (count) => t("expandDisabledModels", { count }),
		sortByLatency: t("sortModelsByLatency"),
	};
	return (
		<PresetProviderModelsListView
			labels={viewLabels}
			modelRows={arranged.map(({ row: model, family, kind }) => {
				const test = testStates?.[model.id];
				return {
					...model,
					groupLabel: isChatModelKind(kind) ? t(`modelFamily.${family}`) : t(`modelKind.${kind}`),
					...(isChatModelKind(kind) ? {} : { kindLabel: t(`modelKind.${kind}`), testable: false }),
					isDefault: defaultModel === `${row.id}/${model.id}`,
					...(test ? { test } : {}),
					...(test && test.status !== "testing" && test.testedAt
						? {
								testedAtLabel: t("modelTestedAt", {
									time: new Date(test.testedAt).toLocaleTimeString(i18n.language, {
										hour: "2-digit",
										minute: "2-digit",
									}),
								}),
							}
						: {}),
				};
			})}
			{...(onTestModel ? { onTestModel } : {})}
			controls={{
				onlyEnabled,
				onOnlyEnabledChange: setOnlyEnabled,
				collapseDisabled,
				onCollapseDisabledChange: setCollapseDisabled,
				disabledCount,
				sortByLatency,
				onSortByLatencyChange: setSortByLatency,
			}}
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
