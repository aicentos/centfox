import { describe, expect, it } from "vitest";
import {
	buildProviderConfigExport,
	parseProviderConfigExport,
	planProviderImport,
	type TransferProviderConfig,
} from "./provider-config-transfer";

const providers: Record<string, TransferProviderConfig> = {
	"aicentos-claude": {
		displayName: "Aicentos Claude",
		baseUrl: "https://aicentos.com",
		api: "anthropic-messages",
		apiKey: "sk-real-secret",
		source: "template",
		templateId: "aicentos-claude",
		icon: "aicentos",
		models: [{ id: "claude-sonnet-5" }, { id: "claude-haiku-4-5", disabled: true }],
	},
	relay: {
		displayName: "My Relay",
		baseUrl: "https://relay.example.com/v1",
		api: "openai-completions",
		apiKey: "sk-relay-secret",
		headers: { Authorization: "Bearer header-secret", "X-Custom": "keep-me" },
		disabled: true,
		models: [{ id: "gpt-5" }],
	},
	other: { displayName: "Other", api: "openai-completions" },
};

describe("buildProviderConfigExport", () => {
	it("只导出勾选条目，带格式与版本字段", () => {
		const file = buildProviderConfigExport(providers, ["relay"], {
			includeApiKeys: false,
			exportedAt: "2026-12-15T00:00:00.000Z",
		});
		expect(file.format).toBe("centfox-provider-config");
		expect(file.version).toBe(1);
		expect(file.includesApiKeys).toBe(false);
		expect(file.providers.map((entry) => entry.id)).toEqual(["relay"]);
	});

	it("默认不含 Key：剔除 apiKey 与疑似密钥 headers，保留骨架与启停", () => {
		const file = buildProviderConfigExport(providers, ["aicentos-claude", "relay"], {
			includeApiKeys: false,
			exportedAt: "2026-12-15T00:00:00.000Z",
		});
		const text = JSON.stringify(file);
		expect(text).not.toContain("sk-real-secret");
		expect(text).not.toContain("sk-relay-secret");
		expect(text).not.toContain("header-secret");
		const relay = file.providers.find((entry) => entry.id === "relay");
		expect(relay?.config.headers).toEqual({ "X-Custom": "keep-me" });
		expect(relay?.config.disabled).toBe(true);
		const claude = file.providers.find((entry) => entry.id === "aicentos-claude");
		expect(claude?.config.baseUrl).toBe("https://aicentos.com");
		expect(claude?.config.models).toHaveLength(2);
		expect(claude?.config.models?.[1]?.disabled).toBe(true);
	});

	it("显式包含 Key 时写入真实密钥，脱敏占位符仍不写", () => {
		const file = buildProviderConfigExport(
			{ ...providers, masked: { displayName: "Masked", apiKey: "***" } },
			["relay", "masked"],
			{ includeApiKeys: true, exportedAt: "2026-12-15T00:00:00.000Z" },
		);
		expect(file.includesApiKeys).toBe(true);
		expect(file.providers[0]?.config.apiKey).toBe("sk-relay-secret");
		expect(file.providers[0]?.config.headers?.Authorization).toBe("Bearer header-secret");
		expect(file.providers[1]?.config.apiKey).toBeUndefined();
	});

	it("不存在的勾选 id 跳过", () => {
		const file = buildProviderConfigExport(providers, ["nope"], {
			includeApiKeys: false,
			exportedAt: "2026-12-15T00:00:00.000Z",
		});
		expect(file.providers).toEqual([]);
	});
});

describe("parseProviderConfigExport", () => {
	it("往返解析自己导出的文件", () => {
		const file = buildProviderConfigExport(providers, ["relay"], {
			includeApiKeys: true,
			exportedAt: "2026-12-15T00:00:00.000Z",
		});
		const result = parseProviderConfigExport(JSON.stringify(file));
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.file.includesApiKeys).toBe(true);
			expect(result.file.providers[0]?.config.apiKey).toBe("sk-relay-secret");
		}
	});

	it("畸形文件逐类报错", () => {
		expect(parseProviderConfigExport("not json {")).toEqual({ ok: false, code: "not-json" });
		expect(parseProviderConfigExport("[1,2]")).toEqual({ ok: false, code: "not-object" });
		expect(parseProviderConfigExport(JSON.stringify({ format: "other", version: 1, providers: [] }))).toEqual({
			ok: false,
			code: "wrong-format",
		});
		expect(
			parseProviderConfigExport(
				JSON.stringify({ format: "centfox-provider-config", version: 99, providers: [{ id: "a", config: {} }] }),
			),
		).toEqual({ ok: false, code: "unsupported-version", detail: "99" });
		expect(
			parseProviderConfigExport(JSON.stringify({ format: "centfox-provider-config", version: 1, providers: [] })),
		).toEqual({ ok: false, code: "no-providers" });
		expect(
			parseProviderConfigExport(
				JSON.stringify({
					format: "centfox-provider-config",
					version: 1,
					providers: [{ id: "a", config: { models: [{ name: "no-id" }] } }],
				}),
			),
		).toEqual({ ok: false, code: "invalid-entry", detail: "a" });
		expect(
			parseProviderConfigExport(
				JSON.stringify({
					format: "centfox-provider-config",
					version: 1,
					providers: [
						{ id: "a", config: {} },
						{ id: "a", config: {} },
					],
				}),
			),
		).toEqual({ ok: false, code: "invalid-entry", detail: "a" });
	});
});

describe("planProviderImport", () => {
	const entries = [
		{ id: "relay", config: { displayName: "My Relay", baseUrl: "https://relay.example.com/v1" } },
		{ id: "fresh", config: { displayName: "Fresh", baseUrl: "https://fresh.example.com" } },
	];

	it("无冲突时原样新增，只导入勾选条目", () => {
		const plan = planProviderImport({}, entries, ["fresh"], { importedNameSuffix: "（导入）" });
		expect(plan).toHaveLength(1);
		expect(plan[0]).toMatchObject({ sourceId: "fresh", id: "fresh", displayName: "Fresh", renamed: false });
	});

	it("同 id 冲突新增不覆盖：id 加后缀、名称可辨识", () => {
		const existing = { relay: { displayName: "My Relay", apiKey: "sk-existing" } };
		const plan = planProviderImport(existing, entries, ["relay"], { importedNameSuffix: "（导入）" });
		expect(plan[0]).toMatchObject({ id: "relay-imported", displayName: "My Relay（导入）", renamed: true });
		expect(existing.relay.apiKey).toBe("sk-existing");
	});

	it("同名不同 id 也新增；后缀再冲突时继续编号", () => {
		const existing = {
			"relay-imported": { displayName: "My Relay（导入）" },
			other: { displayName: "My Relay" },
		};
		const plan = planProviderImport(existing, entries, ["relay"], { importedNameSuffix: "（导入）" });
		expect(plan[0]?.id).toBe("relay-imported-2");
		expect(plan[0]?.displayName).toBe("My Relay（导入） 2");
	});

	it("文件内多条互撞时后一条改名；脱敏占位 Key 与 magpie 标记不落盘", () => {
		const dup = [
			{ id: "a", config: { displayName: "A", apiKey: "***", source: "magpie" as const } },
			{ id: "b", config: { displayName: "A" } },
		];
		const plan = planProviderImport({}, dup, ["a", "b"], { importedNameSuffix: " (imported)" });
		expect(plan[0]?.config.apiKey).toBeUndefined();
		expect(plan[0]?.config.source).toBeUndefined();
		expect(plan[1]).toMatchObject({ id: "b-imported", displayName: "A (imported)", renamed: true });
	});
});
