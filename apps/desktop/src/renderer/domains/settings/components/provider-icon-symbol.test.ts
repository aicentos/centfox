import { describe, expect, it } from "vitest";
import { isAicentosProvider, resolveProviderIconSymbol } from "./provider-icon-symbol";

describe("isAicentosProvider", () => {
	it("预置 id 本身命中", () => {
		expect(isAicentosProvider({ id: "aicentos" })).toBe(true);
		expect(isAicentosProvider({ id: "aicentos-claude" })).toBe(true);
	});

	it("导入新增条目靠 templateId 命中（id 带后缀）", () => {
		expect(isAicentosProvider({ id: "aicentos-claude-42", templateId: "aicentos-claude" })).toBe(true);
		expect(isAicentosProvider({ id: "aicentos-7", templateId: "aicentos" })).toBe(true);
	});

	it("其他服务商不命中", () => {
		expect(isAicentosProvider({ id: "deepseek" })).toBe(false);
		expect(isAicentosProvider({ id: "deepseek-2", templateId: "deepseek" })).toBe(false);
		expect(isAicentosProvider({ id: "my-relay" })).toBe(false);
	});
});

describe("resolveProviderIconSymbol", () => {
	it("Aicentos 条目一律用品牌图标，覆盖残留的通用 symbol / 空值", () => {
		expect(resolveProviderIconSymbol({ id: "aicentos-claude", icon: "heart" })).toBe("aicentos");
		expect(resolveProviderIconSymbol({ id: "aicentos-3", templateId: "aicentos" })).toBe("aicentos");
		expect(resolveProviderIconSymbol({ id: "aicentos", icon: undefined })).toBe("aicentos");
	});

	it("其他服务商保持自身 symbol", () => {
		expect(resolveProviderIconSymbol({ id: "claude", icon: "claude" })).toBe("claude");
		expect(resolveProviderIconSymbol({ id: "custom", icon: undefined })).toBeUndefined();
	});
});
