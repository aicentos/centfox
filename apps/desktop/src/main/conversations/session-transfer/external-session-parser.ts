import {
	type ExternalSessionSource,
	isRecord,
	type TransferContentBlock,
	type TransferMessage,
} from "../../../shared/session-transfer.js";

/**
 * Claude Code / Codex 会话 JSONL 的纯解析层。
 *
 * 两家格式都会漂移：未知行类型、未知内容块一律降级为文本块保留原文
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
	return source === "claude-code" ? parseClaudeCode(lines) : parseCodex(lines);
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

function firstUserTitle(messages: readonly TransferMessage[]): string | undefined {
	for (const message of messages) {
		if (message.role !== "user") continue;
		const text = typeof message.content === "string" ? message.content : "";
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
