import { describe, expect, it } from "vitest";
import { agent, centfoxModel, connect } from "../src/index.js";

const gateway = {
	url: "http://127.0.0.1:3425",
	v1: "http://127.0.0.1:3425/v1",
	key: "mk-centfox",
};

describe("Centfox model connection", () => {
	it("writes into Centfox's models.json as a switch, without a model key", () => {
		expect(agent.id).toBe("centfox");
		expect(agent.name).toBe("Centfox");
		expect(agent.ua).toEqual(["centfox"]);
		expect(agent.dir).toBe("~/.centfox/agent");
		expect(agent.config).toBe("~/.centfox/agent/models.json");
		expect(agent.format).toBe("json");
		expect(agent).not.toHaveProperty("model");
	});

	it("declares Agents-page details the Magpie host reads (website/description/descriptions)", () => {
		expect(agent.website).toBe("https://github.com/aicentos/centfox");
		expect(agent.description).toContain("Centfox Desktop");
		expect(agent.descriptions.zh).toContain("Centfox");
		expect(agent.descriptions.en).toBe(agent.description);
	});

	it("declares Centfox's Library paths as the host actually lays them out", () => {
		expect(agent.library).toEqual({
			instructions: "~/.centfox/agent/AGENTS.md",
			mcp: "~/.centfox/agent/mcp.json",
			mcpFormat: "claude",
			// User-level Skills install under ~/.centfox/skills, not the agent directory.
			skills: "~/.centfox/skills",
		});
	});

	it("writes the whole Magpie provider, marked as owned by Magpie", () => {
		const result = connect({ gateway, models: [{ id: "codex/gpt-6.1-sol", name: "GPT 6.1 Sol" }] });

		expect(Object.keys(result)).toEqual(["providers.magpie"]);
		expect(result["providers.magpie"]).toMatchObject({
			source: "magpie",
			displayName: "Magpie",
			icon: "magpie",
			baseUrl: "http://127.0.0.1:3425/v1",
			apiKey: "mk-centfox",
			api: "openai-completions",
			headers: { "User-Agent": "Centfox" },
			models: [{ id: "codex/gpt-6.1-sol", name: "GPT 6.1 Sol", input: ["text"], reasoning: false }],
		});
	});

	it("maps efforts, images, limits and per-token prices to Centfox's model fields", () => {
		expect(
			centfoxModel({
				id: "claude/claude-opus-5-5",
				context: 200000,
				output: 400000,
				images: true,
				efforts: ["none", "off", "low", "high", "max"],
				pricing: { prompt: "0.000005", completion: "0.000025", input_cache_read: "0.0000005" },
			}),
		).toEqual({
			id: "claude/claude-opus-5-5",
			name: "claude/claude-opus-5-5",
			input: ["text", "image"],
			reasoning: true,
			reasoningLevels: ["low", "high", "max"],
			contextWindow: 200000,
			maxTokens: 200000,
			cost: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 0 },
		});
	});

	it("leaves unknown limits and prices to Centfox's defaults", () => {
		expect(centfoxModel({ id: "deepseek/deepseek-v4", efforts: ["none", "off"] })).toEqual({
			id: "deepseek/deepseek-v4",
			name: "deepseek/deepseek-v4",
			input: ["text"],
			reasoning: false,
		});
	});

	it("offers routing groups as models, without duplicating ids already listed", () => {
		const result = connect({
			gateway,
			models: [{ id: "auto/auto" }],
			decisionModels: [
				{ id: "auto/auto", group: true },
				{ id: "auto/glm-5.4", name: "GLM 5.4 group", group: true },
				{ id: "auto/glm-5.4", name: "GLM 5.4 group again", group: true },
				{ id: "deepseek/deepseek-v4", name: "Decision model" },
			],
		});
		expect(result["providers.magpie"].models.map((model) => model.id)).toEqual(["auto/auto", "auto/glm-5.4"]);
	});

	it("survives the call Magpie makes while loading the plugin, which has no model list", () => {
		expect(() => connect({ gateway })).not.toThrow();
		expect(connect({ gateway })["providers.magpie"].models).toEqual([]);
		expect(() => connect()).not.toThrow();
		expect(connect()["providers.magpie"].baseUrl).toBeUndefined();
		expect(connect()["providers.magpie"].apiKey).toBeUndefined();
	});
});
