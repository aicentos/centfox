import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Api, type AssistantMessage, type AssistantMessageEvent, EventStream, type Model } from "@centfox/ai";
import type { CodingAgentRuntimeComposition } from "@centfox/coding-agent/composition";
import { createCodingAgentPluginMcpRuntime } from "@centfox/coding-agent/host-services";
import type { AgentPluginRuntimeConfig } from "@centfox/coding-agent/plugin-runtime";
import { CODING_AGENT_PLUGIN_CONFIGURATION_APPLY } from "@centfox/coding-agent/session-extensions";
import type {
	McpClientHandle,
	McpResourceReadResult,
	McpToolCallResult,
	RuntimeMcpClientFactory,
} from "@centfox/runtime-mcp";
import { EMPTY_MCP_CONFIG_SOURCE } from "@centfox/runtime-mcp";
import { createNodeMcpSupervisor } from "@centfox/runtime-node/mcp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCodingAgentRuntimeComposition } from "./fixtures/runtime-composition.js";

const INTEGRATION_TEST_TIMEOUT_MS = 30_000;

describe("Session-local Plugin MCP contract", { timeout: INTEGRATION_TEST_TIMEOUT_MS }, () => {
	const directories: string[] = [];
	const compositions: CodingAgentRuntimeComposition[] = [];

	afterEach(async () => {
		for (const composition of compositions.splice(0).reverse()) await composition.dispose();
		for (const directory of directories.splice(0).reverse()) {
			await rm(directory, { recursive: true, force: true });
		}
	}, INTEGRATION_TEST_TIMEOUT_MS);

	it("isolates two sessions and applies complete plugin replacement at the next model call", async () => {
		const conversationDir = await temporaryDirectory("runtime-plugin-mcp-");
		const clients = new FakeClientFactory();
		const modelMcpTools: string[][] = [];
		const systemPrompts: Array<string | undefined> = [];
		const composition = await createCodingAgentRuntimeComposition({
			conversationDir,
			modelRegistry: modelRegistry(),
			initialModel: MODEL,
			initialThinkingLevel: "off",
			enableSubagents: false,
			createPluginMcpRuntime: () => createTestPluginMcpRuntime(clients),
			streamFn: (_model, context) => {
				modelMcpTools.push(
					(context.tools ?? []).map(({ name }) => name).filter((name) => name.startsWith("mcp_plugin-")),
				);
				systemPrompts.push(context.systemPrompt);
				return new RecordedAssistantStream(assistantText("done"));
			},
		});
		compositions.push(composition);
		const first = await composition.createSession({
			sessionId: "first",
			agentMode: "coding",
			agentPlugins: pluginConfiguration("alpha"),
		});
		const second = await composition.createSession({
			sessionId: "second",
			agentMode: "work",
			agentPlugins: pluginConfiguration("beta"),
		});

		await first.prompt({ text: "first" });
		await second.prompt({ text: "second" });
		// Progressive disclosure is the default: plugin MCP tools sit in each
		// session's deferred index, not in the model tool list, and never leak
		// into the other session's index.
		expect(modelMcpTools).toEqual([[], []]);
		expect(systemPrompts[0]).toContain("mcp_plugin-alpha-docs_lookup");
		expect(systemPrompts[0]).not.toContain("mcp_plugin-beta-docs_lookup");
		expect(systemPrompts[1]).toContain("mcp_plugin-beta-docs_lookup");
		expect(systemPrompts[1]).not.toContain("mcp_plugin-alpha-docs_lookup");

		await first.invokeExtension(CODING_AGENT_PLUGIN_CONFIGURATION_APPLY, {
			agentPlugins: pluginConfiguration("gamma"),
		});
		await first.prompt({ text: "first replaced" });
		await second.prompt({ text: "second unchanged" });

		expect(modelMcpTools.slice(2)).toEqual([[], []]);
		expect(systemPrompts[2]).toContain("mcp_plugin-gamma-docs_lookup");
		expect(systemPrompts[2]).not.toContain("mcp_plugin-alpha-docs_lookup");
		expect(systemPrompts[3]).toContain("mcp_plugin-beta-docs_lookup");
		expect(systemPrompts[3]).not.toContain("mcp_plugin-gamma-docs_lookup");
		expect(clients.first("plugin-alpha-docs").closeCalls).toBe(1);
		expect(clients.first("plugin-beta-docs").closeCalls).toBe(0);

		await first.dispose();
		expect(clients.first("plugin-gamma-docs").closeCalls).toBe(1);
		expect(clients.first("plugin-beta-docs").closeCalls).toBe(0);
		await second.dispose();
		expect(clients.first("plugin-beta-docs").closeCalls).toBe(1);
	});

	it("includes session plugin tools in progressive disclosure and removes them on replacement", async () => {
		const conversationDir = await temporaryDirectory("runtime-plugin-mcp-deferred-");
		const clients = new FakeClientFactory(16);
		const modelMcpTools: string[][] = [];
		const systemPrompts: Array<string | undefined> = [];
		const composition = await createCodingAgentRuntimeComposition({
			conversationDir,
			modelRegistry: modelRegistry(),
			initialModel: MODEL,
			initialThinkingLevel: "off",
			enableSubagents: false,
			createPluginMcpRuntime: () => createTestPluginMcpRuntime(clients),
			streamFn: (_model, context) => {
				modelMcpTools.push(
					(context.tools ?? [])
						.map(({ name }) => name)
						.filter((name) => name === "tool_search" || name.startsWith("mcp_plugin-")),
				);
				systemPrompts.push(context.systemPrompt);
				return new RecordedAssistantStream(assistantText("done"));
			},
		});
		compositions.push(composition);
		const session = await composition.createSession({
			sessionId: "deferred",
			agentPlugins: pluginConfiguration("many"),
		});

		await session.prompt({ text: "discover" });
		expect(modelMcpTools[0]).toEqual(["tool_search"]);
		expect(systemPrompts[0]).toContain("## MCP plugin-many-docs (16 tools)");
		expect(systemPrompts[0]).toContain("mcp_plugin-many-docs_lookup_15");

		await session.invokeExtension(CODING_AGENT_PLUGIN_CONFIGURATION_APPLY, {
			agentPlugins: undefined,
		});
		await session.prompt({ text: "removed" });
		// The plugin tools leave the index; tool_search stays for built-in
		// deferred tools, so the search surface itself is not removed.
		expect(modelMcpTools[1]).toEqual(["tool_search"]);
		expect(systemPrompts[1]).not.toContain("mcp_plugin-many-docs");
		await session.dispose();
	});

	it("projects parent plugin MCP bindings into subagent children without creating another plugin runtime", async () => {
		const conversationDir = await temporaryDirectory("runtime-plugin-mcp-subagent-");
		const clients = new FakeClientFactory();
		const createPluginMcpRuntime = vi.fn(() => createTestPluginMcpRuntime(clients));
		const rootMcpTools: string[][] = [];
		const rootSystemPrompts: Array<string | undefined> = [];
		const childMcpTools: string[][] = [];
		const childSystemPrompts: Array<string | undefined> = [];
		let rootCalls = 0;
		const composition = await createCodingAgentRuntimeComposition({
			conversationDir,
			enableSubagents: true,
			modelRegistry: modelRegistry(),
			initialModel: MODEL,
			initialThinkingLevel: "off",
			createPluginMcpRuntime,
			streamFn: (_model, context, options) => {
				const toolNames = (context.tools ?? []).map(({ name }) => name);
				const mcpTools = toolNames.filter((name) => name === "tool_search" || name.startsWith("mcp_plugin-"));
				// Root is progressive: spawn_agent itself is deferred, so identify
				// the root by session and load spawn_agent before spawning.
				if (options?.sessionId === "plugin-mcp-subagent") {
					rootMcpTools.push(mcpTools);
					rootSystemPrompts.push(context.systemPrompt);
					rootCalls += 1;
					if (rootCalls === 1) {
						return new RecordedAssistantStream(assistantToolCall("tool_search", { query: "select:spawn_agent" }));
					}
					if (rootCalls === 2) {
						return new RecordedAssistantStream(
							assistantToolCall("spawn_agent", {
								description: "Inspect inherited MCP tools",
								task_name: "inspect_mcp",
								message: "Report the available MCP tools.",
								agent_type: "general",
							}),
						);
					}
					return new RecordedAssistantStream(assistantText("root done"));
				}
				childMcpTools.push(mcpTools);
				childSystemPrompts.push(context.systemPrompt);
				// The child is progressive too: load the projected plugin tool,
				// then call it through call_tool on the parent's binding.
				if (childMcpTools.length === 1) {
					return new RecordedAssistantStream(
						assistantToolCall("tool_search", { query: "select:mcp_plugin-child-docs_lookup" }),
					);
				}
				if (childMcpTools.length === 2) {
					return new RecordedAssistantStream(
						assistantToolCall("call_tool", { name: "mcp_plugin-child-docs_lookup", arguments: {} }),
					);
				}
				return new RecordedAssistantStream(assistantText("child done"));
			},
		});
		compositions.push(composition);
		const session = await composition.createSession({
			sessionId: "plugin-mcp-subagent",
			agentMode: "work",
			agentPlugins: pluginConfiguration("child"),
		});

		await session.prompt({ text: "delegate MCP inspection" });
		await vi.waitFor(
			() => {
				expect(childMcpTools.length).toBeGreaterThanOrEqual(3);
				expect(clients.first("plugin-child-docs").callToolCalls).toBe(1);
			},
			{ timeout: 10_000, interval: 50 },
		);

		// 零硬闸后（修订版规则）：root 会话自己声明的 plugin MCP 工具对 root 模型同样可见，
		// 现在以 deferred 索引形式出现（模型工具列表里只有 tool_search）；
		// 子会话的索引里同样有它，加载后经父会话绑定执行。
		expect(rootMcpTools[0]).toEqual(["tool_search"]);
		expect(rootSystemPrompts[0]).toContain("mcp_plugin-child-docs_lookup");
		expect(childMcpTools[0]).toEqual(["tool_search"]);
		expect(childSystemPrompts[0]).toContain("mcp_plugin-child-docs_lookup");
		expect(clients.first("plugin-child-docs").callToolCalls).toBe(1);
		expect(createPluginMcpRuntime).toHaveBeenCalledOnce();
		expect(clients.clients).toHaveLength(1);
		await session.dispose();
		expect(clients.first("plugin-child-docs").closeCalls).toBe(1);
	});

	async function temporaryDirectory(prefix: string): Promise<string> {
		const directory = await mkdtemp(join(tmpdir(), prefix));
		directories.push(directory);
		return directory;
	}
});

