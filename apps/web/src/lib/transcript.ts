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

/**
 * 重连对齐合并：历史是权威，但整表替换会丢三类本地内容，逐类保留：
 * - 排队/失败/发送中的乐观 user 条目（local- 前缀）：历史里已有同文案
 *   user 条目说明桌面已收到，按文案多重集逐条抵消后丢弃；没抵消掉的
 *   还没送达，保留在尾部等排队发送/人工重试。
 * - 本地已落定的 assistant 条目（live- 前缀，turn_end 落的）：历史快照
 *   可能比它旧（resume 重放与 refresh 竞态），历史里找不到同文案就保留，
 *   免得重连瞬间丢尾；找到说明历史已包含，丢弃本地副本。
 * - 未落定的 live 流式 turn：历史末条 assistant 已包含其文本（前缀匹配）
 *   或工具集，说明 turn 已在桌面落定，丢弃 live 免重复；否则保留，
 *   后续 delta/turn_end 继续往上长。取舍：断线期间桌面把 turn 跑完且
 *   最终文本与已收 delta 前缀对不上（极少，如桌面侧改写）时，live 会与
 *   历史末条短暂并存到下一次对齐——宁可短暂重复，不丢已看到的内容。
 */
export function mergeHistory(
	state: TranscriptState,
	entries: readonly RemoteTranscriptEntry[],
	hasMoreHistory: boolean,
): TranscriptState {
	const historyUserTexts = new Map<string, number>();
	for (const entry of entries) {
		if (entry.kind === "user") historyUserTexts.set(entry.text, (historyUserTexts.get(entry.text) ?? 0) + 1);
	}
	const preserved: RemoteTranscriptEntry[] = [];
	for (const entry of state.entries) {
		if (entry.kind === "user" && entry.id.startsWith("local-")) {
			const count = historyUserTexts.get(entry.text) ?? 0;
			if (count > 0) {
				historyUserTexts.set(entry.text, count - 1);
			} else {
				preserved.push(entry);
			}
		} else if (entry.kind === "assistant" && entry.id.startsWith("live-")) {
			const inHistory = entries.some(
				(candidate) => candidate.kind === "assistant" && candidate.text === entry.text && entry.text !== "",
			);
			if (!inHistory) preserved.push(entry);
		}
	}
	// 保留条目按原顺序拼在历史尾部：它们都发生在历史快照之后（或尚未
	// 送达），相对顺序不变即可，不试图与历史交错排序。
	return { entries: [...entries, ...preserved], live: preserveLive(state.live, entries), hasMoreHistory };
}

function preserveLive(live: LiveTurn | undefined, entries: readonly RemoteTranscriptEntry[]): LiveTurn | undefined {
	if (!live || (!live.text && !live.thinking && live.toolCalls.length === 0)) return undefined;
	const lastAssistant = [...entries].reverse().find((entry) => entry.kind === "assistant");
	if (lastAssistant?.kind === "assistant") {
		if (live.text && lastAssistant.text.startsWith(live.text)) return undefined;
		if (
			!live.text &&
			live.toolCalls.length > 0 &&
			live.toolCalls.every((call) => lastAssistant.toolCalls.some((done) => done.toolCallId === call.toolCallId))
		) {
			return undefined;
		}
	}
	return live;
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
			// 自己发的消息桌面会回声一条 user 事件；与最早一条同文案的乐观
			// 条目对齐（排队连发多条时回声按发送序到达，FIFO 对齐；只对末条
			// 会在排队/重试场景重复）。乐观条目 id 带 local- 前缀，对齐后
			// 换成 remote id 表示桌面已确认。
			const index = state.entries.findIndex(
				(entry) => entry.kind === "user" && entry.text === event.text && entry.id.startsWith("local-"),
			);
			if (index >= 0) {
				const entries = [...state.entries];
				const matched = entries[index];
				if (matched.kind === "user") {
					entries[index] = { ...matched, id: `remote-user-${event.at}-${liveCounter++}`, at: event.at };
				}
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

/**
 * 发送/排队时的乐观插入；桌面回声到达后由 applyMessageEvent 对齐。
 * id 可由调用方指定（排队条目用 local-<queueId> 与 outbox 关联，
 * UI 据此在气泡下显示排队/失败状态；重试复用同一条目不重复）。
 */
export function appendLocalUserMessage(
	state: TranscriptState,
	text: string,
	now: number = Date.now(),
	id?: string,
): TranscriptState {
	return {
		...state,
		entries: [...state.entries, { kind: "user", id: id ?? `local-${now}-${liveCounter++}`, text, at: now }],
	};
}

/** 取消排队/放弃失败条目时移除乐观条目。 */
export function removeLocalUserMessage(state: TranscriptState, id: string): TranscriptState {
	return { ...state, entries: state.entries.filter((entry) => entry.id !== id) };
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
