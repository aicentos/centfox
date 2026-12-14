import type {
	RemoteMessageEvent,
	RemoteToolCallSummary,
	RemoteToolEvent,
	RemoteTranscriptEntry,
} from "@centfox/remote-control";

/**
 * 转写归并：历史条目（session.history）与实时事件（session.message /
 * session.tool）合成一条可渲染的列表。对照移动端 DesktopMirror 的归并
 * 规则移植，纯函数便于单测。
 *
 * 模型：已落定的 entries + 至多一个进行中的 live turn（流式 delta 与
 * 工具块先长在这里，turn_end 时落定成一条 assistant entry）。
 */

export interface LiveToolCall extends RemoteToolCallSummary {
	readonly phase: RemoteToolEvent["phase"];
	readonly label?: string;
}

export interface LiveTurn {
	readonly text: string;
	readonly thinking: string;
	readonly toolCalls: readonly LiveToolCall[];
	readonly startedAt: number;
}

export interface TranscriptState {
	readonly entries: readonly RemoteTranscriptEntry[];
	readonly live: LiveTurn | undefined;
	readonly hasMoreHistory: boolean;
}

export const EMPTY_TRANSCRIPT: TranscriptState = { entries: [], live: undefined, hasMoreHistory: false };

let liveCounter = 0;

/** 打开会话/重同步：历史整体替换，进行中的 live 丢弃（桌面会重发状态）。 */
export function applyHistory(entries: readonly RemoteTranscriptEntry[], hasMoreHistory: boolean): TranscriptState {
	return { entries: [...entries], live: undefined, hasMoreHistory };
}

/** 向更早翻页：旧页拼在前面，按 id 去重（页边界可能重叠一条）。 */
export function prependHistory(
	state: TranscriptState,
	older: readonly RemoteTranscriptEntry[],
	hasMoreHistory: boolean,
): TranscriptState {
	const known = new Set(state.entries.map((entry) => entry.id));
	const fresh = older.filter((entry) => !known.has(entry.id));
	return { ...state, entries: [...fresh, ...state.entries], hasMoreHistory };
}

export function applyMessageEvent(
	state: TranscriptState,
	event: RemoteMessageEvent,
	now: number = Date.now(),
): TranscriptState {
	switch (event.kind) {
		case "user": {
			// 自己刚发的消息桌面会回声一条 user 事件；与末条同文案则视为同一条，
			// 避免乐观插入与回声重复。乐观条目 id 带 local- 前缀。
			const last = state.entries[state.entries.length - 1];
			if (last?.kind === "user" && last.text === event.text && last.id.startsWith("local-")) {
				const entries = [...state.entries];
				entries[entries.length - 1] = { ...last, at: event.at };
				return { ...state, entries };
			}
			return {
				...state,
				entries: [
					...state.entries,
					{ kind: "user", id: `remote-user-${event.at}-${liveCounter++}`, text: event.text, at: event.at },
				],
			};
		}
		case "assistant_delta": {
			const live = state.live ?? emptyLive(now);
			return { ...state, live: { ...live, text: live.text + event.text } };
		}
		case "thinking_delta": {
			const live = state.live ?? emptyLive(now);
			return { ...state, live: { ...live, thinking: live.thinking + event.text } };
		}
		case "turn_end": {
			if (!state.live) return state;
			const entry: RemoteTranscriptEntry = {
				kind: "assistant",
				id: `live-${state.live.startedAt}-${liveCounter++}`,
				text: state.live.text,
				thinking: state.live.thinking || undefined,
				toolCalls: state.live.toolCalls.map(toSummary),
				at: event.at,
			};
			// 空 turn（只有工具或什么都没有）不落空条目；有工具块则保留。
			if (!entry.text && !entry.thinking && entry.toolCalls.length === 0) {
				return { ...state, live: undefined };
			}
			return { ...state, entries: [...state.entries, entry], live: undefined };
		}
	}
}

export function applyToolEvent(
	state: TranscriptState,
	event: RemoteToolEvent,
	now: number = Date.now(),
): TranscriptState {
	const live = state.live ?? emptyLive(now);
	const existing = live.toolCalls.findIndex((call) => call.toolCallId === event.toolCallId);
	const merged: LiveToolCall =
		existing >= 0
			? {
					...live.toolCalls[existing],
					toolName: event.toolName,
					phase: event.phase,
					args: event.args ?? live.toolCalls[existing].args,
					result: event.result ?? live.toolCalls[existing].result,
					label: event.label ?? live.toolCalls[existing].label,
					durationMs: event.durationMs ?? live.toolCalls[existing].durationMs,
					isError: event.phase === "failed" ? true : live.toolCalls[existing].isError,
				}
			: {
					toolCallId: event.toolCallId,
					toolName: event.toolName,
					phase: event.phase,
					args: event.args,
					result: event.result,
					label: event.label,
					durationMs: event.durationMs,
					isError: event.phase === "failed",
				};
	const toolCalls =
		existing >= 0
			? live.toolCalls.map((call, index) => (index === existing ? merged : call))
			: [...live.toolCalls, merged];
	return { ...state, live: { ...live, toolCalls } };
}

/** 发送时的乐观插入；桌面回声到达后由 applyMessageEvent 对齐。 */
export function appendLocalUserMessage(
	state: TranscriptState,
	text: string,
	now: number = Date.now(),
): TranscriptState {
	return {
		...state,
		entries: [...state.entries, { kind: "user", id: `local-${now}-${liveCounter++}`, text, at: now }],
	};
}

function emptyLive(now: number): LiveTurn {
	return { text: "", thinking: "", toolCalls: [], startedAt: now };
}

function toSummary(call: LiveToolCall): RemoteToolCallSummary {
	return {
		toolCallId: call.toolCallId,
		toolName: call.toolName,
		args: call.args,
		result: call.result,
		isError: call.isError,
		durationMs: call.durationMs,
	};
}
