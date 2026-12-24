import type { ModelsConfigData } from "@preload/api.js";
import { describe, expect, it } from "vitest";
import {
	AICENTOS_TOKEN_URL,
	collectImportOutcome,
	importedDisplayName,
	isAicentosOrigin,
	maskKey,
	mergeImportedProviders,
	type PresetImportAttempt,
	parseImportRequest,
	presetFailureErrorKey,
	presetFailureTechnicalDetail,
	redactTechnicalDetail,
	selectPresetIds,
	uniqueProviderId,
} from "./import-protocol";

describe("AICENTOS_TOKEN_URL", () => {
	it("内嵌令牌页指向 console/token 第一页", () => {
		expect(AICENTOS_TOKEN_URL).toBe("https://aicentos.com/console/token?p=1&page_size=20");
	});
});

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

describe("mergeImportedProviders（新增模式）", () => {
	it("已有配置时导入新增条目，旧条目原样保留", () => {
		const config: ModelsConfigData = {
			defaultModel: "aicentos/gpt-5",
			providers: {
				aicentos: { source: "template", templateId: "aicentos", apiKey: "***", displayName: "Aicentos" },
				"aicentos-claude": { source: "template", templateId: "aicentos-claude", apiKey: "***" },
				deepseek: { apiKey: "***" },
			},
		};
		const { config: merged, created } = mergeImportedProviders(
			config,
			"sk-newkey123456",
			[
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
			],
			{ name: "enterprise-codex-fishxcode", tokenId: 42 },
		);
		// 旧条目不变，新条目 id 唯一化、displayName 带备注名。
		expect(merged.providers.aicentos).toEqual(config.providers.aicentos);
		expect(merged.providers["aicentos-claude"]).toEqual(config.providers["aicentos-claude"]);
		expect(merged.providers.deepseek).toEqual({ apiKey: "***" });
		expect(created).toEqual([
			{ id: "aicentos-claude-42", displayName: "Aicentos Claude · enterprise-codex-fishxcode" },
			{ id: "aicentos-42", displayName: "Aicentos · enterprise-codex-fishxcode" },
		]);
		expect(merged.providers["aicentos-42"]).toMatchObject({
			source: "template",
			templateId: "aicentos",
			apiKey: "sk-newkey123456",
			baseUrl: "https://aicentos.com/v1",
			models: [{ id: "gpt-5" }],
		});
		expect(merged.providers["aicentos-claude-42"]).toMatchObject({
			templateId: "aicentos-claude",
			baseUrl: "https://aicentos.com",
		});
		// 纯函数：原配置不被改动。
		expect(Object.keys(config.providers)).toHaveLength(3);
	});

	it("同一 token 重复导入再新增一份，id 追加序号", () => {
		const entry = {
			id: "aicentos" as const,
			displayName: "Aicentos",
			icon: "aicentos",
			api: "openai-completions",
			baseUrl: "https://aicentos.com/v1",
			models: [{ id: "gpt-5" }],
		};
		const first = mergeImportedProviders(configWith({}), "sk-key12345678", [entry], { name: "主力", tokenId: 7 });
		const second = mergeImportedProviders(first.config, "sk-key12345678", [entry], { name: "主力", tokenId: 7 });
		expect(first.created[0].id).toBe("aicentos-7");
		expect(second.created[0].id).toBe("aicentos-7-2");
		expect(Object.keys(second.config.providers)).toEqual(["aicentos-7", "aicentos-7-2"]);
	});
});

describe("selectPresetIds / uniqueProviderId / importedDisplayName", () => {
	it("协议选择决定导入哪些预置", () => {
		expect(selectPresetIds({ claude: true, openai: true })).toEqual(["aicentos-claude", "aicentos"]);
		expect(selectPresetIds({ claude: false, openai: true })).toEqual(["aicentos"]);
		expect(selectPresetIds({ claude: true, openai: false })).toEqual(["aicentos-claude"]);
		expect(selectPresetIds({ claude: false, openai: false })).toEqual([]);
	});

	it("只选 OpenAI 时只建 OpenAI 条目", () => {
		const ids = selectPresetIds({ claude: false, openai: true });
		const outcome = collectImportOutcome(ids.map((id) => attempt(id, "Aicentos", { models: [{ id: "gpt-5" }] })));
		const { config, created } = mergeImportedProviders(configWith({}), "sk-key12345678", outcome.entries, {
			name: "codex",
			tokenId: 9,
		});
		expect(created).toEqual([{ id: "aicentos-9", displayName: "Aicentos · codex" }]);
		expect(Object.keys(config.providers)).toEqual(["aicentos-9"]);
	});

	it("id 与显示名规则", () => {
		expect(uniqueProviderId({}, "aicentos", 3)).toBe("aicentos-3");
		expect(uniqueProviderId({ "aicentos-3": {}, "aicentos-3-2": {} }, "aicentos", 3)).toBe("aicentos-3-3");
		expect(importedDisplayName("Aicentos", "主力", 3)).toBe("Aicentos · 主力");
		expect(importedDisplayName("Aicentos", "  ", 3)).toBe("Aicentos · #3");
	});
});