function pluginConfiguration(name: string): AgentPluginRuntimeConfig {
	return {
		mcpServerContributions: [
			{
				pluginId: `plugin-${name}`,
				localName: "docs",
				runtimeName: `plugin-${name}-docs`,
				config: { command: name },
			},
		],
	};
}

function createTestPluginMcpRuntime(clients: FakeClientFactory) {
	return createCodingAgentPluginMcpRuntime({
		supervisor: createNodeMcpSupervisor({
			projectRoot: "C:/plugin-mcp-project",
			agentDir: "C:/plugin-mcp-agent",
			clientVersion: "test",
			configSource: EMPTY_MCP_CONFIG_SOURCE,
			clientFactory: clients.create,
			includeBuiltinServers: false,
		}).supervisor,
	});
}

class FakeClientFactory {
	readonly clients: FakeMcpClient[] = [];

	constructor(private readonly toolCount = 1) {}

	readonly create: RuntimeMcpClientFactory = (name) => {
		const client = new FakeMcpClient(name, this.toolCount);
		this.clients.push(client);
		return client;
	};

	first(name: string): FakeMcpClient {
		const client = this.clients.find((candidate) => candidate.name === name);
		if (!client) throw new Error(`Missing fake client: ${name}`);
		return client;
	}
}

class FakeMcpClient implements McpClientHandle {
	closeCalls = 0;
	callToolCalls = 0;

