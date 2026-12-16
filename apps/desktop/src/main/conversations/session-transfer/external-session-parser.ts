import {
	type ExternalSessionSource,
	isRecord,
	normalizeTransferMessage,
	type TransferContentBlock,
	type TransferMessage,
} from "../../../shared/session-transfer.js";

/**
 * 外部 Agent 会话的纯解析层（Claude Code/Codex/Gemini CLI/OpenClaw）。
 *
 * 各家格式都会漂移：未知行类型、未知内容块一律降级为文本块保留原文
 * （截断防爆），而不是整条丢弃或报错。注入类伪用户消息（Claude 的
 * isMeta/命令回显、Codex 的 environment_context/AGENTS 注入）不进会话，
 * 否则导入后模型会把系统注入当成用户说过的话。
 */

export interface ParsedExternalSession {
	sourceSessionId?: string;
	title?: string;
	projectDir?: string;
	createdAt?: number;
	messages: TransferMessage[];
}

const MAX_DEGRADED_CHARS = 4000;
const MAX_TITLE_CHARS = 80;

export function parseExternalSessionLines(
	source: ExternalSessionSource,
	lines: readonly string[],
): ParsedExternalSession {
	switch (source) {
		case "claude-code":
			return parseClaudeCode(lines);
		case "codex":
			return parseCodex(lines);
		case "gemini-cli":
			return parseGemini(lines);
		case "openclaw":
			return parseOpenClaw(lines);
		case "opencode":
			// OpenCode 走 SQLite 读取器，不经行解析。
			return { messages: [] };
	}
}

/** 只从头尾片段提取元数据（扫描用），不要求消息完整。 */
export function extractExternalSessionMeta(
	source: ExternalSessionSource,
	headLines: readonly string[],
	tailLines: readonly string[],
): Omit<ParsedExternalSession, "messages"> & { sampledMessageCount: number; sampledLineCount: number } {
	const head = parseExternalSessionLines(source, headLines);
	const tail = tailLines.length > 0 ? parseExternalSessionLines(source, tailLines) : undefined;
	return {
		sourceSessionId: head.sourceSessionId ?? tail?.sourceSessionId,
		title: head.title ?? tail?.title,
		projectDir: head.projectDir ?? tail?.projectDir,
		createdAt: head.createdAt,
		sampledMessageCount: head.messages.length,
		sampledLineCount: headLines.length,
	};
}

