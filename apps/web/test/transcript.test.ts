import type { RemoteTranscriptEntry } from "@centfox/remote-control";
import { describe, expect, it } from "vitest";
import {
	appendLocalUserMessage,
	applyHistory,
	applyMessageEvent,
	applyToolEvent,
	EMPTY_TRANSCRIPT,
	prependHistory,
} from "../src/lib/transcript";

const history: RemoteTranscriptEntry[] = [
	{ kind: "user", id: "u1", text: "你好", at: 1 },
	{ kind: "assistant", id: "a1", text: "你好！", toolCalls: [], at: 2 },
];

describe("transcript 归并", () => {
	it("历史替换并保留 hasMore", () => {
		const state = applyHistory(history, true);
		expect(state.entries).toHaveLength(2);
		expect(state.hasMoreHistory).toBe(true);
		expect(state.live).toBeUndefined();
	});

	it("更早一页拼前面并按 id 去重", () => {
		const state = applyHistory(history, true);
		const older: RemoteTranscriptEntry[] = [
			{ kind: "user", id: "u0", text: "更早", at: 0 },
			{ kind: "user", id: "u1", text: "你好", at: 1 },
		];
		const next = prependHistory(state, older, false);
		expect(next.entries.map((entry) => entry.id)).toEqual(["u0", "u1", "a1"]);
		expect(next.hasMoreHistory).toBe(false);
	});

	it("流式 delta 累积，turn_end 落定一条 assistant", () => {
		let state = applyHistory(history, false);
		state = applyMessageEvent(state, { kind: "thinking_delta", text: "想" }, 10);
		state = applyMessageEvent(state, { kind: "assistant_delta", text: "答" }, 11);
		state = applyMessageEvent(state, { kind: "assistant_delta", text: "案" }, 12);
		expect(state.live?.text).toBe("答案");
		expect(state.live?.thinking).toBe("想");
		state = applyMessageEvent(state, { kind: "turn_end", at: 13 }, 13);
		expect(state.live).toBeUndefined();
		const last = state.entries[state.entries.length - 1];
		expect(last).toMatchObject({ kind: "assistant", text: "答案", thinking: "想" });
	});

	it("工具事件按 toolCallId 合并阶段与结果", () => {
		let state = EMPTY_TRANSCRIPT;
		state = applyToolEvent(state, { toolCallId: "tc1", toolName: "bash", phase: "started", args: "ls" }, 10);
		state = applyToolEvent(
			state,
			{ toolCallId: "tc1", toolName: "bash", phase: "completed", result: "ok", durationMs: 1200 },
			11,
		);
		expect(state.live?.toolCalls).toHaveLength(1);
		expect(state.live?.toolCalls[0]).toMatchObject({
			phase: "completed",
			args: "ls",
			result: "ok",
			durationMs: 1200,
		});
		state = applyMessageEvent(state, { kind: "turn_end", at: 12 }, 12);
		const last = state.entries[0];
		expect(last.kind === "assistant" && last.toolCalls[0]?.result).toBe("ok");
	});

	it("空 turn 不落空条目", () => {
		let state = applyMessageEvent(EMPTY_TRANSCRIPT, { kind: "assistant_delta", text: "" }, 10);
		state = applyMessageEvent(state, { kind: "turn_end", at: 11 }, 11);
		expect(state.entries).toHaveLength(0);
		expect(state.live).toBeUndefined();
	});

	it("乐观 user 消息与桌面回声对齐不重复", () => {
		let state = appendLocalUserMessage(EMPTY_TRANSCRIPT, "跑一下测试", 100);
		state = applyMessageEvent(state, { kind: "user", text: "跑一下测试", at: 101 }, 101);
		expect(state.entries).toHaveLength(1);
		expect(state.entries[0]).toMatchObject({ kind: "user", text: "跑一下测试", at: 101 });
		// 桌面侧自己发的消息正常追加。
		state = applyMessageEvent(state, { kind: "user", text: "桌面发的", at: 102 }, 102);
		expect(state.entries).toHaveLength(2);
	});
});
