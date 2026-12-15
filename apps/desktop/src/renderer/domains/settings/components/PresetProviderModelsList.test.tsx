// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { PresetProviderModelsList } from "./PresetProviderModelsList";
import type { PresetProviderRow, PresetProvidersSectionLabels } from "./usePresetProvidersSectionModel";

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
	managedConnected: "Managed by Magpie",
	managedNotConnected: "Not connected · switch Centfox on in Magpie",
	managedGuide: "How to connect",
};

const row: PresetProviderRow = {
	id: "qwen",
	displayName: "Qwen",
	api: "openai-compatible",
	models: [],
	modelRows: [
		{
			id: "qwen3-max",
			name: "Qwen3 Max",
			hasVision: false,
			hasReasoning: true,
			price: null,
		},
		{
			id: "qwen3-coder-plus",
			name: "Coding Expert",
			hasVision: false,
			hasReasoning: true,
			price: null,
		},
		{
			id: "qwen3-flash",
			name: "Qwen3 Flash",
			hasVision: false,
			hasReasoning: false,
			price: null,
		},
	],
	offline: false,
	adopted: false,
	enabled: false,
	isOpen: false,
	isExpanded: true,
	refreshing: false,
	hasApiKey: false,
	modelsError: null,
};

// 未开 globals,testing-library 的自动清理不会注册:不手动清,后一个用例会撞上前一个留下的 DOM。
afterEach(cleanup);

describe("PresetProviderModelsList", () => {
	it("按模型名称或 ID 即时过滤，并能清除搜索恢复完整列表", async () => {
		const user = userEvent.setup();
		render(<PresetProviderModelsList row={row} labels={labels} />);

		const search = screen.getByRole("searchbox", { name: "Search Qwen models" });
		expect(screen.getByText("Qwen3 Max")).toBeTruthy();
		expect(screen.getByText("Coding Expert")).toBeTruthy();

		await user.type(search, "coder");
		expect(screen.getByText("Coding Expert")).toBeTruthy();
		expect(screen.getByText("qwen3-coder-plus")).toBeTruthy();
		expect(screen.queryByText("Qwen3 Max")).toBeNull();

		await user.clear(search);
		await user.type(search, "flash");
		expect(screen.getByText("Qwen3 Flash")).toBeTruthy();
		expect(screen.queryByText("Coding Expert")).toBeNull();

		await user.click(screen.getByRole("button", { name: "Clear model search" }));
		expect(screen.getByText("Qwen3 Max")).toBeTruthy();
		expect(screen.getByText("Coding Expert")).toBeTruthy();
	});

	it("搜索无匹配项时显示明确空态，并让结果区保持限高滚动", async () => {
		const user = userEvent.setup();
		render(<PresetProviderModelsList row={row} labels={labels} />);

		await user.type(screen.getByRole("searchbox", { name: "Search Qwen models" }), "missing");

		expect(screen.getByText("No matching models")).toBeTruthy();
		const region = screen.getByRole("region", { name: "Qwen model list" });
		expect(region.className).toContain("max-h-[min(24rem,50vh)]");
		expect(region.className).toContain("overflow-y-auto");
	});

	it("已禁用默认折叠、展开后不可勾选无延迟；默认打标、系列分组、上次结果", async () => {
		const user = userEvent.setup();
		const claudeRow: PresetProviderRow = {
			...row,
			id: "aicentos-claude",
			displayName: "Aicentos Claude",
			adopted: true,
			enabled: true,
			hasApiKey: true,
			modelRows: [
				{ id: "claude-haiku-4-5", name: "claude-haiku-4-5", hasVision: false, hasReasoning: true, price: null },
				{ id: "claude-fable-5.1", name: "claude-fable-5.1", hasVision: false, hasReasoning: true, price: null },
				{
					id: "claude-haiku-4-5-20251001",
					name: "claude-haiku-4-5-20251001",
					hasVision: false,
					hasReasoning: true,
					price: null,
					disabled: true,
				},
			],
		};
		render(
			<PresetProviderModelsList
				row={claudeRow}
				labels={labels}
				defaultModel="aicentos-claude/claude-fable-5.1"
				testStates={{
					"claude-fable-5.1": { status: "ok", durationMs: 1842, testedAt: Date.now() },
					"claude-haiku-4-5-20251001": { status: "ok", durationMs: 3225, testedAt: Date.now() },
				}}
				toolbar={{
					batchTesting: false,
					canEnableAvailable: true,
					syncing: false,
					onBatchTest: () => {},
					onCancelBatchTest: () => {},
					onEnableAvailable: () => {},
					onSyncModels: () => {},
					lastResult: "Last test 10:00: 2/2 passed",
				}}
			/>,
		);
		expect(screen.getByText("modelFamily.fable")).toBeTruthy();
		expect(screen.getByText("defaultModelBadge")).toBeTruthy();
		expect(screen.getByText("Last test 10:00: 2/2 passed")).toBeTruthy();
		expect(screen.getByText("1842ms")).toBeTruthy();
		expect(screen.queryByText("claude-haiku-4-5-20251001")).toBeNull();
		await user.click(screen.getByRole("button", { name: /expandDisabledModels/ }));
		expect(screen.getByText("claude-haiku-4-5-20251001")).toBeTruthy();
		const disabledCheckbox = screen
			.getAllByRole("checkbox", { name: "selectTestModel" })
			.find((el) => (el as HTMLInputElement).disabled) as HTMLInputElement;
		expect(disabledCheckbox.disabled).toBe(true);
		expect(disabledCheckbox.checked).toBe(false);
		expect(screen.queryByText("3225ms")).toBeNull();
		await user.click(screen.getByRole("checkbox", { name: "onlyEnabledModels" }));
		expect(screen.queryByText("claude-haiku-4-5-20251001")).toBeNull();
	});
});