function parseClaudeCode(lines: readonly string[]): ParsedExternalSession {
	const messages: TransferMessage[] = [];
	const toolNames = new Map<string, string>();
	let sourceSessionId: string | undefined;
	let title: string | undefined;
	let projectDir: string | undefined;
	let createdAt: number | undefined;

	for (const line of lines) {
		const record = parseLine(line);
		if (!record) continue;
		if (typeof record.sessionId === "string" && record.sessionId) sourceSessionId ??= record.sessionId;
		if (typeof record.cwd === "string" && record.cwd) projectDir ??= record.cwd;
		const timestamp = parseTimestamp(record.timestamp);
		if (timestamp && createdAt === undefined) createdAt = timestamp;
		if (record.isSidechain === true) continue;

		if (record.type === "summary" && typeof record.summary === "string" && record.summary.trim()) {
			title ??= truncateTitle(record.summary);
			continue;
		}
		if (record.type === "ai-title" && typeof record.aiTitle === "string" && record.aiTitle.trim()) {
			title = truncateTitle(record.aiTitle);
			continue;
		}
		if (record.type !== "user" && record.type !== "assistant") continue;
		if (record.isMeta === true) continue;
		const message = isRecord(record.message) ? record.message : undefined;
		if (!message) continue;
		const ts = timestamp ?? createdAt ?? 0;

		if (record.type === "user") {
			const content = message.content;
			if (typeof content === "string") {
				const text = cleanClaudeUserText(content);
				if (text) messages.push({ role: "user", content: text, timestamp: ts });
				continue;
			}
			if (!Array.isArray(content)) continue;
			const userBlocks: TransferContentBlock[] = [];
			for (const block of content) {
				if (!isRecord(block)) continue;
				if (block.type === "tool_result") {
					const toolCallId = typeof block.tool_use_id === "string" ? block.tool_use_id : "";
					const text = toolResultText(block.content);
					messages.push({
						role: "toolResult",
						toolCallId,
						toolName: toolNames.get(toolCallId) ?? "tool",
						content: [{ type: "text", text: text || "(empty result)" }],
						isError: block.is_error === true,
						timestamp: ts,
					});
				} else {
					const converted = convertClaudeBlock(block, toolNames);
					if (converted) userBlocks.push(converted);
				}
			}
			const textOnly = userBlocks.every((b) => b.type === "text");
			if (userBlocks.length > 0) {
				const joined = userBlocks.map((b) => (b.type === "text" ? b.text : "")).join("\n");
				const cleaned = textOnly ? cleanClaudeUserText(joined) : joined;
				if (cleaned || !textOnly) {
					messages.push({
						role: "user",
						content: textOnly ? cleaned : userBlocks,
						timestamp: ts,
					});
				}
			}
			continue;
		}

		// assistant
		const blocks: TransferContentBlock[] = [];
		if (Array.isArray(message.content)) {
			for (const block of message.content) {
				if (!isRecord(block)) continue;
				const converted = convertClaudeBlock(block, toolNames);
				if (converted) blocks.push(converted);
			}
		} else if (typeof message.content === "string" && message.content) {
			blocks.push({ type: "text", text: message.content });
		}
		if (blocks.length === 0) continue;
		const hasToolCall = blocks.some((b) => b.type === "toolCall");
		messages.push({
			role: "assistant",
			content: blocks,
			api: "anthropic-messages",
			provider: "anthropic",
			model: typeof message.model === "string" && message.model ? message.model : "claude",
			stopReason: hasToolCall ? "toolUse" : "stop",
			timestamp: ts,
		});
	}

	title ??= firstUserTitle(messages);
	return { sourceSessionId, title, projectDir, createdAt, messages };
}

function convertClaudeBlock(
	block: Record<string, unknown>,
	toolNames: Map<string, string>,
): TransferContentBlock | undefined {
	if (block.type === "text" && typeof block.text === "string") {
		return block.text ? { type: "text", text: block.text } : undefined;
	}
	if (block.type === "thinking" && typeof block.thinking === "string") {
		return block.thinking ? { type: "thinking", thinking: block.thinking } : undefined;
	}
	if (block.type === "tool_use" && typeof block.name === "string") {
		const id = typeof block.id === "string" ? block.id : "";
		if (id) toolNames.set(id, block.name);
		return {
			type: "toolCall",
			id,
			name: block.name,
			arguments: isRecord(block.input) ? block.input : {},
		};
	}
	if (block.type === "image" && isRecord(block.source)) {
		const data = block.source.data;
		const mediaType = block.source.media_type;
		if (typeof data === "string" && typeof mediaType === "string") {
			return { type: "image", data, mimeType: mediaType };
		}
		return { type: "text", text: "[image]" };
	}
	return { type: "text", text: degrade(block) };
}

function toolResultText(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.map((block) => {
			if (!isRecord(block)) return "";
			if (block.type === "text" && typeof block.text === "string") return block.text;
			if (block.type === "image") return "[image]";
			return degrade(block);
		})
		.filter(Boolean)
		.join("\n");
}

/** 剥掉 Claude Code 注入的命令回显/系统提醒，只留用户真正输入的部分。 */
function cleanClaudeUserText(text: string): string {
	let cleaned = text
		.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
		.replace(/<command-name>[\s\S]*?<\/command-name>/g, "")
		.replace(/<command-message>[\s\S]*?<\/command-message>/g, "")
		.replace(/<command-args>([\s\S]*?)<\/command-args>/g, "$1")
		.replace(/<local-command-stdout>[\s\S]*?<\/local-command-stdout>/g, "")
		.trim();
	if (cleaned.startsWith("Caveat: The messages below were generated by the user while running local commands")) {
		cleaned = "";
	}
	return cleaned;
}

