import { type AssistantMessage, LanguageModelStream, type ModelStreamResponse } from "@centfox/ai";
import { Type } from "@sinclair/typebox";
import { describe, expect, it } from "vitest";
import { runAgentTurn } from "../src/engine/run-agent-turn.js";
import type { AgentExecutionEvent, ResolvedModelCall, RuntimeToolDefinition } from "../src/engine/types.js";

/**
 * 工具参数校验失败时，模型看到的是「哪个字段不对」，而不是自己刚写的那一整份参数。
 *
 * 上游 0.6.44 的同类改动就是「短错误 + 点名字段」：完整诊断会回显收到的全部参数，
 * 长参数（一整份文件正文）会让错误本身又占掉上千 token，而模型已经知道它写了什么。
 *
 * 旧的 agentLoop 入口已由 runAgentTurn 取代，这里在现入口上守同一条合同。
 */
describe("工具参数校验失败的消息", () => {
	it("只报字段与约束，不回显收到的参数", async () => {
		const schema = Type.Object({ path: Type.String(), description: Type.Optional(Type.String({ maxLength: 10 })) });
		let executions = 0;
		const tool: RuntimeToolDefinition<typeof schema> = {
			name: "write",
			description: "Write a file",
			inputSchema: schema,
			async execute() {
				executions += 1;
				return { content: [{ type: "text" as const, text: "should not run" }], details: { path: "" } };
			},
		};

		const responses = [
			successResponse(
				assistantMessage(
					[
						{
							type: "toolCall",
							id: "tool-1",
							name: "write",
							// 故意超长：旧实现会把这一整段原样回显给模型。
							arguments: { path: "report.md", description: "x".repeat(400) },
						},
					],
					"toolUse",
				),
			),
			successResponse(assistantMessage([{ type: "text", text: "done" }])),
		];
		let callIndex = 0;
		const run = runAgentTurn({
			messages: [{ role: "user", content: "write it", timestamp: 1 }],
			resolveModelCall: async (): Promise<ResolvedModelCall> => {
				const response = responses[callIndex];
				if (!response) throw new Error(`No response at index ${callIndex}`);
				callIndex += 1;
				return { callId: `call-${callIndex}`, snapshotId: `snapshot-${callIndex}`, response };
			},
			resolveTools: async () => [tool],
			toolPolicy: { authorize: async () => undefined },
			limits: { maxModelCalls: 10, maxToolCalls: 10, maxRecoveryAttempts: 2, checkpointTimeoutMs: 50 },
			signal: new AbortController().signal,
		});

		const events: AgentExecutionEvent[] = [];
		for await (const event of run.events) events.push(event);
		await expect(run.result).resolves.toMatchObject({ status: "completed" });

		const end = events.find((event) => event.type === "tool_execution_finish");
		expect(end?.type).toBe("tool_execution_finish");
		if (end?.type !== "tool_execution_finish") return;
		const text = end.result.content[0];
		expect(text?.type).toBe("text");
		if (text?.type !== "text") return;
		expect(executions).toBe(0);
		expect(end.result.isError).toBe(true);
		expect(text.text).toContain("description");
		expect(text.text).toContain("10");
		// 关键：不再把收到的参数原样带回给模型。
		expect(text.text).not.toContain("x".repeat(50));
		expect(text.text.length).toBeLessThan(300);
	});
});

function assistantMessage(
	content: AssistantMessage["content"],
	stopReason: AssistantMessage["stopReason"] = "stop",
): AssistantMessage {
	return {
		role: "assistant",
		content,
		api: "test-api",
		provider: "test-provider",
		model: "test-model",
		usage: {
			input: 1,
			output: 1,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 2,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		},
		stopReason,
		timestamp: 1,
	};
}

function successResponse(message: AssistantMessage): ModelStreamResponse {
	const stream = new LanguageModelStream();
	stream.push({ type: "start", partial: message });
	const reason = message.stopReason === "toolUse" || message.stopReason === "length" ? message.stopReason : "stop";
	stream.push({ type: "done", reason, message });
	return { events: stream, result: stream.result() };
}
