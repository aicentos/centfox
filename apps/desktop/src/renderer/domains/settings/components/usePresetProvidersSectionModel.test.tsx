// @vitest-environment jsdom
import type { ModelsConfigData, PresetProviderInfo } from "@preload/api.js";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { showToast } from "../../../shared/store/toast-atoms";
import { usePresetProvidersSectionModel } from "./usePresetProvidersSectionModel";

vi.mock("react-i18next", () => {
	// 引用要稳定:t 每次渲染都换新,目录加载的 effect 会反复重跑。
	const translation = { t: (key: string) => key, i18n: { language: "zh-CN" } };
	return { useTranslation: () => translation };
});
vi.mock("../../../shared/store/toast-atoms", () => ({ showToast: vi.fn() }));

const deepseekPreset: PresetProviderInfo = {
	id: "deepseek",
	displayName: "DeepSeek",
	api: "openai-completions-deepseek",
	baseUrl: "https://api.deepseek.com",
	icon: "deepseek",
	catalogModels: [],
};

const magpiePreset: PresetProviderInfo = {
	id: "magpie",
	displayName: "Magpie",
	api: "openai-completions",
	baseUrl: "http://127.0.0.1:3425/v1",
	icon: "magpie",
	catalogModels: [],
};

const models = {
	listPresets: vi.fn(async () => ({ providers: [deepseekPreset, magpiePreset], catalogSource: "live" as const })),
	onPresetsUpdated: vi.fn(() => () => {}),
	refreshPresetModels: vi.fn(async (providerId: string) =>
		providerId === "magpie"
			? { models: [{ id: "gpt-5" }] }
			: { models: [{ id: "deepseek-chat" }, { id: "deepseek-reasoner" }] },
	),
	testModel: vi.fn(async (_provider: string, model: string) =>
		model === "deepseek-chat"
			? { ok: true, durationMs: 12 }
			: { ok: false, durationMs: 9, errorCode: "http-status" as const, status: 429, error: "HTTP 429: slow down" },
	),
};

vi.stubGlobal("window", Object.assign(globalThis.window, { centfox: { models } }));

describe("预设服务商启用", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("改 key 重新启用时保留用户手加的请求头", async () => {
		const saved: ModelsConfigData[] = [];
		const saveConfig = async (next: ModelsConfigData) => {
			saved.push(next);
		};
		const config: ModelsConfigData = {
			providers: {
				deepseek: { source: "template", templateId: "deepseek", apiKey: "old", headers: { "X-Trace": "1" } },
			},
		};
		const { result } = renderHook(() => usePresetProvidersSectionModel({ config, saveConfig }));
		await waitFor(() => expect(result.current.rows.some((row) => row.id === "deepseek")).toBe(true));
		act(() => result.current.onDraftKeyChange("deepseek", "sk-new"));
		const row = result.current.rows.find((item) => item.id === "deepseek");
		if (!row) throw new Error("missing deepseek row");
		await act(async () => {
			await result.current.onAdopt(row);
		});
		expect(saved).toHaveLength(1);
		expect(saved[0]?.providers.deepseek).toMatchObject({
			apiKey: "sk-new",
			headers: { "X-Trace": "1" },
		});
	});

	it("Magpie 作为普通预设可手动填 key 启用并拉模型", async () => {
		const saved: ModelsConfigData[] = [];
		const saveConfig = async (next: ModelsConfigData) => {
			saved.push(next);
		};
		const { result } = renderHook(() =>
			usePresetProvidersSectionModel({ config: { providers: {} }, saveConfig }),
		);
		await waitFor(() => expect(result.current.rows.some((row) => row.id === "magpie")).toBe(true));
		const row = result.current.rows.find((item) => item.id === "magpie");
		if (!row) throw new Error("missing magpie row");
		expect(row).toMatchObject({ adopted: false, enabled: false, models: [] });
		act(() => result.current.onDraftKeyChange("magpie", "mk-local"));
		await act(async () => {
			await result.current.onAdopt(row);
		});
		expect(models.refreshPresetModels).toHaveBeenCalledWith(
			"magpie",
			"mk-local",
			"http://127.0.0.1:3425/v1",
			undefined,
		);
		expect(saved).toHaveLength(1);
		expect(saved[0]?.providers.magpie).toMatchObject({
			source: "template",
			templateId: "magpie",
			baseUrl: "http://127.0.0.1:3425/v1",
			apiKey: "mk-local",
			models: [{ id: "gpt-5" }],
		});
	});

	it("历史遗留的 source: magpie 条目算已采纳、可停用,同名自建条目不算采纳", async () => {
		const saved: ModelsConfigData[] = [];
		const saveConfig = async (next: ModelsConfigData) => {
			saved.push(next);
		};
		const connected: ModelsConfigData = {
			defaultModel: "magpie/codex/gpt-6.1-sol",
			providers: { magpie: { source: "magpie", apiKey: "***", models: [{ id: "codex/gpt-6.1-sol" }] } },
		};
		const { result, rerender } = renderHook(({ config }) => usePresetProvidersSectionModel({ config, saveConfig }), {
			initialProps: { config: connected },
		});
		await waitFor(() => expect(result.current.rows.some((row) => row.id === "magpie")).toBe(true));
		const row = result.current.rows.find((item) => item.id === "magpie");
		expect(row).toMatchObject({
			adopted: true,
			enabled: true,
			models: [{ id: "codex/gpt-6.1-sol" }],
		});
		if (!row) throw new Error("missing magpie row");
		// 遗留条目不能被锁死在只读:开关可停用,默认模型随之清掉。
		await act(async () => {
			await result.current.onToggleEnabled(row, false);
		});
		expect(saved[0]?.providers.magpie).toMatchObject({ source: "magpie", disabled: true });
		expect(saved[0]?.defaultModel).toBeUndefined();

		rerender({ config: { providers: { magpie: { baseUrl: "http://127.0.0.1:3425/v1", models: [{ id: "x" }] } } } });
		expect(result.current.rows.find((item) => item.id === "magpie")).toMatchObject({
			adopted: false,
			models: [{ id: "x" }],
		});
	});

	it("折叠中的预设服务商跳过模型行映射，展开后才生成 modelRows", async () => {
		const saveConfig = vi.fn(async (_next: ModelsConfigData) => {});
		const config: ModelsConfigData = {
			providers: {
				deepseek: {
					source: "template",
					templateId: "deepseek",
					apiKey: "sk-1",
					models: [
						{ id: "deepseek-chat", name: "DeepSeek Chat" },
						{ id: "deepseek-reasoner", name: "DeepSeek Reasoner", reasoning: true },
					],
				},
			},
		};
		const { result } = renderHook(() => usePresetProvidersSectionModel({ config, saveConfig }));
		await waitFor(() => expect(result.current.rows.some((row) => row.id === "deepseek")).toBe(true));

		const collapsed = result.current.rows.find((row) => row.id === "deepseek");
		expect(collapsed?.models).toHaveLength(2);
		expect(collapsed?.isExpanded).toBe(false);
		expect(collapsed?.modelRows).toEqual([]);

		act(() => {
			if (collapsed) result.current.onToggleExpanded(collapsed);
		});

		const expanded = result.current.rows.find((row) => row.id === "deepseek");
		expect(expanded?.isExpanded).toBe(true);
		expect(expanded?.modelRows).toHaveLength(2);
		expect(expanded?.modelRows[1]).toMatchObject({ id: "deepseek-reasoner", hasReasoning: true });
	});
});