function parseCodex(lines: readonly string[]): ParsedExternalSession {
	const messages: TransferMessage[] = [];
	const toolNames = new Map<string, string>();
	let sourceSessionId: string | undefined;
	let projectDir: string | undefined;
	let createdAt: number | undefined;
	let model = "codex";
	let pendingThinking: string[] = [];

	for (const line of lines) {
		const record = parseLine(line);
		if (!record) continue;
		const timestamp = parseTimestamp(record.timestamp);
		if (timestamp && createdAt === undefined) createdAt = timestamp;
		const payload = isRecord(record.payload) ? record.payload : undefined;
		if (!payload) continue;
		const ts = timestamp ?? createdAt ?? 0;

		if (record.type === "session_meta") {
			if (typeof payload.id === "string" && payload.id) sourceSessionId ??= payload.id;
			if (typeof payload.cwd === "string" && payload.cwd) projectDir ??= payload.cwd;
			continue;
		}
		if (record.type === "turn_context") {
			if (typeof payload.model === "string" && payload.model) model = payload.model;
			if (typeof payload.cwd === "string" && payload.cwd) projectDir ??= payload.cwd;
			continue;
		}
		if (record.type === "compacted") {
			const summary = typeof payload.message === "string" ? payload.message : "";
			if (summary) messages.push({ role: "user", content: `[compacted context]\n${summary}`, timestamp: ts });
			continue;
		}
		if (record.type !== "response_item") continue;

		if (payload.type === "reasoning") {
			const summary = Array.isArray(payload.summary)
				? payload.summary
						.map((item) => (isRecord(item) && typeof item.text === "string" ? item.text : ""))
						.filter(Boolean)
						.join("\n")
				: "";
			if (summary) pendingThinking.push(summary);
			continue;
		}
		if (payload.type === "message") {
			const role = payload.role;
			const text = codexContentText(payload.content);
			if (role === "user") {
				const cleaned = cleanCodexUserText(text);
				if (cleaned) messages.push({ role: "user", content: cleaned, timestamp: ts });
			} else if (role === "assistant" && text) {
				const blocks: TransferContentBlock[] = [
					...pendingThinking.map((thinking): TransferContentBlock => ({ type: "thinking", thinking })),
					{ type: "text", text },
				];
				pendingThinking = [];
				messages.push(codexAssistant(blocks, model, ts, false));
			}
			// developer/system 注入不进会话。
			continue;
		}
		if (payload.type === "function_call" || payload.type === "custom_tool_call") {
			const name = typeof payload.name === "string" && payload.name ? payload.name : "tool";
			const callId = typeof payload.call_id === "string" ? payload.call_id : "";
			if (callId) toolNames.set(callId, name);
			const blocks: TransferContentBlock[] = [
				...pendingThinking.map((thinking): TransferContentBlock => ({ type: "thinking", thinking })),
				{ type: "toolCall", id: callId, name, arguments: parseToolArguments(payload.arguments ?? payload.input) },
			];
			pendingThinking = [];
			messages.push(codexAssistant(blocks, model, ts, true));
			continue;
		}
		if (payload.type === "function_call_output" || payload.type === "custom_tool_call_output") {
			const callId = typeof payload.call_id === "string" ? payload.call_id : "";
			const output =
				typeof payload.output === "string"
					? payload.output
					: codexContentText(payload.output) || degrade(payload.output);
			messages.push({
				role: "toolResult",
				toolCallId: callId,
				toolName: toolNames.get(callId) ?? "tool",
				content: [{ type: "text", text: output || "(empty result)" }],
				isError: false,
				timestamp: ts,
			});
			continue;
		}
		if (payload.type === "web_search_call" || payload.type === "local_shell_call") {
			messages.push(codexAssistant([{ type: "text", text: degrade(payload) }], model, ts, false));
		}
	}

	return { sourceSessionId, title: firstUserTitle(messages), projectDir, createdAt, messages };
}

