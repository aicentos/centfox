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
	managedBy: "magpie",
	catalogModels: [],
};

const models = {
	listPresets: vi.fn(async () => ({ providers: [deepseekPreset, magpiePreset], catalogSource: "live" as const })),
	onPresetsUpdated: vi.fn(() => () => {}),
	refreshPresetModels: vi.fn(async () => ({ models: [{ id: "deepseek-chat" }, { id: "deepseek-reasoner" }] })),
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

	it("Magpie 写进来的条目算已接入并展示它的模型,同名的自建条目不算", async () => {
		const saveConfig = vi.fn(async (_next: ModelsConfigData) => {});
		const connected: ModelsConfigData = {
			providers: { magpie: { source: "magpie", apiKey: "***", models: [{ id: "codex/gpt-6.1-sol" }] } },
		};
		const { result, rerender } = renderHook(({ config }) => usePresetProvidersSectionModel({ config, saveConfig }), {
			initialProps: { config: connected },
		});
		await waitFor(() => expect(result.current.rows.some((row) => row.id === "magpie")).toBe(true));
		expect(result.current.rows.find((row) => row.id === "magpie")).toMatchObject({
			managedBy: "magpie",
			adopted: true,
			models: [{ id: "codex/gpt-6.1-sol" }],
		});

		rerender({ config: { providers: { magpie: { baseUrl: "http://127.0.0.1:3425/v1", models: [{ id: "x" }] } } } });
		expect(result.current.rows.find((row) => row.id === "magpie")).toMatchObject({ adopted: false, models: [] });
	});

	it("批量测试结束给汇总，一键启用无结果时明示，落盘失败不静默", async () => {
		const saveConfig = vi.fn(async (_next: ModelsConfigData) => {});
		const config: ModelsConfigData = {
			providers: {
				deepseek: {
					source: "template",
					templateId: "deepseek",
					apiKey: "sk-test",
					models: [{ id: "deepseek-chat" }, { id: "deepseek-reasoner" }],
				},
			},
		};
		const { result } = renderHook(() => usePresetProvidersSectionModel({ config, saveConfig }));
		await waitFor(() => expect(result.current.rows.some((row) => row.id === "deepseek")).toBe(true));
		const row = result.current.rows.find((item) => item.id === "deepseek");
		if (!row) throw new Error("missing deepseek row");

		// 还没测过就一键启用：给提示而不是静默。
		await act(async () => {
			await result.current.onEnableAvailableModels(row);
		});
		expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ message: "enableAvailableNoResults" }));

		await act(async () => {
			await result.current.onBatchTestModels(row, ["deepseek-chat", "deepseek-reasoner"]);
		});
		expect(showToast).toHaveBeenCalledWith(
			expect.objectContaining({ variant: "warning", message: "batchTestSummary" }),
		);
		// 模型行是人话，原文只进 detail。
		expect(result.current.modelTestStates["deepseek/deepseek-reasoner"]).toMatchObject({
			status: "fail",
			message: "modelTestErrorRateLimited",
			detail: "HTTP 429: slow down",
		});

		// 落盘失败：toast 明说未生效。
		saveConfig.mockRejectedValueOnce(new Error("disk full"));
		await act(async () => {
			await result.current.onEnableAvailableModels(row);
		});
		expect(showToast).toHaveBeenCalledWith(
			expect.objectContaining({ variant: "error", message: expect.stringContaining("modelsSaveFailed") }),
		);
	});
});
