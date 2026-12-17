// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PresetProviderRow } from "./PresetProviderRow";
import type { PresetProviderRow as PresetProviderRowModel, PresetProvidersSectionLabels } from "./usePresetProvidersSectionModel";

const labels: PresetProvidersSectionLabels = {
	title: "Preset providers",
	loading: "Loading",
	noPresetProviders: "No providers",
	enabled: "Enabled",
	deprecated: "Deprecated",
	collapseModels: "Collapse models",
	viewModels: "View models",
	modelsCount: (count) => `${count} models`,
	collapse: "Collapse",
	cancel: "Cancel",
	changeKey: "Change key",
	remove: "Remove",
	enable: "Enable",
	apiKeyDirect: (provider) => `${provider} API key`,
	apiKeyLabel: "API Key",
	apiKeyPlaceholder: "API key",
	encryptedApiKeyPlaceholder: "Saved API key",
	save: "Save",
	noModels: "No models",
	noMatchingModels: "No matching models",
	searchModels: (provider) => `Search ${provider} models`,
	clearModelSearch: "Clear model search",
	modelListLabel: (provider) => `${provider} model list`,
	thinking: "Thinking",
	perMillionTokens: "/M tokens",
	refreshModels: "Refresh models",
	refreshingModels: "Refreshing models",
	batchTestModels: "Test all",
	cancelBatchTest: "Cancel test",
	enableAvailableModels: "Enable available",
	syncChannelModels: "Sync models",
	syncingChannelModels: "Syncing",
	modelDisabled: "Disabled",
	refreshCatalog: "Refresh catalog",
	copyApiKey: "Copy API key",
	testModel: (model) => `Test ${model}`,
	testOk: "OK",
	testFailed: "Failed",
	toggleProvider: (provider) => `Toggle ${provider}`,
};

function magpieRow(adopted: boolean): PresetProviderRowModel {
	const models = adopted ? [{ id: "codex/gpt-6.1-sol" }, { id: "auto/mimo" }] : [];
	return {
		id: "magpie",
		displayName: "Magpie",
		api: "openai-completions",
		icon: "magpie",
		models,
		modelRows: models.map((model) => ({ id: model.id, name: model.id, hasVision: false, hasReasoning: false, price: null })),
		offline: false,
		adopted,
		enabled: adopted,
			isOpen: false,
		isExpanded: false,
		refreshing: false,
		hasApiKey: adopted,
		modelsError: null,
	};
}

function renderRow(row: PresetProviderRowModel, onToggleEditor: () => void = () => {}) {
	const noop = vi.fn(async () => {});
	return render(
		<PresetProviderRow
			row={row}
			draftKey=""
			saving={false}
			labels={labels}
			onToggleExpanded={vi.fn()}
			onToggleEditor={onToggleEditor}
			onDraftKeyChange={vi.fn()}
			onAdopt={noop}
			onToggleEnabled={noop}
			onRemove={noop}
			onTestModel={noop}
			testStates={{}}
			onRefreshModels={noop}
			onCopyApiKey={noop}
			onBatchTestModels={noop}
			onCancelBatchTest={vi.fn()}
			batchTesting={false}
			onEnableAvailableModels={noop}
		/>,
	);
}

// 未开 globals,testing-library 的自动清理不会注册。
afterEach(cleanup);

describe("Magpie 本地网关预设行", () => {
	it("未启用时和普通预设一样给开关与填 key 入口,不再引导去 Magpie 里接入", () => {
		let editorOpened = 0;
		renderRow(magpieRow(false), () => {
			editorOpened += 1;
		});
		expect(screen.getByText(labels.modelsCount(0))).toBeTruthy();
		expect(screen.getByRole("switch", { name: labels.toggleProvider("Magpie") })).toBeTruthy();
		fireEvent.click(screen.getByLabelText(labels.enable));
		expect(editorOpened).toBe(1);
		expect(screen.queryByLabelText(labels.remove)).toBeNull();
	});

	it("启用后展示模型数,并给刷新、改 key、删除与开关", () => {
		renderRow(magpieRow(true));
		expect(screen.getByText(labels.modelsCount(2))).toBeTruthy();
		expect(screen.getByRole("switch", { name: labels.toggleProvider("Magpie") })).toBeTruthy();
		expect(screen.getByTitle(labels.refreshModels)).toBeTruthy();
		expect(screen.getByLabelText(labels.changeKey)).toBeTruthy();
		expect(screen.getByLabelText(labels.remove)).toBeTruthy();
	});
});