function codexAssistant(
	blocks: TransferContentBlock[],
	model: string,
	timestamp: number,
	hasToolCall: boolean,
): TransferMessage {
	return {
		role: "assistant",
		content: blocks,
		api: "openai-responses",
		provider: "openai",
		model,
		stopReason: hasToolCall ? "toolUse" : "stop",
		timestamp,
	};
}

function codexContentText(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.map((block) => {
			if (!isRecord(block)) return "";
			if (typeof block.text === "string") return block.text;
			if (block.type === "input_image" || block.type === "output_image") return "[image]";
			return "";
		})
		.filter(Boolean)
		.join("\n");
}

/** 剥掉 Codex 注入的环境上下文与 AGENTS.md 说明块。 */
function cleanCodexUserText(text: string): string {
	let cleaned = text
		.replace(/<environment_context>[\s\S]*?<\/environment_context>/g, "")
		.replace(/<user_instructions>[\s\S]*?<\/user_instructions>/g, "")
		.trim();
	if (cleaned.startsWith("# AGENTS.md instructions")) {
		const marker = cleaned.indexOf("\n\n", cleaned.indexOf("</INSTRUCTIONS>"));
		cleaned = marker >= 0 ? cleaned.slice(marker).trim() : "";
	}
	if (cleaned.startsWith("<turn_aborted>")) cleaned = "";
	return cleaned;
}

function parseToolArguments(raw: unknown): Record<string, unknown> {
	if (isRecord(raw)) return raw;
	if (typeof raw === "string") {
		try {
			const parsed = JSON.parse(raw) as unknown;
			if (isRecord(parsed)) return parsed;
			return { value: parsed };
		} catch {
			return { input: raw };
		}
	}
	return {};
}

/**
 * Gemini CLI：JSONL 是 patch log——首行元数据，消息行按 id 插入/替换
 * （同 id 后行胜），`$set.messages` 整表替换，`$rewindTo`/`removeIds`
 * 删除。旧版单 JSON 文档由 parseGeminiDocument 处理。
 */
function parseGemini(lines: readonly string[]): ParsedExternalSession {
	let sourceSessionId: string | undefined;
	let createdAt: number | undefined;
	const order: string[] = [];
	const byId = new Map<string, Record<string, unknown>>();
	let anonymous = 0;
	const upsert = (message: Record<string, unknown>): void => {
		const id = typeof message.id === "string" && message.id ? message.id : `anon-${anonymous++}`;
		if (!byId.has(id)) order.push(id);
		byId.set(id, message);
	};
	for (const line of lines) {
		const record = parseLine(line);
		if (!record) continue;
		if (typeof record.sessionId === "string" && record.sessionId && !record.type) {
			sourceSessionId ??= record.sessionId;
			createdAt ??= parseTimestamp(record.startTime);
			continue;
		}
		if (isRecord(record.$set) && Array.isArray(record.$set.messages)) {
			order.length = 0;
			byId.clear();
			for (const message of record.$set.messages) if (isRecord(message)) upsert(message);
			continue;
		}
		if (typeof record.$rewindTo === "string") {
			const index = order.indexOf(record.$rewindTo);
			if (index >= 0) {
				for (const id of order.splice(index + 1)) byId.delete(id);
			}
			continue;
		}
		if (Array.isArray(record.removeIds)) {
			for (const id of record.removeIds) {
				if (typeof id === "string") byId.delete(id);
			}
			continue;
		}
		if (typeof record.type === "string") upsert(record);
	}
	const messages = convertGeminiMessages(order.map((id) => byId.get(id)).filter((m) => m !== undefined));
	return { sourceSessionId, title: firstUserTitle(messages), createdAt, messages };
}

/** Gemini 旧版单 JSON 文档：{sessionId,startTime,messages[]}。 */
export function parseGeminiDocument(text: string): ParsedExternalSession {
	let raw: unknown;
	try {
		raw = JSON.parse(text) as unknown;
	} catch {
		return { messages: [] };
	}
	if (!isRecord(raw)) return { messages: [] };
	const rawMessages = Array.isArray(raw.messages) ? raw.messages.filter(isRecord) : [];
	const messages = convertGeminiMessages(rawMessages);
	return {
		sourceSessionId: typeof raw.sessionId === "string" ? raw.sessionId : undefined,
		title: firstUserTitle(messages),
		createdAt: parseTimestamp(raw.startTime),
		messages,
	};
}

