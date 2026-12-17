import { describe, expect, it } from "vitest";
import { getPresetProvider, PRESET_PROVIDERS, presetCatalogId } from "./catalog";

describe("本机代理预设", () => {
	it("指向回环地址的普通本地网关预设：手动启用，不再预填密钥", () => {
		const magpie = getPresetProvider("magpie");
		expect(magpie).toMatchObject({
			id: "magpie",
			icon: "magpie",
			api: "openai-completions",
			baseUrl: "http://127.0.0.1:3425/v1",
			fetcher: "openai-compatible",
		});
		expect(magpie).not.toHaveProperty("defaultApiKey");
		expect(magpie).not.toHaveProperty("managedBy");
		expect(magpie?.isChatModel("gpt-5")).toBe(true);
		expect(magpie?.isChatModel("text-embedding-3")).toBe(false);
	});

	it("只有一个本机代理：回环地址上的预设不允许再出现第二个", () => {
		const loopback = PRESET_PROVIDERS.filter((provider) => provider.baseUrl.startsWith("http://127.0.0.1"));
		expect(loopback.map((provider) => provider.id)).toEqual(["magpie"]);
	});
});

describe("Kimi 国际站与国内站", () => {
	it("拆成两个预设、各连各的站点，但都取 models.dev 里同一份目录", () => {
		const global = getPresetProvider("kimi");
		const china = getPresetProvider("kimi-cn");
		if (!global || !china) throw new Error("missing kimi presets");
		expect(global.baseUrl).toBe("https://api.moonshot.ai/v1");
		expect(china.baseUrl).toBe("https://api.moonshot.cn/v1");
		expect(presetCatalogId(china)).toBe("kimi");
		expect(presetCatalogId(global)).toBe("kimi");
	});
});

describe("Aicentos 预置（Centfox 默认服务商）", () => {
	it("排在预置列表最前面，Claude 格式 baseUrl 不带 /v1", () => {
		expect(PRESET_PROVIDERS[0]?.id).toBe("aicentos-claude");
		expect(PRESET_PROVIDERS[1]?.id).toBe("aicentos");
		const claude = getPresetProvider("aicentos-claude");
		expect(claude).toMatchObject({
			displayName: "Aicentos Claude",
			icon: "aicentos",
			api: "anthropic-messages",
			baseUrl: "https://aicentos.com",
			fetcher: "anthropic",
		});
		expect(claude?.isChatModel("claude-sonnet-4-5")).toBe(true);
		expect(claude?.isChatModel("gpt-5")).toBe(false);
	});

	it("OpenAI 格式 baseUrl 带 /v1，过滤非对话模型", () => {
		const openai = getPresetProvider("aicentos");
		expect(openai).toMatchObject({
			displayName: "Aicentos",
			icon: "aicentos",
			api: "openai-completions",
			baseUrl: "https://aicentos.com/v1",
			fetcher: "openai-compatible",
		});
		expect(openai?.isChatModel("gpt-5")).toBe(true);
		expect(openai?.isChatModel("text-embedding-3-small")).toBe(false);
	});
});