function attempt(
	id: PresetImportAttempt["id"],
	displayName: string,
	fetched: PresetImportAttempt["fetched"],
): PresetImportAttempt {
	return {
		id,
		displayName,
		icon: "aicentos",
		api: id === "aicentos-claude" ? "anthropic-messages" : "openai-completions",
		baseUrl: id === "aicentos-claude" ? "https://aicentos.com" : "https://aicentos.com/v1",
		fetched,
	};
}

describe("collectImportOutcome", () => {
	it("Claude 失败、OpenAI 成功时只保存 OpenAI（codex 分组 key）", () => {
		const outcome = collectImportOutcome([
			attempt("aicentos-claude", "Aicentos Claude", {
				models: [],
				error: { code: "http-status", params: { host: "aicentos.com", status: 403 } },
			}),
			attempt("aicentos", "Aicentos", { models: [{ id: "gpt-5" }, { id: "gpt-5-mini" }] }),
		]);
		expect(outcome.entries).toHaveLength(1);
		expect(outcome.entries[0]).toMatchObject({ id: "aicentos", models: [{ id: "gpt-5" }, { id: "gpt-5-mini" }] });
		expect(outcome.failures).toEqual([
			{
				id: "aicentos-claude",
				displayName: "Aicentos Claude",
				error: { code: "http-status", params: { host: "aicentos.com", status: 403 } },
			},
		]);
		// 合并后只落 OpenAI 一条，不写 Claude。
		const { config: merged } = mergeImportedProviders(configWith({}), "sk-codexkey123456", outcome.entries, {
			name: "enterprise-codex-fishxcode",
			tokenId: 42,
		});
		expect(Object.keys(merged.providers)).toEqual(["aicentos-42"]);
	});

	it("双成功时两个都保存、无失败", () => {
		const outcome = collectImportOutcome([
			attempt("aicentos-claude", "Aicentos Claude", { models: [{ id: "claude-sonnet-5" }] }),
			attempt("aicentos", "Aicentos", { models: [{ id: "gpt-5" }] }),
		]);
		expect(outcome.entries.map((entry) => entry.id)).toEqual(["aicentos-claude", "aicentos"]);
		expect(outcome.failures).toEqual([]);
	});

	it("双失败（含空模型）时不保存任何条目，失败原因齐全", () => {
		const outcome = collectImportOutcome([
			attempt("aicentos-claude", "Aicentos Claude", { models: [], error: { code: "empty-models" } }),
			attempt("aicentos", "Aicentos", { models: [] }),
		]);
		expect(outcome.entries).toEqual([]);
		expect(outcome.failures.map((failure) => failure.id)).toEqual(["aicentos-claude", "aicentos"]);
		expect(outcome.failures[0].error).toEqual({ code: "empty-models" });
		expect(outcome.failures[1].error).toBeUndefined();
	});
});

describe("presetFailureErrorKey", () => {
	const failure = (error?: PresetImportAttempt["fetched"]["error"]) => ({
		id: "aicentos" as const,
		displayName: "Aicentos",
		...(error ? { error } : {}),
	});
	it("按错误码与状态码分流到人话 key", () => {
		expect(presetFailureErrorKey(failure({ code: "invalid-key", params: { status: 401 } }))).toBe(
			"import.error.invalidKey",
		);
		expect(presetFailureErrorKey(failure({ code: "http-status", params: { status: 403 } }))).toBe(
			"import.error.invalidKey",
		);
		expect(presetFailureErrorKey(failure({ code: "http-status", params: { status: 429 } }))).toBe(
			"import.error.rateLimited",
		);
		expect(presetFailureErrorKey(failure({ code: "http-status", params: { status: 502 } }))).toBe(
			"import.error.serverError",
		);
		expect(presetFailureErrorKey(failure({ code: "http-status", params: { status: 400 } }))).toBe(
			"import.error.httpStatus",
		);
		expect(presetFailureErrorKey(failure({ code: "timeout" }))).toBe("import.error.timeout");
		expect(presetFailureErrorKey(failure({ code: "network", detail: "TypeError: fetch failed" }))).toBe(
			"import.error.network",
		);
		expect(presetFailureErrorKey(failure())).toBe("import.error.emptyModels");
	});

	it("技术细节保留错误码且脱敏", () => {
		expect(
			presetFailureTechnicalDetail({
				id: "aicentos-claude",
				displayName: "Aicentos Claude",
				error: { code: "http-status", params: { status: 403 }, detail: "Forbidden sk-abcdefgh1234" },
			}),
		).toBe("Aicentos Claude: http-status 403 Forbidden sk-****");
		expect(redactTechnicalDetail("x".repeat(300))).toHaveLength(200);
	});
});