	constructor(
		readonly name: string,
		private readonly toolCount: number,
	) {}

	async initialize() {
		return {
			protocolVersion: "test",
			serverInfo: { name: this.name, version: "1" },
			capabilities: { tools: {} },
		};
	}

	async listTools() {
		return {
			tools: Array.from({ length: this.toolCount }, (_, index) => ({
				name: this.toolCount === 1 ? "lookup" : `lookup_${index}`,
				description: `${this.name}:${index}`,
				inputSchema: { type: "object" as const },
			})),
		};
	}

	async callTool(): Promise<McpToolCallResult> {
		this.callToolCalls += 1;
		return { content: [{ type: "text", text: this.name }] };
	}

	async listResources() {
		return { resources: [] };
	}

	async readResource(): Promise<McpResourceReadResult> {
		return { contents: [] };
	}

	async listPrompts() {
		return { prompts: [] };
	}

	async close(): Promise<void> {
		this.closeCalls += 1;
	}

	getName(): string {
		return this.name;
	}

	getPid(): number | undefined {
		return undefined;
	}

	isClientInitialized(): boolean {
		return true;
	}
}

class RecordedAssistantStream extends EventStream<AssistantMessageEvent, AssistantMessage> {
	constructor(message: AssistantMessage) {
		super(
			(event) => event.type === "done" || event.type === "error",
			(event) => {
				if (event.type === "done") return event.message;
				if (event.type === "error") return event.error;
				throw new Error("Unexpected assistant event");
			},
		);
		queueMicrotask(() => {
			if (message.stopReason === "error" || message.stopReason === "aborted") {
				this.push({ type: "error", reason: message.stopReason, error: message });
				return;
			}
			this.push({ type: "done", reason: message.stopReason, message });
		});
	}
}

function assistantText(text: string): AssistantMessage {
	return {
		role: "assistant",
		content: [{ type: "text", text }],
		api: MODEL.api,
		provider: MODEL.provider,
		model: MODEL.id,
		usage: {
			input: 1,
			output: 1,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 2,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		},
		stopReason: "stop",
		timestamp: 1,
	};
}

function assistantToolCall(name: string, arguments_: Readonly<Record<string, unknown>>): AssistantMessage {
	return {
		...assistantText(""),
		content: [{ type: "toolCall", id: `${name}-call`, name, arguments: arguments_ }],
		stopReason: "toolUse",
	};
}

function modelRegistry() {
	return {
		refresh() {},
		getAvailable: () => [MODEL],
		find: (provider: string, modelId: string) =>
			provider === MODEL.provider && modelId === MODEL.id ? MODEL : undefined,
		getApiKey: async () => "test-key",
		setServerToken() {},
		loadRemoteModels: async () => undefined,
	};
}

const MODEL: Model<Api> = {
	id: "recorded-model",
	name: "Recorded Model",
	api: "openai-responses",
	provider: "test",
	baseUrl: "https://example.test",
	reasoning: true,
	input: ["text"],
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
	contextWindow: 8_000,
	maxTokens: 1_000,
};
