import { describe, expect, it } from "vitest";
import { parseExternalSessionLines } from "./external-session-parser.js";

const claudeLines = [
	JSON.stringify({ type: "summary", summary: "修复登录 bug", leafUuid: "u9" }),
	JSON.stringify({
		type: "user",
		uuid: "u1",
		sessionId: "claude-1",
		cwd: "/tmp/proj",
		timestamp: "2026-12-01T10:00:00.000Z",
		message: { role: "user", content: "<command-name>/clear</command-name>" },
	}),
	JSON.stringify({
		type: "user",
		uuid: "u2",
		sessionId: "claude-1",
		cwd: "/tmp/proj",
		timestamp: "2026-12-01T10:01:00.000Z",
		message: { role: "user", content: "登录页报错，帮我看看<system-reminder>ignore</system-reminder>" },
	}),
	JSON.stringify({
		type: "assistant",
		uuid: "u3",
		sessionId: "claude-1",
		cwd: "/tmp/proj",
		timestamp: "2026-12-01T10:01:30.000Z",
		message: {
			role: "assistant",
			model: "claude-sonnet-4-5",
			content: [
				{ type: "thinking", thinking: "先看日志" },
				{ type: "text", text: "我来查" },
				{ type: "tool_use", id: "toolu_1", name: "Bash", input: { command: "tail log" } },
			],
		},
	}),
	JSON.stringify({
		type: "user",
		uuid: "u4",
		sessionId: "claude-1",
		cwd: "/tmp/proj",
		timestamp: "2026-12-01T10:01:40.000Z",
		message: {
			role: "user",
			content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "Error: 500", is_error: true }],
		},
	}),
	JSON.stringify({
		type: "assistant",
		uuid: "u5",
		sessionId: "claude-1",
		timestamp: "2026-12-01T10:02:00.000Z",
		isSidechain: true,
		message: { role: "assistant", content: [{ type: "text", text: "子代理内容不该进来" }] },
	}),
	"not json at all",
];

const codexLines = [
	JSON.stringify({
		timestamp: "2026-12-02T09:00:00.000Z",
		type: "session_meta",
		payload: { id: "codex-1", cwd: "/tmp/proj2", originator: "codex_cli_rs" },
	}),
	JSON.stringify({
		timestamp: "2026-12-02T09:00:01.000Z",
		type: "turn_context",
		payload: { cwd: "/tmp/proj2", model: "gpt-5.6-sol" },
	}),
	JSON.stringify({
		timestamp: "2026-12-02T09:00:02.000Z",
		type: "response_item",
		payload: {
			type: "message",
			role: "user",
			content: [
				{ type: "input_text", text: "<environment_context><cwd>/tmp/proj2</cwd></environment_context>" },
				{ type: "input_text", text: "把测试跑一遍" },
			],
		},
	}),
	JSON.stringify({
		timestamp: "2026-12-02T09:00:03.000Z",
		type: "response_item",
		payload: { type: "reasoning", summary: [{ type: "summary_text", text: "先跑单测" }] },
	}),
	JSON.stringify({
		timestamp: "2026-12-02T09:00:04.000Z",
		type: "response_item",
		payload: {
			type: "function_call",
			name: "shell",
			call_id: "call_1",
			arguments: JSON.stringify({ command: "bun test" }),
		},
	}),
	JSON.stringify({
		timestamp: "2026-12-02T09:00:10.000Z",
		type: "response_item",
		payload: { type: "function_call_output", call_id: "call_1", output: "3 passed" },
	}),
	JSON.stringify({
		timestamp: "2026-12-02T09:00:11.000Z",
		type: "response_item",
		payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "全绿" }] },
	}),
	JSON.stringify({
		timestamp: "2026-12-02T09:00:12.000Z",
		type: "event_msg",
		payload: { type: "user_message", message: "把测试跑一遍" },
	}),
];

describe("parseExternalSessionLines claude-code", () => {
	it("maps user/assistant/thinking/tool_use/tool_result and drops injections", () => {
		const parsed = parseExternalSessionLines("claude-code", claudeLines);
		expect(parsed.sourceSessionId).toBe("claude-1");
		expect(parsed.projectDir).toBe("/tmp/proj");
		expect(parsed.title).toBe("修复登录 bug");
		expect(parsed.messages).toHaveLength(3);
		expect(parsed.messages[0]).toMatchObject({ role: "user", content: "登录页报错，帮我看看" });
		expect(parsed.messages[1]).toMatchObject({
			role: "assistant",
			model: "claude-sonnet-4-5",
			stopReason: "toolUse",
		});
		const assistant = parsed.messages[1];
		if (assistant.role === "assistant") {
			expect(assistant.content.map((b) => b.type)).toEqual(["thinking", "text", "toolCall"]);
		}
		expect(parsed.messages[2]).toMatchObject({
			role: "toolResult",
			toolCallId: "toolu_1",
			toolName: "Bash",
			isError: true,
		});
	});
});

describe("parseExternalSessionLines codex", () => {
	it("maps messages/reasoning/function calls and drops injected context", () => {
		const parsed = parseExternalSessionLines("codex", codexLines);
		expect(parsed.sourceSessionId).toBe("codex-1");
		expect(parsed.projectDir).toBe("/tmp/proj2");
		expect(parsed.title).toBe("把测试跑一遍");
		expect(parsed.messages.map((m) => m.role)).toEqual(["user", "assistant", "toolResult", "assistant"]);
		expect(parsed.messages[0]).toMatchObject({ role: "user", content: "把测试跑一遍" });
		const toolAssistant = parsed.messages[1];
		if (toolAssistant.role === "assistant") {
			expect(toolAssistant.model).toBe("gpt-5.6-sol");
			expect(toolAssistant.content.map((b) => b.type)).toEqual(["thinking", "toolCall"]);
			const call = toolAssistant.content[1];
			if (call.type === "toolCall") expect(call.arguments).toEqual({ command: "bun test" });
		}
		expect(parsed.messages[2]).toMatchObject({ role: "toolResult", toolName: "shell" });
	});
});
