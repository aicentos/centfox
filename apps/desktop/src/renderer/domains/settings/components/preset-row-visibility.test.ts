import { describe, expect, it } from "vitest";
import { partitionPresetRows, type PresetRowVisibilityInput } from "./preset-row-visibility";

function row(id: string, templateId: string | undefined, adopted: boolean): PresetRowVisibilityInput {
	return { id, templateId, adopted };
}

const placeholders = [row("aicentos-claude", "aicentos-claude", false), row("aicentos", "aicentos", false)];

describe("partitionPresetRows", () => {
	it("无导入时 Aicentos 占位正常展示引导配置", () => {
		const { alwaysVisible, foldable, supersededPlaceholderIds } = partitionPresetRows([
			...placeholders,
			row("deepseek", "deepseek", false),
		]);
		expect(alwaysVisible.map((r) => r.id)).toEqual(["aicentos-claude", "aicentos"]);
		expect(foldable.map((r) => r.id)).toEqual(["deepseek"]);
		expect(supersededPlaceholderIds.size).toBe(0);
	});

	it("已有导入条目时占位折叠进更多服务商，导入条目正常展示", () => {
		const { alwaysVisible, foldable, supersededPlaceholderIds } = partitionPresetRows([
			...placeholders,
			row("aicentos-claude-42", "aicentos-claude", true),
			row("aicentos-7", "aicentos", true),
		]);
		expect(alwaysVisible.map((r) => r.id)).toEqual(["aicentos-claude-42", "aicentos-7"]);
		expect(foldable.map((r) => r.id)).toEqual(["aicentos-claude", "aicentos"]);
		expect([...supersededPlaceholderIds].sort()).toEqual(["aicentos", "aicentos-claude"]);
	});

	it("只有一个预置有导入时，另一个占位仍展示", () => {
		const { alwaysVisible, foldable } = partitionPresetRows([
			...placeholders,
			row("aicentos-7", "aicentos", true),
		]);
		expect(alwaysVisible.map((r) => r.id)).toEqual(["aicentos-claude", "aicentos-7"]);
		expect(foldable.map((r) => r.id)).toEqual(["aicentos"]);
	});

	it("预置本身已配置（手动填 Key）时始终展示，即使另有导入条目", () => {
		const { alwaysVisible, foldable, supersededPlaceholderIds } = partitionPresetRows([
			row("aicentos-claude", "aicentos-claude", true),
			row("aicentos", "aicentos", false),
			row("aicentos-claude-42", "aicentos-claude", true),
		]);
		expect(alwaysVisible.map((r) => r.id)).toEqual(["aicentos-claude", "aicentos", "aicentos-claude-42"]);
		expect(foldable).toEqual([]);
		expect(supersededPlaceholderIds.size).toBe(0);
	});

	it("非 Aicentos 预置与导入条目维持折叠口径", () => {
		const { alwaysVisible, foldable } = partitionPresetRows([
			...placeholders,
			row("deepseek", "deepseek", true),
			row("deepseek-2", "deepseek", true),
		]);
		expect(alwaysVisible.map((r) => r.id)).toEqual(["aicentos-claude", "aicentos"]);
		expect(foldable.map((r) => r.id)).toEqual(["deepseek", "deepseek-2"]);
	});
});
