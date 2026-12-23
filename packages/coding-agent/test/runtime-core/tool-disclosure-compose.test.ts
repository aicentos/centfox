import { describe, expect, it } from "vitest";
import { CodingAgentToolDisclosureRuntime } from "../../src/features/tool-disclosure/index.js";
import { CodingAgentModelCallFrameComposer } from "../../src/model-context/model-call-frame-composer.js";
import { isCoreTool } from "../../src/tool-policy/tool-disclosure.js";

/**
 * 按需加载的端到端合同（disclosure runtime 版）：progressive 时非 always-loaded 工具
 * 不进 `tools`，只在系统提示词的 `# Deferred tools` 索引里占一行；本窗口内加载的工具
 * 也不回 `tools`（保请求前缀），以 late 形态留在 `unlistedTools` 可执行、定义经公告送达。
 * full 时逐项全量下发、无索引。
 */

function tool(name: string, description = `${name} tool`) {
	return {
		name,
		label: name,
		description,
		inputSchema: { type: "object" },
		async execute() {
			return { content: [] };
		},
	};
}

interface ComposeOptions {
	readonly defer: boolean;
	/** 本窗口内已加载（late）的工具。 */
	readonly loaded?: readonly string[];
}

async function compose(options: ComposeOptions) {
	const disclosure = new CodingAgentToolDisclosureRuntime({
		readConfiguredMode: () => (options.defer ? "progressive" : "full"),
		readMcpCatalog: () => [
			{ name: "mcp_memory_bm_read", description: "Read a note. Extra sentence.", serverName: "memory" },
			{ name: "mcp_memory_bm_write", description: "mcp_memory_bm_write tool", serverName: "memory" },
		],
	});
	for (const name of options.loaded ?? []) disclosure.activate([name], { kind: "call" });
	const composer = new CodingAgentModelCallFrameComposer({
		resolveSystemPromptOptions: () => ({ customPrompt: "test", cwd: "C:/workspace" }),
		toolDisclosure: disclosure,
	});
	const tools = new Map([
		["read", tool("read")],
		["mcp_memory_bm_read", tool("mcp_memory_bm_read", "Read a note. Extra sentence.")],
		["mcp_memory_bm_write", tool("mcp_memory_bm_write")],
	]);
	const frame = await composer.compose({
		sessionId: "session-1",
		turnId: "turn-1",
		signal: new AbortController().signal,
		messages: [],
		frame: { instructions: [], tools },
	});
	return { frame, disclosure };
}

function systemPrompt(frame: Awaited<ReturnType<typeof compose>>["frame"]): string {
	return frame.instructions.map((instruction) => instruction.content).join("\n\n");
}

