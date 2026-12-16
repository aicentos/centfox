import type { ModelsConfigData } from "@preload/api";
import { describe, expect, it } from "vitest";
import { hasImportedAicentosKey, listSelectableModels, pickRecommendedModel } from "./onboarding-models";

const config: ModelsConfigData = {
	providers: {
		"aicentos-claude-7": {
			displayName: "Aicentos Claude",
			templateId: "aicentos-claude",
			models: [
				{ id: "claude-haiku-4-5", name: "Claude Haiku" },
				{ id: "claude-sonnet-4-5" },
				{ id: "disabled-model", disabled: true },
			],
		},
		custom: {
			models: [{ id: "gpt-x" }],
		},
		off: {
			disabled: true,
			models: [{ id: "never" }],
		},
	},
};

describe("onboarding-models", () => {
	it("展开启用模型并标记 Aicentos 来源，停用项不进候选", () => {
		const models = listSelectableModels(config);
		expect(models.map((m) => m.value)).toEqual([
			"aicentos-claude-7/claude-haiku-4-5",
			"aicentos-claude-7/claude-sonnet-4-5",
			"custom/gpt-x",
		]);
		expect(models[0].fromAicentos).toBe(true);
		expect(models[2].fromAicentos).toBe(false);
	});

	it("导入判定与推荐默认模型优先 Aicentos Sonnet", () => {
		expect(hasImportedAicentosKey(config)).toBe(true);
		expect(hasImportedAicentosKey({ providers: {} })).toBe(false);
		expect(hasImportedAicentosKey(null)).toBe(false);
		expect(pickRecommendedModel(listSelectableModels(config))?.value).toBe("aicentos-claude-7/claude-sonnet-4-5");
		expect(pickRecommendedModel([])).toBeNull();
	});
});
