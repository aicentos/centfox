import type { ModelsConfigData } from "@preload/api.js";
import { describe, expect, it } from "vitest";
import { isAicentosOrigin, maskKey, mergeImportedProviders, parseImportRequest, planImport } from "./import-protocol";

describe("isAicentosOrigin", () => {
	it("只认 aicentos.com 一个 origin", () => {
		expect(isAicentosOrigin("https://aicentos.com/keys")).toBe(true);
		expect(isAicentosOrigin("https://aicentos.com")).toBe(true);
		expect(isAicentosOrigin("https://evil-aicentos.com/keys")).toBe(false);
		expect(isAicentosOrigin("https://aicentos.com.evil.example/keys")).toBe(false);
		expect(isAicentosOrigin("http://aicentos.com/keys")).toBe(false);
		expect(isAicentosOrigin("about:blank")).toBe(false);
		expect(isAicentosOrigin("not a url")).toBe(false);
	});
});

describe("parseImportRequest", () => {
	it("接受形状正确的导入请求", () => {
		expect(
			parseImportRequest({ type: "centfox:aicentos-import", key: "sk-abc123XYZ_-", name: "主力", tokenId: 7 }),
		).toEqual({ key: "sk-abc123XYZ_-", name: "主力", tokenId: 7 });
	});

	it("拒绝伪造或残缺的消息", () => {
		expect(parseImportRequest(null)).toBeNull();
		expect(parseImportRequest("sk-abc123XYZ")).toBeNull();
		expect(parseImportRequest({ type: "other", key: "sk-abc123XYZ", name: "", tokenId: 1 })).toBeNull();
		expect(
			parseImportRequest({ type: "centfox:aicentos-import", key: "not-a-key", name: "", tokenId: 1 }),
		).toBeNull();
		expect(parseImportRequest({ type: "centfox:aicentos-import", key: "sk-short", name: "", tokenId: 1 })).toBeNull();
		expect(
			parseImportRequest({ type: "centfox:aicentos-import", key: "sk-abc123XYZ", name: "", tokenId: 0 }),
		).toBeNull();
		expect(
			parseImportRequest({ type: "centfox:aicentos-import", key: "sk-abc123XYZ", name: "", tokenId: 1.5 }),
		).toBeNull();
	});

	it("备注名缺失时回退空串且超长截断", () => {
		expect(parseImportRequest({ type: "centfox:aicentos-import", key: "sk-abc123XYZ", tokenId: 1 })?.name).toBe("");
		const long = parseImportRequest({
			type: "centfox:aicentos-import",
			key: "sk-abc123XYZ",
			name: "x".repeat(300),
			tokenId: 1,
		});
		expect(long?.name).toHaveLength(100);
	});
});

describe("maskKey", () => {
	it("只露首尾", () => {
		expect(maskKey("sk-1234567890abcdef")).toBe("sk-123****cdef");
		expect(maskKey("sk-123")).toBe("sk-****");
	});
});

function configWith(providers: ModelsConfigData["providers"]): ModelsConfigData {
	return { providers };
}

describe("planImport", () => {
	it("都没配置时两个一起建", () => {
		expect(planImport(configWith({}))).toEqual({ kind: "create" });
	});

	it("只缺一个时只补缺的", () => {
		const config = configWith({ aicentos: { source: "template", apiKey: "***" } });
		expect(planImport(config)).toEqual({ kind: "complete", missing: ["aicentos-claude"] });
	});

	it("双预置都已配置时不重复建", () => {
		const config = configWith({
			aicentos: { source: "template", credentialRef: "ref-1" },
			"aicentos-claude": { source: "template", apiKey: "***" },
		});
		expect(planImport(config)).toEqual({ kind: "already-configured" });
	});

	it("有条目但没 key 不算已配置", () => {
		const config = configWith({ aicentos: { source: "template" }, "aicentos-claude": { source: "template" } });
		expect(planImport(config)).toEqual({ kind: "create" });
	});
});

describe("mergeImportedProviders", () => {
	it("写入双预置并保留用户手加的请求头与无关配置", () => {
		const config: ModelsConfigData = {
			defaultModel: "deepseek/deepseek-chat",
			providers: {
				deepseek: { apiKey: "***" },
				aicentos: { source: "template", apiKey: "***", headers: { "x-custom": "1" }, disabled: true },
			},
		};
		const merged = mergeImportedProviders(config, "sk-newkey123456", [
			{
				id: "aicentos-claude",
				displayName: "Aicentos Claude",
				icon: "aicentos",
				api: "anthropic-messages",
				baseUrl: "https://aicentos.com",
				models: [{ id: "claude-sonnet-5" }],
			},
			{
				id: "aicentos",
				displayName: "Aicentos",
				icon: "aicentos",
				api: "openai-completions",
				baseUrl: "https://aicentos.com/v1",
				models: [{ id: "gpt-5" }],
			},
		]);
		expect(merged.defaultModel).toBe("deepseek/deepseek-chat");
		expect(merged.providers.deepseek).toEqual({ apiKey: "***" });
		expect(merged.providers.aicentos).toMatchObject({
			source: "template",
			templateId: "aicentos",
			apiKey: "sk-newkey123456",
			baseUrl: "https://aicentos.com/v1",
			headers: { "x-custom": "1" },
			models: [{ id: "gpt-5" }],
		});
		expect(merged.providers.aicentos.disabled).toBeUndefined();
		expect(merged.providers["aicentos-claude"]).toMatchObject({
			templateId: "aicentos-claude",
			apiKey: "sk-newkey123456",
			baseUrl: "https://aicentos.com",
			models: [{ id: "claude-sonnet-5" }],
		});
		// 纯函数：原配置不被改动。
		expect(config.providers.aicentos.apiKey).toBe("***");
	});
});
