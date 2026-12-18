import { describe, expect, it } from "vitest";
import {
	arrangeModelRows,
	firstAvailableModelKey,
	latencyTier,
	modelFamily,
	pruneDisabledSelection,
	resolveDefaultModelStatus,
} from "./model-list-ux";

describe("latencyTier", () => {
	it("按 1.5s/3s 分档", () => {
		expect(latencyTier(800)).toBe("fast");
		expect(latencyTier(1499)).toBe("fast");
		expect(latencyTier(1500)).toBe("medium");
		expect(latencyTier(2999)).toBe("medium");
		expect(latencyTier(3000)).toBe("slow");
	});
});

describe("modelFamily / arrangeModelRows", () => {
	it("识别 Claude 系列与通用系列，未知进 other", () => {
		expect(modelFamily("claude-fable-5.1")).toBe("fable");
		expect(modelFamily("claude-haiku-4-5")).toBe("haiku");
		expect(modelFamily("gpt-5")).toBe("gpt");
		expect(modelFamily("some-random-model")).toBe("other");
	});

	it("分组排序、折叠禁用、只看已启用、按延迟排序", () => {
		const rows = [
			{ id: "claude-haiku-4-5" },
			{ id: "claude-fable-5" },
			{ id: "claude-fable-5.1" },
			{ id: "claude-haiku-4-5-20251001", disabled: true },
			{ id: "mystery" },
		];
		const arranged = arrangeModelRows(rows, {
			onlyEnabled: false,
			collapseDisabled: true,
			sortByLatency: true,
			latencyById: { "claude-fable-5": 2900, "claude-fable-5.1": 1800 },
		});
		expect(arranged.map((entry) => entry.row.id)).toEqual([
			"claude-fable-5.1",
			"claude-fable-5",
			"claude-haiku-4-5",
			"mystery",
		]);
		expect(arranged[0]?.family).toBe("fable");
		const onlyEnabled = arrangeModelRows(rows, {
			onlyEnabled: true,
			collapseDisabled: false,
			sortByLatency: false,
			latencyById: {},
		});
		expect(onlyEnabled.some((entry) => entry.row.disabled)).toBe(false);
	});
});

describe("pruneDisabledSelection", () => {
	it("禁用模型自动取消勾选", () => {
		const rows = [{ id: "a" }, { id: "b", disabled: true }];
		expect([...pruneDisabledSelection(new Set(["a", "b"]), rows)]).toEqual(["a"]);
		const untouched = new Set(["a"]);
		expect(pruneDisabledSelection(untouched, rows)).toBe(untouched);
	});
});

const config = {
	defaultModel: "aicentos-claude/claude-fable-5.1",
	providers: {
		"aicentos-claude": {
			displayName: "Aicentos Claude",
			models: [{ id: "claude-fable-5.1" }, { id: "claude-haiku-4-5", disabled: true }],
		},
		other: { displayName: "Other", disabled: true, models: [{ id: "x" }] },
	},
};

describe("resolveDefaultModelStatus / firstAvailableModelKey", () => {
	it("可用时给出服务商名", () => {
		expect(resolveDefaultModelStatus(config)).toMatchObject({
			kind: "ok",
			providerName: "Aicentos Claude",
			modelId: "claude-fable-5.1",
		});
	});
	it("模型禁用、服务商停用、缺失分别报原因", () => {
		expect(resolveDefaultModelStatus({ ...config, defaultModel: "aicentos-claude/claude-haiku-4-5" })).toMatchObject({
			kind: "unavailable",
			reason: "model-disabled",
		});
		expect(resolveDefaultModelStatus({ ...config, defaultModel: "other/x" })).toMatchObject({
			kind: "unavailable",
			reason: "provider-disabled",
		});
		expect(resolveDefaultModelStatus({ ...config, defaultModel: "gone/y" })).toMatchObject({
			kind: "unavailable",
			reason: "missing",
		});
		expect(resolveDefaultModelStatus({ providers: {} })).toEqual({ kind: "unset" });
	});
	it("非对话模型按类型分组排在对话系列之后", () => {
		const rows = [
			{ id: "text-embedding-3-small", kind: "embedding" as const },
			{ id: "gpt-image-1", kind: "image" as const },
			{ id: "claude-sonnet-4-5" },
			{ id: "sora-2", kind: "video" as const },
		];
		const arranged = arrangeModelRows(rows, {
			onlyEnabled: false,
			collapseDisabled: false,
			sortByLatency: false,
			latencyById: {},
		});
		expect(arranged.map((entry) => [entry.row.id, entry.kind])).toEqual([
			["claude-sonnet-4-5", "chat"],
			["gpt-image-1", "image"],
			["sora-2", "video"],
			["text-embedding-3-small", "embedding"],
		]);
	});

	it("默认模型是非对话模型时报 model-non-chat，一键切换跳过非对话模型", () => {
		const withImage = {
			defaultModel: "aicentos/gpt-image-1",
			providers: {
				aicentos: { models: [{ id: "gpt-image-1", kind: "image" as const }, { id: "gpt-5.1" }] },
			},
		};
		expect(resolveDefaultModelStatus(withImage)).toMatchObject({
			kind: "unavailable",
			reason: "model-non-chat",
		});
		expect(firstAvailableModelKey(withImage)).toBe("aicentos/gpt-5.1");
	});

	it("一键切换跳过停用服务商与禁用模型", () => {
		expect(firstAvailableModelKey(config)).toBe("aicentos-claude/claude-fable-5.1");
		expect(firstAvailableModelKey({ providers: {} })).toBeNull();
	});
});
