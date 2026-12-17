import { ProviderIcon } from "@centfox-org/theme-ui/shared";
import { PresetProviderRowView } from "@centfox-org/theme-ui/settings";
import type { PresetProviderModelTestState } from "@centfox-org/theme-ui/settings";
import { PresetProviderModelsList } from "./PresetProviderModelsList";
import { resolveProviderIconSymbol } from "./provider-icon-symbol";
import type {
	PresetProviderRow as PresetProviderRowModel,
	PresetProvidersSectionLabels,
} from "./usePresetProvidersSectionModel";

export function PresetProviderRow({
	row,
	draftKey,
	saving,
	labels,
	onToggleExpanded,
	onToggleEditor,
	onDraftKeyChange,
	onAdopt,
	onRemove,
	onToggleEnabled,
	onOpenManagedGuide,
	onTestModel,
	testStates,
	onRefreshModels,
	onCopyApiKey,
	onBatchTestModels,
	onCancelBatchTest,
	batchTesting,
	batchBusy,
	onEnableAvailableModels,
	defaultModel,
	lastBatchResult,
}: {
	row: PresetProviderRowModel;
	draftKey: string;
	saving: boolean;
	labels: PresetProvidersSectionLabels;
	onToggleExpanded: (row: PresetProviderRowModel) => void;
	onToggleEditor: (row: PresetProviderRowModel) => void;
	onDraftKeyChange: (rowId: string, key: string) => void;
	onAdopt: (row: PresetProviderRowModel) => Promise<void>;
	onRemove: (row: PresetProviderRowModel) => Promise<void>;
	onToggleEnabled: (row: PresetProviderRowModel, enabled: boolean) => Promise<void>;
	onOpenManagedGuide: () => void;
	onTestModel: (rowId: string, model: string) => Promise<void>;
	testStates: Readonly<Record<string, PresetProviderModelTestState>>;
	onRefreshModels: (row: PresetProviderRowModel) => Promise<void>;
	onCopyApiKey: (row: PresetProviderRowModel) => Promise<void>;
	onBatchTestModels: (row: PresetProviderRowModel, ids: readonly string[]) => Promise<void>;
	onCancelBatchTest: () => void;
	batchTesting: boolean;
	batchBusy?: boolean;
	onEnableAvailableModels: (row: PresetProviderRowModel, ids?: readonly string[]) => Promise<void>;
	defaultModel?: string;
	lastBatchResult?: string;
}): JSX.Element {
	const hasTestResults = Object.entries(testStates).some(
		([key, state]) => key.startsWith(`${row.id}/`) && (state.status === "ok" || state.status === "fail"),
	);
	return (
		<PresetProviderRowView
			row={row}
			draftKey={draftKey}
			saving={saving}
			labels={labels}
			onToggleExpanded={() => onToggleExpanded(row)}
			onToggleEditor={() => onToggleEditor(row)}
			onDraftKeyChange={(key) => onDraftKeyChange(row.id, key)}
			onAdopt={() => void onAdopt(row)}
			onRemove={() => void onRemove(row)}
			onToggleEnabled={(enabled) => void onToggleEnabled(row, enabled)}
			onOpenManagedGuide={row.managedBy ? onOpenManagedGuide : undefined}
			onRefreshModels={() => void onRefreshModels(row)}
			onCopyApiKey={() => void onCopyApiKey(row)}
			icon={
				<ProviderIcon
					symbol={resolveProviderIconSymbol({ id: row.id, templateId: row.templateId, icon: row.icon })}
					className="h-7 w-7 shrink-0"
				/>
			}
			modelsList={
				<PresetProviderModelsList
					labels={labels}
					row={row}
					{...(defaultModel ? { defaultModel } : {})}
					{...(row.adopted && row.hasApiKey
						? {
								toolbar: {
									batchTesting,
									canEnableAvailable: hasTestResults,
									syncing: row.refreshing,
									batchBusy: batchBusy ?? batchTesting,
									onBatchTest: (ids) => void onBatchTestModels(row, ids),
									onCancelBatchTest,
									onEnableAvailable: (ids) => void onEnableAvailableModels(row, ids),
									onSyncModels: () => void onRefreshModels(row),
									...(lastBatchResult ? { lastResult: lastBatchResult } : {}),
								},
							}
						: {})}
					{...(row.adopted && row.hasApiKey
						? { onTestModel: (model: string) => void onTestModel(row.id, model) }
						: {})}
					{...(testStates
						? {
								testStates: Object.fromEntries(
									Object.entries(testStates)
										.filter(([key]) => key.startsWith(`${row.id}/`))
										.map(([key, value]) => [key.slice(row.id.length + 1), value]),
								),
							}
						: {})}
				/>
			}
		/>
	);
}