describe("按需加载的端到端行为", () => {
	it("关闭（full）时：全部下发，且没有索引（与今天一致）", async () => {
		const { frame } = await compose({ defer: false });

		expect([...frame.tools.keys()].sort()).toEqual(["mcp_memory_bm_read", "mcp_memory_bm_write", "read"]);
		expect(frame.unlistedTools).toBeUndefined();
		expect(frame.toolProxy).toBeUndefined();
		expect(systemPrompt(frame)).not.toContain("# Deferred tools");
	});

	it("打开（progressive）时：非核心工具移出 tools，索引里各占一行", async () => {
		const { frame } = await compose({ defer: true });

		// listed 只剩 always-loaded 的 read 与检索入口 tool_search。
		expect([...frame.tools.keys()].sort()).toEqual(["read", "tool_search"]);
		// 移出 tools 不等于消失：未加载的替身与 call_tool 兜底留在 unlistedTools，叫名才执行得了。
		expect([...(frame.unlistedTools?.keys() ?? [])].sort()).toEqual([
			"call_tool",
			"mcp_memory_bm_read",
			"mcp_memory_bm_write",
		]);
		expect(frame.toolProxy?.name).toBe("call_tool");
		const prompt = systemPrompt(frame);
		expect(prompt).toContain("# Deferred tools");
		expect(prompt).toContain("- mcp_memory_bm_read: Read a note.");
		expect(prompt).toContain("mcp_memory_bm_write");
		// 一句话说明：只留第一句。
		expect(prompt).not.toContain("Extra sentence.");
		// 索引不随加载状态变化，因此落在稳定段里（见 prompt-cache 契约测试）。
		const indexSpan = frame.promptCacheSystemPromptBlocks?.find((block) => block.id === "core.tool-index");
		expect(indexSpan?.cacheability).toBe("stable");
	});

	it("本窗口内已加载的工具不回 tools：以 late 形态可执行，索引不变", async () => {
		const before = await compose({ defer: true });
		const { frame } = await compose({ defer: true, loaded: ["mcp_memory_bm_read"] });

		// 请求的工具表与系统提示词都不动，前缀缓存不失效。
		expect([...frame.tools.keys()].sort()).toEqual([...before.frame.tools.keys()].sort());
		expect(systemPrompt(frame)).toBe(systemPrompt(before.frame));
		// 已加载的以真工具形态留在 unlistedTools（late），未加载的仍是替身。
		expect([...(frame.unlistedTools?.keys() ?? [])].sort()).toEqual([
			"call_tool",
			"mcp_memory_bm_read",
			"mcp_memory_bm_write",
		]);
		const late = frame.unlistedTools?.get("mcp_memory_bm_read");
		const result = await late?.execute({
			sessionId: "session-1",
			turnId: "turn-1",
			toolCallId: "call-late",
			input: {},
			signal: new AbortController().signal,
		});
		expect(result?.details).toBeUndefined();
	});

	it("核心名单里的工具在任何开关状态下都在 tools 里", async () => {
		const { frame } = await compose({ defer: true });
		for (const name of frame.tools.keys()) expect(isCoreTool(name), name).toBe(true);
	});

	it("模型在加载前直接叫名时：不执行真工具，先加载并交回完整定义", async () => {
		const { frame, disclosure } = await compose({ defer: true });
		const stub = frame.unlistedTools?.get("mcp_memory_bm_write");
		if (!stub) throw new Error("deferred tool must stay executable through a stub");

		const result = await stub.execute({
			sessionId: "session-1",
			turnId: "turn-1",
			toolCallId: "call-1",
			input: {},
			signal: new AbortController().signal,
		});

		expect(disclosure.readLedger().sequence).toEqual(["mcp_memory_bm_write"]);
		expect(result.details).toMatchObject({ kind: "tool_not_loaded", toolName: "mcp_memory_bm_write" });
		const text = result.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");
		expect(text).toContain("did not run");
		// 定义随同一结果的加载公告送达，重试时模型已读过 schema。
		expect(text).toContain("## mcp_memory_bm_write");
		expect(text).toContain("Call mcp_memory_bm_write again through call_tool");
	});

	it("加载后下一轮叫名即执行真工具，不再走替身", async () => {
		const { frame, disclosure } = await compose({ defer: true });
		const stub = frame.unlistedTools?.get("mcp_memory_bm_write");
		if (!stub) throw new Error("deferred tool must stay executable through a stub");
		await stub.execute({
			sessionId: "session-1",
			turnId: "turn-1",
			toolCallId: "call-1",
			input: {},
			signal: new AbortController().signal,
		});
		expect(disclosure.readLedger().sequence).toEqual(["mcp_memory_bm_write"]);

		// 同一 disclosure 再 compose：write 已是 late 真工具，执行不再返回 tool_not_loaded。
		const composer = new CodingAgentModelCallFrameComposer({
			resolveSystemPromptOptions: () => ({ customPrompt: "test", cwd: "C:/workspace" }),
			toolDisclosure: disclosure,
		});
		const tools = new Map([
			["read", tool("read")],
			["mcp_memory_bm_read", tool("mcp_memory_bm_read", "Read a note. Extra sentence.")],
			["mcp_memory_bm_write", tool("mcp_memory_bm_write")],
		]);
		const next = await composer.compose({
			sessionId: "session-1",
			turnId: "turn-2",
			signal: new AbortController().signal,
			messages: [],
			frame: { instructions: [], tools },
		});
		expect([...next.tools.keys()].sort()).toEqual(["read", "tool_search"]);
		const result = await next.unlistedTools?.get("mcp_memory_bm_write")?.execute({
			sessionId: "session-1",
			turnId: "turn-2",
			toolCallId: "call-2",
			input: {},
			signal: new AbortController().signal,
		});
		expect(result?.details).toBeUndefined();
	});
});