function convertGeminiMessages(rawMessages: readonly Record<string, unknown>[]): TransferMessage[] {
	const messages: TransferMessage[] = [];
	const toolNames = new Map<string, string>();
	for (const raw of rawMessages) {
		const ts = parseTimestamp(raw.timestamp) ?? 0;
		if (raw.type === "user") {
			const parts = geminiParts(raw.content);
			const textParts: string[] = [];
			for (const part of parts) {
				if (typeof part.text === "string") textParts.push(part.text);
				else if (isRecord(part.functionResponse)) {
					const response = part.functionResponse;
					const name = typeof response.name === "string" ? response.name : "tool";
					const id = typeof response.id === "string" ? response.id : "";
					messages.push({
						role: "toolResult",
						toolCallId: id,
						toolName: toolNames.get(id) ?? name,
						content: [{ type: "text", text: geminiToolResultText(response.response) || "(empty result)" }],
						isError: false,
						timestamp: ts,
					});
				}
			}
			const text = textParts.join("\n").trim();
			if (text) messages.push({ role: "user", content: text, timestamp: ts });
			continue;
		}
		if (raw.type !== "gemini") continue;
		const blocks: TransferContentBlock[] = [];
		const thoughts = geminiThoughts(raw.thoughts);
		if (thoughts) blocks.push({ type: "thinking", thinking: thoughts });
		const text = geminiParts(raw.content)
			.map((part) => (typeof part.text === "string" ? part.text : ""))
			.filter(Boolean)
			.join("\n");
		if (text) blocks.push({ type: "text", text });
		const toolCalls = Array.isArray(raw.toolCalls) ? raw.toolCalls.filter(isRecord) : [];
		for (const call of toolCalls) {
			const name = typeof call.name === "string" && call.name ? call.name : "tool";
			const id = typeof call.id === "string" ? call.id : "";
			if (id) toolNames.set(id, name);
			blocks.push({
				type: "toolCall",
				id,
				name,
				arguments: isRecord(call.args) ? call.args : {},
			});
		}
		if (blocks.length > 0) {
			messages.push({
				role: "assistant",
				content: blocks,
				api: "google-generative-ai",
				provider: "google",
				model: typeof raw.model === "string" && raw.model ? raw.model : "gemini",
				stopReason: toolCalls.length > 0 ? "toolUse" : "stop",
				timestamp: ts,
			});
		}
		// toolCalls 内嵌 result 时补 toolResult（functionResponse 形式已在 user 行处理，
		// 这里只补没有对应 functionResponse 的，避免重复由调用方无法判定时宁可保留原文）。
		for (const call of toolCalls) {
			if (call.result === undefined || call.result === null) continue;
			const id = typeof call.id === "string" ? call.id : "";
			const already = messages.some((m) => m.role === "toolResult" && m.toolCallId === id && id !== "");
			if (already) continue;
			messages.push({
				role: "toolResult",
				toolCallId: id,
				toolName: typeof call.name === "string" ? call.name : "tool",
				content: [{ type: "text", text: geminiToolResultText(call.result) || "(empty result)" }],
				isError: call.status === "error",
				timestamp: parseTimestamp(call.timestamp) ?? ts,
			});
		}
	}
	return messages;
}

function geminiParts(content: unknown): Record<string, unknown>[] {
	if (typeof content === "string") return content ? [{ text: content }] : [];
	if (!Array.isArray(content)) return [];
	return content.filter(isRecord);
}

function geminiThoughts(thoughts: unknown): string {
	if (typeof thoughts === "string") return thoughts;
	if (!Array.isArray(thoughts)) return "";
	return thoughts
		.map((item) => {
			if (typeof item === "string") return item;
			if (isRecord(item)) {
				const subject = typeof item.subject === "string" ? item.subject : "";
				const description = typeof item.description === "string" ? item.description : "";
				return [subject, description].filter(Boolean).join(": ");
			}
			return "";
		})
		.filter(Boolean)
		.join("\n");
}

