import { describe, expect, it } from "vitest";
import { CodingAgentToolDisclosureRuntime } from "../../src/features/tool-disclosure/index.js";
import { CodingAgentModelCallFrameComposer } from "../../src/model-context/model-call-frame-composer.js";

/**
 * 按需加载与前缀缓存的契约（disclosure runtime 版）。
 *
 * 省 token 的前提是「加载一个工具」不能让整个提示词前缀失效。新设计把这条做满：
 * - `# Deferred tools` 索引只由 eligible 工具集决定、与已加载集合无关，因此它本身
 *   就在系统提示词的稳定段里，加载前后逐字节不变；
 * - 本窗口内加载的工具不进请求的 `tools`（late，只经公告送定义），工具表也不变；
 * - 因此同一会话里加载工具之后，后续请求仍能命中服务商的前缀缓存。
 *
 * 这里锁的就是这三条——一旦有人让索引随加载状态增删行、或让已加载工具回到
 * `tools`，每次加载都会让整个前缀缓存作废，省下的 token 会被重新计费吃回去。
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

async function compose(loaded: readonly string[]) {
	const disclosure = new CodingAgentToolDisclosureRuntime({
		readMcpCatalog: () => [
			{ name: "mcp_memory_bm_read", description: "Read a note.", serverName: "memory" },
			{ name: "mcp_memory_bm_write", description: "Write a note.", serverName: "memory" },
		],
	});
	for (const name of loaded) disclosure.activate([name], { kind: "call" });
	const composer = new CodingAgentModelCallFrameComposer({
		resolveSystemPromptOptions: () => ({ customPrompt: "stable system prompt", cwd: "C:/workspace" }),
		toolDisclosure: disclosure,
	});
	const tools = new Map([
		["read", tool("read")],
		["mcp_memory_bm_read", tool("mcp_memory_bm_read", "Read a note.")],
		["mcp_memory_bm_write", tool("mcp_memory_bm_write", "Write a note.")],
	]);
	return composer.compose({
		sessionId: "session-1",
		turnId: "turn-1",
		signal: new AbortController().signal,
		messages: [],
		frame: { instructions: [], tools },
	});
}

function systemPrompt(frame: Awaited<ReturnType<typeof compose>>): string {
	return frame.instructions.map((instruction) => instruction.content).join("\n\n");
}

function stablePrefix(frame: Awaited<ReturnType<typeof compose>>): string {
	const length = frame.systemPromptStableLength ?? 0;
	return frame.instructions[0]?.content.slice(0, length) ?? "";
}

describe("按需加载与前缀缓存的契约", () => {
	it("加载工具不改变系统提示词的稳定前缀，也不改变请求的工具表", async () => {
		const before = await compose([]);
		const after = await compose(["mcp_memory_bm_read"]);

		expect(after.systemPromptStableLength).toBe(before.systemPromptStableLength);
		expect(stablePrefix(after)).toBe(stablePrefix(before));
		expect(systemPrompt(after)).toBe(systemPrompt(before));
		expect([...after.tools.keys()]).toEqual([...before.tools.keys()]);
	});

	it("工具索引在稳定段内：与已加载集合无关，加载后仍逐行不变", async () => {
		const before = await compose([]);
		const after = await compose(["mcp_memory_bm_read"]);

		const indexSpan = (frame: Awaited<ReturnType<typeof compose>>) =>
			frame.promptCacheSystemPromptBlocks?.find((block) => block.id === "core.tool-index");
		expect(indexSpan(before)?.cacheability).toBe("stable");
		expect(indexSpan(after)?.cacheability).toBe("stable");
		// 索引行不因加载而消失：稳定前缀里两个工具都在。
		expect(stablePrefix(before)).toContain("# Deferred tools");
		expect(stablePrefix(after)).toContain("mcp_memory_bm_read");
		expect(stablePrefix(after)).toContain("mcp_memory_bm_write");
	});

	it("加载顺序不影响稳定前缀：同一组已加载工具得到同一前缀", async () => {
		const first = await compose(["mcp_memory_bm_read", "mcp_memory_bm_write"]);
		const second = await compose(["mcp_memory_bm_write", "mcp_memory_bm_read"]);

		expect(stablePrefix(second)).toBe(stablePrefix(first));
		expect(second.systemPromptStableLength).toBe(first.systemPromptStableLength);
		expect([...second.tools.keys()]).toEqual([...first.tools.keys()]);
	});
});