function geminiToolResultText(value: unknown): string {
	if (typeof value === "string") return value;
	if (Array.isArray(value)) {
		return value
			.map((item) => (isRecord(item) && typeof item.text === "string" ? item.text : degrade(item)))
			.filter(Boolean)
			.join("\n");
	}
	if (isRecord(value)) {
		if (typeof value.output === "string") return value.output;
		if (typeof value.error === "string") return value.error;
		return degrade(value);
	}
	return value === undefined || value === null ? "" : String(value);
}

/**
 * OpenClaw：pi-coding-agent JSONL，header + message/custom_message/
 * compaction 条目，message 与 Centfox 归一化形状同构，直接收窄。
 */
function parseOpenClaw(lines: readonly string[]): ParsedExternalSession {
	const messages: TransferMessage[] = [];
	let sourceSessionId: string | undefined;
	let projectDir: string | undefined;
	let createdAt: number | undefined;
	let title: string | undefined;
	for (const line of lines) {
		const record = parseLine(line);
		if (!record) continue;
		if (record.type === "session") {
			if (typeof record.id === "string" && record.id) sourceSessionId ??= record.id;
			if (typeof record.cwd === "string" && record.cwd) projectDir ??= record.cwd;
			createdAt ??= parseTimestamp(record.timestamp);
			continue;
		}
		const ts = parseTimestamp(record.timestamp) ?? createdAt ?? 0;
		if (record.type === "message") {
			const normalized = normalizeTransferMessage(record.message);
			if (normalized) messages.push(normalized);
			continue;
		}
		if (record.type === "session_info" && typeof record.name === "string" && record.name.trim()) {
			title = truncateTitle(record.name);
			continue;
		}
		if (record.type === "compaction" && typeof record.summary === "string" && record.summary) {
			messages.push({ role: "user", content: `[compacted context]\n${record.summary}`, timestamp: ts });
			continue;
		}
		if (record.type === "custom_message" && record.display !== false) {
			const content = record.content;
			const text =
				typeof content === "string"
					? content
					: Array.isArray(content)
						? content
								.map((block) => (isRecord(block) && typeof block.text === "string" ? block.text : ""))
								.filter(Boolean)
								.join("\n")
						: "";
			if (text) messages.push({ role: "user", content: text, timestamp: ts });
		}
	}
	title ??= firstUserTitle(messages);
	return { sourceSessionId, title, projectDir, createdAt, messages };
}

function firstUserTitle(messages: readonly TransferMessage[]): string | undefined {
	for (const message of messages) {
		if (message.role !== "user") continue;
		const text =
			typeof message.content === "string"
				? message.content
				: message.content
						.map((block) => (block.type === "text" ? block.text : ""))
						.filter(Boolean)
						.join("\n");
		const firstLine = text.split("\n").find((line) => line.trim());
		if (firstLine) return truncateTitle(firstLine);
	}
	return undefined;
}

function truncateTitle(text: string): string {
	const single = text.replace(/\s+/g, " ").trim();
	return single.length > MAX_TITLE_CHARS ? `${single.slice(0, MAX_TITLE_CHARS)}…` : single;
}

function degrade(value: unknown): string {
	try {
		const json = JSON.stringify(value) ?? String(value);
		return json.length > MAX_DEGRADED_CHARS ? `${json.slice(0, MAX_DEGRADED_CHARS)}…` : json;
	} catch {
		return String(value);
	}
}

function parseLine(line: string): Record<string, unknown> | undefined {
	const trimmed = line.trim();
	if (!trimmed) return undefined;
	try {
		const parsed = JSON.parse(trimmed) as unknown;
		return isRecord(parsed) ? parsed : undefined;
	} catch {
		return undefined;
	}
}

function parseTimestamp(value: unknown): number | undefined {
	if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
	if (typeof value === "string") {
		const parsed = Date.parse(value);
		if (Number.isFinite(parsed)) return parsed;
	}
	return undefined;
}
